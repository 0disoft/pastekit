import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test.describe("automatic language on arrival", () => {
  test.use({ locale: "es-MX" });

  test(
    "uses the browser locale until a visitor chooses a language",
    { tag: "@pages-smoke" },
    async ({ page }) => {
      await page.goto("../");
      const menu = page.locator("main.ready header select");
      await expect(menu).toHaveValue("es");
      await expect(page.locator("html")).toHaveAttribute("lang", "es");
      await expect(page.locator("main > h1")).toHaveText("Copia Markdown y código con formato");
      expect(await page.evaluate(() => localStorage.getItem("pastekit.locale"))).toBeNull();
      await menu.selectOption("fr");
      await expect(page.locator("html")).toHaveAttribute("lang", "fr");
      await page.reload();
      await expect(menu).toHaveValue("fr");
      await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    },
  );

  test(
    "falls back to navigator.language when the preference list is empty",
    { tag: "@pages-smoke" },
    async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "languages", { value: [] });
      });
      await page.goto("../");
      await expect(page.locator("main.ready header select")).toHaveValue("es");
      await expect(page.locator("html")).toHaveAttribute("lang", "es");
    },
  );
});

test(
  "switches language without losing source and opens the old editor",
  { tag: "@pages-smoke" },
  async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    await page.goto("../");
    await page.locator("html[lang=en] textarea").fill("**Hello**");
    await expect(page.locator("article strong")).toHaveText("Hello");
    await page.getByLabel("Language", { exact: true }).selectOption("ko");
    await expect(page.getByLabel("원문", { exact: true })).toHaveValue("**Hello**");
    await expect(page.getByRole("button", { name: "서식 복사" })).toBeEnabled();
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "ko");
    await expect(page.getByText("이전 초안 열기")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
    await page.getByText("이전 초안 열기").click();
    await expect(page.locator(".editor-surface:not([inert]) .article-editor")).toBeVisible({
      timeout: 15000,
    });
  },
);

test(
  "copies rich HTML with plain fallback, raw HTML and unformatted code",
  { tag: "@pages-smoke" },
  async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "Native clipboard permission support");
    await context.grantPermissions(["clipboard-write", "clipboard-read"]);
    await page.goto("../");
    await page.locator("html[lang=en] textarea").fill("**Hello**");
    await page.getByText("Copy rich text", { exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Copied");
    const read = () => page.evaluate(() => navigator.clipboard.readText());
    await expect.poll(read).toBe("Hello");
    expect(
      await page.evaluate(async () =>
        (await (await navigator.clipboard.read())[0].getType("text/html")).text(),
      ),
    ).toContain("<strong>Hello</strong>");
    await page.getByText("Copy HTML", { exact: true }).click();
    await expect.poll(read).toContain("<strong>Hello</strong>");
    const markdown = "[문서](https://example.org)\n\n|A|B|C|\n|---|---|---|\n|1|2||";
    await page.locator("textarea").fill(markdown);
    await expect(page.locator("article td")).toHaveCount(3);
    await page.getByText("Copy text", { exact: true }).click();
    await expect.poll(read).toBe("문서 (https://example.org)\n\nA\tB\tC\n1\t2\t");
    await page.getByRole("button", { name: "Code", exact: true }).click();
    const code = "  const x = 1;\n";
    await page.locator("textarea").fill(code);
    await expect(page.locator("article pre.shiki")).toHaveText(code);
    await page.getByRole("button", { name: "More tools" }).click();
    await expect(page.getByRole("group", { name: "Code settings" })).toBeVisible();
    await page.getByLabel("Line numbers").check();
    await page.getByLabel("Filename", { exact: true }).fill("demo.js");
    await expect(page.locator("article")).toContainText("demo.js");
    await expect(page.locator("article pre [aria-hidden=true]")).toHaveCount(1);
    await page.getByText("Copy text", { exact: true }).click();
    await expect.poll(read).toBe(code);
  },
);

test(
  "keeps input and code settings across locale and mode changes",
  { tag: "@pages-smoke" },
  async ({ page }) => {
    await page.goto("../");
    const source = "**hello**";
    await page.locator("html[lang=en] textarea").fill(source);
    await expect(page.locator("article strong")).toHaveText("hello");
    await page.getByRole("button", { name: "Code", exact: true }).click();
    await page.getByLabel("Code language").selectOption("python");
    await expect(page.locator("article pre.shiki")).toHaveText(source);
    await page.getByLabel("Language", { exact: true }).selectOption("ko");
    await expect(page.getByLabel("코드 언어")).toHaveValue("python");
    await page.getByRole("button", { name: "Markdown", exact: true }).click();
    await expect(page.locator("article strong")).toHaveText("hello");
    await expect(page.getByLabel("원문", { exact: true })).toHaveValue(source);
    await page.getByLabel("원문", { exact: true }).fill("");
    await expect(page.getByRole("button", { name: "서식 복사" })).toBeDisabled();
  },
);

test(
  "renders one profile for preview, HTML inspection and download with localized notes",
  { tag: "@pages-smoke" },
  async ({ page }) => {
    await page.goto("../");
    const input = "![a](x) ![b](y)\n\n~~~unknown\n<b>\n~~~\n\nA|B\n---|---\n1|2";
    await page.locator("html[lang=en] textarea").fill(input);
    const info = page.getByRole("complementary");
    await expect(info).toContainText("2 images");
    await expect(info).toContainText("1 code block");
    await page.getByLabel("Paste destination").selectOption("email");
    await expect(page.locator("article table")).toHaveAttribute("cellpadding", "6");
    await page.getByRole("button", { name: "View HTML source" }).click();
    const dialog = page.getByRole("dialog");
    const raw = await dialog.getByRole("textbox").inputValue();
    expect(raw).toContain('cellpadding="6"');
    expect(raw).toContain("&lt;b&gt;");
    const save = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Save HTML" }).click();
    const download = await save;
    expect(download.suggestedFilename()).toBe("pastekit.html");
    expect(await readFile(await download.path(), "utf8")).toContain("<body>" + raw + "</body>");
    await page.keyboard.press("Escape");
    await page.getByLabel("Paste destination").selectOption("document");
    await expect(page.locator("article pre")).toHaveCSS("border-left-style", "solid");
    await page.getByLabel("Language", { exact: true }).selectOption("ko");
    await expect(info).toContainText("이미지 2개");
    await expect(page.getByLabel("붙여넣을 곳")).toHaveValue("document");
    await expect(page.getByLabel("원문", { exact: true })).toHaveValue(input);
    await page.getByLabel("원문", { exact: true }).fill("clean");
    await expect(info).toHaveCount(0);
  },
);

for (const kind of ["rich text", "text", "HTML"]) {
  test("recovers denied " + kind + " copy on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
      document.execCommand = () => false;
    });
    await page.goto("../");
    await page.locator("html[lang=en] textarea").fill("**Hello**");
    await page.getByRole("button", { name: "Copy " + kind, exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("alert")).toBeVisible();
    await dialog.getByRole("button", { name: "Select all", exact: true }).click();
    if (kind === "rich text") {
      expect(await page.evaluate(() => window.getSelection()?.toString().trim())).toBe("Hello");
    } else {
      const selected = await dialog
        .locator("textarea")
        .evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd));
      expect(selected).toContain(kind === "HTML" ? "<strong>Hello</strong>" : "Hello");
    }
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await dialog.getByText("Retry copy").click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    await page.evaluate(() => {
      document.execCommand = () => true;
    });
    await dialog.getByText("Retry copy").click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("status")).toHaveText("Copied");
    await expect(page.getByLabel("Source", { exact: true })).toHaveValue("**Hello**");
  });
}

