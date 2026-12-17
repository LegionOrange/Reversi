const LB_KEY = 'reversi3d.leaderboard.v1';
const NAME_KEY = 'reversi3d.playerName';
const SETTINGS_KEY = 'reversi3d.settings.v1';
const RAGE_KEY = 'reversi3d.ragequits';

function safeParse(json, fallback) {
  try {
    const v = JSON.parse(json);
    return v == null ? fallback : v;
  } catch {
    return fallback;
  }
}

export function loadLeaderboard() {
  try {
    const arr = safeParse(localStorage.getItem(LB_KEY), []);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveLeaderboard(list) {
  try {
    localStorage.setItem(LB_KEY, JSON.stringify(list));
  } catch {
    /* localStorage otillgänglig */
  }
}

export function resultOf(entry) {
  if (entry.player > entry.ai) return 'win';
  if (entry.player < entry.ai) return 'loss';
  return 'draw';
}

export function addScore(entry) {
  const list = loadLeaderboard();
  const full = { ...entry, result: resultOf(entry), date: entry.date ?? new Date().toISOString() };
  list.push(full);
  list.sort((a, b) => {
    const ra = a.result === 'win' ? 0 : a.result === 'draw' ? 1 : 2;
    const rb = b.result === 'win' ? 0 : b.result === 'draw' ? 1 : 2;
    if (ra !== rb) return ra - rb;
    const ma = a.player - a.ai;
    const mb = b.player - b.ai;
    if (mb !== ma) return mb - ma;
    return b.player - a.player;
  });
  saveLeaderboard(list.slice(0, 200));
  return full;
}

export function topScores(difficulty, n = 10) {
  const list = loadLeaderboard();
  const filtered = difficulty === 'all' ? list : list.filter((e) => e.difficulty === difficulty);
  return filtered.slice(0, n);
}

export function clearLeaderboard() {
  saveLeaderboard([]);
}

export function getRageQuits() {
  try {
    return Number(localStorage.getItem(RAGE_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function addRageQuit() {
  try {
    localStorage.setItem(RAGE_KEY, String(getRageQuits() + 1));
  } catch {
    /* ignoreras */
  }
  return getRageQuits();
}

export function getPlayerName() {
  try {
    return localStorage.getItem(NAME_KEY) || '';
  } catch {
    return '';
  }
}

export function setPlayerName(name) {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    /* ignoreras */
  }
}

const DEFAULT_SETTINGS = { difficulty: 'hard', theme: 'classic', color: 1, camera: 'player', lang: 'en', sound: true, quality: 'auto', reflect: 'auto', motion: true, textSize: 100, seenRules: false };

export function loadSettings() {
  try {
    const s = safeParse(localStorage.getItem(SETTINGS_KEY), DEFAULT_SETTINGS);
    return { ...DEFAULT_SETTINGS, ...s };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* ignoreras */
  }
}
