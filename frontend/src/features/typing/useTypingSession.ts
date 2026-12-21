import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";

import {
  extendPrompt,
  generatePrompt,
  createPromptSeed,
  lowercasePrompt,
} from "./prompt";
import { packText, type PackId } from "./packs";
import { loadPrefs, type Prefs } from "./prefs";
import { createTypingState, typingReducer } from "./reducer";
import {
  isResultSaveEligible,
  loadTestConfig,
  loadGuestResults,
  saveGuestResult,
  saveTestConfig,
} from "./storage";
import type {
  Prompt,
  ResultSaveStatus,
  TestConfig,
  TypingState,
} from "./types";
import {
  isRetryableApiError,
  loadAccountSummary,
  saveAccountResult,
} from "../../api/client";
import {
  queueAccountResult,
  SERVER_REACHED_EVENT,
} from "../../api/pendingResults";
import { useAuth } from "../account/auth-context";
import {
  bestAmong,
  bestsFromSummary,
  compareWithEarlier,
  compareWithSummary,
  recordKey,
  recordKeyForRun,
  type RunComparison,
} from "../history/records";
import { readChallenge, type Challenge } from "../practice/challenge";
import { clearIntent, peekIntent } from "../practice/intent";
import {
  finishRoutineStep,
  rememberRun,
  ROUTINE_STEPS,
  routineDone,
  saveRunDetail,
  weakKeys,
} from "../practice/practiceStore";
import {
  pickQuote,
  practiceWords,
  symbolPrompt,
} from "../practice/practiceText";
import { buildRunDetail, type RunDetail } from "../practice/runDetail";

/** Why this run exists, beyond its test settings. */
export type RunKind =
  | { type: "test" }
  | { type: "pack"; pack: PackId }
  | { type: "practice"; keys: readonly string[] }
  | { type: "challenge"; challenge: Challenge };

export interface RunContext {
  kind: RunKind;
  /** Which step of today's routine this is, if any. */
  routineStep: number | null;
}

interface Run extends RunContext {
  state: TypingState;
}

/** A run put aside by a restart, with what "again" would need afterwards. */
interface UndoRun extends Run {
  config: TestConfig;
  customText: string;
}

const PLAIN: RunContext = { kind: { type: "test" }, routineStep: null };

function newRunId(): string {
  return crypto.randomUUID();
}

/** Without a clock, a timed test becomes a set of words to finish. */
export function untimed(config: TestConfig, noClock: boolean): TestConfig {
  return noClock && config.contentType === "words" && config.mode === "time"
    ? { ...config, mode: "words", modeValue: 25 }
    : config;
}

function promptFor(
  config: TestConfig,
  kind: RunKind,
  prefs: Prefs,
  customText: string,
): Prompt {
  if (kind.type === "challenge") {
    const { seed, lowercase, symbols } = kind.challenge;
    if (config.contentType === "code") {
      return symbols
        ? symbolPrompt(config.codeLanguage ?? "python3", seed)
        : generatePrompt(config, seed);
    }
    const prompt = generatePrompt(config, seed);
    return lowercase ? lowercasePrompt(prompt) : prompt;
  }
  const seed = createPromptSeed();
  if (kind.type === "practice") {
    return generatePrompt(
      config,
      seed,
      undefined,
      practiceWords(kind.keys, seed).join(" "),
    );
  }
  if (config.contentType === "code") {
    return prefs.codePick === "symbols"
      ? symbolPrompt(config.codeLanguage ?? "python3", seed)
      : generatePrompt(config, seed);
  }
  const prompt = generatePrompt(
    config,
    config.contentType === "quote"
      ? pickQuote(prefs.quotePick, seed, new Date())
      : seed,
    undefined,
    kind.type === "pack" ? packText(kind.pack, seed) : customText,
  );
  return prefs.lowercase ? lowercasePrompt(prompt) : prompt;
}

function buildRun(
  requested: TestConfig,
  context: RunContext,
  prefs: Prefs,
  customText: string,
): Run {
  const { kind } = context;
  const config = untimed(
    kind.type === "practice" || kind.type === "pack"
      ? { ...requested, contentType: "custom", language: "en" }
      : requested,
    prefs.noClock && kind.type !== "challenge",
  );
  const prompt = promptFor(config, kind, prefs, customText);
  const effectiveConfig: TestConfig =
    config.contentType === "words"
      ? config
      : {
          ...config,
          mode: "words",
          modeValue: prompt.words.length,
          punctuation: false,
          numbers: false,
          language: prompt.language,
        };
  return {
    ...context,
    state: createTypingState(effectiveConfig, prompt, newRunId()),
  };
}

