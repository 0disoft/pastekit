import { it, expect, vi } from "vitest";
import { convert, availableOutput, profiles } from "../../src/lib/converter";
import { parser } from "../../src/lib/converter/markdown";
import { parseInput } from "../../src/lib/pastekit/input";

it("blocks only beyond the UTF-8 limit and never exports source-only references", async () => {
  const lead = "# 보고서\n\n[unused]: https://example.org/private\n\n";
  const source = lead + "a".repeat(1048576 - Buffer.byteLength(lead));
  const normal = await convert(source, "markdown", "");
  expect(normal.html.state).toBe("ready");
  expect(JSON.stringify(normal)).not.toContain("private");
  const blocked = await convert(source + "x", "markdown", "");
  expect(blocked.contractVersion).toBe(1);
  expect(blocked.sourceRevision).not.toBe(normal.sourceRevision);
  expect(blocked.stats.sourceBytes).toBe(1048577);
  expect(blocked.stats.htmlBytes).toBe(0);
  expect(blocked.diagnostics).toEqual([{ code: "large-document" }]);
  expect(blocked.html).not.toHaveProperty("value");
  expect(blocked.text).not.toHaveProperty("value");
  expect(availableOutput(blocked)).toBeUndefined();
  expect(JSON.stringify(blocked)).not.toContain("private");
});

it("blocks parser failure and allows a later retry", async () => {
  const mock = vi.spyOn(parser, "parse").mockImplementationOnce(() => {
    throw new Error("private");
  });
  try {
    const result = await convert("private", "markdown", "");
    expect(result.text.state).toBe("blocked");
    expect(result.html.state).toBe("blocked");
    expect(result.diagnostics).toEqual([{ code: "conversion-failed" }]);
    expect(JSON.stringify(result)).not.toContain("private");
    expect((await convert("retry", "markdown", "")).html.state).toBe("ready");
  } finally {
    mock.mockRestore();
  }
});

it("maps warnings to line ranges and degrades only affected formats and tables", async () => {
  const code = await convert("x".repeat(4097), "code", "js");
  expect(code.html.state).toBe("degraded");
  expect(code.text.state).toBe("ready");
  const r = await convert(
    "A|B\n-| -\n[ref](../guide)|y\n\nC|D\n-| -\nx|y\n\n~~~unknown\na\n~~~",
    "markdown",
    "",
  );
  expect(r.tables.map((t) => t.state)).toEqual(["degraded", "ready"]);
  expect(r.blocks.map((b) => [b.startLine, b.endLine])).toEqual([
    [1, 3],
    [5, 7],
    [9, 11],
  ]);
  expect(r.diagnostics.map((d) => d.blockId)).toEqual([r.blocks[0].id, r.blocks[2].id]);
  expect(r.text.issues.map((i) => i.code)).toEqual(["unresolved-link"]);
});

for (const profile of profiles)
  it(profile + " resolves the same links in all outputs", async () => {
    const input = "A|B\n-| -\n[ref][r]|[**file**](/path)\n\n[r]: ../guide?q=1#test";
    const unbased = await convert(input, "markdown", "", profile);
    expect(unbased.hasRelativeLinks).toBe(true);
    expect(availableOutput(unbased)?.html).not.toContain("<a ");
    expect(availableOutput(unbased)?.html).toContain(
      profile === "portable" ? "file (/path)" : "<strong>file</strong> (/path)",
    );
    const result = await convert(input, "markdown", "", profile, {
      baseUrl: "https://example.org/a/b/readme.md",
    });
    expect(result.html.state).toBe("ready");
    const output = availableOutput(result)!;
    for (const value of [output.html, output.text, output.tables[0]]) {
      expect(value).toContain("https://example.org/a/guide?q=1#test");
      expect(value).toContain("https://example.org/path");
    }
  });

it("resolves only real headings and keeps supported absolute addresses", async () => {
  const r = await convert(
    "[go](#한글) [a](#demo-1) [bad](#absent) [bad](#%FF) [url](https://example.org) <x@example.org>\n\n# 한글\n\n# Demo\n\n# Demo",
    "markdown",
    "",
  );
  const html = availableOutput(r)!.html;
  expect(html).toContain('id="한글"');
  expect(html).toContain('id="demo-1"');
  expect(html).not.toContain('href="#absent"');
  expect(html).toContain('href="mailto:x@example.org"');
  expect(html).toContain('href="https://example.org"');
  expect(r.diagnostics).toHaveLength(2);
});

it.each([
  "file:///tmp/",
  "javascript:alert(1)",
  "http://user:password@example.org/",
  "//host/",
  "bad",
])("does not guess paths with base %s", async (baseUrl) => {
  const r = await convert("[x](../file) [y](//host/path) [z](/abs)", "markdown", "", "universal", {
    baseUrl,
  });
  expect(r.html.state).toBe("degraded");
  expect(availableOutput(r)?.html).not.toContain("href=");
});
it("restores old sessions without inventing a base URL", () => {
  const old = {
    source: "[x](./x)",
    mode: "markdown",
    language: "javascript",
    filename: "",
    highlights: "",
  };
  expect(parseInput(JSON.stringify(old))).toEqual(old);
  expect(() => parseInput(JSON.stringify({ ...old, baseUrl: 1 }))).toThrow("Invalid session");
});

it.each(profiles)(
  "keeps URL login fields out of %s output and link diagnostics",
  async (profile) => {
    const host = "account:private-token@example.org/doc";
    const source = [
      "[**guide**](https://" + host + ")",
      "# <http://" + host + ">",
      "A|B\n---|---\n[spec](//" + host + ")|[download](ftp://" + host + ")",
    ].join("\n\n");
    const report = await convert(source, "markdown", "", profile, {
      baseUrl: "https://example.org/",
    });
    const out = availableOutput(report)!;
    expect(out.text).toContain("guide");
    expect(out.text).toContain("http://example.org/doc");
    expect(out.tables).toEqual(["A\tB\nspec\tdownload"]);
    expect(out.html).not.toContain("href=");
    expect(report.diagnostics.filter((d) => d.code === "unresolved-link")).toHaveLength(4);
    expect(JSON.stringify(report)).not.toMatch(/account|private-token/);
  },
);

it("preserves mailbox links and @ outside the URL authority", async () => {
  const report = await convert(
    "[mail](mailto:editor@example.org) [profile](https://example.org/@editor)",
    "markdown",
    "",
  );
  const html = availableOutput(report)!.html;
  expect(html).toContain('href="mailto:editor@example.org"');
  expect(html).toContain('href="https://example.org/@editor"');
});
