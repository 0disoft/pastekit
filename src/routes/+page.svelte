<script lang="ts">
  import { onMount, onDestroy } from "svelte";
  import { resolve } from "$app/paths";
  import { dev } from "$app/env";
  import {
    ClipboardCopy,
    CodeXml,
    Type,
    Languages,
    Files,
    Eye,
    FileCode2,
    Info,
    FileText,
    WandSparkles,
  } from "@lucide/svelte";
  import { createI18n } from "@0disoft/saylo-core";
  import { createSvelteStore } from "@0disoft/saylo-svelte";
  import { connectDev } from "@0disoft/saylo-vite/client";
  import {
    initialCatalogs,
    catalogSource,
    initialLocale,
    initialNamespaces,
    timeZone,
  } from "virtual:saylo/lazy";
  import type { AppSchema } from "../generated";
  import { CopyHistory } from "#lib/pastekit/copy-history.svelte.ts";
  import { InputSession } from "#lib/pastekit/input-session.svelte.ts";
  import { transfer } from "#lib/pastekit/transfer.ts";
  import { recentChoices } from "#lib/pastekit/recent.ts";
  import Tools from "#lib/pastekit/Tools.svelte";
  import { locales, preferredLocale } from "#lib/pastekit/locales.ts";
  import type { OutputProfile } from "#lib/converter/index.ts";
  import { destinations, generalProfiles, services, isOutputProfile } from "#lib/converter/destinations.ts";
  import { watchOffline, type OfflineState } from "#lib/offline-app.ts";
  import { documentBase } from "#lib/converter/links.ts";
  import { CopyController, type CopyKind } from "#lib/pastekit/copy-controller.svelte.ts";
  import { ConversionController } from "#lib/pastekit/conversion-controller.svelte.ts";
  import { groupDiagnostics } from "#lib/pastekit/diagnostics.ts";

  let editor: HTMLTextAreaElement;
  const store = createI18n<AppSchema>({
    catalogSource,
    locale: initialLocale,
    initialCatalogs,
    initialNamespaces,
    timeZone,
  });
  const i18n = createSvelteStore(store);
  const t = $derived($i18n.t);
  const copies = new CopyHistory();
  const session = new InputSession();
  const { source, mode, language, settings, baseUrl, exported, saveError } = $derived(session);
  let comparing = $state<false | "review" | "compare">(false);
  let status = $state.raw<OfflineState>({ offline: false });
  let packsOpen = $state(false);
  const key = "pastekit.locale";
  let requestLocale = 0;
  async function choose(locale: string, remember = false) {
    const id = ++requestLocale;
    try {
      await store.setLocale(locale);
    } catch {
      if (id !== requestLocale) return;
      // Keep the committed translation if the offline cache is incomplete.
      await store.setLocale(store.getSnapshot().locale).catch(() => {});
    }
    if (id !== requestLocale) return;
    const current = store.getSnapshot().locale;
    document.documentElement.lang = current;
    if (remember) {
      try {
        localStorage.setItem(key, current);
      } catch {
        /* Session only. */
      }
    }
  }
  async function loadMessages(names: ("compare" | "settings" | "recovery")[]) {
    const id = requestLocale;
    const load = () => Promise.all(names.map((name) => store.loadNamespace(name)));
    try {
      await load();
    } catch (error) {
      if (id !== requestLocale || store.getSnapshot().locale === "en") throw error;
      // Retry with the base catalogs without overwriting the saved preference.
      await choose("en");
      await load();
    }
  }
  async function feature<T>(module: Promise<T>, ...names: Parameters<typeof loadMessages>[0]) {
    const [component] = await Promise.all([module, loadMessages(names)]);
    return component;
  }
  onMount(() => {
    recentProfiles = historyProfiles.read();
    let preferred = preferredLocale(navigator.languages, navigator.language);
    try {
      const saved = localStorage.getItem(key);
      if (saved && (saved === "zh" || Object.hasOwn(locales, saved))) preferred = preferredLocale([saved]);
    } catch {
      /* Storage is optional. */
    }
    void Promise.all([choose(preferred), session.restore()]).then(() => (ready = true));
    if (dev) return connectDev(store, { catalogSource });
    return watchOffline(new URL("service-worker.js", location.href), (next) => (status = next));
  });
  onDestroy(() => {
    conversion.dispose();
    clipboard.reset();
    requestLocale++;
    store.dispose();
  });
  let dialog = $state<{ kind: CopyKind; blocked: boolean; table?: string }>();
  let editingPreset = $state(false);
  let preset = $state.raw<import("#lib/converter/preset.ts").OutputPreset>();
  const effective = $derived(preset ? {...settings, preset} : settings);
  let profile = $state<OutputProfile>("universal");
  const historyProfiles = recentChoices(
    "pastekit.recentProfiles",
    isOutputProfile,
    2,
  );
  const hint = $derived(preset?.name ?? t(destinations[profile].hint));
  let recentProfiles = $state<OutputProfile[]>([]);
  // Keep keyboard navigation stable until the native picker loses focus.
  let pendingRecent: OutputProfile[] | undefined;
  function chooseProfile(id: OutputProfile) {
    preset = undefined;
    profile = id;
    pendingRecent = historyProfiles.use(id);
  }
  const groups = $derived([
    { label: t("app:recentProfiles"), ids: recentProfiles },
    {
      label: t("app:generalProfiles"),
      ids: generalProfiles.filter((id) => !recentProfiles.includes(id)),
    },
    { label: t("app:serviceProfiles"), ids: services.filter((id) => !recentProfiles.includes(id)) },
  ]);
  const conversion = new ConversionController();
  const clipboard = new CopyController();
  const copying = $derived(clipboard.busy);
  const { output, pending, tooLarge, failed, hasRelativeLinks } = $derived(conversion);
  let expanded = $state(false);
  const notes = $derived(
    pending
      ? []
      : groupDiagnostics(output?.diagnostics ?? []),
  );
  $effect(() => {
    if (!status.updateReady || !source || exported) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  });
  let ready = $state(false);
  function openFiles(files: FileList) {
    return session.openFiles(
      files,
      () => !editingPreset && !comparing && !dialog && (!source || window.confirm(t("app:replace"))),
    );
  }
  function drag(event: DragEvent) {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    if (event.type === "drop" && ready && !editingPreset && !comparing && !dialog)
      void openFiles(event.dataTransfer.files);
  }
  $effect(() => {
    if (ready) return session.schedulePersistence();
  });
  function shortcut(event: KeyboardEvent) {
    if (
      event.isComposing ||
      event.keyCode === 229 ||
      event.repeat ||
      event.altKey ||
      event.key !== "Enter" ||
      !(event.ctrlKey || event.metaKey)
    )
      return;
    event.preventDefault();
    void copy(event.shiftKey ? "text" : "rich");
  }
  const hasCode = $derived(mode === "code" || !!output?.stats.codeBlocks);
  $effect(() => {
    comparing = false;
    dialog = undefined;
    clipboard.reset();
    if (!source) copies.clear();
    return conversion.schedule(source, mode, language, profile, effective, baseUrl);
  });

  $effect(() => {
    if (output && !pending) session.selection?.update(output, source);
  });

  async function copy(kind: CopyKind, container?: HTMLElement, table?: string) {
    if (copying || pending) return false;
    const current = output;
    const original = source;
    const item =
      current && kind !== "source" ? transfer(current, original, kind, table) : undefined;
    if (!item && !(kind === "source" && failed && original)) return false;
    const status = await copies.write(
      clipboard,
      { text: item?.text ?? original, html: item?.kind === "rich" ? item.output.html : undefined },
      container,
      item ? { origin: "editor", basis: item } : undefined,
    );
    if (status === "denied" && !container) dialog = { kind, blocked: true, table };
    return status === "copied";
  }
