import { expect, it } from "vitest";
import { getHighlighter, loadLanguage, loadTheme } from "../../src/lib/highlighter/engine";
import { resolveMarkdownLanguage } from "../../src/lib/highlighter/catalog";
import { highlightCodeTokens } from "../../src/lib/editor/code-block-highlight";
import { languageFromFilename } from "../../src/lib/highlighter/language-search";

async function scopes(lang: "fairyc" | "browniec", source: string) {
  const h = await getHighlighter();
  await Promise.all([loadLanguage(h, lang), loadTheme(h, "github-light")]);
  return h
    .codeToTokens(source, { lang, theme: "github-light", includeExplanation: true })
    .tokens.flat()
    .flatMap((t) => t.explanation!.map((e) => [e.content, e.scopes.at(-1)!.scopeName]));
}
it("recognizes contextual Fairy C declarations and state codecs", async () => {
  const source =
    "state {\n  cell u64 n;\n  map bytes20 bytes32 balances;\n}\n burn coin;\nstatic_assert(true);";
  const tokens = await scopes("fairyc", source);
  for (const word of ["state", "cell", "map", "burn", "static_assert"])
    expect(tokens).toContainEqual([word, "keyword.other.contextual.fairyc"]);
  for (const word of ["u64", "bytes20", "bytes32"])
    expect(tokens).toContainEqual([word, "storage.type.fairyc"]);
  expect(
    await scopes("fairyc", '// burn coin;\nlet name = "cell u64 counter;";'),
  ).not.toContainEqual(["cell", "keyword.other.contextual.fairyc"]);
});
it("distinguishes byte escapes, ignores, paths, methods and properties in Brownie C", async () => {
  const source =
    'case .ok(_): { var Buffer b = bytes::empty(); _ = b.push(42); if (r.is_ok) { return b"\\u{41}"; } }\n"\\u{41}"';
  const tokens = await scopes("browniec", source);
  for (const [word, kind] of [
    ["_", "constant.language"],
    ["bytes", "entity.name.namespace"],
    ["::", "keyword.operator"],
    ["push", "support.function"],
    ["is_ok", "variable.other.property"],
    ["\\u{41}", "invalid.illegal.escape"],
    ["\\u{41}", "constant.character.escape"],
  ])
    expect(tokens).toContainEqual([word, kind + ".browniec"]);
});
it("retains filename detection and recognizes aliases and legacy editor tokens", () => {
  for (const [lang, suffix, alias, source, word] of [
    ["fairyc", "fy", "fairy-c", "burn coin;", "burn"],
    ["browniec", "brc", "brownie-c", "case .ok(_): {}", "_"],
  ]) {
    expect(languageFromFilename("main." + suffix)).toBe(lang);
    expect(resolveMarkdownLanguage(alias)).toBe(lang);
    expect(
      highlightCodeTokens(source, lang)
        .filter((t) => t.kind === "keyword")
        .map((t) => source.slice(t.from, t.to)),
    ).toContain(word);
  }
});
