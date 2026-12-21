import { useId, useState, type SyntheticEvent } from "react";

import { TEXT_PACKS, type PackId } from "./packs";
import { validateCustomText } from "./prompt";

interface TextChooserProps {
  chosen: PackId | null;
  /** The person's own text from earlier in this tab. */
  draft: string;
  onDraft: (text: string) => void;
  onPack: (pack: PackId) => void;
  onText: (text: string, words: number) => void;
  onCancel: () => void;
}

/** "Choose your text": ready-made packs, or something pasted in. */
export function TextChooser({
  chosen,
  draft,
  onDraft,
  onPack,
  onText,
  onCancel,
}: TextChooserProps) {
  const fieldId = useId();
  const [error, setError] = useState("");
  const count = draft.trim() === "" ? 0 : draft.trim().split(/\s+/u).length;

  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const checked = validateCustomText(draft);
    if (!checked.ok) {
      setError(checked.message);
      return;
    }
    onText(checked.text, checked.words.length);
  };

  return (
    <div
      className="chooser"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onCancel();
        }
      }}
    >
      <section>
        <h2>Pick something to type</h2>
        {TEXT_PACKS.map(({ id, name, hint }) => (
          <button
            type="button"
            key={id}
            className="option"
            aria-pressed={chosen === id}
            onClick={() => {
              onPack(id);
            }}
          >
            <span>
              <strong>{name}</strong>
              <small>{hint}</small>
            </span>
            <span className="soft">{chosen === id ? "chosen" : "choose"}</span>
          </button>
        ))}
      </section>
      <form onSubmit={submit}>
        <h2>
          <label htmlFor={fieldId}>Or paste your own</label>
        </h2>
        <textarea
          id={fieldId}
          className="own-text"
          rows={7}
          maxLength={2_000}
          value={draft}
          aria-describedby={`${fieldId}-note`}
          aria-invalid={error === "" ? undefined : true}
          onChange={(event) => {
            onDraft(event.currentTarget.value);
            setError("");
          }}
        />
        <p id={`${fieldId}-note`} className="soft">
          {count === 1 ? "1 word" : `${String(count)} words`}. Your text stays
          in this tab and is never sent anywhere.
        </p>
        {error === "" ? null : (
          <p className="problem" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="button button--main">
          start typing
        </button>
      </form>
    </div>
  );
}
