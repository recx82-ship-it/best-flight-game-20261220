// Emberwing Courier — entry point: input (keyboard + mouse), game loop,
// phase changes, sound hooks, and deterministic screenshot poses (?shot=1..4)
// so the entry screenshots are real renders of this exact code.

import { Renderer } from './render.js';
import { drawHud } from './hud.js';
import { FlightAudio } from './audio.js';
import { PHASE, newFlight, stepFlight } from './flight.js';
import { RINGS } from './world.js';

const canvas = document.getElementById('game');
const renderer = new Renderer(canvas);
const audio = new FlightAudio();
let flight = newFlight();
const keys = new Set();
let mouseSteer = { x: 0, y: 0, active: false };
let lastStallBeep = 0;

function resize() { renderer.resize(); }
window.addEventListener('resize', resize);
resize();

function startFlight() {
  const best = flight.best;
  flight = newFlight();
  flight.best = best;
  flight.phase = PHASE.FLYING;
  audio.start();
}

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  keys.add(k);
  if (k === 'enter') {
    if (flight.phase !== PHASE.FLYING && flight.phase !== PHASE.PAUSED) startFlight();
  } else if (k === 'r') {
    startFlight();
  } else if (k === 'p' || k === 'escape') {
    if (flight.phase === PHASE.FLYING) flight.phase = PHASE.PAUSED;
    else if (flight.phase === PHASE.PAUSED) flight.phase = PHASE.FLYING;
    else if (flight.phase === PHASE.HELP) flight.phase = PHASE.TITLE;
  } else if (k === 'h') {
    flight.phase = flight.phase === PHASE.HELP ? PHASE.TITLE : PHASE.HELP;
  } else if (k === 'c') {
    flight.camera = flight.camera === 'chase' ? 'cockpit' : 'chase';
  } else if (k === 'm') {
    audio.toggleMute();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

canvas.addEventListener('pointerdown', () => {
  audio.start();
  if (flight.phase === PHASE.TITLE || flight.phase === PHASE.CRASHED || flight.phase === PHASE.LANDED) {
    startFlight();
  }
});
canvas.addEventListener('pointermove', (e) => {
  mouseSteer = {
    x: (e.clientX / window.innerWidth) * 2 - 1,
    y: (e.clientY / window.innerHeight) * 2 - 1,
    active: true,
  };
});
canvas.addEventListener('wheel', (e) => {
  flight.throttle = Math.min(1, Math.max(0, flight.throttle - Math.sign(e.deltaY) * 0.08));
}, { passive: true });

function readInput() {
  let pitch = 0, roll = 0, throttleDelta = 0;
  if (keys.has('arrowdown') || keys.has('s')) pitch += 1;   // pull back: climb
  if (keys.has('arrowup') || keys.has('w')) pitch -= 1;     // push: dive
  if (keys.has('arrowright') || keys.has('d')) roll += 1;
  if (keys.has('arrowleft') || keys.has('a')) roll -= 1;
  if (keys.has('shift') || keys.has(' ')) throttleDelta += 1;
  if (keys.has('control') || keys.has('x')) throttleDelta -= 1;
  if (mouseSteer.active && Math.abs(mouseSteer.x) > 0.12) roll += mouseSteer.x * 0.9;
  if (mouseSteer.active && Math.abs(mouseSteer.y) > 0.18) pitch += -mouseSteer.y * 0.7;
  return {
    pitch: Math.max(-1, Math.min(1, pitch)),
    roll: Math.max(-1, Math.min(1, roll)),
    throttleDelta,
    brake: keys.has('control') || keys.has('x'),
  };
}

function handleEvents(events, now) {
  for (const ev of events) {
    if (ev.type === 'ring') audio.ringChime(ev.perfect);
    else if (ev.type === 'touchdown') audio.thud();
    else if (ev.type === 'crash') audio.crash();
    else if (ev.type === 'delivered') audio.fanfare();
    else if (ev.type === 'liftoff') audio.blip(660, 0.2, 'triangle', 0.1);
  }
  if (flight.stall && now - lastStallBeep > 0.7) {
    audio.stallWarning();
    lastStallBeep = now;
  }
}

// Deterministic poses for the entry screenshots: real game state, rendered
// by the same code path as play. ?shot=1 chase+ring, 2 banked volcano,
// 3 cockpit landing approach, 4 title over the airfield.
function applyShotPose(n) {
  flight = newFlight();
  flight.best = 12450;
  if (n === 1) {
    flight.phase = PHASE.FLYING;
    flight.pos = { x: -26, y: 116, z: -150 };
    flight.heading = 0.06; flight.pitch = 0.05; flight.roll = -0.12;
    flight.speed = 54; flight.throttle = 0.82; flight.airborne = true;
    flight.score = 0; flight.time = 38;
    flight.message = 'Harbour Gate ahead — thread the gold ring!';
    flight.messageUntil = 999;
  } else if (n === 2) {
    flight.phase = PHASE.FLYING;
    flight.pos = { x: -430, y: 265, z: 260 };
    flight.heading = -0.62; flight.pitch = 0.06; flight.roll = -0.46;
    flight.speed = 63; flight.throttle = 0.9; flight.airborne = true;
    flight.ringIndex = 2; flight.parcels = 2; flight.score = 2910; flight.time = 154;
    flight.message = 'Banking for Gullspire over Pinewatch Island';
    flight.messageUntil = 999;
  } else if (n === 3) {
    flight.phase = PHASE.FLYING;
    flight.camera = 'cockpit';
    flight.pos = { x: 4, y: 56, z: -790 };
    flight.heading = 0.01; flight.pitch = -0.07; flight.roll = 0.04;
    flight.speed = 38; flight.throttle = 0.34; flight.airborne = true;
    flight.ringIndex = RINGS.length; flight.parcels = RINGS.length;
    flight.score = 15230; flight.time = 412;
    flight.message = 'All parcels delivered — land on the home runway!';
    flight.messageUntil = 999;
  } else {
    flight.phase = PHASE.TITLE;
    flight.pos = { x: 0, y: 16.2, z: -480 };
    flight.heading = 0; flight.speed = 0; flight.throttle = 0;
  }
  // Seed a contrail behind the aircraft for the airborne poses.
  if (flight.airborne) {
    for (let i = 1; i <= 26; i++) {
      flight.trail.push({
        x: flight.pos.x - Math.sin(flight.heading) * i * 9,
        y: flight.pos.y - 1 - i * 0.12,
        z: flight.pos.z - Math.cos(flight.heading) * i * 9,
        age: i * 0.08,
      });
    }
  }
}

const shotParam = new URLSearchParams(location.search).get('shot');
const shotMode = shotParam ? Number(shotParam) : 0;
if (shotMode) applyShotPose(shotMode);

let last = performance.now();
function frame(nowMs) {
  const now = nowMs / 1000;
  const dt = Math.min(0.05, (nowMs - last) / 1000);
  last = nowMs;
  if (!shotMode) {
    const events = [];
    stepFlight(flight, readInput(), dt, events);
    handleEvents(events, now);
    audio.update(flight.throttle, flight.speed, flight.phase === PHASE.FLYING);
  } else {
    flight.propAngle += dt * 30;
  }
  renderer.draw(flight, shotMode ? 12.5 : now);
  drawHud(renderer.ctx, flight, renderer.W, renderer.H, shotMode ? 12.5 : now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Exposed for local play-testing in the console.
window.emberwing = { get flight() { return flight; }, startFlight };
