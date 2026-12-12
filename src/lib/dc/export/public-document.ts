import type { JSONContent } from "@tiptap/core";
import { normalizeEditableLinkHref } from "#lib/editor/link.ts";
import { relationFreeDocument } from "#lib/editor/relation-free-document.ts";

function loginTarget(value: unknown) {
  if (typeof value !== "string" || !value.includes("@")) return;
  const href = normalizeEditableLinkHref(value);
  if (!href) return;
  const url = new URL(href);
  if (url.username || url.password) return url;
}

// Keep the original URL in draft validation and change tracking only.
export function exportableDocument(node: JSONContent): JSONContent {
  return removeLoginTargets(relationFreeDocument(node));
}

function removeLoginTargets(node: JSONContent, owner?: URL): JSONContent {
  const target = loginTarget(node.attrs?.href);
  let labelTarget = target ?? owner;
  const marks = node.marks?.filter((mark) => {
    if (mark.type !== "link" && mark.type !== "sentenceSource") return true;
    const url = loginTarget(mark.attrs?.href);
    if (!url) return true;
    labelTarget = url;
    return false;
  });
  const content = node.content?.map((child) => removeLoginTargets(child, labelTarget));
  const changed = content?.some((child, i) => child !== node.content![i]);
  // A link box or automatic link can repeat its destination as the label.
  const redact =
    labelTarget && node.text && normalizeEditableLinkHref(node.text) === labelTarget.href;
  if (!target && !redact && !changed && marks?.length === node.marks?.length) return node;
  const result = { ...node };
  if (target) {
    result.attrs = { ...node.attrs };
    delete result.attrs.href;
  }
  if (redact && labelTarget) result.text = labelTarget.host;
  if (changed) result.content = content;
  if (marks?.length) result.marks = marks;
  else delete result.marks;
  return result;
}
