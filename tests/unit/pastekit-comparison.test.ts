import { expect, it } from "vitest";
import { diagnose } from "../../src/lib/pastekit/comparison/diagnose";
import { repairFactory } from "../../src/lib/pastekit/comparison/repairs";
import type { Snapshot } from "../../src/lib/pastekit/comparison/snapshot";
import type { SourceBlock, ConversionResult } from "../../src/lib/converter/types";
import { matchBlocks } from "../../src/lib/pastekit/comparison/align";
import { codeText, compact, emphasisTag } from "../../src/lib/pastekit/comparison/normalize";

function sample(): Snapshot {
  return {
    landmarks: [],
    offsets: { body: [], links: [], code: [], tables: [], emphasis: [], structure: [] },
    links: [],
    body: "",
    paragraphs: [],
    tables: [],
    borders: [],
    code: [],
    colors: [],
    structure: [],
    emphasis: [],
  };
}
const block = (i: number, kind: string): SourceBlock => ({
  id: String(i),
  kind,
  startLine: i * 5 + 1,
  endLine: i * 5 + 3,
});
for (const field of ["links", "code", "tables"] as const) {
  for (let length = 2; length <= 8; length++) {
    for (let target = 0; target < length; target++) {
      it(field + " isolates omission " + target + " of " + length + " repeated blocks", () => {
        const a = sample(),
          b = sample(),
          blocks: SourceBlock[] = [];
        for (let i = 0; i < length; i++) {
          const owner = block(
            i,
            field === "links" ? "paragraph" : field === "code" ? "fence" : "table",
          );
          blocks.push(owner);
          for (const s of [a, b]) {
            const at = s.landmarks.length * 2;
            s.landmarks.push({ at, value: "H2 section " + i });
            if (s === b && i === target) continue;
            s.offsets[field].push(at + 1);
            if (field === "tables") {
              s.tables.push([["x"]]);
              s.borders.push([true]);
            }
            if (field === "code") {
              s.code.push("  repeated");
              s.colors.push([]);
              owner.codeText = "  repeated";
            }
            if (field === "links") {
              s.links.push(["guide", "https://example.org/"]);
              owner.links = 1;
            }
          }
        }
        const { findings } = diagnose(a, b, blocks);
        expect(findings).toMatchObject([
          { state: "missing", block: blocks[target], index: target },
        ]);
      });
    }
    it(field + " refuses ambiguous partial repairs for " + length + " neighbors", () => {
      const a = sample(),
        b = sample();
      for (const s of [a, b]) {
        for (let i = 0; i < length - Number(s === b); i++) {
          s.offsets[field].push(i);
          if (field === "tables") {
            s.tables.push([["x"]]);
            s.borders.push([true]);
          }
          if (field === "code") {
            s.code.push("x");
            s.colors.push([]);
          }
          if (field === "links") s.links.push(["x", "https://example.org/"]);
        }
      }
      const result = diagnose(
        a,
        b,
        Array.from({ length }, (_, i) => ({ ...block(i, "table"), links: 1, codeText: "x" })),
      );
      expect(result.checks.find((c) => c.key === field)?.unknown).toBe(true);
      expect(result.findings).toHaveLength(0);
    });
  }
}
for (let n = 2; n <= 17; n++) {
  it("tracks moved paragraphs in a rotation of " + n, () => {
    const a = sample(),
      b = sample();
    a.paragraphs = Array.from({ length: n }, (_, i) => "item " + i);
    b.paragraphs = [...a.paragraphs.slice(1), a.paragraphs[0]];
    for (const s of [a, b]) {
      s.offsets.body = s.paragraphs.map((_, i) => i);
      s.landmarks = s.paragraphs.map((value, at) => ({ value, at }));
      s.body = s.paragraphs.join(" ");
    }
    const blocks = a.paragraphs.map((_, i) => block(i, "paragraph"));
    const { findings } = diagnose(a, b, blocks);
    expect(findings.map((f) => f.block)).toEqual(blocks);
    expect(findings.every((f) => f.state === "moved" && f.before === f.after)).toBe(true);
  });
}
it("distinguishes indentation from changes inside code", () => {
  const a = sample(),
    b = sample();
  for (const s of [a, b]) {
    s.offsets.code = [0];
    s.colors = [[]];
  }
  a.code = ["x\n  a  b"];
  b.code = ["x\na  b"];
  expect(diagnose(a, b, []).findings).toMatchObject([{ line: 2, state: "format" }]);
  b.code = ["x\n  a b"];
  expect(diagnose(a, b, []).findings).toMatchObject([{ line: 2, state: "content" }]);
  expect(codeText("  x\r\n\t y\n")).toBe("  x\n\t y");
  expect(compact("  x\n\t y")).toBe("x y");
  expect(["B", "I", "DEL"].map(emphasisTag)).toEqual(["STRONG", "EM", "S"]);
});
it("reports a missing middle cell and ignores untrusted values when repairing", () => {
  const a = sample(),
    b = sample();
  for (const s of [a, b]) {
    s.offsets.tables = [0];
    s.borders = [[true]];
  }
  a.tables = [[["a", "b", "c"]]];
  b.tables = [[["a", "c"]]];
  const { findings } = diagnose(a, b, [block(0, "table")]);
  expect(findings).toMatchObject([{ row: 1, column: 2, state: "missing", before: "b" }]);
  const repair = repairFactory({ tables: ["a\tb\tc"] } as ConversionResult);
  expect(repair({ ...findings[0], after: "untrusted" })).toEqual([
    { kind: "tsv", text: "a\tb\tc" },
  ]);
  expect(repair({ ...findings[0], state: "unknown" })).toEqual([]);
});
it("bounds candidate work for long identical runs", () => {
  const values = Array<string>(20000).fill("repeat"),
    zones = values.map(() => 0);
  const result = matchBlocks(values, values.slice(1), zones, zones.slice(1));
  expect(result.matches.every((m) => m === "unknown")).toBe(true);
});
