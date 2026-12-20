// Emberwing Courier — HUD: lit instruments (altitude, airspeed, heading,
// attitude), compass tape, throttle, minimap, objective arrow, score and
// the title / help / end screens. Drawn over the 3D view every frame.

import { RINGS, WORLD, compassName } from './world.js';
import { PHASE, headingDeg, altitudeFt, speedKt, nextObjective } from './flight.js';

function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = 'rgba(10,18,32,0.62)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,200,255,0.35)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}
function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function drawHud(ctx, f, W, H, now) {
  drawCompassTape(ctx, f, W);
  drawInstruments(ctx, f, W, H);
  drawScoreCard(ctx, f, W);
  drawMinimap(ctx, f, W, H);
  drawObjective(ctx, f, W, H, now);
  if (f.message && f.time < f.messageUntil && f.phase === PHASE.FLYING) {
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText(f.message).width + 44;
    panel(ctx, W / 2 - w / 2, H * 0.16, w, 44, 22);
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText(f.message, W / 2, H * 0.16 + 30);
  }
  if (f.stall && f.phase === PHASE.FLYING) {
    const blink = Math.sin(now * 10) > 0;
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = blink ? '#ff5347' : '#ffd23e';
    ctx.fillText('⚠ STALL — nose down, add throttle', W / 2, H * 0.30);
  }
  if (f.phase === PHASE.TITLE) drawTitle(ctx, f, W, H, now);
  if (f.phase === PHASE.HELP) drawHelp(ctx, W, H);
  if (f.phase === PHASE.PAUSED) drawCentred(ctx, W, H, 'Paused', 'P / Esc to resume · R to restart');
  if (f.phase === PHASE.CRASHED) {
    drawCentred(ctx, W, H, 'Down in the archipelago',
      `${f.crashReason || ''}  Score ${f.score} · Rings ${f.ringIndex}/${RINGS.length} — Enter to fly again`);
  }
  if (f.phase === PHASE.LANDED) {
    drawCentred(ctx, W, H, '✉ Route delivered!',
      `Score ${f.score} · Time ${fmtTime(f.time)} · Best ${f.best} — Enter to fly the dawn route again`);
  }
}

function drawCompassTape(ctx, f, W) {
  const w = Math.min(520, W * 0.44), x = W / 2 - w / 2, y = 16;
  panel(ctx, x, y, w, 46, 12);
  const hdg = headingDeg(f);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 4, y + 4, w - 8, 38, 9); ctx.clip();
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 5) {
    const deg = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const px = W / 2 + (d - (hdg - Math.round(hdg / 5) * 5)) * (w / 130);
    const major = deg % 45 === 0;
    ctx.strokeStyle = major ? '#ffd98a' : 'rgba(200,225,255,0.6)';
    ctx.lineWidth = major ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(px, y + 30); ctx.lineTo(px, y + (major ? 16 : 23));
    ctx.stroke();
    if (major) {
      ctx.fillStyle = deg === 0 ? '#ff8a5c' : '#eaf4ff';
      ctx.fillText(compassName(deg), px, y + 15);
    }
  }
  ctx.restore();
  // Centre lubber + numeric heading.
  ctx.beginPath();
  ctx.moveTo(W / 2 - 8, y + 40); ctx.lineTo(W / 2 + 8, y + 40); ctx.lineTo(W / 2, y + 50);
  ctx.closePath();
  ctx.fillStyle = '#ffd23e'; ctx.fill();
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9b0';
  ctx.fillText(`HDG ${String(Math.round(hdg)).padStart(3, '0')}° ${compassName(hdg)}`, W / 2, y + 66);
}

