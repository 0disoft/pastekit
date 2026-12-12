<script lang="ts">
  import { onMount, untrack } from "svelte";
  import type { Translate } from "@0disoft/saylo-core";
  import type { AppSchema } from "../../generated";
  import { askWorker, type OfflineState } from "../offline-app";
  import type { CodeStatus, CodeRequest } from "../offline-code";
  import { supportedLanguages, isSupportedLanguage, shikiLanguageFor } from "../highlighter/catalog";

  let { status, language, theme, t, onclose }: {
    status: OfflineState;
    language: string;
    theme?: string;
    t: Translate<AppSchema>;
    onclose: () => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let selected = $state(untrack(() => isSupportedLanguage(language) ? language : "javascript"));
  let style = $state(untrack(() => theme === "github-dark" ? theme : "github-light"));
  let entries = $state.raw<CodeStatus>([]);
  let busy = $state(true);
  let failed = $state(false);
  const key = $derived(shikiLanguageFor(selected) + "/" + style);
  const current = $derived(entries.find(entry => entry.key === key));
  const saved = $derived(entries.filter(entry => entry.saved));
  let revision = 0;
  const themeName = (id:string) => id === "github-dark" ? "GitHub Dark" : "GitHub Light";
  const name = (id:string) => supportedLanguages.filter(lang => shikiLanguageFor(lang.id) === id).map(lang => lang.label).join(" / ") || id;
  const size = (bytes:number) => Math.ceil(bytes / 1024) + " KiB";

  onMount(() => dialog.showModal());
  async function request(action:CodeRequest["action"], key?:string) {
    if (!status.worker) return;
    const id = ++revision;
    busy = true;
    failed = false;
    const result = await askWorker<CodeStatus>(status.worker, {type:"pastekit-code",action,key} satisfies CodeRequest, 30000);
    if (id !== revision) return;
    busy = false;
    if (Array.isArray(result)) entries = result;
    else failed = true;
  }
  $effect(() => {
    void request("list");
  });
</script>

<dialog bind:this={dialog} aria-labelledby="packs-title" {onclose}>
  <header>
    <h2 id="packs-title">{t("app:packs")}</h2>
    <button onclick={() => dialog.close()}>{t("app:close")}</button>
  </header>
  {#if status.ready !== undefined}<p>{status.ready ? t("app:offlineReady") : t("app:cacheFailed")}</p>{/if}
  {#if status.updateReady}<p>{t("app:updateReady")}</p>{/if}
  <div class="fields">
    <label>{t("app:syntax")}
      <select bind:value={selected} disabled={busy}>
        {#each supportedLanguages as lang}<option value={lang.id}>{lang.label}</option>{/each}
      </select>
      {#if current}<small>{t(current.grammar.ready ? "settings:cached" : "settings:missing")} · {size(current.grammar.bytes)}</small>{/if}
    </label>
    <label>{t("settings:theme")}
      <select bind:value={style} disabled={busy}>
        <option value="github-light">GitHub Light</option>
        <option value="github-dark">GitHub Dark</option>
      </select>
      {#if current}<small>{t(current.style.ready ? "settings:cached" : "settings:missing")} · {size(current.style.bytes)}</small>{/if}
    </label>
  </div>
  {#if current}
    <p>{t("settings:estimate",{size:size(current.download)})}</p>
    {#if !current.saved || !current.pinned}
      <button class="prepare" disabled={busy || (status.offline && !current.ready)} onclick={() => request("save", key)}>
        {t(current.saved ? "settings:restorePack" : "settings:savePack")}
      </button>
      {#if status.offline && !current.ready}<p>{t("settings:connect")}</p>{/if}
    {/if}
  {/if}
  {#if busy}<p role="status">{t("settings:checking")}</p>{/if}
  {#if failed || (!busy && !current)}<p role="alert">{t("settings:packFailed")}</p>{/if}
  {#if saved.length}
    <h3>{t("settings:stored")}</h3>
    {#each saved as item (item.key)}
      <div class="row">
        <div>{name(item.language)} · {themeName(item.theme)}
          <small>{t(item.pinned ? "settings:cached" : "settings:missing")}</small>
        </div>
        {#if !item.pinned && item.key !== key}
          <button disabled={busy || (status.offline && !item.ready)} onclick={() => request("save",item.key)}>{t("settings:restorePack")}</button>
        {/if}
        <button disabled={busy} onclick={() => request("remove",item.key)}>{t("settings:removePack")}</button>
      </div>
    {/each}
  {/if}
  <p>{t("settings:packHelp")}</p>
  <button disabled={busy} onclick={() => request("list")}>{t("settings:refreshPacks")}</button>
</dialog>

<style>
  dialog { box-sizing:border-box; width:min(480px,94vw); max-height:85dvh; padding:22px; border:0; border-radius:16px; color:#202439; }
  dialog::backdrop {background:#15163366}
  header,.row { display:flex; align-items:center; gap:10px; justify-content:space-between; }
  h2 {font-size:19px;margin:0;}
  h3 {font-size:16px;margin:20px 0 8px;}
  .row {border-top:1px solid #e3e5ef; padding:10px 0; flex-wrap:wrap; font-size:14px;}
  .row div {flex:1; min-width:140px;}
  p,small {color:#525b75;font-size:13px;line-height:1.55;}
  small {display:block;}
  .fields {display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;}
  label {font-size:14px;font-weight:600;}
  select,button {padding:10px;border-radius:8px;font:inherit;}
  select {display:block;width:100%;margin:6px 0;background:white;border:1px solid #ced1de;color:inherit;}
  button {border:0;cursor:pointer;font-size:14px;font-weight:600;color:#4936c7;background:#edeaff;}
  .prepare {background:#5544dc;color:white;width:100%;}
  button:disabled {opacity:.55;cursor:default;}
  [role="alert"] {color:#a03516;}
</style>
