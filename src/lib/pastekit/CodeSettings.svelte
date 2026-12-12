<script lang="ts">
  import type { Translate } from "@0disoft/saylo-core";
  import type { AppSchema } from "../../generated";
  import type { Mode, CodeOptions } from "../converter/types";
  let {
    t,
    mode,
    preset,
    settings = $bindable(),
  }: { t: Translate<AppSchema>; mode: Mode; preset?: CodeOptions["preset"]; settings: CodeOptions } = $props();
</script>

<div class="options" role="group" aria-label={t("app:codeStyle")}>
  {#if preset}<strong>{t("app:presets")} · {preset.name}</strong>{:else}
  <label>
    {t("settings:theme")}
    <select bind:value={settings.theme}>
      <option value="github-light">GitHub Light</option>
      <option value="github-dark">GitHub Dark</option>
      <option value="mono">{t("settings:mono")}</option>
    </select>
  </label>
  <label><input type="checkbox" bind:checked={settings.lineNumbers} />{t("settings:numbers")}</label>
  <label><input type="checkbox" bind:checked={settings.showFilename} />{t("settings:showFile")}</label>
  {/if}
  {#if mode === "code"}
    <label>
      {t("settings:filename")}<input
        maxlength="120"
        type="text"
        bind:value={settings.filename}
        placeholder="main.py"
        spellcheck="false"
      />
    </label>
    <label>
      {t("settings:highlight")}<input
        maxlength="128"
        type="text"
        bind:value={settings.highlights}
        placeholder="1, 3-5"
      />
    </label>
    <small>{t("settings:fileHint")}</small>
  {:else}
    <small>{t("settings:fenceHelp")} <code>{'```js filename="app.js" {1,3-5}'}</code></small>
  {/if}
</div>

<style>
  label,
  .options {
    display: flex;
    gap: 7px;
    align-items: center;
  }
  .options {
    margin-bottom: 12px;
    flex-wrap: wrap;
    gap: 14px 22px;
    background: white;
    border: 1px solid #dfe2ec;
    padding: 14px;
    border-radius: 12px;
  }
  label {
    font: 600 14px system-ui;
  }
  input,
  select {
    font: 400 14px system-ui;
    color: inherit;
    min-width: 0;
  }
  select,
  input[type="text"] {
    box-sizing: border-box;
    background: white;
    border: 1px solid #dfe2ec;
    border-radius: 7px;
    padding: 7px;
    width: 145px;
  }
  input[type="checkbox"] {
    accent-color: #5544dc;
    width: 16px;
    height: 16px;
    margin: 0;
  }
  small {
    width: 100%;
    font-size: 13px;
    color: #60677e;
    line-height: 1.6;
  }
  code {
    color: #4936c7;
  }
  @media (max-width: 850px) {
    .options {
      gap: 12px;
    }
    label:has(input[type="text"]),
    label:has(select) {
      width: 100%;
      justify-content: space-between;
    }
  }
</style>
