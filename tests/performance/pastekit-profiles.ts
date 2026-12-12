// Run with bun tests/performance/pastekit-profiles.ts.
// Isolate destination switches from typing debounce, DOM layout and grammar loading.
import { deepStrictEqual } from "node:assert";
import { convert, createConverter, profiles } from "../../src/lib/converter";

const source = Array.from({ length: 1000 }, (_, i) =>
  i % 10 ? "문단 **" + i + "** [링크](../guide)" : "A|B\n:--|--:\n" + i + "|x",
).join("\n\n");
const options = { baseUrl: "https://example.org/docs/" };
const session = createConverter();
const times = { fresh: [] as number[], reused: [] as number[] };
for (let i = 0; i < 33; i++) {
  const profile = profiles[i % profiles.length];
  const sample = async (mode: keyof typeof times) => {
    const run = mode === "fresh" ? convert : session;
    const start = performance.now();
    const result = await run(source, "markdown", "", profile, options);
    if (i >= 3) times[mode].push(performance.now() - start);
    if (result.html.state === "blocked") throw Error("Unexpected blocked conversion");
    return { ...result, sourceRevision: 0 };
  };
  const order = i % 2 ? (["reused", "fresh"] as const) : (["fresh", "reused"] as const);
  deepStrictEqual(await sample(order[0]), await sample(order[1]));
}
for (const [name, samples] of Object.entries(times)) {
  const sorted = samples.sort((a, b) => a - b);
  console.log(
    name,
    ((sorted[14] + sorted[15]) / 2).toFixed(2),
    "ms median,",
    sorted[Math.ceil(sorted.length * 0.95) - 1].toFixed(2),
    "ms p95",
  );
}
