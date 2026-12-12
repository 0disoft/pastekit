// Run against a production preview, without other browser suites running.
import { chromium } from "@playwright/test";

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ locale: "en-US", serviceWorkers: "block" });
  await page.addInitScript(() => {
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        if (options?.name !== "PasteKit") return;
        this.addEventListener("message", () => {
          const start = performance.now();
          const observer = new MutationObserver(() => {
            observer.disconnect();
            performance.measure("report-to-preview", { start });
          });
          observer.observe(document.querySelector("article")!, {
            subtree: true,
            childList: true,
            characterData: true,
          });
        });
      }
      override postMessage(message: unknown) {
        super.postMessage(message);
        performance.mark("sent");
      }
    };
  });
  await page.goto(process.argv[2] ?? "http://127.0.0.1:4173/");
  const input = page.locator("main.ready textarea").first();
  const preview = page.locator("article[aria-busy=false] p").last();
  const source = Array.from({ length: 1000 }, (_, i) =>
    i % 10
      ? "문단 **" + i + "** [링크](https://example.org)"
      : "~~~js\nconst x = " + i + ";\nconsole.log(x);\n~~~",
  ).join("\n\n");
  const dispatch = async (i: number) => {
    await input.evaluate(
      (el: HTMLTextAreaElement, value) => {
        performance.clearMarks("sent");
        el.value = value;
        el.dispatchEvent(new Event("input", { bubbles: true }));
      },
      source + "\n\nEND-" + i,
    );
  };
  for (let i = 0; i < 11; i++) {
    await dispatch(i);
    await preview.filter({ hasText: new RegExp("END-" + i + "$") }).waitFor({ state: "attached" });
  }
  const dom = await page.evaluate(() =>
    performance.getEntriesByName("report-to-preview").map((m) => m.duration),
  );
  if (dom.length !== 11) throw Error("Expected 11 worker updates");
  await input.focus();
  const latency: number[] = [];
  for (let i = 11; i < 31; i++) {
    await dispatch(i);
    await page.waitForFunction(() => performance.getEntriesByName("sent").length > 0, undefined, {
      polling: 1,
    });
    const start = performance.now();
    await page.keyboard.press("x");
    latency.push(performance.now() - start);
  }
  await preview.filter({ hasText: "END-30x" }).waitFor({ state: "attached" });
  function percentile(values: number[], p: number) {
    return Number(values.toSorted((a, b) => a - b)[Math.ceil(p * values.length) - 1].toFixed(2));
  }
  console.log({
    firstDOM: dom[0],
    warmDOM: percentile(dom.slice(1), 0.5),
    keyP95: percentile(latency, 0.95),
  });
  if (process.argv.includes("--check") && percentile(latency, 0.95) > 100)
    throw Error("Key latency exceeded 100ms");
} finally {
  await browser.close();
}
