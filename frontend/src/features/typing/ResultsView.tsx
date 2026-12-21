import { useEffect, useRef, useState, type RefObject } from "react";
import { Link, useInRouterContext } from "react-router";

import {
  formatMode,
  SPEED_LEADS_FROM_WPM,
  type RunComparison,
} from "../history/records";
import { ROUTINE_STEPS } from "../practice/practiceStore";
import { missedKeys, type RunDetail } from "../practice/runDetail";
import { codeLanguageLabel } from "./codeCorpus";
import { MissedKeys } from "./MissedKeys";
import { TEXT_PACKS } from "./packs";
import { PaceKeys } from "./PaceKeys";
import { ShareView } from "./ShareView";
import type { Prompt, ResultSaveStatus, TypingResult } from "./types";
import type { RunContext } from "./useTypingSession";

interface ResultsViewProps {
  result: TypingResult;
  detail: RunDetail;
  context: RunContext;
  prompt: Prompt;
  /** The person asked for accuracy to come first. */
  careful: boolean;
  /** The score that was being raced, or the earlier best. */
  rival: number | null;
  saveStatus: ResultSaveStatus;
  comparison: RunComparison | null;
  restartButtonRef: RefObject<HTMLButtonElement | null>;
  onRestart: () => void;
  onChangeTest: () => void;
  onPractice: (keys: readonly string[]) => void;
  onRoutineStep: (step: number) => void;
}

const ROUTINE_NEXT = ["", "race your best", "practice weak keys"];

function describeTest(result: TypingResult, { kind }: RunContext): string {
  if (kind.type === "practice") return "Key practice";
  if (kind.type === "pack") {
    return TEXT_PACKS.find(({ id }) => id === kind.pack)?.name ?? "Your text";
  }
  switch (result.contentType) {
    case "quote":
      return `Quote, ${String(result.modeValue)} words`;
    case "custom":
      return `Your text, ${String(result.modeValue)} words`;
    case "code":
      return `${codeLanguageLabel(result.codeLanguage ?? "python3")}, ${String(result.modeValue)} lines`;
    case "words":
      return result.language === "en"
        ? `${formatMode(result)}, English`
        : formatMode(result);
  }
}

function headline(
  { accuracy, wpm }: TypingResult,
  { kind, routineStep }: RunContext,
  comparison: RunComparison | null,
  careful: boolean,
): { title: string; more: string } {
  const score = Math.round(wpm);
  if (kind.type === "challenge") {
    const rival = kind.challenge.wpm;
    return score > rival
      ? { title: "You beat your friend", more: `They typed ${String(rival)}.` }
      : score === rival
        ? { title: "A perfect tie", more: `You both typed ${String(rival)}.` }
        : { title: "Your friend stays ahead", more: `They typed ${String(rival)}.` };
  }
  if (kind.type === "practice") return { title: "Practice done", more: "" };
  if (careful) {
    // The headline is accuracy here, so words about speed would not fit it.
    return {
      title:
        accuracy >= 95
          ? "Careful typing"
          : accuracy >= 80
            ? "Good start"
            : "Take it slower",
      more: "",
    };
  }
  if (comparison?.kind === "best") {
    const before =
      comparison.previousWpm === undefined
        ? null
        : Math.round(comparison.previousWpm);
    return {
      title: "Your best yet",
      more: before !== null && before < score ? `Up from ${String(before)}.` : "",
    };
  }
  if (comparison?.kind === "first") {
    return { title: "Your first score", more: "" };
  }
  if (comparison?.kind === "behind") {
    const best = Math.round(comparison.bestWpm);
    return {
      title:
        score >= best
          ? "Level with your best"
          : wpm >= comparison.bestWpm * 0.95
            ? "Close to your best"
            : "Test done",
      more: score >= best ? "" : `Your best is ${String(best)}.`,
    };
  }
  return { title: routineStep === null ? "Test done" : "Done", more: "" };
}

function SaveNote({ status }: { status: ResultSaveStatus }) {
  if (status === "queued") {
    return (
      <p>
        <strong>Saved on this device.</strong>{" "}
        <span className="soft">
          We will add it to your account when you are back online.
        </span>
      </p>
    );
  }
  if (status === "unavailable") {
    return (
      <p>
        <strong>This result could not be saved.</strong>{" "}
        <span className="soft">You can keep typing.</span>
      </p>
    );
  }
  return null;
}

