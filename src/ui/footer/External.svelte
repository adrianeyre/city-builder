<script lang="ts">
  import type { Snippet } from 'svelte';

  /** A link to another site: it opens in a new tab, so the game keeps running, and says so. */
  let { href, children }: { href: string; children: Snippet } = $props();
</script>

<a {href} target="_blank" rel="noopener noreferrer">
  {@render children()}<span class="visually-hidden"> (opens in a new tab)</span>
</a>
