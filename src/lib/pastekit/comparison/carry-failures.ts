import type { PartialCopy } from "./recheck";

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
