import { expect, it, vi } from "vitest";
import { convertedOutput as convert } from "../fixtures/pastekit";
import { SnippetCache } from "../../src/lib/highlighter/cache";
import { languageFromFilename, searchLanguages } from "../../src/lib/highlighter/language-search";
import * as snippet from "../../src/lib/highlighter/snippet";

it("looks up aliases, file paths, suffixes and language names", () => {
  expect(searchLanguages("C++")[0].id).toBe("cpp");
  expect(searchLanguages("py")[0].id).toBe("python");
  expect(searchLanguages("src/index.TSX")[0].id).toBe("tsx");
  expect(searchLanguages(".hpp")[0].id).toBe("cpp");
  expect(languageFromFilename("scripts/한글.py")).toBe("python");
  expect(languageFromFilename("file.unknown")).toBeUndefined();
  expect(searchLanguages("no such language")).toEqual([]);
});
it("preserves Markdown code when styling filename, ranges and line numbers", async () => {
  const code = "  const x = 1;\n\n\treturn x;";
  const source = '~~~js filename="a & b.js" {1,3-4}\n' + code + "\n~~~";
  const result = await convert(source, "markdown", "", "universal", {
    lineNumbers: true,
    theme: "github-dark",
  });
  expect(result.text).toBe(code);
  expect(result.html).toContain("a &amp; b.js");
  expect(result.html).toContain("github-dark");
  expect(result.html.match(/aria-hidden="true"/g)).toHaveLength(3);
  expect(result.html.match(/background-color:#3e3522/g)).toHaveLength(2);
  const plain = await convert(source, "markdown", "", "universal", {
    theme: "mono",
    showFilename: false,
  });
  expect(plain.html).not.toContain("a &amp; b.js");
  expect(plain.html).not.toContain("shiki");
  expect(plain.text).toBe(code);
});
it("infers a language from a fence filename only without an explicit language", async () => {
  const result = await convert('~~~filename="lib.py" {2}\na\nb\n~~~', "markdown", "");
  expect(result.html).toContain("shiki");
  expect(result.html).toContain("lib.py");
  expect(result.html).toContain("background-color:#fff1b8");
  const literal = await convert("~~~txt file=lib.py\n<tag>\n~~~", "markdown", "");
  expect(literal.html).not.toContain("shiki");
  expect(literal.html).toContain("&lt;tag&gt;");
});
it("never adds presentation metadata to plain code", async () => {
  const source = "\tx\r\n\r\n  z\r\n";
  const options = { filename: "<b>name</b>&.ts", lineNumbers: true, highlights: "2" };
  const result = await convert(source, "code", "auto", "email", options);
  expect(result.text).toBe(source);
  expect(result.html).toContain("shiki");
  expect(result.html).not.toContain("<b>");
  expect(result.html).toContain("&amp;.ts");
  expect((await convert(source, "code", "", "email", options)).html).not.toContain("shiki");
});
it("evicts the least recently used entry and limits total storage", () => {
  const cache = new SnippetCache(2, 8);
  cache.set("a", "1");
  cache.set("b", "2");
  cache.get("a");
  cache.set("c", "3");
  expect(cache.get("b")).toBeUndefined();
  expect(cache.get("a")).toBe("1");
  cache.set("d", "123456");
  expect(cache.get("a")).toBeUndefined();
  cache.set("e", "12345678");
  expect(cache.get("e")).toBeUndefined();
  cache.clear();
  expect(cache.get("d")).toBeUndefined();
});
it("reuses tokens across destinations and decorations, isolates languages and themes", async () => {
  const cache = new SnippetCache();
  const spy = vi.spyOn(snippet, "highlightSnippet");
  try {
    const source = "~~~js\nlet a;\n~~~\n\n~~~js\nlet b;\n~~~";
    await convert(source, "markdown", "", "universal", { cache });
    await convert("Title\n\n" + source, "markdown", "", "universal", { cache });
    expect(spy).toHaveBeenCalledTimes(2);
    await convert(source.replace("let b", "let c"), "markdown", "", "universal", { cache });
    expect(spy).toHaveBeenCalledTimes(3);
    await convert("let a;\n", "code", "javascript", "email", { cache });
    await convert("let a;\n", "code", "ts", "email", { cache });
    await convert("let a;\n", "code", "js", "email", { cache, lineNumbers: true });
    await convert("let a;\n", "code", "js", "email", { cache, highlights: "1" });
    await convert("let a;\n", "code", "js", "email", { cache, theme: "github-dark" });
    expect(spy).toHaveBeenCalledTimes(5);
    const styled = await convert("let a;\n", "code", "js", "email", {
      cache,
      lineNumbers: true,
      highlights: "1",
    });
    expect(styled.html).toContain('aria-hidden="true"');
    expect(styled.html).toContain("background-color:#fff1b8");
    expect(styled.html).toContain("Courier New");
    expect(styled.html).not.toContain("pastekit-style");
    expect(spy).toHaveBeenCalledTimes(5);
  } finally {
    spy.mockRestore();
  }
});
it("does not cache cancelled work", async () => {
  const cache = new SnippetCache();
  const controller = new AbortController();
  const spy = vi.spyOn(snippet, "highlightSnippet").mockImplementationOnce(async () => {
    controller.abort();
    return "obsolete";
  });
  try {
    await expect(
      convert("abc", "code", "js", "universal", { signal: controller.signal, cache }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect((await convert("abc", "code", "js", "universal", { cache })).html).not.toContain(
      "obsolete",
    );
    expect(spy).toHaveBeenCalledTimes(2);
  } finally {
    spy.mockRestore();
  }
});
it("keeps full, escaped output beyond per-block limits", async () => {
  for (const source of [
    "<x>" + "a".repeat(4094),
    "<x>\n" + "a\n".repeat(2000),
    "<x>\n" + ("가".repeat(100) + "\n").repeat(300),
  ]) {
    const result = await convert(source, "code", "js", "document", { lineNumbers: true });
    expect(result.text).toBe(source);
    expect(result.html).toContain("&lt;x&gt;");
    expect(result.diagnostics).toContainEqual({ code: "large-code", blockId: "b0" });
    expect(result.html).not.toContain("aria-hidden");
  }
});

it.each(["// a\rlet b=2\rc()", "// a\r\nlet b=2\rc()\n"])(
  "numbers and highlights CR-delimited lines without changing the plain source: %j",
  async (source) => {
    const options = { lineNumbers: true, highlights: "2" };
    const result = await convert(source, "code", "javascript", "universal", options);
    const lf = await convert(
      source.replace(/\r\n?/g, "\n"),
      "code",
      "javascript",
      "universal",
      options,
    );
    expect(result.text).toBe(source);
    expect(result.html).toContain("shiki");
    expect(result.html.match(/aria-hidden="true"/g)).toHaveLength(3);
    expect(result.html.match(/background-color:#fff1b8/g)).toHaveLength(1);
    expect(result.html).toBe(lf.html);
  },
);
