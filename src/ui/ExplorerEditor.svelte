<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { getGame } from './context';
  import ColourChoice from './ColourChoice.svelte';
  import Icon from './Icon.svelte';
  import {
    colourName,
    hairStylesFor,
    hiddenParts,
    loadLook,
    randomLook,
    resolveLook,
    saveLook,
    withFigure,
    wornStyle,
    type ExplorerLook,
    type ResolvedLook,
  } from '../explore/look';
  import {
    ACCESSORY_SLOTS,
    FACE_FEATURES,
    OPTIONAL_SLOTS,
    OUTFIT_SLOTS,
    type ExplorerManifest,
    type FaceFeature,
    type GarmentSlot,
    type OutfitSlot,
  } from '../explore/manifest';
  import type { ExplorerPreview } from '../explore/preview';

  /**
   * Choosing the Explorer (#110): the Figure and its skin colour, the hair style and colour, the
   * face (eyes and eye colour, brows, nose, mouth, facial hair, glasses, details), a style and
   * colours for each garment (top, bottom, shoes, headwear), accessories (earrings, neckwear, a
   * bag, something on the wrist, gloves), and an item to hold, while a 3D preview turns slowly
   * (close up on the head while hair and the face are being chosen). Random tries on a random
   * look, which the player then keeps or discards. A per-player preference kept in this browser
   * (the same Explorer in every city): never part of a save, and never a Command. Shown in the
   * Explorer panel (beside the Explorer pin, or with O in Explore) and in the City menu's
   * Explorer tab.
   */
  const game = getGame();
  const gameStore = game.store;

  export type ExplorerPart = 'figure' | 'hair' | 'face' | GarmentSlot | 'accessories' | 'held';

  interface Props {
    /** The part being chosen: the Figure, hair, face, a garment, accessories or the held item. */
    active: ExplorerPart;
  }
  let { active }: Props = $props();

  let look = $state<ExplorerLook>(loadLook());
  let art = $state<ExplorerManifest | null>(null);
  let status = $state<'loading' | 'ready' | 'missing'>('loading');
  let preview: ExplorerPreview | null = null;

  const reduceMotion = $derived(
    $gameStore.settings.reducedMotion === 'on' ||
      ($gameStore.settings.reducedMotion === 'system' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches),
  );

  onMount(() => {
    void (async () => {
      const { ExplorerPreview } = await import('../explore/preview');
      const p = new ExplorerPreview(`${import.meta.env.BASE_URL}explore/`, reduceMotion);
      preview = p;
      const ok = await p.init();
      if (preview !== p) return;
      art = p.art;
      status = ok ? 'ready' : 'missing';
      if (ok && art) {
        look = resolveLook(look, art);
        void p.setLook(look);
        attachPreview();
      }
    })();
  });

  onDestroy(() => {
    preview?.dispose();
    preview = null;
  });

  /** How the preview frames the Explorer for each part. */
  function framing(part: ExplorerPart): 'body' | 'head' | 'face' {
    return part === 'face' ? 'face' : part === 'hair' ? 'head' : 'body';
  }

  let slot: HTMLElement | null = null;
  /** Puts the one preview canvas into the shown tab (tabs are rebuilt as they change). */
  function previewSlot(node: HTMLElement): { destroy(): void } {
    slot = node;
    attachPreview();
    return {
      destroy: () => {
        if (slot === node) slot = null;
      },
    };
  }
  function attachPreview(): void {
    if (!preview || !slot || status !== 'ready') return;
    slot.appendChild(preview.canvas);
    preview.start();
    preview.focus(framing(active));
  }

  // Close up on the head while hair or the face is being chosen.
  $effect(() => {
    // Read the part first: while the preview is still loading it is null, and the effect must
    // still depend on `active` to run again when the tab changes.
    const target = framing(active);
    preview?.focus(target);
  });

  const FEATURE_LABEL: Readonly<Record<FaceFeature, string>> = {
    eyes: 'Eyes',
    brows: 'Eyebrows',
    nose: 'Nose',
    mouth: 'Mouth',
    beard: 'Facial hair',
    glasses: 'Glasses',
    details: 'Details',
    earrings: 'Earrings',
  };
  /** The face tab's features (earrings are chosen with the accessories). */
  const FACE_TAB = FACE_FEATURES.filter((f) => f !== 'earrings');
  const SLOT_LABEL: Readonly<Record<OutfitSlot, string>> = {
    top: 'Top',
    bottom: 'Bottom',
    shoes: 'Shoes',
    headwear: 'Headwear',
    neckwear: 'Neckwear',
    bag: 'Bag',
    wrist: 'Wrist',
    gloves: 'Gloves',
  };
  /** Option lists longer than this scroll in a box of their own, keeping the preview in view. */
  const LONG_LIST = 12;

  /**
   * The look kept before the player pressed Random, while they decide whether to keep a random
   * one: Random only tries a look on, and Keep or Discard settles it.
   */
  let beforeRandom = $state<ExplorerLook | null>(null);

  function show(next: ExplorerLook): void {
    look = art ? resolveLook(next, art) : next;
    void preview?.setLook(look);
  }

  function update(next: ExplorerLook): void {
    // Changing anything by hand keeps the random look being tried and builds on it.
    beforeRandom = null;
    show(next);
    saveLook(look);
  }

  /** A new Figure comes with its own skin, hair, eyes and face; the Outfit and item stay. */
  function setFigure(id: string): void {
    update(withFigure(look, id));
  }

  function setFace(feature: FaceFeature, choice: string | null): void {
    update({ ...look, face: { ...look.face, [feature]: choice } });
  }

  function setSlot(s: OutfitSlot, patch: Partial<ExplorerLook['slots'][OutfitSlot]>): void {
    update({ ...look, slots: { ...look.slots, [s]: { ...look.slots[s], ...patch } } });
  }

  /** Tries on a random look (pressed again, another), without saving it yet. */
  function surprise(): void {
    if (!art) return;
    beforeRandom ??= look;
    show(randomLook(art));
  }

  /** Keeps the random look being tried. */
  function keepRandom(): void {
    beforeRandom = null;
    saveLook(look);
  }

  /** Goes back to the look from before Random. */
  function discardRandom(): void {
    if (!beforeRandom) return;
    const back = beforeRandom;
    beforeRandom = null;
    show(back);
  }

  /**
   * Settles the editor as it closes and gives the look to dress the Explorer in. A random look
   * still on trial is discarded: only a kept look is saved.
   */
  export function finish(): ExplorerLook {
    if (beforeRandom) discardRandom();
    return $state.snapshot(look) as ExplorerLook;
  }

  const resolved = $derived<ResolvedLook | null>(art ? resolveLook(look, art) : null);
  const heldName = $derived(art?.held.find((h) => h.id === look.held)?.name ?? 'Nothing');
  const currentSlot = $derived(
    (OUTFIT_SLOTS as readonly string[]).includes(active) ? (active as GarmentSlot) : null,
  );
  const hairStyles = $derived(art && resolved ? hairStylesFor(art, resolved.figure) : []);
  const hidden = $derived(art ? hiddenParts(look, art) : new Set<string>());
  const accessorySlots = $derived(
    art ? ACCESSORY_SLOTS.filter((s) => art!.slots[s].length > 0) : [],
  );
  const palette = $derived(
    art?.palette.length
      ? art.palette
      : ['#2f6fb5', '#d33b2c', '#3e9a52', '#f2c230', '#2a2c30', '#f2f2ee'],
  );

  /** Why a slot or face feature is not shown: the worn style that covers it. */
  function coveredBy(part: string): string | null {
    if (!art || !hidden.has(part)) return null;
    for (const s of [...OUTFIT_SLOTS, ...ACCESSORY_SLOTS]) {
      const style = wornStyle(look, art, s);
      if (style?.covers.includes(part)) return style.name;
    }
    return null;
  }
