type Player = "light" | "dark";
type Cell = Player | null;
type Board = Cell[];
type Move = { index: number; flips: number[] };
type GameMode = "cpu" | "local" | "p2p";
type Difficulty = "easy" | "normal" | "hard" | "expert";
type PeerRole = "host" | "guest";
type PeerStatus = "idle" | "preparing" | "waiting" | "connecting" | "connected" | "error";

type Snapshot = {
  board: Board;
  current: Player;
  lastMove: number | null;
  notice: string;
  moveNumber: number;
};

type GameState = Snapshot & { history: Snapshot[] };
type GameAction =
  | { type: "play"; index: number }
  | { type: "undo"; steps: number }
  | { type: "reset" }
  | { type: "sync"; snapshot: GameState };

type LodGeometries = {
  high: LatheGeometry;
  medium: LatheGeometry;
  low: LatheGeometry;
};

type DiscResources = {
  geometries: LodGeometries;
  materials: MeshPhysicalMaterial[];
};

type MarkerResources = {
  geometries: LodGeometries;
  material: MeshPhysicalMaterial;
  activeMaterial?: MeshPhysicalMaterial;
};

type GridLineInstance = {
  position: [number, number, number];
  scale: [number, number, number];
};

type BoardLodResources = {
  lod: LOD;
  geometry: BoxGeometry;
  lineGeometry: PlaneGeometry;
  materials: (MeshPhysicalMaterial | MeshStandardMaterial)[];
  lineMaterials: (MeshStandardMaterial | MeshBasicMaterial)[];
};

const HUMAN_PLAYER: Player = "light";
const DIRECTIONS = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1], [0, 1],
  [1, -1], [1, 0], [1, 1],
];

const POSITION_WEIGHTS = [
  100, -25, 10, 5, 5, 10, -25, 100,
  -25, -45, -5, -5, -5, -5, -45, -25,
  10, -5, 8, 2, 2, 8, -5, 10,
  5, -5, 2, 1, 1, 2, -5, 5,
  5, -5, 2, 1, 1, 2, -5, 5,
  10, -5, 8, 2, 2, 8, -5, 10,
  -25, -45, -5, -5, -5, -5, -45, -25,
  100, -25, 10, 5, 5, 10, -25, 100,
];

const otherPlayer = (player: Player): Player => player === "light" ? "dark" : "light";
const playerName = (player: Player) => player === "light" ? "Ljusa" : "Mörka";
const inside = (row: number, col: number) => row >= 0 && row < 8 && col >= 0 && col < 8;
const squareX = (index: number) => (index % 8) - 3.5;
const squareZ = (index: number) => Math.floor(index / 8) - 3.5;

function boardIndexFromPoint(x: number, z: number): number | null {
  if (x < -4 || x >= 4 || z < -4 || z >= 4) return null;
  const col = Math.floor(x + 4);
  const row = Math.floor(z + 4);
  return row * 8 + col;
}

const BOARD_TOP_Y = 0.06;
const GRID_LINE_Y = 0.0615;
const GRID_LINE_WIDTH = 0.032;
const DISC_HALF_HEIGHT = 0.046;
const DISC_REST_Y = BOARD_TOP_Y + DISC_HALF_HEIGHT + 0.006;
const BOARD_LOD_DISTANCES = [0, 34, 58] as const;
const DISC_LOD_DISTANCES = [0, 26, 46] as const;
const MARKER_LOD_DISTANCES = [0, 22, 40] as const;
const LOD_KEYS = ["high", "medium", "low"] as const;

function createGridLineInstances(): GridLineInstance[] {
  const lines: GridLineInstance[] = [];
  for (let index = 0; index <= 8; index += 1) {
    const offset = -4 + index;
    lines.push(
      { position: [0, GRID_LINE_Y, offset], scale: [8, GRID_LINE_WIDTH, 1] },
      { position: [offset, GRID_LINE_Y, 0], scale: [GRID_LINE_WIDTH, 8, 1] },
    );
  }
  return lines;
}

