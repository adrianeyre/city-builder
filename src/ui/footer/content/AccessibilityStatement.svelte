<script lang="ts">
  import { NAME, REPO_URL } from '../../../brand/site';
  import External from '../External.svelte';
</script>

<div class="prose">
  <p class="policy-updated">Last reviewed: 26 November 2026</p>

  <div class="status-box">
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"
      />
      <path d="m9 12 2 2 4-4" />
    </svg>
    <p>
      <strong>Conformance status:</strong>
      {NAME} is built to meet the Web Content Accessibility Guidelines (WCAG) 2.2 at
      <strong>Level AA</strong>, with the limitations of a game map listed below.
    </p>
  </div>

  <h3>What we have done</h3>
  <ul>
    <li>
      <strong>Keyboard access</strong> — every button, option and dialog works with a keyboard
      alone, with a clear focus outline that nothing covers. The map pans with
      <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or the arrow keys, zooms with <kbd>E</kbd>
      and
      <kbd>Q</kbd>, and every tool and speed has a key; shortcuts pause while a dialog is open.
    </li>
    <li>
      <strong>No dragging needed</strong> — the pan buttons move the map one step per click or tap, and
      a single click places or removes one tile of road.
    </li>
    <li>
      <strong>Screen readers</strong> — the page has landmarks and a main heading, every control has a
      name that starts with the words you see, and loading and errors are announced.
    </li>
    <li>
      <strong>Colour and contrast</strong> — text has at least 4.5:1 contrast with its background, and
      control outlines, focus outlines and meters at least 3:1, in every theme. Settings offer light and
      dark modes (following your device by default) and six themes, including High contrast. Selected
      tools and speeds are shown by more than colour alone.
    </li>
    <li>
      <strong>Target sizes</strong> — every control is at least 24 by 24 pixels, and the footer and dialog
      buttons 44 or more.
    </li>
    <li>
      <strong>Zoom and reflow</strong> — the controls and footer wrap to fit screens 320 pixels wide and
      text zoomed to 200%, without scrolling sideways.
    </li>
    <li>
      <strong>Motion</strong> — dialogs fade in only when your device allows motion, and the
      simulation can be paused at any time with the pause button or <kbd>Space</kbd>.
    </li>
    <li>
      <strong>Checked automatically</strong> — the page and every footer dialog are checked with the axe-core
      accessibility engine in a real browser on every change, in every theme, light and dark.
    </li>
  </ul>

  <h3>Known limitations</h3>
  <ul>
    <li>
      The map is a picture drawn with WebGL. Screen readers hear the tile under the pointer and the
      date, but not the layout of the city.
    </li>
    <li>
      Roads are placed and bulldozed with a pointer (mouse, pen or touch). A keyboard tile cursor is
      planned.
    </li>
  </ul>

  <h3>Feedback</h3>
  <p>
    If something is hard to use, please <External href={`${REPO_URL}/issues`}>
      open an issue on GitHub
    </External> saying what you were trying to do, and with which browser and assistive technology.
  </p>
</div>
