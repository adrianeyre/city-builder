/** Explore's keyboard input: the left and right arrows turn the view apart from looking round. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExploreInput } from '../../src/explore/input';

function key(type: 'keydown' | 'keyup', code: string): Event {
  const e = new Event(type);
  return Object.assign(e, { code, repeat: false, metaKey: false, ctrlKey: false, altKey: false });
}

describe('explore input', () => {
  let win: EventTarget;
  let input: ExploreInput;

  beforeEach(() => {
    // Keys reach the window with the page itself as their target (not a dialog or form field).
    win = Object.assign(new EventTarget(), { closest: () => null, tagName: 'BODY' });
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', new EventTarget());
    input = new ExploreInput(new EventTarget() as unknown as HTMLElement);
  });

  afterEach(() => {
    input.dispose();
    vi.unstubAllGlobals();
  });

  it('reports the arrows as a key turn and a steer, not as looking round', () => {
    win.dispatchEvent(key('keydown', 'ArrowRight'));
    const i = input.read(0.5);
    expect(i.steer).toBe(1);
    expect(i.keyYaw).toBeGreaterThan(0);
    expect(i.lookYaw).toBe(0);
  });

  it('stops turning when the arrow is let go', () => {
    win.dispatchEvent(key('keydown', 'ArrowLeft'));
    expect(input.read(0.1).keyYaw).toBeLessThan(0);
    win.dispatchEvent(key('keyup', 'ArrowLeft'));
    const i = input.read(0.1);
    expect(i.keyYaw).toBe(0);
    expect(i.steer).toBe(0);
  });

  it('flies: W and S work the throttle (or fly a helicopter forwards), the arrows the nose or the climb', () => {
    win.dispatchEvent(key('keydown', 'KeyW'));
    let i = input.read(0.1);
    expect(i.lever).toBe(1);
    expect(i.heliForward).toBe(1);
    expect(i.pitch).toBe(0);
    expect(i.heliLift).toBe(0);
    win.dispatchEvent(key('keyup', 'KeyW'));
    win.dispatchEvent(key('keydown', 'ArrowDown'));
    i = input.read(0.1);
    expect(i.lever).toBe(0);
    expect(i.pitch).toBe(-1);
    expect(i.heliLift).toBe(-1);
  });

  it('flies from the touch controls: the stick pitches, Up and Down work the throttle or climb', () => {
    input.touch.move(0, 0.5);
    input.touch.hold('up', true);
    const i = input.read(0.1);
    expect(i.pitch).toBeCloseTo(0.5);
    expect(i.heliForward).toBeCloseTo(0.5);
    expect(i.lever).toBe(1);
    expect(i.heliLift).toBe(1);
  });
});
