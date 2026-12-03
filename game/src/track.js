// Circuit geometry: a closed Catmull-Rom spline through the control
// points, resampled to evenly spaced stations. Each station carries its
// position, tangent, normal, arc length and curvature. Race progress,
// AI steering, off-track tests and the minimap all read from here.

import { TRACK_POINTS, GATE_COUNT } from './config.js';
import { clamp, wrap01 } from './random.js';

const SAMPLES_PER_SPAN = 48;

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

export function buildTrack() {
  const ctrl = TRACK_POINTS.map(([x, y]) => ({ x, y }));
  const n = ctrl.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[(i - 1 + n) % n];
    const p1 = ctrl[i];
    const p2 = ctrl[(i + 1) % n];
    const p3 = ctrl[(i + 2) % n];
    for (let j = 0; j < SAMPLES_PER_SPAN; j++) raw.push(catmull(p0, p1, p2, p3, j / SAMPLES_PER_SPAN));
  }
  const count = raw.length;
  const pts = [];
  let length = 0;
  for (let i = 0; i < count; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % count];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);
    const tx = (b.x - a.x) / segLen;
    const ty = (b.y - a.y) / segLen;
    pts.push({ x: a.x, y: a.y, tx, ty, nx: -ty, ny: tx, s: length, segLen, curv: 0 });
    length += segLen;
  }
  // Curvature from the tangent turn over a short window, smoothed so AI
  // braking points are stable from step to step.
  const W = 7;
  for (let i = 0; i < count; i++) {
    const a = pts[(i - W + count) % count];
    const b = pts[(i + W) % count];
    const cross = a.tx * b.ty - a.ty * b.tx;
    const dot = a.tx * b.tx + a.ty * b.ty;
    const turn = Math.atan2(cross, dot);
    pts[i].curv = turn / (2 * W * (length / count));
  }
  const smooth = pts.map((p, i) => {
    let sum = 0;
    for (let k = -4; k <= 4; k++) sum += pts[(i + k + count) % count].curv;
    return sum / 9;
  });
  pts.forEach((p, i) => { p.curv = smooth[i]; });

  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const gates = [];
  for (let g = 0; g < GATE_COUNT; g++) gates.push(g / GATE_COUNT);
  return { pts, count, length, gates, bounds: { minX, minY, maxX, maxY } };
}

// Interpolated station at spline fraction sNorm in [0, 1).
export function pointAt(track, sNorm) {
  const f = wrap01(sNorm) * track.count;
  const i = Math.floor(f) % track.count;
  const j = (i + 1) % track.count;
  const t = f - Math.floor(f);
  const a = track.pts[i];
  const b = track.pts[j];
  const tx = a.tx + (b.tx - a.tx) * t;
  const ty = a.ty + (b.ty - a.ty) * t;
  const m = Math.hypot(tx, ty) || 1;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    tx: tx / m,
    ty: ty / m,
    nx: -ty / m,
    ny: tx / m,
    curv: a.curv + (b.curv - a.curv) * t,
    idx: i,
  };
}

// Nearest station to a world point. Searches a window around the hint
// index first (cars move a few units per step), then falls back to a
// coarse global scan so a car pushed across the infield still resolves.
export function nearestOnTrack(track, x, y, hintIdx) {
  const count = track.count;
  let best = -1;
  let bestD = Infinity;
  const probe = (i) => {
    const p = track.pts[i];
    const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (d < bestD) { bestD = d; best = i; }
  };
  if (hintIdx >= 0) {
    // A tight window keeps the answer continuous where the circuit
    // folds back on itself (the final corner's two legs are close in
    // space but far apart in spline order).
    for (let k = -24; k <= 24; k++) probe((hintIdx + k + count) % count);
    if (bestD < 150 * 150) return finishNearest(track, best, x, y);
  }
  for (let i = 0; i < count; i += 6) probe(i);
  const coarse = best;
  for (let k = -8; k <= 8; k++) probe((coarse + k + count) % count);
  return finishNearest(track, best, x, y);
}

function finishNearest(track, idx, x, y) {
  const p = track.pts[idx];
  const dx = x - p.x;
  const dy = y - p.y;
  const along = dx * p.tx + dy * p.ty;
  const lateral = dx * p.nx + dy * p.ny;
  const sNorm = wrap01((p.s + clamp(along, -p.segLen, p.segLen)) / track.length);
  return { idx, sNorm, lateral, dist: Math.hypot(dx, dy), curv: p.curv };
}

// Strongest curvature within a lookahead distance ahead of sNorm: the
// number AI braking and the autopilot plan against.
export function maxCurvatureAhead(track, sNorm, dist) {
  const steps = Math.max(2, Math.round(dist / (track.length / track.count)));
  const start = Math.floor(wrap01(sNorm) * track.count);
  let worst = 0;
  let worstAt = 0;
  for (let k = 0; k <= steps; k++) {
    const c = Math.abs(track.pts[(start + k) % track.count].curv);
    if (c > worst) { worst = c; worstAt = k * (track.length / track.count); }
  }
  return { curv: worst, dist: worstAt };
}

// Racing-line lateral offset: swing toward the inside of the corner
// that is coming up, easing back to the middle on straights.
export function racingLineOffset(track, sNorm, halfWidth) {
  const ahead = pointAt(track, sNorm + 55 / track.length);
  const far = pointAt(track, sNorm + 130 / track.length);
  const bend = clamp((ahead.curv * 0.55 + far.curv * 0.45) * 2600, -1, 1);
  return -bend * halfWidth * 0.52;
}

export function gridPose(track, slot) {
  // Two columns, three rows, staggered behind the start line. Slot 0 is
  // pole; the player takes slot 2 so the opening lap has traffic ahead.
  const row = Math.floor(slot / 2);
  const col = slot % 2;
  const back = 26 + row * 38 + col * 14;
  const lateral = col === 0 ? -17 : 17;
  const base = pointAt(track, -back / track.length);
  return {
    x: base.x + base.nx * lateral,
    y: base.y + base.ny * lateral,
    heading: Math.atan2(base.ty, base.tx),
    sNorm: wrap01(-back / track.length),
    idx: base.idx,
  };
}
