import { pack } from "./worker-report";
import type { CodeOptions, Mode } from "../converter/types";
import type { OutputProfile } from "../converter/destinations";

export type Job = {
  id: number;
  source: string;
  mode: Mode;
  language: string;
  profile: OutputProfile;
  options: CodeOptions & { baseUrl: string };
};
export type Reply = { id: number; report?: ReturnType<typeof pack> };

// Load this ES module in both contexts so the two converters use the exact
// same hashed grammar URLs, including when served by the offline cache.
export const workerUrl = import.meta.url;
if (typeof document === "undefined" && typeof self !== "undefined") {
  const session = Promise.all([import("../converter/index"), import("../highlighter/cache")]).then(
    ([{ createConverter }, { SnippetCache }]) => ({
      convert: createConverter(),
      cache: new SnippetCache(),
    }),
  );
  let current: { id: number; controller: AbortController } | undefined;
  self.onmessage = async ({ data }: MessageEvent<Job | { cancel: number }>) => {
    if ("cancel" in data) {
      if (current?.id === data.cancel) current.controller.abort();
      return;
    }
    const { id, source, mode, language, profile, options } = data;
    const controller = new AbortController();
    current = { id, controller };
    try {
      const { convert, cache } = await session;
      const report = await convert(source, mode, language, profile, {
        ...options,
        cache,
        signal: controller.signal,
      });
      self.postMessage({ id, report: pack(report) } satisfies Reply);
    } catch {
      self.postMessage({ id } satisfies Reply);
    } finally {
      if (current?.id === id) current = undefined;
    }
  };
}
