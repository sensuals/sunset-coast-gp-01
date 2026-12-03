// Race direction: grid, countdown lights, sector gates that stop
// shortcutting, lap timing, live standings from gated progress, the
// finish sequence and the podium order. Pure simulation: no DOM, no
// wall clock, fixed-step only, so Node tests replay whole races.

import { DT, LAPS, GATE_COUNT, HALF_WIDTH, PLAYER_PAINTS, RIVALS } from './config.js';
import { mulberry32, clamp, wrap01 } from './random.js';
import { buildTrack, gridPose } from './track.js';
import { createCar, stepCar, collideCars } from './car.js';
import { aiInput } from './ai.js';

const COUNTDOWN_TIME = 3.4;
const PLAYER_SLOT = 2;

export function createRace(seed, playerPaintIndex) {
  const track = buildTrack();
  const rng = mulberry32(seed);
  const paintIdx = clamp(playerPaintIndex || 0, 0, PLAYER_PAINTS.length - 1);
  const cars = [];
  const player = createCar(0, 'YOU', PLAYER_PAINTS[paintIdx], 'gt', true, gridPose(track, PLAYER_SLOT), 1);
  cars.push(player);
  let slot = 0;
  RIVALS.forEach((rival, i) => {
    if (slot === PLAYER_SLOT) slot++;
    const car = createCar(i + 1, rival.name, rival.paint, rival.shape, false, gridPose(track, slot), rival.skill);
    car.aggression = rival.aggression;
    car.aiOffset = (rng() * 2 - 1) * 10;
    car.aiPhase = rng() * Math.PI * 2;
    cars.push(car);
    slot++;
  });
  // Seed each car's gated score from its grid slot so the standings
  // already read pole-to-tail before the lights go out.
  for (const car of cars) {
    car.score = clamp(wrap01(car.sNorm - (GATE_COUNT - 1) / GATE_COUNT) * GATE_COUNT, 0, 1);
  }
  const state = {
    seed,
    track,
    cars,
    player,
    phase: 'countdown',
    countdown: COUNTDOWN_TIME,
    time: 0,
    step: 0,
    events: [],
    message: '',
    messageUntil: 0,
    results: null,
    autopilot: false,
    playerPaintIndex: paintIdx,
    fxRng: mulberry32((seed ^ 0x9e3779b9) >>> 0),
  };
  updateStandings(state);
  return state;
}

function crossedGate(prev, now, gate) {
  const at = gate / GATE_COUNT;
  if (gate === 0) return prev > 0.85 && now < 0.15;
  return prev < at && now >= at && now - prev < 0.25;
}

// Gates must be taken in order, inside the track corridor, with
// continuous motion: jumping the infield cannot bank a sector.
function updateProgress(state, car) {
  const delta = wrap01(car.sNorm - car.prevSNorm + 0.5) - 0.5;
  if (delta < -0.00025 && state.phase === 'racing') car.wrongWay = Math.min(90, car.wrongWay + 1);
  else car.wrongWay = Math.max(0, car.wrongWay - 2);
  const inCorridor = Math.abs(car.lateral) <= HALF_WIDTH * 2.6;
  if (inCorridor && Math.abs(delta) < 0.06 && crossedGate(car.prevSNorm, car.sNorm, car.nextGate)) {
    const gate = car.nextGate;
    car.nextGate = (car.nextGate + 1) % GATE_COUNT;
    if (gate === 0) {
      if (!car.lapStarted) {
        car.lapStarted = true;
        car.lapStartTime = state.time;
        car.gatesThisLap = 1;
      } else if (car.gatesThisLap >= GATE_COUNT) {
        const lapTime = state.time - car.lapStartTime;
        car.lapTimes.push(lapTime);
        car.lastLap = lapTime;
        if (lapTime < car.bestLap) car.bestLap = lapTime;
        car.lapsDone++;
        car.lapStartTime = state.time;
        car.gatesThisLap = 1;
        if (car.isPlayer && state.phase === 'racing') {
          if (car.lapsDone === LAPS - 1) announce(state, 'FINAL LAP');
          else if (car.lapsDone < LAPS) announce(state, `LAP ${car.lapsDone + 1}`);
        }
        if (car.lapsDone >= LAPS && !car.finished) {
          car.finished = true;
          car.finishTime = state.time;
          if (car.isPlayer) state.events.push('player-finish');
        }
      } else {
        car.gatesThisLap = 1;
      }
    } else {
      car.gatesThisLap++;
    }
  }
  const lastGateS = ((car.nextGate + GATE_COUNT - 1) % GATE_COUNT) / GATE_COUNT;
  const frac = clamp(wrap01(car.sNorm - lastGateS) * GATE_COUNT, 0, 1);
  car.score = car.lapsDone * GATE_COUNT + car.gatesThisLap + frac;
}

