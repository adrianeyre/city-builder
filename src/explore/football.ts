/**
 * A football match on the stadium's pitch (`venues.ts`): two sides of eleven in a 4-4-2, a
 * referee, and a ball that is dribbled, passed, tackled for, shot at goal and saved or scored.
 * Players off the ball keep their shape, shifted with the play; the nearest defenders press. A
 * goal is celebrated and the match restarts from the centre spot. Pure (seeded), so it is
 * unit-tested; `scene/shows.ts` draws it.
 */
export interface Pitch {
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
}

export type Role = 'gk' | 'def' | 'mid' | 'fwd';

export interface Player {
  readonly id: number;
  /** Side 0 defends the z0 end and attacks towards z1; side 1 the other way. */
  readonly team: 0 | 1;
  readonly role: Role;
  /** Formation place: across the pitch (0 to 1, from its own left) and up from its own goal. */
  readonly u: number;
  readonly v: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  /** Metres run this step (for the run cycle), and seconds since they last kicked. */
  moved: number;
  kicked: number;
  /** Celebrating a goal (seconds left). */
  joy: number;
}

export interface Ball {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** How far it has rolled (its spin). */
  rolled: number;
}

export interface Match {
  readonly pitch: Pitch;
  readonly players: Player[];
  readonly referee: { x: number; z: number; yaw: number; moved: number; vx: number; vz: number };
  readonly ball: Ball;
  /** Who has the ball (a player's id), or -1 when it is loose. */
  owner: number;
  /** The side that last touched it. */
  touch: 0 | 1;
  readonly score: [number, number];
  phase: 'play' | 'goal';
  /** Seconds left of a goal's celebration; before the owner's next decision. */
  timer: number;
  think: number;
  /** A shot's aim, while one is on its way (for the keeper). */
  shot: { team: 0 | 1 } | null;
  /** Seconds played. */
  clock: number;
}

/** Goal mouth's width and height (a little narrower than full size, for the smaller pitch). */
export const GOAL = { width: 6, height: 2.44 } as const;
/** Running and sprinting (metres a second), and acceleration. */
export const PACE = { jog: 2.6, run: 5.2, sprint: 6.4, accel: 7 } as const;

const FORMATION: readonly [Role, number, number][] = [
  ['gk', 0.5, 0.03],
  ['def', 0.14, 0.2],
  ['def', 0.38, 0.17],
  ['def', 0.62, 0.17],
  ['def', 0.86, 0.2],
  ['mid', 0.14, 0.42],
  ['mid', 0.38, 0.38],
  ['mid', 0.62, 0.38],
  ['mid', 0.86, 0.42],
  ['fwd', 0.38, 0.6],
  ['fwd', 0.62, 0.62],
];

/** Where a formation place is on the pitch for a side (its own goal at v = 0). */
export function placeOf(p: Pitch, team: 0 | 1, u: number, v: number): { x: number; z: number } {
  const w = p.x1 - p.x0;
  const l = p.z1 - p.z0;
  return team === 0 ? { x: p.x0 + u * w, z: p.z0 + v * l } : { x: p.x1 - u * w, z: p.z1 - v * l };
}

/** The goal a side attacks: the middle of its line. */
export function goalOf(p: Pitch, team: 0 | 1): { x: number; z: number } {
  return { x: (p.x0 + p.x1) / 2, z: team === 0 ? p.z1 - 1.2 : p.z0 + 1.2 };
}

export function createMatch(pitch: Pitch): Match {
  const players: Player[] = [];
  for (const team of [0, 1] as const)
    for (const [role, u, v] of FORMATION) {
      const at = placeOf(pitch, team, u, v * 0.85);
      players.push({
        id: players.length,
        team,
        role,
        u,
        v,
        x: at.x,
        z: at.z,
        vx: 0,
        vz: 0,
        yaw: team === 0 ? 0 : Math.PI,
        moved: 0,
        kicked: 9,
        joy: 0,
      });
    }
  const m: Match = {
    pitch,
    players,
    referee: {
      x: pitch.x0 + 6,
      z: (pitch.z0 + pitch.z1) / 2,
      yaw: Math.PI / 2,
      moved: 0,
      vx: 0,
      vz: 0,
    },
    ball: { x: 0, y: 0.11, z: 0, vx: 0, vy: 0, vz: 0, rolled: 0 },
    owner: -1,
    touch: 0,
    score: [0, 0],
    phase: 'play',
    timer: 0,
    think: 1,
    shot: null,
    clock: 0,
  };
  kickOff(m, 0);
  return m;
}

