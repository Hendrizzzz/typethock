import { useCallback, useState } from "react";

import { isRecord, readJson, writeJson } from "./storage";

const PREFS_KEY = "typethock.prefs.v1";

export const GOAL_MINUTES = [3, 5, 10] as const;
export type GoalMinutes = (typeof GOAL_MINUTES)[number];
export type QuotePick = "today" | "short" | "long";
export type CodePick = "real" | "symbols";

/** Choices about how practice looks and feels. They never leave this device. */
export interface Prefs {
  keyboard: boolean;
  liveSpeed: boolean;
  fingerColors: boolean;
  raceBest: boolean;
  biggerText: boolean;
  glidingCursor: boolean;
  noClock: boolean;
  ignoreDoubleTaps: boolean;
  lowercase: boolean;
  goalMinutes: GoalMinutes;
  quotePick: QuotePick;
  codePick: CodePick;
}

export const DEFAULT_PREFS: Prefs = {
  keyboard: true,
  liveSpeed: false,
  fingerColors: false,
  raceBest: false,
  biggerText: false,
  glidingCursor: true,
  noClock: false,
  ignoreDoubleTaps: false,
  lowercase: false,
  goalMinutes: 5,
  quotePick: "today",
  codePick: "real",
};

export function loadPrefs(): Prefs {
  const stored = readJson(PREFS_KEY);
  if (!isRecord(stored)) return DEFAULT_PREFS;
  const flag = (name: keyof Prefs, fallback: boolean): boolean =>
    typeof stored[name] === "boolean" ? stored[name] : fallback;
  return {
    keyboard: flag("keyboard", true),
    liveSpeed: flag("liveSpeed", false),
    fingerColors: flag("fingerColors", false),
    raceBest: flag("raceBest", false),
    biggerText: flag("biggerText", false),
    glidingCursor: flag("glidingCursor", true),
    noClock: flag("noClock", false),
    ignoreDoubleTaps: flag("ignoreDoubleTaps", false),
    lowercase: flag("lowercase", false),
    goalMinutes:
      GOAL_MINUTES.find((minutes) => minutes === stored.goalMinutes) ?? 5,
    quotePick:
      stored.quotePick === "short" || stored.quotePick === "long"
        ? stored.quotePick
        : "today",
    codePick: stored.codePick === "symbols" ? "symbols" : "real",
  };
}

export function savePrefs(prefs: Prefs): boolean {
  return writeJson(PREFS_KEY, prefs);
}

export function usePrefs(): [Prefs, (change: Partial<Prefs>) => void] {
  const [prefs, setPrefs] = useState(loadPrefs);
  const update = useCallback((change: Partial<Prefs>) => {
    setPrefs((current) => {
      const next = { ...current, ...change };
      savePrefs(next);
      return next;
    });
  }, []);
  return [prefs, update];
}
