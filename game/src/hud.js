// Screen-space interface: race HUD (lap, position, timers, minimap,
// standings with gaps, speedometer dial with gear, boost and draft
// bars, next-corner board, popups), countdown lights, the title
// screen with circuit, car class and paint choice, pause, and the
// podium with cup points. Button rectangles live here so input
// handling and drawing share one layout.

import { VIEW, LAPS, PLAYER_PAINTS, CIRCUITS, CAR_CLASSES } from './config.js';
import { clamp } from './random.js';
import { formatTime, formatLap, playerLapDisplay, standings, gapTo, cupStandings } from './race.js';
import { speedKmh, gearOf } from './car.js';
import { nextCornerAhead } from './track.js';

export const START_BUTTON = { x: VIEW.w / 2 - 130, y: 356, w: 260, h: 48 };
export const AGAIN_BUTTON = { x: VIEW.w / 2 - 280, y: 402, w: 260, h: 44 };
export const NEXT_BUTTON = { x: VIEW.w / 2 + 20, y: 402, w: 260, h: 44 };
export const SWATCHES = PLAYER_PAINTS.map((paint, i) => ({
  paint,
  x: VIEW.w / 2 - 174 + i * 60,
  y: 286,
  w: 48,
  h: 30,
}));
export const CIRCUIT_CARDS = CIRCUITS.map((circuit, i) => ({
  circuit,
  x: VIEW.w / 2 - 330 + i * 224,
  y: 150,
  w: 212,
  h: 62,
}));
export const CLASS_CARDS = CAR_CLASSES.map((carClass, i) => ({
  carClass,
  x: VIEW.w / 2 - 330 + i * 224,
  y: 222,
  w: 212,
  h: 54,
}));

