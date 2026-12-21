import { describe, expect, it } from "vitest";

import type { TypingResult } from "../typing/types";
import {
  compareWithEarlier,
  compareWithSummary,
  formatMode,
  testGroups,
  trendAnswer,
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
  it("distinguishes first, best, and slower runs", () => {
    const earlier = [run({ wpm: 60 }), run({ wpm: 70.2 })];
    expect(compareWithEarlier(run({ wpm: 50 }), [])).toEqual({ kind: "first" });
    expect(compareWithEarlier(run({ wpm: 75 }), earlier)).toEqual({
      kind: "best",
      previousWpm: 70.2,
    });
    expect(compareWithEarlier(run({ wpm: 65 }), earlier)).toEqual({
      kind: "behind",
      bestWpm: 70.2,
    });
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
    expect(compareWithSummary(current, summary(current), 72)).toEqual({
      kind: "best",
      previousWpm: 72,
    });
    expect(compareWithSummary(current, summary(run({ wpm: 90 })))).toEqual({
      kind: "behind",
      bestWpm: 90,
    });
  });
});

describe("am I getting better", () => {
  const speeds = (...values: number[]) => values.map((wpm) => run({ wpm }));

  it("groups by test, most taken first, and puts each oldest first", () => {
    const newest = run({ wpm: 70 });
    const oldest = run({ wpm: 50 });
    const groups = testGroups([
      newest,
      run({ modeValue: 15 }),
      run({ contentType: "custom" }),
      oldest,
    ]);
    expect(groups.map(({ label }) => label)).toEqual([
      "30 seconds",
      "15 seconds",
    ]);
    expect(groups[0]?.runs).toEqual([oldest, newest]);
  });

  it("answers plainly, and only once there is enough to go on", () => {
    expect(trendAnswer(speeds(50)).answer).toBe("Too early to say.");
    expect(trendAnswer(speeds(50)).rest).toContain("Take 3 more");
    expect(trendAnswer(speeds(50, 50, 60, 60)).answer).toBe(
      "Yes. 10 wpm faster",
    );
    expect(trendAnswer(speeds(60, 60, 60, 61)).answer).toBe("Holding steady");
    expect(trendAnswer(speeds(60, 60, 50, 50)).answer).toContain("slower");
    expect(
      trendAnswer([
        run({ wpm: 60, accuracy: 90 }),
        run({ wpm: 60, accuracy: 90 }),
        run({ wpm: 50, accuracy: 97 }),
        run({ wpm: 50, accuracy: 97 }),
      ]).answer,
    ).toBe("More careful lately.");
  });
});

describe("labels", () => {
  it("names tests in plain words", () => {
    expect(formatMode(run())).toBe("30 seconds");
    expect(
      formatMode(run({ mode: "words", modeValue: 25, punctuation: true })),
    ).toBe("25 words, punctuation");
    expect(
      formatMode(
        run({ contentType: "code", codeLanguage: "python3", modeValue: 5 }),
      ),
    ).toBe("Python 3, 5 lines");
  });
});