test(
  "searches languages, remembers recent choices and formats code on mobile",
  { tag: "@pages-smoke" },
  async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("../");
    const code = page.getByRole("button", { name: "Code", exact: true });
    const find = page.getByRole("button", { name: "Search languages" });
    const language = page.getByLabel("Code language", { exact: true });
    await code.click();
    await find.click();
    const search = page.getByRole("searchbox");
    await search.fill("py");
    await search.press("Enter");
    await expect(language).toHaveValue("python");
    await page.reload();
    await code.click();
    await find.click();
    await expect(page.locator("dialog .recent")).toContainText("Python");
    await page.keyboard.press("Escape");
    await language.selectOption("auto");
    await page.getByRole("button", { name: "More tools", exact: true }).click();
    await expect(page.getByRole("group", { name: "Code settings" })).toBeVisible();
    await page.getByLabel("Filename", { exact: true }).fill("test.py");
    await page.getByLabel("Highlight lines").fill("2");
    await page.getByLabel("Line numbers").check();
    await page.getByLabel("Code theme").selectOption("github-dark");
    await page.getByLabel("Source", { exact: true }).fill("if True:\n  print(1)\n");
    const result = page.locator("article");
    await expect(result).toContainText("test.py");
    await expect(result.locator("pre.github-dark [aria-hidden=true]")).toHaveCount(2);
    await expect(result.locator(".line").nth(1)).toHaveCSS("background-color", "rgb(62, 53, 34)");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
    await page.getByLabel("Show filenames").uncheck();
    await page.getByLabel("Code theme").selectOption("mono");
    await expect(result.locator("pre.shiki")).toHaveCount(0);
    await expect(result).not.toContainText("test.py");
    await expect(result.locator("pre [aria-hidden=true]")).toHaveCount(2);
  },
);

test("holds the last preview and disables stale copies during a delayed import", async ({
  page,
}) => {
  await page.goto("../");
  const input = page.locator("html[lang=en] textarea");
  await input.fill("previous");
  const preview = page.locator("article");
  await expect(preview).toContainText("previous");
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  let loaded!: () => void;
  const started = new Promise<void>((r) => (loaded = r));
  await page.route("**/_app/immutable/chunks/*.js", async (route) => {
    loaded();
    await gate;
    await route.continue();
  });
  try {
    await input.fill("~~~js\nconst obsolete = true;\n~~~");
    await started;
    await expect(preview).toContainText("previous");
    await expect(page.locator("footer button:disabled")).toHaveCount(3);
    await expect(page.getByRole("button", { name: "View HTML source" })).toBeDisabled();
    await input.fill("newest");
    await expect(preview).toHaveText("newest");
  } finally {
    release();
  }
  await page.waitForLoadState("networkidle");
  await expect(preview).toHaveText("newest");
  await expect(page.getByRole("button", { name: "Copy text", exact: true })).toBeEnabled();
});

test("renders fence metadata and reports large code without truncating it", async ({ page }) => {
  await page.goto("../");
  const input = page.locator("html[lang=en] textarea");
  await input.fill('~~~js filename="abc.js" {2}\nfirst\nsecond\n~~~');
  await expect(page.locator("article")).toContainText("abc.js");
  await expect(page.locator("article .line").nth(1)).toHaveCSS(
    "background-color",
    "rgb(255, 241, 184)",
  );
  const code = "a".repeat(4097) + "<end>";
  await input.fill("~~~js\n" + code + "\n~~~");
  await expect(page.getByRole("complementary")).toContainText("simplified");
  await expect(page.locator("article pre")).toHaveText(code);
});

test(
  "imports local files, confirms replacement and restores only when enabled",
  { tag: "@pages-smoke" },
  async ({ page }) => {
    await page.goto("../");
    const editor = page.locator("html[lang=en] textarea");
    await editor.fill("private");
    await page.reload();
    await expect(editor).toHaveValue("");
    await editor.fill("original");
    const picker = page.locator("input[type=file]");
    const file = { name: "main.py", mimeType: "text/plain", buffer: Buffer.from("print(42)") };
    await picker.setInputFiles({ ...file, name: "bad.exe" });
    await expect(page.getByRole("alert")).toContainText("Cannot open");
    page.once("dialog", (d) => d.dismiss());
    await picker.setInputFiles(file);
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(editor).toHaveValue("original");
    page.once("dialog", (d) => d.accept());
    await picker.setInputFiles(file);
    await expect(page.getByLabel("Code language")).toHaveValue("python");
    await expect(editor).toHaveValue("print(42)");
    await page.getByText("Undo", { exact: true }).click();
    await expect(editor).toHaveValue("original");
    await page.getByLabel("Clear input").click();
    await expect(editor).toHaveValue("");
    await page.getByText("Undo", { exact: true }).click();
    await expect(editor).toHaveValue("original");
    await page.getByLabel("Restore input in this tab").check();
    await editor.fill("**changed**");
    await page.reload();
    await expect(editor).toHaveValue("**changed**");
    await page.getByLabel("Restore input in this tab").uncheck();
    await page.reload();
    await expect(editor).toHaveValue("");
    await editor.evaluate((el) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File(["## title"], "notes.md"));
      el.dispatchEvent(new DragEvent("drop", { dataTransfer, bubbles: true, cancelable: true }));
    });
    await expect(page.locator("article h2")).toHaveText("title");
  },
);

test("a pending file cannot replace a newer edit or its tab recovery data", async ({ page }) => {
  await page.goto("../");
  const editor = page.locator("html[lang=en] main.ready textarea").first();
  await page.getByLabel("Restore input in this tab").check();
  await page.evaluate(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      document.documentElement.dataset.read = "pending";
      await new Promise<void>((resolve) =>
        window.addEventListener("finish-read", () => resolve(), { once: true }),
      );
      const bytes = await read.call(this);
      document.documentElement.dataset.read = "done";
      return bytes;
    };
  });
  await page.locator("input[type=file]").setInputFiles({
    name: "old.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("old"),
  });
  await expect(page.locator("html")).toHaveAttribute("data-read", "pending");
  await editor.fill("new");
  page.on("dialog", (dialog) => dialog.accept());
  await page.evaluate(() => window.dispatchEvent(new Event("finish-read")));
  await expect(page.locator("html")).toHaveAttribute("data-read", "done");
  await expect(editor).toHaveValue("new");
  await page.reload();
  await expect(editor).toHaveValue("new");
});

test("copies individual tables, saves text and ignores IME shortcuts", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("../");
  const editor = page.locator("html[lang=en] textarea");
  await editor.fill("**Title**\n\nA|B\n---|---\n1|2\n\nX|Y\n---|---\n=1+2|");
  await page.getByRole("button", { name: "More tools", exact: true }).click();
  await page.getByRole("combobox", { name: "Copy table" }).selectOption({ index: 1 });
  const more = page.getByRole("button", { name: "More tools" });
  await more.click();
  await more.click();
  await expect(page.getByRole("combobox", { name: "Copy table" })).toHaveValue("1");
  await page.getByRole("button", { name: "Copy table" }).click();
  const read = () => page.evaluate(() => navigator.clipboard.readText());
  await expect.poll(read).toBe("X\tY\n'=1+2\t");
  await editor.dispatchEvent("keydown", { ctrlKey: true, key: "Enter", isComposing: true });
  await expect(await read()).toBe("X\tY\n'=1+2\t");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save text" }).click();
  const text = await readFile(await (await download).path(), "utf8");
  expect(text).toBe("Title\n\nA\tB\n1\t2\n\nX\tY\n=1+2\t");
  await editor.press("Control+Shift+Enter");
  await expect.poll(read).toBe(text);
});

