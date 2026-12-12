<script lang="ts">
  import { version } from '$app/env';

  let { children } = $props();
</script>

<svelte:head>
  <meta name="dc-app-version" content={version} />
</svelte:head>

{@render children()}
