import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { Link } from "react-router";

import { useAuth } from "../account/auth-context";
import { segmentGraphemes } from "../typing/inputAdapter";
import { FingerLegend, Keyboard } from "../typing/Keyboard";
import { usePrefs } from "../typing/prefs";
import { PromptView } from "../typing/PromptView";
import { createTypingState, typingReducer } from "../typing/reducer";
import { TypingCapture } from "../typing/TypingCapture";
import type { TestConfig, TypingState } from "../typing/types";
import { FIRST_STEPS } from "./firstSteps";
import { loadFirstStep, rememberRun, saveFirstStep } from "./practiceStore";
import { buildRunDetail, keyName } from "./runDetail";

function stepState(step: number): TypingState {
  const words = FIRST_STEPS[step]?.words ?? [];
  const config: TestConfig = {
    mode: "words",
    modeValue: words.length,
    punctuation: false,
    numbers: false,
    contentType: "custom",
    language: "en",
    errorPolicy: "normal",
  };
  return createTypingState(
    config,
    {
      id: `first-step-${String(step)}`,
      seed: step,
      wordListVersion: "custom-v1",
      generatorVersion: 1,
      language: "en",
      words,
    },
    crypto.randomUUID(),
  );
}

const DOUBLE_TAP_MS = 110;
/** Keys still in flight when a step ends must not start the next one. */
const DONE_GUARD_MS = 900;
const ignore = () => undefined;