function routineRun(
  step: number,
  config: TestConfig,
  prefs: Prefs,
  owner: string,
): Run {
  if (step === 0) {
    return buildRun(
      { ...config, contentType: "quote", language: "en" },
      { kind: { type: "test" }, routineStep: 0 },
      { ...prefs, quotePick: "today" },
      "",
    );
  }
  if (step === 1) {
    return buildRun(
      {
        ...config,
        contentType: "words",
        mode: "time",
        modeValue: 30,
        punctuation: false,
        numbers: false,
        errorPolicy: "normal",
      },
      { kind: { type: "test" }, routineStep: 1 },
      prefs,
      "",
    );
  }
  return buildRun(
    config,
    {
      kind: { type: "practice", keys: routineKeys(owner) },
      routineStep: 2,
    },
    prefs,
    "",
  );
}

/** A challenge link is used once; a reload should not start it again. */
function forgetHash(): void {
  if (window.location.hash.startsWith("#race=")) {
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname,
    );
  }
}

/** Someone with no hard keys yet still gets a useful last step. */
function routineKeys(owner: string): readonly string[] {
  const keys = weakKeys(owner, new Date()).map(({ key }) => key);
  return keys.length > 0 ? keys : ["b", "p", "v"];
}

function makeInitialRun(owner: string): Run {
  const config = loadTestConfig();
  const prefs = loadPrefs();
  const challenge = readChallenge(window.location.hash);
  if (challenge !== null) {
    return buildRun(
      challenge.config,
      { kind: { type: "challenge", challenge }, routineStep: null },
      prefs,
      "",
    );
  }
  const intent = peekIntent();
  if (intent?.type === "routine") {
    const done = routineDone(owner, new Date());
    return routineRun(done % ROUTINE_STEPS, config, prefs, owner);
  }
  if (intent?.type === "practice") {
    return buildRun(
      config,
      { kind: { type: "practice", keys: intent.keys }, routineStep: null },
      prefs,
      "",
    );
  }
  return buildRun(config, PLAIN, prefs, "");
}

