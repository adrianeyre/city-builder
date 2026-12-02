/**
 * Reads CHANGELOG.md (Keep a Changelog format) into data the Changelog modal renders as text,
 * so nothing from the file is ever inserted as HTML. Only what the file uses is understood:
 * `## [version] - date` releases, `### Group` headings, `- ` items (with wrapped lines) and
 * `inline code`.
 */
export type Segment = { readonly text: string; readonly code: boolean };

export interface ChangelogGroup {
  readonly title: string;
  readonly items: readonly (readonly Segment[])[];
}

export interface Release {
  readonly version: string;
  readonly date: string | null;
  readonly groups: readonly ChangelogGroup[];
}

const RELEASE = /^##\s+\[?([^\]\s]+)\]?(?:\s+-\s+(\S+))?/;
const GROUP = /^###\s+(.+)$/;
const ITEM = /^[-*]\s+(.+)$/;

/** Splits `a `b` c` into plain and code segments. */
export function segments(text: string): Segment[] {
  return text
    .split('`')
    .map((part, index) => ({ text: part, code: index % 2 === 1 }))
    .filter((segment) => segment.text !== '');
}

export function parseChangelog(markdown: string): Release[] {
  const releases: { version: string; date: string | null; groups: ChangelogGroup[] }[] = [];
  let group: { title: string; items: string[] } | null = null;
  const flush = () => {
    const release = releases.at(-1);
    if (release && group && group.items.length > 0) {
      release.groups.push({ title: group.title, items: group.items.map(segments) });
    }
    group = null;
  };

  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim();
    const release = RELEASE.exec(line);
    if (release && !line.startsWith('###')) {
      flush();
      releases.push({ version: release[1] ?? '', date: release[2] ?? null, groups: [] });
      continue;
    }
    const heading = GROUP.exec(line);
    if (heading) {
      flush();
      group = { title: heading[1] ?? '', items: [] };
      continue;
    }
    const current: { title: string; items: string[] } | null = group;
    if (!current) continue;
    const item = ITEM.exec(line);
    if (item) current.items.push(item[1] ?? '');
    else if (line !== '' && current.items.length > 0) {
      // A wrapped item continues on the next line.
      current.items[current.items.length - 1] += ` ${line}`;
    }
  }
  flush();
  return releases.filter((release) => release.groups.length > 0);
}
