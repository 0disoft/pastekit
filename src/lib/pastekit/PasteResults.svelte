<script lang="ts">
  import Batch from "./Batch.svelte";
  import type { Trial } from "./comparison/recheck";
  import { groupFindings } from "./comparison/groups";
  import type { Snippet } from "svelte";
  import type { Translate } from "@0disoft/saylo-core";
  import type { AppSchema } from "../../generated";
  import type { Transfer } from "./transfer";
  import type { SourceBlock } from "../converter/types";
  import type { Payload } from "./copy-controller.svelte";
  import type { Repair } from "./compare";

  import type { comparePaste, Finding } from "./compare";
  let {
    t,
    basis,
    busy,
    location,
    repair,
    write,
    result,
    failed,
    onbatch,
  }: {
    t: Translate<AppSchema>;
    basis: Transfer;
    busy: boolean;
    location: Snippet<[SourceBlock]>;
    repair: Snippet<[Repair, Finding?]>;
    write: (payload: Payload, whole?: boolean) => Promise<boolean>;
    result?: ReturnType<typeof comparePaste>;
    failed: boolean;
    onbatch: (payload: Payload, trial:Trial) => Promise<boolean>;
  } = $props();
  const sections = $derived(groupFindings(result?.findings ?? []));
  const uncertain = $derived(result?.checks.filter(check => check.unknown) ?? []);
  const definite = $derived(result?.checks.filter(check => !check.unknown) ?? []);
  let findingLimit = $state(25);
  function excerpt(value: string, other?: string) {
    if (value.length <= 600) return value;
    let change = 0;
    if (other) while (change < value.length && value[change] === other[change]) change++;
    const start = change === value.length ? 0 : Math.max(0, change - 220);
    return (
      (start ? "…" : "") + value.slice(start, start + 600) + (value.length > start + 600 ? "…" : "")
    );
  }
</script>

