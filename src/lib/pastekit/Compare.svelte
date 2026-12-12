<script lang="ts">
  import Review from "./Review.svelte";
  import PasteResults from "./PasteResults.svelte";
  import { onMount, onDestroy } from "svelte";
  import type { Translate } from "@0disoft/saylo-core";
  import type { AppSchema } from "../../generated";
  import { comparePaste, type Repair } from "./compare";
  import { partTransfer, type PartPayload, type Transfer } from "./transfer";
  import {
    carryFailures,
    evaluateTrial,
    trialFor,
    type Trial,
    type PartialCopy,
  } from "./comparison/recheck";
  import type { Finding } from "./compare";
  import { CopyController } from "./copy-controller.svelte";
  import type { SourceBlock } from "../converter/types";

  import { lineRange } from "./fragments";
  import CopyDialog from "./CopyDialog.svelte";
  import { X } from "@lucide/svelte";
  let {
    t,
    preview,
    last,
    review,
    baseUrl,
    onjump,
    onclose,
    partial,
    preferPart,
    limited,
    onrecord,
    onrecopy,
  }: {
    t: Translate<AppSchema>;
    preview: Transfer;
    last?: Transfer;
    review: boolean;
    baseUrl: string;
    onjump: (start: number, end: number) => void;
    onclose: () => void;
    partial?: PartialCopy;
    limited: boolean;
    preferPart: boolean;
    onrecord: (item: PartialCopy, part?: boolean) => void;
    onrecopy: () => void;
  } = $props();
  let dialog: HTMLDialogElement;
  let field = $state<HTMLTextAreaElement>();
  let selection = $state<"last" | "preview" | "partial">();
  const selected = $derived(
    review
      ? "preview"
      : (selection ?? (preferPart && partial ? "partial" : last ? "last" : "preview")),
  );
  const basis = $derived(
    selected === "partial" && partial ? partial : selected === "last" && last ? last : preview,
  );
  let outcome = $state.raw<ReturnType<typeof evaluateTrial>>();
  function switchTo(value: typeof selection) {
    reset();
    selection = value;
    field?.focus();
  }
  const lines = $derived(basis.source.split(/\r\n?|\n/));
  let result = $state.raw<ReturnType<typeof comparePaste>>();
  let failed = $state(false);
  const clipboard = new CopyController();
  const busy = $derived(clipboard.busy);
  onDestroy(() => clipboard.reset());
  let manual = $state.raw<{ payload: PartPayload; whole: boolean; trial?: Trial }>();
  onMount(() => {
    dialog.showModal();
    if (!review) field?.focus();
  });
  function reset() {
    outcome = undefined;
    result = undefined;
    failed = false;
    clipboard.reset();
    manual = undefined;
  }
  function paste(event: ClipboardEvent) {
    event.preventDefault();
    if (busy) return;
    reset();
    selection = selected;
    try {
      result = comparePaste(
        basis,
        event.clipboardData?.getData("text/html") ?? "",
        event.clipboardData?.getData("text/plain") ?? "",
      );
      if (partial) outcome = evaluateTrial(partial, basis, result);
    } catch {
      failed = true;
    }
  }
  function record(payload: PartPayload, whole: boolean, manualCopy: boolean, trial?: Trial) {
    // Freeze the current view while the new comparison option appears.
    selection = selected;
    if (whole) {
      if (basis === partial) {
        const attempt = partial.trial;
        onrecord(
          { ...partial, manual: manualCopy, trial: attempt && { ...attempt, checked: false } },
          true,
        );
      } else onrecord({ ...basis, manual: manualCopy });
    } else {
      const item = partTransfer(basis, payload, manualCopy);
      onrecord(carryFailures({ ...item, trial }, partial), true);
      outcome = undefined;
    }
  }
  async function write(
    payload: PartPayload,
    whole = false,
    container?: HTMLElement,
    trial?: Trial,
  ) {
    const status = await clipboard.write(payload, container ?? dialog);
    if (status === "denied" && !container) manual = { payload, whole, trial };
    if (status === "copied") {
      record(payload, whole, false, trial);
      if (whole) onrecopy();
    }
    return status === "copied";
  }
</script>

