import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLACK, WHITE, createInitialBoard, applyMove, validMoves, isGameOver, opponent, finalScore,
} from '../src/othello.js';
import { chooseMove } from '../src/ai.js';

test('hela partier avslutas alltid (speglar playTurn-logiken i main.js)', () => {
  for (let g = 0; g < 20; g++) {
    let board = createInitialBoard();
    let turn = BLACK;
    const humanColor = g % 2 === 0 ? BLACK : WHITE;
    let plies = 0;
    let done = false;
    while (!done && plies < 200) {
      plies++;
      if (isGameOver(board)) {
        done = true;
        break;
      }
      const moves = validMoves(board, turn);
      if (moves.length === 0) {
        turn = opponent(turn);
        continue;
      }
      const move = turn === humanColor
        ? moves[(Math.random() * moves.length) | 0]
        : chooseMove(board, turn, 'hard', { timeMs: 60 });
      if (move === -1 || !moves.includes(move)) {
        turn = opponent(turn);
        continue;
      }
      board = applyMove(board, move, turn).board;
      turn = opponent(turn);
    }
    assert.ok(done, `parti ${g} hängde sig efter ${plies} drag`);
    const fs = finalScore(board);
    assert.ok(fs.winner === BLACK || fs.winner === WHITE || fs.black === fs.white);
    assert.ok(fs.black + fs.white >= 4);
  }
});
