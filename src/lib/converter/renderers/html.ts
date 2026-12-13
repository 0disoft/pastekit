import type { RenderCache } from "../reuse";
import type { Env, Token } from "markdown-it";
import { parser as md, type parseMarkdown } from "../markdown";
import { createCodeRenderer, fenceOptions } from "./code";
import { renderFacts } from "./facts";
import type { ConversionDiagnostic, ConversionOptions, RenderFacts } from "../types";

import { alignColumns } from "./columns";
import { protectIndent } from "../indent";
import { policies, type DestinationPolicy } from "../profiles";
import { linkSuffix, renderPlainText } from "./plain-text";

md.renderer.rules.image = (tokens, i) => md.utils.escapeHtml(tokens[i].content);
md.renderer.rules.fence = md.renderer.rules.code_block = (tokens, i) =>
  String(tokens[i].meta?.html ?? "");

interface RenderEnv extends Env {
  facts?: RenderFacts;
}

const renderers = new WeakMap<DestinationPolicy, typeof md.renderer>();
function rendererFor(policy: DestinationPolicy) {
  const existing = renderers.get(policy);
  if (existing) return existing;
  const renderer: typeof md.renderer = Object.create(md.renderer);
  renderer.rules = { ...md.renderer.rules };
  const { styles, attributes: extra } = policy.presentation;
  const attributes = new Map<string, string>();
  const extras = new Map<string, string>();
  for (const [type, attrs] of Object.entries(extra ?? {})) {
    extras.set(type, md.renderer.renderAttrs({ attrs: Object.entries(attrs) }));
  }
  for (const [type, style] of Object.entries(styles)) {
    attributes.set(type, (extras.get(type) ?? "") + ' style="' + md.utils.escapeHtml(style) + '"');
  }
  if (policy.capabilities.headings === "bold") {
    renderer.rules.heading_open = (tokens, i, _options, env?: RenderEnv) => {
      if (env?.facts) env.facts.boldHeadings++;
      return "<p" + md.renderer.renderAttrs(tokens[i]) + "><strong>";
    };
    renderer.rules.heading_close = () => "</strong></p>\n";
  }
  if (policy.capabilities.links === "inline-url") {
    renderer.rules.link_open = () => "";
    renderer.rules.link_close = (tokens, i, _options, env?: RenderEnv) => {
      let start = i - 1;
      while (start >= 0 && tokens[start].type !== "link_open") start--;
      if (start < 0) return "";
      const label = tokens
        .slice(start + 1, i)
        .map((t) => t.content)
        .join("");
      const href = String(tokens[start].attrGet("href") ?? "");
      const suffix = linkSuffix(
        label,
        env?.links instanceof Map ? (env.links.get(href) ?? href) : href,
      );
      if (env?.facts && suffix) env.facts.expandedLinks++;
      return md.utils.escapeHtml(suffix);
    };
  }
  renderer.renderAttrs = (token) => {
    if (!("type" in token) || typeof token.type !== "string") return md.renderer.renderAttrs(token);
    const attrs = attributes.get(token.type);
    if (!attrs) return md.renderer.renderAttrs(token) + (extras.get(token.type) ?? "");
    if (!token.attrs?.length) return attrs;
    // Markdown-it emits the alignment before any profile attributes.
    // Preserve ordering and merge the style instead of emitting it twice.
    const type = token.type;
    if (!token.attrs.some(([name]) => name === "style"))
      return md.renderer.renderAttrs(token) + attrs;
    const merged = md.renderer.renderAttrs({
      attrs: token.attrs.map(([name, value]) => [
        name,
        name === "style" ? value + ";" + styles[type] : value,
      ]),
    });
    return merged + (extras.get(type) ?? "");
  };
  renderers.set(policy, renderer);
  return renderer;
}

// Table replacements stay inside the containing quote/list and keep root offsets.
function renderPart(
  renderer: typeof md.renderer,
  tokens: Token[],
  mode: DestinationPolicy["capabilities"]["tables"],
  facts: RenderFacts,
  links?: ReadonlyMap<string, string>,
) {
  if (mode === "html") return renderer.render(tokens, md.options, { facts, links });
  let start = 0,
    html = "";
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type !== "table_open") continue;
    html += renderer.render(tokens.slice(start, i), md.options, { facts, links });
    const from = i;
    while (i < tokens.length && tokens[i].type !== "table_close") i++;
    start = i + 1;
    const tables: string[] = [];
    const plain = renderPlainText(tokens.slice(from, start), tables, links, undefined, facts);
    if (mode === "tsv") facts.tsvTables++;
    else facts.textTables++;
    const text = mode === "tsv" ? tables[0] : alignColumns(plain.split("\n"));
    html += "<pre>" + md.utils.escapeHtml(text) + "</pre>\n";
  }
  return html + renderer.render(tokens.slice(start), md.options, { facts, links });
}

