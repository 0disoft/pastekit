import { generalProfiles } from "./destinations";
import { policies, type Capabilities, type DestinationPolicy } from "./profiles";
import type { CodeOptions, ConversionResult } from "./types";

export interface OutputPreset extends Omit<Capabilities, "textContainers" | "protectIndent"> {
  version: 1;
  name: string;
  base: (typeof generalProfiles)[number];
  protectIndent: boolean;
  lineNumbers: boolean;
  showFilename: boolean;
  theme: "github-light" | "github-dark";
}

export function presetFor(
  base: OutputPreset["base"],
  settings: CodeOptions,
  name: string,
): OutputPreset {
  const { code, tables, links, headings, protectIndent } = policies[base].capabilities;
  return {
    version: 1,
    name,
    base,
    code: settings.theme === "mono" ? "mono" : code,
    tables,
    links,
    headings,
    protectIndent: !!protectIndent,
    theme: settings.theme === "github-dark" ? "github-dark" : "github-light",
    lineNumbers: !!settings.lineNumbers,
    showFilename: settings.showFilename ?? true,
  };
}

export function parsePreset(value: unknown): OutputPreset | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const p = value as Record<string, unknown>;
  const base = generalProfiles.find((id) => id === p.base);
  if (
    !base ||
    p.version !== 1 ||
    typeof p.name !== "string" ||
    !p.name.trim() ||
    p.name.length > 60 ||
    (p.code !== "highlighted" && p.code !== "mono" && p.code !== "plain") ||
    (p.links !== "anchor" && p.links !== "inline-url") ||
    (p.tables !== "html" && p.tables !== "plain" && p.tables !== "tsv") ||
    (p.headings !== "semantic" && p.headings !== "bold") ||
    (p.theme !== "github-light" && p.theme !== "github-dark") ||
    (p.code === "plain" && p.lineNumbers === true) ||
    typeof p.lineNumbers !== "boolean" ||
    typeof p.protectIndent !== "boolean" ||
    typeof p.showFilename !== "boolean"
  )
    return;
  const preset: OutputPreset = {
    version: 1,
    base,
    name: p.name.trim(),
    code: p.code,
    links: p.links,
    tables: p.tables,
    headings: p.headings,
    theme: p.theme,
    lineNumbers: p.lineNumbers,
    protectIndent: p.protectIndent,
    showFilename: p.showFilename,
  };
  if (
    Object.keys(p).length === Object.keys(preset).length &&
    Object.keys(preset).every((key) => Object.hasOwn(p, key))
  )
    return preset;
}

export function outputPolicy({
  profile,
  preset,
}: Pick<ConversionResult, "profile" | "preset">): DestinationPolicy {
  return preset ? presetPolicy(preset) : policies[profile];
}

export function presetPolicy(p: OutputPreset): DestinationPolicy {
  const { code, links, tables, headings, protectIndent } = p;
  const policy = policies[p.base];
  const textContainers =
    p.base === "portable" &&
    code === "mono" &&
    protectIndent &&
    !p.lineNumbers &&
    links === "inline-url" &&
    tables === "plain" &&
    headings === "bold";
  return {
    ...policy,
    capabilities: { code, links, tables, headings, protectIndent, textContainers },
  };
}
