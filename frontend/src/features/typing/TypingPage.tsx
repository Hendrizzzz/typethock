import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link, useInRouterContext } from "react-router";

import { FIRST_STEPS } from "../practice/firstSteps";
import { loadFirstStep } from "../practice/practiceStore";
import { FingerLegend, Keyboard } from "./Keyboard";
import { needsNumberRow } from "./keyboardLayout";
import { segmentGraphemes } from "./inputAdapter";
import type { PackId } from "./packs";
import { usePrefs, type Prefs } from "./prefs";
import { PromptView } from "./PromptView";
import { ResultsView } from "./ResultsView";
import { leadingCodeIndentation, typableTarget } from "./targetText";
import { TestControls, type TestName } from "./TestControls";
import { TextChooser } from "./TextChooser";
import { TypingCapture } from "./TypingCapture";
import {
  playKeystroke,
  primeKeyboardSound,
  type KeystrokeSoundKind,
} from "./keyboardSound";
import {
  loadGuestResults,
  loadKeyboardSound,
  saveKeyboardSound,
  type KeyboardSoundPrefs,
} from "./storage";
import type { TestConfig, TypingState } from "./types";
import { useTypingSession } from "./useTypingSession";

const MODIFIER_KEYS = new Set([
  "Alt",
  "AltGraph",
  "CapsLock",
  "Control",
  "Fn",
  "FnLock",
  "Hyper",
  "Meta",
  "NumLock",
  "OS",
  "Scroll",
  "ScrollLock",
  "Shift",
  "Super",
  "Symbol",
  "SymbolLock",
]);

/** Ten keys this quickly means nobody is looking for keys. */
const FLOW_KEYS = 10;
const FLOW_MS = 2_700;
/** A pause this long may mean someone is looking for one. */
const FLOW_BREAK_MS = 2_000;
const DOUBLE_TAP_MS = 110;
/** Keys still in flight when a test ends must not skip the result. */
const RESULT_GUARD_MS = 900;

/** The character that would be right to press now. */
function nextCharacter(state: TypingState): string | null {
  if (state.status === "completed") return null;
  const target = segmentGraphemes(
    typableTarget(
      state.prompt.words[state.wordIndex] ?? "",
      state.config.contentType,
    ),
    state.prompt.language,
  );
  if (
    state.config.errorPolicy === "strict" &&
    state.currentInput.some((typed, index) => typed !== target[index])
  ) {
    return "\b";
  }
  return (
    target[state.currentInput.length] ??
    (state.config.contentType === "code" ? "\n" : " ")
  );
}

/** Letters that would count if the test ended now. */
function lettersSoFar(state: TypingState): number {
  const current = typableTarget(
    state.prompt.words[state.wordIndex] ?? "",
    state.config.contentType,
  );
  return state.committedWords.reduce(
    (total, input, index) =>
      input.join("") ===
      typableTarget(state.prompt.words[index] ?? "", state.config.contentType)
        ? total + input.length + 1
        : total,
    current.startsWith(state.currentInput.join(""))
      ? state.currentInput.length
      : 0,
  );
}

function SafeLink(props: {
  to: string;
  className?: string;
  children: ReactNode;
}) {
  return useInRouterContext() ? (
    // Keeping focus where it is means nothing shifts under the pointer.
    <Link
      {...props}
      onPointerDown={(event) => {
        event.preventDefault();
      }}
      onMouseDown={(event) => {
        event.preventDefault();
      }}
    />
  ) : null;
}

