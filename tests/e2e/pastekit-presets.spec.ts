import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import type { Reply } from "../../src/lib/pastekit/conversion-worker";
import { presetFor } from "../../src/lib/converter/preset";

test(
  "compares, applies and restores a local preset without saving source",
  { tag: "@pages-smoke" },
  async ({ page }) => {
    await page.goto("../");
    const editor = page.locator("html[lang=en] main.ready textarea").first();
    await editor.fill("# Confidential");
    await expect(page.locator("article h1")).toHaveText("Confidential");
    const open = page.getByRole("button", { name: "Output presets" });
    await open.click();
    const modal = page.getByRole("dialog");
    await modal.getByLabel("Preset name").fill("Work");
    await modal.getByLabel("Headings").selectOption("bold");
    await expect(modal.locator("article h1")).toHaveText("Confidential");
    await expect(modal.locator("article strong")).toHaveText("Confidential");
    await modal.getByText("Save locally").click();
    await expect(modal.getByText("Saved presets updated.")).toBeVisible();
    const saved = await page.evaluate(() => localStorage.getItem("pastekit.presets.v1"));
    expect(saved).not.toContain("Confidential");
    await modal.getByText("Apply preset").click();
    await expect(page.locator("article strong")).toHaveText("Confidential");
    const profile = page.getByLabel("Paste destination");
    await expect(profile).toHaveValue("custom");
    await profile.selectOption("universal");
    await expect(page.locator("article h1")).toHaveText("Confidential");
    await page.reload();
    await expect(editor).toHaveValue("");
    await expect(profile).toHaveValue("universal");
    await open.click();
    await modal.getByRole("button", { name: "Work", exact: true }).click();
    await expect(modal.getByLabel("Headings")).toHaveValue("bold");
    await modal.getByRole("button", { name: "Remove Work" }).click();
    await expect(modal.getByRole("button", { name: "Work", exact: true })).toHaveCount(0);
    await expect(modal.locator("section > strong").last()).toHaveText("Work");
    expect(await page.evaluate(() => localStorage.getItem("pastekit.presets.v1"))).toBe("[]");
  },
);

test("exports only settings and rejects unsupported JSON before applying", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("../");
  await page.locator("html[lang=en] main.ready textarea").first().fill("secret source");
  await expect(page.locator("article")).toHaveText("secret source");
  await page.getByText("Output presets").click();
  const modal = page.getByRole("dialog");
  await modal.getByLabel("Preset name").fill("Review");
  expect(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const download = page.waitForEvent("download");
  await modal.getByText("Export JSON").click();
  const content = await readFile(await (await download).path(), "utf8");
  expect(content).not.toContain("secret source");
  expect(JSON.parse(content)).toMatchObject({ version: 1, name: "Review" });
  const input = modal.locator("input[type=file]");
  const file = (text: string) => ({
    name: "preset.json",
    mimeType: "application/json",
    buffer: Buffer.from(text),
  });
  await input.setInputFiles(file(JSON.stringify({ ...JSON.parse(content), css: "red" })));
  await expect(modal.getByText(/Unknown options/)).toBeVisible();
  await modal.getByLabel("Preset name").fill("Other");
  await input.setInputFiles(file(content));
  await expect(modal.getByLabel("Preset name")).toHaveValue("Review");
  expect(await page.evaluate(() => localStorage.getItem("pastekit.presets.v1"))).toBeNull();
});

