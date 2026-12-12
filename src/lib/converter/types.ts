export type Mode = "markdown" | "code";

export interface SourceBlock {
  id: string;
  kind: string;
  startLine: number;
  endLine: number;
  links?: number;
  emphasis?: number;
  unresolved?: { label: string; href: string }[];
  codeText?: string;
  hidden?: boolean;
  headingLevel?: number;
  tableIndex?: number;
  // Internal links and their targets belong to the whole selectable root,
  // including headings inside quotes or lists.
  anchors?: string[];
  references?: string[];
}

export type ConversionDiagnostic = (
  | {
      code:
        | "image-alt-only"
        | "wide-table"
        | "large-code"
        | "large-document"
        | "conversion-failed"
        | "unresolved-link";
    }
  | { code: "unknown-language" | "highlight-failed"; language: string }
) & { blockId?: string };

export type Artifact =
  | { state: "ready" | "degraded"; value: string; issues: ConversionDiagnostic[] }
  | { state: "blocked"; issues: ConversionDiagnostic[] };

export interface Fragment {
  blockId: string;
  start: number;
  end: number;
  text: string;
}

// Aggregate facts about the emitted HTML, independent of warnings and of the receiving editor.
export interface RenderFacts {
  textTables: number;
  tsvTables: number;
  monoCode: number;
  plainCode: number;
  coloredCode: number;
  protectedIndent: number;
  expandedLinks: number;
  boldHeadings: number;
  markedContainers: number;
}

export interface ConversionReport {
  preset?: import("./preset").OutputPreset;
  rendering?: RenderFacts;
  fragments?: Fragment[];
  contractVersion: 1;
  sourceRevision: number;
  profile: import("./profiles").OutputProfile;
  blocks: SourceBlock[];
  hasRelativeLinks: boolean;
  html: Artifact;
  text: Artifact;
  tables: Artifact[];
  diagnostics: ConversionDiagnostic[];
  stats: ConversionResult["stats"];
}

// Only this projection can reach preview, clipboard and download controls.
export function availableOutput(report: ConversionReport): ConversionResult | undefined {
  const { html, text, tables, diagnostics, stats } = report;
  if (html.state === "blocked" || text.state === "blocked") return;
  return {
    html: html.value,
    text: text.value,
    tables: tables.flatMap((t) => (t.state === "blocked" ? [] : [t.value])),
    diagnostics,
    stats,
    blocks: report.blocks,
    fragments: report.fragments,
    rendering: report.rendering,
    sourceRevision: report.sourceRevision,
    profile: report.profile,
    ...(report.preset ? { preset: report.preset } : {}),
  };
}

export interface ConversionResult extends Pick<
  ConversionReport,
  "blocks" | "sourceRevision" | "profile" | "fragments" | "rendering" | "preset"
> {
  html: string;
  text: string;
  tables: string[];
  diagnostics: ConversionDiagnostic[];
  stats: {
    sourceBytes: number;
    htmlBytes: number;
    codeBlocks: number;
    tables: number;
  };
}

export type CodeTheme = "github-light" | "github-dark" | "mono";
export interface CodeOptions {
  preset?: import("./preset").OutputPreset;
  theme?: CodeTheme;
  lineNumbers?: boolean;
  showFilename?: boolean;
  filename?: string;
  highlights?: string;
}

export interface ConversionOptions extends CodeOptions {
  baseUrl?: string;
  cache?: import("../highlighter/cache").SnippetCache;
  signal?: AbortSignal;
}
