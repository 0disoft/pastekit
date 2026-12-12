import { expect, it } from "vitest";
import { parsePreset, presetFor } from "../../src/lib/converter/preset";
import { createConverter, availableOutput } from "../../src/lib/converter";
import { generalProfiles } from "../../src/lib/converter/destinations";
import { outputQuality } from "../../src/lib/pastekit/quality";
import { selectionRows, selectionRenderer } from "../../src/lib/pastekit/selection";
import { convertedOutput as convert } from "../fixtures/pastekit";

const base = presetFor("email", { filename: "secret.ts", highlights: "1" }, "Work");
const source =
  "# Top\n\n[docs](https://example.com)\n\nA|B\n---|---\n=1+2|3\n\n```js\n  const n = 42;\n```";
it("accepts only a complete settings-only v1 preset", () => {
  expect(parsePreset(JSON.parse(JSON.stringify(base)))).toEqual(base);
  expect(base).not.toHaveProperty("filename");
  expect(base).not.toHaveProperty("highlights");
  for (const patch of [
    { css: "x" },
    { source: "private" },
    { base: "word" },
    { theme: "mono" },
    { version: 2 },
    { code: "js" },
    { links: "script" },
    { tables: "csv" },
    { lineNumbers: 1 },
    { name: " " },
    { name: "x".repeat(61) },
    { showFilename: undefined },
  ]) {
    expect(parsePreset({ ...base, ...patch })).toBeUndefined();
  }
});
it.each(generalProfiles)("reproduces the %s defaults", async (profile) => {
  const normal = await convert(source, "markdown", "", profile);
  const customized = await convert(source, "markdown", "", profile, {
    preset: presetFor(profile, {}, "A"),
  });
  expect(customized.html).toBe(normal.html);
  expect(customized.text).toBe(normal.text);
  expect(customized.tables).toEqual(normal.tables);
});
it("keeps preset rendering independent of warm cache and unformatted representations", async () => {
  const run = createConverter();
  const preset = {
    ...base,
    code: "plain",
    links: "inline-url",
    headings: "bold",
    tables: "tsv",
    protectIndent: true,
    lineNumbers: false,
  } as const;
  const before = availableOutput(await run(source, "markdown", "", "email"))!;
  const out = availableOutput(await run(source, "markdown", "", "email", { preset }))!;
  expect(out.html).toContain("<strong>Top</strong>");
  expect(out.html).toContain("docs (https://example.com)");
  expect(out.html).toContain("A\tB\n'=1+2\t3");
  expect(out.html).not.toContain("aria-hidden");
  expect(parsePreset({ ...preset, lineNumbers: true })).toBeUndefined();
  expect(out.html).toContain("\u00a0\u00a0const");
  expect(out.html).not.toContain("shiki");
  expect(outputQuality(out).changes.map((c) => c.key)).toEqual([
    "asTsv",
    "asCodeText",
    "asUrl",
    "asBold",
    "asIndent",
  ]);
  expect(out.text).toBe(before.text);
  expect(out.tables).toEqual(before.tables);
  expect(availableOutput(await run(source, "markdown", "", "email"))?.html).toBe(before.html);
});
it("protects indentation in highlighted output and preserves code text", async () => {
  const out = await convert("  const n = 42;", "code", "javascript", "email", {
    preset: { ...base, protectIndent: true, lineNumbers: true },
  });
  expect(out.html).toContain('aria-hidden="true"');
  expect(out.html).toContain("shiki");
  expect(out.html).toContain("\u00a0\u00a0");
  expect(out.text).toBe("  const n = 42;");
});
it("preserves nested code and quote formatting when removing a preset link target", async () => {
  const md = "# Top\n\n> [link](#top)\n>\n> ```js filename=app.js\n> const n = 42;\n> ```";
  const out = await convert(md, "markdown", "", "email", {
    preset: { ...base, links: "inline-url" },
  });
  const result = selectionRenderer(out, md)(selectionRows(out).slice(1), new Map([["#top", ""]]));
  expect(result?.html).toContain("blockquote");
  expect(result?.html).toContain("app.js");
  expect(result?.html).toContain("shiki");
  expect(result?.html).not.toContain("#top");
});