test("switches Japanese and Simplified Chinese without losing input", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("../");
  await page.locator("html[lang=en] textarea").fill("# Hello");
  await page.getByLabel("Language", { exact: true }).selectOption("ja");
  await expect(page.getByText("ファイルを開く", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByLabel("言語", { exact: true }).selectOption("zh-Hans");
  await expect(page.getByLabel("原文", { exact: true })).toHaveValue("# Hello");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-Hans");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("keeps the preview usable when tab storage is full", async ({ page }) => {
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (this === sessionStorage) throw new DOMException("Quota exceeded", "QuotaExceededError");
      set.call(this, key, value);
    };
  });
  await page.goto("../");
  await page.locator("html[lang=en] textarea").fill("**local**");
  await page.getByLabel("Restore input in this tab").check();
  await expect(page.getByRole("alert")).toContainText("Unable to update");
  await expect(page.locator("article strong")).toHaveText("local");
  await page.getByLabel("Restore input in this tab").uncheck();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test(
  "compares inert clipboard content, reports lost structure and handles plain text",
  { tag: "@pages-smoke" },
  async ({ page }) => {
    let external = false;
    await page.route("https://example.org/**", (route) => {
      external = true;
      return route.abort();
    });
    await page.goto("../");
    const source = "[Docs](https://example.org/)\n\nA|B\n---|---\nx|y\n\n~~~js\n  let x=1;\n~~~";
    await page.locator("html[lang=en] textarea").fill(source);
    await expect(page.locator("article .shiki")).toHaveCount(1);
    const html = await page.locator("article").innerHTML();
    await page.getByText("Check pasted result", { exact: true }).click();
    const field = page.getByLabel("Paste the result here");
    const paste = (rich: string, text = "") =>
      field.evaluate(
        (el, { rich, text }) => {
          const event = new Event("paste", { bubbles: true, cancelable: true });
          Object.defineProperty(event, "clipboardData", {
            value: { getData: (kind: string) => (kind === "text/html" ? rich : text) },
          });
          el.dispatchEvent(event);
        },
        { rich, text },
      );
    await paste(html);
    const rows = page.getByRole("dialog").locator("li");
    await expect(rows).toHaveCount(6);
    await expect(rows.filter({ hasText: "Differs" })).toHaveCount(0);
    await paste(
      '<p>Docs</p><table><tr><td>A</td><td>B</td></tr><tr><td>x</td><td>y</td></tr></table><pre>let x=1;</pre><img src="https://example.org/check">',
    );
    await expect(rows.filter({ hasText: "Body text" })).toContainText("Matches");
    await expect(rows.filter({ hasText: "Tables and cells" })).toContainText("Matches");
    await expect(rows.filter({ hasText: "Differs" })).toHaveCount(4);
    await paste("", "Docs A B x y let x=1;");
    await expect(rows).toHaveCount(1);
    await expect(page.getByText(/Only plain text/)).toBeVisible();
    await paste("<p></p>".repeat(20001));
    await expect(page.getByRole("alert")).toContainText("Cannot compare");
    expect(external).toBe(false);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByLabel("Source", { exact: true })).toHaveValue(source);
  },
);

test("checks rich content from a real clipboard and copies it again", async ({
  page,
  browserName,
  context,
}) => {
  test.skip(browserName !== "chromium", "Requires native clipboard permissions");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("../");
  await page
    .locator("html[lang=en] textarea")
    .fill(
      "# Title\n\n**Text** [Docs](https://example.org/)\n\nA|B\n---|---\nx|y\n\n~~~js\n  let x=1;\n~~~",
    );
  await page.getByRole("button", { name: "Copy rich text", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Copied");
  await page.getByText("Check pasted result", { exact: true }).click();
  await page.getByLabel("Paste the result here").press("Control+v");
  const rows = page.getByRole("dialog").locator("li");
  await expect(rows).toHaveCount(8);
  await expect(rows.filter({ hasText: "Differs" })).toHaveCount(0);
  await page.getByRole("button", { name: "Copy rich text again" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveText("Copied");
});

test(
  "keeps unresolved links inert, restores the base and exports resolved URLs",
  { tag: "@pages-smoke" },
  async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("../");
    const input = page.locator("html[lang=en] textarea");
    const source = "[Guide](../guide) [Root](/home) [Section](#intro)\n\n# Intro";
    await input.fill(source);
    await expect(page.locator("article a")).toHaveCount(1);
    await expect(page.locator("article")).toContainText("Guide (../guide)");
    const field = page.getByLabel("Document base URL");
    await field.fill("file:///tmp/");
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await field.fill("https://example.org/docs/api/");
    await expect(page.locator("article a").first()).toHaveAttribute(
      "href",
      "https://example.org/docs/guide",
    );
    await expect(page.locator("article a").last()).toHaveAttribute("href", "#intro");
    await expect(input).toHaveValue(source);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
    await page.getByLabel("Restore input in this tab").check();
    await page.reload();
    await expect(field).toHaveValue("https://example.org/docs/api/");
    await expect(page.locator("article a")).toHaveCount(3);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "More tools", exact: true }).click();
    await page.getByRole("button", { name: "Save HTML", exact: true }).click();
    expect(await readFile(await (await download).path(), "utf8")).toContain(
      'href="https://example.org/docs/guide"',
    );
    await page.getByLabel("Clear input").click();
    await expect(field).toHaveCount(0);
    await page.getByText("Undo", { exact: true }).click();
    await expect(field).toHaveValue("https://example.org/docs/api/");
  },
);

test("blocks all converted outputs and recovers the exact source on denied copy", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
    document.execCommand = () => false;
  });
  await page.goto("../");
  const input = page.locator("html[lang=en] textarea");
  await input.fill("# Old");
  await expect(page.locator("article h1")).toHaveText("Old");
  const source = "[unused]: https://example.org/private\n\n" + "x".repeat(1048576);
  page.once("dialog", (d) => d.accept());
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "large.md", mimeType: "text/markdown", buffer: Buffer.from(source) });
  await expect(page.getByRole("alert")).toContainText("1 MiB");
  await expect(page.locator("footer button:disabled")).toHaveCount(3);
  await expect(page.getByLabel("View HTML source")).toBeDisabled();
  await expect(page.getByText("Check pasted result", { exact: true })).toHaveCount(0);
  await expect(page.locator("article")).not.toContainText("private");
  await expect(page.getByText("Save HTML", { exact: true })).toHaveCount(0);
  await input.press("Control+Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save source" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("source.md");
  expect(await readFile(await file.path(), "utf8")).toBe(source);
  await page.getByRole("button", { name: "Copy source" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  expect(await dialog.locator("textarea").inputValue()).toBe(source);
  await dialog.getByLabel("Close").click();
  await expect(dialog).toHaveCount(0);
  await page.getByLabel("Source", { exact: true }).fill("**Ready**");
  await expect(page.locator("article strong")).toHaveText("Ready");
  await expect(page.getByText("Copy source", { exact: true })).toHaveCount(0);
});

async function pasteResult(page: import("@playwright/test").Page, html: string, text = "") {
  await page.getByLabel("Paste the result here").evaluate(
    (el, data) => {
      const event = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "clipboardData", {
        value: { getData: (type: string) => (type === "text/html" ? data.html : data.text) },
      });
      el.dispatchEvent(event);
    },
    { html, text },
  );
}

