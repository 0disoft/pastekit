<script lang="ts">
  import type { InputSession } from "./input-session.svelte";
  import { untrack } from "svelte";
  import { BlockSelection } from "./locations";
  import type { Translate } from "@0disoft/saylo-core";
  import type { AppSchema } from "../../generated";
  import type { ConversionResult } from "../converter/types";
  import type { PartPayload as Payload } from "./transfer";
  import {
    selectionRows,
    section,
    missingLinks,
    replacements,
    selectionRenderer,
    type LinkMode,
    type Row,
  } from "./selection";

  let {
    session,
    t,
    output,
    source,
    baseUrl,
    busy,
    write,
    onedit,
  }: {
    session: Pick<InputSession, "selection">;
    t: Translate<AppSchema>;
    output: ConversionResult;
    source: string;
    baseUrl: string;
    busy: boolean;
    write: (payload: Payload) => Promise<boolean>;
    onedit: () => void;
  } = $props();

  const rows = $derived(selectionRows(output));
  const render = $derived(selectionRenderer(output, source, baseUrl));
  const memory = untrack(() => (session.selection ??= new BlockSelection()));
  let selected = $state.raw(memory.ids);
  let dropped = $state(memory.dropped);
  let query = $state("");
  let filter = $state("all");
  let limit = $state(25);
  let anchor = $state<number>();
  let ranging = $state(false);
  let mode = $state<LinkMode>("keep");
  let address = $state<string>();
  let open = $state(false);
  let format = $state("rich");
  const match = $derived(query.trim().toLowerCase());
  const filtered = $derived(
    rows.filter(
      (r) =>
        (filter === "all" || r.type === filter) &&
        (!match || r.part.text.toLowerCase().includes(match)),
    ),
  );
  const chosen = $derived(rows.filter((r) => selected.has(r.block.id)));
  const hidden = $derived(selected.size - filtered.filter((r) => selected.has(r.block.id)).length);
  const onlyTables = $derived(chosen.length > 0 && chosen.every((r) => r.type === "table"));
  const missing = $derived(missingLinks(rows, selected));
  const targets = $derived([...new Set(missing.values())]);
  const links = $derived(replacements(missing, mode, address ?? baseUrl));
  const result = $derived(links ? render(chosen, links) : undefined);
  const disabled = $derived(busy || !chosen.length || !links);

  function label(row: Row) {
    const text = row.part.text.slice(0, 120).trim();
    if (!row.block.references?.length) return text || row.block.kind;
    // Keep percent encoding in the copied URL, but make Korean slugs readable.
    return text.replace(/(?:%[a-f0-9]{2})+/gi, (encoded) => {
      try {
        return decodeURI(encoded);
      } catch {
        return encoded;
      }
    });
  }
  function resetFilter() {
    limit = 25;
    anchor = undefined;
    ranging = false;
  }
  function select(items: Row[], add = true) {
    const next = new Set(selected);
    for (const r of items) {
      if (add) next.add(r.block.id);
      else next.delete(r.block.id);
    }
    dropped = false;
    selected = next;
    memory.update(output, source, next);
    ranging = false;
    anchor = undefined;
    if (!next.size) {
      mode = "keep";
      open = false;
    }
    if (!onlyTables && format === "tsv") format = "rich";
    onedit();
  }
  function toggle(index: number, shift: boolean) {
    const row = filtered[index];
    if (anchor !== undefined && (ranging || shift)) {
      select(filtered.slice(Math.min(anchor, index), Math.max(anchor, index) + 1));
    } else {
      const first = ranging;
      select([row], first || !selected.has(row.block.id));
      ranging = first;
    }
    anchor = index;
  }
  function copy(kind: "rich" | "text" | "html" | "tsv") {
    if (!result || disabled) return;
    const { html, text, tsv } = result;
    if (kind === "rich") void write({ html, text });
    else if (kind === "tsv") {
      if (tsv !== undefined) void write({ text: tsv, format: "table" });
    } else void write({ text: result[kind], format: kind });
  }
