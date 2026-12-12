import type { ConversionReport } from "../converter/types";

// Markdown fragments are contiguous and the full plain text is their join.
// Only the worker transport uses this representation. No public schema change.
type Packed = Omit<ConversionReport, "text" | "fragments"> & {
  text: Omit<ConversionReport["text"], "value"> & { state: "ready" | "degraded" };
  first: number;
  ids: string[];
  ends: number[];
  parts: string[];
};
export function pack(report: ConversionReport): ConversionReport | Packed {
  const { fragments, text, ...rest } = report;
  if (!fragments || fragments.length < 128 || text.state === "blocked") return report;
  return {
    ...rest,
    text: { state: text.state, issues: text.issues },
    first: fragments[0].start,
    ids: fragments.map((f) => f.blockId),
    ends: fragments.map((f) => f.end),
    parts: fragments.map((f) => f.text),
  };
}
export function unpack(report: ConversionReport | Packed): ConversionReport {
  if (!("parts" in report)) return report;
  const { first, ids, ends, parts, text, ...rest } = report;
  return {
    ...rest,
    text: { ...text, value: parts.join("\n\n") },
    fragments: parts.map((value, i) => ({
      blockId: ids[i],
      start: i === 0 ? first : ends[i - 1],
      end: ends[i],
      text: value,
    })),
  };
}
