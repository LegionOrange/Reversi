export const Ease = {
  linear: (t) => t,
  inCubic: (t) => t * t * t,
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t) => {
    const c = 1.70158;
    return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
  },
  outBounce: (t) => {
    const n = 7.5625;
    const d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  },
  outElastic: (t) => {
    if (t === 0 || t === 1) return t;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
  },
};

export class Tween {
  constructor({ dur = 0.5, ease = Ease.inOutCubic, onUpdate, onComplete, delay = 0 }) {
    this.dur = dur;
    this.ease = ease;
    this.onUpdate = onUpdate;
    this.onComplete = onComplete;
    this.delay = delay;
    this.t = -delay;
    this.done = false;
  }
  update(dt) {
    if (this.done) return true;
    this.t += dt;
    if (this.t < 0) return false;
    const k = this.dur <= 0 ? 1 : Math.min(1, this.t / this.dur);
    this.onUpdate?.(this.ease(k), k);
    if (k >= 1) {
      this.done = true;
      this.onComplete?.();
      return true;
    }
    return false;
  }
}

export class TweenManager {
  constructor() {
    this.tweens = new Set();
  }
  add(opts) {
    const t = new Tween(opts);
    this.tweens.add(t);
    return t;
  }
  update(dt) {
    for (const t of this.tweens) {
      if (t.update(dt)) this.tweens.delete(t);
    }
  }
  clear() {
    this.tweens.clear();
  }
  get size() {
    return this.tweens.size;
  }
}
