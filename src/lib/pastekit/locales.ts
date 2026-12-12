export const locales = { ko: "한국어", en: "English", ja: "日本語", "zh-Hans": "简体中文" };
export function preferredLocale(languages: readonly string[]) {
  for (const tag of languages) {
    const [base, region] = tag.toLowerCase().split("-");
    if (base === "zh" && !["hant", "hk", "mo", "tw"].includes(region)) return "zh-Hans";
    if (base === "ko" || base === "ja" || base === "en") return base;
  }
  return "en";
}
