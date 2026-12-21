import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { Link, useNavigate } from "react-router";

import {
  loadAccountResults,
  loadAccountSummary,
  type ResultSummary,
} from "../../api/client";
import {
  hasLegacyPendingAccountResults,
  loadPendingAccountResults,
  PENDING_RESULTS_CHANGED_EVENT,
} from "../../api/pendingResults";
import { Choice } from "../../ui/Choice";
import { useAuth } from "../account/auth-context";
import { setIntent } from "../practice/intent";
import {
  easierKeys,
  loadRunDetails,
  practiceDays,
  routineDone,
  ROUTINE_STEPS,
  weakKeys,
} from "../practice/practiceStore";
import { keyName } from "../practice/runDetail";
import { Keyboard } from "../typing/Keyboard";
import { GOAL_MINUTES, usePrefs } from "../typing/prefs";
import {
  hasLegacyGuestResults,
  loadGuestResults,
  loadTestConfig,
} from "../typing/storage";
import type { TypingResult } from "../typing/types";
import { Calendar } from "./Calendar";
import { daysThisMonth, minutesToday } from "./practiceCalendar";
import { MiniKeys, RecentTests } from "./RecentTests";
import { bestAmong, recordKey, testGroups, trendAnswer } from "./records";
import { addToSummary, EMPTY_SUMMARY } from "./summary";
import { TrendKeys } from "./TrendKeys";

const EMPTY_RESULTS: readonly TypingResult[] = [];
/** An account keeps at most 100 results, so this reads them all. */
const MAX_PAGES = 10;
const ROUTINE = ["Type the quote of the day", "Race your best", "Practice"];

interface HistorySnapshot {
  ownerKey: string;
  results: readonly TypingResult[];
  summary: ResultSummary;
  state: "ready" | "error";
}

function formatPractice(durationMs: number): string {
  const minutes = Math.round(durationMs / 60_000);
  if (minutes < 1) return "less than a minute";
  if (minutes < 60) {
    return minutes === 1 ? "1 minute" : `${String(minutes)} minutes`;
  }
  const hours = Math.floor(minutes / 60);
  return `${hours === 1 ? "1 hour" : `${String(hours)} hours`} ${String(minutes % 60)} minutes`;
}

async function loadEveryAccountResult(): Promise<TypingResult[]> {
  const results: TypingResult[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const next = await loadAccountResults(cursor);
    results.push(...next.items);
    cursor = next.nextCursor;
    if (cursor === undefined) break;
  }
  return results;
}

