import { createHighlighterCore, type HighlighterCore, type ThemeInput } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import { languageDefinition, shikiLanguageFor, type LanguageId, type ThemeId } from "./catalog";

const themeInputs: Record<ThemeId, ThemeInput> = {
  "github-dark": () => import("@shikijs/themes/github-dark").then((module) => module.default),
  "github-light": () => import("@shikijs/themes/github-light").then((module) => module.default),
  "github-dark-dimmed": () =>
    import("@shikijs/themes/github-dark-dimmed").then((module) => module.default),
  "github-dark-high-contrast": () =>
    import("@shikijs/themes/github-dark-high-contrast").then((module) => module.default),
  "github-light-high-contrast": () =>
    import("@shikijs/themes/github-light-high-contrast").then((module) => module.default),
  "vitesse-dark": () => import("@shikijs/themes/vitesse-dark").then((module) => module.default),
  "vitesse-light": () => import("@shikijs/themes/vitesse-light").then((module) => module.default),
  "vitesse-black": () => import("@shikijs/themes/vitesse-black").then((module) => module.default),
  "min-light": () => import("@shikijs/themes/min-light").then((module) => module.default),
  "min-dark": () => import("@shikijs/themes/min-dark").then((module) => module.default),
  dracula: () => import("@shikijs/themes/dracula").then((module) => module.default),
  "dracula-soft": () => import("@shikijs/themes/dracula-soft").then((module) => module.default),
  "one-dark-pro": () => import("@shikijs/themes/one-dark-pro").then((module) => module.default),
  "one-light": () => import("@shikijs/themes/one-light").then((module) => module.default),
  "catppuccin-mocha": () =>
    import("@shikijs/themes/catppuccin-mocha").then((module) => module.default),
  "catppuccin-macchiato": () =>
    import("@shikijs/themes/catppuccin-macchiato").then((module) => module.default),
  "catppuccin-frappe": () =>
    import("@shikijs/themes/catppuccin-frappe").then((module) => module.default),
  "catppuccin-latte": () =>
    import("@shikijs/themes/catppuccin-latte").then((module) => module.default),
  "tokyo-night": () => import("@shikijs/themes/tokyo-night").then((module) => module.default),
  "night-owl": () => import("@shikijs/themes/night-owl").then((module) => module.default),
  "night-owl-light": () =>
    import("@shikijs/themes/night-owl-light").then((module) => module.default),
  nord: () => import("@shikijs/themes/nord").then((module) => module.default),
  "kanagawa-wave": () => import("@shikijs/themes/kanagawa-wave").then((module) => module.default),
  "kanagawa-dragon": () =>
    import("@shikijs/themes/kanagawa-dragon").then((module) => module.default),
  "kanagawa-lotus": () => import("@shikijs/themes/kanagawa-lotus").then((module) => module.default),
  "rose-pine": () => import("@shikijs/themes/rose-pine").then((module) => module.default),
  "rose-pine-moon": () => import("@shikijs/themes/rose-pine-moon").then((module) => module.default),
  "rose-pine-dawn": () => import("@shikijs/themes/rose-pine-dawn").then((module) => module.default),
  "gruvbox-dark-medium": () =>
    import("@shikijs/themes/gruvbox-dark-medium").then((module) => module.default),
  "gruvbox-light-medium": () =>
    import("@shikijs/themes/gruvbox-light-medium").then((module) => module.default),
  "solarized-dark": () => import("@shikijs/themes/solarized-dark").then((module) => module.default),
  "solarized-light": () =>
    import("@shikijs/themes/solarized-light").then((module) => module.default),
  monokai: () => import("@shikijs/themes/monokai").then((module) => module.default),
  "material-theme-palenight": () =>
    import("@shikijs/themes/material-theme-palenight").then((module) => module.default),
  "dark-plus": () => import("@shikijs/themes/dark-plus").then((module) => module.default),
  "light-plus": () => import("@shikijs/themes/light-plus").then((module) => module.default),
};

let highlighterPromise: Promise<HighlighterCore> | undefined;
const languagePromises = new Map<string, Promise<void>>();
const themePromises = new Map<ThemeId, Promise<void>>();
export function getHighlighter(): Promise<HighlighterCore> {
  highlighterPromise ??= createHighlighterCore({
    engine: createJavaScriptRegexEngine(),
  }).catch((error: unknown) => {
    highlighterPromise = undefined;
    throw error;
  });

  return highlighterPromise;
}

export function loadLanguage(highlighter: HighlighterCore, language: LanguageId): Promise<void> {
  const shikiLanguage = shikiLanguageFor(language);

  if (highlighter.getLoadedLanguages().includes(shikiLanguage)) {
    return Promise.resolve();
  }

  const existing = languagePromises.get(shikiLanguage);
  if (existing) {
    return existing;
  }

  const loading = highlighter
    .loadLanguage(languageDefinition(language).loadGrammar)
    .catch((error: unknown) => {
      languagePromises.delete(shikiLanguage);
      throw error;
    });

  languagePromises.set(shikiLanguage, loading);
  return loading;
}

export function loadTheme(highlighter: HighlighterCore, theme: ThemeId): Promise<void> {
  if (highlighter.getLoadedThemes().includes(theme)) {
    return Promise.resolve();
  }

  const existing = themePromises.get(theme);
  if (existing) {
    return existing;
  }

  const loading = highlighter.loadTheme(themeInputs[theme]).catch((error: unknown) => {
    themePromises.delete(theme);
    throw error;
  });

  themePromises.set(theme, loading);
  return loading;
}
