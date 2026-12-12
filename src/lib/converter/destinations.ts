import type { AppSchema } from "../../generated";

const universal = "font:16px/1.65 system-ui,sans-serif;overflow-wrap:anywhere";
const email =
  "font-family:Arial,sans-serif;font-size:15px;line-height:22px;color:#24292f;word-break:break-word";
const documentStyle = "font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.5";

function destination<
  const Id extends string,
  const Group extends "general" | "text" | "service",
  const Hint extends keyof AppSchema,
  const Preset extends string,
>(
  id: Id,
  group: Group,
  verification: "experimental" | "partial" | "verified",
  hint: Hint,
  body: string,
  preset: Preset,
  behavior: "rich" | "portable" | "monochrome" = "rich",
) {
  return { id, group, verification, body, preset, behavior, label: `app:${id}` as const, hint };
}

// Order is the picker order. Keep the detailed CSS and HTML attributes in the lazy converter.
const registry = [
  destination("universal", "general", "partial", "app:note", universal, "universal"),
  destination("email", "general", "partial", "app:emailHint", email, "email"),
  destination("document", "general", "partial", "app:documentHint", documentStyle, "document"),
  destination(
    "portable",
    "text",
    "partial",
    "app:portableHint",
    universal,
    "universal",
    "portable",
  ),
  destination("gmail", "service", "experimental", "app:gmailHint", email, "gmail"),
  destination(
    "googleDocs",
    "service",
    "experimental",
    "app:googleDocsHint",
    "font-family:Arial,sans-serif;font-size:11pt;line-height:1.15",
    "googleDocs",
  ),
  destination(
    "word",
    "service",
    "experimental",
    "app:wordHint",
    documentStyle,
    "word",
    "monochrome",
  ),
] as const satisfies readonly { label: keyof AppSchema }[];

export type Destination = (typeof registry)[number];
export type OutputProfile = Destination["id"];
export const destinations = Object.fromEntries(registry.map((entry) => [entry.id, entry])) as {
  [Id in OutputProfile]: Extract<Destination, { id: Id }>;
};
export const profiles = registry.map((entry) => entry.id);
export const baseProfiles = registry
  .filter((entry) => entry.group === "general")
  .map((entry) => entry.id);
export const services = registry
  .filter((entry) => entry.group === "service")
  .map((entry) => entry.id);
export const generalProfiles = registry
  .filter((entry) => entry.group !== "service")
  .map((entry) => entry.id);
export const bodyStyles = Object.fromEntries(
  registry.map((entry) => [entry.id, entry.body]),
) as Record<OutputProfile, string>;

export function isOutputProfile(id: string): id is OutputProfile {
  return Object.hasOwn(destinations, id);
}
