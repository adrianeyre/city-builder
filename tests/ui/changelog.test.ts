import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseChangelog, segments } from '../../src/ui/footer/changelog';

describe('changelog', () => {
  it('reads releases, groups, wrapped items and inline code', () => {
    const releases = parseChangelog(`# Changelog

Intro text with a [link](https://example.com).

## [Unreleased]

### Added

- One \`thing\`
  that wraps.
- Two

## [0.1.0] - 2026-11-26

### Fixed

- Three
`);
    expect(releases).toEqual([
      {
        version: 'Unreleased',
        date: null,
        groups: [
          {
            title: 'Added',
            items: [
              [
                { text: 'One ', code: false },
                { text: 'thing', code: true },
                { text: ' that wraps.', code: false },
              ],
              [{ text: 'Two', code: false }],
            ],
          },
        ],
      },
      {
        version: '0.1.0',
        date: '2026-11-26',
        groups: [{ title: 'Fixed', items: [[{ text: 'Three', code: false }]] }],
      },
    ]);
  });

  it('drops empty releases and groups', () => {
    expect(parseChangelog('## [1.0.0]\n\n### Added\n\n## [0.9.0]\n')).toEqual([]);
  });

  it('keeps markup as text', () => {
    expect(segments('<img src=x onerror=alert(1)>')).toEqual([
      { text: '<img src=x onerror=alert(1)>', code: false },
    ]);
  });

  it('lists the current package version in CHANGELOG.md', () => {
    const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
    const releases = parseChangelog(readFileSync('CHANGELOG.md', 'utf8'));
    expect(releases.map((r) => r.version)).toContain(version);
  });

  it('has each group at most once per release in CHANGELOG.md (the modal keys them by title)', () => {
    for (const release of parseChangelog(readFileSync('CHANGELOG.md', 'utf8'))) {
      const titles = release.groups.map((g) => g.title);
      expect(titles, release.version).toEqual([...new Set(titles)]);
    }
  });
});
