// Chase camera: a pseudo-3D projection of the same circuit the
// top-down view draws. Stations ahead of the player are projected
// into a perspective road with rumble strips, lane dashes, brake
// boards and lamps as billboards, rival cars as rear sprites that
// grow as they near, and the player's car large at the bottom of
// the frame with drift smoke and boost flame. Press C in a race to
// swap between this view and the top-down view.

import { VIEW, HALF_WIDTH } from './config.js';
import { clamp } from './random.js';
import { pointAt } from './track.js';
import { forwardSpeed } from './car.js';

const HORIZON = 196;
const CAM_HEIGHT = 46;
const FOCAL = 340;
const DRAW_SEGMENTS = 110;

function projectAhead(player, wx, wy) {
  const dx = wx - player.x;
  const dy = wy - player.y;
  const fx = Math.cos(player.heading);
  const fy = Math.sin(player.heading);
  const forward = dx * fx + dy * fy;
  const right = dx * -fy + dy * fx;
  if (forward < 9) return null;
  return {
    x: VIEW.w / 2 + (right / forward) * FOCAL,
    y: HORIZON + (CAM_HEIGHT / forward) * FOCAL,
    scale: FOCAL / forward,
    forward,
  };
}

function drawSky(ctx, palette) {
  const grad = ctx.createLinearGradient(0, 0, 0, HORIZON + 30);
  const stops = palette.sky;
  stops.forEach((color, i) => grad.addColorStop(i / Math.max(1, stops.length - 1), color));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.w, HORIZON + 30);
  // Sun or moon disc.
  const sunX = VIEW.w * 0.68;
  const sunY = 30 + palette.sunY * (HORIZON - 50);
  ctx.fillStyle = palette.sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, palette.night ? 17 : 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.arc(sunX, sunY, palette.night ? 26 : 40, 0, Math.PI * 2);
  ctx.fill();
  // Distant ridge line.
  ctx.fillStyle = palette.night ? '#10283e' : palette.sunset ? '#5a3560' : '#3f7d5a';
  ctx.beginPath();
  ctx.moveTo(0, HORIZON + 4);
  for (let x = 0; x <= VIEW.w; x += 40) {
    ctx.lineTo(x, HORIZON - 8 - Math.abs(Math.sin(x * 0.011)) * 26 - Math.sin(x * 0.003) * 8);
  }
  ctx.lineTo(VIEW.w, HORIZON + 4);
  ctx.closePath();
  ctx.fill();
  // Ground base below the horizon.
  ctx.fillStyle = palette.grassDark;
  ctx.fillRect(0, HORIZON, VIEW.w, VIEW.h - HORIZON);
}

function drawRoad(ctx, state) {
  const track = state.track;
  const palette = track.circuit.palette;
  const player = state.player;
  const segLen = track.length / track.count;
  const startIdx = player.idx;
  const rows = [];
  for (let k = 0; k <= DRAW_SEGMENTS; k++) {
    const idx = (startIdx + k) % track.count;
    const p = track.pts[idx];
    const c = projectAhead(player, p.x, p.y);
    if (!c) { rows.push(null); continue; }
    const half = HALF_WIDTH * c.scale;
    rows.push({ idx, c, half, seg: Math.floor(p.s / 26) });
  }
  // Far to near so nearer asphalt paints over farther.
  for (let k = rows.length - 2; k >= 0; k--) {
    const far = rows[k + 1];
    const near = rows[k];
    if (!far || !near) continue;
    const alt = far.seg % 2 === 0;
    const rumble = alt ? palette.kerbA : palette.kerbB;
    const road = alt ? palette.asphalt : palette.asphaltLight;
    const grass = alt ? palette.grass : palette.grassDark;
    // Grass band.
    ctx.fillStyle = grass;
    ctx.fillRect(0, far.c.y, VIEW.w, near.c.y - far.c.y + 1);
    // Rumble strips.
    ctx.fillStyle = rumble;
    quad(ctx, far.c.x - far.half * 1.18, far.c.y, far.c.x + far.half * 1.18, near.c.x + near.half * 1.18, near.c.y, near.c.x - near.half * 1.18);
    // Asphalt.
    ctx.fillStyle = road;
    quad(ctx, far.c.x - far.half, far.c.y, far.c.x + far.half, near.c.x + near.half, near.c.y, near.c.x - near.half);
    // Lane dashes.
    if (far.seg % 2 === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      const fw = Math.max(1, far.half * 0.03);
      const nw = Math.max(1, near.half * 0.03);
      quad(ctx, far.c.x - fw, far.c.y, far.c.x + fw, near.c.x + nw, near.c.y, near.c.x - nw);
    }
    // Start line checkers when the line is ahead.
    if (far.idx === 0 || (far.idx < 4 && near.idx > track.count - 5)) {
      ctx.fillStyle = '#f5f3ec';
      quad(ctx, far.c.x - far.half, far.c.y, far.c.x + far.half, near.c.x + near.half, near.c.y, near.c.x - near.half);
      ctx.fillStyle = '#14161a';
      for (let col = 0; col < 8; col += 2) {
        const f0 = far.c.x - far.half + (col / 8) * far.half * 2;
        const f1 = far.c.x - far.half + ((col + 1) / 8) * far.half * 2;
        const n0 = near.c.x - near.half + (col / 8) * near.half * 2;
        const n1 = near.c.x - near.half + ((col + 1) / 8) * near.half * 2;
        quad(ctx, f0, far.c.y, f1, n1, near.c.y, n0);
      }
    }
  }
  return rows;
}