{#snippet location(block: SourceBlock)}
  <details
    ontoggle={({ currentTarget }) => {
      currentTarget.querySelector("pre")!.textContent = currentTarget.open
        ? lines.slice(block.startLine - 1, block.endLine).join("\n")
        : "";
    }}
  >
    <summary>
      {t("compare:lineRef", {
        count:
          block.endLine > block.startLine ? block.startLine + "–" + block.endLine : block.startLine,
      })} · {t("compare:showSource")}
    </summary>
    <pre></pre>
  </details>
  {#if review}
    <button
      class="fix"
      disabled={busy}
      onclick={() => {
        dialog.close();
        onjump(...lineRange(basis.source, block.startLine, block.endLine));
      }}
    >
      {t("compare:jump")}
    </button>
  {/if}
{/snippet}
{#snippet repair(item: Repair, finding?: Finding)}
  <button
    class="fix"
    disabled={busy}
    onclick={() =>
      write(item, false, undefined, trialFor(item.kind, finding ? result : undefined, finding))}
  >
    {t(`compare:${item.kind}` as const)}
  </button>
{/snippet}

<dialog bind:this={dialog} aria-labelledby="compare-head" {onclose}>
  <header>
    <h2 id="compare-head">{t(review ? "app:review" : "app:compare")}</h2>
    <button aria-label={t("app:close")} onclick={() => dialog.close()}><X size={18} /></button>
  </header>
  <div class="basis">
    <label>
      {t("compare:basis")}
      {#if !review && (last || partial)}
        <select
          disabled={busy}
          value={selected}
          onchange={(e) => switchTo(e.currentTarget.value as typeof selection)}
        >
          {#if last}<option value="last">
              {t(last.manual ? "compare:manualBasis" : "compare:lastCopy")}
            </option>{/if}
          <option value="preview">{t("app:preview")}</option>
          {#if partial}<option value="partial">
              {t(partial.manual ? "compare:partialManual" : "compare:partial")}
            </option>{/if}
        </select>
      {:else}<strong>{t("app:preview")}</strong>{/if}
    </label>
    <small>
      {t(`app:${basis.output.profile}` as const)} · {t(
        basis.kind === "table" ? "app:copyTable" : (`app:${basis.kind}` as const),
      )}
    </small>
  </div>
  {#if limited}<p class="changed">{t("compare:tooBig")}</p>{/if}
  {#if !review && partial}
    {#if basis !== partial}
      <button class="fix" disabled={busy} onclick={() => switchTo("partial")}>
        {t("compare:verifyPart")}
      </button>
    {:else if partial.trial}
      <p>{t(`compare:${partial.trial.method}` as const)} · {t("compare:trialHelp")}</p>
    {/if}
  {/if}
  {#if basis.output.sourceRevision !== preview.output.sourceRevision}<p class="changed">
      {t(basis === partial ? "compare:olderPart" : "compare:older")}
    </p>{/if}
  {#if !review}
    <p>{t("compare:compareHelp")}</p>
    <textarea
      bind:this={field}
      aria-label={t("compare:pasteHere")}
      placeholder={t("compare:pasteHere")}
      onpaste={paste}
      oninput={() => {
        if (field) field.value = "";
        reset();
      }}
      spellcheck="false"></textarea>
  {/if}
  {#if outcome}
    <div class="recheck" aria-live="polite">
      {#if outcome.unknown}{t("compare:unchecked")}
      {:else}
        <strong>{t(outcome.partial ? "compare:partResult" : "compare:fullResult")}</strong>
        <div>
          {t("compare:counts", {
            resolved: outcome.resolved,
            remaining: outcome.remaining,
            added: outcome.added,
          })}
        </div>
        {#if outcome.suggest}<p class="changed">{t("compare:alternative")}</p>{/if}
      {/if}
    </div>
  {/if}
  {#key basis}
    {#if basis !== partial}<Review
        showRisks={!result}
        {t}
        {basis}
        {busy}
        {location}
        {repair}
        {review}
        {baseUrl}
        {write}
        onedit={() => clipboard.reset()}
      />{/if}
    {#if !review}{#key result}<PasteResults
          {t}
          {basis}
          {busy}
          {location}
          {repair}
          {result}
          {failed}
          {write}
        />
      {/key}{/if}
  {/key}
  {#if clipboard.copied}<div class="success" class:review role="status">{t("app:copied")}</div>{/if}
  {#if manual}
    {@const attempt = manual}
    <CopyDialog
      {t}
      result={{ html: attempt.payload.html ?? "", text: attempt.payload.text }}
      kind={attempt.payload.html ? "rich" : "text"}
      blocked={true}
      onclose={() => (manual = undefined)}
      onmanual={() => record(attempt.payload, attempt.whole, true, attempt.trial)}
      oncopy={(container) => write(attempt.payload, attempt.whole, container, attempt.trial)}
    />
  {/if}
</dialog>

<style>
  dialog {
    box-sizing: border-box;
    width: min(520px, 94vw);
    max-height: 90dvh;
    border: 1px solid #dfe2ec;
    border-radius: 16px;
    padding: 20px;
    color: #202439;
    overflow-wrap: anywhere;
    font: 14px/1.55 system-ui;
  }
  dialog::backdrop {
    background: #15193260;
  }
  header,
  .basis,
  label {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  label,
  .basis {
    flex-wrap: wrap;
  }
  .recheck,
  .basis {
    background: #f4f4fc;
    border-radius: 9px;
    padding: 10px;
    margin-top: 12px;
  }
  h2 {
    margin: 0;
    font-size: 19px;
  }
  p,
  small {
    color: #525b75;
  }
  textarea,
  select {
    box-sizing: border-box;
    max-width: 100%;
    min-width: 0;
    padding: 8px;
    font: inherit;
    border: 1px solid #d6daea;
    border-radius: 8px;
    background: white;
    color: inherit;
  }
  textarea {
    width: 100%;
    padding: 14px;
    border: 1px dashed #8378db;
    resize: none;
    background: #f8f9fd;
  }
  .success {
    color: #137149;
  }
  .success {
    position: sticky;
    bottom: 0;
    background: #ecfaf1;
    text-align: center;
    padding: 8px;
    border-radius: 8px;
  }
  .success.review {
    position: static;
  }
  .changed {
    color: #a03516;
  }
  button {
    border: 0;
    padding: 9px;
    border-radius: 8px;
    cursor: pointer;
    background: #f6f7fb;
    font: 600 14px system-ui;
    color: inherit;
  }
  summary {
    cursor: pointer;
    color: #4936c7;
    margin: 5px 0;
  }
  pre {
    white-space: pre-wrap;
    max-height: 10em;
    overflow: auto;
    background: white;
    padding: 9px;
  }
  .fix {
    color: #4936c7;
    background: #eae7ff;
    margin: 5px 5px 0 0;
  }
  button:disabled {
    opacity: 0.55;
  }
</style>
