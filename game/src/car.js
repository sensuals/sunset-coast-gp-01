// Arcade car physics with three classes. Velocity is split into
// forward and lateral parts in the car's own frame. Steering rotates
// the heading in proportion to speed, grip bleeds off lateral
// velocity (drift lowers grip so the car slides and charges boost),
// the slipstream raises the power ceiling behind a rival, and
// running wide onto grass or sand caps speed hard. Track edges push
// the car back with a scrape.

import { PHYSICS, HALF_WIDTH, KERB_WIDTH, BARRIER_DIST } from './config.js';
import { clamp } from './random.js';
import { nearestOnTrack } from './track.js';

export function createCar(id, name, paint, shape, isPlayer, pose, skill, classDef) {
  const cls = classDef || { id: 'gt', name: 'BAYU GT', topMul: 1, accelMul: 1, gripMul: 1 };
  return {
    id,
    name,
    paint,
    shape,
    carClass: cls,
    isPlayer,
    skill: skill || 1,
    aggression: 0.5,
    x: pose.x,
    y: pose.y,
    heading: pose.heading,
    vx: 0,
    vy: 0,
    steerVis: 0,
    braking: false,
    boost: 45,
    boostOn: false,
    drifting: false,
    driftTime: 0,
    draftCharge: 0,
    draftTarget: -1,
    chain: 0,
    chainTimer: 0,
    brakeArmed: -1,
    offTrack: false,
    scrape: 0,
    // race progress, maintained by race.js
    idx: pose.idx,
    sNorm: pose.sNorm,
    lateral: 0,
    prevSNorm: pose.sNorm,
    nextGate: 0,
    gatesThisLap: 0,
    lapsDone: 0,
    lapStarted: false,
    lapStartTime: 0,
    lapTimes: [],
    bestLap: Infinity,
    lastLap: Infinity,
    score: 0,
    position: id + 1,
    finished: false,
    finishTime: Infinity,
    wrongWay: 0,
    aiOffset: 0,
    aiPhase: 0,
  };
}

export function forwardSpeed(car) {
  return car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading);
}

export function speedKmh(car) {
  return Math.abs(forwardSpeed(car)) * 0.92;
}

// Six-speed gearbox read from road speed, for the HUD dial.
export function gearOf(car) {
  const kmh = speedKmh(car);
  if (kmh < 4) return 'N';
  const bounds = [62, 108, 152, 198, 248, 300];
  for (let g = 0; g < bounds.length; g++) if (kmh < bounds[g]) return `G${g + 1}`;
  return 'G6';
}

function onBridge(track, sNorm) {
  const range = track.circuit && track.circuit.bridge;
  return Boolean(range) && sNorm >= range[0] && sNorm <= range[1];
}

