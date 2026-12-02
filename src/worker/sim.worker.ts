/**
 * Web Worker entry point: runs the simulation off the main thread. Commands arrive as messages;
 * diffs leave as transferable buffers. A fixed-timestep loop drives Ticks while time runs.
 */
import { SimHost } from './host';
import type { Outgoing } from './protocol';

/** The parts of the dedicated worker scope we use (the DOM lib types `self` as a Window). */
interface WorkerScope {
  postMessage(message: unknown, transfer: Transferable[]): void;
  addEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void;
}
const scope = self as unknown as WorkerScope;

/** How often the loop wakes while time runs. Ticks themselves follow the fixed timestep. */
const LOOP_INTERVAL_MS = 50;

const host = new SimHost();
let lastTime = performance.now();
let timer: ReturnType<typeof setTimeout> | null = null;

function send(outgoing: readonly Outgoing[]): void {
  for (const { message, transfer } of outgoing) scope.postMessage(message, transfer);
}

function loop(): void {
  timer = null;
  const now = performance.now();
  // Only whole milliseconds are consumed; the remainder carries over so time never drifts.
  const elapsed = Math.floor(now - lastTime);
  lastTime += elapsed;
  send(host.advance(elapsed));
  schedule();
}

function schedule(): void {
  if (!host.running) {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    return;
  }
  if (timer === null) timer = setTimeout(loop, Math.min(LOOP_INTERVAL_MS, host.tickIntervalMs));
}

scope.addEventListener('message', (event) => {
  const wasRunning = host.running;
  send(host.handle(event.data));
  if (!wasRunning && host.running) lastTime = performance.now();
  schedule();
});
