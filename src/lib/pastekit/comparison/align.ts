type Mark = { at: number; value: string };
type Match = number | "missing" | "unknown";
function groups(values: string[]) {
  const map = new Map<string, number[]>();
  values.forEach((value, i) => {
    const bucket = map.get(value);
    if (bucket) bucket.push(i);
    else map.set(value, [i]);
  });
  return map;
}

// A crossing pair proves reordering, but neither endpoint is a safe partition.
export function inversions(pairs: number[]) {
  const moved = new Set<number>();
  let high = -1,
    low = Infinity;
  for (let i = 0; i < pairs.length; i++) {
    if (pairs[i] < 0) continue;
    if (pairs[i] < high) moved.add(i);
    high = Math.max(high, pairs[i]);
  }
  for (let i = pairs.length - 1; i >= 0; i--) {
    if (pairs[i] < 0) continue;
    if (pairs[i] > low) moved.add(i);
    low = Math.min(low, pairs[i]);
  }
  return moved;
}
export function anchors(a: Mark[], b: Mark[]) {
  const left = groups(a.map((m) => m.value)),
    right = groups(b.map((m) => m.value));
  const pairs = a.map(({ value }) =>
    left.get(value)?.length === 1 && right.get(value)?.length === 1 ? right.get(value)![0] : -1,
  );
  const moved = inversions(pairs);
  const boundaries = [[], []] as [number[], number[]];
  const reordered = new Set<number>();
  pairs.forEach((j, i) => {
    if (j < 0) return;
    if (moved.has(i)) {
      reordered.add(a[i].at);
      return;
    }
    boundaries[0].push(a[i].at);
    boundaries[1].push(b[j].at);
  });
  return { boundaries, reordered };
}
export function regions(offsets: number[], marks: number[]) {
  let next = 0;
  return offsets.map((at) => {
    while (next < marks.length && marks[next] < at) next++;
    return next;
  });
}

// Exact unique matches survive moves. Repeated fingerprints require independent
// context. Each pass indexes candidates once, never building a pair matrix.
export function matchBlocks(a: string[], b: string[], left: number[], right: number[]) {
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
  // Only a single remaining candidate on both sides supports a substitution.
  const free = (zones: number[], accept: (i: number) => boolean) => {
    const slots = new Map<number, number[]>();
    zones.forEach((zone, i) => {
      if (accept(i)) {
        const list = slots.get(zone) ?? [];
        list.push(i);
        slots.set(zone, list);
      }
    });
    return slots;
  };
  const open = free(left, (i) => matches[i] === "missing");
  const available = free(right, (j) => !used.has(j) && !ambiguous.has(j));
  for (const [zone, indices] of open) {
    const candidates = available.get(zone);
    if (!candidates) continue;
    if (indices.length === 1 && candidates.length === 1) pair(indices[0], candidates[0]);
    else {
      for (const i of indices) matches[i] = "unknown";
      for (const j of candidates) ambiguous.add(j);
    }
  }
  const moved = inversions(matches.map((m) => (typeof m === "number" ? m : -1)));
  const added = b.flatMap((_, j) => (!used.has(j) && !ambiguous.has(j) ? [j] : []));
  return { matches, added, moved, uncertain: ambiguous.size > 0 };
}

// Exact-only compatibility helper for callers without document context.
export function align(before: string[], after: string[]): Match[] {
  const a = groups(before),
    b = groups(after);
  const out: Match[] = before.map(() => "missing");
  for (const [key, indices] of a) {
    const candidates = b.get(key);
    if (candidates)
      indices.forEach(
        (i, k) => (out[i] = indices.length === candidates.length ? candidates[k] : "unknown"),
      );
  }
  return out;
}