function announce(state, text) {
  state.message = text;
  state.messageUntil = state.time + 2.2;
}

export function standings(state) {
  return [...state.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.score - a.score;
  });
}

function updateStandings(state) {
  standings(state).forEach((car, i) => { car.position = i + 1; });
}

export function gapTo(state, car, other) {
  // Signed gap in seconds, estimated from gated progress at current pace.
  const meters = (other.score - car.score) / GATE_COUNT * state.track.length;
  const pace = 190;
  return meters / pace;
}

function buildResults(state) {
  const order = standings(state);
  return order.map((car, i) => ({
    position: i + 1,
    id: car.id,
    name: car.name,
    isPlayer: car.isPlayer,
    paint: car.paint,
    finishTime: car.finished ? car.finishTime : Infinity,
    bestLap: car.bestLap,
    gap: car.finished ? car.finishTime - order[0].finishTime : Infinity,
  }));
}

function finishRace(state) {
  // Let the field run home under autopilot so the podium carries real
  // times for all six cars, then freeze the order.
  let guard = 0;
  while (state.cars.some((c) => !c.finished) && guard < 9000) {
    stepSimulation(state, null, true);
    guard++;
  }
  state.results = buildResults(state);
  state.phase = 'podium';
  state.events.push('podium');
}

function stepSimulation(state, playerInput, forceAutopilot) {
  const playerScore = state.player.score;
  for (const car of state.cars) {
    let input;
    if (car.isPlayer && !state.autopilot && !forceAutopilot) {
      input = playerInput || { throttle: 0, brake: 0, steer: 0, drift: false, nitro: false };
    } else {
      const gap = (playerScore - car.score) / GATE_COUNT * state.track.length;
      input = aiInput(car, state.track, state.cars, gap, car.isPlayer);
    }
    const evs = stepCar(car, input, state.track, DT);
    for (const ev of evs) state.events.push({ type: ev, id: car.id, x: car.x, y: car.y });
    car.aiPhase += DT * 0.35;
  }
  for (const ev of collideCars(state.cars)) state.events.push(ev);
  for (const car of state.cars) updateProgress(state, car);
  updateStandings(state);
  state.time += DT;
  state.step++;
}

// One fixed step of the whole race. playerInput is the human driver's
// input for this step (ignored while autopilot drives).
export function stepRace(state, playerInput) {
  state.events = [];
  if (state.phase === 'countdown') {
    const before = Math.ceil(state.countdown);
    state.countdown -= DT;
    const after = Math.ceil(state.countdown);
    if (after < before && after >= 1) state.events.push('beep');
    if (state.countdown <= 0) {
      state.phase = 'racing';
      state.time = 0;
      state.events.push('go');
      announce(state, 'GO!');
    }
    return;
  }
  if (state.phase !== 'racing') return;
  stepSimulation(state, playerInput, false);
  if (state.player.finished) {
    announce(state, 'FINISH!');
    finishRace(state);
  }
}

export function playerLapDisplay(state) {
  return clamp(state.player.lapsDone + 1, 1, LAPS);
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.--';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

export function formatLap(seconds) {
  if (!Number.isFinite(seconds)) return '--.--';
  return seconds.toFixed(2);
}

// Compact fingerprint of the simulation state for determinism tests.
export function stateHash(state) {
  const parts = [state.step, state.phase];
  for (const car of state.cars) {
    parts.push(
      car.x.toFixed(3), car.y.toFixed(3), car.heading.toFixed(4),
      car.vx.toFixed(3), car.vy.toFixed(3), car.score.toFixed(4),
      car.lapsDone, car.finished ? car.finishTime.toFixed(3) : '-',
    );
  }
  return parts.join('|');
}
