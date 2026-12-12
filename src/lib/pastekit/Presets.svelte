<script lang="ts">
  import { onMount, onDestroy, untrack } from "svelte";
  import type { Translate } from "@0disoft/saylo-core";
  import type { AppSchema } from "../../generated";
  import {
    availableOutput,
    type CodeOptions,
    type Mode,
    type ConversionResult,
  } from "../converter/types";
  import { generalProfiles, destinations, type OutputProfile } from "../converter/destinations";
  import { parsePreset, presetFor, presetPolicy, type OutputPreset } from "../converter/preset";
  import { downloadTextFile } from "../download-file";
  import { Executor } from "./executor";
  import { outputQuality } from "./quality";
  import { readPresets, updatePresets, maxPresets } from "./presets";
  import { groupDiagnostics } from "./diagnostics";

  let {
    t,
    source,
    mode,
    language,
    profile,
    settings,
    baseUrl,
    active,
    onapply,
    onclose,
  }: {
    t: Translate<AppSchema>;
    source: string;
    mode: Mode;
    language: string;
    profile: OutputProfile;
    settings: CodeOptions;
    baseUrl: string;
    active?: OutputPreset;
    onapply: (preset: OutputPreset) => void;
    onclose: () => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let picker: HTMLInputElement;
  let draft = $state(
    untrack(() =>
      active
        ? { ...active }
        : presetFor(
            generalProfiles.find((id) => id === profile) ?? "universal",
            settings,
            t("settings:mine"),
          ),
    ),
  );
  const current = $derived(parsePreset(draft));
  let saved = $state.raw<OutputPreset[]>([]);
  let reading = $state(false);
  let notice = $state("");
  const exists = $derived(saved.some((item) => item.name === current?.name));
  const full = $derived(!exists && saved.length >= maxPresets);

  onMount(() => {
    dialog.showModal();
    try {
      saved = readPresets(localStorage);
    } catch {
      notice = t("settings:localError");
    }
  });
  function update(name: string, preset?: OutputPreset) {
    try {
      saved = updatePresets(localStorage, name, preset);
      notice = t("settings:localDone");
    } catch {
      notice = t("settings:localError");
    }
  }
  async function load(file: File) {
    reading = true;
    notice = "";
    try {
      if (file.size > 16384) throw new Error();
      const preset = parsePreset(
        JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer())),
      );
      if (!preset) throw new Error();
      draft = preset;
    } catch {
      notice = t("settings:presetError");
    } finally {
      reading = false;
    }
  }
  function download() {
    if (!current) return;
    try {
      downloadTextFile("pastekit-preset.json", JSON.stringify(current, null, 2), "application/json");
    } catch {
      notice = t("app:downloadError");
    }
  }

  const executor = new Executor();
  let revision = 0;
  // Only the label depends on the preset name. Keep it out of render invalidation.
  const rules = $derived(current && JSON.stringify({ ...current, name: "" }));
  const base = $derived(draft.base);
  const input = $derived({
    source:
      source ||
      (mode === "markdown"
        ? t("app:example") + "\n\n[PasteKit](https://example.com)\n\nA | B\n--- | ---\n123 | 42"
        : "  const n = 42;"),
    mode,
    language,
    profile: base,
    options: { ...settings, baseUrl },
  });
  let baseline = $state.raw<{ input: typeof input; output: ConversionResult }>();
  let preview = $state.raw<ConversionResult>();
  let failed = $state(false);
  onDestroy(() => executor.dispose());
  $effect(() => {
    const job = input;
    const cached = untrack(() => baseline);
    if (cached?.input !== job) baseline = undefined;
    preview = undefined;
    failed = false;
    if (!rules) return;
    const preset = untrack(() => current);
    const controller = new AbortController();
    const { signal } = controller;
    async function render(custom?: OutputPreset) {
      const report = await executor.run(
        { ...job, id: ++revision, options: { ...job.options, preset: custom } },
        signal,
      );
      signal.throwIfAborted();
      const output = availableOutput(report);
      if (!output) throw new Error();
      return output;
    }
    const timer = setTimeout(async () => {
      try {
        if (
          cached?.input !== job ||
          cached.output.diagnostics.some((d) => d.code === "highlight-failed")
        ) {
          const output = await render();
          signal.throwIfAborted();
          baseline = { input: job, output };
        }
        const result = await render(preset);
        signal.throwIfAborted();
        preview = result;
      } catch {
        if (!signal.aborted) failed = true;
      }
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  });
</script>

<dialog bind:this={dialog} aria-labelledby="preset-title" {onclose}>
  <header>
    <h2 id="preset-title">{t("app:presets")}</h2>
    <button onclick={()=>dialog.close()}>{t("app:close")}</button>
  </header>
  <p>{t("settings:privacy")}</p>
  <fieldset disabled={reading}>
    {#if saved.length}
      <strong>{t("settings:savedPresets")}</strong>
      <div class="row">
        {#each saved as item (item.name)}
          <span>
            <button onclick={()=>{ draft={...item}; notice=""; }}>{item.name}</button>
            <button aria-label={t("settings:removePack")+" "+item.name} onclick={()=>update(item.name)}>×</button>
          </span>
        {/each}
      </div>
    {/if}
    <div class="grid">
      <label>{t("settings:presetName")}<input required maxlength="60" bind:value={draft.name}/></label>
      <label>{t("settings:baseProfile")}
        <select value={draft.base} onchange={e=>{
          const base=generalProfiles.find(id=>id===e.currentTarget.value);
          if(base) draft=presetFor(base,settings,draft.name);
        }}>
          {#each generalProfiles as id}<option value={id}>{t(destinations[id].label)}</option>{/each}
        </select>
      </label>
      <label>{t("settings:codeMode")}
        <select bind:value={draft.code} onchange={e=>{if(e.currentTarget.value==="plain") draft.lineNumbers=false;}}>
          <option value="highlighted">{t("settings:syntaxColor")}</option>
          <option value="mono">{t("settings:mono")}</option>
          <option value="plain">{t("app:plain")}</option>
        </select>
      </label>
      <label>{t("settings:theme")}
        <select bind:value={draft.theme} disabled={draft.code==="plain"}>
          <option value="github-light">GitHub Light</option>
          <option value="github-dark">GitHub Dark</option>
        </select>
      </label>
      <label>{t("settings:tableMode")}
        <select bind:value={draft.tables}>
          <option value="html">HTML</option>
          <option value="plain">{t("settings:aligned")}</option>
          <option value="tsv">TSV</option>
        </select>
      </label>
      <label>{t("settings:linkMode")}
        <select bind:value={draft.links}>
          <option value="anchor">{t("settings:clickable")}</option>
          <option value="inline-url">{t("settings:appendUrl")}</option>
        </select>
      </label>
      <label>{t("settings:headingMode")}
        <select bind:value={draft.headings}>
          <option value="semantic">{t("settings:semantic")}</option>
          <option value="bold">{t("settings:bold")}</option>
        </select>
      </label>
    </div>
    <div class="row">
      <label><input type="checkbox" disabled={draft.code==="plain"} bind:checked={draft.lineNumbers}/>{t("settings:numbers")}</label>
      <label><input type="checkbox" bind:checked={draft.protectIndent}/>{t("settings:indent")}</label>
      <label><input type="checkbox" bind:checked={draft.showFilename}/>{t("settings:showFile")}</label>
    </div>
    {#if draft.code==="plain"}<p>{t("settings:plainLimit")}</p>{/if}
    {#if draft.tables!=="html" && draft.links==="anchor"}<p>{t("settings:textLinks")}</p>{/if}
    {#if draft.base==="portable" && !presetPolicy(draft).capabilities.textContainers}<p>{t("settings:customLists")}</p>{/if}
    {#if !source}<p>{t("settings:exampleUsed")}</p>{/if}
    {#if baseline && current}
      <div class="pair">
        {#each [baseline.output, preview] as result}
          {#if result}
            <section>
              <strong>{result.preset ? current.name : t(destinations[result.profile].label)}</strong>
              <article>{@html result.html}</article>
              {#each outputQuality(result).changes as change}
                <small>{t(`compare:${change.key}`, {count:change.count})}</small>
              {/each}
              {#each groupDiagnostics(result.diagnostics) as issue}
                <small>{t(issue.message,{count:issue.count})}</small>
              {/each}
            </section>
          {:else}<p role="status">{failed?t("app:invalid"):t("app:loading")}</p>{/if}
        {/each}
      </div>
      {#if preview && baseline.output.html===preview.html}<p>{t("settings:sameResult")}</p>{/if}
    {:else if current}<p role="status">{failed?t("app:invalid"):t("app:loading")}</p>{/if}
    <input hidden type="file" accept=".json,application/json" bind:this={picker} onchange={()=>{
      const file=picker.files?.[0];
      if(file) void load(file);
      picker.value="";
    }}/>
    <div class="row">
      <button onclick={()=>picker.click()}>{t("settings:importPreset")}</button>
      <button disabled={!current} onclick={download}>{t("settings:exportPreset")}</button>
      <button disabled={!current || full} onclick={()=>current && update(current.name,current)}>
        {t(exists?"settings:replacePreset":"settings:savePreset")}
      </button>
      <button class="primary" disabled={!current || !preview} onclick={()=>current && onapply(current)}>{t("settings:applyPreset")}</button>
    </div>
    <div role="status">{notice}</div>
    {#if full}<p>{t("settings:fullPresets")}</p>{/if}
  </fieldset>
</dialog>

<style>
  dialog {
    box-sizing: border-box;
    width: min(930px, 96vw);
    max-height: 92dvh;
    padding: clamp(14px, 3vw, 26px);
    border: 0;
    border-radius: 16px;
    color: #242841;
    font: 14px/1.5 system-ui;
    background: #fff;
    overflow-wrap: anywhere;
  }
  dialog::backdrop {
    background: #161a3966;
  }
  fieldset,
  h2 {
    margin: 0;
    padding: 0;
    min-width: 0;
    border: 0;
  }
  header,
  .row,
  span {
    display: flex;
    gap: 10px;
    align-items: center;
    flex-wrap: wrap;
  }
  header {
    justify-content: space-between;
  }
  .row,
  .grid,
  .pair {
    margin: 14px 0;
  }
  span {
    gap: 2px;
    max-width: 100%;
  }
  .grid,
  .pair {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(185px, 100%), 1fr));
    gap: 12px;
  }
  .pair {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  label {
    font-weight: 600;
  }
  input,
  select,
  button {
    font: inherit;
    color: inherit;
    background: white;
    border: 1px solid #d8ddeb;
    border-radius: 8px;
    padding: 8px;
    max-width: 100%;
    box-sizing: border-box;
    accent-color: #5440de;
  }
  input:not([type="checkbox"]),
  select {
    display: block;
    width: 100%;
    margin-top: 5px;
    font-weight: 400;
  }
  button {
    cursor: pointer;
    color: #4935bf;
    font-weight: 600;
  }
  button:hover:enabled {
    border-color: currentColor;
  }
  .primary {
    background: #5140d4;
    color: white;
    margin-left: auto;
    padding-inline: 18px;
  }
  :disabled {
    opacity: 0.55;
    cursor: default;
  }
  p,
  small {
    display: block;
    color: #59617a;
    margin: 6px 0;
  }
  article {
    border: 1px solid #dfe2ee;
    border-radius: 10px;
    padding: 12px;
    height: 185px;
    overflow: auto;
    margin: 6px 0;
  }
  article :global(pre) {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  @media (max-width: 620px) {
    .pair {
      grid-template-columns: 1fr;
    }
    article {
      height: 140px;
    }
  }
</style>