export function TypingPage() {
  const [prefs, updatePrefs] = usePrefs();
  const {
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
    canUndo,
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
  } = useTypingSession(prefs);
  const captureRef = useRef<HTMLTextAreaElement>(null);
  const firstControlRef = useRef<HTMLButtonElement>(null);
  const restartButtonRef = useRef<HTMLButtonElement>(null);
  const [notice, setNotice] = useState("");
  const [compositionText, setCompositionText] = useState("");
  const [captureFocused, setCaptureFocused] = useState(false);
  const [chooserOpen, setChooserOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [firstStep] = useState(() => loadFirstStep(owner));
  const [newHere] = useState(
    () => loadGuestResults().length === 0 && firstStep === 0,
  );
  const stepsLink = newHere
    ? "New to typing? Start here"
    : firstStep > 0 && firstStep < FIRST_STEPS.length
      ? "Continue First steps"
      : null;
  const [sound, setSound] = useState<KeyboardSoundPrefs>(() =>
    loadKeyboardSound(),
  );
  const updateSound = useCallback((next: KeyboardSoundPrefs) => {
    setSound(next);
    saveKeyboardSound(next);
  }, []);

  // On a phone, tapping the words clears the way for its keyboard.
  const [tapped, setTapped] = useState(false);
  const { status } = state;
  const paused = state.pausedAt !== null && status === "running";
  const running = status === "running" && !paused;
  const codeMode = state.config.contentType === "code";

  // A pointer left resting on the page must not keep the controls lit while
  // typing; only actually moving it brings them back.
  const [pointerAwake, setPointerAwake] = useState(false);
  const lastPointer = useRef<{ x: number; y: number } | null>(null);
  const quiet = running && !pointerAwake && !optionsOpen;
  const compact = tapped && captureFocused && !optionsOpen && !chooserOpen;
  useEffect(() => {
    document.documentElement.toggleAttribute(
      "data-compact",
      compact && status !== "completed",
    );
    return () => {
      document.documentElement.removeAttribute("data-compact");
    };
  }, [compact, status]);
  useEffect(() => {
    document.documentElement.toggleAttribute("data-typing", quiet);
    return () => {
      document.documentElement.removeAttribute("data-typing");
    };
  }, [quiet]);

  // The drawn keyboard steps aside for people typing without it.
  const [inFlow, setInFlow] = useState(false);
  const [pressed, setPressed] = useState("");
  const beats = useRef<number[]>([]);
  const flowTimer = useRef(0);
  const pressTimer = useRef(0);
  useEffect(
    () => () => {
      clearTimeout(flowTimer.current);
      clearTimeout(pressTimer.current);
    },
    [],
  );
  const noteKey = useCallback(() => {
    const now = performance.now();
    beats.current = [...beats.current, now].slice(-FLOW_KEYS);
    const first = beats.current[0] ?? now;
    if (beats.current.length === FLOW_KEYS && now - first < FLOW_MS) {
      setInFlow(true);
    }
    clearTimeout(flowTimer.current);
    flowTimer.current = window.setTimeout(() => {
      beats.current = [];
      setInFlow(false);
    }, FLOW_BREAK_MS);
  }, []);

  const handleKeystroke = useCallback(
    (kind: KeystrokeSoundKind) => {
      setPointerAwake(false);
      setNotice("");
      noteKey();
      if (sound.enabled) playKeystroke(kind, sound.volume, sound.tone);
    },
    [noteKey, sound],
  );

  const lastTap = useRef({ key: "", at: 0 });
  const handleInsert = useCallback(
    (graphemes: readonly string[]) => {
      const [key = ""] = graphemes;
      const now = performance.now();
      if (prefs.ignoreDoubleTaps && graphemes.length === 1) {
        const repeat =
          lastTap.current.key === key &&
          now - lastTap.current.at < DOUBLE_TAP_MS;
        lastTap.current = { key, at: now };
        if (repeat) return;
      }
      insert(graphemes);
      if (prefs.keyboard && !inFlow) {
        setPressed(key);
        clearTimeout(pressTimer.current);
        pressTimer.current = window.setTimeout(() => {
          setPressed("");
        }, 90);
      }
    },
    [inFlow, insert, prefs.ignoreDoubleTaps, prefs.keyboard],
  );

  const currentWord = state.prompt.words[state.wordIndex] ?? "";
  const leadingSpaceCount = leadingCodeIndentation(currentWord);
  const currentTypableTarget = typableTarget(
    currentWord,
    state.config.contentType,
  );

  const focusCapture = useCallback(() => {
    requestAnimationFrame(() => {
      captureRef.current?.focus({ preventScroll: true });
    });
  }, []);

  const restartAndFocus = useCallback(() => {
    restart();
    focusCapture();
  }, [focusCapture, restart]);

  const finishedAt = useRef(0);
  const resultsRef = useRef<HTMLElement>(null);
  const restartFromKeyboard = useCallback(() => {
    if (
      status === "completed" &&
      performance.now() - finishedAt.current < RESULT_GUARD_MS
    ) {
      return;
    }
    restartAndFocus();
  }, [restartAndFocus, status]);

  useEffect(() => {
    if (status !== "completed") {
      return undefined;
    }
    finishedAt.current = performance.now();
    // Leaving the typing field also puts a phone's keyboard away.
    resultsRef.current?.focus({ preventScroll: true });
    return undefined;
  }, [status]);

  useEffect(() => {
    if (status !== "completed") {
      return undefined;
    }

    const handleCompletedEnter = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        document.querySelector(".share") !== null
      ) {
        return;
      }
      if (
        event.target === resultsRef.current &&
        event.key !== "Tab" &&
        performance.now() - finishedAt.current < RESULT_GUARD_MS
      ) {
        // Without this, a last stray space would scroll the page.
        event.preventDefault();
        return;
      }
      if (
        (event.key !== "Enter" && event.key !== "Escape") ||
        event.repeat ||
        event.isComposing ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey
      ) {
        return;
      }

      const target = event.target;
      if (
        event.key === "Enter" &&
        target instanceof Element &&
        target.closest(
          'button, a[href], textarea, select, input:not([type="range"]), [contenteditable="true"]',
        ) !== null
      ) {
        return;
      }

      event.preventDefault();
      restartFromKeyboard();
    };

    window.addEventListener("keydown", handleCompletedEnter);
    return () => {
      window.removeEventListener("keydown", handleCompletedEnter);
    };
  }, [restartFromKeyboard, status]);

  useEffect(() => {
    if (status === "completed" || chooserOpen || optionsOpen) {
      return undefined;
    }

    const recoverTypingFocus = (event: KeyboardEvent) => {
      const activeElement = document.activeElement;
      if (
        event.code === "Space" &&
        (activeElement === document.body ||
          activeElement === document.documentElement)
      ) {
        event.preventDefault();
        return;
      }
      if (
        event.defaultPrevented ||
        captureRef.current === document.activeElement ||
        event.ctrlKey ||
        event.metaKey ||
        MODIFIER_KEYS.has(event.key) ||
        event.key.startsWith("Arrow") ||
        ["Enter", "Escape", " ", "Tab"].includes(event.key)
      ) {
        return;
      }
      if (
        activeElement instanceof Element &&
        activeElement.matches(
          'input, textarea, select, [contenteditable="true"]',
        )
      ) {
        return;
      }

      captureRef.current?.focus({ preventScroll: true });
      event.preventDefault();
      setNotice("Ready. Press that key again.");
    };

    document.addEventListener("keydown", recoverTypingFocus);
    return () => {
      document.removeEventListener("keydown", recoverTypingFocus);
    };
  }, [chooserOpen, optionsOpen, status]);

  const changeTest = () => {
    if (context.kind.type === "test" && context.routineStep === null) {
      restart();
    } else {
      leaveKind();
    }
    requestAnimationFrame(() => {
      firstControlRef.current?.focus({ preventScroll: true });
    });
  };

  const chosenPack: PackId | null =
    context.kind.type === "pack" ? context.kind.pack : null;
  // A challenge or routine step has settings of its own; show those.
  const shownConfig =
    (context.kind.type === "challenge" || context.routineStep !== null) &&
    state.config.contentType === "words"
      ? state.config
      : config;
  const active: TestName | null = chooserOpen
    ? "custom"
    : context.kind.type === "practice"
      ? null
      : state.config.contentType === "words"
        ? shownConfig.mode
        : state.config.contentType;

  const applyTest = (next: TestConfig) => {
    setNotice("");
    setChooserOpen(false);
    changeConfig(next);
    focusCapture();
  };
  const applyConfig = (next: TestConfig, change: Partial<Prefs> = {}) => {
    const nextPrefs = { ...prefs, ...change };
    setNotice("");
    updatePrefs(change);
    if (!chooserOpen) reconfigure(next, nextPrefs);
    if (!optionsOpen) focusCapture();
  };

  const next = nextCharacter(state);
  const digits = useMemo(
    () =>
      state.config.errorPolicy === "strict" ||
      needsNumberRow(state.prompt.words.slice(0, 300).join(" ")),
    [state.config.errorPolicy, state.prompt.words],
  );
  const racing =
    (prefs.raceBest ||
      context.routineStep === 1 ||
      context.kind.type === "challenge") &&
    rival !== null &&
    !codeMode;

  const seconds = Math.ceil(
    (remainingMs ?? state.config.modeValue * 1_000) / 1_000,
  );
  const total = state.prompt.words.length;
  const unit = codeMode ? "line" : "word";
  const count =
    state.config.mode === "time"
      ? seconds
      : Math.min(state.wordIndex + 1, total);
  const countUnit =
    state.config.mode === "time"
      ? status === "ready"
        ? "seconds"
        : "seconds left"
      : `of ${String(total)} ${unit}s`;
  // Once a second is enough; a faster number would pull the eye.
  const wholeSeconds = Math.floor(elapsedMs / 1_000);
  const [live, setLive] = useState({ second: 0, wpm: 0 });
  if (prefs.liveSpeed && running && live.second !== wholeSeconds) {
    setLive({
      second: wholeSeconds,
      wpm: Math.round(
        lettersSoFar(state) / 5 / (Math.max(1, wholeSeconds) / 60),
      ),
    });
  }
  const liveWpm =
    prefs.liveSpeed && status === "running" && wholeSeconds >= 2
      ? live.wpm
      : null;

  const routineName =
    context.routineStep === null
      ? ""
      : `Today, ${String(context.routineStep + 1)} of 3. `;
  const challengeHint =
    context.kind.type === "challenge"
      ? `Your friend typed ${String(context.kind.challenge.wpm)} wpm. Same words, your turn.`
      : "";
  const readyHint =
    challengeHint !== ""
      ? challengeHint
      : codeMode
        ? "Press Enter after each line. Indents are done for you."
        : context.kind.type === "practice"
          ? "No clock. Accuracy comes first."
          : context.routineStep === 1 && rival !== null
            ? `Race your best, ${String(Math.round(rival))} wpm.`
            : state.config.contentType === "quote" &&
                (prefs.quotePick === "today" || context.routineStep === 0)
              ? "Everyone gets this one today."
              : "";
  const hint =
    notice !== ""
      ? notice
      : status !== "ready" || canUndo
        ? ""
        : routineName + (readyHint === "" ? "Start typing" : readyHint);

  if (status === "completed" && state.result !== null && detail !== null) {
    return (
      <main ref={resultsRef} tabIndex={-1} className="page results-page">
        <ResultsView
          result={state.result}
          detail={detail}
          context={context}
          prompt={state.prompt}
          careful={prefs.noClock}
          rival={rival}
          saveStatus={saveStatus}
          comparison={comparison}
          restartButtonRef={restartButtonRef}
          onRestart={restartAndFocus}
          onChangeTest={changeTest}
          onPractice={(keys) => {
            startKind({ type: "practice", keys });
            focusCapture();
          }}
          onRoutineStep={(step) => {
            startRoutineStep(step);
            focusCapture();
          }}
        />
        <p className="sr-only" role="status" aria-live="polite">
          {[
            "Test complete. ",
            String(Math.round(state.result.wpm)),
            " words per minute, ",
            state.result.accuracy.toFixed(1),
            " percent accuracy.",
          ].join("")}
        </p>
      </main>
    );
  }

  function capture() {
    return (
      <TypingCapture
        key={state.runId}
        captureRef={captureRef}
        status={state.status}
        codeMode={codeMode}
        runId={state.runId}
        currentWordId="current-target"
        instructionsId="typing-instructions"
        onInsert={handleInsert}
        onStart={start}
        onBackspace={backspace}
        onDeleteWordBackward={deleteWordBackward}
        onCompositionChange={setCompositionText}
        onFocusChange={(focused) => {
          setCaptureFocused(focused);
          if (!focused) pause();
          else if (sound.enabled) primeKeyboardSound();
        }}
        onRestart={restartFromKeyboard}
        onNavigateToRestart={() => {
          restartButtonRef.current?.focus({ preventScroll: true });
        }}
        onNotice={setNotice}
        onKeystroke={handleKeystroke}
      />
    );
  }

  return (
    <main
      className={[
        "page typing-page",
        `typing-page--${status}`,
        prefs.biggerText ? "has-bigger-text" : "",
        compact ? "is-compact" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      onPointerMove={(event) => {
        // Compare positions: some browsers report no movement values.
        const last = lastPointer.current;
        lastPointer.current = { x: event.clientX, y: event.clientY };
        if (
          event.pointerType !== "touch" &&
          last !== null &&
          Math.abs(event.clientX - last.x) + Math.abs(event.clientY - last.y) > 3
        ) {
          setPointerAwake(true);
        }
      }}
      onClick={(event) => {
        // Anywhere that is not a control counts as "back to typing".
        if (
          !chooserOpen &&
          event.target instanceof Element &&
          event.target.closest("button, a, input, select, textarea, label, .options") === null
        ) {
          captureRef.current?.focus({ preventScroll: true });
        }
      }}
    >
      <h1 className="sr-only">TypeThock typing test</h1>
      <TestControls
        config={shownConfig}
        active={active}
        prefs={prefs}
        sound={sound}
        quiet={quiet}
        practicing={
          context.kind.type === "practice" && !chooserOpen
            ? context.kind.keys
            : undefined
        }
        firstControlRef={firstControlRef}
        onTest={applyTest}
        onConfig={applyConfig}
        onPrefs={updatePrefs}
        onSound={updateSound}
        onCustom={() => {
          setChooserOpen(true);
        }}
        onStopPractice={() => {
          leaveKind();
          focusCapture();
        }}
        footer={<SafeLink to="/first-steps">New to typing? First steps</SafeLink>}
        onOptionsOpen={setOptionsOpen}
        onDone={focusCapture}
      >
        {compact && status === "ready" ? (
          <button
            type="button"
            className="show-settings"
            onMouseDown={(event) => {
              event.preventDefault();
            }}
            onClick={() => {
              setTapped(false);
              captureRef.current?.blur();
            }}
          >
            settings
          </button>
        ) : null}
        {chooserOpen ? null : (
          <button
            ref={restartButtonRef}
            type="button"
            className={quiet ? "restart is-quiet" : "restart"}
            onMouseDown={(event) => {
              if (compact) event.preventDefault();
            }}
            aria-label="Restart test"
            onClick={restartAndFocus}
          >
            restart <kbd>esc</kbd>
          </button>
        )}
      </TestControls>
      {chooserOpen ? (
        <TextChooser
          chosen={chosenPack}
          draft={draft}
          onDraft={setDraft}
          onPack={(pack) => {
            setChooserOpen(false);
            startKind({ type: "pack", pack });
            focusCapture();
          }}
          onText={(text, words) => {
            setChooserOpen(false);
            changeConfig(
              {
                ...config,
                contentType: "custom",
                mode: "words",
                modeValue: words,
                punctuation: false,
                numbers: false,
              },
              text,
            );
            focusCapture();
          }}
          onCancel={() => {
            setChooserOpen(false);
            focusCapture();
          }}
        />
      ) : (
        <>
          <div className="count-row">
            <span aria-hidden="true">
              <b>{count}</b>
              {countUnit}
            </span>
            {liveWpm === null ? null : (
              <strong aria-hidden="true">{liveWpm} wpm</strong>
            )}
            <span className="hint" role="status">
              {canUndo ? (
                <>
                  Started over.{" "}
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      undo();
                      focusCapture();
                    }}
                  >
                    Undo
                  </button>
                </>
              ) : (
                <span className="hint-text">
                  {stepsLink !== null && hint === "Start typing" ? (
                    <SafeLink to="/first-steps" className="new-here">
                      {stepsLink}
                    </SafeLink>
                  ) : null}
                  {hint === "Start typing" && !captureFocused
                    ? "Click anywhere, then type"
                    : hint}
                </span>
              )}
            </span>
          </div>
          <div
            className={[
              "prompt-frame",
              codeMode ? "prompt-frame--code" : "",
              paused ? "is-paused" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            onPointerDown={(event) => {
              if (event.pointerType === "touch") setTapped(true);
            }}
          >
            <PromptView
              key={state.runId}
              state={state}
              captureRef={captureRef}
              captureFocused={captureFocused}
              compositionText={compositionText}
              glide={prefs.glidingCursor}
              rivalCharacters={
                racing ? (rival * 5 * elapsedMs) / 60_000 : null
              }
            />
            {paused ? (
              <p className="paused-note">
                <span>
                  <strong>Paused</strong>
                  <span className="soft">
                    {captureFocused
                      ? "Keep typing to continue"
                      : "Click here to continue"}
                  </span>
                </span>
              </p>
            ) : null}
          </div>
          {codeMode ? (
            <p className="caption">
              <strong>{state.prompt.title}</strong>{" "}
              <span className="soft">{state.prompt.complexity}</span>
            </p>
          ) : state.prompt.attribution === undefined ? null : (
            <p className="caption">
              <a
                href={state.prompt.sourceUrl}
                target="_blank"
                rel="noreferrer noopener"
              >
                <strong>{state.prompt.attribution.split(" · ")[0]}</strong>{" "}
                <span className="soft">
                  {state.prompt.attribution.split(" · ")[1]}
                </span>
                <span className="sr-only"> (opens the source in a new tab)</span>
              </a>
            </p>
          )}
          {status === "ready" ? (
            <div className="touch-start">
              <p>
                <strong>Tap the words to start</strong>
              </p>
              <p className="soft">
                {readyHint === ""
                  ? "You will type with the keyboard on your screen."
                  : readyHint}
              </p>
              {stepsLink !== null && context.kind.type === "test" ? (
                <SafeLink to="/first-steps">{stepsLink}</SafeLink>
              ) : null}
            </div>
          ) : null}
          {prefs.keyboard ? (
            <div
              className={
                inFlow && running && !pointerAwake
                  ? "keyboard-area is-away"
                  : "keyboard-area"
              }
            >
              <Keyboard
                next={next}
                pressed={pressed}
                digits={digits}
                fingers={prefs.fingerColors}
                spanish={state.prompt.language === "es"}
              />
              {prefs.fingerColors ? <FingerLegend /> : null}
            </div>
          ) : null}
          <div className="sr-only">
            <p id="typing-instructions">
              {status === "ready"
                ? "Start typing to begin. Press Tab then Enter to restart. Escape also restarts. Shift plus Tab moves back to the test settings."
                : "Test in progress. The clock stops if you leave; type to continue."}{" "}
              {state.config.errorPolicy === "strict"
                ? "Fix mistakes first is on; later letters stay marked wrong until every mistake is corrected. "
                : ""}
              {state.config.mode === "time"
                ? `${String(state.config.modeValue)} second test.`
                : codeMode
                  ? `${String(total)} line code exercise. Press Enter after each line. Leading indentation is automatic.`
                  : `${String(total)} word test.`}
            </p>
            <p id="current-target" aria-live="polite" aria-atomic="true">
              {codeMode ? (
                <>
                  Current line, automatically indented{" "}
                  {String(leadingSpaceCount)}{" "}
                  {leadingSpaceCount === 1 ? "space" : "spaces"}:{" "}
                  <span lang={state.prompt.language} dir="auto">
                    {currentTypableTarget}
                  </span>
                </>
              ) : (
                <>
                  Current word:{" "}
                  <span lang={state.prompt.language} dir="auto">
                    {currentWord}
                  </span>
                </>
              )}
              .
              {state.config.mode === "words"
                ? ` ${codeMode ? "Line" : "Word"} ${String(state.wordIndex + 1)} of ${String(total)}.`
                : null}
            </p>
            {state.config.mode === "time" ? (
              <p role="timer" aria-live="off" aria-atomic="true">
                {String(seconds)} seconds remaining.
              </p>
            ) : null}
          </div>
        </>
      )}
      {chooserOpen ? null : capture()}
    </main>
  );
}
