import { beforeEach, describe, expect, it } from "vitest";

import { createTypingState, typingReducer } from "../typing/reducer";
import type {
  PaceBucket,
  Prompt,
  TestConfig,
  TypingResult,
  TypingState,
} from "../typing/types";
import { challengeLink, readChallenge } from "./challenge";
import { FIRST_STEPS } from "./firstSteps";
import {
  clearThisDevice,
  easierKeys,
  finishRoutineStep,
  loadRunDetails,
  practiceDays,
  rememberRun,
  routineDone,
  saveRunDetail,
  weakKeys,
} from "./practiceStore";
import {
  pickQuote,
  practiceWords,
  symbolLines,
  symbolPrompt,
} from "./practiceText";
import {
  buildRunDetail,
  describeKey,
  describeSecond,
  missedKeys,
  pacePoints,
} from "./runDetail";

const config: TestConfig = {
  mode: "words",
  modeValue: 2,
  punctuation: false,
  numbers: false,
  contentType: "custom",
  language: "en",
  errorPolicy: "normal",
};

/** Types into a prompt, one character every 100 ms; \b is Backspace. */
function type(
  words: string[],
  keys: string,
  overrides: Partial<TestConfig> = {},
): TypingState {
  let state = createTypingState(
    { ...config, ...overrides, modeValue: words.length },
    {
      id: "test",
      seed: 1,
      wordListVersion: "custom-v1",
      generatorVersion: 1,
      language: "en",
      words,
    },
    "run",
  );
  Array.from(keys).forEach((grapheme, index) => {
    const at = { now: index * 100, wallNow: index * 100 };
    state = typingReducer(
      state,
      grapheme === "\b"
        ? { type: "backspace", ...at }
        : { type: "insert", grapheme, ...at },
    );
  });
  return state;
}

const bucket = (correctCharacters: number, errors = 0): PaceBucket => ({
  durationMs: 1_000,
  typedCharacters: 10,
  correctCharacters,
  rawCharacters: correctCharacters,
  errors,
});

beforeEach(() => {
  localStorage.clear();
});

describe("run detail", () => {
  it("places words and mistakes in the second they happened", () => {
    const state = type(["the", "that"], "txe\b\bhe thzt");
    const detail = buildRunDetail(state, [
      { ...bucket(3, 1), durationMs: 900 },
      bucket(8, 1),
    ]);
    expect(detail[0]?.words).toEqual(["the", "that"]);
    expect(detail[0]?.slips).toEqual([{ want: "h", got: "x", word: "the" }]);
    expect(detail[1]?.slips).toEqual([{ want: "a", got: "z", word: "that" }]);
    expect(missedKeys(detail)).toEqual([
      { key: "h", count: 1 },
      { key: "a", count: 1 },
    ]);
    expect(describeKey(detail, "h")).toBe(
      "Instead of h you typed x once. In “the”.",
    );
  });

  it("keeps a late mistake without pinning it on an earlier second", () => {
    const state = type(["uvwx"], "uvwz\bx");
    const detail = buildRunDetail(state, [{ ...bucket(3), durationMs: 200 }]);
    expect(detail[0]?.slips).toEqual([]);
    expect(missedKeys(detail)).toEqual([{ key: "x", count: 1 }]);
  });

  it("does not blame right letters while a mistake waits to be fixed", () => {
    const state = type(["the", "cat"], "xhe cat", { errorPolicy: "strict" });
    const [second] = buildRunDetail(state, [bucket(0, 7)]);
    expect(second?.slips).toEqual([{ want: "t", got: "x", word: "the" }]);
  });

  it("names early spaces and extra letters", () => {
    const [second] = buildRunDetail(type(["cat", "is"], "ca iss"), [bucket(2)]);
    expect(second?.slips).toEqual([{ want: "t", got: " ", word: "cat" }]);
    const [extra] = buildRunDetail(type(["cat", "is"], "cats "), [bucket(2)]);
    expect(extra?.slips).toEqual([{ want: "", got: "s", word: "cat" }]);
  });

  it("describes a second, with or without the words", () => {
    const points = pacePoints([bucket(5), bucket(15), bucket(20, 2)]);
    expect(points[2]?.soFar).toBe(80);
    expect(describeSecond(points, null, 0)).toBe(
      "Second 1: about 90 wpm. No mistakes.",
    );
    expect(describeSecond(points, null, 2)).toContain(
      "80 for the test so far. 2 mistakes.",
    );
  });
});

