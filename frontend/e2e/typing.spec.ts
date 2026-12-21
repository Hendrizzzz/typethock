import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const runtimeErrors = new WeakMap<Page, string[]>();

function activePromptWord(page: Page) {
  return page
    .locator(".prompt-word")
    .filter({ has: page.locator(".typing-caret") });
}

test.beforeEach(({ page }) => {
  const errors: string[] = [];
  runtimeErrors.set(page, errors);
  page.on("pageerror", (error) => {
    errors.push(error.message);
  });
});

test.afterEach(({ page }) => {
  expect(runtimeErrors.get(page) ?? []).toEqual([]);
});

test("serves the expected source build", async ({ page }) => {
  await page.goto("/");
  const expectedBuildId = process.env.E2E_EXPECTED_BUILD_ID;
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-typethock-build-id", /^(source-[a-f0-9]{16}|[A-Za-z0-9._-]+)$/);
  if (expectedBuildId !== undefined) {
    await expect(html).toHaveAttribute("data-typethock-build-id", expectedBuildId);
  }
});

async function chooseTenWords(page: Page): Promise<string[]> {
  await page
    .getByRole("group", { name: "Test type" })
    .getByRole("button", { name: "words", exact: true })
    .click();
  await page.getByRole("button", { name: "10", exact: true }).click();
  const words = await readPromptTargets(page);
  return words.slice(0, 10);
}

async function checkAccessibility(page: Page) {
  // Controls fade in and out; judge them once they have arrived.
  await page.waitForTimeout(350);
  return new AxeBuilder({ page }).analyze();
}

async function chooseTheme(page: Page, theme: "sage" | "forest"): Promise<void> {
  if ((await page.locator("html").getAttribute("data-theme")) !== theme) {
    await page.getByRole("button", { name: /^Use (dark|light) theme$/u }).click();
  }
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
}

async function readPromptTargets(page: Page): Promise<string[]> {
  return page.locator(".prompt-word").evaluateAll((elements) =>
    elements.map(
      (element) => (element as HTMLElement).dataset.promptTarget ?? "",
    ),
  );
}

function persistableTypingDelay(text: string, minimumDelay = 30): number {
  return Math.max(
    minimumDelay,
    Math.ceil(1_200 / Math.max(1, text.length - 1)),
  );
}

async function completeTenWords(page: Page, minimumDelay = 30): Promise<void> {
  const words = await chooseTenWords(page);
  const text = words.join(" ");
  await page.getByRole("textbox", { name: "Typing input" }).pressSequentially(
    text,
    { delay: persistableTypingDelay(text, minimumDelay) },
  );
  await expect(page.getByRole("heading", { name: /^\d+%?$/u })).toBeVisible();
}

async function completeTenWordsRapidly(page: Page): Promise<void> {
  const words = await chooseTenWords(page);
  await page.getByRole("textbox", { name: "Typing input" }).pressSequentially(
    words.join(" "),
    { delay: 0 },
  );
  await expect(page.locator(".results")).toBeVisible();
}

