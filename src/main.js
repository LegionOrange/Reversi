import {
  BLACK, WHITE, EMPTY,
  createInitialBoard, applyMove, validMoves, isValidMove,
  isGameOver, winner, countDiscs, finalScore, opponent,
} from './othello.js';
import { chooseMove } from './ai.js';
import { createView } from './scene3d.js';
import { createView2D } from './view2d.js';
import { THEMES, THEME_ORDER } from './themes.js';
import * as store from './store.js';
import { t, getLang, setLang } from './i18n.js';
import * as ui from './ui.js';

const { $, $$ } = ui;

const ACCENT2 = { classic: '#f0c869', western: '#ffb46b', cyberpunk: '#00e5ff', tron: '#ff2d78', mistral: '#ffd800', '2d': '#a7f3d0' };
const AI_TIME = { easy: 60, medium: 300, hard: 900, impossible: 2200 };

const settings = store.loadSettings();

function webgl2ok() {
  try {
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  } catch {
    return false;
  }
}

function mark3dCards(ok) {
  $$('#theme-row .card').forEach((c) => {
    if (c.dataset.theme === '2d') return;
    c.classList.toggle('off', !ok);
    c.title = ok ? '' : '3D requires WebGL2 (enable it / disable Low Power Mode)';
  });
}

const viewOpts = {
  onCellClick: (cell) => onCellClick(cell),
  onCellHover: () => {},
  onCameraChange: (mode) => {
    $$('.cam-btn').forEach((b) => b.classList.toggle('active', b.dataset.cam === mode));
  },
};
let view3d = null;
let view2d = null;
let activeView = null;
const view = new Proxy({}, {
  get: (_, p) => {
    if (!activeView) return () => {};
    const v = activeView[p];
    return typeof v === 'function' ? v.bind(activeView) : v;
  },
});

let board = createInitialBoard();
let turn = BLACK;
let humanColor = settings.color === WHITE ? WHITE : BLACK;
let difficulty = settings.difficulty;
let busy = false;
let gameOver = true;
let gameInProgress = false;

function showMenu() {
  $('#btn-resume').classList.toggle('hidden', !(gameInProgress && !gameOver));
  $('#menu').classList.remove('hidden');
}

function applyCssTheme(name) {
  const t = THEMES[name];
  if (!t) return;
  const root = document.documentElement;
  root.style.setProperty('--accent', t.accentCss);
  root.style.setProperty('--accent-2', ACCENT2[name] || t.accentCss);
  root.style.setProperty('--bg', '#' + t.bg.toString(16).padStart(6, '0'));
  root.style.setProperty('--panel', t.panelCss);
  root.style.setProperty('--text', t.textCss);
  root.style.setProperty('--muted', t.mutedCss);
  $('#meta-theme-color').setAttribute('content', '#' + t.bg.toString(16).padStart(6, '0'));
  document.body.dataset.theme = name;
  const icon = $('#turn-icon');
  if (icon) icon.style.background = `linear-gradient(135deg, ${t.accentCss}, ${ACCENT2[name] || t.accentCss})`;
}

function setTheme(name, animate = true) {
  if (!THEMES[name]) name = 'classic';
  if (name !== '2d' && !view3d) {
    try {
      if (!webgl2ok()) throw new Error('WebGL2 stöds inte/är avstängt på denna enhet (t.ex. lågenergiläge)');
      view3d = createView($('#scene'), viewOpts);
    } catch (e) {
      console.error('3D-vy kunde inte skapas, faller tillbaka till 2D:', e);
      window.__showErr?.('3D ej tillgänglig: ' + (e && e.message ? e.message : e));
      name = '2d';
      mark3dCards(false);
    }
  }
  if (name !== '2d' && !view3d) name = '2d';
  if (name !== '2d') mark3dCards(true);
  applyCssTheme(name);
  document.body.dataset.view = name === '2d' ? '2d' : '3d';
  settings.theme = name;
  store.saveSettings(settings);
  ui.selectCard('#theme-row', name, 'theme');
  const cam = settings.camera || 'player';
  if (name === '2d') {
    if (!view2d) view2d = createView2D($('#scene2d'), viewOpts);
    if (view3d) view3d.stop();
    $('#scene').classList.add('hidden');
    $('#scene2d').classList.remove('hidden');
    activeView = view2d;
    view2d.resize();
    view2d.setBoard(board);
    view2d.start();
    view2d.goToPreset(cam === 'sweep' ? 'top' : cam);
  } else {
    if (!view3d) view3d = createView($('#scene'), viewOpts);
    if (view2d) view2d.stop();
    $('#scene2d').classList.add('hidden');
    $('#scene').classList.remove('hidden');
    activeView = view3d;
    view3d.resize();
    view3d.setTheme(name, animate);
    view3d.setBoard(board);
    view3d.start();
    view3d.goToPreset(cam);
  }
}