function gauge(ctx, x, y, r, label, value, unit, frac, colour) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, 6.29);
  ctx.fillStyle = 'rgba(8,14,26,0.78)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,90,0.8)';
  ctx.lineWidth = 2.4; ctx.stroke();
  // Tick arc.
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.82, y + Math.sin(a) * r * 0.82);
    ctx.lineTo(x + Math.cos(a) * r * 0.94, y + Math.sin(a) * r * 0.94);
    ctx.strokeStyle = 'rgba(220,235,255,0.75)';
    ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
    ctx.stroke();
  }
  const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 3.4;
  ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 6.29);
  ctx.fillStyle = '#ffe9b0'; ctx.fill();
  ctx.textAlign = 'center';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(190,215,245,0.9)';
  ctx.fillText(label, x, y + r * 0.30);
  ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${value}`, x, y + r * 0.30 + 18);
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(190,215,245,0.85)';
  ctx.fillText(unit, x, y + r * 0.30 + 30);
}

function drawInstruments(ctx, f, W, H) {
  const r = clamp(Math.min(W, H) * 0.072, 42, 62);
  const y = H - r - 26;
  const x0 = 30 + r;
  gauge(ctx, x0, y, r, 'AIRSPEED', speedKt(f), 'knots', f.speed / 92, '#6ee7ff');
  gauge(ctx, x0 + (r * 2 + 16), y, r, 'ALTITUDE', altitudeFt(f).toLocaleString('en-US'), 'feet', f.pos.y / 700, '#ffd23e');
  // Attitude indicator.
  const ax = x0 + (r * 2 + 16) * 2, ay = y;
  ctx.save();
  ctx.beginPath(); ctx.arc(ax, ay, r, 0, 6.29); ctx.clip();
  ctx.translate(ax, ay);
  ctx.rotate(-f.roll);
  const pitchPx = clamp(f.pitch, -0.6, 0.6) * r * 1.15;
  ctx.fillStyle = '#4a90c9';
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a6a45';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx); ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.arc(ax, ay, r, 0, 6.29);
  ctx.strokeStyle = 'rgba(255,190,90,0.8)';
  ctx.lineWidth = 2.4; ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = '#ffd23e';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(ax - r * 0.55, ay); ctx.lineTo(ax - r * 0.18, ay); ctx.lineTo(ax, ay + r * 0.14);
  ctx.lineTo(ax + r * 0.18, ay); ctx.lineTo(ax + r * 0.55, ay);
  ctx.stroke();
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(190,215,245,0.95)';
  ctx.fillText('ATTITUDE', ax, ay + r * 0.78);
  // Vertical speed + throttle bar.
  const tx = ax + r + 22;
  panel(ctx, tx, y - r, 118, r * 2, 12);
  ctx.textAlign = 'left';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(190,215,245,0.95)';
  ctx.fillText('THROTTLE', tx + 12, y - r + 20);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(tx + 12, y - r + 28, 94, 12);
  const tg = ctx.createLinearGradient(tx + 12, 0, tx + 106, 0);
  tg.addColorStop(0, '#ffb03c'); tg.addColorStop(1, '#ff5a3c');
  ctx.fillStyle = tg;
  ctx.fillRect(tx + 12, y - r + 28, 94 * f.throttle, 12);
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${Math.round(f.throttle * 100)}%`, tx + 72, y - r + 20);
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(190,215,245,0.95)';
  ctx.fillText('VERT SPEED', tx + 12, y + 4);
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillStyle = f.vy < -6 ? '#ff8a7a' : '#b8ffc9';
  const vs = `${f.vy >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(f.vy * 197))} fpm`;
  ctx.fillText(vs, tx + 12, y + 24);
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(190,215,245,0.9)';
  ctx.fillText(f.airborne ? 'AIRBORNE' : 'ON GROUND', tx + 12, y + r - 12);
}

