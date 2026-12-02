/**
 * The facts the site states about itself, named once: the <head> in index.html, the web app
 * manifest, the share image and the footer all say the same thing, and tests/brand.test.ts
 * checks that index.html agrees with this file.
 */
export const NAME = 'City Builder';
/** At most 60 characters, so search results show all of it. */
export const TITLE = 'City Builder: a free city-building game in your browser';
/** At most 160 characters, so search results and link previews show all of it. */
export const DESCRIPTION =
  'Zone the land, lay the roads and watch the city decide what gets built. A free, open-source isometric city-building simulation that runs in your browser.';
/** The production origin (public/CNAME), without a trailing slash. */
export const SITE_URL = 'https://city-builder.adrianeyre.co.uk';
export const REPO_URL = 'https://github.com/adrianeyre/city-builder';
export const AUTHOR = { name: 'Adrian Eyre', url: 'https://github.com/adrianeyre' } as const;
export const OG_IMAGE_ALT =
  'City Builder: an isometric city of a glass tower, a red-roofed house and a factory on a block of green land.';

/** Brand colours, kept in step with the SVG sources in this folder. */
export const BRAND = {
  /** The page background behind the map, and the browser chrome. */
  background: '#20303a',
  /** The icon's tile. */
  tile: '#1f3340',
  accent: '#5fb0e6',
  paper: '#eef3f6',
} as const;
