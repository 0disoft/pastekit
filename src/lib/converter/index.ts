import { presetPolicy } from "./preset";
import { renderKey, reusableParagraphs, sameCode, type RenderCache } from "./reuse";
import { policies, type OutputProfile } from "./profiles";
export { profiles, type OutputProfile } from "./profiles";
import { parseMarkdown } from "./markdown";
import { createCodeRenderer } from "./renderers/code";
import { languageFromFilename } from "../highlighter/language-search";
import { renderFacts } from "./renderers/facts";
import { renderHtml } from "./renderers/html";
import { renderPlainText } from "./renderers/plain-text";
import type {
  Artifact,
  ConversionDiagnostic,
  ConversionReport,
  ConversionOptions,
  Mode,
} from "./types";
export {
  availableOutput,
  type ConversionReport,
  type ConversionDiagnostic,
  type ConversionResult,
  type RenderFacts,
  type ConversionOptions,
  type Mode,
} from "./types";

const encoder = new TextEncoder();
let revision = 0;
function artifact(value: string, issues: ConversionDiagnostic[]): Artifact {
  return {
    state: issues.some((issue) => issue.code !== "wide-table") ? "degraded" : "ready",
    value,
    issues,
  };
}

interface Prepared {
  source: string;
  baseUrl?: string;
  document: ReturnType<typeof parseMarkdown>;
  diagnostics: ConversionDiagnostic[];
  tables: string[];
  text: string;
  parts: string[];
  cache?: RenderCache;
  matches?: Map<number, number>;
}
function prepare(source: string, baseUrl?: string, previous?: Prepared): Prepared {
  const diagnostics: ConversionDiagnostic[] = [];
  const document = parseMarkdown(source, diagnostics, baseUrl);
  const tables: string[] = [];
  // Split only after parsing the entire document so references and heading
  // anchors defined in other sections are already resolved.
  const matches =
    previous && document.tokens.length <= 20000
      ? reusableParagraphs(previous.document, document, previous.source, source)
      : undefined;
  const parts = document.roots.map((i, n) => {
    const m = matches?.get(n);
    return m !== undefined && previous
      ? previous.parts[m]
      : renderPlainText(document.tokens.slice(i, document.roots[n + 1]), tables);
  });
  const text = parts.join("\n\n");
  return { source, baseUrl, document, diagnostics, tables, text, parts, matches };
}

// One editor owns one prepared document. Never share source between editors.
export function createConverter() {
  let last: ReturnType<typeof prepare> | undefined;
  return async function convert(
    source: string,
    mode: Mode,
    language: string,
    profile: OutputProfile = "universal",
    options: ConversionOptions = {},
  ): Promise<ConversionReport> {
    options.signal?.throwIfAborted();
    const { preset } = options;
    if (preset) {
      profile = preset.base;
      options = {
        ...options,
        theme: preset.theme,
        lineNumbers: preset.lineNumbers,
        showFilename: preset.showFilename,
      };
    }
    const policy = preset ? presetPolicy(preset) : policies[profile];
    const previous = mode === "markdown" && last?.baseUrl === options.baseUrl ? last : undefined;
    last = undefined;
    const sourceBytes = encoder.encode(source).byteLength;
    const identity = {
      contractVersion: 1 as const,
      sourceRevision: ++revision,
      profile,
      ...(preset ? { preset } : {}),
    };
    function blocked(code: "large-document" | "conversion-failed"): ConversionReport {
      const diagnostics: ConversionDiagnostic[] = [{ code }];
      const unavailable = { state: "blocked" as const, issues: diagnostics };
      return {
        ...identity,
        html: unavailable,
        text: unavailable,
        tables: [],
        blocks: [],
        hasRelativeLinks: false,
        diagnostics,
        stats: { sourceBytes, htmlBytes: 0, codeBlocks: 0, tables: 0 },
      };
    }
    if (mode === "markdown" && sourceBytes > 1024 * 1024) return blocked("large-document");
    try {
      const prepared =
        mode === "markdown"
          ? previous?.source === source
            ? previous
            : prepare(source, options.baseUrl, sourceBytes <= 512 * 1024 ? previous : undefined)
          : undefined;
      // Avoid retaining huge token trees after rendering.
      if (prepared && prepared.document.tokens.length <= 20000 && sourceBytes <= 512 * 1024)
        last = prepared;
      const diagnostics = prepared?.diagnostics.slice() ?? [];
      const document = prepared?.document;
      const tables = prepared?.tables ?? [];
      const text = prepared?.text ?? source;
      const textIssues = diagnostics.filter(
        (d) => d.code === "image-alt-only" || d.code === "unresolved-link",
      );
      const rendering = renderFacts();
      let html: string;
      let fragments: ConversionReport["fragments"];
      if (prepared) {
        const key = renderKey(profile, options);
        const prior = previous?.cache?.key === key ? previous.cache : undefined;
        const cache: RenderCache = { key, pieces: [] };
        const matches = prepared.matches;
        prepared.matches = undefined;
        if (prior && previous && last === prepared) {
          if (matches && policy.capabilities.links !== "inline-url")
            for (const [n, m] of matches) cache.pieces[n] = prior.pieces[m];
          if (prior.code && sameCode(previous.document, prepared.document)) cache.code = prior.code;
        }
        ({ html, fragments } = await renderHtml(
          prepared.document,
          prepared.parts,
          diagnostics,
          policy,
          options,
          rendering,
          last === prepared ? cache : undefined,
        ));
        options.signal?.throwIfAborted();
        if (last === prepared) prepared.cache = html.length <= 2_000_000 ? cache : undefined;
      } else {
        const hint =
          language === "auto" ? (languageFromFilename(options.filename ?? "") ?? "") : language;
        html = await createCodeRenderer(policy, options, diagnostics, rendering)(
          source,
          hint,
          options.filename,
          options.highlights,
        );
        for (const issue of diagnostics) issue.blockId = "b0";
      }
      options.signal?.throwIfAborted();
      const issuesByBlock = new Map<string, ConversionDiagnostic[]>();
      for (const issue of textIssues) {
        if (!issue.blockId) continue;
        const group = issuesByBlock.get(issue.blockId) ?? [];
        group.push(issue);
        issuesByBlock.set(issue.blockId, group);
      }
      return {
        ...identity,
        fragments,
        rendering,
        blocks: document?.blocks ?? [
          {
            id: "b0",
            kind: "code",
            codeText: source,
            startLine: 1,
            endLine: 1 + (source.match(/\r\n?|\n/g)?.length ?? 0),
          },
        ],
        hasRelativeLinks: document?.hasRelativeLinks ?? false,
        html: artifact(html, diagnostics),
        text: artifact(text, textIssues),
        tables:
          document?.tableIds.map((id, i) => artifact(tables[i], issuesByBlock.get(id) ?? [])) ?? [],
        diagnostics,
        stats: {
          sourceBytes,
          htmlBytes: encoder.encode(html).byteLength,
          codeBlocks: document?.codeBlocks ?? 1,
          tables: tables.length,
        },
      };
    } catch {
      options.signal?.throwIfAborted();
      last = undefined;
      return blocked("conversion-failed");
    }
  };
}

export function convert(...args: Parameters<ReturnType<typeof createConverter>>) {
  return createConverter()(...args);
}
