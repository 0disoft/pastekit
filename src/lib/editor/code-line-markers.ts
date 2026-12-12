import {
  highlightedLineIndexes,
  maxHighlightLineNumber,
} from "#lib/highlighter/highlight-lines.ts";
import type { CodeLineRange } from "./code-line-range.ts";

export type CodeLineMarker = "highlightLines" | "additionLines" | "deletionLines";

export function isLineRangeInputInvalid(value: string) {
  const trimmed = value.trim();

  if (!trimmed) {
    return false;
  }

  return trimmed.split(",").some((part) => {
    const match = /^\s*(\d+)(?:\s*-\s*(\d+))?\s*$/.exec(part);

    if (!match) {
      return true;
    }

    const start = Number.parseInt(match[1] ?? "", 10);
    const end = match[2] ? Number.parseInt(match[2], 10) : start;

    return (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 1 ||
      end < 1 ||
      start > maxHighlightLineNumber ||
      end > maxHighlightLineNumber
    );
  });
}

export function lineSetFromRange(value: unknown): Set<number> {
  const lines = new Set<number>();
  for (const index of highlightedLineIndexes(value, maxHighlightLineNumber)) lines.add(index + 1);
  return lines;
}

export function compactLineSet(lines: Set<number>) {
  return compactCodeLineNumbers(lines);
}

export function compactCodeLineNumbers(lines: Iterable<number>) {
  const sorted = [...lines].sort((a, b) => a - b);
  const ranges: string[] = [];
  let start = sorted[0];
  let previous = sorted[0];

  for (const line of sorted.slice(1)) {
    if (line === previous + 1) {
      previous = line;
      continue;
    }

    ranges.push(start === previous ? `${start}` : `${start}-${previous}`);
    start = line;
    previous = line;
  }

  if (start !== undefined && previous !== undefined) {
    ranges.push(start === previous ? `${start}` : `${start}-${previous}`);
  }

  return ranges.join(",");
}

export function removeLines(target: Set<number>, lines: Set<number>) {
  for (const line of lines) {
    target.delete(line);
  }
}

export function normalizeCodeLineMarkers(
  attrs: Record<CodeLineMarker, unknown>,
  winner?: CodeLineMarker,
): Record<CodeLineMarker, string> {
  const highlightLines = lineSetFromRange(attrs.highlightLines);
  const additionLines = lineSetFromRange(attrs.additionLines);
  const deletionLines = lineSetFromRange(attrs.deletionLines);

  if (winner === "highlightLines") {
    removeLines(additionLines, highlightLines);
    removeLines(deletionLines, highlightLines);
  } else if (winner === "additionLines") {
    removeLines(highlightLines, additionLines);
    removeLines(deletionLines, additionLines);
  } else if (winner === "deletionLines") {
    removeLines(highlightLines, deletionLines);
    removeLines(additionLines, deletionLines);
  } else {
    removeLines(additionLines, deletionLines);
    removeLines(highlightLines, deletionLines);
    removeLines(highlightLines, additionLines);
  }

  return {
    highlightLines: compactLineSet(highlightLines),
    additionLines: compactLineSet(additionLines),
    deletionLines: compactLineSet(deletionLines),
  };
}

export function toggleLinesInRange(value: unknown, range: CodeLineRange) {
  const lines = lineSetFromRange(value);
  const allLinesActive = containsRange(lines, range);

  for (let line = range.fromLine; line <= range.toLine; line += 1) {
    if (allLinesActive) {
      lines.delete(line);
    } else {
      lines.add(line);
    }
  }

  return compactLineSet(lines);
}

export function isCodeLineRangeActive(value: unknown, range: CodeLineRange) {
  return containsRange(lineSetFromRange(value), range);
}

function containsRange(lines: Set<number>, range: CodeLineRange) {
  for (let line = range.fromLine; line <= range.toLine; line += 1) {
    if (!lines.has(line)) {
      return false;
    }
  }

  return true;
}