/** Everyone back to their own half, the ball on the centre spot with `team`'s striker. */
export function kickOff(m: Match, team: 0 | 1): void {
  const p = m.pitch;
  for (const pl of m.players) {
    const at = placeOf(p, pl.team, pl.u, Math.min(pl.v * 0.8, 0.46));
    pl.x = at.x;
    pl.z = at.z;
    pl.vx = 0;
    pl.vz = 0;
    pl.yaw = pl.team === 0 ? 0 : Math.PI;
    pl.joy = 0;
  }
  const striker = m.players.find((pl) => pl.team === team && pl.role === 'fwd')!;
  const mid = { x: (p.x0 + p.x1) / 2, z: (p.z0 + p.z1) / 2 };
  striker.x = mid.x;
  striker.z = mid.z + (team === 0 ? -0.5 : 0.5);
  Object.assign(m.ball, { x: mid.x, y: 0.11, z: mid.z, vx: 0, vy: 0, vz: 0 });
  m.owner = striker.id;
  m.touch = team;
  m.phase = 'play';
  m.think = 0.8;
  m.shot = null;
}

/** Moves a body towards a point at up to `speed`, accelerating; records how far it went. */
function runTo(
  b: { x: number; z: number; vx: number; vz: number; yaw: number; moved: number },
  tx: number,
  tz: number,
  speed: number,
  dt: number,
): void {
  const dx = tx - b.x;
  const dz = tz - b.z;
  const d = Math.hypot(dx, dz);
  const want = d < 0.3 ? 0 : Math.min(speed, d * 1.6);
  const wx = d > 0 ? (dx / d) * want : 0;
  const wz = d > 0 ? (dz / d) * want : 0;
  const ax = wx - b.vx;
  const az = wz - b.vz;
  const a = Math.hypot(ax, az);
  const most = PACE.accel * dt;
  if (a > most) {
    b.vx += (ax / a) * most;
    b.vz += (az / a) * most;
  } else {
    b.vx = wx;
    b.vz = wz;
  }
  b.x += b.vx * dt;
  b.z += b.vz * dt;
  b.moved = Math.hypot(b.vx, b.vz) * dt;
  if (Math.hypot(b.vx, b.vz) > 0.3) b.yaw = Math.atan2(b.vx, b.vz);
}

/** Kicks the ball from `from` towards (tx, tz) at `speed`, lofted by `lift` (m/s up). */
function kick(m: Match, from: Player, tx: number, tz: number, speed: number, lift = 0): void {
  const dx = tx - m.ball.x;
  const dz = tz - m.ball.z;
  const d = Math.hypot(dx, dz) || 1;
  m.ball.vx = (dx / d) * speed;
  m.ball.vz = (dz / d) * speed;
  m.ball.vy = lift;
  m.owner = -1;
  m.touch = from.team;
  from.kicked = 0;
  from.yaw = Math.atan2(dx, dz);
}

