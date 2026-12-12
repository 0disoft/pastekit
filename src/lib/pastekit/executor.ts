import type { ConversionReport, Mode } from "../converter/types";
import type { Job, Reply } from "./conversion-worker";
import { SnippetCache } from "../highlighter/cache";

// Cheap routing hints only. The converter still enforces exact UTF-8 limits.
export function useWorker(source: string, mode: Mode) {
  if (source.length >= 24 * 1024) return true;
  if (mode === "code") return source.length >= 4096;
  let fences = 0,
    paragraphs = 0;
  for (const match of source.matchAll(/^ {0,3}(?:`{3,}|~{3,})|\n\r?\n/gm)) {
    if (match[0][0] === "\n") {
      if (++paragraphs >= 300) return true;
    } else if (++fences >= 32) return true;
  }
  return false;
}

export class Executor {
  private worker?: Worker;
  private disabled = false;
  private cache = new SnippetCache();
  private convert?: ReturnType<typeof import("../converter").createConverter>;
  dispose() {
    this.worker?.terminate();
    this.worker = undefined;
    this.cache.clear();
    this.convert = undefined;
  }

  private async remote(job: Job, signal: AbortSignal) {
    const { workerUrl } = await import("./conversion-worker");
    signal.throwIfAborted();
    const worker = (this.worker ??= new Worker(workerUrl, { type: "module", name: "PasteKit" }));
    return new Promise<ConversionReport>((resolve, reject) => {
      const fail = () => {
        cleanup();
        reject(new Error("Worker failed"));
      };
      const cancel = () => {
        cleanup();
        worker.terminate();
        this.worker = undefined;
        reject(signal.reason);
      };
      const timer = setTimeout(fail, 30000);
      signal.addEventListener("abort", cancel, { once: true });
      worker.onerror = worker.onmessageerror = fail;
      worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (data.id !== job.id) return;
        if (data.report) {
          cleanup();
          resolve(data.report);
        } else fail();
      };
      const cleanup = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", cancel);
        worker.onmessage = worker.onerror = worker.onmessageerror = null;
      };
      try {
        worker.postMessage(job);
      } catch {
        fail();
      }
    });
  }

  async run(job: Job, signal: AbortSignal) {
    const { source, mode, language, profile, options } = job;
    if (!this.disabled && useWorker(source, mode)) {
      this.cache.clear();
      this.convert = undefined;
      try {
        return await this.remote(job, signal);
      } catch {
        signal.throwIfAborted();
        this.disabled = true;
        this.dispose();
      }
    }
    if (this.worker) this.dispose();
    const { createConverter } = await import("../converter/index");
    signal.throwIfAborted();
    this.convert ??= createConverter();
    return this.convert(source, mode, language, profile, { ...options, cache: this.cache, signal });
  }
}
