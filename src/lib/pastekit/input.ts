import { isSupportedLanguage } from "../highlighter/catalog";
import { languageFromFilename } from "../highlighter/language-search";
import type { Mode } from "../converter/types";

export interface Input {
  baseUrl?: string;
  source: string;
  mode: Mode;
  language: string;
  filename: string;
  highlights: string;
}

export async function readInput(file: File): Promise<Input> {
  const filename = file.name;
  const markdown = /\.(md|markdown)$/i.test(filename);
  const language = markdown
    ? "javascript"
    : /\.txt$/i.test(filename)
      ? ""
      : languageFromFilename(filename);
  if (language === undefined || file.size > 2 * 1024 * 1024 || !file.size)
    throw new Error("Unsupported file");
  const source = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
  // oxlint-disable-next-line no-control-regex -- Reject binary control bytes in text files.
  if (!source || /[\x00-\x08\x0e-\x1f]/.test(source)) throw new Error("Invalid text");
  return {
    source,
    mode: markdown ? "markdown" : "code",
    language,
    filename: markdown ? "" : filename,
    highlights: "",
  };
}

export function parseInput(raw: string): Input {
  const data = JSON.parse(raw);
  if (
    data &&
    (data.baseUrl === undefined || typeof data.baseUrl === "string") &&
    typeof data.source === "string" &&
    (data.mode === "markdown" || data.mode === "code") &&
    typeof data.filename === "string" &&
    typeof data.highlights === "string" &&
    (data.language === "" || data.language === "auto" || isSupportedLanguage(data.language))
  )
    return data;
  throw new Error("Invalid session");
}
