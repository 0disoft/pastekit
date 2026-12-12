import { protectIndent } from "../../converter/indent";
import { address } from "./normalize";
import { parsePaste } from "../../paste-fragment";
import { policies } from "../../converter/profiles";
import { documentBase, resolveRelative } from "../../converter/links";
import type { Transfer } from "../transfer";
import type { Difference } from "./diagnose";
export type Repair = {
  kind: "linkText" | "tsv" | "emailTable" | "monoCode" | "indentCode" | "resolved";
  text: string;
  html?: string;
};
export function resolvedLink(label: string, href: string, base: string): Repair | undefined {
  const url = resolveRelative(href, documentBase(base));
  if (!url) return;
  const link = document.createElement("a");
  link.href = url;
  link.textContent = label || url;
  return { kind: "resolved", html: link.outerHTML, text: address(label, url) };
}
function codeRepair(text: string, indent: boolean): Repair {
  const pre = document.createElement("pre");
  pre.style.cssText = policies.universal.presentation.code;
  pre.textContent = indent ? protectIndent(text) : text;
  return { kind: indent ? "indentCode" : "monoCode", text, html: pre.outerHTML };
}

// Only original output is eligible for clipboard generation.
export function repairFactory(output: Transfer["output"]) {
  let tables: NodeListOf<HTMLTableElement> | undefined;
  return ({ key, index, block, location, state, before }: Difference): Repair[] => {
    if (
      index === undefined ||
      !block ||
      (location && (location.revision !== output.sourceRevision || location.block !== block)) ||
      state === "moved" ||
      state === "unknown" ||
      state === "added"
    )
      return [];
    if (key === "links" && before) return [{ kind: "linkText", text: before }];
    if ((key === "code" || key === "colors") && block.codeText !== undefined)
      return [codeRepair(block.codeText, key === "code")];
    if ((key === "tables" || key === "borders") && output.tables[index] !== undefined) {
      const text = output.tables[index];
      const items: Repair[] = [{ kind: "tsv", text }];
      if (key === "borders") {
        tables ??= parsePaste(output.html).querySelectorAll("table");
        const table = tables[index];
        if (table) {
          const { attributes, styles } = policies.email.presentation;
          for (const [name, value] of Object.entries(attributes?.table_open ?? {}))
            table.setAttribute(name, value);
          table.style.cssText = styles.table_open;
          items.unshift({ kind: "emailTable", text, html: table.outerHTML });
        }
      }
      return items;
    }
    return [];
  };
}
