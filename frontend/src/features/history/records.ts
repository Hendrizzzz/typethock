import type { ResultSummary } from "../../api/client";
import { codeLanguageLabel } from "../typing/codeCorpus";
import type { TypingResult } from "../typing/types";

/** How a finished run compares with earlier runs of exactly the same test. */
export type RunComparison =
  | { kind: "first" }
  | { kind: "best"; previousWpm?: number }
  | { kind: "behind"; bestWpm: number };

export function formatMode(result: TypingResult): string {
  const modifiers = [
    result.language === "es" ? "Spanish" : "",
    result.errorPolicy === "strict" ? "strict" : "",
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
  return [...test, ...modifiers].join(" · ");
}

/** Runs are only comparable when every part of the test setup matches. */
export function recordKey(result: TypingResult): string {
  return [
    result.mode,
    String(result.modeValue),
    String(result.punctuation),
    String(result.numbers),
    result.contentType,
    result.language,
    result.codeLanguage ?? "",
    result.wordListVersion,
    result.errorPolicy,
  ].join(":");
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
  const key = recordKey(result);
  const best = earlier.reduce<number | null>(
    (highest, run) =>
      run.clientResultId === result.clientResultId || recordKey(run) !== key
        ? highest
        : Math.max(highest ?? 0, run.wpm),
    null,
  );
  if (best === null) return { kind: "first" };
  return result.wpm > best
    ? { kind: "best", previousWpm: best }
    : { kind: "behind", bestWpm: best };
}

/** Compares against an account summary that already includes this run. */
export function compareWithSummary(
  result: TypingResult,
  summary: ResultSummary,
): RunComparison | null {
  if (result.contentType !== "words") return null;
  const key = recordKey(result);
  const record = summary.records.find(
    (candidate) => recordKey(candidate.result) === key,
  );
  if (record === undefined) return null;
  return record.result.clientResultId === result.clientResultId
    ? { kind: "best" }
    : { kind: "behind", bestWpm: record.result.wpm };
}

export function comparisonMessage(
  comparison: RunComparison,
  wpm: number,
): string {
  if (comparison.kind === "first") {
    return "First run of this test. This is the score to beat.";
  }
  if (comparison.kind === "best") {
    const gain =
      comparison.previousWpm === undefined
        ? 0
        : Math.round(wpm) - Math.round(comparison.previousWpm);
    return gain > 0
      ? `New personal best, up ${String(gain)} wpm`
      : "New personal best";
  }
  const gap = Math.round(comparison.bestWpm) - Math.round(wpm);
  return gap > 0
    ? `${String(gap)} wpm below your best of ${String(Math.round(comparison.bestWpm))}`
    : "Level with your personal best";
}

export interface PracticeActivity {
  testsToday: number;
  msToday: number;
  /** Consecutive days with a run, ending today or yesterday. */
  streakDays: number;
}

function dayKey(date: Date): string {
  return [date.getFullYear(), date.getMonth(), date.getDate()].join("-");
}

export function practiceActivity(
  results: readonly TypingResult[],
  now: Date,
): PracticeActivity {
  const today = dayKey(now);
  const todayRuns = results.filter(
    (result) => dayKey(new Date(result.completedAt)) === today,
  );
  const days = new Set(
    results.map((result) => dayKey(new Date(result.completedAt))),
  );
  // Step by calendar date, not by 24 hours, so clock changes cannot skip a day.
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!days.has(today)) cursor.setDate(cursor.getDate() - 1);
  let streakDays = 0;
  while (days.has(dayKey(cursor))) {
    streakDays += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return {
    testsToday: todayRuns.length,
    msToday: todayRuns.reduce((total, run) => total + run.durationMs, 0),
    streakDays,
  };
}

const TREND_RUNS = 30;

/** Oldest-first recent runs of the most practised test; mixing different
    tests in one line would show changes in the test, not in the typist. */
export function trendRuns(
  newestFirst: readonly TypingResult[],
): readonly TypingResult[] {
  const groups = new Map<string, TypingResult[]>();
  for (const result of newestFirst) {
    if (result.contentType !== "words") continue;
    const key = recordKey(result);
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [result]);
    else group.push(result);
  }
  let largest: TypingResult[] = [];
  for (const group of groups.values()) {
    if (group.length > largest.length) largest = group;
  }
  return largest.length < 2 ? [] : largest.slice(0, TREND_RUNS).reverse();
}
