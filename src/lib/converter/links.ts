import type { Token } from "markdown-it";

export function documentBase(value?: string) {
  if (!value || !/^https?:\/\/[^/\\\s]/i.test(value.trim())) return;
  try {
    const url = new URL(value.trim());
    if (!url.username && !url.password) return url;
  } catch {
    /* Do not guess the origin from the page or local filename. */
  }
}

export function resolveRelative(href: string, base: URL | undefined) {
  if (href.startsWith("#") || /^[a-z][a-z\d+.-]*:/i.test(href)) return;
  try {
    if (!base || !href || href.includes("\\")) return;
    const url = new URL(href, base);
    if (!url.username && !url.password && ["http:", "https:"].includes(url.protocol))
      return url.href;
  } catch {
    /* Invalid target stays plain text. */
  }
}

function headingTargets(tokens: Token[]) {
  const targets = new Map<string, Token>();
  const next = new Map<string, number>();
  for (const [i, token] of tokens.entries()) {
    if (token.type !== "heading_open") continue;
    const title = tokens[i + 1].children?.map((t) => t.content).join("") ?? "";
    const slug = title
      .toLowerCase()
      .trim()
      .replace(/[^\p{L}\p{N}\p{M}_\s-]/gu, "")
      .replace(/\s+/g, "-");
    if (!slug) continue;
    let n = next.get(slug) ?? 0;
    let id = slug;
    while (targets.has(id)) id = slug + "-" + ++n;
    next.set(slug, n);
    targets.set(id, token);
  }
  return targets;
}

export function createLinkPolicy(tokens: Token[], baseUrl?: string) {
  const base = documentBase(baseUrl);
  // Capture titles before unresolved links append fallback URLs to inline tokens.
  const headings = headingTargets(tokens);
  let relative = false;
  function resolve(href: string) {
    if (!href) return;
    if (/^(?:https?|ftp):\/\//i.test(href)) return new URL(href).hostname ? href : undefined;
    if (/^(?:mailto|tel):./i.test(href)) return href;
    if (href.startsWith("#")) {
      const id = decodeURIComponent(href.slice(1));
      const target = headings.get(id);
      if (!target) return;
      target.attrSet("id", id);
      return href;
    }
    if (/^[a-z][a-z\d+.-]*:/i.test(href)) return;
    relative = true;
    return resolveRelative(href, base);
  }
  function apply(children: Token[], unresolved: (label: string, href: string) => void) {
    let fallback: string | undefined;
    let start = 0;
    for (const [i, child] of children.entries()) {
      if (child.type === "link_open") {
        const href = String(child.attrGet("href") ?? "");
        let resolved: string | undefined;
        try {
          resolved = resolve(href);
        } catch {
          /* malformed URL or fragment */
        }
        if (resolved) {
          child.attrSet("href", resolved);
          continue;
        }
        start = i + 1;
        fallback = href;
        child.type = "text";
        child.content = "";
      } else if (child.type === "link_close" && fallback !== undefined) {
        const label = children
          .slice(start, i)
          .map((t) => t.content)
          .join("");
        unresolved(label, fallback);
        child.type = "text";
        child.content = !label
          ? fallback
          : !fallback || label === fallback
            ? ""
            : " (" + fallback + ")";
        fallback = undefined;
      }
    }
  }
  return {
    apply,
    get relative() {
      return relative;
    },
  };
}
