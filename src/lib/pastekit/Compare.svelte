<script lang="ts">
  import type { InputSession } from "./input-session.svelte";
  import { destinations } from "../converter/destinations";
  import Review from "./Review.svelte";
  import PasteResults from "./PasteResults.svelte";
  import { onMount, onDestroy } from "svelte";
  import type { Translate } from "@0disoft/saylo-core";
  import type { AppSchema } from "../../generated";
  import { comparePaste, type Repair } from "./compare";
  import type { PartPayload, Transfer } from "./transfer";
  import { evaluateTrial, trialFor, type Trial } from "./comparison/recheck";
  import type { CopyHistory } from "./copy-history.svelte";
  import type { Finding } from "./compare";
  import { CopyController } from "./copy-controller.svelte";
  import type { SourceBlock } from "../converter/types";

  import { correspond } from "./locations";
  import { lineRange } from "./fragments";
  import CopyDialog from "./CopyDialog.svelte";
  import { X } from "@lucide/svelte";
  let {
    session,
    t,
    preview,
    history,
    review,
    baseUrl,
    onjump,
    onclose,
    onrecopy,
  }: {
    session: Pick<InputSession, "selection">;
    t: Translate<AppSchema>;
    preview: Transfer;
    history: CopyHistory;
    review: boolean;
    baseUrl: string;
    onjump: (start: number, end: number) => void;
    onclose: () => void;
    onrecopy: () => void;
  } = $props();
  const { last, partial, limited } = $derived(history);
  let dialog: HTMLDialogElement;
  let field = $state<HTMLTextAreaElement>();
  let selection = $state<"last" | "preview" | "partial">();
  const selected = $derived(review ? "preview" : (selection ?? history.preferred));
  const basis = $derived(
    selected === "partial" && partial ? partial : selected === "last" && last ? last : preview,
  );
  let outcome = $state.raw<ReturnType<typeof evaluateTrial>>();
  function switchTo(value: typeof selection) {
    reset();
    selection = value;
    field?.focus();
  }
  const targets = $derived(
    basis === preview || basis === partial
      ? undefined
      : correspond(
          { ...basis.output, source: basis.source },
          { ...preview.output, source: preview.source },
        ),
  );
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
  function request(payload: PartPayload, whole: boolean, trial?: Trial) {
    return { origin: "comparison" as const, basis, part: whole ? undefined : payload, trial };
  }
  async function write(
    payload: PartPayload,
    whole = false,
    container?: HTMLElement,
    trial?: Trial,
  ) {
    // Keep the current basis mounted when recording adds a new comparison option.
    selection = selected;
    const status = await history.write(
      clipboard,
      payload,
      container ?? dialog,
      request(payload, whole, trial),
    );
    if (status === "denied" && !container) manual = { payload, whole, trial };
    if (status === "copied") {
      if (!whole) outcome = undefined;
      if (trial?.method === "batch" && history.partial) {
        selection = "partial";
        result = undefined;
        field?.focus();
      }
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
  {@const target = basis === preview ? block : targets?.get(block.id)}
  {#if target}
    <button
      class="fix"
      disabled={busy}
      onclick={() => {
        dialog.close();
        onjump(...lineRange(preview.source, target.startLine, target.endLine));
      }}
    >
      {t(basis === preview ? "compare:jump" : "compare:jumpCurrent")}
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
              {t(partial.trial?.method === "batch" ? (partial.manual ? "compare:batchManual" : "compare:batch") : partial.manual ? "compare:partialManual" : "compare:partial")}
            </option>{/if}
        </select>
      {:else}<strong>{t("app:preview")}</strong>{/if}
    </label>
    <small>
      {basis.output.preset?.name ?? t(destinations[basis.output.profile].label)} · {t(
        basis.kind === "table" ? "app:copyTable" : (`app:${basis.kind}` as const),
      )}
    </small>
  </div>
  {#if limited}<p class="changed">{t("compare:tooBig")}</p>{/if}
  {#if !review && partial}
    {#if basis !== partial}
      <button class="fix" disabled={busy} onclick={() => switchTo("partial")}>
        {t(partial.trial?.method === "batch" ? "compare:batchHelp" : "compare:verifyPart")}
      </button>
    {:else if partial.trial}
      <p>{partial.trial.method === "batch" ? t("compare:batchHelp") : t(`compare:${partial.trial.method}` as const) + " · " + t("compare:trialHelp")}</p>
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
      {#if "batch" in outcome}
        <strong>{t("compare:fullResult")}</strong>
        <div>{t("compare:counts", {resolved: outcome.counts.resolved, remaining: outcome.counts.remaining, added: outcome.counts.added})} · {t("compare:batchUnknown", {count: outcome.counts.unknown})}</div>
        {#each outcome.items as item}
          <div>{t("compare:lineRef",{count:item.line})} · {t(`compare:batch_${item.method}` as const)} · {t(`compare:state_${item.state}` as const)}</div>
        {/each}
      {:else if outcome.unknown}{t("compare:unchecked")}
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
    {#if !review}{#key result}<PasteResults
          {t}
          {basis}
          {busy}
          {location}
          {repair}
          {result}
          {failed}
          onbatch={(payload,trial) => write(payload,false,undefined,trial)}
          {write}
        />
      {/key}{/if}
    {#if basis !== partial && (review || result)}<Review
        {session}
        showRisks={review}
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
      onmanual={() => {
        selection = selected;
        history.record(request(attempt.payload, attempt.whole, attempt.trial), true);
        if (!attempt.whole) outcome = undefined;
      }}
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
