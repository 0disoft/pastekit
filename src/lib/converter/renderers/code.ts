import { protectedCode, renderFacts } from "./facts";
import { resolveMarkdownLanguage } from "../../highlighter/catalog";
import { normalizeCodeFilename } from "../../highlighter/code-block-metadata";
import { readCodeFenceMetadata } from "../../highlighter/fence-metadata";
import { highlightedLineIndexes } from "../../highlighter/highlight-lines";
import { languageFromFilename } from "../../highlighter/language-search";
import { decorateSnippet, lineDecoration, type LineFormat } from "../../highlighter/line-format";
import { parser as md } from "../markdown";
import type { DestinationPolicy } from "../profiles";
import type { ConversionDiagnostic, ConversionOptions } from "../types";

const encoder = new TextEncoder();

export function fenceOptions(info: string) {
  const raw = info.trim().slice(0, 1024);
  const first = raw.split(/\s+/, 1)[0];
  const explicit = first && !/[=./{]/.test(first);
  const { filename, highlightLines } = readCodeFenceMetadata(
    explicit ? raw.slice(first.length) : raw,
  );
  return {
    hint: explicit ? first : (languageFromFilename(filename) ?? ""),
    filename,
    highlights: highlightLines,
  };
}

export function basicCode(source: string, style: string, format?: LineFormat) {
  let html = md.utils.escapeHtml(source);
  if (format && (format.numbers || format.highlights.size)) {
    html = html
      .split(/\r\n?|\n/)
      .map((line, i) => {
        if (i >= format.lineCount) return line;
        const { background, numberStyle } = lineDecoration(i, format);
        const label = format.numbers
          ? `<span aria-hidden="true" style="${numberStyle}">${i + 1}</span>`
          : "";
        return background
          ? `<span style="${background}">${label}${line || "&#8203;"}</span>`
          : label + line;
      })
      .join("\n");
  }
  return `<pre style="${style}"><code>${html}</code></pre>`;
}

export function createCodeRenderer(
  policy: DestinationPolicy,
  options: ConversionOptions,
  diagnostics: ConversionDiagnostic[],
  facts = renderFacts(),
) {
  const {
    theme = "github-light",
    lineNumbers = false,
    showFilename = true,
    signal,
    cache,
  } = options;
  const dark = theme === "github-dark";
  const style = policy.presentation.code + (dark ? ";background:#0d1117;color:#e6edf3" : "");
  let remaining = 256 * 1024;
  let blocks = 0;
  return async function render(source: string, hint: string, filename = "", highlights = "") {
    signal?.throwIfAborted();
    const name = showFilename ? normalizeCodeFilename(filename) : "";
    const label = name
      ? `<div style="font:600 13px/1.6 monospace;overflow-wrap:anywhere;margin:8px 0 4px">${md.utils.escapeHtml(name)}</div>`
      : "";
    const display = policy.capabilities.protectIndent ? protectedCode(source, facts) : source;
    if (policy.capabilities.code === "plain") {
      facts.plainCode++;
      return label + basicCode(display, "white-space:pre-wrap");
    }
    const plain = () => {
      facts.monoCode++;
      return display;
    };
    const language = resolveMarkdownLanguage(hint);
    if (!language && hint && !/^(txt|text|plaintext|plain)$/i.test(hint))
      diagnostics.push({ code: "unknown-language", language: hint });
    // Bound both tokenization and per-line DOM expansion before loading a grammar.
    const bytes = source.length > 65536 ? Infinity : encoder.encode(source).byteLength;
    const lines = bytes <= 65536 ? source.split(/\r\n?|\n/, 2002) : [];
    const lineCount = Math.max(1, lines.length - Number(/[\r\n]$/.test(source)));
    if (
      ++blocks > 160 ||
      bytes > 65536 ||
      bytes > remaining ||
      lineCount > 2000 ||
      lines.some((line) => line.length > 4096)
    ) {
      diagnostics.push({ code: "large-code" });
      return label + basicCode(plain(), style);
    }
    remaining -= bytes;
    const format = {
      dark,
      numbers: lineNumbers,
      highlights: highlightedLineIndexes(highlights.slice(0, 1024), lineCount),
      lineCount,
    };
    if (!language || theme === "mono" || policy.capabilities.code === "mono")
      return label + basicCode(plain(), style, format);
    // Shiki does not split lone CR lines. Keep the original text for plain copies.
    const snippet = display.replace(/\r\n?/g, "\n");
    const key = cache ? JSON.stringify([language, theme, snippet]) : "";
    const cached = cache?.get(key);

    try {
      let tokens = cached;
      if (tokens === undefined) {
        const { highlightSnippet } = await import("../../highlighter/snippet");
        signal?.throwIfAborted();
        tokens = await highlightSnippet(snippet, language, dark, signal);
        signal?.throwIfAborted();
      }
      const html = decorateSnippet(tokens, style, format);
      if (cached === undefined) cache?.set(key, tokens);
      if (tokens.includes('<span style="color:')) facts.coloredCode++;
      return label + html;
    } catch {
      signal?.throwIfAborted();
      diagnostics.push({ code: "highlight-failed", language });
      return label + basicCode(plain(), style, format);
    }
  };
}