</script>

{#snippet options(
  name: string,
  testid: string,
  list: readonly { id: string; name: string }[],
  chosen: string | null,
  onpick: (id: string | null) => void,
  none: string | null,
)}
  <div class="cards" class:scroll={list.length > LONG_LIST}>
    {#if none !== null}
      <label class="card">
        <input
          type="radio"
          {name}
          checked={chosen === null}
          onchange={() => onpick(null)}
          data-testid={`${testid}-none`}
        />
        <span>{none}</span>
      </label>
    {/if}
    {#each list as choice (choice.id)}
      <label class="card">
        <input
          type="radio"
          {name}
          value={choice.id}
          checked={chosen === choice.id}
          onchange={() => onpick(choice.id)}
          data-testid={`${testid}-${choice.id}`}
        />
        <span>{choice.name}</span>
      </label>
    {/each}
  </div>
{/snippet}

{#snippet colours(s: OutfitSlot, label: string)}
  {@const style = art ? wornStyle(look, art, s) : undefined}
  {#if style && style.tints.length > 0}
    <fieldset>
      <legend>{label}</legend>
      <div class="swatches">
        {#each palette as colour (colour)}
          <label class="swatch" title={colourName(colour)}>
            <input
              type="radio"
              name={`explorer-${s}-colour`}
              value={colour}
              checked={look.slots[s].colour === colour}
              onchange={() => setSlot(s, { colour })}
              aria-label={`${label}: ${colourName(colour)}`}
            />
            <span style:background={colour}></span>
          </label>
        {/each}
      </div>
    </fieldset>
    {#if style.tints.length > 1}
      <fieldset>
        <legend>{label === 'Colour' ? 'Trim colour' : `${label} trim`}</legend>
        <div class="swatches">
          {#each palette as colour (colour)}
            <label class="swatch" title={colourName(colour)}>
              <input
                type="radio"
                name={`explorer-${s}-trim`}
                value={colour}
                checked={look.slots[s].trim === colour}
                onchange={() => setSlot(s, { trim: colour })}
                aria-label={`Trim ${colourName(colour)}`}
              />
              <span style:background={colour}></span>
            </label>
          {/each}
        </div>
      </fieldset>
    {/if}
  {/if}
{/snippet}

{#snippet coverNote(part: string)}
  {@const by = coveredBy(part)}
  {#if by}
    <p class="hint covered" role="status">Hidden under the {by.toLowerCase()}.</p>
  {/if}
{/snippet}

<div class="explorer" data-explore-panel>
  <div class="stage">
    <div class="preview" use:previewSlot aria-hidden="true"></div>
    {#if status === 'loading'}
      <p class="note" role="status">Loading the Explorer…</p>
    {:else if status === 'missing'}
      <p class="note" role="status">The Explorer's 3D models are not available.</p>
    {/if}
    <button
      type="button"
      class="surprise"
      onclick={surprise}
      disabled={status !== 'ready'}
      data-testid="explorer-random"
    >
      <Icon name="shuffle" />
      {beforeRandom ? 'Another' : 'Random'}
    </button>
    {#if beforeRandom}
      <div
        class="trial"
        role="group"
        aria-label="Keep this random look?"
        data-testid="explorer-random-choice"
      >
        <span class="trial-text" role="status">Keep this look?</span>
        <button type="button" class="keep" onclick={keepRandom} data-testid="explorer-random-keep">
          Keep
        </button>
        <button type="button" onclick={discardRandom} data-testid="explorer-random-discard">
          Discard
        </button>
      </div>
    {/if}
  </div>

  {#if art && resolved && status === 'ready'}
    {#if active === 'figure'}
      <fieldset>
        <legend>Figure</legend>
        {@render options(
          'explorer-figure',
          'explorer-figure',
          art.figures,
          look.figure,
          (id) => {
            if (id) setFigure(id);
          },
          null,
        )}
      </fieldset>
      <p class="hint">
        Choosing a Figure starts from its own skin, hair and face; change any of them below and on
        the Hair and Face tabs.
      </p>
      <ColourChoice
        legend="Skin colour"
        name="explorer-skin"
        colours={art.skinTones}
        value={resolved.skin}
        onchange={(skin) => update({ ...look, skin })}
        testid="explorer-skin"
      />
      {#if hairStyles.length === 0}
        <ColourChoice
          legend="Hair colour"
          name="explorer-hair"
          colours={art.hairColours}
          value={resolved.hair}
          onchange={(hair) => update({ ...look, hair })}
          testid="explorer-hair"
        />
      {/if}
      <p class="hint">
        Your Explorer is the same in every city, and is kept in this browser only: it is not part of
        any save.
      </p>
    {:else if active === 'hair'}
      {#if hairStyles.length > 0}
        <fieldset>
          <legend>Hair style</legend>
          {@render options(
            'explorer-hair-style',
            'explorer-hair-style',
            hairStyles,
            resolved.hairStyle,
            (id) => update({ ...look, hairStyle: id }),
            null,
          )}
        </fieldset>
        {#if resolved.slots.headwear.style !== null && wornStyle(look, art, 'headwear')?.hair === 'none'}
          <p class="hint covered" role="status">
            Hidden under the {wornStyle(look, art, 'headwear')?.name.toLowerCase()}.
          </p>
        {/if}
      {:else}
        <p class="hint">Each Figure comes with its own hair style.</p>
      {/if}
      <ColourChoice
        legend="Hair colour"
        name="explorer-hair"
        colours={art.hairColours}
        value={resolved.hair}
        onchange={(hair) => update({ ...look, hair })}
        testid="explorer-hair"
      />
    {:else if active === 'face'}
      {#each FACE_TAB as feature (feature)}
        {#if art.face[feature].length > 0}
          <fieldset>
            <legend>{FEATURE_LABEL[feature]}</legend>
            {@render options(
              `explorer-face-${feature}`,
              `explorer-face-${feature}`,
              art.face[feature],
              resolved.face[feature],
              (id) => setFace(feature, id),
              art.optionalFace.has(feature) ? 'None' : null,
            )}
          </fieldset>
          {#if feature === 'eyes'}
            <ColourChoice
              legend="Eye colour"
              name="explorer-eye-colour"
              colours={art.eyeColours}
              value={resolved.eyeColour}
              onchange={(eyeColour) => update({ ...look, eyeColour })}
              testid="explorer-eye-colour"
            />
          {/if}
        {/if}
      {/each}
    {:else if active === 'accessories'}
      {#if art.face.earrings.length > 0}
        <fieldset>
          <legend>Earrings</legend>
          {@render options(
            'explorer-face-earrings',
            'explorer-face-earrings',
            art.face.earrings,
            resolved.face.earrings,
            (id) => setFace('earrings', id),
            'None',
          )}
        </fieldset>
        {@render coverNote('earrings')}
      {/if}
      {#each accessorySlots as s (s)}
        <fieldset>
          <legend>{SLOT_LABEL[s]}</legend>
          {@render options(
            `explorer-${s}`,
            `explorer-${s}`,
            art.slots[s],
            resolved.slots[s].style,
            (id) => setSlot(s, { style: id }),
            'None',
          )}
        </fieldset>
        {@render coverNote(s)}
        {@render colours(s, `${SLOT_LABEL[s]} colour`)}
      {:else}
        {#if art.face.earrings.length === 0}
          <p class="hint">No accessories are available.</p>
        {/if}
      {/each}
    {:else if active === 'held'}
      <fieldset>
        <legend>In the right hand</legend>
        {@render options(
          'explorer-held',
          'explorer-held',
          art.held,
          look.held,
          (id) => update({ ...look, held: id }),
          'Nothing',
        )}
      </fieldset>
      <p class="hint" aria-live="polite">Holding: {heldName}.</p>
    {:else if currentSlot}
      <fieldset>
        <legend>Style</legend>
        {@render options(
          `explorer-${currentSlot}`,
          'explorer-style',
          art.slots[currentSlot],
          resolved.slots[currentSlot].style,
          (id) => setSlot(currentSlot, { style: id }),
          OPTIONAL_SLOTS.has(currentSlot) ? 'None' : null,
        )}
      </fieldset>
      {@render coverNote(currentSlot)}
      {@render colours(currentSlot, 'Colour')}
    {/if}
  {/if}
</div>

<style>
  .explorer {
    display: grid;
    gap: 18px;
    padding-block-start: 8px;
  }
  .stage {
    position: relative;
    block-size: min(22rem, 42vh);
    border-radius: var(--radius-lg);
    background: radial-gradient(
      120% 80% at 50% 20%,
      color-mix(in srgb, var(--accent) 12%, var(--surface-raised)),
      var(--surface-raised)
    );
    border: 1px solid var(--panel-border);
    overflow: hidden;
  }
  .preview {
    position: absolute;
    inset: 0;
  }
  .preview :global(canvas) {
    display: block;
    inline-size: 100%;
    block-size: 100%;
  }
  .note {
    position: absolute;
    inset: auto 0 50% 0;
    margin: 0;
    text-align: center;
    color: var(--text-muted);
  }
  .surprise {
    position: absolute;
    right: 12px;
    bottom: 12px;
    display: inline-flex;
    gap: 8px;
    align-items: center;
    min-block-size: 40px;
    padding: 0 14px;
    font-weight: 600;
  }
  .trial {
    position: absolute;
    left: 12px;
    bottom: 12px;
    display: inline-flex;
    gap: 8px;
    align-items: center;
    padding: 4px 4px 4px 12px;
    border-radius: var(--radius-lg);
    background: color-mix(in srgb, var(--surface) 88%, transparent);
    border: 1px solid var(--panel-border);
    box-shadow: 0 2px 10px rgb(0 0 0 / 0.12);
  }
  .trial-text {
    font-weight: 600;
    white-space: nowrap;
  }
  .trial button {
    min-block-size: 36px;
    padding: 0 12px;
    font-weight: 600;
  }
  .trial .keep {
    background: var(--accent);
    color: var(--on-accent);
    border-color: transparent;
  }
  fieldset {
    margin: 0;
    padding: 0;
    border: 0;
  }
  legend {
    margin-block-end: 8px;
    font-weight: 650;
  }
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr));
    gap: 6px;
  }
  /* A long list scrolls in a box of its own, so the preview stays in view. */
  .cards.scroll {
    max-block-size: 15.5rem;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 3px;
    margin: -3px;
    scrollbar-gutter: stable;
  }
  .card {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    min-block-size: 40px;
    padding: 4px 10px;
    line-height: 1.2;
    border: 1px solid var(--panel-border-strong);
    border-radius: var(--radius-md);
    background: var(--control-bg);
    cursor: pointer;
  }
  .card:has(input:checked) {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
    font-weight: 650;
  }
  .card input {
    accent-color: var(--accent);
  }
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .swatch {
    position: relative;
    display: grid;
    place-items: center;
    inline-size: 40px;
    block-size: 40px;
    cursor: pointer;
  }
  .swatch input {
    position: absolute;
    inset: 0;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }
  .swatch span {
    inline-size: 32px;
    block-size: 32px;
    border-radius: 50%;
    border: 1px solid var(--panel-border-strong);
    box-shadow: inset 0 -3px 6px rgb(0 0 0 / 0.15);
  }
  .swatch input:checked + span {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }
  .swatch input:focus-visible + span {
    outline: 3px solid var(--text);
    outline-offset: 3px;
  }
  .hint {
    margin: 0;
    color: var(--text-muted);
  }
  .hint.covered {
    margin-block-start: -8px;
    font-style: italic;
  }
</style>