test.describe("guest typing", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/**", (route) => {
      const pathname = new URL(route.request().url()).pathname;
      return pathname.startsWith("/api/")
        ? route.abort("connectionrefused")
        : route.continue();
    });
  });

  test("completes, persists locally, and restarts from the keyboard", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const apiRequests: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.startsWith("/api/")) {
        apiRequests.push(new URL(request.url()).pathname);
      }
    });
    await page.goto("/", { waitUntil: "commit" });
    await expect(page.getByRole("textbox", { name: "Typing input" })).toBeFocused();

    await completeTenWords(page);
    await expect(page.getByText("Your first score")).toBeVisible();
    expect(new Set(apiRequests)).toEqual(new Set(["/api/auth/session"]));
    await page.getByRole("button", { name: "change test" }).focus();
    await page.getByRole("button", { name: "change test" }).press("Enter");
    await expect(
      page
        .getByRole("group", { name: "Test type" })
        .getByRole("button", { name: "words", exact: true }),
    ).toBeFocused();

    await page.getByRole("link", { name: "history" }).click();
    await expect(page.getByRole("link", { name: "history" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(
      page.getByRole("link", { name: "test", exact: true }),
    ).not.toHaveAttribute("aria-current", "page");
    const historyTable = page.getByRole("table", {
      name: "Guest typing results, newest first",
    });
    await expect(
      historyTable.getByRole("cell", { name: "10 words", exact: true }),
    ).toBeVisible();
    await page.reload();
    const reloadedTable = page.getByRole("table", {
      name: "Guest typing results, newest first",
    });
    await expect(
      reloadedTable.getByRole("cell", {
        name: "10 words",
        exact: true,
      }),
    ).toBeVisible();

    await page.getByRole("link", { name: "test", exact: true }).click();
    await page.getByRole("textbox", { name: "Typing input" }).press("x");
    await page.getByRole("textbox", { name: "Typing input" }).press("Escape");
    await expect(page.getByText(/Current word: .* Word 1 of 10\./)).toBeVisible();
  });

  test("marks a subsecond run too short and does not save it", async ({
    page,
  }) => {
    await page.clock.install({
      time: new Date("2026-07-30T00:00:00.000Z"),
    });
    const apiRequests: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.startsWith("/api/")) {
        apiRequests.push(new URL(request.url()).pathname);
      }
    });
    await page.goto("/");
    await expect(
      page.getByRole("textbox", { name: "Typing input" }),
    ).toBeFocused();
    const frozenAt = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(frozenAt + 10_000);

    await completeTenWordsRapidly(page);

    await expect(page.getByText("Too short to score")).toBeVisible();
    expect(apiRequests).not.toContain("/api/results");
    await page.getByRole("link", { name: "history" }).click();
    await expect(page.getByText("Take one short test.")).toBeVisible();
  });

  test("lets several options change in a row, then hands focus back to typing", async ({
    page,
  }) => {
    await page.goto("/");
    const input = page.getByRole("textbox", { name: "Typing input" });
    await expect(input).toBeFocused();
    const trigger = page.getByRole("button", { name: /^options/u });
    await trigger.click();
    const panel = page.getByRole("group", { name: "Options", exact: true });
    await panel.getByRole("button", { name: "punctuation" }).click();
    await panel.getByRole("button", { name: "numbers" }).click();
    await expect(panel).toBeVisible();
    const accessibility = await checkAccessibility(page);
    expect(accessibility.violations).toEqual([]);

    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(input).toBeFocused();
    await expect(trigger).toContainText("punctuation, numbers");
  });

  test("clears the screen for typing, even under a resting pointer", async ({
    page,
  }, testInfo) => {
    await page.goto("/");
    const settings = page.getByRole("group", { name: "Test settings" });
    const header = page.locator(".site-header");
    await page.getByRole("button", { name: "15", exact: true }).click();
    const input = page.getByRole("textbox", { name: "Typing input" });
    await expect(input).toBeFocused();
    await page.keyboard.press("a");
    await expect(settings).toHaveCSS("opacity", "0");
    await expect(header).toHaveCSS("opacity", "0");
    // A phone has no pointer to move; its restart button stays visible.
    if (testInfo.project.name === "mobile-chromium") {
      await expect(page.getByRole("button", { name: "Restart test" })).toBeVisible();
      return;
    }
    await page.mouse.move(300, 500);
    await page.mouse.move(340, 540);
    await expect(settings).toHaveCSS("opacity", "1");
    await expect(header).toHaveCSS("opacity", "1");
  });

  test("stops the clock when focus is lost and carries on with the next key", async ({
    page,
  }) => {
    await page.goto("/");
    const input = page.getByRole("textbox", { name: "Typing input" });
    const paused = page.getByText("Paused", { exact: true });
    await expect(input).toBeFocused();
    await input.press("a");
    await input.blur();
    await expect(paused).toBeVisible();
    const left = page.getByRole("timer");
    const before = await left.textContent();
    await page.waitForTimeout(1_500);
    expect(await left.textContent()).toBe(before);
    await page.locator(".prompt-window").click();
    await expect(input).toBeFocused();
    await expect(paused).toBeVisible();
    await input.press("b");
    await expect(paused).toHaveCount(0);
  });

  test("undoes an accidental restart", async ({ page }) => {
    await page.goto("/");
    const words = await readPromptTargets(page);
    const input = page.getByRole("textbox", { name: "Typing input" });
    await input.pressSequentially((words[0] ?? "") + " ");
    const typed = await page.locator(".prompt-character.is-correct").count();
    await input.press("Escape");
    await expect(page.locator(".prompt-character.is-correct")).toHaveCount(0);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.locator(".prompt-character.is-correct")).toHaveCount(typed);
    await expect(input).toBeFocused();
    expect(await readPromptTargets(page)).toEqual(words);
  });

  test("compares each run with the best run of the same test", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto("/");
    await completeTenWords(page, 60);
    await expect(page.getByText("Your first score")).toBeVisible();
    // Keys still in flight must not skip the result, so Enter waits a moment.
    await page.keyboard.press("Enter");
    await expect(page.locator(".results")).toBeVisible();
    await page.waitForTimeout(950);
    await page.keyboard.press("Enter");
    const words = await readPromptTargets(page);
    await page
      .getByRole("textbox", { name: "Typing input" })
      .pressSequentially(words.join(" "), { delay: 200 });
    await expect(page.getByText(/Your best is \d+\./u)).toBeVisible();

    await page.getByRole("link", { name: "history" }).click();
    await expect(
      page.getByRole("heading", { name: "1 day this month" }),
    ).toBeVisible();
    await expect(page.getByText("Too early to say.")).toBeVisible();
    await expect(page.getByText("All time: 2 tests")).toBeVisible();
  });

  test("restarts with Enter after inspecting the completed chart", async ({
    page,
  }) => {
    await page.goto("/");
    await completeTenWords(page, 30);
    const chart = page.getByRole("slider", { name: "Speed in each second" });
    await chart.focus();
    await expect(chart).toBeFocused();
    await page.waitForTimeout(950);
    await page.keyboard.press("Enter");

    await expect(
      page.getByRole("button", { name: "time", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("textbox", { name: "Typing input" }),
    ).toBeFocused();
  });

  test(
    "keeps the typing origin fixed across prose tests",
    async ({ page }, testInfo) => {
      const responsiveWidths =
        testInfo.project.name === "chromium"
          ? [1280, 768, 390, 320]
          : [undefined];

      for (const width of responsiveWidths) {
        if (width !== undefined) {
          await page.setViewportSize({ width, height: 900 });
        }
        await page.goto("/");
        await page.evaluate(() => document.fonts.ready);
        const source = page.getByRole("group", { name: "Test type" });
        const firstCharacterTop = async () => {
          const bounds = await page
            .locator('[data-prompt-index="0"] .prompt-character')
            .first()
            .boundingBox();
          expect(bounds).not.toBeNull();
          return bounds?.y ?? 0;
        };

        const wordsTop = await firstCharacterTop();
        await source
          .getByRole("button", { name: "quote", exact: true })
          .click();
        const quoteTop = await firstCharacterTop();
        // Settings wrap onto one more line on narrow screens.
        expect(Math.abs(quoteTop - wordsTop)).toBeLessThan(
          (width ?? 1_280) > 760 ? 1 : 60,
        );
      }
    },
  );

  test("supports attributed quotes, private Spanish custom text, and strict errors", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto("/");

    await page.getByRole("button", { name: "quote", exact: true }).click();
    const attribution = page.locator(".caption");
    await expect(attribution).toBeVisible();
    await expect(attribution.getByRole("link")).toHaveAttribute(
      "href",
      /^https:\/\//u,
    );
    const quote = await readPromptTargets(page);
    expect(quote.length).toBeGreaterThanOrEqual(2);
    await page
      .getByRole("textbox", { name: "Typing input" })
      .pressSequentially(quote.join(" "), {
        delay: persistableTypingDelay(quote.join(" "), 5),
      });
    await expect(page.getByRole("heading", { name: /^\d+%?$/u })).toBeVisible();

    await page.getByRole("button", { name: "change test" }).click();
    await page
      .getByRole("group", { name: "Test type" })
      .getByRole("button", { name: "words", exact: true })
      .click();
    await page.getByRole("button", { name: "options" }).click();
    await page.getByRole("button", { name: "Spanish", exact: true }).click();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "custom", exact: true }).click();
    await page.getByRole("button", { name: "start typing" }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "Enter at least two words.",
    );
    await page
      .getByRole("group", { name: "Test type" })
      .getByRole("button", { name: "words", exact: true })
      .click();
    await expect(page.getByLabel("Or paste your own")).toHaveCount(0);
    await expect(page.getByRole("alert")).toHaveCount(0);
    await page.getByRole("button", { name: "custom", exact: true }).click();
    await expect(
      page.getByText("Your text stays in this tab and is never sent anywhere.", {
        exact: false,
      }),
    ).toBeVisible();
    await page
      .getByLabel("Or paste your own")
      .fill("  cafe\u0301\n listo  ");
    await page.getByRole("button", { name: "start typing" }).click();
    await expect(page.locator(".prompt-window")).toHaveAttribute("lang", "es");
    expect(await readPromptTargets(page)).toEqual(["café", "listo"]);
    await page
      .getByRole("textbox", { name: "Typing input" })
      .pressSequentially("café listo", { delay: 150 });
    await expect(page.getByRole("heading", { name: /^\d+%?$/u })).toBeVisible();
    const localValues = await page.evaluate(() =>
      Array.from(
        { length: localStorage.length },
        (_, index) => localStorage.getItem(localStorage.key(index) ?? "") ?? "",
      ).join("\n"),
    );
    expect(localValues).not.toMatch(/café|listo/u);

    await page.getByRole("button", { name: "change test" }).click();
    await page
      .getByRole("group", { name: "Test type" })
      .getByRole("button", { name: "words", exact: true })
      .click();
    await page.getByRole("button", { name: "10", exact: true }).click();
    await page.getByRole("button", { name: /^options/u }).click();
    await page.getByRole("button", { name: "fix mistakes first" }).click();
    await page.keyboard.press("Escape");
    const [firstTarget, secondTarget, thirdTarget] = (
      await readPromptTargets(page)
    ).slice(0, 3);
    expect(firstTarget).toBeTruthy();
    expect(secondTarget).toBeTruthy();
    expect(thirdTarget).toBeTruthy();
    const wrongFirst =
      firstTarget?.startsWith("x")
        ? `y${firstTarget.slice(1)}`
        : `x${firstTarget?.slice(1) ?? ""}`;
    const input = page.getByRole("textbox", { name: "Typing input" });
    await input.pressSequentially(wrongFirst, { delay: 1 });
    await input.press("Space");
    await expect(page.locator("#current-target")).toContainText(
      `Current word: ${secondTarget ?? ""}.`,
    );
    await input.pressSequentially(secondTarget ?? "", { delay: 1 });
    await expect(
      page.locator(
        '[data-prompt-index="1"] .prompt-character.is-incorrect',
      ),
    ).toHaveCount(secondTarget?.length ?? 0);
    await expect(
      page.locator('[data-prompt-index="1"] .prompt-character.is-correct'),
    ).toHaveCount(0);
    await input.press("Space");
    await expect(page.locator("#current-target")).toContainText(
      `Current word: ${thirdTarget ?? ""}.`,
    );
    await input.press("Backspace");
    await expect(page.locator("#current-target")).toContainText(
      `Current word: ${secondTarget ?? ""}.`,
    );
    await input.press("Space");
    await input.press("Control+Backspace");
    await expect(page.locator("#current-target")).toContainText(
      `Current word: ${secondTarget ?? ""}.`,
    );
    await input.press("Control+Backspace");
    await expect(page.locator("#current-target")).toContainText(
      `Current word: ${firstTarget ?? ""}.`,
    );
    await input.pressSequentially(firstTarget ?? "", { delay: 1 });
    await input.press("Space");
    await input.pressSequentially(secondTarget ?? "", { delay: 1 });
    await expect(
      page.locator('[data-prompt-index="1"] .prompt-character.is-correct'),
    ).toHaveCount(secondTarget?.length ?? 0);
    await expect(
      page.locator(
        '[data-prompt-index="1"] .prompt-character.is-incorrect',
      ),
    ).toHaveCount(0);
    await expect(
      page.getByText(
        "Fix mistakes first is on; later letters stay marked wrong until every mistake is corrected.",
        { exact: false },
      ),
    ).toBeAttached();
  });

  test("supports history navigation, direct loads, and unknown-route fallback", async ({
    page,
  }) => {
    await page.goto("/history");
    await expect(page).toHaveURL(/\/history$/);
    await expect(
      page.getByRole("heading", { name: "Take one short test. This page fills itself." }),
    ).toBeVisible();

    const primaryNavigation = page.getByRole("navigation", {
      name: "Primary navigation",
    });
    const testLink = primaryNavigation.getByRole("link", {
      name: "test",
      exact: true,
    });
    await expect(testLink).not.toHaveAttribute("aria-current", "page");
    await testLink.click();
    await expect(page).toHaveURL((url) => url.pathname === "/");
    await expect(testLink).toHaveAttribute("aria-current", "page");
    await page.goBack();
    await expect(page).toHaveURL(/\/history$/);
    await page.goForward();
    await expect(page).toHaveURL((url) => url.pathname === "/");

    await page.goto("/not-a-route");
    await expect(page).toHaveURL((url) => url.pathname === "/");
    await expect(page.getByRole("textbox", { name: "Typing input" })).toBeFocused();
  });

  test("has no automated accessibility violations", async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto("/");
    await expect(page.locator("#current-target")).not.toContainText(
      "seconds remaining",
    );
    const timer = page.getByRole("timer");
    await expect(timer).toHaveAttribute("aria-live", "off");
    await expect(timer).toContainText("seconds remaining");
    for (const theme of ["sage", "forest"] as const) {
      await chooseTheme(page, theme);
      const initial = await checkAccessibility(page);
      expect(initial.violations).toEqual([]);
    }

    await completeTenWords(page);
    const completed = await checkAccessibility(page);
    expect(completed.violations).toEqual([]);

    await page.getByRole("link", { name: "history", exact: true }).click();
    const history = await checkAccessibility(page);
    expect(history.violations).toEqual([]);

    await page.getByRole("button", { name: /^Today,/u }).click();
    const opened = await checkAccessibility(page);
    expect(opened.violations).toEqual([]);

    await page.getByRole("link", { name: "account", exact: true }).click();
    await expect(page.getByLabel("Username")).toBeVisible();
    const account = await checkAccessibility(page);
    expect(account.violations).toEqual([]);

    await page.goto("/first-steps");
    await page.keyboard.press("x");
    await expect(page.getByText(/^That was an x\./u)).toBeVisible();
    const firstSteps = await checkAccessibility(page);
    expect(firstSteps.violations).toEqual([]);
  });

  test("reflows without horizontal overflow on a narrow viewport", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto("/");
    await expect(page.getByRole("textbox", { name: "Typing input" })).toBeFocused();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await chooseTheme(page, "forest");
    await page.getByRole("button", { name: /^options/u }).click();
    await expect(
      page.getByRole("group", { name: "Options", exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });

  test("keeps prompt type at one size per layout and wraps it across the viewport matrix", async ({
    page,
  }) => {
    const viewports = [
      { width: 2560, height: 1080 },
      { width: 1920, height: 1080 },
      { width: 1536, height: 864 },
      { width: 1440, height: 900 },
      { width: 1365, height: 768 },
      { width: 1280, height: 800 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 430, height: 932 },
      { width: 390, height: 844 },
      { width: 375, height: 667 },
      { width: 320, height: 568 },
    ];

    await page.goto("/");
    const appFrame = page.locator(".frame");
    const promptWindow = page.locator(".prompt-window");
    const firstPromptWord = page.locator(".prompt-word").first();
    await expect(appFrame).toBeVisible();
    await expect(promptWindow).toBeVisible();
    await expect(firstPromptWord).toBeVisible();
    await page.evaluate(() => document.fonts.ready);

    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      await expect(appFrame).toBeVisible();
      await expect(promptWindow).toBeVisible();
      await expect(firstPromptWord).toBeVisible();
      const layout = await page.evaluate(() => {
        const frame = document.querySelector<HTMLElement>(".frame");
        const header = document.querySelector<HTMLElement>(".site-header");
        const stageMain = document.querySelector<HTMLElement>(".prompt-frame");
        const prompt = document.querySelector<HTMLElement>(".prompt-window");
        const words = Array.from(
          document.querySelectorAll<HTMLElement>(".prompt-word"),
        );
        if (
          frame === null ||
          header === null ||
          stageMain === null ||
          prompt === null
        ) {
          throw new Error("Typing layout is incomplete.");
        }

        const frameRect = frame.getBoundingClientRect();
        const headerRect = header.getBoundingClientRect();
        const stageMainRect = stageMain.getBoundingClientRect();
        const promptRect = prompt.getBoundingClientRect();
        return {
          // The body excludes the scrollbar slot the page always reserves.
          viewportWidth: document.body.getBoundingClientRect().width,
          documentWidth: document.documentElement.scrollWidth,
          frameWidth: frameRect.width,
          frameLeft: frameRect.left,
          frameRight:
            document.body.getBoundingClientRect().right - frameRect.right,
          promptFontSize: getComputedStyle(prompt).fontSize,
          promptLeft: promptRect.left,
          promptRight: promptRect.right,
          stageMainLeft: stageMainRect.left,
          stageMainRight: stageMainRect.right,
          headerLeft: headerRect.left,
          headerRight: headerRect.right,
          wordRows: new Set(
            words.map((word) => Math.round(word.getBoundingClientRect().top)),
          ).size,
          wordsInBounds: words.every((word) => {
            const rect = word.getBoundingClientRect();
            return (
              rect.left >= promptRect.left - 1 &&
              rect.right <= promptRect.right + 1
            );
          }),
        };
      });

      expect(layout.documentWidth).toBe(layout.viewportWidth);
      expect(layout.promptFontSize).toBe(
        viewport.width <= 760 ? "26px" : "34px",
      );
      expect(layout.wordsInBounds).toBe(true);
      expect(layout.wordRows).toBeGreaterThanOrEqual(2);
      expect(
        Math.abs(layout.promptLeft - layout.stageMainLeft),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(layout.promptRight - layout.stageMainRight),
      ).toBeLessThanOrEqual(1);
      expect(layout.frameWidth).toBeLessThanOrEqual(1256);
      expect(Math.abs(layout.frameLeft - layout.frameRight)).toBeLessThanOrEqual(
        1,
      );
    }
  });

  test("offers a line-aware, responsive code-learning test", async ({
    page,
  }) => {
    await page.goto("/");
    await page
      .getByRole("group", { name: "Test type" })
      .getByRole("button", { name: "code", exact: true })
      .click();

    const language = page.getByRole("combobox", { name: "Code language" });
    await expect(language).toHaveValue("python3");
    const caption = page.locator(".caption");
    await expect(caption.locator("strong")).not.toBeEmpty();
    await expect(caption).toContainText(/O\(/u);
    await expect(page.locator(".prompt-code-row")).toHaveCount(
      await page.locator(".prompt-word").count(),
    );

    for (const option of [
      "cpp",
      "java",
      "python3",
      "c",
      "csharp",
      "javascript",
      "typescript",
      "go",
    ]) {
      await language.selectOption(option);
      await expect(language).toHaveValue(option);
      await expect(page.locator(".prompt-code-row").first()).toBeVisible();
      await expect(caption.locator("strong")).not.toBeEmpty();
    }

    await language.selectOption("python3");
    const firstLine =
      (await page
        .locator('[data-prompt-index="0"]')
        .getAttribute("data-prompt-target")) ?? "";
    expect(firstLine).not.toBe("");
    const firstSpaceIndex = Array.from(firstLine).indexOf(" ");
    expect(firstSpaceIndex).toBeGreaterThan(-1);
    const firstSpace = await page
      .locator('[data-prompt-index="0"] .prompt-slot')
      .nth(firstSpaceIndex)
      .boundingBox();
    expect(firstSpace?.width ?? 0).toBeGreaterThan(3);
    const input = page.getByRole("textbox", { name: "Typing input" });
    const firstLineCharacters = Array.from(firstLine);
    await input.pressSequentially(
      firstLineCharacters.slice(0, firstSpaceIndex).join(""),
      { delay: 1 },
    );
    await input.press("x");
    const incorrectSpace = page
      .locator('[data-prompt-index="0"] .prompt-slot')
      .nth(firstSpaceIndex)
      .locator(".prompt-character.is-incorrect.is-whitespace");
    await expect(incorrectSpace).toHaveCount(1);
    await expect(incorrectSpace).not.toHaveCSS(
      "background-color",
      "rgba(0, 0, 0, 0)",
    );
    for (const theme of ["sage", "forest"] as const) {
      await chooseTheme(page, theme);
      const errorContrast = await incorrectSpace.evaluate((element) => {
        const parse = (color: string) =>
          (color.match(/\d+(?:\.\d+)?/g) ?? [])
            .slice(0, 3)
            .map((part) => Number(part) / 255);
        const luminance = (color: string) => {
          const [red = 0, green = 0, blue = 0] = parse(color).map((value) =>
            value <= 0.04045
              ? value / 12.92
              : Math.pow((value + 0.055) / 1.055, 2.4),
          );
          return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
        };
        const foreground = luminance(getComputedStyle(element).color);
        const surface = element.closest(".prompt-window--code");
        const background = luminance(
          getComputedStyle(surface?.closest(".prompt-frame") ?? document.body)
            .backgroundColor,
        );
        return (
          (Math.max(foreground, background) + 0.05) /
          (Math.min(foreground, background) + 0.05)
        );
      });
      expect(errorContrast).toBeGreaterThanOrEqual(4.5);
      const activeErrorAccessibility = await checkAccessibility(page);
      expect(activeErrorAccessibility.violations).toEqual([]);
    }
    await input.focus();
    await input.press("Backspace");
    await input.pressSequentially(
      firstLineCharacters.slice(firstSpaceIndex).join(""),
      { delay: 1 },
    );
    await expect(page.locator("#current-target")).toContainText("Line 1 of");
    await input.press("Enter");
    await expect(page.locator("#current-target")).toContainText("Line 2 of");
    await expect(page.locator("#current-target")).toContainText(
      "Current line, automatically indented 4 spaces:",
    );
    const secondRow = page.locator('.prompt-code-row[data-active="true"]');
    await expect(secondRow.locator(".prompt-code-indent")).toHaveAttribute(
      "data-indent-columns",
      "4",
    );
    const automaticIndentGeometry = await secondRow.evaluate((row) => {
      const indent = row.querySelector<HTMLElement>(".prompt-code-indent");
      const caret = row.querySelector<HTMLElement>(".typing-caret");
      if (indent === null || caret === null) return null;
      const indentBounds = indent.getBoundingClientRect();
      const caretBounds = caret.getBoundingClientRect();
      return {
        indentWidth: indentBounds.width,
        indentRight: indentBounds.right,
        caretLeft: caretBounds.left,
      };
    });
    expect(automaticIndentGeometry?.indentWidth ?? 0).toBeGreaterThan(30);
    expect(automaticIndentGeometry?.indentWidth ?? 0).toBeLessThan(60);
    expect(automaticIndentGeometry?.caretLeft ?? 0).toBeGreaterThanOrEqual(
      automaticIndentGeometry?.indentRight ?? Number.POSITIVE_INFINITY,
    );
    await expect(
      page.locator('[data-prompt-index="0"] .prompt-character.is-correct'),
    ).toHaveCount(Array.from(firstLine).length);

    for (const viewport of [
      { width: 1920, height: 1080 },
      { width: 1440, height: 900 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
      { width: 320, height: 568 },
    ]) {
      await page.setViewportSize(viewport);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      await expect(page.locator(".prompt-window--code")).toBeVisible();
      await expect(caption).toBeVisible();
      expect(
        await caption.evaluate(
          (element) => element.scrollWidth <= element.clientWidth + 1,
        ),
      ).toBe(true);
      const editorBounds = await page.locator(".prompt-frame--code").boundingBox();
      expect(editorBounds?.x ?? -1).toBeGreaterThanOrEqual(0);
      expect(
        (editorBounds?.x ?? 0) + (editorBounds?.width ?? Number.POSITIVE_INFINITY),
      ).toBeLessThanOrEqual(viewport.width + 1);
    }

    const accessibility = await checkAccessibility(page);
    expect(accessibility.violations).toEqual([]);
    await input.press("Tab");
    await expect(page.getByRole("button", { name: "Restart test" })).toBeFocused();
    await expect(page.locator(".typing-caret")).toHaveCount(0);
    await page.keyboard.press("Enter");
    await expect(input).toBeFocused();
    await expect(page.locator(".typing-caret")).toHaveCount(1);
  });

  test("keeps a narrow code caret visible and persists a completed drill", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/");
    await page
      .getByRole("group", { name: "Test type" })
      .getByRole("button", { name: "code", exact: true })
      .click();
    await page
      .getByRole("combobox", { name: "Code language" })
      .selectOption("python3");

    const lines = await readPromptTargets(page);
    expect(lines.length).toBeGreaterThanOrEqual(4);
    const codeTypingDelay = persistableTypingDelay(lines.join("\n"));
    const input = page.getByRole("textbox", { name: "Typing input" });
    await input.pressSequentially(lines[0] ?? "", {
      delay: codeTypingDelay,
    });
    await page.setViewportSize({ width: 320, height: 568 });

    await expect
      .poll(async () => {
        const geometry = await page.evaluate(() => {
          const prompt = document.querySelector<HTMLElement>(
            ".prompt-window--code",
          );
          const caret =
            prompt?.querySelector<HTMLElement>(".typing-caret") ?? null;
          if (prompt === null || caret === null) return null;
          const promptBounds = prompt.getBoundingClientRect();
          const caretBounds = caret.getBoundingClientRect();
          return {
            scrollLeft: prompt.scrollLeft,
            caretLeft: caretBounds.left,
            caretRight: caretBounds.right,
            promptLeft: promptBounds.left,
            promptRight: promptBounds.right,
          };
        });
        return (
          geometry !== null &&
          geometry.scrollLeft > 0 &&
          geometry.caretLeft >= geometry.promptLeft &&
          geometry.caretRight <= geometry.promptRight
        );
      })
      .toBe(true);
    const caretGeometry = await page.evaluate(() => {
      const prompt = document.querySelector<HTMLElement>(
        ".prompt-window--code",
      );
      const caret = prompt?.querySelector<HTMLElement>(".typing-caret") ?? null;
      if (prompt === null || caret === null) return null;
      const promptBounds = prompt.getBoundingClientRect();
      const caretBounds = caret.getBoundingClientRect();
      return {
        scrollLeft: prompt.scrollLeft,
        caretLeft: caretBounds.left,
        caretRight: caretBounds.right,
        promptLeft: promptBounds.left,
        promptRight: promptBounds.right,
      };
    });
    expect(caretGeometry).not.toBeNull();
    expect(caretGeometry?.scrollLeft ?? 0).toBeGreaterThan(0);
    expect(caretGeometry?.caretLeft ?? 0).toBeGreaterThanOrEqual(
      caretGeometry?.promptLeft ?? 0,
    );
    expect(
      caretGeometry?.caretRight ?? Number.POSITIVE_INFINITY,
    ).toBeLessThanOrEqual(caretGeometry?.promptRight ?? 0);

    await input.press("Enter");
    for (let index = 1; index < lines.length; index += 1) {
      await input.pressSequentially(lines[index] ?? "", {
        delay: codeTypingDelay,
      });
      if (index < lines.length - 1) {
        await input.press("Enter");
      }
    }

    await expect(page.getByRole("heading", { name: /^\d+%?$/u })).toBeVisible();
    await expect(
      page.getByText(`Python 3, ${String(lines.length)} lines`),
    ).toBeVisible();
    await page.getByRole("link", { name: "history" }).click();
    await expect(
      page.locator("tbody tr").first().locator("td").nth(1),
    ).toContainText(`Python 3, ${String(lines.length)} lines`);
  });

  test("keeps keyboard focus, repeated correction, and paste handling predictable", async ({
    page,
  }) => {
    await page.goto("/");
    await page
      .getByRole("group", { name: "Test type" })
      .getByRole("button", { name: "words", exact: true })
      .click();
    const prompt = page.getByRole("button", { name: "Focus typing input" });
    const input = page.getByRole("textbox", { name: "Typing input" });

    await prompt.focus();
    await prompt.press("Enter");
    await expect(input).toBeFocused();
    await input.pressSequentially("ab");
    await expect(
      activePromptWord(page).locator(
        ".prompt-character.is-correct, .prompt-character.is-incorrect",
      ),
    ).toHaveCount(2);
    await input.dispatchEvent("keydown", {
      key: "Backspace",
      code: "Backspace",
      repeat: true,
      bubbles: true,
      cancelable: true,
    });
    await expect(
      activePromptWord(page).locator(
        ".prompt-character.is-correct, .prompt-character.is-incorrect",
      ),
    ).toHaveCount(1);
    const pasteEvent = await input.evaluate((element) => {
      const event = new InputEvent("beforeinput", {
        inputType: "insertFromPaste",
        data: "pasted",
        bubbles: true,
        cancelable: true,
      });
      return {
        inputType: event.inputType,
        prevented: !element.dispatchEvent(event),
      };
    });
    expect(pasteEvent).toEqual({
      inputType: "insertFromPaste",
      prevented: true,
    });
    await expect(page.locator(".hint")).toContainText(
      "Paste is disabled during a test.",
    );
  });

  test("keeps prompt words fixed while typing within a visual row", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    const input = page.getByRole("textbox", { name: "Typing input" });
    const promptWindow = page.locator(".prompt-window");
    const targets = (await readPromptTargets(page)).slice(0, 14);
    const anchor = page.locator('[data-prompt-index="18"]');
    const before = await anchor.boundingBox();

    expect(before).not.toBeNull();
    await input.pressSequentially(`${targets.slice(0, 13).join(" ")} `, {
      delay: 1,
    });

    const after = await anchor.boundingBox();
    expect(after).not.toBeNull();
    expect(Math.abs((after?.x ?? 0) - (before?.x ?? 0))).toBeLessThan(1);
    expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0))).toBeLessThan(1);
    expect(await promptWindow.evaluate((element) => element.scrollTop)).toBe(0);
  });

  test("moves only by whole lines and resets the prompt viewport", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    const input = page.getByRole("textbox", { name: "Typing input" });
    const promptWindow = page.locator(".prompt-window");
    const words = page.locator(".prompt-word");
    const targets = await readPromptTargets(page);
    const rowStarts = await words.evaluateAll((elements) => {
      const starts: number[] = [];
      let previousTop: number | undefined;
      for (const element of elements) {
        const top = Math.round(element.getBoundingClientRect().top);
        if (previousTop === undefined || Math.abs(previousTop - top) > 1) {
          starts.push(Number((element as HTMLElement).dataset.promptIndex));
          previousTop = top;
        }
        if (starts.length === 4) {
          break;
        }
      }
      return starts;
    });
    const thirdRowStart = rowStarts[2] ?? -1;

    expect(thirdRowStart).toBeGreaterThan(1);
    await input.pressSequentially(
      `${targets.slice(0, thirdRowStart).join(" ")} `,
      { delay: 1 },
    );
    const atBoundary = await promptWindow.evaluate(
      (element) => element.scrollTop,
    );
    expect(atBoundary).toBeGreaterThan(0);

    await input.pressSequentially(`${targets[thirdRowStart] ?? ""} `, {
      delay: 1,
    });
    expect(await promptWindow.evaluate((element) => element.scrollTop)).toBe(
      atBoundary,
    );

    await input.press("Escape");
    await expect
      .poll(() => promptWindow.evaluate((element) => element.scrollTop))
      .toBe(0);
  });

  test("keeps target glyphs for errors, flows extras, and reopens imperfect words", async ({
    page,
  }) => {
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    const input = page.getByRole("textbox", { name: "Typing input" });
    const activeWord = page.locator('[data-prompt-index="0"]');
    const nextWord = page.locator('[data-prompt-index="1"]');
    const target = (await activeWord.getAttribute("data-prompt-target")) ?? "";
    const before = await nextWord.boundingBox();
    const targetCharacters = Array.from(target);
    const beforeGlyphPositions = await activeWord
      .locator(".prompt-slot")
      .evaluateAll((slots) =>
        slots.map((slot) => slot.getBoundingClientRect().left),
      );
    const wrongGlyph =
      Array.from("qzxjkvbpdfghlmnrswty").find(
        (candidate) => !targetCharacters.includes(candidate),
      ) ?? "#";
    const glyphWidthSpread = await page
      .locator(".prompt-slot-measure")
      .evaluateAll((elements) => {
        const widths = elements.map(
          (element) => element.getBoundingClientRect().width,
        );
        return Math.max(...widths) - Math.min(...widths);
      });

    expect(before).not.toBeNull();
    // The prompt face is monospaced, so every glyph advances equally.
    expect(glyphWidthSpread).toBeLessThan(1);
    await input.pressSequentially(wrongGlyph.repeat(targetCharacters.length), {
      delay: 1,
    });

    const afterSubstitutions = await nextWord.boundingBox();
    const caretAtTargetEnd = await page
      .locator(".prompt-word .typing-caret")
      .boundingBox();
    const caretVerticalGeometry = await page.evaluate(() => {
      const anchor = document.querySelector<HTMLElement>(
        ".prompt-word .typing-caret",
      );
      const visual = document.querySelector<HTMLElement>(
        ".typing-caret-visual",
      );
      if (anchor === null || visual === null) {
        throw new Error("The typing caret elements are missing.");
      }
      const anchorBounds = anchor.getBoundingClientRect();
      const visualBounds = visual.getBoundingClientRect();
      return {
        topGap: visualBounds.top - anchorBounds.top,
        bottomGap: anchorBounds.bottom - visualBounds.bottom,
        caretHeight: visualBounds.height,
        fontSize: Number.parseFloat(getComputedStyle(anchor).fontSize),
      };
    });
    const typedGeometry = await activeWord
      .locator(".prompt-slot")
      .evaluateAll((slots) =>
        slots.map((slot) => {
          const measure = slot.querySelector<HTMLElement>(
            ".prompt-slot-measure",
          );
          const visible = slot.querySelector<HTMLElement>(
            ".prompt-character",
          );
          const slotBounds = slot.getBoundingClientRect();
          const measureBounds = measure?.getBoundingClientRect();
          const visibleBounds = visible?.getBoundingClientRect();
          return {
            measureText: measure?.textContent ?? "",
            visibleText: visible?.textContent ?? "",
            slotWidth: slotBounds.width,
            measureWidth: measureBounds?.width ?? 0,
            visibleWidth: visibleBounds?.width ?? 0,
            left: visibleBounds?.left ?? 0,
            right: visibleBounds?.right ?? 0,
          };
        }),
      );
    expect(afterSubstitutions).not.toBeNull();
    expect(caretAtTargetEnd).not.toBeNull();
    expect(caretVerticalGeometry).not.toBeNull();
    expect(
      Math.abs(
        caretVerticalGeometry.topGap - caretVerticalGeometry.bottomGap,
      ),
    ).toBeLessThan(0.5);
    expect(caretVerticalGeometry.caretHeight).toBeGreaterThan(
      caretVerticalGeometry.fontSize,
    );
    expect(typedGeometry).toHaveLength(targetCharacters.length);
    expect(
      await activeWord.locator(".prompt-character.is-incorrect").count(),
    ).toBe(targetCharacters.length);
    expect(
      await activeWord
        .locator(".prompt-slot > .prompt-character.is-incorrect")
        .evaluateAll((elements) =>
          elements.map(
            (element) => getComputedStyle(element).textDecorationLine,
          ),
        ),
    ).toEqual(targetCharacters.map(() => "underline"));
    for (const [index, glyph] of typedGeometry.entries()) {
      expect(glyph.measureText).toBe(glyph.visibleText);
      expect(glyph.visibleText).toBe(targetCharacters[index]);
      expect(glyph.visibleText).not.toBe(wrongGlyph);
      expect(
        Math.abs(glyph.left - (beforeGlyphPositions[index] ?? 0)),
      ).toBeLessThan(1);
      expect(Math.abs(glyph.slotWidth - glyph.visibleWidth)).toBeLessThan(1);
      expect(Math.abs(glyph.measureWidth - glyph.visibleWidth)).toBeLessThan(1);
    }
    for (let index = 1; index < typedGeometry.length; index += 1) {
      const previous = typedGeometry[index - 1];
      const current = typedGeometry[index];
      expect(Math.abs((current?.left ?? 0) - (previous?.right ?? 0))).toBeLessThan(
        1,
      );
    }
    expect(
      Math.abs((afterSubstitutions?.x ?? 0) - (before?.x ?? 0)),
    ).toBeLessThan(1);
    expect(
      Math.abs((afterSubstitutions?.y ?? 0) - (before?.y ?? 0)),
    ).toBeLessThan(1);

    const extraText = wrongGlyph.repeat(8);
    await input.pressSequentially(extraText, { delay: 1 });
    const extras = activePromptWord(page).locator(".prompt-extras");
    const extrasBox = await extras.boundingBox();
    const afterExtras = await nextWord.boundingBox();
    const caretWithExtras = await page
      .locator(".prompt-word .typing-caret")
      .boundingBox();

    expect(await extras.locator(".is-extra").count()).toBe(extraText.length);
    await expect(extras).toHaveText(extraText);
    expect(extrasBox).not.toBeNull();
    expect(afterExtras).not.toBeNull();
    expect(caretWithExtras).not.toBeNull();
    expect(
      Math.abs((afterExtras?.x ?? 0) - (afterSubstitutions?.x ?? 0)) > 1 ||
        Math.abs((afterExtras?.y ?? 0) - (afterSubstitutions?.y ?? 0)) > 1,
    ).toBe(true);
    expect(
      (extrasBox?.x ?? 0) + (extrasBox?.width ?? 0) <=
          (afterExtras?.x ?? 0) + 1 ||
        (extrasBox?.y ?? 0) + (extrasBox?.height ?? 0) <=
          (afterExtras?.y ?? 0) + 1,
    ).toBe(true);
    expect(caretWithExtras?.x ?? 0).toBeGreaterThanOrEqual(
      (extrasBox?.x ?? 0) + (extrasBox?.width ?? 0) - 1,
    );

    for (let index = 0; index < extraText.length; index += 1) {
      await input.press("Backspace");
    }
    const afterCorrection = await nextWord.boundingBox();
    const caretAfter = await page
      .locator(".prompt-word .typing-caret")
      .boundingBox();
    expect(afterCorrection).not.toBeNull();
    expect(caretAfter).not.toBeNull();
    expect(
      Math.abs((afterCorrection?.x ?? 0) - (afterSubstitutions?.x ?? 0)),
    ).toBeLessThan(1);
    expect(
      Math.abs((afterCorrection?.y ?? 0) - (afterSubstitutions?.y ?? 0)),
    ).toBeLessThan(1);
    expect(
      Math.abs((caretAfter?.x ?? 0) - (caretAtTargetEnd?.x ?? 0)),
    ).toBeLessThan(1);

    await input.press("Space");
    expect(
      await activeWord
        .locator(".prompt-slot > .prompt-character")
        .allTextContents(),
    ).toEqual(targetCharacters);
    expect(
      await activeWord.locator(".prompt-character.is-incorrect").count(),
    ).toBe(targetCharacters.length);
    await expect(activeWord.locator(".typing-caret")).toHaveCount(0);
    await expect(nextWord.locator(".typing-caret")).toHaveCount(1);

    await input.press("Backspace");
    await expect(activeWord.locator(".typing-caret")).toHaveCount(1);
    await expect(nextWord.locator(".typing-caret")).toHaveCount(0);
    expect(
      await activeWord.locator(".prompt-character.is-incorrect").count(),
    ).toBe(targetCharacters.length);

    await input.press("Backspace");
    expect(
      await activeWord.locator(".prompt-character.is-incorrect").count(),
    ).toBe(targetCharacters.length - 1);
    expect(
      await activeWord.locator(".prompt-character.is-pending").count(),
    ).toBe(1);

    await input.press("Escape");
    const restartedFirstWord = page.locator('[data-prompt-index="0"]');
    const restartedSecondWord = page.locator('[data-prompt-index="1"]');
    const restartedTarget =
      (await restartedFirstWord.getAttribute("data-prompt-target")) ?? "";
    await input.pressSequentially(`${restartedTarget} `, { delay: 1 });
    await expect(restartedSecondWord.locator(".typing-caret")).toHaveCount(1);
    await input.press("Backspace");
    await expect(restartedSecondWord.locator(".typing-caret")).toHaveCount(1);
    await expect(restartedFirstWord.locator(".typing-caret")).toHaveCount(0);
  });

  test("reads out any second and any missed key", async ({ page }, testInfo) => {
    await page.goto("/");
    const words = await chooseTenWords(page);
    const input = page.getByRole("textbox", { name: "Typing input" });
    const first = Array.from(words[0] ?? "");
    const wanted = first[0] ?? "";
    const wrong = wanted === "q" ? "z" : "q";
    await input.press(wrong);
    await input.press("Backspace");
    await input.pressSequentially(words.join(" "), { delay: 60 });
    const chart = page.getByRole("slider", { name: "Speed in each second" });
    await expect(chart).toBeVisible();
    const text = page.locator(".pace-text");
    await expect(text).toContainText("Pick any second to see it.");
    const mistake = `${wrong} instead of ${wanted}`;

    await chart.scrollIntoViewIfNeeded();
    const height = await page.evaluate(
      () => document.documentElement.scrollHeight,
    );
    const box = await chart.boundingBox();
    expect(box).not.toBeNull();
    const seconds = Number(await chart.getAttribute("aria-valuemax"));
    expect(seconds).toBeGreaterThan(1);
    const touch = testInfo.project.name === "mobile-chromium";
    for (let index = 0; index < seconds && box !== null; index += 1) {
      const x = box.x + ((index + 0.5) / seconds) * box.width;
      const y = box.y + box.height / 2;
      if (touch) await page.touchscreen.tap(x, y);
      else await page.mouse.move(x, y);
      await expect(text).toContainText(`Second ${String(index + 1)}: about`);
      if (index === 0) await expect(text).toContainText(mistake);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollHeight),
    ).toBe(height);

    await chart.focus();
    await chart.press("Home");
    await expect(chart).toHaveAttribute("aria-valuenow", "1");
    await chart.press("ArrowRight");
    await expect(chart).toHaveAttribute("aria-valuetext", /^Second 2/u);
    await chart.press("End");
    await expect(chart).toHaveAttribute("aria-valuenow", String(seconds));

    const key = page.getByRole("button", { name: `${wanted}, missed once` });
    await key.click();
    await expect(page.locator("#missed-note")).toContainText(
      `Instead of ${wanted} you typed ${wrong} once.`,
    );

    // The same details are there later, from History.
    await page.getByRole("link", { name: "history" }).click();
    await page.getByRole("button", { name: /^Today,/u }).click();
    const again = page.getByRole("slider", { name: "Speed in each second" });
    await again.focus();
    await again.press("Home");
    await expect(page.locator(".pace-text")).toContainText(mistake);
  });

  test("practices missed keys without a clock and keeps them out of scores", async ({
    page,
  }) => {
    await page.goto("/");
    const words = await chooseTenWords(page);
    const input = page.getByRole("textbox", { name: "Typing input" });
    await input.press("#");
    await input.press("Backspace");
    await input.pressSequentially(words.join(" "), { delay: 40 });
    await page.getByRole("button", { name: /^practice \S/u }).click();
    await expect(page.getByText(/^practice: /u)).toBeVisible();
    const letter = (words[0] ?? "")[0] ?? "";
    const targets = await readPromptTargets(page);
    expect(targets.length).toBeGreaterThanOrEqual(20);
    expect(targets.every((word) => word.includes(letter))).toBe(true);
    await input.pressSequentially(targets.join(" "), { delay: 40 });
    await expect(page.getByText("Practice done")).toBeVisible();
    await page.getByRole("link", { name: "history" }).click();
    await expect(page.locator("tbody tr")).toHaveCount(1);
  });

  test("walks through the daily routine", async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto("/");
    await completeTenWords(page, 40);
    await page.getByRole("link", { name: "history" }).click();
    await page.getByRole("button", { name: "start", exact: true }).click();
    const input = page.getByRole("textbox", { name: "Typing input" });
    await expect(input).toBeFocused();
    await expect(page.locator(".caption")).toBeVisible();
    const quote = await readPromptTargets(page);
    await input.pressSequentially(quote.join(" "), { delay: 25 });
    await page.getByRole("button", { name: "next: race your best" }).click();
    const timed = await readPromptTargets(page);
    await expect(page.getByText(/30 second test/u)).toBeAttached();
    await input.pressSequentially(timed.slice(0, 4).join(" "), { delay: 25 });
    await expect(page.locator(".results")).toBeVisible({ timeout: 40_000 });
    await page.getByRole("button", { name: "next: practice weak keys" }).click();
    const round = await readPromptTargets(page);
    await input.pressSequentially(round.join(" "), { delay: 40 });
    await page.getByRole("link", { name: "see your day" }).click();
    await expect(
      page.getByRole("heading", { name: "Done for today" }),
    ).toBeVisible();
  });

  test("gives a friend the same words and the score to beat", async ({
    page,
    context,
    browserName,
  }) => {
    await page.goto("/");
    const words = await chooseTenWords(page);
    await page
      .getByRole("textbox", { name: "Typing input" })
      .pressSequentially(words.join(" "), { delay: 40 });
    await page.getByRole("button", { name: "share", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Share this run" }),
    ).toBeFocused();
    if (browserName !== "chromium") return;
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.getByRole("button", { name: "copy link" }).click();
    await expect(page.getByText("Link copied.")).toBeVisible();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "download picture" }).click();
    expect((await download).suggestedFilename()).toMatch(
      /^typethock-\d+-wpm\.png$/u,
    );

    const friend = await context.newPage();
    await friend.route("**/api/**", (route) =>
      new URL(route.request().url()).pathname.startsWith("/api/")
        ? route.abort("connectionrefused")
        : route.continue(),
    );
    await friend.goto(link);
    expect(await readPromptTargets(friend)).toEqual(words);
    await expect(friend.getByText(/^Your friend typed \d+ wpm/u).first()).toBeAttached();
    expect(new URL(friend.url()).hash).toBe("");
    await friend.close();
  });

  test("teaches a beginner one key at a time", async ({ page }) => {
    await page.goto("/first-steps");
    const input = page.getByRole("textbox", { name: "Typing input" });
    await expect(input).toBeFocused();
    const words = await readPromptTargets(page);
    await input.press("x");
    await expect(
      page.getByText(/^That was an x\. Press Backspace, then type a\.$/u),
    ).toBeVisible();
    await input.press("a");
    await expect(page.locator(".prompt-character.is-correct")).toHaveCount(0);
    await input.press("Backspace");
    await input.pressSequentially(words.join(" "), { delay: 5 });
    await expect(page.getByRole("heading", { name: "Step done" })).toBeVisible();
    await page.reload();
    await expect(page.getByText(/^Step 2 of 7/u)).toBeVisible();
  });

  test("keeps a tiny terminal window from becoming a 500-WPM sample", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        "typethock.guest-results.v2",
        JSON.stringify({
          version: 2,
          results: [
            {
              clientResultId: "pace-window-regression",
              mode: "words",
              modeValue: 10,
              punctuation: false,
              numbers: false,
              durationMs: 2_020,
              typedCharacters: 15,
              correctAttempts: 15,
              incorrectAttempts: 0,
              correctCharacters: 15,
              incorrectCharacters: 0,
              missingCharacters: 0,
              extraAttempts: 0,
              correctedErrors: 0,
              wpm: 89.11,
              rawWpm: 89.11,
              accuracy: 100,
              consistency: 100,
              paceBuckets: [
                {
                  durationMs: 1_000,
                  typedCharacters: 7,
                  correctCharacters: 7,
                  rawCharacters: 7,
                  errors: 0,
                },
                {
                  durationMs: 1_000,
                  typedCharacters: 7,
                  correctCharacters: 14,
                  rawCharacters: 14,
                  errors: 0,
                },
              ],
              completedAt: "2026-07-26T00:00:00Z",
              completionReason: "finished",
            },
          ],
        }),
      );
    });

    await page.goto("/history");
    await page.locator(".row-button").click();
    const chart = page.getByRole("slider", { name: "Speed in each second" });
    await expect(chart).toHaveAttribute("aria-valuemax", "2");
    await chart.focus();
    await chart.press("End");
    await expect(chart).toHaveAttribute(
      "aria-valuetext",
      "Second 2: about 84 wpm. No mistakes.",
    );
  });

  test("contains four-digit speeds on a narrow viewport", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.addInitScript(() => {
      localStorage.setItem(
        "typethock.guest-results.v2",
        JSON.stringify({
          version: 2,
          results: [
            {
              clientResultId: "four-digit-pace-layout",
              mode: "words",
              modeValue: 10,
              punctuation: false,
              numbers: false,
              durationMs: 1_000,
              typedCharacters: 500,
              correctAttempts: 500,
              incorrectAttempts: 0,
              correctCharacters: 500,
              incorrectCharacters: 0,
              missingCharacters: 0,
              extraAttempts: 0,
              correctedErrors: 0,
              wpm: 6_000,
              rawWpm: 6_000,
              accuracy: 100,
              consistency: 100,
              paceBuckets: [
                {
                  durationMs: 1_000,
                  typedCharacters: 500,
                  correctCharacters: 500,
                  rawCharacters: 500,
                  errors: 0,
                },
              ],
              completedAt: "2026-07-26T00:00:00Z",
              completionReason: "finished",
            },
          ],
        }),
      );
    });

    await page.goto("/history");
    await page.locator(".row-button").click();
    await expect(page.locator("tbody tr").first()).toContainText("6000");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });


  test("meets prompt contrast at mobile widths in every theme", async ({ page }) => {
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/");
      for (const theme of ["sage", "forest"] as const) {
        await chooseTheme(page, theme);
        const contrast = await page.locator(".prompt-window").evaluate((element) => {
          const parse = (color: string) =>
            (color.match(/\d+(?:\.\d+)?/g) ?? [])
              .slice(0, 3)
              .map((part) => Number(part) / 255);
          const luminance = (color: string) => {
            const [red = 0, green = 0, blue = 0] = parse(color).map((value) =>
              value <= 0.04045
                ? value / 12.92
                : Math.pow((value + 0.055) / 1.055, 2.4),
            );
            return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
          };
          const foreground = luminance(getComputedStyle(element).color);
          const background = luminance(
            getComputedStyle(document.documentElement).backgroundColor,
          );
          return (
            (Math.max(foreground, background) + 0.05) /
            (Math.min(foreground, background) + 0.05)
          );
        });
        // Large text needs 3:1; typed letters are far stronger than this.
        expect(contrast).toBeGreaterThanOrEqual(3.4);
      }
    }
  });

  test("applies a saved dark theme before application startup", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("typethock.theme.v2", "forest");
    });
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "forest");
  });

  test("clears this device only after asking", async ({ page }) => {
    await page.goto("/");
    await completeTenWords(page, 40);
    await page.getByRole("link", { name: "account", exact: true }).click();
    await page.getByRole("button", { name: "clear", exact: true }).click();
    await expect(page.getByRole("button", { name: "keep it" })).toBeFocused();
    await page.getByRole("button", { name: "keep it" }).click();
    expect(await page.evaluate(() => localStorage.length)).toBeGreaterThan(0);
    await page.getByRole("button", { name: "clear", exact: true }).click();
    await page.getByRole("button", { name: "clear everything" }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/");
    await page.getByRole("link", { name: "history" }).click();
    await expect(page.getByText("Take one short test.")).toBeVisible();
  });

  test("keeps all primary states operable across the supported viewport matrix", async ({
    page,
  }) => {
    const viewports = [
      [320, 568],
      [390, 844],
      [768, 1024],
      [1024, 768],
      [1366, 768],
      [1440, 900],
      [1536, 864],
      [1920, 1080],
      [2560, 1080],
    ] as const;

    for (const [width, height] of viewports) {
      await page.setViewportSize({ width, height });
      await page.goto("/");
      await expect(
        page.getByRole("textbox", { name: "Typing input" }),
      ).toBeFocused();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      const promptBox = await page
        .getByRole("button", { name: "Focus typing input" })
        .boundingBox();
      expect(promptBox?.width ?? 0).toBeGreaterThan(0);
      expect(promptBox?.height ?? 0).toBeGreaterThan(0);
    }
  });

  test("survives offline completion and reload without inventing a result", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    const words = await chooseTenWords(page);
    const input = page.getByRole("textbox", { name: "Typing input" });
    await input.press(words[0]?.[0] ?? "a");
    await page.reload();
    await page.getByRole("link", { name: "history" }).click();
    await expect(page.getByText("Take one short test.")).toBeVisible();

    await page.getByRole("link", { name: "test", exact: true }).click();
    const freshWords = await chooseTenWords(page);
    const freshText = freshWords.join(" ");
    await context.setOffline(true);
    await page
      .getByRole("textbox", { name: "Typing input" })
      .pressSequentially(freshText, {
        delay: persistableTypingDelay(freshText),
      });
    await expect(page.getByText("Your first score")).toBeVisible();
    await context.setOffline(false);
  });

  test("isolates an active run from same-origin tab changes and route remounts", async ({
    page,
    context,
  }) => {
    await page.goto("/", { waitUntil: "commit" });
    const input = page.getByRole("textbox", { name: "Typing input" });
    await expect(input).toBeFocused();
    const words = await chooseTenWords(page);
    await input.press(words[0]?.[0] ?? "a");
    await expect(page.locator(".prompt-character.is-correct")).toHaveCount(1);

    const sibling = await context.newPage();
    await sibling.route("**/api/**", (route) => {
      const pathname = new URL(route.request().url()).pathname;
      return pathname.startsWith("/api/")
        ? route.abort("connectionrefused")
        : route.continue();
    });
    await sibling.goto(new URL("/", page.url()).toString(), {
      waitUntil: "commit",
    });
    const siblingTheme = sibling.getByRole("button", { name: "Use dark theme" });
    await expect(siblingTheme).toBeVisible();
    await siblingTheme.click();
    await sibling.getByRole("button", { name: "time", exact: true }).click();
    await sibling.close();

    await expect(page.locator(".prompt-character.is-correct")).toHaveCount(1);
    await page.getByRole("link", { name: "history" }).click();
    await expect(page.getByText("Take one short test.")).toBeVisible();
    await page.goBack();
    await expect(input).toBeFocused();
    await expect(
      page.getByRole("button", { name: "time", exact: true }),
    ).toBeEnabled();
  });

  test("does not execute HTML-like typed input or add request work per keystroke", async ({
    page,
  }) => {
    const requests: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.startsWith("/api/")) {
        requests.push(request.url());
      }
    });
    await page.goto("/");
    const input = page.getByRole("textbox", { name: "Typing input" });
    await expect(input).toBeVisible();
    await page.waitForLoadState("networkidle");
    const baseline = requests.length;
    await input.pressSequentially("<img src=x onerror=window.__typethockXss=1>", {
      delay: 1,
    });
    expect(
      await page.evaluate(() =>
        Object.prototype.hasOwnProperty.call(window, "__typethockXss"),
      ),
    ).toBe(false);
    await expect(page.locator(".prompt-window img")).toHaveCount(0);
    expect(requests.slice(baseline)).toEqual([]);
  });

  test("keeps the chosen second through resize, theme, and reduced motion", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await completeTenWords(page, 30);
    const chart = page.getByRole("slider", { name: "Speed in each second" });
    await chart.focus();
    await chart.press("End");
    const selected = await chart.getAttribute("aria-valuetext");
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(chart).toBeFocused();
    await expect(chart).toHaveAttribute("aria-valuetext", selected ?? "");
    await expect(page.locator(".pace-tag")).toBeVisible();
    await chooseTheme(page, "forest");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });

  test("renders focus, errors, and graph encodings in forced colors", async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== "chromium",
      "Forced-colors emulation is verified in Chromium.",
    );
    await page.emulateMedia({ forcedColors: "active" });
    await page.goto("/");
    const input = page.getByRole("textbox", { name: "Typing input" });
    await input.press("x");
    await expect(
      page.locator(".prompt-character.is-incorrect"),
    ).toHaveCount(1);
    await input.press("Escape");
    const words = await chooseTenWords(page);
    await input.pressSequentially(words.join(" "), { delay: 30 });
    await expect(page.getByRole("heading", { name: /^\d+%?$/u })).toBeVisible();
    const chart = page.getByRole("slider", { name: "Speed in each second" });
    await chart.focus();
    await expect(chart).toBeFocused();
    await expect(chart).toHaveCSS("outline-style", "solid");
    const fill = await page
      .locator(".stems-above")
      .evaluate((element) => getComputedStyle(element).fill);
    const canvas = await page.evaluate(
      () => getComputedStyle(document.body).backgroundColor,
    );
    expect(fill).not.toBe(canvas);
  });
});

test("keeps a signed-in pending result visible when sync is unavailable", async ({
  page,
}) => {
  const ownerId = "7f12cb7c-cf3a-43eb-a195-c611073c30c7";
  await page.addInitScript(
    ({ accountId }) => {
      localStorage.setItem(
        "typethock.pending-account-results.v2",
        JSON.stringify({
          version: 2,
          entries: [
            {
              ownerId: accountId,
              result: {
                clientResultId: "5bf586b8-d887-47bb-b512-97ca796451f7",
                mode: "words",
                modeValue: 10,
                punctuation: false,
                numbers: false,
                contentType: "words",
                language: "en",
                errorPolicy: "normal",
                durationMs: 10_000,
                typedCharacters: 50,
                correctAttempts: 48,
                incorrectAttempts: 2,
                correctCharacters: 45,
                incorrectCharacters: 4,
                missingCharacters: 1,
                extraAttempts: 1,
                correctedErrors: 1,
                wpm: 54,
                rawWpm: 60,
                accuracy: 96,
                consistency: 100,
                paceBuckets: [
                  { durationMs: 1_000, typedCharacters: 5, correctCharacters: 5, rawCharacters: 5, errors: 1 },
                  { durationMs: 1_000, typedCharacters: 5, correctCharacters: 10, rawCharacters: 10, errors: 1 },
                  { durationMs: 1_000, typedCharacters: 5, correctCharacters: 15, rawCharacters: 15, errors: 0 },
                  { durationMs: 1_000, typedCharacters: 5, correctCharacters: 20, rawCharacters: 20, errors: 0 },
                  { durationMs: 1_000, typedCharacters: 5, correctCharacters: 25, rawCharacters: 25, errors: 0 },
                  { durationMs: 1_000, typedCharacters: 5, correctCharacters: 30, rawCharacters: 30, errors: 0 },
                  { durationMs: 1_000, typedCharacters: 5, correctCharacters: 35, rawCharacters: 35, errors: 0 },
                  { durationMs: 1_000, typedCharacters: 5, correctCharacters: 40, rawCharacters: 40, errors: 0 },
                  { durationMs: 1_000, typedCharacters: 5, correctCharacters: 45, rawCharacters: 45, errors: 0 },
                  { durationMs: 1_000, typedCharacters: 5, correctCharacters: 45, rawCharacters: 50, errors: 0 },
                ],
                completedAt: "2026-07-26T00:00:00Z",
                completionReason: "finished",
              },
            },
          ],
        }),
      );
    },
    { accountId: ownerId },
  );
  await page.route("**/api/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (!pathname.startsWith("/api/")) {
      await route.continue();
      return;
    }
    if (pathname === "/api/auth/session") {
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          authenticated: true,
          user: {
            id: ownerId,
            username: "pending_reader",
            createdAt: "2026-07-26T00:00:00Z",
          },
          csrfToken: "csrf-pending",
        }),
      });
      return;
    }
    await route.fulfill({
      status: 503,
      contentType: "application/problem+json",
      body: JSON.stringify({
        code: "SERVICE_UNAVAILABLE",
        detail: "The service is temporarily unavailable.",
      }),
    });
  });

  await page.goto("/history");
  await expect(page.getByText("waiting to sync")).toBeVisible();
  await expect(
    page.getByText("Your saved history could not be loaded."),
  ).toBeVisible();
});