</script>

<div class="picker">
  <p>{t("compare:repairHint")}</p>
  {#if dropped}<p role="status">{t("compare:selectionDropped")}</p>{/if}
  <div class="filters">
    <input
      type="search"
      placeholder={t("compare:pickSearch")}
      aria-label={t("compare:pickSearch")}
      bind:value={query}
      oninput={resetFilter}
    />
    <select aria-label={t("compare:pickFilter")} bind:value={filter} onchange={resetFilter}>
      <option value="all">{t("compare:pickAll")}</option>
      <option value="body">{t("compare:pickBody")}</option>
      <option value="code">{t("app:code")}</option>
      <option value="table">{t("compare:pickTable")}</option>
    </select>
  </div>
  <div class="tools">
    <button disabled={busy || !filtered.length} onclick={() => select(filtered)}>
      {t(match || filter !== "all" ? "compare:pickMatches" : "compare:pickSelectAll")}
    </button>
    <button
      disabled={busy || !filtered.length}
      aria-pressed={ranging}
      onclick={() => {
        ranging = !ranging;
        anchor = undefined;
      }}
    >
      {t("compare:pickRange")}
    </button>
    <button disabled={busy || !selected.size} onclick={() => select(chosen, false)}>
      {t("compare:pickClear")}
    </button>
  </div>
  {#if ranging}<p aria-live="polite">
      {t(anchor === undefined ? "compare:pickStart" : "compare:pickEnd")}
    </p>{/if}
  <div class="list">
    {#each filtered.slice(0, limit) as row, i (row.block.id)}
      {@const block = row.block}
      <div class="row" class:checked={selected.has(block.id)}>
        <label>
          <input
            type="checkbox"
            disabled={busy}
            checked={selected.has(block.id)}
            onclick={(e) => {
              toggle(i, e.shiftKey);
              e.currentTarget.checked = selected.has(block.id);
            }}
          />
          <small>
            {t("compare:lineRef", {
              count:
                block.startLine === block.endLine
                  ? block.startLine
                  : block.startLine + "–" + block.endLine,
            })}
          </small>
          <span>{label(row)}</span>
        </label>
        {#if block.headingLevel && !match && filter === "all"}
          <button disabled={busy} onclick={() => select(section(rows, row.index))}>
            {t("compare:pickSection")}
          </button>
        {/if}
      </div>
    {:else}<p>{t("compare:pickEmpty")}</p>{/each}
    {#if filtered.length > limit}<button onclick={() => (limit += 25)}>
        {t("compare:more")}
      </button>{/if}
  </div>
  <div class="count" aria-live="polite">
    {t("compare:pickCount", { count: selected.size })} / {rows.length}
    {#if hidden}
      · {t("compare:pickHidden", { count: hidden })}{/if}
  </div>
  {#if missing.size}
    <div class="warning">
      <strong>{t("compare:pickMissing")}</strong>
      <div class="targets">
        {#each targets as row}
          <div class="row">
            <span>
              {t("compare:lineRef", { count: row.block.startLine })} · {row.part.text.slice(0, 90)}
            </span>
            <button disabled={busy} onclick={() => select([row])}>
              {t("compare:pickInclude")}
            </button>
          </div>
        {/each}
      </div>
      <select
        aria-label={t("compare:pickPolicy")}
        disabled={busy}
        bind:value={mode}
        onchange={onedit}
      >
        <option value="keep">{t("compare:pickKeep")}</option>
        <option value="label">{t("compare:pickLabel")}</option>
        <option value="absolute">{t("compare:pickAbsolute")}</option>
      </select>
      {#if mode === "absolute"}
        <input
          type="url"
          aria-label={t("app:base")}
          autocomplete="off"
          spellcheck="false"
          placeholder="https://example.org/docs"
          value={address ?? baseUrl}
          disabled={busy}
          oninput={(e) => {
            address = e.currentTarget.value;
            onedit();
          }}
        />
        {#if !links}<small>{t("app:baseError")}</small>{/if}
      {/if}
    </div>
  {/if}
  {#if onlyTables}<p>{t("compare:pickSheet")}</p>{/if}
  {#if selected.size && links}
    <details bind:open>
      <summary>{t("compare:pickPreview")}</summary>
      {#if open && result}
        <select aria-label={t("compare:pickFormat")} bind:value={format}>
          <option value="rich">{t("app:preview")}</option>
          <option value="text">{t("app:plain")}</option>
          <option value="html">HTML</option>
          {#if onlyTables}<option value="tsv">TSV</option>{/if}
        </select>
        {#if format === "rich"}<div class="preview" inert>{@html result.html}</div>
        {:else}<pre>{format === "html"
              ? result.html
              : format === "tsv"
                ? result.tsv
                : result.text}</pre>{/if}
      {/if}
    </details>
  {/if}
  <div class="actions">
    {#if onlyTables}<button {disabled} onclick={() => copy("tsv")}>{t("compare:tsv")}</button>{/if}
    <button {disabled} onclick={() => copy("text")}>{t("app:text")}</button>
    <button {disabled} onclick={() => copy("html")}>{t("app:html")}</button>
    <button class="primary" {disabled} onclick={() => copy("rich")}>
      {t("app:rich")} ({selected.size})
    </button>
  </div>
</div>

<style>
  p,
  small,
  .count {
    color: #525b75;
  }
  p,
  .count {
    margin: 8px 0;
  }
  .filters,
  .row,
  .actions,
  .tools {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .filters input {
    flex: 1;
  }
  .filters select {
    max-width: 45%;
  }
  .actions,
  .tools {
    flex-wrap: wrap;
    margin: 8px 0;
  }
  .actions {
    justify-content: flex-end;
    position: sticky;
    bottom: -8px;
    background: white;
    padding: 8px 0;
    margin-bottom: 0;
    border-top: 1px solid #eef0fa;
  }
  .list,
  .targets,
  .preview,
  pre {
    max-height: 30dvh;
    overflow: auto;
  }
  .list,
  .preview,
  pre {
    border: 1px solid #dfe2ec;
    border-radius: 10px;
  }
  .list p,
  .preview,
  pre {
    padding: 10px;
  }
  .row {
    padding: 4px 8px;
  }
  .row + .row {
    border-top: 1px solid #eef0fa;
  }
  label {
    flex: 1;
    display: grid;
    grid-template-columns: auto auto 1fr;
    min-width: 0;
    align-items: center;
    gap: 7px;
    padding: 6px 0;
    cursor: pointer;
  }
  .checked {
    background: #f1efff;
  }
  input {
    accent-color: #5544dc;
  }
  input:not([type="checkbox"]),
  select {
    font: inherit;
    box-sizing: border-box;
    min-width: 0;
    max-width: 100%;
    padding: 8px;
    border-radius: 8px;
    border: 1px solid #d6daea;
    background: white;
    color: inherit;
  }
  span {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  button {
    font: inherit;
    font-weight: 600;
    color: #4936c7;
    background: #edeaff;
    border: none;
    padding: 8px;
    border-radius: 8px;
    cursor: pointer;
  }
  .row button,
  .tools button {
    font-size: 13px;
    padding: 6px;
  }
  .row button {
    flex-shrink: 0;
    max-width: 50%;
  }
  .tools button {
    background: #f5f5fc;
  }
  button.primary,
  button[aria-pressed="true"] {
    background: #5544dc;
    color: white;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  summary {
    cursor: pointer;
    color: #4936c7;
    font-weight: 600;
    padding: 6px 0;
  }
  .warning {
    background: #fff6e7;
    color: #774510;
    padding: 10px;
    border-radius: 10px;
  }
  .warning input,
  .warning select {
    width: 100%;
    margin-top: 6px;
  }
  .targets {
    max-height: 18dvh;
  }
  .targets .row {
    justify-content: space-between;
    padding: 6px 0;
  }
  pre {
    white-space: pre-wrap;
  }
</style>
