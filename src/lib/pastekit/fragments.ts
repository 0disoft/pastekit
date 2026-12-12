import type { ConversionResult, Fragment, SourceBlock } from "../converter/types";
import { policies } from "../converter/profiles";

export function selectedContent(
  output: ConversionResult,
  selected: ReadonlySet<string>,
  edits?: ReadonlyMap<string, { html: string; text: string }>,
) {
  // Offsets always come from the same completed render, never from caller input.
  const parts = output.fragments?.filter((part) => selected.has(part.blockId));
  if (!parts?.length) return;
  const body = parts
    .map(({ blockId, start, end }) => edits?.get(blockId)?.html ?? output.html.slice(start, end))
    .join("");
  return {
    html: '<div style="' + policies[output.profile].presentation.body + '">' + body + "</div>",
    text: parts.map((part) => edits?.get(part.blockId)?.text ?? part.text).join("\n\n"),
  };
}

export function lineRange(source: string, startLine: number, endLine: number) {
  // Textarea selection offsets use LF even when the imported file uses CRLF or CR.
  const lines = source.split(/\r\n?|\n/);
  const start = startLine === 1 ? 0 : lines.slice(0, startLine - 1).join("\n").length + 1;
  return [start, start + lines.slice(startLine - 1, endLine).join("\n").length] as const;
}

export interface BlockLocation {
  revision: number;
  block: SourceBlock; // inclusive source lines
  htmlRange?: Pick<Fragment, "start" | "end">; // half-open, selectable roots only
}

export function blockLocations(output: ConversionResult) {
  const locations = new Map<string, BlockLocation>();
  for (const block of output.blocks)
    locations.set(block.id, { revision: output.sourceRevision, block });
  for (const part of output.fragments ?? []) {
    const location = locations.get(part.blockId);
    if (location) location.htmlRange = { start: part.start, end: part.end };
  }
  return locations;
}
