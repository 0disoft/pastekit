import { expect, it } from "vitest";
import { InputSession } from "../../src/lib/pastekit/input-session.svelte";
import { CopyHistory } from "../../src/lib/pastekit/copy-history.svelte";
import { transfer } from "../../src/lib/pastekit/transfer";
import { trialFor } from "../../src/lib/pastekit/comparison/recheck";
import { convertedOutput } from "../fixtures/pastekit";

it("undo restores input metadata without rolling back output styling", () => {
  const session = new InputSession();
  session.edit("print(1)");
  session.setMode("code");
  session.language = "python";
  session.settings.filename = "name.py";
  session.settings.highlights = "1";
  session.baseUrl = "https://example.org/";
  const before = session.snapshot();
  session.clear();
  expect(session.snapshot()).toMatchObject({
    source: "",
    filename: "",
    highlights: "",
    baseUrl: undefined,
  });
  session.settings.theme = "mono";
  session.undo();
  expect(session.snapshot()).toEqual(before);
  expect(session.settings.theme).toBe("mono");
  expect(session.previous).toBeUndefined();
  session.clear();
  session.edit("new");
  session.undo();
  expect(session.source).toBe("new");
});

it("keeps the other history slot when a partial copy exceeds the limit", async () => {
  const history = new CopyHistory();
  const output = await convertedOutput("first", "markdown", "");
  const basis = transfer(output, "first");
  history.record({ origin: "editor", basis }, false);
  history.record({ origin: "editor", basis: transfer(output, "first", "text", "A\tB") }, true);
  expect(history.partial).toMatchObject({
    source: "",
    text: "A\tB",
    manual: true,
    kind: "table",
    output: { blocks: [] },
  });
  expect(history.preferred).toBe("partial");
  history.record({ origin: "comparison", basis, part: { text: "a".repeat(1_500_001) } }, false);
  expect(history.limited).toBe(true);
  expect(history.partial).toBeUndefined();
  expect(history.last).toEqual(basis);
  expect(history.preferred).toBe("last");
  history.clear();
  expect(history.last).toBeUndefined();
  expect(history.limited).toBe(false);
  expect(history.preferred).toBe("preview");
});

it("rechecks a manually recopied repair without losing its failure count or replacing the full copy", async () => {
  const history = new CopyHistory();
  const basis = transfer(await convertedOutput("text", "markdown", ""), "text");
  history.record({ origin: "editor", basis }, false);
  const trial = { ...trialFor("indentCode"), failures: 1, checked: true };
  history.record({ origin: "comparison", basis, part: { text: "  text" }, trial }, false);
  const partial = history.partial;
  if (!partial) throw new Error("Expected a partial copy");
  history.record({ origin: "comparison", basis: partial }, true);
  expect(history.partial).toMatchObject({ manual: true, trial: { failures: 1, checked: false } });
  expect(partial.trial?.checked).toBe(true);
  expect(history.last).toEqual(basis);
  history.clear();
  expect(history.partial).toBeUndefined();
});
