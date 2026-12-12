import { parsePaste } from "../../paste-fragment";
import type { ConversionResult } from "../../converter/types";
import type { comparePaste, Finding } from "../compare";
import { blockLocations, selectedContent } from "../fragments";
import { methods, repairFactory } from "./repairs";
import type { Trial } from "./recheck";

export type Choice = { finding: Finding; method: keyof typeof methods };
export type Target = { line: number; method: Choice["method"]; index: number };

export function choices(result: ReturnType<typeof comparePaste>) {
  const uncertain = new Set(result.checks.filter((c) => c.unknown).map((c) => c.key));
  return result.findings.flatMap((finding): Choice[] => {
    const { block, location, key } = finding;
    if (
      !block ||
      !location?.htmlRange ||
      uncertain.has(key) ||
      (key === "borders" && uncertain.has("tables")) ||
      (key === "colors" && uncertain.has("code"))
    )
      return [];
    // Do not overwrite a whole container when only a nested link was lost.
    if (key === "links" && (block.kind !== "paragraph" || block.links !== 1)) return [];
    return finding.repairs.flatMap(({ kind }) =>
      kind === "resolved" ? [] : [{ finding, method: kind }],
    );
  });
}

export function conflict(selected: Choice[]) {
  return new Set(selected.map((c) => c.finding.block?.id)).size !== selected.length;
}

export function prepareBatch(output: ConversionResult, selected: Choice[]) {
  if (!selected.length || conflict(selected) || !output.fragments) return;
  const locations = blockLocations(output);
  const repair = repairFactory(output);
  const edits = new Map<string, { html: string; text: string }>();
  const chosen = new Map(selected.map((c) => [c.finding.block?.id, c]));
  const targets: Target[] = [];
  const indices = { body: 0, code: 0, borders: 0 };
  const roots = new Set<string>();
  for (const part of output.fragments) {
    roots.add(part.blockId);
    let html = output.html.slice(part.start, part.end);
    const choice = chosen.get(part.blockId);
    if (choice) {
      const { finding, method } = choice;
      const location = locations.get(part.blockId);
      if (
        !location ||
        !finding.location?.htmlRange ||
        location.block !== finding.block ||
        location.revision !== finding.location.revision
      )
        return;
      const item = repair(finding).find((r) => r.kind === method);
      if (!item) return;
      let text = part.text;
      if (method === "linkText") {
        const template = document.createElement("template");
        template.innerHTML = html;
        const links = template.content.querySelectorAll("p a[href]");
        if (links.length !== 1 || location.block.links !== 1 || location.block.kind !== "paragraph")
          return;
        links[0].replaceWith(item.text);
        html = template.innerHTML;
      } else if (method === "tsv") {
        text = item.text;
        const pre = document.createElement("pre");
        pre.textContent = text;
        html = pre.outerHTML;
      } else if (item.html) {
        // Replace only the rendered element, keeping any filename and wrapper.
        const tag = method === "emailTable" ? "table" : "pre";
        const start = html.indexOf("<" + tag);
        const close = "</" + tag + ">";
        const end = html.lastIndexOf(close);
        if (start < 0 || end < start) return;
        html = html.slice(0, start) + item.html + html.slice(end + close.length);
      } else return;
      edits.set(part.blockId, { html, text });
      targets.push({
        line: location.block.startLine,
        method,
        index: indices[methods[method].batch],
      });
    }
    // Count only converter-generated tags, including nested blocks. TSV creates
    // a pre and removes a table, shifting subsequent comparison indices.
    for (const tag of html.matchAll(/<(p|pre|table)(?=[\s>])/g)) {
      indices[tag[1] === "p" ? "body" : tag[1] === "pre" ? "code" : "borders"]++;
    }
  }
  if (targets.length !== selected.length) return;
  const payload = selectedContent(output, roots, edits);
  if (!payload) return;
  parsePaste(payload.html);
  const trial: Trial = {
    method: "batch",
    revision: output.sourceRevision,
    target: JSON.stringify(targets),
    targets,
    checked: false,
    failures: 0,
  };
  return { payload, trial, targets };
}
