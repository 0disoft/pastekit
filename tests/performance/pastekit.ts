import { chromium } from "@playwright/test";

const target = process.argv[2] ?? "http://127.0.0.1:4173/";
const median = (values: number[]) =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
const p95 = (values: number[]) =>
  values.toSorted((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1];
const browser = await chromium.launch();
try {
  const startup: Record<string, { bytes: number; ms: number; chunks: Record<string, number> }[]> =
    {};
  const samples: {
    compareMs: number;
    firstProseMs: number;
    prose: number[];
    mixed30: number[];
    mixed300: number[];
    mixed1000: number[];
  }[] = [];
  for (let run = 0; run < 3; run++) {
    for (const [locale, lang] of Object.entries({
      "ko-KR": "ko",
      "ja-JP": "ja",
      "zh-CN": "zh-Hans",
      "es-MX": "es",
      "fr-FR": "fr",
      "hi-IN": "hi",
      "vi-VN": "vi",
      "ru-RU": "ru",
      "id-ID": "id",
      "ms-MY": "ms",
      "th-TH": "th",
      "en-US": "en",
    })) {
      const page = await browser.newPage({ locale, serviceWorkers: "block" });
      await page.goto(target, { waitUntil: "domcontentloaded" });
      await page.locator("html[lang=" + lang + "] main.ready textarea").waitFor({ timeout: 10000 });
      const boot = await page.evaluate(() => {
        const chunks: Record<string, number> = {};
        for (const resource of performance.getEntriesByType(
          "resource",
        ) as PerformanceResourceTiming[]) {
          const path = new URL(resource.name).pathname;
          if (path.endsWith(".js")) chunks[path] = (chunks[path] ?? 0) + resource.decodedBodySize;
        }
        return {
          bytes: Object.values(chunks).reduce((sum, n) => sum + n, 0),
          ms: Math.round(performance.now()),
          chunks,
        };
      });
      if (!boot.bytes) throw Error("No script timing data");
      (startup[lang] ??= []).push(boot);
      if (lang !== "en") {
        await page.close();
        continue;
      }
      const sample = await page.evaluate(async () => {
        const input = document.querySelector("textarea")!;
        const output = document.querySelector("article")!;
        async function measure(count: number, code: boolean) {
          const source = Array.from({ length: count }, (_, i) =>
            code && i % 10 === 0
              ? "~~~js\nconst x = " + i + ";\nconsole.log(x);\n~~~"
              : "문단 **" + i + "** [링크](https://example.org)",
          ).join("\n\n");
          const times = [];
          for (let i = 0; i < 8; i++) {
            const marker = "END-" + count + "-" + i;
            const start = performance.now();
            await new Promise<void>((resolve, reject) => {
              const observer = new MutationObserver(() => {
                if (!output.textContent?.includes(marker)) return;
                observer.disconnect();
                clearTimeout(timer);
                resolve();
              });
              const timer = setTimeout(() => {
                observer.disconnect();
                reject(new Error("Preview timed out"));
              }, 10000);
              observer.observe(output, { childList: true, subtree: true, characterData: true });
              input.value = source + "\n\n" + marker;
              input.dispatchEvent(new Event("input", { bubbles: true }));
            });
            times.push(Math.round(performance.now() - start));
          }
          return times;
        }
        return {
          prose: await measure(30, false),
          mixed30: await measure(30, true),
          mixed300: await measure(300, true),
          mixed1000: await measure(1000, true),
        };
      });
      const compareMs = await page.evaluate(async () => {
        const button = Array.from(document.querySelectorAll("button")).find(
          (b) => b.textContent?.trim() === "Check pasted result",
        );
        if (!button) throw Error("Comparison unavailable");
        const start = performance.now();
        await new Promise<void>((resolve, reject) => {
          const timeout = setTimeout(() => {
            observer.disconnect();
            reject(Error("Comparison timed out"));
          }, 10000);
          const observer = new MutationObserver(() => {
            if (!document.querySelector("dialog[open] textarea")) return;
            observer.disconnect();
            clearTimeout(timeout);
            resolve();
          });
          observer.observe(document.body, { subtree: true, childList: true, attributes: true });
          button.click();
        });
        return Math.round(performance.now() - start);
      });
      samples.push({
        ...sample,
        compareMs,
        firstProseMs: sample.prose[0],
      });
      await page.close();
    }
  }
  const warm = (name: "prose" | "mixed30" | "mixed300" | "mixed1000") =>
    median(samples.flatMap((s) => s[name].slice(1)));
  const languages = Object.fromEntries(
    Object.entries(startup).map(([lang, runs]) => {
      const typical = runs.toSorted((a, b) => a.bytes - b.bytes)[Math.floor(runs.length / 2)];
      return [
        lang,
        {
          scriptBytes: typical.bytes,
          readyMs: median(runs.map((r) => r.ms)),
          chunks: typical.chunks,
        },
      ];
    }),
  );
  const report = {
    browser: browser.version(),
    runs: samples.length,
    readyMs: Math.max(...Object.values(languages).map((s) => s.readyMs)),
    scriptBytes: Math.max(...Object.values(languages).map((s) => s.scriptBytes)),
    languages,
    firstProseMs: median(samples.map((s) => s.firstProseMs)),
    compareMs: median(samples.map((s) => s.compareMs)),
    warmP95Ms: Object.fromEntries(
      (["prose", "mixed30", "mixed300", "mixed1000"] as const).map((k) => [
        k,
        p95(samples.flatMap((s) => s[k].slice(1))),
      ]),
    ),
    firstCodeMs: median(samples.map((s) => s.mixed30[0])),
    warmMs: {
      prose30: warm("prose"),
      mixed30: warm("mixed30"),
      mixed300: warm("mixed300"),
      mixed1000: warm("mixed1000"),
    },
  };
  console.log(JSON.stringify(report, null, 2));
  if (process.argv.includes("--check")) {
    const limits = {
      scriptBytes: 265 * 1024,
      readyMs: 1000,
      firstCodeMs: 1500,
      prose30: 80,
      mixed30: 80,
      mixed1000: 120,
    };
    const measured = { ...report, ...report.warmMs };
    for (const key of Object.keys(limits) as (keyof typeof limits)[]) {
      if (measured[key] > limits[key])
        throw new Error(key + " exceeded " + limits[key] + " (measured " + measured[key] + ")");
    }
  }
} finally {
  await browser.close();
}
