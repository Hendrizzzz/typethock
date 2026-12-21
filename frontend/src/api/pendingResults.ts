import type { TypingResult } from "../features/typing/types";
import {
  isTypingResult,
  migrateUnversionedTypingResult,
} from "../features/typing/storage";
import { isRetryableApiError } from "./client";

interface PendingStore {
  version: 2;
  entries: PendingEntry[];
}

interface PendingEntry {
  ownerId: string;
  result: TypingResult;
}

const KEY = "typethock.pending-account-results.v2";
const LEGACY_KEY = "typethock.pending-account-results.v1";
const MAX_PENDING = 20;
const MAX_TOTAL_PENDING = 100;
/** Sent after the account service answers, so waiting results can follow. */
export const SERVER_REACHED_EVENT = "typethock:server-reached";
export const PENDING_RESULTS_CHANGED_EVENT = "typethock:pending-results-changed";
export type QueueOutcome = "queued" | "duplicate" | "full" | "unavailable";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizePendingEntry(value: unknown): PendingEntry | null {
  if (!isRecord(value) || typeof value.ownerId !== "string") {
    return null;
  }
  const result = migrateUnversionedTypingResult(value.result);
  return isTypingResult(result)
    ? { ownerId: value.ownerId, result }
    : null;
}

function read(): PendingStore {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "null") as unknown;
    if (
      isRecord(parsed) &&
      parsed.version === 2 &&
      Array.isArray(parsed.entries)
    ) {
      return {
        version: 2,
        entries: (parsed.entries as unknown[])
          .map(normalizePendingEntry)
          .filter((entry): entry is PendingEntry => entry !== null),
      };
    }
  } catch {
    // Corrupt or unavailable storage is treated as an empty queue.
  }
  return { version: 2, entries: [] };
}

function write(store: PendingStore): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
    window.dispatchEvent(new Event(PENDING_RESULTS_CHANGED_EVENT));
    return true;
  } catch {
    return false;
  }
}

export function loadPendingAccountResults(ownerId: string): TypingResult[] {
  return read().entries
    .filter((entry) => entry.ownerId === ownerId)
    .map((entry) => entry.result);
}

export function hasLegacyPendingAccountResults(ownerId: string): boolean {
  try {
    const parsed = JSON.parse(
      localStorage.getItem(LEGACY_KEY) ?? "null",
    ) as unknown;
    return (
      isRecord(parsed) &&
      parsed.version === 1 &&
      Array.isArray(parsed.entries) &&
      parsed.entries.some(
        (entry) =>
          isRecord(entry) &&
          entry.ownerId === ownerId &&
          isRecord(entry.result),
      )
    );
  } catch {
    return false;
  }
}

export function queueAccountResult(
  ownerId: string,
  result: TypingResult,
): QueueOutcome {
  const store = read();
  if (
    store.entries.some(
      (entry) =>
        entry.ownerId === ownerId &&
        entry.result.clientResultId === result.clientResultId,
    )
  ) {
    return "duplicate";
  }
  const ownerEntries = store.entries.filter((entry) => entry.ownerId === ownerId);
  const otherEntries = store.entries.filter((entry) => entry.ownerId !== ownerId);
  if (
    ownerEntries.length >= MAX_PENDING ||
    store.entries.length >= MAX_TOTAL_PENDING
  ) {
    return "full";
  }
  return write({
    version: 2,
    entries: [{ ownerId, result }, ...ownerEntries, ...otherEntries],
  })
    ? "queued"
    : "unavailable";
}

/** Reads the queue again first, because runs may finish during a request. */
function removePending(ownerId: string, clientResultId: string): void {
  const store = read();
  write({
    version: 2,
    entries: store.entries.filter(
      (entry) =>
        entry.ownerId !== ownerId ||
        entry.result.clientResultId !== clientResultId,
    ),
  });
}

export async function flushAccountResults(
  ownerId: string,
  save: (result: TypingResult) => Promise<unknown>,
): Promise<{ saved: number; discarded: number }> {
  const waiting = read()
    .entries.filter((entry) => entry.ownerId === ownerId)
    .reverse();
  let saved = 0;
  let discarded = 0;
  for (const { result } of waiting) {
    try {
      await save(result);
      saved += 1;
    } catch (error) {
      if (isRetryableApiError(error)) {
        break;
      }
      discarded += 1;
    }
    removePending(ownerId, result.clientResultId);
  }
  // Rewriting also drops entries that could not be read.
  write(read());
  return { saved, discarded };
}
