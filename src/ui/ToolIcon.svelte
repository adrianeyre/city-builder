<script lang="ts">
  /**
   * A tool's 3D icon (`src/ui/icons.ts`) at a given size, or its emoji when there is no render.
   * Decorative: the button around it carries the name.
   */
  import { iconImage } from './icons';

  interface Props {
    /** Icon name: a tool id, `bridge-<kebab id>` or `underground`. */
    name: string;
    /** Fallback emoji. */
    emoji?: string;
    /** Rendered size in CSS px. */
    size?: number;
    /** Fetch only when shown (icons inside a closed menu), so they stay out of the first load. */
    lazy?: boolean;
  }

  const { name, emoji = '', size = 40, lazy = false }: Props = $props();
  const image = $derived(iconImage(name));
</script>

{#if image}
  <img
    class="tool-icon"
    src={image.src}
    srcset={image.srcset}
    width={size}
    height={size}
    alt=""
    loading={lazy ? 'lazy' : 'eager'}
    aria-hidden="true"
    draggable="false"
    data-icon={name}
  />
{:else}
  <span class="tool-emoji" style:font-size={`${Math.round(size * 0.55)}px`} aria-hidden="true">
    {emoji}
  </span>
{/if}

<style>
  .tool-icon {
    display: block;
    flex: none;
    object-fit: contain;
    /* A soft lift so pale models (white render, ice) still separate from light panels. */
    filter: drop-shadow(0 1px 1px rgb(0 0 0 / 0.25));
    user-select: none;
  }
  .tool-emoji {
    display: inline-block;
    flex: none;
    line-height: 1;
    text-align: center;
  }
</style>
