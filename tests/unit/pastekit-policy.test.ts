import { baseProfiles } from "../../src/lib/converter/destinations";
import { createHash } from "node:crypto";
import { it, expect } from "vitest";
import { convert, availableOutput } from "../../src/lib/converter";
import { parseMarkdown } from "../../src/lib/converter/markdown";
import { renderHtml } from "../../src/lib/converter/renderers/html";
import { policies, type DestinationPolicy } from "../../src/lib/converter/profiles";
import { outputQuality } from "../../src/lib/pastekit/quality";
import { markdownCases } from "../fixtures/pastekit";

// Captured with v1.6.0 before extracting the destination rules.
const baseline = {
  universal: "4287605cc16065627b54b6aa6c1d8dcb4f83f9d5266e61aa93eb49803a247124",
  email: "f9d412348d3d51472cc550ccf3ab9d9fa561043d3ebd99b70e6365a53c3428cc",
  document: "7b74b15244bb7420e91ff15446cea4faaad676d38fc87489a6648e2eb5f71fc2",
};
for (const profile of baseProfiles)
  it("keeps the v1.6 byte contract for " + profile, async () => {
    const hash = createHash("sha256");
    for (const source of [
      ...markdownCases.map((row) => row[1]),
      "# Header\n\n[go](#header)\n\nA|B\n:--|--:\nx|=1\n\n~~~js file=a.js\n  return 42;\n~~~",
    ]) {
      const { html, text, tables, fragments } = await convert(source, "markdown", "", profile, {
        lineNumbers: true,
      });
      hash.update(JSON.stringify([html, text, tables, fragments]));
    }
    expect(hash.digest("hex")).toBe(baseline[profile]);
  });

const source =
  "# Overview\n\n[**Manual**](https://example.org/?x=1&y=2)\n\n> A|B\n> ---|---\n> =1|<unsafe>\n\n~~~js\nconst n = 1;\n~~~";
it("renders restricted policies without mutating shared tokens or dropping table context", async () => {
  const doc = parseMarkdown(source, []);
  const output = availableOutput(await convert(source, "markdown", ""))!;
  const parts = output.fragments!.map((f) => f.text);
  const policy: DestinationPolicy = {
    ...policies.email,
    capabilities: { tables: "tsv", links: "inline-url", headings: "bold", code: "mono" },
  };
  const { html, fragments } = await renderHtml(doc, parts, [], policy, { lineNumbers: true });
  expect(html).toContain("<p><strong>Overview</strong></p>");
  expect(html).toContain("<strong>Manual</strong> (https://example.org/?x=1&amp;y=2)");
  expect(html).not.toMatch(/<a |<table|shiki|<unsafe>/);
  expect(html).toContain("'=1\t&lt;unsafe&gt;");
  expect(html).toContain("aria-hidden");
  expect(html.slice(fragments[2].start, fragments[2].end)).toMatch(/<blockquote[^>]*>\s*<pre>/);
  const plain = await renderHtml(
    doc,
    parts,
    [],
    { ...policy, capabilities: { ...policy.capabilities, tables: "plain", code: "plain" } },
    { lineNumbers: true },
  );
  expect(plain.html).toContain("=1 | &lt;unsafe&gt;");
  expect(plain.html).not.toContain("aria-hidden");
  expect((await renderHtml(doc, parts, [], policies.universal, {})).html).toBe(output.html);
  const advice = outputQuality({ ...output, html }, policy);
  expect(advice.risks).toEqual([]);
  expect(advice.changes.map((c) => c.key)).toEqual(["asTsv", "asMono", "asUrl", "asBold"]);
});
it("does not predict losses for absent features or uncolored code", async () => {
  const result = availableOutput(
    await convert("plain", "code", "js", "universal", { theme: "mono" }),
  )!;
  expect(outputQuality(result)).toEqual({ risks: [], changes: [] });
});