{#snippet side(title: string, value: string | undefined, other: string | undefined, code: boolean)}
  <div class="side">
    <small>{title}</small>
    {#if value === undefined}<div>—</div>
    {:else if code}
      {@const text = excerpt(value, other)}
      {@const indent = text.match(/^[ \t]*/)?.[0] ?? ""}
      <pre><mark>{indent.replaceAll(" ", "·").replaceAll("\t", "→")}</mark>{text.slice(
          indent.length,
        )}</pre>
    {:else}<div class="value" dir="auto">{excerpt(value, other)}</div>{/if}
  </div>
{/snippet}

<div aria-live="polite">
  {#if failed}<p role="alert">{t("app:compareError")}</p>
  {:else if result}
    <h3>{t("compare:pasteChanges")}</h3>
    {#if result.plain}<p>
        <strong>{t("compare:unavailable")}</strong><br />
        {t(basis.kind === "rich" ? "compare:plainOnly" : "compare:plainCopy")}
      </p>{/if}
    {#if definite.length}
      {#snippet checks()}
        <ul>
          {#each definite as check}
            <li>
              {t(`compare:check_${check.key}` as const)}<b class:changed={!check.same}>
                {t(check.same ? "compare:same" : "compare:changed")}
              </b>
            </li>
          {/each}
        </ul>
      {/snippet}
      {#if definite.length === 1}
        {@render checks()}
      {:else}
        {@const differences = definite.filter(check => !check.same).length}
        <details>
          <summary>{differences
            ? t("compare:checkSummary", { count: differences, total: definite.length })
            : t("compare:same") + " (" + definite.length + ")"}</summary>
          {@render checks()}
        </details>
      {/if}
    {/if}
    {#if result.findings.some((item) => item.repairs.length)}<p>{t("compare:repairHint")}</p>{/if}
    <Batch {t} output={basis.output} {result} {busy} {onbatch} />
    {#each sections as section}
      {#if section.groups[0].offset < findingLimit}
        <section data-priority={section.level}>
          <h4>{t(`compare:priority_${section.level}` as const)}</h4>
          {#each section.groups as group}
            {#if group.offset < findingLimit}
              <div class="group">
                <strong>{t(`compare:check_${group.key}` as const)}</strong>
                <span class="changed"> · {t(`compare:diff_${group.state}` as const)}</span>
                {#if group.items.length > 1} ({group.items.length}){/if}
                {#each group.items.slice(0, findingLimit - group.offset) as finding (finding)}
                  <div class="item">
                    {#if finding.position}
                      · {finding.position}{/if}
                    {#if finding.row}
                      · {t("compare:row", { count: finding.row })}{/if}
                    {#if finding.column}
                      · {t("compare:column", { count: finding.column })}{/if}
                    {#if finding.line}
                      · {t("compare:codeLine", { count: finding.line })}{/if}
                    <div class="pair">
                      {@render side(
                        t("compare:original"),
                        finding.before,
                        finding.after,
                        finding.key === "code",
                      )}
                      {@render side(t("compare:pasted"), finding.after, finding.before, finding.key === "code")}
                    </div>
                    {#if finding.line && finding.state === "format"}<small>
                        {t("compare:whitespace")}
                      </small>{/if}
                    {#if finding.block}{@render location(finding.block)}{/if}
                    {#if finding.repairs.length}
                      {@render repair(finding.repairs[0], finding)}
                      {#if finding.repairs.length > 1}
                        <details>
                          <summary>{t("compare:otherRepairs")}</summary>
                          {#each finding.repairs.slice(1) as item}{@render repair(item, finding)}{/each}
                        </details>
                      {/if}
                    {/if}
                  </div>
                {/each}
              </div>
            {/if}
          {/each}
        </section>
      {/if}
    {/each}
    {#if result.findings.length > findingLimit}<button onclick={() => (findingLimit += 25)}>
        {t("compare:more")}
      </button>{/if}
    {#if uncertain.length}
      <section class="uncertain">
        <h4>{t("compare:priority_uncertain")}</h4>
        <p>{t("compare:uncertain")} · {uncertain
          .map((c) => t(`compare:check_${c.key}` as const))
          .join(", ")}</p>
      </section>
    {/if}
    <button
      class="primary"
      disabled={busy}
      onclick={() =>
        write(
          { text: basis.text, html: basis.kind === "rich" ? basis.output.html : undefined },
          true,
        )}
    >
      {t(basis.kind === "rich" ? "compare:recopy" : "compare:copyAgain")}
    </button>
  {/if}
</div>

<style>
  .pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
    margin: 8px 0;
  }
  .side {
    padding: 8px;
    background: white;
    border-radius: 6px;
    min-width: 0;
  }
  small {
    color: #58607a;
  }
  pre,
  .value {
    margin: 4px 0 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    max-height: 10rem;
    overflow: auto;
  }
  mark {
    background: #ffe4b6;
    color: #773c00;
  }
  @media (max-width: 540px) {
    .pair {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  h3 {
    font-size: 15px;
    margin: 16px 0 6px;
  }
  summary {
    cursor: pointer;
    color: #4936c7;
    padding: 8px 0;
  }
  h4 {
    margin: 16px 0 6px;
    font-size: 15px;
  }
  .uncertain {
    padding: 10px;
    margin-bottom: 12px;
    background: #fff7e6;
    border-radius: 10px;
  }
  .uncertain h4, .uncertain p {
    margin: 0;
  }
  .item + .item {
    border-top: 1px solid #dfe2ec;
    padding-top: 6px;
    margin-top: 8px;
  }
  .group {
    padding: 12px;
    border-radius: 10px;
    background: #f6f7fb;
    margin-bottom: 10px;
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

  ul {
    padding: 0;
    margin: 6px 0 12px;
  }
  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 5px 0;
    border-bottom: 1px solid #eef0fa;
  }
  p,
  li {
    color: #525b75;
  }
  b {
    color: #137149;
  }
  p[role="alert"] {
    color: #a03516;
  }
  .primary {
    background: #5544dc;
    color: white;
    width: 100%;
    margin-top: 10px;
  }
  button:disabled {
    opacity: 0.55;
    cursor: default;
  }
</style>
