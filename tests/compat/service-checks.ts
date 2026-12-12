import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { serviceFixture, verifyTrial } from "./service-fixture";
import { serviceResults } from "../../src/lib/pastekit/service-results";

const { source, previews, templates } = await serviceFixture();
for (const [environment, template] of templates) {
  const records = serviceResults[environment];
  for (const record of records) verifyTrial(record, template);
  console.log(environment, records.length ? records.length + " reviewed trial(s)" : "unverified");
}

const args = process.argv.slice(2);
if (args.length) {
  for (const path of args) {
    const record = JSON.parse(await readFile(path, "utf8"));
    const template = templates.get(record.environment);
    assert(template, "Unknown service environment");
    verifyTrial(record, template);
    console.log(path, "matches the fixture. Review observations before publication.");
  }
} else {
  const dir = "dist/service-checks";
  await mkdir(dir, { recursive: true });
  await writeFile(dir + "/destinations.md", source);
  for (const [environment, trial] of templates)
    await writeFile(
      dir + "/" + environment + ".template.json",
      JSON.stringify(trial, null, 2) + "\n",
    );
  await writeFile(
    dir + "/reference.html",
    '<!doctype html><html lang="en"><meta charset="utf-8"><title>PasteKit service checks</title><body>' +
      "<h1>PasteKit · synthetic clipboard previews</h1><p>Open destinations.md in PasteKit. Use Copy rich text for each destination. These previews show the input to the receiving editor.</p>" +
      [...previews].map(([id, html]) => "<hr><h2>" + id + "</h2>" + html).join("") +
      "</body></html>",
  );
  console.log("Prepared synthetic test files in", dir);
}
