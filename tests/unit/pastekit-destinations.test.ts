import { expect, it } from "vitest";
import { convertedOutput as convert } from "../fixtures/pastekit";
import { alignColumns } from "../../src/lib/converter/renderers/columns";
import { outputQuality } from "../../src/lib/pastekit/quality";
import { selectionRows, selectionRenderer } from "../../src/lib/pastekit/selection";

const table = "A|B\n---|---\n한|<x>\n👩‍💻|=5";
it("aligns CJK, emoji and combining marks without unbounded padding", () => {
  expect(alignColumns(["가\tx", "👩‍💻\ty", "e\u0301\tz", "🇰🇷\tw"])).toBe(
    "가 | x\n👩‍💻 | y\ne\u0301  | z\n🇰🇷 | w",
  );
  expect(
    alignColumns(["a".repeat(1000) + "\tb", ...Array<string>(100).fill("c\td")]).length,
  ).toBeLessThan(2000);
});
it("keeps text and protected TSV independent of the portable HTML", async () => {
  const source = [
    "# Title",
    "[Docs](https://example.org/?a=1&b=2)",
    "> - One\n>   - Two",
    table,
    "~~~js\n  let x = 1\n~~~",
  ].join("\n\n");
  const base = await convert(source, "markdown", "");
  const out = await convert(source, "markdown", "", "portable");
  expect(out.text).toEqual(base.text);
  expect(out.tables).toEqual(base.tables);
  expect(out.tables[0]).toContain("'=5");
  expect(out.html).not.toMatch(/<a |<ul|<table|<blockquote|<x>|shiki/);
  expect(out.html).toContain("<strong>Title</strong>");
  expect(out.html).toContain("Docs (https://example.org/?a=1&amp;b=2)");
  expect(out.html).toContain("&gt; - One\n&gt;   - Two");
  expect(out.html).toContain("A  | B\n한 | &lt;x&gt;\n👩‍💻 | =5");
  expect(outputQuality(out).changes.map((x) => x.key)).toEqual([
    "asPlain",
    "asMono",
    "asUrl",
    "asBold",
    "asMarkers",
    "asIndent",
  ]);
});
it("rewrites only selected portable links across HTML, text and TSV", async () => {
  const source = "# Title\n\nA|B\n---|---\n[Jump](#title)|#title";
  const out = await convert(source, "markdown", "", "portable");
  const render = selectionRenderer(out, source);
  const result = render(
    selectionRows(out).slice(1),
    new Map([["#title", "https://example.org/#title"]]),
  )!;
  for (const value of [result.html, result.text, result.tsv])
    expect(value).toContain("Jump (https://example.org/#title)");
  expect(result.tsv).toContain("\t#title");
});
it("keeps Word code indentation in rich copies without changing the source", async () => {
  const code = "function f() {\n\treturn 1;\n}";
  const out = await convert(code, "code", "javascript", "word", { lineNumbers: true });
  expect(out.html).toContain("\u00a0".repeat(4) + "return 1;");
  expect(out.html).not.toContain("shiki");
  expect(out.text).toBe(code);
  expect(out.blocks[0].codeText).toBe(code);
});
it("preserves semantic document structure and applies destination-specific styles", async () => {
  const source = "# Title\n\n[Manual](https://example.org)\n\n- first\n  - second\n\n" + table;
  for (const id of ["gmail", "googleDocs", "word"] as const) {
    const { html } = await convert(source, "markdown", "", id);
    expect(html).toMatch(/<h1[^>]*>Title<\/h1>/);
    expect(html).toContain('border="1"');
    expect(html).toContain('href="https://example.org"');
    expect(html.match(/<ul/g)).toHaveLength(2);
    expect(html).toContain(
      {
        gmail: "text-decoration:underline",
        googleDocs: "padding-left:18pt",
        word: "page-break-after:avoid",
      }[id],
    );
  }
});
it("escapes nested portable content and preserves emphasis on edited links", async () => {
  const source = "# Title\n\n[**Jump**](#title) #title\n\n> # <x>\n>\n> ~~~js\n>   call();\n> ~~~";
  const out = await convert(source, "markdown", "", "portable");
  expect(out.html).toContain("&gt; <strong>&lt;x&gt;</strong>");
  expect(out.html).toContain("\u00a0\u00a0call();");
  const edited = selectionRenderer(out, source)(
    selectionRows(out).slice(1, 2),
    new Map([["#title", ""]]),
  )!;
  expect(edited.html).toContain("<strong>Jump</strong> #title");
});
