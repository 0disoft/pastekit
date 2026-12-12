import { policies, type DestinationPolicy } from "../converter/profiles";
import type { ConversionResult } from "../converter/types";

// Advice applies only to the rich clipboard representation. Never treat
// renderer choices or potential receiver limitations as observed losses.
export function outputQuality(
  output: ConversionResult,
  policy: DestinationPolicy = policies[output.profile],
) {
  const { tables, code, links, headings } = policy.capabilities;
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
  if (output.stats.tables) {
    if (tables === "html") risks.push("riskBorder");
    else changes.push({ key: tables === "tsv" ? "asTsv" : "asPlain", count: output.stats.tables });
  }
  if (output.stats.codeBlocks) {
    if (code !== "highlighted")
      changes.push({
        key: code === "mono" ? "asMono" : "asCodeText",
        count: output.stats.codeBlocks,
      });
    else if (
      output.html.includes('<pre class="shiki ') &&
      output.html.includes('<span style="color:')
    )
      risks.push("riskColor");
  }
  if (links === "inline-url") {
    const count = output.blocks.reduce((sum, b) => sum + (b.links ?? 0), 0);
    if (count) changes.push({ key: "asUrl", count });
  } else if (output.blocks.some((b) => b.references?.length)) risks.push("riskAnchor");
  if (headings === "bold") {
    const count = output.blocks.filter((b) => b.headingLevel).length;
    if (count) changes.push({ key: "asBold", count });
  }
  if (policy.capabilities.textContainers) {
    const count = output.blocks.filter((b) =>
      ["ordered_list", "bullet_list", "blockquote"].includes(b.kind),
    ).length;
    if (count) changes.push({ key: "asMarkers", count });
  }
  if (policy.capabilities.protectIndent) {
    const count = output.blocks.filter((b) => b.codeText && /^[ \t]/m.test(b.codeText)).length;
    if (count) changes.push({ key: "asIndent", count });
  }
  return { risks, changes };
}
