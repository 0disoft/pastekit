import { expect, it } from "vitest";
import { lineRange } from "../../src/lib/pastekit/fragments";

it.each(["\r\n", "\r", "\n"])("selects textarea lines for %j file endings", (eol) => {
  const source = ["😀", "", "first", "second", "tail"].join(eol);
  const textarea = "😀\n\nfirst\nsecond\ntail";
  expect(textarea.slice(...lineRange(source, 3, 4))).toBe("first\nsecond");
});
