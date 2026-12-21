import { dayKey } from "../practice/practiceStore";

const WEEKS = 12;

export interface CalendarDay {
  key: string;
  /** 0 means no practice; 3 means the daily goal was met. */
  level: 0 | 1 | 2 | 3;
  label: string;
  future: boolean;
}

const dayName = new Intl.DateTimeFormat("en", {
  weekday: "short",
  month: "short",
  day: "numeric",
});

function minutesLabel(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  return minutes < 1
    ? "less than a minute"
    : minutes === 1
      ? "1 minute"
      : `${String(minutes)} minutes`;
}

/** The last 12 weeks, oldest first, each from Monday to Sunday. */
export function calendarWeeks(
  days: ReadonlyMap<string, number>,
  now: Date,
  goalMinutes: number,
): CalendarDay[][] {
  const sinceMonday = (now.getDay() + 6) % 7;
  const today = dayKey(now);
  return Array.from({ length: WEEKS }, (_, week) =>
    Array.from({ length: 7 }, (_unused, weekday) => {
      const date = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - sinceMonday - (WEEKS - 1 - week) * 7 + weekday,
      );
      const key = dayKey(date);
      const ms = days.get(key) ?? 0;
      const share = ms / (goalMinutes * 60_000);
      return {
        key,
        level: ms === 0 ? 0 : share >= 1 ? 3 : share >= 0.4 ? 2 : 1,
        label: `${dayName.format(date)}: ${ms === 0 ? "no practice" : minutesLabel(ms)}`,
        future: key > today,
      };
    }),
  );
}

export function daysThisMonth(
  days: ReadonlyMap<string, number>,
  now: Date,
): number {
  const month = dayKey(now).slice(0, 8);
  return [...days].filter(([key, ms]) => ms > 0 && key.startsWith(month)).length;
}

export function minutesToday(
  days: ReadonlyMap<string, number>,
  now: Date,
): number {
  const ms = days.get(dayKey(now)) ?? 0;
  // Any practice at all shows up; "0 minutes" after typing would sting.
  return ms === 0 ? 0 : Math.max(1, Math.round(ms / 60_000));
}

/** "Today, 9:12 am", "Yesterday, 8:41 pm", then plain dates. */
export function formatDay(date: Date, now: Date): string {
  const time = new Intl.DateTimeFormat("en", {
    hour: "numeric",
    minute: "2-digit",
  })
    .format(date)
    .replace(/\s/gu, " ")
    .toLowerCase();
  const yesterday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 1,
  );
  const day =
    dayKey(date) === dayKey(now)
      ? "Today"
      : dayKey(date) === dayKey(yesterday)
        ? "Yesterday"
        : new Intl.DateTimeFormat("en", {
            month: "short",
            day: "numeric",
            ...(date.getFullYear() === now.getFullYear()
              ? {}
              : { year: "numeric" as const }),
          }).format(date);
  return `${day}, ${time}`;
}
