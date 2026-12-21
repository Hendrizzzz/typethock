import { Fragment, useState } from "react";

import { missedKeys, type RunDetail } from "../practice/runDetail";
import { MissedKeys } from "../typing/MissedKeys";
import { PaceKeys } from "../typing/PaceKeys";
import type { TypingResult } from "../typing/types";
import { formatDay } from "./practiceCalendar";
import { formatMode } from "./records";

const FIRST_ROWS = 10;

export interface HistoryRow {
  result: TypingResult;
  /** Finished offline and still waiting to reach the account. */
  pending: boolean;
}

export function MiniKeys({ keys }: { keys: readonly string[] }) {
  return (
    <span className="mini-keys">
      {keys.map((key) => (
        <span className="mini-key" key={key}>
          {key}
        </span>
      ))}
    </span>
  );
}

interface RecentTestsProps {
  rows: readonly HistoryRow[];
  details: ReadonlyMap<string, RunDetail>;
  owner: "Guest" | "Account";
  now: Date;
  onPractice: (keys: readonly string[]) => void;
}

/** Every saved test. Opening one shows its pace and mistakes again. */
export function RecentTests({
  rows,
  details,
  owner,
  now,
  onPractice,
}: RecentTestsProps) {
  const [openRun, setOpenRun] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? rows : rows.slice(0, FIRST_ROWS);
  return (
    <>
      <div className="table-scroll">
        <table>
          <caption className="sr-only">
            {owner} typing results, newest first
          </caption>
          <thead>
            <tr>
              <th scope="col">when</th>
              <th scope="col">test</th>
              <th scope="col">wpm</th>
              <th scope="col">accuracy</th>
              <th scope="col">missed keys</th>
            </tr>
          </thead>
          <tbody>
            {visible.map(({ result, pending }) => {
              const id = result.clientResultId;
              const detail = details.get(id) ?? null;
              const missed =
                detail === null
                  ? []
                  : missedKeys(detail)
                      .map(({ key }) => key)
                      .filter((key) => key.trim() !== "")
                      .slice(0, 3);
              const open = openRun === id;
              return (
                <Fragment key={id}>
                  <tr>
                    <td>
                      <button
                        type="button"
                        className="row-button"
                        aria-expanded={open}
                        aria-controls={open ? `run-${id}` : undefined}
                        onClick={() => {
                          setOpenRun(open ? null : id);
                        }}
                      >
                        <time dateTime={result.completedAt}>
                          {formatDay(new Date(result.completedAt), now)}
                        </time>
                      </button>
                      {pending ? (
                        <span className="soft"> waiting to sync</span>
                      ) : null}
                    </td>
                    <td>{formatMode(result)}</td>
                    <td>
                      <strong>{Math.round(result.wpm)}</strong>
                    </td>
                    <td>{result.accuracy.toFixed(1)}%</td>
                    <td>
                      {missed.length > 0 ? (
                        <MiniKeys keys={missed} />
                      ) : (
                        <span className="soft">
                          {result.incorrectAttempts === 0 ? "none" : "–"}
                        </span>
                      )}
                    </td>
                  </tr>
                  {open ? (
                    <tr className="run-detail" id={`run-${id}`}>
                      <td colSpan={5}>
                        <div>
                          <PaceKeys
                            buckets={result.paceBuckets}
                            detail={detail}
                          />
                          {detail === null ? (
                            <p className="soft">
                              {result.contentType === "custom"
                                ? "The words of your own text are never kept, so only the pace is here."
                                : "Missed keys are kept on the device where you typed, for its last 40 tests."}
                            </p>
                          ) : (
                            <MissedKeys
                              detail={detail}
                              onPractice={onPractice}
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {showAll || rows.length <= FIRST_ROWS ? null : (
        <button
          type="button"
          className="button"
          onClick={() => {
            setShowAll(true);
          }}
        >
          show all {rows.length} tests
        </button>
      )}
    </>
  );
}
