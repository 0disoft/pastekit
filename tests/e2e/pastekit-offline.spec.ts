import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import { locales } from "../../src/lib/pastekit/locales";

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
    await page.getByRole("button", { name: "Offline languages" }).click();
    const packs = page.getByRole("dialog");
    await packs.getByRole("combobox", { name: "Code language" }).selectOption("fairyc");
    await packs.getByRole("combobox", { name: "Code theme" }).selectOption("github-dark");
    await packs.getByRole("button", { name: "Save for offline use" }).click();
    await expect(packs.locator(".row")).toContainText("Fairy C");
    await packs.getByRole("button", { name: "Close" }).click();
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
    await next.getByRole("button", { name: "Offline languages" }).click();
    await expect(next.getByRole("dialog").locator(".row")).toContainText(
      /Fairy C · GitHub Dark.*Ready/,
    );
    await next.getByRole("dialog").getByRole("button", { name: "Close" }).click();
    await next.getByLabel("Language", { exact: true }).selectOption("ko");
    await next.getByLabel("원문", { exact: true }).fill("# Updated\n\n" + "Body\n\n".repeat(310));
    await expect(next.locator("article h1")).toHaveText("Updated");
    expect(next.workers()).toHaveLength(1);
    await next.getByText("붙여넣기 결과 확인", { exact: true }).click();
    await expect(next.getByRole("dialog")).toBeVisible();
  },
);

test(
  "prepares unused syntax files, shares themes and checks saved files after eviction",
  { tag: "@pages-smoke" },
  async ({ page, context }) => {
    await page.goto("../");
    const open = page.getByRole("button", { name: "Offline languages" });
    const dialog = page.getByRole("dialog");
    const language = dialog.getByRole("combobox", { name: "Code language" });
    const save = dialog.getByRole("button", { name: "Save for offline use" });
    await expect(page.getByText("Available offline", { exact: true })).toBeVisible({
      timeout: 15000,
    });
    await open.click();
    await language.selectOption("svelte");
    await expect(dialog).toContainText(/Estimated download · [1-9]\d* KiB/);
    await save.click();
    await expect(dialog.getByText("Saved combinations")).toBeVisible();
    await language.selectOption("python");
    await save.click();
    const rows = dialog.locator(".row");
    await expect(rows).toHaveCount(2);
    await rows.filter({ hasText: "Svelte" }).getByRole("button", { name: "Remove" }).click();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("Python");
    const missing = await page.evaluate(async () => {
      const managed = await caches.open(
        (await caches.keys()).find((k) => k.startsWith("pastekit-code:"))!,
      );
      const index = await (await caches.match(new URL("offline-code.json", location.href)))!.json();
      const path = (file: string) => new URL(file, location.href).href;
      const grammar = path(index.languages.python[0]);
      const removed = await managed.delete(grammar);
      return {
        removed,
        shared: !!(await managed.match(path(index.themes["github-light"][0]))),
        other: !!(await managed.match(path(index.languages.svelte[0]))),
      };
    });
    expect(missing).toEqual({ removed: true, shared: true, other: false });
    await dialog.getByRole("button", { name: "Check again" }).click();
    await expect(rows.first()).toContainText("Not saved");
    await dialog.getByRole("button", { name: "Prepare again" }).click();
    await expect(rows.first()).toContainText("Ready");
    await dialog.getByRole("button", { name: "Close" }).click();
    await context.addCookies([{ name: "dc-test-offline", value: "true", url: page.url() }]);
    await context.setOffline(true);
    await page.reload();
    await open.click();
    await expect(rows.first()).toContainText("Ready");
    await language.selectOption("python");
    await dialog.getByRole("combobox", { name: "Code theme" }).selectOption("github-dark");
    await expect(save).toBeDisabled();
    await dialog.getByRole("button", { name: "Close" }).click();
    await page
      .locator("main.ready textarea")
      .first()
      .fill("~~~python\nprint(42)\n~~~\n\n" + "body\n\n".repeat(310));
    await expect(page.locator("article pre.shiki")).toContainText("print(42)");
    await open.click();
    await rows.first().getByRole("button", { name: "Remove" }).click();
    await expect(rows).toHaveCount(0);
    await expect(dialog.getByText("Available offline", { exact: true })).toBeVisible();
  },
);

