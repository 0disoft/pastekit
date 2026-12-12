import saylo from "@0disoft/saylo-vite";
import { sveltekit } from "@sveltejs/kit/vite";
import adapter from "@sveltejs/adapter-static";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

const workerChunks = new Set<string>();
function offlineAssetManifest(): Plugin {
  return {
    name: "offline-asset-manifest",
    apply: "build",
    applyToEnvironment: (environment) => environment.name === "client",
    generateBundle: {
      order: "pre",
      handler(_options, bundle) {
        const entries = Object.values(bundle).flatMap((entry) => {
          if (entry.type !== "chunk") return [];
          const modules = entry.moduleIds.filter((id) => !id.startsWith("\0"));
          const isLazyGrammar =
            modules.length > 0 &&
            modules.every((id) =>
              /\/(?:@shikijs\/(?:langs|themes)\/|highlighter\/grammars\/)/.test(
                id.replaceAll("\\", "/"),
              ),
            );
          return isLazyGrammar ? [entry] : [];
        });
        // Dependencies of a required chunk must still be warmed, even if shared with lazy grammars.
        const optional = new Set(entries.map((entry) => entry.fileName));
        for (const entry of Object.values(bundle)) {
          if (entry.type !== "chunk" || entries.includes(entry)) continue;
          for (const dependency of entry.imports) optional.delete(dependency);
        }
        const required = entries.filter((entry) => !optional.has(entry.fileName));
        while (required.length > 0) {
          for (const dependency of required.pop()!.imports) {
            if (optional.delete(dependency)) {
              const entry = bundle[dependency];
              if (entry?.type === "chunk") required.push(entry);
            }
          }
        }
        // Follow the client graph including lazy tools, but never cross into the other page.
        const chunks = Object.values(bundle).filter((entry) => entry.type === "chunk");
        const legacy = chunks.find((chunk) =>
          chunk.moduleIds.some((id) => id.endsWith("/routes/legacy/+page.svelte")),
        );
        if (!legacy) throw new Error("Legacy page entry missing");
        function reachable(roots: string[], exclude?: string) {
          const files = new Set<string>();
          while (roots.length) {
            const file = roots.pop()!;
            if (file === exclude || files.has(file)) continue;
            files.add(file);
            const chunk = bundle[file];
            if (chunk?.type !== "chunk") continue;
            roots.push(...chunk.imports, ...chunk.dynamicImports);
            for (const style of chunk.viteMetadata?.importedCss ?? []) files.add(style);
          }
          return files;
        }
        const worker = chunks.find((chunk) =>
          chunk.moduleIds.some((id) => id.endsWith("/pastekit/conversion-worker.ts")),
        );
        if (!worker) throw new Error("Missing conversion worker");
        workerChunks.clear();
        for (const path of reachable([worker.fileName])) workerChunks.add(path);
        const main = reachable(
          chunks.filter((chunk) => chunk.isEntry).map((chunk) => chunk.fileName),
          legacy.fileName,
        );
        for (const chunk of chunks) {
          if (!main.has(chunk.fileName)) continue;
          for (const id of chunk.moduleIds) {
            if (
              /\/(?:src\/lib\/(?:editor|dc|state)\/|node_modules\/(?:@tiptap\/|prosemirror-))/.test(
                id.replaceAll("\\", "/"),
              )
            )
              throw new Error("PasteKit imports a legacy module: " + id);
          }
        }
        const legacyOnly = [...reachable([legacy.fileName])].filter((file) => !main.has(file));
        if (!legacyOnly.length) throw new Error("Offline route isolation failed");
        this.emitFile({
          type: "asset",
          fileName: "offline-legacy.json",
          source: JSON.stringify(legacyOnly),
        });
        this.emitFile({
          type: "asset",
          fileName: "offline-optional.json",
          source: JSON.stringify([...optional]),
        });
      },
    },
  };
}

function shikiGrammarChunk(id: string): string | undefined {
  const normalizedId = id.replaceAll("\\", "/");

  if (normalizedId.includes("/node_modules/@shikijs/langs/dist/cpp-macro.mjs")) {
    return "shiki-lang-cpp-macro";
  }

  if (normalizedId.includes("/node_modules/@shikijs/langs/dist/regexp.mjs")) {
    return "shiki-lang-regexp";
  }

  if (normalizedId.includes("/node_modules/@shikijs/langs/dist/glsl.mjs")) {
    return "shiki-lang-glsl";
  }

  return undefined;
}

export default defineConfig(({ command, isPreview }) => ({
  plugins: [
    saylo({
      localesDir: "locales",
      baseLocale: "en",
      initialLocale: "en",
      initialNamespaces: ["app"],
    }),
    sveltekit({
      preprocess: vitePreprocess(),
      adapter: adapter({ fallback: "404.html" }),
      serviceWorker: { register: false },
      paths: {
        base: (command === "serve" && !isPreview ? "" : process.env.BASE_PATH || "") as
          | ""
          | `/${string}`,
      },
    }),
    offlineAssetManifest(),
  ],
  build: {
    // Worker and page share dynamic JS chunks. In workers Vite's link
    // preloader has no document. Preserve preloads for CSS and HTML.
    modulePreload: {
      resolveDependencies: (_file, deps, context) =>
        context.hostType === "js" && workerChunks.has(context.hostId) ? [] : deps,
    },
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              debugName: "shiki-grammars",
              name: shikiGrammarChunk,
              test: (id) => shikiGrammarChunk(id) !== undefined,
            },
          ],
        },
      },
    },
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
  },
}));
