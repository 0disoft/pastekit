<script lang="ts">
  import { onMount } from "svelte";
  import type { Translate } from "@0disoft/saylo-core";
  import type { AppSchema } from "../../generated";

  import { saveResult, saveSource } from "./save";
  import { X, Download, ClipboardCopy } from "@lucide/svelte";

  let {
    t,
    result,
    sourceMode,
    kind,
    blocked,
    onclose,
    onmanual,
    oncopy,
  }: {
    t: Translate<AppSchema>;
    result: { html: string; text: string };
    sourceMode?: "markdown" | "code";
    kind: "html" | "rich" | "text";
    blocked: boolean;
    onclose: () => void;
    onmanual: () => void;
    oncopy: (container: HTMLElement) => Promise<boolean>;
  } = $props();
  let dialog: HTMLDialogElement;
  let field = $state<HTMLTextAreaElement>();
  let preview = $state<HTMLDivElement>();
  let savingFailed = $state(false);
  let busy = $state(false);
  let attempts = $state(0);
  onMount(() => {
    dialog.showModal();
    // A user selection is not proof of a successful write. Only record a
    // manual attempt when the entire displayed result was selected.
    function manual(event: ClipboardEvent) {
      if (!event.isTrusted || busy) return;
      if (field && field.selectionStart === 0 && field.selectionEnd === field.value.length)
        onmanual();
      if (preview) {
        const selection = window.getSelection();
        if (!selection?.rangeCount || selection.isCollapsed) return;
        const range = selection.getRangeAt(0);
        if (
          range.startContainer === preview &&
          range.endContainer === preview &&
          range.startOffset === 0 &&
          range.endOffset === preview.childNodes.length
        )
          onmanual();
      }
    }
    const node = dialog;
    node.addEventListener("copy", manual);
    return () => node.removeEventListener("copy", manual);
  });
  function selectAll() {
    if (kind !== "rich") {
      field?.focus();
      field?.select();
      return;
    }
    if (!preview) return;
    preview.focus();
    const range = document.createRange();
    range.selectNodeContents(preview);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }
  async function retry() {
    busy = true;
    if (await oncopy(dialog)) dialog.close();
    else attempts++;
    busy = false;
  }
  function save() {
    try {
      if (sourceMode) saveSource(result.text, sourceMode === "markdown");
      else saveResult(result, kind === "text" ? "text" : "html");
      savingFailed = false;
    } catch {
      savingFailed = true;
    }
  }
</script>

<dialog bind:this={dialog} aria-labelledby="copy-title" {onclose}>
  <header>
    <h2 id="copy-title">{kind === "html" ? t("app:inspect") : t("recovery:manual")}</h2>
    <button aria-label={t("app:close")} onclick={() => dialog.close()}><X size={18} /></button>
  </header>
  {#if blocked || attempts}
    {#key attempts}<p role="alert">{t("app:error")}</p>{/key}
  {/if}
  <p>{t("recovery:instruction")}</p>
  {#if kind === "rich"}
    <div
      class="result"
      role="region"
      tabindex="-1"
      aria-label={t("app:preview")}
      bind:this={preview}
    >
      {@html result.html}
    </div>
  {:else}
    <textarea
      readonly
      spellcheck="false"
      aria-label={kind === "html" ? t("app:inspect") : t("app:plain")}
      bind:this={field}
      value={result[kind]}></textarea>
  {/if}
  {#if savingFailed}<p role="alert">{t("app:downloadError")}</p>{/if}
  <footer>
    <button onclick={selectAll}>{t("recovery:select")}</button>
    <button onclick={save}>
      <Download size={16} />{t(
        sourceMode ? "app:sourceSave" : kind === "text" ? "app:saveText" : "app:download",
      )}
    </button>
    <button class="primary" disabled={busy} onclick={retry}>
      <ClipboardCopy size={16} />{blocked || attempts ? t("recovery:retry") : t("app:html")}
    </button>
  </footer>
</dialog>

<style>
  dialog {
    box-sizing: border-box;
    width: min(720px, 94vw);
    padding: 22px;
    border: 1px solid #dfe2ec;
    border-radius: 16px;
    color: #202439;
    box-shadow: 0 20px 80px #12162a30;
  }
  dialog::backdrop {
    background: #15193260;
  }
  header,
  footer,
  button {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  header {
    justify-content: space-between;
  }
  h2 {
    font-size: 19px;
    margin: 0;
  }
  p {
    font-size: 14px;
    line-height: 1.6;
    color: #525b75;
  }
  p[role="alert"] {
    color: #a03516;
  }
  textarea,
  .result {
    display: block;
    width: 100%;
    box-sizing: border-box;
    overflow: auto;
    height: min(40dvh, 360px);
    border: 1px solid #d6daea;
    border-radius: 10px;
    padding: 14px;
    overflow-wrap: anywhere;
  }
  textarea {
    resize: none;
    font: 14px/1.6 monospace;
  }
  footer {
    margin-top: 16px;
    justify-content: flex-end;
    flex-wrap: wrap;
  }
  button {
    cursor: pointer;
    font: 600 14px system-ui;
    padding: 10px 12px;
    border-radius: 8px;
    color: inherit;
    background: white;
    border: 1px solid #dfe2ec;
  }
  button:hover {
    background: #eceaff;
  }
  .primary {
    background: #5544dc;
    color: white;
  }
  .primary:hover {
    background: #4233bf;
  }
  @media (max-width: 530px) {
    dialog {
      padding: 14px;
    }
    footer {
      gap: 4px;
    }
    button {
      font-size: 13px;
      padding: 9px 7px;
    }
    footer :global(svg) {
      display: none;
    }
  }
</style>