function panel(ctx, x, y, w, h, alpha) {
  ctx.fillStyle = `rgba(9,16,24,${alpha == null ? 0.78 : alpha})`;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function text(ctx, value, x, y, size, color, align, weight) {
  ctx.font = `${weight || 'bold'} ${size}px system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(value, x, y);
}

export function drawMinimap(ctx, state, x, y, w, h) {
  const track = state.track;
  const b = track.bounds;
  const pad = 26;
  const sx = w / (b.maxX - b.minX + pad * 2);
  const sy = h / (b.maxY - b.minY + pad * 2);
  const s = Math.min(sx, sy);
  const ox = x + (w - (b.maxX - b.minX) * s) / 2 - b.minX * s;
  const oy = y + (h - (b.maxY - b.minY) * s) / 2 - b.minY * s;
  panel(ctx, x - 6, y - 6, w + 12, h + 12, 0.82);
  ctx.beginPath();
  track.pts.forEach((p, i) => {
    const px = ox + p.x * s;
    const py = oy + p.y * s;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#e8eef4';
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.lineWidth = 3.4;
  ctx.strokeStyle = '#39424e';
  ctx.stroke();
  const start = track.pts[0];
  ctx.fillStyle = '#ffcf3f';
  ctx.fillRect(ox + start.x * s - 4, oy + start.y * s - 1.5, 8, 3);
  for (const car of state.cars) {
    const px = ox + car.x * s;
    const py = oy + car.y * s;
    ctx.fillStyle = car.paint.body;
    ctx.beginPath();
    ctx.arc(px, py, car.isPlayer ? 5 : 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = car.isPlayer ? 2.4 : 1.2;
    ctx.strokeStyle = car.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.55)';
    ctx.stroke();
  }
  text(ctx, track.circuit.name, x + w / 2, y + h + 2, 10.5, '#9fb4c4', 'center');
}

function drawStandings(ctx, state) {
  const order = standings(state);
  const x = 14;
  const y = 118;
  panel(ctx, x, y, 212, 8 * 21 + 32, 0.74);
  text(ctx, 'STANDINGS · GAP', x + 12, y + 20, 12, '#9fb4c4');
  order.forEach((car, i) => {
    const rowY = y + 44 + i * 21;
    if (car.isPlayer) {
      ctx.fillStyle = 'rgba(255,207,63,0.20)';
      ctx.fillRect(x + 6, rowY - 14, 200, 19);
    }
    ctx.fillStyle = car.paint.body;
    ctx.fillRect(x + 12, rowY - 10, 10, 10);
    text(ctx, `${i + 1}`, x + 28, rowY, 13, '#ffffff');
    text(ctx, car.isPlayer ? 'YOU' : car.name, x + 46, rowY, 12.5, car.isPlayer ? '#ffcf3f' : '#e8eef4');
    const gap = i === 0 ? 'LEAD' : `+${Math.abs(gapTo(state, car, order[0])).toFixed(1)}`;
    text(ctx, gap, x + 200, rowY, 11.5, '#9fb4c4', 'right');
  });
}

function drawGaps(ctx, state) {
  const order = standings(state);
  const idx = order.indexOf(state.player);
  const x = 14;
  const y = VIEW.h - 74;
  panel(ctx, x, y, 262, 60, 0.74);
  const fmtGap = (other) => `${Math.abs(gapTo(state, state.player, other)).toFixed(1)}s`;
  if (idx > 0) text(ctx, `▲ ${order[idx - 1].name}  +${fmtGap(order[idx - 1])}`, x + 12, y + 24, 13, '#ffb3ab');
  else text(ctx, '▲ LEADING THE RACE', x + 12, y + 24, 13, '#a7f3c0');
  if (idx < order.length - 1) text(ctx, `▼ ${order[idx + 1].name}  -${fmtGap(order[idx + 1])}`, x + 12, y + 47, 13, '#a7f3c0');
  else text(ctx, '▼ LAST — PUSH!', x + 12, y + 47, 13, '#ffb3ab');
}

function drawSpeedDial(ctx, state) {
  const car = state.player;
  const kmh = Math.round(speedKmh(car));
  const x = VIEW.w - 244;
  const y = VIEW.h - 128;
  panel(ctx, x, y, 230, 114, 0.82);
  const cx = x + 54;
  const cy = y + 62;
  const r = 38;
  const startA = Math.PI * 0.8;
  const sweep = Math.PI * 1.4;
  ctx.beginPath();
  ctx.arc(cx, cy, r, startA, startA + sweep);
  ctx.lineWidth = 9;
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.stroke();
  const ratio = clamp(kmh / 360, 0, 1);
  ctx.beginPath();
  ctx.arc(cx, cy, r, startA, startA + sweep * ratio);
  ctx.lineWidth = 9;
  ctx.strokeStyle = car.boostOn ? '#38b6ff' : ratio > 0.82 ? '#ff5347' : '#ffcf3f';
  ctx.stroke();
  text(ctx, String(kmh), cx, cy + 8, 27, car.boostOn ? '#7fd4ff' : '#ffffff', 'center');
  text(ctx, 'km/h', cx, cy + 24, 10.5, '#9fb4c4', 'center');
  text(ctx, gearOf(car), x + 104, y + 34, 22, '#ffcf3f');
  text(ctx, car.carClass.name, x + 104, y + 52, 11, '#9fb4c4');
  const status = car.boostOn ? 'BOOST!' : car.draftCharge > 0.6 ? 'SLIPSTREAM' : car.drifting ? 'DRIFT +BOOST' : car.offTrack ? 'OFF TRACK' : 'SPEED';
  text(ctx, status, x + 218, y + 24, 11.5, car.offTrack ? '#ffb3ab' : '#9fb4c4', 'right');
  // Boost bar.
  text(ctx, 'BOOST', x + 104, y + 76, 10.5, '#9fb4c4');
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.roundRect(x + 104, y + 81, 112, 8, 4);
  ctx.fill();
  ctx.fillStyle = car.boost > 25 ? '#38b6ff' : '#ff8a5c';
  ctx.beginPath();
  ctx.roundRect(x + 104, y + 81, 112 * clamp(car.boost / 100, 0, 1), 8, 4);
  ctx.fill();
  // Draft bar.
  text(ctx, 'DRAFT', x + 104, y + 101, 10.5, '#9fb4c4');
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.roundRect(x + 104, y + 106, 112, 6, 3);
  ctx.fill();
  ctx.fillStyle = '#bfeaff';
  ctx.beginPath();
  ctx.roundRect(x + 104, y + 106, 112 * clamp(car.draftCharge, 0, 1), 6, 3);
  ctx.fill();
  if (car.chain > 0) text(ctx, `CHAIN x${car.chain}`, x + 218, y + 76, 12, '#ffd76e', 'right');
}

function drawTopBar(ctx, state) {
  const car = state.player;
  panel(ctx, 14, 12, 446, 92, 0.8);
  text(ctx, `KARANG BAYU GP · ${state.track.circuit.name} · CUP R${state.circuitIndex + 1}/3`, 30, 30, 11.5, '#ffcf3f');
  text(ctx, `LAP ${playerLapDisplay(state)}/${LAPS}`, 30, 64, 30, '#ffffff');
  text(ctx, `P${car.position}/8`, 200, 64, 30, car.position <= 3 ? '#ffcf3f' : '#ffffff');
  text(ctx, `TIME ${formatTime(state.time)}`, 30, 90, 15.5, '#cfe0ec');
  text(ctx, `BEST ${formatLap(car.bestLap)}`, 200, 90, 15.5, '#cfe0ec');
  text(ctx, `LAST ${formatLap(car.lastLap)}`, 322, 90, 15.5, '#9fb4c4');
  drawMinimap(ctx, state, VIEW.w - 262, 18, 236, 148);
  // Next-corner board under the minimap.
  const ahead = nextCornerAhead(state.track, car.sNorm);
  if (ahead && state.phase === 'racing') {
    const dist = Math.round(ahead.dist * 1.6);
    const label = ahead.dist < ahead.corner.brakeDist + 80 ? `${ahead.corner.name} · BRAKE ${dist}m` : `${ahead.corner.name} ${dist}m`;
    panel(ctx, VIEW.w - 262, 184, 236, 26, 0.74);
    text(ctx, label, VIEW.w - 144, 202, 12.5, ahead.dist < ahead.corner.brakeDist + 80 ? '#ffb3ab' : '#cfe0ec', 'center');
  }
}

function drawCountdown(ctx, state) {
  const lit = state.phase === 'countdown' ? clamp(Math.ceil(state.countdown), 0, 3) : 0;
  const cx = VIEW.w / 2;
  panel(ctx, cx - 150, 26, 300, 64, 0.85);
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = state.phase === 'racing' ? '#3ddc68' : i < lit + 2 ? '#ff3b30' : '#3a434e';
    ctx.beginPath();
    ctx.arc(cx - 96 + i * 48, 58, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  if (state.phase === 'countdown') {
    text(ctx, String(Math.max(1, lit)), cx, 158, 76, '#ffffff', 'center');
    text(ctx, 'WASD drive · SHIFT boost · SPACE drift · C camera', cx, 184, 15, '#cfe0ec', 'center');
  }
}

function drawMessage(ctx, state) {
  if (state.time < state.messageUntil && state.message) {
    text(ctx, state.message, VIEW.w / 2, 150, 54, '#ffcf3f', 'center');
  }
  if (state.time < state.popupUntil && state.popup) {
    panel(ctx, VIEW.w / 2 - 170, 196, 340, 34, 0.8);
    text(ctx, state.popup, VIEW.w / 2, 220, 19, '#bfeaff', 'center');
  }
  if (state.player.wrongWay > 40) {
    text(ctx, 'WRONG WAY!', VIEW.w / 2, 262, 30, '#ff6b5e', 'center');
  }
}

export function drawHud(ctx, state) {
  drawTopBar(ctx, state);
  drawStandings(ctx, state);
  drawGaps(ctx, state);
  drawSpeedDial(ctx, state);
  if (state.phase === 'countdown' || state.time < 1.2) drawCountdown(ctx, state);
  drawMessage(ctx, state);
  text(ctx, 'P pause · R restart · C camera · M mute', VIEW.w / 2, VIEW.h - 12, 12, 'rgba(230,240,248,0.75)', 'center');
}

function drawButton(ctx, button, label, hot) {
  ctx.fillStyle = hot ? '#ffd94d' : '#ffcf3f';
  ctx.beginPath();
  ctx.roundRect(button.x, button.y, button.w, button.h, 12);
  ctx.fill();
  ctx.strokeStyle = '#8a6a08';
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, label, button.x + button.w / 2, button.y + button.h / 2 + 9, 23, '#1b1e24', 'center');
}

function drawMiniTrack(ctx, circuit, x, y, w, h, color) {
  const pts = circuit.points;
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const [px, py] of pts) {
    if (px < minX) minX = px;
    if (py < minY) minY = py;
    if (px > maxX) maxX = px;
    if (py > maxY) maxY = py;
  }
  const s = Math.min(w / (maxX - minX), h / (maxY - minY));
  const ox = x + (w - (maxX - minX) * s) / 2 - minX * s;
  const oy = y + (h - (maxY - minY) * s) / 2 - minY * s;
  ctx.beginPath();
  pts.forEach(([px, py], i) => {
    if (i === 0) ctx.moveTo(ox + px * s, oy + py * s);
    else ctx.lineTo(ox + px * s, oy + py * s);
  });
  ctx.closePath();
  ctx.lineWidth = 3;
  ctx.strokeStyle = color;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

export function drawTitle(ctx, state, selection, mouse) {
  const { paintIndex, circuitIndex, classIndex } = selection;
  ctx.fillStyle = 'rgba(6,14,22,0.55)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  text(ctx, 'KARANG BAYU GP', VIEW.w / 2, 62, 52, '#ffcf3f', 'center');
  text(ctx, 'BAYU CUP · 3 CIRCUITS · 3 CAR CLASSES · 8 RACERS · SLIPSTREAM · DRIFT BOOST', VIEW.w / 2, 88, 15, '#e8f2fa', 'center');
  text(ctx, 'CIRCUIT (keys 1-3)', VIEW.w / 2 - 330, 118, 12, '#9fb4c4');
  CIRCUIT_CARDS.forEach((card, i) => {
    const selected = i === circuitIndex;
    ctx.fillStyle = selected ? 'rgba(255,207,63,0.2)' : 'rgba(9,16,24,0.78)';
    ctx.beginPath();
    ctx.roundRect(card.x, card.y, card.w, card.h, 10);
    ctx.fill();
    ctx.lineWidth = selected ? 3 : 1.2;
    ctx.strokeStyle = selected ? '#ffcf3f' : 'rgba(255,255,255,0.2)';
    ctx.stroke();
    drawMiniTrack(ctx, card.circuit, card.x + 8, card.y + 8, 74, 46, selected ? '#ffcf3f' : '#cfe0ec');
    text(ctx, card.circuit.name, card.x + 90, card.y + 24, 14, '#ffffff');
    text(ctx, card.circuit.tagline, card.x + 90, card.y + 42, 10, '#9fb4c4');
  });
  text(ctx, 'CAR CLASS (↑ ↓)', VIEW.w / 2 - 330, 216, 12, '#9fb4c4');
  CLASS_CARDS.forEach((card, i) => {
    const selected = i === classIndex;
    ctx.fillStyle = selected ? 'rgba(255,207,63,0.2)' : 'rgba(9,16,24,0.78)';
    ctx.beginPath();
    ctx.roundRect(card.x, card.y, card.w, card.h, 10);
    ctx.fill();
    ctx.lineWidth = selected ? 3 : 1.2;
    ctx.strokeStyle = selected ? '#ffcf3f' : 'rgba(255,255,255,0.2)';
    ctx.stroke();
    text(ctx, card.carClass.name, card.x + 12, card.y + 20, 14, '#ffffff');
    text(ctx, card.carClass.blurb, card.x + 12, card.y + 36, 10, '#9fb4c4');
    const bars = [['SPD', card.carClass.stats.speed], ['ACC', card.carClass.stats.accel], ['GRP', card.carClass.stats.grip]];
    bars.forEach(([label, value], bi) => {
      const bx = card.x + 128 + bi * 28;
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(bx, card.y + 10, 22, 6);
      ctx.fillStyle = '#38b6ff';
      ctx.fillRect(bx, card.y + 10, 22 * value, 6);
      text(ctx, label, bx, card.y + 28, 8, '#9fb4c4');
    });
  });
  text(ctx, 'PAINT (← →)', VIEW.w / 2 - 330, 282, 12, '#9fb4c4');
  SWATCHES.forEach((sw, i) => {
    ctx.fillStyle = sw.paint.body;
    ctx.beginPath();
    ctx.roundRect(sw.x, sw.y, sw.w, sw.h, 8);
    ctx.fill();
    ctx.lineWidth = i === paintIndex ? 4 : 1.5;
    ctx.strokeStyle = i === paintIndex ? '#ffffff' : 'rgba(0,0,0,0.4)';
    ctx.stroke();
    text(ctx, sw.paint.name, sw.x + sw.w / 2, sw.y + sw.h + 15, 11, i === paintIndex ? '#ffffff' : '#9fb4c4', 'center');
  });
  const hot = mouse && mouse.x >= START_BUTTON.x && mouse.x <= START_BUTTON.x + START_BUTTON.w && mouse.y >= START_BUTTON.y && mouse.y <= START_BUTTON.y + START_BUTTON.h;
  drawButton(ctx, START_BUTTON, 'START RACE', hot);
  panel(ctx, VIEW.w / 2 - 340, 414, 680, 56, 0.78);
  text(ctx, 'WASD drive · SHIFT boost · SPACE drift · C camera · mouse hold = throttle + steer', VIEW.w / 2, 438, 14, '#e8f2fa', 'center');
  text(ctx, 'Brake at the boards for chain boost · ride the slipstream to pass · P pause · R restart', VIEW.w / 2, 460, 13, '#cfe0ec', 'center');
  drawMinimap(ctx, state, VIEW.w - 262, 18, 236, 148);
}

export function drawPause(ctx) {
  ctx.fillStyle = 'rgba(6,14,22,0.55)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  text(ctx, 'PAUSED', VIEW.w / 2, 220, 56, '#ffffff', 'center');
  text(ctx, 'P resume · R restart · C camera · M mute', VIEW.w / 2, 256, 17, '#cfe0ec', 'center');
}

export function drawPodium(ctx, state, mouse) {
  const results = state.results || [];
  const player = results.find((r) => r.isPlayer);
  ctx.fillStyle = 'rgba(6,14,22,0.58)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const win = player && player.position === 1;
  const podium = player && player.position <= 3;
  const cup = cupStandings(state);
  const cupWin = state.circuitIndex === 2 && cup[0] && cup[0].isPlayer;
  text(ctx, cupWin ? 'BAYU CUP CHAMPION!' : win ? 'VICTORY!' : podium ? 'PODIUM FINISH!' : 'RACE RESULTS', VIEW.w / 2, 58, 42, win || cupWin ? '#ffcf3f' : '#ffffff', 'center');
  if (player) {
    const sub = cupWin
      ? `You take the Bayu Cup with ${player.cupTotal} points across all three circuits.`
      : win
        ? `You beat all seven rivals over 3 laps of ${state.track.circuit.name}.`
        : podium
          ? `P${player.position} — on the podium. The winner was ${results[0].name}.`
          : `P${player.position} — ${results[0].name} took the win. Race again and hunt them down.`;
    text(ctx, sub, VIEW.w / 2, 84, 15.5, '#cfe0ec', 'center');
  }
  const x = VIEW.w / 2 - 340;
  const y = 98;
  panel(ctx, x, y, 680, 292, 0.88);
  text(ctx, 'POS', x + 24, y + 28, 12.5, '#9fb4c4');
  text(ctx, 'RACER', x + 84, y + 28, 12.5, '#9fb4c4');
  text(ctx, 'CLASS', x + 250, y + 28, 12.5, '#9fb4c4');
  text(ctx, 'TOTAL', x + 420, y + 28, 12.5, '#9fb4c4', 'right');
  text(ctx, 'BEST LAP', x + 512, y + 28, 12.5, '#9fb4c4', 'right');
  text(ctx, 'GAP', x + 578, y + 28, 12.5, '#9fb4c4', 'right');
  text(ctx, 'CUP', x + 648, y + 28, 12.5, '#9fb4c4', 'right');
  results.forEach((r, i) => {
    const rowY = y + 56 + i * 29;
    if (r.isPlayer) {
      ctx.fillStyle = 'rgba(255,207,63,0.22)';
      ctx.fillRect(x + 10, rowY - 20, 660, 26);
    }
    text(ctx, i === 0 ? '🏆' : `${r.position}`, x + 24, rowY, i === 0 ? 17 : 15, '#ffffff');
    ctx.fillStyle = r.paint.body;
    ctx.fillRect(x + 62, rowY - 11, 14, 14);
    text(ctx, r.isPlayer ? 'YOU' : r.name, x + 84, rowY, 15, r.isPlayer ? '#ffcf3f' : '#e8f2fa');
    text(ctx, r.carClass.name, x + 250, rowY, 12, '#9fb4c4');
    text(ctx, formatTime(r.finishTime), x + 420, rowY, 14.5, '#e8f2fa', 'right');
    text(ctx, formatLap(r.bestLap), x + 512, rowY, 14.5, '#cfe0ec', 'right');
    text(ctx, i === 0 ? '—' : `+${r.gap.toFixed(1)}s`, x + 578, rowY, 14.5, '#9fb4c4', 'right');
    text(ctx, `${r.cupTotal} (+${r.racePoints})`, x + 648, rowY, 14.5, '#ffd76e', 'right');
  });
  const hotAgain = mouse && mouse.x >= AGAIN_BUTTON.x && mouse.x <= AGAIN_BUTTON.x + AGAIN_BUTTON.w && mouse.y >= AGAIN_BUTTON.y && mouse.y <= AGAIN_BUTTON.y + AGAIN_BUTTON.h;
  const hotNext = mouse && mouse.x >= NEXT_BUTTON.x && mouse.x <= NEXT_BUTTON.x + NEXT_BUTTON.w && mouse.y >= NEXT_BUTTON.y && mouse.y <= NEXT_BUTTON.y + NEXT_BUTTON.h;
  drawButton(ctx, AGAIN_BUTTON, 'RACE AGAIN', hotAgain);
  drawButton(ctx, NEXT_BUTTON, state.circuitIndex < 2 ? 'NEXT CIRCUIT' : 'NEW CUP', hotNext);
  drawMinimap(ctx, state, VIEW.w - 262, 18, 236, 148);
}
