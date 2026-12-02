<script lang="ts">
  import { NAME, REPO_URL } from '../../../brand/site';
  import External from '../External.svelte';
  import { UPDATED } from './updated';
</script>

<div class="prose">
  <p class="policy-updated">{UPDATED}</p>

  <h3>Playing {NAME}</h3>
  <p>
    {NAME} is free to play, with no account, purchase or advertising. By using this site you agree to
    these terms.
  </p>

  <h3>Open source</h3>
  <p>
    The code is open source under the <External href={`${REPO_URL}/blob/main/LICENSE`}>
      MIT licence
    </External>: you may use, copy, change and share it under that licence’s terms. The art is
    licensed separately, as listed in <External href={`${REPO_URL}/blob/main/docs/ASSETS.md`}>
      docs/ASSETS.md
    </External>.
  </p>

  <h3>Work in progress</h3>
  <p>
    The game is in early development. Features, balance and the map generator change between
    versions, and a city may not carry over from one version to the next.
  </p>

  <h3>No warranty</h3>
  <p>
    {NAME} is provided as it is, without warranty of any kind. Its author is not liable for any loss arising
    from its use, to the extent the law allows.
  </p>

  <h3>Changes</h3>
  <p>These terms may change with new versions; the date above says when they last did.</p>
</div>
