import { test, expect } from "@playwright/test";

test.use({ serviceWorkers: "allow" });
test(
  "caches only PasteKit and used grammars, then converts offline",
  { tag: "@pages-smoke" },
  async ({ page, context, baseURL }) => {
    await page.goto("../");
    await expect(page.getByText("Available offline", { exact: true })).toBeVisible({
      timeout: 15000,
    });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const input = page.locator("html[lang=en] textarea");
    const cached = await page.evaluate(async () => {
      const legacy: string[] = await (await fetch("offline-legacy.json")).json();
      const optional: string[] = await (await fetch("offline-optional.json")).json();
      const keys = await caches.keys();
      const cache = await caches.open(keys.find((k) => k.startsWith("dc-code-paste:"))!);
      const paths = new Set((await cache.keys()).map((r) => r.url));
      return {
        legacy: legacy.length,
        leaks: [...legacy, ...optional, "legacy/"].filter((p) =>
          paths.has(new URL(p, location.href).href),
        ),
      };
    });
    expect(cached.legacy).toBeGreaterThan(0);
    expect(cached.leaks).toEqual([]);
    const snippet = "~~~js\nconst a = 42;\n~~~";
    await input.fill(snippet);
    await expect(page.locator("article .shiki")).toHaveCount(1);
    await context.addCookies([{ name: "dc-test-offline", value: "true", url: page.url() }]);
    await context.setOffline(true);
    await page.reload();
    await expect(input).toHaveValue("");
    await page.getByRole("button", { name: "Code", exact: true }).click();
    await expect(page.getByText("Syntax highlighting active")).toBeVisible();
    await page.getByRole("button", { name: "Markdown", exact: true }).click();
    await input.fill("# Offline\n\n" + snippet + "\n\n~~~python\nprint(42)\n~~~");
    await expect(page.locator("article h1")).toHaveText("Offline");
    await expect(page.locator("article pre.shiki").first()).toContainText("const a");
    await expect(page.locator("article pre").last()).toContainText("print(42)");
    // Only the Pages fixture can force service-worker fetches offline on every engine.
    if (baseURL?.endsWith("/dc-code-paste/legacy/")) {
      await expect(page.getByRole("complementary")).toContainText("Syntax highlighting failed");
      await expect(page.getByText("Basic formatting for some code", { exact: true })).toBeVisible();
    }
    // A new module worker must reuse the grammar fetched by the page.
    await input.fill("# Worker\n\n" + snippet + "\n\n" + "offline\n\n".repeat(310));
    await expect(page.locator("article h1")).toHaveText("Worker");
    await expect(page.locator("article pre.shiki")).toHaveCount(1);
    expect(page.workers()).toHaveLength(1);
    // These locale and feature chunks were never requested by this page online.
    await page.getByLabel("Language", { exact: true }).selectOption("ja");
    await page.getByRole("button", { name: "その他のツール" }).click();
    await expect(page.getByRole("group", { name: "コード設定" })).toBeVisible();
    await expect(page.getByRole("button", { name: "HTMLを保存" })).toBeEnabled();
    await expect(page.getByRole("combobox", { name: "コードテーマ", exact: true })).toBeVisible();
    await page.getByText("貼り付け結果を確認", { exact: true }).click();
    await expect(page.getByLabel("結果をここに貼り付け")).toBeVisible();
    await expect(page.getByRole("dialog")).toBeVisible();
  },
);

test(
  "detects an incomplete worker cache and repairs it on reconnect",
  { tag: "@pages-smoke" },
  async ({ page, context }) => {
    await page.goto("../");
    const ready = page.getByText("Available offline", { exact: true });
    await expect(ready).toBeVisible({ timeout: 15000 });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const missing = await page.evaluate(async () => {
      const cache = await caches.open(
        (await caches.keys()).find((k) => k.startsWith("dc-code-paste:"))!,
      );
      const urls: string[] = await (await cache.match(
        new URL("offline-required.json", location.href),
      ))!.json();
      const js = urls.find((url) => url.endsWith(".js"))!;
      await cache.delete(js);
      return js;
    });
    await context.setOffline(true);
    await expect(page.getByText(/Offline files are incomplete/)).toBeVisible();
    await context.setOffline(false);
    await expect(ready).toBeVisible({ timeout: 15000 });
    expect(await page.evaluate(async (url) => !!(await caches.match(url)), missing)).toBe(true);
  },
);

test(
  "protects unsaved source while an update waits and reloads worker and translations",
  { tag: "@pages-smoke" },
  async ({ page, baseURL, context }) => {
    test.skip(!baseURL?.endsWith("/dc-code-paste/legacy/"), "Requires Pages update fixture");
    await page.goto("../");
    await expect(page.getByText("Available offline", { exact: true })).toBeVisible({
      timeout: 15000,
    });
    const input = page.locator("main.ready textarea").first();
    await input.fill("save this");
    await page.request.post("../__test/service-worker-update");
    await page.evaluate(async () =>
      (await navigator.serviceWorker.ready).update().then(() => true),
    );
    await expect(page.getByText(/Save your source before closing/)).toBeVisible({ timeout: 15000 });
    const download = page.waitForEvent("download");
    await page.getByText("Save source", { exact: true }).click();
    expect((await download).suggestedFilename()).toBe("source.md");
    await expect(input).toHaveValue("save this");
    await expect(page.getByText(/Save your source before closing/)).toHaveCount(0);
    await page.getByLabel("Paste destination").selectOption("email");
    await expect(page.getByText(/Save your source before closing/)).toHaveCount(0);
    await input.fill("edit again");
    await expect(page.getByText(/Save your source before closing/)).toBeVisible();
    await input.fill("");
    await page.close();
    const next = await context.newPage();
    await next.goto("../");
    await expect(next.getByText("Available offline", { exact: true })).toBeVisible({
      timeout: 15000,
    });
    await context.addCookies([{ name: "dc-test-offline", value: "true", url: next.url() }]);
    await context.setOffline(true);
    await next.reload();
    await next.getByLabel("Language", { exact: true }).selectOption("ko");
    await next.getByLabel("원문", { exact: true }).fill("# Updated\n\n" + "Body\n\n".repeat(310));
    await expect(next.locator("article h1")).toHaveText("Updated");
    expect(next.workers()).toHaveLength(1);
    await next.getByText("붙여넣기 결과 확인", { exact: true }).click();
    await expect(next.getByRole("dialog")).toBeVisible();
  },
);
