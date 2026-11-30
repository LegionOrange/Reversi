import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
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

test('main.js importerar alla symboler den använder från othello.js (regression: EMPTY saknades)', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const src = readFileSync(join(here, '..', 'src', 'main.js'), 'utf8');
  const importBlock = src.match(/import\s*{([^}]*)}\s*from\s*'\.\/othello\.js'/s)[1];
  const imported = importBlock.split(',').map((s) => s.trim());
  for (const name of ['BLACK', 'WHITE', 'EMPTY', 'isGameOver', 'finalScore', 'applyMove', 'validMoves']) {
    assert.ok(imported.includes(name), `main.js saknar import av ${name}`);
  }
  for (const m of src.matchAll(/\b([A-Z][A-Z_]{2,})\b/g)) {
    const sym = m[1];
    if (['BLACK', 'WHITE', 'EMPTY'].includes(sym)) {
      assert.ok(imported.includes(sym), `main.js använder ${sym} men importerar den inte`);
    }
  }
});
