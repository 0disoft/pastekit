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
