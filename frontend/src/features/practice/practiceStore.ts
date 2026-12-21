import type { TypingInputEvent, TypingResult } from "../typing/types";
import { isRecord, readJson, writeJson } from "../typing/storage";
import { missedKeys, type RunDetail } from "./runDetail";

// Practice memory: which keys are hard, which days had practice, and what
// happened inside recent runs. All of it stays in this browser. Each person
// signed in on a shared computer has their own; guests share one.

const STORE_PREFIX = "typethock.practice.v1.";
const DETAILS_PREFIX = "typethock.run-details.v1.";
const MAX_DETAILS = 40;
const MAX_DAYS = 400;
const WEAK_LIMIT = 4;
/** Below this many tries, a slow key may only be an unfamiliar one. */
const SLOW_MIN_HITS = 12;

interface KeyMemory {
  /** Recent misses, fading as the key is typed correctly. */
  weight: number;
  hits: number;
  /** Typical time to reach this key, in milliseconds. */
  ms: number;
  /** Misses per local day, for "9 this week". */
  missesByDay: Record<string, number>;
  wasWeak: boolean;
  /** The day this key last stopped being hard. */
  leftOn?: string;
}

interface PracticeMemory {
  keys: Record<string, KeyMemory>;
  days: Record<string, number>;
  routine: { day: string; done: number };
  step: number;
}

export interface WeakKey {
  key: string;
  missesThisWeek: number;
  slow: boolean;
}

export function dayKey(date: Date): string {
  return [
    String(date.getFullYear()),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function daysAgo(now: Date, days: number): string {
  // Step by calendar date, not by 24 hours, so clock changes cannot skip one.
  return dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days));
}

function numbers(value: unknown): Record<string, number> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, number] =>
        typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] >= 0,
    ),
  );
}

function load(owner: string): PracticeMemory {
  const stored = readJson(STORE_PREFIX + owner);
  const memory: PracticeMemory = {
    keys: {},
    days: {},
    routine: { day: "", done: 0 },
    step: 0,
  };
  if (!isRecord(stored)) return memory;
  memory.days = numbers(stored.days);
  if (typeof stored.step === "number" && Number.isInteger(stored.step)) {
    memory.step = Math.max(0, stored.step);
  }
  if (isRecord(stored.routine)) {
    const { day, done } = stored.routine;
    if (typeof day === "string" && typeof done === "number") {
      memory.routine = { day, done };
    }
  }
  if (isRecord(stored.keys)) {
    for (const [key, value] of Object.entries(stored.keys)) {
      if (!isRecord(value)) continue;
      const { weight, hits, ms } = numbers(value);
      memory.keys[key] = {
        weight: weight ?? 0,
        hits: hits ?? 0,
        ms: ms ?? 0,
        missesByDay: numbers(value.missesByDay),
        wasWeak: value.wasWeak === true,
        ...(typeof value.leftOn === "string" ? { leftOn: value.leftOn } : {}),
      };
    }
  }
  return memory;
}

function save(owner: string, memory: PracticeMemory): void {
  writeJson(STORE_PREFIX + owner, {
    ...memory,
    // Alphabetical, so the order of first use never hints at private text.
    keys: Object.fromEntries(
      Object.entries(memory.keys).sort(([left], [right]) =>
        left < right ? -1 : 1,
      ),
    ),
  });
}

function typicalMs(keys: Record<string, KeyMemory>): number {
  const known = Object.values(keys)
    .filter(({ hits, ms }) => hits >= SLOW_MIN_HITS && ms > 0)
    .map(({ ms }) => ms)
    .sort((left, right) => left - right);
  return known.length < 8 ? 0 : (known[Math.floor(known.length / 2)] ?? 0);
}

function isSlow(memory: KeyMemory, typical: number): boolean {
  return (
    typical > 0 && memory.hits >= SLOW_MIN_HITS && memory.ms > typical * 1.6
  );
}

function isWeak(memory: KeyMemory, typical: number): boolean {
  return memory.weight >= 0.9 || isSlow(memory, typical);
}

export interface FinishedRun {
  durationMs: number;
  detail: RunDetail;
  events: readonly TypingInputEvent[];
}

/** Adds one finished run, of any kind, to what this browser remembers. */
export function rememberRun(
  owner: string,
  { durationMs, detail, events }: FinishedRun,
  now: Date,
): void {
  const memory = load(owner);
  const today = dayKey(now);
  memory.days[today] = (memory.days[today] ?? 0) + durationMs;
  memory.days = Object.fromEntries(
    Object.entries(memory.days)
      .sort(([left], [right]) => right.localeCompare(left))
      .slice(0, MAX_DAYS),
  );

  const at = (key: string): KeyMemory =>
    (memory.keys[key] ??= {
      weight: 0,
      hits: 0,
      ms: 0,
      missesByDay: {},
      wasWeak: false,
    });
  let previousMs: number | null = null;
  for (const event of events) {
    const interval: number =
      previousMs === null ? 0 : event.elapsedMs - previousMs;
    previousMs = event.elapsedMs;
    const key = event.grapheme.toLocaleLowerCase();
    if (event.type !== "insert" || !event.correct || key.trim() === "") continue;
    const entry = at(key);
    entry.hits += 1;
    entry.weight = Math.max(0, entry.weight - 0.12);
    // A long gap is a pause to think, not a slow key.
    if (interval > 0 && interval < 2_500) {
      entry.ms = entry.ms === 0 ? interval : entry.ms * 0.85 + interval * 0.15;
    }
  }
  for (const { key, count } of missedKeys(detail)) {
    if (key.trim() === "") continue;
    const entry = at(key);
    entry.weight = Math.min(8, entry.weight + count);
    entry.missesByDay[today] = (entry.missesByDay[today] ?? 0) + count;
  }

  const typical = typicalMs(memory.keys);
  const oldest = daysAgo(now, 13);
  for (const entry of Object.values(memory.keys)) {
    const weak = isWeak(entry, typical);
    if (entry.wasWeak && !weak) entry.leftOn = today;
    if (weak) delete entry.leftOn;
    entry.wasWeak = weak;
    entry.missesByDay = Object.fromEntries(
      Object.entries(entry.missesByDay).filter(([day]) => day >= oldest),
    );
  }
  save(owner, memory);
}