test("uses current code options in worker previews and restores ordinary formatting", async ({
  page,
}) => {
  // Observe native worker replies without replacing postMessage or the converter.
  // The executor can silently render locally after a structured clone failure.
  await page.addInitScript(() => {
    window.Worker = class extends Worker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        if (options?.name !== "PasteKit") return;
        const owner = document.querySelector("dialog[open]") ? "comparison" : "editor";
        this.addEventListener("message", ({ data }: MessageEvent<Reply>) => {
          const report = data.report;
          if (!report || report.html.state === "blocked") return;
          const { preset, html } = report;
          if (!preset && html.value.includes('class="shiki ')) {
            document.documentElement.dataset[owner] = "highlighted";
          } else if (
            preset?.code === "mono" &&
            preset.lineNumbers &&
            preset.protectIndent &&
            html.value.includes("\u00a0\u00a0const number = 42;") &&
            html.value.match(/aria-hidden="true"/g)?.length === 220
          ) {
            document.documentElement.dataset[owner] = "numbered";
          }
        });
      }
    };
  });
  const root = page.locator("html");
  await page.goto("../");
  await page.locator("main.ready").getByRole("button", { name: "Code", exact: true }).click();
  const source = "  const number = 42;\n".repeat(220);
  await page.locator("main textarea").first().fill(source);
  await expect(page.locator("article pre.shiki")).toHaveCount(1);
  await expect(root).toHaveAttribute("data-editor", "highlighted");
  await page.getByText("Output presets").click();
  const modal = page.getByRole("dialog");
  await modal.getByLabel("Line numbers").check();
  await modal.getByLabel("Code format").selectOption("plain");
  await expect(modal.getByLabel("Line numbers")).toBeDisabled();
  await expect(modal.getByLabel("Line numbers")).not.toBeChecked();
  await modal.getByLabel("Code format").selectOption("mono");
  await modal.getByLabel("Line numbers").check();
  await modal.getByLabel("Protect indentation").check();
  await expect(modal.locator("article").last().locator("span[aria-hidden=true]")).toHaveCount(220);
  await expect(root).toHaveAttribute("data-comparison", "numbered");
  await expect(root).toHaveAttribute("data-editor", "highlighted");
  await modal.getByText("Apply preset").click();
  await expect(root).toHaveAttribute("data-editor", "numbered");
  await expect(page.locator("article span[aria-hidden=true]")).toHaveCount(220);
  await expect(page.locator("article code")).toHaveJSProperty(
    "textContent",
    source
      .split("\n")
      .slice(0, 220)
      .map((_, i) => String(i + 1) + "\u00a0\u00a0const number = 42;\n")
      .join(""),
  );
  await page.getByLabel("Paste destination").selectOption("universal");
  await expect(page.locator("article pre.shiki")).toHaveCount(1);
  await expect(page.locator("article span[aria-hidden=true]")).toHaveCount(0);
  await expect(root).toHaveAttribute("data-editor", "highlighted");
});

declare global {
  interface Window {
    recordRich(html: string, text: string): Promise<void>;
    recordPlain(text: string): Promise<void>;
  }
}

test("copies and downloads the applied preset while keeping plain text and TSV independent", async ({
  page,
}) => {
  // Capture only the OS write boundary. Read both native ClipboardItem blobs.
  const rich: { html: string; text: string }[] = [];
  const plain: string[] = [];
  await page.exposeFunction("recordRich", (html: string, text: string) => {
    rich.push({ html, text });
  });
  await page.exposeFunction("recordPlain", (text: string) => {
    plain.push(text);
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        async write(items: ClipboardItem[]) {
          const html = await items[0].getType("text/html");
          const text = await items[0].getType("text/plain");
          await window.recordRich(await html.text(), await text.text());
        },
        writeText(text: string) {
          return window.recordPlain(text);
        },
      },
    });
  });
  await page.goto("../");
  await page
    .locator("html[lang=en] main.ready textarea")
    .first()
    .fill("# Notes\n\n[Guide](https://example.org/)\n\nA|B\n---|---\n=1+2|ok");
  const article = page.locator("main > .work article");
  await expect(article.locator("table")).toHaveCount(1);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Output presets").click();
  const modal = page.getByRole("dialog");
  await modal.getByLabel("Headings").selectOption("bold");
  await modal.getByRole("combobox", { name: "Links", exact: true }).selectOption("inline-url");
  await modal.getByRole("combobox", { name: "Tables", exact: true }).selectOption("tsv");
  const tsv = "A\tB\n'=1+2\tok";
  const text = "Notes\n\nGuide (https://example.org/)\n\nA\tB\n=1+2\tok";
  await expect(modal.locator("article").last().locator("pre")).toHaveJSProperty("textContent", tsv);
  await button("Apply preset").click();
  await expect(article.locator("strong")).toHaveText("Notes");
  await expect(article.locator("pre")).toHaveJSProperty("textContent", tsv);
  await expect(article.locator("table,a,h1")).toHaveCount(0);
  await button("Copy rich text").click();
  await expect.poll(() => rich.length).toBe(1);
  expect(rich[0].text).toBe(text);
  expect(rich[0].html).toContain("<strong>Notes</strong>");
  expect(rich[0].html).toContain("Guide (https://example.org/)");
  expect(rich[0].html).toContain("<pre>" + tsv + "</pre>");
  await button("Copy HTML").click();
  await button("Copy text").click();
  await button("More tools").click();
  await button("Copy table (TSV)").click();
  await expect.poll(() => plain.slice()).toEqual([rich[0].html, text, tsv]);
  const save = async (name: string) => {
    const file = page.waitForEvent("download");
    await button(name).click();
    return readFile(await (await file).path(), "utf8");
  };
  expect(await save("Save HTML")).toContain("<body>" + rich[0].html + "</body>");
  expect(await save("Save text")).toBe(text);
  await page.getByLabel("Paste destination").selectOption("universal");
  await expect(article.locator("table")).toHaveCount(1);
  await button("Copy rich text").click();
  await expect.poll(() => rich.length).toBe(2);
  expect(rich[1].html).toContain("<h1>Notes</h1>");
  expect(rich[1].html).toContain('<a href="https://example.org/">Guide</a>');
  expect(rich[1].html).toContain("<table");
  expect(rich[1].text).toBe(text);
});

