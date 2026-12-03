// Synthesized race audio: a two-oscillator engine whose pitch follows
// road speed, countdown beeps, contact thuds, drift hiss and a podium
// fanfare. Everything is generated with WebAudio; the context starts
// on the first user gesture and M mutes the master gain.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let muted = false;

  function unlock() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(filter);
    engineOsc2.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
    engineOsc2.start();
  }

  function setEngine(speedRatio, throttle, nitro) {
    if (!ctx || !engineOsc) return;
    const t = ctx.currentTime;
    const base = 55 + speedRatio * 165 + (nitro ? 26 : 0);
    engineOsc.frequency.setTargetAtTime(base, t, 0.05);
    engineOsc2.frequency.setTargetAtTime(base * 1.5 + 3, t, 0.05);
    engineGain.gain.setTargetAtTime(0.02 + throttle * 0.05 + speedRatio * 0.03, t, 0.08);
  }

  function stopEngine() {
    if (!ctx || !engineGain) return;
    engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
  }

  function tone(freq, dur, type, gain, delay) {
    if (!ctx) return;
    const t0 = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain || 0.16, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noise(dur, gain, freq) {
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let noiseState = 22222;
    for (let i = 0; i < len; i++) {
      noiseState = (noiseState * 1103515245 + 12345) & 0x7fffffff;
      data[i] = ((noiseState / 0x7fffffff) * 2 - 1) * (1 - i / len);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq || 800;
    const g = ctx.createGain();
    g.gain.value = gain || 0.2;
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(t0);
  }

  return {
    unlock,
    setEngine,
    stopEngine,
    beep() { tone(440, 0.14, 'square', 0.12); },
    go() { tone(880, 0.34, 'square', 0.16); tone(1320, 0.3, 'sine', 0.08, 0.02); },
    bump() { noise(0.12, 0.3, 300); tone(90, 0.12, 'sine', 0.22); },
    scrape() { noise(0.09, 0.12, 2400); },
    drift() { noise(0.07, 0.045, 1500); },
    lap() { tone(660, 0.12, 'triangle', 0.14); tone(990, 0.16, 'triangle', 0.12, 0.09); },
    fanfare() {
      [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.16, i * 0.13));
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    get muted() { return muted; },
  };
}
