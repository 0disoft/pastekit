export type CodeManifest = {
  languages: Record<string, string[]>;
  themes: Record<string, string[]>;
  sizes: Record<string, number>;
};
export type Pins = Record<string, string[]>;
export type CodeRequest = {
  type: "pastekit-code";
  action: "list" | "save" | "remove";
  key?: string;
};
export function filesFor(manifest: CodeManifest, key: string) {
  const [language, theme, ...extra] = key.split("/");
  if (
    extra.length ||
    !Object.hasOwn(manifest.languages, language) ||
    !Object.hasOwn(manifest.themes, theme)
  )
    return;
  return [...new Set([...manifest.languages[language], ...manifest.themes[theme]])];
}
export function unusedFiles(before: Pins, after: Pins) {
  const keep = new Set(Object.values(after).flat());
  return [...new Set(Object.values(before).flat())].filter((file) => !keep.has(file));
}
export function codeStatus(
  manifest: CodeManifest,
  pins: Pins,
  managed: Set<string>,
  automatic: Set<string>,
) {
  const available = (path: string) => managed.has(path) || automatic.has(path);
  const state = (paths: string[]) => ({
    ready: paths.every(available),
    bytes: paths.reduce((sum, path) => sum + manifest.sizes[path], 0),
  });
  const entries = Object.entries(manifest.languages).flatMap(([language, grammar]) =>
    Object.entries(manifest.themes).map(([theme, style]) => {
      const key = language + "/" + theme;
      const all = filesFor(manifest, key)!;
      return {
        key,
        language,
        theme,
        grammar: state(grammar),
        style: state(style),
        saved: Object.hasOwn(pins, key),
        ready: all.every(available),
        pinned: all.every((path) => pins[key]?.includes(path) && managed.has(path)),
        download: state(all.filter((path) => !available(path))).bytes,
      };
    }),
  );
  return entries;
}
export type CodeStatus = ReturnType<typeof codeStatus>;
