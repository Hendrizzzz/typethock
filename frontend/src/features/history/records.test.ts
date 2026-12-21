import { describe, expect, it } from "vitest";

import type { TypingResult } from "../typing/types";
import {
  compareWithEarlier,
  compareWithSummary,
  comparisonMessage,
  formatMode,
  practiceActivity,
  trendRuns,
} from "./records";

let sequence = 0;
function run(overrides: Partial<TypingResult> = {}): TypingResult {
  sequence += 1;
  return {
    clientResultId: `run-${String(sequence)}`,
    mode: "time",
    modeValue: 30,
    punctuation: false,
    numbers: false,
    contentType: "words",
    language: "en",
    wordListVersion: "en-v1",
    errorPolicy: "normal",
    durationMs: 30_000,
    wpm: 60,
    rawWpm: 60,
    accuracy: 98,
    consistency: 90,
    paceBuckets: [],
    completedAt: new Date(2026, 5, 10, 12).toISOString(),
    completionReason: "time",
    typedCharacters: 0,
    correctAttempts: 0,
    incorrectAttempts: 0,
    correctCharacters: 0,
    incorrectCharacters: 0,
    missingCharacters: 0,
    extraAttempts: 0,
    correctedErrors: 0,
    ...overrides,
  };
}

describe("run comparison", () => {
  it("distinguishes first, best, tied, and slower runs", () => {
    const earlier = [run({ wpm: 60 }), run({ wpm: 70.2 })];
    const message = (wpm: number, runs = earlier) => {
      const comparison = compareWithEarlier(run({ wpm }), runs);
      return comparison === null ? null : comparisonMessage(comparison, wpm);
    };
    expect(message(50, [])).toMatch(/^First run/u);
    expect(message(75)).toBe("New personal best, up 5 wpm");
    expect(message(70.3)).toBe("New personal best");
    expect(message(70.2)).toBe("Level with your personal best");
    expect(message(65)).toBe("5 wpm below your best of 70");
  });

  it("never compares across different tests or unranked text", () => {
    expect(compareWithEarlier(run(), [run({ modeValue: 15, wpm: 99 })])).toEqual(
      { kind: "first" },
    );
    expect(
      compareWithEarlier(run({ contentType: "quote" }), [run()]),
    ).toBeNull();
  });

  it("reads an account best from a summary that includes the run", () => {
    const current = run({ wpm: 80 });
    const summary = (result: TypingResult) => ({
      totalRuns: 1,
      totalPracticeMs: 0,
      highestWpm: result.wpm,
      averageAccuracy: 98,
      records: [{ key: result, result }],
    });
    expect(compareWithSummary(current, summary(current))).toEqual({
      kind: "best",
    });
    expect(compareWithSummary(current, summary(run({ wpm: 90 })))).toEqual({
      kind: "behind",
      bestWpm: 90,
    });
  });
});

describe("practice activity", () => {
  const now = new Date(2026, 5, 10, 18);
  const daysAgo = (days: number) =>
    run({ completedAt: new Date(2026, 5, 10 - days, 9).toISOString() });

  it("counts today and keeps yesterday's streak alive", () => {
    expect(practiceActivity([daysAgo(0), daysAgo(0), daysAgo(1)], now)).toEqual({
      testsToday: 2,
      msToday: 60_000,
      streakDays: 2,
    });
    expect(practiceActivity([daysAgo(1), daysAgo(2)], now).streakDays).toBe(2);
    expect(practiceActivity([daysAgo(2)], now).streakDays).toBe(0);
  });
});

describe("trend and labels", () => {
  it("plots the most practised test, oldest first", () => {
    const newest = run({ wpm: 70 });
    const oldest = run({ wpm: 50 });
    expect(trendRuns([newest, run({ modeValue: 15 }), oldest])).toEqual([
      oldest,
      newest,
    ]);
    expect(trendRuns([newest])).toEqual([]);
  });

  it("names tests in plain words", () => {
    expect(formatMode(run())).toBe("30 seconds");
    expect(
      formatMode(run({ mode: "words", modeValue: 25, punctuation: true })),
    ).toBe("25 words · punctuation");
    expect(
      formatMode(
        run({ contentType: "code", codeLanguage: "python3", modeValue: 5 }),
      ),
    ).toBe("Python 3 · 5 lines");
  });
});
