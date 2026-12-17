import {
  BLACK, WHITE, EMPTY,
  createInitialBoard, applyMove, validMoves, isValidMove,
  isGameOver, winner, countDiscs, finalScore, opponent, squareName, cloneBoard,
} from './othello.js';
import { chooseMove } from './ai.js';
import { sfx, setMuted } from './sfx.js';
import { createView } from './scene3d.js';
import { createView2D } from './view2d.js';
import { THEMES, THEME_ORDER } from './themes.js';
import * as store from './store.js';
import { t, getLang, setLang } from './i18n.js';
import * as ui from './ui.js';
import * as mp from './mp.js';
import { tokenFromUrl } from './mpcodec.js';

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

/* Multiplayer-lage */
let mode = 'ai'; // 'ai' | 'mp' | 'local' | 'demo'
let mpSession = null;
let mpInvite = null; // vagrendes inbjudan (vard)
let mpOpponent = '';
let mpOpponentResigned = false;
let mpRematchSent = false;
let mpRematchReceived = false;
let mpHelloSeen = false;
let mpRole = null; // 'host' | 'guest'
let mpIncomingLink = null; // inbjudningslank ur adressfaltet vid oppning
let mpHostColor = BLACK;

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
  const total = black + white;
  const fill = $('#disc-bar-fill');
  if (fill) fill.style.width = total > 0 ? (black / total) * 100 + '%' : '50%';
  const isHuman = mode === 'local' ? true : turn === humanColor;
  const turnText = mode === 'mp'
    ? (turn === humanColor ? t('turn_you') : t('turn_mp', { name: mpOpponent }))
    : mode === 'local'
      ? ui.colorName(turn)
      : mode === 'demo'
        ? t('demo')
        : (isHuman ? t('turn_you') : t('turn_ai'));
  ui.setTurn(turn, turnText, isHuman && mode !== 'demo');
  $('#turn-pill').classList.toggle('thinking', busy && !(isHuman && mode !== 'demo'));
  const canAct = gameInProgress && !gameOver && !busy && mode !== 'demo' && (mode === 'local' || turn === humanColor);
  $('#btn-hint').classList.toggle('hidden', !canAct);
  $('#btn-undo').classList.toggle('hidden', !((mode === 'ai' || mode === 'local') && canAct && history.length > 0));
  const human = humanColor === BLACK ? black : white;
  const ai = humanColor === BLACK ? white : black;
  const losingBadly = mode === 'ai' && gameInProgress && !gameOver && ai - human >= 8;
  $('#btn-rage').classList.toggle('hidden', !losingBadly);
}

let rageQuitted = false;

async function rageQuit() {
  if (gameOver || !gameInProgress) return;
  rageQuitted = true;
  store.addRageQuit();
  if (mode === 'mp' && mpSession) mpSession.send({ t: 'resign' });
  busy = true;
  view.setInputEnabled(false);
  ui.banner(t('rage_banner'), true);
  sfx.rage();
  view.rageQuitBurst();
  await new Promise((r) => setTimeout(r, 1600));
  endGame();
}

let passTimer = null;
let hintTimer = null;
const history = [];
let gameStartTime = 0;

function renderMoveHistory() {
  const el = $('#move-history');
  if (!el) return;
  el.classList.toggle('hidden', history.length === 0);
  el.innerHTML = '';
  const side = $('#move-history-side');
  if (side) side.innerHTML = '';
  history.forEach((h, i) => {
    const chip = document.createElement('span');
    chip.className = 'mv-chip ' + (h.mover === BLACK ? 'mv-b' : 'mv-w');
    chip.textContent = (i % 2 === 0 ? (i / 2 + 1) + '.' : '') + squareName(h.cell);
    el.appendChild(chip);
    if (side) side.appendChild(chip.cloneNode(true));
  });
  el.scrollLeft = el.scrollWidth;
}

