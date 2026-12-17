export const EMPTY = 0;
export const BLACK = 1;
export const WHITE = 2;

export const SIZE = 8;
export const CELLS = SIZE * SIZE;

export const DIRS = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
];

export function opponent(color) {
  return color === BLACK ? WHITE : BLACK;
}

export function idx(r, c) {
  return r * SIZE + c;
}

export function rowOf(i) {
  return (i / SIZE) | 0;
}

export function colOf(i) {
  return i % SIZE;
}

export function squareName(i) {
  return String.fromCharCode(65 + colOf(i)) + (rowOf(i) + 1);
}

export function createInitialBoard() {
  const b = new Array(CELLS).fill(EMPTY);
  b[idx(3, 3)] = WHITE;
  b[idx(3, 4)] = BLACK;
  b[idx(4, 3)] = BLACK;
  b[idx(4, 4)] = WHITE;
  return b;
}

export function cloneBoard(b) {
  return b.slice();
}

export function getFlips(board, index, color) {
  const r0 = rowOf(index);
  const c0 = colOf(index);
  if (board[index] !== EMPTY) return [];
  const opp = opponent(color);
  const flips = [];
  for (const [dr, dc] of DIRS) {
    const line = [];
    let r = r0 + dr;
    let c = c0 + dc;
    while (r >= 0 && r < SIZE && c >= 0 && c < SIZE) {
      const v = board[idx(r, c)];
      if (v === opp) {
        line.push(idx(r, c));
      } else if (v === color) {
        if (line.length > 0) flips.push(...line);
        break;
      } else {
        break;
      }
      r += dr;
      c += dc;
    }
  }
  return flips;
}

export function isValidMove(board, index, color) {
  return getFlips(board, index, color).length > 0;
}

export function validMoves(board, color) {
  const moves = [];
  for (let i = 0; i < CELLS; i++) {
    if (board[i] === EMPTY && getFlips(board, i, color).length > 0) moves.push(i);
  }
  return moves;
}

export function applyMove(board, index, color) {
  const next = cloneBoard(board);
  const flips = getFlips(next, index, color);
  next[index] = color;
  for (const f of flips) next[f] = color;
  return { board: next, flips };
}

export function countDiscs(board) {
  let black = 0;
  let white = 0;
  for (let i = 0; i < CELLS; i++) {
    if (board[i] === BLACK) black++;
    else if (board[i] === WHITE) white++;
  }
  return { black, white, empty: CELLS - black - white };
}

export function hasAnyMove(board, color) {
  for (let i = 0; i < CELLS; i++) {
    if (board[i] === EMPTY && getFlips(board, i, color).length > 0) return true;
  }
  return false;
}

export function isGameOver(board) {
  if (countDiscs(board).empty === 0) return true;
  return !hasAnyMove(board, BLACK) && !hasAnyMove(board, WHITE);
}

export function winner(board) {
  const { black, white } = countDiscs(board);
  if (black > white) return BLACK;
  if (white > black) return WHITE;
  return EMPTY;
}

export function finalScore(board) {
  const { black, white, empty } = countDiscs(board);
  if (black > white) return { black: black + empty, white, winner: BLACK };
  if (white > black) return { black, white: white + empty, winner: WHITE };
  return { black, white, winner: EMPTY };
}

export function playRandomGame(rng = Math.random) {
  let board = createInitialBoard();
  let color = BLACK;
  let passes = 0;
  while (!isGameOver(board) && passes < 2) {
    const moves = validMoves(board, color);
    if (moves.length === 0) {
      passes++;
      color = opponent(color);
      continue;
    }
    passes = 0;
    const m = moves[(rng() * moves.length) | 0];
    board = applyMove(board, m, color).board;
    color = opponent(color);
  }
  return board;
}
