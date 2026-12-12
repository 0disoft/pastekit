import { policies, type DestinationPolicy } from "../converter/profiles";
import type { ConversionResult } from "../converter/types";

// Older v1 reports and explicit policy simulations may have no matching renderer facts.
export function outputQuality(
  output: ConversionResult,
  policy: DestinationPolicy = policies[output.profile],
) {
  const { tables, code, links, headings, protectIndent, textContainers } = policy.capabilities;
  const facts = policy.id === output.profile ? output.rendering : undefined;
  const risks: ("riskColor" | "riskBorder" | "riskAnchor")[] = [];
  const changes: {
    key:
      | "asPlain"
      | "asTsv"
      | "asMono"
      | "asCodeText"
      | "asUrl"
      | "asBold"
      | "asMarkers"
      | "asIndent";
    count: number;
  }[] = [];
  function add(key: (typeof changes)[number]["key"], count: number) {
    if (count) changes.push({ key, count });
  }
  const plain = facts?.textTables ?? (tables === "plain" ? output.stats.tables : 0);
  const tsv = facts?.tsvTables ?? (tables === "tsv" ? output.stats.tables : 0);
  if (output.stats.tables > plain + tsv) risks.push("riskBorder");
  add("asPlain", plain);
  add("asTsv", tsv);
  if (code === "mono") add("asMono", facts?.monoCode ?? output.stats.codeBlocks);
  if (code === "plain") add("asCodeText", facts?.plainCode ?? output.stats.codeBlocks);
  if (
    facts
      ? facts.coloredCode
      : code === "highlighted" &&
        output.stats.codeBlocks &&
        output.html.includes('<pre class="shiki ') &&
        output.html.includes('<span style="color:')
  )
    risks.push("riskColor");
  if (links === "inline-url")
    add("asUrl", facts?.expandedLinks ?? output.blocks.reduce((sum, b) => sum + (b.links ?? 0), 0));
  else if (output.blocks.some((b) => b.references?.length)) risks.push("riskAnchor");
  if (headings === "bold")
    add("asBold", facts?.boldHeadings ?? output.blocks.filter((b) => b.headingLevel).length);
  if (textContainers)
    add(
      "asMarkers",
      facts?.markedContainers ??
        output.blocks.filter((b) => ["ordered_list", "bullet_list", "blockquote"].includes(b.kind))
          .length,
    );
  if (protectIndent)
    add(
      "asIndent",
      facts?.protectedIndent ??
        output.blocks.filter((b) => b.codeText && /^[ \t]/m.test(b.codeText)).length,
    );
  return { risks, changes };
}
