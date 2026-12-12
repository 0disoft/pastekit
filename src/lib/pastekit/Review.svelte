<script lang="ts">
  import type { InputSession } from "./input-session.svelte";
  import type { Snippet } from "svelte";
  import type { Translate } from "@0disoft/saylo-core";
  import type { AppSchema } from "../../generated";
  import type { Transfer } from "./transfer";
  import type { SourceBlock } from "../converter/types";
  import type { Payload } from "./copy-controller.svelte";
  import type { Repair } from "./compare";

  import { outputQuality, serviceGuidance } from "./quality";
  import { blockLocations } from "./fragments";
  import Parts from "./Parts.svelte";
  import { groupDiagnostics } from "./diagnostics";
  import { resolveRelative } from "../converter/links";
  import { resolvedLink } from "./compare";
  let {
    session,
    t,
    basis,
    busy,
    location,
    repair,
    write,
    review,
    showRisks,
    baseUrl,
    onedit,
  }: {
    session: Pick<InputSession, "selection">;
    t: Translate<AppSchema>;
    basis: Transfer;
    busy: boolean;
    location: Snippet<[SourceBlock]>;
    repair: Snippet<[Repair]>;
    write: (payload: Payload, whole?: boolean) => Promise<boolean>;
    review: boolean;
    showRisks: boolean;
    baseUrl: string;
    onedit: () => void;
  } = $props();
  const quality = $derived(basis.kind === "rich" ? outputQuality(basis.output) : undefined);
  const guidance = $derived(review && quality ? serviceGuidance(basis.output) : []);
  let started = $state(false);
  let conversionLimit = $state(25);
  let base = $state("");
  const sampleBase = new URL("https://example.invalid/");
  const conversion = $derived.by(() => {
    const byId = blockLocations(basis.output);
    return groupDiagnostics(basis.output.diagnostics, true).flatMap((issue) => {
      const block = byId.get(issue.blockId ?? "")?.block;
      if (!block) return [];
      return [
        {
          block,
          risk: issue.code === "wide-table",
          message: t(issue.message, { count: issue.count }),
          links:
            issue.code === "unresolved-link"
              ? block.unresolved?.filter(({ href }) => resolveRelative(href, sampleBase))
              : undefined,
        },
      ];
    });
  });
  const changes = $derived(conversion.filter((issue) => !issue.risk));
  const warnings = $derived(conversion.filter((issue) => issue.risk));
</script>

{#if guidance.length}
  <section class="services">
    <h3>{t("compare:serviceChecks")}</h3>
    {#each guidance as { environment, trial, rows, suggestPortable }}
      <h4>{t(`compare:client_${environment}` as const)}</h4>
      {#if trial}
        <p>{trial.date} · {trial.os} · {trial.browser} · {trial.version} · {trial.pasteOption}</p>
      {/if}
      <dl>
        {#each rows as { feature, status }}
          <div class:lost={status === "lost"}>
            <dt>{t(`compare:feature_${feature}` as const)}</dt>
            <dd>{t(`compare:status_${status}` as const)}</dd>
          </div>
        {/each}
      </dl>
      {#if suggestPortable}<p>{t("compare:tryPortable")}</p>{/if}
    {/each}
  </section>
{/if}
{#if quality && showRisks && (quality.risks.length || warnings.length)}
  <section class="forecast">
    <h3>{t("compare:risks")}</h3>
    {#each quality.risks as risk}<p>{t(`compare:${risk}` as const)}</p>{/each}
    {#each warnings.slice(0, conversionLimit) as issue}<p>{issue.message}</p>
      {@render location(issue.block)}{/each}
    {#if warnings.length > conversionLimit}<button onclick={() => (conversionLimit += 25)}>
        {t("compare:more")}
      </button>{/if}
  </section>
{/if}
{#if quality && (changes.length || quality.changes.length)}
  <h3>{t("compare:conversion")}</h3>
  {#each quality.changes as change}
    <div class="item">{t(`compare:${change.key}` as const, { count: change.count })}</div>
  {/each}
  {#each changes.slice(0, conversionLimit) as issue}
    <div class="item">
      {issue.message}
      {@render location(issue.block)}
      {#if issue.links?.length}
        <label>
          {t("app:base")}<input
            type="url"
            autocomplete="off"
            placeholder="https://example.org/"
            oninput={onedit}
            bind:value={base}
          />
        </label>
        {#each issue.links as link}
          {@const fixed = resolvedLink(link.label, link.href, base)}
          <div>{fixed?.text ?? link.href}</div>
          {#if fixed}{@render repair(fixed)}{:else if base}<small class="changed">
              {t("app:unresolved", { count: 1 })}
            </small>{/if}
        {/each}
      {/if}
    </div>
  {/each}
  {#if changes.length > conversionLimit}<button onclick={() => (conversionLimit += 25)}>
      {t("compare:more")}
    </button>{/if}
{/if}
{#if review && basis.output.fragments?.length}
  <details class="selection" ontoggle={(event) => { if (event.currentTarget.open) started = true; }}>
    <summary>{t("compare:parts")}</summary>
    {#if started}
      <Parts {session} {t} output={basis.output} source={basis.source} {baseUrl} {busy} {write} {onedit} />
    {/if}
  </details>
{/if}

<style>
  .selection {
    margin-top: 12px;
    border-top: 1px solid #dfe2ec;
  }
  summary {
    padding: 12px 0;
    cursor: pointer;
    color: #4936c7;
    font-weight: 600;
  }
  .services {
    overflow-wrap: anywhere;
    margin-bottom: 12px;
  }
  .services h4, .services p {
    margin: 8px 0;
    font-size: 14px;
  }
  dl {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 0;
  }
  dl div {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    background: #f3f4fa;
    border-radius: 6px;
    padding: 5px 8px;
    font-size: 13px;
  }
  dd {
    margin: 0;
    font-weight: 600;
  }
  .lost {
    color: #a03516;
    background: #fff1eb;
  }
  .forecast {
    background: #fff7e6;
    color: #774214;
    border-radius: 10px;
    padding: 12px;
    margin: 12px 0;
  }
  .forecast h3 {
    margin: 0;
  }
  .forecast p {
    margin: 6px 0 0;
    line-height: 1.5;
  }
  h3 {
    font-size: 15px;
    margin: 16px 0 6px;
  }
  .item {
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

  label {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  input {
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
</style>
