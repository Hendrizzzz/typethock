import { memo, type CSSProperties } from "react";

import { FINGERS, isTypedKey, keyRows, whereIs } from "./keyboardLayout";

interface KeyboardProps {
  /** The character to press next; null when nothing is expected. */
  next: string | null;
  /** The character pressed a moment ago. */
  pressed?: string;
  /** Shows the number row, for text that needs it. */
  digits?: boolean;
  fingers?: boolean;
  /** Names the key beside L the way a Spanish keyboard does. */
  spanish?: boolean;
  label?: string;
}

export function FingerLegend() {
  return (
    <p className="finger-legend soft" aria-hidden="true">
      <span className="finger-little">little finger</span>
      <span className="finger-ring">ring</span>
      <span className="finger-middle">middle</span>
      <span className="finger-pointing">pointing</span>
    </p>
  );
}

/** A picture of the keyboard. It teaches position; it is never clicked. */
export const Keyboard = memo(function Keyboard({
  next,
  pressed = "",
  digits = false,
  fingers = false,
  spanish = false,
  label,
}: KeyboardProps) {
  const target = next === null ? null : whereIs(next);
  return (
    <div
      className="board"
      role={label === undefined ? undefined : "img"}
      aria-label={label}
      aria-hidden={label === undefined ? true : undefined}
    >
      {keyRows(digits).map((row, rowIndex) => (
        <div className="board-row" key={rowIndex}>
          {row.map(({ id, name, width }) => {
            const isNext =
              target !== null &&
              (target.key === id ||
                (target.shift === "left" && id === "shift-left") ||
                (target.shift === "right" && id === "shift-right"));
            const typed = isTypedKey(id);
            const finger = fingers ? FINGERS[id] : undefined;
            return (
              <span
                key={id}
                className={[
                  "key",
                  typed ? "" : "key--side",
                  typed && !/^[a-z ]$/u.test(id) ? "key--symbol" : "",
                  isNext ? "is-next" : "",
                  !isNext && typed && pressed !== "" && whereIs(pressed).key === id
                    ? "is-down"
                    : "",
                  id === "f" || id === "j" ? "key--home" : "",
                  finger === undefined ? "" : `finger-${finger}`,
                ]
                  .filter(Boolean)
                  .join(" ")}
                style={
                  width === 1
                    ? undefined
                    : ({ "--w": String(width) } as CSSProperties)
                }
              >
                <b>{spanish && id === ";" ? "\u00f1" : name}</b>
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
});
