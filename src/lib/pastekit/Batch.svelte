<script lang="ts">
  import type { Translate } from "@0disoft/saylo-core";
  import type { AppSchema } from "../../generated";
  import type { ConversionResult } from "../converter/types";
  import type { PartPayload } from "./transfer";
  import type { Trial } from "./comparison/recheck";
  import type { comparePaste } from "./compare";
  import { choices, conflict, prepareBatch, type Choice } from "./comparison/batch";

  let { t, output, result, busy, onbatch }: {
    t: Translate<AppSchema>;
    output: ConversionResult;
    result: ReturnType<typeof comparePaste>;
    busy: boolean;
    onbatch: (payload: PartPayload, trial:Trial) => Promise<boolean>;
  } = $props();
  const options = $derived(choices(result));
  let selected = $state.raw<Choice[]>([]);
  let preview = $state.raw<ReturnType<typeof prepareBatch>>();
  let failed = $state(false);
  let limit = $state(25);
  const blocked = $derived(conflict(selected));
  function toggle(choice:Choice, checked:boolean) {
    selected = checked ? [...selected,choice] : selected.filter(c => c !== choice);
    preview = undefined;
    failed = false;
  }
  function prepare() {
    try {
      preview = prepareBatch(output,selected);
    } catch {
      preview = undefined;
    }
    failed = !preview;
  }
</script>

{#if options.length}
  <details>
    <summary>{t("compare:batch")}</summary>
    <p>{t("compare:batchHint")}</p>
    {#each options.slice(0,limit) as choice (choice)}
      <label>
        <input type="checkbox" disabled={busy} checked={selected.includes(choice)}
          onchange={(e) => toggle(choice,e.currentTarget.checked)} />
        {t("compare:lineRef",{count:choice.finding.block!.startLine})} · {t(`compare:batch_${choice.method}` as const)}
      </label>
    {/each}
    {#if options.length > limit}<button onclick={() => limit += 25}>{t("compare:more")}</button>{/if}
    {#if blocked}<p role="alert">{t("compare:batchConflict")}</p>{/if}
    <button disabled={busy || blocked || !selected.length} onclick={prepare}>
      {t("compare:batchPreview",{count:selected.length})}
    </button>
    {#if failed}<p role="alert">{t("app:compareError")}</p>{/if}
    {#if preview}
      {@const ready = preview}
      <ul>
        {#each ready.targets as item}
          <li>{t("compare:lineRef",{count:item.line})} · {t(`compare:batch_${item.method}` as const)}</li>
        {/each}
      </ul>
      <div class="preview" inert>{@html ready.payload.html}</div>
      <button class="copy" disabled={busy} onclick={() => onbatch(ready.payload,ready.trial)}>
        {t("compare:batchCopy")}
      </button>
    {/if}
  </details>
{/if}

<style>
  details { margin: 12px 0; border: 1px solid #dfe2ec; border-radius: 10px; padding: 12px; }
  summary { font-weight: 650; cursor: pointer; }
  label { display: flex; gap: 6px; align-items: center; padding: 6px 0; }
  input { accent-color: #5544dc; }
  button { margin-top: 8px; padding: 10px; border: 0; border-radius: 8px; background: #eeebff; color: #3930a8; font-weight: 600; cursor: pointer; }
  button:disabled { opacity: .5; cursor: default; }
  .copy { width: 100%; background: #5544dc; color: white; }
  .preview { max-height: 36vh; overflow: auto; padding: 10px; border: 1px solid #dfe2ec; border-radius: 8px; }
  p[role="alert"] { color: #a03516; }
</style>
