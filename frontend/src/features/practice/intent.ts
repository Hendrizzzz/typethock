/** What the typing page should open with when another page sends someone there. */
export type Intent =
  | { type: "routine" }
  | { type: "practice"; keys: readonly string[] };

let pending: Intent | null = null;

export function setIntent(intent: Intent): void {
  pending = intent;
}

/** Reading does not clear, because React may run an initializer twice. */
export function peekIntent(): Intent | null {
  return pending;
}

export function clearIntent(): void {
  pending = null;
}
