// World rendering. Each circuit (sea, island, asphalt ribbon with
// red-white kerbs, bridge deck, brake boards, corner signs, gantry,
// lighthouse, boats, grandstand, lamps) is painted once into an
// offscreen layer in its own palette; each frame blits the camera
// window, then draws skid marks, particles, slipstream wakes,
// headlight cones and the eight cars with class silhouettes. The
// camera follows the player with speed-based zoom and lookahead.

import { VIEW, HALF_WIDTH, KERB_WIDTH } from './config.js';
import { mulberry32, clamp, lerp } from './random.js';
import { pointAt } from './track.js';
import { forwardSpeed } from './car.js';

const PAD = 320;
const CAR_SCALE = 1.34;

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

function drawSea(ctx, w, h, ox, oy, rng, palette) {
  const grad = ctx.createLinearGradient(0, oy, 0, oy + h);
  grad.addColorStop(0, palette.sea[0]);
  grad.addColorStop(0.55, palette.sea[1]);
  grad.addColorStop(1, palette.sea[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(ox, oy, w, h);
  ctx.strokeStyle = palette.night ? 'rgba(180,220,255,0.08)' : 'rgba(255,255,255,0.13)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 260; i++) {
    const x = ox + rng() * w;
    const y = oy + rng() * h;
    const r = 8 + rng() * 26;
    ctx.beginPath();
    ctx.arc(x, y, r, rng() * 2, rng() * 2 + 1.2);
    ctx.stroke();
  }
  if (palette.sunset) {
    ctx.fillStyle = 'rgba(255,150,60,0.16)';
    ctx.beginPath();
    ctx.ellipse(ox + w * 0.7, oy + h * 0.4, w * 0.34, h * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawIsland(ctx, track, palette) {
  strokeLoop(ctx, track, 350, palette.sand);
  strokeLoop(ctx, track, 332, palette.sandDark);
  strokeLoop(ctx, track, 262, palette.grass);
  strokeLoop(ctx, track, 240, palette.grassDark);
  const bridge = track.circuit.bridge;
  if (bridge) {
    splinePath(ctx, track, bridge[0] - 0.012, bridge[1] + 0.012, 0);
    ctx.lineWidth = 356;
    ctx.strokeStyle = palette.sea[2];
    ctx.lineCap = 'round';
    ctx.stroke();
    splinePath(ctx, track, bridge[0] - 0.006, bridge[1] + 0.006, 0);
    ctx.lineWidth = 300;
    ctx.strokeStyle = palette.sea[1];
    ctx.stroke();
  }
}

function drawBridge(ctx, track, palette) {
  const bridge = track.circuit.bridge;
  if (!bridge) return;
  const [a, b] = bridge;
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

function drawAsphalt(ctx, track, palette) {
  const kerbW = (HALF_WIDTH + KERB_WIDTH) * 2;
  strokeLoop(ctx, track, kerbW, palette.kerbB);
  fullPath(ctx, track, 0);
  ctx.lineWidth = kerbW;
  ctx.strokeStyle = palette.kerbA;
  ctx.setLineDash([30, 30]);
  ctx.stroke();
  ctx.setLineDash([]);
  strokeLoop(ctx, track, HALF_WIDTH * 2, palette.asphalt);
  strokeLoop(ctx, track, HALF_WIDTH * 2 - 10, palette.asphaltLight);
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
  // Start grid boxes painted behind the line.
  const start = pointAt(track, 0);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 2.4;
  for (let slot = 0; slot < 8; slot++) {
    const row = Math.floor(slot / 2);
    const col = slot % 2;
    const back = 28 + row * 40 + col * 15;
    const p = pointAt(track, -back / track.length);
    const lat = col === 0 ? -18 : 18;
    ctx.save();
    ctx.translate(p.x + p.nx * lat, p.y + p.ny * lat);
    ctx.rotate(Math.atan2(p.ty, p.tx));
    ctx.strokeRect(-16, -9, 32, 18);
    ctx.restore();
  }
  void start;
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
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('FINISH', 26, 7);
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
  ctx.fillText(`${track.circuit.name} GP`, 0, 0);
  ctx.restore();
  ctx.restore();
}

// Brake boards 3-2-1 on the outside of every heavy corner, at the
// distances the braking zone demands, plus a name sign at the apex.
function drawBrakeBoards(ctx, track) {
  for (const corner of track.corners) {
    if (!corner.heavy) continue;
    const outside = -corner.side;
    const boards = [
      { back: corner.brakeDist + 70, label: '3' },
      { back: corner.brakeDist + 10, label: '2' },
      { back: Math.max(24, corner.brakeDist - 55), label: '1' },
    ];
    for (const board of boards) {
      const p = pointAt(track, corner.sNorm - board.back / track.length);
      const x = p.x + p.nx * outside * (HALF_WIDTH + 24);
      const y = p.y + p.ny * outside * (HALF_WIDTH + 24);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(p.ty, p.tx));
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(-9, -9, 20, 20);
      ctx.fillStyle = '#f5f3ec';
      ctx.fillRect(-11, -11, 22, 22);
      ctx.strokeStyle = '#1b1e24';
      ctx.lineWidth = 2;
      ctx.strokeRect(-11, -11, 22, 22);
      ctx.fillStyle = '#1b1e24';
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(board.label, 0, 1);
      ctx.restore();
    }
    // Corner name painted on the verge at the apex.
    const apex = pointAt(track, corner.sNorm);
    const nx = apex.x + apex.nx * outside * (HALF_WIDTH + 52);
    const ny = apex.y + apex.ny * outside * (HALF_WIDTH + 52);
    ctx.save();
    ctx.translate(nx, ny);
    const signAngle = Math.atan2(apex.ty, apex.tx);
    ctx.rotate(Math.cos(signAngle) < 0 ? signAngle + Math.PI : signAngle);
    ctx.fillStyle = 'rgba(10,18,26,0.82)';
    const w = Math.max(86, corner.name.length * 9.5);
    ctx.beginPath();
    ctx.roundRect(-w / 2, -13, w, 26, 6);
    ctx.fill();
    ctx.fillStyle = '#ffcf3f';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(corner.name, 0, 1);
    ctx.restore();
    // Tire stacks guarding the outside of the apex.
    ctx.fillStyle = '#22252b';
    for (let k = -3; k <= 3; k++) {
      const p = pointAt(track, corner.sNorm + (k * 17) / track.length);
      const x = p.x + p.nx * outside * (HALF_WIDTH + 20);
      const y = p.y + p.ny * outside * (HALF_WIDTH + 20);
      ctx.beginPath();
      ctx.arc(x, y, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e8e8e8';
      ctx.beginPath();
      ctx.arc(x, y, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#22252b';
    }
  }
}

function drawLighthouse(ctx, track) {
  const at = track.circuit.lighthouseAt;
  if (at == null) return;
  const p = pointAt(track, at);
  const x = p.x + p.nx * 205;
  const y = p.y + p.ny * 205;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(6, 8, 20, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#f5f3ec' : '#d93a2e';
    ctx.beginPath();
    ctx.arc(0, 0, 15 - i * 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ffd76e';
  ctx.beginPath();
  ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,215,110,0.16)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, 120, -0.24, 0.24);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e8f2fa';
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('LIGHTHOUSE', 0, 30);
  ctx.restore();
}

function drawBoats(ctx, track, rng) {
  for (const at of track.circuit.boats || []) {
    const p = pointAt(track, at);
    const side = rng() < 0.5 ? -1 : 1;
    const x = p.x + p.nx * side * (215 + rng() * 60);
    const y = p.y + p.ny * side * (215 + rng() * 60);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rng() * Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(4, 5, 30, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f5f3ec';
    ctx.beginPath();
    ctx.moveTo(30, 0); ctx.lineTo(12, -8); ctx.lineTo(-24, -7); ctx.lineTo(-28, 0); ctx.lineTo(-24, 7); ctx.lineTo(12, 8); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2f7bff';
    ctx.fillRect(-14, -4.5, 18, 9);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-28, 0); ctx.lineTo(-52, -6);
    ctx.moveTo(-28, 0); ctx.lineTo(-52, 6);
    ctx.stroke();
    ctx.restore();
  }
}

function drawScenery(ctx, track, rng, palette) {
  const bridge = track.circuit.bridge;
  for (let s = 0.01; s < 1; s += 0.008) {
    if (bridge && s > bridge[0] - 0.02 && s < bridge[1] + 0.02) continue;
    const p = pointAt(track, s);
    for (const side of [-1, 1]) {
      if (rng() < 0.42) continue;
      const dist = 95 + rng() * 100;
      const x = p.x + p.nx * side * dist + (rng() - 0.5) * 30;
      const y = p.y + p.ny * side * dist + (rng() - 0.5) * 30;
      const r = 10 + rng() * 13;
      if (palette.night && rng() < 0.4) {
        // Limestone rocks on the night circuit.
        ctx.fillStyle = '#9aa3ad';
        ctx.beginPath();
        ctx.moveTo(x - r, y + r * 0.6);
        ctx.lineTo(x - r * 0.3, y - r);
        ctx.lineTo(x + r * 0.7, y - r * 0.5);
        ctx.lineTo(x + r, y + r * 0.6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.beginPath();
        ctx.moveTo(x - r * 0.3, y - r);
        ctx.lineTo(x + r * 0.2, y - r * 0.2);
        ctx.lineTo(x - r * 0.5, y + r * 0.2);
        ctx.closePath();
        ctx.fill();
        continue;
      }
      ctx.fillStyle = 'rgba(20,60,25,0.30)';
      ctx.beginPath();
      ctx.ellipse(x + 5, y + 6, r, r * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = palette.night ? '#1f4d33' : rng() < 0.3 ? '#2e7d46' : '#37924f';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = palette.night ? '#2a6644' : '#46a95c';
      ctx.beginPath();
      ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.62, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Lamp posts with glow on sunset and night circuits.
  if (palette.night || palette.sunset) {
    for (let s = 0.015; s < 1; s += 0.033) {
      if (bridge && s > bridge[0] - 0.02 && s < bridge[1] + 0.02) continue;
      const p = pointAt(track, s);
      const side = Math.floor(s * 100) % 2 === 0 ? -1 : 1;
      const x = p.x + p.nx * side * (HALF_WIDTH + 30);
      const y = p.y + p.ny * side * (HALF_WIDTH + 30);
      const glow = ctx.createRadialGradient(x, y, 2, x, y, 46);
      glow.addColorStop(0, 'rgba(255,200,90,0.5)');
      glow.addColorStop(1, 'rgba(255,200,90,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, 46, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd76e';
      ctx.beginPath();
      ctx.arc(x, y, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Grandstand with striped canopy on the start straight.
  const g = pointAt(track, 0.035);
  ctx.save();
  ctx.translate(g.x + g.nx * 172, g.y + g.ny * 172);
  ctx.rotate(Math.atan2(g.ty, g.tx));
  ctx.fillStyle = '#2c313a';
  ctx.fillRect(-110, -30, 220, 60);
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#d93a2e' : '#f5f3ec';
    ctx.fillRect(-110 + i * 22, -30, 22, 12);
  }
  for (let i = 0; i < 170; i++) {
    ctx.fillStyle = ['#ffd9d4', '#ffe9a8', '#bfe3ff', '#ffc4d6', '#d6ffd0'][Math.floor(rng() * 5)];
    ctx.fillRect(-104 + rng() * 208, -14 + rng() * 36, 4, 4);
  }
  ctx.fillStyle = '#ffcf3f';
  ctx.fillRect(-110, 22, 220, 8);
  ctx.fillStyle = '#1b1e24';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${track.circuit.name} GRANDSTAND`, 0, 29);
  ctx.restore();
  // Pit boxes opposite the grandstand.
  const pit = pointAt(track, 0.02);
  ctx.save();
  ctx.translate(pit.x - pit.nx * 150, pit.y - pit.ny * 150);
  ctx.rotate(Math.atan2(pit.ty, pit.tx));
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = ['#2f7bff', '#e83e9b', '#2ec95c', '#ff8a2a'][i];
    ctx.fillRect(-88 + i * 46, -14, 40, 28);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PIT', -88 + i * 46 + 20, 4);
  }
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
  const palette = track.circuit.palette;
  const rng = mulberry32((seed ^ 0x51ab) >>> 0);
  drawSea(ctx, w, h, ox, oy, rng, palette);
  drawIsland(ctx, track, palette);
  drawBridge(ctx, track, palette);
  drawAsphalt(ctx, track, palette);
  drawStartLine(ctx, track);
  drawScenery(ctx, track, rng, palette);
  drawBrakeBoards(ctx, track);
  drawLighthouse(ctx, track);
  drawBoats(ctx, track, rng);
  drawGantry(ctx, track);
  const skid = document.createElement('canvas');
  skid.width = w;
  skid.height = h;
  return { canvas, skid, ox, oy };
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
  const viewW = lerp(815, 1035, clamp(speed / 340, 0, 1));
  const look = clamp(speed * 0.3, 0, 100);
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
  ctx.fillStyle = paint.body;
  ctx.beginPath();
  if (shape === 'formula') {
    ctx.moveTo(15, 0); ctx.lineTo(6, -3.4); ctx.lineTo(-4, -4.6); ctx.lineTo(-12, -3.4);
    ctx.lineTo(-12, 3.4); ctx.lineTo(-4, 4.6); ctx.lineTo(6, 3.4); ctx.closePath();
  } else if (shape === 'muscle') {
    ctx.moveTo(14, -5.4); ctx.lineTo(14, 5.4); ctx.lineTo(10, 7.2); ctx.lineTo(-12, 7.2);
    ctx.lineTo(-13, 5); ctx.lineTo(-13, -5); ctx.lineTo(-12, -7.2); ctx.lineTo(10, -7.2); ctx.closePath();
  } else {
    ctx.moveTo(14.5, 0); ctx.lineTo(9, -6.6); ctx.lineTo(-9, -7); ctx.quadraticCurveTo(-13.5, 0, -9, 7);
    ctx.lineTo(9, 6.6); ctx.closePath();
  }
  ctx.fill();
  ctx.strokeStyle = paint.dark;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = paint.accent;
  ctx.fillRect(-11, -1.7, 23, 3.4);
  ctx.fillStyle = '#1d2733';
  if (shape === 'formula') {
    ctx.beginPath(); ctx.arc(-1, 0, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = paint.accent;
    ctx.fillRect(-14.5, -6.5, 3, 13);
    ctx.fillRect(13.5, -6.8, 2.4, 13.6);
  } else if (shape === 'muscle') {
    ctx.fillRect(2, -2.2, 6, 4.4); // hood scoop
    ctx.beginPath();
    ctx.ellipse(-3, 0, 5.4, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = paint.dark;
    ctx.fillRect(-14, -6.8, 3.2, 13.6);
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
  if (car.boostOn) {
    const flame = ctx.createLinearGradient(-13, 0, -27, 0);
    flame.addColorStop(0, 'rgba(140,220,255,0.95)');
    flame.addColorStop(0.5, 'rgba(70,150,255,0.6)');
    flame.addColorStop(1, 'rgba(70,150,255,0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(-13, -3);
    ctx.lineTo(-28, 0);
    ctx.lineTo(-13, 3);
    ctx.closePath();
    ctx.fill();
  }
}

// Slipstream wake: wind lines streaming from the leader back to a
// car riding its draft.
function drawDraftWake(ctx, state) {
  for (const car of state.cars) {
    if (car.draftCharge < 0.22 || car.draftTarget < 0) continue;
    const leader = state.cars[car.draftTarget];
    if (!leader) continue;
    ctx.strokeStyle = `rgba(190,235,255,${0.35 + car.draftCharge * 0.55})`;
    ctx.lineWidth = 3.4;
    for (const off of [-7, 0, 7]) {
      const lx = leader.x - Math.cos(leader.heading) * 16 + -Math.sin(leader.heading) * off;
      const ly = leader.y - Math.sin(leader.heading) * 16 + Math.cos(leader.heading) * off;
      const fx = car.x + Math.cos(car.heading) * 14 + -Math.sin(car.heading) * off * 0.6;
      const fy = car.y + Math.sin(car.heading) * 14 + Math.cos(car.heading) * off * 0.6;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(fx, fy);
      ctx.stroke();
    }
  }
}

function drawHeadlights(ctx, state) {
  if (!state.track.circuit.palette.night) return;
  for (const car of state.cars) {
    const fx = Math.cos(car.heading);
    const fy = Math.sin(car.heading);
    const grad = ctx.createRadialGradient(car.x, car.y, 8, car.x + fx * 90, car.y + fy * 90, 110);
    grad.addColorStop(0, 'rgba(255,230,160,0.28)');
    grad.addColorStop(1, 'rgba(255,230,160,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(car.x + fx * 14, car.y + fy * 14);
    ctx.lineTo(car.x + fx * 130 - fy * 42, car.y + fy * 130 + fx * 42);
    ctx.lineTo(car.x + fx * 130 + fy * 42, car.y + fy * 130 - fx * 42);
    ctx.closePath();
    ctx.fill();
  }
}

export function createRenderer(track, seed) {
  const layer = buildStaticLayer(track, seed);
  const skidCtx = layer.skid.getContext('2d');
  skidCtx.translate(-layer.ox, -layer.oy);
  skidCtx.strokeStyle = 'rgba(18,18,20,0.55)';
  skidCtx.lineWidth = 3.4;
  skidCtx.lineCap = 'round';
  const particles = [];
  const prevPos = new Map();

  function spawn(x, y, vx, vy, life, size, color, kind) {
    if (particles.length > 460) particles.shift();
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
        for (let i = 0; i < 5; i++) {
          spawn(ev.x, ev.y, (rng() - 0.5) * 110, (rng() - 0.5) * 110, 0.3, 1.9, '#ffb03a', 'spark');
        }
      } else if (ev.type === 'drift') {
        spawn(ev.x, ev.y, (rng() - 0.5) * 24, (rng() - 0.5) * 24, 0.6, 6, 'rgba(235,235,235,0.55)', 'smoke');
        spawn(ev.x, ev.y, (rng() - 0.5) * 16, (rng() - 0.5) * 16, 0.45, 4, 'rgba(210,210,210,0.5)', 'smoke');
      }
    }
    for (const car of state.cars) {
      const prev = prevPos.get(car.id);
      if (car.drifting && prev && Math.abs(forwardSpeed(car)) > 60) {
        skidCtx.beginPath();
        skidCtx.moveTo(prev.x, prev.y);
        skidCtx.lineTo(car.x, car.y);
        skidCtx.stroke();
      }
      prevPos.set(car.id, { x: car.x, y: car.y });
      if (car.boostOn) {
        spawn(car.x - Math.cos(car.heading) * 18, car.y - Math.sin(car.heading) * 18,
          -Math.cos(car.heading) * 70 + (rng() - 0.5) * 26, -Math.sin(car.heading) * 70 + (rng() - 0.5) * 26,
          0.28, 4.4, 'rgba(120,200,255,0.75)', 'flame');
      }
      if (car.offTrack && Math.abs(forwardSpeed(car)) > 50 && rng() < 0.5) {
        spawn(car.x, car.y, (rng() - 0.5) * 40, (rng() - 0.5) * 40, 0.5, 5, 'rgba(214,188,130,0.55)', 'smoke');
      }
      if (car.draftCharge > 0.5 && rng() < 0.6) {
        spawn(car.x + (rng() - 0.5) * 20, car.y + (rng() - 0.5) * 20,
          -Math.cos(car.heading) * 90, -Math.sin(car.heading) * 90, 0.22, 2, 'rgba(190,235,255,0.8)', 'spark');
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
      if (p.kind === 'smoke') p.size += dt * 10;
    }
  }

  function draw(ctx, state, camera) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = state.track.circuit.palette.sea[2];
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    ctx.setTransform(camera.zoom, 0, 0, camera.zoom, -camera.x * camera.zoom + VIEW.w / 2, -camera.y * camera.zoom + VIEW.h / 2);
    ctx.drawImage(layer.canvas, layer.ox, layer.oy);
    ctx.drawImage(layer.skid, layer.ox, layer.oy);
    drawDraftWake(ctx, state);
    for (const p of particles) {
      const a = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = p.kind === 'smoke' ? a * 0.55 : a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawHeadlights(ctx, state);
    const ordered = [...state.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
    for (const car of ordered) {
      ctx.save();
      ctx.translate(car.x, car.y);
      ctx.rotate(car.heading);
      ctx.scale(CAR_SCALE, CAR_SCALE);
      drawCarBody(ctx, car);
      ctx.restore();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // Speed streaks at the frame edges when the player is flying.
    const playerSpeed = Math.abs(forwardSpeed(state.player));
    if (playerSpeed > 250 && camera.zoom > 0.8) {
      ctx.strokeStyle = `rgba(255,255,255,${clamp((playerSpeed - 250) / 320, 0, 0.4)})`;
      ctx.lineWidth = 2;
      const rng = state.fxRng;
      for (let i = 0; i < 10; i++) {
        const y = rng() * VIEW.h;
        const x = rng() < 0.5 ? rng() * 150 : VIEW.w - rng() * 150;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (x < VIEW.w / 2 ? 46 : -46), y);
        ctx.stroke();
      }
    }
    // Name tags so all eight racers identify themselves in any frame.
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const underHud = (x, y) =>
      (x < 470 && y < 112) || (x < 238 && y > 108 && y < 330)
      || (x > VIEW.w - 285 && y < 200) || (x > VIEW.w - 258 && y > VIEW.h - 140)
      || (x < 290 && y > VIEW.h - 88);
    const tags = [];
    for (const car of camera.zoom > 0.55 ? state.cars : []) {
      const s = project(camera, car.x, car.y);
      if (s.x < -60 || s.x > VIEW.w + 60 || s.y < -40 || s.y > VIEW.h + 40) continue;
      if (underHud(s.x, s.y - 30)) continue;
      const label = car.isPlayer ? 'YOU' : car.name;
      const w = ctx.measureText(label).width + 12;
      let ty = s.y - 40;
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
      ctx.fillRect(s.x - 1.5, ty + 17, 3, Math.max(3, s.y - 16 - (ty + 17)));
    }
  }

  return { draw, stepFx };
}
