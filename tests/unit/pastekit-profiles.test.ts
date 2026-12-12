import { expect, it } from "vitest";
import { convertedOutput as convert, markdownCases } from "../fixtures/pastekit";

const budgets = { email: 11700, document: 9500, universal: 8000 };
const structure = (html: string) =>
  html.replace(/ (?:style|border|cellspacing|cellpadding|bgcolor)="[^"]*"/g, "");
for (const profile of ["email", "document"] as const) {
  it.each(markdownCases)(profile + " preserves %s", async (_name, source, text) => {
    const result = await convert(source, "markdown", "", profile);
    const base = await convert(source, "markdown", "");
    expect(result.text).toBe(text);
    expect(structure(result.html)).toBe(structure(base.html));
    expect(result.tables).toEqual(base.tables);
    expect(result.diagnostics).toEqual(base.diagnostics);
  });
}
for (const profile of ["universal", "email", "document"] as const) {
  it(profile + " stays within the aggregate HTML byte budget", async () => {
    const results = await Promise.all(
      markdownCases.map(([, source]) => convert(source, "markdown", "", profile)),
    );
    expect(results.reduce((sum, result) => sum + result.stats.htmlBytes, 0)).toBeLessThanOrEqual(
      budgets[profile],
    );
  });
}
