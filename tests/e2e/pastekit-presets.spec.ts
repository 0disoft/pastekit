import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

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
  await page.goto("../");
  await page.locator("main.ready").getByRole("button", { name: "Code", exact: true }).click();
  const source = "  const number = 42;\n".repeat(220);
  await page.locator("main textarea").first().fill(source);
  await expect(page.locator("article pre.shiki")).toHaveCount(1);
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
  await modal.getByText("Apply preset").click();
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
});