function quad(ctx, fx0, fy, fx1, nx1, ny, nx0) {
  ctx.beginPath();
  ctx.moveTo(fx0, fy);
  ctx.lineTo(fx1, fy);
  ctx.lineTo(nx1, ny);
  ctx.lineTo(nx0, ny);
  ctx.closePath();
  ctx.fill();
}

function drawBillboards(ctx, state) {
  const track = state.track;
  const player = state.player;
  const items = [];
  // Brake boards and corner signs ahead.
  for (const corner of track.corners) {
    if (!corner.heavy) continue;
    const outside = -corner.side;
    for (const board of [{ back: corner.brakeDist + 70, label: '3' }, { back: corner.brakeDist + 10, label: '2' }, { back: Math.max(24, corner.brakeDist - 55), label: '1' }]) {
      const p = pointAt(track, corner.sNorm - board.back / track.length);
      const proj = projectAhead(player, p.x + p.nx * outside * (HALF_WIDTH + 24), p.y + p.ny * outside * (HALF_WIDTH + 24));
      if (proj && proj.forward < 520) items.push({ proj, kind: 'board', label: board.label });
    }
    const apex = pointAt(track, corner.sNorm);
    const proj = projectAhead(player, apex.x + apex.nx * outside * (HALF_WIDTH + 52), apex.y + apex.ny * outside * (HALF_WIDTH + 52));
    if (proj && proj.forward < 520) items.push({ proj, kind: 'sign', label: corner.name });
  }
  // Lamps and trees along the verge.
  const palette = track.circuit.palette;
  for (let k = 6; k < 130; k += 5) {
    const idx = (player.idx + k) % track.count;
    const p = track.pts[idx];
    const side = Math.floor(p.s / 90) % 2 === 0 ? -1 : 1;
    const proj = projectAhead(player, p.x + p.nx * side * (HALF_WIDTH + 34), p.y + p.ny * side * (HALF_WIDTH + 34));
    if (!proj || proj.forward > 520) continue;
    items.push({ proj, kind: palette.night || palette.sunset ? 'lamp' : 'tree' });
  }
  items.sort((a, b) => b.proj.forward - a.proj.forward);
  for (const item of items) {
    const { x, y, scale } = item.proj;
    if (item.kind === 'board') {
      const s = clamp(scale * 22, 3, 40);
      ctx.fillStyle = '#f5f3ec';
      ctx.fillRect(x - s / 2, y - s * 1.7, s, s);
      ctx.strokeStyle = '#1b1e24';
      ctx.lineWidth = Math.max(1, s * 0.08);
      ctx.strokeRect(x - s / 2, y - s * 1.7, s, s);
      ctx.fillStyle = '#1b1e24';
      ctx.font = `bold ${Math.round(s * 0.72)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(item.label, x, y - s * 0.92);
      ctx.fillRect(x - 1.5, y - s * 0.7, 3, s * 0.7);
    } else if (item.kind === 'sign') {
      const w = clamp(scale * item.label.length * 8, 10, 150);
      const h = clamp(scale * 15, 4, 34);
      ctx.fillStyle = 'rgba(10,18,26,0.88)';
      ctx.beginPath();
      ctx.roundRect(x - w / 2, y - h * 2.1, w, h, 4);
      ctx.fill();
      ctx.fillStyle = '#ffcf3f';
      ctx.font = `bold ${Math.round(h * 0.58)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(item.label, x, y - h * 1.42);
      ctx.fillStyle = '#39424e';
      ctx.fillRect(x - 2, y - h * 1.1, 4, h * 1.1);
    } else if (item.kind === 'lamp') {
      const r = clamp(scale * 26, 2, 60);
      const glow = ctx.createRadialGradient(x, y - r * 0.8, 1, x, y - r * 0.8, r);
      glow.addColorStop(0, 'rgba(255,200,90,0.55)');
      glow.addColorStop(1, 'rgba(255,200,90,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y - r * 0.8, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#39424e';
      ctx.fillRect(x - 1.5, y - r * 0.85, 3, r * 0.85);
      ctx.fillStyle = '#ffd76e';
      ctx.beginPath();
      ctx.arc(x, y - r * 0.85, clamp(scale * 3.4, 1.2, 6), 0, Math.PI * 2);
      ctx.fill();
    } else {
      const r = clamp(scale * 30, 2, 72);
      ctx.fillStyle = 'rgba(20,60,25,0.3)';
      ctx.beginPath();
      ctx.ellipse(x + r * 0.15, y, r * 0.9, r * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#37924f';
      ctx.beginPath();
      ctx.arc(x, y - r * 0.75, r * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#46a95c';
      ctx.beginPath();
      ctx.arc(x - r * 0.18, y - r * 0.95, r * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// Rear view of a car at a screen position, sized by perspective.
function drawRearCar(ctx, car, x, y, w) {
  const paint = car.paint;
  const h = w * 0.52;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(x, y, w * 0.55, h * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  // Tires.
  ctx.fillStyle = '#15171c';
  const tw = w * 0.16;
  ctx.fillRect(x - w / 2, y - h * 0.42, tw, h * 0.42);
  ctx.fillRect(x + w / 2 - tw, y - h * 0.42, tw, h * 0.42);
  // Body.
  ctx.fillStyle = paint.body;
  ctx.beginPath();
  if (car.shape === 'formula') {
    ctx.moveTo(x - w * 0.3, y - h * 0.35);
    ctx.lineTo(x - w * 0.16, y - h * 0.78);
    ctx.lineTo(x + w * 0.16, y - h * 0.78);
    ctx.lineTo(x + w * 0.3, y - h * 0.35);
    ctx.lineTo(x + w * 0.3, y - h * 0.1);
    ctx.lineTo(x - w * 0.3, y - h * 0.1);
  } else if (car.shape === 'muscle') {
    ctx.moveTo(x - w / 2, y - h * 0.12);
    ctx.lineTo(x - w / 2, y - h * 0.55);
    ctx.lineTo(x - w * 0.34, y - h * 0.55);
    ctx.lineTo(x - w * 0.28, y - h * 0.92);
    ctx.lineTo(x + w * 0.28, y - h * 0.92);
    ctx.lineTo(x + w * 0.34, y - h * 0.55);
    ctx.lineTo(x + w / 2, y - h * 0.55);
    ctx.lineTo(x + w / 2, y - h * 0.12);
  } else {
    ctx.moveTo(x - w / 2, y - h * 0.12);
    ctx.quadraticCurveTo(x - w / 2, y - h * 0.62, x - w * 0.3, y - h * 0.66);
    ctx.lineTo(x - w * 0.24, y - h * 0.95);
    ctx.lineTo(x + w * 0.24, y - h * 0.95);
    ctx.lineTo(x + w * 0.3, y - h * 0.66);
    ctx.quadraticCurveTo(x + w / 2, y - h * 0.62, x + w / 2, y - h * 0.12);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = paint.dark;
  ctx.lineWidth = Math.max(1, w * 0.02);
  ctx.stroke();
  // Glass.
  ctx.fillStyle = '#1d2733';
  if (car.shape === 'formula') {
    ctx.beginPath();
    ctx.arc(x, y - h * 0.72, w * 0.09, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillRect(x - w * 0.2, y - h * 0.9, w * 0.4, h * 0.2);
  }
  // Wing.
  ctx.fillStyle = paint.dark;
  if (car.shape === 'formula') {
    ctx.fillRect(x - w * 0.34, y - h * 1.02, w * 0.68, h * 0.12);
    ctx.fillRect(x - w * 0.05, y - h * 0.9, w * 0.1, h * 0.14);
  } else if (car.shape === 'gt') {
    ctx.fillRect(x - w * 0.42, y - h * 0.86, w * 0.84, h * 0.1);
    ctx.fillRect(x - w * 0.36, y - h * 0.76, w * 0.07, h * 0.14);
    ctx.fillRect(x + w * 0.29, y - h * 0.76, w * 0.07, h * 0.14);
  }
  // Stripe, number, brake lights.
  ctx.fillStyle = paint.accent;
  ctx.fillRect(x - w * 0.05, y - h * 0.68, w * 0.1, h * 0.5);
  ctx.fillStyle = '#f7f5ee';
  ctx.beginPath();
  ctx.arc(x, y - h * 0.42, w * 0.11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1b1e24';
  ctx.font = `bold ${Math.round(w * 0.13)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(String(car.id + 1), x, y - h * 0.37);
  ctx.fillStyle = car.braking ? '#ff3b30' : '#8c2f28';
  ctx.fillRect(x - w * 0.44, y - h * 0.34, w * 0.14, h * 0.1);
  ctx.fillRect(x + w * 0.3, y - h * 0.34, w * 0.14, h * 0.1);
  if (car.boostOn) {
    ctx.fillStyle = 'rgba(120,200,255,0.85)';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.08, y - h * 0.08);
    ctx.lineTo(x, y + h * 0.22);
    ctx.lineTo(x + w * 0.08, y - h * 0.08);
    ctx.closePath();
    ctx.fill();
  }
}

function drawRivalsChase(ctx, state) {
  const player = state.player;
  const drawn = [];
  for (const car of state.cars) {
    if (car === player) continue;
    const proj = projectAhead(player, car.x, car.y);
    if (!proj || proj.forward > 460) continue;
    drawn.push({ car, proj });
  }
  drawn.sort((a, b) => b.proj.forward - a.proj.forward);
  for (const { car, proj } of drawn) {
    if (proj.forward < 21) continue;
    const w = clamp(30 * proj.scale, 4, 175);
    drawRearCar(ctx, car, proj.x, proj.y, w);
    if (proj.forward < 200) {
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const label = car.name;
      const tw = ctx.measureText(label).width + 12;
      ctx.fillStyle = 'rgba(12,18,26,0.78)';
      ctx.beginPath();
      ctx.roundRect(proj.x - tw / 2, proj.y - w * 0.62 - 22, tw, 17, 5);
      ctx.fill();
      ctx.fillStyle = '#f2f5f8';
      ctx.fillText(label, proj.x, proj.y - w * 0.62 - 10);
    }
    // Draft wake lines into the player's car.
    if (player.draftTarget === car.id && player.draftCharge > 0.2) {
      ctx.strokeStyle = `rgba(190,235,255,${0.4 + player.draftCharge * 0.55})`;
      ctx.lineWidth = 3.6;
      for (const off of [-0.3, 0, 0.3]) {
        ctx.beginPath();
        ctx.moveTo(proj.x + off * w, proj.y - w * 0.1);
        ctx.lineTo(VIEW.w / 2 + off * 90, VIEW.h - 74);
        ctx.stroke();
      }
    }
  }
}

function drawPlayerChase(ctx, state) {
  const car = state.player;
  const speed = Math.abs(forwardSpeed(car));
  const x = VIEW.w / 2 + car.steerVis * -26;
  const y = VIEW.h - 34;
  const w = 196 + clamp(speed / 340, 0, 1) * 22;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(car.steerVis * 0.045 + (car.drifting ? car.steerVis * 0.05 : 0));
  ctx.translate(-x, -y);
  if (car.drifting) {
    ctx.fillStyle = 'rgba(235,235,235,0.5)';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(x + side * w * 0.44, y - 6, 17, 0, Math.PI * 2);
      ctx.arc(x + side * w * 0.52, y - 2, 12, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  drawRearCar(ctx, car, x, y, w);
  ctx.restore();
  // Speed streaks.
  if (speed > 240) {
    ctx.strokeStyle = `rgba(255,255,255,${clamp((speed - 240) / 300, 0, 0.45)})`;
    ctx.lineWidth = 2.2;
    const rng = state.fxRng;
    for (let i = 0; i < 12; i++) {
      const yy = HORIZON + rng() * (VIEW.h - HORIZON);
      const xx = rng() < 0.5 ? rng() * 180 : VIEW.w - rng() * 180;
      ctx.beginPath();
      ctx.moveTo(xx, yy);
      ctx.lineTo(xx + (xx < VIEW.w / 2 ? 54 : -54), yy);
      ctx.stroke();
    }
  }
}

export function drawChaseCam(ctx, state) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawSky(ctx, state.track.circuit.palette);
  drawRoad(ctx, state);
  drawBillboards(ctx, state);
  drawRivalsChase(ctx, state);
  drawPlayerChase(ctx, state);
}
