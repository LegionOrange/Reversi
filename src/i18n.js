const STR = {
  en: {
    difficulty: 'Difficulty',
    diff_easy: 'Easy',
    diff_easy_sub: 'random moves',
    diff_medium: 'Medium',
    diff_medium_sub: 'tactical, depth 3',
    diff_hard: 'Hard',
    diff_hard_sub: 'minimax, depth 12',
    diff_impossible: 'Impossible',
    diff_impossible_sub: 'solved endgame',
    theme: 'Theme',
    th_classic_sub: 'wood & felt',
    th_western_sub: 'saloon',
    th_cyberpunk_sub: 'neon bar',
    th_tron_sub: 'glowing grid',
    th_mistral_sub: 'pixel power',
    th_glass_sub: 'liquid glass',
    th_2d_sub: 'light 2D',
    rage_tip: 'Hold 3 s to rage quit',
    rage_banner: '😡 RAGE QUIT! The computer takes this one.',
    go_rage: '😡 Rage quit!',
    rage_count: 'Rage quits: {n}',
    ph_name: 'Player',
    your_color: 'Your color',
    color_black: 'Black',
    color_black_sub: 'starts',
    color_white: 'White',
    color_white_sub: 'second',
    start: '▶ Start game',
    resume: '▶ Continue game',
    leaderboard: '🏆 Leaderboard',
    install: '📲 Add to Home Screen',
    install_hint: 'Open the share menu in Safari and choose "Add to Home Screen" 📲',
    turn_you: 'Your turn',
    turn_ai: "Computer's turn",
    passes: '{color} has no valid moves — passes!',
    thinking: 'Computer is thinking…',
    invalid: 'Invalid move — you must flip at least one disc',
    saved: 'Saved to the leaderboard! 🏆',
    go_won: '🏆 You won!',
    go_lost: '😞 Computer won',
    go_draw: '🤝 Draw',
    go_name_label: 'Your name for the leaderboard',
    go_save: '💾 Save result',
    go_saved: '✅ Saved',
    go_again: '🔁 Play again',
    go_menu: '☰ Menu',
    go_board: '🏆 Leaderboard',
    level: 'Level',
    theme_lbl: 'Theme',
    lb_local: 'Stored locally on this device',
    lb_all: 'All',
    lb_empty: 'No results yet — play a game!',
    lb_close: 'Close',
    lb_clear: 'Clear list',
    lb_clear_confirm: 'Clear the entire local leaderboard?',
    res_win: 'Win',
    res_loss: 'Loss',
    res_draw: 'Draw',
    col_name: 'Name',
    col_level: 'Level',
    col_theme: 'Theme',
    col_result: 'Result',
    col_date: 'Date',
    cam_top: 'Top view',
    cam_player: 'Player view',
    cam_opponent: 'Opponent view',
    cam_sweep: 'Cinematic sweep',
    black: 'Black',
    white: 'White',
    player: 'Player',
  },
  sv: {
    difficulty: 'Svårighet',
    diff_easy: 'Lätt',
    diff_easy_sub: 'slumpmässiga drag',
    diff_medium: 'Medel',
    diff_medium_sub: 'taktisk, djup 3',
    diff_hard: 'Svår',
    diff_hard_sub: 'minimax, djup 12',
    diff_impossible: 'Omöjlig',
    diff_impossible_sub: 'löst slutspel',
    theme: 'Tema',
    th_classic_sub: 'trä & filt',
    th_western_sub: 'salong',
    th_cyberpunk_sub: 'neonbar',
    th_tron_sub: 'glödande rutnät',
    th_mistral_sub: 'pixel power',
    th_glass_sub: 'liquid glass',
    th_2d_sub: 'light 2D',
    rage_tip: 'Håll inne 3 s för rage quit',
    rage_banner: '😡 RAGE QUIT! Datorn tar detta.',
    go_rage: '😡 Rage quit!',
    rage_count: 'Rage quits: {n}',
    ph_name: 'Spelare',
    your_color: 'Din färg',
    color_black: 'Svart',
    color_black_sub: 'börjar',
    color_white: 'Vit',
    color_white_sub: 'andra',
    start: '▶ Starta spelet',
    resume: '▶ Fortsätt pågående parti',
    leaderboard: '🏆 Poänglista',
    install: '📲 Lägg till på hemskärmen',
    install_hint: 'Öppna dela-menyn i Safari och välj "Lägg till på hemskärmen" 📲',
    turn_you: 'Din tur',
    turn_ai: 'Datorns tur',
    passes: '{color} har inga giltiga drag — passerar!',
    thinking: 'Datorn tänker…',
    invalid: 'Ogiltigt drag — du måste vända minst en motståndarbricka',
    saved: 'Resultat sparat i poänglistan! 🏆',
    go_won: '🏆 Du vann!',
    go_lost: '😞 Datorn vann',
    go_draw: '🤝 Oavgjort!',
    go_name_label: 'Ditt namn i poänglistan',
    go_save: '💾 Spara resultat',
    go_saved: '✅ Sparat',
    go_again: '🔁 Spela igen',
    go_menu: '☰ Meny',
    go_board: '🏆 Poänglista',
    level: 'Nivå',
    theme_lbl: 'Tema',
    lb_local: 'Lokalt på denna enhet',
    lb_all: 'Alla',
    lb_empty: 'Inga resultat ännu — spela ett parti!',
    lb_close: 'Stäng',
    lb_clear: 'Rensa lista',
    lb_clear_confirm: 'Rensa hela den lokala poänglistan?',
    res_win: 'Vinst',
    res_loss: 'Förlust',
    res_draw: 'Oavgjort',
    col_name: 'Namn',
    col_level: 'Nivå',
    col_theme: 'Tema',
    col_result: 'Resultat',
    col_date: 'Datum',
    cam_top: 'Ovanifrån',
    cam_player: 'Spelarvy',
    cam_opponent: 'Motståndarvy',
    cam_sweep: 'Svepande kamera',
    black: 'Svart',
    white: 'Vit',
    player: 'Spelare',
  },
};

let lang = 'en';

export function getLang() {
  return lang;
}

export function setLang(l) {
  lang = STR[l] ? l : 'en';
  document.documentElement.lang = lang;
  applyStatic();
}

export function t(key, vars = {}) {
  let s = STR[lang]?.[key] ?? STR.en[key] ?? key;
  for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
  return s;
}

export function applyStatic() {
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => {
    el.title = t(el.dataset.i18nTitle);
  });
  document.querySelectorAll('[data-i18n-ph]').forEach((el) => {
    el.placeholder = t(el.dataset.i18nPh);
  });
}

export function locale() {
  return lang === 'sv' ? 'sv-SE' : 'en-GB';
}
