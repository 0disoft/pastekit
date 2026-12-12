// Estimate monospace cell widths, counting joined emoji as one grapheme.
let segmenter: Intl.Segmenter | undefined;
function width(value: string) {
  if (/^[ -~]*$/.test(value)) return value.length;
  segmenter ??= new Intl.Segmenter(undefined, { granularity: "grapheme" });
  let size = 0;
  for (const { segment } of segmenter.segment(value)) {
    if (/^[\p{Mark}\p{Cf}]+$/u.test(segment)) continue;
    size +=
      /[\p{Emoji_Presentation}\p{Regional_Indicator}\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\u3000-\u303f\uff01-\uff60]|\ufe0f/u.test(
        segment,
      )
        ? 2
        : 1;
  }
  return size;
}

export function alignColumns(rows: string[]) {
  const cells = rows.map((row) => row.split("\t"));
  const widths: number[] = [];
  const sizes = cells.map((row) =>
    row.map((cell, i) => {
      const size = width(cell);
      widths[i] = Math.max(size, widths[i] ?? 0);
      return size;
    }),
  );
  // Do not multiply a single oversized cell by thousands of short rows.
  const padded =
    widths.reduce((n, w) => n + w, 0) * rows.length <=
    rows.reduce((n, row) => n + row.length, 0) * 3 + 1024;
  return cells
    .map((row, r) =>
      row
        .map((cell, i) =>
          padded && i < row.length - 1 ? cell + " ".repeat(widths[i] - sizes[r][i]) : cell,
        )
        .join(" | "),
    )
    .join("\n");
}