test("repairs only the selected part from the earlier copy", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Native clipboard permissions");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("../");
  const editor = page.locator("html[lang=en] main textarea").first();
  await editor.fill("[Docs](https://example.org/)\n\nA|B\n---|---\nx|y\n\n~~~js\n  let x=1;\n~~~");
  await expect(page.locator("article .shiki")).toHaveCount(1);
  await page.getByText("Copy rich text", { exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Copied");
  await editor.fill("New draft");
  await expect(page.locator("article")).toHaveText("New draft");
  await page.getByText("Check pasted result", { exact: true }).click();
  const dialog = page.locator("dialog");
  await expect(dialog.getByText(/preview changed/)).toBeVisible();
  await pasteResult(
    page,
    "<p>Docs</p><table><tr><td>A</td><td>B</td></tr><tr><td>x</td><td>y</td></tr></table><pre>let x=1;</pre>",
  );
  const read = () => page.evaluate(() => navigator.clipboard.readText());
  const html = () =>
    page.evaluate(async () => {
      const [item] = await navigator.clipboard.read();
      return item?.types.includes("text/html") ? (await item.getType("text/html")).text() : "";
    });
  await dialog.getByText(/Line 3–5/).click();
  await expect(dialog.locator("details[open] pre")).toHaveText("A|B\n---|---\nx|y");
  await dialog.getByText("Copy label and URL").click();
  await expect.poll(read).toBe("Docs (https://example.org/)");
  await expect(dialog.getByText("Copy with email borders")).toBeVisible();
  await expect(dialog.getByText("Copy table as TSV")).toBeHidden();
  await dialog.getByText("Other repair options").click();
  await dialog.getByText("Copy table as TSV").click();
  await expect.poll(read).toBe("A\tB\nx\ty");
  await dialog.getByText("Copy with email borders").click();
  await expect(dialog.getByText("Copy with email borders")).toBeEnabled();
  await expect.poll(html).toContain('border="1"');
  await dialog.getByText("Copy with indentation").click();
  await expect(dialog.getByText("Copy with indentation")).toBeEnabled();
  await expect.poll(html).toMatch(/(&nbsp;|\u00a0){2}let/);
  await dialog.getByText("Copy monochrome code").click();
  await expect(dialog.getByText("Copy monochrome code")).toBeEnabled();
  await expect.poll(read).toContain("  let x=1;");
  await dialog.locator("select").selectOption({ index: 1 });
  await expect(dialog.locator("li")).toHaveCount(0);
  await pasteResult(page, "<p>New draft</p>");
  await expect(dialog.locator("li")).toContainText("Matches");
  await dialog.locator("select").selectOption({ index: 0 });
  await pasteResult(page, "", "Docs");
  await dialog.getByText("Copy rich text again").click();
  await expect.poll(read).toContain("Docs");
  await expect(editor).toHaveValue("New draft");
});

test("keeps ambiguous tables unassigned and offers manual recovery for relative links", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
    document.execCommand = () => false;
  });
  await page.goto("../");
  const table = "A|B\n---|---\nx|y";
  await page
    .locator("html[lang=en] textarea")
    .fill("[Docs](../guide)\n\n" + table + "\n\n" + table);
  await expect(page.locator("article table")).toHaveCount(2);
  const html = await page
    .locator("article table")
    .first()
    .evaluate((el) => el.outerHTML);
  await page.getByText("Check pasted result", { exact: true }).click();
  await pasteResult(page, html);
  await expect(page.getByText(/location uncertain/)).toBeVisible();
  await expect(page.locator("dialog .uncertain")).toContainText("Tables and cells");
  await expect(page.getByText("Copy table as TSV")).toHaveCount(0);
  await page.locator("dialog input[type=url]").fill("https://user:pass@example.org/");
  await expect(page.getByText("Copy resolved link")).toHaveCount(0);
  await page.locator("dialog input[type=url]").fill("https://example.org/docs/");
  await page.getByText("Copy resolved link").click();
  await expect(page.locator("dialog dialog a")).toHaveAttribute(
    "href",
    "https://example.org/guide",
  );
  await expect(page.locator("article a")).toHaveCount(0);
});

test("checks plain copies exactly and forgets copy history on reload", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async () => {} },
    });
  });
  await page.goto("../");
  const input = page.locator("html[lang=en] main textarea").first();
  await input.fill("a b");
  await page.getByText("Copy text", { exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Copied");
  await page.getByText("Check pasted result", { exact: true }).click();
  await pasteResult(page, "<p>a b</p>", "a\tb");
  await expect(page.locator("dialog li")).toContainText("Differs");
  await expect(page.getByText(/Formatting cannot be checked/)).toBeVisible();
  await page.reload();
  await input.fill("new");
  await page.getByText("Check pasted result", { exact: true }).click();
  await expect(page.getByLabel("Paste the result here")).toBeVisible();
  await expect(page.locator("dialog select")).toHaveCount(0);
});

test("reviews current warnings and jumps to the exact source on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("../");
  const editor = page.locator("html[lang=en] main textarea").first();
  const source = "## 첫째\n\n[missing](../guide)\n\n- one\n- two";
  await editor.fill(source);
  await page.getByText("Review before copying", { exact: true }).click();
  await page.getByText("Copy selected blocks", { exact: true }).click();
  const review = page.getByRole("dialog");
  await expect(review.getByRole("checkbox")).toHaveCount(3);
  await expect(review.getByRole("button", { name: "Copy HTML" })).toBeDisabled();
  expect(await review.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await review.getByText("Go to source").click();
  await expect(editor).toBeFocused();
  expect(
    await editor.evaluate((el: HTMLTextAreaElement) =>
      el.value.slice(el.selectionStart, el.selectionEnd),
    ),
  ).toBe("[missing](../guide)");
  await expect(editor).toHaveValue(source);
});

test("copies selected blocks in source order and preserves references on denied writes", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
    document.execCommand = () => false;
  });
  await page.goto("../");
  await page
    .locator("html[lang=en] textarea")
    .fill("# Head\n\nskip me\n\n- [Docs][ref]\n- other\n\n[ref]: https://example.org/guide");
  await page.getByText("Review before copying", { exact: true }).click();
  await page.getByText("Copy selected blocks", { exact: true }).click();
  const review = page.locator("main > dialog");
  const blocks = review.getByRole("checkbox");
  await blocks.nth(2).check();
  await blocks.first().check();
  await review.getByText("Copy rich text (2)").click();
  const manual = review.locator("dialog");
  await expect(manual.locator("a")).toHaveAttribute("href", "https://example.org/guide");
  await expect(manual.locator("h1")).toHaveText("Head");
  await expect(manual.locator("li")).toHaveCount(2);
  await expect(manual).not.toContainText("skip me");
  await manual.getByLabel("Close").click();
  await review.getByText("Copy text", { exact: true }).click();
  await expect(manual.locator("textarea")).toHaveValue(
    "Head\n\n- Docs (https://example.org/guide)\n- other",
  );
  await manual.getByLabel("Close").click();
  await review.getByText("Copy HTML", { exact: true }).click();
  await expect(manual.locator("textarea")).toHaveValue(/<h1>Head<\/h1>[\s\S]*<ul>/);
});

