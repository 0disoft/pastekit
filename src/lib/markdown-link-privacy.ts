import type { Token } from "markdown-it";

// A rejected destination can still appear as fallback text, an automatic
// label or part of a heading ID. Remove userinfo before deriving any of them.
export function discardLoginTargets(children: Token[]) {
  for (const [i, token] of children.entries()) {
    if (token.type !== "link_open") continue;
    const href = token.attrGet("href");
    if (typeof href !== "string") continue;
    if (!href.includes("@") || !/^(?:(?:https?|ftp):|\/\/)/i.test(href)) continue;
    let url: URL;
    try {
      url = new URL(href.startsWith("//") ? "https:" + href : href);
    } catch {
      continue;
    }
    if (!url.username && !url.password) continue;
    token.attrSet("href", "");
    const label = children[i + 1];
    if (label?.type === "text" && (token.info === "auto" || label.content === href)) {
      url.username = url.password = "";
      label.content = url.href;
    }
  }
}