/* ---------- AI via Web Worker (fallback: huvudtråd) ---------- */
let worker = null;
let workerBroken = false;
let reqId = 0;
const pending = new Map();

function getWorker() {
  if (workerBroken) return null;
  if (!worker) {
    try {
      worker = new Worker('./src/ai-worker.js', { type: 'module' });
      worker.onmessage = (e) => {
        const { id, move } = e.data;
        const res = pending.get(id);
        if (res) {
          pending.delete(id);
          res(move);
        }
      };
      worker.onerror = () => {
        workerBroken = true;
        for (const res of pending.values()) res(-1);
        pending.clear();
      };
    } catch {
      workerBroken = true;
      return null;
    }
  }
  return worker;
}

function requestAiMove(b, color, diff) {
  return new Promise((resolve) => {
    const w = getWorker();
    if (w) {
      const id = ++reqId;
      pending.set(id, resolve);
      w.postMessage({ id, board: Array.from(b), color, difficulty: diff, timeMs: AI_TIME[diff] ?? 500 });
      setTimeout(() => {
        if (pending.has(id)) {
          pending.delete(id);
          resolve(chooseMove(b, color, diff, { timeMs: 300 }));
        }
      }, (AI_TIME[diff] ?? 500) + 4000);
    } else {
      setTimeout(() => resolve(chooseMove(b, color, diff, { timeMs: AI_TIME[diff] ?? 500 })), 30);
    }
  });
}

/* ---------- Spel­flöde ---------- */
function updateHud() {
  const { black, white } = countDiscs(board);
  ui.setScores(black, white);
  const isHuman = turn === humanColor;
  ui.setTurn(turn, turn === humanColor ? t('turn_you') : t('turn_ai'), isHuman);
  const human = humanColor === BLACK ? black : white;
  const ai = humanColor === BLACK ? white : black;
  const losingBadly = gameInProgress && !gameOver && ai - human >= 8;
  $('#btn-rage').classList.toggle('hidden', !losingBadly);
}

let rageQuitted = false;

async function rageQuit() {
  if (gameOver || !gameInProgress) return;
  rageQuitted = true;
  store.addRageQuit();
  busy = true;
  view.setInputEnabled(false);
  ui.banner(t('rage_banner'), true);
  view.rageQuitBurst();
  await new Promise((r) => setTimeout(r, 1600));
  endGame();
}

let passTimer = null;

async function playTurn() {
  if (gameOver) return;
  if (isGameOver(board)) {
    endGame();
    return;
  }
  const moves = validMoves(board, turn);
  if (moves.length === 0) {
    ui.banner(t('passes', { color: ui.colorName(turn) }));
    turn = opponent(turn);
    clearTimeout(passTimer);
    passTimer = setTimeout(playTurn, 1200);
    return;
  }
  updateHud();
  if (turn === humanColor) {
    busy = false;
    view.setValidMoves(moves);
    view.setInputEnabled(true);
  } else {
    busy = true;
    view.clearMarkers();
    view.setInputEnabled(false);
    ui.banner(t('thinking'), true);
    await new Promise((r) => setTimeout(r, 450));
    const move = await requestAiMove(board, turn, difficulty);
    ui.hideBanner();
    if (move === -1 || !isValidMove(board, move, turn)) {
      turn = opponent(turn);
      playTurn();
      return;
    }
    await doMove(move, turn);
  }
}

async function doMove(cell, color) {
  busy = true;
  view.setInputEnabled(false);
  view.clearMarkers();
  const res = applyMove(board, cell, color);
  board = res.board;
  view.setLastMove(cell);
  await view.playMove(cell, color, res.flips);
  updateHud();
  turn = opponent(color);
  if (isGameOver(board)) {
    endGame();
    return;
  }
  await playTurn();
}

function onCellClick(cell) {
  if (busy || gameOver || turn !== humanColor) return;
  if (!isValidMove(board, cell, turn)) {
    ui.toast(t('invalid'));
    return;
  }
  doMove(cell, turn);
}

