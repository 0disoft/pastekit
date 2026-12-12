import type { RenderFacts } from "../types";
import { alignColumns } from "./columns";
import type { Token } from "markdown-it";

export function linkSuffix(label: string, href: string) {
  return href && href !== label && href !== "mailto:" + label
    ? label
      ? " (" + href + ")"
      : href
    : "";
}
function inlineText(tokens: Token[], links?: ReadonlyMap<string, string>, facts?: RenderFacts) {
  let text = "";
  let linkStart = 0,
    href = "";
  for (const token of tokens) {
    switch (token.type) {
      case "link_open":
        linkStart = text.length;
        href = String(token.attrGet("href") ?? "");
        href = links?.get(href) ?? href;
        break;
      case "link_close": {
        const label = text.slice(linkStart);
        const suffix = linkSuffix(label, href);
        if (facts && suffix) facts.expandedLinks++;
        text += suffix;
        break;
      }
      case "softbreak":
      case "hardbreak":
        text += "\n";
        break;
      default:
        text += token.content;
    }
  }
  return text;
}

// Keep numbers numeric, but force formula-like cells and leading quotes to text.
function spreadsheetCell(value: string) {
  const trimmed = value.trimStart();
  if (/^[+-](?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(trimmed)) return value;
  return /^[=+@\-"＝＋＠－]/.test(trimmed) ? "'" + value : value;
}

// Markdown-it balances each container's opening and closing tokens. A shared
// cursor lets nested lists and quotes format their own lines in one pass.
export function renderPlainText(
  tokens: Token[],
  tables: string[] = [],
  links?: ReadonlyMap<string, string>,
  portable?: (value: string, kind: string) => string,
  facts?: RenderFacts,
) {
  const emit = (value: string, kind: string) => (portable ? portable(value, kind) : value);
  let cursor = 0;
  function blocks(end?: string): string {
    const parts: string[] = [];
    while (cursor < tokens.length) {
      const token = tokens[cursor++];
      if (token.type === end) break;
      switch (token.type) {
        case "inline":
          parts.push(
            emit(
              inlineText(token.children ?? [], links, facts),
              tokens[cursor - 2]?.type ?? "inline",
            ),
          );
          break;
        case "fence":
        case "code_block":
          parts.push(emit(token.content.replace(/\n$/, ""), "code"));
          break;
        case "hr":
          parts.push("---");
          break;
        case "blockquote_open":
          if (facts) facts.markedContainers++;
          parts.push(
            blocks("blockquote_close")
              .split("\n")
              .map((line) => emit(">", "marker") + (line ? " " + line : ""))
              .join("\n"),
          );
          break;
        case "ordered_list_open":
        case "bullet_list_open": {
          if (facts) facts.markedContainers++;
          const ordered = token.type === "ordered_list_open";
          let index = Number(token.attrGet("start") ?? 1);
          const items: string[] = [];
          while (tokens[cursor]?.type === "list_item_open") {
            cursor++;
            const marker = ordered ? index++ + ". " : "- ";
            const body = blocks("list_item_close");
            items.push(marker + body.replace(/\n(?=.)/g, "\n  "));
          }
          cursor++; // list close
          parts.push(items.join("\n"));
          break;
        }
        case "table_open": {
          const rows: string[] = [],
            safeRows: string[] = [];
          let cells: string[] = [];
          while (cursor < tokens.length) {
            const cell = tokens[cursor++];
            if (cell.type === "table_close") break;
            if (cell.type === "tr_open") cells = [];
            if (cell.type === "inline")
              cells.push(inlineText(cell.children ?? [], links, facts).replace(/[\t\r\n]/g, " "));
            if (cell.type === "tr_close") {
              rows.push(cells.join("\t"));
              safeRows.push(cells.map(spreadsheetCell).join("\t"));
            }
          }
          tables.push(safeRows.join("\n"));
          parts.push(portable ? portable(alignColumns(rows), "table") : rows.join("\n"));
          break;
        }
      }
    }
    return parts.join(end === "list_item_close" ? "\n" : "\n\n");
  }
  return blocks();
}
