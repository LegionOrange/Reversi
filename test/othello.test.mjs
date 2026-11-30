import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY, BLACK, WHITE, CELLS,
  createInitialBoard, cloneBoard, getFlips, isValidMove, validMoves,
  applyMove, countDiscs, hasAnyMove, isGameOver, winner, finalScore, idx, playRandomGame,
} from '../src/othello.js';

test('startposition har 4 brickor i mitten', () => {
  const b = createInitialBoard();
  assert.equal(b[idx(3, 3)], WHITE);
  assert.equal(b[idx(3, 4)], BLACK);
  assert.equal(b[idx(4, 3)], BLACK);
  assert.equal(b[idx(4, 4)], WHITE);
  const { black, white, empty } = countDiscs(b);
  assert.equal(black, 2);
  assert.equal(white, 2);
  assert.equal(empty, 60);
});

test('svart har exakt 4 giltiga drag i öppningen: d3, c4, f5, e6', () => {
  const b = createInitialBoard();
  const moves = validMoves(b, BLACK).sort((a, b2) => a - b2);
  assert.deepEqual(moves, [idx(2, 3), idx(3, 2), idx(4, 5), idx(5, 4)].sort((a, b2) => a - b2));
});

test('vitt har giltiga drag efter svarts första drag (d3 ger 3 drag)', () => {
  const b0 = createInitialBoard();
  const { board } = applyMove(b0, idx(2, 3), BLACK);
  const moves = validMoves(board, WHITE);
  assert.equal(moves.length, 3);
  assert.ok(moves.every((m) => isValidMove(board, m, WHITE)));
});

test('applyMove vänder rätt brickor', () => {
  const b0 = createInitialBoard();
  const { board, flips } = applyMove(b0, idx(2, 3), BLACK);
  assert.equal(board[idx(2, 3)], BLACK);
  assert.deepEqual(flips, [idx(3, 3)]);
  assert.equal(board[idx(3, 3)], BLACK);
  assert.equal(countDiscs(board).black, 4);
  assert.equal(countDiscs(board).white, 1);
});

test('ogiltigt drag ger inga vändningar', () => {
  const b = createInitialBoard();
  assert.equal(isValidMove(b, idx(0, 0), BLACK), false);
  assert.deepEqual(getFlips(b, idx(0, 0), BLACK), []);
});

test('bräde kopieras oberoende', () => {
  const b = createInitialBoard();
  const c = cloneBoard(b);
  c[0] = BLACK;
  assert.equal(b[0], EMPTY);
});

test('slumpmässigt parti tar slut korrekt (tomma rutor får finnas kvar)', () => {
  for (let g = 0; g < 20; g++) {
    const end = playRandomGame();
    assert.equal(isGameOver(end), true);
    const { black, white } = countDiscs(end);
    assert.ok(black + white >= 4 && black + white <= CELLS);
    assert.notEqual(winner(end), undefined);
  }
});

test('hasAnyMove och isGameOver på tomt bräde', () => {
  const empty = new Array(CELLS).fill(EMPTY);
  assert.equal(hasAnyMove(empty, BLACK), false);
  assert.equal(isGameOver(empty), true);
});

test('fullt bräde (alla 64 brickor ute) innebär alltid slut på spelet', () => {
  const full = new Array(CELLS).fill(BLACK);
  assert.equal(countDiscs(full).empty, 0);
  assert.equal(isGameOver(full), true);
  assert.equal(finalScore(full).winner, BLACK);
  assert.equal(finalScore(full).black, 64);
  const mixed = new Array(CELLS).fill(EMPTY);
  for (let i = 0; i < CELLS; i++) mixed[i] = i % 2 === 0 ? BLACK : WHITE;
  assert.equal(isGameOver(mixed), true);
});

test('finalScore ger tomma rutor till vinnaren (WOF-regel)', () => {
  const b = new Array(CELLS).fill(EMPTY);
  b[idx(0, 0)] = BLACK;
  b[idx(0, 1)] = BLACK;
  b[idx(1, 0)] = WHITE;
  const s = finalScore(b);
  assert.equal(s.winner, BLACK);
  assert.equal(s.black, 2 + 61);
  assert.equal(s.white, 1);
  const tie = new Array(CELLS).fill(EMPTY);
  tie[idx(0, 0)] = BLACK;
  tie[idx(0, 1)] = WHITE;
  assert.equal(finalScore(tie).winner, EMPTY);
});