const GRID_LINES = createGridLineInstances();

// De fyra gridkors som är inringade i användarens referensbild.
const INTERSECTION_MARKERS = [
  [-2, -2],
  [2, -2],
  [-2, 2],
  [2, 2],
] as const;

function createInitialBoard(): Board {
  const board = Array<Cell>(64).fill(null);
  board[27] = "light";
  board[28] = "dark";
  board[35] = "dark";
  board[36] = "light";
  return board;
}

function getFlips(board: Board, index: number, player: Player): number[] {
  if (board[index]) return [];
  const row = Math.floor(index / 8);
  const col = index % 8;
  const opponent = otherPlayer(player);
  const flipped: number[] = [];

  for (const [dr, dc] of DIRECTIONS) {
    let r = row + dr;
    let c = col + dc;
    const line: number[] = [];

    while (inside(r, c) && board[r * 8 + c] === opponent) {
      line.push(r * 8 + c);
      r += dr;
      c += dc;
    }

    if (line.length && inside(r, c) && board[r * 8 + c] === player) {
      flipped.push(...line);
    }
  }

  return flipped;
}

function getValidMoves(board: Board, player: Player): Move[] {
  const moves: Move[] = [];
  for (let index = 0; index < 64; index += 1) {
    const flips = getFlips(board, index, player);
    if (flips.length) moves.push({ index, flips });
  }
  return moves;
}

function applyMove(board: Board, move: Move, player: Player): Board {
  const next = [...board];
  next[move.index] = player;
  for (const index of move.flips) next[index] = player;
  return next;
}

function createInitialState(): GameState {
  return {
    board: createInitialBoard(),
    current: "light",
    lastMove: null,
    notice: "",
    moveNumber: 0,
    history: [],
  };
}

function gameReducer(state: GameState, action: GameAction): GameState {
  if (action.type === "reset") return createInitialState();
  if (action.type === "sync") return action.snapshot;

  if (action.type === "undo") {
    if (!state.history.length) return state;
    const target = Math.max(0, state.history.length - action.steps);
    const snapshot = state.history[target];
    return { ...snapshot, history: state.history.slice(0, target) };
  }

  const move = getValidMoves(state.board, state.current).find((item) => item.index === action.index);
  if (!move) return state;

  const board = applyMove(state.board, move, state.current);
  const opponent = otherPlayer(state.current);
  const opponentMoves = getValidMoves(board, opponent);
  const ownMoves = getValidMoves(board, state.current);
  let current = opponent;
  let notice = "";

  if (!opponentMoves.length && ownMoves.length) {
    current = state.current;
    notice = `${playerName(opponent)} står över`;
  } else if (!opponentMoves.length && !ownMoves.length) {
    notice = "Spelet är slut";
  }

  const snapshot: Snapshot = {
    board: state.board,
    current: state.current,
    lastMove: state.lastMove,
    notice: state.notice,
    moveNumber: state.moveNumber,
  };

  return {
    board,
    current,
    lastMove: move.index,
    notice,
    moveNumber: state.moveNumber + 1,
    history: [...state.history, snapshot],
  };
}

function evaluateBoard(board: Board, root: Player): number {
  const opponent = otherPlayer(root);
  let positional = 0;
  let discs = 0;

  board.forEach((cell, index) => {
    if (cell === root) {
      positional += POSITION_WEIGHTS[index];
      discs += 1;
    } else if (cell === opponent) {
      positional -= POSITION_WEIGHTS[index];
      discs -= 1;
    }
  });

  const mobility = getValidMoves(board, root).length - getValidMoves(board, opponent).length;
  return positional + discs * 2 + mobility * 14;
}

