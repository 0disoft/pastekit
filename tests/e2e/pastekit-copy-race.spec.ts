import { expect, test } from "@playwright/test";

for (const clear of [false, true]) {
  test(`late copy success after ${clear ? "clearing and retyping" : "editing"} respects the original draft`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText(text: string) {
            document.documentElement.dataset.pendingText = text;
            return new Promise<void>((resolve) => {
              window.addEventListener("finish-write", () => resolve(), { once: true });
            });
          },
        },
      });
    });
    await page.goto("../");
    const input = page.locator("html[lang=en] main.ready textarea").first();
    const copy = page.getByText("Copy text", { exact: true });
    await input.fill("**first**");
    await expect(page.locator("article strong")).toHaveText("first");
    await copy.click();
    await expect(page.locator("html")).toHaveAttribute("data-pending-text", "first");
    if (clear) {
      await input.fill("");
      await expect(page.locator("article strong")).toHaveCount(0);
    }
    await input.fill("second");
    await expect(page.locator("article")).toHaveText("second");
    await expect(copy).toBeDisabled();
    await page.evaluate(() => window.dispatchEvent(new Event("finish-write")));
    await expect(copy).toBeEnabled();
    expect(await page.getByRole("status").innerText()).not.toBe("Copied");

    await page.getByText("Check pasted result", { exact: true }).click();
    const dialog = page.getByRole("dialog");
    const field = dialog.getByLabel("Paste the result here");
    await expect(field).toBeVisible();
    if (clear) {
      await expect(dialog.getByRole("combobox")).toHaveCount(0);
      await expect(dialog.locator(".basis strong")).toHaveText("Preview");
      return;
    }
    await expect(dialog.getByRole("combobox")).toHaveValue("last");
    await expect(dialog.locator(".changed")).toContainText("preview changed after this copy");
    await field.evaluate((target) => {
      const data = new DataTransfer();
      data.setData("text/plain", document.documentElement.dataset.pendingText ?? "");
      const paste = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(paste, "clipboardData", { value: data });
      target.dispatchEvent(paste);
    });
    await expect(dialog.locator("li")).toContainText("Matches");
  });
}
