import { getHighlighter, loadLanguage, loadTheme } from "./engine";
import { renderDcHtml, type DcLineDecoration } from "#lib/dc/render-dc-html.ts";
import { highlightedLineIndexes } from "#lib/highlighter/highlight-lines.ts";
import { shikiLanguageFor, type DcLanguageId, type DcThemeId } from "./catalog";

const lightThemes = new Set<DcThemeId>([
  "github-light",
  "github-light-high-contrast",
  "vitesse-light",
  "min-light",
  "one-light",
  "catppuccin-latte",
  "night-owl-light",
  "kanagawa-lotus",
  "rose-pine-dawn",
  "gruvbox-light-medium",
  "solarized-light",
  "light-plus",
]);

export type HighlightOptions = {
  language: DcLanguageId;
  theme: DcThemeId;
  showBackground: boolean;
  showLineNumbers: boolean;
  filename?: string;
  fontSize?: string;
  highlightLines?: string;
  additionLines?: string;
  deletionLines?: string;
};

function isLightTheme(theme: DcThemeId) {
  return lightThemes.has(theme);
}

function diffDecorationPalette(theme: DcThemeId) {
  const light = isLightTheme(theme);
  return light
    ? {
        additionBackground: "oklch(93.52% 0.05 145.61 / 0.72)",
        additionForeground: "oklch(36.62% 0.116 145.55)",
        additionBorder: "oklch(61.08% 0.148 145.6)",
        deletionBackground: "oklch(93.29% 0.052 24.96 / 0.78)",
        deletionForeground: "oklch(40.87% 0.133 25.14)",
        deletionBorder: "oklch(62.14% 0.173 26.28)",
        hunkBackground: "oklch(92.31% 0.039 255.19 / 0.78)",
        hunkForeground: "oklch(39.24% 0.095 256.91)",
        hunkBorder: "oklch(61.12% 0.13 254.74)",
      }
    : {
        additionBackground: "oklch(24.12% 0.055 145.21 / 0.86)",
        additionForeground: "oklch(86.72% 0.112 144.92)",
        additionBorder: "oklch(71.44% 0.151 145.1)",
        deletionBackground: "oklch(23.68% 0.056 25.43 / 0.88)",
        deletionForeground: "oklch(85.14% 0.108 25.75)",
        deletionBorder: "oklch(68.76% 0.166 25.64)",
        hunkBackground: "oklch(24.92% 0.045 257.32 / 0.84)",
        hunkForeground: "oklch(84.11% 0.09 254.12)",
        hunkBorder: "oklch(66.24% 0.136 253.1)",
      };
}

type DiffDecorationPalette = ReturnType<typeof diffDecorationPalette>;

function additionDecoration(palette: DiffDecorationPalette) {
  return {
    background: palette.additionBackground,
    foreground: palette.additionForeground,
    borderColor: palette.additionBorder,
  };
}

function deletionDecoration(palette: DiffDecorationPalette) {
  return {
    background: palette.deletionBackground,
    foreground: palette.deletionForeground,
    borderColor: palette.deletionBorder,
  };
}

function diffLineDecorations(code: string, theme: DcThemeId) {
  const palette = diffDecorationPalette(theme);
  return code.split("\n").map((line) => {
    if (line.startsWith("+") && !line.startsWith("+++")) {
      return additionDecoration(palette);
    }

    if (line.startsWith("-") && !line.startsWith("---")) {
      return deletionDecoration(palette);
    }

    if (line.startsWith("@@")) {
      return {
        background: palette.hunkBackground,
        foreground: palette.hunkForeground,
        borderColor: palette.hunkBorder,
      };
    }

    return undefined;
  });
}

function changedLineDecorations(
  code: string,
  theme: DcThemeId,
  additionLines: string | undefined,
  deletionLines: string | undefined,
) {
  const lines = code.split("\n");
  const additionIndexes = highlightedLineIndexes(additionLines, lines.length);
  const deletionIndexes = highlightedLineIndexes(deletionLines, lines.length);

  if (additionIndexes.size === 0 && deletionIndexes.size === 0) {
    return undefined;
  }

  const palette = diffDecorationPalette(theme);

  return lines.map((_, index) => {
    if (deletionIndexes.has(index)) {
      return deletionDecoration(palette);
    }

    if (additionIndexes.has(index)) {
      return additionDecoration(palette);
    }

    return undefined;
  });
}

function highlightedLineDecorations(
  code: string,
  theme: DcThemeId,
  highlightLines: string | undefined,
) {
  const lines = code.split("\n");
  const lineIndexes = highlightedLineIndexes(highlightLines, lines.length);

  if (lineIndexes.size === 0) {
    return undefined;
  }

  const light = isLightTheme(theme);
  const palette = light
    ? {
        background: "oklch(96.4% 0.092 91.8 / 0.86)",
        border: "oklch(75.6% 0.162 91.4)",
      }
    : {
        background: "oklch(30.8% 0.076 91.8 / 0.82)",
        border: "oklch(78.2% 0.142 91.2)",
      };

  return lines.map((_, index) =>
    lineIndexes.has(index)
      ? {
          background: palette.background,
          borderColor: palette.border,
        }
      : undefined,
  );
}

function mergeLineDecorations(
  primary: readonly (DcLineDecoration | undefined)[] | undefined,
  secondary: readonly (DcLineDecoration | undefined)[] | undefined,
) {
  if (!primary) {
    return secondary;
  }

  if (!secondary) {
    return primary;
  }

  return Array.from({ length: Math.max(primary.length, secondary.length) }, (_, index) => {
    return primary[index] ?? secondary[index];
  });
}

export async function highlightForDcHtml(code: string, options: HighlightOptions): Promise<string> {
  const highlighter = await getHighlighter();
  const shikiLanguage = shikiLanguageFor(options.language);
  const sourceCode = (code || " ").replace(/\r\n?/g, "\n");
  const loaded = await Promise.all([
    loadLanguage(highlighter, options.language),
    loadTheme(highlighter, options.theme),
  ]).then(
    () => true,
    (error: unknown) => {
      // A browser without a cached grammar or theme can still render the source.
      if (typeof window !== "undefined" && navigator.onLine === false) return false;
      throw error;
    },
  );

  const highlighted = loaded
    ? highlighter.codeToTokens(sourceCode, {
        lang: shikiLanguage,
        theme: options.theme,
      })
    : undefined;
  const light = isLightTheme(options.theme);
  const diffDecorations =
    shikiLanguage === "diff" ? diffLineDecorations(sourceCode, options.theme) : undefined;
  const changedLines = changedLineDecorations(
    sourceCode,
    options.theme,
    options.additionLines,
    options.deletionLines,
  );
  const lineHighlights = highlightedLineDecorations(
    sourceCode,
    options.theme,
    options.highlightLines,
  );

  return renderDcHtml({
    lines: highlighted?.tokens ?? sourceCode.split("\n").map((content) => [{ content }]),
    background: highlighted?.bg ?? (!loaded && light ? "#ffffff" : "oklch(18.22% 0.017 258.21)"),
    foreground: highlighted?.fg ?? (!loaded && light ? "#24292f" : "oklch(83.86% 0.011 258.34)"),
    filename: options.filename,
    fontSize: options.fontSize,
    showBackground: options.showBackground,
    showLineNumbers: options.showLineNumbers,
    lineDecorations: mergeLineDecorations(
      diffDecorations,
      mergeLineDecorations(changedLines, lineHighlights),
    ),
  });
}
