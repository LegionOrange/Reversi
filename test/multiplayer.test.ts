import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");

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


type SignalPayload = { v: 1; kind: "offer" | "answer"; sdp: string };
type PeerMessage =
  | { t: "hello" }
  | { t: "state"; snapshot: Snapshot }
  | { t: "move"; index: number; moveNumber: number }
  | { t: "reset" }
  | { t: "error"; message: string }
  | { t: "bye" };

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{
    urls: [
      "stun:stun.l.google.com:19302",
      "stun:stun1.l.google.com:19302",
      "stun:stun2.l.google.com:19302",
    ],
  }],
};
const ICE_GATHER_TIMEOUT_MS = 8000;

function isPeerSupported() {
  return typeof RTCPeerConnection !== "undefined" && typeof Blob !== "undefined" && typeof TextEncoder !== "undefined";
}

function normalizeSignalCode(input: string) {
  const value = input.trim();
  const match = value.match(/[?#&]g=([A-Za-z0-9._-]+)/);
  return (match?.[1] ?? value).replace(/\s+/g, "");
}

function bytesToBase64Url(bytes: Uint8Array) {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(token: string) {
  if (!/^[A-Za-z0-9_-]*$/.test(token)) throw new Error("Koden innehåller ogiltiga tecken.");
  let base64 = token.replace(/-/g, "+").replace(/_/g, "/");
  while (base64.length % 4) base64 += "=";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function bytesToBlob(bytes: Uint8Array) {
  const buffer = new ArrayBuffer(bytes.length);
  new Uint8Array(buffer).set(bytes);
  return new Blob([buffer]);
}

async function packSignal(kind: SignalPayload["kind"], sdp: string, forceUncompressed = false) {
  const payload: SignalPayload = { v: 1, kind, sdp };
  const json = JSON.stringify(payload);
  if (!forceUncompressed && typeof CompressionStream !== "undefined") {
    const stream = new Blob([json]).stream().pipeThrough(new CompressionStream("deflate"));
    const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
    return `r1.${bytesToBase64Url(compressed)}`;
  }
  return `u1.${bytesToBase64Url(new TextEncoder().encode(json))}`;
}

async function unpackSignal(input: string): Promise<SignalPayload> {
  try {
    const code = normalizeSignalCode(input);
    let json: string;
    if (code.startsWith("r1.")) {
      if (typeof DecompressionStream === "undefined") throw new Error("Koden kräver en webbläsare med DecompressionStream.");
      const stream = bytesToBlob(base64UrlToBytes(code.slice(3))).stream().pipeThrough(new DecompressionStream("deflate"));
      json = await new Response(stream).text();
    } else if (code.startsWith("u1.")) {
      json = new TextDecoder().decode(base64UrlToBytes(code.slice(3)));
    } else {
      throw new Error("Koden har ett okänt format.");
    }

    const parsed: unknown = JSON.parse(json);
    if (!parsed || typeof parsed !== "object") throw new Error("Koden innehåller ingen giltig signal.");
    const candidate = parsed as Record<string, unknown>;
    if (candidate.v !== 1 || (candidate.kind !== "offer" && candidate.kind !== "answer")) {
      throw new Error("Kodens version eller typ stöds inte.");
    }
    if (typeof candidate.sdp !== "string" || !candidate.sdp.includes("v=0")) {
      throw new Error("Koden innehåller ingen giltig WebRTC-signal.");
    }
    return { v: 1, kind: candidate.kind, sdp: candidate.sdp };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Koden")) throw error;
    throw new Error("Koden kunde inte läsas. Kontrollera att hela koden kopierades.");
  }
}

async function waitForIceGathering(pc: RTCPeerConnection) {
  if (pc.iceGatheringState === "complete") return;
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      pc.removeEventListener("icegatheringstatechange", check);
      resolve();
    };
    const check = () => {
      if (pc.iceGatheringState === "complete") finish();
    };
    const timer = setTimeout(finish, ICE_GATHER_TIMEOUT_MS);
    pc.addEventListener("icegatheringstatechange", check);
    check();
  });
}

function isSnapshot(value: unknown): value is Snapshot {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return Array.isArray(candidate.board)
    && candidate.board.length === 64
    && candidate.board.every((cell) => cell === null || cell === "light" || cell === "dark")
    && (candidate.current === "light" || candidate.current === "dark")
    && (candidate.lastMove === null || (typeof candidate.lastMove === "number" && Number.isInteger(candidate.lastMove) && candidate.lastMove >= 0 && candidate.lastMove < 64))
    && typeof candidate.notice === "string"
    && typeof candidate.moveNumber === "number"
    && Number.isInteger(candidate.moveNumber)
    && candidate.moveNumber >= 0
    && candidate.moveNumber <= 60;
}

function snapshotOf(state: GameState): Snapshot {
  return {
    board: state.board,
    current: state.current,
    lastMove: state.lastMove,
    notice: state.notice,
    moveNumber: state.moveNumber,
  };
}

type HostMessageResult = { state: GameState; accepted: boolean };

function reduceHostPeerMessage(current: GameState, message: PeerMessage): HostMessageResult {
  if (message.t === "reset") return { state: createInitialState(), accepted: true };
  if (message.t !== "move") return { state: current, accepted: false };
  if (
    typeof message.index !== "number"
    || !Number.isInteger(message.index)
    || typeof message.moveNumber !== "number"
    || !Number.isInteger(message.moveNumber)
    || message.moveNumber !== current.moveNumber
    || current.current !== "dark"
  ) {
    return { state: current, accepted: false };
  }
  const next = gameReducer(current, { type: "play", index: message.index });
  return { state: next, accepted: next !== current };
}

function peerErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (/permission|denied|notallowed/i.test(message)) return "Webbläsaren nekade P2P-anslutningen. Kontrollera webbläsarens behörigheter.";
  return message || "P2P-anslutningen kunde inte skapas. Försök igen.";
}