function drawScoreCard(ctx, f, W) {
  const w = 248, x = 18, y = 16;
  panel(ctx, x, y, w, 104, 14);
  ctx.textAlign = 'left';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillStyle = '#ffe9b0';
  ctx.fillText('✉ EMBERWING COURIER', x + 14, y + 28);
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`Score ${f.score.toLocaleString('en-US')}`, x + 14, y + 54);
  ctx.fillStyle = 'rgba(200,225,255,0.95)';
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillText(`Parcels ${f.parcels}/${RINGS.length} · Time ${fmtTime(f.time)}`, x + 14, y + 76);
  ctx.fillText(`Best ${f.best.toLocaleString('en-US')}`, x + 14, y + 94);
  // Ring pips.
  for (let i = 0; i < RINGS.length; i++) {
    ctx.beginPath();
    ctx.arc(x + 150 + i * 9.5, y + 50, 3.6, 0, 6.29);
    ctx.fillStyle = i < f.ringIndex ? '#57e389' : i === f.ringIndex ? '#ffd23e' : 'rgba(160,200,235,0.45)';
    ctx.fill();
  }
}

function drawMinimap(ctx, f, W, H) {
  const size = clamp(Math.min(W, H) * 0.24, 132, 190);
  const x = W - size - 18, y = 16;
  panel(ctx, x, y, size, size + 24, 14);
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(190,215,245,0.95)';
  ctx.fillText('ARCHIPELAGO CHART', x + 10, y + 17);
  const scale = size / 3400;
  const mx = (wx) => x + size / 2 + wx * scale;
  const mz = (wz) => y + 24 + size / 2 - wz * scale;
  // Island blobs (stylised chart).
  const islands = [[0, -420, 520], [-780, 180, 430], [720, 420, 470], [-260, 980, 520],
    [980, -520, 420], [-1080, -760, 460], [240, 1560, 560], [-1420, 760, 420], [1500, 980, 480], [60, -1280, 500]];
  for (const [ix, iz, r] of islands) {
    ctx.beginPath();
    ctx.arc(mx(ix), mz(iz), r * scale * 0.72, 0, 6.29);
    ctx.fillStyle = 'rgba(96,168,92,0.55)';
    ctx.fill();
  }
  // Route line + rings.
  ctx.beginPath();
  ctx.moveTo(mx(0), mz(-420));
  for (const r of RINGS) ctx.lineTo(mx(r.x), mz(r.z));
  ctx.lineTo(mx(0), mz(-420));
  ctx.strokeStyle = 'rgba(255,210,62,0.4)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  RINGS.forEach((r, i) => {
    ctx.beginPath();
    ctx.arc(mx(r.x), mz(r.z), i === f.ringIndex ? 5.5 : 3.6, 0, 6.29);
    ctx.fillStyle = i < f.ringIndex ? '#57e389' : i === f.ringIndex ? '#ffd23e' : '#6ee7ff';
    ctx.fill();
  });
  // Runway tick.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(mx(WORLD.runway.x) - 1.6, mz(WORLD.runway.z) - 8, 3.2, 16);
  // Aircraft arrow.
  ctx.save();
  ctx.translate(mx(f.pos.x), mz(f.pos.z));
  ctx.rotate(f.heading);
  ctx.beginPath();
  ctx.moveTo(0, -8); ctx.lineTo(5.5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.5, 6);
  ctx.closePath();
  ctx.fillStyle = '#ff7a3c';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = 'rgba(190,215,245,0.9)';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText('N ↑', x + size - 32, y + 17);
}

function drawObjective(ctx, f, W, H, now) {
  if (f.phase !== PHASE.FLYING) return;
  const obj = nextObjective(f);
  const bearing = Math.atan2(obj.x - f.pos.x, obj.z - f.pos.z);
  let rel = bearing - f.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  const cx = W / 2, cy = H * 0.40;
  const radius = Math.min(W, H) * 0.20;
  const ax = cx + Math.sin(rel) * radius;
  const ay = cy - Math.cos(rel) * radius * 0.42;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(rel + Math.sin(now * 3) * 0.05);
  ctx.beginPath();
  ctx.moveTo(0, -17); ctx.lineTo(11, 10); ctx.lineTo(0, 4); ctx.lineTo(-11, 10);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,210,62,0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,55,0,0.7)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9b0';
  const distTxt = obj.dist > 1000 ? `${(obj.dist / 1000).toFixed(1)} km` : `${Math.round(obj.dist)} m`;
  ctx.fillText(`${obj.label} · ${distTxt}`, cx, cy + radius * 0.42 + 34);
}

