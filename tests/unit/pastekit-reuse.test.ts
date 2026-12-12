import { expect, it, vi } from "vitest";
import { createConverter, convert, profiles } from "../../src/lib/converter";
import { SnippetCache } from "../../src/lib/highlighter/cache";
import { pack, unpack } from "../../src/lib/pastekit/worker-report";
import { parser, parseMarkdown } from "../../src/lib/converter/markdown";
import { reusableParagraphs } from "../../src/lib/converter/reuse";

it("reuses moved paragraphs only after resolving references and titles", () => {
  const a = 'alpha\n\n[doc][ref]\n\nomega\n\n[ref]: https://example.org/ "A"';
  const b = 'new\n\nomega\n\nalpha\n\n[doc][ref]\n\n[ref]: https://example.org/ "B"';
  expect(reusableParagraphs(parseMarkdown(a, []), parseMarkdown(b, []), a, b)).toEqual(
    new Map([
      [1, 2],
      [2, 0],
    ]),
  );
});

it("bypasses token lookup for unchanged rendered code and invalidates on options and code edits", async () => {
  const cache = new SnippetCache();
  const get = vi.spyOn(cache, "get");
  const run = createConverter();
  const source = "~~~js filename=demo.js\nconst a=1;\n~~~\n\n";
  const first = await run(source + "a", "markdown", "", "universal", { cache });
  expect(first.rendering?.coloredCode).toBe(1);
  expect(get).toHaveBeenCalledOnce();
  const second = await run(source + "b", "markdown", "", "universal", { cache });
  expect(second.rendering).toEqual(first.rendering);
  expect(get).toHaveBeenCalledOnce();
  await run(source + "c", "markdown", "", "universal", { cache, lineNumbers: true });
  expect(get).toHaveBeenCalledTimes(2);
  await run(source.replace("a=1", "b=2") + "c", "markdown", "", "universal", {
    cache,
    lineNumbers: true,
  });
  expect(get).toHaveBeenCalledTimes(3);
});

it.each(profiles)("matches cold %s output across changes to document context", async (profile) => {
  const run = createConverter();
  const base =
    "# Head\n\n[go](#head)\n\n[ref][r]\n\nA|B\n---|---\nx|y\n\n~~~text\n  hello\n~~~\n\n[r]: https://example.org/a";
  for (const source of [
    base,
    base.replace("Head", "Other").replace("/a", "/b"),
    "C|D\n---|---\n2|3\n\n" + base,
    base.replace("hello", "bye"),
    base.replace("~~~text", "~~~missing-language"),
  ]) {
    const warm = await run(source, "markdown", "", profile);
    const cold = await convert(source, "markdown", "", profile);
    expect(warm).toEqual({ ...cold, sourceRevision: warm.sourceRevision });
  }
});

it("round-trips worker reports with nested blocks, diagnostics and empty fragments", async () => {
  const source = "> - item\n\n![](x)\n\n" + "한글 😀\n\n---\n\n".repeat(80);
  const report = await convert(source, "markdown", "");
  const wire = pack(report);
  expect(JSON.stringify(wire).length).toBeLessThan(JSON.stringify(report).length);
  expect(unpack(structuredClone(wire))).toEqual(report);
  const code = await convert("hello", "code", "text");
  expect(pack(code)).toBe(code);
});

it("renders only the edited paragraph and rebuilds fragment offsets", async () => {
  const run = createConverter();
  const source = "first\n\nsecond\n\nthird";
  await run(source, "markdown", "");
  const render = vi.spyOn(parser.renderer, "render");
  try {
    const result = await run(source.replace("second", "longer **paragraph**"), "markdown", "");
    expect(render).toHaveBeenCalledOnce();
    const last = result.fragments!.at(-1)!;
    if (result.html.state === "blocked") throw Error("blocked");
    expect(result.html.value.slice(last.start, last.end)).toContain("third</p>");
  } finally {
    render.mockRestore();
  }
});