function minimax(
  board: Board,
  player: Player,
  depth: number,
  alpha: number,
  beta: number,
  root: Player,
): number {
  const opponent = otherPlayer(player);
  const moves = getValidMoves(board, player);
  const opponentMoves = getValidMoves(board, opponent);

  if (!moves.length && !opponentMoves.length) {
    const rootOpponent = otherPlayer(root);
    let difference = 0;
    board.forEach((cell) => {
      if (cell === root) difference += 1;
      if (cell === rootOpponent) difference -= 1;
    });
    return difference * 1000 + evaluateBoard(board, root);
  }

  if (depth === 0) return evaluateBoard(board, root);
  if (!moves.length) return minimax(board, opponent, depth - 1, alpha, beta, root);

  const maximizing = player === root;
  let value = maximizing ? -Infinity : Infinity;
  const ordered = [...moves].sort((a, b) => POSITION_WEIGHTS[b.index] - POSITION_WEIGHTS[a.index]);

  for (const move of ordered) {
    const next = applyMove(board, move, player);
    const score = minimax(next, opponent, depth - 1, alpha, beta, root);

    if (maximizing) {
      value = Math.max(value, score);
      alpha = Math.max(alpha, value);
    } else {
      value = Math.min(value, score);
      beta = Math.min(beta, value);
    }

    if (beta <= alpha) break;
  }

  return value;
}

function chooseCpuMove(board: Board, player: Player, difficulty: Difficulty): Move | null {
  const moves = getValidMoves(board, player);
  if (!moves.length) return null;
  if (difficulty === "easy") return moves[Math.floor(Math.random() * moves.length)];

  let bestScore = -Infinity;
  let bestMoves: Move[] = [];
  const ordered = [...moves].sort((a, b) => POSITION_WEIGHTS[b.index] - POSITION_WEIGHTS[a.index]);

  for (const move of ordered) {
    const next = applyMove(board, move, player);
    const score = difficulty === "normal"
      ? evaluateBoard(next, player) + Math.random() * 6
      : minimax(
          next,
          otherPlayer(player),
          difficulty === "expert" ? 4 : 3,
          -Infinity,
          Infinity,
          player,
        );

    if (score > bestScore + 0.001) {
      bestScore = score;
      bestMoves = [move];
    } else if (Math.abs(score - bestScore) <= 0.001) {
      bestMoves.push(move);
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)] ?? moves[0];
}



const assert = (condition: boolean, message: string) => {
  if (!condition) throw new Error(message);
};

const initial = createInitialState();
assert(getValidMoves(initial.board, "light").map((move) => move.index).sort((a, b) => a - b).join(",") === "20,29,34,43", "Initial moves");
const played = gameReducer(initial, { type: "play", index: 20 });
assert(played.board[20] === "light" && played.board[28] === "light", "Placement and flip");
assert(played.current === "dark" && played.history.length === 1, "Turn and history");
const undone = gameReducer(played, { type: "undo", steps: 1 });
assert(undone.board.join(",") === initial.board.join(",") && undone.current === "light" && undone.history.length === 0, "Undo");

for (const difficulty of ["easy", "normal", "hard", "expert"] as Difficulty[]) {
  const move = chooseCpuMove(initial.board, "light", difficulty);
  assert(move !== null && getValidMoves(initial.board, "light").some((item) => item.index === move.index), `CPU ${difficulty}`);
}

let completedGames = 0;
let observedPasses = 0;
for (let seed = 1; seed <= 40; seed += 1) {
  let value = seed;
  const random = () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
  let state = createInitialState();
  let plies = 0;
  while (plies < 60) {
    const moves = getValidMoves(state.board, state.current);
    const opponentMoves = getValidMoves(state.board, otherPlayer(state.current));
    if (!moves.length && !opponentMoves.length) break;
    assert(moves.length > 0, "Pass was not applied automatically");
    const previousPlayer = state.current;
    const move = moves[Math.floor(random() * moves.length)];
    state = gameReducer(state, { type: "play", index: move.index });
    if (state.notice.includes("står över")) {
      observedPasses += 1;
      assert(state.current === previousPlayer, "Pass keeps turn");
    }
    plies += 1;
  }
  const lightMoves = getValidMoves(state.board, "light");
  const darkMoves = getValidMoves(state.board, "dark");
  assert(!lightMoves.length && !darkMoves.length, "Game reaches terminal state");
  assert(state.moveNumber <= 60, "Move limit");
  completedGames += 1;
}

