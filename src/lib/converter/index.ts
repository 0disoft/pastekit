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

function prepare(source: string, baseUrl?: string) {
  const diagnostics: ConversionDiagnostic[] = [];
  const document = parseMarkdown(source, diagnostics, baseUrl);
  const tables: string[] = [];
  // Split only after parsing the entire document so references and heading
  // anchors defined in other sections are already resolved.
  const parts = document.roots.map((i, n) =>
    renderPlainText(document.tokens.slice(i, document.roots[n + 1]), tables),
  );
  const text = parts.join("\n\n");
  return { source, baseUrl, document, diagnostics, tables, text, parts };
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
    if (mode !== "markdown" || last?.source !== source || last.baseUrl !== options.baseUrl)
      last = undefined;
    const sourceBytes = encoder.encode(source).byteLength;
    const identity = { contractVersion: 1 as const, sourceRevision: ++revision, profile };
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
      const prepared = mode === "markdown" ? (last ?? prepare(source, options.baseUrl)) : undefined;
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
        ({ html, fragments } = await renderHtml(
          prepared.document,
          prepared.parts,
          diagnostics,
          policies[profile],
          options,
          rendering,
        ));
      } else {
        const hint =
          language === "auto" ? (languageFromFilename(options.filename ?? "") ?? "") : language;
        html = await createCodeRenderer(policies[profile], options, diagnostics, rendering)(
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
