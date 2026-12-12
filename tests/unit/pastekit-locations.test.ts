import { expect, it } from "vitest";
import { convertedOutput as convert } from "../fixtures/pastekit";
import { BlockSelection, correspond } from "../../src/lib/pastekit/locations";
import { blockLocations } from "../../src/lib/pastekit/fragments";
import { selectionRows, selectionRenderer } from "../../src/lib/pastekit/selection";
import { repairFactory } from "../../src/lib/pastekit/comparison/repairs";
import { trialFor, evaluateTrial } from "../../src/lib/pastekit/comparison/recheck";
import { transfer, partTransfer } from "../../src/lib/pastekit/transfer";

async function view(source: string, sourceRevision = 1) {
  return { ...(await convert(source, "markdown", "")), source, sourceRevision };
}

it("tracks reordered sections and nested locations across line endings", async () => {
  const old = await view("# A\r\n\r\nsame\r\n\r\n# B\r\n\r\nsame\r\n\r\n> note");
  const next = await view("# B\n\nsame\n\n# A\n\nnew\n\nsame\n\n> note", 2);
  const map = correspond(old, next);
  expect(map.get("b1")?.startLine).toBe(9);
  expect(map.get("b3")?.startLine).toBe(3);
  expect(map.get("b5")?.startLine).toBe(11);
  const lookup = blockLocations(next);
  expect(lookup.get("b6")?.htmlRange).toBeUndefined();
  const range = lookup.get("b5")!.htmlRange!;
  expect(next.html.slice(range.start, range.end)).toContain("<blockquote");
});

it("uses distinct neighbours but never substitutions or ambiguous runs", async () => {
  const old = await view("one\n\nx\n\ntwo\n\nx\n\nthree\n\n[ok](/a)");
  const next = await view("new\n\none\n\nx\n\ntwo\n\nx\n\nthree\n\n[ok](/b)", 2);
  const map = correspond(old, next);
  expect(map.get("b1")?.id).toBe("b2");
  expect(map.get("b3")?.id).toBe("b4");
  expect(map.has("b5")).toBe(false);
  const pattern = await view("x\n\ny\n\nx\n\ny");
  expect(correspond(pattern, await view(pattern.source + "\n\nx\n\ny")).size).toBe(0);
  const repeated = await view("x\n\nx");
  expect(correspond(repeated, await view("start\n\nx\n\nx")).size).toBe(0);
  expect(correspond(repeated, await view("x")).size).toBe(0);
  expect(correspond(repeated, await view(repeated.source, 2)).size).toBe(2);
});

it("drops deleted selections permanently and rejects stale rows", async () => {
  const old = await view("one\n\ntwo");
  const next = await view("two", 2);
  const memory = new BlockSelection();
  memory.update(old, old.source, new Set(["b0", "b1"]));
  memory.update(next, next.source);
  expect(memory.dropped).toBe(true);
  expect([...memory.ids]).toEqual(["b0"]);
  expect(selectionRenderer(next, next.source)(selectionRows(old), new Map())).toBeUndefined();
  memory.update(old, old.source);
  expect([...memory.ids]).toEqual(["b1"]);
});

it("rejects a repair and trial from a different revision even with the same table index", async () => {
  const old = await view("a|b\n---|---\nx|y");
  const next = await view("a|b\n---|---\n1|2", 2);
  const location = blockLocations(old).get("b0")!;
  const finding = {
    key: "tables",
    state: "missing",
    block: location.block,
    location,
    index: 0,
  } as const;
  expect(repairFactory(old)(finding)[0].text).toContain("x\ty");
  expect(repairFactory(next)(finding)).toEqual([]);
  const basis = transfer(next, next.source);
  const part = {
    ...partTransfer(basis, { text: "1\t2" }),
    trial: trialFor("tsv", undefined, finding),
  };
  expect(
    evaluateTrial(part, part, { plain: true, checks: [{ key: "body", same: true }], findings: [] }),
  ).toBeUndefined();
});
