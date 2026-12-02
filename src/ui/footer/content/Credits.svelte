<script lang="ts">
  import icon from '../../../brand/icon.svg';
  import { AUTHOR, NAME, REPO_URL } from '../../../brand/site';
  import External from '../External.svelte';

  interface Credit {
    name: string;
    what: string;
    licence: string;
    href: string;
  }

  /** What the game is built with, grouped by the part of it each one does. */
  const groups: { title: string; credits: Credit[] }[] = [
    {
      title: 'The game',
      credits: [
        {
          name: 'PixiJS',
          what: 'Draws the isometric map with WebGL',
          licence: 'MIT',
          href: 'https://pixijs.com',
        },
        {
          name: 'Svelte',
          what: 'The controls around the map',
          licence: 'MIT',
          href: 'https://svelte.dev',
        },
        {
          name: 'Lucide',
          what: 'The line icons in the menus and top bar',
          licence: 'ISC',
          href: 'https://lucide.dev',
        },
      ],
    },
    {
      title: 'Build and test',
      credits: [
        { name: 'Vite', what: 'Builds the site', licence: 'MIT', href: 'https://vite.dev' },
        {
          name: 'TypeScript',
          what: 'The language it is written in',
          licence: 'Apache-2.0',
          href: 'https://www.typescriptlang.org',
        },
        {
          name: 'Vitest',
          what: 'Unit and simulation tests',
          licence: 'MIT',
          href: 'https://vitest.dev',
        },
        {
          name: 'fast-check',
          what: 'Property-based tests',
          licence: 'MIT',
          href: 'https://fast-check.dev',
        },
        {
          name: 'Playwright',
          what: 'Browser tests',
          licence: 'Apache-2.0',
          href: 'https://playwright.dev',
        },
        {
          name: 'axe-core',
          what: 'Automated accessibility checks',
          licence: 'MPL-2.0',
          href: 'https://github.com/dequelabs/axe-core',
        },
        {
          name: 'sharp',
          what: 'Renders the sprites and icons',
          licence: 'Apache-2.0',
          href: 'https://sharp.pixelplumbing.com',
        },
        { name: 'ESLint', what: 'Linting', licence: 'MIT', href: 'https://eslint.org' },
        { name: 'Prettier', what: 'Formatting', licence: 'MIT', href: 'https://prettier.io' },
      ],
    },
  ];
</script>

<div class="prose">
  <section class="creator" aria-labelledby="credits-creator">
    <img src={icon} alt="" width="56" height="56" />
    <div>
      <h3 id="credits-creator">{AUTHOR.name}</h3>
      <p>Created, designed and built {NAME}.</p>
      <p><External href={AUTHOR.url}>{AUTHOR.name} on GitHub</External></p>
    </div>
  </section>

  <h3>Art</h3>
  <p>
    The buildings, roads, bridges, vehicles, trees and terrain are original 3D models made for this
    game and rendered in Blender, dedicated to the public domain under CC0 1.0. Every asset and its
    licence is listed in
    <External href={`${REPO_URL}/blob/main/docs/ASSETS.md`}>docs/ASSETS.md</External>.
  </p>

  <p>{NAME} is built on open-source software. Thank you to everyone who makes it.</p>
  {#each groups as group (group.title)}
    <section aria-labelledby={`credits-${group.title}`}>
      <h3 id={`credits-${group.title}`}>{group.title}</h3>
      <ul class="credits">
        {#each group.credits as credit (credit.name)}
          <li>
            <span>
              <External href={credit.href}>{credit.name}</External>
              <span class="muted">{credit.what}</span>
            </span>
            <span class="credits__licence">
              <span class="visually-hidden">Licence: </span>{credit.licence}
            </span>
          </li>
        {/each}
      </ul>
    </section>
  {/each}
</div>
