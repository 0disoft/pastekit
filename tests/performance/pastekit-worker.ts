import { chromium } from "@playwright/test";

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ locale: "en-US", serviceWorkers: "block" });
  await page.addInitScript(() => {
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        performance.mark("spawn");
        this.addEventListener("message", ({ data }) => {
          if (!data.report) return;
          performance.measure("turnaround", "dispatch");
          performance.mark("reply", {
            detail: new TextEncoder().encode(JSON.stringify(data)).length,
          });
        });
      }
      override postMessage(message: unknown) {
        if (typeof message === "object" && message && "id" in message) performance.mark("dispatch");
        super.postMessage(message);
      }
    };
  });
  await page.goto(process.argv[2] ?? "http://127.0.0.1:4173/");
  await page.locator("main.ready textarea").first().waitFor();
  console.log(
    await page.evaluate(async () => {
      const input = document.querySelector<HTMLTextAreaElement>("main textarea")!;
      const source = Array.from({ length: 1000 }, (_, i) =>
        i % 10
          ? "문단 **" + i + "** [링크](https://example.org)"
          : "~~~js\nconst x = " + i + ";\nconsole.log(x);\n~~~",
      ).join("\n\n");
      const write = (n: number) => {
        input.value = source + "\n\nEND-" + n;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      };
      const wait = (n: number) =>
        new Promise<void>((resolve, reject) => {
          const observer = new MutationObserver(() => {
            if (
              !document
                .querySelector("article")
                ?.textContent?.trimEnd()
                .endsWith("END-" + n)
            )
              return;
            observer.disconnect();
            clearTimeout(timeout);
            resolve();
          });
          const timeout = setTimeout(() => reject(Error("preview timeout")), 10000);
          observer.observe(document.querySelector("article")!, {
            childList: true,
            subtree: true,
            characterData: true,
          });
          write(n);
        });
      for (let i = 0; i < 6; i++) await wait(i);
      const times = performance.getEntriesByName("turnaround").map((e) => e.duration);
      const bytes = (performance.getEntriesByName("reply")[5] as PerformanceMark).detail;
      for (let i = 6; i < 12; i++) {
        performance.clearMarks("dispatch");
        write(i);
        const start = performance.now();
        while (!performance.getEntriesByName("dispatch").length) {
          if (performance.now() - start > 10000) throw Error("worker did not receive edit");
          await new Promise((r) => setTimeout(r, 1));
        }
      }
      await wait(12);
      return {
        firstWorkerMs: times[0],
        warmWorkerMs: times.slice(1).sort((a, b) => a - b)[2],
        replyJsonBytes: bytes,
        workers: performance.getEntriesByName("spawn").length,
      };
    }),
  );
} finally {
  await browser.close();
}
