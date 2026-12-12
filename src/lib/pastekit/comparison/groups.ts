import type { Finding } from "../compare";

const priorities = ["content", "structure", "appearance", "uncertain"] as const;
type Priority = (typeof priorities)[number];

function priority({ key, state }: Finding): Priority {
  if (state === "unknown") return "uncertain";
  if (state === "moved" || key === "structure") return "structure";
  if (key === "body" || key === "links") return "content";
  if (key === "code" || key === "tables") return state === "format" ? "structure" : "content";
  return "appearance";
}

// Group only the presentation. Original indices and finding identity drive repair trials.
export function groupFindings(findings: Finding[]) {
  const buckets = new Map<
    string,
    { priority: Priority; key: Finding["key"]; state: Finding["state"]; items: Finding[] }
  >();
  for (const item of findings) {
    const id = item.key + "/" + item.state;
    let bucket = buckets.get(id);
    if (!bucket) {
      bucket = { priority: priority(item), key: item.key, state: item.state, items: [] };
      buckets.set(id, bucket);
    }
    bucket.items.push(item);
  }
  let offset = 0;
  return priorities.flatMap((level) => {
    const groups = [];
    for (const bucket of buckets.values()) {
      if (bucket.priority !== level) continue;
      groups.push({ ...bucket, offset });
      offset += bucket.items.length;
    }
    return groups.length ? [{ level, groups }] : [];
  });
}