/** Steps the match on. Returns the side that scored this step, if one did. */
export function stepMatch(m: Match, dt: number, rand: () => number): 0 | 1 | null {
  const p = m.pitch;
  const ball = m.ball;
  const mid = { x: (p.x0 + p.x1) / 2, z: (p.z0 + p.z1) / 2 };
  m.clock += dt;
  for (const pl of m.players) {
    pl.kicked += dt;
    pl.moved = 0;
  }

  if (m.phase === 'goal') {
    m.timer -= dt;
    // The scorers celebrate in a corner; everyone else walks back.
    for (const pl of m.players) {
      if (pl.joy > 0) {
        const corner = {
          x: pl.x < mid.x ? p.x0 + 2 : p.x1 - 2,
          z: pl.team === 0 ? p.z1 - 3 : p.z0 + 3,
        };
        runTo(pl, corner.x + (pl.id % 3) - 1, corner.z, PACE.run, dt);
      } else {
        const home = placeOf(p, pl.team, pl.u, Math.min(pl.v * 0.8, 0.46));
        runTo(pl, home.x, home.z, PACE.jog, dt);
      }
    }
    rollBall(m, dt);
    runTo(m.referee, mid.x - 4, mid.z, PACE.jog, dt);
    if (m.timer <= 0) kickOff(m, m.touch === 0 ? 1 : 0);
    return null;
  }

  // The ball: at the owner's feet, or rolling and bouncing.
  const owner = m.owner >= 0 ? m.players[m.owner]! : null;
  if (owner) {
    ball.x = owner.x + Math.sin(owner.yaw) * 0.55;
    ball.z = owner.z + Math.cos(owner.yaw) * 0.55;
    ball.y = 0.11;
    const sp = Math.hypot(owner.vx, owner.vz);
    ball.vx = owner.vx;
    ball.vz = owner.vz;
    ball.rolled += sp * dt;
  } else rollBall(m, dt);

  // Goal, or out of play.
  const goalLine = (z: number) => z < p.z0 + 1.2 || z > p.z1 - 1.2;
  if (!owner && goalLine(ball.z)) {
    const team: 0 | 1 = ball.z > mid.z ? 0 : 1;
    if (Math.abs(ball.x - mid.x) < GOAL.width / 2 && ball.y < GOAL.height) {
      m.score[team] += 1;
      m.phase = 'goal';
      m.timer = 6;
      m.touch = team;
      ball.vx *= 0.1;
      ball.vz *= 0.1;
      ball.z = Math.max(p.z0 + 0.4, Math.min(p.z1 - 0.4, ball.z));
      // The scorer and the two nearest teammates celebrate.
      const near = m.players
        .filter((pl) => pl.team === team)
        .sort(
          (a, b) => Math.hypot(a.x - ball.x, a.z - ball.z) - Math.hypot(b.x - ball.x, b.z - ball.z),
        )
        .slice(0, 3);
      for (const pl of near) pl.joy = 6;
      return team;
    }
    // A goal kick to the defending keeper.
    const keeper = m.players.find((pl) => pl.role === 'gk' && pl.team !== team)!;
    m.owner = keeper.id;
    m.touch = keeper.team;
    m.think = 1.2;
    m.shot = null;
  } else if (!owner && (ball.x < p.x0 + 1.2 || ball.x > p.x1 - 1.2)) {
    // A throw-in to the other side: the nearest of them takes it.
    const team: 0 | 1 = m.touch === 0 ? 1 : 0;
    ball.x = Math.max(p.x0 + 1.3, Math.min(p.x1 - 1.3, ball.x));
    const taker = nearest(m, team, ball.x, ball.z);
    taker.x = ball.x;
    taker.z = ball.z;
    m.owner = taker.id;
    m.touch = team;
    m.think = 0.7;
  }

  const holder = m.owner >= 0 ? m.players[m.owner]! : null;
  const attacking: 0 | 1 = holder ? holder.team : m.touch;
  // Who goes for a loose ball: the nearest of each side.
  const chasers = new Set<number>();
  if (!holder) for (const team of [0, 1] as const) chasers.add(nearest(m, team, ball.x, ball.z).id);
  else {
    // The nearest defender presses the ball; a second covers.
    const other: 0 | 1 = holder.team === 0 ? 1 : 0;
    chasers.add(nearest(m, other, ball.x, ball.z, true).id);
  }

  for (const pl of m.players) {
    if (pl === holder) continue;
    if (pl.role === 'gk') {
      keep(m, pl, dt, rand);
      continue;
    }
    if (chasers.has(pl.id)) {
      runTo(pl, ball.x, ball.z, holder ? PACE.run : PACE.sprint, dt);
      // Winning the ball: a loose one in reach, or a tackle.
      const d = Math.hypot(pl.x - ball.x, pl.z - ball.z);
      if (!holder && d < 0.7 && ball.y < 0.8) {
        m.owner = pl.id;
        m.touch = pl.team;
        m.think = 0.25 + rand() * 0.5;
        m.shot = null;
      } else if (holder && d < 1.1 && rand() < dt * 0.9) {
        // Tackled: the ball squirts away.
        const a = rand() * Math.PI * 2;
        m.owner = -1;
        ball.vx = Math.sin(a) * 4;
        ball.vz = Math.cos(a) * 4;
        m.touch = pl.team;
        pl.kicked = 0;
      }
      continue;
    }
    // Keeping shape: the formation place, pushed up when attacking and shifted with the ball.
    const push = pl.team === attacking ? 0.16 : -0.02;
    const home = placeOf(p, pl.team, pl.u, Math.min(0.9, pl.v + push));
    const tx = home.x + (ball.x - mid.x) * 0.35;
    const tz = home.z + (ball.z - mid.z) * 0.3;
    runTo(pl, tx, tz, pl.joy > 0 ? PACE.run : PACE.jog + 1, dt);
  }

  // The player on the ball: dribbles towards goal, and now and then passes or shoots.
  const on = m.owner >= 0 ? m.players[m.owner]! : null;
  if (on) {
    const goal = goalOf(p, on.team);
    if (on.role === 'gk') {
      // The keeper holds it a moment, then kicks it long upfield.
      runTo(on, on.x, on.z, 0, dt);
      m.think -= dt;
      if (m.think <= 0) {
        const mates = m.players.filter((pl) => pl.team === on.team && pl.role === 'mid');
        const to = mates[Math.floor(rand() * mates.length)]!;
        kick(m, on, to.x, to.z, 17, 6);
      }
    } else {
      const dist = Math.hypot(goal.x - on.x, goal.z - on.z);
      // Into space towards goal, drifting a little.
      const tx = goal.x + (on.x - goal.x) * 0.5 + Math.sin(m.clock * 0.7 + on.id) * 3;
      runTo(on, tx, goal.z, PACE.run * 0.85, dt);
      m.think -= dt;
      if (m.think <= 0) {
        m.think = 0.6 + rand() * 0.9;
        if (dist < 19 && rand() < 0.55) {
          // A shot: somewhere across the goal mouth.
          const aim = goal.x + (rand() - 0.5) * GOAL.width * 1.15;
          kick(m, on, aim, goal.z + (on.team === 0 ? 2 : -2), 19 + rand() * 6, rand() * 3.5);
          m.shot = { team: on.team };
        } else if (rand() < 0.7) {
          // A pass to a teammate further forward, not marked too closely.
          const fwd = on.team === 0 ? 1 : -1;
          const options = m.players.filter(
            (pl) =>
              pl.team === on.team &&
              pl !== on &&
              pl.role !== 'gk' &&
              (pl.z - on.z) * fwd > -4 &&
              Math.hypot(pl.x - on.x, pl.z - on.z) < 28 &&
              m.players.every(
                (o) => o.team === on.team || Math.hypot(o.x - pl.x, o.z - pl.z) > 2.2,
              ),
          );
          const to = options[Math.floor(rand() * options.length)];
          if (to) {
            const d = Math.hypot(to.x - on.x, to.z - on.z);
            // Led into their run.
            kick(
              m,
              on,
              to.x + to.vx * 0.5,
              to.z + to.vz * 0.5,
              Math.min(16, 7 + d * 0.45),
              d > 18 ? 4 : 0,
            );
          }
        }
      }
    }
  }

  // The referee keeps up with play, off to one side of it.
  runTo(m.referee, ball.x + (ball.x < mid.x ? 7 : -7), ball.z - 5, PACE.run * 0.8, dt);
  return null;
}

