<script lang="ts">
  import { FolderOpen, Undo2, Eraser, Download, Table2 } from "@lucide/svelte";
  import type { Translate } from "@0disoft/saylo-core";
  import type { AppSchema } from "../../generated";
  import type { ConversionResult } from "../converter/types";
  import { saveResult } from "./save";
  let {
    t,
    output,
    busy,
    filled,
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
    recover: boolean;
    open: (files: FileList) => void;
    clear: () => void;
    undo?: () => void;
    copyTable: (value: string) => void;
  } = $props();
  let picker: HTMLInputElement;
  let selection = $state(0);
  const index = $derived(selection < (output?.tables.length ?? 0) ? selection : 0);
  let failed = $state(false);
  function download(kind: "html" | "text") {
    if (!output || busy) return;
    try {
      saveResult(output, kind);
      failed = false;
    } catch {
      failed = true;
    }
  }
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
  {#if output}
    <div class="exports">
      {#if output.tables.length}
        {@const tables = output.tables}
        {#if tables.length > 1}
          <select
            aria-label={t("app:copyTable")}
            disabled={busy}
            value={index}
            onchange={(event) => (selection = event.currentTarget.selectedIndex)}
          >
            {#each tables as _, i}<option value={i}>
                {t("app:table", { count: i + 1 })}
              </option>{/each}
          </select>
        {/if}
        <button disabled={busy} onclick={() => copyTable(tables[index])}>
          <Table2 size={16} />{t("app:copyTable")}
        </button>
      {/if}
      <button disabled={busy} onclick={() => download("text")}>
        <Download size={15} />{t("app:saveText")}
      </button>
      <button disabled={busy} onclick={() => download("html")}>
        <Download size={15} />{t("app:download")}
      </button>
    </div>
  {/if}
</div>
{#if failed}<small role="alert">{t("app:downloadError")}</small>{/if}

<style>
  .tools,
  .exports,
  label,
  button {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .tools,
  .exports {
    flex-wrap: wrap;
    color: #525b75;
    font: 500 13px system-ui;
  }
  .tools {
    margin-bottom: 8px;
  }
  .exports {
    margin-left: auto;
  }
  button,
  select {
    font: inherit;
    color: inherit;
    border: 0;
    background: transparent;
    cursor: pointer;
    border-radius: 7px;
    padding: 8px;
  }
  button:hover:enabled,
  select:hover:enabled {
    background: #edeaff;
    color: #4936c7;
  }
  button:disabled {
    opacity: 0.6;
    cursor: default;
  }
  label {
    cursor: pointer;
    min-height: 32px;
  }
  input {
    accent-color: #5544dc;
  }
  @media (max-width: 850px) {
    .exports {
      margin-left: 0;
    }
    button {
      padding: 7px 4px;
    }
  }
</style>
