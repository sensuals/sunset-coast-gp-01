// Keyboard and mouse input. Held keys drive the car; one-shot presses
// (pause, restart, mute, confirm) are queued so the game loop consumes
// each exactly once. The mouse steers toward its side of the screen as
// an assist, holding the button is throttle, and clicks hit UI buttons.

export function createInput(canvas, view) {
  const held = new Set();
  const pressed = [];
  const mouse = { x: view.w / 2, y: view.h / 2, down: false, clicked: null };

  function toCanvas(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (view.w / rect.width),
      y: (event.clientY - rect.top) * (view.h / rect.height),
    };
  }

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
    if (!event.repeat) pressed.push(key);
    held.add(key);
  });
  window.addEventListener('keyup', (event) => held.delete(event.key.toLowerCase()));
  window.addEventListener('blur', () => held.clear());
  canvas.addEventListener('mousemove', (event) => {
    const p = toCanvas(event);
    mouse.x = p.x;
    mouse.y = p.y;
  });
  canvas.addEventListener('mousedown', (event) => {
    const p = toCanvas(event);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.down = true;
    mouse.clicked = p;
  });
  window.addEventListener('mouseup', () => { mouse.down = false; });
  canvas.addEventListener('touchstart', (event) => {
    const t = event.touches[0];
    const p = toCanvas(t);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.down = true;
    mouse.clicked = p;
    event.preventDefault();
  }, { passive: false });
  canvas.addEventListener('touchend', () => { mouse.down = false; });

  function consumePress(key) {
    const i = pressed.indexOf(key);
    if (i < 0) return false;
    pressed.splice(i, 1);
    return true;
  }

  function consumeAnyPress(keys) {
    for (const key of keys) if (consumePress(key)) return true;
    return false;
  }

  function consumeClick() {
    const click = mouse.clicked;
    mouse.clicked = null;
    return click;
  }

  // The driver's input for one simulation step. Keyboard wins; the
  // mouse assist only fills in when no steering key is held.
  function driveInput() {
    const left = held.has('a') || held.has('arrowleft');
    const right = held.has('d') || held.has('arrowright');
    const up = held.has('w') || held.has('arrowup');
    const down = held.has('s') || held.has('arrowdown');
    let steer = (right ? 1 : 0) - (left ? 1 : 0);
    if (steer === 0 && mouse.down) {
      const offset = (mouse.x - view.w / 2) / (view.w / 2);
      steer = Math.max(-1, Math.min(1, offset * 1.6));
    }
    return {
      throttle: up || mouse.down ? 1 : 0,
      brake: down ? 1 : 0,
      steer,
      drift: held.has(' '),
      nitro: held.has('shift'),
    };
  }

  return { held, mouse, consumePress, consumeAnyPress, consumeClick, driveInput };
}

export function insideButton(point, button) {
  return point && point.x >= button.x && point.x <= button.x + button.w && point.y >= button.y && point.y <= button.y + button.h;
}