export function useTypingSession(prefs: Prefs) {
  const auth = useAuth();
  const owner = auth.user?.id ?? "guest";
  const [firstRun] = useState(() => makeInitialRun(owner));
  const [state, dispatch] = useReducer(typingReducer, firstRun.state);
  const [context, setContext] = useState<RunContext>(firstRun);
  const [config, setConfig] = useState(loadTestConfig);
  const [undoRun, setUndoRun] = useState<UndoRun | null>(null);
  const [displayNow, setDisplayNow] = useState(() => performance.now());
  const [saveStatus, setSaveStatus] = useState<ResultSaveStatus>("idle");
  const [comparison, setComparison] = useState<RunComparison | null>(null);
  const [accountBests, setAccountBests] = useState<
    ReadonlyMap<string, number>
  >(new Map());
  const persistedId = useRef<string | null>(null);
  const rememberedId = useRef<string | null>(null);
  const customText = useRef("");

  useEffect(() => {
    clearIntent();
    forgetHash();
  }, []);

  const act = useCallback(
    (
      type: "start" | "backspace" | "deleteWordBackward" | "pause",
    ) => {
      dispatch({ type, now: performance.now(), wallNow: Date.now() });
    },
    [],
  );
  const insert = useCallback((graphemes: readonly string[]) => {
    setUndoRun(null);
    dispatch({
      type: "insertBatch",
      graphemes,
      now: performance.now(),
      wallNow: Date.now(),
    });
  }, []);
  const start = useCallback(() => act("start"), [act]);
  const backspace = useCallback(() => act("backspace"), [act]);
  const deleteWordBackward = useCallback(
    () => act("deleteWordBackward"),
    [act],
  );
  const pause = useCallback(() => act("pause"), [act]);

  const begin = useCallback(
    (run: Run, previousText: string = customText.current) => {
      const typed =
        state.committedWords.length > 0 || state.currentInput.length > 2;
      const now = performance.now();
      setUndoRun(
        state.status === "running" && typed
          ? {
              ...context,
              config,
              customText: previousText,
              state: { ...state, pausedAt: state.pausedAt ?? now },
            }
          : null,
      );
      persistedId.current = null;
      setSaveStatus("idle");
      setComparison(null);
      setContext({ kind: run.kind, routineStep: run.routineStep });
      dispatch({
        type: "restart",
        runId: run.state.runId,
        config: run.state.config,
        prompt: run.state.prompt,
      });
    },
    [config, context, state],
  );

  // A challenge link opened in a tab that is already here.
  useEffect(() => {
    const openChallenge = () => {
      const challenge = readChallenge(window.location.hash);
      if (challenge === null) return;
      begin(
        buildRun(
          challenge.config,
          { kind: { type: "challenge", challenge }, routineStep: null },
          prefs,
          "",
        ),
      );
      forgetHash();
    };
    window.addEventListener("hashchange", openChallenge);
    return () => {
      window.removeEventListener("hashchange", openChallenge);
    };
  }, [begin, prefs]);

  const undo = useCallback(() => {
    if (undoRun === null) return;
    persistedId.current = null;
    customText.current = undoRun.customText;
    setConfig(undoRun.config);
    saveTestConfig(undoRun.config);
    setSaveStatus("idle");
    setComparison(null);
    setContext({ kind: undoRun.kind, routineStep: undoRun.routineStep });
    dispatch({ type: "restore", state: undoRun.state });
    setUndoRun(null);
  }, [undoRun]);

  const restart = useCallback(() => {
    if (context.routineStep !== null) {
      begin(routineRun(context.routineStep, config, prefs, owner));
      return;
    }
    if (context.kind.type === "challenge") {
      begin(
        buildRun(context.kind.challenge.config, context, prefs, ""),
      );
      return;
    }
    const custom =
      state.config.contentType === "custom" && context.kind.type === "test";
    begin(
      buildRun(
        custom ? state.config : config,
        context,
        prefs,
        customText.current,
      ),
    );
  }, [begin, config, context, owner, prefs, state.config]);

  /** Starts a plain test with new settings, and remembers them. */
  const changeConfig = useCallback(
    (next: TestConfig, nextCustomText?: string, nextPrefs: Prefs = prefs) => {
      const previousText = customText.current;
      customText.current =
        next.contentType === "custom"
          ? (nextCustomText ?? customText.current)
          : "";
      const run = buildRun(next, PLAIN, nextPrefs, customText.current);
      // Someone's own text is for this tab only, so there is nothing to keep.
      if (next.contentType !== "custom") {
        saveTestConfig(next);
        setConfig(next);
      }
      begin(run, previousText);
    },
    [begin, prefs],
  );

  /** Applies a setting to whatever is being typed now, without leaving it. */
  const reconfigure = useCallback(
    (next: TestConfig, nextPrefs: Prefs) => {
      const custom = state.config.contentType === "custom";
      if (!custom) {
        changeConfig(next, undefined, nextPrefs);
        return;
      }
      saveTestConfig(next);
      setConfig(next);
      begin(
        buildRun(
          context.kind.type === "test"
            ? { ...next, contentType: "custom" }
            : next,
          context,
          nextPrefs,
          customText.current,
        ),
      );
    },
    [begin, changeConfig, context, state.config.contentType],
  );

  const startKind = useCallback(
    (kind: RunKind) => {
      begin(buildRun(config, { kind, routineStep: null }, prefs, ""));
    },
    [begin, config, prefs],
  );

  const startRoutineStep = useCallback(
    (step: number) => {
      begin(routineRun(step, config, prefs, owner));
    },
    [begin, config, owner, prefs],
  );

  /** Back to the everyday test after practice, a pack, or a challenge. */
  const leaveKind = useCallback(() => {
    begin(buildRun(config, PLAIN, prefs, ""));
  }, [begin, config, prefs]);

  useEffect(() => {
    if (
      state.config.contentType === "words" &&
      state.config.mode === "time" &&
      state.prompt.words.length - state.wordIndex < 60
    ) {
      const longer = extendPrompt(state.prompt, state.config);
      dispatch({
        type: "extendPrompt",
        prompt:
          state.prompt.lowercase === true ? lowercasePrompt(longer) : longer,
      });
    }
  }, [state.config, state.prompt, state.wordIndex]);

  const ticking = state.status === "running" && state.pausedAt === null;
  useEffect(() => {
    if (!ticking) {
      return;
    }

    let frame = 0;
    let lastDisplay = 0;
    const renderClock = (now: number) => {
      if (now - lastDisplay >= 100) {
        lastDisplay = now;
        setDisplayNow(now);
      }
      if (state.deadline !== null && now >= state.deadline) {
        dispatch({ type: "tick", now, wallNow: Date.now() });
        return;
      }
      frame = requestAnimationFrame(renderClock);
    };
    frame = requestAnimationFrame(renderClock);

    const delay =
      state.deadline === null
        ? 0
        : Math.max(0, Math.min(2_147_483_647, state.deadline - performance.now()));
    const deadlineTimer = window.setTimeout(() => {
      dispatch({
        type: "tick",
        now: performance.now(),
        wallNow: Date.now(),
      });
    }, delay);

    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(deadlineTimer);
    };
  }, [state.deadline, ticking]);

  const detail = useMemo<RunDetail | null>(
    () =>
      state.result === null
        ? null
        : buildRunDetail(state, state.result.paceBuckets),
    // The other parts of a finished run never change after its result exists.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.result],
  );

  // Practice memory: hard keys, days, and the inside of this run.
  useEffect(() => {
    const { result } = state;
    if (
      result === null ||
      detail === null ||
      rememberedId.current === result.clientResultId ||
      !isResultSaveEligible(result)
    ) {
      return;
    }
    rememberedId.current = result.clientResultId;
    const now = new Date();
    rememberRun(
      owner,
      { durationMs: result.durationMs, detail, events: state.inputEvents },
      now,
    );
    // Someone's own text stays in the tab, so its words are never stored.
    if (result.contentType !== "custom") {
      saveRunDetail(owner, result.clientResultId, detail);
    }
    if (context.routineStep !== null) {
      finishRoutineStep(owner, context.routineStep, now);
    }
  }, [context.routineStep, detail, owner, state]);

  useEffect(() => {
    const result = state.result;
    if (result === null || persistedId.current === result.clientResultId) {
      return;
    }
    persistedId.current = result.clientResultId;
    const resultId = result.clientResultId;
    if (context.kind.type === "practice") {
      // Practice rounds are built from hard keys, so their scores would only
      // mislead next to ordinary tests. The practice itself still counts,
      // and it reads as practice however short it was.
      void Promise.resolve().then(() => {
        if (persistedId.current === resultId) {
          setSaveStatus("practice");
        }
      });
      return;
    }
    if (!isResultSaveEligible(result)) {
      void Promise.resolve().then(() => {
        if (persistedId.current === resultId) {
          setSaveStatus("too-short");
        }
      });
      return;
    }
    const accountUser = auth.user;
    const persistence =
      accountUser === null
        ? Promise.resolve().then(() => {
            const earlier = loadGuestResults();
            const saved = saveGuestResult(result);
            if (saved.ok && persistedId.current === resultId) {
              setComparison(compareWithEarlier(result, earlier));
            }
            return saved.ok ? ("saved" as const) : ("unavailable" as const);
          })
        : saveAccountResult(result).then(
            () => {
              window.dispatchEvent(new Event(SERVER_REACHED_EVENT));
              if (result.contentType === "words") {
                // A nicety: when the summary is unreachable, say nothing.
                void loadAccountSummary().then(
                  (summary) => {
                    if (persistedId.current === resultId) {
                      setComparison(
                        compareWithSummary(
                          result,
                          summary,
                          accountBests.get(recordKey(result)),
                        ),
                      );
                    }
                    setAccountBests(bestsFromSummary(summary));
                  },
                  () => undefined,
                );
              }
              return "saved" as const;
            },
            (error: unknown) => {
              if (!isRetryableApiError(error)) {
                return "unavailable" as const;
              }
              const outcome = queueAccountResult(accountUser.id, result);
              return outcome === "queued" || outcome === "duplicate"
                ? ("queued" as const)
                : ("unavailable" as const);
            },
          );
    void persistence.then((nextStatus) => {
      if (persistedId.current === resultId) {
        setSaveStatus(nextStatus);
      }
    });
  }, [accountBests, auth.user, context.kind.type, state.result]);

  useEffect(() => {
    if (auth.user === null) return undefined;
    let current = true;
    void loadAccountSummary().then(
      (summary) => {
        if (current) setAccountBests(bestsFromSummary(summary));
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [auth.user]);

  /** The score to race: a friend's, or the best of exactly this test. */
  const rival = useMemo(() => {
    if (context.kind.type === "challenge") return context.kind.challenge.wpm;
    if (state.config.contentType !== "words") return null;
    const key = recordKeyForRun(state.config, state.prompt);
    return auth.user === null
      ? bestAmong(loadGuestResults(), key, state.runId)
      : (accountBests.get(key) ?? null);
    // A new run is the only moment this can change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountBests, auth.user, context.kind, state.runId]);

  const elapsedMs = useMemo(() => {
    if (state.startedAt === null) {
      return 0;
    }
    const end = state.completedAt ?? state.pausedAt ?? displayNow;
    return Math.max(0, end - state.startedAt);
  }, [displayNow, state.completedAt, state.pausedAt, state.startedAt]);

  const remainingMs =
    state.config.mode === "time"
      ? Math.max(0, state.config.modeValue * 1_000 - elapsedMs)
      : null;

  return {
    state,
    config,
    context,
    detail,
    rival,
    owner,
    elapsedMs,
    remainingMs,
    saveStatus,
    comparison,
    canUndo: undoRun !== null,
    insert,
    start,
    backspace,
    deleteWordBackward,
    pause,
    undo,
    restart,
    changeConfig,
    reconfigure,
    startKind,
    startRoutineStep,
    leaveKind,
  };
}
