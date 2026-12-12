import { expect, it } from "vitest";
import { codeStatus, filesFor, unusedFiles, type CodeManifest } from "../../src/lib/offline-code";

const manifest: CodeManifest = {
  languages: { html: ["html.js", "shared.js"], svelte: ["svelte.js", "html.js", "shared.js"] },
  themes: { dark: ["dark.js", "shared.js"] },
  sizes: { "html.js": 100, "shared.js": 20, "dark.js": 10, "svelte.js": 300 },
};
it("deduplicates shared grammar files and only estimates uncached downloads", () => {
  const files = filesFor(manifest, "svelte/dark")!;
  expect(files).toEqual(["svelte.js", "html.js", "shared.js", "dark.js"]);
  const rows = codeStatus(manifest, {}, new Set(["shared.js"]), new Set(["dark.js"]));
  expect(rows.find((r) => r.language === "svelte")).toMatchObject({
    grammar: { bytes: 420, ready: false },
    style: { bytes: 30, ready: true },
    download: 400,
    saved: false,
  });
  expect(filesFor(manifest, "constructor/dark")).toBeUndefined();
  expect(filesFor(manifest, "html/dark/extra")).toBeUndefined();
});
it("keeps dependencies for other pins and checks the new build after a hash change", () => {
  const old = {
    "svelte/dark": filesFor(manifest, "svelte/dark")!,
    "html/dark": filesFor(manifest, "html/dark")!,
  };
  expect(unusedFiles(old, { "html/dark": old["html/dark"] })).toEqual(["svelte.js"]);
  const next = {
    ...manifest,
    languages: { svelte: ["svelte2.js", "html.js", "shared.js"] },
    sizes: { ...manifest.sizes, "svelte2.js": 330 },
  };
  const cached = new Set(old["svelte/dark"]);
  expect(codeStatus(next, old, cached, new Set())[0]).toMatchObject({
    saved: true,
    ready: false,
    pinned: false,
    download: 330,
  });
  expect(codeStatus(next, old, cached, new Set(["svelte2.js"]))[0]).toMatchObject({
    ready: true,
    pinned: false,
    download: 0,
  });
  const repaired = { "svelte/dark": filesFor(next, "svelte/dark")! };
  expect(unusedFiles(old, repaired)).toEqual(["svelte.js"]);
});
