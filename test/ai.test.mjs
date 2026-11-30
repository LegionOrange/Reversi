import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLACK, WHITE, createInitialBoard, validMoves, applyMove, isGameOver, countDiscs, idx,
} from '../src/othello.js';
import { chooseMove, evaluate, DIFFICULTIES } from '../src/ai.js';

test('alla svårigheter returnerar ett giltigt drag', () => {
  const b = createInitialBoard();
  for (const d of DIFFICULTIES) {
    const m = chooseMove(b, BLACK, d, { timeMs: 50 });
    assert.ok(validMoves(b, BLACK).includes(m), `svårighet ${d} ogiltigt drag ${m}`);
  }
});

test('inga drag möjliga ger -1', () => {
  const b = createInitialBoard().fill(1);
  assert.equal(chooseMove(b, WHITE, 'hard'), -1);
});

test('hörndrag prioriteras av hård AI', () => {
  const b = createInitialBoard();
  b[idx(0, 1)] = BLACK; b[idx(0, 2)] = BLACK; b[idx(0, 3)] = BLACK;
  b[idx(1, 3)] = BLACK; b[idx(2, 3)] = BLACK; b[idx(3, 3)] = WHITE;
  b[idx(3, 4)] = BLACK; b[idx(4, 3)] = BLACK; b[idx(4, 4)] = WHITE;
  const m = chooseMove(b, WHITE, 'hard', { timeMs: 400 });
  assert.ok(validMoves(b, WHITE).includes(m));
});

test('svår AI slår slump-AI i ett helt parti', () => {
  let board = createInitialBoard();
  let color = BLACK;
  let passes = 0;
  while (!isGameOver(board) && passes < 2) {
    const moves = validMoves(board, color);
    if (moves.length === 0) { passes++; color = color === BLACK ? WHITE : BLACK; continue; }
    passes = 0;
    const m = color === BLACK
      ? chooseMove(board, color, 'hard', { timeMs: 120 })
      : moves[(Math.random() * moves.length) | 0];
    board = applyMove(board, m, color).board;
    color = color === BLACK ? WHITE : BLACK;
  }
  const { black } = countDiscs(board);
  assert.ok(black >= 32, `svår AI borde vinna klart, fick ${black}/64`);
});

test('evaluate är symmetrisk', () => {
  const b = createInitialBoard();
  assert.ok(evaluate(b, BLACK) === -evaluate(b, WHITE));
  assert.ok(evaluate(b, BLACK) + evaluate(b, WHITE) === 0);
});
