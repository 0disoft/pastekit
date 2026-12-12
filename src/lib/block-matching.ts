export type Match = number | "missing" | "unknown";
export function groups(values: string[]) {
  const map = new Map<string, number[]>();
  values.forEach((value, i) => {
    const bucket = map.get(value);
    if (bucket) bucket.push(i);
    else map.set(value, [i]);
  });
  return map;
}

// Exact unique matches survive moves. Repeated fingerprints require independent
// context. Each pass indexes candidates once, never building a pair matrix.
export function matchExactBlocks(a: string[], b: string[], left: number[], right: number[]) {
  const A = groups(a),
    B = groups(b);
  const matches: Match[] = a.map(() => "missing");
  const used = new Set<number>();
  const pair = (i: number, j: number) => {
    matches[i] = j;
    used.add(j);
  };
  const localA = groups(a.map((v, i) => left[i] + ":" + v));
  const localB = groups(b.map((v, j) => right[j] + ":" + v));
  const ambiguous = new Set<number>();
  for (const [v, indices] of A) {
    const candidates = B.get(v) ?? [];
    if (indices.length === 1 && candidates.length === 1) {
      pair(indices[0], candidates[0]);
      continue;
    }
    for (const i of indices) {
      const key = left[i] + ":" + v;
      const local = localB.get(key) ?? [];
      if (local.length === 1 && localA.get(key)!.length === 1) pair(i, local[0]);
    }
    if (candidates.some((j) => !used.has(j))) {
      for (const i of indices) if (matches[i] === "missing") matches[i] = "unknown";
      for (const j of candidates) if (!used.has(j)) ambiguous.add(j);
    }
  }
  return { matches, used, ambiguous };
}