export function ResultsView({
  result,
  detail,
  context,
  prompt,
  careful,
  rival,
  saveStatus,
  comparison,
  restartButtonRef,
  onRestart,
  onChangeTest,
  onPractice,
  onRoutineStep,
}: ResultsViewProps) {
  const routed = useInRouterContext();
  const [sharing, setSharing] = useState(false);
  const shareButtonRef = useRef<HTMLButtonElement>(null);
  const wasSharing = useRef(false);
  useEffect(() => {
    if (wasSharing.current && !sharing) shareButtonRef.current?.focus();
    wasSharing.current = sharing;
  }, [sharing]);

  const { kind, routineStep } = context;
  const tooShort = saveStatus === "too-short";
  const slow = result.wpm < SPEED_LEADS_FROM_WPM;
  const accuracyLeads = slow || careful || kind.type === "practice";
  const score = String(Math.round(result.wpm));
  const { title, more } = headline(
    result,
    context,
    comparison,
    careful || slow,
  );
  const test = describeTest(result, context);
  const nextStep =
    routineStep === null || routineStep + 1 >= ROUTINE_STEPS
      ? null
      : routineStep + 1;
  const routineOver = routineStep !== null && nextStep === null;
  const best =
    kind.type === "challenge"
      ? rival
      : comparison?.kind === "best"
        ? (comparison.previousWpm ?? null)
        : comparison?.kind === "behind"
          ? comparison.bestWpm
          : null;

  if (sharing) {
    return (
      <ShareView
        result={result}
        test={test}
        best={best}
        prompt={prompt}
        canChallenge={
          result.contentType !== "custom" && kind.type !== "practice"
        }
        onBack={() => {
          setSharing(false);
        }}
      />
    );
  }

  return (
    <div className={slow ? "results is-slow" : "results"}>
      <div className="result-top">
        <h1 className={tooShort ? "sr-only" : "score"}>
          {tooShort
            ? "Test result"
            : accuracyLeads
              ? `${String(Math.round(result.accuracy))}%`
              : score}
        </h1>
        <div>
          <h2>{tooShort ? "Too short to score" : title}</h2>
          {tooShort ? (
            <p className="soft">
              Type a few more letters and you will see your speed.
            </p>
          ) : (
            <p className="soft">
              {accuracyLeads ? (
                `accurate, at ${score} words per minute`
              ) : (
                <>
                  words per minute,{" "}
                  <strong>{result.accuracy.toFixed(1)}%</strong> accurate
                </>
              )}
              <br />
              {test}. {more}
            </p>
          )}
        </div>
        <div className="result-actions">
          {nextStep === null ? (
            routineOver && routed ? (
              <Link className="button button--main" to="/history">
                see your day
              </Link>
            ) : null
          ) : (
            <button
              type="button"
              className="button button--main"
              onClick={() => {
                onRoutineStep(nextStep);
              }}
            >
              next: {ROUTINE_NEXT[nextStep]}
            </button>
          )}
          <button
            ref={restartButtonRef}
            type="button"
            className={
              routineStep === null ? "button button--main" : "button"
            }
            onClick={onRestart}
          >
            again <kbd>enter</kbd>
          </button>
          <button type="button" className="button" onClick={onChangeTest}>
            change test
          </button>
          {tooShort || slow || kind.type === "practice" ? null : (
            <button
              ref={shareButtonRef}
              type="button"
              className="button"
              onClick={() => {
                setSharing(true);
              }}
            >
              share
            </button>
          )}
        </div>
      </div>
      <SaveNote status={saveStatus} />
      {tooShort ? null : (
        <>
          {accuracyLeads && slow ? (
            <p className="lead">
              {result.accuracy >= 80
                ? "Speed follows accuracy, so this is the number to watch for now."
                : "Look for each key before you press it. Speed comes later, by itself."}
              {result.wpm < 1 ? " Only fully correct words count as speed." : ""}
            </p>
          ) : null}
          {result.contentType === "code" && prompt.lesson !== undefined ? (
            <p className="lead">
              <strong>{prompt.title}.</strong> {prompt.lesson}
            </p>
          ) : null}
          <PaceKeys
            buckets={result.paceBuckets}
            detail={detail}
            best={best}
            bestName={kind.type === "challenge" ? "your friend" : "your best"}
          />
          <MissedKeys detail={detail} onPractice={onPractice} />
          {missedKeys(detail).length === 0 && result.incorrectAttempts === 0 ? (
            <p className="lead">
              <strong>No missed keys.</strong>
            </p>
          ) : null}
          <dl className="stats">
            <div>
              <dt>raw speed</dt>
              <dd>{Math.round(result.rawWpm)}</dd>
              <dd>counting mistakes</dd>
            </div>
            <div>
              <dt>steadiness</dt>
              <dd>{Math.round(result.consistency)}%</dd>
              <dd>how even your pace was</dd>
            </div>
            <div>
              <dt>letters</dt>
              <dd>{result.correctCharacters}</dd>
              <dd>typed correctly</dd>
            </div>
            <div>
              <dt>mistakes</dt>
              <dd>{result.incorrectAttempts}</dd>
              <dd>even if you fixed them</dd>
            </div>
          </dl>
        </>
      )}
    </div>
  );
}
