// Karang Bayu GP Championship - shared constants: view size, three
// circuits with their own palettes and named corners, three car
// classes with distinct silhouettes and stats, the eight-racer roster,
// physics tuning and cup rules. Every other module reads its numbers
// from here so the whole game tunes from one place.

export const VIEW = { w: 1280, h: 480 };
export const DT = 1 / 60;
export const LAPS = 3;
export const GATE_COUNT = 8;
export const FIELD_SIZE = 8;
export const CUP_POINTS = [10, 8, 6, 5, 4, 3, 2, 1];

// Three original circuits. Control points are closed Catmull-Rom
// loops in world units (x east, y south); index 0 sits on the start
// line. Each circuit carries the palette its renderer paints with,
// the corners its brake boards and signs name, and the features
// (bridge, lighthouse, lamps) its scenery draws.
export const CIRCUITS = [
  {
    id: 'karang-bayu',
    name: 'KARANG BAYU',
    tagline: 'Coastal day circuit · bridge + hairpin',
    points: [
      [150, 640], [540, 630], [830, 580], [1050, 430], [1170, 210],
      [1090, -30], [900, -190], [650, -240], [430, -150], [220, -270],
      [-10, -235], [-200, -95], [-264, -28], [-205, 95], [-95, 298],
      [-255, 478], [-185, 660],
    ],
    bridge: [0.155, 0.245],
    lighthouseAt: 0.31,
    boats: [0.19, 0.47, 0.83],
    cornerNames: [
      { at: 0.2, name: 'JEMBATAN' },
      { at: 0.42, name: 'S-CURVE' },
      { at: 0.69, name: 'HAIRPIN' },
      { at: 0.88, name: 'FINAL SWEEPER' },
    ],
    palette: {
      sea: ['#1d7fa8', '#166b96', '#0f557d'],
      sand: '#e8cf96', sandDark: '#dfc07e',
      grass: '#57a75a', grassDark: '#4f9e54',
      asphalt: '#3c4148', asphaltLight: '#43484f',
      kerbA: '#d93a2e', kerbB: '#f4f1ea',
      sky: ['#7ec8e8', '#cfeef7'], sun: '#fff3b0', sunY: 0.2,
      night: false, sunset: false,
    },
  },
  {
    id: 'teluk-senja',
    name: 'TELUK SENJA',
    tagline: 'Sunset bay · fast esses + late hairpin',
    points: [
      [0, 520], [420, 540], [760, 470], [980, 300], [1020, 40],
      [860, -170], [560, -230], [300, -130], [60, -240], [-170, -170],
      [-330, -330], [-520, -190], [-470, 90], [-560, 330], [-330, 500],
      [-140, 560],
    ],
    bridge: null,
    lighthouseAt: 0.58,
    boats: [0.12, 0.66],
    cornerNames: [
      { at: 0.3, name: 'SENJA ESSES' },
      { at: 0.55, name: 'TELUK BEND' },
      { at: 0.74, name: 'LANTERN HAIRPIN' },
      { at: 0.92, name: 'SUNSET SWEEP' },
    ],
    palette: {
      sea: ['#2a6f8e', '#1d5a7d', '#173f63'],
      sand: '#e8b07e', sandDark: '#d99a63',
      grass: '#6f9e4f', grassDark: '#5d8a42',
      asphalt: '#403a42', asphaltLight: '#4a424e',
      kerbA: '#e8563a', kerbB: '#f7e8d8',
      sky: ['#3b2a6e', '#c94f6d', '#ff9a3d'], sun: '#ffd76e', sunY: 0.62,
      night: false, sunset: true,
    },
  },
  {
    id: 'bukit-kapur',
    name: 'BUKIT KAPUR',
    tagline: 'Limestone night · lamps + tight hairpins',
    points: [
      [0, 430], [360, 470], [620, 360], [680, 120], [520, -110],
      [280, -40], [90, -190], [-140, -90], [-300, -260], [-500, -150],
      [-520, 110], [-350, 290], [-170, 450],
    ],
    bridge: null,
    lighthouseAt: null,
    boats: [],
    cornerNames: [
      { at: 0.26, name: 'KAPUR CLIMB' },
      { at: 0.43, name: 'LAMP BEND' },
      { at: 0.58, name: 'QUARRY HAIRPIN' },
      { at: 0.955, name: 'NIGHT SWEEPER' },
    ],
    palette: {
      sea: ['#0d2b45', '#0a2238', '#071a2c'],
      sand: '#8d8574', sandDark: '#7a7261',
      grass: '#2e5d46', grassDark: '#264e3b',
      asphalt: '#2e3238', asphaltLight: '#363b43',
      kerbA: '#c9402f', kerbB: '#e8e4da',
      sky: ['#0a1626', '#16324a'], sun: '#e8f2ff', sunY: 0.16,
      night: true, sunset: false,
    },
  },
];