test("keeps all 20 saved presets intact on a failed overwrite and retries without duplication", async ({
  page,
}) => {
  await page.goto("../");
  const key = "pastekit.presets.v1";
  const initial = Array.from({ length: 19 }, (_, i) => presetFor("email", {}, `Work ${i + 1}`));
  await page.evaluate(({ key, initial }) => localStorage.setItem(key, JSON.stringify(initial)), {
    key,
    initial,
  });
  const read = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null"), key);
  const open = page.getByRole("button", { name: "Output presets" });
  await open.click();
  const modal = page.getByRole("dialog");
  const button = (name: string) => modal.getByRole("button", { name, exact: true });
  const name = modal.getByLabel("Preset name");
  const heading = modal.getByRole("combobox", { name: "Headings" });
  await name.fill("Last");
  await button("Save locally").click();
  await expect(modal.getByText("Saved presets updated.")).toBeVisible();
  const full = [presetFor("universal", {}, "Last"), ...initial];
  expect(await read()).toEqual(full);
  await name.fill("Extra");
  await expect(button("Save locally")).toBeDisabled();
  await expect(modal.getByText("Remove a preset to save another.")).toBeVisible();
  await button("Work 9").click();
  await heading.selectOption("bold");
  const replace = button("Replace saved preset");
  await expect(replace).toBeEnabled();
  // Fail just this write. Reads and the retry use the browser's storage.
  await page.evaluate((key) => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (this === localStorage && k === key) {
        Storage.prototype.setItem = set;
        throw new DOMException("full", "QuotaExceededError");
      }
      set.call(this, k, v);
    };
  }, key);
  await replace.click();
  await expect(
    modal.getByText("Cannot access saved presets. Check browser storage."),
  ).toBeVisible();
  await expect(modal.getByText("Saved presets updated.")).toHaveCount(0);
  expect(await read()).toEqual(full);
  await expect(heading).toHaveValue("bold");
  await replace.click();
  await expect(modal.getByText("Saved presets updated.")).toBeVisible();
  const updated = [{ ...initial[8], headings: "bold" }, ...full.filter((p) => p.name !== "Work 9")];
  expect(await read()).toEqual(updated);
  await page.reload();
  await open.click();
  await button("Work 9").click();
  await expect(heading).toHaveValue("bold");
  await button("Remove Last").click();
  await name.fill("Extra");
  await button("Save locally").click();
  expect(await read()).toEqual([
    { ...updated[0], name: "Extra" },
    ...updated.filter((p) => p.name !== "Last"),
  ]);
});

test("reuses unchanged preset previews and refreshes both when the base changes", async ({
  page,
}) => {
  await page.goto("../");
  await page
    .locator("html[lang=en] main.ready textarea")
    .first()
    .fill("# Summary\n\nA|B\n---|---\n1|2");
  await expect(page.locator("article table")).toHaveCount(1);
  await page.getByRole("button", { name: "Output presets" }).click();
  const dialog = page.getByRole("dialog");
  const tables = dialog.locator("article table");
  await expect(tables).toHaveCount(2);
  // Keep references to the actual rendered content, not just its containers.
  const original = await dialog.evaluateHandle((el) =>
    Array.from(el.querySelectorAll("article table")),
  );
  await dialog.getByLabel("Preset name").fill("Report");
  await expect(dialog.locator("section > strong").last()).toHaveText("Report");
  expect(await original.evaluate((nodes) => nodes.map((node) => node.isConnected))).toEqual([
    true,
    true,
  ]);
  await dialog.getByLabel("Headings").selectOption("bold");
  await expect(dialog.locator("article strong")).toHaveText("Summary");
  expect(await original.evaluate((nodes) => nodes[0].isConnected)).toBe(true);
  await dialog.getByRole("combobox", { name: "Base destination" }).selectOption("email");
  await expect(dialog.locator('article table[cellpadding="6"]')).toHaveCount(2);
  await expect(dialog.locator("article h1")).toHaveCount(2);
  expect(await original.evaluate((nodes) => nodes[0].isConnected)).toBe(false);
  await original.dispose();
});
