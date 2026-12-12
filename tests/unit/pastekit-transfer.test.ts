import { expect, it } from "vitest";
import { align, transfer } from "../../src/lib/pastekit/transfer";
import { convertedOutput } from "../fixtures/pastekit";

it("matches reordered items and refuses to guess which duplicate was dropped", () => {
  expect(align(["a", "b", "c", "b", "d"], ["c", "b", "a"])).toEqual([
    2,
    "unknown",
    0,
    "unknown",
    "missing",
  ]);
  expect(align(["a", "b", "a"], ["a", "a", "b"])).toEqual([0, 2, 1]);
  expect(align(["a"], ["a", "a"])).toEqual(["unknown"]);
});

it("retains source locations and unrendered destinations outside the HTML", async () => {
  const source = "[A](../a) **[B](https://example.org/)**\n\n~~~text\n  x\n~~~";
  const output = await convertedOutput(source, "markdown", "");
  const item = transfer(output, source);
  expect(item.output.blocks[0]).toMatchObject({
    startLine: 1,
    links: 1,
    emphasis: 1,
    unresolved: [{ label: "A", href: "../a" }],
  });
  expect(item.output.blocks[1]).toMatchObject({ startLine: 3, endLine: 5, codeText: "  x\n" });
  expect(item.output.html).not.toMatch(/data-(block|source)/);
  expect(item.text).toBe(output.text);
  expect(transfer(output, source, "html").text).toBe(output.html);
  expect(transfer(output, source, "text", "row", true)).toMatchObject({
    manual: true,
    kind: "table",
    text: "row",
  });
});