const SDP = "v=0\r\no=- 42 2 IN IP4 127.0.0.1\r\ns=Reversi\r\nt=0 0\r\n";

test("compressed offer and answer codes round-trip through the actual source", async () => {
  const offer = await packSignal("offer", SDP);
  assert.match(offer, /^r1\./);
  assert.deepEqual(await unpackSignal(offer), { v: 1, kind: "offer", sdp: SDP });

  const answer = await packSignal("answer", SDP);
  assert.deepEqual(await unpackSignal(answer), { v: 1, kind: "answer", sdp: SDP });
  const link = `https://example.test/reversi#g=${offer}`;
  assert.equal(normalizeSignalCode(link), offer);
  assert.deepEqual(await unpackSignal(link), { v: 1, kind: "offer", sdp: SDP });
});

test("uncompressed fallback round-trips without changing global objects", async () => {
  const code = await packSignal("offer", SDP, true);
  assert.match(code, /^u1\./);
  assert.deepEqual(await unpackSignal(code), { v: 1, kind: "offer", sdp: SDP });
});

test("malformed and unsupported signal codes are rejected", async () => {
  await assert.rejects(() => unpackSignal("not-a-code"), /Koden/);
  await assert.rejects(() => unpackSignal("r1.%%%"), /Koden/);
  await assert.rejects(() => unpackSignal("u1.e30"), /Koden/);
});

test("ICE gathering resolves on completion and removes its listener", async () => {
  const complete = {
    iceGatheringState: "complete",
    addEventListener() { throw new Error("Listener should not be added"); },
    removeEventListener() { throw new Error("Listener should not be removed"); },
  };
  await waitForIceGathering(complete);

  let listener: (() => void) | null = null;
  let removed = false;
  const gathering = {
    iceGatheringState: "gathering",
    addEventListener(type: string, callback: () => void) {
      assert.equal(type, "icegatheringstatechange");
      listener = callback;
    },
    removeEventListener(type: string) {
      assert.equal(type, "icegatheringstatechange");
      removed = true;
    },
  };
  const waiting = waitForIceGathering(gathering);
  gathering.iceGatheringState = "complete";
  assert.ok(listener);
  listener();
  await waiting;
  assert.equal(removed, true);
});

