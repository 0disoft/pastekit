import { downloadTextFile } from "../download-file";
export function saveSource(source: string, markdown: boolean) {
  downloadTextFile(
    markdown ? "source.md" : "source.txt",
    source,
    markdown ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8",
  );
}

export function saveResult(result: { html: string; text: string }, kind: "html" | "text") {
  if (kind === "text")
    return downloadTextFile("pastekit.txt", result.text, "text/plain;charset=utf-8");
  downloadTextFile(
    "pastekit.html",
    '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PasteKit</title></head><body>' +
      result.html +
      "</body></html>",
    "text/html;charset=utf-8",
  );
}
