// Boot and game loop: canvas setup, fixed-step simulation at 60 Hz
// decoupled from frame rate, screen flow (title, race, podium, pause),
// audio wiring, screenshot staging, and the window.SunsetGP test API.

import { VIEW, DT, PLAYER_PAINTS } from './config.js';
import { seedFromSearch, clamp } from './random.js';
import { createRace, stepRace, stateHash } from './race.js';
import { createInput, insideButton } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, computeCamera } from './render.js';
import { drawHud, drawTitle, drawPause, drawPodium, START_BUTTON, AGAIN_BUTTON, SWATCHES } from './hud.js';
import { installShots } from './shots.js';
import { forwardSpeed } from './car.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW.w;
canvas.height = VIEW.h;

function fitCanvas() {
  const scale = Math.min(window.innerWidth / VIEW.w, window.innerHeight / VIEW.h);
  canvas.style.width = `${Math.floor(VIEW.w * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW.h * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

const baseSeed = seedFromSearch(window.location.search);
const input = createInput(canvas, VIEW);
const audio = createAudio();
let raceNumber = 0;
let paintIndex = 0;
let state = createRace(baseSeed, paintIndex);
const renderer = createRenderer(state.track, baseSeed);
let mode = 'title';
let paused = false;

const shot = installShots(state, window.location.search, (s, dt) => renderer.stepFx(s, dt));
if (shot) mode = shot.mode === 'podium' ? 'podium' : 'race';

window.addEventListener('keydown', () => audio.unlock(), { once: true });
canvas.addEventListener('mousedown', () => audio.unlock(), { once: true });

function startRace() {
  raceNumber++;
  state = createRace((baseSeed + (raceNumber - 1) * 7919) >>> 0, paintIndex);
  mode = 'race';
  paused = false;
  audio.unlock();
}

function drainAudio() {
  for (const ev of state.events) {
    if (ev === 'beep') audio.beep();
    else if (ev === 'go') audio.go();
    else if (ev === 'podium') { audio.fanfare(); audio.stopEngine(); }
    else if (typeof ev === 'object') {
      if (ev.type === 'bump' && (ev.a === 0 || ev.b === 0)) audio.bump();
      else if (ev.type === 'scrape' && ev.id === 0) audio.scrape();
      else if (ev.type === 'drift' && ev.id === 0 && state.step % 18 === 0) audio.drift();
    }
  }
  if (state.player.lapTimes.length && state.events.some((e) => e === 'player-finish')) audio.lap();
}

function handleUi() {
  if (input.consumePress('m')) audio.toggleMute();
  const click = input.consumeClick();
  if (mode === 'title') {
    if (input.consumeAnyPress(['arrowleft', 'a'])) paintIndex = (paintIndex + PLAYER_PAINTS.length - 1) % PLAYER_PAINTS.length;
    if (input.consumeAnyPress(['arrowright', 'd'])) paintIndex = (paintIndex + 1) % PLAYER_PAINTS.length;
    if (click) {
      const sw = SWATCHES.findIndex((s) => insideButton(click, s));
      if (sw >= 0) paintIndex = sw;
      else if (insideButton(click, START_BUTTON)) startRace();
    }
    if (input.consumeAnyPress(['enter', ' '])) startRace();
  } else if (mode === 'race') {
    if (input.consumeAnyPress(['p', 'escape'])) paused = !paused;
    if (input.consumePress('r')) startRace();
  } else if (mode === 'podium') {
    if (input.consumeAnyPress(['enter', 'r', ' '])) startRace();
    if (click && insideButton(click, AGAIN_BUTTON)) startRace();
  }
}

function stepSimulation(steps) {
  for (let i = 0; i < steps; i++) {
    stepRace(state, input.driveInput());
    renderer.stepFx(state, DT);
    drainAudio();
    if (state.phase === 'podium' && mode === 'race') mode = 'podium';
  }
}

function draw() {
  if (shot) {
    renderer.draw(ctx, state, shot.camera);
    if (mode === 'podium') drawPodium(ctx, state, input.mouse);
    else drawHud(ctx, state);
    return;
  }
  if (mode === 'title') {
    renderer.draw(ctx, state, computeCamera(state, 'title'));
    drawTitle(ctx, state, paintIndex, input.mouse);
  } else if (mode === 'race') {
    renderer.draw(ctx, state, computeCamera(state, 'racing'));
    drawHud(ctx, state);
    if (paused) drawPause(ctx);
  } else {
    renderer.draw(ctx, state, computeCamera(state, 'title'));
    drawPodium(ctx, state, input.mouse);
  }
}

let lastStamp = null;
let accumulator = 0;
function frame(stamp) {
  requestAnimationFrame(frame);
  if (lastStamp == null) lastStamp = stamp;
  const elapsed = Math.min(0.25, (stamp - lastStamp) / 1000);
  lastStamp = stamp;
  if (!shot) {
    handleUi();
    if (mode === 'race' && !paused) {
      accumulator += elapsed;
      const steps = Math.min(12, Math.floor(accumulator / DT));
      if (steps > 0) {
        accumulator -= steps * DT;
        stepSimulation(steps);
      }
      const ratio = clamp(Math.abs(forwardSpeed(state.player)) / 340, 0, 1);
      audio.setEngine(ratio, input.driveInput().throttle, state.player.nitroOn);
    } else if (mode !== 'race') {
      audio.stopEngine();
    }
  }
  draw();
}
requestAnimationFrame(frame);

// Test and tooling API: drive the simulation headlessly from the page.
window.SunsetGP = {
  get state() { return state; },
  get mode() { return mode; },
  get paused() { return paused; },
  start() { startRace(); },
  setPaint(index) { paintIndex = clamp(index | 0, 0, PLAYER_PAINTS.length - 1); },
  setAutopilot(value) { state.autopilot = Boolean(value); },
  step(count, drive) {
    const n = Math.max(0, count | 0);
    for (let i = 0; i < n; i++) {
      stepRace(state, drive || input.driveInput());
      renderer.stepFx(state, DT);
      if (state.phase === 'podium' && mode === 'race') mode = 'podium';
    }
    draw();
    return stateHash(state);
  },
  hash() { return stateHash(state); },
};
