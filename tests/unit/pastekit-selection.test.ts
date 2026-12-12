import { expect, it } from "vitest";
import { convertedOutput as convert } from "../fixtures/pastekit";
import {
  missingLinks,
  replacements,
  section,
  selectionRenderer,
  selectionRows,
} from "../../src/lib/pastekit/selection";
import { parseMarkdown } from "../../src/lib/converter/markdown";
import { renderPlainText } from "../../src/lib/converter/renderers/plain-text";

it("tracks links in both directions, including escaped duplicate headings and nested blocks", async () => {
  const source =
    "# 한글\n\n> [inside](#한글-1)\n\n# 한글\n\n- [first](#한글)\n- [nested](#nested)\n- [unresolved](#absent)\n\n> ## Nested";
  const out = await convert(source, "markdown", "");
  const rows = selectionRows(out);
  const picked = new Set([rows[1].block.id, rows[3].block.id]);
  const excluded = missingLinks(rows, picked);
  expect([...excluded.values()].map((r) => r.index)).toEqual([2, 0, 4]);
  expect(out.html).not.toContain("data-block");
  expect(out.diagnostics.map((d) => d.code)).toEqual(["unresolved-link"]);
  expect(replacements(excluded, "absolute", "https://user:pass@example.org")).toBeUndefined();
  expect(replacements(excluded, "absolute", "javascript:foo")).toBeUndefined();
  expect([
    ...replacements(excluded, "absolute", "https://example.org/doc#old")!.values(),
  ]).toContain("https://example.org/doc#nested");
  for (const target of excluded.values()) picked.add(target.block.id);
  expect(missingLinks(rows, picked).size).toBe(0);
});

it("limits a section to its next peer and preserves whole nested containers", async () => {
  const source = "# A\n\n## B\n\n- C\n  - D\n\n## E\n\n# F\n\nTail";
  const out = await convert(source, "markdown", "");
  const rows = selectionRows(out);
  expect(section(rows, 0).map((r) => r.index)).toEqual([0, 1, 2, 3]);
  expect(section(rows, 1).map((r) => r.index)).toEqual([1, 2]);
  expect(section(rows, 4).map((r) => r.index)).toEqual([4, 5]);
  expect(section(rows, 2)).toEqual([]);
});

it("uses the table's original index even after a nested table and keeps spreadsheet data separate", async () => {
  const source = "> A|B\n> ---|---\n> x|y\n\nC|D\n---|---\n=1+2|\n\nE|F\n---|---\n-2|@x";
  const out = await convert(source, "markdown", "");
  const rows = selectionRows(out);
  const render = selectionRenderer(out, source);
  expect(render(rows, new Map())?.tsv).toBeUndefined();
  const selection = render(rows.slice(1), new Map())!;
  expect(selection.tsv).toBe("C\tD\n'=1+2\t\n\nE\tF\n-2\t'@x");
  expect(selection.text).toContain("=1+2");
  expect(selection.html).not.toContain("blockquote");
});
it("changes only link tokens and reapplies TSV escaping after label-only conversion", () => {
  const source = "A|B\n---|---\n[=SUM](#top)|literal (#top)\n\n# Top";
  const { tokens, roots } = parseMarkdown(source, []);
  const tables: string[] = [];
  const input = tokens.slice(0, roots[1]);
  expect(renderPlainText(input, tables, new Map([["#top", ""]]))).toBe(
    "A\tB\n=SUM\tliteral (#top)",
  );
  expect(tables).toEqual(["A\tB\n'=SUM\tliteral (#top)"]);
  expect(renderPlainText(input)).toContain("=SUM (#top)");
});

it.each([true, false])(
  "resolves heading links independently of fallback URL insertion (forward: %s)",
  async (forward) => {
    const heading = "# [Title](missing)";
    const jump = "[jump](#title)";
    const source = (forward ? [jump, heading] : [heading, jump]).join("\n\n");
    const out = await convert(source, "markdown", "");
    expect(out.html).toContain('<a href="#title">jump</a>');
    expect(out.html).toContain('<h1 id="title">Title (missing)</h1>');
    const rows = selectionRows(out);
    const target = rows[forward ? 1 : 0];
    expect(out.diagnostics).toEqual([{ code: "unresolved-link", blockId: target.block.id }]);
    expect(missingLinks(rows, new Set([rows[forward ? 0 : 1].block.id])).get("#title")).toBe(
      target,
    );
  },
);
