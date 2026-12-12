import { selectedContent } from "../../src/lib/pastekit/fragments";
import type { ConversionResult } from "../../src/lib/converter/types";

const table = "Key | Value\n--- | ---\nAlpha | Beta";
const code = "~~~js filename=demo.js\nfunction demo() {\n  return 42;\n}\n~~~";
export const cases = {
  prose: "# Overview\n\n**Focus** paragraph\n\n- North\n- South",
  developer: "## Example\n\n" + code,
  cells: "Name | Empty | Amount\n:--- | :---: | ---:\n" + "LongValue".repeat(12) + " | | 12345",
  answer:
    Array.from(
      { length: 8 },
      (_, i) =>
        "## Step " +
        i +
        "\n\n**Reasoning** and explanation " +
        i +
        "\n\n- Check input\n- Review result",
    ).join("\n\n") +
    "\n\n" +
    code +
    "\n\n" +
    table,
  links: "# Overview\n\n[Jump](#overview) [Manual](../manual) [Missing](#absent)",
  languages: "**한국어** 日本語 中文 🧑‍💻\n\n![대체 설명](https://example.org/img.png)",
  repeated: [table, code, table, code].join("\n\n"),
  mail: "**Hello**\n\n[Reply](mailto:a@example.org)\n\nRegards",
  report: "1. Review\n2. Release\n\n> Recommendation\n\n" + table,
  selected:
    "Excluded\n\n# Overview\n\n[Jump](#overview) [Manual][ref]\n\nOmitted\n\n[ref]: ../manual",
};
export type Case = keyof typeof cases;
export function payload(name: Case, output: ConversionResult) {
  if (name !== "selected") return { html: output.html, text: output.text };
  const ids = output.fragments!.slice(1, 3).map((f) => f.blockId);
  return selectedContent(output, new Set(ids))!;
}

// Runs inside the receiving editor. Never infer a style from a plain-text paste.
export function inspect(
  el: Element,
  { name, spacing, mono }: { name: Case; spacing: boolean; mono: boolean },
) {
  const body = (el.textContent ?? "").replaceAll("\u00a0", " ");
  const all = (selector: string) => Array.from(el.querySelectorAll<HTMLElement>(selector));
  const has = (selector: string, text: string) =>
    all(selector).some((node) => node.textContent?.includes(text));
  // Quill 2 also stores bullet items in OL and distinguishes them by data-list.
  const bullet = 'ul li:not([data-list]),li[data-list="bullet"]';
  const ordered = 'ol li:not([data-list]),li[data-list="ordered"]';
  const tables = all("table");
  const codes = all("pre,.ql-code-block").filter((node) =>
    node.textContent?.includes("return 42;"),
  );
  const results: Record<string, "kept" | "substituted" | "lost" | "uncheckable"> = {};
  function check(key: string, ok: boolean | undefined, substitute = false) {
    results[key] =
      ok === undefined ? "uncheckable" : !ok ? "lost" : substitute ? "substituted" : "kept";
  }
  switch (name) {
    case "prose":
      check("heading", has("h1", "Overview"));
      check("bold", has("strong,b", "Focus"));
      check("list", has(bullet, "North") && has(bullet, "South"));
      check("body", body.includes("paragraph"));
      break;
    case "developer":
    case "repeated":
    case "answer": {
      const count = name === "repeated" ? 2 : 1;
      check("code", codes.length === count);
      check("filename", body.split("demo.js").length - 1 === count);
      check(
        "indent",
        codes.length === count
          ? codes.every((c) => c.textContent?.replaceAll("\u00a0", " ").includes("  return 42;"))
          : undefined,
      );
      check(
        "color",
        codes.length === count
          ? codes.every((c) => !!c.querySelector('[style*="color:"]') !== mono)
          : undefined,
        mono,
      );
      if (name !== "developer")
        check(
          "table",
          tables.length === count && tables.every((t) => t.textContent?.includes("Beta")),
        );
      if (name === "answer") {
        check("sections", all("h2").length === 8);
        check("steps", all(bullet).length === 16 && body.includes("explanation 7"));
      }
      break;
    }
    case "cells": {
      const row = all("tr").find((r) => r.textContent?.includes("12345")) as
        | HTMLTableRowElement
        | undefined;
      check("content", body.includes("LongValue".repeat(12)) && body.includes("12345"));
      check("empty", row?.cells.length === 3 && !row.cells[1].textContent?.trim());
      check("alignment", row ? row.cells[2]?.style.textAlign === "right" : undefined);
      check(
        "border",
        row ? !!(row.cells[0]?.style.border || tables[0]?.getAttribute("border")) : undefined,
      );
      break;
    }
    case "links":
    case "selected":
      check(
        "jump",
        has('a[href="#overview"],a[href="http://localhost/#overview"]', "Jump") &&
          !!el.querySelector('[id="overview"]'),
      );
      check("relative", has('a[href="https://example.org/manual"]', "Manual"));
      if (name === "selected")
        check(
          "excluded",
          !body.includes("Excluded") && !body.includes("Omitted") && body.includes("Overview"),
        );
      else check("unresolved", body.includes("Missing (#absent)") && !has("a", "Missing"), true);
      break;
    case "languages":
      check(
        "unicode",
        ["한국어", "日本語", "中文", "🧑‍💻"].every((s) => body.includes(s)),
      );
      check("imageAlt", body.includes("대체 설명") && !el.querySelector("img"), true);
      break;
    case "mail":
      check("bold", has("b,strong", "Hello"));
      check("email", has('a[href="mailto:a@example.org"]', "Reply"));
      check("paragraphs", has("p", "Regards") && has("p", "Hello"));
      check(
        "spacing",
        spacing && all("p").length ? all("p").some((p) => !!p.style.marginBottom) : undefined,
      );
      break;
    case "report":
      check("ordered", has(ordered, "Review") && has(ordered, "Release"));
      check("quote", has("blockquote", "Recommendation"));
      check("table", has("td", "Beta"));
      break;
  }
  return results;
}
