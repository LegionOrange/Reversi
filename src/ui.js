import { t, locale } from './i18n.js';
import { THEMES } from './themes.js';
import { BLACK, WHITE } from './othello.js';

export const $ = (sel) => document.querySelector(sel);
export const $$ = (sel) => [...document.querySelectorAll(sel)];

export function toast(msg, ms = 2200) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add('hidden'), ms);
}

let bannerTimer = null;
export function banner(msg, sticky = false) {
  const el = $('#banner');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(bannerTimer);
  if (!sticky) bannerTimer = setTimeout(hideBanner, 1900);
}
export function hideBanner() {
  clearTimeout(bannerTimer);
  $('#banner').classList.add('hidden');
}

export function setScores(black, white) {
  bumpIfChanged($('#score-black'), $('#chip-black'), black);
  bumpIfChanged($('#score-white'), $('#chip-white'), white);
}

function bumpIfChanged(el, chip, v) {
  if (el.textContent !== String(v)) {
    el.textContent = v;
    chip.classList.remove('bump');
    void chip.offsetWidth;
    chip.classList.add('bump');
  }
}

export function setTurn(color, text, myTurn) {
  $('#turn-dot').className = 'disc-dot ' + (color === BLACK ? 'black' : 'white');
  $('#turn-text').textContent = text;
  $('#turn-pill').classList.toggle('my-turn', !!myTurn);
  $('#chip-black').classList.toggle('active', color === BLACK);
  $('#chip-white').classList.toggle('active', color === WHITE);
}

export function difficultyLabel(d) {
  return t('diff_' + d) || d;
}
export function themeLabel(t) {
  return THEMES[t]?.label || t;
}
export function colorName(c) {
  return c === BLACK ? t('black') : t('white');
}

export function fmtDate(iso) {
  try {
    return new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
  } catch {
    return '';
  }
}

export function renderLeaderboard(entries, currentName) {
  const tbody = $('#lb-table tbody');
  tbody.innerHTML = '';
  $('#lb-empty').classList.toggle('hidden', entries.length > 0);
  entries.forEach((e, i) => {
    const tr = document.createElement('tr');
    if (e.name && e.name === currentName) tr.className = 'you';
    const res = (e.rageQuit ? '😡 ' : '') + (e.result === 'win' ? t('res_win') : e.result === 'loss' ? t('res_loss') : t('res_draw'));
    const resCls = e.result === 'win' ? 'res-win' : e.result === 'loss' ? 'res-loss' : 'res-draw';
    tr.innerHTML = '';
    const cells = [
      String(i + 1),
      escapeHtml(e.name || t('player')),
      difficultyLabel(e.difficulty),
      themeLabel(e.theme),
      `${e.player}–${e.ai} <span class="${resCls}">${res}</span>`,
      fmtDate(e.date),
    ];
    for (const c of cells) {
      const td = document.createElement('td');
      td.innerHTML = c;
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  });
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

export function selectCard(rowSel, value, attr) {
  $$(rowSel + ' .card').forEach((c) => c.classList.toggle('selected', c.dataset[attr] === String(value)));
}

export function getCardValue(rowSel, attr) {
  const sel = $(rowSel + ' .card.selected');
  return sel ? sel.dataset[attr] : null;
}
