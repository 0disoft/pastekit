import type { comparePaste, Repair } from "../compare";
import type { Transfer } from "../transfer";
import type { Difference } from "./diagnose";
type Result = ReturnType<typeof comparePaste>;
type Key = Difference["key"];
export interface Trial {
  method: Repair["kind"];
  target: string;
  initial?: string[];
  failures: number;
  checked: boolean;
}
export interface PartialCopy extends Transfer {
  trial?: Trial;
}

// Locations are indices in the original copy. Never retain pasted text or DOM nodes.
function issues(result: Result) {
  if (result.checks.some((c) => c.unknown) || result.findings.length > 2000) return;
  const ids = new Set<string>();
  const extras = new Map<Key, number>();
  for (const f of result.findings) {
    if (f.state === "added" && f.index === undefined) {
      const count = extras.get(f.key) ?? 0;
      ids.add(f.key + "/extra/" + count);
      extras.set(f.key, count + 1);
      continue;
    }
    if (f.state === "unknown" || (f.index === undefined && f.key !== "body")) return;
    ids.add(f.key + "/" + (f.index ?? 0) + (f.state === "moved" ? "/move" : ""));
  }
  return [...ids];
}
export function trialFor(method: Repair["kind"], result?: Result, location?: Difference): Trial {
  return {
    method,
    target: location ? location.key + "/" + location.index : "resolved",
    initial: result && !result.plain ? issues(result) : undefined,
    failures: 0,
    checked: false,
  };
}
export function carryFailures(next: PartialCopy, previous?: PartialCopy) {
  const a = next.trial,
    b = previous?.trial;
  if (
    a &&
    b &&
    next.output.sourceRevision === previous?.output.sourceRevision &&
    a.method === b.method &&
    a.target === b.target &&
    next.text === previous.text &&
    next.output.html === previous.output.html
  )
    a.failures = b.failures;
  return next;
}
const expected: Record<Repair["kind"], Key> = {
  emailTable: "borders",
  indentCode: "code",
  monoCode: "code",
  resolved: "links",
  linkText: "body",
  tsv: "body",
};
export function evaluateTrial(part: PartialCopy, basis: Transfer, result: Result) {
  const trial = part.trial;
  if (!trial || part.output.sourceRevision !== basis.output.sourceRevision) return;
  if (part !== basis) {
    if (basis.kind !== "rich" || trial.method === "resolved") return;
    if (!trial.initial) return { unknown: true } as const;
  }
  if (result.plain && basis.kind === "rich") return { unknown: true } as const;
  const current = issues(result);
  if (!current) return { unknown: true } as const;
  const partial = part === basis;
  const key = expected[trial.method];
  const before = partial ? [key + "/0"] : trial.initial!;
  const prior = new Set(before);
  const after = new Set(current);
  // Missing parent structures hide child styling. Do not count these as fixes.
  const hidden = (id: string) =>
    (id.startsWith("borders/") && after.has(id.replace("borders/", "tables/"))) ||
    (id.startsWith("colors/") && after.has(id.replace("colors/", "code/")));
  if (partial && !result.checks.some((c) => c.key === key)) return { unknown: true } as const;
  const remaining = before.filter((id) => after.has(id) || hidden(id)).length;
  const added = current.filter((id) => !prior.has(id)).length;
  const failed = partial ? remaining + added > 0 : after.has(trial.target) || hidden(trial.target);
  if (!trial.checked) {
    trial.checked = true;
    trial.failures = failed ? trial.failures + 1 : 0;
  }
  return {
    unknown: false,
    resolved: before.length - remaining,
    remaining,
    added,
    suggest: failed && trial.failures >= 2,
    partial,
  } as const;
}
