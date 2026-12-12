import type { ConversionResult, SourceBlock } from "../converter/types";
import { matchBlocks } from "./comparison/align";

type DocumentView = Pick<ConversionResult, "blocks" | "sourceRevision"> & { source: string };

function describe(view: DocumentView, intern: (key: string) => number) {
  const lines = view.source.split(/\r\n?|\n/);
  const headings: number[] = [];
  let heading = 0;
  const keys = view.blocks.map((block, i) => {
    headings[i] = heading;
    const raw = lines.slice(block.startLine - 1, block.endLine).join("\n");
    const id = intern(JSON.stringify([block.kind, !!block.hidden, raw]));
    if (block.headingLevel) heading = id;
    return String(id);
  });
  return { keys, headings };
}

type Described = ReturnType<typeof describe>;
function counts({ keys, headings }: Described) {
  const totals = new Map<string, number>();
  keys.forEach((key, i) => {
    const value = headings[i] + ":" + key;
    totals.set(value, (totals.get(value) ?? 0) + 1);
  });
  return totals;
}
function zones(
  { keys, headings }: Described,
  left: Map<string, number>,
  right: Map<string, number>,
  intern: (key: string) => number,
) {
  return keys.map((key, i) => {
    // A run of identical paragraphs cannot be disambiguated by its edges.
    if (keys[i - 1] === key || keys[i + 1] === key) return -1;
    const section = headings[i] + ":" + key;
    if (headings[i] && left.get(section) === 1 && right.get(section) === 1) return headings[i];
    // Document edges alone are not evidence for repeated sequences.
    const independent = [i - 1, i + 1].some((j) => {
      const neighbour = headings[j] + ":" + keys[j];
      return left.get(neighbour) === 1 && right.get(neighbour) === 1;
    });
    if (!independent && ((left.get(section) ?? 0) > 1 || (right.get(section) ?? 0) > 1)) return -1;
    return intern(JSON.stringify([headings[i], keys[i - 1], keys[i + 1]]));
  });
}

// Correspondence is for navigation only. Never use a paste substitution or
// a positional fallback to carry a selection across edits.
export function correspond(before: DocumentView, after: DocumentView) {
  const result = new Map<string, SourceBlock>();
  if (
    before.source === after.source &&
    before.blocks.length === after.blocks.length &&
    before.blocks.every(
      (b, i) =>
        b.kind === after.blocks[i].kind &&
        b.startLine === after.blocks[i].startLine &&
        b.endLine === after.blocks[i].endLine,
    )
  ) {
    before.blocks.forEach((block, i) => result.set(block.id, after.blocks[i]));
    return result;
  }
  const ids = new Map<string, number>();
  function intern(key: string) {
    if (!ids.has(key)) ids.set(key, ids.size + 1);
    return ids.get(key)!;
  }
  const a = describe(before, intern),
    b = describe(after, intern);
  const left = counts(a),
    right = counts(b);
  const zoneA = zones(a, left, right, intern),
    zoneB = zones(b, left, right, intern);
  const { matches } = matchBlocks(a.keys, b.keys, zoneA, zoneB);
  matches.forEach((j, i) => {
    if (typeof j === "number" && a.keys[i] === b.keys[j] && zoneA[i] !== -1 && zoneB[j] !== -1)
      result.set(before.blocks[i].id, after.blocks[j]);
  });
  return result;
}

export class BlockSelection {
  private previous?: DocumentView;
  dropped = false;
  ids = new Set<string>();

  update(output: ConversionResult, source: string, selected?: Set<string>) {
    if (!selected && !this.previous) return;
    const next = { source, sourceRevision: output.sourceRevision, blocks: output.blocks };
    if (selected) {
      this.ids = selected;
      this.dropped = false;
    } else if (this.previous) {
      const links = correspond(this.previous, next);
      const roots = new Set(output.fragments?.map((part) => part.blockId));
      const retained = new Set<string>();
      for (const id of this.ids) {
        const target = links.get(id);
        if (target && roots.has(target.id)) retained.add(target.id);
      }
      if (retained.size !== this.ids.size) this.dropped = true;
      this.ids = retained;
    }
    this.previous = this.ids.size ? next : undefined;
  }
}
