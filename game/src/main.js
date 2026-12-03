// Boot and game loop: canvas setup, fixed-step simulation at 60 Hz
// decoupled from frame rate, screen flow (title with circuit, class
// and paint choice; race with top-down or chase camera; podium with
// cup points; pause), audio wiring, screenshot staging, and the
// window.SunsetGP test API.

import { VIEW, DT, PLAYER_PAINTS, CAR_CLASSES, CIRCUITS } from './config.js';
import { seedFromSearch, clamp, paramFromSearch } from './random.js';
import { createRace, stepRace, stateHash } from './race.js';
import { createInput, insideButton } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, computeCamera } from './render.js';
import { drawChaseCam } from './chase.js';
import { drawHud, drawTitle, drawPause, drawPodium, START_BUTTON, AGAIN_BUTTON, NEXT_BUTTON, SWATCHES, CIRCUIT_CARDS, CLASS_CARDS } from './hud.js';
import { installShots, shotCircuitIndex } from './shots.js';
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

const search = window.location.search;
const baseSeed = seedFromSearch(search);
const input = createInput(canvas, VIEW);
const audio = createAudio();
const selection = {
  paintIndex: 0,
  circuitIndex: shotCircuitIndex(search),
  classIndex: clamp(Number(paramFromSearch(search, 'class') || 0), 0, CAR_CLASSES.length - 1),
};
let raceNumber = 0;
let cupPoints = {};
let camMode = paramFromSearch(search, 'cam') === 'chase' ? 'chase' : 'top';
let state = createRace(baseSeed, selection.paintIndex, selection.circuitIndex, selection.classIndex, cupPoints);
let renderer = createRenderer(state.track, baseSeed);
let mode = 'title';
let paused = false;

const shot = installShots(state, search, (s, dt) => renderer.stepFx(s, dt));
if (shot) {
  if (shot.state) {
    state = shot.state;
    renderer = createRenderer(state.track, baseSeed);
    // Replay the final race's effects are already staged; redraw
    // skid marks by stepping effects once over the frozen field.
    renderer.stepFx(state, DT);
  }
  camMode = shot.camMode || camMode;
  mode = shot.mode === 'podium' ? 'podium' : 'race';
}

window.addEventListener('keydown', () => audio.unlock(), { once: true });
canvas.addEventListener('mousedown', () => audio.unlock(), { once: true });

function startRace(nextCircuit) {
  raceNumber++;
  if (nextCircuit) {
    selection.circuitIndex = (selection.circuitIndex + 1) % CIRCUITS.length;
    if (selection.circuitIndex === 0) cupPoints = {};
  }
  state = createRace((baseSeed + (raceNumber - 1) * 7919) >>> 0, selection.paintIndex, selection.circuitIndex, selection.classIndex, cupPoints);
  renderer = createRenderer(state.track, baseSeed);
  mode = 'race';
  paused = false;
  audio.unlock();
}

function refreshTitleState() {
  state = createRace(baseSeed, selection.paintIndex, selection.circuitIndex, selection.classIndex, cupPoints);
  renderer = createRenderer(state.track, baseSeed);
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
  if (input.consumePress('c') && mode === 'race') camMode = camMode === 'top' ? 'chase' : 'top';
  const click = input.consumeClick();
  if (mode === 'title') {
    let changed = false;
    if (input.consumeAnyPress(['arrowleft', 'a'])) { selection.paintIndex = (selection.paintIndex + PLAYER_PAINTS.length - 1) % PLAYER_PAINTS.length; changed = true; }
    if (input.consumeAnyPress(['arrowright', 'd'])) { selection.paintIndex = (selection.paintIndex + 1) % PLAYER_PAINTS.length; changed = true; }
    if (input.consumePress('arrowup')) { selection.classIndex = (selection.classIndex + CAR_CLASSES.length - 1) % CAR_CLASSES.length; changed = true; }
    if (input.consumePress('arrowdown')) { selection.classIndex = (selection.classIndex + 1) % CAR_CLASSES.length; changed = true; }
    for (let i = 0; i < CIRCUITS.length; i++) {
      if (input.consumePress(String(i + 1))) { selection.circuitIndex = i; changed = true; }
    }
    if (click) {
      const sw = SWATCHES.findIndex((s) => insideButton(click, s));
      const cc = CIRCUIT_CARDS.findIndex((s) => insideButton(click, s));
      const cl = CLASS_CARDS.findIndex((s) => insideButton(click, s));
      if (sw >= 0) { selection.paintIndex = sw; changed = true; }
      else if (cc >= 0) { selection.circuitIndex = cc; changed = true; }
      else if (cl >= 0) { selection.classIndex = cl; changed = true; }
      else if (insideButton(click, START_BUTTON)) startRace(false);
    }
    if (changed && mode === 'title') refreshTitleState();
    if (input.consumeAnyPress(['enter', ' '])) startRace(false);
  } else if (mode === 'race') {
    if (input.consumeAnyPress(['p', 'escape'])) paused = !paused;
    if (input.consumePress('r')) startRace(false);
  } else if (mode === 'podium') {
    cupPoints = state.cupPoints;
    if (input.consumeAnyPress(['enter', ' '])) startRace(true);
    else if (input.consumePress('r')) startRace(false);
    if (click && insideButton(click, AGAIN_BUTTON)) startRace(false);
    else if (click && insideButton(click, NEXT_BUTTON)) startRace(true);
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

function drawWorld() {
  if (camMode === 'chase' && mode === 'race') {
    drawChaseCam(ctx, state);
  } else if (shot && shot.camera) {
    renderer.draw(ctx, state, shot.camera);
  } else {
    renderer.draw(ctx, state, computeCamera(state, mode === 'race' ? 'racing' : 'title'));
  }
}

function draw() {
  if (shot) {
    drawWorld();
    if (mode === 'podium') drawPodium(ctx, state, input.mouse);
    else drawHud(ctx, state);
    return;
  }
  if (mode === 'title') {
    renderer.draw(ctx, state, computeCamera(state, 'title'));
    drawTitle(ctx, state, selection, input.mouse);
  } else if (mode === 'race') {
    drawWorld();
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
      audio.setEngine(ratio, input.driveInput().throttle, state.player.boostOn);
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
  get camMode() { return camMode; },
  start() { startRace(false); },
  setPaint(index) { selection.paintIndex = clamp(index | 0, 0, PLAYER_PAINTS.length - 1); },
  setCircuit(index) { selection.circuitIndex = clamp(index | 0, 0, CIRCUITS.length - 1); refreshTitleState(); },
  setClass(index) { selection.classIndex = clamp(index | 0, 0, CAR_CLASSES.length - 1); },
  setCamera(next) { camMode = next === 'chase' ? 'chase' : 'top'; },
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
