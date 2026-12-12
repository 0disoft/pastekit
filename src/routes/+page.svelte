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
    Settings2,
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
  import type { PartialCopy } from "#lib/pastekit/comparison/recheck.ts";
  import { transfer, partTransfer, fitsHistory, type Transfer } from "#lib/pastekit/transfer.ts";
  import { recentChoices } from "#lib/pastekit/recent.ts";
  import Tools from "#lib/pastekit/Tools.svelte";
  import type { Input } from "#lib/pastekit/input.ts";
  import { locales, preferredLocale } from "#lib/pastekit/locales.ts";
  import { type OutputProfile, type Mode } from "#lib/converter/index.ts";
  import { profiles, baseProfiles, services, bodyStyles } from "#lib/converter/destinations.ts";
  import { checkShell, observeOfflineApp } from "#lib/offline-app.ts";
  import { saveSource } from "#lib/pastekit/save.ts";
  import { documentBase } from "#lib/converter/links.ts";
  import type { CodeOptions } from "#lib/converter/types.ts";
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
  let partial = $state.raw<PartialCopy>();
  let preferPart = $state(false);
  let limited = $state(false);
  let cleared = 0;
  function remember(item: PartialCopy, part = false) {
    limited = !fitsHistory(item);
    if (part) partial = limited ? undefined : item;
    else lastCopy = limited ? undefined : item;
    preferPart = part && !limited;
  }
  function record(item: Transfer) {
    if (item.kind === "table")
      remember(partTransfer(item, { text: item.text, format: "table" }, item.manual), true);
    else remember(item);
  }
  let lastCopy = $state.raw<Transfer>();
  let comparing = $state<false | "review" | "compare">(false);
  let offline = $state(false);
  let activeWorker = $state.raw<ServiceWorker>();
  let offlineReady = $state<boolean>();
  let unavailable = $state(false);
  $effect(() => {
    if (!activeWorker) {
      offlineReady = undefined;
      return;
    }
    let current = true;
    void checkShell(activeWorker, !offline).then((ok) => {
      if (current) offlineReady = ok;
    });
    return () => {
      current = false;
    };
  });
  let updateReady = $state(false);
  const key = "pastekit.locale";
  const recoveryKey = "pastekit.session.v1";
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
  async function restoreInput() {
    try {
      const raw = sessionStorage.getItem(recoveryKey);
      if (raw !== null) {
        const { parseInput } = await import("#lib/pastekit/input.ts");
        apply(parseInput(raw));
        recover = true;
      }
    } catch {
      /* Storage or the saved input may be unavailable. */
    }
  }
  onMount(() => {
    recentProfiles = historyProfiles.read();
    let preferred = preferredLocale(navigator.languages);
    try {
      const saved = localStorage.getItem(key);
      if (saved && Object.hasOwn(locales, saved)) preferred = preferredLocale([saved]);
    } catch {
      /* Storage is optional. */
    }
    void Promise.all([choose(preferred), restoreInput()]).then(() => (ready = true));
    if (dev) return connectDev(store, { catalogSource });
    const events = new AbortController();
    const connection = () => {
      offline = !navigator.onLine;
    };
    connection();
    for (const type of ["online", "offline"])
      window.addEventListener(type, connection, { signal: events.signal });
    const stop = observeOfflineApp(
      new URL("service-worker.js", location.href),
      (active, waiting, worker) => {
        activeWorker = active && worker ? worker : undefined;
        unavailable = worker === undefined;
        updateReady = !!waiting;
      },
    );
    return () => {
      stop();
      events.abort();
    };
  });
  onDestroy(() => {
    conversion.dispose();
    clipboard.reset();
    requestLocale++;
    store.dispose();
  });
  let dialog = $state<{ kind: CopyKind; blocked: boolean; table?: string }>();
  let profile = $state<OutputProfile>("universal");
  const historyProfiles = recentChoices(
    "pastekit.recentProfiles",
    (id): id is OutputProfile => profiles.some((value) => value === id),
    2,
  );
  const hint = $derived(profile === "universal" ? t("app:note") : t(`app:${profile}Hint` as const));
  let recentProfiles = $state<OutputProfile[]>([]);
  // Keep keyboard navigation stable until the native picker loses focus.
  let pendingRecent: OutputProfile[] | undefined;
  function chooseProfile(id: OutputProfile) {
    profile = id;
    pendingRecent = historyProfiles.use(id);
  }
  const groups = $derived([
    { label: t("app:recentProfiles"), ids: recentProfiles },
    {
      label: t("app:generalProfiles"),
      ids: [...baseProfiles, "portable" as const].filter((id) => !recentProfiles.includes(id)),
    },
    { label: t("app:serviceProfiles"), ids: services.filter((id) => !recentProfiles.includes(id)) },
  ]);
  const conversion = new ConversionController();
  const clipboard = new CopyController();
  const copying = $derived(clipboard.busy);
  const { output, pending, tooLarge, failed, hasRelativeLinks } = $derived(conversion);
  let settings = $state<CodeOptions>({
    theme: "github-light",
    lineNumbers: false,
    showFilename: true,
    filename: "",
    highlights: "",
  });
  let expanded = $state(false);
  const notes = $derived(
    pending
      ? []
      : groupDiagnostics(output?.diagnostics ?? []).map(({ message, count }) =>
          t(message, { count }),
        ),
  );
  let mode = $state<Mode>("markdown");
  let language = $state("javascript");
  let source = $state("");
  let baseUrl = $state("");

  let saveError = $state(false);
  let exported = $state(false);
  $effect(() => {
    if (!updateReady || !source || exported) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  });
  function downloadSource() {
    try {
      saveSource(source, mode === "markdown");
      exported = true;
      saveError = false;
    } catch {
      saveError = true;
    }
  }
  let ready = $state(false);
  let recover = $state(false);
  let storageError = $state(false);
  let fileError = $state(false);
  let previous = $state<Input>();
  let request = 0;
  function snapshot(): Input {
    return {
      source,
      baseUrl: baseUrl || undefined,
      mode,
      language,
      filename: settings.filename ?? "",
      highlights: settings.highlights ?? "",
    };
  }
  function apply(input: Input) {
    source = input.source;
    baseUrl = input.baseUrl ?? "";
    mode = input.mode;
    language = input.language;
    settings.filename = input.filename;
    settings.highlights = input.highlights;
    fileError = false;
    request++;
  }
  function clear() {
    previous = snapshot();
    apply({ ...previous, baseUrl: "", source: "", filename: "", highlights: "" });
  }
  function undo() {
    if (previous) apply(previous);
    previous = undefined;
  }
  async function openFiles(files: FileList) {
    const id = ++request;
    fileError = false;
    if (files.length !== 1) {
      fileError = true;
      return;
    }
    try {
      const file = files[0];
      const { readInput } = await import("#lib/pastekit/input.ts");
      const input = await readInput(file);
      if (id !== request || comparing || dialog || (source && !window.confirm(t("app:replace"))))
        return;
      previous = source ? snapshot() : undefined;
      apply(input);
    } catch {
      if (id === request) fileError = true;
    }
  }
  function drag(event: DragEvent) {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    if (event.type === "drop" && ready && !comparing && !dialog)
      void openFiles(event.dataTransfer.files);
  }
  function persist(input: Input) {
    try {
      sessionStorage.setItem(
        recoveryKey,
        JSON.stringify({ ...input, baseUrl: documentBase(input.baseUrl)?.href }),
      );
      storageError = false;
    } catch {
      storageError = true;
      try {
        sessionStorage.removeItem(recoveryKey);
      } catch {
        /* Storage disabled. */
      }
    }
  }
  let wasEnabled = false;
  $effect(() => {
    if (!ready) return;
    if (!recover) {
      if (wasEnabled) {
        try {
          sessionStorage.removeItem(recoveryKey);
          storageError = false;
        } catch {
          storageError = true;
        }
      }
      wasEnabled = false;
      return;
    }
    wasEnabled = true;
    const input = snapshot();
    const timeout = setTimeout(() => persist(input), 200);
    return () => clearTimeout(timeout);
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
    exported = false;
    dialog = undefined;
    clipboard.reset();
    saveError = false;
    if (!source) {
      lastCopy = partial = undefined;
      limited = false;
      preferPart = false;
      cleared++;
    }
    return conversion.schedule(source, mode, language, profile, settings, baseUrl);
  });

  async function copy(kind: CopyKind, container?: HTMLElement, table?: string) {
    if (copying || pending) return false;
    const current = output;
    const epoch = cleared;
    const original = source;
    const item =
      current && kind !== "source" ? transfer(current, original, kind, table) : undefined;
    if (!item && !(kind === "source" && failed && original)) return false;
    const status = await clipboard.write(
      { text: item?.text ?? original, html: item?.kind === "rich" ? item.output.html : undefined },
      container,
    );
    if (
      (status === "copied" || status === "copiedAfterEdit") &&
      item &&
      source &&
      epoch === cleared
    )
      record(item);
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
  onpagehide={() => {
    if (recover) persist(snapshot());
  }}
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
        {#each Object.entries(locales) as [value, name]}<option {value}>{name}</option>{/each}
      </select>
    </label>
  </header>
  <h1>{t("app:title")}</h1>
  <div class="intro">
    <p>{t("app:intro")}</p>
    {#if hasCode}
      <button
        class="settings"
        aria-expanded={expanded}
        title={t("app:codeStyle")}
        aria-label={t("app:codeStyle")}
        onclick={() => (expanded = !expanded)}
      >
        <Settings2 size={16} /><b>{t("app:codeStyle")}</b>
      </button>
    {/if}
  </div>
  {#if hasCode && expanded}
    {#await feature(import("#lib/pastekit/CodeSettings.svelte"), "settings") then module}
      <module.default {mode} {t} bind:settings />
    {:catch}<p>{t("app:invalid")}</p>{/await}
  {/if}
  <Tools
    {t}
    {output}
    busy={pending || copying}
    filled={!!source}
    bind:recover
    open={openFiles}
    {clear}
    undo={previous ? undo : undefined}
    copyTable={(table) => copy("text", undefined, table)}
  />
  {#if fileError}<p role="alert">{t("app:fileError")}</p>{/if}
  {#if storageError}<p role="alert">{t("app:storageError")}</p>{/if}
  {#if mode === "markdown" && (hasRelativeLinks || baseUrl)}
    {@const invalid = !!baseUrl.trim() && !documentBase(baseUrl)}
    <div class="base">
      <label>
        {t("app:base")}<input
          type="url"
          autocomplete="off"
          spellcheck="false"
          bind:value={baseUrl}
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
          <button aria-pressed={mode === "markdown"} onclick={() => (mode = "markdown")}>
            <FileText size={16} />Markdown
          </button>
          <button aria-pressed={mode === "code"} onclick={() => (mode = "code")}>
            <CodeXml size={16} />{t("app:code")}
          </button>
        </div>
        {#if mode === "code"}
          {#await feature(import("#lib/pastekit/LanguageSelect.svelte"), "settings") then module}
            <module.default bind:language filename={settings.filename ?? ""} {t} />
          {:catch}<small>{t("app:invalid")}</small>{/await}
        {:else if !source}
          <button
            class="example"
            onclick={() => {
              previous = undefined;
              source = t("app:example");
            }}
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
        bind:value={source}
        oninput={() => {
          previous = undefined;
          fileError = false;
        }}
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
          value={profile}
          onblur={() => {
            if (pendingRecent) recentProfiles = pendingRecent;
          }}
          onchange={(e) => chooseProfile(e.currentTarget.value as OutputProfile)}
        >
          {#each groups as group}
            {#if group.ids.length}
              <optgroup label={group.label}>
                {#each group.ids as value}<option {value}>
                    {t(`app:${value}` as const)}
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
            <div class="long-preview" style={bodyStyles[output.profile]}>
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
                <button disabled={pending} onclick={downloadSource}>{t("app:sourceSave")}</button>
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
        {#each notes as note}<div>{note}</div>{/each}
      </div>
    </aside>
  {/if}
  {#if comparing && output}
    {#await feature(import("#lib/pastekit/Compare.svelte"), "compare", "recovery") then module}
      <module.default
        {t}
        preview={transfer(output, source)}
        {baseUrl}
        review={comparing === "review"}
        last={comparing === "review" ? undefined : lastCopy}
        onjump={(start, end) => {
          comparing = false;
          editor.focus();
          editor.setSelectionRange(start, end);
        }}
        onclose={() => (comparing = false)}
        {partial}
        {preferPart}
        {limited}
        onrecord={remember}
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
          if (output && kind !== "source") record(transfer(output, source, kind, table, true));
        }}
        onclose={() => (dialog = undefined)}
        oncopy={(container) => copy(kind, container, table)}
      />
    {:catch}<p role="alert">{t("app:error")}</p>{/await}
  {/if}
  <footer>
    <div role="status">
      {pending && output ? t("app:loading") : clipboard.copied ? t("app:copied") : hint}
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
    {#if output && (notes.length || output.fragments?.length)}
      <button disabled={pending || copying} onclick={() => (comparing = "review")}>
        {t("app:review")}
      </button>
    {/if}
    {#if output}<button disabled={pending || copying} onclick={() => (comparing = "compare")}>
        {t("app:compare")}
      </button>{/if}
    {#if offline}<small aria-live="polite">{t("app:offline")}</small>
    {:else if offlineReady}<small>{t("app:offlineReady")}</small>{/if}
    {#if unavailable}<small aria-live="polite">{t("app:cacheBlocked")}</small>
    {:else if offlineReady === false}<small aria-live="polite">
        {t("app:cacheFailed")}
      </small>{/if}
    {#if offline && offlineReady}
      <small>{t("app:offlineHelp")}</small>
      {#if !pending && (output?.stats.codeBlocks || (!source && mode === "code"))}
        {#await import("#lib/pastekit/OfflineCode.svelte") then module}
          <module.default {t} {output} {settings} {profile} {language} />
        {:catch}<small>{t("app:cacheFailed")}</small>{/await}
      {/if}
    {/if}
    {#if updateReady}
      <small>{t("app:updateReady")}</small>
      {#if source && !exported}
        <small role="alert">{t("app:unsaved")}</small>
        <button onclick={downloadSource}>{t("app:sourceSave")}</button>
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
  h1:lang(ko) {
    word-break: keep-all;
  }
  .intro {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    min-height: 38px;
    margin-bottom: 14px;
  }
  .settings {
    border: 1px solid #dfe2ec;
    color: #434c68;
    background: white;
  }
  .settings[aria-expanded="true"] {
    background: #edeaff;
    color: #4936c7;
  }
  @media (max-width: 600px) {
    .settings b {
      display: none;
    }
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
      flex-direction: column-reverse;
      gap: 12px;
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
      flex-wrap: wrap;
      justify-content: center;
    }
    .actions :global(svg),
    .example :global(svg) {
      display: none;
    }
  }
</style>
