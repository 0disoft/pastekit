import { expect, it, vi } from "vitest";
import { convertedOutput as convert, markdownCases } from "../fixtures/pastekit";

it("converts formatting, nested lists and tables to standalone HTML and readable text", async () => {
  const result = await convert(
    "# Title\n\n3. **Bold**\n   - [link](https://example.org)\n\nA|B\n---|---\nx|y",
    "markdown",
    "",
  );
  expect(result.html).toContain("<strong>Bold</strong>");
  expect(result.html).toContain('href="https://example.org"');
  expect(result.text).toBe("Title\n\n3. Bold\n  - link (https://example.org)\n\nA\tB\nx\ty");
});

it("escapes HTML, prevents active URLs and does not fetch remote images", async () => {
  const result = await convert(
    "<script>alert(1)</script>\n\n[x](javascript:alert(1)) ![alt](https://example.org/x.png)",
    "markdown",
    "",
  );
  expect(result.html).not.toMatch(/<script|<img|href=/);
  expect(result.html).toContain("&lt;script&gt;");
  expect(result.text).toContain("alt");
});

it("keeps code literal with and without a grammar", async () => {
  const source = '  const tag = "<iframe>";\n\t\n';
  for (const language of ["js", "unknown"]) {
    const result = await convert(source, "code", language);
    expect(result.text).toBe(source);
    expect(result.html).not.toContain("<iframe>");
    expect(result.html.includes("shiki")).toBe(language === "js");
  }
});

it.each(markdownCases)("%s", async (_name, source, text, fragment) => {
  const result = await convert(source, "markdown", "");
  expect(result.text).toBe(text);
  expect(result.html).toContain(fragment);
});

it("reports UTF-8 sizes and loss without leaking source content into diagnostics", async () => {
  const source = "![설명](img)\n\nA|B\n---|---\na|b\n\n~~~unknown\n<file>\n~~~";
  const { stats, diagnostics, html } = await convert(source, "markdown", "");
  expect(stats).toEqual({
    sourceBytes: Buffer.byteLength(source),
    htmlBytes: Buffer.byteLength(html),
    tables: 1,
    codeBlocks: 1,
  });
  expect(diagnostics).toEqual([
    { code: "image-alt-only", blockId: "b0" },
    { code: "unknown-language", language: "unknown", blockId: "b2" },
  ]);
  expect(html).toContain("&lt;file&gt;");
});

it("isolates concurrent conversions and handles explicit plain code", async () => {
  const [a, b] = await Promise.all([
    convert("~~~js\nlet a = 1;\n~~~", "markdown", ""),
    convert("\t<raw>\r\n", "code", ""),
  ]);
  expect(a.html).toContain("shiki");
  expect(b.text).toBe("\t<raw>\r\n");
  expect(b.diagnostics).toEqual([]);
  expect(b.stats.codeBlocks).toBe(1);
  expect(b.html).not.toContain("shiki");
});

it("returns safe code if syntax highlighting is unavailable and can retry", async () => {
  const snippet = await import("../../src/lib/highlighter/snippet");
  const highlighter = vi
    .spyOn(snippet, "highlightSnippet")
    .mockRejectedValueOnce(new Error("offline"));
  try {
    const source = "<b>literal</b>";
    const result = await convert(source, "code", "js");
    expect(result.text).toBe(source);
    expect(result.html).toContain("&lt;b&gt;literal&lt;/b&gt;");
    expect(result.diagnostics).toEqual([
      { code: "highlight-failed", language: "javascript", blockId: "b0" },
    ]);
    expect((await convert(source, "code", "js")).diagnostics).toEqual([]);
  } finally {
    highlighter.mockRestore();
  }
});

it("keeps plain text consistent and isolates profile styles across parallel conversions", async () => {
  const source = "# Demo\n\n|A|B|\n|---|---:|\n|1|2|\n\n~~~js\n  const x = 1;\n~~~";
  const [normal, email, doc] = await Promise.all(
    (["universal", "email", "document"] as const).map((profile) =>
      convert(source, "markdown", "", profile),
    ),
  );
  expect(email.text).toBe(normal.text);
  expect(doc.text).toBe(normal.text);
  expect(normal.html).toContain("system-ui");
  expect(normal.html).not.toContain("cellpadding");
  expect(email.html).toContain('cellpadding="6"');
  expect(email.html).toContain('bgcolor="#f3f5fa"');
  expect(email.html).toContain("text-align:right;border:");
  expect(doc.html).toContain("page-break-after:avoid");
  expect(doc.html).toContain("font-size:10pt");
  expect(doc.html).not.toContain("cellpadding");
  expect(email.stats.htmlBytes).toBe(Buffer.byteLength(email.html));
});
it("flags wide tables once and applies profile styling to unhighlighted code", async () => {
  const result = await convert(
    "a|b|c|d|e|f|g\n-|-|-|-|-|-|-\n1|2|3|4|5|6|7",
    "markdown",
    "",
    "email",
  );
  expect(result.diagnostics).toEqual([{ code: "wide-table", blockId: "b0" }]);
  const code = await convert("<a>", "code", "", "document");
  expect(code.html).toContain("font-size:10pt");
  expect(code.html).toContain("&lt;a&gt;");
});