// Re-render edited link targets without discarding previously highlighted nested code.
export function renderSelectionPart(
  tokens: Token[],
  policy: DestinationPolicy,
  links: ReadonlyMap<string, string>,
  original: string,
) {
  const { textContainers, links: linkMode, tables } = policy.capabilities;
  if (textContainers) return portableHtml(tokens, links, policy);
  if (linkMode === "anchor" && tables === "html") return original;
  const snippets = original.matchAll(
    /(?:<div style="font:600 [^"]*">[^<]*<\/div>)?<pre [^>]*><code[^>]*>[\s\S]*?<\/code><\/pre>/g,
  );
  for (const token of tokens) {
    if (token.type === "fence" || token.type === "code_block")
      token.meta = { ...token.meta, html: snippets.next().value?.[0] };
  }
  return renderPart(rendererFor(policy), tokens, tables, renderFacts(), links);
}

// Reuse the plain renderer for structure, including nested tables and quotes.
// Only the rich representation gets padding. Text and spreadsheet bytes stay stable.
export function portableHtml(
  tokens: Token[],
  links?: ReadonlyMap<string, string>,
  policy = policies.portable,
  facts?: RenderFacts,
) {
  if (tokens[0].type === "heading_open" || tokens[0].type === "paragraph_open") {
    return rendererFor(policy).render(tokens, md.options, { links, facts });
  }
  const content = renderPlainText(
    tokens,
    [],
    links,
    (value, kind) => {
      if (facts && kind === "heading_open") facts.boldHeadings++;
      if (facts && kind === "table") facts.textTables++;
      const safe = md.utils.escapeHtml(kind === "code" ? protectIndent(value) : value);
      return kind === "heading_open" ? "<strong>" + safe + "</strong>" : safe;
    },
    facts,
  );
  return '<p style="white-space:pre-wrap;font-family:monospace">' + content + "</p>\n";
}

export async function renderHtml(
  { tokens, roots, codeBlocks }: ReturnType<typeof parseMarkdown>,
  parts: string[],
  diagnostics: ConversionDiagnostic[],
  policy: DestinationPolicy,
  options: ConversionOptions,
  facts = renderFacts(),
  cache?: RenderCache,
) {
  const { body } = policy.presentation;
  const renderer = rendererFor(policy);
  const renderCode = createCodeRenderer(policy, options, diagnostics, facts);
  let start = performance.now();
  // Rendering must never write destination styles or highlighted HTML back
  // into the parsed document shared by successive or overlapping requests.
  const rendered = codeBlocks ? tokens.slice() : tokens;
  if (codeBlocks) {
    const saved = cache?.code;
    const snippets: string[] = [];
    const initial = diagnostics.length;
    let ordinal = 0;
    if (saved) Object.assign(facts, saved.facts);
    for (const [index, original] of tokens.entries()) {
      if (original.type !== "fence" && original.type !== "code_block") continue;
      const token: Token = Object.assign(Object.create(Object.getPrototypeOf(original)), original);
      rendered[index] = token;
      if (saved) {
        token.meta = { ...token.meta, html: saved.snippets[ordinal++] };
        continue;
      }
      const { hint, filename, highlights } = fenceOptions(token.info);
      const issueStart = diagnostics.length;
      const html = await renderCode(token.content, hint, filename, highlights);
      for (let i = issueStart; i < diagnostics.length; i++)
        if (typeof token.meta?.blockId === "string") diagnostics[i].blockId = token.meta.blockId;
      token.meta = { ...token.meta, html };
      if (cache) snippets.push(html);
      if (options.signal && performance.now() - start > 12) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        options.signal.throwIfAborted();
        start = performance.now();
      }
    }
    if (cache && !saved && diagnostics.length === initial)
      cache.code = { snippets, facts: { ...facts } };
  }
  let html = '<div style="' + body + '">';
  const fragments = roots.map((i, n) => {
    const start = html.length;
    let piece = cache?.pieces[n];
    if (piece === undefined) {
      const part = rendered.slice(i, roots[n + 1]);
      piece =
        policy.capabilities.textContainers &&
        ["table_open", "blockquote_open", "ordered_list_open", "bullet_list_open"].includes(
          tokens[i].type,
        )
          ? portableHtml(part, undefined, policy, facts)
          : renderPart(renderer, part, policy.capabilities.tables, facts);
      if (cache && tokens[i].type === "paragraph_open") cache.pieces[n] = piece;
    }
    html += piece;
    return { blockId: String(tokens[i].meta!.blockId), start, end: html.length, text: parts[n] };
  });
  return { html: html + "</div>", fragments, rendering: facts };
}
