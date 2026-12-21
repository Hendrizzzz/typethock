import {
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent,
} from "react";

import {
  describeSecond,
  pacePoints,
  type RunDetail,
} from "../practice/runDetail";
import { stemPath } from "../../ui/stems";
import type { PaceBucket } from "./types";

const BASE = 190;
const HEIGHT = 228;
const NARROW = "(max-width: 760px)";

function watchNarrow(onChange: () => void): () => void {
  const query = window.matchMedia(NARROW);
  query.addEventListener("change", onChange);
  return () => {
    query.removeEventListener("change", onChange);
  };
}

interface PaceKeysProps {
  buckets: readonly PaceBucket[];
  detail: RunDetail | null;
  /** The earlier best of this test, drawn as a dashed line. */
  best?: number | null;
  bestName?: string;
}

/** Speed through a run as a row of keys. Point at one to read that second. */
export function PaceKeys({
  buckets,
  detail,
  best = null,
  bestName = "your best",
}: PaceKeysProps) {
  const areaRef = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<number | null>(null);
  // A click keeps its second after the pointer leaves.
  const [kept, setKept] = useState<number | null>(null);
  const narrow = useSyncExternalStore(
    watchNarrow,
    () => window.matchMedia(NARROW).matches,
    () => false,
  );
  const points = pacePoints(buckets);
  if (points.length < 2) return null;

  const width = narrow ? 390 : 1160;
  const step = width / points.length;
  const cap = Math.min(34, step * 0.72);
  const speeds = points.map(({ wpm }) => wpm);
  const fastest = Math.max(...speeds);
  const slowest = Math.min(...speeds);
  const top = Math.max(20, fastest, best ?? 0) * 1.08;
  const y = (wpm: number): number => BASE - (wpm / top) * 180;
  const selected = shown ?? kept;
  const point = selected === null ? undefined : points[selected];
  const slips = points.flatMap(({ errors }, index) => {
    const counted = detail?.[index]?.slips.length ?? errors;
    return counted > 0 ? [index] : [];
  });
  const summary = [
    best === null
      ? "Taller is faster."
      : `Keys above the dashed line beat ${bestName}, ${String(Math.round(best))}.`,
    `From ${String(Math.round(slowest))} to ${String(Math.round(fastest))} wpm.`,
    slips.length > 0 ? "Dots are mistakes." : "",
    "Pick any second to see it.",
  ]
    .filter(Boolean)
    .join(" ");
  const text =
    selected === null ? summary : describeSecond(points, detail, selected);
  // The longest things the readout can say hold its height, so moving from
  // second to second never pushes the page around.
  const longest = [
    summary,
    ...points.map((_, index) => describeSecond(points, detail, index)),
  ]
    .sort((a, b) => b.length - a.length)
    .slice(0, 3);

  const secondAt = (event: PointerEvent): number => {
    const bounds = areaRef.current?.getBoundingClientRect();
    if (bounds === undefined || bounds.width === 0) return 0;
    const share = (event.clientX - bounds.left) / bounds.width;
    return Math.max(
      0,
      Math.min(points.length - 1, Math.floor(share * points.length)),
    );
  };
  const move = (event: KeyboardEvent) => {
    const last = points.length - 1;
    const target = {
      ArrowRight: selected === null ? 0 : selected + 1,
      ArrowLeft: selected === null ? last : selected - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    setShown(null);
    setKept(Math.max(0, Math.min(last, target)));
  };
  const path = (beatsBest: boolean): string =>
    points
      .flatMap(({ wpm }, index) =>
        (best === null || wpm >= best) === beatsBest
          ? [stemPath(step * (index + 0.5), y(wpm), BASE, cap)]
          : [],
      )
      .join("");
  const center =
    selected === null ? 0 : ((selected + 0.5) / points.length) * 100;

  return (
    <section className="pace" aria-label="Pace">
      <h2>Pace</h2>
      <div className="pace-readout">
        <p className={selected === null ? "pace-text soft" : "pace-text"}>
          {text}
        </p>
        {longest.map((line, index) => (
          <span
            key={index}
            className="pace-sizer"
            data-text={line}
            aria-hidden="true"
          />
        ))}
      </div>
      <div
        ref={areaRef}
        className="pace-area"
        role="slider"
        tabIndex={0}
        aria-label="Speed in each second"
        aria-valuemin={1}
        aria-valuemax={points.length}
        aria-valuenow={(selected ?? 0) + 1}
        aria-valuetext={text}
        onPointerMove={(event) => {
          setShown(secondAt(event));
        }}
        onPointerDown={(event) => {
          setKept(secondAt(event));
        }}
        onPointerLeave={() => {
          setShown(null);
        }}
        onBlur={() => {
          setKept(null);
        }}
        onKeyDown={move}
      >
        {point === undefined ? null : (
          <i
            className="pace-band"
            style={{
              left: `${center.toFixed(2)}%`,
              width: `min(72px, ${(100 / points.length).toFixed(2)}%)`,
            }}
          />
        )}
        <svg
          className="stems"
          aria-hidden="true"
          viewBox={`0 0 ${String(width)} ${String(HEIGHT)}`}
        >
          <path
            className="stems-base"
            d={`M0 ${String(BASE)}H${String(width)}`}
          />
          {best === null ? null : (
            <path
              className="stems-best"
              d={`M0 ${y(best).toFixed(1)}H${String(width)}`}
            />
          )}
          <path className="stems-below" d={path(false)} />
          <path className="stems-above" d={path(true)} />
          {slips.map((index) => (
            <circle
              className="stems-slip"
              key={index}
              cx={step * (index + 0.5)}
              cy={BASE + 10}
              r="4"
            />
          ))}
          {points.length < 10
            ? null
            : points.map((_, index) =>
                (index + 1) % (points.length > 40 ? 10 : 5) === 0 ? (
                  <text
                    key={index}
                    x={step * (index + 0.5)}
                    y={BASE + 34}
                    textAnchor="middle"
                  >
                    {index + 1}s
                  </text>
                ) : null,
              )}
        </svg>
        {point === undefined ? null : (
          <span
            className="pace-tag"
            style={{
              left: `${center.toFixed(2)}%`,
              top: `${((y(point.wpm) / HEIGHT) * 100).toFixed(2)}%`,
            }}
          >
            {Math.round(point.wpm)}
          </span>
        )}
      </div>
    </section>
  );
}
