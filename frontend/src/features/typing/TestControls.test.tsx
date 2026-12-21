import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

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

describe("TestControls", () => {
  it("exposes semantic configuration groups and toggles strict mode", () => {
    const onChange = vi.fn();
    render(
      <TestControls config={config} disabled={false} onChange={onChange} />,
    );

    const testType = screen.getByRole("group", { name: "Test type" });
    expect(
      within(testType)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["time", "words", "quote", "code", "custom"]);
    expect(screen.getByRole("group", { name: "Word count" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "strict" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "options" }));
    expect(screen.getByRole("group", { name: "language" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "strict" }));

    expect(onChange).toHaveBeenCalledWith({
      ...config,
      errorPolicy: "strict",
    });
  });

  it("keeps options open across changes and names the active ones when closed", () => {
    const onChange = vi.fn();
    const onDismissOptions = vi.fn();
    render(
      <TestControls
        config={{ ...config, punctuation: true, language: "es" }}
        disabled={false}
        onChange={onChange}
        onDismissOptions={onDismissOptions}
      />,
    );

    const trigger = screen.getByRole("button", { name: /^options/u });
    expect(trigger).toHaveTextContent("Spanish, punctuation");
    fireEvent.click(trigger);
    const panel = screen.getByRole("group", { name: "Options" });
    fireEvent.click(within(panel).getByRole("button", { name: "numbers" }));
    fireEvent.click(within(panel).getByRole("button", { name: "punctuation" }));
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(panel).toBeVisible();

    fireEvent.keyDown(panel, { key: "Escape" });
    expect(panel).not.toBeInTheDocument();
    expect(onDismissOptions).toHaveBeenCalledOnce();

    fireEvent.click(trigger);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("group", { name: "Options" })).toBeNull();
  });

  it("validates, normalizes, and applies tab-local custom text", () => {
    const onChange = vi.fn();
    render(
      <TestControls config={config} disabled={false} onChange={onChange} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "custom" }));
    expect(screen.getByLabelText("Your practice text")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "use text" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter at least two words.",
    );

    fireEvent.change(screen.getByLabelText("Your practice text"), {
      target: { value: "  cafe\u0301\n listo  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "use text" }));

    expect(onChange).toHaveBeenCalledWith(
      {
        ...config,
        contentType: "custom",
        mode: "words",
        modeValue: 2,
        punctuation: false,
        numbers: false,
      },
      "café listo",
    );
    expect(screen.queryByLabelText("Your practice text")).not.toBeInTheDocument();
  });

  it("closes an unused custom editor when another configuration is chosen", () => {
    const onChange = vi.fn();
    render(
      <TestControls config={config} disabled={false} onChange={onChange} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "custom" }));
    fireEvent.click(screen.getByRole("button", { name: "use text" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter at least two words.",
    );

    const testType = screen.getByRole("group", { name: "Test type" });
    fireEvent.click(within(testType).getByRole("button", { name: "words" }));

    expect(screen.queryByLabelText("Your practice text")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "custom" }));
    fireEvent.click(screen.getByRole("button", { name: "options" }));
    fireEvent.click(screen.getByRole("button", { name: "strict" }));
    expect(screen.queryByLabelText("Your practice text")).not.toBeInTheDocument();
  });

  it("offers the code corpus and switches its programming language", () => {
    const onChange = vi.fn();
    const codeConfig: TestConfig = {
      ...config,
      modeValue: 8,
      contentType: "code",
      language: "en",
      codeLanguage: "python3",
    };
    render(
      <TestControls
        config={codeConfig}
        disabled={false}
        onChange={onChange}
      />,
    );

    const language = screen.getByRole("combobox", {
      name: "Code language",
    });
    expect(language).toHaveValue("python3");
    fireEvent.change(language, { target: { value: "go" } });
    expect(onChange).toHaveBeenCalledWith({
      ...codeConfig,
      codeLanguage: "go",
    });
  });

  it("disables every configuration control while a test is running", () => {
    render(
      <TestControls config={config} disabled onChange={vi.fn()} />,
    );

    for (const button of screen.getAllByRole("button")) {
      expect(button).toBeDisabled();
    }
    for (const select of screen.queryAllByRole("combobox")) {
      expect(select).toBeDisabled();
    }
  });
});
