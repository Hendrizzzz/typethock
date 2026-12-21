import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PaceKeys } from "./PaceKeys";
import type { PaceBucket } from "./types";

const buckets: PaceBucket[] = [5, 12, 20].map((correctCharacters, index) => ({
  durationMs: 1_000,
  typedCharacters: 8,
  correctCharacters,
  rawCharacters: correctCharacters,
  errors: index === 1 ? 1 : 0,
}));
const detail = [
  { words: ["the"], slips: [] },
  { words: ["that"], slips: [{ want: "h", got: "j", word: "that" }] },
  { words: ["much"], slips: [] },
];

beforeEach(() => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PaceKeys", () => {
  it("summarises first, then reads out any second by keyboard", () => {
    render(<PaceKeys buckets={buckets} detail={detail} best={40} />);
    expect(screen.getByText(/dashed line beat your best, 40/u)).toBeVisible();
    const slider = screen.getByRole("slider", { name: "Speed in each second" });
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(slider).toHaveAttribute(
      "aria-valuetext",
      expect.stringContaining("Second 2"),
    );
    expect(screen.getByText(/You typed j instead of h in “that”/u)).toBeVisible();
    fireEvent.keyDown(slider, { key: "End" });
    expect(screen.getByText(/^Second 3/u)).toBeVisible();
    fireEvent.blur(slider);
    expect(screen.queryByText(/^Second 3/u)).toBeNull();
  });

  it("marks only seconds with mistakes, and skips runs too short to draw", () => {
    const { container, rerender } = render(
      <PaceKeys buckets={buckets} detail={null} />,
    );
    expect(container.querySelectorAll(".stems-slip")).toHaveLength(1);
    rerender(<PaceKeys buckets={buckets.slice(0, 1)} detail={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