describe("practice memory", () => {
  const now = new Date(2026, 5, 10, 12);
  const practise = (keys: string, words: string[], when = now) => {
    const state = type(words, keys);
    rememberRun(
      "guest",
      {
        durationMs: 60_000,
        detail: buildRunDetail(state, [bucket(3), bucket(3)]),
        events: state.inputEvents,
      },
      when,
    );
  };

  it("learns a weak key, then lets it go once it is easy", () => {
    practise("cxt cxt", ["cat", "cat"]);
    expect(weakKeys("guest", now)).toEqual([
      { key: "a", missesThisWeek: 2, slow: false },
    ]);
    expect(weakKeys("someone-else", now)).toEqual([]);
    const words = Array.from({ length: 12 }, () => "cat");
    practise(words.join(" "), words);
    expect(weakKeys("guest", now)).toEqual([]);
    expect(easierKeys("guest", now)).toEqual(["a"]);
  });

  it("counts days from this device and from other devices", () => {
    practise("cat cat", ["cat", "cat"]);
    const elsewhere = {
      completedAt: new Date(2026, 5, 9, 12).toISOString(),
      durationMs: 30_000,
    } as TypingResult;
    expect([...practiceDays("guest", [elsewhere])]).toEqual([
      ["2026-06-09", 30_000],
      ["2026-06-10", 60_000],
    ]);
  });

  it("never stores keys in the order they were typed", () => {
    practise("zebra fox", ["zebra", "fox"]);
    const stored = JSON.parse(
      localStorage.getItem("typethock.practice.v1.guest") ?? "{}",
    ) as { keys: Record<string, unknown> };
    const keys = Object.keys(stored.keys);
    expect(keys).toEqual([...keys].sort());
    expect(keys.join("")).not.toContain("zebr");
  });

  it("starts the routine over each day", () => {
    finishRoutineStep("guest", 0, now);
    finishRoutineStep("guest", 1, now);
    expect(routineDone("guest", now)).toBe(2);
    expect(routineDone("guest", new Date(2026, 5, 11))).toBe(0);
  });

  it("keeps recent run details, survives bad data, and clears on request", () => {
    for (let index = 0; index < 45; index += 1) {
      saveRunDetail("guest", `run-${String(index)}`, []);
    }
    expect(loadRunDetails("guest").size).toBe(40);
    localStorage.setItem("typethock.practice.v1.guest", '{"keys":{"a":7}}');
    localStorage.setItem("typethock.run-details.v1.guest", '[{"id":1}]');
    expect(weakKeys("guest", now)).toEqual([]);
    expect(loadRunDetails("guest").size).toBe(0);
    localStorage.setItem("someone-elses-site-data", "stay");
    clearThisDevice();
    expect(localStorage.length).toBe(1);
  });
});

describe("practice text", () => {
  it("builds a round from the hard keys", () => {
    const words = practiceWords(["q", "z"], 7);
    expect(words.length).toBeGreaterThanOrEqual(20);
    expect(words.every((word) => /[qz]/u.test(word))).toBe(true);
    expect(practiceWords(["{", "3"], 7).join(" ")).toMatch(/\{.*3|3.*\{/u);
    expect(practiceWords(["~"], 7).join(" ")).toContain("~");
    expect(practiceWords([], 7)).toHaveLength(20);
  });

  it("gives everyone the same short quote on the same day", () => {
    const morning = new Date(2026, 5, 10, 7);
    const evening = new Date(2026, 5, 10, 22);
    expect(pickQuote("today", 1, morning)).toBe(pickQuote("today", 99, evening));
    expect(pickQuote("today", 1, morning)).not.toBe(
      pickQuote("today", 1, new Date(2026, 5, 11)),
    );
  });

  it("finds symbol-heavy lines in every language", () => {
    for (const language of ["cpp", "java", "python3", "c", "csharp", "javascript", "typescript", "go"] as const) {
      expect(symbolLines(language, 3).length).toBeGreaterThanOrEqual(2);
    }
  });

  it("only asks beginners for letters they have met", () => {
    const met = new Set<string>();
    for (const { adds, words } of FIRST_STEPS) {
      Array.from(adds).forEach((letter) => met.add(letter));
      expect(words).toHaveLength(10);
      expect(new Set(words).size).toBe(10);
      expect(
        Array.from(words.join("")).filter((letter) => !met.has(letter)),
      ).toEqual([]);
    }
    expect(met.size).toBe(26);
  });
});

describe("challenge links", () => {
  const result = {
    contentType: "words",
    mode: "time",
    modeValue: 30,
    language: "es",
    punctuation: true,
    numbers: false,
    wpm: 83.6,
  } as TypingResult;

  const prompt: Prompt = {
    id: "gen1",
    seed: 1,
    wordListVersion: "en-v1",
    generatorVersion: 1,
    language: "en",
    words: ["a", "b"],
  };

  it("keeps symbol lines as symbol lines", () => {
    const code = {
      ...result,
      contentType: "code",
      mode: "words",
      modeValue: 5,
      codeLanguage: "go",
      punctuation: false,
    } as TypingResult;
    const link = challengeLink("https://example.test", code, symbolPrompt("go", 9));
    expect(readChallenge(new URL(link).hash)).toMatchObject({
      seed: 9,
      symbols: true,
      config: { contentType: "code", codeLanguage: "go" },
    });
  });

  it("carries the same test and the score", () => {
    const link = challengeLink("https://example.test", result, {
      ...prompt,
      seed: 4_000_000_000,
      lowercase: true,
    });
    expect(readChallenge(new URL(link).hash)).toEqual({
      seed: 4_000_000_000,
      wpm: 84,
      lowercase: true,
      symbols: false,
      config: {
        contentType: "words",
        mode: "time",
        modeValue: 30,
        language: "es",
        punctuation: true,
        numbers: false,
        errorPolicy: "normal",
      },
    });
  });

  it("ignores links that make no sense", () => {
    for (const hash of [
      "",
      "#race=",
      "#race=2.words.time.30.en.-.1.80",
      "#race=1.words.time.31.en.-.1.80",
      "#race=1.words.time.30.fr.-.1.80",
      "#race=1.custom.words.30.en.-.1.80",
      "#race=1.code.words.9.cobol.-.1.80",
      "#race=1.words.time.30.en.-.1.9999",
      "#race=1.words.time.30.en.-.-4.80",
      "#race=1.words.time.30.en.-.1.80.more",
      "#race=1.quote.fake.-3.zz.zz..",
      "#race=1.quote.words.10.en.-..",
      "#race=1.words.time.30.en.x.1.80",
    ]) {
      expect(readChallenge(hash)).toBeNull();
    }
  });
});
