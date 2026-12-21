import { useState, type CSSProperties } from "react";

import {
  describeKey,
  keyName,
  missedKeys,
  type RunDetail,
} from "../practice/runDetail";

interface MissedKeysProps {
  detail: RunDetail;
  onPractice?: ((keys: readonly string[]) => void) | undefined;
}

/** The keys a run missed. Point at one to see what was typed instead. */
export function MissedKeys({ detail, onPractice }: MissedKeysProps) {
  const [shown, setShown] = useState<string | null>(null);
  const [kept, setKept] = useState<string | null>(null);
  const keys = missedKeys(detail)
    .filter(({ key }) => key.trim() !== "")
    .slice(0, 5);
  if (keys.length === 0) return null;
  const selected = shown ?? kept;
  const only = keys.length === 1 ? keys[0]?.key : undefined;
  return (
    <section className="missed">
      <div className="missed-keys">
        {keys.map(({ key, count }) => (
          <button
            type="button"
            key={key}
            className={selected === key ? "missed-key is-on" : "missed-key"}
            aria-label={`${keyName(key)}, missed ${count === 1 ? "once" : `${String(count)} times`}`}
            aria-describedby="missed-note"
            onPointerEnter={() => {
              setShown(key);
            }}
            onPointerLeave={() => {
              setShown(null);
            }}
            onFocus={() => {
              setKept(key);
            }}
            onClick={() => {
              setKept(key);
            }}
            onBlur={() => {
              setKept(null);
            }}
          >
            <span
              className="cap"
              style={
                {
                  "--h": `${String(Math.min(28, 8 + count * 6))}px`,
                } as CSSProperties
              }
            >
              <b>{key}</b>
            </span>
            {count === 1 ? "1 time" : `${String(count)} times`}
          </button>
        ))}
      </div>
      <div className="missed-copy">
        <h2>{only === undefined ? "Keys to practice" : "One key to practice"}</h2>
        <p id="missed-note" className={selected === null ? "soft" : undefined}>
          {selected === null
            ? "Missed at least once, even if you fixed them. Pick a key to see what you typed instead."
            : describeKey(detail, selected)}
        </p>
      </div>
      {onPractice === undefined ? null : (
        <button
          type="button"
          className="button"
          onClick={() => {
            onPractice(keys.map(({ key }) => key));
          }}
        >
          {only === undefined ? "practice these keys" : `practice ${only}`}
        </button>
      )}
    </section>
  );
}
