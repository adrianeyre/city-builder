<script lang="ts">
  import { colourName } from '../explore/look';

  /**
   * A colour choice: suggested colours as round swatches (radio buttons named for screen readers,
   * "dark brown"), and a colour picker for any other colour. The picker shows the chosen colour
   * when it is not one of the swatches.
   */
  interface Props {
    legend: string;
    /** The radio group's name. */
    name: string;
    colours: readonly string[];
    /** The chosen colour, `#rrggbb`. */
    value: string;
    onchange: (colour: string) => void;
    testid?: string;
  }

  let { legend, name, colours, value, onchange, testid }: Props = $props();

  const custom = $derived(!colours.includes(value.toLowerCase()));
</script>

<fieldset data-testid={testid}>
  <legend>{legend}</legend>
  <div class="swatches">
    {#each colours as colour (colour)}
      <label class="swatch" title={colourName(colour)}>
        <input
          type="radio"
          {name}
          value={colour}
          checked={value.toLowerCase() === colour}
          onchange={() => onchange(colour)}
          aria-label={`${legend}: ${colourName(colour)}`}
        />
        <span style:background={colour}></span>
      </label>
    {/each}
    <label class="swatch picker" class:chosen={custom} title="Choose any colour">
      <input
        type="color"
        {value}
        oninput={(e) => onchange((e.currentTarget as HTMLInputElement).value.toLowerCase())}
        aria-label={`${legend}: any colour${custom ? `, now ${colourName(value)}` : ''}`}
        data-testid={testid ? `${testid}-custom` : undefined}
      />
      <span style:background={custom ? value : undefined}></span>
    </label>
  </div>
</fieldset>

<style>
  fieldset {
    margin: 0;
    padding: 0;
    border: 0;
  }
  legend {
    margin-block-end: 8px;
    font-weight: 650;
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
    inline-size: 100%;
    block-size: 100%;
    margin: 0;
    padding: 0;
    border: 0;
    opacity: 0;
    cursor: pointer;
  }
  .swatch span {
    inline-size: 32px;
    block-size: 32px;
    border-radius: 50%;
    border: 1px solid var(--panel-border-strong);
    box-shadow: inset 0 -3px 6px rgb(0 0 0 / 0.15);
    pointer-events: none;
  }
  .picker span {
    background: conic-gradient(#e0533c, #f2c230, #3e9a52, #2f9fb5, #2f6fb5, #9b6fc1, #e0533c);
  }
  .swatch input:checked + span,
  .picker.chosen span {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }
  .swatch input:focus-visible + span {
    outline: 3px solid var(--text);
    outline-offset: 3px;
  }
</style>
