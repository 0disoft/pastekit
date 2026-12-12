<script lang="ts">
  import { recentChoices } from "./recent";
  import { onMount } from "svelte";
  import { Search, X, Check } from "@lucide/svelte";
  import type { Translate } from "@0disoft/saylo-core";
  import type { AppSchema } from "../../generated";
  import {
    languageDefinition,
    isSupportedLanguage,
    supportedLanguages,
    type LanguageId,
  } from "../highlighter/catalog";
  import { languageFromFilename, searchLanguages } from "../highlighter/language-search";

  let {
    language = $bindable(),
    filename,
    t,
  }: { language: string; filename: string; t: Translate<AppSchema> } = $props();
  let dialog: HTMLDialogElement;
  let search: HTMLInputElement;
  let query = $state("");
  let recent = $state<LanguageId[]>([]);
  const history = recentChoices("pastekit.recentLanguages", isSupportedLanguage, 4);
  const inferred = $derived(languageFromFilename(filename));
  const matches = $derived(searchLanguages(query));
  onMount(() => {
    recent = history.read();
  });
  function choose(value: string) {
    language = value;
    if (isSupportedLanguage(value)) recent = history.use(value);
    if (dialog.open) dialog.close();
  }
</script>

<div class="picker">
  <select
    aria-label={t("app:syntax")}
    value={language}
    onchange={(e) => choose(e.currentTarget.value)}
  >
    <option value="auto">
      {inferred
        ? t("settings:auto") + " · " + languageDefinition(inferred).label
        : t("settings:auto")}
    </option>
    <option value="">{t("app:plain")}</option>
    {#each supportedLanguages as lang}<option value={lang.id}>{lang.label}</option>{/each}
  </select>
  <button
    aria-label={t("settings:find")}
    title={t("settings:find")}
    onclick={() => {
      query = "";
      dialog.showModal();
      search.focus();
    }}
  >
    <Search size={17} />
  </button>
</div>
<dialog bind:this={dialog} aria-labelledby="lang-title">
  <header>
    <strong id="lang-title">{t("settings:find")}</strong><button
      aria-label={t("app:close")}
      onclick={() => dialog.close()}
    >
      <X size={18} />
    </button>
  </header>
  <input
    type="search"
    bind:this={search}
    bind:value={query}
    aria-label={t("settings:searchHint")}
    placeholder={t("settings:searchHint")}
    onkeydown={(e) => {
      if (!e.isComposing && e.key === "Enter" && matches[0]) {
        e.preventDefault();
        choose(matches[0].id);
      }
    }}
  />
  {#if recent.length && !query}
    <h3>{t("settings:recent")}</h3>
    <div class="recent">
      {#each recent as id}<button onclick={() => choose(id)}>
          {languageDefinition(id).label}
        </button>{/each}
    </div>
  {/if}
  {#if !query}<h3>{t("settings:all")}</h3>{/if}
  <div class="results">
    {#each matches as lang}
      <button aria-pressed={lang.id === language} onclick={() => choose(lang.id)}>
        {lang.label}<small>
          {languageDefinition(lang.id).aliases?.join(", ") ?? ""}
        </small>{#if lang.id === language}<Check size={16} />{/if}
      </button>
    {:else}<p>{t("settings:noMatch")}</p>{/each}
  </div>
</dialog>

<style>
  .picker,
  header,
  button,
  .recent {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .picker {
    margin-left: auto;
    min-width: 0;
    max-width: 48%;
  }
  button,
  select,
  input {
    font: 600 14px system-ui;
    color: inherit;
    cursor: pointer;
    background: none;
    border: 0;
    min-width: 0;
  }
  select {
    width: 100%;
    text-overflow: ellipsis;
  }
  button {
    padding: 8px;
    border-radius: 8px;
    flex-shrink: 0;
  }
  button:hover,
  button[aria-pressed="true"],
  .recent button {
    background: #efedff;
    color: #4936c7;
  }
  dialog {
    border: 1px solid #dfe2ec;
    border-radius: 16px;
    padding: 18px;
    color: #202439;
    width: min(400px, 82vw);
    box-shadow: 0 20px 80px #12162a30;
  }
  dialog::backdrop {
    background: #15193260;
  }
  header {
    justify-content: space-between;
    margin-bottom: 12px;
  }
  input {
    width: 100%;
    padding: 10px;
    border: 1px solid #ccd1df;
    border-radius: 8px;
    font-weight: 400;
    cursor: text;
  }
  h3 {
    font-size: 13px;
    color: #60677e;
    margin: 14px 0 6px;
  }
  .recent {
    flex-wrap: wrap;
  }
  .results {
    max-height: 38dvh;
    overflow: auto;
    margin-top: 6px;
  }
  .results button {
    width: 100%;
    padding: 10px 8px;
    text-align: left;
  }
  small {
    font-weight: 400;
    color: #60677e;
    margin-right: auto;
  }
  @media (max-width: 530px) {
    .picker {
      gap: 0;
    }
    select {
      font-size: 13px;
    }
    .picker button {
      padding: 5px;
    }
  }
</style>
