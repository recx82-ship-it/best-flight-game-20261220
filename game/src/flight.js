// Emberwing Courier — flight model and game state.
// Arcade but honest: throttle, drag, lift, banked turns, stall, wind gusts,
// ground roll, take-off rotation, touchdown quality and crash detection.

import { WORLD, RINGS, terrainHeight } from './world.js';

export const PHASE = {
  TITLE: 'title', FLYING: 'flying', PAUSED: 'paused',
  CRASHED: 'crashed', LANDED: 'landed', HELP: 'help',
};

export function newFlight() {
  const rw = WORLD.runway;
  return {
    phase: PHASE.TITLE,
    pos: { x: rw.x, y: rw.elevation + 2.2, z: rw.z - 130 },
    heading: 0,          // radians, 0 = north (+z)
    pitch: 0,            // radians, positive = nose up
    roll: 0,             // radians, positive = bank right
    speed: 0,            // m/s
    throttle: 0,         // 0..1
    vy: 0,
    airborne: false,
    ringIndex: 0,
    score: 0,
    parcels: 0,
    time: 0,
    best: Number(localStorage.getItem('emberwing-best') || 0),
    message: '',
    messageUntil: 0,
    wind: { x: 2.5, z: -1.2, gust: 0 },
    stall: false,
    touchdown: null,
    camera: 'chase',     // 'chase' | 'cockpit'
    propAngle: 0,
    trail: [],
  };
}

