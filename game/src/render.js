// Emberwing Courier — renderer. A hand-rolled 3D projection on a 2D canvas:
// shaded terrain mesh over a dawn sea, billboard scenery, glowing target
// rings, a detailed chase-view aircraft (or cockpit), clouds and sun.
// No libraries, no assets — every pixel is drawn from code.

import { WORLD, RINGS, LANDMARKS, CLOUDS, terrainHeight, terrainKind, scatterScenery } from './world.js';

const SCENERY = scatterScenery();
const SUN = normalize({ x: -0.55, y: 0.42, z: 0.72 });

function normalize(v) {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}
function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
function mix(c1, c2, t) {
  return [0, 1, 2].map((i) => Math.round(c1[i] + (c2[i] - c1[i]) * t));
}
function css(c, a = 1) { return `rgba(${c[0]},${c[1]},${c[2]},${a})`; }

const PALETTE = {
  sand: [232, 205, 150], grass: [96, 168, 92], forest: [52, 122, 74],
  rock: [128, 116, 108], snow: [244, 248, 252], 'lava-rock': [74, 58, 58],
};

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.W = 1280; this.H = 720;
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = window.innerWidth; this.H = window.innerHeight;
    this.canvas.width = Math.round(this.W * dpr);
    this.canvas.height = Math.round(this.H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Camera basis from the flight state; chase cam sits behind/above.
  camera(f) {
    const back = f.camera === 'cockpit' ? 0 : 34;
    const up = f.camera === 'cockpit' ? 2.4 : 11;
    const fx = Math.sin(f.heading) * Math.cos(f.pitch);
    const fy = Math.sin(f.pitch);
    const fz = Math.cos(f.heading) * Math.cos(f.pitch);
    const cam = {
      x: f.pos.x - fx * back,
      y: f.pos.y - fy * back + up,
      z: f.pos.z - fz * back,
    };
    // Look slightly ahead of the aircraft.
    const look = { x: f.pos.x + fx * 60, y: f.pos.y + fy * 60 - 2, z: f.pos.z + fz * 60 };
    let fwd = normalize({ x: look.x - cam.x, y: look.y - cam.y, z: look.z - cam.z });
    let right = normalize({ x: fwd.z, y: 0, z: -fwd.x });
    if (Math.hypot(right.x, right.z) < 0.01) right = { x: 1, y: 0, z: 0 };
    let upv = {
      x: right.y * fwd.z - right.z * fwd.y,
      y: right.z * fwd.x - right.x * fwd.z,
      z: right.x * fwd.y - right.y * fwd.x,
    };
    // Roll the world opposite the bank (partial in chase view).
    const rollAmt = f.camera === 'cockpit' ? f.roll : f.roll * 0.55;
    const cr = Math.cos(rollAmt), sr = Math.sin(rollAmt);
    const r2 = { x: right.x * cr + upv.x * sr, y: right.y * cr + upv.y * sr, z: right.z * cr + upv.z * sr };
    const u2 = { x: upv.x * cr - right.x * sr, y: upv.y * cr - right.y * sr, z: upv.z * cr - right.z * sr };
    this.cam = cam; this.fwd = fwd; this.right = r2; this.upv = u2;
    this.focal = this.H * 0.92;
  }

  project(p) {
    const dx = p.x - this.cam.x, dy = p.y - this.cam.y, dz = p.z - this.cam.z;
    const cz = dx * this.fwd.x + dy * this.fwd.y + dz * this.fwd.z;
    if (cz < 2) return null;
    const cx = dx * this.right.x + dy * this.right.y + dz * this.right.z;
    const cy = dx * this.upv.x + dy * this.upv.y + dz * this.upv.z;
    return {
      x: this.W / 2 + (cx / cz) * this.focal,
      y: this.H / 2 - (cy / cz) * this.focal,
      z: cz, s: this.focal / cz,
    };
  }

  draw(f, now) {
    const { ctx, W, H } = this;
    this.camera(f);
    this.drawSky(f, now);
    this.drawSea(f, now);
    this.drawTerrain(f);
    this.drawRunway(f);
    this.drawScenery(f, now);
    this.drawRings(f, now);
    this.drawClouds(f, now);
    this.drawTrail(f);
    if (f.camera === 'cockpit') this.drawCockpit(f, now);
    else this.drawAircraft(f, now);
    // Dawn vignette.
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
    vg.addColorStop(0, 'rgba(20,10,40,0)');
    vg.addColorStop(1, 'rgba(20,10,40,0.34)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }

  drawSky(f, now) {
    const { ctx, W, H } = this;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#2b4a8f');
    g.addColorStop(0.38, '#6fa8d8');
    g.addColorStop(0.62, '#f6c98b');
    g.addColorStop(0.78, '#ffb27a');
    g.addColorStop(1, '#7fb2c9');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // Sun disc + glow, projected from its direction.
    const sunP = this.project({
      x: this.cam.x + SUN.x * 4000, y: this.cam.y + SUN.y * 4000, z: this.cam.z + SUN.z * 4000,
    });
    if (sunP) {
      const glow = ctx.createRadialGradient(sunP.x, sunP.y, 4, sunP.x, sunP.y, 260);
      glow.addColorStop(0, 'rgba(255,236,190,0.95)');
      glow.addColorStop(0.18, 'rgba(255,205,130,0.55)');
      glow.addColorStop(1, 'rgba(255,190,120,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sunP.x - 260, sunP.y - 260, 520, 520);
      ctx.beginPath();
      ctx.arc(sunP.x, sunP.y, 34, 0, 6.29);
      ctx.fillStyle = '#fff3d0';
      ctx.fill();
    }
    // A few dawn birds, simple flapping arcs.
    ctx.strokeStyle = 'rgba(40,50,80,0.65)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      const bx = ((i * 173 + now * 14) % (W + 120)) - 60;
      const by = 90 + (i % 3) * 34 + Math.sin(now * 2 + i) * 5;
      const flap = Math.sin(now * 9 + i * 1.7) * 5;
      ctx.beginPath();
      ctx.moveTo(bx - 9, by + flap);
      ctx.quadraticCurveTo(bx - 3, by - 3, bx, by);
      ctx.quadraticCurveTo(bx + 3, by - 3, bx + 9, by + flap);
      ctx.stroke();
    }
  }

  drawSea(f, now) {
    const { ctx, W, H } = this;
    // Fill everything below the horizon line with sea first, so terrain
    // islands sit in water instead of floating over the sky gradient.
    const horiz = this.project({
      x: this.cam.x + this.fwd.x * 4000, y: this.cam.y, z: this.cam.z + this.fwd.z * 4000,
    });
    const hy = horiz ? horiz.y : H * 0.52;
    const rollAmt = f.camera === 'cockpit' ? f.roll : f.roll * 0.55;
    ctx.save();
    ctx.translate(W / 2, hy);
    ctx.rotate(rollAmt);
    const g = ctx.createLinearGradient(0, -40, 0, H);
    g.addColorStop(0, '#7fb6c9');
    g.addColorStop(0.25, '#3d8db4');
    g.addColorStop(0.65, '#22719f');
    g.addColorStop(1, '#185a86');
    ctx.fillStyle = g;
    ctx.fillRect(-W, 0, W * 2, H * 1.6);
    ctx.restore();
    ctx.fillStyle = 'rgba(255,225,170,0.5)';
    const step = 90;
    const gx = Math.round(f.pos.x / step), gz = Math.round(f.pos.z / step);
    for (let i = -16; i <= 16; i++) {
      for (let j = -16; j <= 16; j++) {
        const x = (gx + i) * step, z = (gz + j) * step;
        if (terrainHeight(x, z) > 1) continue;
        const tw = Math.sin(now * 2.4 + x * 0.11 + z * 0.07);
        if (tw < 0.55) continue;
        const p = this.project({ x, y: 0.4, z });
        if (!p || p.x < 0 || p.x > W || p.y < 0 || p.y > H) continue;
        const w = clamp(p.s * 7, 1, 16);
        ctx.fillRect(p.x - w / 2, p.y, w, Math.max(1, w * 0.14));
      }
    }
  }

  drawTerrain(f) {
    const { ctx } = this;
    const step = 58, R = 1500;
    const cx = Math.round(f.pos.x / step) * step;
    const cz = Math.round(f.pos.z / step) * step;
    const cells = [];
    for (let x = cx - R; x < cx + R; x += step) {
      for (let z = cz - R; z < cz + R; z += step) {
        const mx = x + step / 2, mz = z + step / 2;
        const mh = terrainHeight(mx, mz);
        if (mh < -7) continue;
        const dist = Math.hypot(mx - this.cam.x, mz - this.cam.z);
        if (dist > 1750) continue;
        cells.push({ x, z, mh, dist });
      }
    }
    cells.sort((a, b) => b.dist - a.dist);
    for (const cell of cells) {
      const pts3 = [
        [cell.x, cell.z], [cell.x + step, cell.z],
        [cell.x + step, cell.z + step], [cell.x, cell.z + step],
      ].map(([x, z]) => ({ x, y: Math.max(terrainHeight(x, z), -2), z }));
      const pts = pts3.map((p) => this.project(p));
      if (pts.some((p) => !p)) continue;
      // Face normal for sun shading.
      const a = pts3[0], b = pts3[1], c = pts3[3];
      const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
      const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const light = 0.55 + 0.55 * Math.max(0, nx * SUN.x + ny * SUN.y + nz * SUN.z);
      const kind = terrainKind(cell.x + step / 2, cell.z + step / 2, cell.mh);
      let col = PALETTE[kind].map((v) => clamp(Math.round(v * light), 0, 255));
      if (cell.mh < 1.5) col = mix(col, [64, 140, 175], clamp((1.5 - cell.mh) / 9, 0, 0.85));
      // Aerial perspective toward the dawn haze.
      const haze = clamp((cell.dist - 500) / 1500, 0, 0.62);
      col = mix(col, [214, 196, 178], haze);
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      ctx.fillStyle = css(col);
      ctx.fill();
    }
    // Volcano lava glow at the crater.
    const lava = this.project({ x: -260, y: terrainHeight(-260, 980) + 6, z: 980 });
    if (lava) {
      const r = clamp(lava.s * 42, 2, 90);
      const g = ctx.createRadialGradient(lava.x, lava.y, 1, lava.x, lava.y, r);
      g.addColorStop(0, 'rgba(255,170,60,0.9)');
      g.addColorStop(0.5, 'rgba(240,90,30,0.45)');
      g.addColorStop(1, 'rgba(240,90,30,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(lava.x, lava.y, r, 0, 6.29); ctx.fill();
    }
  }

  drawRunway(f) {
    const { ctx } = this;
    const rw = WORLD.runway;
    const hw = rw.width / 2, hl = rw.length / 2;
    const quad = (x0, z0, x1, z1, y, style) => {
      const pts = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]
        .map(([x, z]) => this.project({ x, y, z }));
      if (pts.some((p) => !p)) return;
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      ctx.fillStyle = style;
      ctx.fill();
    };
    quad(rw.x - hw - 5, rw.z - hl - 8, rw.x + hw + 5, rw.z + hl + 8, rw.elevation + 0.25, '#8a7a5f');
    quad(rw.x - hw, rw.z - hl, rw.x + hw, rw.z + hl, rw.elevation + 0.4, '#3c4148');
    // Centreline dashes + threshold bars.
    for (let i = 0; i < 12; i++) {
      const z = rw.z - hl + 18 + i * 27;
      quad(rw.x - 0.9, z, rw.x + 0.9, z + 13, rw.elevation + 0.55, '#f4f1e4');
    }
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      quad(rw.x + i * 3.4 - 1, rw.z - hl + 4, rw.x + i * 3.4 + 1, rw.z - hl + 20, rw.elevation + 0.55, '#f4f1e4');
    }
    // Edge lights, lit amber.
    for (let i = 0; i <= 10; i++) {
      const z = rw.z - hl + i * (rw.length / 10);
      for (const sx of [-1, 1]) {
        const p = this.project({ x: rw.x + sx * (hw + 2.5), y: rw.elevation + 1.2, z });
        if (!p) continue;
        const r = clamp(p.s * 0.9, 1, 5);
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.29);
        ctx.fillStyle = '#ffd98a'; ctx.fill();
      }
    }
  }

  drawScenery(f, now) {
    const items = [];
    for (const s of SCENERY) {
      const d = Math.hypot(s.x - this.cam.x, s.z - this.cam.z);
      if (d < 1150) items.push({ ...s, d });
    }
    for (const lm of LANDMARKS) {
      const y = terrainHeight(lm.x, lm.z);
      const d = Math.hypot(lm.x - this.cam.x, lm.z - this.cam.z);
      if (d < 1600) items.push({ kind: lm.kind, x: lm.x, z: lm.z, y, s: 1, d, label: lm.label });
    }
    items.sort((a, b) => b.d - a.d);
    for (const it of items) {
      const p = this.project({ x: it.x, y: it.y, z: it.z });
      if (!p || p.x < -90 || p.x > this.W + 90 || p.y < -120 || p.y > this.H + 60) continue;
      this.drawSceneryItem(it, p, now);
    }
  }

  drawSceneryItem(it, p, now) {
    const { ctx } = this;
    const u = p.s; // pixels per metre at this depth
    const shadow = (w) => {
      ctx.beginPath();
      ctx.ellipse(p.x + w * 0.35, p.y, w, w * 0.22, 0, 0, 6.29);
      ctx.fillStyle = 'rgba(30,50,40,0.28)';
      ctx.fill();
    };
    if (it.kind === 'pine' || it.kind === 'palm') {
      const h = (it.kind === 'pine' ? 15 : 10) * it.s * u;
      if (h < 3) return;
      shadow(h * 0.32);
      ctx.strokeStyle = '#6b4a2f';
      ctx.lineWidth = Math.max(1, h * 0.07);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - h * 0.4); ctx.stroke();
      if (it.kind === 'pine') {
        for (let i = 0; i < 3; i++) {
          const w = h * (0.52 - i * 0.13), y0 = p.y - h * (0.32 + i * 0.24);
          ctx.beginPath();
          ctx.moveTo(p.x - w / 2, y0); ctx.lineTo(p.x + w / 2, y0); ctx.lineTo(p.x, y0 - h * 0.34);
          ctx.closePath();
          ctx.fillStyle = i % 2 ? '#2e6b46' : '#357a4e';
          ctx.fill();
        }
      } else {
        ctx.strokeStyle = '#3f9e5f';
        ctx.lineWidth = Math.max(1, h * 0.05);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * 6.28 + it.rot;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y - h * 0.42);
          ctx.quadraticCurveTo(
            p.x + Math.cos(a) * h * 0.3, p.y - h * 0.62,
            p.x + Math.cos(a) * h * 0.48, p.y - h * 0.4);
          ctx.stroke();
        }
      }
    } else if (it.kind === 'house') {
      const w = 11 * it.s * u, h = 7 * it.s * u;
      if (w < 3) return;
      shadow(w * 0.6);
      ctx.fillStyle = '#f2e3c8';
      ctx.fillRect(p.x - w / 2, p.y - h, w, h);
      ctx.beginPath();
      ctx.moveTo(p.x - w * 0.62, p.y - h);
      ctx.lineTo(p.x + w * 0.62, p.y - h);
      ctx.lineTo(p.x, p.y - h * 1.55);
      ctx.closePath();
      ctx.fillStyle = '#c4553b';
      ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      ctx.fillRect(p.x - w * 0.12, p.y - h * 0.62, w * 0.24, h * 0.34);
    } else if (it.kind === 'rock') {
      const w = 6 * it.s * u;
      if (w < 2) return;
      ctx.beginPath();
      ctx.moveTo(p.x - w / 2, p.y); ctx.lineTo(p.x - w * 0.2, p.y - w * 0.7);
      ctx.lineTo(p.x + w * 0.3, p.y - w * 0.5); ctx.lineTo(p.x + w / 2, p.y);
      ctx.closePath();
      ctx.fillStyle = '#8d857c'; ctx.fill();
    } else if (it.kind === 'buoy') {
      const h = 4 * u;
      if (h < 2) return;
      const bob = Math.sin(now * 1.8 + it.rot * 2) * h * 0.12;
      ctx.fillStyle = '#e2543e';
      ctx.beginPath();
      ctx.moveTo(p.x - h * 0.4, p.y + bob); ctx.lineTo(p.x + h * 0.4, p.y + bob);
      ctx.lineTo(p.x, p.y - h + bob); ctx.closePath(); ctx.fill();
      if (Math.sin(now * 3 + it.rot) > 0.4) {
        ctx.beginPath(); ctx.arc(p.x, p.y - h + bob, Math.max(1.5, h * 0.14), 0, 6.29);
        ctx.fillStyle = '#fff2b0'; ctx.fill();
      }
    } else if (it.kind === 'lighthouse') {
      const h = 46 * u, w = 9 * u;
      if (h < 6) return;
      shadow(w);
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = i % 2 ? '#e2543e' : '#f6f0e2';
        const ww = w * (1 - i * 0.09);
        ctx.fillRect(p.x - ww / 2, p.y - h * (i + 1) / 5, ww, h / 5);
      }
      ctx.fillStyle = '#33404f';
      ctx.fillRect(p.x - w * 0.34, p.y - h - h * 0.12, w * 0.68, h * 0.12);
      const beamA = now * 0.7;
      const bx = p.x + Math.cos(beamA) * h * 2.6, by = p.y - h - h * 0.06 + Math.sin(beamA) * h * 0.35;
      const bg = ctx.createLinearGradient(p.x, p.y - h, bx, by);
      bg.addColorStop(0, 'rgba(255,240,180,0.5)');
      bg.addColorStop(1, 'rgba(255,240,180,0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - h - h * 0.12); ctx.lineTo(bx, by - h * 0.16); ctx.lineTo(bx, by + h * 0.16);
      ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.arc(p.x, p.y - h - h * 0.06, Math.max(2, h * 0.05), 0, 6.29);
      ctx.fillStyle = '#fff6c8'; ctx.fill();
    } else if (it.kind === 'tower') {
      const h = 30 * u, w = 8 * u;
      if (h < 5) return;
      shadow(w);
      ctx.fillStyle = '#e8ddc8';
      ctx.fillRect(p.x - w / 2, p.y - h * 0.78, w, h * 0.78);
      ctx.fillStyle = '#2e4a66';
      ctx.fillRect(p.x - w * 0.72, p.y - h, w * 1.44, h * 0.24);
      ctx.fillStyle = '#bfe6ff';
      ctx.fillRect(p.x - w * 0.6, p.y - h * 0.95, w * 1.2, h * 0.13);
      if (Math.sin(now * 4) > 0) {
        ctx.beginPath(); ctx.arc(p.x, p.y - h - 3, Math.max(1.5, h * 0.04), 0, 6.29);
        ctx.fillStyle = '#ff5a4e'; ctx.fill();
      }
    } else if (it.kind === 'hangar') {
      const w = 34 * u, h = 13 * u;
      if (w < 5) return;
      shadow(w * 0.55);
      ctx.beginPath();
      ctx.moveTo(p.x - w / 2, p.y);
      ctx.quadraticCurveTo(p.x, p.y - h * 1.7, p.x + w / 2, p.y);
      ctx.closePath();
      ctx.fillStyle = '#7d94a6'; ctx.fill();
      ctx.fillStyle = '#54697a';
      ctx.fillRect(p.x - w * 0.3, p.y - h * 0.72, w * 0.6, h * 0.72);
    } else if (it.kind === 'windmill') {
      const h = 34 * u;
      if (h < 5) return;
      shadow(h * 0.2);
      ctx.fillStyle = '#efe4cc';
      ctx.beginPath();
      ctx.moveTo(p.x - h * 0.14, p.y); ctx.lineTo(p.x - h * 0.07, p.y - h * 0.72);
      ctx.lineTo(p.x + h * 0.07, p.y - h * 0.72); ctx.lineTo(p.x + h * 0.14, p.y);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#8a6a45';
      ctx.lineWidth = Math.max(1.4, h * 0.035);
      for (let i = 0; i < 4; i++) {
        const a = now * 0.9 + i * Math.PI / 2 + it.x;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - h * 0.74);
        ctx.lineTo(p.x + Math.cos(a) * h * 0.42, p.y - h * 0.74 + Math.sin(a) * h * 0.42);
        ctx.stroke();
      }
    }
  }

  drawRings(f, now) {
    const { ctx } = this;
    const sorted = RINGS.map((r, i) => ({ r, i, d: Math.hypot(r.x - this.cam.x, r.z - this.cam.z) }))
      .sort((a, b) => b.d - a.d);
    for (const { r, i } of sorted) {
      const state = i < f.ringIndex ? 'done' : i === f.ringIndex ? 'next' : 'later';
      // Ring plane faces the route direction (toward previous point).
      const prev = i === 0 ? { x: 0, z: -420 } : RINGS[i - 1];
      let nx = r.x - prev.x, nz = r.z - prev.z;
      const nl = Math.hypot(nx, nz) || 1;
      nx /= nl; nz /= nl;
      const rx = nz, rz = -nx; // ring-local right
      const pts = [];
      for (let k = 0; k <= 40; k++) {
        const a = (k / 40) * Math.PI * 2;
        const px = r.x + rx * Math.cos(a) * r.r;
        const pz = r.z + rz * Math.cos(a) * r.r;
        const py = r.y + Math.sin(a) * r.r;
        pts.push(this.project({ x: px, y: py, z: pz }));
      }
      if (pts.some((p) => !p)) continue;
      const pulse = state === 'next' ? 1 + Math.sin(now * 4) * 0.25 : 1;
      const colours = { next: '#ffd23e', later: 'rgba(110,220,255,0.75)', done: 'rgba(90,230,140,0.55)' };
      // Glow pass then core pass.
      for (const [width, style] of [[9 * pulse, state === 'next' ? 'rgba(255,190,40,0.35)' : 'rgba(120,200,255,0.16)'],
                                    [3.6 * pulse, colours[state]]]) {
        ctx.beginPath();
        pts.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.strokeStyle = style;
        ctx.lineWidth = width;
        ctx.stroke();
      }
      // Rotating chevrons on the active ring + name label.
      const centre = this.project({ x: r.x, y: r.y, z: r.z });
      if (centre && state === 'next') {
        ctx.fillStyle = '#fff3c4';
        ctx.font = `700 ${clamp(centre.s * 7, 11, 22)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(`${i + 1} · ${r.name}`, centre.x, centre.y - centre.s * r.r - 12);
        for (let k = 0; k < 4; k++) {
          const a = now * 1.6 + k * Math.PI / 2;
          const px = r.x + rx * Math.cos(a) * r.r;
          const pz = r.z + rz * Math.cos(a) * r.r;
          const py = r.y + Math.sin(a) * r.r;
          const p = this.project({ x: px, y: py, z: pz });
          if (!p) continue;
          ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.s * 2.2, 2, 7), 0, 6.29);
          ctx.fillStyle = '#fff8dc'; ctx.fill();
        }
      }
    }
  }

  drawClouds(f, now) {
    const { ctx } = this;
    const list = CLOUDS.map((c) => ({
      ...c, x: c.x + ((now * c.drift) % 400),
      d: Math.hypot(c.x - this.cam.x, c.z - this.cam.z),
    })).filter((c) => c.d < 2600).sort((a, b) => b.d - a.d);
    for (const c of list) {
      const p = this.project({ x: c.x, y: c.y, z: c.z });
      if (!p) continue;
      const w = c.s * p.s;
      if (w < 8 || p.x < -w || p.x > this.W + w) continue;
      const alpha = clamp(0.5 - c.d / 6000, 0.12, 0.5);
      for (const [ox, oy, s] of [[0, 0, 1], [-0.45, 0.12, 0.7], [0.45, 0.1, 0.75], [0.1, -0.22, 0.6]]) {
        const g = ctx.createRadialGradient(p.x + ox * w, p.y + oy * w * 0.4, 1, p.x + ox * w, p.y + oy * w * 0.4, w * 0.5 * s);
        g.addColorStop(0, `rgba(255,244,230,${alpha})`);
        g.addColorStop(1, 'rgba(255,244,230,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(p.x + ox * w, p.y + oy * w * 0.4, w * 0.5 * s, w * 0.2 * s, 0, 0, 6.29);
        ctx.fill();
      }
    }
  }

  drawTrail(f) {
    const { ctx } = this;
    for (const side of [-7, 7]) {
      ctx.beginPath();
      let started = false;
      for (const p of f.trail) {
        const q = this.project({
          x: p.x + Math.cos(f.heading) * side, y: p.y, z: p.z - Math.sin(f.heading) * side,
        });
        if (!q) { started = false; continue; }
        if (!started) { ctx.moveTo(q.x, q.y); started = true; } else ctx.lineTo(q.x, q.y);
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }

  // Detailed chase-view aircraft, banked with the flight state.
  drawAircraft(f, now) {
    const { ctx, W, H } = this;
    const cx = W / 2, cy = H * 0.60;
    const s = Math.min(W, H) / 620;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(f.roll * 0.9);
    ctx.scale(s, s);
    // Ground shadow blob when low.
    const agl = f.pos.y - Math.max(terrainHeight(f.pos.x, f.pos.z), 0);
    if (agl < 90) {
      ctx.beginPath();
      ctx.ellipse(14, 118 + agl * 0.4, 120, 16, 0, 0, 6.29);
      ctx.fillStyle = `rgba(20,40,50,${clamp(0.32 - agl / 320, 0, 0.32)})`;
      ctx.fill();
    }
    // Wings (swept, ember-orange tips).
    const wing = (dir) => {
      ctx.beginPath();
      ctx.moveTo(dir * 14, 6);
      ctx.lineTo(dir * 196, 44);
      ctx.lineTo(dir * 208, 58);
      ctx.lineTo(dir * 120, 44);
      ctx.lineTo(dir * 22, 30);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, 0, dir * 210, 0);
      g.addColorStop(0, '#f4f7fa');
      g.addColorStop(0.72, '#d7e3ee');
      g.addColorStop(1, '#ff7a3c');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(40,60,90,0.35)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      // Aileron line + navigation light.
      ctx.beginPath();
      ctx.moveTo(dir * 128, 40); ctx.lineTo(dir * 196, 52);
      ctx.strokeStyle = 'rgba(40,60,90,0.3)';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(dir * 204, 55, 5, 0, 6.29);
      ctx.fillStyle = dir < 0 ? '#ff4b4b' : '#3dff7a';
      ctx.fill();
    };
    wing(-1); wing(1);
    // Tailplane + fin.
    ctx.beginPath();
    ctx.moveTo(-58, 74); ctx.lineTo(58, 74); ctx.lineTo(44, 88); ctx.lineTo(-44, 88);
    ctx.closePath();
    ctx.fillStyle = '#e8eff6'; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-7, 78); ctx.lineTo(0, 30); ctx.lineTo(9, 78);
    ctx.closePath();
    ctx.fillStyle = '#ff7a3c'; ctx.fill();
    // Fuselage.
    const body = ctx.createLinearGradient(-26, 0, 26, 0);
    body.addColorStop(0, '#c9d8e6');
    body.addColorStop(0.5, '#ffffff');
    body.addColorStop(1, '#b7c9da');
    ctx.beginPath();
    ctx.ellipse(0, 34, 27, 62, 0, 0, 6.29);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,60,90,0.3)';
    ctx.stroke();
    // Ember cheatline + parcel pod.
    ctx.beginPath();
    ctx.ellipse(0, 52, 27, 10, 0, 0.15, Math.PI - 0.15);
    ctx.strokeStyle = '#ff7a3c';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, 66, 16, 20, 0, 0, 6.29);
    ctx.fillStyle = '#ffb03c';
    ctx.fill();
    ctx.fillStyle = '#7a4a12';
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('MAIL', 0, 70);
    // Canopy glass with dawn reflection.
    const glass = ctx.createLinearGradient(-18, -34, 18, 18);
    glass.addColorStop(0, '#bfe9ff');
    glass.addColorStop(0.55, '#3f7fb8');
    glass.addColorStop(1, '#1d3f66');
    ctx.beginPath();
    ctx.ellipse(0, -6, 19, 34, 0, 0, 6.29);
    ctx.fillStyle = glass;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-7, -20, 6, 15, -0.35, 0, 6.29);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fill();
    // Propeller blur disc at the nose (top of frame = forward).
    ctx.save();
    ctx.translate(0, -52);
    ctx.beginPath();
    ctx.ellipse(0, 0, 58, 13, 0, 0, 6.29);
    ctx.fillStyle = `rgba(220,235,250,${0.12 + f.throttle * 0.2})`;
    ctx.fill();
    ctx.rotate(Math.sin(f.propAngle) * 0.22);
    ctx.beginPath();
    ctx.ellipse(0, 0, 56, 4.5, 0, 0, 6.29);
    ctx.fillStyle = 'rgba(50,60,80,0.55)';
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(0, -50, 8, 0, 6.29);
    ctx.fillStyle = '#ff7a3c';
    ctx.fill();
    // Strobe.
    if (Math.sin(now * 6) > 0.86) {
      ctx.beginPath(); ctx.arc(0, 92, 6, 0, 6.29);
      ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.fill();
    }
    ctx.restore();
  }

  // Cockpit view: glareshield, lit gauges, yoke, windshield frame.
  drawCockpit(f, now) {
    const { ctx, W, H } = this;
    const dashY = H * 0.74;
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, dashY + 30);
    ctx.quadraticCurveTo(W / 2, dashY - 46, W, dashY + 30);
    ctx.lineTo(W, H);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, dashY, 0, H);
    g.addColorStop(0, '#2c3542');
    g.addColorStop(1, '#141a23');
    ctx.fillStyle = g;
    ctx.fill();
    // Windshield pillars.
    ctx.fillStyle = 'rgba(24,32,44,0.92)';
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(W * 0.055, 0); ctx.lineTo(W * 0.16, dashY); ctx.lineTo(0, dashY + 30);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(W, 0); ctx.lineTo(W * 0.945, 0); ctx.lineTo(W * 0.84, dashY); ctx.lineTo(W, dashY + 30);
    ctx.closePath(); ctx.fill();
    // Lit gauge cluster (drawn in detail by hud.js too — here the glow).
    const gx = W / 2, gy = dashY + H * 0.085;
    const labels = ['RPM', 'SPD', 'ALT', 'HDG', 'FUEL'];
    const fracs = [f.throttle, f.speed / 92, f.pos.y / 700, ((f.heading / 6.283) % 1 + 1) % 1, 0.72];
    for (let i = -2; i <= 2; i++) {
      const x = gx + i * Math.min(120, W * 0.095);
      const r = Math.min(46, W * 0.038);
      ctx.beginPath(); ctx.arc(x, gy, r, 0, 6.29);
      ctx.fillStyle = '#0d1420'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,190,90,0.75)';
      ctx.lineWidth = 2.4; ctx.stroke();
      const a = Math.PI * 0.75 + clamp(fracs[i + 2], 0, 1) * Math.PI * 1.5;
      ctx.beginPath();
      ctx.moveTo(x, gy);
      ctx.lineTo(x + Math.cos(a) * r * 0.76, gy + Math.sin(a) * r * 0.76);
      ctx.strokeStyle = '#ffd98a';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffe9b0';
      ctx.fillText(labels[i + 2], x, gy + r * 0.62);
    }
    // Yoke.
    ctx.save();
    ctx.translate(W / 2, H * 0.94);
    ctx.rotate(f.roll * 0.8);
    ctx.strokeStyle = '#0b0f16';
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.arc(0, 0, Math.min(105, W * 0.085), Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    ctx.restore();
    // Prop blur across the windshield.
    ctx.beginPath();
    ctx.ellipse(W / 2, H * 0.52, W * 0.16, H * 0.30, 0, 0, 6.29);
    ctx.fillStyle = `rgba(225,238,250,${0.05 + f.throttle * 0.07})`;
    ctx.fill();
  }
}