/** The nearest outfield player of a side to a point (any player, keepers too, unless `outfield`). */
function nearest(m: Match, team: 0 | 1, x: number, z: number, outfield = true): Player {
  let best: Player | null = null;
  let bd = Infinity;
  for (const pl of m.players) {
    if (pl.team !== team || (outfield && pl.role === 'gk')) continue;
    const d = Math.hypot(pl.x - x, pl.z - z);
    if (d < bd) {
      bd = d;
      best = pl;
    }
  }
  return best!;
}

/** A keeper: on their line between the posts, following the ball; saving shots they reach. */
function keep(m: Match, k: Player, dt: number, rand: () => number): void {
  const p = m.pitch;
  const mid = (p.x0 + p.x1) / 2;
  const lineZ = k.team === 0 ? p.z0 + 1.7 : p.z1 - 1.7;
  const ball = m.ball;
  const tx =
    mid + Math.max(-GOAL.width / 2 + 0.4, Math.min(GOAL.width / 2 - 0.4, (ball.x - mid) * 0.4));
  runTo(k, tx, lineZ, PACE.run, dt);
  k.yaw = k.team === 0 ? 0 : Math.PI;
  // A shot coming: if it will cross near enough, it is saved.
  if (m.shot && m.shot.team !== k.team && m.owner < 0) {
    const towards = k.team === 0 ? ball.vz < 0 : ball.vz > 0;
    const d = Math.abs(ball.z - lineZ);
    if (towards && d < 1.2) {
      const reach = Math.abs(ball.x - k.x);
      m.shot = null;
      if (reach < 1.9 && ball.y < 2.3 && rand() < 0.75) {
        // Caught (or parried away).
        if (rand() < 0.7) {
          m.owner = k.id;
          m.touch = k.team;
          m.think = 1.4;
        } else {
          ball.vz = -ball.vz * 0.4;
          ball.vx = (rand() - 0.5) * 8;
          ball.vy = 2;
          m.touch = k.team;
        }
        k.kicked = 0;
      }
    }
  }
}

/** The ball rolling, rising and bouncing, slowed by the grass. */
function rollBall(m: Match, dt: number): void {
  const b = m.ball;
  b.x += b.vx * dt;
  b.z += b.vz * dt;
  b.vy -= 9.8 * dt;
  b.y += b.vy * dt;
  if (b.y < 0.11) {
    b.y = 0.11;
    b.vy = b.vy < -1.5 ? -b.vy * 0.45 : 0;
  }
  const drag = b.y > 0.15 ? 0.05 : 0.85;
  const f = Math.exp(-drag * dt);
  b.vx *= f;
  b.vz *= f;
  b.rolled += Math.hypot(b.vx, b.vz) * dt;
  // The net and the hoardings stop it.
  const p = m.pitch;
  if (b.z < p.z0 - 0.6 || b.z > p.z1 + 0.6) {
    b.vz = -b.vz * 0.2;
    b.z = Math.max(p.z0 - 0.6, Math.min(p.z1 + 0.6, b.z));
  }
}