console.log(JSON.stringify({ initialMoves: [20, 29, 34, 43], cpuLevels: 4, completedGames, observedPasses, status: "all checks passed" }));

const losingTerminal = Array<Cell>(64).fill("dark");
losingTerminal[0] = "light";
const terminalFromLight = minimax(losingTerminal, "light", 2, -Infinity, Infinity, "light");
const terminalFromDark = minimax(losingTerminal, "dark", 2, -Infinity, Infinity, "light");
assert(terminalFromLight === terminalFromDark && terminalFromLight < 0, "Terminal evaluation is root-relative");
const winningTerminal = Array<Cell>(64).fill("light");
winningTerminal[0] = "dark";
assert(minimax(winningTerminal, "dark", 2, -Infinity, Infinity, "light") > 0, "Winning terminal evaluation");
console.log(JSON.stringify({ terminalEvaluation: "root-relative checks passed" }));


let raycastCenterChecks = 0;
for (let index = 0; index < 64; index += 1) {
  const x = squareX(index);
  const z = squareZ(index);
  assert(boardIndexFromPoint(x, z) === index, `Raycast center ${index}`);
  raycastCenterChecks += 1;
  for (const [dx, dz] of [[-0.49, -0.49], [-0.49, 0.49], [0.49, -0.49], [0.49, 0.49]]) {
    assert(boardIndexFromPoint(x + dx, z + dz) === index, `Raycast interior ${index}`);
    raycastCenterChecks += 1;
  }
}
assert(boardIndexFromPoint(-4, -4) === 0, "Inclusive top-left outer boundary");
assert(boardIndexFromPoint(3.999999, 3.999999) === 63, "Inclusive bottom-right interior");
assert(boardIndexFromPoint(4, 0) === null, "Excluded right outer boundary");
assert(boardIndexFromPoint(-4.000001, 0) === null, "Excluded left exterior");
assert(boardIndexFromPoint(0, 4) === null, "Excluded bottom outer boundary");
assert(boardIndexFromPoint(0, -4.000001) === null, "Excluded top exterior");
assert(boardIndexFromPoint(0, -3.5) === 4, "Internal vertical boundary belongs to right cell");
assert(boardIndexFromPoint(-0.000001, -3.5) === 3, "Internal vertical boundary belongs to left cell");
assert(boardIndexFromPoint(-3.5, 0) === 32, "Internal horizontal boundary belongs to lower cell");
assert(boardIndexFromPoint(-3.5, -0.000001) === 24, "Internal horizontal boundary belongs to upper cell");
console.log(JSON.stringify({ raycastCenterChecks, raycastBoundaries: 10, status: "raycast mapping passed" }));




assert(GRID_LINES.length === 18, "Eighteen painted grid lines");
assert(GRID_LINES.every((line) => line.position[1] === GRID_LINE_Y && GRID_LINE_Y > BOARD_TOP_Y), "Grid sits above one continuous felt surface");
for (let index = 0; index <= 8; index += 1) {
  const offset = -4 + index;
  assert(GRID_LINES.some((line) => line.position[0] === 0 && line.position[2] === offset && line.scale[0] === 8), `Horizontal line ${offset}`);
  assert(GRID_LINES.some((line) => line.position[2] === 0 && line.position[0] === offset && line.scale[1] === 8), `Vertical line ${offset}`);
}
assert(INTERSECTION_MARKERS.length === 4, "Four flat intersection markers");
console.log(JSON.stringify({ paintedGridLines: GRID_LINES.length, gridWidth: GRID_LINE_WIDTH, intersectionMarkers: INTERSECTION_MARKERS.length, status: "current grid and logic checks passed" }));
