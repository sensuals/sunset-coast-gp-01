// Karang Bayu GP - shared constants: view size, circuit control points,
// racer roster, physics tuning and race rules. Every other module reads
// its numbers from here so the whole game tunes from one place.

export const VIEW = { w: 1280, h: 480 };
export const DT = 1 / 60;
export const LAPS = 3;
export const GATE_COUNT = 8;

// Closed Catmull-Rom control points of the coastal circuit, in world units
// (x east, y south). The loop runs: start straight, bridge over the inlet,
// an S-curve along the north shore, a tight west hairpin, then a final
// sweeper back onto the start straight. Index 0 sits on the start line.
export const TRACK_POINTS = [
  [150, 640], [540, 630], [830, 580], [1050, 430], [1170, 210],
  [1090, -30], [900, -190], [650, -240], [430, -150], [220, -270],
  [-10, -235], [-200, -95], [-264, -28], [-205, 95], [-95, 298],
  [-255, 478], [-185, 660],
];
export const HALF_WIDTH = 56; // half the asphalt width, world units
export const KERB_WIDTH = 9;
export const BARRIER_DIST = 96; // lateral distance where the edge barrier sits
export const BRIDGE_RANGE = [0.155, 0.245]; // spline fraction over water
export const HAIRPIN_RANGE = [0.6, 0.72]; // spline fraction of the hairpin

// Racer roster. The player picks a paint from PLAYER_PAINTS on the title
// screen; the five rivals keep fixed paints and silhouettes so the field
// stays readable in every screenshot.
export const PLAYER_PAINTS = [
  { name: 'Coral', body: '#ff5347', dark: '#c22f26', accent: '#ffd9d4' },
  { name: 'Lagoon', body: '#17b8b0', dark: '#0c7f7a', accent: '#d8fffb' },
  { name: 'Amber', body: '#ffb02e', dark: '#c97a0e', accent: '#fff1d6' },
  { name: 'Violet', body: '#8b5cf6', dark: '#5f38b8', accent: '#e9e1ff' },
  { name: 'Lime', body: '#9ede3a', dark: '#649c1d', accent: '#f2ffd9' },
  { name: 'Pearl', body: '#f2f0e9', dark: '#b9b4a6', accent: '#ff5347' },
];

export const RIVALS = [
  { name: 'MARA VANE', paint: { body: '#2f7bff', dark: '#1750ad', accent: '#dceaff' }, shape: 'formula', skill: 0.99, aggression: 0.8 },
  { name: 'KOBALT', paint: { body: '#e83e9b', dark: '#a81e68', accent: '#ffe0f1' }, shape: 'wedge', skill: 0.97, aggression: 0.65 },
  { name: 'JUNO RHEE', paint: { body: '#2ec95c', dark: '#177c36', accent: '#ddffe6' }, shape: 'gt', skill: 0.95, aggression: 0.5 },
  { name: 'VESK', paint: { body: '#ff8a2a', dark: '#bc5a0d', accent: '#ffe8d2' }, shape: 'muscle', skill: 0.93, aggression: 0.9 },
  { name: 'TESSA LOR', paint: { body: '#37c8e8', dark: '#17809c', accent: '#e0f8ff' }, shape: 'roadster', skill: 0.905, aggression: 0.4 },
];

export const PHYSICS = {
  engineAccel: 205,
  nitroAccel: 330,
  brakeDecel: 300,
  reverseAccel: 110,
  maxReverse: 78,
  topSpeed: 338,
  nitroTopSpeed: 392,
  offTrackTopSpeed: 128,
  steerRate: 2.75,
  driftSteerBoost: 1.4,
  grip: 9.5,
  driftGrip: 2.1,
  offTrackGrip: 4.6,
  drag: 0.16,
  offTrackDrag: 1.15,
  carRadius: 12,
  nitroDrain: 34, // per second
  nitroRefill: 5.5,
  driftNitroGain: 14,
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