function startGame() {
  rageQuitted = false;
  humanColor = ui.getCardValue('#color-row', 'color') === '2' ? WHITE : BLACK;
  difficulty = ui.getCardValue('#difficulty-row', 'difficulty') || 'hard';
  const theme = ui.getCardValue('#theme-row', 'theme') || 'classic';
  settings.difficulty = difficulty;
  settings.color = humanColor;
  store.saveSettings(settings);
  setTheme(theme, false);

  $('#menu').classList.add('hidden');
  $('#gameover').classList.add('hidden');
  document.body.classList.add('playing');

  clearTimeout(passTimer);
  board = createInitialBoard();
  turn = BLACK;
  gameOver = false;
  gameInProgress = true;
  busy = true;
  view.setInputEnabled(false);
  view.clearMarkers();
  view.newGame().then(() => {
    updateHud();
    playTurn();
  });
  ui.toast(`${t('level')}: ${ui.difficultyLabel(difficulty)} • ${t('theme_lbl')}: ${ui.themeLabel(theme)} • ${ui.colorName(humanColor)}`);
}

function endGame() {
  gameOver = true;
  gameInProgress = false;
  busy = false;
  clearTimeout(passTimer);
  view.clearMarkers();
  view.setInputEnabled(false);
  updateHud();
  const fs = finalScore(board);
  const w = fs.winner;
  const human = humanColor === BLACK ? fs.black : fs.white;
  const ai = humanColor === BLACK ? fs.white : fs.black;

  if (w === humanColor) view.celebrate(humanColor);

  const humanWon = w === humanColor;
  const draw = w === EMPTY;
  $('#go-title').textContent = rageQuitted ? t('go_rage') : draw ? t('go_draw') : humanWon ? t('go_won') : t('go_lost');
  $('#go-score').textContent = `${human} – ${ai}`;
  $('#go-detail').textContent =
    `${ui.colorName(humanColor)} ${human} – ${ai} ${ui.colorName(opponent(humanColor))} • ` +
    `${t('level')}: ${ui.difficultyLabel(difficulty)} • ${t('theme_lbl')}: ${ui.themeLabel(view.getTheme())}` +
    (rageQuitted ? ` • ${t('rage_count', { n: store.getRageQuits() })}` : '');
  $('#go-name').value = store.getPlayerName();
  const saveBtn = $('#btn-save-score');
  saveBtn.disabled = false;
  saveBtn.textContent = t('go_save');

  $('#gameover').classList.remove('hidden');

  if (store.getPlayerName()) saveScore(human, ai, false);
}

function saveScore(player, ai, manual) {
  const name = ($('#go-name').value || '').trim() || t('player');
  store.setPlayerName(name);
  store.addScore({
    name,
    difficulty,
    theme: view.getTheme(),
    playerColor: humanColor,
    player,
    ai,
    rageQuit: rageQuitted,
  });
  if (manual) ui.toast(t('saved'));
  const saveBtn = $('#btn-save-score');
  saveBtn.disabled = true;
  saveBtn.textContent = t('go_saved');
}

/* ---------- Poänglista ---------- */
let lbFilter = 'all';
function openLeaderboard() {
  renderLb();
  $('#leaderboard').classList.remove('hidden');
}
function renderLb() {
  ui.renderLeaderboard(store.topScores(lbFilter, 10), store.getPlayerName());
  ui.selectCard('#lb-filter', lbFilter, 'lb');
}

