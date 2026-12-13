export const locales = {
  ko: "한국어",
  en: "English",
  ja: "日本語",
  "zh-Hans": "简体中文",
  es: "Español",
  fr: "Français",
  hi: "हिन्दी",
  vi: "Tiếng Việt",
  ru: "Русский",
  id: "Bahasa Indonesia",
  ms: "Bahasa Melayu",
  th: "ไทย",
};

export function preferredLocale(languages: readonly string[] = [], language = "en") {
  for (const tag of [...languages, language]) {
    const [base, region] = tag.toLowerCase().split(/[-_]/, 2);
    if (base === "zh" && !["hant", "hk", "mo", "tw"].includes(region)) return "zh-Hans";
    if (Object.hasOwn(locales, base)) return base;
  }
  return "en";
}
