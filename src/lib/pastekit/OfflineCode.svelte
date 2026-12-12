<script lang="ts">
  import type { Translate } from "@0disoft/saylo-core";
  import type { AppSchema } from "../../generated";
  import type { CodeOptions, ConversionResult } from "../converter/types";
  import { convert, availableOutput, type OutputProfile } from "../converter";
  let {
    output,
    language,
    settings,
    profile,
    t,
  }: {
    output?: ConversionResult;
    language: string;
    settings: CodeOptions;
    profile: OutputProfile;
    t: Translate<AppSchema>;
  } = $props();

  // With no input, exercise exactly the selected grammar, filename inference,
  // theme and destination. Never probe every grammar or retain editor input.
  async function probe(language: string, profile: OutputProfile, options: CodeOptions) {
    return availableOutput(await convert("x", "code", language, profile, options));
  }
  const sample = $derived(
    output ?? probe(language, profile, { ...settings }),
  );
</script>

{#await sample then result}
  <small aria-live="polite">
    {t(
      !result ||
        result.diagnostics.some(
          (d) =>
            d.code === "highlight-failed" ||
            d.code === "unknown-language" ||
            d.code === "large-code",
        )
        ? "app:basicCode"
        : result.preset?.code === "plain" ? "app:plain" : result.html.includes('class="shiki ')
          ? "app:colorCode"
          : "app:monoCode",
    )}
  </small>
{:catch}<small>{t("app:basicCode")}</small>{/await}
