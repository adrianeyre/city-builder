<script lang="ts">
  import { NAME, REPO_URL } from '../../../brand/site';
  import External from '../External.svelte';
  import { UPDATED } from './updated';
</script>

<div class="prose">
  <p class="policy-updated">{UPDATED}</p>

  <h3>The short version</h3>
  <p>
    {NAME} collects nothing about you. There are no accounts, no analytics, no tracking, no advertising
    and no telemetry, and the game sends nothing to its author.
  </p>

  <h3>What the game keeps</h3>
  <p>
    The game runs entirely in your browser. Your city exists only on your device unless you export
    it yourself. Its seed and map size are in the page address, so you can share or bookmark the
    same starting map; nothing else about it leaves your device.
  </p>
  <p>
    Saved cities, your settings, where you have moved the game’s panels and whether you have seen
    the first-city guide are kept in this browser’s storage on your device, and never sent anywhere.
    The cookie policy lists exactly what is kept.
  </p>

  <h3>Who else sees anything</h3>
  <ul>
    <li>
      <strong>GitHub Pages</strong> hosts the site. Like any web server, it receives your IP address
      and browser details to send you the page, and may log them for security. GitHub’s
      <External
        href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement"
      >
        privacy statement
      </External> applies to that.
    </li>
    <li>
      Everything the game loads (its code, sprites and icons) comes from this site. It uses no
      third-party fonts, scripts, embeds or cookies.
    </li>
    <li>
      Links in this footer open GitHub and the credited projects in a new tab, only when you choose
      them; their own privacy policies then apply.
    </li>
  </ul>

  <h3>Your rights</h3>
  <p>
    Because {NAME} holds no personal data, there is nothing to access, correct or delete. If you have
    a question, please <External href={`${REPO_URL}/issues`}>open an issue on GitHub</External>.
  </p>
</div>
