import {
  availableOutput,
  type CodeOptions,
  type ConversionResult,
  type Mode,
} from "../converter/types";
import type { OutputProfile } from "../converter/destinations";
import type { Executor } from "./executor";

// One session per editor. Svelte's effect cleanup cancels pending work on
// both edits and unmount. Keep the last preview visible during conversion.
export class ConversionController {
  output = $state.raw<ConversionResult>();
  pending = $state(false);
  failed = $state(false);
  tooLarge = $state(false);
  hasRelativeLinks = $state(false);
  private executor?: Executor;
  private revision = 0;
  dispose() {
    this.executor?.dispose();
    this.executor = undefined;
  }

  schedule(
    source: string,
    mode: Mode,
    language: string,
    profile: OutputProfile,
    settings: CodeOptions,
    baseUrl: string,
  ) {
    this.failed = false;
    this.tooLarge = false;
    this.pending = !!source;
    if (!source) {
      this.dispose();
      this.hasRelativeLinks = false;
      this.output = undefined;
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const options = { ...settings, baseUrl };
    const id = ++this.revision;
    const run = async () => {
      try {
        if (signal.aborted) return;
        if (!this.executor) {
          const { Executor } = await import("./executor");
          if (signal.aborted) return;
          this.executor = new Executor();
        }
        const report = await this.executor.run(
          { id, source, mode, language, profile, options },
          signal,
        );
        if (signal.aborted) return;
        const output = availableOutput(report);
        if (output) output.sourceRevision = id;
        this.output = output;
        this.failed = !output;
        this.hasRelativeLinks = report.hasRelativeLinks;
        this.tooLarge = report.diagnostics.some((d) => d.code === "large-document");
      } catch {
        if (!signal.aborted) {
          this.failed = true;
          this.output = undefined;
          this.hasRelativeLinks = false;
        }
      } finally {
        if (!signal.aborted) this.pending = false;
      }
    };
    // Dispatch to an idle worker before the browser lays out a large textarea.
    // Cold starts, local work and edits during cancellation remain debounced.
    const task = this.executor?.readyWorker ? queueMicrotask(run) : setTimeout(run, 16);
    return () => {
      controller.abort();
      if (task !== undefined) clearTimeout(task);
    };
  }
}
