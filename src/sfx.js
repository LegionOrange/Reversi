/* Proceduralla ljudeffekter via WebAudio — inga ljudfiler behövs.
   Fungerar tyst (no-op) utan AudioContext (t.ex. i Node-tester). */

let ctx = null;
let muted = false;

export function setMuted(m) { muted = !!m; }
export function isMuted() { return muted; }

function ac() {
  if (muted) return null;
  try {
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return null;
    if (!ctx) ctx = new AC();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq, dur, { type = 'sine', gain = 0.15, when = 0, slide = 0 } = {}) {
  const a = ac();
  if (!a) return;
  try {
    const t0 = a.currentTime + when;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(a.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  } catch {
    /* tyst */
  }
}

export const sfx = {
  click: () => tone(660, 0.05, { type: 'triangle', gain: 0.08 }),
  place: () => {
    tone(210, 0.1, { type: 'sine', gain: 0.24, slide: -90 });
    tone(880, 0.05, { type: 'triangle', gain: 0.1, when: 0.02 });
  },
  flip: (n = 1) => {
    const k = Math.min(n, 6);
    for (let i = 0; i < k; i++) tone(500 + i * 80, 0.05, { type: 'square', gain: 0.045, when: i * 0.035 });
  },
  invalid: () => tone(140, 0.16, { type: 'sawtooth', gain: 0.1, slide: -40 }),
  pass: () => tone(300, 0.14, { type: 'sine', gain: 0.1, slide: 120 }),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, { type: 'triangle', gain: 0.13, when: i * 0.09 })),
  lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.18, { type: 'triangle', gain: 0.11, when: i * 0.1 })),
  draw: () => {
    tone(440, 0.15, { type: 'triangle', gain: 0.11 });
    tone(440, 0.15, { type: 'triangle', gain: 0.11, when: 0.18 });
  },
  rage: () => {
    tone(90, 0.5, { type: 'sawtooth', gain: 0.18, slide: -50 });
    tone(60, 0.6, { type: 'square', gain: 0.1, when: 0.05, slide: -30 });
  },
};
