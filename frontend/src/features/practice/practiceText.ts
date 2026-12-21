import {
  codeLanguageLabel,
  selectCodeExercise,
} from "../typing/codeCorpus";
import type { QuotePick } from "../typing/prefs";
import { ALL_ENGLISH_WORDS } from "../typing/packs";
import { PRACTICE_QUOTES_V3 } from "../typing/quotes";
import type { CodeLanguage, Prompt } from "../typing/types";

const PRACTICE_WORDS = 20;
const SHORT_QUOTE_WORDS = 14;
const LONG_QUOTE_WORDS = 20;

const quoteLengths = PRACTICE_QUOTES_V3.map(
  ({ text }) => text.split(/\s+/u).length,
);

function indexesWhere(matches: (words: number) => boolean): number[] {
  return quoteLengths.flatMap((length, index) =>
    matches(length) ? [index] : [],
  );
}

const SHORT_QUOTES = indexesWhere((words) => words <= SHORT_QUOTE_WORDS);
const LONG_QUOTES = indexesWhere((words) => words >= LONG_QUOTE_WORDS);

/** Spreads neighbouring numbers apart so nearby days get unlike quotes. */
function scatter(value: number): number {
  return Math.imul(value ^ (value >>> 7), 0x9e3779b1) >>> 0;
}

/** Picks a quote; the returned index doubles as the quote prompt's seed. */
export function pickQuote(pick: QuotePick, seed: number, today: Date): number {
  if (pick === "today") {
    const day =
      Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) /
      86_400_000;
    return SHORT_QUOTES[scatter(day) % SHORT_QUOTES.length] ?? 0;
  }
  const choices = pick === "short" ? SHORT_QUOTES : LONG_QUOTES;
  return choices[seed % choices.length] ?? 0;
}

function symbolCount(line: string): number {
  return line.replace(/[\p{L}\p{N}\s]/gu, "").length;
}

/** Real lines of code, chosen for how many symbols they use. */
export function symbolLines(
  language: CodeLanguage,
  seed: number,
  keys: readonly string[] = [],
): string[] {
  const found = new Map<string, number>();
  for (let offset = 0; offset < 24; offset += 1) {
    const { code } = selectCodeExercise(language, seed + offset * 17);
    for (const source of code.split("\n")) {
      const line = source.trim();
      if (line.length < 8 || line.length > 60) continue;
      if (keys.length > 0 && !keys.some((key) => line.includes(key))) continue;
      const symbols = symbolCount(line);
      if (symbols >= 4) found.set(line, symbols / line.length);
    }
  }
  return [...found]
    .sort((left, right) => right[1] - left[1])
    .slice(0, 5)
    .map(([line]) => line);
}

export function isSymbolPrompt({ id }: Prompt): boolean {
  return id.startsWith("symbols-");
}

export function symbolPrompt(language: CodeLanguage, seed: number): Prompt {
  return {
    id: `symbols-v1-${language}-${String(seed)}`,
    seed,
    wordListVersion: "code-v4",
    generatorVersion: 1,
    language: "en",
    codeLanguage: language,
    title: "Symbols",
    topic: codeLanguageLabel(language),
    lesson: "Short lines, chosen for the keys that prose never reaches.",
    words: symbolLines(language, seed),
  };
}

/** A short untimed round built around the keys someone finds hard. */
export function practiceWords(keys: readonly string[], seed: number): string[] {
  const letters = keys.filter((key) => /^\p{L}$/u.test(key));
  const symbols = keys.filter((key) => !/^[\p{L}\s]$/u.test(key));
  const digits = symbols.filter((key) => /^\p{N}$/u.test(key));
  const words: string[] = [];
  let state = (seed >>> 0) + 1;
  const next = (size: number): number => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return (state >>> 8) % size;
  };
  const lines = symbolLines(
    "typescript",
    seed,
    symbols.filter((key) => !digits.includes(key)),
  );
  if (symbols.length > digits.length) {
    words.push(...lines.slice(0, 2).join(" ").split(/\s+/u));
  }
  for (const digit of digits) {
    words.push(`${digit}${String(next(10))}`, `${String(next(10))}${digit}`);
  }
  // Some symbols never appear in the code samples; put them beside a word.
  for (const symbol of symbols) {
    if (words.some((word) => word.includes(symbol))) continue;
    const word = ALL_ENGLISH_WORDS[next(ALL_ENGLISH_WORDS.length)] ?? "word";
    words.push(`${symbol}${word}`, `${word}${symbol}`);
  }
  const pools = letters
    .map((letter) => ALL_ENGLISH_WORDS.filter((word) => word.includes(letter)))
    .filter((pool) => pool.length > 0);
  const recent: string[] = [];
  for (let index = 0; words.length < PRACTICE_WORDS; index += 1) {
    // Take turns, so every hard key gets the same attention.
    const pool = pools[index % Math.max(1, pools.length)] ?? ALL_ENGLISH_WORDS;
    let word = pool[next(pool.length)] ?? "word";
    for (let tries = 0; recent.includes(word) && tries < 8; tries += 1) {
      word = pool[next(pool.length)] ?? word;
    }
    recent.push(word);
    if (recent.length > 8) recent.shift();
    words.push(word);
  }
  return words;
}
