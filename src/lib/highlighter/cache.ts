// One per mounted editor. Keep only completed results, never errors or cancelled work.
export class SnippetCache {
  private entries = new Map<string, string>();
  private units = 0;
  constructor(
    private maxEntries = 192,
    private maxUnits = 2_000_000,
  ) {}
  get(key: string) {
    const value = this.entries.get(key);
    if (value !== undefined) {
      this.entries.delete(key);
      this.entries.set(key, value);
    }
    return value;
  }
  set(key: string, html: string) {
    const cost = key.length + html.length;
    if (cost > this.maxUnits || this.maxEntries < 1) return;
    const old = this.entries.get(key);
    if (old !== undefined) {
      this.entries.delete(key);
      this.units -= key.length + old.length;
    }
    while (this.entries.size >= this.maxEntries || this.units + cost > this.maxUnits) {
      const first = this.entries.entries().next().value;
      if (!first) break;
      this.entries.delete(first[0]);
      this.units -= first[0].length + first[1].length;
    }
    this.entries.set(key, html);
    this.units += cost;
  }
  clear() {
    this.entries.clear();
    this.units = 0;
  }
}
