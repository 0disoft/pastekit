import { blockLocations, selectedContent, type BlockLocation } from "./fragments";
import { policies } from "../converter/profiles";
import { presetPolicy } from "../converter/preset";
import { portableHtml, presetPart } from "../converter/renderers/html";
import type { ConversionResult, Fragment } from "../converter/types";
import { documentBase } from "../converter/links";
import { parseMarkdown } from "../converter/markdown";
import { renderPlainText } from "../converter/renderers/plain-text";

export type Row = BlockLocation & {
  part: Fragment;
  index: number;
  type: "code" | "table" | "body";
};
export type LinkMode = "keep" | "label" | "absolute";

export function selectionRows(output: ConversionResult): Row[] {
  const byId = blockLocations(output);
  return (output.fragments ?? []).map((part, index) => {
    const location = byId.get(part.blockId)!;
    const { block } = location;
    return {
      part,
      ...location,
      index,
      type:
        block.tableIndex !== undefined ? "table" : block.codeText !== undefined ? "code" : "body",
    };
  });
}

export function section(rows: Row[], start: number) {
  const level = rows[start].block.headingLevel;
  if (!level) return [];
  let end = start + 1;
  while (end < rows.length && (rows[end].block.headingLevel ?? Infinity) > level) end++;
  return rows.slice(start, end);
}

export function missingLinks(rows: Row[], selected: ReadonlySet<string>) {
  const targets = new Map<string, Row>();
  const missing = new Map<string, Row>();
  for (const row of rows) for (const id of row.block.anchors ?? []) targets.set(id, row);
  for (const { block } of rows) {
    if (!selected.has(block.id)) continue;
    for (const href of block.references ?? []) {
      // Only validated internal links reach references.
      const target = targets.get(decodeURIComponent(href.slice(1)));
      if (target && !selected.has(target.block.id)) missing.set(href, target);
    }
  }
  return missing;
}

export function replacements(missing: ReadonlyMap<string, Row>, mode: LinkMode, baseUrl: string) {
  const links = new Map<string, string>();
  if (!missing.size || mode === "keep") return links;
  const base = documentBase(baseUrl);
  if (mode === "absolute" && !base) return;
  for (const href of missing.keys())
    links.set(href, mode === "absolute" ? new URL(href, base).href : "");
  return links;
}

// Only process HTML from the converter. Do not rewrite matching strings in
// code, titles or ordinary prose. Preserve child formatting when unlinking.
function adjustHtml(html: string, links: ReadonlyMap<string, string>) {
  const template = document.createElement("template");
  template.innerHTML = html;
  for (const a of template.content.querySelectorAll("a[href]")) {
    const url = links.get(a.getAttribute("href")!);
    if (url === undefined) continue;
    if (url) a.setAttribute("href", url);
    else {
      while (a.firstChild) a.before(a.firstChild);
      a.remove();
    }
  }
  return template.innerHTML;
}

// Normal selection only slices the completed result. For edited anchors,
// reuse the document context for text/TSV rather than parsing isolated lines.
export function selectionRenderer(output: ConversionResult, source: string, baseUrl?: string) {
  let parsed: ReturnType<typeof parseMarkdown> | undefined;
  return (rows: Row[], links: ReadonlyMap<string, string>) => {
    if (!rows.length || rows.some((row) => row.revision !== output.sourceRevision)) return;
    const edits = new Map<string, { html: string; text: string }>();
    const tables: string[] = [];
    for (const { block, htmlRange, index } of rows) {
      if (links.size && block.references?.some((href) => links.has(href))) {
        parsed ??= parseMarkdown(source, [], baseUrl);
        const { tokens, roots } = parsed;
        const safe: string[] = [];
        const items = tokens.slice(roots[index], roots[index + 1]);
        const plain = renderPlainText(items, safe, links);
        const policy = output.preset ? presetPolicy(output.preset) : policies[output.profile];
        const original = output.html.slice(htmlRange!.start, htmlRange!.end);
        const inline = policy.capabilities.links === "inline-url";
        let html = original;
        if (policy.capabilities.textContainers) html = portableHtml(items, links, policy);
        else if (inline || policy.capabilities.tables !== "html")
          html = presetPart(items, policy, links, original);
        edits.set(block.id, { html: inline ? html : adjustHtml(html, links), text: plain });
        if (block.tableIndex !== undefined) tables.push(safe[0]);
      } else if (block.tableIndex !== undefined) {
        tables.push(output.tables[block.tableIndex]);
      }
    }
    return {
      ...selectedContent(output, new Set(rows.map((r) => r.block.id)), edits)!,
      tsv: tables.length === rows.length ? tables.join("\n\n") : undefined,
    };
  };
}
