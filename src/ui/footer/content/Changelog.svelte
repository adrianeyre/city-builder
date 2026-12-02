<script lang="ts">
  import changelog from '../../../../CHANGELOG.md?raw';
  import { REPO_URL } from '../../../brand/site';
  import External from '../External.svelte';
  import { parseChangelog } from '../changelog';

  const releases = parseChangelog(changelog);
</script>

<div class="prose">
  {#each releases as release (release.version)}
    <section aria-labelledby={`release-${release.version}`}>
      <h3 id={`release-${release.version}`}>
        {release.version === 'Unreleased' ? 'Coming next' : `Version ${release.version}`}
        {#if release.date}
          <span class="muted">· <time datetime={release.date}>{release.date}</time></span>
        {/if}
      </h3>
      {#each release.groups as group (group.title)}
        <h4>{group.title}</h4>
        <ul>
          {#each group.items as item, index (index)}
            <li>
              {#each item as segment, s (s)}{#if segment.code}<code>
                    {segment.text}
                  </code>{:else}{segment.text}{/if}{/each}
            </li>
          {/each}
        </ul>
      {/each}
    </section>
  {:else}
    <p>This build has no changelog.</p>
  {/each}
  <p class="muted">
    The full history is in <External href={`${REPO_URL}/commits/main`}>
      the commits on GitHub
    </External>.
  </p>
</div>