function drawCentred(ctx, W, H, title, sub) {
  panel(ctx, W / 2 - Math.min(430, W * 0.42), H * 0.30, Math.min(860, W * 0.84), 150, 20);
  ctx.textAlign = 'center';
  ctx.font = '800 42px system-ui, sans-serif';
  ctx.fillStyle = '#ffe9b0';
  ctx.fillText(title, W / 2, H * 0.30 + 62);
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillStyle = '#eaf4ff';
  ctx.fillText(sub, W / 2, H * 0.30 + 102);
}

function drawTitle(ctx, f, W, H, now) {
  const w = Math.min(760, W * 0.86);
  panel(ctx, W / 2 - w / 2, H * 0.10, w, H * 0.52, 24);
  ctx.textAlign = 'center';
  ctx.font = '800 58px system-ui, sans-serif';
  ctx.fillStyle = '#ffd23e';
  ctx.fillText('EMBERWING COURIER', W / 2, H * 0.10 + 76);
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillStyle = '#eaf4ff';
  ctx.fillText('Fly the dawn mail route over the Ember Archipelago:', W / 2, H * 0.10 + 116);
  ctx.fillText('thread 10 golden rings, then land gently on the home runway.', W / 2, H * 0.10 + 144);
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(200,225,255,0.95)';
  const lines = [
    'Shift / Space throttle up · Ctrl / X throttle down',
    '← → bank · ↓ pull back to climb · ↑ push to dive · mouse steers',
    'C cockpit ⇄ chase · P pause · R restart · H help · M mute',
  ];
  lines.forEach((l, i) => ctx.fillText(l, W / 2, H * 0.10 + 188 + i * 28));
  const pulse = 0.75 + Math.sin(now * 3.2) * 0.25;
  ctx.font = '800 26px system-ui, sans-serif';
  ctx.fillStyle = `rgba(255,233,176,${pulse})`;
  ctx.fillText('Press ENTER or click to take off', W / 2, H * 0.10 + H * 0.52 - 34);
  if (f.best > 0) {
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(200,225,255,0.9)';
    ctx.fillText(`Best score ${f.best.toLocaleString('en-US')}`, W / 2, H * 0.10 + H * 0.52 - 10);
  }
}

function drawHelp(ctx, W, H) {
  const w = Math.min(680, W * 0.86);
  panel(ctx, W / 2 - w / 2, H * 0.14, w, H * 0.62, 22);
  ctx.textAlign = 'left';
  const x = W / 2 - w / 2 + 36;
  let y = H * 0.14 + 52;
  ctx.font = '800 30px system-ui, sans-serif';
  ctx.fillStyle = '#ffd23e';
  ctx.fillText('How to fly the route', x, y);
  const rows = [
    ['Take off', 'Hold Shift for full throttle; at ~60 kt pull ↓ / S to rotate.'],
    ['Rings', 'Fly through the gold ring next — centre hits score most.'],
    ['Wind', 'Gusts push you sideways, strongest near Ember Crown volcano.'],
    ['Stall', 'Too slow nose-high = stall. Lower the nose, add throttle.'],
    ['Landing', 'After ring 10, approach from the south, sink gently,'],
    ['', 'touch down under 58 m/s and brake with Ctrl / X to stop.'],
    ['Views', 'C toggles chase ⇄ cockpit. Mouse steers, wheel = throttle.'],
    ['Keys', 'P/Esc pause · R restart · M mute · H close help.'],
  ];
  ctx.font = '600 17px system-ui, sans-serif';
  for (const [k, v] of rows) {
    y += 34;
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText(k, x, y);
    ctx.fillStyle = '#eaf4ff';
    ctx.fillText(v, x + 110, y);
  }
}
