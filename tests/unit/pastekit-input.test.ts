import { it, expect } from "vitest";
import { readInput, parseInput } from "../../src/lib/pastekit/input";
import { preferredLocale, locales } from "../../src/lib/pastekit/locales";
import { convertedOutput as convert } from "../fixtures/pastekit";
import { readFileSync } from "node:fs";

it("preserves empty columns, separates tables and neutralizes spreadsheet expressions only in TSV", async () => {
  const output = await convert(
    "A|B|C\n---|---|---\n-42|+1.2|=SUM(A1)\n@x||-cmd\n+cmd|x\ty|\n\nD|E\n---|---\n1|2",
    "markdown",
    "",
  );
  expect(output.tables).toEqual([
    "A\tB\tC\n-42\t+1.2\t'=SUM(A1)\n'@x\t\t'-cmd\n'+cmd\tx y\t",
    "D\tE\n1\t2",
  ]);
  expect(output.text).toContain("\t=SUM(A1)");
  expect((await convert(output.text, "code", "")).tables).toEqual([]);
});

it("detects input type, preserves UTF-8 and validates restored data", async () => {
  for (const [name, mode, language] of [
    ["readme.MARKDOWN", "markdown", "javascript"],
    ["notes.txt", "code", ""],
    ["foo.ts", "code", "typescript"],
  ]) {
    const input = await readInput(new File(["\ufeff안녕"], name));
    expect(input).toMatchObject({ mode, language, source: "안녕" });
    expect(parseInput(JSON.stringify(input))).toEqual(input);
    expect(() => parseInput(JSON.stringify({ ...input, language: "unknown" }))).toThrow(
      "Invalid session",
    );
  }
});
it("rejects binary, oversized, empty, unsupported and non-UTF-8 files", async () => {
  for (const file of [
    new File(["a\0"], "a.txt"),
    new File(["a".repeat(2097153)], "a.md"),
    new File([], "a.txt"),
    new File(["a"], "a.exe"),
    new File([new Uint8Array([255])], "a.py"),
  ])
    await expect(readInput(file)).rejects.toThrow(/file|text|encoded|encoding|utf-8/i);
});
it("uses the browser default only after checking the ordered language list", () => {
  expect(preferredLocale(["de-DE", "es-MX", "fr-CA"], "ko-KR")).toBe("es");
  expect(preferredLocale(["de-DE"], "hi-IN")).toBe("hi");
  expect(preferredLocale([], "vi_VN")).toBe("vi");
  expect(preferredLocale(undefined, "ms-MY")).toBe("ms");
  expect(preferredLocale([], "de-DE")).toBe("en");
});

it("matches regional language preferences and has complete catalogs", () => {
  expect(preferredLocale(["de", "ja-JP"])).toBe("ja");
  expect(preferredLocale(["zh-CN"])).toBe("zh-Hans");
  expect(preferredLocale(["zh-Hant", "ko-KR"])).toBe("ko");
  expect(preferredLocale(["de"])).toBe("en");
  expect(preferredLocale(["zh"])).toBe("zh-Hans");
  expect(preferredLocale(["fr-CA", "ja-JP"])).toBe("fr");
  expect(Object.keys(locales)).toHaveLength(12);
  for (const tag of ["es-MX", "fr-FR", "hi-IN", "vi-VN", "ru-RU", "id-ID", "ms-MY", "th-TH"]) {
    const code = tag.slice(0, 2);
    expect(preferredLocale(["de", tag.toUpperCase(), "en"])).toBe(code);
    expect(locales).toHaveProperty(code);
  }
  for (const namespace of ["app", "compare", "settings", "recovery"]) {
    const keys = (locale: string) =>
      Object.keys(
        JSON.parse(readFileSync("locales/" + locale + "/" + namespace + ".json", "utf8")),
      ).sort();
    for (const locale of Object.keys(locales)) expect(keys(locale)).toEqual(keys("en"));
  }
});
