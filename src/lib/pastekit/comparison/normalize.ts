export const compact = (value: string) => value.replace(/\s+/g, " ").trim();
export const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function emphasisTag(tag: string) {
  return tag.replace(/^B$/, "STRONG").replace(/^I$/, "EM").replace(/^DEL$/, "S");
}
export function codeText(text: string) {
  return text.replaceAll("\u00a0", " ").replace(/\r\n?/g, "\n").replace(/\n$/, "");
}
export function address(label: string, url: string) {
  return label && label !== url ? label + " (" + url + ")" : url;
}