test("keeps the current editor when a language chunk fails", async ({ page }) => {
  await page.goto("../");
  const input = page.locator("html[lang=en] main.ready textarea");
  await input.fill("**Keep me**");
  await expect(page.locator("article strong")).toHaveText("Keep me");
  const language = page.getByLabel("Language", { exact: true });
  await page.route("**/_app/immutable/chunks/*.js", (route) => route.abort());
  await language.selectOption("ja");
  await expect(language).toHaveValue("en");
  await expect(input).toHaveValue("**Keep me**");
  await page.unroute("**/_app/immutable/chunks/*.js");
  await language.selectOption("ko");
  await expect(page.getByLabel("원문", { exact: true })).toHaveValue("**Keep me**");
});

test("does not show a stale recovery dialog after an edit", async ({ page }) => {
  await page.addInitScript(() => {
    document.execCommand = () => false;
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: () =>
          new Promise((_, reject) =>
            window.addEventListener("deny-write", () => reject(Error("Denied")), { once: true }),
          ),
      },
    });
  });
  await page.goto("../");
  const input = page.locator("html[lang=en] main.ready textarea");
  await input.fill("before");
  await page.getByText("Copy text", { exact: true }).click();
  await input.fill("after");
  await expect(page.locator("article")).toHaveText("after");
  await page.evaluate(() => window.dispatchEvent(new Event("deny-write")));
  await expect(page.getByText("Copy text", { exact: true })).toBeEnabled();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test(
  "reviews missing anchors, limits rewrites to links and adds only the chosen target",
  { tag: "@pages-smoke" },
  async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("../");
    const source =
      "[**Go**](#intro) · literal (#intro) · [Site](https://example.org/)\n\n# Intro\n\nPrivate paragraph";
    await page.locator("html[lang=en] textarea").fill(source);
    await page.getByText("Review before copying", { exact: true }).click();
    await page.getByText("Copy selected blocks", { exact: true }).click();
    const d = page.getByRole("dialog");
    await d.getByRole("checkbox").first().check();
    await expect(d.getByText(/Links to excluded headings/)).toBeVisible();
    await d.getByText("Preview selection").click();
    const preview = d.locator(".preview");
    await expect(preview.locator('a[href="#intro"]')).toHaveCount(1);
    const policy = d.getByLabel("Links outside selection");
    await policy.selectOption("label");
    await expect(preview.locator("a")).toHaveCount(1);
    await expect(preview.locator("strong")).toHaveText("Go");
    await d.getByLabel("Preview format").selectOption("text");
    await expect(d.locator("details[open] pre")).toHaveText(
      "Go · literal (#intro) · Site (https://example.org/)",
    );
    await policy.selectOption("absolute");
    const url = d.getByLabel("Document base URL");
    await url.fill("https://user:pass@example.org/");
    await expect(d.getByText("Copy rich text (1)")).toBeDisabled();
    await url.fill("https://example.org/docs?a=1&b=2");
    await d.getByLabel("Preview format").selectOption("rich");
    await expect(preview.locator("a").first()).toHaveAttribute(
      "href",
      "https://example.org/docs?a=1&b=2#intro",
    );
    await d.getByText("Include target block").click();
    await expect(policy).toHaveCount(0);
    await expect(preview.locator("h1#intro")).toHaveText("Intro");
    await expect(preview.locator("a").first()).toHaveAttribute("href", "#intro");
    await expect(preview).not.toContainText("Private paragraph");
    expect(await d.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await d.getByLabel("Close").click();
    await expect(page.locator("main textarea")).toHaveValue(source);
  },
);

test("selects sections, filtered ranges and spreadsheet-safe tables", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    document.execCommand = () => false;
  });
  await page.goto("../");
  const content = [
    "# One",
    "Body",
    "## Sub",
    "~~~txt\nx\n~~~",
    "# Two",
    "A|B\n---|---\n=1+2|",
    "C|D\n---|---\n-3|@name",
  ];
  await page.locator("html[lang=en] textarea").fill(content.join("\n\n"));
  await page.getByText("Review before copying", { exact: true }).click();
  await page.getByText("Copy selected blocks", { exact: true }).click();
  const d = page.locator("main > dialog");
  const boxes = d.getByRole("checkbox");
  await d.getByText("Select section").first().click();
  await expect(d.getByText("Copy rich text (4)")).toBeEnabled();
  await d.getByText("Clear selection").click();
  await boxes.first().click();
  await boxes.nth(2).click({ modifiers: ["Shift"] });
  await expect(d.locator("input:checked")).toHaveCount(3);
  const search = d.getByRole("searchbox");
  await search.fill("body");
  await expect(boxes).toHaveCount(1);
  await expect(d.getByText(/Hidden by filter: 2/)).toBeVisible();
  await d.getByText("Clear selection").click();
  await search.fill("");
  await d.getByLabel("Block type").selectOption("code");
  await expect(boxes).toHaveCount(1);
  await d.getByLabel("Block type").selectOption("table");
  await expect(boxes).toHaveCount(2);
  await d.getByText("Select range").click();
  await boxes.first().click();
  await boxes.last().click();
  await d.getByText("Preview selection").click();
  await d.getByLabel("Preview format").selectOption("tsv");
  const expected = "A\tB\n'=1+2\t\n\nC\tD\n-3\t'@name";
  expect(await d.locator("details[open] pre").textContent()).toBe(expected);
  await d.getByText("Copy table as TSV").click();
  await expect(d.locator("dialog textarea")).toHaveValue(expected);
});

test(
  "locates a repeated table using surrounding headings and shows safe differences",
  { tag: "@pages-smoke" },
  async ({ page }) => {
    await page.goto("../");
    const table = "A|B\n---|---\nx|y\nu|v";
    await page
      .locator("html[lang=en] textarea")
      .fill(
        "# First\n\n" +
          table +
          "\n\n# Second\n\n" +
          table +
          "\n\n~~~text\n  example\n~~~\n\n[Docs](https://example.org/)",
      );
    await expect(page.locator("article table")).toHaveCount(2);
    const html = await page.locator("article").evaluate((article) => {
      const copy = article.cloneNode(true) as HTMLElement;
      copy.querySelectorAll("table")[1].querySelectorAll("tr")[1].remove();
      copy.querySelector("pre")!.textContent = "example";
      copy.querySelector("a")!.setAttribute("href", "https://other.example/");
      return copy.innerHTML;
    });
    await page.getByText("Check pasted result", { exact: true }).click();
    await pasteResult(page, html);
    const dialog = page.getByRole("dialog");
    await expect(dialog.locator("[data-priority]").first()).toHaveAttribute(
      "data-priority",
      "content",
    );
    const row = dialog.locator(".item").filter({ hasText: "Row 2" });
    await expect(row).toContainText("Line 10–13");
    await expect(row).toContainText("x | y");
    await expect(row.getByText("Copy table as TSV")).toBeVisible();
    await expect(dialog.locator("mark").filter({ hasText: "··" })).toBeVisible();
    await expect(dialog).toContainText("https://example.org/");
    await expect(dialog).toContainText("https://other.example/");
    await expect(dialog.locator(".item a")).toHaveCount(0);
    await page.setViewportSize({ width: 350, height: 740 });
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  },
);

