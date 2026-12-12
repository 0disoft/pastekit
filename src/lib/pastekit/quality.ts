import {
  features,
  serviceResults,
  type ServiceTrial,
  type ServiceResults,
  type Feature,
  type Environment,
} from "./service-results";
import { services } from "../converter/destinations";

import { presetPolicy } from "../converter/preset";
import { policies, type DestinationPolicy } from "../converter/profiles";
import type { ConversionResult } from "../converter/types";

// Older v1 reports and explicit policy simulations may have no matching renderer facts.
export function outputQuality(
  output: ConversionResult,
  policy: DestinationPolicy = output.preset
    ? presetPolicy(output.preset)
    : policies[output.profile],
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

export const serviceEnvironments = {
  gmail: ["gmail"],
  googleDocs: ["googleDocs"],
  word: ["wordWeb", "wordDesktop"],
} as const satisfies Record<(typeof services)[number], readonly Environment[]>;

// Report each tested environment separately. Never project round-trip losses
// onto the receiving editor or infer support from another client.
export function serviceGuidance(
  output: ConversionResult,
  results: ServiceResults = serviceResults,
) {
  const service = services.find((id) => id === output.profile);
  if (!service) return [];
  const present: Record<Feature, boolean> = {
    heading: output.blocks.some((b) => b.headingLevel),
    list: output.blocks.some((b) => b.kind === "ordered_list" || b.kind === "bullet_list"),
    table: output.stats.tables > 0,
    link: output.blocks.some((b) => b.links),
    code: output.stats.codeBlocks > 0,
    indent: output.blocks.some((b) => b.codeText && /^[ \t]/m.test(b.codeText)),
    color: !!output.rendering?.coloredCode,
  };
  const relevant = features.filter((key) => present[key]);
  if (!relevant.length) return [];
  const environments = serviceEnvironments[service];
  return environments.flatMap((environment) => {
    const trials: (ServiceTrial | undefined)[] = results[environment].length
      ? results[environment]
      : [undefined];
    return trials.map((trial) => {
      const rows = relevant.map((feature) => ({
        feature,
        status: trial?.outputs.target.pasted[feature] ?? "unverified",
      }));
      return {
        environment,
        trial,
        rows,
        suggestPortable: rows.some((row) => row.status === "lost"),
      };
    });
  });
}
