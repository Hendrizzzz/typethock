import type { ResultSummary } from "../../api/client";
import { codeLanguageLabel } from "../typing/codeCorpus";
import type { Prompt, TestConfig, TypingResult } from "../typing/types";

/** How a finished run compares with earlier runs of exactly the same test. */
export type RunComparison =
  | { kind: "first" }
  | { kind: "best"; previousWpm?: number }
  | { kind: "behind"; bestWpm: number };

export function formatMode(result: TypingResult): string {
  const modifiers = [
    result.language === "es" ? "Spanish" : "",
    result.errorPolicy === "strict" ? "fix mistakes first" : "",
    result.punctuation ? "punctuation" : "",
    result.numbers ? "numbers" : "",
  ].filter(Boolean);
  const value = String(result.modeValue);
  const test =
    result.contentType === "code"
      ? [
          result.codeLanguage === undefined
            ? "code"
            : codeLanguageLabel(result.codeLanguage),
          `${value} lines`,
        ]
      : result.contentType === "words"
        ? [`${value} ${result.mode === "time" ? "seconds" : "words"}`]
        : [result.contentType, `${value} words`];
  return [...test, ...modifiers].join(", ");
}

/** Runs are only comparable when every part of the test setup matches. */
export function recordKey(
  result: TestConfig & Pick<TypingResult, "wordListVersion">,
): string {
  return [
    result.mode,
    String(result.modeValue),
    String(result.punctuation),
    String(result.numbers),
    result.contentType,
    result.language,
    result.contentType === "code" ? (result.codeLanguage ?? "") : "",
    result.wordListVersion,
    result.errorPolicy,
  ].join(":");
}

export function recordKeyForRun(config: TestConfig, prompt: Prompt): string {
  return recordKey({ ...config, wordListVersion: prompt.wordListVersion });
}

export function bestAmong(
  results: readonly TypingResult[],
  key: string,
  exceptId?: string,
): number | null {
  return results.reduce<number | null>(
    (highest, run) =>
      run.clientResultId === exceptId || recordKey(run) !== key
        ? highest
        : Math.max(highest ?? 0, run.wpm),
    null,
  );
}

export function bestsFromSummary(
  summary: ResultSummary,
): ReadonlyMap<string, number> {
  return new Map(
    summary.records.map(({ result }) => [recordKey(result), result.wpm]),
  );
}

export function isBetterRecord(
  candidate: TypingResult,
  current: TypingResult,
): boolean {
  return (
    candidate.wpm > current.wpm ||
    (candidate.wpm === current.wpm &&
      (candidate.accuracy > current.accuracy ||
        (candidate.accuracy === current.accuracy &&
          candidate.completedAt < current.completedAt)))
  );
}

/** Compares against runs saved before this one. Quotes, code, and custom text
    differ in length and difficulty each time, so they are never ranked. */
export function compareWithEarlier(
  result: TypingResult,
  earlier: readonly TypingResult[],
): RunComparison | null {
  if (result.contentType !== "words") return null;
  const best = bestAmong(earlier, recordKey(result), result.clientResultId);
  if (best === null) return { kind: "first" };
  return result.wpm > best
    ? { kind: "best", previousWpm: best }
    : { kind: "behind", bestWpm: best };
}

/** Compares against an account summary that already includes this run. */
export function compareWithSummary(
  result: TypingResult,
  summary: ResultSummary,
  /** The best of this test before the run, when it is known. */
  previousWpm?: number,
): RunComparison | null {
  if (result.contentType !== "words") return null;
  const key = recordKey(result);
  const record = summary.records.find(
    (candidate) => recordKey(candidate.result) === key,
  );
  if (record === undefined) return null;
  return record.result.clientResultId === result.clientResultId
    ? previousWpm === undefined
      ? { kind: "best" }
      : { kind: "best", previousWpm }
    : { kind: "behind", bestWpm: record.result.wpm };
}

/** Speed at which the headline becomes words per minute. Below it, accuracy
    is the number worth watching. */
export const SPEED_LEADS_FROM_WPM = 20;

const TREND_RUNS = 16;
const MIN_TREND_RUNS = 4;

export interface TestGroup {
  key: string;
  label: string;
  /** Oldest first. */
  runs: readonly TypingResult[];
}

/** The tests someone takes most, each with its recent runs. Mixing different
    tests in one chart would show changes in the test, not in the typist. */
export function testGroups(
  newestFirst: readonly TypingResult[],
): readonly TestGroup[] {
  const groups = new Map<string, TypingResult[]>();
  for (const result of newestFirst) {
    // Custom text differs every time, so there is no trend to read in it.
    if (result.contentType === "custom") continue;
    const key =
      result.contentType === "words"
        ? recordKey(result)
        : `${result.contentType}:${result.codeLanguage ?? ""}`;
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [result]);
    else group.push(result);
  }
  return [...groups]
    .sort((left, right) => right[1].length - left[1].length)
    .slice(0, 4)
    .map(([key, runs]) => {
      const [latest] = runs;
      return {
        key,
        label:
          latest === undefined
            ? ""
            : latest.contentType === "words"
              ? formatMode(latest)
              : latest.contentType === "quote"
                ? "quotes"
                : `${codeLanguageLabel(latest.codeLanguage ?? "python3")} code`,
        runs: runs.slice(0, TREND_RUNS).reverse(),
      };
    });
}

function average(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0) / values.length;
}

/** Answers "am I getting better?" in words, or says how to find out. */
export function trendAnswer(runs: readonly TypingResult[]): {
  answer: string;
  rest: string;
} {
  if (runs.length < MIN_TREND_RUNS) {
    const more = MIN_TREND_RUNS - runs.length;
    return {
      answer: "Too early to say.",
      rest: `Take ${String(more)} more of this test and you will see.`,
    };
  }
  // Compare the start with the end, not one lucky run with another.
  const slice = Math.max(2, Math.floor(runs.length / 4));
  const early = runs.slice(0, slice);
  const late = runs.slice(-slice);
  const change = Math.round(
    average(late.map(({ wpm }) => wpm)) - average(early.map(({ wpm }) => wpm)),
  );
  const before = Math.round(average(early.map(({ accuracy }) => accuracy)));
  const after = Math.round(average(late.map(({ accuracy }) => accuracy)));
  const accuracy =
    before === after
      ? `accuracy held at ${String(after)}%`
      : `accuracy went from ${String(before)}% to ${String(after)}%`;
  const span = `over your last ${String(runs.length)} tests of this kind, and ${accuracy}.`;
  if (change >= 2) {
    return { answer: `Yes. ${String(change)} wpm faster`, rest: span };
  }
  if (change <= -2) {
    return after > before
      ? {
          answer: "More careful lately.",
          rest: `${String(-change)} wpm slower ${span}`,
        }
      : {
          answer: `A little slower lately, by ${String(-change)} wpm`,
          rest: span,
        };
  }
  return after >= before + 2
    ? { answer: "Yes, more accurate.", rest: `Speed held steady ${span}` }
    : { answer: "Holding steady", rest: span };
}
