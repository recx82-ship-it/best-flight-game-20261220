// Emberwing Courier — the archipelago: terrain height field, islands,
// airfield, target rings, landmarks and deterministic scenery placement.
// World axes: x east, y up, z north. Units are metres-ish.

export const WORLD = {
  seaLevel: 0,
  runway: { x: 0, z: -420, heading: 0, length: 340, width: 26, elevation: 14 },
  bounds: 2600,
};

// Island peaks: [x, z, radius, height, kind]
const ISLANDS = [
  [0, -420, 520, 46, 'home'],        // airfield island (flattened near runway)
  [-780, 180, 430, 150, 'pine'],
  [720, 420, 470, 190, 'pine'],
  [-260, 980, 520, 240, 'volcano'],
  [980, -520, 420, 120, 'sand'],
  [-1080, -760, 460, 105, 'sand'],
  [240, 1560, 560, 175, 'pine'],
  [-1420, 760, 420, 130, 'pine'],
  [1500, 980, 480, 155, 'sand'],
  [60, -1280, 500, 95, 'sand'],
];

function smoothstep(a, b, t) {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

// Deterministic value noise from integer lattice hashing.
function hash2(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}
export function noise2(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

export function terrainHeight(x, z) {
  let h = -26; // seabed
  for (const [ix, iz, r, peak] of ISLANDS) {
    const dx = x - ix, dz = z - iz;
    const d = Math.sqrt(dx * dx + dz * dz) / r;
    if (d < 1.6) {
      const dome = Math.pow(Math.max(0, 1 - d * d), 1.35) * peak;
      h = Math.max(h, dome - 18);
    }
  }
  // Volcano crater dip.
  const vx = x + 260, vz = z - 980;
  const vd = Math.sqrt(vx * vx + vz * vz);
  if (vd < 150) h -= (1 - vd / 150) * 52;
  // Detail ridges, only above the shoreline so beaches stay smooth.
  if (h > 2) {
    h += (noise2(x / 130, z / 130) - 0.5) * 26 * smoothstep(2, 60, h);
    h += (noise2(x / 38, z / 38) - 0.5) * 7 * smoothstep(2, 40, h);
  }
  // Flatten the airfield plateau around the runway.
  const rw = WORLD.runway;
  const along = Math.abs(z - rw.z);
  const across = Math.abs(x - rw.x);
  const flat = smoothstep(300, 150, along) * smoothstep(190, 70, across);
  if (flat > 0) h = h * (1 - flat) + rw.elevation * flat;
  return h;
}

export function terrainKind(x, z, h) {
  if (h < 1.5) return 'sand';
  const vx = x + 260, vz = z - 980;
  if (Math.sqrt(vx * vx + vz * vz) < 300 && h > 60) return 'lava-rock';
  if (h > 165) return 'snow';
  if (h > 95) return 'rock';
  return noise2(x / 90 + 40, z / 90) > 0.42 ? 'forest' : 'grass';
}

// The courier route: 10 glowing rings threading the archipelago, then home.
export const RINGS = [
  { x: 0, y: 120, z: 60, r: 34, name: 'Harbour Gate' },
  { x: -520, y: 170, z: 330, r: 32, name: 'Pinewatch' },
  { x: -880, y: 230, z: 760, r: 30, name: 'Gullspire' },
  { x: -300, y: 330, z: 1080, r: 30, name: 'Ember Crown' },
  { x: 420, y: 250, z: 1280, r: 32, name: 'Aurora Shelf' },
  { x: 900, y: 200, z: 760, r: 30, name: 'Tide Lantern' },
  { x: 980, y: 150, z: 60, r: 32, name: 'Coral Bend' },
  { x: 760, y: 130, z: -560, r: 30, name: 'Suncatcher' },
  { x: 240, y: 110, z: -980, r: 32, name: 'South Shoal' },
  { x: -160, y: 95, z: -700, r: 34, name: 'Homeward' },
];

// Landmarks drawn as billboards / simple solids by the renderer.
export const LANDMARKS = [
  { kind: 'lighthouse', x: 430, z: -760, label: 'Tide Lantern Light' },
  { kind: 'tower', x: 70, z: -330, label: 'Emberwing Tower' },
  { kind: 'hangar', x: -64, z: -470, label: 'Hangar 1' },
  { kind: 'hangar', x: -64, z: -390, label: 'Hangar 2' },
  { kind: 'windmill', x: -640, z: 90, label: 'Pinewatch Mill' },
  { kind: 'windmill', x: 620, z: 300, label: 'East Mill' },
  { kind: 'village', x: 180, z: -640, label: 'Port Ember' },
  { kind: 'village', x: -980, z: -640, label: 'Shoal Village' },
  { kind: 'village', x: 1080, z: -420, label: 'Coral Village' },
];

// Deterministic scenery: pines, palms, rocks and houses scattered by hash.
export function scatterScenery() {
  const items = [];
  let seed = 1234567;
  const rand = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) | 0;
    return ((seed >>> 0) / 4294967296);
  };
  for (let i = 0; i < 2600; i++) {
    const x = (rand() * 2 - 1) * 1900;
    const z = (rand() * 2 - 1) * 1900;
    const h = terrainHeight(x, z);
    if (h < 3 || h > 150) continue;
    if (Math.abs(x) < 60 && Math.abs(z + 420) < 260) continue; // keep runway clear
    const kind = h < 9 ? 'palm' : (rand() > 0.16 ? 'pine' : 'rock');
    items.push({ kind, x, z, y: h, s: 0.7 + rand() * 0.9, rot: rand() * 6.28 });
  }
  // Houses clustered at the villages.
  for (const lm of LANDMARKS.filter((l) => l.kind === 'village')) {
    for (let i = 0; i < 14; i++) {
      const x = lm.x + (rand() * 2 - 1) * 85;
      const z = lm.z + (rand() * 2 - 1) * 85;
      const h = terrainHeight(x, z);
      if (h > 2) items.push({ kind: 'house', x, z, y: h, s: 0.8 + rand() * 0.7, rot: rand() * 6.28 });
    }
  }
  // Buoys marking the harbour channel.
  for (let i = 0; i < 8; i++) {
    items.push({ kind: 'buoy', x: -120 + i * 34, z: -1080 + Math.sin(i) * 26, y: 0, s: 1, rot: i });
  }
  return items;
}

export const CLOUDS = (() => {
  const out = [];
  let seed = 987654;
  const rand = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) | 0;
    return ((seed >>> 0) / 4294967296);
  };
  for (let i = 0; i < 90; i++) {
    out.push({
      x: (rand() * 2 - 1) * 2400,
      y: 340 + rand() * 260,
      z: (rand() * 2 - 1) * 2400,
      s: 90 + rand() * 190,
      drift: 1.5 + rand() * 3,
    });
  }
  return out;
})();

export function compassName(headingDeg) {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return names[Math.round(((headingDeg % 360) + 360) % 360 / 45) % 8];
}
