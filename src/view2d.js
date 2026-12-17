import { SIZE, BLACK, WHITE, EMPTY, createInitialBoard, idx, rowOf, colOf } from './othello.js';
import { THEMES } from './themes.js';
import { TweenManager, Ease } from './tween.js';

const css = (hex) => '#' + hex.toString(16).padStart(6, '0');

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export function createView2D(canvas, opts = {}) {
  const ctx = canvas.getContext('2d');
  const tweens = new TweenManager();
  const theme = THEMES['2d'];

  const discs = new Map();
  const flyers = [];
  const parts = [];
  let markers = new Set();
  let lastMove = -1;
  let hoverCell = -1;
  let inputEnabled = true;
  let camMode = 'top';
  let zoom = 1;
  let panX = 0;
  let panY = 0;
  let baseZoom = 1;
  let sweep = false;
  let running = false;
  let lastT = 0;
  let animTime = 0;

  function tweenP(o) {
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        o.onComplete?.();
        resolve();
      };
      tweens.add({ ...o, onComplete: done });
      setTimeout(done, (o.dur ?? 0.4) * 1000 + 2500);
    });
  }

  function resize() {
    const dpr = 1;
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function cellSize() {
    const w = canvas.clientWidth || 400;
    const h = canvas.clientHeight || 600;
    return Math.min(w, h) / 10.2;
  }
  function boardOrigin() {
    const w = canvas.clientWidth || 400;
    const h = canvas.clientHeight || 600;
    const s = cellSize();
    return { cx: w / 2 + panX, cy: h / 2 + panY + s * 0.4, s };
  }
  function cellXY(i) {
    const { cx, cy, s } = boardOrigin();
    return { x: cx + (colOf(i) - 3.5) * s, y: cy + (rowOf(i) - 3.5) * s, s };
  }
  function hitTest(px, py) {
    const w = canvas.clientWidth || 400;
    const h = canvas.clientHeight || 600;
    const { cx, cy, s } = boardOrigin();
    const c = Math.floor((px - cx) / (s * zoom) + 3.5);
    const r = Math.floor((py - cy) / (s * zoom) + 3.5);
    if (r < 0 || r >= SIZE || c < 0 || c >= SIZE) return -1;
    return idx(r, c);
  }

  function burstAt(i, n = 14, power = 160) {
    const { x, y, s } = cellXY(i);
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const sp = power * (0.4 + Math.random() * 0.8);
      parts.push({
        x, y: y - s * 0.2,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - power * 0.5,
        life: 0.7 + Math.random() * 0.5,
        max: 1.2,
        r: 2.5 + Math.random() * 3.5,
        color: css(theme.particle[(Math.random() * theme.particle.length) | 0]),
      });
    }
  }

  async function playMove(i, color, flips) {
    discs.set(i, { color, sx: 0.01, sy: 0.01, pop: 0 });
    await tweenP({
      dur: 0.32,
      onUpdate: (k) => {
        const d = discs.get(i);
        if (d) {
          d.sx = Ease.outBack(k);
          d.sy = Ease.outBack(k);
        }
      },
    });
    const r = rowOf(i);
    const c = colOf(i);
    const isCorner = (r === 0 || r === 7) && (c === 0 || c === 7);
    const isEdge = r === 0 || r === 7 || c === 0 || c === 7;
    burstAt(i, isCorner ? 42 : isEdge ? 28 : 16, isCorner ? 280 : 190);
    if (flips.length >= 5) burstAt(idx(3, 3), 34, 320);
    const jobs = flips.map((f, k) =>
      (async () => {
        await wait(k * 75);
        const d = discs.get(f);
        if (!d) return;
        const from = d.color;
        await tweenP({
          dur: 0.34,
          onUpdate: (k2, raw) => {
            d.sy = Math.max(0.02, Math.abs(Math.cos(raw * Math.PI)));
            d.color = raw < 0.5 ? from : color;
            d.pop = Math.sin(raw * Math.PI);
          },
        });
        burstAt(f, 8, 110);
      })()
    );
    await Promise.all(jobs);
    await wait(120);
  }

  function newGame() {
    discs.clear();
    flyers.length = 0;
    markers = new Set();
    lastMove = -1;
    const b = createInitialBoard();
    const jobs = [];
    for (let i = 0; i < SIZE * SIZE; i++) {
      if (b[i] !== EMPTY) {
        discs.set(i, { color: b[i], sx: 0.01, sy: 0.01, pop: 0 });
        jobs.push(
          tweenP({
            dur: 0.3,
            delay: i * 0.06,
            onUpdate: (k) => {
              const d = discs.get(i);
              if (d) {
                d.sx = Ease.outBack(k);
                d.sy = Ease.outBack(k);
              }
            },
          })
        );
      }
    }
    return Promise.all(jobs);
  }

  function setBoard(board) {
    discs.clear();
    flyers.length = 0;
    for (let i = 0; i < SIZE * SIZE; i++) {
      if (board[i] !== EMPTY) discs.set(i, { color: board[i], sx: 1, sy: 1, pop: 0 });
    }
  }

  function rageQuitBurst() {
    for (const [i, d] of discs) {
      const { x, y, s } = cellXY(i);
      flyers.push({
        x, y,
        vx: (x - (canvas.clientWidth || 400) / 2) * 0.012 + (Math.random() - 0.5) * 260,
        vy: -260 - Math.random() * 320,
        rot: 0,
        vr: (Math.random() - 0.5) * 14,
        life: 2.4,
        color: d.color,
        r: s * 0.42,
      });
      burstAt(i, 10, 200);
    }
    discs.clear();
    markers = new Set();
  }

  function celebrate() {
    for (let i = 0; i < SIZE * SIZE; i += 2) burstAt(i, 6, 260);
  }

  const PRESETS = {
    top: { zoom: 1, panY: 0 },
    player: { zoom: 1.06, panY: 30 },
    opponent: { zoom: 1.06, panY: -30 },
    sweep: { zoom: 1, panY: 0 },
  };
  function goToPreset(name) {
    const p = PRESETS[name];
    if (!p) return;
    camMode = name;
    sweep = name === 'sweep';
    baseZoom = p.zoom;
    const from = { zoom, panY };
    tweens.add({
      dur: 0.8,
      ease: Ease.inOutCubic,
      onUpdate: (k) => {
        zoom = from.zoom + (p.zoom - from.zoom) * k;
        panY = from.panY + (p.panY - from.panY) * k;
      },
    });
    opts.onCameraChange?.(camMode);
  }

  const pointers = new Map();
  let downInfo = null;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    downInfo = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 };
  });
  canvas.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) {
      if (e.pointerType === 'mouse' && inputEnabled) {
        const r = canvas.getBoundingClientRect();
        const cell = hitTest(e.clientX - r.left, e.clientY - r.top);
        setHover(cell);
        opts.onCellHover?.(cell);
      }
      return;
    }
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (downInfo) downInfo.moved += Math.abs(dx) + Math.abs(dy);
    if (downInfo && downInfo.moved > 8) {
      panX += dx;
      panY += dy;
      sweep = false;
      camMode = 'custom';
      opts.onCameraChange?.(camMode);
    }
  });
  canvas.addEventListener('pointerup', (e) => {
    const wasTap = downInfo && downInfo.moved <= 8 && performance.now() - downInfo.t < 500;
    pointers.delete(e.pointerId);
    downInfo = null;
    if (wasTap && inputEnabled) {
      const r = canvas.getBoundingClientRect();
      const cell = hitTest(e.clientX - r.left, e.clientY - r.top);
      if (cell >= 0) opts.onCellClick?.(cell);
    }
  });
  canvas.addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId); downInfo = null; });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoom = Math.min(2.6, Math.max(0.55, zoom * (1 + e.deltaY * 0.0011)));
    if (sweep) {
      sweep = false;
      camMode = 'custom';
      opts.onCameraChange?.(camMode);
    }
  }, { passive: false });

  function setHover(cell) {
    hoverCell = cell;
  }
  function setValidMoves(list) {
    markers = new Set(list);
  }
  function clearMarkers() {
    markers = new Set();
  }
  function setLastMove(i) {
    lastMove = i ?? -1;
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawDisc(x, y, r, d) {
    const sx = d.sx ?? 1;
    const sy = Math.max(0.06, d.sy ?? 1);
    const pop = d.pop ?? 0;
    ctx.save();
    ctx.translate(x, y - pop * r * 0.9);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(x - x + 0, pop * r * 0.9 + r * 0.16, r * 0.9, r * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.scale(sx, sy);
    const face = d.color === BLACK ? css(theme.discBlack) : css(theme.discWhite);
    const edge = css(theme.discSide);
    ctx.fillStyle = edge;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.15, 0, 0, r * 0.95);
    g.addColorStop(0, d.color === BLACK ? '#3a3f4a' : '#ffffff');
    g.addColorStop(1, face);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function draw() {
    const w = canvas.clientWidth || 400;
    const h = canvas.clientHeight || 600;
    const bg = ctx.createRadialGradient(w / 2, h * 0.38, 40, w / 2, h * 0.45, Math.max(w, h) * 0.85);
    bg.addColorStop(0, css(theme.bg));
    bg.addColorStop(0.55, css(theme.bg));
    bg.addColorStop(1, '#000000');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    if (sweep) zoom = baseZoom * (1 + Math.sin(animTime * 0.9) * 0.045);

    ctx.save();
    const { cx, cy, s } = boardOrigin();
    ctx.translate(cx, cy);
    ctx.scale(zoom, zoom);
    ctx.translate(-cx, -cy);

    const boardS = s * SIZE;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = s * 0.9;
    ctx.shadowOffsetY = s * 0.35;
    roundRect(cx - boardS / 2 - s * 0.55, cy - boardS / 2 - s * 0.75, boardS + s * 1.1, boardS + s * 1.5, s * 0.4);
    ctx.fillStyle = css(theme.frame);
    ctx.fill();
    ctx.restore();
    roundRect(cx - boardS / 2 - s * 0.55, cy - boardS / 2 - s * 0.75, boardS + s * 1.1, boardS + s * 1.5, s * 0.4);
    const frameG = ctx.createLinearGradient(0, cy - boardS / 2, 0, cy + boardS / 2 + s * 0.75);
    frameG.addColorStop(0, css(theme.frameEdge));
    frameG.addColorStop(1, css(theme.frame));
    ctx.fillStyle = frameG;
    ctx.fill();
    ctx.strokeStyle = css(theme.frameEdge);
    ctx.lineWidth = 2;
    ctx.stroke();

    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const x = cx + (c - 3.5) * s;
        const y = cy + (r - 3.5) * s;
        roundRect(x - s / 2 + 1.5, y - s / 2 + 1.5, s - 3, s - 3, s * 0.12);
        ctx.fillStyle = css((r + c) % 2 === 0 ? theme.tileTop : theme.tileAlt);
        ctx.fill();
      }
    }

    ctx.fillStyle = css(theme.labelColor);
    ctx.font = `${Math.round(s * 0.32)}px -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let c = 0; c < SIZE; c++) ctx.fillText('ABCDEFGH'[c], cx + (c - 3.5) * s, cy - boardS / 2 - s * 0.38);
    for (let r = 0; r < SIZE; r++) ctx.fillText(String(r + 1), cx - boardS / 2 - s * 0.38, cy + (r - 3.5) * s);

    if (hoverCell >= 0 && inputEnabled) {
      const { x, y } = cellXY(hoverCell);
      ctx.fillStyle = css(theme.hover);
      ctx.globalAlpha = 0.22;
      roundRect(x - s / 2 + 1.5, y - s / 2 + 1.5, s - 3, s - 3, s * 0.12);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    for (const m of markers) {
      const { x, y } = cellXY(m);
      const pulse = 1 + Math.sin(animTime * 4.2 + m) * 0.14;
      ctx.strokeStyle = css(theme.marker);
      ctx.globalAlpha = 0.55 + Math.sin(animTime * 4.2) * 0.3;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, s * 0.3 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    if (lastMove >= 0) {
      const { x, y } = cellXY(lastMove);
      ctx.strokeStyle = css(theme.lastMove);
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(x, y, s * 0.46, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (const [i, d] of discs) {
      const { x, y } = cellXY(i);
      drawDisc(x, y, s * 0.42, d);
    }

    for (const f of flyers) {
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot);
      ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
      drawDisc(0, 0, f.r, { color: f.color, sx: 1, sy: 1, pop: 0 });
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    for (const p of parts) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function loop(t) {
    if (!running) return;
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (t - lastT) / 1000 || 0.016);
    lastT = t;
    animTime += dt;
    tweens.update(dt);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= dt;
      if (p.life <= 0) {
        parts.splice(i, 1);
        continue;
      }
      p.vy += 620 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (let i = flyers.length - 1; i >= 0; i--) {
      const f = flyers[i];
      f.life -= dt;
      f.vy += 900 * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.rot += f.vr * dt;
      if (f.life <= 0) flyers.splice(i, 1);
    }
    draw();
  }

  resize();
  window.addEventListener('resize', resize);

  return {
    start() {
      if (running) return;
      running = true;
      lastT = performance.now();
      requestAnimationFrame(loop);
    },
    stop() {
      running = false;
    },
    resize,
    setTheme() {},
    getTheme: () => '2d',
    setQuality() {},
    setReflectMode() {},
    setReducedMotion() {},
    isDesktop: () => false,
    newGame,
    setBoard,
    playMove,
    setValidMoves,
    clearMarkers,
    setLastMove,
    setHover,
    burstAt,
    celebrate,
    rageQuitBurst,
    goToPreset,
    getCameraMode: () => camMode,
    setInputEnabled: (v) => {
      inputEnabled = v;
      if (!v) setHover(-1);
    },
  };
}
