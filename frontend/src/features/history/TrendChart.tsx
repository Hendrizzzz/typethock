import { useState, type PointerEvent } from "react";

import type { TypingResult } from "../typing/types";
import { formatMode } from "./records";

const WIDTH = 1_000;
const HEIGHT = 160;

function formatDay(result: TypingResult): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(new Date(result.completedAt));
}

/** One line of speed over recent runs. The results table beneath it carries
    the same values for keyboard and assistive-technology users. */
export function TrendChart({ runs }: { runs: readonly TypingResult[] }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const first = runs[0];
  const latest = runs.at(-1);
  if (first === undefined || latest === undefined || runs.length < 2) {
    return null;
  }

  const speeds = runs.map((run) => run.wpm);
  const low = Math.max(0, Math.floor((Math.min(...speeds) - 5) / 10) * 10);
  const high = Math.ceil((Math.max(...speeds) + 5) / 10) * 10;
  const points = runs.map((run, index) => ({
    x: (index / (runs.length - 1)) * WIDTH,
    y: HEIGHT - ((run.wpm - low) / (high - low)) * HEIGHT,
  }));
  const activeIndex = Math.min(hovered ?? runs.length - 1, runs.length - 1);
  const active = runs[activeIndex] ?? latest;
  const activePoint = points[activeIndex];

  const inspect = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    if (bounds.width === 0) return;
    const ratio = (event.clientX - bounds.left) / bounds.width;
    setHovered(
      Math.round(Math.min(1, Math.max(0, ratio)) * (runs.length - 1)),
    );
  };

  return (
    <figure className="trend">
      <figcaption>
        <span className="trend-title">
          Your speed, last {String(runs.length)} runs of {formatMode(latest)}
        </span>
        <span className="trend-readout" aria-hidden="true">
          {hovered === null ? "latest" : formatDay(active)}{" "}
          <strong>{String(Math.round(active.wpm))} wpm</strong>
          {" · "}
          {active.accuracy.toFixed(0)}% accuracy
        </span>
      </figcaption>
      <div
        className="trend-body"
        role="img"
        aria-label={`Speed went from ${String(Math.round(first.wpm))} to ${String(Math.round(latest.wpm))} words per minute over ${String(runs.length)} runs. Every run is listed in the table below.`}
      >
        <span className="trend-tick trend-tick--high">{String(high)}</span>
        <span className="trend-tick trend-tick--low">{String(low)}</span>
        <div
          className="trend-plot"
          onPointerDown={inspect}
          onPointerMove={inspect}
          onPointerLeave={() => {
            setHovered(null);
          }}
          onPointerCancel={() => {
            setHovered(null);
          }}
        >
          <svg
            viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
            preserveAspectRatio="none"
            aria-hidden="true"
            focusable="false"
          >
            <line className="trend-rule" x1="0" y1="0" x2={WIDTH} y2="0" />
            <line
              className="trend-rule"
              x1="0"
              y1={HEIGHT}
              x2={WIDTH}
              y2={HEIGHT}
            />
            {hovered !== null && activePoint !== undefined ? (
              <line
                className="trend-cursor"
                x1={activePoint.x}
                y1="0"
                x2={activePoint.x}
                y2={HEIGHT}
              />
            ) : null}
            <polyline
              className="trend-line"
              points={points
                .map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`)
                .join(" ")}
            />
          </svg>
          {activePoint === undefined ? null : (
            <span
              className="trend-dot"
              style={{
                left: `${String((activePoint.x / WIDTH) * 100)}%`,
                top: `${String((activePoint.y / HEIGHT) * 100)}%`,
              }}
            />
          )}
        </div>
      </div>
    </figure>
  );
}
