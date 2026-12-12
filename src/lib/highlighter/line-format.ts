export interface LineFormat {
  dark: boolean;
  numbers: boolean;
  highlights: Set<number>;
  lineCount: number;
}

export function lineDecoration(index: number, format: LineFormat) {
  const highlighted = format.highlights.has(index);
  const background = format.dark ? "#3e3522" : "#fff1b8";
  const numberStyle =
    "display:inline-block;text-align:right;user-select:none;margin-right:1.2em;width:" +
    String(format.lineCount).length +
    "ch;color:" +
    (format.dark ? "#9eaab7" : "#57606a");
  return {
    background: highlighted ? "background-color:" + background + ";box-decoration-break:clone" : "",
    numberStyle,
  };
}

export function decorateSnippet(tokens: string, style: string, format: LineFormat) {
  // The marker is in the opening tag. Source text is already escaped by Shiki.
  const html = tokens.replace(
    'style="pastekit-style"',
    () => 'style="' + style.replaceAll("'", "&#x27;") + '"',
  );
  if (!format.numbers && !format.highlights.size) return html;
  let index = 0;
  return html.replaceAll('<span class="line">', (original) => {
    const i = index++;
    if (i >= format.lineCount) return original;
    const { background, numberStyle } = lineDecoration(i, format);
    const open = background ? `<span class="line" style="${background}">` : original;
    return format.numbers
      ? open + `<span style="${numberStyle}" aria-hidden="true">${i + 1}</span>`
      : open;
  });
}
