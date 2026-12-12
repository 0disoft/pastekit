import { expect, it } from "vitest";
import type { Finding } from "../../src/lib/pastekit/compare";
import { groupFindings } from "../../src/lib/pastekit/comparison/groups";

it("prioritizes lost content and links, grouping like problems without changing repair identity", () => {
  const input: Finding[] = [
    { key: "colors", state: "format", repairs: [] },
    { key: "tables", state: "unknown", repairs: [] },
    { key: "code", state: "format", repairs: [] },
    { key: "links", state: "missing", index: 2, repairs: [{ kind: "linkText", text: "a" }] },
    { key: "body", state: "content", repairs: [] },
    { key: "links", state: "missing", index: 4, repairs: [{ kind: "linkText", text: "b" }] },
    { key: "links", state: "moved", repairs: [] },
  ];
  const sections = groupFindings(input);
  expect(sections.map((s) => s.level)).toEqual(["content", "structure", "appearance", "uncertain"]);
  const groups = sections.flatMap((s) => s.groups);
  expect(groups.map((g) => g.offset)).toEqual([0, 2, 3, 4, 5, 6]);
  expect(groups[0].items[0]).toBe(input[3]);
  expect(groups[0].items[1]).toBe(input[5]);
  expect(groups[3].state).toBe("moved");
  expect(input[0].key).toBe("colors");
  expect(groupFindings([])).toEqual([]);
});
