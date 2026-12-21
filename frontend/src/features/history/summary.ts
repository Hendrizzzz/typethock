import type { ResultRecord, ResultSummary } from "../../api/client";
import type { TypingResult } from "../typing/types";
import { isBetterRecord, recordKey } from "./records";

export const EMPTY_SUMMARY: ResultSummary = {
  totalRuns: 0,
  totalPracticeMs: 0,
  highestWpm: 0,
  averageAccuracy: 0,
  records: [],
};

function recordFor(result: TypingResult): ResultRecord {
  return {
    key: {
      mode: result.mode,
      modeValue: result.modeValue,
      punctuation: result.punctuation,
      numbers: result.numbers,
      contentType: result.contentType,
      language: result.language,
      wordListVersion: result.wordListVersion,
      ...(result.codeLanguage === undefined
        ? {}
        : { codeLanguage: result.codeLanguage }),
      errorPolicy: result.errorPolicy,
    },
    result,
  };
}

/** Adds results the summary does not know about yet. */
export function addToSummary(
  base: ResultSummary,
  results: readonly TypingResult[],
): ResultSummary {
  if (results.length === 0) {
    return base;
  }
  const totalRuns = base.totalRuns + results.length;
  const accuracyTotal =
    base.averageAccuracy * base.totalRuns +
    results.reduce((total, result) => total + result.accuracy, 0);
  const records = new Map<string, ResultRecord>(
    base.records.map((record) => [recordKey(record.result), record]),
  );
  for (const result of results) {
    const key = recordKey(result);
    const current = records.get(key);
    if (current === undefined || isBetterRecord(result, current.result)) {
      records.set(key, recordFor(result));
    }
  }
  return {
    totalRuns,
    totalPracticeMs:
      base.totalPracticeMs +
      results.reduce((total, result) => total + result.durationMs, 0),
    highestWpm: results.reduce(
      (highest, result) => Math.max(highest, result.wpm),
      base.highestWpm,
    ),
    averageAccuracy: accuracyTotal / totalRuns,
    records: [...records.values()],
  };
}
