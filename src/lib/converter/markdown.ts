import MarkdownIt, { type Token } from "markdown-it";
import { discardLoginTargets } from "../markdown-link-privacy";
import { createLinkPolicy } from "./links";
import type { ConversionDiagnostic, SourceBlock } from "./types";

export const parser = new MarkdownIt({ html: false, breaks: true });

function normalizeImages(tokens: Token[], diagnostics: ConversionDiagnostic[]) {
  for (const token of tokens) {
    if (token.type !== "image") continue;
    diagnostics.push({ code: "image-alt-only" });
    const children = token.children ?? [];
    normalizeImages(children, diagnostics);
    // Both renderers consume plain alt text. Never insert a remote image into the preview.
    token.content = children
      .map((child) =>
        child.type === "softbreak" || child.type === "hardbreak" ? " " : child.content,
      )
      .join("");
  }
}

export function parseMarkdown(
  source: string,
  diagnostics: ConversionDiagnostic[],
  baseUrl?: string,
) {
  const tokens = parser.parse(source, {});
  for (const token of tokens) if (token.children) discardLoginTargets(token.children);
  const links = createLinkPolicy(tokens, baseUrl);
  const blocks: SourceBlock[] = [];
  const tableIds: string[] = [];
  const roots: number[] = [];
  let current: SourceBlock | undefined;
  let root: SourceBlock | undefined;
  const headingOwners = new Map<Token, SourceBlock>();
  let table: string | undefined;
  let codeBlocks = 0,
    tables = 0;
  for (const [i, token] of tokens.entries()) {
    if (token.type === "table_close") table = undefined;
    if (
      token.map &&
      !table &&
      (token.type.endsWith("_open") ||
        token.type === "fence" ||
        token.type === "code_block" ||
        token.type === "hr")
    ) {
      current = {
        id: "b" + blocks.length,
        kind: token.type.replace(/_open$/, ""),
        startLine: token.map[0] + 1,
        endLine: token.map[1],
      };
      if (token.hidden) current.hidden = true;
      if (token.type === "fence" || token.type === "code_block") current.codeText = token.content;
      if (token.level === 0) {
        roots.push(i);
        root = current;
      }
      if (token.type === "heading_open" && root) {
        current.headingLevel = Number(token.tag.slice(1));
        headingOwners.set(token, root);
      }
      blocks.push(current);
      token.meta = { blockId: current.id };
      if (token.type === "table_open") {
        current.tableIndex = tables;
        table = current.id;
        tableIds.push(table);
        tables++;
      }
    }
    // Count header cells once per table, including empty columns.
    if (token.type === "thead_open") {
      let columns = 0;
      for (let j = i + 1; j < tokens.length && tokens[j].type !== "thead_close"; j++) {
        if (tokens[j].type === "th_open") columns++;
      }
      if (columns > 6) diagnostics.push({ code: "wide-table", blockId: table });
    }
    if (token.type === "fence" || token.type === "code_block") codeBlocks++;
    if (token.type !== "inline") continue;
    const children = token.children ?? [];
    const start = diagnostics.length;
    normalizeImages(children, diagnostics);
    links.apply(children, (label, href) => {
      diagnostics.push({ code: "unresolved-link" });
      if (current) (current.unresolved ??= []).push({ label, href });
    });
    // Record positions in the rendered fragment without adding attributes to the clipboard.
    if (current)
      for (const child of children) {
        if (child.type === "link_open") {
          current.links = (current.links ?? 0) + 1;
          const href = String(child.attrGet("href") ?? "");
          if (root && href.startsWith("#")) (root.references ??= []).push(href);
        }
        if (["strong_open", "em_open", "s_open"].includes(child.type))
          current.emphasis = (current.emphasis ?? 0) + 1;
      }
    for (let j = start; j < diagnostics.length; j++) diagnostics[j].blockId = current?.id;
    // Only the start of a list item's first paragraph can be a task marker.
    if (
      tokens[i - 2]?.type === "list_item_open" &&
      tokens[i - 1]?.type === "paragraph_open" &&
      children[0]?.type === "text" &&
      /^\[[ xX]\](?:\s|$)/.test(token.content)
    ) {
      children[0].content = children[0].content.replace(/^\[([ xX])\]/, (_, mark) =>
        mark === " " ? "☐" : "☑",
      );
    }
  }
  // A later link can assign the ID of an earlier heading.
  for (const [heading, owner] of headingOwners) {
    const id = String(heading.attrGet("id") ?? "");
    if (id) (owner.anchors ??= []).push(id);
  }
  return { tokens, roots, codeBlocks, tables, blocks, tableIds, hasRelativeLinks: links.relative };
}
