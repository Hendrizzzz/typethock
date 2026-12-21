import {
  useEffect,
  useId,
  useRef,
  useState,
  type RefObject,
  type SyntheticEvent,
} from "react";

import { validateCustomText } from "./prompt";
import { primeKeyboardSound, playKeystroke } from "./keyboardSound";
import type { KeyboardSoundPrefs } from "./storage";
import {
  CODE_LANGUAGES,
} from "./codeCorpus";
import {
  TIME_VALUES,
  WORD_VALUES,
  type CodeLanguage,
  type TestConfig,
  type TestMode,
  type TypingLanguage,
} from "./types";

interface TestControlsProps {
  config: TestConfig;
  disabled: boolean;
  onChange: (next: TestConfig, customText?: string) => void;
  /** Called when the options panel is dismissed from the keyboard. */
  onDismissOptions?: () => void;
  firstControlRef?: RefObject<HTMLButtonElement | null>;
  /** Optional keyboard-sound preference state and its persistence sink. */
  sound?: KeyboardSoundPrefs;
  onSoundChange?: (next: KeyboardSoundPrefs) => void;
  /** Reports whether the custom-text editor is open, so the page can hide
      the prompt stage while the user composes their own text. */
  onCustomEditorOpenChange?: (open: boolean) => void;
}

type ControlIconName =
  | "time"
  | "words"
  | "quote"
  | "code"
  | "custom"
  | "options";

function ControlIcon({ name }: { name: ControlIconName }) {
  const props = {
    width: 12,
    height: 12,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
  } as const;
  switch (name) {
    case "time":
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      );
    case "words":
      return (
        <svg {...props}>
          <path d="M4 19 12 4l8 15" />
          <path d="M7 13h10" />
        </svg>
      );
    case "quote":
      return (
        <svg {...props} fill="currentColor" stroke="none">
          <path d="M4 5h7v7H7.5c0 2.6-1.1 4.3-3.5 5.4V5z" />
          <path d="M13 5h7v7h-3.5c0 2.6-1.1 4.3-3.5 5.4V5z" />
        </svg>
      );
    case "code":
      return (
        <svg {...props}>
          <path d="m9 6-5 6 5 6" />
          <path d="m15 6 5 6-5 6" />
        </svg>
      );
    case "custom":
      return (
        <svg {...props}>
          <path d="m4 20 1.2-4.2L16 5l3 3L8.2 18.8 4 20z" />
        </svg>
      );
    case "options":
      return (
        <svg {...props}>
          <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
          <circle cx="16" cy="7" r="2.5" />
          <circle cx="8" cy="17" r="2.5" />
        </svg>
      );
  }
}

interface OptionToggleProps {
  label: string;
  hint: string;
  pressed: boolean;
  disabled?: boolean;
  onToggle: () => void;
}

function OptionToggle({
  label,
  hint,
  pressed,
  disabled = false,
  onToggle,
}: OptionToggleProps) {
  const id = useId();
  return (
    <button
      type="button"
      className="option-toggle"
      disabled={disabled}
      aria-pressed={pressed}
      aria-labelledby={`${id}-label`}
      aria-describedby={`${id}-hint`}
      onClick={onToggle}
    >
      <span className="option-copy">
        <span id={`${id}-label`}>{label}</span>
        <small id={`${id}-hint`}>{hint}</small>
      </span>
      <span className="option-switch" aria-hidden="true" />
    </button>
  );
}

