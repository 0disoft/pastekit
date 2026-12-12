import type { ConversionResult } from "../converter/types";

export interface Transfer {
  output: ConversionResult;
  source: string;
  kind: "rich" | "text" | "html" | "table";
  text: string;
  manual: boolean;
}

export function transfer(
  output: ConversionResult,
  source: string,
  kind: Transfer["kind"] = "rich",
  table?: string,
  manual = false,
): Transfer {
  return {
    output,
    source,
    kind: table !== undefined ? "table" : kind,
    text: table ?? (kind === "html" ? output.html : output.text),
    manual,
  };
}

export { align } from "./comparison/align";

// Bound retained history independently of the editor's live preview.
export function fitsHistory(item: Transfer) {
  const { html, text, blocks, tables, diagnostics } = item.output;
  if (blocks.length > 20000 || diagnostics.length > 20000 || tables.length > 20000) return false;
  return (
    item.source.length + html.length + text.length + tables.reduce((n, v) => n + v.length, 0) <=
      3_000_000 &&
    item.text.length <= 1_500_000 &&
    (item.kind !== "rich" || html.length <= 1_500_000)
  );
}

export type PartPayload = { text: string; html?: string; format?: Transfer["kind"] };
export function partTransfer(parent: Transfer, payload: PartPayload, manual = false): Transfer {
  const { sourceRevision, profile } = parent.output;
  const { text, html = "" } = payload;
  return {
    source: "",
    manual,
    kind: payload.format ?? (payload.html === undefined ? "text" : "rich"),
    text,
    output: {
      profile,
      ...(parent.output.preset ? { preset: parent.output.preset } : {}),
      sourceRevision,
      html,
      text,
      blocks: [],
      tables: [],
      diagnostics: [],
      stats: { sourceBytes: 0, htmlBytes: 0, codeBlocks: 0, tables: 0 },
    },
  };
}
