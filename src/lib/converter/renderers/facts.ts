import type { RenderFacts } from "../types";
import { protectIndent } from "../indent";

export function renderFacts(): RenderFacts {
  return {
    textTables: 0,
    tsvTables: 0,
    monoCode: 0,
    plainCode: 0,
    coloredCode: 0,
    protectedIndent: 0,
    expandedLinks: 0,
    boldHeadings: 0,
    markedContainers: 0,
  };
}

export function protectedCode(source: string, facts?: RenderFacts) {
  const text = protectIndent(source);
  if (facts && text !== source) facts.protectedIndent++;
  return text;
}
