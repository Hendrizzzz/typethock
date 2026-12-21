import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";

import { Choice, Switch } from "../../ui/Choice";
import { Icon } from "../../ui/Icon";
import { CODE_LANGUAGES } from "./codeCorpus";
import { playKeystroke, primeKeyboardSound } from "./keyboardSound";
import type { Prefs } from "./prefs";
import type { KeyboardSoundPrefs } from "./storage";
import {
  TIME_VALUES,
  WORD_VALUES,
  type CodeLanguage,
  type TestConfig,
} from "./types";

export type TestName = "time" | "words" | "quote" | "code" | "custom";
const TEST_NAMES: readonly TestName[] = [
  "time",
  "words",
  "quote",
  "code",
  "custom",
];

interface TestControlsProps {
  /** The everyday test settings, even while something else is being typed. */
  config: TestConfig;
  /** Which test type reads as chosen; null during key practice. */
  active: TestName | null;
  prefs: Prefs;
  sound: KeyboardSoundPrefs;
  /** Fades the controls while someone is typing. */
  quiet: boolean;
  /** Keys being practiced, shown as a removable tag. */
  practicing?: readonly string[] | undefined;
  firstControlRef: RefObject<HTMLButtonElement | null>;
  /** Starts a different kind of test. */
  onTest: (next: TestConfig) => void;
  /** Changes a setting of the test in front of the person. */
  onConfig: (next: TestConfig, change?: Partial<Prefs>) => void;
  onPrefs: (change: Partial<Prefs>) => void;
  onSound: (next: KeyboardSoundPrefs) => void;
  onCustom: () => void;
  onStopPractice: () => void;
  onOptionsOpen: (open: boolean) => void;
  /** Hands focus back to typing after the panel closes from the keyboard. */
  onDone: () => void;
  /** A closing word for the options panel. */
  footer?: ReactNode;
  children: ReactNode;
}

