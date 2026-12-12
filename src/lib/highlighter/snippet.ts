import { getHighlighter, loadLanguage, loadTheme } from "./engine";
import { shikiLanguageFor, type LanguageId } from "./catalog";

export async function highlightSnippet(
  code: string,
  language: LanguageId,
  dark: boolean,
  signal?: AbortSignal,
) {
  const highlighter = await getHighlighter();
  const theme = dark ? "github-dark" : "github-light";
  await Promise.all([loadLanguage(highlighter, language), loadTheme(highlighter, theme)]);
  signal?.throwIfAborted();
  return highlighter.codeToHtml(code, {
    lang: shikiLanguageFor(language),
    theme,
    tabindex: false,
    transformers: [
      {
        pre(node) {
          // Keep Shiki's escaped token spans, independent of the destination.
          node.properties.style = "pastekit-style";
        },
      },
    ],
  });
}
