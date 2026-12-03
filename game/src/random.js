// Seeded randomness. The simulation never touches an unseeded random
// source: every stochastic choice (grid jitter, decoration, particle
// spread) draws from a mulberry32 stream created from the race seed, so
// a seed replays byte for byte in tests and screenshot staging.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedFromSearch(search) {
  const match = /[?&]seed=(-?\d+)/.exec(search || '');
  if (!match) return 1;
  const value = Number.parseInt(match[1], 10);
  return Number.isFinite(value) ? value >>> 0 : 1;
}

export function paramFromSearch(search, name) {
  const match = new RegExp(`[?&]${name}=([A-Za-z0-9_-]+)`).exec(search || '');
  return match ? match[1] : null;
}

export function clamp(value, lo, hi) {
  return value < lo ? lo : value > hi ? hi : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function wrapAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function wrap01(value) {
  const v = value % 1;
  return v < 0 ? v + 1 : v;
}
