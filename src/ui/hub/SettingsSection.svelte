<script lang="ts">
  import { getGame } from '../context';
  import {
    ACTION_LABELS,
    ACTIONS,
    bindingFor,
    buildKeymap,
    describeBinding,
    rebind,
    type Action,
  } from '../../input/keymap';
  import { clampScale, UI_SCALE, type ReducedMotion } from '../settings';
  import { THEME_IDS, THEMES, type ColourMode } from '../themes';
  import type { Volumes } from '../../audio/select';
  import { resetPositions, updateLayout } from '../layout';

  const game = getGame();
  const gameStore = game.store;
  const id = $props.id();

  /**
   * Puts every panel back where it starts at its natural size, and opens the tool menu and view
   * options again.
   */
  function resetLayout(): void {
    resetPositions();
    updateLayout({ toolsOpen: true, viewOptionsOpen: true });
  }

  const keymap = $derived(buildKeymap($gameStore.settings.keys));
  let capturing: Action | null = $state(null);
  let keyProblem: string | null = $state(null);
  let volumes: Volumes = $state(game.audioVolumes);

  function setVolume(channel: 'master' | 'ambient' | 'effects', value: number): void {
    volumes = { ...volumes, [channel]: value / 100 };
    game.setVolumes(volumes);
  }

  function setEffectsOn(on: boolean): void {
    volumes = { ...volumes, effectsOn: on };
    game.setVolumes(volumes);
  }

  function startCapture(action: Action): void {
    capturing = action;
    keyProblem = null;
  }

  function onKeydown(event: KeyboardEvent): void {
    if (!capturing) return;
    if (['Shift', 'Control', 'Meta', 'Alt'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape' && capturing !== 'cancel') {
      capturing = null;
      return;
    }
    const result = rebind($gameStore.settings.keys, capturing, bindingFor(event));
    if ('problem' in result) keyProblem = result.problem;
    else {
      game.updateSettings({ keys: result.overrides });
      keyProblem = null;
    }
    capturing = null;
  }

  const COLOUR_MODES: { value: ColourMode; label: string }[] = [
    { value: 'system', label: 'Match the system setting' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ];

  /** The settings' groups, for the jump links at the top. */
  const JUMPS = [
    ['colours', 'Colours'],
    ['display', 'Display'],
    ['sound', 'Sound'],
    ['keys', 'Keys'],
    ['guide', 'Guide'],
  ] as const;

  /**
   * Scrolls a group's heading to the top of the panel it scrolls in and moves focus to it, without
   * changing the address. Only that panel scrolls: scrollIntoView would also scroll its ancestors
   * when the heading cannot reach the top (the last group, say), moving the sheet's header and
   * Close button.
   */
  function jumpTo(event: MouseEvent, key: string): void {
    event.preventDefault();
    const heading = document.getElementById(`${id}-${key}`);
    if (!heading) return;
    const scroller = scrollParent(heading);
    if (scroller) {
      const margin = parseFloat(getComputedStyle(heading).scrollMarginBlockStart) || 0;
      const offset =
        heading.getBoundingClientRect().top - scroller.getBoundingClientRect().top - margin;
      scroller.scrollTo({ top: scroller.scrollTop + offset });
    }
    heading.focus({ preventScroll: true });
  }

  /** The nearest ancestor that scrolls vertically, if any. */
  function scrollParent(element: HTMLElement): HTMLElement | null {
    for (let node = element.parentElement; node; node = node.parentElement) {
      const { overflowY } = getComputedStyle(node);
      if (overflowY === 'auto' || overflowY === 'scroll') return node;
    }
    return null;
  }

  const MOTION: { value: ReducedMotion; label: string }[] = [
    { value: 'system', label: 'Follow the system setting' },
    { value: 'on', label: 'On: no moving vehicles or effects' },
    { value: 'off', label: 'Off' },
  ];
</script>

<svelte:window onkeydowncapture={onKeydown} />

<nav class="jump" aria-label="Settings sections">
  {#each JUMPS as [key, label] (key)}
    <a href={`#${id}-${key}`} onclick={(event) => jumpTo(event, key)}>{label}</a>
  {/each}
</nav>

<section class="group" aria-labelledby={`${id}-colours`}>
  <h3 id={`${id}-colours`} tabindex="-1">Colours</h3>
  <fieldset>
    <legend>Colour mode</legend>
    <div class="choices modes">
      {#each COLOUR_MODES as m (m.value)}
        <label class="choice">
          <input
            type="radio"
            name={`${id}-colour-mode`}
            value={m.value}
            checked={$gameStore.settings.colourMode === m.value}
            data-testid={`colour-mode-${m.value}`}
            onchange={() => game.updateSettings({ colourMode: m.value })}
          />
          {m.label}
        </label>
      {/each}
    </div>
  </fieldset>
  <fieldset>
    <legend>Theme</legend>
    <div class="themes">
      {#each THEME_IDS as themeId (themeId)}
        {@const theme = THEMES[themeId]}
        <label class="theme choice">
          <input
            type="radio"
            name={`${id}-theme`}
            value={themeId}
            checked={$gameStore.settings.theme === themeId}
            data-testid={`theme-${themeId}`}
            onchange={() => game.updateSettings({ theme: themeId })}
          />
          <span class="swatch" aria-hidden="true">
            {#each [theme.light, theme.dark] as palette, i (i)}
              <span
                class="swatch-half"
                style:background={palette.surface}
                style:border-color={palette.panelBorderStrong}
              >
                <span class="swatch-text" style:background={palette.text}></span>
                <span class="swatch-accent" style:background={palette.accent}></span>
              </span>
            {/each}
          </span>
          <span class="theme-name">
            {theme.name}
            <span class="theme-description">{theme.description}</span>
          </span>
        </label>
      {/each}
    </div>
  </fieldset>
</section>

<section class="group" aria-labelledby={`${id}-display`}>
  <h3 id={`${id}-display`} tabindex="-1">Display</h3>
  <label class="slider">
    Interface size
    <input
      type="range"
      min={UI_SCALE.min}
      max={UI_SCALE.max}
      step={UI_SCALE.step}
      value={$gameStore.settings.uiScale}
      aria-valuetext={`${$gameStore.settings.uiScale}%`}
      data-testid="ui-scale"
      oninput={(e) => game.updateSettings({ uiScale: clampScale(Number(e.currentTarget.value)) })}
    />
    <output>{$gameStore.settings.uiScale}%</output>
  </label>
  <fieldset>
    <legend>Reduced motion</legend>
    <div class="choices modes">
      {#each MOTION as m (m.value)}
        <label class="choice">
          <input
            type="radio"
            name={`${id}-motion`}
            value={m.value}
            checked={$gameStore.settings.reducedMotion === m.value}
            data-testid={`motion-${m.value}`}
            onchange={() => game.updateSettings({ reducedMotion: m.value })}
          />
          {m.label}
        </label>
      {/each}
    </div>
  </fieldset>
  <label>
    <input
      type="checkbox"
      checked={$gameStore.settings.edgeScroll}
      onchange={(e) => game.updateSettings({ edgeScroll: e.currentTarget.checked })}
    />
    Pan when the pointer is at the edge of the screen
  </label>
  <label>
    <input
      type="checkbox"
      data-testid="setting-show-intro"
      checked={$gameStore.settings.showIntro}
      onchange={(e) => game.updateSettings({ showIntro: e.currentTarget.checked })}
    />
    Show the welcome page when the game opens
  </label>
  <div class="layout-row">
    <p class="note">
      Drag any panel or menu by its grip to move it, and by its bottom-right corner to resize it.
      Where each one is, its size, and which are closed are remembered between visits.
    </p>
    <button type="button" data-testid="reset-layout" onclick={() => resetLayout()}>
      Reset panel positions and sizes
    </button>
  </div>
</section>

<section class="group" aria-labelledby={`${id}-sound`}>
  <h3 id={`${id}-sound`} tabindex="-1">Sound</h3>
  <p class="note">Sound starts after your first click or key press.</p>
  <label>
    <input
      type="checkbox"
      data-testid="sound-effects"
      checked={volumes.effectsOn}
      onchange={(e) => setEffectsOn(e.currentTarget.checked)}
    />
    Sound effects (building, bulldozing, alerts, clicks, birdsong and alarms)
  </label>
  {#each [['master', 'Master volume'], ['ambient', 'Ambience'], ['effects', 'Effects']] as const as [channel, label] (channel)}
    <label class="slider">
      {label}
      <input
        type="range"
        min="0"
        max="100"
        step="5"
        value={Math.round(volumes[channel] * 100)}
        disabled={channel === 'effects' && !volumes.effectsOn}
        aria-valuetext={`${Math.round(volumes[channel] * 100)}%`}
        data-testid={`volume-${channel}`}
        oninput={(e) => setVolume(channel, Number(e.currentTarget.value))}
      />
      <output>{Math.round(volumes[channel] * 100)}%</output>
    </label>
  {/each}
</section>

<section class="group" aria-labelledby={`${id}-keys`}>
  <h3 id={`${id}-keys`} tabindex="-1">Keys</h3>
  <p class="note">
    Choose Change, then press the new key. Esc cancels. A key used by another action is refused.
  </p>
  {#if keyProblem}
    <p class="problem" role="alert" data-testid="key-problem">{keyProblem}</p>
  {/if}
  <p class="sr-status" role="status">
    {capturing ? `Press a key for ${ACTION_LABELS[capturing]}` : ''}
  </p>
  <table>
    <caption class="visually-hidden">Keyboard shortcuts</caption>
    <tbody>
      {#each ACTIONS as action (action)}
        <tr>
          <th scope="row">{ACTION_LABELS[action]}</th>
          <td class="keys">
            {keymap[action].map(describeBinding).join(', ') || 'None'}
          </td>
          <td>
            <button
              type="button"
              aria-pressed={capturing === action}
              data-testid={`rebind-${action}`}
              onclick={() => startCapture(action)}
            >
              {capturing === action ? 'Press a key…' : 'Change'}
              <span class="visually-hidden">the key for {ACTION_LABELS[action]}</span>
            </button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
  <button
    type="button"
    class="reset"
    data-testid="keys-reset"
    onclick={() => {
      game.updateSettings({ keys: {} });
      keyProblem = null;
    }}
  >
    Reset every key
  </button>
</section>

<section class="group" aria-labelledby={`${id}-guide`}>
  <h3 id={`${id}-guide`} tabindex="-1">Guide</h3>
  <button
    type="button"
    onclick={() => {
      game.closeDialog();
      game.startTutorial();
    }}
  >
    Show the first-city guide again
  </button>
</section>

<style>
  .layout-row {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
  }
  .jump {
    /* Pulled up over the sheet body's top padding, so it sticks flush to the top with no strip
       above it where the settings would show through as they scroll. */
    position: sticky;
    inset-block-start: calc(-1 * var(--sheet-body-inset, 0px));
    z-index: 1;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: calc(-1 * var(--sheet-body-inset, 0px)) -24px 4px;
    padding: 10px 24px;
    border-block-end: 1px solid var(--panel-border);
    background: var(--surface);
  }
  .jump a {
    display: inline-flex;
    align-items: center;
    min-block-size: 32px;
    padding: 0 12px;
    border: 1px solid var(--panel-border);
    border-radius: 999px;
    color: var(--text);
    font-size: 0.9rem;
    text-decoration: none;
  }
  .jump a:hover {
    border-color: var(--accent);
  }
  .group {
    margin-block: 16px;
    padding: 4px 16px 16px;
    border: 1px solid var(--panel-border);
    border-radius: var(--radius-md);
    background: var(--panel-bg);
    scroll-margin-block-start: 64px;
  }
  h3 {
    margin: 12px 0 8px;
    font-size: 1.05rem;
    scroll-margin-block-start: 72px;
  }
  h3:focus {
    outline: none;
  }
  .modes {
    --choice-min: 9rem;
  }
  @media (max-width: 40rem) {
    .jump {
      margin-inline: -16px;
      padding-inline: 16px;
    }
  }
  label {
    display: flex;
    gap: 8px;
    align-items: center;
    min-block-size: 36px;
  }
  .slider input {
    flex: 1;
    min-block-size: 36px;
  }
  .slider output {
    min-inline-size: 3.5em;
    font-variant-numeric: tabular-nums;
  }
  fieldset {
    min-inline-size: 0;
    margin: 12px 0;
    padding: 0;
    border: 0;
  }
  legend {
    margin-block-end: 6px;
    padding: 0;
    font-weight: 600;
  }
  .themes {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
    gap: 8px;
    padding-block-start: 4px;
  }
  .theme {
    align-items: center;
  }
  .swatch {
    display: flex;
    flex: none;
  }
  .swatch-half {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 3px;
    inline-size: 22px;
    block-size: 30px;
    padding: 0 4px;
    border: 1px solid;
  }
  .swatch-half:first-child {
    border-radius: 6px 0 0 6px;
  }
  .swatch-half:last-child {
    border-radius: 0 6px 6px 0;
    border-inline-start: 0;
  }
  .swatch-text,
  .swatch-accent {
    display: block;
    block-size: 4px;
    border-radius: 2px;
  }
  .swatch-accent {
    block-size: 6px;
  }
  .theme-name {
    display: flex;
    flex-direction: column;
    line-height: 1.25;
  }
  .theme-description {
    color: var(--text-muted);
    font-size: 0.85rem;
  }
  .note {
    margin: 0 0 8px;
    color: var(--text-muted);
    font-size: 0.9rem;
  }
  .problem {
    color: var(--danger);
    font-weight: 600;
  }
  table {
    inline-size: 100%;
    border-collapse: collapse;
  }
  th {
    text-align: start;
    font-weight: normal;
    padding: 2px 8px 2px 0;
  }
  td {
    padding: 2px 4px;
  }
  .keys {
    font-family: ui-monospace, monospace;
    color: var(--text-muted);
  }
  td button {
    min-block-size: 32px;
  }
  .reset {
    margin-block-start: 8px;
    min-block-size: 40px;
  }
  .visually-hidden,
  .sr-status {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
