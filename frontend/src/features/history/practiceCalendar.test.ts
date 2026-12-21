import { describe, expect, it } from "vitest";

import {
  calendarWeeks,
  daysThisMonth,
  formatDay,
  minutesToday,
} from "./practiceCalendar";

const now = new Date(2026, 5, 10, 18, 5); // a Wednesday
const days = new Map([
  ["2026-06-10", 5 * 60_000],
  ["2026-06-08", 2 * 60_000],
  ["2026-06-01", 30_000],
  ["2026-05-31", 60_000],
]);

describe("practice calendar", () => {
  it("shows twelve Monday-first weeks and hides days to come", () => {
    const weeks = calendarWeeks(days, now, 5);
    expect(weeks).toHaveLength(12);
    const last = weeks.at(-1) ?? [];
    expect(last.map(({ key }) => key)[0]).toBe("2026-06-08");
    expect(last.map(({ level }) => level).slice(0, 3)).toEqual([2, 0, 3]);
    expect(last.map(({ future }) => future)).toEqual([
      false, false, false, true, true, true, true,
    ]);
  });

  it("counts this month and today", () => {
    expect(daysThisMonth(days, now)).toBe(3);
    expect(minutesToday(days, now)).toBe(5);
    expect(minutesToday(new Map(), now)).toBe(0);
  });

  it("names recent days the way people do", () => {
    expect(formatDay(new Date(2026, 5, 10, 9, 12), now)).toBe("Today, 9:12 am");
    expect(formatDay(new Date(2026, 5, 9, 20, 41), now)).toBe(
      "Yesterday, 8:41 pm",
    );
    expect(formatDay(new Date(2026, 4, 2, 7, 0), now)).toBe("May 2, 7:00 am");
    expect(formatDay(new Date(2025, 4, 2, 7, 0), now)).toBe(
      "May 2, 2025, 7:00 am",
    );
  });
});
