export function protectIndent(text: string) {
  return text.replace(/^[ \t]+/gm, (spaces) =>
    "\u00a0".repeat(spaces.replaceAll("\t", "    ").length),
  );
}
