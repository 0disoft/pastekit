import { expect, it } from "vitest";
import {
  compactLineSet,
  isCodeLineRangeActive,
  isLineRangeInputInvalid,
  lineSetFromRange,
  normalizeCodeLineMarkers,
  toggleLinesInRange,
} from "#lib/editor/code-line-markers.ts";
import { sanitizeCodeHighlightLines } from "#lib/editor/markdown-import.ts";

it("uses one-based lines and keeps strict input validation separate from normalization", () => {
  expect(isLineRangeInputInvalid("1, 4-2, 10000")).toBe(false);
  expect(isLineRangeInputInvalid("1, 0, 10001")).toBe(true);
  expect(compactLineSet(lineSetFromRange("4-2,1,3,0,9999-10001"))).toBe("1-4,9999-10000");
  expect(compactLineSet(lineSetFromRange(""))).toBe("");
});

it("shares range formatting with Markdown after excluding decorative lines", () => {
  const lines = ["a", "b", "}", "d", "e", "end"];
  const expected = compactLineSet(new Set([5, 2, 1, 4]));
  expect(expected).toBe("1-2,4-5");
  expect(sanitizeCodeHighlightLines("5-7,1-4,2", lines)).toBe(expected);
});

it("prefers deletion then addition unless the user edits a specific marker", () => {
  const attrs = { highlightLines: "1-3", additionLines: "2,4", deletionLines: "3,5" };
  expect(normalizeCodeLineMarkers(attrs)).toEqual({ ...attrs, highlightLines: "1" });
  expect(normalizeCodeLineMarkers(attrs, "highlightLines")).toEqual({
    highlightLines: "1-3",
    additionLines: "4",
    deletionLines: "5",
  });
  expect(normalizeCodeLineMarkers(attrs, "additionLines")).toEqual({
    ...attrs,
    highlightLines: "1,3",
  });
  expect(normalizeCodeLineMarkers(attrs, "deletionLines")).toEqual({
    ...attrs,
    highlightLines: "1-2",
  });
});

it("fills partially active ranges and removes fully active ranges", () => {
  const range = { fromLine: 2, toLine: 4 };
  expect(isCodeLineRangeActive("1-2,4", range)).toBe(false);
  const filled = toggleLinesInRange("1-2,4", range);
  expect(filled).toBe("1-4");
  expect(isCodeLineRangeActive(filled, range)).toBe(true);
  expect(toggleLinesInRange(filled, range)).toBe("1");
});