// Backwards-compatible handles for the first circuit.
export const TRACK_POINTS = CIRCUITS[0].points;
export const BRIDGE_RANGE = CIRCUITS[0].bridge;
export const HAIRPIN_RANGE = [0.6, 0.72];

export const HALF_WIDTH = 56; // half the asphalt width, world units
export const KERB_WIDTH = 9;
export const BARRIER_DIST = 96; // lateral distance where the edge barrier sits

// Three car classes. Silhouette, top speed, acceleration and grip
// all differ, so the choice plays differently and reads differently
// in every screenshot.
export const CAR_CLASSES = [
  {
    id: 'gt', name: 'BAYU GT', shape: 'gt',
    blurb: 'Balanced coupe · big wing',
    topMul: 1.0, accelMul: 1.0, gripMul: 1.0,
    stats: { speed: 0.78, accel: 0.74, grip: 0.76 },
  },
  {
    id: 'formula', name: 'KARANG F', shape: 'formula',
    blurb: 'Open-wheel · corners fastest',
    topMul: 0.965, accelMul: 1.08, gripMul: 1.22,
    stats: { speed: 0.7, accel: 0.86, grip: 0.97 },
  },
  {
    id: 'muscle', name: 'OMBAK V8', shape: 'muscle',
    blurb: 'Muscle coupe · straights fastest',
    topMul: 1.055, accelMul: 0.94, gripMul: 0.88,
    stats: { speed: 0.96, accel: 0.66, grip: 0.6 },
  },
];

export const PLAYER_PAINTS = [
  { name: 'Coral', body: '#ff5347', dark: '#c22f26', accent: '#ffd9d4' },
  { name: 'Lagoon', body: '#17b8b0', dark: '#0c7f7a', accent: '#d8fffb' },
  { name: 'Amber', body: '#ffb02e', dark: '#c97a0e', accent: '#fff1d6' },
  { name: 'Violet', body: '#8b5cf6', dark: '#5f38b8', accent: '#e9e1ff' },
  { name: 'Lime', body: '#9ede3a', dark: '#649c1d', accent: '#f2ffd9' },
  { name: 'Pearl', body: '#f2f0e9', dark: '#b9b4a6', accent: '#ff5347' },
];

// Seven rivals, each locked to a class so the field mixes silhouettes.
export const RIVALS = [
  { name: 'MARA VANE', paint: { body: '#2f7bff', dark: '#1750ad', accent: '#dceaff' }, classId: 'formula', skill: 0.99, aggression: 0.8 },
  { name: 'KOBALT', paint: { body: '#e83e9b', dark: '#a81e68', accent: '#ffe0f1' }, classId: 'gt', skill: 0.97, aggression: 0.65 },
  { name: 'JUNO RHEE', paint: { body: '#2ec95c', dark: '#177c36', accent: '#ddffe6' }, classId: 'gt', skill: 0.95, aggression: 0.5 },
  { name: 'VESK', paint: { body: '#ff8a2a', dark: '#bc5a0d', accent: '#ffe8d2' }, classId: 'muscle', skill: 0.93, aggression: 0.9 },
  { name: 'TESSA LOR', paint: { body: '#37c8e8', dark: '#17809c', accent: '#e0f8ff' }, classId: 'formula', skill: 0.92, aggression: 0.45 },
  { name: 'NADIA KIR', paint: { body: '#f2e33c', dark: '#b8a914', accent: '#fffbe0' }, classId: 'muscle', skill: 0.905, aggression: 0.7 },
  { name: 'OTTO REN', paint: { body: '#c9d4e0', dark: '#7e8fa3', accent: '#ff5347' }, classId: 'gt', skill: 0.89, aggression: 0.55 },
];

export function classById(id) {
  return CAR_CLASSES.find((c) => c.id === id) || CAR_CLASSES[0];
}

export const PHYSICS = {
  engineAccel: 205,
  boostAccel: 335,
  brakeDecel: 305,
  reverseAccel: 110,
  maxReverse: 78,
  topSpeed: 338,
  boostTopSpeed: 396,
  offTrackTopSpeed: 128,
  steerRate: 2.75,
  driftSteerBoost: 1.4,
  grip: 9.5,
  driftGrip: 2.1,
  offTrackGrip: 4.6,
  drag: 0.16,
  offTrackDrag: 1.15,
  carRadius: 13,
  boostDrain: 36, // per second
  boostRefill: 3.2, // slow base refill; drift, draft and braking earn more
  driftBoostGain: 21,
  draftTopBonus: 0.095, // extra top-speed fraction at full draft
  draftAccelBonus: 0.35,
  draftBuildRate: 0.95,
  draftDecayRate: 0.55,
};

export const AI_TUNING = {
  latAccel: 218, // lateral grip budget used for corner target speeds
  minCornerSpeed: 62,
  lookaheadBase: 56,
  lookaheadSpeed: 0.42,
  brakeMargin: 7,
  rubberBand: 0.00009, // top-speed factor per world unit of gap
  rubberMin: 0.955,
  rubberMax: 1.05,
};
