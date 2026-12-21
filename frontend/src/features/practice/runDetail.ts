import { segmentGraphemes } from "../typing/inputAdapter";
import { bucketEndTimesMs, calculateWpm } from "../typing/scoring";
import { typableTarget } from "../typing/targetText";
import type { PaceBucket, TypingState } from "../typing/types";

/** One wrong key: what the text wanted, and what was typed. */
export interface Slip {
  /** Empty when the letter came after the word had already ended. */
  want: string;
  got: string;
  word: string;
}

export interface RunSecond {
  words: readonly string[];
  slips: readonly Slip[];
}

/** What happened in each second of one run. A final extra entry holds keys
    typed after the last second that has a speed of its own. */
export type RunDetail = readonly RunSecond[];

/** Replays a finished run into the words and mistakes of every second. */
export function buildRunDetail(
  state: Pick<TypingState, "inputEvents" | "prompt" | "config">,
  buckets: readonly PaceBucket[],
): RunDetail {
  const { config, inputEvents, prompt } = state;
  const ends = [...bucketEndTimesMs(buckets), Number.POSITIVE_INFINITY];
  const seconds = ends.map(() => ({
    words: new Set<string>(),
    slips: [] as Slip[],
  }));
  const typed = new Map<number, number>();
  const separator = config.contentType === "code" ? "\n" : " ";
  let secondIndex = 0;

  for (const event of inputEvents) {
    const length = typed.get(event.wordIndex) ?? 0;
    typed.set(
      event.wordIndex,
      event.type === "insert" ? length + 1 : Math.max(0, length - 1),
    );
    if (event.type !== "insert") continue;
    while (
      secondIndex < ends.length - 1 &&
      event.elapsedMs > (ends[secondIndex] ?? 0)
    ) {
      secondIndex += 1;
    }
    const second = seconds[secondIndex];
    if (second === undefined) continue;
    const word = typableTarget(
      prompt.words[event.wordIndex] ?? "",
      config.contentType,
    );
    second.words.add(word);
    if (event.correct) continue;
    const want = segmentGraphemes(word, prompt.language)[length] ?? "";
    // With "fix mistakes first", right letters stay marked wrong; they are
    // not mistakes. Neither is ending a word that already has a wrong letter.
    if (want === event.grapheme) continue;
    if (want === "" && event.grapheme === separator) continue;
    second.slips.push({ want, got: event.grapheme, word });
  }

  if (seconds.at(-1)?.words.size === 0) seconds.pop();
  return seconds.map(({ words, slips }) => ({ words: [...words], slips }));
}

export interface MissedKey {
  key: string;
  count: number;
}

/** Keys the text wanted and did not get, most missed first. */
export function missedKeys(detail: RunDetail): MissedKey[] {
  const counts = new Map<string, number>();
  for (const { slips } of detail) {
    for (const { want } of slips) {
      if (want === "") continue;
      const key = want.toLocaleLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return [...counts]
    .map(([key, count]) => ({ key, count }))
    .sort((left, right) => right.count - left.count);
}

export function keyName(key: string): string {
  if (key === " ") return "space";
  if (key === "\n") return "enter";
  return key;
}

function times(count: number): string {
  return count === 1 ? "once" : `${String(count)} times`;
}

/** "Instead of h you typed j 3 times, g once. In “that”, “the”." */
export function describeKey(detail: RunDetail, key: string): string {
  const typedInstead = new Map<string, number>();
  const words = new Set<string>();
  for (const { slips } of detail) {
    for (const { want, got, word } of slips) {
      if (want.toLocaleLowerCase() !== key) continue;
      typedInstead.set(got, (typedInstead.get(got) ?? 0) + 1);
      words.add(word);
    }
  }
  const list = [...typedInstead]
    .sort((left, right) => right[1] - left[1])
    .slice(0, 3)
    .map(([got, count]) => `${keyName(got)} ${times(count)}`)
    .join(", ");
  const places = [...words]
    .slice(0, 4)
    .map((word) => `\u201c${word}\u201d`)
    .join(", ");
  return `Instead of ${keyName(key)} you typed ${list}. In ${places}.`;
}

export interface PacePoint {
  /** Speed around this second, smoothed so one odd second does not shout. */
  wpm: number;
  /** The score this run would have had if it ended here. */
  soFar: number;
  errors: number;
}

export function pacePoints(buckets: readonly PaceBucket[]): PacePoint[] {
  const ends = bucketEndTimesMs(buckets);
  const speeds = buckets.map((bucket, index) =>
    calculateWpm(
      Math.max(
        0,
        bucket.correctCharacters -
          (buckets[index - 1]?.correctCharacters ?? 0),
      ),
      bucket.durationMs,
    ),
  );
  return buckets.map((bucket, index) => {
    const near = speeds.slice(Math.max(0, index - 1), index + 2);
    return {
      wpm: near.reduce((total, speed) => total + speed, 0) / near.length,
      soFar: calculateWpm(bucket.correctCharacters, ends[index] ?? 0),
      errors: bucket.errors,
    };
  });
}

export function describeSecond(
  points: readonly PacePoint[],
  detail: RunDetail | null,
  index: number,
): string {
  const point = points[index];
  if (point === undefined) return "";
  const speed = [
    `Second ${String(index + 1)}: about ${String(Math.round(point.wpm))} wpm`,
    index < 2 ? "" : `, ${String(Math.round(point.soFar))} for the test so far`,
    ".",
  ].join("");
  const second = detail?.[index];
  if (second === undefined) {
    return point.errors === 0
      ? `${speed} No mistakes.`
      : `${speed} ${String(point.errors)} ${point.errors === 1 ? "mistake" : "mistakes"}.`;
  }
  if (second.slips.length > 0) {
    const shown = second.slips.slice(0, 2).map(({ want, got, word }) =>
      want === ""
        ? `an extra ${keyName(got)} in \u201c${word}\u201d`
        : `${keyName(got)} instead of ${keyName(want)} in \u201c${word}\u201d`,
    );
    const rest = second.slips.length - shown.length;
    return `${speed} You typed ${shown.join(", then ")}${rest > 0 ? `, and ${String(rest)} more` : ""}.`;
  }
  return second.words.length === 0
    ? `${speed} You did not type.`
    : `${speed} You typed \u201c${second.words.join(" ")}\u201d${point.errors === 0 ? ", no mistakes" : ""}.`;
}