test("maps each of 102 omissions in repeated real Markdown output to its source line", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "The smaller repeated-table case covers all engines");
  test.setTimeout(60000);
  await page.goto("../");
  const count = 34;
  for (const [selector, markdown, repair] of [
    ["a", "[Guide](https://example.org/)", "Copy label and URL"],
    ["table", "A|B\n---|---\nx|y", "Copy table as TSV"],
    ["pre", "~~~text\n  example\n~~~", "Copy with indentation"],
  ]) {
    const source = Array.from(
      { length: count },
      (_, i) => "# Section " + i + "\n\n" + markdown,
    ).join("\n\n");
    await page.locator("html[lang=en] main.ready textarea").first().fill(source);
    await expect(page.locator("article " + selector)).toHaveCount(count);
    await page.getByRole("button", { name: "Check pasted result", exact: true }).click();
    const dialog = page.getByRole("dialog");
    const items = dialog
      .locator(".item")
      .filter({ has: page.getByRole("button", { name: repair, exact: true }) });
    for (let i = 0; i < count; i++) {
      const html = await page.locator("article").evaluate(
        (article, { selector, i }) => {
          const copy = article.cloneNode(true) as HTMLElement;
          const node = copy.querySelectorAll(selector)[i];
          if (selector === "a") node.replaceWith(node.textContent ?? "");
          else node.remove();
          return copy.innerHTML;
        },
        { selector, i },
      );
      await pasteResult(page, html);
      const line = 3 + i * (markdown.split("\n").length + 3);
      await expect(items.locator("summary")).toHaveText(new RegExp("^Line " + line + "\\b"));
    }
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
  }
});

test(
  "keeps long preview nodes and full output across worker edits",
  { tag: "@pages-smoke" },
  async ({ page }) => {
    await page.goto("../");
    const input = page.locator("html[lang=en] main.ready textarea");
    await input.fill("# Small");
    await expect(page.locator("article h1")).toHaveText("Small");
    expect(page.workers()).toHaveLength(0);
    const source = "# Long\n\n" + "paragraph\n\n".repeat(310) + "~~~js\nlet value = 5;\n~~~\n\n";
    await input.fill(source + "old");
    await expect(page.locator("article pre.shiki")).toHaveCount(1);
    expect(page.workers()).toHaveLength(1);
    const heading = await page.locator("article h1").elementHandle();
    await input.fill(source + "latest");
    await expect(page.locator("article p").last()).toHaveText("latest");
    expect(await heading!.evaluate((el) => el === document.querySelector("article h1"))).toBe(true);
    await page.getByLabel("Paste destination").selectOption("email");
    await expect(page.locator("article pre")).toHaveCSS("border-top-style", "solid");
    await page.getByRole("button", { name: "View HTML source" }).click();
    const html = await page.locator("dialog textarea").inputValue();
    expect(html.match(/<p /g)).toHaveLength(311);
    expect(html).toContain("latest</p>");
    expect(html).not.toContain("long-preview");
    expect(html).not.toContain("pastekit-style");
  },
);

test("continues long conversions after worker creation is denied", async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "Worker", {
      value: class {
        constructor() {
          throw Error("blocked");
        }
      },
    }),
  );
  await page.goto("../");
  const input = page.locator("html[lang=en] main.ready textarea");
  await input.fill("# Local\n\n" + "paragraph\n\n".repeat(310));
  await expect(page.locator("article h1")).toHaveText("Local");
  await expect(page.locator("article p")).toHaveCount(310);
  await input.fill("short");
  await expect(page.locator("article")).toHaveText("short");
});

test(
  "separates rich clipboard risks from conversion changes and measured results",
  { tag: "@pages-smoke" },
  async ({ page }) => {
    await page.goto("../");
    const source =
      "# Notes\n\n[Jump](#notes) ![diagram](https://example.org/image)\n\nA|B\n---|---\nx|y\n\n~~~fairy-c\nstate { cell u64 counter; }\n~~~\n\n~~~brownie-c\ncase .ok(_): {}\n~~~";
    await page.locator("html[lang=en] main.ready textarea").fill(source);
    await expect(page.locator("article pre.shiki")).toHaveCount(2);
    const html = await page.locator("article").innerHTML();
    await page.getByRole("button", { name: "Review before copying" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("What may change when pasted")).toBeVisible();
    await expect(dialog.getByText(/remove code colors/)).toBeVisible();
    await expect(dialog.getByText(/Table borders may/)).toBeVisible();
    await expect(dialog.getByText(/heading IDs/)).toBeVisible();
    await expect(dialog.getByText("During conversion")).toBeVisible();
    await expect(dialog.getByText("Changes after pasting")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Check pasted result" }).click();
    await pasteResult(page, html);
    await expect(dialog.getByText("Changes after pasting")).toBeVisible();
    await expect(dialog.getByText("What may change when pasted")).toHaveCount(0);
    await expect(dialog.getByText("Differs")).toHaveCount(0);
  },
);

test(
  "switches experimental destinations and remembers only their IDs",
  { tag: "@pages-smoke" },
  async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    await page.goto("../");
    const input = page.locator("html[lang=en] main.ready textarea");
    await input.fill("# Notes\n\n- one\n  - two\n\nA|B\n---|---\nx|y\n\n~~~js\n  return 1;\n~~~");
    const picker = page.getByLabel("Paste destination");
    await expect(picker.locator("option")).toHaveCount(7);
    await picker.selectOption("gmail");
    await expect(page.locator("article table")).toHaveAttribute("cellpadding", "6");
    await input.focus();
    await picker.selectOption("googleDocs");
    await expect(page.locator("article ul").first()).toHaveCSS("padding-left", "24px");
    await picker.selectOption("word");
    await expect(page.locator("article pre")).toHaveCount(1);
    await expect(page.locator("article pre.shiki")).toHaveCount(0);
    await picker.selectOption("portable");
    await expect(page.locator("article strong")).toHaveText("Notes");
    await expect(page.locator("article table, article ul")).toHaveCount(0);
    await expect(page.locator("article")).toContainText("A | B");
    await input.focus();
    await expect(picker).toHaveValue("portable");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
    await picker.selectOption("word");
    await input.focus();
    await picker.selectOption("gmail");
    await input.focus();
    expect(await page.evaluate(() => localStorage.getItem("pastekit.recentProfiles"))).toBe(
      '["gmail","word"]',
    );
    await page.reload();
    await expect(page.locator("main.ready .profile")).toHaveValue("universal");
    await expect(picker.locator("optgroup").first().locator("option")).toHaveText([
      /Gmail.*experimental/,
      /Word.*experimental/,
    ]);
    await expect(picker.locator("option")).toHaveCount(7);
  },
);

test(
  "keeps whole and repaired copies independent and rechecks only on paste",
  { tag: "@pages-smoke" },
  async ({ page }) => {
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "clipboard", {
        value: { write: async () => {}, writeText: async () => {} },
        configurable: true,
      }),
    );
    await page.goto("../");
    const input = page.locator("html[lang=en] main.ready textarea").first();
    await input.fill("[Manual](https://example.org/)\n\n~~~txt\n  return 42;\n~~~");
    await page.getByText("Copy rich text", { exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Copied");
    await page.getByText("Check pasted result", { exact: true }).click();
    const dialog = page.locator("main > dialog");
    const basis = dialog.getByRole("combobox");
    await pasteResult(page, "<p>Manual</p><pre>return 42;</pre>");
    await dialog.getByText("Copy with indentation", { exact: true }).click();
    await expect(basis.locator("option")).toHaveCount(3);
    await expect(basis).toHaveValue("last");
    await expect(dialog.locator(".recheck")).toHaveCount(0);
    await pasteResult(page, "<p>Manual</p><pre>  return 42;</pre>");
    await expect(dialog.locator(".recheck")).toContainText("Resolved 1 · Remaining 1 · New 0");
    await dialog.getByText("Check the last selection or repair").click();
    await expect(basis).toHaveValue("partial");
    await pasteResult(page, "", "return 42;");
    await expect(dialog.locator(".recheck")).toContainText("Insufficient evidence");
    await pasteResult(page, "<pre>  return 42;</pre>");
    await expect(dialog.locator(".recheck")).toContainText("Resolved 1 · Remaining 0 · New 0");
    await dialog.getByRole("button", { name: "Close" }).click();
    await input.fill("new draft");
    await expect(page.locator("article")).toHaveText("new draft");
    await page.getByText("Check pasted result", { exact: true }).click();
    await expect(basis).toHaveValue("partial");
    await basis.selectOption("last");
    await pasteResult(
      page,
      '<p><a href="https://example.org/">Manual</a></p><pre>  return 42;</pre>',
    );
    await expect(dialog.locator(".recheck")).toContainText("Resolved 2 · Remaining 0 · New 0");
    await dialog.getByRole("button", { name: "Close" }).click();
    await input.fill("");
    await expect(page.locator("article p")).toHaveCount(0);
    await input.fill("fresh");
    await expect(page.locator("article")).toHaveText("fresh");
    await page.getByText("Check pasted result", { exact: true }).click();
    await expect(dialog.getByLabel("Paste the result here")).toBeVisible();
    await expect(basis).toHaveCount(0);
  },
);
test("compares the precise selection and counts separate failed repair attempts", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async () => {} },
      configurable: true,
    }),
  );
  await page.goto("../");
  await page
    .locator("html[lang=en] main.ready textarea")
    .first()
    .fill("first\n\n[Manual](https://example.org/)");
  await page.getByText("Review before copying", { exact: true }).click();
  await page.getByText("Copy selected blocks", { exact: true }).click();
  const d = page.locator("main > dialog");
  await d.getByRole("checkbox").first().check();
  await d.getByText("Copy text", { exact: true }).click();
  await expect(d.getByRole("status")).toHaveText("Copied");
  await d.getByRole("button", { name: "Close" }).click();
  await page.getByText("Check pasted result", { exact: true }).click();
  await expect(d.locator("select")).toHaveValue("partial");
  await pasteResult(page, "", "first");
  await expect(d.locator("li")).toContainText("Matches");
  for (let i = 0; i < 2; i++) {
    await d.locator("select").selectOption("preview");
    await pasteResult(page, "<p>first</p><p>Manual</p>");
    await d.getByText("Copy label and URL", { exact: true }).click();
    await expect(d.getByRole("status")).toHaveText("Copied");
    await d.getByText("Check the last selection or repair").click();
    for (let j = 0; j < 2; j++) await pasteResult(page, "", "Manual");
    await expect(d.locator(".recheck")).toContainText("Remaining 1");
    await expect(d.getByText(/This method failed twice/)).toHaveCount(i);
  }
});

