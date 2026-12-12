import type { ConversionDiagnostic } from "../converter/types";

const keys = {
  "image-alt-only": "app:images",
  "unknown-language": "app:unsupported",
  "highlight-failed": "app:fallback",
  "large-code": "app:limitCode",
  "unresolved-link": "app:unresolved",
  "wide-table": "app:wide",
} as const;

export function groupDiagnostics(issues: ConversionDiagnostic[], byBlock = false) {
  type Code = keyof typeof keys;
  const groups = new Map<
    string,
    { code: Code; message: (typeof keys)[Code]; blockId?: string; count: number }
  >();
  for (const { code, blockId } of issues) {
    if (code === "large-document" || code === "conversion-failed") continue;
    const key = byBlock ? blockId + ":" + code : code;
    const group = groups.get(key);
    if (group) group.count++;
    else
      groups.set(key, {
        code,
        message: keys[code],
        blockId: byBlock ? blockId : undefined,
        count: 1,
      });
  }
  return [...groups.values()];
}
