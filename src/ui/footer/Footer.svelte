<script lang="ts">
  import type { Component } from 'svelte';
  import { version } from '../../../package.json';
  import { NAME, REPO_URL } from '../../brand/site';
  import Sheet, { type SheetSection } from '../Sheet.svelte';
  import type { IconName } from '../lineIcons';
  import AccessibilityStatement from './content/AccessibilityStatement.svelte';
  import Changelog from './content/Changelog.svelte';
  import CookiePolicy from './content/CookiePolicy.svelte';
  import Credits from './content/Credits.svelte';
  import PrivacyPolicy from './content/PrivacyPolicy.svelte';
  import TermsAndConditions from './content/TermsAndConditions.svelte';

  interface FooterItem {
    key: string;
    label: string;
    /** The modal's title, when it is not the label. */
    title?: string;
    closeLabel: string;
    icon: IconName;
    body: Component;
  }

  const items: FooterItem[] = [
    {
      key: 'version',
      label: `Version: ${version}`,
      title: 'Changelog',
      closeLabel: 'Close changelog',
      icon: 'changelog',
      body: Changelog,
    },
    {
      key: 'credits',
      label: 'Credits',
      closeLabel: 'Close credits',
      icon: 'credits',
      body: Credits,
    },
    {
      key: 'privacy',
      label: 'Privacy policy',
      closeLabel: 'Close privacy policy',
      icon: 'privacy',
      body: PrivacyPolicy,
    },
    {
      key: 'terms',
      label: 'Terms and conditions',
      closeLabel: 'Close terms and conditions',
      icon: 'terms',
      body: TermsAndConditions,
    },
    {
      key: 'cookies',
      label: 'Cookie policy',
      closeLabel: 'Close cookie policy',
      icon: 'cookies',
      body: CookiePolicy,
    },
    {
      key: 'accessibility',
      label: 'Accessibility',
      title: 'Accessibility statement',
      closeLabel: 'Close accessibility statement',
      icon: 'accessibility',
      body: AccessibilityStatement,
    },
  ];

  let openKey: string | null = $state(null);
  /** The tab shown, kept while the sheet closes so it closes on what it showed. */
  let shown: string = $state('version');

  /** The documents as tabs of one sheet: in it, the version's tab is simply "Changelog". */
  const sections: SheetSection[] = items.map((item) => ({
    id: item.key,
    label: item.key === 'version' ? 'Changelog' : item.label,
    title: item.title ?? item.label,
    closeLabel: item.closeLabel,
    icon: item.icon,
  }));
  const Body = $derived(items.find((item) => item.key === shown)!.body);

  function show(key: string): void {
    shown = key;
    openKey = key;
  }
</script>

<!--
  The footer under the map, on every page, like Lookout's: "Website design" opens the source on
  GitHub in a new tab; every other item, the version first, opens its information in a modal.
  It sits in the page flow, below the map, so it never covers focused content (WCAG 2.4.11).
-->
<footer class="footer">
  <nav aria-label={`About ${NAME}`}>
    <ul class="footer__list">
      <li>
        <a
          class="footer__link"
          href={REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="footer-source"
        >
          <svg class="footer__icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path
              d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z"
            />
          </svg>
          Website design<span class="visually-hidden"> (source on GitHub, opens in a new tab)</span>
        </a>
      </li>
      <li>
        <!-- The landing page: a page of its own, so `base` keeps it working in PR previews. -->
        <a
          class="footer__link"
          href={`${import.meta.env.BASE_URL}about/`}
          data-testid="footer-about"
        >
          About
        </a>
      </li>
      {#each items as item (item.key)}
        <li>
          <button
            type="button"
            class="footer__link"
            aria-haspopup="dialog"
            data-testid={`footer-${item.key}`}
            onclick={() => show(item.key)}
          >
            {item.label}
          </button>
        </li>
      {/each}
    </ul>
  </nav>
  <Sheet
    open={openKey !== null}
    {sections}
    active={shown}
    navLabel={`About ${NAME}`}
    testid="about-sheet"
    onselect={show}
    onclose={() => (openKey = null)}
  >
    <Body />
  </Sheet>
</footer>

<style>
  .footer {
    position: relative;
    z-index: 1;
    padding: 4px max(16px, env(safe-area-inset-right)) max(4px, env(safe-area-inset-bottom))
      max(16px, env(safe-area-inset-left));
    border-block-start: 1px solid var(--panel-border);
    background: var(--surface);
    color: var(--text-muted);
    font-size: 0.875rem;
  }

  .footer__list {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .footer__link {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-block-size: 44px;
    padding: 0 10px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--text-muted);
    font: inherit;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
  }

  .footer__link:hover {
    background: none;
    color: var(--text);
    text-decoration: underline;
    text-underline-offset: 0.2em;
  }

  .footer__icon {
    inline-size: 1em;
    block-size: 1em;
    fill: currentColor;
  }

  /* Short screens, such as a phone on its side: a compact footer leaves the map its room. */
  @media (max-height: 30rem) {
    .footer__link {
      min-block-size: 32px;
    }
  }
</style>
