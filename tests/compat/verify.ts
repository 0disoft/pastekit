import { policies } from "../../src/lib/converter/profiles";
import { baseProfiles, services } from "../../src/lib/converter/destinations";
import { cases, inspect, payload, type Case } from "./cases";
import { chromium, type BrowserContext } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { deepStrictEqual } from "node:assert";
import { convert, availableOutput } from "../../src/lib/converter/index";

const root = resolve("tests/compat");
const sample = await readFile(resolve(root, "sample.md"), "utf8");
const fixtures = resolve(root, "results.json");
const editors = [
  {
    name: "pell",
    scripts: ["pell/dist/pell.js"],
    init: 'pell.init({element:document.getElementById("host"),onChange:()=>{}})',
    selector: ".pell-content",
  },
  {
    name: "medium",
    scripts: ["medium-editor/dist/js/medium-editor.js"],
    init: 'new MediumEditor("#host",{toolbar:false})',
    selector: "#host[contenteditable]",
  },
  {
    name: "quill",
    scripts: ["quill/dist/quill.js"],
    init: 'new Quill("#host",{modules:{toolbar:false}})',
    selector: ".ql-editor",
  },
  {
    name: "tinymce",
    scripts: [
      "tinymce/tinymce.min.js",
      "tinymce/themes/silver/theme.min.js",
      "tinymce/icons/default/icons.min.js",
      "tinymce/models/dom/model.min.js",
    ],
    init: 'tinymce.init({selector:"#host",license_key:"gpl",inline:true,skin:false,content_css:false,toolbar:false,menubar:false,promotion:false})',
    selector: "#host[contenteditable=true]",
  },
  {
    name: "trix",
    scripts: ["trix/dist/trix.umd.min.js"],
    init: 'document.body.append(document.createElement("trix-editor"))',
    selector: "trix-editor[contenteditable]",
  },
];
async function paste(
  context: BrowserContext,
  editor: (typeof editors)[number],
  { html, text }: { html: string; text: string },
  marker?: string,
) {
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  await page.goto("http://localhost/");
  for (const path of editor.scripts)
    await page.addScriptTag({ path: resolve(root, "node_modules", path) });
  await page.addScriptTag({ content: editor.init });
  const target = page.locator(editor.selector);
  await target.waitFor({ state: "attached" });
  await target.focus();
  await page.evaluate(
    ({ html, text }) =>
      navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([text], { type: "text/plain" }),
        }),
      ]),
    { html, text },
  );
  await page.keyboard.press("Control+v");
  await page.waitForFunction(
    ({ selector, marker }) => {
      const body = document.querySelector(selector)?.textContent;
      return marker ? body?.includes(marker) : !!body?.trim();
    },
    { selector: editor.selector, marker },
  );
  return { page, target };
}
const browser = await chromium.launch();
const results: Record<string, unknown> = {};
try {
  const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  // Everything, including the receiving editor, runs in an isolated headless browser.
  await context.route("**/*", (route) =>
    route.request().url() === "http://localhost/"
      ? route.fulfill({
          contentType: "text/html",
          body: '<!doctype html><meta charset="UTF-8"><div id="host"></div>',
        })
      : route.abort(),
  );
  // Use the same document for the offline fixtures and manual service checks.
  const trial = await readFile(resolve(root, "destinations.md"), "utf8");
  const observed: Record<string, unknown> = {};
  for (const profile of ["universal", ...services, "portable"] as const) {
    const output = availableOutput(await convert(trial, "markdown", "", profile));
    if (!output) throw Error("Destination trial blocked");
    for (const editor of editors) {
      const { page, target } = await paste(context, editor, output, "Regards");
      observed[profile + "." + editor.name] = await target.evaluate((el) => {
        const body = (el.textContent ?? "").replaceAll("\u00a0", " ");
        const has = (selector: string, text: string) =>
          Array.from(el.querySelectorAll(selector)).some((node) =>
            node.textContent?.includes(text),
          );
        return {
          content: [
            "PasteKit",
            "Summary",
            "Hello",
            "Manual",
            "Review",
            "Nested",
            "Release",
            "Recommendation",
            "한글",
            "👩‍💻",
            "return 42;",
            "Regards",
          ].every((item) => body.includes(item)),
          heading: has("h2", "Summary") ? "heading" : has("strong,b", "Summary") ? "bold" : "other",
          link: has('a[href="https://example.org/docs"]', "Manual")
            ? "anchor"
            : body.includes("https://example.org/docs")
              ? "url"
              : "lost",
          list: has("li li", "Nested") ? "nested" : body.includes("- Nested") ? "marker" : "other",
          quote: has("blockquote", "Recommendation")
            ? "quote"
            : body.includes("> Recommendation")
              ? "marker"
              : "other",
          table: has("td", "한글") ? "cells" : /한글\s*\|\s*42/.test(body) ? "separators" : "other",
          code: has("pre,.ql-code-block", "return 42;"),
          indent: body.includes("  return 42;"),
        };
      });
      await page.close();
    }
  }
  const trialsPath = resolve(root, "destinations.json");
  if (process.argv.includes("--record"))
    await writeFile(trialsPath, JSON.stringify(observed, null, 2) + "\n");
  else deepStrictEqual(observed, JSON.parse(await readFile(trialsPath, "utf8")));
  for (const profile of baseProfiles) {
    const output = availableOutput(await convert(sample, "markdown", "", profile));
    if (!output) throw new Error("Compatibility sample blocked");
    const { html, text } = output;
    for (const editor of editors) {
      const { page, target } = await paste(context, editor, { html, text }, "return 42;");
      const snapshot = await target.evaluate((element) => {
        const has = (selector: string, text: string) =>
          Array.from(element.querySelectorAll(selector)).some((el) =>
            el.textContent?.includes(text),
          );
        const body = element.textContent ?? "";
        const code = Array.from(element.querySelectorAll("pre,.ql-code-block")).find((el) =>
          el.textContent?.includes("return 42;"),
        );
        const cells = Array.from(element.querySelectorAll("tr")).find((row) =>
          row.textContent?.includes("Alpha"),
        )?.cells;

        return {
          heading: has("h1", "PasteKit 호환성"),
          bold: has("b,strong", "강조"),
          link: has('a[href="https://example.org/docs"]', "문서"),
          orderedList: has("ol li", "first") && has("ol li", "second"),
          table:
            cells?.length === 2 &&
            cells[0].textContent?.trim() === "Alpha" &&
            cells[1].textContent?.trim() === "Beta",
          cellBorder: Boolean(
            cells?.[0].style.border || cells?.[0].closest("table")?.getAttribute("border"),
          ),
          syntaxColor: Boolean(code?.querySelector('[style*="color:"]')),
          code: has("pre,.ql-code-block", "return 42;"),
          indent: (code?.textContent ?? "").replaceAll("\u00a0", " ").includes("  return 42;"),
          content: [
            "PasteKit 호환성",
            "강조",
            "문서",
            "first",
            "second",
            "Alpha",
            "Beta",
            "function demo()",
            "return 42;",
          ].every((s) => body.includes(s)),
        };
      });
      results[editor.name + "." + profile] = snapshot;
      console.log(
        editor.name,
        profile,
        Object.entries(snapshot)
          .filter(([, ok]) => !ok)
          .map(([name]) => name),
      );
      await page.close();
    }
  }
  const matrix: Record<string, ReturnType<typeof inspect>> = {};
  for (const [name, source] of Object.entries(cases) as [Case, string][]) {
    for (const profile of [...baseProfiles, ...services]) {
      const output = availableOutput(
        await convert(source, "markdown", "", profile, { baseUrl: "https://example.org/docs/" }),
      );
      if (!output) throw Error("Blocked sample " + name);
      const data = payload(name, output);
      for (const editor of editors) {
        const { page, target } = await paste(context, editor, data);
        matrix[[name, profile, editor.name].join(".")] = await target.evaluate(inspect, {
          name,
          mono: policies[profile].capabilities.code === "mono",
          spacing: data.html.includes("<p style="),
        });
        await page.close();
      }
    }
    console.log("Checked", name);
  }
  if (
    Object.keys(matrix).length !==
    Object.keys(cases).length * editors.length * (baseProfiles.length + services.length)
  )
    throw Error("Missing compatibility cases");
  const path = resolve(root, "matrix.json");
  if (process.argv.includes("--record"))
    await writeFile(path, JSON.stringify(matrix, null, 2) + "\n");
  else deepStrictEqual(matrix, JSON.parse(await readFile(path, "utf8")));
  if (process.argv.includes("--record"))
    await writeFile(fixtures, JSON.stringify(results, null, 2) + "\n");
  else deepStrictEqual(results, JSON.parse(await readFile(fixtures, "utf8")));
} finally {
  await browser.close();
}
