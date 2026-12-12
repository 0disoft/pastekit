import { expect, it, vi } from "vitest";
import { Executor, useWorker } from "../../src/lib/pastekit/executor";
import type { Job, Reply } from "../../src/lib/pastekit/conversion-worker";
import { convert } from "../../src/lib/converter";

const job: Job = {
  id: 1,
  source: "paragraph\n\n".repeat(310),
  mode: "markdown",
  language: "",
  profile: "email",
  options: { baseUrl: "" },
};

it("routes by input size, paragraph breaks and fences", () => {
  expect(useWorker("hello", "markdown")).toBe(false);
  expect(useWorker("x".repeat(4096), "code")).toBe(true);
  expect(useWorker("x".repeat(24576), "markdown")).toBe(true);
  expect(useWorker("~~~js\na\n~~~\n".repeat(16), "markdown")).toBe(true);
  expect(useWorker(job.source, "markdown")).toBe(true);
});

it("drops stale worker replies and terminates running work on abort", async () => {
  const terminated = vi.fn<() => void>();
  const sent = vi.fn<(job: Job) => void>();
  class MockWorker {
    terminate = terminated;
    postMessage = sent;
    onmessage?: (event: { data: Reply }) => void;
  }
  const workers: MockWorker[] = [];
  vi.stubGlobal(
    "Worker",
    class extends MockWorker {
      constructor() {
        super();
        workers.push(this);
      }
    },
  );
  const executor = new Executor();
  try {
    const signal = new AbortController();
    const request = executor.run(job, signal.signal);
    await vi.waitFor(() => expect(sent).toHaveBeenCalledOnce());
    workers[0].onmessage!({ data: { id: 0 } });
    signal.abort();
    await expect(request).rejects.toMatchObject({ name: "AbortError" });
    expect(terminated).toHaveBeenCalledOnce();
    const request2 = executor.run({ ...job, id: 2 }, new AbortController().signal);
    await vi.waitFor(() => expect(sent).toHaveBeenCalledTimes(2));
    const report = await convert("latest", "markdown", "");
    workers[1].onmessage!({ data: { id: 2, report } });
    expect(await request2).toBe(report);
  } finally {
    executor.dispose();
    vi.unstubAllGlobals();
  }
});

it("falls back once per editor if workers cannot start", async () => {
  const blocked = vi.fn<() => void>();
  vi.stubGlobal(
    "Worker",
    class {
      constructor() {
        blocked();
        throw Error("unavailable");
      }
    },
  );
  const executor = new Executor();
  try {
    for (const id of [1, 2]) {
      const result = await executor.run({ ...job, id }, new AbortController().signal);
      expect(result.fragments).toHaveLength(310);
      expect(result.profile).toBe("email");
    }
    expect(blocked).toHaveBeenCalledOnce();
  } finally {
    executor.dispose();
    vi.unstubAllGlobals();
  }
});

it.each([true, false])(
  "queues only the latest edit while a warm worker drains (ack %s)",
  async (ack) => {
    const workers: MockWorker[] = [];
    class MockWorker {
      terminate = vi.fn<() => void>();
      postMessage = vi.fn<(message: Job | { cancel: number }) => void>();
      onmessage?: (event: { data: Reply }) => void;
      constructor() {
        workers.push(this);
      }
    }
    vi.stubGlobal("Worker", MockWorker);
    const executor = new Executor();
    const report = await convert("latest", "markdown", "");
    try {
      const first = executor.run(job, new AbortController().signal);
      await vi.waitFor(() => expect(workers).toHaveLength(1));
      const worker = workers[0];
      worker.onmessage!({ data: { id: 1, report } });
      await first;
      const running = new AbortController();
      const second = executor.run({ ...job, id: 2 }, running.signal);
      await vi.waitFor(() => expect(worker.postMessage).toHaveBeenCalledTimes(2));
      vi.useFakeTimers();
      running.abort();
      await expect(second).rejects.toMatchObject({ name: "AbortError" });
      expect(worker.postMessage).toHaveBeenLastCalledWith({ cancel: 2 });
      const skipped = new AbortController();
      const third = executor.run({ ...job, id: 3 }, skipped.signal);
      const latest = executor.run({ ...job, id: 4 }, new AbortController().signal);
      await vi.advanceTimersByTimeAsync(10);
      skipped.abort();
      expect(worker.postMessage).toHaveBeenCalledTimes(3);
      if (ack) worker.onmessage!({ data: { id: 2 } });
      await Promise.all([
        expect(third).rejects.toMatchObject({ name: "AbortError" }),
        vi.advanceTimersByTimeAsync(120),
      ]);
      expect(worker.terminate).toHaveBeenCalledTimes(ack ? 0 : 1);
      expect(workers).toHaveLength(ack ? 1 : 2);
      const active = workers.at(-1)!;
      expect(active.postMessage).toHaveBeenLastCalledWith({ ...job, id: 4 });
      active.onmessage!({ data: { id: 4, report } });
      expect(await latest).toBe(report);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      executor.dispose();
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  },
);
