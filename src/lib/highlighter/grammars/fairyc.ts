import type { LanguageRegistration } from "shiki/core";
import official from "./fairyc.tmLanguage.json";

// Upstream 4f2c78a. Its general declaration rule otherwise consumes
// "cell", "map" and "burn" as type names before contextual rules run.
const contextual = "keyword.other.contextual.fairyc";
const grammar: LanguageRegistration = {
  ...official,
  name: "fairyc",
  patterns: [
    {
      begin: "\\b(state)\\s*(\\{)",
      beginCaptures: { 1: { name: contextual }, 2: { name: "keyword.operator.fairyc" } },
      end: "\\}",
      endCaptures: { 0: { name: "keyword.operator.fairyc" } },
      patterns: [
        { include: "#block-comment" },
        { match: "//.*$", name: "comment.line.double-slash.fairyc" },
        { match: "\\b(?:cell|map)(?=\\s+\\w)", name: contextual },
        { match: "\\b(?:bool|u32|u64|bytes20|bytes32|bytes|text)\\b", name: "storage.type.fairyc" },
        { match: ";", name: "keyword.operator.fairyc" },
      ],
    },
    { match: "(?:^|(?<=[;{}]))[ \\t]*(burn)(?=\\s+\\w)", captures: { 1: { name: contextual } } },
    ...official.patterns,
  ],
} as LanguageRegistration;
export default grammar;
