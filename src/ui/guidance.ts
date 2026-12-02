/**
 * What to do about a "can't build here" problem. The simulation says why a tool cannot act (for
 * example "Water pumps must be next to water"); this adds how to fix it, so the player is never
 * left guessing. Shared by the hint at the cursor, the tool menu and the message shown when a
 * click or drag builds nothing.
 */
import { shortcutFor } from '../input/keymap';
import { toolName } from './tools';
import { isZoneTool, type Tool } from './store';

interface Rule {
  readonly match: RegExp;
  readonly tip: (tool: Tool) => string;
}

const key = shortcutFor;

/** Tips in order; the first rule whose pattern matches the problem gives the tip. */
const RULES: readonly Rule[] = [
  {
    match: /^Water pumps must be next to water$/,
    tip: () =>
      'Pick a land tile with a river, lake or sea directly beside it (diagonals do not count). An easy way: build a road along the shore one tile back from the water, then put the pump between the road and the water. Or pick a borehole pump, wind pump, water tower or rain tanks, which go anywhere.',
  },
  {
    match: / must be next to water$/,
    tip: () =>
      'It needs a river, lake or sea right beside one of its edges (diagonals do not count). Move it so one side runs along the shore.',
  },
  {
    match: /^Water pumps must touch a road or a water pipe$/,
    tip: () =>
      `Build a road (${key('toolRoad')}) on a tile beside the pump, or lay an underground water pipe (${key('toolWaterPipe')}) to it. Water then flows along every road and pipe it touches.`,
  },
  {
    match: /^Stations go on rail track$/,
    tip: () =>
      `Lay rail first (${key('toolRail')}), then click a straight piece of that track. Put it beside a road, so trips can switch between road and rail.`,
  },
  {
    match: /^Stations need plain track/,
    tip: () => 'Move it off the level crossing or bridge, onto ordinary track.',
  },
  {
    match: /^Stations need straight track/,
    tip: () =>
      'Pick a tile in the middle of a straight run of track, with no bend or branch beside it.',
  },
  {
    match: /^Needs a road along one side$/,
    tip: (tool) =>
      `Build a road (${key('toolRoad')}) right along one edge of the ${toolName(tool)}'s footprint, then place it again. The highlighted tiles show the footprint.`,
  },
  {
    match: /^Cannot build on water$/,
    tip: () => 'Move it onto dry land. Roads and rail can cross water on a bridge.',
  },
  {
    match: /^The land is flooded$/,
    tip: () =>
      `Wait for the flood to go down. Flood walls (${key('toolFloodWall')}) along the shore stop the next one.`,
  },
  {
    match: /^Clear the rubble first$/,
    tip: () => `Bulldoze (${key('toolBulldoze')}) the rubble, then build again.`,
  },
  {
    match: /^Something is already built here$/,
    tip: () => `Pick an empty spot, or bulldoze (${key('toolBulldoze')}) what is here first.`,
  },
  {
    match: /^Clear the flood wall first$/,
    tip: () => `Bulldoze (${key('toolBulldoze')}) the wall, or pick another spot.`,
  },
  {
    match: /^Clear the road, rail or power line first$/,
    tip: () =>
      `Every tile of the footprint must be clear. Move it, or bulldoze (${key('toolBulldoze')}) what is in the way. Underground pipes and cables never get in the way.`,
  },
  {
    match: /needs flat land$|^Needs flat land$/,
    tip: () =>
      'The map has steps: every tile of the footprint must be at the same height. Try a flatter spot.',
  },
  {
    match: /^Only one airport per city$/,
    tip: () => 'The city already has its airport.',
  },
  {
    match: /^Unlocks at /,
    tip: () => 'Grow the population: zone more homes and keep them powered and watered.',
  },
  {
    match: /^Junctions go on a road beside a motorway$/,
    tip: () =>
      `Junctions are slip roads. Build a road (${key('toolRoad')}) up to the side of a motorway, then click the road tile touching it.`,
  },
  {
    match: /^Junctions need a plain road tile/,
    tip: () => 'Pick a road tile that is not a crossing or on a bridge.',
  },
  {
    match: /^There is already a junction here$/,
    tip: () => 'This road already joins the motorway.',
  },
  {
    match: /^A bridge needs land at both ends$/,
    tip: () => 'Start and end the drag on dry land on both sides of the water.',
  },
  {
    match: /cannot cross .* at the same level/,
    tip: () =>
      `Drag it so there is land on both sides of the crossing, and a flyover is built. Road and rail can meet at level crossings instead (${key('toggleLevelCrossings')}).`,
  },
  {
    match: /span \d+ is longer than its/,
    tip: () =>
      `Pick a bridge type with a longer span (${key('bridgePrevious')} and ${key('bridgeNext')}), or cross somewhere narrower.`,
  },
  {
    match: /^Water cannot go any lower$/,
    tip: () =>
      `Water is already as low as the map goes. Raise land (${key('toolRaiseLand')}) over it instead to fill it in as dry land.`,
  },
  {
    match: /^Clear the bridge first$/,
    tip: () =>
      `Bulldoze (${key('toolBulldoze')}) the bridge, then raise the water to fill it in. Pipes and cables under the water can stay.`,
  },
  {
    match: /^Clear the building first$/,
    tip: () => `Bulldoze (${key('toolBulldoze')}) it first; only bare land moves.`,
  },
  {
    match: /^Too steep: (road|rail) can climb/,
    tip: () =>
      `Each tile can climb only one step: go round the hill, or tunnel through it. Raise a rock face (${key('toolRockFace')}), put a tunnel entrance (${key('toolTunnelEntrance')}) on the road at its foot and lay a tunnel (${key('toolRoadTunnel')} or ${key('toolRailTunnel')}) to an entrance on the far side.`,
  },
  {
    match: /^Too steep/,
    tip: () =>
      `Each tile can climb only one step: go round the hill or approach it more gently. The rock face tool (${key('toolRockFace')}) ignores the slope.`,
  },
  {
    match: /^Tunnel entrances go on a road or railway/,
    tip: () =>
      `Build a road (${key('toolRoad')}) or rail (${key('toolRail')}) right up to the foot of a rock face, then click its last tile.`,
  },
  {
    match: /^Tunnel entrances need a rock face/,
    tip: () =>
      `Raise the tile beside the road with the rock face tool (${key('toolRockFace')}) until it stands at least two steps higher.`,
  },
  {
    match: /^Traffic lights and roundabouts go on a road junction$/,
    tip: () =>
      `Click a road tile where three or four roads meet: a T-junction or a crossroads. Build the roads first (${key('toolRoad')}).`,
  },
  {
    match: /^Traffic lights and roundabouts go where three or four roads meet$/,
    tip: () =>
      `Build a road (${key('toolRoad')}) off the side of this one to make a T-junction, or across it to make a crossroads, then click where they meet.`,
  },
  {
    match: /^They need a plain road junction/,
    tip: () =>
      'Pick a junction of ordinary roads, away from level crossings, bridges, slip roads and tunnel entrances.',
  },
  {
    match: /^Speed cameras go on a straight road$/,
    tip: () =>
      `Click a road tile in the middle of a straight run, with road on two opposite sides. Build the road first (${key('toolRoad')}).`,
  },
  {
    match: /^Speed cameras go on a straight road, not/,
    tip: () =>
      'Move along to a tile where the road runs straight on, away from bends, junctions and dead ends.',
  },
  {
    match: /^Speed cameras need a plain road/,
    tip: () =>
      'Pick ordinary road, away from level crossings, bridges, slip roads and tunnel entrances.',
  },
  {
    match: /^There is already a speed camera (van )?here$/,
    tip: () =>
      `Bulldoze (${key('toolBulldoze')}) the road to take it away, or pick another stretch.`,
  },
  {
    match: /^There (are already traffic lights|is already a roundabout) here$/,
    tip: (tool) =>
      `This junction already has one. Choose the ${tool === 'roundabout' ? `traffic lights (${key('toolTrafficLights')})` : `roundabout (${key('toolRoundabout')})`} instead to swap it, or bulldoze (${key('toolBulldoze')}) the road to take it away.`,
  },
  {
    match: /^A tunnel entrance is cut into this rock face$/,
    tip: () => `Bulldoze (${key('toolBulldoze')}) the tunnel entrance first to reshape the rock.`,
  },
  {
    match: /^Zones need open land/,
    tip: () =>
      `Zone empty land beside a road, not the road itself. If power lines are in the way, bulldoze them and use underground power cables (${key('toolPowerCable')}), which zones can sit on.`,
  },
  {
    match: /^Not on water, motorways or buildings$/,
    tip: () =>
      `Power lines need open ground. An underground power cable (${key('toolPowerCable')}) runs under anything instead.`,
  },
  {
    match: /^Flood walls need open land/,
    tip: () => 'Build walls on empty shore land before zoning it.',
  },
  {
    match: /is already here$/,
    tip: () => 'Drag across it to extend it: tiles that already have one are skipped, free.',
  },
  {
    match: /^Not enough funds/,
    tip: () =>
      `Taxes come in at the end of each month. Raise the tax rate in the budget (${key('openBudget')}), or build less at once.`,
  },
  {
    match: /^The city is in debt/,
    tip: () =>
      `Get funds back above zero: raise taxes or cut costs in the budget (${key('openBudget')}). Bulldozing stays free.`,
  },
  {
    match: /^The city is bankrupt/,
    tip: () => 'Load a save or start a new city.',
  },
  {
    match: /^Off the map$/,
    tip: () => 'Move it fully onto the map.',
  },
];

/** How to fix `problem` for `tool`, or null when there is nothing more to say. */
export function tipFor(tool: Tool, problem: string): string | null {
  return RULES.find((rule) => rule.match.test(problem))?.tip(tool) ?? null;
}

/** Every problem pattern with a tip (for the tests). */
export const TIP_PATTERNS: readonly RegExp[] = RULES.map((rule) => rule.match);

/** A "can't build here" message: what was tried, why it failed and how to fix it. */
export interface BuildProblem {
  readonly id: number;
  readonly title: string;
  readonly problem: string;
  readonly tip: string | null;
  /** The Tick it happened on, for the date shown beside it. */
  readonly tick: number;
}

/** The title of a "can't build here" message for a tool. */
export function problemTitle(tool: Tool): string {
  if (tool === 'bulldoze') return 'Nothing to bulldoze here';
  if (isZoneTool(tool)) return "Can't zone here";
  const name = toolName(tool);
  return `Can't build ${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name} here`;
}
