// Driver brains. Rivals and the autopilot share one controller: pure
// pursuit of a point on the racing line ahead, a lateral correction
// that keeps the car on that line, braking for the sharpest curvature
// in the braking zone, slipstream runs that tuck in behind a rival
// then pull out to pass, drifted hairpins that charge boost, traffic
// dodges, a stuck-recovery reverse, and (for rivals) gentle
// rubber-banding so the field stays in one fight.

import { AI_TUNING, PHYSICS, HALF_WIDTH, DT } from './config.js';
import { clamp, wrapAngle } from './random.js';
import { pointAt, maxCurvatureAhead, racingLineOffset } from './track.js';
import { forwardSpeed } from './car.js';

export function cornerTargetSpeed(track, sNorm, speed, brakeRate, gripMul) {
  const zone = maxCurvatureAhead(track, sNorm, 70 + speed * 1.0);
  if (zone.curv < 0.0004) return PHYSICS.topSpeed;
  const apex = Math.sqrt((AI_TUNING.latAccel * (gripMul || 1)) / zone.curv);
  // Carry speed while the corner is still far away, braking at a rate
  // the car can actually achieve so the apex speed arrives on time.
  // Aggressive drivers brake later (higher rate, shorter zone).
  const approach = Math.sqrt(apex * apex + 2 * (brakeRate || 195) * Math.max(0, zone.dist - 24));
  return clamp(Math.min(approach, PHYSICS.topSpeed), AI_TUNING.minCornerSpeed, PHYSICS.topSpeed);
}

function trafficOffset(car, cars) {
  let offset = 0;
  let lift = 0;
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  for (const other of cars) {
    if (other === car) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const ahead = dx * fx + dy * fy;
    const side = dx * -fy + dy * fx;
    if (ahead > 4 && ahead < 54 && Math.abs(side) < 17) {
      offset += (side >= 0 ? -1 : 1) * 21;
      if (ahead < 30) lift = Math.max(lift, 0.4);
    }
  }
  return { offset: clamp(offset, -27, 27), lift };
}

// Slipstream plan: while the draft is still building, hold station
// behind the rival ahead; once charged, pull out and spend boost.
function draftPlan(car, cars) {
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  let leader = null;
  let bestAhead = Infinity;
  for (const other of cars) {
    if (other === car) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const ahead = dx * fx + dy * fy;
    const side = dx * -fy + dy * fx;
    if (ahead > 16 && ahead < 85 && Math.abs(side) < 15 && ahead < bestAhead) {
      leader = other;
      bestAhead = ahead;
      leader.draftSide = side;
    }
  }
  if (!leader) return { offset: 0, boost: false, tuck: false };
  const charged = car.draftCharge > 0.65;
  if (!charged) {
    // Tuck in: aim at the leader's wake, not past it.
    return { offset: clamp(-leader.draftSide * 0.7, -14, 14), boost: false, tuck: true };
  }
  // Charged: pull out to the emptier side and go.
  const side = leader.draftSide >= 0 ? -1 : 1;
  return { offset: side * 26, boost: car.boost > 18, tuck: false };
}

