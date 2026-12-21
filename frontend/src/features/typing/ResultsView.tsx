import type { RefObject } from "react";

import {
  comparisonMessage,
  formatMode,
  type RunComparison,
} from "../history/records";
import { codeLanguageLabel } from "./codeCorpus";
import type { ResultSaveStatus, TypingResult } from "./types";
import { PaceChart } from "./PaceChart";

interface ResultsViewProps {
  result: TypingResult;
  saveStatus: ResultSaveStatus;
  comparison: RunComparison | null;
  restartButtonRef: RefObject<HTMLButtonElement | null>;
  onRestart: () => void;
  onChangeTest: () => void;
}

function characterSummary(result: TypingResult): string {
  return [
    `${String(result.correctCharacters)} correct`,
    result.incorrectCharacters > 0
      ? `${String(result.incorrectCharacters)} wrong`
      : "",
    result.extraAttempts > 0 ? `${String(result.extraAttempts)} extra` : "",
    result.missingCharacters > 0
      ? `${String(result.missingCharacters)} missed`
      : "",
  ]
    .filter(Boolean)
    .join(", ");
}

const SAVE_LABELS: Record<ResultSaveStatus, string> = {
  idle: "saving…",
  saved: "saved",
  queued: "saved here · sync pending",
  unavailable: "result could not be saved",
  "too-short": "too short · not saved",
};

export function ResultsView({
  result,
  saveStatus,
  comparison,
  restartButtonRef,
  onRestart,
  onChangeTest,
}: ResultsViewProps) {
  return (
    <section className="results" aria-labelledby="results-title">
      <div className="result-hero">
        <div className="result-primary">
          <h2 id="results-title">{Math.round(result.wpm)}</h2>
          <p className="result-unit">
            {result.contentType === "code" && result.codeLanguage !== undefined
              ? `${codeLanguageLabel(result.codeLanguage)} code · words per minute`
              : "words per minute"}
          </p>
        </div>
        {/* Reserves its line so the late-arriving comparison never shifts the page. */}
        <p
          className="result-message"
          data-kind={comparison?.kind}
          role="status"
        >
          {comparison === null ? "" : comparisonMessage(comparison, result.wpm)}
        </p>
      </div>
      <dl className="result-details">
        <div className="result-detail--accuracy">
          <dt>accuracy</dt>
          <dd>{result.accuracy.toFixed(1)}%</dd>
        </div>
        <div title="Speed counting every key, including mistakes">
          <dt>raw speed</dt>
          <dd>{Math.round(result.rawWpm)}</dd>
        </div>
        <div title="How steady your pace was; higher is steadier">
          <dt>consistency</dt>
          <dd>{result.consistency.toFixed(1)}%</dd>
        </div>
        <div>
          <dt>time</dt>
          <dd>{(result.durationMs / 1_000).toFixed(1)}s</dd>
        </div>
        <div>
          <dt>characters</dt>
          <dd>{characterSummary(result)}</dd>
        </div>
      </dl>
      <PaceChart buckets={result.paceBuckets} />
      <div className="result-footer">
        <div className="result-actions">
          <button
            ref={restartButtonRef}
            type="button"
            className="button-primary"
            onClick={onRestart}
          >
            again <kbd>enter</kbd>
          </button>
          <button
            type="button"
            className="button-secondary"
            onClick={onChangeTest}
          >
            change test
          </button>
        </div>
        <p className="result-meta">
          <span>{formatMode(result)}</span>
          <span className={`save-state save-state--${saveStatus}`}>
            {SAVE_LABELS[saveStatus]}
          </span>
        </p>
      </div>
    </section>
  );
}