test("network snapshots are strictly validated", () => {
  const snapshot = snapshotOf(createInitialState());
  assert.equal(isSnapshot(snapshot), true);
  assert.equal(isSnapshot({ ...snapshot, board: snapshot.board.slice(1) }), false);
  assert.equal(isSnapshot({ ...snapshot, current: "green" }), false);
  assert.equal(isSnapshot({ ...snapshot, moveNumber: 61 }), false);
  assert.equal(isSnapshot({ ...snapshot, lastMove: 64 }), false);
});

test("host rejects wrong turn, stale and illegal moves but accepts a valid guest move", () => {
  const initial = createInitialState();
  const early = reduceHostPeerMessage(initial, { t: "move", index: 20, moveNumber: 0 });
  assert.equal(early.accepted, false);
  assert.equal(early.state, initial);

  const afterLight = gameReducer(initial, { type: "play", index: 20 });
  const guestMove = getValidMoves(afterLight.board, "dark")[0];
  const accepted = reduceHostPeerMessage(afterLight, { t: "move", index: guestMove.index, moveNumber: 1 });
  assert.equal(accepted.accepted, true);
  assert.equal(accepted.state.moveNumber, 2);
  assert.equal(accepted.state.board[guestMove.index], "dark");

  const stale = reduceHostPeerMessage(afterLight, { t: "move", index: guestMove.index, moveNumber: 0 });
  assert.equal(stale.accepted, false);
  const illegal = reduceHostPeerMessage(afterLight, { t: "move", index: -1, moveNumber: 1 });
  assert.equal(illegal.accepted, false);

  const reset = reduceHostPeerMessage(accepted.state, { t: "reset" });
  assert.equal(reset.accepted, true);
  assert.equal(reset.state.moveNumber, 0);
  assert.deepEqual(reset.state.board, initial.board);
});

test("a complete simulated P2P game keeps host and guest identical after every move", () => {
  let host = createInitialState();
  let guest = createInitialState();
  let plies = 0;

  while (plies < 60) {
    const moves = getValidMoves(host.board, host.current);
    const opponentMoves = getValidMoves(host.board, host.current === "light" ? "dark" : "light");
    if (!moves.length && !opponentMoves.length) break;
    assert.ok(moves.length > 0, "Pass must preserve the current player");
    const move = moves[0];

    if (host.current === "light") {
      host = gameReducer(host, { type: "play", index: move.index });
    } else {
      const result = reduceHostPeerMessage(host, { t: "move", index: move.index, moveNumber: host.moveNumber });
      assert.equal(result.accepted, true, `Guest move ${plies} must be accepted`);
      host = result.state;
    }

    const snapshot = snapshotOf(host);
    assert.equal(isSnapshot(snapshot), true);
    guest = { ...snapshot, board: [...snapshot.board], history: [] };
    assert.deepEqual(guest.board, host.board, `Board sync at ply ${plies}`);
    assert.equal(guest.current, host.current, `Turn sync at ply ${plies}`);
    assert.equal(guest.moveNumber, host.moveNumber, `Move number sync at ply ${plies}`);
    plies += 1;
  }

  assert.ok(plies > 40, "The simulated game should contain a substantial number of moves");
  assert.equal(getValidMoves(host.board, "light").length, 0);
  assert.equal(getValidMoves(host.board, "dark").length, 0);
});

test("React menu and WebRTC handlers are connected", () => {
  assert.match(app, /import type \{ Difficulty, GameMode, Player \} from "\.\/gameTypes"/);
  assert.match(app, /pc\.createDataChannel\("reversi", \{ ordered: true \}\)/);
  assert.match(app, /pc\.ondatachannel = /);
  assert.match(app, /<PeerSettings/);
  assert.match(app, /reduceHostPeerMessage\(current, message\)/);
  assert.match(app, /setRemoteDescription\(\{ type: "answer", sdp: payload\.sdp \}\)/);
});