export function TestControls({
  config,
  disabled,
  onChange,
  onDismissOptions,
  firstControlRef,
  sound,
  onSoundChange,
  onCustomEditorOpenChange,
}: TestControlsProps) {
  const editorErrorId = useId();
  const customButtonRef = useRef<HTMLButtonElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [customDraft, setCustomDraft] = useState("");
  const [customError, setCustomError] = useState("");
  const optionsId = useId();
  const optionsRef = useRef<HTMLDivElement>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const wordContent = !editorOpen && config.contentType === "words";
  const codeContent = !editorOpen && config.contentType === "code";
  // While the custom editor is open, custom is the active source in the UI;
  // the config itself only switches once text is applied (a textless custom
  // prompt cannot be generated).
  const customActive = editorOpen || config.contentType === "custom";
  const values = config.mode === "time" ? TIME_VALUES : WORD_VALUES;

  useEffect(() => {
    if (editorOpen) {
      editorRef.current?.focus({ preventScroll: true });
    }
  }, [editorOpen]);

  useEffect(() => {
    onCustomEditorOpenChange?.(editorOpen);
  }, [editorOpen, onCustomEditorOpenChange]);

  useEffect(() => {
    if (!optionsOpen) return undefined;
    // Clicking, tabbing, or typing anywhere else puts the panel away.
    const closeFromOutside = (event: Event) => {
      if (
        event.target instanceof Node &&
        optionsRef.current?.contains(event.target) === false
      ) {
        setOptionsOpen(false);
      }
    };
    // Listen ahead of the page: Escape here closes the panel, not the run.
    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOptionsOpen(false);
      onDismissOptions?.();
    };
    document.addEventListener("keydown", closeWithEscape, true);
    document.addEventListener("pointerdown", closeFromOutside);
    document.addEventListener("focusin", closeFromOutside);
    return () => {
      document.removeEventListener("keydown", closeWithEscape, true);
      document.removeEventListener("pointerdown", closeFromOutside);
      document.removeEventListener("focusin", closeFromOutside);
    };
  }, [onDismissOptions, optionsOpen]);

  const applyConfig = (next: TestConfig, nextCustomText?: string) => {
    setEditorOpen(false);
    setCustomError("");
    if (nextCustomText === undefined) {
      onChange(next);
    } else {
      onChange(next, nextCustomText);
    }
  };

  const setMode = (mode: TestMode) => {
    const unchanged = config.contentType === "words" && config.mode === mode;
    applyConfig({
      ...config,
      contentType: "words",
      mode,
      modeValue: unchanged ? config.modeValue : mode === "time" ? 30 : 25,
    });
  };

  const setSource = (contentType: "quote" | "code") => {
    applyConfig({
      ...config,
      contentType,
      mode: contentType === "quote" ? "words" : config.mode,
      modeValue:
        contentType === "quote"
          ? config.modeValue
          : config.mode === "time"
            ? 30
            : 25,
      punctuation: false,
      numbers: false,
      language: contentType === "quote" ? "en" : config.language,
    });
  };

  const openEditor = () => {
    setCustomError("");
    setEditorOpen(true);
  };

  const setLanguage = (language: TypingLanguage) => {
    applyConfig({ ...config, language });
  };

  const setCodeLanguage = (codeLanguage: CodeLanguage) => {
    applyConfig({ ...config, codeLanguage });
  };

  const closeEditor = () => {
    setEditorOpen(false);
    setCustomError("");
    requestAnimationFrame(() => {
      customButtonRef.current?.focus({ preventScroll: true });
    });
  };

  const applyCustomText = (
    event: SyntheticEvent<HTMLFormElement, SubmitEvent>,
  ) => {
    event.preventDefault();
    const validation = validateCustomText(customDraft);
    if (!validation.ok) {
      setCustomError(validation.message);
      return;
    }
    applyConfig(
      {
        ...config,
        contentType: "custom",
        mode: "words",
        modeValue: validation.words.length,
        punctuation: false,
        numbers: false,
      },
      validation.text,
    );
    setEditorOpen(false);
    setCustomError("");
  };

  const hasLanguage =
    config.contentType === "words" || config.contentType === "custom";
  // Anything switched on stays readable while the panel is closed.
  const activeOptions = [
    hasLanguage && config.language === "es" ? "Spanish" : "",
    config.contentType === "words" && config.punctuation ? "punctuation" : "",
    config.contentType === "words" && config.numbers ? "numbers" : "",
    config.errorPolicy === "strict" ? "strict" : "",
  ].filter(Boolean);

  const modes: readonly {
    name: "time" | "words" | "quote" | "code";
    active: boolean;
    select: () => void;
  }[] = [
    {
      name: "time",
      active: wordContent && config.mode === "time",
      select: () => {
        setMode("time");
      },
    },
    {
      name: "words",
      active: wordContent && config.mode === "words",
      select: () => {
        setMode("words");
      },
    },
    {
      name: "quote",
      active: !editorOpen && config.contentType === "quote",
      select: () => {
        setSource("quote");
      },
    },
    {
      name: "code",
      active: codeContent,
      select: () => {
        setSource("code");
      },
    },
  ];

  return (
    <div className="test-controls" role="group" aria-label="Test configuration">
      <fieldset className="control-group control-group--modes">
        <legend className="sr-only">Test type</legend>
        {modes.map(({ name, active, select }) => (
          <button
            type="button"
            ref={
              active || (customActive && name === "time")
                ? firstControlRef
                : undefined
            }
            key={name}
            disabled={disabled}
            aria-pressed={active}
            onClick={select}
          >
            <ControlIcon name={name} />
            {name}
          </button>
        ))}
        <button
          ref={customButtonRef}
          type="button"
          disabled={disabled}
          aria-expanded={editorOpen}
          aria-controls="custom-text-editor"
          aria-pressed={customActive}
          onClick={openEditor}
        >
          <ControlIcon name="custom" />
          custom
        </button>
      </fieldset>

      <div className="control-settings">
        {wordContent ? (
          <fieldset className="control-group">
            <legend className="sr-only">
              {config.mode === "time" ? "Seconds" : "Word count"}
            </legend>
            {values.map((value) => (
              <button
                type="button"
                key={value}
                disabled={disabled}
                aria-pressed={config.modeValue === value}
                onClick={() => {
                  applyConfig({ ...config, modeValue: value });
                }}
              >
                {value}
              </button>
            ))}
          </fieldset>
        ) : null}

        {codeContent ? (
          <select
            className="code-language"
            aria-label="Code language"
            disabled={disabled}
            value={config.codeLanguage ?? "python3"}
            onChange={(event) => {
              setCodeLanguage(event.currentTarget.value as CodeLanguage);
            }}
          >
            {CODE_LANGUAGES.map((language) => (
              <option key={language.id} value={language.id}>
                {language.label}
              </option>
            ))}
          </select>
        ) : null}

        <div
          className="options"
          ref={optionsRef}
        >
          <button
            type="button"
            className="options-trigger"
            // Stays usable mid-test so sound can be muted without restarting.
            disabled={disabled && sound === undefined}
            aria-expanded={optionsOpen}
            aria-controls={optionsOpen ? optionsId : undefined}
            onClick={() => {
              setOptionsOpen((open) => !open);
            }}
          >
            <ControlIcon name="options" />
            <span>options</span>
            {activeOptions.length > 0 ? (
              <span className="options-active">{activeOptions.join(", ")}</span>
            ) : null}
          </button>

          {optionsOpen ? (
            <div
              id={optionsId}
              className="options-panel"
              role="group"
              aria-label="Options"
            >
              {hasLanguage ? (
                <fieldset className="option-language">
                  <legend>language</legend>
                  <div>
                    {(["en", "es"] as const).map((language) => (
                      <button
                        type="button"
                        key={language}
                        disabled={disabled}
                        aria-pressed={config.language === language}
                        onClick={() => {
                          setLanguage(language);
                        }}
                      >
                        {language === "en" ? "English" : "Spanish"}
                      </button>
                    ))}
                  </div>
                </fieldset>
              ) : null}
              {wordContent ? (
                <>
                  <OptionToggle
                    label="punctuation"
                    hint="Adds commas, periods, and capitals"
                    pressed={config.punctuation}
                    disabled={disabled}
                    onToggle={() => {
                      applyConfig({
                        ...config,
                        punctuation: !config.punctuation,
                      });
                    }}
                  />
                  <OptionToggle
                    label="numbers"
                    hint="Mixes in digits"
                    pressed={config.numbers}
                    disabled={disabled}
                    onToggle={() => {
                      applyConfig({ ...config, numbers: !config.numbers });
                    }}
                  />
                </>
              ) : null}
              <OptionToggle
                label="strict"
                hint="Text after a mistake stays wrong until you fix it"
                pressed={config.errorPolicy === "strict"}
                disabled={disabled}
                onToggle={() => {
                  applyConfig({
                    ...config,
                    errorPolicy:
                      config.errorPolicy === "strict" ? "normal" : "strict",
                  });
                }}
              />
              {sound && onSoundChange ? (
                <>
                  <OptionToggle
                    label="key sounds"
                    hint="A soft thock on every key"
                    pressed={sound.enabled}
                    onToggle={() => {
                      const next = { ...sound, enabled: !sound.enabled };
                      onSoundChange(next);
                      if (next.enabled) {
                        primeKeyboardSound();
                        playKeystroke("key", next.volume);
                      }
                    }}
                  />
                  {sound.enabled ? (
                    <label className="option-volume">
                      volume
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={sound.volume}
                        onChange={(event) => {
                          const next = {
                            ...sound,
                            volume: Number(event.currentTarget.value),
                          };
                          onSoundChange(next);
                          playKeystroke("key", next.volume);
                        }}
                      />
                    </label>
                  ) : null}
                </>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {editorOpen ? (
        <form
          id="custom-text-editor"
          className="custom-text-editor"
          onSubmit={applyCustomText}
        >
          <label htmlFor="custom-text">Your practice text</label>
          <textarea
            ref={editorRef}
            id="custom-text"
            rows={5}
            maxLength={2_000}
            value={customDraft}
            onChange={(event) => {
              setCustomDraft(event.currentTarget.value);
              if (customError) setCustomError("");
            }}
          />
          <p className="custom-editor-meta">
            <span>It stays in this tab and is never uploaded.</span>
            <span>{String(customDraft.length)}/2000</span>
          </p>
          {customError ? (
            <p id={editorErrorId} className="field-error" role="alert">
              {customError}
            </p>
          ) : null}
          <div className="custom-editor-actions">
            <button type="submit" className="button-primary">
              use text
            </button>
            <button
              type="button"
              className="button-secondary"
              onClick={closeEditor}
            >
              cancel
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
