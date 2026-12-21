import { useLayoutEffect, useRef } from "react";

import { calendarWeeks } from "./practiceCalendar";

const WEEKDAYS = ["Mon", "", "Wed", "", "Fri", "", "Sun"];

/** The last 12 weeks as keys: the more practice, the darker the key. */
export function Calendar({
  days,
  now,
  goal,
}: {
  days: ReadonlyMap<string, number>;
  now: Date;
  goal: number;
}) {
  const weeks = calendarWeeks(days, now, goal);
  const gridRef = useRef<HTMLDivElement>(null);
  // Open on this week; older weeks are a scroll away.
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (grid !== null) grid.scrollLeft = grid.scrollWidth;
  }, []);
  return (
    <div className="calendar">
      <div ref={gridRef} className="calendar-grid">
        <div className="calendar-week soft" aria-hidden="true">
          {WEEKDAYS.map((name, index) => (
            <span key={index}>{name}</span>
          ))}
        </div>
        <ol
          className="calendar-weeks"
          aria-label="Practice in the last 12 weeks"
        >
          {weeks.map((week) => (
            <li className="calendar-week" key={week[0]?.key}>
              {week.map(({ key, level, label, future }) =>
                future ? (
                  <i key={key} />
                ) : (
                  <i key={key} className={`level-${String(level)}`} title={label}>
                    {level > 0 ? (
                      <span className="sr-only">{label}. </span>
                    ) : null}
                  </i>
                ),
              )}
            </li>
          ))}
        </ol>
      </div>
      <p className="calendar-legend soft" aria-hidden="true">
        Less <i className="level-0" />
        <i className="level-1" />
        <i className="level-2" />
        <i className="level-3" /> More practice
      </p>
    </div>
  );
}
