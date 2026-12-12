import { parsePaste } from "../../paste-fragment";
import { compact, emphasisTag, codeText } from "./normalize";
export type Snapshot = ReturnType<typeof snapshot>;
export function snapshot(html: string) {
  const root = parsePaste(html);
  for (const el of root.querySelectorAll(
    "script,style,iframe,object,embed,svg,math,template,noscript,[hidden],pre [aria-hidden=true]",
  ))
    el.remove();
  for (const br of root.querySelectorAll("br")) br.replaceWith("\n");
  const elements = (selector: string) => Array.from(root.querySelectorAll<HTMLElement>(selector));
  // Preserve document order across categories without retaining DOM nodes.
  const order = new Map(elements("*").map((el, i) => [el, i]));
  const positions = (selector: string) => elements(selector).map((el) => order.get(el)!);
  const offsets = {
    body: positions("p"),
    links: positions("a[href]"),
    tables: positions("table"),
    code: positions("pre"),
    emphasis: positions("b,strong,i,em,s,del"),
    structure: positions("ol,ul,li,h1,h2,h3,h4,h5,h6,blockquote"),
  };
  const landmarks = elements("p,h1,h2,h3,h4,h5,h6,table,pre").map((el) => ({
    at: order.get(el)!,
    value: el.tagName + " " + compact(el.textContent ?? ""),
  }));
  const code = elements("pre");
  const tables = elements("table");
  const links = elements("a[href]").map((a) => [
    compact(a.textContent ?? ""),
    a.getAttribute("href")!,
  ]);
  const borders = tables.map((t) =>
    Array.from(t.querySelectorAll<HTMLElement>("td,th"), (cell) => {
      const style = cell.style;
      return !!(
        (style.borderStyle &&
          !["none", "hidden"].includes(style.borderStyle) &&
          parseFloat(style.borderWidth) !== 0) ||
        Number(t.getAttribute("border")) > 0
      );
    }),
  );
  const colors = code.map((block) =>
    Array.from(block.querySelectorAll<HTMLElement>("[style]"))
      .filter((el) => el.style.color && el.textContent?.trim())
      .map((el) => [compact(el.textContent ?? ""), el.style.color]),
  );
  const fields = {
    links,
    paragraphs: elements("p").map((el) => compact(el.textContent ?? "")),
    structure: elements("ol,ul,li,h1,h2,h3,h4,h5,h6,blockquote").map((el) => el.tagName),
    emphasis: elements("b,strong,i,em,s,del").map((el) => [
      emphasisTag(el.tagName),
      compact(el.textContent ?? ""),
    ]),
    tables: tables.map((t) =>
      Array.from(t.querySelectorAll("tr"), (row) =>
        Array.from(row.cells, (c) => compact(c.textContent ?? "")),
      ),
    ),
    borders,
    code: code.map((block) => codeText(block.textContent ?? "")),
    colors,
  };
  for (const el of elements("p,div,li,pre,tr,td,th,h1,h2,h3,h4,h5,h6,blockquote")) el.after(" ");
  return { offsets, landmarks, ...fields, body: compact(root.textContent ?? "") };
}
