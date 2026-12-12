import type { Token } from "markdown-it";
import type { parseMarkdown } from "./markdown";
import type { ConversionOptions, RenderFacts } from "./types";
import type { OutputProfile } from "./profiles";
import { correspond } from "../pastekit/locations";

type Document = ReturnType<typeof parseMarkdown>;
export type RenderCache = {
  key: string;
  pieces: string[];
  code?: { snippets: string[]; facts: RenderFacts };
};

export function renderKey(profile: OutputProfile, options: ConversionOptions) {
  return JSON.stringify([
    profile,
    options.preset,
    options.theme,
    options.lineNumbers,
    options.showFilename,
    options.baseUrl,
  ]);
}

// Markdown-it may resolve the same source to different tokens after a change
// elsewhere, including the title and destination of a reference link.
function sameInline(a: Token, b: Token) {
  if (
    a.content !== b.content ||
    !a.children ||
    !b.children ||
    a.children.length !== b.children.length
  )
    return false;
  for (let i = 0; i < a.children.length; i++) {
    const x = a.children[i],
      y = b.children[i];
    if (
      x.type !== y.type ||
      x.tag !== y.tag ||
      x.content !== y.content ||
      x.markup !== y.markup ||
      x.info !== y.info
    )
      return false;
    if (x.attrs !== y.attrs) {
      if (!x.attrs || !y.attrs || x.attrs.length !== y.attrs.length) return false;
      for (let j = 0; j < x.attrs.length; j++) {
        if (x.attrs[j][0] !== y.attrs[j][0] || x.attrs[j][1] !== y.attrs[j][1]) return false;
      }
    }
  }
  return true;
}

export function reusableParagraphs(
  previous: Document,
  current: Document,
  before: string,
  after: string,
) {
  const matches = new Map<number, number>();
  const { roots, tokens } = current;
  function same(n: number, m: number) {
    const i = roots[n],
      j = previous.roots[m];
    return (
      tokens[i].type === "paragraph_open" &&
      previous.tokens[j].type === "paragraph_open" &&
      sameInline(tokens[i + 1], previous.tokens[j + 1])
    );
  }
  // Same-position hits need no alignment. Repeated equivalent paragraphs
  // can share bytes here, but this shortcut never assigns user selections.
  let changed = 0;
  for (let n = 0; n < roots.length; n++) {
    if (tokens[roots[n]].type !== "paragraph_open") continue;
    if (n < previous.roots.length && same(n, n)) matches.set(n, n);
    else changed++;
  }
  if (changed > 1 || (changed && roots.length !== previous.roots.length)) {
    const mapped = correspond(
      { blocks: current.blocks, source: after },
      { blocks: previous.blocks, source: before },
    );
    const positions = new Map(
      previous.roots.map((j, m) => [String(previous.tokens[j].meta?.blockId), m]),
    );
    for (let n = 0; n < roots.length; n++) {
      if (matches.has(n)) continue;
      const target = mapped.get(String(tokens[roots[n]].meta?.blockId));
      const m = target && positions.get(target.id);
      if (m !== undefined && same(n, m)) matches.set(n, m);
    }
  }
  return matches;
}

// The 160-block and UTF-8 budgets apply in document order. A changed
// sequence must pass through the code renderer and its snippet cache again.
export function sameCode(a: Document, b: Document) {
  if (a.codeBlocks !== b.codeBlocks) return false;
  let j = 0;
  for (const token of a.tokens) {
    if (token.type !== "fence" && token.type !== "code_block") continue;
    while (b.tokens[j].type !== "fence" && b.tokens[j].type !== "code_block") j++;
    const other = b.tokens[j++];
    if (token.content !== other.content || token.info !== other.info) return false;
  }
  return true;
}