let reviewIdx = 0;
function paintReview() {
  const el = $('#go-review');
  if (!el || !history.length) { if (el) el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  el.textContent = t('review', { i: reviewIdx, n: history.length });
}
function reviewStep(d) {
  if (!gameOver || !history.length) return;
  reviewIdx = Math.max(0, Math.min(history.length, reviewIdx + d));
  view.setBoard(reviewIdx === 0 ? createInitialBoard() : history[reviewIdx - 1].board);
  paintReview();
  sfx.click();
}

function undoMove() {
  if ((mode !== 'ai' && mode !== 'local') || !gameInProgress || gameOver || busy || !history.length) return;
  if (mode === 'ai' && turn !== humanColor) return;
  let s;
  if (mode === 'local') {
    s = history.pop();
  } else {
    do { s = history.pop(); } while (history.length && s.mover !== humanColor);
    if (!s || s.mover !== humanColor) { if (s) history.push(s); return; }
  }
  board = s.board;
  turn = humanColor;
  sfx.click();
  view.setBoard(board);
  view.clearMarkers();
  view.setLastMove(-1);
  const moves = validMoves(board, turn);
  view.setValidMoves(moves);
  view.setInputEnabled(true);
  renderMoveHistory();
  updateHud();
}

function showMenu() {
  $('#btn-resume').classList.toggle('hidden', !(gameInProgress && !gameOver));
  renderMoveHistory();
  $('#menu').classList.remove('hidden');
}

async function playTurn() {
  if (gameOver) return;
  if (isGameOver(board)) {
    endGame();
    return;
  }
  const moves = validMoves(board, turn);
  if (moves.length === 0) {
    ui.banner(t('passes', { color: ui.colorName(turn) }));
    sfx.pass();
    turn = opponent(turn);
    clearTimeout(passTimer);
    passTimer = setTimeout(playTurn, 1200);
    return;
  }
  if (mode === 'local' || (mode === 'ai' && turn === humanColor)) {
    busy = false;
    updateHud();
    view.setValidMoves(moves);
    view.setInputEnabled(true);
  } else if (mode === 'mp') {
    busy = true;
    view.clearMarkers();
    view.setInputEnabled(false);
    updateHud();
    ui.banner(t('turn_mp', { name: mpOpponent }), true);
  } else {
    busy = true;
    view.clearMarkers();
    view.setInputEnabled(false);
    updateHud();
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

async function doMove(cell, color, opts = {}) {
  busy = true;
  view.setInputEnabled(false);
  view.clearMarkers();
  if (mode === 'ai' || mode === 'local' || mode === 'demo') history.push({ board: cloneBoard(board), mover: color, cell });
  const res = applyMove(board, cell, color);
  board = res.board;
  if (!opts.remote && mode === 'mp' && mpSession) {
    mpSession.send({ t: 'move', cell });
  }
  view.setLastMove(cell);
  await view.playMove(cell, color, res.flips);
  if (navigator.vibrate) navigator.vibrate(12);
  sfx.place();
  if (res.flips.length) sfx.flip(res.flips.length);
  renderMoveHistory();
  updateHud();
  turn = opponent(color);
  if (isGameOver(board)) {
    endGame();
    return;
  }
  await playTurn();
  if (mode === 'mp' && !gameOver && turn !== humanColor && mpMoveQueue.length) {
    const next = mpMoveQueue.shift();
    mpApplyRemote(next);
  }
}

function onCellClick(cell) {
  if (busy || gameOver || turn !== humanColor) return;
  if (!isValidMove(board, cell, turn)) {
    if (navigator.vibrate) navigator.vibrate(25);
    sfx.invalid();
    ui.toast(t('invalid'));
    return;
  }
  doMove(cell, turn);
}

function startGame() {
  mpCloseSession();
  mode = ui.getCardValue('#mode-row', 'mode') || 'ai';
  mpOpponent = '';
  rageQuitted = false;
  history.length = 0;
  gameStartTime = Date.now();
  renderMoveHistory();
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

  const humanWon = mode === 'local' || mode === 'demo' ? w !== EMPTY : mpOpponentResigned ? true : w === humanColor;
  const draw = !mpOpponentResigned && w === EMPTY;
  let title;
  if (mode === 'local' || mode === 'demo') {
    title = draw ? t('go_draw') : t('go_wins', { color: ui.colorName(w) });
  } else if (mode === 'mp') {
    title = mpOpponentResigned
      ? t('mp_resigned', { name: mpOpponent })
      : draw
        ? t('go_draw')
        : humanWon
          ? t('go_won')
          : t('mp_lost', { name: mpOpponent });
  } else {
    title = rageQuitted ? t('go_rage') : draw ? t('go_draw') : humanWon ? t('go_won') : t('go_lost');
  }
  $('#go-title').textContent = title;
  reviewIdx = history.length;
  const hasRev = history.length > 0;
  $('#btn-rev-prev').classList.toggle('hidden', !hasRev);
  $('#btn-rev-next').classList.toggle('hidden', !hasRev);
  paintReview();
  if (rageQuitted) sfx.rage();
  else if (draw) sfx.draw();
  else if (humanWon) sfx.win();
  else sfx.lose();
  $('#go-score').textContent = `${human} – ${ai}`;
  const levelPart = mode === 'mp'
    ? `${t('mp')}: ${mpOpponent}`
    : `${t('level')}: ${ui.difficultyLabel(difficulty)}`;
  $('#go-detail').textContent =
    `${ui.colorName(humanColor)} ${human} – ${ai} ${ui.colorName(opponent(humanColor))} • ` +
    `${levelPart} • ${t('theme_lbl')}: ${ui.themeLabel(view.getTheme())}` +
    (rageQuitted && mode !== 'mp' ? ` • ${t('rage_count', { n: store.getRageQuits() })}` : '');
  $('#go-detail').textContent += ' \u2022 ' + t('go_stats', { moves: history.length, time: Math.max(1, Math.round((Date.now() - gameStartTime) / 1000)) });
  $('#btn-again').textContent = mode === 'mp' ? t('mp_rematch') : t('go_again');
  $('#btn-again').disabled = false;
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
    difficulty: mode === 'mp' ? 'human' : difficulty,
    opponent: mode === 'mp' ? mpOpponent : '',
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

/* ---------- Multiplayer (P2P via WebRTC) ---------- */
let mpMoveQueue = [];
let mpApplyingRemote = false;

async function mpApplyRemote(cell) {
  if (mpApplyingRemote) {
    mpMoveQueue.push(cell);
    return;
  }
  if (mode !== 'mp' || gameOver || turn === humanColor || !isValidMove(board, cell, turn)) return;
  mpApplyingRemote = true;
  try {
    ui.hideBanner();
    await doMove(cell, turn, { remote: true });
  } finally {
    mpApplyingRemote = false;
    if (mpMoveQueue.length) {
      const next = mpMoveQueue.shift();
      mpApplyRemote(next);
    }
  }
}

function mpMyName() {
  const n = ($('#mp-name')?.value || '').trim() || store.getPlayerName() || t('player');
  store.setPlayerName(n);
  return n;
}

function mpClearQueue() {
  mpMoveQueue = [];
  mpApplyingRemote = false;
}

function mpCloseSession() {
  mpClearQueue();
  if (mpInvite?.session) {
    mpInvite.session.close();
    mpInvite = null;
  }
  if (mpSession) {
    const s = mpSession;
    mpSession = null;
    s.close();
  }
}

function mpOnClose() {
  if (!mpSession) return; // stangd av oss sjalva
  mpSession = null;
  mpInvite = null;
  if (mode === 'mp' && !gameOver) {
    mode = 'ai';
    gameOver = true;
    gameInProgress = false;
    busy = false;
    clearTimeout(passTimer);
    view.clearMarkers();
    view.setInputEnabled(false);
    ui.hideBanner();
    ui.banner(t('mp_conn_lost'), true);
    setTimeout(() => {
      ui.hideBanner();
      ui.toast(t('mp_opponent_left'), 4200);
      showMenu();
    }, 1400);
  } else {
    ui.toast(t('mp_conn_lost'), 3600);
  }
}

function mpOnOpen() {
  // Varden skickar hello forst (med sin farg), gaster svarar och startar.
  if (mpRole === 'host') {
    mpSession.send({ t: 'hello', name: mpMyName(), color: mpHostColor });
    humanColor = mpHostColor;
  }
  // gastern startar nar hello tagits emot (se mpOnMessage)
}

function mpOnMessage(msg) {
  if (msg.t === 'hello') {
    mpOpponent = String(msg.name || t('player')).slice(0, 16);
    if (mpRole === 'guest') {
      humanColor = opponent(msg.color === BLACK ? BLACK : WHITE);
      mpSession.send({ t: 'hello', name: mpMyName() });
      mpStartGame();
    } else if (!mpHelloSeen) {
      mpHelloSeen = true;
      mpStartGame();
    }
    return;
  }
  if (msg.t === 'move') {
    // Eget drag animeras fortfarande? Koo draget och applicera nar flodet ar klart,
    // annars desynkroniseras bradet (regressionstest finns i test/mp.test.mjs).
    if (mode !== 'mp' || gameOver) return;
    if (turn === humanColor || mpApplyingRemote) {
      mpMoveQueue.push(msg.cell);
      return;
    }
    mpApplyRemote(msg.cell);
    return;
  }
  if (msg.t === 'resign') {
    if (mode === 'mp' && !gameOver) {
      mpOpponentResigned = true;
      endGame();
    }
    return;
  }
  if (msg.t === 'rematch') {
    if (mode !== 'mp' || gameOver !== true) return;
    if (mpRematchSent) {
      mpStartRematch();
    } else {
      mpRematchReceived = true;
      ui.toast(t('mp_rematch_ask', { name: mpOpponent }), 3600);
    }
    return;
  }
}

function mpStartGame() {
  mode = 'mp';
  mpRematchSent = false;
  mpRematchReceived = false;
  mpHelloSeen = true;
  rageQuitted = false;
  mpOpponentResigned = false;
  settings.color = humanColor;
  store.saveSettings(settings);

  $('#menu').classList.add('hidden');
  $('#mp').classList.add('hidden');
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
  ui.hideBanner();
  view.newGame().then(() => {
    updateHud();
    playTurn();
  });
  ui.banner(t('mp_connected') + ' • ' + mpOpponent);
}

function mpRequestRematch() {
  if (!mpSession || !mpSession.open) {
    mode = 'ai';
    startGame();
    return;
  }
  if (mpRematchReceived) {
    mpSession.send({ t: 'rematch' }); // bekratta tillbaka sa den vantande sidan startar
    mpStartRematch();
    return;
  }
  mpRematchSent = true;
  $('#btn-again').disabled = true;
  $('#btn-again').textContent = t('mp_rematch_wait', { name: mpOpponent });
  mpSession.send({ t: 'rematch' });
}

function mpStartRematch() {
  mpRematchSent = false;
  mpRematchReceived = false;
  rageQuitted = false;
  mpOpponentResigned = false;
  humanColor = opponent(humanColor); // fargerna vaxlas varje revansch, likadant hos motstandaren
  settings.color = humanColor;
  store.saveSettings(settings);
  $('#gameover').classList.add('hidden');
  ui.hideBanner();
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
  ui.banner(t('mp_connected') + ' • ' + ui.colorName(humanColor));
}

/* ---------- Multiplayer-granssnitt ---------- */
function openMp() {
  $('#mp-name').value = store.getPlayerName();
  mpShowStep('mp-choice');
  $('#mp').classList.remove('hidden');
}

function mpShowStep(id) {
  ['mp-choice', 'mp-host-step', 'mp-guest-step'].forEach((s) =>
    $('#' + s).classList.toggle('hidden', s !== id)
  );
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function mpShareLink(url) {
  if (navigator.share) {
    navigator.share({ title: 'Reversi', text: t('mp_share_text'), url }).catch(() => {});
  } else {
    ui.toast(t('mp_link_hint'));
  }
}

async function mpCreateInvite() {
  if (!mp.supported()) {
    ui.toast(t('mp_unsupported'), 4000);
    return;
  }
  mpCloseSession();
  mpRole = 'host';
  mpHelloSeen = false;
  mpHostColor = ui.getCardValue('#mp-color-row', 'color') === '2' ? WHITE : BLACK;
  const createBtn = $('#btn-mp-create');
  createBtn.disabled = true;
  try {
    mpInvite = await mp.createInvite({ onOpen: mpOnOpen, onMessage: mpOnMessage, onClose: mpOnClose });
    mpSession = mpInvite.session;
    $('#mp-invite-link').value = mpInvite.inviteLink;
    $('#mp-reply-in').value = '';
    mpShowStep('mp-host-step');
  } catch (e) {
    console.error('kunde inte skapa inbjudan:', e);
    window.__showErr?.('mp: ' + (e && e.message ? e.message : e));
    ui.toast(t('mp_unsupported'), 4000);
    mpCloseSession();
    mpRole = null;
  } finally {
    createBtn.disabled = false;
  }
}

async function mpConnectReply() {
  if (!mpInvite) return;
  const link = $('#mp-reply-in').value.trim();
  try {
    await mpInvite.acceptAnswer(link);
  } catch {
    ui.toast(t('mp_bad_link'), 3600);
  }
}

async function mpJoinFromLink(link) {
  if (!mp.supported()) {
    ui.toast(t('mp_unsupported'), 4000);
    return;
  }
  if (!link || !tokenFromUrl(link)) {
    ui.toast(t('mp_bad_link'), 3600);
    return;
  }
  mpCloseSession();
  mpRole = 'guest';
  mpHelloSeen = false;
  const replyBtn = $('#btn-mp-reply');
  replyBtn.disabled = true;
  try {
    const joined = await mp.acceptInvite(link, { onOpen: mpOnOpen, onMessage: mpOnMessage, onClose: mpOnClose });
    mpSession = joined.session;
    $('#mp-reply-link').value = joined.replyLink;
    $('#mp-reply-out').classList.remove('hidden');
    replyBtn.classList.add('hidden');
    mpShowStep('mp-guest-step');
  } catch (e) {
    console.error('kunde inte gora med via lanken:', e);
    ui.toast(t('mp_bad_link'), 3600);
    mpCloseSession();
    mpRole = null;
  } finally {
    replyBtn.disabled = false;
  }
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
  const soundBtn = $('#btn-sound');
  const paintSoundBtn = () => {
    soundBtn.classList.toggle('muted', settings.sound === false);
    soundBtn.title = t(settings.sound === false ? 'sound_off' : 'sound_on');
    $('#sound-label').textContent = settings.sound === false ? 'OFF' : 'ON';
  };
  paintSoundBtn();
  soundBtn.addEventListener('click', () => {
    settings.sound = settings.sound === false;
    store.saveSettings(settings);
    setMuted(!settings.sound);
    paintSoundBtn();
    if (settings.sound) sfx.click();
  });
  $('#btn-hint').addEventListener('click', () => {
    if (busy || gameOver || !gameInProgress || turn !== humanColor) return;
    const moves = validMoves(board, turn);
    if (!moves.length) { ui.toast(t('hint_none')); return; }
    const cell = chooseMove(board, turn, 'medium', { timeMs: 250 });
    if (cell < 0) { ui.toast(t('hint_none')); return; }
    sfx.click();
    ui.toast(t('hint_move', { sq: squareName(cell) }), 2600);
    view.setHover(cell);
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => view.setHover(-1), 2600);
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest('button') && settings.sound) sfx.click();
  });
  langBtn.addEventListener('click', () => {
    const next = getLang() === 'en' ? 'sv' : 'en';
    settings.lang = next;
    store.saveSettings(settings);
    setLang(next);
    paintLangBtn();
    updateHud();
  });
  $('#btn-resume').addEventListener('click', () => $('#menu').classList.add('hidden'));
  $('#btn-rules').addEventListener('click', () => { sfx.click(); $('#rules').classList.remove('hidden'); });
  $('#btn-rules-close').addEventListener('click', () => { sfx.click(); $('#rules').classList.add('hidden'); });
  $('#btn-start').addEventListener('click', () => $('#rules').classList.add('hidden'));
  $('#btn-undo').addEventListener('click', undoMove);

  $('#btn-again').addEventListener('click', () => {
    if (mode === 'mp') mpRequestRematch();
    else startGame();
  });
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

  /* ---------- Multiplayer ---------- */
  $('#btn-mp').addEventListener('click', openMp);
  $$('#mp-color-row .card').forEach((c) =>
    c.addEventListener('click', () => {
      ui.selectCard('#mp-color-row', c.dataset.color, 'color');
      mpHostColor = c.dataset.color === '2' ? WHITE : BLACK;
    })
  );
  $('#btn-mp-create').addEventListener('click', mpCreateInvite);
  $('#btn-mp-join').addEventListener('click', () => {
    const link = $('#mp-join-link').value.trim();
    if (!link) {
      ui.toast(t('mp_bad_link'), 3600);
      return;
    }
    mpJoinFromLink(link);
  });
  $('#btn-mp-connect').addEventListener('click', mpConnectReply);
  $('#btn-mp-copy-invite').addEventListener('click', async () => {
    if (await copyText($('#mp-invite-link').value)) ui.toast(t('mp_copied'));
  });
  $('#btn-mp-copy-reply').addEventListener('click', async () => {
    if (await copyText($('#mp-reply-link').value)) ui.toast(t('mp_copied'));
  });
  $('#btn-mp-share-invite').addEventListener('click', () => mpShareLink($('#mp-invite-link').value));
  $('#btn-mp-share-reply').addEventListener('click', () => mpShareLink($('#mp-reply-link').value));
  $('#btn-mp-reply').addEventListener('click', () => {
    if (!mpIncomingLink) return;
    mpJoinFromLink(mpIncomingLink);
  });
  const mpCancel = () => {
    mpCloseSession();
    mpRole = null;
    mpSession = null;
    $('#mp').classList.add('hidden');
  };
  $('#btn-mp-cancel').addEventListener('click', mpCancel);
  $('#btn-mp-cancel-guest').addEventListener('click', mpCancel);
  $('#mp-reply-in').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      mpConnectReply();
    }
  });
  $('#mp-join-link').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      $('#btn-mp-join').click();
    }
  });
  $('#mp-name').addEventListener('change', () => store.setPlayerName($('#mp-name').value.trim()));

  $$('.cam-btn').forEach((b) =>
    b.addEventListener('click', () => {
      if (document.body.dataset.view === '2d') return;
      view.goToPreset(b.dataset.cam);
      settings.camera = b.dataset.cam;
      store.saveSettings(settings);
    })
  );

  // Lägeskort (1P / 2P / demo)
  $$('#mode-row .card').forEach((c) =>
    c.addEventListener('click', () => {
      ui.selectCard('#mode-row', c.dataset.mode, 'mode');
    })
  );

  // Tangentbord: 1-4 kamera, H tips, U ångra, M meny, L topplista, Enter start, Esc stäng, pilar revy
  document.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'Escape') {
      for (const id of ['#rules', '#leaderboard', '#settings', '#mp']) $(id).classList.add('hidden');
      if (!$('#menu').classList.contains('hidden') && gameInProgress && !gameOver) $('#menu').classList.add('hidden');
      return;
    }
    if (gameOver && !$('#gameover').classList.contains('hidden') && history.length) {
      if (e.key === 'ArrowLeft') reviewStep(-1);
      if (e.key === 'ArrowRight') reviewStep(1);
      if (e.key.startsWith('Arrow')) e.preventDefault();
      return;
    }
    const k = e.key.toLowerCase();
    if (k >= '1' && k <= '4') {
      const cams = ['top', 'player', 'opponent', 'sweep'];
      const c = cams[+k - 1];
      view.goToPreset(c);
      settings.camera = c;
      store.saveSettings(settings);
    } else if (k === 'h') $('#btn-hint').click();
    else if (k === 'u') $('#btn-undo').click();
    else if (k === 'l') { if ($('#menu').classList.contains('hidden')) showMenu(); $('#btn-leaderboard').click(); }
    else if (k === 'm') { if ($('#menu').classList.contains('hidden')) showMenu(); else $('#menu').classList.add('hidden'); }
    else if (k === 'enter' && !$('#menu').classList.contains('hidden')) $('#btn-start').click();
  });

  // Revy-knappar
  $('#btn-rev-prev').addEventListener('click', () => reviewStep(-1));
  $('#btn-rev-next').addEventListener('click', () => reviewStep(1));

  // Regler: "visa inte igen"
  $('#btn-rules-close').addEventListener('click', () => {
    if ($('#rules-dont').checked) {
      settings.seenRules = true;
      store.saveSettings(settings);
    }
  });

  // Inställningar
  $('#btn-settings').addEventListener('click', () => { sfx.click(); paintSettings(); $('#settings').classList.remove('hidden'); });
  $('#btn-settings-close').addEventListener('click', () => { sfx.click(); $('#settings').classList.add('hidden'); });
  $('#set-quality').addEventListener('change', (e) => {
    settings.quality = e.target.value;
    store.saveSettings(settings);
    view.setQuality(settings.quality === 'auto' ? 'auto' : settings.quality === 'high' ? 2 : settings.quality === 'med' ? 1 : 0);
  });
  $('#set-reflect').addEventListener('change', (e) => {
    settings.reflect = e.target.value;
    store.saveSettings(settings);
    view.setReflectMode(settings.reflect);
  });
  $('#set-text').addEventListener('change', (e) => {
    settings.textSize = +e.target.value;
    store.saveSettings(settings);
    document.documentElement.style.zoom = String(settings.textSize / 100);
  });
  $('#set-motion').addEventListener('change', (e) => {
    settings.motion = !e.target.checked;
    store.saveSettings(settings);
    view.setReducedMotion(!settings.motion);
  });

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

