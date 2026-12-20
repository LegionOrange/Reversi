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



class Group {}
class Mesh {
  constructor(geometry, material) {
    this.geometry = geometry;
    this.material = material;
    this.castShadow = false;
    this.receiveShadow = false;
    this.name = "";
  }
}
class LOD {
  constructor() { this.levels = []; this.children = []; this.autoUpdate = true; }
  addLevel(object, distance) { this.levels.push({ object, distance }); this.children.push(object); }
}
const MathUtils = { damp: (current, target) => target };
const DISC_FLIP_LAMBDA = 6;
const MARKER_MOTION_LAMBDA = 8;
const INTRODUCTION_DURATION_SECONDS = 0.56;
let activeEffects = null;
const useRef = (current) => ({ current });
const useMemo = (factory) => factory();
const useEffect = (effect) => { if (activeEffects) activeEffects.push(effect); };
const useFrame = () => {};
const memo = (component) => component;
function mount(component, props) {
  const effects = [];
  activeEffects = effects;
  const instance = component(props);
  activeEffects = null;
  const cleanups = effects.map((effect) => effect()).filter((cleanup) => typeof cleanup === "function");
  return {
    instance,
    unmount: () => cleanups.forEach((cleanup) => cleanup()),
  };
}

function createLatheLod(
  geometries: LodGeometries,
  material: MeshPhysicalMaterial | MeshPhysicalMaterial[],
  distances: readonly number[],
) {
  const lod = new LOD();
  lod.autoUpdate = true;
  LOD_KEYS.forEach((key, index) => {
    const mesh = new Mesh(geometries[key], material);
    mesh.name = key;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    lod.addLevel(mesh, distances[index]);
  });
  // LOD-omslaget äger inga GPU-resurser. Delade geometrier och material städas av GameScene.
  return lod;
}


const Disc = memo(function Disc({ index, color, resources }: { index: number; color: Player; resources: DiscResources }) {
  const group = useRef<Group | null>(null);
  const rotation = useRef(color === "dark" ? Math.PI : 0);
  const target = useRef(rotation.current);
  const previousColor = useRef(color);
  const born = useRef<number | null>(null);
  const lod = useMemo(() => createLatheLod(resources.geometries, resources.materials, DISC_LOD_DISTANCES), [resources]);

  useFrame((state, delta) => {
    const object = group.current;
    if (!object) return;
    if (born.current === null) born.current = state.clock.elapsedTime;

    if (previousColor.current !== color) {
      target.current += Math.PI;
      previousColor.current = color;
    }

    rotation.current = MathUtils.damp(rotation.current, target.current, DISC_FLIP_LAMBDA, delta);
    object.rotation.x = rotation.current;

    const age = state.clock.elapsedTime - (born.current ?? state.clock.elapsedTime);
    const t = Math.min(1, age / INTRODUCTION_DURATION_SECONDS);
    const ease = 1 - Math.pow(1 - t, 3);
    const remaining = Math.abs(target.current - rotation.current);
    const flipProgress = Math.min(1, Math.max(0, 1 - remaining / Math.PI));
    const lift = Math.sin(flipProgress * Math.PI) * 0.38;

    object.position.y = DISC_REST_Y + (1 - ease) * 1.25 + lift;
    object.scale.setScalar(Math.max(0.001, ease));
  });

  return { group, lod };
});


const MoveMarker = memo(function MoveMarker({ index, active, resources }: { index: number; active: boolean; resources: MarkerResources }) {
  const group = useRef<Group | null>(null);
  const lod = useMemo(() => createLatheLod(resources.geometries, resources.material, MARKER_LOD_DISTANCES), [resources]);

  useEffect(() => {
    const material = active ? (resources.activeMaterial ?? resources.material) : resources.material;
    lod.levels.forEach((level) => {
      (level.object as Mesh).material = material;
    });
  }, [active, lod, resources]);

  useFrame((_, delta) => {
    const object = group.current;
    if (!object) return;
    const scale = MathUtils.damp(object.scale.x, active ? 1.16 : 1, MARKER_MOTION_LAMBDA, delta);
    object.scale.setScalar(scale);
    object.position.y = MathUtils.damp(object.position.y, active ? 0.088 : 0.074, MARKER_MOTION_LAMBDA, delta);
  });

  return { group, lod };
});



const assert = (condition, message) => { if (!condition) throw new Error(message); };
const geometries = { high: { name: "high" }, medium: { name: "medium" }, low: { name: "low" } };
const markerResources = { geometries, material: { name: "marker" }, activeMaterial: { name: "active" } };
const discResources = { geometries, materials: [{ name: "edge" }, { name: "light" }, { name: "dark" }] };
let state = createInitialState();
const initialMoves = getValidMoves(state.board, state.current);
assert(initialMoves.map((move) => move.index).join(",") === "20,29,34,43", "Unexpected initial moves");
const initialMarkers = initialMoves.map((move) => mount(MoveMarker, { index: move.index, active: false, resources: markerResources }));
assert(initialMarkers.every((marker) => marker.instance.lod.levels.length === 3), "Initial marker LODs mounted");

state = gameReducer(state, { type: "play", index: 20 });
assert(state.board[20] === "light" && state.moveNumber === 1 && state.current === "dark", "First move was not applied");
const nextMoves = getValidMoves(state.board, state.current);
assert(nextMoves.length > 0, "CPU must have a response after the first move");
initialMarkers.forEach((marker) => marker.unmount());
const nextMarkers = nextMoves.map((move) => mount(MoveMarker, { index: move.index, active: false, resources: markerResources }));
const placedDisc = mount(Disc, { index: 20, color: "light", resources: discResources });
assert(placedDisc.instance.lod.levels.length === 3, "Placed disc LOD mounted");
nextMarkers.forEach((marker) => marker.unmount());
placedDisc.unmount();
console.log(JSON.stringify({ test: "actual first-move component lifecycle without LOD.dispose", initialMarkers: initialMarkers.length, nextMarkers: nextMarkers.length, placedDisc: state.board[20], moveNumber: state.moveNumber, lodDisposeMethod: false, status: "passed" }));
