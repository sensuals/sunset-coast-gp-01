// Deterministic screenshot staging. Each ?shot= scene drives the real
// simulation with the autopilot for a fixed number of steps until a
// photogenic, honest race moment, then freezes: the grid under the
// gantry, a three-car hairpin fight, the bridge on lap 2, and the
// podium after a full three-lap race. Same seed, same frame.

import { DT, VIEW, BRIDGE_RANGE } from './config.js';
import { paramFromSearch } from './random.js';
import { pointAt } from './track.js';
import { stepRace } from './race.js';
import { computeCamera } from './render.js';
import { forwardSpeed } from './car.js';

export const SHOT_SCENES = ['grid', 'hairpin', 'bridge', 'finish'];

function runUntil(state, fxStep, predicate, maxSteps) {
  let steps = 0;
  while (steps < maxSteps && !predicate(state)) {
    stepRace(state, null);
    if (fxStep) fxStep(state, DT);
    steps++;
  }
  return steps;
}

function carsNear(state, radius) {
  const p = state.player;
  return state.cars.filter((c) => c !== p && Math.hypot(c.x - p.x, c.y - p.y) < radius).length;
}

export function installShots(state, search, fxStep) {
  const name = paramFromSearch(search, 'shot');
  if (!name || !SHOT_SCENES.includes(name)) return null;
  state.autopilot = true;
  if (name === 'grid') {
    state.countdown = 2.35;
    const focus = pointAt(state.track, 0.012);
    return {
      name,
      mode: 'countdown',
      camera: { x: focus.x + 78, y: focus.y + 30, zoom: VIEW.w / 1090 },
    };
  }
  if (name === 'hairpin') {
    runUntil(state, fxStep, (s) => {
      const p = s.player;
      const v = Math.abs(forwardSpeed(p));
      return s.phase === 'racing' && p.lapsDone === 0 && p.sNorm > 0.682 && p.sNorm < 0.71
        && v > 80 && v < 200 && carsNear(s, 320) >= 2 && p.position <= 3;
    }, 60 * 180);
    const cam = computeCamera(state, 'racing');
    const apex = pointAt(state.track, 0.697);
    return {
      name,
      mode: 'racing',
      camera: { x: cam.x * 0.6 + apex.x * 0.4, y: cam.y * 0.6 + apex.y * 0.4, zoom: cam.zoom * 0.84 },
    };
  }
  if (name === 'bridge') {
    runUntil(state, fxStep, (s) => {
      const p = s.player;
      return s.phase === 'racing' && p.lapsDone === 1 && p.sNorm > 0.19
        && p.sNorm < 0.228 && Math.abs(forwardSpeed(p)) > 200 && p.position <= 3;
    }, 60 * 300);
    const cam = computeCamera(state, 'racing');
    return { name, mode: 'racing', camera: { x: cam.x, y: cam.y, zoom: cam.zoom * 0.94 } };
  }
  runUntil(state, fxStep, (s) => s.phase === 'podium', 60 * 420);
  return { name, mode: 'podium', camera: computeCamera(state, 'title') };
}
