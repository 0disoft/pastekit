import { expect, it, vi } from "vitest";
import { availableOutput, convert, createConverter, profiles } from "../../src/lib/converter";
import { parser } from "../../src/lib/converter/markdown";
import { lineRange, selectedContent } from "../../src/lib/pastekit/fragments";

const source = [
  "# 🧩 문서",
  "> Nested\n>\n> - one\n> - two",
  "a | b\n:-- | --:\n[docs][ref] | =5",
  "~~~js filename=dir/a.js\n  const n = 1;\n~~~",
  "[ref]: ../manual",
].join("\n\n");

it("reuses one parse across targets without leaking styles, warnings or link bases", async () => {
  // Compare renderer bytes independently of time-limited Shiki tokenization.
  // The fragment assembly tests below still exercise real syntax highlighting.
  const options = { theme: "mono", lineNumbers: true } as const;
  const session = createConverter();
  const spy = vi.spyOn(parser, "parse");
  try {
    const reports = await Promise.all(
      profiles.map((p) => session(source, "markdown", "", p, options)),
    );
    expect(spy).toHaveBeenCalledTimes(1);
    expect(reports[0].html.state).toBe("degraded");
    const resolved = await session(source, "markdown", "", "email", {
      baseUrl: "https://example.org/docs/",
    });
    expect(spy).toHaveBeenCalledTimes(2);
    expect(availableOutput(resolved)?.text).toContain("https://example.org/manual");
    expect(availableOutput(reports[0])?.text).not.toContain("example.org");
    await session(source + "!", "markdown", "");
    expect(spy).toHaveBeenCalledTimes(3);
    spy.mockRestore();
    for (const report of reports) {
      const fresh = await convert(source, "markdown", "", report.profile, options);
      expect(report).toEqual({ ...fresh, sourceRevision: report.sourceRevision });
    }
  } finally {
    spy.mockRestore();
  }
});

for (const profile of profiles)
  it("assembles whole blocks without re-parsing for " + profile, async () => {
    const output = availableOutput(
      await convert(source, "markdown", "", profile, { baseUrl: "https://example.org/docs/" }),
    )!;
    const ids = output.fragments!.map((f) => f.blockId);
    expect(ids).toHaveLength(4);
    expect(selectedContent(output, new Set(ids.reverse()))).toEqual({
      html: output.html,
      text: output.text,
    });
    const chosen = selectedContent(output, new Set([ids[1], ids[3]]))!;
    expect(chosen.html).toContain(
      profile === "portable"
        ? "docs (https://example.org/manual)"
        : profile === "gmail"
          ? '<a href="https://example.org/manual" style="color:#1155cc;text-decoration:underline">'
          : '<a href="https://example.org/manual">',
    );
    expect(chosen.html).not.toMatch(/blockquote|<pre|data-block/);
    expect(chosen.text).toBe("🧩 문서\n\na\tb\ndocs (https://example.org/manual)\t=5");
    expect(output.tables[0]).toContain("'=5");
    expect(selectedContent(output, new Set())).toBeUndefined();
  });

it("locates a multiline warning after non-BMP text", () => {
  const input = "😀\n\nhello\nworld\nother";
  expect(input.slice(...lineRange(input, 3, 4))).toBe("hello\nworld");
});

it("never exposes Markdown fragments for blocked conversions or standalone code", async () => {
  const session = createConverter();
  await session(source, "markdown", "");
  const blocked = await session("a".repeat(1048577), "markdown", "");
  expect(blocked.fragments).toBeUndefined();
  expect(availableOutput(blocked)).toBeUndefined();
  expect((await session(source, "code", "")).fragments).toBeUndefined();
});
