import { describe, expect, it } from "vitest";

import { keyRows, needsNumberRow, whereIs } from "./keyboardLayout";

describe("keyboard layout", () => {
  it("finds every character English and code need, with the far Shift", () => {
    expect(whereIs("a")).toEqual({ key: "a" });
    expect(whereIs("A")).toEqual({ key: "a", shift: "right" });
    expect(whereIs("P")).toEqual({ key: "p", shift: "left" });
    expect(whereIs("{")).toEqual({ key: "[", shift: "left" });
    expect(whereIs("\n")).toEqual({ key: "enter" });
    const drawn = new Set(keyRows(true).flat().map(({ id }) => id));
    for (let code = 32; code < 127; code += 1) {
      expect(drawn).toContain(whereIs(String.fromCharCode(code)).key);
    }
  });

  it("adds the number row only for text that uses it", () => {
    expect(needsNumberRow("plain words, really.")).toBe(false);
    expect(needsNumberRow("f(x)")).toBe(true);
    expect(needsNumberRow("room 7")).toBe(true);
    expect(keyRows(false)).toHaveLength(4);
  });
});