</script>

<svelte:head>
  <title>PasteKit · {t("app:title")}</title>
  <meta name="description" content={t("app:intro")} />
</svelte:head>

<svelte:window
  ondragover={drag}
  ondrop={drag}
  onpagehide={() => session.persist()}
/>
<main lang={$i18n.locale} class:ready inert={!ready}>
  <header>
    <strong><span><Files size={21} /></span>PasteKit</strong>
    <label>
      <Languages size={17} /><select
        aria-label={t("app:language")}
        value={$i18n.locale}
        onchange={(e) => {
          const select = e.currentTarget;
          void choose(select.value, true).then(() => (select.value = store.getSnapshot().locale));
        }}
      >
        {#each Object.entries(locales) as [value, name]}<option {value} lang={value}>{name}</option>{/each}
      </select>
    </label>
  </header>
  <h1>{t("app:title")}</h1>
  <p class="intro">{t("app:intro")}</p>
  <Tools
    {t}
    {output}
    {hasCode}
    bind:expanded
    busy={pending || copying}
    filled={!!source}
    bind:recover={session.recover}
    open={openFiles}
    clear={() => session.clear()}
    undo={session.previous ? () => session.undo() : undefined}
    copyTable={(table) => copy("text", undefined, table)}
  />
  {#if hasCode && expanded}
    {#await feature(import("#lib/pastekit/CodeSettings.svelte"), "settings") then module}
      <module.default {mode} {t} {preset} bind:settings={session.settings} />
    {:catch}<p>{t("app:invalid")}</p>{/await}
  {/if}
  {#if session.fileError}<p role="alert">{t("app:fileError")}</p>{/if}
  {#if session.storageError}<p role="alert">{t("app:storageError")}</p>{/if}
  {#if mode === "markdown" && (hasRelativeLinks || baseUrl)}
    {@const invalid = !!baseUrl.trim() && !documentBase(baseUrl)}
    <div class="base">
      <label>
        {t("app:base")}<input
          type="url"
          autocomplete="off"
          spellcheck="false"
          bind:value={session.baseUrl}
          placeholder="https://example.org/docs/"
          aria-invalid={invalid}
          aria-describedby="base-help"
        />
      </label>
      <small id="base-help" class:invalid>{t(invalid ? "app:baseError" : "app:baseHelp")}</small>
    </div>
  {/if}
  <div class="work">
    <section>
      <div class="bar">
        <div class="tabs">
          <button aria-pressed={mode === "markdown"} onclick={() => session.setMode("markdown")}>
            <FileText size={16} />Markdown
          </button>
          <button aria-pressed={mode === "code"} onclick={() => session.setMode("code")}>
            <CodeXml size={16} />{t("app:code")}
          </button>
        </div>
        {#if mode === "code"}
          {#await feature(import("#lib/pastekit/LanguageSelect.svelte"), "settings") then module}
            <module.default bind:language={session.language} filename={settings.filename ?? ""} {t} />
          {:catch}<small>{t("app:invalid")}</small>{/await}
        {:else if !source}
          <button
            class="example"
            onclick={() => session.edit(t("app:example"))}
          >
            <WandSparkles size={15} />{t("app:sample")}
          </button>
        {/if}
      </div>
      <textarea
        bind:this={editor}
        aria-label={t("app:input")}
        autocomplete="off"
        spellcheck="false"
        bind:value={() => source, (value) => session.edit(value)}
        onkeydown={shortcut}
        placeholder={t(mode === "code" ? "app:codeHint" : "app:markdownHint")}></textarea>
    </section>
    <section>
      <div class="bar">
        <Eye size={18} />{t("app:preview")}
        <select
          class="profile"
          title={hint}
          aria-label={t("app:profile")}
          value={preset ? "custom" : profile}
          onblur={() => {
            if (pendingRecent) recentProfiles = pendingRecent;
          }}
          onchange={(e) => {
            const id = e.currentTarget.value;
            if (isOutputProfile(id)) chooseProfile(id);
          }}
        >
          {#if preset}<option value="custom">{preset.name}</option>{/if}
          {#each groups as group}
            {#if group.ids.length}
              <optgroup label={group.label}>
                {#each group.ids as value}<option {value}>
                    {t(destinations[value].label)}
                  </option>{/each}
              </optgroup>
            {/if}
          {/each}
        </select>
        <button
          class="inspect"
          title={t("app:inspect")}
          aria-label={t("app:inspect")}
          disabled={!output || copying || pending}
          onclick={() => (dialog = { kind: "html", blocked: false })}
        >
          <FileCode2 size={18} />
        </button>
      </div>
      <article aria-busy={pending} aria-label={t("app:preview")}>
        {#if output}
          {#if output.fragments && output.fragments.length >= 128}
            {@const parts = output.fragments}
            {@const size = Math.ceil(parts.length / 1024)}
            <div class="long-preview" style={destinations[output.profile].body}>
              {#each { length: Math.ceil(parts.length / size) } as _, i}
                {@html output.html.slice(
                  parts[i * size].start,
                  parts[Math.min(parts.length, (i + 1) * size) - 1].end,
                )}
              {/each}
            </div>
          {:else}
            {@html output.html}
          {/if}
        {:else if failed}
          <div class="empty">
            <div>
              <p role="alert">{t(tooLarge ? "app:limitDoc" : "app:invalid")}</p>
              <div class="raw">
                <button disabled={copying || pending} onclick={() => copy("source")}>
                  {t("app:sourceCopy")}
                </button>
                <button disabled={pending} onclick={() => session.downloadSource()}>{t("app:sourceSave")}</button>
              </div>
              {#if saveError}<p role="alert">{t("app:downloadError")}</p>{/if}
            </div>
          </div>
        {:else}
          <div class="empty">
            {source ? t("app:loading") : t("app:empty")}
          </div>
        {/if}
      </article>
    </section>
  </div>
  {#if notes.length}
    <aside aria-label={t("app:changes")} aria-live="polite">
      <Info size={16} />
      <div>
        {#await loadMessages(["compare"]) then}
          {#each notes as note}<div>{t(note.message, { count: note.count })}</div>{/each}
        {:catch}{t("app:invalid")}{/await}
      </div>
    </aside>
  {/if}
  {#if editingPreset}
    {#await feature(import("#lib/pastekit/Presets.svelte"), "settings", "compare") then module}
      <module.default {t} {source} {mode} {language} {profile} {settings} {baseUrl} active={preset}
        onapply={(value) => {
          preset = value;
          profile = value.base;
          editingPreset = false;
        }}
        onclose={() => (editingPreset = false)} />
    {:catch}<p role="alert">{t("app:invalid")}</p>{/await}
  {/if}
  {#if comparing && output}
    {#await feature(import("#lib/pastekit/Compare.svelte"), "compare", "recovery") then module}
      <module.default
        {t}
        preview={transfer(output, source)}
        {baseUrl}
        review={comparing === "review"}
        history={copies}
        {session}
        onjump={(start, end) => {
          comparing = false;
          editor.focus();
          editor.setSelectionRange(start, end);
        }}
        onclose={() => (comparing = false)}
        onrecopy={() => {
          comparing = false;
          clipboard.success();
        }}
      />
    {:catch}<p role="alert">{t("app:compareError")}</p>{/await}
  {/if}
  {#if dialog && (output || dialog.kind === "source")}
    {@const kind = dialog.kind}
    {@const raw = kind === "source"}
    {@const table = dialog.table}
    {#await feature(import("#lib/pastekit/CopyDialog.svelte"), "recovery") then module}
      <module.default
        {t}
        result={{ html: output?.html ?? "", text: raw ? source : (table ?? output?.text ?? "") }}
        sourceMode={raw ? mode : undefined}
        kind={kind === "source" ? "text" : kind}
        blocked={dialog.blocked}
        onmanual={() => {
          if (output && kind !== "source")
            copies.record({ origin: "editor", basis: transfer(output, source, kind, table) }, true);
        }}
        onclose={() => (dialog = undefined)}
        oncopy={(container) => copy(kind, container, table)}
      />
    {:catch}<p role="alert">{t("app:error")}</p>{/await}
  {/if}
  <footer class:available={!!output}>
    <div role="status">
      {pending && output ? t("app:loading") : clipboard.copied ? t("app:copied") : output && profile !== "universal" ? hint : ""}
    </div>
    <div class="actions">
      <button
        title="Ctrl/⌘ + Shift + Enter"
        aria-keyshortcuts="Control+Shift+Enter Meta+Shift+Enter"
        disabled={!output || copying || pending}
        onclick={() => copy("text")}
      >
        <Type size={16} />{t("app:text")}
      </button>
      <button disabled={!output || copying || pending} onclick={() => copy("html")}>
        <CodeXml size={17} />{t("app:html")}
      </button>
      <button
        title="Ctrl/⌘ + Enter"
        aria-keyshortcuts="Control+Enter Meta+Enter"
        class="primary"
        disabled={!output || copying || pending}
        onclick={() => copy("rich")}
      >
        <ClipboardCopy size={17} />{t("app:rich")}
      </button>
    </div>
  </footer>
  <div class="secondary">
    <button aria-haspopup="dialog" disabled={copying || !ready} onclick={() => (editingPreset = true)}>{t("app:presets")}</button>
    {#if output && (notes.length || output.fragments?.length || output.rendering?.coloredCode || destinations[profile].group !== "general")}
      <button disabled={pending || copying} onclick={() => (comparing = "review")}>
        {t("app:review")}
      </button>
    {/if}
    {#if output}<button disabled={pending || copying} onclick={() => (comparing = "compare")}>
        {t("app:compare")}
      </button>{/if}
    {#if status.offline}<small aria-live="polite">{t("app:offline")}</small>
    {:else if status.ready}<small>{t("app:offlineReady")}</small>{/if}
    {#if status.unavailable}<small aria-live="polite">{t("app:cacheBlocked")}</small>
    {:else if status.ready === false}<small aria-live="polite">
        {t("app:cacheFailed")}
      </small>{/if}
    {#if status.offline && status.ready}
      <small>{t("app:offlineHelp")}</small>
      {#if !pending && (output?.stats.codeBlocks || (!source && mode === "code"))}
        {#await import("#lib/pastekit/OfflineCode.svelte") then module}
          <module.default {t} {output} settings={effective} {profile} {language} />
        {:catch}<small>{t("app:cacheFailed")}</small>{/await}
      {/if}
    {/if}
    {#if status.worker}
      <button aria-haspopup="dialog" onclick={() => (packsOpen = true)}>{t("app:packs")}</button>
      {#if packsOpen}
        {#await feature(import("#lib/pastekit/OfflinePacks.svelte"), "settings") then module}
          <module.default {status} {language} theme={preset?.theme ?? settings.theme} {t} onclose={() => (packsOpen = false)} />
        {:catch}<small role="alert">{t("app:cacheFailed")}</small>{/await}
      {/if}
    {/if}
    {#if status.updateReady}
      <small>{t("app:updateReady")}</small>
      {#if source && !exported}
        <small role="alert">{t("app:unsaved")}</small>
        <button onclick={() => session.downloadSource()}>{t("app:sourceSave")}</button>
        {#if saveError}<small role="alert">{t("app:downloadError")}</small>{/if}
      {/if}
    {/if}
    <a data-sveltekit-reload href={resolve("/legacy") + "/"}>{t("app:legacy")}</a>
  </div>
</main>

<style>
  :global(body) {
    margin: 0;
    background: #f6f7fb;
    color: #202439;
    font:
      15px system-ui,
      sans-serif;
  }
  @media (scripting: enabled) {
    main:not(.ready) {
      animation: reveal 0s 250ms backwards;
    }
    @keyframes reveal {
      from {
        opacity: 0;
      }
      to {
        opacity: 1;
      }
    }
  }
  main {
    max-width: 1320px;
    margin: auto;
    padding: 0 4vw 30px;
  }
  header,
  strong,
  label,
  .bar,
  .tabs,
  button,
  footer,
  .actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  header,
  footer {
    justify-content: space-between;
  }
  header {
    height: 76px;
    border-bottom: 1px solid #dfe2ec;
  }
  strong {
    font-size: 23px;
    letter-spacing: -1px;
  }
  span {
    display: grid;
    place-items: center;
    background: #5544dc;
    color: white;
    border-radius: 10px;
    width: 36px;
    height: 36px;
  }
  h1 {
    font-size: clamp(23px, 2.3vw, 34px);
    letter-spacing: -0.045em;
    margin: 34px 0 8px;
    overflow-wrap: anywhere;
  }
  h1:lang(hi),
  h1:lang(th) {
    letter-spacing: normal;
  }
  h1:lang(ko) {
    word-break: keep-all;
  }
  .intro {
    margin-bottom: 16px;
  }
  p {
    margin: 0;
    color: #60677e;
  }
  .base,
  .raw {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
  }
  .base {
    margin-bottom: 12px;
    color: #525b75;
    font-size: 14px;
  }
  .base label {
    flex-wrap: wrap;
    max-width: 100%;
  }
  .base input {
    font: inherit;
    border: 1px solid #c7cce0;
    border-radius: 8px;
    padding: 9px;
    width: min(320px, 77vw);
    background: white;
    color: inherit;
  }
  .invalid {
    color: #a03516;
  }
  .raw {
    justify-content: center;
    margin-top: 16px;
  }
  .raw button {
    color: #4936c7;
    background: #edeaff;
  }
  .work {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 18px;
  }
  section {
    --panel-radius: 16px;
    border-radius: var(--panel-radius);
    background: white;
    border: 1px solid #dfe2ec;
    overflow: hidden;
    box-shadow: 0 4px 12px #24245006;
  }
  .bar {
    height: 60px;
    border-bottom: 1px solid #e6e8f0;
    padding: 0 18px;
    font-weight: 650;
  }
  select,
  button {
    font: 600 14px system-ui;
    color: inherit;
    border: 0;
    background: none;
    cursor: pointer;
  }
  select {
    max-width: 40%;
    margin-left: auto;
    min-width: 0;
  }
  label select {
    max-width: none;
  }
  button {
    border-radius: 8px;
    padding: 9px 12px;
    white-space: nowrap;
    justify-content: center;
  }
  button:hover:enabled {
    background: #eae9fc;
  }
  button[aria-pressed="true"] {
    background: #edeaff;
    color: #4a36d1;
  }
  .profile {
    color: #4936c7;
    background: #f1f0ff;
    border-radius: 8px;
    padding: 8px;
    max-width: 44%;
  }
  .inspect {
    padding: 8px;
    color: #525b75;
  }
  aside {
    margin-top: 12px;
    padding: 10px 14px;
    display: flex;
    align-items: flex-start;
    gap: 8px;
    border-radius: 10px;
    background: #fff4d9;
    color: #704508;
    font-size: 14px;
    line-height: 1.55;
  }
  aside :global(svg) {
    margin-top: 3px;
    flex-shrink: 0;
  }
  .example {
    color: #5544dc;
    margin-left: auto;
  }
  textarea,
  article {
    display: block;
    box-sizing: border-box;
    width: 100%;
    height: clamp(320px, 52dvh, 760px);
    padding: 24px;
    overflow: auto;
  }
  textarea {
    border-radius: 0 0 calc(var(--panel-radius) - 1px) calc(var(--panel-radius) - 1px);
    font:
      15px/1.75 ui-monospace,
      monospace;
    border: 0;
    color: inherit;
    resize: none;
    tab-size: 4;
  }
  textarea:focus {
    outline: 2px solid #8378db;
    outline-offset: -2px;
  }
  .long-preview > :global(:is(p, pre, ul, ol, blockquote)) {
    content-visibility: auto;
    contain-intrinsic-block-size: auto 32px;
  }
  article :global(div > :first-child),
  article :global(pre:first-child) {
    margin-top: 0;
  }
  .empty {
    display: grid;
    place-items: center;
    height: 100%;
    text-align: center;
    color: #72778d;
  }
  footer {
    margin: 18px 0;
    color: #60677e;
    font-size: 13px;
  }
  .actions button {
    border: 1px solid #dfe2ec;
    background: white;
    padding: 12px 16px;
    color: #30344b;
  }
  .actions .primary,
  .primary:hover:enabled {
    background: #5544dc;
    color: white;
    border-color: #5544dc;
  }
  .primary:hover:enabled {
    background: #4131ba;
  }
  button:disabled {
    opacity: 0.55;
    cursor: default;
  }
  .secondary {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    color: #60677e;
  }
  .secondary button {
    color: #4936c7;
    background: #edeaff;
  }
  .secondary a {
    margin-left: auto;
  }
  a {
    font-size: 13px;
    color: #60677e;
  }
  @media (max-width: 850px) {
    .work {
      grid-template-columns: 100%;
      gap: 12px;
    }
    textarea,
    article {
      height: 29dvh;
      min-height: 170px;
      padding: 16px;
    }
    header label {
      min-width: 0;
    }
    header select {
      font-size: 13px;
    }
    .example {
      white-space: normal;
      overflow-wrap: anywhere;
      padding: 2px 4px;
    }
    header {
      height: 56px;
    }
    h1 {
      margin-top: 18px;
    }
    p {
      font-size: 14px;
    }
    footer {
      flex-direction: column;
      gap: 0;
    }
    footer [role="status"]:not(:empty) {
      margin-bottom: 8px;
    }
    .bar {
      height: 50px;
      padding: 0 8px;
    }
    .actions,
    .tabs,
    button,
    .bar {
      gap: 4px;
    }
    button,
    .actions button {
      font-size: 13px;
      padding: 9px 6px;
    }
    .actions {
      display: grid;
      grid-template-columns: 1fr 1fr 1.2fr;
      width: 100%;
      gap: 5px;
    }
    .actions button {
      min-height: 44px;
      min-width: 0;
      white-space: normal;
      overflow-wrap: anywhere;
      justify-content: center;
    }
    .actions .primary {
      font-size: 14px;
    }
    .actions :global(svg),
    .example :global(svg) {
      display: none;
    }
  }
  @media (max-width: 850px) and (min-height: 640px) {
    footer.available {
      position: sticky;
      bottom: 0;
      z-index: 1;
      padding: 10px 0 max(10px, env(safe-area-inset-bottom));
      background: #f6f7fb;
      box-shadow: 0 -8px 12px #f6f7fb;
    }
  }
</style>
