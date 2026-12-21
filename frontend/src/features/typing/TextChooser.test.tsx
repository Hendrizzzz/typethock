import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { packText, TEXT_PACKS } from "./packs";
import { validateCustomText } from "./prompt";
import { TextChooser } from "./TextChooser";

afterEach(cleanup);

describe("TextChooser", () => {
  it("explains a problem, then starts with cleaned-up text", () => {
    const onText = vi.fn();
    const onPack = vi.fn();
    function Example() {
      const [draft, setDraft] = useState("");
      return (
        <TextChooser
          chosen={null}
          draft={draft}
          onDraft={setDraft}
          onPack={onPack}
          onText={onText}
          onCancel={vi.fn()}
        />
      );
    }
    render(<Example />);
    fireEvent.click(screen.getByRole("button", { name: "start typing" }));
    expect(screen.getByRole("alert")).toHaveTextContent("at least two words");
    fireEvent.change(screen.getByLabelText("Or paste your own"), {
      target: { value: "  cafe\u0301\n listo  " },
    });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "start typing" }));
    expect(onText).toHaveBeenCalledWith("café listo", 2);
    fireEvent.click(screen.getByRole("button", { name: /^Emails/u }));
    expect(onPack).toHaveBeenCalledWith("emails");
  });

  it("only ships pack text that a test can use", () => {
    for (const { id } of TEXT_PACKS) {
      for (let seed = 0; seed < 40; seed += 1) {
        expect(validateCustomText(packText(id, seed)).ok).toBe(true);
      }
    }
  });
});
