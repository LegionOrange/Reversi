import {
  EMPTY, BLACK, CELLS,
  opponent, validMoves, applyMove, countDiscs, getFlips, idx,
} from './othello.js';

export const DIFFICULTIES = ['easy', 'medium', 'hard', 'impossible'];

export const DIFFICULTY_LABELS = {
  easy: 'Lätt',
  medium: 'Medel',
  hard: 'Svår',
  impossible: 'Omöjlig',
};

const W = [
  100, -20, 10,  5,  5, 10, -20, 100,
  -20, -50, -2, -2, -2, -2, -50, -20,
   10,  -2,  5,  1,  1,  5,  -2,  10,
    5,  -2,  1,  1,  1,  1,  -2,   5,
    5,  -2,  1,  1,  1,  1,  -2,   5,
   10,  -2,  5,  1,  1,  5,  -2,  10,
  -20, -50, -2, -2, -2, -2, -50, -20,
  100, -20, 10,  5,  5, 10, -20, 100,
];

const CORNERS = new Set([idx(0, 0), idx(0, 7), idx(7, 0), idx(7, 7)]);

function mobility(board, color) {
  return validMoves(board, color).length;
}

export function evaluate(board, color) {
  const opp = opponent(color);
  const { black, white, empty } = countDiscs(board);
  const myCount = color === BLACK ? black : white;
  const oppCount = color === BLACK ? white : black;

  let score = 0;
  for (let i = 0; i < CELLS; i++) {
    const v = board[i];
    if (v === color) score += W[i];
    else if (v === opp) score -= W[i];
  }

  let myCorners = 0;
  let oppCorners = 0;
  for (const c of CORNERS) {
    if (board[c] === color) myCorners++;
    else if (board[c] === opp) oppCorners++;
  }
  score += 25 * (myCorners - oppCorners);

  const myMob = mobility(board, color);
  const oppMob = mobility(board, opp);
  if (myMob + oppMob > 0) score += (10 * 100 * (myMob - oppMob)) / (myMob + oppMob);

  if (empty <= 12) score += 10 * (myCount - oppCount);
  return score;
}

function orderMoves(board, moves, color) {
  return moves
    .map((m) => ({ m, s: W[m] + getFlips(board, m, color).length * 3 }))
    .sort((a, b) => b.s - a.s)
    .map((x) => x.m);
}

function now() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export function search(board, color, depth, alpha, beta, deadline, stats) {
  stats.nodes++;
  if ((stats.nodes & 1023) === 0 && deadline && now() > deadline) {
    stats.aborted = true;
    return 0;
  }
  const opp = opponent(color);
  const moves = validMoves(board, color);
  if (moves.length === 0) {
    if (validMoves(board, opp).length === 0) {
      const { black, white } = countDiscs(board);
      const diff = color === BLACK ? black - white : white - black;
      return diff > 0 ? 100000 + diff : diff < 0 ? -100000 + diff : 0;
    }
    if (depth <= 0) return evaluate(board, color);
    return -search(board, opp, depth - 1, -beta, -alpha, deadline, stats);
  }
  if (depth <= 0) return evaluate(board, color);

  const ordered = orderMoves(board, moves, color);
  let best = -Infinity;
  for (const m of ordered) {
    const { board: next } = applyMove(board, m, color);
    const val = -search(next, opp, depth - 1, -beta, -alpha, deadline, stats);
    if (stats.aborted) return best;
    if (val > best) best = val;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

function rootSearch(board, color, depth, deadline) {
  const stats = { nodes: 0, aborted: false };
  const opp = opponent(color);
  const ordered = orderMoves(board, validMoves(board, color), color);
  let bestVal = -Infinity;
  const candidates = [];
  let alpha = -Infinity;
  for (const m of ordered) {
    const { board: next } = applyMove(board, m, color);
    const val = -search(next, opp, depth - 1, -Infinity, -alpha, deadline, stats);
    if (stats.aborted) break;
    if (val > bestVal + 1e-9) {
      bestVal = val;
      candidates.length = 0;
      candidates.push(m);
    } else if (Math.abs(val - bestVal) <= 1e-9) {
      candidates.push(m);
    }
    if (val > alpha) alpha = val;
  }
  if (candidates.length === 0) return ordered.length ? ordered[0] : -1;
  return candidates[(Math.random() * candidates.length) | 0];
}

function iterativeDeepening(board, color, maxDepth, deadline) {
  let best = -1;
  for (let d = 1; d <= maxDepth; d++) {
    const move = rootSearch(board, color, d, deadline);
    if (move !== -1 && now() <= deadline) best = move;
    if (now() > deadline) break;
  }
  return best;
}

export function chooseMove(board, color, difficulty, opts = {}) {
  const moves = validMoves(board, color);
  if (moves.length === 0) return -1;
  if (moves.length === 1) return moves[0];

  const t0 = now();

  switch (difficulty) {
    case 'easy':
      return moves[(Math.random() * moves.length) | 0];

    case 'medium':
      return rootSearch(board, color, 3, t0 + (opts.timeMs ?? 250));

    case 'hard': {
      const deadline = t0 + (opts.timeMs ?? 800);
      const best = iterativeDeepening(board, color, 12, deadline);
      return best === -1 ? moves[0] : best;
    }

    case 'impossible': {
      const empties = countDiscs(board).empty;
      const deadline = t0 + (opts.timeMs ?? 2000);
      if (empties <= 10) {
        return rootSearch(board, color, empties, deadline);
      }
      const best = iterativeDeepening(board, color, 16, deadline);
      return best === -1 ? moves[0] : best;
    }

    default:
      return moves[(Math.random() * moves.length) | 0];
  }
}