export function TestControls({
  config,
  active,
  prefs,
  sound,
  quiet,
  practicing,
  firstControlRef,
  onTest,
  onConfig,
  onPrefs,
  onSound,
  onCustom,
  onStopPractice,
  onOptionsOpen,
  onDone,
  footer,
  children,
}: TestControlsProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const areaRef = useRef<HTMLDivElement>(null);
  const words = active === "time" || active === "words";
  const untimed = prefs.noClock && active === "time";
  const hasLanguage = words || active === "custom";

  useEffect(() => {
    onOptionsOpen(open);
  }, [onOptionsOpen, open]);

  useEffect(() => {
    if (!open) return undefined;
    // Clicking, tabbing, or typing anywhere else puts the panel away.
    const closeFromOutside = (event: Event) => {
      if (
        event.target instanceof Node &&
        areaRef.current?.contains(event.target) === false
      ) {
        setOpen(false);
      }
    };
    // Listen ahead of the page: Escape here closes the panel, not the run.
    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      onDone();
    };
    document.addEventListener("keydown", closeWithEscape, true);
    document.addEventListener("pointerdown", closeFromOutside);
    document.addEventListener("focusin", closeFromOutside);
    return () => {
      document.removeEventListener("keydown", closeWithEscape, true);
      document.removeEventListener("pointerdown", closeFromOutside);
      document.removeEventListener("focusin", closeFromOutside);
    };
  }, [onDone, open]);

  const choose = (name: TestName) => {
    if (name === "custom") {
      onCustom();
    } else if (name === "quote") {
      onTest({ ...config, contentType: "quote" });
    } else if (name === "code") {
      onTest({ ...config, contentType: "code" });
    } else {
      const lengths: readonly number[] =
        name === "time" ? TIME_VALUES : WORD_VALUES;
      const unchanged =
        config.mode === name && lengths.includes(config.modeValue);
      onTest({
        ...config,
        contentType: "words",
        mode: name,
        modeValue: unchanged ? config.modeValue : name === "time" ? 30 : 25,
      });
    }
  };

  // Anything switched on stays readable while the panel is closed.
  const switchedOn = [
    hasLanguage && config.language === "es" ? "Spanish" : "",
    words && config.punctuation ? "punctuation" : "",
    words && config.numbers ? "numbers" : "",
    prefs.lowercase && active !== "code" ? "lowercase" : "",
    config.errorPolicy === "strict" ? "fix mistakes" : "",
    prefs.noClock && words ? "no clock" : "",
  ]
    .filter(Boolean)
    .join(", ");

  const toggleSound = () => {
    const next = { ...sound, enabled: !sound.enabled };
    onSound(next);
    if (next.enabled) {
      primeKeyboardSound();
      playKeystroke("key", next.volume, next.tone);
    }
  };

  return (
    <div className="controls" ref={areaRef}>
      <div
        className={quiet ? "bar is-quiet" : "bar"}
        role="group"
        aria-label="Test settings"
      >
        <div className="keys" role="group" aria-label="Test type">
          {TEST_NAMES.map((name) => (
            <button
              type="button"
              key={name}
              ref={
                name === active || (active === null && name === "time")
                  ? firstControlRef
                  : undefined
              }
              aria-pressed={name === active}
              onClick={() => {
                choose(name);
              }}
            >
              {name}
            </button>
          ))}
        </div>
        {words && !untimed ? (
          <Choice
            label={config.mode === "time" ? "Seconds" : "Number of words"}
            value={config.modeValue}
            options={(config.mode === "time" ? TIME_VALUES : WORD_VALUES).map(
              (value) => ({ value }),
            )}
            onChange={(modeValue) => {
              onConfig({ ...config, modeValue });
            }}
          />
        ) : null}
        {active === "quote" ? (
          <Choice
            label="Which quote"
            value={prefs.quotePick}
            options={[{ value: "today" }, { value: "short" }, { value: "long" }]}
            onChange={(quotePick) => {
              onConfig(config, { quotePick });
            }}
          />
        ) : null}
        {active === "code" ? (
          <>
            <div className="keys">
              <select
                aria-label="Code language"
                value={config.codeLanguage ?? "python3"}
                onChange={(event) => {
                  onConfig({
                    ...config,
                    codeLanguage: event.currentTarget.value as CodeLanguage,
                  });
                }}
              >
                {CODE_LANGUAGES.map((language) => (
                  <option key={language.id} value={language.id}>
                    {language.label}
                  </option>
                ))}
              </select>
            </div>
            <Choice
              label="What to type"
              value={prefs.codePick}
              options={[
                { value: "real", name: "real code" },
                { value: "symbols" },
              ]}
              onChange={(codePick) => {
                onConfig(config, { codePick });
              }}
            />
          </>
        ) : null}
        {practicing === undefined ? null : (
          <div className="keys" role="group" aria-label="Key practice">
            <span className="tag">practice: {practicing.join(" ")}</span>
            <button
              type="button"
              aria-label="Stop practicing"
              onClick={onStopPractice}
            >
              <Icon name="close" size={16} />
            </button>
          </div>
        )}
        <div className="keys" role="group" aria-label="More">
          <button
            type="button"
            aria-pressed={sound.enabled}
            onClick={() => {
              toggleSound();
              onDone();
            }}
          >
            sound
          </button>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? panelId : undefined}
            onClick={() => {
              setOpen(!open);
              if (open) onDone();
            }}
          >
            options
            {switchedOn === "" ? null : (
              <span className="switched-on"> {switchedOn}</span>
            )}
          </button>
        </div>
      </div>
      {open ? (
        <div
          id={panelId}
          className="options"
          role="group"
          aria-label="Options"
        >
          <div className="options-head">
            <strong>Options</strong>
            <button
              type="button"
              aria-label="Close options"
              onClick={() => {
                setOpen(false);
                onDone();
              }}
            >
              <Icon name="close" size={22} />
            </button>
          </div>
          <section>
            <h2>What you type</h2>
            {hasLanguage ? (
              <div className="option">
                <span>language</span>
                <Choice
                  label="Language"
                  value={config.language}
                  options={[
                    { value: "en", name: "English" },
                    { value: "es", name: "Spanish" },
                  ]}
                  onChange={(language) => {
                    onConfig({ ...config, language });
                  }}
                />
              </div>
            ) : null}
            {words ? (
              <>
                <Switch
                  label="punctuation"
                  hint="Commas, periods, and capitals"
                  on={config.punctuation}
                  onChange={(punctuation) => {
                    onConfig({ ...config, punctuation });
                  }}
                />
                <Switch
                  label="numbers"
                  hint="Mixes in digits"
                  on={config.numbers}
                  onChange={(numbers) => {
                    onConfig({ ...config, numbers });
                  }}
                />
              </>
            ) : null}
            {active === "code" ? null : (
              <Switch
                label="lowercase only"
                hint="No Shift key needed"
                on={prefs.lowercase}
                onChange={(lowercase) => {
                  onConfig(config, { lowercase });
                }}
              />
            )}
            <Switch
              label="fix mistakes first"
              hint="Text stays wrong until you correct it"
              on={config.errorPolicy === "strict"}
              onChange={(strict) => {
                onConfig({
                  ...config,
                  errorPolicy: strict ? "strict" : "normal",
                });
              }}
            />
          </section>
          <section>
            <h2>What you see</h2>
            <Switch
              label="keyboard"
              needsBoard
              hint="Shows the next key. Steps aside when you type quickly"
              on={prefs.keyboard}
              onChange={(keyboard) => {
                onPrefs({ keyboard });
              }}
            />
            <Switch
              label="live speed"
              hint="Shows your words per minute (wpm) as you type"
              on={prefs.liveSpeed}
              onChange={(liveSpeed) => {
                onPrefs({ liveSpeed });
              }}
            />
            <Switch
              label="finger colors"
              needsBoard
              hint="A hint, never a rule"
              on={prefs.fingerColors}
              onChange={(fingerColors) => {
                onPrefs({ fingerColors });
              }}
            />
            <Switch
              label="your best run"
              hint="A small mark to race against"
              on={prefs.raceBest}
              onChange={(raceBest) => {
                onPrefs({ raceBest });
              }}
            />
            <Switch
              label="bigger text"
              hint="Larger words and wider spacing"
              on={prefs.biggerText}
              onChange={(biggerText) => {
                onPrefs({ biggerText });
              }}
            />
            <Switch
              label="gliding cursor"
              hint="Slides from letter to letter"
              on={prefs.glidingCursor}
              onChange={(glidingCursor) => {
                onPrefs({ glidingCursor });
              }}
            />
          </section>
          <section>
            <h2>How it feels</h2>
            <Switch
              label="no clock"
              hint="Take your time. Accuracy comes first"
              on={prefs.noClock}
              onChange={(noClock) => {
                onConfig(config, { noClock });
              }}
            />
            <Switch
              label="ignore double taps"
              hint="For shaky hands"
              on={prefs.ignoreDoubleTaps}
              onChange={(ignoreDoubleTaps) => {
                onPrefs({ ignoreDoubleTaps });
              }}
            />
            <Switch
              label="key sound"
              hint="Off until you turn it on"
              on={sound.enabled}
              onChange={toggleSound}
            />
            {sound.enabled ? (
              <>
                <Slider
                  label="tone"
                  low="deep"
                  high="sharp"
                  value={sound.tone}
                  onChange={(tone) => {
                    onSound({ ...sound, tone });
                    playKeystroke("key", sound.volume, tone);
                  }}
                />
                <Slider
                  label="volume"
                  low="low"
                  high="high"
                  value={sound.volume}
                  onChange={(volume) => {
                    onSound({ ...sound, volume });
                    playKeystroke("key", volume, sound.tone);
                  }}
                />
              </>
            ) : null}
          </section>
          <p className="soft">
            Changes to how things look never restart your test. {footer}
          </p>
        </div>
      ) : null}
      {children}
    </div>
  );
}

function Slider({
  label,
  low,
  high,
  value,
  onChange,
}: {
  label: string;
  low: string;
  high: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="option">
      <span>{label}</span>
      <span className="slider">
        <span aria-hidden="true">{low}</span>
        <input
          type="range"
          aria-label={label}
          min={0}
          max={1}
          step={0.05}
          value={value}
          onChange={(event) => {
            onChange(Number(event.currentTarget.value));
          }}
        />
        <span aria-hidden="true">{high}</span>
      </span>
    </label>
  );
}