// Advance one car by dt under the given driver input. Returns event
// strings ('scrape', 'drift') the caller turns into sound and sparks.
export function stepCar(car, input, track, dt) {
  const events = [];
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  const rx = -fy;
  const ry = fx;
  let vf = car.vx * fx + car.vy * fy;
  let vr = car.vx * rx + car.vy * ry;

  const near = nearestOnTrack(track, car.x, car.y, car.idx);
  car.idx = near.idx;
  car.prevSNorm = car.sNorm;
  car.sNorm = near.sNorm;
  car.lateral = near.lateral;
  const absLat = Math.abs(near.lateral);
  car.offTrack = absLat > HALF_WIDTH + KERB_WIDTH;
  const onKerb = !car.offTrack && absLat > HALF_WIDTH;

  // Steering: full lock only bites as speed builds; reversing flips it.
  car.braking = (input.brake || 0) > 0 && vf > 8;
  const steer = clamp(input.steer || 0, -1, 1);
  car.steerVis += (steer - car.steerVis) * Math.min(1, dt * 14);
  const speedFactor = clamp(Math.abs(vf) / 55, 0, 1);
  const driftBoost = input.drift && Math.abs(vf) > 40 ? PHYSICS.driftSteerBoost : 1;
  car.heading += steer * PHYSICS.steerRate * driftBoost * speedFactor * Math.sign(vf || 1) * dt;
  car.drifting = Boolean(input.drift) && Math.abs(vf) > 55 && Math.abs(steer) > 0.25;
  if (car.drifting) {
    car.driftTime += dt;
    // A held drift charges boost faster the longer it is held.
    car.boost = clamp(car.boost + PHYSICS.driftBoostGain * (1 + Math.min(1.2, car.driftTime * 0.5)) * dt, 0, 100);
    events.push('drift');
  } else {
    car.driftTime = 0;
  }

  // Longitudinal forces with a soft power ceiling at top speed. The
  // ceiling moves with class, boost and slipstream.
  car.boostOn = Boolean(input.boost) && car.boost > 1 && vf > 12;
  if (car.boostOn) car.boost = clamp(car.boost - PHYSICS.boostDrain * dt, 0, 100);
  else car.boost = clamp(car.boost + PHYSICS.boostRefill * dt, 0, 100);
  const classTop = (car.boostOn ? PHYSICS.boostTopSpeed : PHYSICS.topSpeed) * car.carClass.topMul;
  const draftTop = classTop * (1 + PHYSICS.draftTopBonus * car.draftCharge);
  const top = car.offTrack
    ? PHYSICS.offTrackTopSpeed
    : draftTop * (car.isPlayer ? 1 : car.skill);
  if (input.throttle > 0) {
    const power = (car.boostOn ? PHYSICS.boostAccel : PHYSICS.engineAccel)
      * car.carClass.accelMul
      * (1 + PHYSICS.draftAccelBonus * car.draftCharge);
    const headroom = clamp(1 - vf / top, 0, 1);
    vf += input.throttle * power * (0.25 + 0.75 * headroom) * dt;
  }
  if (input.brake > 0) {
    if (vf > 6) vf -= input.brake * PHYSICS.brakeDecel * dt;
    else vf = Math.max(vf - input.brake * PHYSICS.reverseAccel * dt, -PHYSICS.maxReverse);
  }
  const drag = car.offTrack ? PHYSICS.offTrackDrag : PHYSICS.drag + (onKerb ? 0.22 : 0);
  vf *= Math.exp(-drag * dt);
  if (input.drift) vf *= Math.exp(-0.55 * dt);
  if (car.offTrack && vf > PHYSICS.offTrackTopSpeed) vf -= (vf - PHYSICS.offTrackTopSpeed) * Math.min(1, dt * 3.2);

  // Lateral grip: the heart of the drift model, scaled by class.
  const grip = car.drifting ? PHYSICS.driftGrip : car.offTrack ? PHYSICS.offTrackGrip : PHYSICS.grip * car.carClass.gripMul;
  vr *= Math.exp(-grip * dt);

  const nfx = Math.cos(car.heading);
  const nfy = Math.sin(car.heading);
  car.vx = nfx * vf + -nfy * vr;
  car.vy = nfy * vf + nfx * vr;
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Edge barrier: scrape along it, lose speed, never leave the island.
  const after = nearestOnTrack(track, car.x, car.y, car.idx);
  car.idx = after.idx;
  car.sNorm = after.sNorm;
  car.lateral = after.lateral;
  const limit = onBridge(track, after.sNorm) ? HALF_WIDTH + KERB_WIDTH + 4 : BARRIER_DIST;
  if (Math.abs(after.lateral) > limit) {
    const p = track.pts[after.idx];
    const sign = Math.sign(after.lateral);
    car.x = p.x + p.nx * sign * limit + p.tx * ((car.x - p.x) * p.tx + (car.y - p.y) * p.ty);
    car.y = p.y + p.ny * sign * limit + p.ty * ((car.x - p.x) * p.tx + (car.y - p.y) * p.ty);
    const outSpeed = car.vx * p.nx * sign + car.vy * p.ny * sign;
    if (outSpeed > 0) {
      car.vx -= p.nx * sign * outSpeed * 1.25;
      car.vy -= p.ny * sign * outSpeed * 1.25;
    }
    car.vx *= 0.72;
    car.vy *= 0.72;
    if (Math.abs(vf) > 30) events.push('scrape');
    car.scrape = 1;
    const fixed = nearestOnTrack(track, car.x, car.y, car.idx);
    car.idx = fixed.idx;
    car.sNorm = fixed.sNorm;
    car.lateral = fixed.lateral;
  }
  car.scrape = Math.max(0, car.scrape - dt * 4);
  return events;
}

// Pairwise car contact: separate overlapping cars, trade a slice of
// momentum, and report the bump so the race can spark and thud.
export function collideCars(cars) {
  const events = [];
  const minDist = PHYSICS.carRadius * 2;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minDist * minDist || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      const push = (minDist - d) / 2;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) {
        const impulse = -rel * 0.62;
        a.vx -= nx * impulse;
        a.vy -= ny * impulse;
        b.vx += nx * impulse;
        b.vy += ny * impulse;
        if (-rel > 26) events.push({ type: 'bump', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, a: a.id, b: b.id });
      }
    }
  }
  return events;
}
