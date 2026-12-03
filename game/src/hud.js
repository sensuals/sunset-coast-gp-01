// Screen-space interface: race HUD (lap, position, timers, minimap,
// speed cluster, standings, gaps), countdown lights, the title screen
// with paint choice, pause, and the podium results. Button rectangles
// live here so input handling and drawing share one layout.

import { VIEW, LAPS, PLAYER_PAINTS } from './config.js';
import { clamp } from './random.js';
import { formatTime, formatLap, playerLapDisplay, standings } from './race.js';
import { speedKmh } from './car.js';

export const START_BUTTON = { x: VIEW.w / 2 - 130, y: 330, w: 260, h: 52 };
export const AGAIN_BUTTON = { x: VIEW.w / 2 - 130, y: 398, w: 260, h: 46 };
export const SWATCHES = PLAYER_PAINTS.map((paint, i) => ({
  paint,
  x: VIEW.w / 2 - 174 + i * 60,
  y: 252,
  w: 48,
  h: 34,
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
}

function drawStandings(ctx, state) {
  const order = standings(state);
  const x = 14;
  const y = 118;
  panel(ctx, x, y, 196, 6 * 21 + 30, 0.74);
  text(ctx, 'STANDINGS', x + 12, y + 20, 12, '#9fb4c4');
  order.forEach((car, i) => {
    const rowY = y + 42 + i * 21;
    if (car.isPlayer) {
      ctx.fillStyle = 'rgba(255,207,63,0.20)';
      ctx.fillRect(x + 6, rowY - 14, 184, 19);
    }
    ctx.fillStyle = car.paint.body;
    ctx.fillRect(x + 12, rowY - 10, 10, 10);
    text(ctx, `${i + 1}`, x + 28, rowY, 13, '#ffffff');
    text(ctx, car.isPlayer ? 'YOU' : car.name, x + 46, rowY, 12.5, car.isPlayer ? '#ffcf3f' : '#e8eef4');
    const lapTag = car.finished ? 'FIN' : `L${clamp(car.lapsDone + 1, 1, LAPS)}`;
    text(ctx, lapTag, x + 184, rowY, 11.5, '#9fb4c4', 'right');
  });
}

function drawGaps(ctx, state) {
  const order = standings(state);
  const idx = order.indexOf(state.player);
  const x = 14;
  const y = VIEW.h - 74;
  panel(ctx, x, y, 250, 60, 0.74);
  const fmtGap = (other) => {
    if (other.finished && state.player.finished) return `${(state.player.finishTime - other.finishTime >= 0 ? '+' : '')}${(state.player.finishTime - other.finishTime).toFixed(1)}s`;
    const meters = Math.abs(other.score - state.player.score) / 8 * state.track.length;
    return `${(meters / 190).toFixed(1)}s`;
  };
  if (idx > 0) text(ctx, `▲ ${order[idx - 1].name}  +${fmtGap(order[idx - 1])}`, x + 12, y + 24, 13, '#ffb3ab');
  else text(ctx, '▲ LEADING THE RACE', x + 12, y + 24, 13, '#a7f3c0');
  if (idx < order.length - 1) text(ctx, `▼ ${order[idx + 1].name}  -${fmtGap(order[idx + 1])}`, x + 12, y + 47, 13, '#a7f3c0');
  else text(ctx, '▼ LAST — PUSH!', x + 12, y + 47, 13, '#ffb3ab');
}

function drawSpeedCluster(ctx, state) {
  const car = state.player;
  const kmh = Math.round(speedKmh(car));
  const x = VIEW.w - 236;
  const y = VIEW.h - 118;
  panel(ctx, x, y, 222, 104, 0.8);
  text(ctx, car.nitroOn ? 'NITRO!' : car.drifting ? 'DRIFT' : car.offTrack ? 'OFF TRACK' : 'SPEED', x + 208, y + 26, 13, car.offTrack ? '#ffb3ab' : '#9fb4c4', 'right');
  text(ctx, String(kmh), x + 152, y + 62, 46, car.nitroOn ? '#7fd4ff' : '#ffffff', 'right');
  text(ctx, 'km/h', x + 160, y + 62, 16, '#9fb4c4');
  // Tachometer arc plus nitro tank.
  const ratio = clamp(kmh / 360, 0, 1);
  ctx.beginPath();
  ctx.arc(x + 42, y + 68, 24, Math.PI * 0.85, Math.PI * 0.85 + Math.PI * 1.3 * ratio);
  ctx.lineWidth = 7;
  ctx.strokeStyle = ratio > 0.82 ? '#ff5347' : '#ffcf3f';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + 42, y + 68, 24, Math.PI * 0.85, Math.PI * 2.15);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.stroke();
  text(ctx, 'NITRO', x + 92, y + 80, 11, '#9fb4c4');
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.roundRect(x + 92, y + 86, 116, 9, 4);
  ctx.fill();
  ctx.fillStyle = car.nitro > 25 ? '#38b6ff' : '#ff8a5c';
  ctx.beginPath();
  ctx.roundRect(x + 92, y + 86, 116 * clamp(car.nitro / 100, 0, 1), 9, 4);
  ctx.fill();
}

function drawTopBar(ctx, state) {
  const car = state.player;
  panel(ctx, 14, 12, 430, 92, 0.8);
  text(ctx, 'KARANG BAYU GP', 30, 30, 11.5, '#ffcf3f');
  text(ctx, `LAP ${playerLapDisplay(state)}/${LAPS}`, 30, 64, 30, '#ffffff');
  text(ctx, `P${car.position}/6`, 196, 64, 30, car.position <= 3 ? '#ffcf3f' : '#ffffff');
  text(ctx, `TIME ${formatTime(state.time)}`, 30, 90, 15.5, '#cfe0ec');
  text(ctx, `BEST ${formatLap(car.bestLap)}`, 196, 90, 15.5, '#cfe0ec');
  text(ctx, `LAST ${formatLap(car.lastLap)}`, 312, 90, 15.5, '#9fb4c4');
  drawMinimap(ctx, state, VIEW.w - 262, 18, 236, 148);
}

function drawCountdown(ctx, state) {
  const lit = state.phase === 'countdown' ? clamp(Math.ceil(state.countdown), 0, 3) : 0;
  const cx = VIEW.w / 2;
  panel(ctx, cx - 120, 26, 240, 64, 0.85);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = state.phase === 'racing' ? '#3ddc68' : i < lit ? '#ff3b30' : '#3a434e';
    ctx.beginPath();
    ctx.arc(cx - 56 + i * 56, 58, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  if (state.phase === 'countdown') {
    text(ctx, String(Math.max(1, lit)), cx, 158, 76, '#ffffff', 'center');
    text(ctx, 'WASD drive · SHIFT nitro · SPACE drift', cx, 184, 15, '#cfe0ec', 'center');
  }
}

function drawMessage(ctx, state) {
  if (state.time < state.messageUntil && state.message) {
    text(ctx, state.message, VIEW.w / 2, 150, 54, '#ffcf3f', 'center');
  }
  if (state.player.wrongWay > 40) {
    text(ctx, 'WRONG WAY!', VIEW.w / 2, 210, 30, '#ff6b5e', 'center');
  }
}

export function drawHud(ctx, state) {
  drawTopBar(ctx, state);
  drawStandings(ctx, state);
  drawGaps(ctx, state);
  drawSpeedCluster(ctx, state);
  if (state.phase === 'countdown' || state.time < 1.2) drawCountdown(ctx, state);
  drawMessage(ctx, state);
  text(ctx, 'P pause · R restart · M mute', VIEW.w / 2, VIEW.h - 12, 12, 'rgba(230,240,248,0.75)', 'center');
}

function drawButton(ctx, button, label, hot) {
  ctx.fillStyle = hot ? '#ffd94d' : '#ffcf3f';
  ctx.beginPath();
  ctx.roundRect(button.x, button.y, button.w, button.h, 12);
  ctx.fill();
  ctx.strokeStyle = '#8a6a08';
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, label, button.x + button.w / 2, button.y + button.h / 2 + 9, 24, '#1b1e24', 'center');
}

export function drawTitle(ctx, state, paintIndex, mouse) {
  ctx.fillStyle = 'rgba(6,14,22,0.52)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  text(ctx, 'KARANG BAYU GP', VIEW.w / 2, 96, 64, '#ffcf3f', 'center');
  text(ctx, '3 LAPS · 6 RACERS · NITRO · DRIFT · COASTAL HAIRPIN + BRIDGE', VIEW.w / 2, 126, 17, '#e8f2fa', 'center');
  text(ctx, 'Pick your paint (click or ← →), then start the race.', VIEW.w / 2, 238, 15, '#cfe0ec', 'center');
  SWATCHES.forEach((sw, i) => {
    ctx.fillStyle = sw.paint.body;
    ctx.beginPath();
    ctx.roundRect(sw.x, sw.y, sw.w, sw.h, 8);
    ctx.fill();
    ctx.lineWidth = i === paintIndex ? 4 : 1.5;
    ctx.strokeStyle = i === paintIndex ? '#ffffff' : 'rgba(0,0,0,0.4)';
    ctx.stroke();
    text(ctx, sw.paint.name, sw.x + sw.w / 2, sw.y + sw.h + 16, 11, i === paintIndex ? '#ffffff' : '#9fb4c4', 'center');
  });
  const hot = mouse && mouse.x >= START_BUTTON.x && mouse.x <= START_BUTTON.x + START_BUTTON.w && mouse.y >= START_BUTTON.y && mouse.y <= START_BUTTON.y + START_BUTTON.h;
  drawButton(ctx, START_BUTTON, 'START RACE', hot);
  panel(ctx, VIEW.w / 2 - 330, 396, 660, 66, 0.78);
  text(ctx, 'WASD / arrows — drive      SHIFT — nitro      SPACE — drift', VIEW.w / 2, 422, 15, '#e8f2fa', 'center');
  text(ctx, 'Mouse hold — throttle + steer assist · P pause · R restart · M mute · ENTER start', VIEW.w / 2, 448, 14, '#cfe0ec', 'center');
  drawMinimap(ctx, state, VIEW.w - 262, 18, 236, 148);
}

export function drawPause(ctx) {
  ctx.fillStyle = 'rgba(6,14,22,0.55)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  text(ctx, 'PAUSED', VIEW.w / 2, 220, 56, '#ffffff', 'center');
  text(ctx, 'P resume · R restart · M mute', VIEW.w / 2, 256, 17, '#cfe0ec', 'center');
}

export function drawPodium(ctx, state, mouse) {
  const results = state.results || [];
  const player = results.find((r) => r.isPlayer);
  ctx.fillStyle = 'rgba(6,14,22,0.58)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const win = player && player.position === 1;
  const podium = player && player.position <= 3;
  text(ctx, win ? 'VICTORY!' : podium ? 'PODIUM FINISH!' : 'RACE RESULTS', VIEW.w / 2, 66, 44, win ? '#ffcf3f' : '#ffffff', 'center');
  if (player) {
    const sub = win
      ? 'You beat all five rivals over 3 laps of Karang Bayu.'
      : podium
        ? `P${player.position} — on the podium. The winner was ${results[0].name}.`
        : `P${player.position} — ${results[0].name} took the win. Race again and hunt them down.`;
    text(ctx, sub, VIEW.w / 2, 94, 16, '#cfe0ec', 'center');
  }
  const x = VIEW.w / 2 - 300;
  const y = 112;
  panel(ctx, x, y, 600, 252, 0.88);
  text(ctx, 'POS', x + 24, y + 30, 13, '#9fb4c4');
  text(ctx, 'RACER', x + 84, y + 30, 13, '#9fb4c4');
  text(ctx, 'TOTAL', x + 380, y + 30, 13, '#9fb4c4', 'right');
  text(ctx, 'BEST LAP', x + 500, y + 30, 13, '#9fb4c4', 'right');
  text(ctx, 'GAP', x + 572, y + 30, 13, '#9fb4c4', 'right');
  results.forEach((r, i) => {
    const rowY = y + 62 + i * 32;
    if (r.isPlayer) {
      ctx.fillStyle = 'rgba(255,207,63,0.22)';
      ctx.fillRect(x + 10, rowY - 21, 580, 28);
    }
    text(ctx, i === 0 ? '🏆' : `${r.position}`, x + 24, rowY, i === 0 ? 18 : 16, '#ffffff');
    ctx.fillStyle = r.paint.body;
    ctx.fillRect(x + 62, rowY - 12, 14, 14);
    text(ctx, r.isPlayer ? 'YOU' : r.name, x + 84, rowY, 16, r.isPlayer ? '#ffcf3f' : '#e8f2fa');
    text(ctx, formatTime(r.finishTime), x + 380, rowY, 15, '#e8f2fa', 'right');
    text(ctx, formatLap(r.bestLap), x + 500, rowY, 15, '#cfe0ec', 'right');
    text(ctx, i === 0 ? '—' : `+${r.gap.toFixed(1)}s`, x + 572, rowY, 15, '#9fb4c4', 'right');
  });
  const hot = mouse && mouse.x >= AGAIN_BUTTON.x && mouse.x <= AGAIN_BUTTON.x + AGAIN_BUTTON.w && mouse.y >= AGAIN_BUTTON.y && mouse.y <= AGAIN_BUTTON.y + AGAIN_BUTTON.h;
  drawButton(ctx, AGAIN_BUTTON, 'RACE AGAIN', hot);
  drawMinimap(ctx, state, VIEW.w - 262, 18, 236, 148);
}