test("account result, export, logout, and deletion lifecycle", async ({ page }) => {
  test.skip(
    process.env.E2E_ACCOUNT !== "true",
    "Requires the Compose backend and PostgreSQL.",
  );
  const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
  const username = `e2e_${suffix}`;
  const password = "quiet-river-password";

  await page.goto("/account", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  const registrationResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/auth/register" &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "create account" }).click();
  expect((await registrationResponse).status()).toBe(201);
  await expect(page.getByRole("heading", { name: username })).toBeVisible();

  await page.getByRole("link", { name: "test", exact: true }).click();
  const resultResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/results" &&
      response.request().method() === "POST",
  );
  await completeTenWords(page);
  expect((await resultResponse).status()).toBe(201);
  await expect(page.getByText("Your best yet")).toBeVisible();
  await page.getByRole("link", { name: "history" }).click();
  await expect(
    page.getByRole("table", { name: "Account typing results, newest first" }),
  ).toBeVisible();

  await page.getByRole("link", { name: username }).click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "download" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(
    /^typethock-export-\d{4}-\d{2}-\d{2}\.json$/,
  );
  await page.getByRole("button", { name: "sign out" }).click();
  await expect(page.getByLabel("Username")).toHaveValue("");

  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill("not-the-password");
  await page.getByRole("button", { name: "sign in" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "sign in" }).click();
  await expect(page.getByRole("heading", { name: username })).toBeVisible();
  // A reload proves the session cookie, not just this page's memory.
  await page.reload();
  await expect(page.getByRole("heading", { name: username })).toBeVisible();

  await page.getByRole("button", { name: "delete", exact: true }).click();
  await page.getByLabel("Your password").fill(password);
  await page.getByRole("button", { name: "delete for good" }).click();
  await expect(
    page.getByRole("heading", { name: "Keep your progress on every device" }),
  ).toBeVisible();
});