// Build the input for one AI-driven car. gapToPlayer is the signed
// progress gap in world units (positive when this car trails the
// player); it feeds the rubber band for rivals only.
export function aiInput(car, track, cars, gapToPlayer, isAutopilot) {
  const speed = forwardSpeed(car);

  // Stuck recovery: pinned against a barrier at walking pace, reverse
  // out with opposite lock, then drive on.
  if (car.aiReverse > 0) {
    car.aiReverse -= DT;
    return { throttle: 0, brake: 1, steer: car.aiReverseSteer || 0, drift: false, boost: false };
  }
  if (Math.abs(speed) < 22 && car.lapStarted) car.aiStuck = (car.aiStuck || 0) + DT;
  else car.aiStuck = 0;
  if (car.aiStuck > 0.9) {
    car.aiStuck = 0;
    car.aiReverse = 0.75;
    const anchor0 = pointAt(track, car.sNorm + 40 / track.length);
    const want = Math.atan2(anchor0.y - car.y, anchor0.x - car.x);
    car.aiReverseSteer = wrapAngle(want - car.heading) > 0 ? -1 : 1;
    return { throttle: 0, brake: 1, steer: car.aiReverseSteer, drift: false, boost: false };
  }

  // Progress watchdog: orbiting an apex without gaining spline
  // progress triggers a rejoin manoeuvre aimed at the line just ahead.
  if (car.aiProgS == null) { car.aiProgS = car.sNorm; car.aiProgT = 0; }
  let gained = car.sNorm - car.aiProgS;
  if (gained > 0.5) gained -= 1;
  if (gained < -0.5) gained += 1;
  if (gained > 0.003) { car.aiProgS = car.sNorm; car.aiProgT = 0; }
  else car.aiProgT += DT;
  if (car.aiProgT > 1.6 && Math.abs(speed) > 30 && car.lapStarted) {
    car.aiProgT = 0;
    car.aiProgS = car.sNorm;
    car.aiRecover = 1.8;
  }
  if (car.aiRecover > 0) {
    car.aiRecover -= DT;
    const line = racingLineOffset(track, car.sNorm, HALF_WIDTH);
    const rp = pointAt(track, car.sNorm + 70 / track.length);
    const want = Math.atan2(rp.y + rp.ny * line - car.y, rp.x + rp.nx * line - car.x);
    const rdiff = wrapAngle(want - car.heading);
    return {
      throttle: speed < 80 ? 0.8 : 0,
      brake: speed > 100 ? 0.7 : 0,
      steer: clamp(rdiff * 3, -1, 1),
      drift: false,
      boost: false,
    };
  }

  const lookahead = clamp(AI_TUNING.lookaheadBase + Math.abs(speed) * AI_TUNING.lookaheadSpeed, 92, 175);
  const lineAhead = racingLineOffset(track, car.sNorm + (lookahead * 0.55) / track.length, HALF_WIDTH);
  const traffic = trafficOffset(car, cars);
  const draft = draftPlan(car, cars);
  const wobble = Math.sin(car.aiPhase) * 4;
  const dodge = draft.tuck ? traffic.offset * 0.25 : traffic.offset;
  const targetLat = clamp(lineAhead + car.aiOffset + dodge + draft.offset + wobble, -HALF_WIDTH * 0.8, HALF_WIDTH * 0.8);
  const anchor = pointAt(track, car.sNorm + lookahead / track.length);
  const tx = anchor.x + anchor.nx * targetLat;
  const ty = anchor.y + anchor.ny * targetLat;
  const desired = Math.atan2(ty - car.y, tx - car.x);
  const diff = wrapAngle(desired - car.heading);
  const lineNow = racingLineOffset(track, car.sNorm, HALF_WIDTH);
  const latFix = clamp((lineNow + car.aiOffset - car.lateral) * 0.011, -0.38, 0.38);
  const steer = clamp(diff * 2.5 + latFix, -1, 1);

  const aggression = isAutopilot ? 0.95 : (car.aggression || 0.5);
  let target = cornerTargetSpeed(track, car.sNorm, speed, 175 + aggression * 55, car.carClass.gripMul);
  const skillCap = isAutopilot ? 1 : car.skill;
  target = Math.min(target, PHYSICS.topSpeed * car.carClass.topMul * skillCap);
  target *= isAutopilot ? 1.035 : 0.88 + car.skill * 0.13;
  if (!isAutopilot) {
    const band = clamp(1 + gapToPlayer * AI_TUNING.rubberBand, AI_TUNING.rubberMin, AI_TUNING.rubberMax);
    target *= band;
  }
  if (Math.abs(diff) > 0.55) target = Math.min(target, 105);
  if (Math.abs(diff) > 1.0) target = Math.min(target, 72);
  if (car.offTrack) target = Math.min(target, 150);

  let throttle = 0;
  let brake = 0;
  if (speed < target - 4) throttle = 1;
  else if (speed > target + AI_TUNING.brakeMargin) brake = clamp((speed - target) / 55, 0.4, 1);
  else throttle = 0.45;
  throttle *= 1 - traffic.lift * (draft.tuck ? 0.35 : 1) * (1.15 - aggression * 0.5);
  if (Math.abs(diff) > 1.0) throttle *= 0.3;

  // Boost on straights and on charged slipstream passes. Drift the
  // tight corners on purpose: it rotates the car, charges boost and
  // lays the smoke the crowd came for.
  const straight = Math.abs(anchor.curv) < 0.0022 && Math.abs(diff) < 0.12;
  const zone = maxCurvatureAhead(track, car.sNorm, 140);
  const apexSpeed = zone.curv > 0.0004 ? Math.sqrt((AI_TUNING.latAccel * car.carClass.gripMul) / zone.curv) : 999;
  const hairpinDrift = apexSpeed < 155 && zone.dist < 125 && speed > 70 && speed < 215 && Math.abs(diff) > 0.12;
  const rescueDrift = Math.abs(diff) > 0.62 && Math.abs(diff) < 1.05 && speed > 90 && speed < 210;
  const drift = hairpinDrift || rescueDrift;
  // A drift needs real steering lock to bite; commit to the slide.
  const finalSteer = drift ? Math.sign(diff || steer || 1) * Math.max(Math.abs(steer), 0.58) : steer;
  const boost = (straight && speed > 150 && car.boost > (isAutopilot ? 26 : 38)) || draft.boost;
  return { throttle, brake, steer: clamp(finalSteer, -1, 1), drift, boost };
}
