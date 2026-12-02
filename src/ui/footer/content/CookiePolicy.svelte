<script lang="ts">
  import { NAME } from '../../../brand/site';
  import { UPDATED } from './updated';
</script>

<div class="prose">
  <p class="policy-updated">{UPDATED}</p>

  <h3>No cookies</h3>
  <p>
    {NAME} sets no cookies. Nothing is used for analytics, tracking or advertising, and there are no third-party
    cookies.
  </p>

  <h3>What is kept in your browser</h3>
  <p>
    So that the game remembers your choices between visits, it keeps a few small items in this
    browser’s local storage, and your saved cities in its IndexedDB storage. They stay on your
    device, are never sent anywhere, and are only read by this site:
  </p>
  <ul>
    <li>
      <code>city-builder:settings</code>: your settings (interface size, colour mode and theme,
      reduced motion, edge-scroll, any keys you rebound, and whether the welcome page shows before a
      new city).
    </li>
    <li>
      <code>city-builder:volumes</code>: your volume sliders, and whether sound effects are switched
      on or off.
    </li>
    <li>
      <code>city-builder:tutorial-done</code>: that you finished or closed the first-city guide, so
      it opens by itself only the first time you play. You can open it again from Settings.
    </li>
    <li>
      <code>city-builder:layout</code>: where you have dragged each panel (the view options,
      information panel, notifications, top bar and the rest), the size you have resized any panel
      or menu to by dragging its corner or edge, which panels you have closed or opened (the tool
      menu, view options and information panel), and whether the information panel opens by itself
      when something cannot be built. Earlier versions kept the view options’ closed state in
      <code>city-builder:view-options-closed</code>; it is read once and then removed.
    </li>
    <li>
      <code>city-builder:explorer</code>: how you dressed your Explorer for Explore (the Figure, and
      the style and colours of each part of the Outfit), so the same Explorer appears in every city.
    </li>
    <li>
      The <code>city-builder</code> IndexedDB database: the cities you save, and the autosave written
      every three months and when you leave the tab, so you can carry on where you left off. Each holds
      the city itself, its name and when it was saved.
    </li>
  </ul>
  <p>
    All of these are needed for features you choose to use, so they need no consent and there is no
    banner to dismiss. They are kept until you delete them: delete a save in the save and load
    dialog, put the panels back where they started, at their usual size, with
    <strong>Reset panel positions and sizes</strong> in Settings, or clear this site’s data in your browser
    to remove everything. The game then starts afresh, with the default settings and the first-city guide.
  </p>

  <h3>What else your browser may keep</h3>
  <p>
    Your browser caches the site’s files (its code, sprites and icons) so that it loads faster next
    time. That cache holds nothing about you, and clearing this site’s data in your browser removes
    it.
  </p>

  <h3>If this changes</h3>
  <p>This policy will list anything new the game keeps in your browser before it ships.</p>
</div>