/** Seven untimed rounds for people who have never learned to type. */
export function FirstStepsPage() {
  const auth = useAuth();
  const owner = auth.user?.id ?? "guest";
  const [prefs] = usePrefs();
  const [step, setStep] = useState(() =>
    Math.min(loadFirstStep(owner), FIRST_STEPS.length - 1),
  );
  const [state, dispatch] = useReducer(typingReducer, step, stepState);
  const [focused, setFocused] = useState(false);
  const [tip, setTip] = useState("");
  const captureRef = useRef<HTMLTextAreaElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const remembered = useRef<string | null>(null);
  const lastTap = useRef({ key: "", at: 0 });

  const current = FIRST_STEPS[step];
  const words = state.prompt.words;
  const target = segmentGraphemes(words[state.wordIndex] ?? "", "en");
  const wrongAt = state.currentInput.findIndex(
    (typed, index) => typed !== target[index],
  );
  const wanted = target[state.currentInput.length] ?? " ";
  const next =
    state.status === "completed" ? null : wrongAt >= 0 ? "\b" : wanted;
  const last = step === FIRST_STEPS.length - 1;

  const now = () => ({ now: performance.now(), wallNow: Date.now() });
  const insert = useCallback(
    (graphemes: readonly string[]) => {
      const [typed = ""] = graphemes;
      const at = performance.now();
      const repeat =
        lastTap.current.key === typed && at - lastTap.current.at < DOUBLE_TAP_MS;
      lastTap.current = { key: typed, at };
      if (prefs.ignoreDoubleTaps && repeat) return;
      // One thing at a time: a wrong letter waits until it is taken back.
      if (wrongAt >= 0) return;
      if (typed === " " && wanted !== " ") {
        setTip(
          state.currentInput.length === 0
            ? ""
            : `Finish the word first. Next is ${wanted}.`,
        );
        return;
      }
      setTip(
        typed === wanted
          ? ""
          : typed.toLowerCase() === wanted
            ? "Right key, but a capital. Turn off Caps Lock, press Backspace, and try again."
            : `That was ${/^[aefhilmnorsx]$/u.test(typed) ? "an" : "a"} ${keyName(typed)}. Press Backspace, then ${wanted === " " ? "press space" : `type ${wanted}`}.`,
      );
      dispatch({ type: "insert", grapheme: typed, ...now() });
    },
    [prefs.ignoreDoubleTaps, state.currentInput.length, wanted, wrongAt],
  );
  const back = useCallback(() => {
    setTip("");
    dispatch({ type: "backspace", ...now() });
  }, []);

  const open = (index: number) => {
    const fresh = stepState(index);
    setStep(index);
    setTip("");
    dispatch({
      type: "restart",
      runId: fresh.runId,
      config: fresh.config,
      prompt: fresh.prompt,
    });
    requestAnimationFrame(() => {
      captureRef.current?.focus({ preventScroll: true });
    });
  };

  useEffect(() => {
    const { result } = state;
    if (result === null || remembered.current === state.runId) return;
    remembered.current = state.runId;
    rememberRun(
      owner,
      {
        durationMs: result.durationMs,
        detail: buildRunDetail(state, result.paceBuckets),
        events: state.inputEvents,
      },
      new Date(),
    );
    saveFirstStep(owner, Math.min(step + 1, FIRST_STEPS.length));
  }, [owner, state, step]);

  const completed = state.status === "completed";
  useEffect(() => {
    if (!completed) return undefined;
    const timer = window.setTimeout(() => {
      nextRef.current?.focus({ preventScroll: true });
    }, DONE_GUARD_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [completed]);

  return (
    <main
      className="page typing-page first-steps"
      onClick={(event) => {
        if (
          event.target instanceof Element &&
          event.target.closest("button, a") === null
        ) {
          captureRef.current?.focus({ preventScroll: true });
        }
      }}
    >
      <div className="first-steps-top">
        <h1>First steps</h1>
        <span className="soft">
          Step {step + 1} of {FIRST_STEPS.length}: {current?.title}
        </span>
        <Link to="/">Skip to normal tests</Link>
      </div>
      {state.status === "completed" && state.result !== null ? (
        <section className="step-done">
          <h2>{last ? "You have met every letter" : "Step done"}</h2>
          <p className="lead" role="status">
            {Math.round(state.result.accuracy)}% accurate.{" "}
            {last
              ? "Short daily tests will make them easy."
              : "Speed comes later, by itself."}
          </p>
          <div className="button-row">
            {last ? (
              <>
                <Link className="button button--main" to="/">
                  take a normal test
                </Link>
                <button
                  type="button"
                  className="button"
                  onClick={() => {
                    open(0);
                  }}
                >
                  start again from step 1
                </button>
              </>
            ) : (
              <button
                ref={nextRef}
                type="button"
                className="button button--main"
                onClick={() => {
                  open(step + 1);
                }}
              >
                next: {FIRST_STEPS[step + 1]?.title}
              </button>
            )}
            <button
              type="button"
              className="button"
              onClick={() => {
                open(step);
              }}
            >
              do this step again
            </button>
          </div>
        </section>
      ) : (
        <>
          <div className="count-row">
            <span>
              <b>{Math.min(state.wordIndex + 1, words.length)}</b>of{" "}
              {words.length} words
            </span>
            <span className="hint">No clock. Any fingers are fine.</span>
          </div>
          <div className="prompt-frame">
            <PromptView
              key={state.runId}
              state={state}
              captureRef={captureRef}
              captureFocused={focused}
              compositionText=""
              glide={prefs.glidingCursor}
            />
          </div>
          <p id="step-tip" className="step-tip" role="status">
            {tip !== ""
              ? tip
              : !focused
                ? "Click here, then type"
                : state.status === "ready"
                  ? `Find ${keyName(wanted)} on your keyboard and press it.`
                  : ""}
          </p>
          <p id="step-target" className="sr-only" aria-live="polite">
            Type this word: {words[state.wordIndex]}
          </p>
        </>
      )}
      <div className="keyboard-area">
        <Keyboard
          next={next}
          digits
          fingers
          label={
            next === null
              ? "Keyboard, colored by finger"
              : `Keyboard, colored by finger. Next key: ${next === "\b" ? "backspace" : keyName(next)}`
          }
        />
      </div>
      <FingerLegend />
      {state.status === "completed" ? null : (
        <TypingCapture
          key={state.runId}
          captureRef={captureRef}
          status={state.status}
          runId={state.runId}
          currentWordId="step-target"
          instructionsId="step-tip"
          onInsert={insert}
          onStart={ignore}
          onBackspace={back}
          onDeleteWordBackward={back}
          onCompositionChange={ignore}
          onFocusChange={(isFocused) => {
            setFocused(isFocused);
            if (!isFocused) dispatch({ type: "pause", ...now() });
          }}
          onRestart={() => {
            open(step);
          }}
          onNavigateToRestart={() => {
            document
              .querySelector<HTMLElement>(".first-steps-top a")
              ?.focus({ preventScroll: true });
          }}
          onNotice={setTip}
        />
      )}
    </main>
  );
}
