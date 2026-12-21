import type {
  CodeLanguage,
  Prompt,
  TestConfig,
  TypingResult,
} from "../typing/types";
import { CODE_LANGUAGES } from "../typing/codeCorpus";
import { TIME_VALUES, WORD_VALUES } from "../typing/types";
import { isSymbolPrompt } from "./practiceText";

/** The same words for a friend, and the score they are trying to beat. */
export interface Challenge {
  config: TestConfig;
  seed: number;
  lowercase: boolean;
  /** The symbol lines of the code test, not a whole exercise. */
  symbols: boolean;
  wpm: number;
}

const PREFIX = "#race=";

/** Everything travels in the link itself; nothing is stored on a server. */
export function challengeLink(
  origin: string,
  result: TypingResult,
  prompt: Prompt,
): string {
  const parts = [
    "1",
    result.contentType,
    result.mode,
    String(result.modeValue),
    result.codeLanguage ?? result.language,
    [
      result.punctuation ? "p" : "",
      result.numbers ? "n" : "",
      prompt.lowercase === true ? "l" : "",
      isSymbolPrompt(prompt) ? "s" : "",
    ].join("") || "-",
    String(prompt.seed),
    String(Math.round(result.wpm)),
  ];
  return `${origin}/${PREFIX}${parts.join(".")}`;
}

export function readChallenge(hash: string): Challenge | null {
  if (!hash.startsWith(PREFIX)) return null;
  const [version, contentType, mode, value, language, flags, seed, wpm, extra] =
    hash.slice(PREFIX.length).split(".");
  const modeValue = Number(value);
  const seedNumber = Number(seed);
  const score = Number(wpm);
  if (
    version !== "1" ||
    extra !== undefined ||
    flags === undefined ||
    !/^(?:-|p?n?l?s?)$/u.test(flags) ||
    flags === "" ||
    seed === "" ||
    wpm === "" ||
    !Number.isInteger(modeValue) ||
    !Number.isInteger(seedNumber) ||
    seedNumber < 0 ||
    seedNumber > 0xffff_ffff ||
    !Number.isInteger(score) ||
    score < 0 ||
    score > 400
  ) {
    return null;
  }
  const base = {
    modeValue,
    punctuation: false,
    numbers: false,
    language: "en" as const,
    errorPolicy: "normal" as const,
  };
  const done = (config: TestConfig): Challenge => ({
    config,
    seed: seedNumber,
    lowercase: flags.includes("l"),
    symbols: flags.includes("s"),
    wpm: score,
  });
  if (
    contentType !== "words" &&
    (mode !== "words" || modeValue < 2 || modeValue > 300)
  ) {
    return null;
  }
  if (contentType === "quote") {
    if (language !== "en") return null;
    return done({ ...base, contentType, mode: "words", modeValue: 25 });
  }
  if (contentType === "code") {
    const codeLanguage = CODE_LANGUAGES.find(({ id }) => id === language)?.id;
    return codeLanguage === undefined
      ? null
      : done({
          ...base,
          contentType,
          mode: "words",
          modeValue: 25,
          codeLanguage: codeLanguage satisfies CodeLanguage,
        });
  }
  const allowed: readonly number[] =
    mode === "time" ? TIME_VALUES : WORD_VALUES;
  if (
    contentType !== "words" ||
    (mode !== "time" && mode !== "words") ||
    !allowed.includes(modeValue) ||
    (language !== "en" && language !== "es")
  ) {
    return null;
  }
  return done({
    ...base,
    contentType,
    mode,
    language,
    punctuation: flags.includes("p"),
    numbers: flags.includes("n"),
  });
}
