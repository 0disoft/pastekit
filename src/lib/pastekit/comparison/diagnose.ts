import type { BlockLocation } from "../fragments";
import type { SourceBlock } from "../../converter/types";
import type { Snapshot } from "./snapshot";
import { anchors, regions, matchBlocks } from "./align";
import { address, equal } from "./normalize";
type Field = keyof Snapshot["offsets"];
type Category = Field | "borders" | "colors";
export type Check = { key: Category; same: boolean; unknown?: boolean };
export interface Difference {
  key: Category;
  state: "content" | "format" | "missing" | "added" | "moved" | "unknown";
  index?: number;
  block?: SourceBlock;
  location?: BlockLocation;
  before?: string;
  after?: string;
  row?: number;
  column?: number;
  line?: number;
  position?: string;
}

function firstChange(a: string[], b: string[]) {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return i;
}
function tableChange(a: string[][], b: string[][]) {
  const rowsA = a.map((r) => JSON.stringify(r)),
    rowsB = b.map((r) => JSON.stringify(r));
  const at = firstChange(rowsA, rowsB);
  const row = at + 1;
  const x = a[at],
    y = b[at];
  if (!y || (a.length > b.length && rowsA[at + 1] === rowsB[at]))
    return { row, before: x.join(" | "), after: undefined, state: "missing" as const };
  if (!x || (b.length > a.length && rowsB[at + 1] === rowsA[at]))
    return { row, before: undefined, after: y.join(" | "), state: "added" as const };
  const col = firstChange(x, y);
  const column = col + 1;
  if (y.length < x.length && x[col + 1] === y[col])
    return { row, column, before: x[col], after: undefined, state: "missing" as const };
  if (x.length < y.length && x[col] === y[col + 1])
    return { row, column, before: undefined, after: y[col], state: "added" as const };
  return { row, column, before: x[col], after: y[col] };
}
function values(s: Snapshot, key: Field) {
  switch (key) {
    case "body":
      return s.paragraphs;
    case "links":
      return s.links.map(([label, url]) => address(label, url));
    case "tables":
      return s.tables.map((table) => table.map((row) => row.join(" | ")).join("\n"));
    case "emphasis":
      return s.emphasis.map(([tag, text]) => tag + " · " + text);
    default:
      return s[key];
  }
}
const unindent = (s: string) => s.replace(/^[ \t]+/gm, "");
function signatures(s: Snapshot, key: Field) {
  if (key === "code") return s.code.map(unindent);
  if (key === "body") return s.paragraphs;
  return s[key].map((value) => JSON.stringify(value));
}
export function diagnose(
  before: Snapshot,
  after: Snapshot,
  blocks: SourceBlock[],
  byId?: ReadonlyMap<string, BlockLocation>,
) {
  const owners = {
    links: blocks.flatMap((b) => Array<SourceBlock>(b.links ?? 0).fill(b)),
    emphasis: blocks.flatMap((b) => Array<SourceBlock>(b.emphasis ?? 0).fill(b)),
    tables: blocks.filter((b) => b.kind === "table"),
    code: blocks.filter((b) => b.codeText !== undefined),
    structure: blocks.filter((b) =>
      ["ordered_list", "bullet_list", "list_item", "heading", "blockquote"].includes(b.kind),
    ),
    body: blocks.filter((b) => b.kind === "paragraph" && !b.hidden),
  };
  const checks: Check[] = [];
  const findings: Difference[] = [];
  const { boundaries, reordered } = anchors(before.landmarks, after.landmarks);
  for (const key of [
    "body",
    "links",
    "structure",
    "emphasis",
    "tables",
    "borders",
    "code",
    "colors",
  ] as const) {
    if (key === "colors" && !before.colors.some((tokens) => tokens.length)) continue;
    if (key === "borders" && !before.borders.some((row) => row.some(Boolean))) continue;
    if (key !== "body" && !before[key].length && !after[key].length) continue;
    checks.push({ key, same: equal(before[key], after[key]) });
  }
  for (const key of ["body", "links", "structure", "emphasis", "tables", "code"] as const) {
    const check = checks.find((c) => c.key === key);
    if (!check) continue;
    const detail = checks.find(
      (c) => c.key === (key === "tables" ? "borders" : key === "code" ? "colors" : null),
    );
    const a = signatures(before, key),
      b = signatures(after, key);
    const offsets = before.offsets[key];
    const crossMove = (i: number) => key !== "structure" && reordered.has(offsets[i]);
    if (check.same && (!detail || detail.same) && !offsets.some((_, i) => crossMove(i))) continue;
    const { matches, moved, added, uncertain } = matchBlocks(
      a,
      b,
      regions(offsets, boundaries[0]),
      regions(after.offsets[key], boundaries[1]),
    );
    const original = values(before, key),
      pasted = values(after, key);
    const locations = owners[key].length === a.length ? owners[key] : [];
    if (uncertain || matches.includes("unknown")) {
      if (!check.same) check.unknown = true;
      if (detail && !detail.same) detail.unknown = true;
    }
    for (const [i, j] of matches.entries()) {
      if (j === "unknown") continue;
      const block = locations[i];
      const base = {
        key,
        index: i,
        block,
        location: block && byId?.get(block.id),
        before: original[i],
      };
      if (j === "missing") {
        if (!check.same) findings.push({ ...base, state: "missing" });
        continue;
      }
      const pair = { ...base, after: pasted[j] };
      if (moved.has(i) || crossMove(i)) {
        check.same = false;
        findings.push({
          ...pair,
          state: "moved",
          position: i !== j ? i + 1 + " → " + (j + 1) : undefined,
        });
      }
      if (key === "code" && original[i] !== pasted[j]) {
        const x = original[i].split("\n"),
          y = pasted[j].split("\n");
        const at = firstChange(x, y);
        findings.push({
          ...pair,
          line: at + 1,
          before: x[at],
          after: y[at],
          state: a[i] === b[j] ? "format" : "content",
        });
      } else if (a[i] !== b[j]) {
        if (key === "tables")
          findings.push({
            ...pair,
            state: "content",
            ...tableChange(before.tables[i], after.tables[j]),
          });
        else
          findings.push({
            ...pair,
            state:
              key === "structure" ||
              (key === "emphasis" && before.emphasis[i][1] === after.emphasis[j][1])
                ? "format"
                : "content",
          });
      }
      if (!detail || a[i] !== b[j]) continue;
      if (key === "tables" && before.borders[i].some((v, k) => v && !after.borders[j][k]))
        findings.push({ ...base, key: "borders", state: "format", after: pasted[j] });
      if (key === "code" && before.colors[i].length && !equal(before.colors[i], after.colors[j]))
        findings.push({ ...base, key: "colors", state: "format", after: pasted[j] });
    }
    for (const j of added) findings.push({ key, state: "added", after: pasted[j] });
  }
  if (!checks[0].same && !findings.length && !checks.some((c) => c.unknown)) {
    findings.push({ key: "body", state: "content", before: before.body, after: after.body });
  }
  return { checks, findings };
}
