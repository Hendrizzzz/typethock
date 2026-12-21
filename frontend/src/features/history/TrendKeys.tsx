import type { TypingResult } from "../typing/types";
import { stemPath } from "../../ui/stems";

const WIDTH = 1_160;
const BASE = 160;

/** Each test of one kind as a key, oldest to newest; taller is faster. */
export function TrendKeys({ runs }: { runs: readonly TypingResult[] }) {
  if (runs.length < 2) return null;
  const speeds = runs.map(({ wpm }) => Math.round(wpm));
  const top = Math.max(20, ...speeds) * 1.1;
  const step = WIDTH / runs.length;
  const cap = Math.min(34, step * 0.72);
  const y = (wpm: number): number => BASE - (wpm / top) * BASE;
  // Label the ends and a few between; every number would be noise.
  const every = Math.max(1, Math.ceil((runs.length - 1) / 4));
  const labelled = (index: number): boolean =>
    index === runs.length - 1 ||
    (index % every === 0 && runs.length - 1 - index >= every / 2);
  return (
    <div className="trend-scroll">
      <svg
        className="stems trend"
        role="img"
        aria-label={`Speed over ${String(runs.length)} tests, from ${String(speeds[0])} to ${String(speeds.at(-1))} words per minute`}
        viewBox={`0 -26 ${String(WIDTH)} ${String(BASE + 28)}`}
      >
        <path className="stems-base" d={`M0 ${String(BASE)}H${String(WIDTH)}`} />
        {speeds.map((wpm, index) => (
          <g key={runs[index]?.clientResultId}>
            <path
              className={
                index === speeds.length - 1 ? "stems-above" : "stems-below"
              }
              d={stemPath(step * (index + 0.5), y(wpm), BASE, cap)}
            />
            {labelled(index) ? (
              <text x={step * (index + 0.5)} y={y(wpm) - 9} textAnchor="middle">
                {wpm}
              </text>
            ) : null}
          </g>
        ))}
      </svg>
    </div>
  );
}
