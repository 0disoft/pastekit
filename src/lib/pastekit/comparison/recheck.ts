import { methods } from "./repairs";
import type { Target } from "./batch";
import type { comparePaste, Repair } from "../compare";
import type { Transfer } from "../transfer";
import type { Difference } from "./diagnose";
type Result = ReturnType<typeof comparePaste>;
type Key = Difference["key"];
export interface Trial {
  method: Repair["kind"] | "batch";
  targets?: Target[];
  target: string;
  initial?: string[];
  failures: number;
  checked: boolean;
  revision?: number;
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
    revision: location?.location?.revision,
    target: location ? location.key + "/" + location.index : "resolved",
    initial: result && !result.plain ? issues(result) : undefined,
    failures: 0,
    checked: false,
  };
}
export { carryFailures } from "./carry-failures";
function evaluateBatch(targets: Target[], result: Result) {
  const checks = new Map(result.checks.map((c) => [c.key, c]));
  const byKey = new Map<string, number>();
  const counts = { resolved: 0, remaining: 0, added: 0, unknown: 0 };
  targets.forEach(({ method, index }, i) => {
    const key = methods[method].batch;
    byKey.set(key + "/" + index, i);
    if (key === "borders") byKey.set("tables/" + index, i);
  });
  const losses = new Set<number>();
  let bodyUnknown = false;
  for (const f of result.findings) {
    if (result.plain) break;
    if (f.key === "body" && f.index === undefined && f.state !== "added") {
      bodyUnknown = true;
      continue;
    }
    const i = byKey.get(f.key + "/" + f.index);
    if (i !== undefined) losses.add(i);
    else if (!checks.get(f.key)?.unknown && f.state !== "unknown") counts.added++;
  }
  const items = targets.map((target, i) => {
    const key = methods[target.method].batch;
    const check = checks.get(key);
    const uncertain =
      result.plain ||
      !check ||
      check.unknown ||
      (key === "borders" && checks.get("tables")?.unknown) ||
      (key === "body" && bodyUnknown);
    const state = uncertain
      ? ("unknown" as const)
      : losses.has(i)
        ? ("remaining" as const)
        : ("resolved" as const);
    counts[state]++;
    return { ...target, state };
  });
  return { batch: true, items, counts } as const;
}
export function evaluateTrial(part: PartialCopy, basis: Transfer, result: Result) {
  const trial = part.trial;
  if (!trial || part.output.sourceRevision !== basis.output.sourceRevision) return;
  if (trial.revision !== undefined && trial.revision !== basis.output.sourceRevision) return;
  if (trial.method === "batch")
    return part === basis && trial.targets ? evaluateBatch(trial.targets, result) : undefined;
  if (part !== basis) {
    if (basis.kind !== "rich" || trial.method === "resolved") return;
    if (!trial.initial) return { unknown: true } as const;
  }
  if (result.plain && basis.kind === "rich") return { unknown: true } as const;
  const current = issues(result);
  if (!current) return { unknown: true } as const;
  const partial = part === basis;
  const key = trial.method === "resolved" ? "links" : methods[trial.method].check;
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
