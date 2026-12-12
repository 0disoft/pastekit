import { expect, it } from "vitest";
import { serviceFixture, verifyTrial } from "../compat/service-fixture";
import { serviceGuidance } from "../../src/lib/pastekit/quality";
import {
  serviceResults,
  type ServiceResults,
  type ServiceTrial,
} from "../../src/lib/pastekit/service-results";
import { convertedOutput } from "../fixtures/pastekit";

const empty: ServiceResults = { gmail: [], googleDocs: [], wordWeb: [], wordDesktop: [] };

it("binds published records to each client and the exact rendered test document", async () => {
  const { templates } = await serviceFixture();
  expect([...templates.keys()]).toEqual(["gmail", "googleDocs", "wordWeb", "wordDesktop"]);
  for (const [client, template] of templates) {
    for (const trial of serviceResults[client]) verifyTrial(trial, template);
    expect(() => verifyTrial(template, template)).toThrow(/Missing or invalid os/);
  }
});

it("reports only present features, with no claims for missing evidence", async () => {
  const source = "## Title\n\n- [Docs](https://example.org/)\n\n~~~js\n  return 42;\n~~~";
  const output = await convertedOutput(source, "markdown", "", "googleDocs");
  const [entry] = serviceGuidance(output, empty);
  expect(entry.environment).toBe("googleDocs");
  expect(entry.rows.map((row) => row.feature)).toEqual([
    "heading",
    "list",
    "link",
    "code",
    "indent",
    "color",
  ]);
  expect(entry.rows.every((row) => row.status === "unverified")).toBe(true);
  expect(entry.suggestPortable).toBe(false);
  expect(serviceGuidance(await convertedOutput("hello", "markdown", "", "gmail"), empty)).toEqual(
    [],
  );
  expect(
    serviceGuidance(await convertedOutput(source, "markdown", "", "universal"), empty),
  ).toEqual([]);
  const [mono] = serviceGuidance(
    await convertedOutput("x", "code", "javascript", "gmail", { theme: "mono" }),
    empty,
  );
  expect(mono.rows).toEqual([{ feature: "code", status: "unverified" }]);
});

it("separates Word clients and copied-back losses from the actual paste", async () => {
  const { templates } = await serviceFixture();
  const template = templates.get("wordWeb")!;
  const trial: ServiceTrial = {
    ...structuredClone(template),
    date: "2025-01-01",
    os: "test OS",
    browser: "test browser",
    version: "test build",
    pasteOption: "normal",
  };
  Object.assign(trial.outputs.target.pasted, { heading: "kept", table: "changed", link: "lost" });
  trial.outputs.target.recopied.heading = "lost";
  verifyTrial(trial, template);
  const results = { ...empty, wordWeb: [trial] };
  const source = "# Title\n\nA|B\n---|---\nx|y\n\n~~~js\n  return 42;\n~~~";
  const [web, desktop] = serviceGuidance(
    await convertedOutput(source, "markdown", "", "word"),
    results,
  );
  expect(web.rows).toEqual([
    { feature: "heading", status: "kept" },
    { feature: "table", status: "changed" },
    { feature: "code", status: "unverified" },
    { feature: "indent", status: "unverified" },
  ]);
  expect(web.suggestPortable).toBe(false);
  expect(desktop.environment).toBe("wordDesktop");
  expect(desktop.rows.every((row) => row.status === "unverified")).toBe(true);
  const [link] = serviceGuidance(
    await convertedOutput("[a](https://example.org/)", "markdown", "", "word"),
    results,
  );
  expect(link.suggestPortable).toBe(true);
  expect(() => verifyTrial(trial, templates.get("wordDesktop")!)).toThrow(
    /Mismatched service environment/,
  );
  trial.outputs.target.pasted.color = "lost";
  expect(() => verifyTrial(trial, template)).toThrow(/Monochrome/);
  trial.outputs.target.pasted.color = "unverified";
  trial.outputs.target.hash = "old";
  expect(() => verifyTrial(trial, template)).toThrow(/Stale output/);
});