function paintSettings() {
  $('#set-quality').value = settings.quality || 'auto';
  $('#set-reflect').value = settings.reflect || 'auto';
  $('#set-text').value = String(settings.textSize || 100);
  $('#set-motion').checked = !(settings.motion !== false);
}

function applyRuntimeSettings() {
  view.setQuality(settings.quality === 'auto' ? 'auto' : settings.quality === 'high' ? 2 : settings.quality === 'med' ? 1 : 0);
  view.setReflectMode(settings.reflect || 'auto');
  const prm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  view.setReducedMotion(settings.motion === false || !!prm);
  document.documentElement.style.zoom = String((settings.textSize || 100) / 100);
  if (window.matchMedia && window.matchMedia('(prefers-contrast: more)').matches) document.body.classList.add('high-contrast');
}

function init() {
  // URL-parametrar: ?theme=tron&diff=hard&lang=sv&color=2
  try {
    const q = new URLSearchParams(location.search);
    if (q.get('theme') && THEMES[q.get('theme')]) settings.theme = q.get('theme');
    if (/^(easy|medium|hard|impossible)$/.test(q.get('diff') || '')) settings.difficulty = q.get('diff');
    if (q.get('lang') === 'sv' || q.get('lang') === 'en') settings.lang = q.get('lang');
    if (q.get('color') === '1' || q.get('color') === '2') settings.color = +q.get('color');
  } catch { /* ignoreras */ }
  setLang(settings.lang || 'en');
  setMuted(settings.sound === false);
  ui.selectCard('#difficulty-row', settings.difficulty, 'difficulty');
  ui.selectCard('#theme-row', settings.theme, 'theme');
  ui.selectCard('#color-row', settings.color, 'color');
  ui.selectCard('#mode-row', 'ai', 'mode');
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
  applyRuntimeSettings();

  // Första gången: visa regler automatiskt
  if (!settings.seenRules) $('#rules').classList.remove('hidden');

  // Resize vid rotation/visualViewport
  window.addEventListener('resize', () => { try { view.resize(); } catch {} });
  window.addEventListener('orientationchange', () => setTimeout(() => { try { view.resize(); } catch {} }, 250));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', () => { try { view.resize(); } catch {} });

  // Online/offline-indikator
  window.addEventListener('offline', () => ui.toast(t('offline'), 3000));
  window.addEventListener('online', () => ui.toast(t('online'), 2000));
  try {
    view.goToPreset(settings.camera in { top: 1, player: 1, opponent: 1, sweep: 1 } ? settings.camera : 'player');
    view.setInputEnabled(false);
    view.setBoard(board);
    view.start();
  } catch (e) {
    console.error('vy kunde inte startas:', e);
  }

  const splash = $('#splash');
  if (splash) {
    requestAnimationFrame(() => splash.classList.add('gone'));
    setTimeout(() => splash.remove(), 800);
  }

  setInterval(() => {
    if (gameInProgress && !gameOver && !busy && isGameOver(board)) endGame();
  }, 1500);

  // Oppnades appen via en inbjudningslank? Visa gastflodet direkt.
  const incoming = tokenFromUrl(location.href);
  if (incoming) {
    mpIncomingLink = location.href;
    $('#mp-name').value = store.getPlayerName();
    mpShowStep('mp-guest-step');
    $('#mp').classList.remove('hidden');
    $('#menu').classList.add('hidden');
  }

  if ('serviceWorker' in navigator) {
    let updatePending = false;
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data && e.data.t === 'sw-activated' && e.data.cache) {
        try {
          const last = localStorage.getItem('reversi3d.lastCache');
          if (last && last !== e.data.cache) {
            updatePending = true;
            ui.banner(t('update_avail'), true);
          }
          localStorage.setItem('reversi3d.lastCache', e.data.cache);
        } catch { /* ignoreras */ }
      }
    });
    $('#banner').addEventListener('click', () => { if (updatePending) location.reload(); });
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
}

init();
