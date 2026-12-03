// World rendering. The circuit (sea, island, asphalt ribbon with
// red-white kerbs, bridge deck, gantry, trees, grandstand) is painted
// once into an offscreen layer; each frame blits the camera window of
// that layer, then draws particles, shadows and the six cars with
// distinct silhouettes. The camera follows the player with speed-based
// zoom and heading lookahead; the title screen frames the whole loop.

import { VIEW, HALF_WIDTH, KERB_WIDTH, BRIDGE_RANGE, HAIRPIN_RANGE } from './config.js';
import { mulberry32, clamp, lerp } from './random.js';
import { pointAt } from './track.js';
import { forwardSpeed } from './car.js';

const PAD = 300;

function splinePath(ctx, track, from, to, offset) {
  const count = track.count;
  const start = Math.floor(from * count);
  const end = Math.floor(to * count);
  ctx.beginPath();
  for (let k = 0; k <= end - start; k++) {
    const p = track.pts[(start + k) % count];
    const x = p.x + p.nx * offset;
    const y = p.y + p.ny * offset;
    if (k === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
}

function fullPath(ctx, track, offset) {
  ctx.beginPath();
  track.pts.forEach((p, i) => {
    const x = p.x + p.nx * offset;
    const y = p.y + p.ny * offset;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
}

function strokeLoop(ctx, track, width, style, offset) {
  fullPath(ctx, track, offset || 0);
  ctx.lineWidth = width;
  ctx.strokeStyle = style;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

function drawSea(ctx, w, h, ox, oy, rng) {
  const grad = ctx.createLinearGradient(0, oy, 0, oy + h);
  grad.addColorStop(0, '#1d7fa8');
  grad.addColorStop(0.55, '#166b96');
  grad.addColorStop(1, '#0f557d');
  ctx.fillStyle = grad;
  ctx.fillRect(ox, oy, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.13)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 260; i++) {
    const x = ox + rng() * w;
    const y = oy + rng() * h;
    const r = 8 + rng() * 26;
    ctx.beginPath();
    ctx.arc(x, y, r, rng() * 2, rng() * 2 + 1.2);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,190,90,0.10)';
  ctx.beginPath();
  ctx.ellipse(ox + w * 0.82, oy + h * 0.16, w * 0.3, h * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawIsland(ctx, track) {
  strokeLoop(ctx, track, 350, '#e8cf96');
  strokeLoop(ctx, track, 332, '#dfc07e');
  strokeLoop(ctx, track, 262, '#57a75a');
  strokeLoop(ctx, track, 240, '#4f9e54');
  // Cut the inlet under the bridge so the deck crosses open water.
  splinePath(ctx, track, BRIDGE_RANGE[0] - 0.012, BRIDGE_RANGE[1] + 0.012, 0);
  ctx.lineWidth = 356;
  ctx.strokeStyle = '#14648f';
  ctx.lineCap = 'round';
  ctx.stroke();
  splinePath(ctx, track, BRIDGE_RANGE[0] - 0.006, BRIDGE_RANGE[1] + 0.006, 0);
  ctx.lineWidth = 300;
  ctx.strokeStyle = '#17739f';
  ctx.stroke();
}

function drawBridge(ctx, track) {
  const [a, b] = BRIDGE_RANGE;
  splinePath(ctx, track, a, b, 10);
  ctx.lineWidth = 150;
  ctx.strokeStyle = 'rgba(4,40,60,0.35)';
  ctx.stroke();
  splinePath(ctx, track, a, b, 0);
  ctx.lineWidth = 146;
  ctx.strokeStyle = '#8d99a6';
  ctx.stroke();
  splinePath(ctx, track, a, b, 0);
  ctx.lineWidth = 138;
  ctx.strokeStyle = '#a7b3bf';
  ctx.stroke();
  for (const side of [-1, 1]) {
    splinePath(ctx, track, a, b, side * (HALF_WIDTH + KERB_WIDTH + 7));
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#e8eef4';
    ctx.stroke();
    splinePath(ctx, track, a, b, side * (HALF_WIDTH + KERB_WIDTH + 7));
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#5d6a76';
    ctx.stroke();
  }
  ctx.fillStyle = '#6d7a87';
  for (let s = a + 0.012; s < b; s += 0.022) {
    const p = pointAt(track, s);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(p.x + p.nx * side * (HALF_WIDTH + 16), p.y + p.ny * side * (HALF_WIDTH + 16), 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawAsphalt(ctx, track) {
  const kerbW = (HALF_WIDTH + KERB_WIDTH) * 2;
  strokeLoop(ctx, track, kerbW, '#f4f1ea');
  fullPath(ctx, track, 0);
  ctx.lineWidth = kerbW;
  ctx.strokeStyle = '#d93a2e';
  ctx.setLineDash([30, 30]);
  ctx.stroke();
  ctx.setLineDash([]);
  strokeLoop(ctx, track, HALF_WIDTH * 2, '#3c4148');
  strokeLoop(ctx, track, HALF_WIDTH * 2 - 10, '#43484f');
  for (const side of [-1, 1]) {
    fullPath(ctx, track, side * (HALF_WIDTH - 4));
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(245,245,240,0.85)';
    ctx.stroke();
  }
  fullPath(ctx, track, 0);
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.setLineDash([16, 22]);
  ctx.stroke();
  ctx.setLineDash([]);
  // Direction chevrons so the racing direction reads at a glance.
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  for (const s of [0.09, 0.31, 0.5, 0.72, 0.9]) {
    const p = pointAt(track, s);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(p.ty, p.tx));
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-8, -11);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-8, 11);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawStartLine(ctx, track) {
  const p = pointAt(track, 0);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.atan2(p.ty, p.tx));
  const cols = 8;
  const cellW = (HALF_WIDTH * 2) / cols;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#14161a' : '#f5f3ec';
      ctx.fillRect(r * 9 - 9, -HALF_WIDTH + c * cellW, 9, cellW);
    }
  }
  ctx.restore();
}

function drawGantry(ctx, track) {
  const p = pointAt(track, 0.004);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.atan2(p.ty, p.tx));
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(-8, -HALF_WIDTH - 26, 26, (HALF_WIDTH + 26) * 2);
  ctx.fillStyle = '#23272e';
  ctx.fillRect(-13, -HALF_WIDTH - 22, 8, 10);
  ctx.fillRect(-13, HALF_WIDTH + 12, 8, 10);
  ctx.fillStyle = '#ffcf3f';
  ctx.fillRect(-14, -HALF_WIDTH - 18, 28, (HALF_WIDTH + 18) * 2);
  ctx.fillStyle = '#1b1e24';
  for (let i = 0; i < 12; i++) {
    if (i % 2 === 0) ctx.fillRect(-14, -HALF_WIDTH - 18 + i * ((HALF_WIDTH + 18) * 2 / 12), 5, (HALF_WIDTH + 18) * 2 / 12);
  }
  ctx.fillStyle = '#1b1e24';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.rotate(Math.PI / 2);
  ctx.fillText('KARANG BAYU GP', 0, 0);
  ctx.restore();
  ctx.restore();
}

function drawScenery(ctx, track, rng) {
  // Trees and palms sprinkled along both verges, never on the bridge.
  for (let s = 0.01; s < 1; s += 0.008) {
    if (s > BRIDGE_RANGE[0] - 0.02 && s < BRIDGE_RANGE[1] + 0.02) continue;
    const p = pointAt(track, s);
    for (const side of [-1, 1]) {
      if (rng() < 0.42) continue;
      const dist = 92 + rng() * 95;
      const x = p.x + p.nx * side * dist + (rng() - 0.5) * 30;
      const y = p.y + p.ny * side * dist + (rng() - 0.5) * 30;
      const r = 10 + rng() * 13;
      ctx.fillStyle = 'rgba(20,60,25,0.30)';
      ctx.beginPath();
      ctx.ellipse(x + 5, y + 6, r, r * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rng() < 0.3 ? '#2e7d46' : '#37924f';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#46a95c';
      ctx.beginPath();
      ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.62, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Tire stacks guarding the hairpin outside.
  ctx.fillStyle = '#22252b';
  for (let s = HAIRPIN_RANGE[0]; s < HAIRPIN_RANGE[1]; s += 0.006) {
    const p = pointAt(track, s);
    const side = p.curv > 0 ? -1 : 1;
    const x = p.x + p.nx * side * (HALF_WIDTH + 26);
    const y = p.y + p.ny * side * (HALF_WIDTH + 26);
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e8e8e8';
    ctx.beginPath();
    ctx.arc(x, y, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#22252b';
  }
  // Cones marking the hairpin apex.
  for (let s = 0.645; s < 0.7; s += 0.011) {
    const p = pointAt(track, s);
    const side = p.curv > 0 ? 1 : -1;
    const x = p.x + p.nx * side * (HALF_WIDTH + 12);
    const y = p.y + p.ny * side * (HALF_WIDTH + 12);
    ctx.fillStyle = '#ff7a2f';
    ctx.beginPath();
    ctx.arc(x, y, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff3e6';
    ctx.beginPath();
    ctx.arc(x, y, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  // Grandstand on the start straight.
  const g = pointAt(track, 0.035);
  ctx.save();
  ctx.translate(g.x + g.nx * 168, g.y + g.ny * 168);
  ctx.rotate(Math.atan2(g.ty, g.tx));
  ctx.fillStyle = '#2c313a';
  ctx.fillRect(-95, -26, 190, 52);
  ctx.fillStyle = '#454d59';
  ctx.fillRect(-95, -26, 190, 10);
  for (let i = 0; i < 130; i++) {
    ctx.fillStyle = ['#ffd9d4', '#ffe9a8', '#bfe3ff', '#ffc4d6', '#d6ffd0'][Math.floor(rng() * 5)];
    ctx.fillRect(-90 + rng() * 180, -12 + rng() * 32, 4, 4);
  }
  ctx.fillStyle = '#ffcf3f';
  ctx.fillRect(-95, 20, 190, 6);
  ctx.restore();
}

function buildStaticLayer(track, seed) {
  const b = track.bounds;
  const ox = Math.floor(b.minX - PAD);
  const oy = Math.floor(b.minY - PAD);
  const w = Math.ceil(b.maxX - b.minX + PAD * 2);
  const h = Math.ceil(b.maxY - b.minY + PAD * 2);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.translate(-ox, -oy);
  const rng = mulberry32((seed ^ 0x51ab) >>> 0);
  drawSea(ctx, w, h, ox, oy, rng);
  drawIsland(ctx, track);
  drawBridge(ctx, track);
  drawAsphalt(ctx, track);
  drawStartLine(ctx, track);
  drawScenery(ctx, track, rng);
  drawGantry(ctx, track);
  return { canvas, ox, oy };
}

export function computeCamera(state, mode, shotCam) {
  const track = state.track;
  if (shotCam) return shotCam;
  if (mode === 'title') {
    const b = track.bounds;
    const bw = b.maxX - b.minX + 220;
    const bh = b.maxY - b.minY + 200;
    const zoom = Math.min(VIEW.w / bw, VIEW.h / bh);
    return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2, zoom };
  }
  const car = state.player;
  const speed = Math.abs(forwardSpeed(car));
  const viewW = lerp(990, 1200, clamp(speed / 340, 0, 1));
  const look = clamp(speed * 0.32, 0, 105);
  return {
    x: car.x + Math.cos(car.heading) * look,
    y: car.y + Math.sin(car.heading) * look,
    zoom: VIEW.w / viewW,
  };
}

export function project(camera, x, y) {
  return {
    x: (x - camera.x) * camera.zoom + VIEW.w / 2,
    y: (y - camera.y) * camera.zoom + VIEW.h / 2,
  };
}

function drawCarBody(ctx, car) {
  const paint = car.paint;
  const shape = car.shape;
  ctx.fillStyle = 'rgba(10,15,20,0.35)';
  ctx.beginPath();
  ctx.ellipse(2, 3, 15, 8.5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Wheels first so the body overlaps them.
  ctx.fillStyle = '#15171c';
  const wheel = (x, y, steer) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(steer || 0);
    ctx.fillRect(-3.4, -2.2, 6.8, 4.4);
    ctx.restore();
  };
  const wide = shape === 'formula' ? 8.6 : 7.4;
  wheel(9, -wide, car.steerVis * 0.45);
  wheel(9, wide, car.steerVis * 0.45);
  wheel(-9, -wide, 0);
  wheel(-9, wide, 0);
  // Body silhouettes per shape.
  ctx.fillStyle = paint.body;
  ctx.beginPath();
  if (shape === 'formula') {
    ctx.moveTo(15, 0); ctx.lineTo(6, -3.4); ctx.lineTo(-4, -4.6); ctx.lineTo(-12, -3.4);
    ctx.lineTo(-12, 3.4); ctx.lineTo(-4, 4.6); ctx.lineTo(6, 3.4); ctx.closePath();
  } else if (shape === 'wedge') {
    ctx.moveTo(15, 0); ctx.lineTo(8, -6.4); ctx.lineTo(-12, -7); ctx.lineTo(-13, 7); ctx.lineTo(8, 6.4); ctx.closePath();
  } else if (shape === 'muscle') {
    ctx.moveTo(14, -5.4); ctx.lineTo(14, 5.4); ctx.lineTo(10, 7.2); ctx.lineTo(-12, 7.2);
    ctx.lineTo(-13, 5); ctx.lineTo(-13, -5); ctx.lineTo(-12, -7.2); ctx.lineTo(10, -7.2); ctx.closePath();
  } else if (shape === 'roadster') {
    ctx.moveTo(14, 0); ctx.quadraticCurveTo(8, -6.8, -2, -6.4); ctx.lineTo(-11, -5.4);
    ctx.quadraticCurveTo(-14, 0, -11, 5.4); ctx.lineTo(-2, 6.4); ctx.quadraticCurveTo(8, 6.8, 14, 0); ctx.closePath();
  } else {
    ctx.moveTo(14.5, 0); ctx.lineTo(9, -6.6); ctx.lineTo(-9, -7); ctx.quadraticCurveTo(-13.5, 0, -9, 7);
    ctx.lineTo(9, 6.6); ctx.closePath();
  }
  ctx.fill();
  ctx.strokeStyle = paint.dark;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // Stripe, canopy, spoiler, number roundel.
  ctx.fillStyle = paint.accent;
  ctx.fillRect(-11, -1.7, 23, 3.4);
  ctx.fillStyle = '#1d2733';
  if (shape === 'formula') {
    ctx.beginPath(); ctx.arc(-1, 0, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = paint.accent;
    ctx.fillRect(-14.5, -6.5, 3, 13);
    ctx.fillRect(13.5, -6.8, 2.4, 13.6);
  } else if (shape === 'roadster') {
    ctx.beginPath(); ctx.arc(-3, 0, 3.6, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.beginPath();
    ctx.ellipse(-1, 0, 6.4, 4.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(160,220,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(1.6, 0, 2.6, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = paint.dark;
    ctx.fillRect(-14, -6.8, 3.2, 13.6);
  }
  ctx.fillStyle = '#f7f5ee';
  ctx.beginPath();
  ctx.arc(6.5, 0, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1b1e24';
  ctx.font = 'bold 5.6px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.id + 1), 6.5, 0.3);
  if (car.braking) {
    ctx.fillStyle = '#ff3b30';
    ctx.fillRect(-13.6, -5.4, 1.8, 3);
    ctx.fillRect(-13.6, 2.4, 1.8, 3);
  }
  if (car.nitroOn) {
    const flame = ctx.createLinearGradient(-13, 0, -26, 0);
    flame.addColorStop(0, 'rgba(140,220,255,0.95)');
    flame.addColorStop(0.5, 'rgba(70,150,255,0.6)');
    flame.addColorStop(1, 'rgba(70,150,255,0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(-13, -3);
    ctx.lineTo(-27, 0);
    ctx.lineTo(-13, 3);
    ctx.closePath();
    ctx.fill();
  }
}

export function createRenderer(track, seed) {
  const layer = buildStaticLayer(track, seed);
  const particles = [];

  function spawn(x, y, vx, vy, life, size, color, kind) {
    if (particles.length > 420) particles.shift();
    particles.push({ x, y, vx, vy, life, maxLife: life, size, color, kind });
  }

  function stepFx(state, dt) {
    const rng = state.fxRng;
    for (const ev of state.events) {
      if (typeof ev !== 'object') continue;
      if (ev.type === 'bump') {
        for (let i = 0; i < 12; i++) {
          const a = rng() * Math.PI * 2;
          spawn(ev.x, ev.y, Math.cos(a) * (30 + rng() * 90), Math.sin(a) * (30 + rng() * 90), 0.35 + rng() * 0.3, 2.2, '#ffd34d', 'spark');
        }
      } else if (ev.type === 'scrape') {
        for (let i = 0; i < 4; i++) {
          spawn(ev.x, ev.y, (rng() - 0.5) * 90, (rng() - 0.5) * 90, 0.3, 1.8, '#ffb03a', 'spark');
        }
      } else if (ev.type === 'drift') {
        spawn(ev.x, ev.y, (rng() - 0.5) * 22, (rng() - 0.5) * 22, 0.55, 5.5, 'rgba(235,235,235,0.5)', 'smoke');
      }
    }
    for (const car of state.cars) {
      if (car.nitroOn) {
        spawn(car.x - Math.cos(car.heading) * 15, car.y - Math.sin(car.heading) * 15,
          -Math.cos(car.heading) * 60 + (rng() - 0.5) * 26, -Math.sin(car.heading) * 60 + (rng() - 0.5) * 26,
          0.28, 4.2, 'rgba(120,200,255,0.75)', 'flame');
      }
      if (car.offTrack && Math.abs(forwardSpeed(car)) > 50 && rng() < 0.5) {
        spawn(car.x, car.y, (rng() - 0.5) * 40, (rng() - 0.5) * 40, 0.5, 5, 'rgba(214,188,130,0.55)', 'smoke');
      }
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      if (p.kind === 'smoke') p.size += dt * 9;
    }
  }

  function draw(ctx, state, camera) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0f557d';
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    ctx.setTransform(camera.zoom, 0, 0, camera.zoom, -camera.x * camera.zoom + VIEW.w / 2, -camera.y * camera.zoom + VIEW.h / 2);
    ctx.drawImage(layer.canvas, layer.ox, layer.oy);
    for (const p of particles) {
      const a = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = p.kind === 'smoke' ? a * 0.55 : a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const ordered = [...state.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
    for (const car of ordered) {
      ctx.save();
      ctx.translate(car.x, car.y);
      ctx.rotate(car.heading);
      drawCarBody(ctx, car);
      ctx.restore();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // Name tags so all six racers identify themselves in any frame.
    // Tags that would land under a HUD panel are skipped, and tags
    // that would collide side by side are staggered upward.
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const underHud = (x, y) =>
      (x < 455 && y < 112) || (x < 222 && y > 108 && y < 288)
      || (x > VIEW.w - 285 && y < 188) || (x > VIEW.w - 248 && y > VIEW.h - 128)
      || (x < 276 && y > VIEW.h - 84);
    const tags = [];
    for (const car of camera.zoom > 0.55 ? state.cars : []) {
      const s = project(camera, car.x, car.y);
      if (s.x < -60 || s.x > VIEW.w + 60 || s.y < -40 || s.y > VIEW.h + 40) continue;
      if (underHud(s.x, s.y - 26)) continue;
      const label = car.isPlayer ? 'YOU' : car.name;
      const w = ctx.measureText(label).width + 12;
      let ty = s.y - 34;
      for (const other of tags) {
        if (Math.abs(other.x - s.x) < (other.w + w) / 2 + 4 && Math.abs(other.y - ty) < 19) ty = other.y - 20;
      }
      tags.push({ x: s.x, y: ty, w });
      ctx.fillStyle = car.isPlayer ? 'rgba(255,207,63,0.92)' : 'rgba(12,18,26,0.78)';
      ctx.beginPath();
      ctx.roundRect(s.x - w / 2, ty, w, 17, 5);
      ctx.fill();
      ctx.fillStyle = car.isPlayer ? '#1b1e24' : '#f2f5f8';
      ctx.fillText(label, s.x, ty + 12);
      ctx.fillStyle = car.paint.body;
      ctx.fillRect(s.x - 1.5, ty + 17, 3, Math.max(3, s.y - 12 - (ty + 17)));
    }
  }

  return { draw, stepFx };
}