test(
  "rolls back a partially saved pack when the theme cannot be downloaded",
  { tag: "@pages-smoke" },
  async ({ page, context, baseURL }) => {
    test.skip(!baseURL?.endsWith("/dc-code-paste/legacy/"), "Requires the offline Pages fixture");
    await page.goto("../");
    await expect(page.getByText("Available offline", { exact: true })).toBeVisible({
      timeout: 15000,
    });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.evaluate(async () => {
      const index = await (await caches.match(new URL("offline-code.json", location.href)))!.json();
      await fetch(index.languages.python[0]);
    });
    await page.getByRole("button", { name: "Offline languages" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("combobox", { name: "Code language" }).selectOption("python");
    await expect(dialog.locator("label").first()).toContainText("Ready");
    await context.addCookies([{ name: "dc-test-offline", value: "true", url: page.url() }]);
    await dialog.getByRole("button", { name: "Save for offline use" }).click();
    await expect(dialog.getByRole("alert")).toContainText("Could not update offline files");
    expect(
      await page.evaluate(async () => {
        const store = await caches.open(
          (await caches.keys()).find((k) => k.startsWith("pastekit-code:"))!,
        );
        return (await store.keys()).length;
      }),
    ).toBe(0);
    await expect(dialog.getByText("Available offline", { exact: true })).toBeVisible();
  },
);

test(
  "releases a stalled shell repair before the next online check",
  { tag: "@pages-smoke" },
  async ({ page, context, baseURL }) => {
    test.skip(!baseURL?.endsWith("/dc-code-paste/legacy/"), "Requires the offline Pages fixture");
    await page.goto("../");
    await expect(page.getByText("Available offline", { exact: true })).toBeVisible({
      timeout: 15000,
    });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.evaluate(async () => {
      const cache = await caches.open(
        (await caches.keys()).find((k) => k.startsWith("dc-code-paste:"))!,
      );
      await cache.delete(new URL("offline-required.json", location.href));
    });
    const check = () =>
      page.evaluate(
        () =>
          new Promise<boolean>((resolve, reject) => {
            const channel = new MessageChannel();
            const timer = setTimeout(
              () => reject(new Error("Worker did not release the repair")),
              10000,
            );
            channel.port1.onmessage = ({ data }) => {
              clearTimeout(timer);
              channel.port1.close();
              resolve(data);
            };
            navigator.serviceWorker.controller!.postMessage(
              { type: "check-pastekit", online: true },
              [channel.port2],
            );
          }),
      );
    await context.addCookies([{ name: "dc-stall-manifest", value: "true", url: page.url() }]);
    expect(await check()).toBe(false);
    await context.clearCookies({ name: "dc-stall-manifest" });
    expect(await check()).toBe(true);
  },
);

test(
  "retries interrupted pack cleanup without deleting shared files",
  { tag: "@pages-smoke" },
  async ({ page }) => {
    await page.goto("../");
    await expect(page.getByText("Available offline", { exact: true })).toBeVisible({
      timeout: 15000,
    });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.getByRole("button", { name: "Offline languages" }).click();
    const dialog = page.getByRole("dialog");
    const language = dialog.getByRole("combobox", { name: "Code language" });
    for (const id of ["python", "svelte"]) {
      await language.selectOption(id);
      await dialog.getByRole("button", { name: "Save for offline use" }).click();
      await expect(dialog.locator(".row")).toHaveCount(id === "python" ? 1 : 2);
    }
    // Simulate termination just after the selection was committed.
    const paths = await page.evaluate(async () => {
      const store = await caches.open(
        (await caches.keys()).find((k) => k.startsWith("pastekit-code:"))!,
      );
      const selection = new URL("offline-pins.json", location.href);
      const pins: Record<string, string[]> = await (await store.match(selection))!.json();
      const keep = pins["python/github-light"];
      const remove = pins["svelte/github-light"].filter((file) => !keep.includes(file));
      delete pins["svelte/github-light"];
      await store.put(selection, Response.json(pins));
      return { keep, remove };
    });
    const files = () =>
      page.evaluate(async () => {
        const store = await caches.open(
          (await caches.keys()).find((k) => k.startsWith("pastekit-code:"))!,
        );
        return (await store.keys()).map((r) => r.url.slice(location.href.length));
      });
    expect(paths.remove.length).toBeGreaterThan(0);
    expect(await files()).toEqual(expect.arrayContaining(paths.remove));
    await dialog.getByRole("button", { name: "Check again" }).click();
    await expect(dialog.locator(".row")).toHaveCount(1);
    await expect(dialog.locator(".row")).toContainText("Python");
    const after = await files();
    expect(after).toEqual(expect.arrayContaining(paths.keep));
    for (const file of paths.remove) expect(after).not.toContain(file);
  },
);

test(
  "switches all PasteKit languages offline and remembers the selection",
  { tag: "@pages-smoke" },
  async ({ page, context }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto("../");
    await expect(page.getByText("Available offline", { exact: true })).toBeVisible({
      timeout: 15000,
    });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.addCookies([{ name: "dc-test-offline", value: "true", url: page.url() }]);
    await context.setOffline(true);
    const menu = page.locator("header select");
    await expect(menu.locator("option")).toHaveCount(12);
    const input = page.locator("main textarea").first();
    await input.fill("**PasteKit**");
    await expect(page.locator("article strong")).toHaveText("PasteKit");
    for (const lang of Object.keys(locales)) {
      const app = JSON.parse(await readFile("locales/" + lang + "/app.json", "utf8"));
      await menu.selectOption(lang);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page.locator("main > h1")).toHaveText(app.title);
      await expect(page.locator("footer .primary")).toHaveText(app.rich);
      await expect(input).toHaveValue("**PasteKit**");
      expect(
        await page
          .locator("header, footer .actions")
          .evaluateAll((elements) => elements.every((el) => el.scrollWidth <= el.clientWidth)),
        lang,
      ).toBe(true);
    }
    await menu.selectOption("th");
    await expect(page.locator("html")).toHaveAttribute("lang", "th");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "th");
    await expect(menu).toHaveValue("th");
  },
);
