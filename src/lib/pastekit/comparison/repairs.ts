import { protectIndent } from "../../converter/indent";
import { parsePaste } from "../../paste-fragment";
import { policies } from "../../converter/profiles";
import { documentBase, resolveRelative } from "../../converter/links";
import type { Transfer } from "../transfer";
import type { Difference } from "./diagnose";
import { address } from "./normalize";

type Payload = { text: string; html?: string };
type Context = {
  difference: Difference;
  output: Transfer["output"];
  table: (index: number) => HTMLTableElement | undefined;
};
type Rule = {
  check: Difference["key"];
  batch: "body" | "code" | "borders";
  create: (context: Context) => Payload | undefined;
};

function codeRepair(text: string, indent: boolean): Payload {
  const pre = document.createElement("pre");
  pre.style.cssText = policies.universal.presentation.code;
  pre.textContent = indent ? protectIndent(text) : text;
  return { text, html: pre.outerHTML };
}

export const methods = {
  linkText: {
    check: "body",
    batch: "body",
    create: ({ difference: d }) => (d.key === "links" && d.before ? { text: d.before } : undefined),
  },
  emailTable: {
    check: "borders",
    batch: "borders",
    create: ({ difference: d, output, table }) => {
      if (d.key !== "borders" || d.index === undefined) return;
      const text = output.tables[d.index];
      if (text === undefined) return;
      const element = table(d.index);
      if (!element) return;
      const { attributes, styles } = policies.email.presentation;
      for (const [name, value] of Object.entries(attributes?.table_open ?? {}))
        element.setAttribute(name, value);
      element.style.cssText = styles.table_open;
      return { text, html: element.outerHTML };
    },
  },
  tsv: {
    check: "body",
    batch: "code",
    create: ({ difference: d, output }) => {
      if (
        (d.key === "tables" || d.key === "borders") &&
        d.index !== undefined &&
        output.tables[d.index] !== undefined
      )
        return { text: output.tables[d.index] };
    },
  },
  monoCode: {
    check: "code",
    batch: "code",
    create: ({ difference: d }) =>
      d.key === "colors" && d.block?.codeText !== undefined
        ? codeRepair(d.block.codeText, false)
        : undefined,
  },
  indentCode: {
    check: "code",
    batch: "code",
    create: ({ difference: d }) =>
      d.key === "code" && d.block?.codeText !== undefined
        ? codeRepair(d.block.codeText, true)
        : undefined,
  },
} satisfies Record<string, Rule>;

export type Repair = Payload & { kind: keyof typeof methods | "resolved" };
export function resolvedLink(label: string, href: string, base: string): Repair | undefined {
  const url = resolveRelative(href, documentBase(base));
  if (!url) return;
  const link = document.createElement("a");
  link.href = url;
  link.textContent = label || url;
  return { kind: "resolved", html: link.outerHTML, text: address(label, url) };
}

// Only original output is eligible for clipboard generation.
export function repairFactory(output: Transfer["output"]) {
  let tables: NodeListOf<HTMLTableElement> | undefined;
  function table(index: number) {
    tables ??= parsePaste(output.html).querySelectorAll("table");
    return tables[index];
  }
  return (difference: Difference): Repair[] => {
    const { index, block, location, state } = difference;
    if (
      index === undefined ||
      !block ||
      (location && (location.revision !== output.sourceRevision || location.block !== block)) ||
      state === "moved" ||
      state === "unknown" ||
      state === "added"
    )
      return [];
    const items: Repair[] = [];
    for (const kind of Object.keys(methods) as (keyof typeof methods)[]) {
      const payload = methods[kind].create({ difference, output, table });
      if (payload) items.push({ kind, ...payload });
    }
    return items;
  };
}
