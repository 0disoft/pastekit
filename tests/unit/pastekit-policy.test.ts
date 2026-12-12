import {
  profiles,
  destinations,
  isOutputProfile,
  generalProfiles,
  services,
  bodyStyles,
} from "../../src/lib/converter/destinations";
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
  // Additional baselines captured with v1.11.0 before the registry change.
  portable: "433e2665d3aed614a3a80511abbdd1178df989a9155e01a2898b5806669eb2ec",
  gmail: "ca3c81806e19c733fc92948bf126c19eefc99e981bdf09b93c4f0c8fb0730113",
  googleDocs: "0e055870c533df4b797e4936a682202abbd13c8c4843e7c6a74b4d9d5595c97c",
  word: "d04f8a648669353cdf2ac8094dc02d23e93ceef924012b6566cdde7efe310a36",
};
for (const profile of profiles)
  it("keeps the existing byte contract for " + profile, async () => {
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
  const { html, fragments, rendering } = await renderHtml(doc, parts, [], policy, {
    lineNumbers: true,
  });
  expect(rendering).toMatchObject({ tsvTables: 1, monoCode: 1, expandedLinks: 1, boldHeadings: 1 });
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

it("keeps picker order, registered policies and preview styles in sync", () => {
  expect([...generalProfiles, ...services]).toEqual([
    "universal",
    "email",
    "document",
    "portable",
    "gmail",
    "googleDocs",
    "word",
  ]);
  expect(Object.keys(policies)).toEqual(profiles);
  for (const id of profiles) {
    const entry = destinations[id];
    expect(isOutputProfile(id)).toBe(true);
    expect(policies[id]).toMatchObject({
      id,
      group: entry.group,
      verification: entry.group === "service" ? "experimental" : "partial",
      label: "app:" + id,
      hint: id === "universal" ? "app:note" : "app:" + id + "Hint",
      presentation: { body: entry.body },
    });
    expect(bodyStyles[id]).toBe(entry.body);
  }
  for (const key of ["__proto__", "toString", "", "Word"]) expect(isOutputProfile(key)).toBe(false);
});

it("counts only appended addresses and actual conversions in nested portable content", async () => {
  const input = [
    "<https://example.org/> [link](https://example.org/)",
    "> # Nested\n>\n> - [item](https://a.com)\n>\n> ~~~js\n>   const n = 1;\n> ~~~",
    "A|B\n---|---\n[docs](https://x.io)|text",
    "~~~js\nfoo()\n~~~",
  ].join("\n\n");
  const report = await convert(input, "markdown", "", "portable");
  expect(report.contractVersion).toBe(1);
  const output = availableOutput(structuredClone(report))!;
  expect(output.rendering).toEqual({
    textTables: 1,
    tsvTables: 0,
    monoCode: 2,
    plainCode: 0,
    coloredCode: 0,
    protectedIndent: 1,
    expandedLinks: 3,
    boldHeadings: 1,
    markedContainers: 2,
  });
  expect(outputQuality(output)).toEqual({
    risks: [],
    changes: [
      { key: "asPlain", count: 1 },
      { key: "asMono", count: 2 },
      { key: "asUrl", count: 3 },
      { key: "asBold", count: 1 },
      { key: "asMarkers", count: 2 },
      { key: "asIndent", count: 1 },
    ],
  });
});

it("keeps mixed code fallback separate from color risks and supports earlier reports", async () => {
  const report = await convert(
    "~~~js\nconst n = 1;\n~~~\n\n~~~invalid-lang\nfoo\n~~~",
    "markdown",
    "",
  );
  const output = availableOutput(report)!;
  expect(output.rendering).toMatchObject({ coloredCode: 1, monoCode: 1, protectedIndent: 0 });
  expect(outputQuality(output)).toEqual({ risks: ["riskColor"], changes: [] });
  delete report.rendering;
  expect(outputQuality(availableOutput(report)!)).toEqual(outputQuality(output));
});
