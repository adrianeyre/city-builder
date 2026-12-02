import { mount } from 'svelte';
import { Game, optionsFromUrl } from './game';
import App from './ui/App.svelte';
import Footer from './ui/footer/Footer.svelte';
import { gameContext } from './ui/context';
import { applyAppearance } from './ui/appearance';
import { loadSettings } from './ui/settings';
import './ui/global.css';

const host = document.getElementById('world');
const hud = document.getElementById('hud');
const footer = document.getElementById('site-footer');
if (!host || !hud || !footer) throw new Error('Missing #world, #hud or #site-footer element');

// The theme first, so nothing is ever drawn in the wrong colours.
applyAppearance(loadSettings());

// The footer needs nothing from the game, so it works even if the map fails to start.
mount(Footer, { target: footer });

const game = new Game();
mount(App, { target: hud, context: gameContext(game) });
game.start(host, optionsFromUrl(window.location.search)).catch((error: unknown) => {
  console.error(error);
  game.store.update({
    error: `Could not start the game: ${error instanceof Error ? error.message : String(error)}`,
  });
});