test("account password can be revealed and concealed without losing its value", async ({
  page,
}) => {
  await page.route("**/api/auth/session", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        authenticated: false,
        user: null,
        csrfToken: "csrf-password-visibility",
      }),
    });
  });

  await page.goto("/account");
  const password = page.getByLabel("Password", { exact: true });
  await password.fill("quiet-river-password");
  await expect(password).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(password).toHaveValue("quiet-river-password");
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(password).toHaveAttribute("type", "password");
  await expect(password).toHaveValue("quiet-river-password");
});

test("keeps word settings after a visit to code and quotes", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "options", exact: true }).click();
  await page.getByRole("button", { name: "Spanish", exact: true }).click();
  await page.getByRole("button", { name: "punctuation" }).click();
  await page.keyboard.press("Escape");
  const type = page.getByRole("group", { name: "Test type" });
  await type.getByRole("button", { name: "code" }).click();
  await type.getByRole("button", { name: "quote" }).click();
  await page.reload();
  await expect(type.getByRole("button", { name: "quote" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await type.getByRole("button", { name: "time" }).click();
  await expect(
    page.getByRole("button", { name: /^options Spanish, punctuation/u }),
  ).toBeVisible();
  await expect(page.locator(".prompt-window")).toHaveAttribute("lang", "es");
});

test("lets keyboard users leave every page by Tab alone", async ({
  page,
  browserName,
}) => {
  test.skip(browserName === "webkit", "Safari skips links by default.");
  const tabUntilOutside = async (limit: number) => {
    const seen: string[] = [];
    for (let index = 0; index < limit; index += 1) {
      await page.keyboard.press("Tab");
      const where = await page.evaluate(() => {
        const element = document.activeElement;
        // Leaving for the browser's own toolbar also counts as leaving.
        return element === null ||
          element === document.body ||
          !document.hasFocus()
          ? "outside"
          : element.className + element.textContent.slice(0, 30);
      });
      if (where === "outside" || seen.includes(where)) return where;
      seen.push(where);
    }
    return "stuck";
  };
  await page.goto("/first-steps");
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to normal tests" }),
  ).toBeFocused();
  await page.goto("/");
  await expect(page.getByRole("textbox", { name: "Typing input" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Restart test" })).toBeFocused();
  // Headless Firefox has no toolbar to move on to after the last control.
  if (browserName === "firefox") return;
  // Browsers either leave the page or wrap round to its header; both are fine.
  const left = await tabUntilOutside(12);
  if (left !== "outside") {
    // Firefox's test browser skips links, so look for the header's button.
    const theme = page.getByRole("button", { name: "Use dark theme" });
    for (let index = 0; index < 20; index += 1) {
      if (await theme.evaluate((element) => element === document.activeElement)) break;
      await page.keyboard.press("Tab");
    }
    await expect(theme).toBeFocused();
  }
});

test("never makes a guest wait for a sleeping account server", async ({
  page,
}) => {
  // The request simply hangs, the way a cold start does.
  await page.route("**/api/**", (route) =>
    new URL(route.request().url()).pathname.startsWith("/api/")
      ? undefined
      : route.continue(),
  );
  await page.goto("/");
  await completeTenWords(page, 40);
  await expect(page.getByText("Your first score")).toBeVisible();
  await page.getByRole("link", { name: "history" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
});

test("keeps results for someone signed in while the server sleeps", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "typethock.account.v1",
      JSON.stringify({
        id: "7f12cb7c-cf3a-43eb-a195-c611073c30c7",
        username: "patient_reader",
        createdAt: "2026-07-26T00:00:00Z",
      }),
    );
  });
  await page.route("**/api/**", (route) =>
    new URL(route.request().url()).pathname.startsWith("/api/")
      ? route.abort("connectionrefused")
      : route.continue(),
  );
  await page.goto("/");
  await expect(page.getByRole("link", { name: "patient_reader" })).toBeVisible();
  await completeTenWords(page, 40);
  await expect(page.getByText("Saved on this device.")).toBeVisible();
  expect(
    await page.evaluate(() =>
      localStorage.getItem("typethock.pending-account-results.v2"),
    ),
  ).toContain("7f12cb7c-cf3a-43eb-a195-c611073c30c7");
});
