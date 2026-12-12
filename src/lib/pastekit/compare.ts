import { blockLocations } from "./fragments";
import { maxRoundtripHtmlChars } from "../paste-fragment";
import type { Transfer } from "./transfer";
import { snapshot } from "./comparison/snapshot";
import { compact } from "./comparison/normalize";
import { diagnose, type Check, type Difference } from "./comparison/diagnose";
import { repairFactory, type Repair } from "./comparison/repairs";
export { resolvedLink, type Repair } from "./comparison/repairs";
export type Finding = Difference & { repairs: Repair[] };
export function comparePaste(
  basis: Transfer,
  html: string,
  text: string,
): { checks: Check[]; findings: Finding[]; plain: boolean } {
  const rich = basis.kind === "rich";
  if (!rich || !html) {
    if (!text.trim() || text.length > maxRoundtripHtmlChars) throw new Error("Invalid paste");
    const normalize = rich ? compact : (value: string) => value.replace(/\r\n?/g, "\n");
    const before = normalize(basis.text),
      after = normalize(text);
    const same = before === after || (rich && snapshot(basis.output.html).body === after);
    return {
      plain: true,
      checks: [{ key: "body", same }],
      findings: same ? [] : [{ key: "body", state: "content", before, after, repairs: [] }],
    };
  }
  const { checks, findings } = diagnose(
    snapshot(basis.output.html),
    snapshot(html),
    basis.output.blocks,
    blockLocations(basis.output),
  );
  const repairs = repairFactory(basis.output);
  return {
    plain: false,
    checks,
    findings: findings.map((item) => ({ ...item, repairs: repairs(item) })),
  };
}
