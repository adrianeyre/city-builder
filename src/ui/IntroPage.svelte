<script lang="ts">
  import { getGame } from './context';
  import { buildKeymap, shortcutFor, type Action } from '../input/keymap';
  import { AUTOSAVE_ID } from '../save/storage';
  import { slotSummary } from './saves';
  import townShot from '../../about/images/town.webp';
  import heatmapShot from '../../about/images/land-value-heatmap.webp';
  import closeUpShot from '../../about/images/close-up.webp';
  import budgetShot from '../../about/images/budget.webp';
  import winterShot from '../../about/images/winter.webp';
  import darkModeShot from '../../about/images/dark-mode.webp';
  import heroLightShot from '../../about/images/feature/hero-light.webp';
  import heroDarkShot from '../../about/images/feature/hero-dark.webp';
  import heroCompactLightShot from '../../about/images/feature/hero-compact-light.webp';
  import heroCompactDarkShot from '../../about/images/feature/hero-compact-dark.webp';
  import zoneShot from '../../about/images/feature/zone.webp';
  import budgetLightShot from '../../about/images/feature/budget-light.webp';
  import budgetDarkShot from '../../about/images/feature/budget-dark.webp';
  import heatmapLightShot from '../../about/images/feature/heatmap-light.webp';
  import heatmapDarkShot from '../../about/images/feature/heatmap-dark.webp';
  import seasonShot from '../../about/images/feature/winter.webp';
  import buildMenuShot from '../../about/images/build/build-menu.webp';
  import airportShot from '../../about/images/build/airport.webp';
  import undergroundShot from '../../about/images/build/underground.webp';
  import queryShot from '../../about/images/build/query.webp';
  import advisorsShot from '../../about/images/build/advisors.webp';
  import overviewShot from '../../about/images/build/city-overview.webp';
  import streetShot from '../../about/images/explore/street.webp';
  import planeShot from '../../about/images/explore/plane.webp';
  import policeCarShot from '../../about/images/explore/police-car.webp';
  import rooftopShot from '../../about/images/explore/rooftop.webp';
  import wheelShot from '../../about/images/explore/wheel.webp';
  import helicopterShot from '../../about/images/explore/helicopter.webp';
  import trainShot from '../../about/images/explore/train.webp';
  import fireShot from '../../about/images/explore/fire.webp';
  import touchShot from '../../about/images/explore/touch.webp';
  import explorerPanelShot from '../../about/images/explore/explorer-panel.webp';

  /**
   * The welcome page shown before the first city of a visit (not for shared links, which open
   * straight into their city). It is a full-screen modal <dialog>, so the HUD and the keyboard
   * shortcuts wait behind it, while the map loads and generates underneath: by the time the player
   * has read it, the city is ready. Esc or any Play button starts the new city; an autosave can be
   * continued from here instead. Colours come from the chosen theme, so it suits all of them.
   */
  const game = getGame();
  const gameStore = game.store;

  const open = $derived($gameStore.dialog === 'intro');
  const autosave = $derived(
    $gameStore.ready ? $gameStore.slots.find((s) => s.id === AUTOSAVE_ID) : undefined,
  );
  const keymap = $derived(buildKeymap($gameStore.settings.keys));
  const key = (action: Action): string => shortcutFor(action, keymap);
  const base = import.meta.env.BASE_URL;

  let dialog: HTMLDialogElement | undefined = $state();
  let primary: HTMLButtonElement | undefined = $state();

  $effect(() => {
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      primary?.focus();
    } else if (!open && dialog.open) dialog.close();
  });

  function scrollTo(id: string): void {
    dialog?.querySelector(`#${id}`)?.scrollIntoView({ block: 'start' });
  }

  const steps = [
    {
      title: 'Zone the land',
      text: 'Paint homes, shops and industry. You choose where; the city decides what gets built.',
    },
    {
      title: 'Connect it up',
      text: 'Lay roads, then bring power and water. Nothing grows on land that nobody can reach.',
    },
    {
      title: 'Serve the people',
      text: 'Fire, police, clinics and schools keep residents safe, healthy and moving in.',
    },
    {
      title: 'Balance the books',
      text: 'Set taxes against running costs. Stay in the black and the city keeps growing.',
    },
  ];

  /**
   * A screenshot tile: `dark` is the same picture in the dark theme, shown instead when the game
   * is dark (the about page picks by the system setting; here the player's chosen theme decides).
   */
  interface Shot {
    readonly src: string;
    readonly dark?: string;
    readonly width: number;
    readonly height: number;
    readonly wide?: boolean;
    readonly alt: string;
    readonly title: string;
    readonly text: string;
  }

  const mapShots: readonly Shot[] = [
    {
      src: zoneShot,
      width: 1480,
      height: 600,
      wide: true,
      alt: 'A close view of the city centre: a hospital and a police headquarters with rooftop helipads, a casino with a pool, glass skyscrapers, biodomes, a school and a lido among the roads.',
      title: 'Zone the land.',
      text: 'Paint homes, shops and industry at low or high density. Buildings grow where there is demand, road access, power and water, and rise as land value climbs.',
    },
    {
      src: budgetLightShot,
      dark: budgetDarkShot,
      width: 724,
      height: 600,
      alt: 'The budget table: residential, commercial and industrial tax bring in about £106,000 a month; services, leisure venues, transport, road maintenance and utilities cost £91,744; the balance is about +£15,000.',
      title: 'Balance the budget.',
      text: 'Set the tax rate and watch income against upkeep every month. Stay out of debt.',
    },
    {
      src: heatmapLightShot,
      dark: heatmapDarkShot,
      width: 724,
      height: 600,
      alt: 'The city centre under the land value heatmap, yellow round the skyscrapers, the casino and the big top, fading through green to blue towards the edges.',
      title: 'Read the city.',
      text: 'Heatmaps for land value, pollution, noise, crime, fire risk, happiness and traffic, in colour-blind-safe colours.',
    },
    {
      src: seasonShot,
      width: 724,
      height: 600,
      alt: 'The city centre in winter: snow over the roads and open land, bare trees, and the skyscrapers, hospitals, school and lido unchanged.',
      title: 'Four seasons.',
      text: 'Blossom in spring, gold in autumn, snow in winter. Click the season to look ahead.',
    },
    {
      src: buildMenuShot,
      width: 724,
      height: 600,
      alt: 'The Leisure venues menu beside the map: the bowling alley, cinema, lido, ice rink, art gallery, theatre and football stadium, each with a 3D picture, what it does, its size, cost and upkeep.',
      title: 'Everything to hand.',
      text: 'Every menu shows a 3D picture of what you can build, with its size, cost, upkeep and what it does to the land round it.',
    },
    {
      src: airportShot,
      width: 724,
      height: 600,
      alt: 'The airport in a block of grass: a terminal with buses on the apron, a control tower, a hangar and a runway with a plane on it, among roads, railways and trees.',
      title: 'Move people around.',
      text: 'Roads, rail, motorways, bus stops, roundabouts, British crossings, ten kinds of bridge and an airport. Commuters take the quickest route.',
    },
    {
      src: undergroundShot,
      width: 724,
      height: 600,
      alt: 'The underground view: the yellow power cables running under the city over the darkened map.',
      title: 'Go underground.',
      text: 'Lay water pipes and power cables under roads, zones and buildings, and see them glow in the underground view where they are served.',
    },
    {
      src: queryShot,
      width: 724,
      height: 600,
      alt: 'The tile details for a hospital beside its rooftop helipad: capacity use, range, upkeep, land value, happiness, crime, fire risk, pollution and noise, with a Why list breaking each value down.',
      title: 'Ask any tile why.',
      text: 'The query tool shows what a tile is and breaks down every value, so you can see exactly why land value is high or a building is stuck.',
    },
    {
      src: advisorsShot,
      width: 724,
      height: 600,
      alt: "The Advisors tab naming the city's biggest problems, most urgent first: traffic in the centre, air pollution from industry and noise, each with a Show me button.",
      title: 'Advice in plain words.',
      text: 'Advisors name the biggest problems, most urgent first, and Show me takes you to them.',
    },
    {
      src: overviewShot,
      width: 724,
      height: 600,
      alt: 'The City overview: population, jobs and zoned tiles, the tax rate and season buttons, and bars showing which kinds of land the city needs.',
      title: 'The city at a glance.',
      text: 'Population, jobs, the tax rate, the land the city needs, how much of each zone is built on, and power and water use.',
    },
  ];

  const mapGallery: readonly { src: string; alt: string; caption: string }[] = [
    {
      src: closeUpShot,
      alt: 'A close-up with the tool menu and view options closed: a hospital and police headquarters with helipads on their roofs, a casino and its pool, glass skyscrapers, biodomes, a school, a lido and parked cars.',
      caption: 'Up close, with the panels closed.',
    },
    {
      src: budgetShot,
      alt: "The budget dialog over the map in winter: funds unlimited in Sandbox, the tax rate slider at 20%, and last month's and next month's tax income against services, leisure venues, transport, road maintenance and utilities, ending in a balance of about +£15,000.",
      caption: 'The budget: taxes in, upkeep out, every month.',
    },
    {
      src: winterShot,
      alt: 'The city shown in winter after clicking the season: snow over the open land and bare trees, with the zones, roads and buildings unchanged.',
      caption: 'Click the season to see the city in winter.',
    },
    {
      src: darkModeShot,
      alt: 'The same city with the game in its dark theme: dark top bar, tool menu and view options round the green map of skyscrapers, hospitals and a castle.',
      caption: 'Every theme comes in light and dark.',
    },
  ];

  const exploreShots: readonly Shot[] = [
    {
      src: streetShot,
      width: 1480,
      height: 600,
      wide: true,
      alt: 'The Explorer walking down a city street in 3D past a parked car, brick offices and houses, towards glass towers, a monument and people on the pavements at the junction ahead.',
      title: 'Walk the streets.',
      text: 'Stroll or run past the shops and towers you zoned, among people who each dress differently and traffic that keeps left and stops at the lights.',
    },
    {
      src: planeShot,
      width: 724,
      height: 600,
      alt: 'Flying the light aircraft over the city in 3D, seen from behind, with schools, a lake, blocks of flats and red-roofed houses below and the speed, altitude and throttle in the corner.',
      title: 'Take to the air.',
      text: 'Fly an airliner or the light aircraft from the airport, or a helicopter from its pad, anywhere over the rooftops.',
    },
    {
      src: policeCarShot,
      width: 724,
      height: 600,
      alt: 'A police car in the police station car park in 3D with its blue lights on, another police car and a police motorbike beside it, and the speedometer with its Lights and Siren buttons.',
      title: 'Drive anything.',
      text: 'Parked cars, buses, bikes, karts, tractors and fire engines, with blue lights, a siren and a horn.',
    },
    {
      src: rooftopShot,
      width: 724,
      height: 600,
      alt: 'The police helicopter lifting off the helipad on the roof of the Police headquarters in 3D, the air ambulance on the next roof, with tower blocks, trees and a castle all round.',
      title: 'Up on the roof.',
      text: 'Take the stairs to the helicopter on a police headquarters or a hospital and lift off from the helipad.',
    },
    {
      src: wheelShot,
      width: 724,
      height: 600,
      alt: 'Riding the observation wheel in 3D near the top of its turn, a capsule hanging from the white spokes, with the fire station, offices, a stadium and the sea spread out below.',
      title: 'Ride the rides.',
      text: "Go round on the observation wheel, or ride the funfair's roller coaster, drop tower, carousel and helter-skelter.",
    },
    {
      src: helicopterShot,
      width: 1480,
      height: 600,
      wide: true,
      alt: 'Flying the red air ambulance over the city in 3D, above a fire station, a clinic and a town hall with a clock tower, with rows of red-roofed houses and a motorway running to the river.',
      title: 'Fly the helicopters.',
      text: 'Take the air ambulance from its base or the police helicopter from the airport. It hovers in place, lands on any open ground or flat roof, and a crash does no damage.',
    },
    {
      src: trainShot,
      width: 724,
      height: 600,
      alt: 'Driving a two-car train past a station in 3D, people waiting under the platform canopy, a white van on the road in front and tower blocks among the trees behind.',
      title: 'Drive the trains.',
      text: 'A train waits at every station. Choose the branch at the points, and the level crossing barriers come down as you pass.',
    },
    {
      src: fireShot,
      width: 724,
      height: 600,
      alt: 'The Explorer walking down a street in 3D towards a burning block of flats, with flames up its side and a column of dark smoke above it.',
      title: 'Disasters up close.',
      text: 'Any fire, flood or monster under way on the map is there in the street too, with smoke, embers and the glow of the flames.',
    },
    {
      src: touchShot,
      width: 724,
      height: 600,
      alt: 'Explore on a phone held sideways: a street of glass offices with parked police cars, a Drag to look hint and round 3rd, Run and Get in buttons.',
      title: 'Touch or gamepad.',
      text: 'On a phone or tablet, a thumbstick and buttons appear on screen. A standard gamepad works too, as well as the keyboard and mouse.',
    },
    {
      src: explorerPanelShot,
      width: 724,
      height: 600,
      alt: 'The Explorer panel open on its In hand tab: a preview of the Explorer in a blue jacket holding a takeaway coffee, with choices from a smartphone and umbrella to a balloon and tennis racket.',
      title: 'Dress your Explorer.',
      text: 'Twelve figures, any skin and hair colour, 22 hairstyles, faces, outfits and something to carry, kept in your browser.',
    },
  ];

  const exploreNotes = [
    {
      title: 'Streets that live',
      text: 'Pedestrians wait at the kerb, traffic keeps left, stops at lights and crossings and gives way at junctions.',
    },
    {
      title: 'Smooth on any device',
      text: 'Real-time shadows, reflections and fog, stepping down a level at a time if the frame rate drops.',
    },
    {
      title: 'Nothing to break',
      text: 'The city pauses while you explore and nothing you do there changes it. Esc brings you back to the map.',
    },
  ];
