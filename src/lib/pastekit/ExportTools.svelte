<script lang="ts">
  import { Download, Table2 } from "@lucide/svelte";
  import type { Translate } from "@0disoft/saylo-core";
  import type { AppSchema } from "../../generated";
  import type { ConversionResult } from "../converter/types";
  import { saveResult } from "./save";

  let { t, output, busy, copyTable, selection = $bindable() }: {
    t: Translate<AppSchema>;
    output: ConversionResult;
    busy: boolean;
    selection: number;
    copyTable: (value: string) => void;
  } = $props();
  const index = $derived(selection < output.tables.length ? selection : 0);
  let failed = $state(false);
  function download(kind: "html" | "text") {
    if (busy) return;
    try {
      saveResult(output, kind);
      failed = false;
    } catch {
      failed = true;
    }
  }
</script>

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
{#if failed}<small role="alert">{t("app:downloadError")}</small>{/if}

<style>
  .exports,
  button {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .exports {
    flex-wrap: wrap;
    color: #525b75;
    font: 500 13px system-ui;
    margin: 0 0 10px;
    justify-content: flex-end;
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
  @media (max-width: 850px) {
    .exports {
      justify-content: flex-start;
    }
    button {
      padding: 7px 4px;
    }
  }
</style>
