// Deterministic screenshot staging. Each ?shot= scene drives the
// real simulation with the autopilot for a fixed number of steps
// until a photogenic, honest race moment, then freezes: a
// slipstream run at sunset in the chase camera, a drifted night
// hairpin past the brake boards, a draft pass on the bridge, and
// the Bayu Cup podium after three simulated cup rounds. Same seed,
// same frame.

import { DT, VIEW } from './config.js';
import { paramFromSearch } from './random.js';
import { pointAt, nextCornerAhead } from './track.js';
import { createRace, stepRace } from './race.js';
import { computeCamera } from './render.js';
import { forwardSpeed } from './car.js';

export const SHOT_SCENES = ['cover', 'hairpin', 'bridge', 'finish'];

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

function runRaceToPodium(state, fxStep) {
  runUntil(state, fxStep, (s) => s.phase === 'podium', 60 * 420);
}

export function installShots(state, search, fxStep) {
  const name = paramFromSearch(search, 'shot');
  if (!name || !SHOT_SCENES.includes(name)) return null;
  state.autopilot = true;
  if (name === 'cover') {
    // Sunset circuit, chase camera: lap 2, riding a slipstream.
    runUntil(state, fxStep, (s) => {
      const p = s.player;
      return s.phase === 'racing' && p.lapsDone === 1 && p.draftCharge > 0.62
        && Math.abs(forwardSpeed(p)) > 185 && p.position <= 4 && carsNear(s, 220) >= 1;
    }, 60 * 300);
    return { name, mode: 'racing', camMode: 'chase', camera: null };
  }
  if (name === 'hairpin') {
    // Night circuit: the pack drifting into a heavy corner, brake
    // boards and lamps in frame.
    let hitCorner = null;
    runUntil(state, fxStep, (s) => {
      const p = s.player;
      const ahead = nextCornerAhead(s.track, p.sNorm);
      const v = Math.abs(forwardSpeed(p));
      const hit = s.phase === 'racing' && ahead && ahead.corner.heavy && ahead.dist < 95
        && p.drifting && v > 70 && v < 230 && carsNear(s, 380) >= 2;
      if (hit) hitCorner = ahead.corner;
      return hit;
    }, 60 * 300);
    const cam = computeCamera(state, 'racing');
    const apex = pointAt(state.track, hitCorner ? hitCorner.sNorm : state.player.sNorm);
    return {
      name,
      mode: 'racing',
      camMode: 'top',
      camera: { x: cam.x * 0.55 + apex.x * 0.45, y: cam.y * 0.55 + apex.y * 0.45, zoom: cam.zoom * 1.08 },
    };
  }
  if (name === 'bridge') {
    // Day circuit: lap 2 draft pass on the bridge.
    runUntil(state, fxStep, (s) => {
      const p = s.player;
      return s.phase === 'racing' && p.lapsDone === 1 && p.sNorm > 0.185
        && p.sNorm < 0.238 && Math.abs(forwardSpeed(p)) > 215 && p.draftCharge > 0.35 && p.position <= 4;
    }, 60 * 300);
    const cam = computeCamera(state, 'racing');
    return { name, mode: 'racing', camMode: 'top', camera: { x: cam.x, y: cam.y, zoom: cam.zoom * 1.02 } };
  }
  // finish: simulate the full Bayu Cup (three circuits) with the
  // autopilot, banking real cup points, then freeze the podium.
  const seed = state.seed;
  const paint = state.playerPaintIndex;
  const cls = state.playerClassIndex;
  let cupPoints = {};
  for (let circuit = 0; circuit < 3; circuit++) {
    const cupRace = createRace((seed + circuit * 7919) >>> 0, paint, circuit, cls, cupPoints);
    cupRace.autopilot = true;
    runRaceToPodium(cupRace, circuit === 2 ? fxStep : null);
    cupPoints = cupRace.cupPoints;
    if (circuit === 2) {
      return { name, mode: 'podium', camMode: 'top', camera: computeCamera(cupRace, 'title'), state: cupRace };
    }
  }
  return { name, mode: 'podium', camMode: 'top', camera: computeCamera(state, 'title') };
}

export function shotCircuitIndex(search) {
  const name = paramFromSearch(search, 'shot');
  if (name === 'cover') return 1;
  if (name === 'hairpin') return 2;
  return 0;
}

export { VIEW };