/* ---------- Koppling ---------- */
function wire() {
  $$('#difficulty-row .card').forEach((c) =>
    c.addEventListener('click', () => {
      ui.selectCard('#difficulty-row', c.dataset.difficulty, 'difficulty');
      settings.difficulty = c.dataset.difficulty;
      store.saveSettings(settings);
    })
  );
  $$('#theme-row .card').forEach((c) =>
    c.addEventListener('click', () => {
      try {
        setTheme(c.dataset.theme, true);
      } catch (e) {
        console.error(e);
        window.__showErr?.('theme: ' + (e && e.message ? e.message : e));
      }
    })
  );
  $$('#color-row .card').forEach((c) =>
    c.addEventListener('click', () => {
      ui.selectCard('#color-row', c.dataset.color, 'color');
      settings.color = Number(c.dataset.color);
      store.saveSettings(settings);
    })
  );

  $('#btn-start').addEventListener('click', startGame);
  $('#btn-leaderboard').addEventListener('click', openLeaderboard);
  $('#btn-quick-menu').addEventListener('click', showMenu);

  const RAGE_HOLD_MS = 3000;
  let rageHoldFrame = null;
  let rageHoldStart = 0;
  let rageVibTimer = null;
  const rageBtn = $('#btn-rage');
  const rageProg = $('#rage-progress');
  function rageCancelHold() {
    if (rageHoldFrame) cancelAnimationFrame(rageHoldFrame);
    if (rageVibTimer) clearInterval(rageVibTimer);
    rageHoldFrame = null;
    rageVibTimer = null;
    rageBtn.style.transform = '';
    if (rageProg) rageProg.style.width = '0%';
  }
  function rageStartHold(e) {
    if (gameOver || !gameInProgress) return;
    e.preventDefault();
    rageCancelHold();
    rageHoldStart = performance.now();
    const step = () => {
      const k = Math.min(1, (performance.now() - rageHoldStart) / RAGE_HOLD_MS);
      if (rageProg) rageProg.style.width = k * 100 + '%';
      rageBtn.style.transform = `scale(${1 + k * 0.28})`;
      if (k >= 1) {
        rageCancelHold();
        if (navigator.vibrate) navigator.vibrate([120, 60, 240]);
        rageQuit();
        return;
      }
      rageHoldFrame = requestAnimationFrame(step);
    };
    rageHoldFrame = requestAnimationFrame(step);
    if (navigator.vibrate) rageVibTimer = setInterval(() => navigator.vibrate(45), 160);
  }
  rageBtn.addEventListener('pointerdown', rageStartHold);
  rageBtn.addEventListener('pointerup', rageCancelHold);
  rageBtn.addEventListener('pointerleave', rageCancelHold);
  rageBtn.addEventListener('pointercancel', rageCancelHold);
  rageBtn.addEventListener('contextmenu', (e) => e.preventDefault());
  const langBtn = $('#btn-lang');
  const paintLangBtn = () => { $('#lang-label').textContent = getLang() === 'en' ? 'SV' : 'EN'; };
  paintLangBtn();
  langBtn.addEventListener('click', () => {
    const next = getLang() === 'en' ? 'sv' : 'en';
    settings.lang = next;
    store.saveSettings(settings);
    setLang(next);
    paintLangBtn();
    updateHud();
  });
  $('#btn-resume').addEventListener('click', () => $('#menu').classList.add('hidden'));

  $('#btn-again').addEventListener('click', startGame);
  $('#btn-go-menu').addEventListener('click', () => {
    $('#gameover').classList.add('hidden');
    showMenu();
  });
  $('#btn-go-board').addEventListener('click', () => {
    $('#gameover').classList.add('hidden');
    openLeaderboard();
  });
  $('#btn-save-score').addEventListener('click', () => {
    const fs = finalScore(board);
    const human = humanColor === BLACK ? fs.black : fs.white;
    const ai = humanColor === BLACK ? fs.white : fs.black;
    saveScore(human, ai, true);
  });
  $('#go-name').addEventListener('change', () => {
    store.setPlayerName($('#go-name').value.trim());
  });

  $$('#lb-filter .card').forEach((c) =>
    c.addEventListener('click', () => {
      lbFilter = c.dataset.lb;
      renderLb();
    })
  );
  $('#btn-lb-close').addEventListener('click', () => $('#leaderboard').classList.add('hidden'));
  $('#btn-lb-clear').addEventListener('click', () => {
    if (confirm(t('lb_clear_confirm'))) {
      store.clearLeaderboard();
      renderLb();
    }
  });

  $$('.cam-btn').forEach((b) =>
    b.addEventListener('click', () => {
      if (document.body.dataset.view === '2d') return;
      view.goToPreset(b.dataset.cam);
      settings.camera = b.dataset.cam;
      store.saveSettings(settings);
    })
  );

  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    $('#btn-install').classList.remove('hidden');
  });
  $('#btn-install').addEventListener('click', async () => {
    if (!deferredPrompt) {
      ui.toast(t('install_hint'));
      return;
    }
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    $('#btn-install').classList.add('hidden');
  });
  if (window.matchMedia('(display-mode: standalone)').matches) {
    $('#btn-install').classList.add('hidden');
  }

  $('#scene').addEventListener('contextmenu', (e) => e.preventDefault());

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) view.resize();
  });
}

function init() {
  setLang(settings.lang || 'en');
  ui.selectCard('#difficulty-row', settings.difficulty, 'difficulty');
  ui.selectCard('#theme-row', settings.theme, 'theme');
  ui.selectCard('#color-row', settings.color, 'color');
  try {
    setTheme(settings.theme, false);
  } catch (e) {
    console.error('setTheme misslyckades, försöker 2D:', e);
    window.__showErr?.('init: ' + (e && e.message ? e.message : e));
    try { setTheme('2d', false); } catch (e2) { console.error(e2); }
  }
  mark3dCards(webgl2ok());
  wire();
  updateHud();
  try {
    view.goToPreset(settings.camera in { top: 1, player: 1, opponent: 1, sweep: 1 } ? settings.camera : 'player');
    view.setInputEnabled(false);
    view.setBoard(board);
    view.start();
  } catch (e) {
    console.error('vy kunde inte startas:', e);
  }

  setInterval(() => {
    if (gameInProgress && !gameOver && !busy && isGameOver(board)) endGame();
  }, 1500);

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
}

init();