test("records an unverified manual selection only after a trusted copy", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Trusted clipboard shortcut in Chromium");
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    document.execCommand = () => false;
  });
  await page.goto("../");
  await page.locator("main.ready textarea").first().fill("First\n\nSecond");
  await page.getByText("Review before copying", { exact: true }).click();
  await page.getByText("Copy selected blocks", { exact: true }).click();
  const dialog = page.locator("main > dialog");
  await dialog.getByRole("checkbox").first().check();
  await dialog.getByText("Copy text", { exact: true }).click();
  const manual = dialog.locator("dialog");
  await expect(manual.locator("textarea")).toHaveValue("First");
  await manual.getByText("Select all", { exact: true }).click();
  await manual.locator("textarea").dispatchEvent("copy");
  await manual.getByLabel("Close").click();
  await expect(manual).toHaveCount(0);
  await dialog.getByLabel("Close").click();
  await page.getByText("Check pasted result", { exact: true }).click();
  await expect(dialog.getByLabel("Paste the result here")).toBeVisible();
  await expect(dialog.locator("select")).toHaveCount(0);
  await dialog.getByLabel("Close").click();
  await page.getByText("Review before copying", { exact: true }).click();
  await page.getByText("Copy selected blocks", { exact: true }).click();
  await dialog.getByRole("checkbox").first().check();
  await dialog.getByText("Copy text", { exact: true }).click();
  await manual.getByText("Select all", { exact: true }).click();
  await page.keyboard.press("Control+c");
  await manual.getByLabel("Close").click();
  await expect(manual).toHaveCount(0);
  await dialog.getByLabel("Close").click();
  await page.getByText("Check pasted result", { exact: true }).click();
  await expect(dialog.locator("select option:checked")).toHaveText(
    /Manual selection or repair · unverified/,
  );
  await pasteResult(page, "", "First");
  await expect(dialog.locator("li")).toContainText("Matches");
});

test("reviews actual link expansions across destination changes in a worker", async ({ page }) => {
  await page.goto("../");
  const editor = page.locator("html[lang=en] main.ready textarea").first();
  await editor.fill(
    "<https://example.org/> [Guide](https://example.org/)\n\n" + "body\n\n".repeat(310),
  );
  const picker = page.getByLabel("Paste destination");
  const review = page.getByRole("button", { name: "Review before copying" });
  await picker.selectOption("portable");
  await expect(page.locator("article")).toContainText("Guide (https://example.org/)");
  await review.click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByText("Links with an address appended (1)", { exact: true }),
  ).toBeVisible();
  await expect(dialog.getByText("What may change when pasted")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await picker.selectOption("universal");
  await expect(page.locator("article a")).toHaveCount(2);
  await review.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/Links with an address appended/)).toHaveCount(0);
});

test(
  "shows unverified service checks only for relevant rich content",
  { tag: "@pages-smoke" },
  async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    await page.goto("../");
    const editor = page.locator("html[lang=en] main.ready textarea").first();
    await editor.fill("## Summary\n\n~~~js\n  return 42;\n~~~");
    const picker = page.getByLabel("Paste destination");
    const review = page.getByRole("button", { name: "Review before copying" });
    const checks = page.getByRole("dialog").locator(".services");
    await picker.selectOption("word");
    await expect(page.locator("article pre:not(.shiki)")).toHaveCount(1);
    await review.click();
    await expect(checks.locator("h4")).toHaveText(["Word for the web", "Word desktop"]);
    await expect(checks.locator("dl").first().locator("dt")).toHaveText([
      "Headings",
      "Code",
      "Code indentation",
    ]);
    await expect(checks.locator("dd")).toHaveText(Array(6).fill("Unverified"));
    await expect(checks).not.toContainText("%");
    expect(await checks.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.keyboard.press("Escape");
    await picker.selectOption("gmail");
    await expect(page.locator("article pre.shiki")).toHaveCount(1);
    await review.click();
    await expect(checks.locator("h4")).toHaveText(["Gmail"]);
    await expect(checks.locator("dt")).toHaveText([
      "Headings",
      "Code",
      "Code indentation",
      "Code colors",
    ]);
    await page.keyboard.press("Escape");
    await picker.selectOption("universal");
    await review.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(checks).toHaveCount(0);
  },
);