export function headingDeg(f) {
  return ((f.heading * 180 / Math.PI) % 360 + 360) % 360;
}
export function altitudeFt(f) { return Math.max(0, Math.round(f.pos.y * 3.28)); }
export function speedKt(f) { return Math.round(f.speed * 1.94); }

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// input: {pitch:-1..1, roll:-1..1, throttleDelta, brake}
export function stepFlight(f, input, dt, events) {
  if (f.phase !== PHASE.FLYING) return;
  f.time += dt;
  f.propAngle += dt * (6 + f.throttle * 55);

  // Throttle spools toward the lever; drag grows with speed squared.
  f.throttle = clamp(f.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  const thrust = f.throttle * 26;
  const drag = 0.0016 * f.speed * f.speed + (input.brake && !f.airborne ? 14 : 0);
  const gravityAlong = f.airborne ? Math.sin(f.pitch) * 9.8 : 0;
  f.speed = clamp(f.speed + (thrust - drag - gravityAlong) * dt, 0, 92);

  // Controls bite harder with airspeed; on the ground only rudder steering.
  const authority = clamp(f.speed / 34, 0, 1);
  if (f.airborne) {
    f.roll += (input.roll * 0.85 - f.roll) * Math.min(1, dt * 3.2);
    f.pitch = clamp(f.pitch + input.pitch * dt * 0.62 * authority, -0.62, 0.58);
    if (Math.abs(input.pitch) < 0.05) f.pitch *= Math.pow(0.35, dt); // gentle self-level
    // Banked turn: heading rate from roll and speed.
    f.heading += Math.sin(f.roll) * dt * (28 / Math.max(18, f.speed)) * 1.55;
  } else {
    f.roll *= Math.pow(0.001, dt);
    f.pitch *= Math.pow(0.001, dt);
    f.heading += input.roll * dt * clamp(f.speed / 22, 0, 0.5);
    // Rotation: pull back past flying speed to lift off.
    if (f.speed > 31 && input.pitch > 0.25) {
      f.airborne = true;
      f.pitch = 0.16;
      events.push({ type: 'liftoff' });
      say(f, 'Airborne! Follow the gold ring.', 3);
    }
  }

  // Stall: too slow with the nose high — nose drops, warning sounds.
  f.stall = f.airborne && f.speed < 24 && f.pitch > 0.08;
  if (f.stall) f.pitch -= dt * 0.55;

  // Wind gusts wander slowly; stronger near the volcano ring.
  const t = f.time;
  f.wind.gust = Math.sin(t * 0.37) * Math.cos(t * 0.23);
  const gustAmp = f.ringIndex >= 2 && f.ringIndex <= 4 ? 5.5 : 2.2;
  const wx = f.wind.x + f.wind.gust * gustAmp;
  const wz = f.wind.z + Math.cos(t * 0.31) * gustAmp * 0.6;

  // Velocity from heading/pitch, plus wind drift while airborne.
  const cp = Math.cos(f.pitch);
  const vx = Math.sin(f.heading) * cp * f.speed + (f.airborne ? wx : 0);
  const vz = Math.cos(f.heading) * cp * f.speed + (f.airborne ? wz : 0);
  // Lift: climb from pitch, sink when slow.
  let vy = 0;
  if (f.airborne) {
    vy = Math.sin(f.pitch) * f.speed - clamp((30 - f.speed) * 0.22, 0, 6);
    f.vy = vy;
  } else {
    f.vy = 0;
  }
  f.pos.x += vx * dt;
  f.pos.z += vz * dt;
  f.pos.y += vy * dt;

  // Soft world edge: nudge the courier back toward the archipelago.
  const dHome = Math.hypot(f.pos.x, f.pos.z);
  if (dHome > WORLD.bounds) {
    say(f, 'Turn back — the mail route ends at the reef.', 2.5);
    f.heading += dt * 0.35;
  }
  f.pos.y = Math.min(f.pos.y, 720);

  // Ground contact.
  const ground = Math.max(terrainHeight(f.pos.x, f.pos.z), WORLD.seaLevel);
  const gearY = ground + 2.2;
  if (f.pos.y <= gearY) {
    const rw = WORLD.runway;
    const onRunway = Math.abs(f.pos.x - rw.x) < rw.width * 0.85 &&
      Math.abs(f.pos.z - rw.z) < rw.length / 2 + 24;
    if (!f.airborne) {
      f.pos.y = gearY;
    } else if (onRunway && f.vy > -7.5 && Math.abs(f.roll) < 0.45 && f.speed < 58) {
      // A landing: grade it, roll out, finish when stopped after all rings.
      f.airborne = false;
      f.pos.y = gearY;
      f.pitch = 0;
      f.roll = 0;
      const quality = f.vy > -2 ? 'Silk landing' : f.vy > -4.5 ? 'Firm landing' : 'Bumpy landing';
      f.touchdown = { quality, vy: f.vy };
      events.push({ type: 'touchdown', quality });
      if (f.ringIndex >= RINGS.length) {
        const timeBonus = Math.max(0, Math.round(2400 - f.time * 6));
        const landingBonus = f.vy > -2 ? 800 : f.vy > -4.5 ? 450 : 200;
        f.score += timeBonus + landingBonus;
        say(f, `${quality}! Route complete.`, 6);
      } else {
        say(f, `${quality}. ${RINGS.length - f.ringIndex} rings still to fly.`, 4);
      }
    } else {
      f.phase = PHASE.CRASHED;
      f.crashReason = ground <= WORLD.seaLevel + 0.5
        ? 'You ditched in the sea.'
        : onRunway ? 'Too hard / too fast for the runway.' : 'You flew into the terrain.';
      events.push({ type: 'crash' });
      return;
    }
  }

  // Stopped on the runway with the route done = delivered.
  if (!f.airborne && f.ringIndex >= RINGS.length && f.speed < 1.2 && f.time > 5) {
    f.phase = PHASE.LANDED;
    if (f.score > f.best) {
      f.best = f.score;
      try { localStorage.setItem('emberwing-best', String(f.best)); } catch (e) { /* private mode */ }
    }
    events.push({ type: 'delivered' });
  }

  // Ring capture: pass within the hoop of the next ring.
  const ring = RINGS[f.ringIndex];
  if (ring && f.airborne) {
    const dx = f.pos.x - ring.x, dy = f.pos.y - ring.y, dz = f.pos.z - ring.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < ring.r) {
      const centre = 1 - dist / ring.r;
      const points = 1000 + Math.round(centre * 500);
      f.score += points;
      f.parcels += 1;
      f.ringIndex += 1;
      events.push({ type: 'ring', points, perfect: centre > 0.72, name: ring.name });
      say(f, centre > 0.72
        ? `Dead centre at ${ring.name}! +${points}`
        : `${ring.name} delivered. +${points}`, 3);
      if (f.ringIndex >= RINGS.length) say(f, 'All parcels delivered — land on the home runway!', 5);
    }
  }

  // Contrail trail points for the renderer.
  if (f.airborne && f.speed > 30) {
    f.trail.push({ x: f.pos.x, y: f.pos.y - 1, z: f.pos.z, age: 0 });
    if (f.trail.length > 90) f.trail.shift();
  }
  for (const p of f.trail) p.age += dt;
  f.trail = f.trail.filter((p) => p.age < 2.6);
}

export function say(f, text, seconds) {
  f.message = text;
  f.messageUntil = f.time + seconds;
}

export function nextObjective(f) {
  const ring = RINGS[f.ringIndex];
  if (ring) {
    return {
      x: ring.x, y: ring.y, z: ring.z, label: ring.name,
      dist: Math.hypot(f.pos.x - ring.x, f.pos.y - ring.y, f.pos.z - ring.z),
    };
  }
  const rw = WORLD.runway;
  return {
    x: rw.x, y: rw.elevation + 10, z: rw.z - 60, label: 'Home runway',
    dist: Math.hypot(f.pos.x - rw.x, f.pos.z - rw.z),
  };
}
