import { unpack } from "./worker-report";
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
  private warm = false;
  get readyWorker() {
    return this.warm && !this.draining;
  }
  private draining?: Promise<void>;
  private stopDrain?: () => void;
  private cache = new SnippetCache();
  private convert?: ReturnType<typeof import("../converter").createConverter>;
  dispose() {
    this.stopDrain?.();
    this.warm = false;
    this.worker?.terminate();
    this.worker = undefined;
    this.cache.clear();
    this.convert = undefined;
  }

  // Only a worker which has already returned a report is known to support
  // cancellation. Wait for the outstanding job before sending the latest edit.
  private cancel(worker: Worker, id: number) {
    const terminate = () => {
      worker.terminate();
      this.worker = undefined;
      this.warm = false;
    };
    if (!this.warm) {
      terminate();
      return;
    }
    let finish!: () => void;
    this.draining = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const done = () => {
      clearTimeout(timer);
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      this.draining = this.stopDrain = undefined;
      finish();
    };
    const force = () => {
      done();
      terminate();
    };
    const timer = setTimeout(force, 120);
    this.stopDrain = done;
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      if (data.id === id) done();
    };
    worker.onerror = worker.onmessageerror = force;
    try {
      worker.postMessage({ cancel: id });
    } catch {
      force();
    }
  }

  private async remote(job: Job, signal: AbortSignal) {
    if (this.draining) await this.draining;
    signal.throwIfAborted();
    if (!this.worker) {
      const { workerUrl } = await import("./conversion-worker");
      signal.throwIfAborted();
      this.worker = new Worker(workerUrl, { type: "module", name: "PasteKit" });
    }
    const worker = this.worker;
    return new Promise<ConversionReport>((resolve, reject) => {
      const fail = () => {
        cleanup();
        reject(new Error("Worker failed"));
      };
      const cancel = () => {
        cleanup();
        this.cancel(worker, job.id);
        reject(signal.reason);
      };
      const timer = setTimeout(fail, 30000);
      signal.addEventListener("abort", cancel, { once: true });
      worker.onerror = worker.onmessageerror = fail;
      worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (data.id !== job.id) return;
        if (data.report) {
          cleanup();
          this.warm = true;
          resolve(unpack(data.report));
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
