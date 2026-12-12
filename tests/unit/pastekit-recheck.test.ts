import { it, expect } from "vitest";
import { convertedOutput } from "../fixtures/pastekit";
import { fitsHistory, partTransfer, transfer } from "../../src/lib/pastekit/transfer";
import {
  carryFailures,
  evaluateTrial,
  trialFor,
  type PartialCopy,
} from "../../src/lib/pastekit/comparison/recheck";
import type { Finding, comparePaste } from "../../src/lib/pastekit/compare";

const loss = (key: Finding["key"], index = 0): Finding => ({
  key,
  index,
  state: "missing",
  repairs: [],
});
function result(...findings: Finding[]): ReturnType<typeof comparePaste> {
  return {
    checks: [{ key: "code", same: !findings.some((f) => f.key === "code") }],
    findings,
    plain: false,
  };
}
async function setup() {
  const source = "~~~txt\n  keep\n~~~\n\nsecret";
  const parent = transfer(await convertedOutput(source, "markdown", "", "gmail"), source);
  const partial = partTransfer(parent, { html: "<pre>  keep</pre>", text: "  keep" });
  const trial = trialFor(
    "indentCode",
    result(loss("code"), loss("links"), loss("borders", 2)),
    loss("code"),
  );
  return { parent, part: { ...partial, trial } };
}
it("retains only the partial payload, profile and revision and limits each slot", async () => {
  const { parent, part } = await setup();
  expect(part.output.profile).toBe("gmail");
  expect(part.output.sourceRevision).toBe(parent.output.sourceRevision);
  expect(JSON.stringify(part)).not.toContain("secret");
  expect(part.output.blocks).toEqual([]);
  expect(fitsHistory(part)).toBe(true);
  expect(fitsHistory(partTransfer(parent, { text: "a".repeat(1_500_001) }))).toBe(false);
  expect(fitsHistory(partTransfer(parent, { text: "ok", html: "b".repeat(1_500_001) }))).toBe(
    false,
  );
  expect(partTransfer(parent, { text: "<pre/>", format: "html" }, true)).toMatchObject({
    manual: true,
    kind: "html",
    text: "<pre/>",
  });
  expect(partTransfer(parent, { text: "A\tB", format: "table" }).kind).toBe("table");
});
it("counts only matching revisions and separates remaining issues from new losses", async () => {
  const { parent, part } = await setup();
  expect(
    evaluateTrial(
      part,
      { ...parent, output: { ...parent.output, sourceRevision: 99_999 } },
      result(),
    ),
  ).toBeUndefined();
  expect(evaluateTrial(part, parent, result(loss("borders", 2), loss("links", 1)))).toMatchObject({
    resolved: 2,
    remaining: 1,
    added: 1,
    partial: false,
  });
  expect(evaluateTrial(part, parent, result(loss("tables", 2)))).toMatchObject({
    remaining: 1,
    added: 1,
  });
  expect(evaluateTrial(part, part, result())).toMatchObject({
    resolved: 1,
    remaining: 0,
    added: 0,
    partial: true,
  });
});
it("does not infer rich repairs from plain or ambiguous results", async () => {
  const { part } = await setup();
  expect(evaluateTrial(part, part, { ...result(), plain: true })).toEqual({ unknown: true });
  expect(
    evaluateTrial(part, part, {
      ...result(),
      checks: [{ key: "code", same: false, unknown: true }],
    }),
  ).toEqual({ unknown: true });
  expect(part.trial.checked).toBe(false);
});
it("requires two independent unsuccessful attempts on the same part", async () => {
  const { part } = await setup();
  const failed = result(loss("code"));
  for (let i = 0; i < 3; i++)
    expect(evaluateTrial(part, part, failed)).toMatchObject({ suggest: false });
  expect(part.trial.failures).toBe(1);
  const retry: PartialCopy = carryFailures(
    { ...part, trial: trialFor("indentCode", failed, loss("code")) },
    part,
  );
  expect(evaluateTrial(retry, retry, failed)).toMatchObject({ suggest: true });
  const other = carryFailures(
    { ...part, trial: trialFor("indentCode", failed, loss("code", 1)) },
    retry,
  );
  expect(evaluateTrial(other, other, failed)).toMatchObject({ suggest: false });
});
