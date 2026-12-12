<script lang="ts">
  import { FolderOpen, Undo2, Eraser } from "@lucide/svelte";
  import type { Translate } from "@0disoft/saylo-core";
  import type { AppSchema } from "../../generated";
  import type { ConversionResult } from "../converter/types";
  let {
    t,
    output,
    busy,
    filled,
    hasCode,
    expanded = $bindable(),
    recover = $bindable(),
    open,
    clear,
    undo,
    copyTable,
  }: {
    t: Translate<AppSchema>;
    output?: ConversionResult;
    busy: boolean;
    filled: boolean;
    hasCode: boolean;
    expanded: boolean;
    recover: boolean;
    open: (files: FileList) => void;
    clear: () => void;
    undo?: () => void;
    copyTable: (value: string) => void;
  } = $props();
  let picker: HTMLInputElement;
  let selection = $state(0);
</script>

<input
  hidden
  type="file"
  bind:this={picker}
  onchange={(e) => {
    const input = e.currentTarget;
    if (input.files?.length) open(input.files);
    input.value = "";
  }}
/>
<div class="tools">
  <button title={t("app:drop")} onclick={() => picker.click()}>
    <FolderOpen size={16} />{t("app:open")}
  </button>
  {#if filled}<button title={t("app:clear")} aria-label={t("app:clear")} onclick={clear}>
      <Eraser size={16} />
    </button>{/if}
  {#if undo}<button onclick={undo}><Undo2 size={16} />{t("app:undo")}</button>{/if}
  <label><input autocomplete="off" type="checkbox" bind:checked={recover} />{t("app:recover")}</label>
  {#if output || hasCode}
    <button
      class="toggle"
      aria-label={t("app:tools")}
      aria-expanded={expanded}
      onclick={() => (expanded = !expanded)}
    >{t("app:tools")}</button>
  {/if}
</div>
{#if expanded && output}
  {#await import("./ExportTools.svelte") then module}
    <module.default {t} {output} {busy} {copyTable} bind:selection />
  {:catch}<small role="alert">{t("app:invalid")}</small>{/await}
{/if}

<style>
  .tools,
  label,
  button {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .tools {
    flex-wrap: wrap;
    color: #525b75;
    font: 500 13px system-ui;
    margin-bottom: 8px;
  }
  .toggle {
    margin-left: auto;
    color: #4936c7;
  }
  .toggle::after {
    content: "+";
    font-size: 16px;
  }
  .toggle[aria-expanded="true"] {
    background: #edeaff;
  }
  .toggle[aria-expanded="true"]::after {
    content: "−";
  }
  button {
    font: inherit;
    color: inherit;
    border: 0;
    background: transparent;
    cursor: pointer;
    border-radius: 7px;
    padding: 8px;
  }
  button:hover:enabled {
    background: #edeaff;
    color: #4936c7;
  }
  label {
    cursor: pointer;
    min-height: 32px;
  }
  input {
    accent-color: #5544dc;
  }
  @media (max-width: 850px) {
    button {
      padding: 7px 4px;
    }
  }
</style>
