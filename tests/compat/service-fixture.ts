import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { availableOutput, convert } from "../../src/lib/converter";
import { services } from "../../src/lib/converter/destinations";
import { serviceEnvironments } from "../../src/lib/pastekit/quality";
import {
  features,
  type Environment,
  type ServiceTrial,
} from "../../src/lib/pastekit/service-results";

const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const profiles = ["universal", "target", "portable"] as const;

function unchecked(): ServiceTrial["outputs"]["target"]["pasted"] {
  return {
    heading: "unverified",
    list: "unverified",
    table: "unverified",
    link: "unverified",
    code: "unverified",
    indent: "unverified",
    color: "unverified",
  };
}

export async function serviceFixture() {
  const source = await readFile(new URL("./destinations.md", import.meta.url), "utf8");
  const previews = new Map<string, string>();
  async function sample(profile: "universal" | "portable" | (typeof services)[number]) {
    const output = availableOutput(await convert(source, "markdown", "", profile));
    assert(output && output.diagnostics.length === 0, "Incomplete service sample: " + profile);
    const { html, text } = output;
    assert(html.includes("return") && text.includes("  return 42;"));
    assert.equal(
      output.rendering?.coloredCode,
      profile === "portable" || profile === "word" ? 0 : 1,
    );
    previews.set(profile, html);
    return { hash: hash(JSON.stringify([html, text])), pasted: unchecked(), recopied: unchecked() };
  }
  const universal = await sample("universal");
  const portable = await sample("portable");
  const templates = new Map<Environment, ServiceTrial>();
  for (const service of services) {
    const target = await sample(service);
    for (const environment of serviceEnvironments[service]) {
      templates.set(environment, {
        environment,
        date: "",
        os: "",
        browser: "",
        version: "",
        pasteOption: "",
        sourceHash: hash(source),
        outputs: structuredClone({ universal, target, portable }),
      });
    }
  }
  return { source, previews, templates };
}

// Require an exact match to the synthetic document and the current clipboard payloads.
export function verifyTrial(trial: ServiceTrial, template: ServiceTrial) {
  assert.deepEqual(Object.keys(trial).sort(), Object.keys(template).sort());
  assert.equal(trial.environment, template.environment, "Mismatched service environment");
  assert.equal(trial.sourceHash, template.sourceHash);
  for (const field of ["os", "browser", "version", "pasteOption", "date"] as const) {
    const value = trial[field];
    assert(
      typeof value === "string" && value.trim() && value.length <= 100,
      "Missing or invalid " + field,
    );
  }
  assert(/^\d{4}-\d{2}-\d{2}$/.test(trial.date));
  assert.equal(new Date(trial.date).toISOString().slice(0, 10), trial.date);
  assert(trial.date <= new Date().toISOString().slice(0, 10), "Future measurement");
  assert.deepEqual(Object.keys(trial.outputs).sort(), [...profiles].sort());
  for (const profile of profiles) {
    const result = trial.outputs[profile];
    assert.deepEqual(Object.keys(result).sort(), ["hash", "pasted", "recopied"]);
    assert.equal(result.hash, template.outputs[profile].hash, "Stale output: " + profile);
    for (const stage of [result.pasted, result.recopied]) {
      assert.deepEqual(Object.keys(stage).sort(), [...features].sort());
      for (const key of features)
        assert(["kept", "changed", "lost", "unverified"].includes(stage[key]));
      if (profile === "portable" || (profile === "target" && trial.environment.startsWith("word")))
        assert.equal(stage.color, "unverified", "Monochrome output has no syntax colors to test");
    }
  }
  assert(
    features.some((key) => trial.outputs.target.pasted[key] !== "unverified"),
    "Missing direct observations",
  );
}
