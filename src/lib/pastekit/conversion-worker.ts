import type { ConversionReport, CodeOptions, Mode } from "../converter/types";
import type { OutputProfile } from "../converter/destinations";

export type Job = {
  id: number;
  source: string;
  mode: Mode;
  language: string;
  profile: OutputProfile;
  options: CodeOptions & { baseUrl: string };
};
export type Reply = { id: number; report?: ConversionReport };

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
  self.onmessage = async ({ data }: MessageEvent<Job>) => {
    const { id, source, mode, language, profile, options } = data;
    try {
      const { convert, cache } = await session;
      const report = await convert(source, mode, language, profile, { ...options, cache });
      self.postMessage({ id, report } satisfies Reply);
    } catch {
      self.postMessage({ id } satisfies Reply);
    }
  };
}
