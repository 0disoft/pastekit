import { expect, it, vi } from "vitest";
import type { Job, Reply } from "../../src/lib/pastekit/conversion-worker";
import { Executor } from "../../src/lib/pastekit/executor";
import { availableOutput } from "../../src/lib/converter";

it.each(["timeout", "error", "messageerror", "missing report"])(
  "converts locally after worker %s and keeps the next job independent",
  async (failure) => {
    vi.useFakeTimers();
    const terminate = vi.fn<() => void>();
    const post = vi.fn<(job: Job) => void>();
    class ControlledWorker {
      terminate = terminate;
      onerror?: () => void;
      onmessageerror?: () => void;
      onmessage?: (event: { data: Reply }) => void;
      postMessage(job: Job) {
        post(job);
        started(this);
      }
    }
    let started: (worker: ControlledWorker) => void;
    const ready = new Promise<ControlledWorker>((resolve) => {
      started = resolve;
    });
    vi.stubGlobal("Worker", ControlledWorker);
    const executor = new Executor();
    const body = Array.from({ length: 300 }, (_, i) => "Paragraph " + i).join("\n\n");
    const job: Job = {
      id: 7,
      source: "[guide](doc)\n\n" + body,
      mode: "markdown",
      profile: "email",
      language: "",
      options: { baseUrl: "https://example.org/docs/" },
    };
    try {
      const pending = executor.run(job, new AbortController().signal);
      const worker = await ready;
      expect(post).toHaveBeenCalledWith(job);
      await vi.advanceTimersByTimeAsync(29_999);
      expect(terminate).not.toHaveBeenCalled();
      if (failure === "timeout") await vi.advanceTimersByTimeAsync(1);
      else if (failure === "error") worker.onerror?.();
      else if (failure === "messageerror") worker.onmessageerror?.();
      else worker.onmessage?.({ data: { id: job.id } });

      const output = availableOutput(await pending);
      expect(output?.profile).toBe("email");
      expect(output?.html).toContain('href="https://example.org/docs/doc"');
      expect(output?.text).toBe("guide (https://example.org/docs/doc)\n\n" + body);
      expect(terminate).toHaveBeenCalledOnce();
      expect(worker.onmessage).toBeNull();
      expect(vi.getTimerCount()).toBe(0);

      const next = await executor.run(
        { ...job, id: 8, source: "Updated\n\n" + body, profile: "universal" },
        new AbortController().signal,
      );
      expect(availableOutput(next)?.text).toBe("Updated\n\n" + body);
      expect(next.profile).toBe("universal");
      expect(post).toHaveBeenCalledOnce();
    } finally {
      executor.dispose();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  },
);