export function HistoryPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [prefs, updatePrefs] = usePrefs();
  const ownerKey = auth.user?.id ?? "guest";
  const requestSequence = useRef(0);
  const [pendingRevision, setPendingRevision] = useState(0);
  const [reloadRevision, setReloadRevision] = useState(0);
  const [history, setHistory] = useState<HistorySnapshot | null>(null);
  const [now] = useState(() => new Date());
  const [groupKey, setGroupKey] = useState<string | null>(null);
  const [choosingGoal, setChoosingGoal] = useState(false);
  const goalButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const refreshPending = () => setPendingRevision((revision) => revision + 1);
    window.addEventListener(PENDING_RESULTS_CHANGED_EVENT, refreshPending);
    return () =>
      window.removeEventListener(PENDING_RESULTS_CHANGED_EVENT, refreshPending);
  }, []);

  useEffect(() => {
    const requestId = ++requestSequence.current;
    const source =
      auth.user === null
        ? Promise.resolve().then(() => {
            const results = loadGuestResults();
            return { results, summary: addToSummary(EMPTY_SUMMARY, results) };
          })
        : Promise.all([loadEveryAccountResult(), loadAccountSummary()]).then(
            ([results, summary]) => ({ results, summary }),
          );
    void source.then(
      ({ results, summary }) => {
        if (requestSequence.current === requestId) {
          setHistory({ ownerKey, results, summary, state: "ready" });
        }
      },
      () => {
        if (requestSequence.current === requestId) {
          setHistory({
            ownerKey,
            results: [],
            summary: EMPTY_SUMMARY,
            state: "error",
          });
        }
      },
    );
    return () => {
      if (requestSequence.current === requestId) {
        requestSequence.current += 1;
      }
    };
  }, [auth.user, ownerKey, reloadRevision]);

  const serverResults =
    history?.ownerKey === ownerKey ? history.results : EMPTY_RESULTS;
  const pendingResults = useMemo(() => {
    void pendingRevision;
    return auth.user === null
      ? EMPTY_RESULTS
      : loadPendingAccountResults(auth.user.id);
  }, [auth.user, pendingRevision]);
  const hasLegacyResults =
    auth.user === null
      ? hasLegacyGuestResults()
      : hasLegacyPendingAccountResults(auth.user.id);
  const uniquePending = useMemo(() => {
    const serverIds = new Set(
      serverResults.map((result) => result.clientResultId),
    );
    return pendingResults.filter(
      (result) => !serverIds.has(result.clientResultId),
    );
  }, [pendingResults, serverResults]);
  const rows = useMemo(
    () =>
      [
        ...uniquePending.map((result) => ({ result, pending: true })),
        ...serverResults.map((result) => ({ result, pending: false })),
      ].sort(
        (left, right) =>
          Date.parse(right.result.completedAt) -
          Date.parse(left.result.completedAt),
      ),
    [serverResults, uniquePending],
  );
  const summary = addToSummary(
    history?.ownerKey === ownerKey ? history.summary : EMPTY_SUMMARY,
    uniquePending,
  );
  const state = history?.ownerKey === ownerKey ? history.state : "loading";

  const results = useMemo(() => rows.map(({ result }) => result), [rows]);
  const memory = useMemo(
    () => ({
      days: practiceDays(ownerKey, results),
      weak: weakKeys(ownerKey, now),
      easier: easierKeys(ownerKey, now),
      details: loadRunDetails(ownerKey),
      routine: routineDone(ownerKey, now),
    }),
    [now, ownerKey, results],
  );
  const groups = useMemo(() => testGroups(results), [results]);
  const group =
    groups.find(({ key }) => key === groupKey) ?? groups[0] ?? null;

  const retry = () => {
    setHistory(null);
    setReloadRevision((revision) => revision + 1);
  };
  const practice = (keys: readonly string[]) => {
    setIntent({ type: "practice", keys });
    void navigate("/");
  };

  if (state === "loading" && rows.length === 0) {
    return (
      <main className="page history-page">
        <h1 className="sr-only">History</h1>
        <p className="soft" role="status">
          Loading your history…
        </p>
      </main>
    );
  }
  if (state === "error" && rows.length === 0) {
    return (
      <main className="page history-page history-empty">
        <h1>Your history is out of reach</h1>
        <p className="lead soft" role="alert">
          We could not load it just now. Your results are safe, and you can keep
          typing.
        </p>
        <button type="button" className="button button--main" onClick={retry}>
          try again
        </button>
      </main>
    );
  }
  if (rows.length === 0 && memory.days.size === 0) {
    return (
      <main className="page history-page history-empty">
        <h1>Take one short test. This page fills itself.</h1>
        <p className="lead soft">
          You will see your speed, the days you practice, and the keys that slow
          you down. No account needed.
        </p>
        <div className="button-row">
          <Link to="/" className="button button--main">
            start typing
          </Link>
          <Link to="/first-steps" className="button">
            I am new to typing
          </Link>
        </div>
        <div className="keyboard-area">
          <Keyboard next={null} />
        </div>
      </main>
    );
  }

  const month = daysThisMonth(memory.days, now);
  const minutes = minutesToday(memory.days, now);
  const goal = prefs.goalMinutes;
  const routineOver = memory.routine >= ROUTINE_STEPS;
  const thocks = results.reduce(
    (total, run) => total + run.correctAttempts + run.incorrectAttempts,
    0,
  );
  const raceBest = bestAmong(
    results,
    recordKey({
      mode: "time",
      modeValue: 30,
      punctuation: false,
      numbers: false,
      contentType: "words",
      language: loadTestConfig().language,
      wordListVersion:
        loadTestConfig().language === "es" ? "es-v1" : "en-v1",
      errorPolicy: "normal",
    }),
  );
  const trend = group === null ? null : trendAnswer(group.runs);

  return (
    <main className="page history-page">
      <div className="history-top">
        <section>
          <h1>
            {month === 0
              ? "A fresh month"
              : `${String(month)} ${month === 1 ? "day" : "days"} this month`}
          </h1>
          <p className="lead soft">Miss a day and nothing is lost.</p>
          <div className="goal">
            <div
              className="goal-keys"
              role="img"
              aria-label={`${String(Math.min(minutes, goal))} of ${String(goal)} minutes done today`}
            >
              {Array.from({ length: goal }, (_, index) => (
                <i key={index} className={index < minutes ? "is-done" : ""} />
              ))}
            </div>
            <span>
              <strong>
                {minutes} of {goal} minutes
              </strong>{" "}
              <span className="soft">
                {minutes >= goal ? "today. Goal reached." : "today."}
              </span>{" "}
              <button
                ref={goalButtonRef}
                type="button"
                className="text-button"
                aria-expanded={choosingGoal}
                onClick={() => {
                  setChoosingGoal(!choosingGoal);
                }}
              >
                Change goal
              </button>
            </span>
            {choosingGoal ? (
              <Choice
                label="Minutes a day"
                value={goal}
                options={GOAL_MINUTES.map((value) => ({
                  value,
                  name: `${String(value)} minutes`,
                }))}
                onChange={(goalMinutes) => {
                  updatePrefs({ goalMinutes });
                  setChoosingGoal(false);
                  goalButtonRef.current?.focus();
                }}
              />
            ) : null}
          </div>
        </section>
        <section className="panel today">
          <h2>{routineOver ? "Done for today" : "Today, about 3 minutes"}</h2>
          <ol>
            {ROUTINE.map((step, index) => (
              <li key={step} className={index < memory.routine ? "is-done" : ""}>
                <span className="step-key" aria-hidden="true">
                  {index < memory.routine ? "✓" : index + 1}
                </span>
                <span>
                  {step}
                  {index === 1 && raceBest !== null
                    ? `, ${String(Math.round(raceBest))} wpm`
                    : null}
                  {index !== 2 ? null : memory.weak.length > 0 ? (
                    <>
                      {" "}
                      <MiniKeys keys={memory.weak.map(({ key }) => key)} />
                    </>
                  ) : (
                    " a few tricky keys"
                  )}
                  {index < memory.routine ? (
                    <span className="sr-only"> (done)</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ol>
          <button
            type="button"
            className="button button--main"
            onClick={() => {
              setIntent({ type: "routine" });
              void navigate("/");
            }}
          >
            {routineOver
              ? "go again"
              : memory.routine === 0
                ? "start"
                : "continue"}
          </button>
        </section>
        <Calendar days={memory.days} now={now} goal={goal} />
      </div>

      {group === null || trend === null ? null : (
        <section>
          <div className="section-top">
            <h2>Am I getting better?</h2>
            {groups.length > 1 ? (
              <Choice
                label="Test"
                value={group.key}
                options={groups.map(({ key, label }) => ({
                  value: key,
                  name: label,
                }))}
                onChange={setGroupKey}
              />
            ) : (
              <span className="soft">{group.label}</span>
            )}
          </div>
          <p className="trend-text">
            <strong>{trend.answer}</strong> {trend.rest}
          </p>
          <TrendKeys runs={group.runs} />
        </section>
      )}

      {memory.weak.length === 0 ? null : (
        <section className="missed">
          <div className="missed-keys">
            {memory.weak.map(({ key, missesThisWeek, slow }) => (
              <div className="missed-key" key={key}>
                <span
                  className="cap"
                  style={
                    {
                      "--h": `${String(Math.min(28, 9 + missesThisWeek * 3))}px`,
                    } as CSSProperties
                  }
                >
                  <b>{key}</b>
                </span>
                {missesThisWeek > 0
                  ? `${String(missesThisWeek)} this week`
                  : slow
                    ? "slow"
                    : "earlier"}
              </div>
            ))}
          </div>
          <div className="missed-copy">
            <h2>Your weak keys</h2>
            <p className="soft">
              Slow or missed across every test. They leave this list as they get
              easier.{" "}
              {memory.easier.length === 0 ? null : (
                <>
                  <strong>{memory.easier.map(keyName).join(", ")}</strong> left
                  this week.
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            className="button"
            onClick={() => {
              practice(memory.weak.map(({ key }) => key));
            }}
          >
            practice these keys
          </button>
        </section>
      )}

      {rows.length === 0 ? null : (
        <section>
          <h2>Recent tests</h2>
          <RecentTests
            rows={rows}
            details={memory.details}
            owner={auth.user === null ? "Guest" : "Account"}
            now={now}
            onPractice={practice}
          />
          {state === "error" ? (
            <p role="alert">
              <strong>Your saved history could not be loaded.</strong>{" "}
              <span className="soft">Tests from this device are shown.</span>{" "}
              <button type="button" className="text-button" onClick={retry}>
                Try again
              </button>
            </p>
          ) : null}
          <p className="soft all-time">
            All time: {summary.totalRuns}{" "}
            {summary.totalRuns === 1 ? "test" : "tests"},{" "}
            {formatPractice(summary.totalPracticeMs)}, best{" "}
            {Math.round(summary.highestWpm)} wpm. The tests above took{" "}
            {thocks.toLocaleString("en")} thocks (that is every key you
            pressed).
          </p>
        </section>
      )}
      {hasLegacyResults ? (
        <p className="soft" role="status">
          Some very early results are still stored in this browser, but they
          cannot be shown with the way speed is measured now.
        </p>
      ) : null}
    </main>
  );
}
