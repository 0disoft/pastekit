import { expect, it } from "vitest";
import { convertedOutput } from "../fixtures/pastekit";
import { choices, conflict, prepareBatch } from "../../src/lib/pastekit/comparison/batch";
import { blockLocations } from "../../src/lib/pastekit/fragments";
import { partTransfer, transfer } from "../../src/lib/pastekit/transfer";
import { evaluateTrial, type PartialCopy } from "../../src/lib/pastekit/comparison/recheck";
import type { Finding } from "../../src/lib/pastekit/compare";

it("excludes uncertain, nested and multi-link edits, and rejects conflicts and stale choices", async () => {
  const source =
    "[one](https://example.org/a)\n\n> [nested](https://example.org/b)\n\n[two](https://example.org/c) [three](https://example.org/d)";
  const output = await convertedOutput(source, "markdown", "");
  const locations = blockLocations(output);
  const findings = output.blocks
    .filter((block) => block.links)
    .map((block, index): Finding => ({
      key: "links",
      block,
      index,
      state: "missing",
      location: locations.get(block.id),
      before: "one",
      repairs: [{ kind: "linkText", text: "one" }],
    }));
  expect(findings).toHaveLength(3);
  const result = { checks: [], plain: false, findings };
  const selected = choices(result);
  expect(selected).toHaveLength(1);
  expect(selected[0].finding.block?.startLine).toBe(1);
  expect(choices({ ...result, checks: [{ key: "links", unknown: true, same: false }] })).toEqual(
    [],
  );
  expect(conflict([...selected, ...selected])).toBe(true);
  expect(
    prepareBatch({ ...output, sourceRevision: output.sourceRevision + 1 }, selected),
  ).toBeUndefined();
});

it("isolates uncertainty per replacement and never treats a missing table as restored borders", async () => {
  const output = await convertedOutput("A|B\n---|---\nx|y", "markdown", "");
  const original = transfer(output, "");
  const part: PartialCopy = {
    ...partTransfer(original, { text: "test", html: "<p>test</p>" }),
    trial: {
      method: "batch",
      checked: false,
      target: "batch",
      failures: 0,
      revision: output.sourceRevision,
      targets: [
        { line: 1, method: "emailTable", index: 0 },
        { line: 5, method: "indentCode", index: 0 },
        { line: 9, method: "linkText", index: 0 },
      ],
    },
  };
  const findings: Finding[] = [
    { key: "tables", index: 0, state: "missing", repairs: [] },
    { key: "structure", state: "added", repairs: [] },
  ];
  expect(
    evaluateTrial(part, part, {
      plain: false,
      checks: [
        { key: "tables", same: false },
        { key: "borders", same: false },
        { key: "code", same: false, unknown: true },
        { key: "body", same: true },
      ],
      findings,
    }),
  ).toMatchObject({
    counts: { resolved: 1, remaining: 1, unknown: 1, added: 1 },
    items: [{ state: "remaining" }, { state: "unknown" }, { state: "resolved" }],
  });
  expect(evaluateTrial(part, original, { plain: false, checks: [], findings: [] })).toBeUndefined();
});
