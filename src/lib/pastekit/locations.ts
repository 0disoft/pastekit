import type { ConversionResult } from "../converter/types";
import { correspond, type DocumentView } from "../converter/correspond";
export { correspond };

export class BlockSelection {
  private previous?: DocumentView;
  dropped = false;
  ids = new Set<string>();

  update(output: ConversionResult, source: string, selected?: Set<string>) {
    if (!selected && !this.previous) return;
    const next = { source, blocks: output.blocks };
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
