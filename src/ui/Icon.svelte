<script lang="ts">
  import { ICONS, type IconName } from './lineIcons';

  interface Props {
    name: IconName;
    /** Drawn size in CSS pixels. */
    size?: number;
  }

  let { name, size = 18 }: Props = $props();
</script>

<!-- Decorative: the control that holds it carries the name. -->
<svg
  class="icon"
  viewBox="0 0 24 24"
  width={size}
  height={size}
  aria-hidden="true"
  focusable="false"
>
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- constant markup from ICONS above -->
  {@html ICONS[name]}
</svg>

<style>
  .icon {
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