export function weakKeys(owner: string, now: Date): WeakKey[] {
  const { keys } = load(owner);
  const typical = typicalMs(keys);
  const weekStart = daysAgo(now, 6);
  return Object.entries(keys)
    .filter(([, entry]) => isWeak(entry, typical))
    .sort(
      ([, left], [, right]) =>
        right.weight - left.weight || right.ms - left.ms,
    )
    .slice(0, WEAK_LIMIT)
    .map(([key, entry]) => ({
      key,
      slow: isSlow(entry, typical),
      missesThisWeek: Object.entries(entry.missesByDay)
        .filter(([day]) => day >= weekStart)
        .reduce((total, [, count]) => total + count, 0),
    }));
}

/** Keys that stopped being hard during the last seven days. */
export function easierKeys(owner: string, now: Date): string[] {
  const weekStart = daysAgo(now, 6);
  return Object.entries(load(owner).keys)
    .filter(([, { leftOn }]) => leftOn !== undefined && leftOn >= weekStart)
    .map(([key]) => key)
    .slice(0, 4);
}

/** Practice time per local day. Results fill in days from other devices. */
export function practiceDays(
  owner: string,
  results: readonly TypingResult[],
): Map<string, number> {
  const fromResults = new Map<string, number>();
  for (const result of results) {
    const day = dayKey(new Date(result.completedAt));
    fromResults.set(day, (fromResults.get(day) ?? 0) + result.durationMs);
  }
  for (const [day, ms] of Object.entries(load(owner).days)) {
    fromResults.set(day, Math.max(ms, fromResults.get(day) ?? 0));
  }
  return fromResults;
}

export const ROUTINE_STEPS = 3;

/** How many steps of today's routine are done. */
export function routineDone(owner: string, now: Date): number {
  const { routine } = load(owner);
  return routine.day === dayKey(now)
    ? Math.min(ROUTINE_STEPS, Math.max(0, routine.done))
    : 0;
}

export function finishRoutineStep(owner: string, step: number, now: Date): void {
  const memory = load(owner);
  const done = routineDone(owner, now);
  memory.routine = { day: dayKey(now), done: Math.max(done, step + 1) };
  save(owner, memory);
}

export function loadFirstStep(owner: string): number {
  return load(owner).step;
}

export function saveFirstStep(owner: string, step: number): void {
  save(owner, { ...load(owner), step });
}

function isRunDetail(value: unknown): value is RunDetail {
  return (
    Array.isArray(value) &&
    value.every(
      (second: unknown) =>
        isRecord(second) &&
        Array.isArray(second.words) &&
        second.words.every((word) => typeof word === "string") &&
        Array.isArray(second.slips) &&
        second.slips.every(
          (slip: unknown) =>
            isRecord(slip) &&
            typeof slip.want === "string" &&
            typeof slip.got === "string" &&
            typeof slip.word === "string",
        ),
    )
  );
}

interface StoredDetail {
  id: string;
  detail: RunDetail;
}

function loadDetails(owner: string): StoredDetail[] {
  const stored = readJson(DETAILS_PREFIX + owner);
  if (!Array.isArray(stored)) return [];
  return stored.flatMap((entry: unknown) =>
    isRecord(entry) &&
    typeof entry.id === "string" &&
    isRunDetail(entry.detail)
      ? [{ id: entry.id, detail: entry.detail }]
      : [],
  );
}

export function saveRunDetail(
  owner: string,
  id: string,
  detail: RunDetail,
): void {
  const rest = loadDetails(owner).filter((entry) => entry.id !== id);
  writeJson(
    DETAILS_PREFIX + owner,
    [{ id, detail }, ...rest].slice(0, MAX_DETAILS),
  );
}

export function loadRunDetails(owner: string): Map<string, RunDetail> {
  return new Map(loadDetails(owner).map(({ id, detail }) => [id, detail]));
}

/** Removes everything TypeThock keeps in this browser. */
export function clearThisDevice(): boolean {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, index) =>
      localStorage.key(index),
    ).filter((key): key is string => key?.startsWith("typethock.") === true);
    keys.forEach((key) => {
      localStorage.removeItem(key);
    });
    return true;
  } catch {
    return false;
  }
}