</script>

{#snippet shotTiles(shots: readonly Shot[])}
  {#each shots as shot (shot.src)}
    <li class="shot" class:shot--wide={shot.wide}>
      <img
        class="shot__picture"
        class:light-only={shot.dark}
        src={shot.src}
        width={shot.width}
        height={shot.height}
        loading="lazy"
        decoding="async"
        alt={shot.alt}
      />
      {#if shot.dark}
        <img
          class="shot__picture dark-only"
          src={shot.dark}
          width={shot.width}
          height={shot.height}
          loading="lazy"
          decoding="async"
          alt={shot.alt}
        />
      {/if}
      <p class="shot__copy"><strong>{shot.title}</strong> {shot.text}</p>
    </li>
  {/each}
{/snippet}

<!-- Esc starts the new city (cancel); there is no backdrop to click, the page fills the screen. -->
<dialog
  bind:this={dialog}
  class="intro"
  aria-labelledby="intro-title"
  data-testid="intro"
  oncancel={(event) => {
    event.preventDefault();
    game.startNewCity();
  }}
>
  {#if open}
    <!-- Icons: Lucide (ISC), and the GitHub mark. -->
    <svg class="sprite" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
      <symbol id="ii-play" viewBox="0 0 24 24"><path d="M6 3 20 12 6 21Z" /></symbol>
      <symbol id="ii-arrow-up-right" viewBox="0 0 24 24"><path d="M7 7h10v10M7 17 17 7" /></symbol>
      <symbol id="ii-history" viewBox="0 0 24 24">
        <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
        <path d="M3 3v5h5M12 7v5l4 2" />
      </symbol>
      <symbol id="ii-map" viewBox="0 0 24 24">
        <path
          d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z"
        />
        <path d="M15 5.764v15M9 3.236v15" />
      </symbol>
      <symbol id="ii-flame" viewBox="0 0 24 24">
        <path
          d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"
        />
      </symbol>
      <symbol id="ii-target" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="6" />
        <circle cx="12" cy="12" r="2" />
      </symbol>
      <symbol id="ii-layers" viewBox="0 0 24 24">
        <path
          d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"
        />
        <path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" />
        <path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" />
      </symbol>
      <symbol id="ii-message" viewBox="0 0 24 24">
        <path
          d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"
        />
        <path d="M7 11h10M7 15h6M7 7h8" />
      </symbol>
      <symbol id="ii-share" viewBox="0 0 24 24">
        <circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" />
        <circle cx="18" cy="19" r="3" />
        <path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98" />
      </symbol>
      <symbol id="ii-sliders" viewBox="0 0 24 24">
        <path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4" />
      </symbol>
      <symbol id="ii-github" viewBox="0 0 24 24">
        <path
          fill="currentColor"
          stroke="none"
          d="M12 .5a11.5 11.5 0 0 0-3.64 22.42c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.36-3.88-1.36-.53-1.34-1.3-1.7-1.3-1.7-1.06-.72.08-.71.08-.71 1.17.08 1.79 1.2 1.79 1.2 1.04 1.79 2.73 1.27 3.4.97.1-.76.41-1.27.74-1.56-2.55-.29-5.24-1.28-5.24-5.7 0-1.26.45-2.29 1.2-3.1-.12-.29-.52-1.46.11-3.05 0 0 .98-.31 3.2 1.18a11.1 11.1 0 0 1 5.82 0c2.22-1.5 3.2-1.18 3.2-1.18.63 1.59.23 2.76.11 3.05.75.81 1.2 1.84 1.2 3.1 0 4.43-2.7 5.41-5.26 5.69.42.36.8 1.08.8 2.18v3.23c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5z"
        />
      </symbol>
    </svg>

    <header class="nav">
      <div class="wrap nav__inner">
        <span class="brand">
          <img src={`${base}favicon.svg`} alt="" width="28" height="28" />
          City Builder
        </span>
        <nav aria-label="Welcome page sections">
          <ul class="nav__links">
            <li>
              <button type="button" class="link" onclick={() => scrollTo('intro-how')}>
                How it works
              </button>
            </li>
            <li>
              <button type="button" class="link" onclick={() => scrollTo('intro-map')}>
                The map
              </button>
            </li>
            <li>
              <button type="button" class="link" onclick={() => scrollTo('intro-explore')}>
                Explore in 3D
              </button>
            </li>
            <li>
              <button type="button" class="link" onclick={() => scrollTo('intro-features')}>
                Features
              </button>
            </li>
            <li>
              <button type="button" class="link" onclick={() => scrollTo('intro-controls')}>
                Controls
              </button>
            </li>
          </ul>
        </nav>
        <button type="button" class="btn btn--small" onclick={() => game.startNewCity()}>
          <svg class="icon" aria-hidden="true"><use href="#ii-play" /></svg>
          Play
        </button>
      </div>
    </header>

    <section class="hero" aria-labelledby="intro-title">
      <div class="hero__backdrop" aria-hidden="true"></div>
      <div class="wrap hero__inner">
        <div class="hero__text">
          <p class="eyebrow">
            <span class="eyebrow__dot" aria-hidden="true"></span>Free · open source · runs in your
            browser
          </p>
          <h2 id="intro-title">
            Build a city that decides <span class="em">what it becomes</span>
          </h2>
          <p class="lede">
            Zone the land, lay the roads and watch homes, shops and factories appear where people
            want them. Keep everyone powered, safe and happy, and the budget in the black. Then step
            into it in 3D and walk, drive or fly through the streets you built.
          </p>
          <div class="hero__actions">
            {#if autosave}
              <button
                type="button"
                class="btn"
                data-testid="intro-continue"
                disabled={$gameStore.saving}
                onclick={() => game.loadSlot(AUTOSAVE_ID)}
              >
                <svg class="icon" aria-hidden="true"><use href="#ii-history" /></svg>
                Continue your city
              </button>
            {/if}
            <button
              bind:this={primary}
              type="button"
              class={autosave ? 'btn btn--ghost' : 'btn'}
              data-testid="intro-play"
              onclick={() => game.startNewCity()}
            >
              <svg class="icon" aria-hidden="true"><use href="#ii-play" /></svg>
              Start a new city
            </button>
            <a class="btn btn--ghost" href={`${base}about/`}>
              About the game
              <svg class="icon" aria-hidden="true"><use href="#ii-arrow-up-right" /></svg>
            </a>
          </div>
          <p class="hero__status" role="status">
            {#if $gameStore.saveError}
              <span class="error">{$gameStore.saveError}</span>
            {:else if autosave}
              Your last city: {slotSummary(autosave)}
            {:else if $gameStore.ready}
              <span class="ready-dot" aria-hidden="true"></span>A fresh map is ready for you.
            {:else}
              Generating a fresh map while you read…
            {/if}
          </p>
        </div>
        <figure class="hero__figure">
          <div class="frame">
            <img
              src={townShot}
              width="1280"
              height="800"
              alt="A small isometric town on a lakeshore: red-roofed houses, a row of shops, a glass office block, a fire station and clinic on the main road, and factories and a power station in the east."
            />
          </div>
          <div class="chip chip--a" aria-hidden="true">
            <span class="chip__swatch" style="background: var(--demand-residential)"></span>470
            residents
          </div>
          <div class="chip chip--b" aria-hidden="true">
            <span class="chip__swatch" style="background: var(--success)"></span>+£47 a month
          </div>
        </figure>
      </div>
    </section>

    <section id="intro-how" class="section" aria-labelledby="intro-how-title">
      <div class="wrap">
        <div class="section-head">
          <p class="kicker">How it works</p>
          <h3 id="intro-how-title">From empty land to a living city</h3>
        </div>
        <ol class="steps">
          {#each steps as step, i (step.title)}
            <li class="step">
              <span class="step__number" aria-hidden="true">{i + 1}</span>
              <h4>{step.title}</h4>
              <p>{step.text}</p>
              {#if i === 0}
                <ul class="zones" aria-label="Zone colours">
                  <li><span style="background: var(--demand-residential)"></span>Residential</li>
                  <li><span style="background: var(--demand-commercial)"></span>Commercial</li>
                  <li><span style="background: var(--demand-industrial)"></span>Industrial</li>
                </ul>
              {/if}
            </li>
          {/each}
        </ol>
      </div>
    </section>

    <section id="intro-map" class="section section--alt" aria-labelledby="intro-map-title">
      <div class="wrap">
        <div class="section-head">
          <p class="kicker">Map mode</p>
          <h3 id="intro-map-title">Plan, build and read your city from above</h3>
          <p class="section-lede">
            The map is where you play. Lay out the city on an isometric map you can rotate and zoom.
            Every building is drawn from a 3D model, so the view is clear from all four sides.
          </p>
        </div>
        <figure class="lead-shot">
          <picture class="light-only">
            <source
              media="(max-width: 699px)"
              srcset={heroCompactLightShot}
              width="716"
              height="680"
            />
            <img
              src={heroLightShot}
              width="2240"
              height="1200"
              loading="lazy"
              decoding="async"
              alt="City Builder in a browser window with the tools hidden: a city in its seventh summer, with blocks of flats, a castle, a casino tower, two hospitals with rooftop helipads, glass skyscrapers, biodomes, a school, a lido and a big top, and the tile details for the hospital beside the window."
            />
          </picture>
          <picture class="dark-only">
            <source
              media="(max-width: 699px)"
              srcset={heroCompactDarkShot}
              width="716"
              height="680"
            />
            <img
              src={heroDarkShot}
              width="2240"
              height="1200"
              loading="lazy"
              decoding="async"
              alt="City Builder in a browser window with the tools hidden: a city in its seventh summer, with blocks of flats, a castle, a casino tower, two hospitals with rooftop helipads, glass skyscrapers, biodomes, a school, a lido and a big top, and the tile details for the hospital beside the window."
            />
          </picture>
          <figcaption>A city in its seventh summer, with 17,640 residents.</figcaption>
        </figure>
        <ul class="shots">
          {@render shotTiles(mapShots)}
          <li class="shot shot--stat">
            <p class="stat"><span class="stat__number">400+</span> 3D models</p>
            <p class="shot__copy">
              <strong>Every one modelled in Blender,</strong> from police boxes and duck ponds to a cathedral,
              a velodrome and a biodome, drawn from all four sides on the map and built again in full
              3D for Explore.
            </p>
          </li>
        </ul>
        <ul class="gallery">
          {#each mapGallery as shot (shot.src)}
            <li>
              <figure>
                <img
                  src={shot.src}
                  width="1280"
                  height="800"
                  loading="lazy"
                  decoding="async"
                  alt={shot.alt}
                />
                <figcaption>{shot.caption}</figcaption>
              </figure>
            </li>
          {/each}
        </ul>
      </div>
    </section>

    <section id="intro-explore" class="section" aria-labelledby="intro-explore-title">
      <div class="wrap">
        <div class="section-head">
          <p class="kicker">Explore mode</p>
          <h3 id="intro-explore-title">Then step into your city in 3D</h3>
          <p class="section-lede">
            Drop the Explorer pin anywhere on the map, from the view options at the bottom of the
            screen, and you are standing in the street you built, in full 3D, with every building,
            road, bridge and tree in place.
          </p>
        </div>
        <ul class="shots">
          {@render shotTiles(exploreShots)}
        </ul>
        <ul class="notes">
          {#each exploreNotes as note (note.title)}
            <li>
              <h4>{note.title}</h4>
              <p>{note.text}</p>
            </li>
          {/each}
        </ul>
      </div>
    </section>

    <section
      id="intro-features"
      class="section section--alt"
      aria-labelledby="intro-features-title"
    >
      <div class="wrap">
        <div class="section-head">
          <p class="kicker">Features</p>
          <h3 id="intro-features-title">Everything a growing city throws at you</h3>
        </div>
        <ul class="bento">
          <li class="card card--wide">
            <div class="card__text">
              <svg class="card__icon" aria-hidden="true"><use href="#ii-map" /></svg>
              <h4>Read the city</h4>
              <p>
                Heatmaps for land value, crime, pollution and more, a click to inspect any tile, and
                demand bars that say what people want next.
              </p>
            </div>
            <img
              class="card__shot"
              src={heatmapShot}
              width="1280"
              height="800"
              loading="lazy"
              alt="The town under the land value heatmap: factories in the least valuable purple, homes and shops lighter."
            />
          </li>
          <li class="card">
            <svg class="card__icon" aria-hidden="true"><use href="#ii-flame" /></svg>
            <h4>Disasters and recovery</h4>
            <p>Fires, floods and worse. Build flood walls and services, then rebuild.</p>
          </li>
          <li class="card">
            <svg class="card__icon" aria-hidden="true"><use href="#ii-target" /></svg>
            <h4>Scenarios and goals</h4>
            <p>Take on a ready-made challenge, or chase your own city's milestones.</p>
          </li>
          <li class="card">
            <svg class="card__icon" aria-hidden="true"><use href="#ii-layers" /></svg>
            <h4>Rail, motorways and hills</h4>
            <p>
              Stations, bus stops, airports and bridges; raise the land, then tunnel through rock.
            </p>
          </li>
          <li class="card">
            <svg class="card__icon" aria-hidden="true"><use href="#ii-message" /></svg>
            <h4>Advisors and a guided start</h4>
            <p>A first-city guide and advisors who tell you what is going wrong, and where.</p>
          </li>
          <li class="card">
            <svg class="card__icon" aria-hidden="true"><use href="#ii-share" /></svg>
            <h4>Keep and share cities</h4>
            <p>Autosave, save slots, files to export, and links that rebuild the same map.</p>
          </li>
          <li class="card">
            <svg class="card__icon" aria-hidden="true"><use href="#ii-sliders" /></svg>
            <h4>Made to suit you</h4>
            <p>
              Six colour themes, light and dark, interface size, reduced motion and your own keys.
            </p>
          </li>
        </ul>
      </div>
    </section>

    <section id="intro-controls" class="section" aria-labelledby="intro-controls-title">
      <div class="wrap">
        <div class="section-head">
          <p class="kicker">The essentials</p>
          <h3 id="intro-controls-title">Controls to get you started</h3>
        </div>
        <dl class="controls">
          <div>
            <dt>Pan</dt>
            <dd>
              <kbd>{key('panUp')}</kbd><kbd>{key('panLeft')}</kbd><kbd>{key('panDown')}</kbd><kbd>
                {key('panRight')}
              </kbd> or drag with the right mouse button
            </dd>
          </div>
          <div>
            <dt>Zoom</dt>
            <dd>Mouse wheel, <kbd>{key('zoomIn')}</kbd> <kbd>{key('zoomOut')}</kbd></dd>
          </div>
          <div>
            <dt>Rotate the map</dt>
            <dd><kbd>{key('rotateClockwise')}</kbd> <kbd>{key('rotateAnticlockwise')}</kbd></dd>
          </div>
          <div>
            <dt>Road and bulldoze</dt>
            <dd><kbd>{key('toolRoad')}</kbd> <kbd>{key('toolBulldoze')}</kbd></dd>
          </div>
          <div>
            <dt>Zones (drag a rectangle)</dt>
            <dd>
              <kbd>{key('toolResidential')}</kbd> <kbd>{key('toolCommercial')}</kbd>
              <kbd>{key('toolIndustrial')}</kbd>
            </dd>
          </div>
          <div>
            <dt>Pause and resume</dt>
            <dd><kbd>{key('togglePause')}</kbd></dd>
          </div>
          <div>
            <dt>Budget</dt>
            <dd><kbd>{key('openBudget')}</kbd></dd>
          </div>
          <div>
            <dt>Settings and keys</dt>
            <dd><kbd>{key('openSettings')}</kbd></dd>
          </div>
        </dl>
        <p class="note">
          Every key can be changed in the settings. The full list is on the
          <a href={`${base}about/`}>About page</a>.
        </p>
      </div>
    </section>

    <section class="cta" aria-labelledby="intro-cta-title">
      <div class="wrap">
        <div class="cta__inner">
          <h3 id="intro-cta-title">Ready to build?</h3>
          <p>Your first map is waiting. A short guide walks you through your first few minutes.</p>
          <div class="hero__actions cta__actions">
            {#if autosave}
              <button
                type="button"
                class="btn"
                disabled={$gameStore.saving}
                onclick={() => game.loadSlot(AUTOSAVE_ID)}
              >
                <svg class="icon" aria-hidden="true"><use href="#ii-history" /></svg>
                Continue your city
              </button>
            {/if}
            <button
              type="button"
              class={autosave ? 'btn btn--ghost' : 'btn'}
              onclick={() => game.startNewCity()}
            >
              <svg class="icon" aria-hidden="true"><use href="#ii-play" /></svg>
              Start a new city
            </button>
          </div>
          <label class="remember">
            <input
              type="checkbox"
              data-testid="intro-show"
              checked={$gameStore.settings.showIntro}
              onchange={(e) => game.updateSettings({ showIntro: e.currentTarget.checked })}
            />
            Show this page when the game opens
          </label>
        </div>
      </div>
    </section>

    <footer class="foot">
      <div class="wrap foot__inner">
        <span>Free and open source under the MIT licence.</span>
        <a href="https://github.com/adrianeyre/city-builder">
          <svg class="icon" aria-hidden="true"><use href="#ii-github" /></svg>
          Source on GitHub
        </a>
      </div>
    </footer>
  {/if}
</dialog>

<style>
  /* Layout and type follow the project's landing pages; every colour is a theme token. */
  .intro {
    --glow-a: color-mix(in srgb, var(--demand-residential) 24%, transparent);
    --glow-b: color-mix(in srgb, var(--accent) 22%, transparent);
    --glow-c: color-mix(in srgb, var(--demand-commercial) 18%, transparent);
    --radius: 14px;
    --radius-lg: 22px;
    --ease: cubic-bezier(0.2, 0.8, 0.2, 1);

    pointer-events: auto;
    position: fixed;
    inset: 0;
    inline-size: 100vw;
    block-size: 100dvh;
    max-inline-size: none;
    max-block-size: none;
    margin: 0;
    padding: 0;
    border: 0;
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;
    background: var(--page-bg);
    color: var(--text);
    font-size: 1rem;
    line-height: 1.6;
  }
  .intro::backdrop {
    background: var(--page-bg);
  }
  @media (prefers-reduced-motion: no-preference) {
    .intro {
      scroll-behavior: smooth;
    }
  }

  .sprite {
    position: absolute;
    inline-size: 0;
    block-size: 0;
    overflow: hidden;
  }
  .icon {
    inline-size: 1.1em;
    block-size: 1.1em;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .wrap {
    inline-size: min(72rem, 100% - 32px);
    margin-inline: auto;
  }

  h2,
  h3,
  h4 {
    margin: 0;
    line-height: 1.15;
    letter-spacing: -0.02em;
    text-wrap: balance;
  }
  p {
    margin: 0;
  }

  /* ---------- Header ---------- */
  .nav {
    position: sticky;
    inset-block-start: 0;
    z-index: 2;
    border-block-end: 1px solid var(--panel-border);
    background: color-mix(in srgb, var(--page-bg) 82%, transparent);
    backdrop-filter: blur(12px);
  }
  .nav__inner {
    display: flex;
    align-items: center;
    gap: 16px;
    min-block-size: 60px;
  }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-weight: 700;
    letter-spacing: -0.01em;
  }
  .nav nav {
    margin-inline-start: auto;
  }
  .nav__links {
    display: flex;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .link {
    min-block-size: 44px;
    padding: 0 12px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--text-muted);
    font-weight: 500;
  }
  .link:hover:not(:disabled) {
    background: var(--control-hover);
    color: var(--text);
  }
  @media (max-width: 960px) {
    .nav nav {
      display: none;
    }
    .nav .btn {
      margin-inline-start: auto;
    }
  }

  /* ---------- Buttons ---------- */
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-block-size: 48px;
    padding: 0 22px;
    border: 1px solid var(--accent);
    border-radius: 12px;
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 650;
    text-decoration: none;
    box-shadow: 0 6px 20px -8px var(--shadow);
    transition:
      transform 160ms var(--ease),
      box-shadow 160ms var(--ease),
      filter 160ms var(--ease);
  }
  .btn:hover:not(:disabled) {
    background: var(--accent);
    color: var(--on-accent);
    filter: brightness(1.08);
    transform: translateY(-1px);
    box-shadow: 0 10px 28px -10px var(--shadow);
  }
  .btn:active:not(:disabled) {
    transform: translateY(0);
  }
  .btn--ghost,
  .btn--ghost:hover:not(:disabled) {
    border-color: var(--panel-border-strong);
    background: var(--surface);
    color: var(--text);
    filter: none;
  }
  .btn--ghost:hover:not(:disabled) {
    background: var(--control-hover);
  }
  .btn--small {
    min-block-size: 44px;
    padding: 0 16px;
  }

  /* ---------- Hero ---------- */
  .hero {
    position: relative;
    overflow: hidden;
    padding-block: clamp(40px, 7vw, 96px) clamp(48px, 8vw, 112px);
  }
  .hero__backdrop {
    position: absolute;
    inset: 0;
    background:
      radial-gradient(40rem 26rem at 12% 8%, var(--glow-a), transparent 70%),
      radial-gradient(36rem 28rem at 88% 20%, var(--glow-b), transparent 70%),
      radial-gradient(30rem 18rem at 60% 70%, var(--glow-c), transparent 70%);
  }
  /* A faint isometric tile grid, fading out from the middle. */
  .hero__backdrop::after {
    content: '';
    position: absolute;
    inset: 0;
    background:
      repeating-linear-gradient(30deg, var(--panel-border) 0 1px, transparent 1px 36px),
      repeating-linear-gradient(150deg, var(--panel-border) 0 1px, transparent 1px 36px);
    opacity: 0.5;
    mask-image: radial-gradient(ellipse at 50% 40%, #000 10%, transparent 70%);
  }
  .hero__inner {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
    gap: clamp(32px, 5vw, 64px);
    align-items: center;
  }
  @media (max-width: 900px) {
    .hero__inner {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    margin-block-end: 20px;
    padding: 6px 14px;
    border: 1px solid var(--panel-border);
    border-radius: 999px;
    background: var(--surface);
    color: var(--text-muted);
    font-size: 0.875rem;
    font-weight: 500;
  }
  .eyebrow__dot,
  .ready-dot {
    display: inline-block;
    inline-size: 8px;
    block-size: 8px;
    border-radius: 50%;
    background: var(--success);
    box-shadow: 0 0 0 4px color-mix(in srgb, var(--success) 22%, transparent);
  }
  .hero h2 {
    font-size: clamp(2.1rem, 5.2vw, 3.75rem);
    font-weight: 800;
    letter-spacing: -0.035em;
  }
  .em {
    color: var(--link);
  }
  .lede {
    max-inline-size: 36rem;
    margin-block-start: 20px;
    color: var(--text-muted);
    font-size: clamp(1.05rem, 1.6vw, 1.2rem);
  }
  .hero__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin-block-start: 32px;
  }
  .hero__status {
    display: flex;
    align-items: center;
    gap: 10px;
    min-block-size: 1.6em;
    margin-block-start: 16px;
    color: var(--text-muted);
    font-size: 0.925rem;
  }

  .hero__figure {
    position: relative;
    margin: 0;
  }
  .frame {
    overflow: hidden;
    border: 1px solid var(--panel-border-strong);
    border-radius: var(--radius-lg);
    background: var(--surface);
    box-shadow:
      0 2px 4px var(--shadow),
      0 32px 80px -24px var(--shadow);
  }
  .frame img {
    display: block;
    inline-size: 100%;
    block-size: auto;
  }
  .chip {
    position: absolute;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 8px 14px;
    border: 1px solid var(--panel-border);
    border-radius: 12px;
    background: var(--surface-raised);
    color: var(--text);
    font-size: 0.875rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    box-shadow: 0 12px 32px -12px var(--shadow);
  }
  .chip__swatch {
    inline-size: 10px;
    block-size: 10px;
    border-radius: 3px;
  }
  .chip--a {
    inset-block-start: -14px;
    inset-inline-start: -10px;
  }
  .chip--b {
    inset-block-end: -14px;
    inset-inline-end: 18px;
  }
  @media (max-width: 480px) {
    .chip {
      display: none;
    }
  }
  @media (prefers-reduced-motion: no-preference) {
    .hero__figure {
      animation: rise 700ms var(--ease) both;
    }
    @keyframes rise {
      from {
        opacity: 0;
        transform: translateY(16px) scale(0.985);
      }
    }
  }

  /* ---------- Sections ---------- */
  .section {
    padding-block: clamp(56px, 8vw, 96px);
    scroll-margin-block-start: 60px;
  }
  .section--alt {
    border-block: 1px solid var(--panel-border);
    background: var(--surface);
  }
  .section-head {
    max-inline-size: 40rem;
    margin-block-end: 40px;
  }
  .kicker {
    margin-block-end: 10px;
    color: var(--link);
    font-size: 0.8rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .section h3 {
    font-size: clamp(1.6rem, 3.4vw, 2.4rem);
    font-weight: 750;
  }
  h4 {
    font-size: 1.1rem;
    font-weight: 650;
  }

  .steps {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(15rem, 100%), 1fr));
    gap: 16px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .step {
    position: relative;
    padding: 24px;
    border: 1px solid var(--panel-border);
    border-radius: var(--radius);
    background: var(--surface);
  }
  .step p,
  .card p {
    margin-block-start: 8px;
    color: var(--text-muted);
  }
  .step__number {
    display: inline-grid;
    place-items: center;
    inline-size: 36px;
    block-size: 36px;
    margin-block-end: 16px;
    border-radius: 10px;
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 750;
  }
  .zones {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 14px;
    margin: 14px 0 0;
    padding: 0;
    list-style: none;
    font-size: 0.875rem;
  }
  .zones li {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .zones span {
    inline-size: 12px;
    block-size: 12px;
    border-radius: 3px;
  }

  .bento {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .card {
    padding: 24px;
    border: 1px solid var(--panel-border);
    border-radius: var(--radius);
    background: var(--page-bg);
    transition:
      transform 200ms var(--ease),
      border-color 200ms var(--ease);
  }
  .card:hover {
    border-color: var(--panel-border-strong);
    transform: translateY(-2px);
  }
  .card--wide {
    grid-column: span 3;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
    gap: 24px;
    align-items: center;
  }
  .card__icon {
    display: block;
    inline-size: 40px;
    block-size: 40px;
    margin-block-end: 16px;
    padding: 9px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    fill: none;
    stroke: var(--link);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .card__shot {
    display: block;
    inline-size: 100%;
    block-size: auto;
    border: 1px solid var(--panel-border);
    border-radius: 10px;
  }
  @media (max-width: 900px) {
    .bento {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .card--wide {
      grid-column: span 2;
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (max-width: 560px) {
    .bento {
      grid-template-columns: minmax(0, 1fr);
    }
    .card--wide {
      grid-column: auto;
    }
  }

  /* ---------- Map and Explore screenshots ---------- */
  /* Pictures with a dark twin follow the game's own theme, not the system's. */
  :global(html[data-colour-scheme='dark']) .light-only,
  :global(html:not([data-colour-scheme='dark'])) .dark-only {
    display: none;
  }
  .section-lede {
    margin-block-start: 14px;
    color: var(--text-muted);
    font-size: 1.05rem;
  }
  .lead-shot {
    margin: 0 0 16px;
  }
  .lead-shot img {
    display: block;
    inline-size: 100%;
    block-size: auto;
    border: 1px solid var(--panel-border-strong);
    border-radius: var(--radius-lg);
    box-shadow: 0 24px 60px -28px var(--shadow);
  }
  .lead-shot figcaption,
  .gallery figcaption {
    margin-block-start: 10px;
    color: var(--text-muted);
    font-size: 0.925rem;
  }
  .shots {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
    margin: 24px 0 0;
    padding: 0;
    list-style: none;
  }
  .shot {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border: 1px solid var(--panel-border);
    border-radius: var(--radius);
    background: var(--surface);
  }
  .section--alt .shot {
    background: var(--page-bg);
  }
  .shot--wide {
    grid-column: span 2;
  }
  .shot__picture {
    display: block;
    inline-size: 100%;
    block-size: auto;
    border-block-end: 1px solid var(--panel-border);
  }
  .shot__copy {
    padding: 16px 20px 20px;
    color: var(--text-muted);
  }
  .shot__copy strong {
    color: var(--text);
  }
  .shot--stat {
    justify-content: center;
    padding-block-start: 20px;
  }
  .stat {
    display: flex;
    flex-direction: column;
    padding-inline: 20px;
    font-weight: 650;
  }
  .stat__number {
    color: var(--link);
    font-size: clamp(2.6rem, 6vw, 3.6rem);
    font-weight: 800;
    line-height: 1;
    letter-spacing: -0.03em;
    font-variant-numeric: tabular-nums;
  }
  .gallery {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 24px 16px;
    margin: 40px 0 0;
    padding: 0;
    list-style: none;
  }
  .gallery figure {
    margin: 0;
  }
  .gallery img {
    display: block;
    inline-size: 100%;
    block-size: auto;
    border: 1px solid var(--panel-border);
    border-radius: var(--radius);
  }
  .notes {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(16rem, 100%), 1fr));
    gap: 16px 32px;
    margin: 40px 0 0;
    padding: 0;
    list-style: none;
  }
  .notes p {
    margin-block-start: 6px;
    color: var(--text-muted);
  }
  @media (max-width: 900px) {
    .shots {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 560px) {
    .shots,
    .gallery {
      grid-template-columns: minmax(0, 1fr);
    }
    .shot--wide {
      grid-column: auto;
    }
  }

  .controls {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(18rem, 100%), 1fr));
    gap: 12px;
    margin: 0;
  }
  .controls div {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 8px 16px;
    padding: 14px 18px;
    border: 1px solid var(--panel-border);
    border-radius: 12px;
    background: var(--surface);
  }
  .controls dt {
    font-weight: 600;
  }
  .controls dd {
    margin: 0;
    color: var(--text-muted);
    font-size: 0.925rem;
  }
  .note {
    margin-block-start: 20px;
    color: var(--text-muted);
  }

  /* ---------- Call to action ---------- */
  .cta {
    padding-block: 0 clamp(56px, 8vw, 96px);
  }
  .cta__inner {
    position: relative;
    overflow: hidden;
    padding: clamp(32px, 6vw, 64px);
    border: 1px solid var(--panel-border-strong);
    border-radius: var(--radius-lg);
    background:
      radial-gradient(30rem 18rem at 0% 0%, var(--glow-a), transparent 70%),
      radial-gradient(30rem 18rem at 100% 100%, var(--glow-b), transparent 70%), var(--surface);
    text-align: center;
  }
  .cta h3 {
    font-size: clamp(1.6rem, 3.4vw, 2.4rem);
    font-weight: 800;
  }
  .cta p {
    max-inline-size: 34rem;
    margin: 12px auto 0;
    color: var(--text-muted);
  }
  .cta__actions {
    justify-content: center;
  }
  .error {
    color: var(--danger);
  }
  .remember {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    min-block-size: 44px;
    margin-block-start: 20px;
    color: var(--text-muted);
    cursor: pointer;
  }
  .remember input {
    inline-size: 18px;
    block-size: 18px;
    accent-color: var(--accent);
  }

  .foot {
    border-block-start: 1px solid var(--panel-border);
    color: var(--text-muted);
    font-size: 0.9rem;
  }
  .foot__inner {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 8px 24px;
    padding-block: 20px;
  }
  .foot a {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-block-size: 44px;
    color: var(--link);
  }
</style>
