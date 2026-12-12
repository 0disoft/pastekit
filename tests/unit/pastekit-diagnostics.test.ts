import { expect, it } from "vitest";
import { groupDiagnostics } from "../../src/lib/pastekit/diagnostics";
import type { ConversionDiagnostic } from "../../src/lib/converter/types";

it("uses the same message for summary and per-block counts without merging unrelated blocks", () => {
  const issues: ConversionDiagnostic[] = [
    { code: "image-alt-only", blockId: "b0" },
    { code: "image-alt-only", blockId: "b0" },
    { code: "image-alt-only", blockId: "b1" },
    { code: "unresolved-link", blockId: "b1" },
    { code: "conversion-failed" },
    { code: "large-document" },
  ];
  expect(groupDiagnostics(issues).map((i) => [i.message, i.count])).toEqual([
    ["app:images", 3],
    ["app:unresolved", 1],
  ]);
  expect(groupDiagnostics(issues, true).map((i) => [i.message, i.blockId, i.count])).toEqual([
    ["app:images", "b0", 2],
    ["app:images", "b1", 1],
    ["app:unresolved", "b1", 1],
  ]);
});