test(
  "keeps direct copy on mobile and preserves a collapsed block selection",
  { tag: "@pages-smoke" },
  async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto("../");
    await page.locator("html[lang=en] main.ready textarea").first().fill("One\n\nTwo");
    const tools = page.getByRole("button", { name: "More tools" });
    await expect(tools).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("button", { name: "Save HTML" })).toHaveCount(0);
    const actions = page.locator("footer .actions");
    for (const name of ["Copy rich text", "Copy HTML", "Copy text"]) {
      await expect(actions.getByRole("button", { name, exact: true })).toBeEnabled();
    }
    await expect(actions).toBeInViewport({ ratio: 1 });
    expect(await actions.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await tools.click();
    await expect(page.getByRole("button", { name: "Save HTML" })).toBeEnabled();
    await tools.click();
    await expect(tools).toHaveAttribute("aria-expanded", "false");
    await page.getByText("Review before copying", { exact: true }).click();
    const dialog = page.getByRole("dialog");
    const toggle = dialog.getByText("Copy selected blocks", { exact: true });
    await expect(toggle).toBeVisible();
    await expect(dialog.getByRole("checkbox")).toHaveCount(0);
    await toggle.click();
    await dialog.getByRole("checkbox").first().check();
    await toggle.click();
    await expect(dialog.getByRole("checkbox")).toHaveCount(0);
    await toggle.click();
    await expect(dialog.getByRole("checkbox").first()).toBeChecked();
    await expect(dialog.getByText("Copy rich text (1)")).toBeEnabled();
  },
);

test("tracks selected blocks across edits and warns about ambiguous copies @pages-smoke", async ({
  page,
}) => {
  await page.goto("../");
  const editor = page.locator("html[lang=en] main.ready textarea").first();
  const dialog = page.getByRole("dialog");
  const boxes = dialog.getByRole("checkbox");
  async function open(source: string) {
    await editor.fill(source);
    await page.getByText("Review before copying", { exact: true }).click();
    await page.getByText("Copy selected blocks", { exact: true }).click();
  }
  await open("first\n\nsecond\n\nthird");
  await boxes.nth(1).check();
  await page.keyboard.press("Escape");
  await open("intro\n\nthird\n\nsecond");
  await expect(boxes.nth(2)).toBeChecked();
  await expect(boxes.nth(1)).not.toBeChecked();
  await page.keyboard.press("Escape");
  await open("third\n\nsecond\n\nsecond");
  await expect(dialog.getByText(/could not be matched/)).toBeVisible();
  await expect(dialog.locator("input:checked")).toHaveCount(0);
});

test("jumps from a historical finding to the corresponding current lines", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Native clipboard permissions");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("../");
  const editor = page.locator("html[lang=en] main.ready textarea").first();
  const link = "[Docs](https://example.org/)";
  await editor.fill(link);
  await page.getByText("Copy rich text", { exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Copied");
  await editor.fill("😀 intro\n\n" + link);
  await expect(page.locator("article")).toContainText("intro");
  await page.getByText("Check pasted result", { exact: true }).click();
  await pasteResult(page, "<p>Docs</p>");
  await page.getByText("Go to current source", { exact: true }).click();
  await expect(editor).toBeFocused();
  expect(
    await editor.evaluate((el: HTMLTextAreaElement) =>
      el.value.slice(el.selectionStart, el.selectionEnd),
    ),
  ).toBe(link);
});

const batchSource =
  "# Keep\n\nBefore [Docs](https://example.org/) after\n\nA|B\n---|---\nx|y\n\n~~~text filename=sample.txt\n  keep <b>\n~~~\n\n**Tail**";
async function startBatch(page: import("@playwright/test").Page) {
  await page.goto("../");
  await page.locator("html[lang=en] main.ready textarea").first().fill(batchSource);
  await expect(page.locator("article pre")).toHaveCount(1);
  const html = await page.locator("article").evaluate((el) => {
    const clone = el.cloneNode(true) as HTMLElement;
    clone.querySelector("a")!.replaceWith("Docs");
    clone.querySelector("table")!.outerHTML =
      "<table><tr><th>A</th><th>B</th></tr><tr><td>x</td><td>y</td></tr></table>";
    clone.querySelector("pre")!.textContent = "keep <b>";
    return clone.innerHTML;
  });
  await page.getByText("Check pasted result", { exact: true }).click();
  await pasteResult(page, html);
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Batch repair", { exact: true }).click();
  for (const name of [/Label and URL/, /Protected indentation/, /Tab-separated text/])
    await dialog.getByRole("checkbox", { name }).check();
  return dialog;
}

test("previews multiple repairs in order and blocks conflicting table choices @pages-smoke", async ({
  page,
}) => {
  const dialog = await startBatch(page);
  const email = dialog.getByRole("checkbox", { name: /Email borders/ });
  await email.check();
  await expect(dialog.getByRole("alert")).toContainText("just one repair");
  await expect(dialog.getByRole("button", { name: /Preview repairs/ })).toBeDisabled();
  await email.uncheck();
  await dialog.getByRole("button", { name: "Preview repairs (3)" }).click();
  const preview = dialog.locator(".preview");
  await expect(preview.locator("h1")).toHaveText("Keep");
  await expect(preview.locator("p").first()).toHaveText("Before Docs (https://example.org/) after");
  await expect(preview.locator("pre")).toHaveText(["A B x y", "keep <b>"]);
  await expect(preview.locator("strong")).toHaveText("Tail");
  await expect(preview).toContainText("sample.txt");
  await expect(preview.locator("a,table,b")).toHaveCount(0);
  await dialog.getByRole("checkbox", { name: /Tab-separated text/ }).uncheck();
  await expect(preview).toHaveCount(0);
  await email.check();
  await dialog.getByRole("button", { name: "Preview repairs (3)" }).click();
  await expect(preview.locator("table")).toHaveAttribute("border", "1");
  await page.keyboard.press("Escape");
  await expect(page.locator("main textarea").first()).toHaveValue(batchSource);
  await expect(page.locator("article a")).toHaveText("Docs");
});

test("copies the entire batch and verifies shifted targets against the exact replacement", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Native clipboard permissions");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const dialog = await startBatch(page);
  await dialog.getByRole("button", { name: "Preview repairs (3)" }).click();
  await dialog.getByText("Copy repaired document").click();
  await expect(dialog.getByText(/Paste the entire repaired/)).toBeVisible();
  const { html, text, changed } = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const html = await (await item.getType("text/html")).text();
    const text = await (await item.getType("text/plain")).text();
    const copy = document.createElement("template");
    copy.innerHTML = html;
    copy.content.querySelectorAll("pre")[1].textContent = "keep <b>";
    copy.content.querySelector("strong")!.replaceWith("Tail");
    return { html, text, changed: copy.innerHTML };
  });
  expect(text).toContain("A\tB\nx\ty");
  expect(text).toContain("Tail");
  const check = dialog.locator(".recheck");
  await pasteResult(page, html);
  await expect(check).toContainText("Resolved 3 · Remaining 0 · New 0");
  await pasteResult(page, changed);
  await expect(check).toContainText("Protected indentation · Remaining");
  await expect(check).toContainText("Tab-separated text · Resolved");
  await expect(check).toContainText("New 1");
  await pasteResult(page, "", text);
  await expect(check).toContainText("Unverified 3");
});
