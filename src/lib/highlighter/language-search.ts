import {
  languageDefinition,
  resolveMarkdownLanguage,
  supportedLanguages,
  type LanguageId,
} from "./catalog";

const extensions: Partial<Record<LanguageId, string[]>> = {
  c: ["h"],
  cpp: ["hh", "hpp", "cxx", "hxx"],
  javascript: ["cjs"],
  typescript: ["cts"],
  html: ["htm"],
  python: ["pyw", "pyi"],
  bash: ["bashrc"],
  julia: ["jl"],
  mojo: ["🔥"],
  asm: ["s"],
};

export function languageFromFilename(filename: string): LanguageId | undefined {
  const suffix = filename
    .trim()
    .toLowerCase()
    .match(/\.([^./\\]+)$/u)?.[1];
  if (!suffix) return;
  return (
    resolveMarkdownLanguage(suffix) ??
    supportedLanguages.find(({ id }) => extensions[id]?.includes(suffix))?.id
  );
}

export function searchLanguages(input: string) {
  const query = input.trim().toLowerCase();
  const exact = languageFromFilename(query) ?? resolveMarkdownLanguage(query);
  return supportedLanguages
    .filter(({ id, label }) => {
      const { aliases = [] } = languageDefinition(id);
      return (
        id === exact ||
        [id, label, ...aliases, ...(extensions[id] ?? [])].some((item) =>
          item.toLowerCase().includes(query),
        )
      );
    })
    .sort((a, b) => Number(b.id === exact) - Number(a.id === exact));
}
