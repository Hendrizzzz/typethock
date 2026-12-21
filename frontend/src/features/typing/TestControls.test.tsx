import { createRef, type ComponentProps } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_PREFS } from "./prefs";
import { TestControls } from "./TestControls";
import type { TestConfig } from "./types";

afterEach(cleanup);

const config: TestConfig = {
  mode: "words",
  modeValue: 25,
  punctuation: false,
  numbers: false,
  contentType: "words",
  language: "en",
  errorPolicy: "normal",
};

function show(overrides: Partial<ComponentProps<typeof TestControls>> = {}) {
  const props = {
    config,
    active: "words" as const,
    prefs: DEFAULT_PREFS,
    sound: { enabled: false, volume: 0.7, tone: 0.3 },
    quiet: false,
    firstControlRef: createRef<HTMLButtonElement>(),
    onTest: vi.fn(),
    onConfig: vi.fn(),
    onPrefs: vi.fn(),
    onSound: vi.fn(),
    onCustom: vi.fn(),
    onStopPractice: vi.fn(),
    onOptionsOpen: vi.fn(),
    onDone: vi.fn(),
    children: null,
    ...overrides,
  };
  render(<TestControls {...props} />);
  return props;
}

const press = (name: string | RegExp) => {
  fireEvent.click(screen.getByRole("button", { name }));
};

describe("TestControls", () => {
  it("offers five kinds of test and the matching lengths", () => {
    const props = show();
    expect(
      within(screen.getByRole("group", { name: "Test type" }))
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["time", "words", "quote", "code", "custom"]);
    expect(
      screen.getByRole("group", { name: "Number of words" }),
    ).toBeVisible();
    press("time");
    expect(props.onTest).toHaveBeenLastCalledWith({
      ...config,
      mode: "time",
      modeValue: 30,
    });
    press("custom");
    expect(props.onCustom).toHaveBeenCalled();
  });

  it("separates settings of the test from settings of the screen", () => {
    const props = show();
    press("options");
    press("fix mistakes first");
    expect(props.onConfig).toHaveBeenLastCalledWith({
      ...config,
      errorPolicy: "strict",
    });
    press("lowercase only");
    expect(props.onConfig).toHaveBeenLastCalledWith(config, {
      lowercase: true,
    });
    press("live speed");
    expect(props.onPrefs).toHaveBeenLastCalledWith({ liveSpeed: true });
    expect(props.onConfig).toHaveBeenCalledTimes(2);
  });

  it("keeps what is switched on readable, and closes on Escape or outside", () => {
    const props = show({
      config: { ...config, punctuation: true, language: "es" },
    });
    const trigger = screen.getByRole("button", { name: /^options/u });
    expect(trigger).toHaveTextContent("Spanish, punctuation");
    fireEvent.click(trigger);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("group", { name: "Options" })).toBeNull();
    expect(props.onDone).toHaveBeenCalledTimes(1);
    fireEvent.click(trigger);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("group", { name: "Options" })).toBeNull();
  });

  it("hides lengths without a clock and offers a way out of practice", () => {
    show({ active: "time", prefs: { ...DEFAULT_PREFS, noClock: true } });
    expect(screen.queryByRole("group", { name: "Seconds" })).toBeNull();
    cleanup();
    const props = show({ active: null, practicing: ["r", "b"] });
    expect(screen.getByText("practice: r b")).toBeVisible();
    press("Stop practicing");
    expect(props.onStopPractice).toHaveBeenCalled();
  });
});
