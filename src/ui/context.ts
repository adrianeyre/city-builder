import { getContext } from 'svelte';
import type { Game } from '../game';

const GAME_KEY = Symbol('game');

/** Context map passed to `mount()`, so every component can reach the game. */
export function gameContext(game: Game): Map<symbol, Game> {
  return new Map([[GAME_KEY, game]]);
}

export function getGame(): Game {
  const game = getContext<Game | undefined>(GAME_KEY);
  if (!game) throw new Error('Game context missing');
  return game;
}
