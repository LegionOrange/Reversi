import React, { memo, useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, OrbitControls, RoundedBox } from "@react-three/drei";
import {
  ACESFilmicToneMapping,
  BoxGeometry,
  CanvasTexture,
  ClampToEdgeWrapping,
  DoubleSide,
  Group,
  InstancedMesh,
  LatheGeometry,
  LOD,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PlaneGeometry,
  Raycaster,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from "three";
import type { PerspectiveCamera } from "three";

type Player = "light" | "dark";
type Cell = Player | null;
type Board = Cell[];
type Move = { index: number; flips: number[] };
type GameMode = "cpu" | "local" | "p2p";
type Difficulty = "easy" | "normal" | "hard";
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
  /** Ljus kant plus de två vändbara sidorna. */
  materials: MeshPhysicalMaterial[];
  /** Samma sidor med mörk kant; byts vid flipens mitt utan att återskapa LOD. */
  darkMaterials: MeshPhysicalMaterial[];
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
// Porträttkameran ligger cirka 30–35 enheter bort. Behåll detaljerna på det avståndet.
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
    const score = difficulty === "hard"
      ? minimax(next, otherPlayer(player), 3, -Infinity, Infinity, player)
      : evaluateBoard(next, player) + Math.random() * 6;

    if (score > bestScore + 0.001) {
      bestScore = score;
      bestMoves = [move];
    } else if (Math.abs(score - bestScore) <= 0.001) {
      bestMoves.push(move);
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)] ?? moves[0];
}

function createStoneTexture() {
  const canvas = document.createElement("canvas");
  const heightCanvas = document.createElement("canvas");
  canvas.width = canvas.height = heightCanvas.width = heightCanvas.height = 256;
  const context = canvas.getContext("2d")!;
  const heightContext = heightCanvas.getContext("2d")!;
  context.scale(0.5, 0.5);
  heightContext.scale(0.5, 0.5);
  let value = 83;
  const random = () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };

  context.fillStyle = "#302e2b";
  context.fillRect(0, 0, 512, 512);
  heightContext.fillStyle = "#808080";
  heightContext.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 3000; i += 1) {
    const shade = Math.floor(34 + random() * 38);
    const heightShade = Math.floor(92 + random() * 72);
    const x = random() * 512;
    const y = random() * 512;
    const size = 0.5 + random() * 2.5;
    const alpha = 0.05 + random() * 0.11;
    context.globalAlpha = alpha;
    context.fillStyle = `rgb(${shade}, ${shade - 2}, ${shade - 4})`;
    context.fillRect(x, y, size, size);
    heightContext.globalAlpha = alpha;
    heightContext.fillStyle = `rgb(${heightShade}, ${heightShade}, ${heightShade})`;
    heightContext.fillRect(x, y, size, size);
  }

  for (let i = 0; i < 12; i += 1) {
    const y = random() * 512;
    const phase = random() * Math.PI * 2;
    const path = new Path2D();
    for (let x = -10; x <= 522; x += 5) {
      const yy = y + Math.sin(x * 0.009 + phase) * (8 + random() * 5) + Math.sin(x * 0.027 + phase) * 2;
      if (x === -10) path.moveTo(x, yy);
      else path.lineTo(x, yy);
    }
    const alpha = 0.03 + random() * 0.04;
    context.strokeStyle = i % 3 === 0 ? "#8a867e" : "#111110";
    context.globalAlpha = alpha;
    context.lineWidth = 0.5 + random() * 1.4;
    context.stroke(path);
    heightContext.strokeStyle = i % 3 === 0 ? "#a0a0a0" : "#606060";
    heightContext.globalAlpha = alpha * 1.8;
    heightContext.lineWidth = 1;
    heightContext.stroke(path);
  }

  context.globalAlpha = 1;
  heightContext.globalAlpha = 1;
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const bumpMap = new CanvasTexture(heightCanvas);
  bumpMap.wrapS = bumpMap.wrapT = RepeatWrapping;
  bumpMap.anisotropy = 8;
  texture.userData.bumpMap = bumpMap;
  return texture;
}

function createPlasticTexture(base: string, dark: string, light: string, seed: number) {
  const size = 256;
  const canvas = document.createElement("canvas");
  const heightCanvas = document.createElement("canvas");
  const roughnessCanvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  heightCanvas.width = heightCanvas.height = size;
  roughnessCanvas.width = roughnessCanvas.height = size;
  const context = canvas.getContext("2d")!;
  const heightContext = heightCanvas.getContext("2d")!;
  const roughnessContext = roughnessCanvas.getContext("2d")!;
  let value = seed;
  const random = () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
  const rgb = (color: string) => [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16));
  const baseRgb = rgb(base);
  const darkRgb = rgb(dark);
  const lightRgb = rgb(light);
  const colorImage = context.createImageData(size, size);
  const heightImage = heightContext.createImageData(size, size);
  const roughnessImage = roughnessContext.createImageData(size, size);

  // Formsprutad plast har fin apelsinskalsstruktur, inte långa metalliska repor.
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const offset = (y * size + x) * 4;
      const fine = random() - 0.5;
      const pit = random() > 0.992 ? (random() - 0.5) * 24 : 0;
      const orangePeel = Math.sin(x * 0.16 + Math.sin(y * 0.051) * 1.7)
        * Math.sin(y * 0.13 + Math.sin(x * 0.043) * 1.4);
      const grain = fine * 5 + orangePeel * 1.8;
      for (let channel = 0; channel < 3; channel += 1) {
        const tint = fine > 0
          ? (lightRgb[channel] - baseRgb[channel]) * fine * 0.12
          : (darkRgb[channel] - baseRgb[channel]) * -fine * 0.12;
        colorImage.data[offset + channel] = Math.max(0, Math.min(255, baseRgb[channel] + grain + tint));
      }
      colorImage.data[offset + 3] = 255;
      const height = 128 + fine * 42 + orangePeel * 20 + pit;
      heightImage.data[offset] = height;
      heightImage.data[offset + 1] = height;
      heightImage.data[offset + 2] = height;
      heightImage.data[offset + 3] = 255;
      const roughness = 226 + fine * 22 + orangePeel * 12 + pit * 0.2;
      roughnessImage.data[offset] = roughness;
      roughnessImage.data[offset + 1] = roughness;
      roughnessImage.data[offset + 2] = roughness;
      roughnessImage.data[offset + 3] = 255;
    }
  }
  context.putImageData(colorImage, 0, 0);
  heightContext.putImageData(heightImage, 0, 0);
  roughnessContext.putImageData(roughnessImage, 0, 0);

  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const bumpMap = new CanvasTexture(heightCanvas);
  bumpMap.wrapS = bumpMap.wrapT = RepeatWrapping;
  bumpMap.anisotropy = 8;
  const roughnessMap = new CanvasTexture(roughnessCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = RepeatWrapping;
  roughnessMap.anisotropy = 8;
  texture.userData.bumpMap = bumpMap;
  texture.userData.roughnessMap = roughnessMap;
  return texture;
}

function createFeltTexture(base: string, dark: string, light: string, seed: number) {
  // En enda färgyta över hela brädet. Fibrerna ritas direkt i pixelbuffertarna,
  // vilket är mycket billigare än tusentals canvas-kurvor i WebKit.
  const size = 1024;
  const macroSize = 128;
  const canvas = document.createElement("canvas");
  const heightCanvas = document.createElement("canvas");
  const normalCanvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  heightCanvas.width = heightCanvas.height = size;
  normalCanvas.width = normalCanvas.height = size;
  const context = canvas.getContext("2d")!;
  const heightContext = heightCanvas.getContext("2d")!;
  const normalContext = normalCanvas.getContext("2d")!;
  let value = seed;
  const random = () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
  const rgb = (color: string) => [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16));
  const baseRgb = rgb(base);
  const darkRgb = rgb(dark);
  const lightRgb = rgb(light);

  // Lågfrekvent, icke-periodisk variation som inte upprepas mellan rutorna.
  const hash = (x: number, y: number) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967295;
  };
  const fade = (t: number) => t * t * (3 - 2 * t);
  const noise = (x: number, y: number) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const tx = fade(x - x0);
    const ty = fade(y - y0);
    const a = hash(x0, y0);
    const b = hash(x0 + 1, y0);
    const c = hash(x0, y0 + 1);
    const d = hash(x0 + 1, y0 + 1);
    const upper = a + (b - a) * tx;
    const lower = c + (d - c) * tx;
    return upper + (lower - upper) * ty;
  };
  const macro = new Float32Array(macroSize * macroSize);
  for (let y = 0; y < macroSize; y += 1) {
    for (let x = 0; x < macroSize; x += 1) {
      const u = x / (macroSize - 1);
      const v = y / (macroSize - 1);
      const warpX = noise(u * 3.1 + 11.7, v * 3.1 + 7.2) - 0.5;
      const warpY = noise(u * 3.1 + 31.4, v * 3.1 + 19.8) - 0.5;
      const broad = noise(u * 5.2 + warpX * 1.8 + 3.4, v * 5.2 + warpY * 1.8 + 9.1) * 0.58
        + noise(u * 11.7 + warpY + 17.3, v * 11.7 + warpX + 2.8) * 0.28
        + noise(u * 23.9 + 4.1, v * 23.9 + 8.6) * 0.14;
      macro[y * macroSize + x] = broad * 2 - 1;
    }
  }

  const colorImage = context.createImageData(size, size);
  const heightImage = heightContext.createImageData(size, size);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const pixel = y * size + x;
      const offset = pixel * 4;
      const macroX = (x / (size - 1)) * (macroSize - 1);
      const macroY = (y / (size - 1)) * (macroSize - 1);
      const left = Math.floor(macroX);
      const top = Math.floor(macroY);
      const right = Math.min(macroSize - 1, left + 1);
      const bottom = Math.min(macroSize - 1, top + 1);
      const fx = macroX - left;
      const fy = macroY - top;
      const upper = macro[top * macroSize + left] * (1 - fx) + macro[top * macroSize + right] * fx;
      const lower = macro[bottom * macroSize + left] * (1 - fx) + macro[bottom * macroSize + right] * fx;
      const broad = upper + (lower - upper) * fy;
      const fine = random() - 0.5;
      const grain = fine * 30 + broad * 24;
      colorImage.data[offset] = Math.max(0, Math.min(255, baseRgb[0] + grain * 0.6));
      colorImage.data[offset + 1] = Math.max(0, Math.min(255, baseRgb[1] + grain));
      colorImage.data[offset + 2] = Math.max(0, Math.min(255, baseRgb[2] + grain * 0.82));
      colorImage.data[offset + 3] = 255;
      // Högt grundvärde gör den delade höjdmap:en matt som roughnessMap.
      const initialHeight = 226 + fine * 40 + broad * 20;
      height[pixel] = initialHeight;
      heightImage.data[offset] = initialHeight;
      heightImage.data[offset + 1] = initialHeight;
      heightImage.data[offset + 2] = initialHeight;
      heightImage.data[offset + 3] = 255;
    }
  }

  const blendPixel = (x: number, y: number, color: number[], alpha: number, heightTarget: number) => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= size || iy < 0 || iy >= size) return;
    const pixel = iy * size + ix;
    const offset = pixel * 4;
    const amount = Math.max(0, Math.min(1, alpha));
    for (let channel = 0; channel < 3; channel += 1) {
      colorImage.data[offset + channel] += (color[channel] - colorImage.data[offset + channel]) * amount;
    }
    const nextHeight = height[pixel] + (heightTarget - height[pixel]) * amount;
    height[pixel] = nextHeight;
    heightImage.data[offset] = nextHeight;
    heightImage.data[offset + 1] = nextHeight;
    heightImage.data[offset + 2] = nextHeight;
  };
  const stamp = (x: number, y: number, color: number[], alpha: number, heightTarget: number, width: number) => {
    blendPixel(x, y, color, alpha, heightTarget);
    if (width > 0.8) {
      // Två svaga grannpixlar ger en mjuk fiber utan dyra canvas-paths.
      blendPixel(x + 1, y, color, alpha * 0.24, heightTarget);
      blendPixel(x, y + 1, color, alpha * 0.24, heightTarget);
    }
  };
  const drawFiber = (
    x: number,
    y: number,
    angle: number,
    length: number,
    bend: number,
    color: number[],
    alpha: number,
    heightTarget: number,
    width: number,
  ) => {
    const dx = Math.cos(angle) * length;
    const dy = Math.sin(angle) * length;
    const controlX = x + dx * 0.5 - dy * bend * 0.08;
    const controlY = y + dy * 0.5 + dx * bend * 0.08;
    const steps = Math.max(2, Math.ceil(length));
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps;
      const inverse = 1 - t;
      const px = inverse * inverse * x + 2 * inverse * t * controlX + t * t * (x + dx);
      const py = inverse * inverse * y + 2 * inverse * t * controlY + t * t * (y + dy);
      const taper = 0.7 + Math.sin(t * Math.PI) * 0.3;
      stamp(px, py, color, alpha * taper, heightTarget, width);
    }
  };

  // Korta fibrer för närbild och längre fibrer som överlever mobilens minifiering.
  for (let i = 0; i < 18000; i += 1) {
    const fiberLight = i % 3 === 0;
    drawFiber(
      random() * size,
      random() * size,
      random() * Math.PI,
      2 + random() * 7,
      (random() - 0.5) * 2.4,
      fiberLight ? lightRgb : darkRgb,
      0.16 + random() * 0.2,
      fiberLight ? 255 : 170,
      0.55 + random() * 0.65,
    );
  }
  for (let i = 0; i < 5000; i += 1) {
    const fiberLight = i % 3 === 0;
    drawFiber(
      random() * size,
      random() * size,
      random() * Math.PI,
      10 + random() * 22,
      (random() - 0.5) * 4,
      fiberLight ? lightRgb : darkRgb,
      0.1 + random() * 0.14,
      fiberLight ? 255 : 170,
      0.65 + random() * 0.75,
    );
  }
  for (let i = 0; i < 6000; i += 1) {
    const fiberLight = i % 2 === 0;
    stamp(
      random() * size,
      random() * size,
      fiberLight ? lightRgb : darkRgb,
      0.12 + random() * 0.16,
      fiberLight ? 255 : 170,
      1.2,
    );
  }

  context.putImageData(colorImage, 0, 0);
  heightContext.putImageData(heightImage, 0, 0);

  // Sobel-liknande derivata ger verklig ljusrelief från fibrerna, inte bara färgfläckar.
  const normalImage = normalContext.createImageData(size, size);
  const strength = 3;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const offset = (y * size + x) * 4;
      const left = height[y * size + Math.max(0, x - 1)];
      const right = height[y * size + Math.min(size - 1, x + 1)];
      const up = height[Math.max(0, y - 1) * size + x];
      const down = height[Math.min(size - 1, y + 1) * size + x];
      const nx = (left - right) * strength / 255;
      const ny = (up - down) * strength / 255;
      const inverseLength = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      normalImage.data[offset] = (-nx * inverseLength * 0.5 + 0.5) * 255;
      normalImage.data[offset + 1] = (-ny * inverseLength * 0.5 + 0.5) * 255;
      normalImage.data[offset + 2] = (inverseLength * 0.5 + 0.5) * 255;
      normalImage.data[offset + 3] = 255;
    }
  }
  normalContext.putImageData(normalImage, 0, 0);

  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.repeat.set(1, 1);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 16;
  const roughnessMap = new CanvasTexture(heightCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = ClampToEdgeWrapping;
  roughnessMap.repeat.set(1, 1);
  roughnessMap.anisotropy = 16;
  const normalMap = new CanvasTexture(normalCanvas);
  normalMap.wrapS = normalMap.wrapT = ClampToEdgeWrapping;
  normalMap.repeat.set(1, 1);
  normalMap.anisotropy = 16;
  texture.userData.roughnessMap = roughnessMap;
  texture.userData.normalMap = normalMap;
  return texture;
}

function getCameraPose(aspect: number) {
  if (aspect < 1.15) {
    const factor = Math.max(1, 0.88 / aspect);
    return {
      position: new Vector3(0, 15.5 * factor, 9.5 * factor),
      target: new Vector3(0, -0.1, 0.85),
      fov: 38,
    };
  }

  const factor = Math.max(1, 1.5 / aspect);
  return {
    position: new Vector3(0, 11.5 * factor, 10.5 * factor),
    target: new Vector3(0, -0.1, 0.45),
    fov: 40,
  };
}

function FreeCamera({ resetKey }: { resetKey: number }) {
  const { camera, size } = useThree();
  const controls = useRef<React.ComponentRef<typeof OrbitControls> | null>(null);

  const applyPose = useCallback(() => {
    const instance = controls.current;
    if (!instance) return;

    const pose = getCameraPose(size.width / Math.max(1, size.height));
    const perspective = camera as PerspectiveCamera;
    const damping = instance.enableDamping;

    // Töm kvarvarande dämpning före en exakt återställning av kameran.
    instance.enableDamping = false;
    instance.update();
    camera.position.copy(pose.position);
    instance.target.copy(pose.target);
    perspective.fov = pose.fov;
    camera.lookAt(pose.target);
    camera.updateProjectionMatrix();
    instance.update();
    instance.saveState();
    instance.enableDamping = damping;
  }, [camera, size.width, size.height]);

  useEffect(() => applyPose(), [applyPose, resetKey]);

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enablePan
      enableDamping
      dampingFactor={0.08}
      rotateSpeed={0.65}
      panSpeed={0.75}
      zoomSpeed={0.85}
      minDistance={2.8}
      maxDistance={55}
      minPolarAngle={0.12}
      maxPolarAngle={Math.PI / 2.15}
      screenSpacePanning={false}
    />
  );
}

function createDiscGeometry(segments: number) {
  // Samma formsprutade profil på båda sidor: plan mitt, låg ring, spår och liten kantfas.
  const topProfile: [number, number][] = [
    [0, 0.04],
    [0.22, 0.04],
    [0.24, 0.046],
    [0.27, 0.046],
    [0.285, 0.039],
    [0.325, 0.045],
    [0.355, 0.041],
    [0.374, 0.022],
    [0.38, 0.006],
  ];
  const bottom = topProfile.map(([x, y]) => new Vector2(x, -y));
  const top = [...topProfile].reverse().map(([x, y]) => new Vector2(x, y));
  const profile = [...bottom, ...top];
  const materialIndices = [2, 2, 2, 2, 2, 2, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1];
  const geometry = new LatheGeometry(profile, segments);
  const source = geometry.getIndex()!;
  const reordered: number[] = [];
  const groups: { start: number; count: number; materialIndex: number }[] = [];

  // Gruppera index efter material utan att ändra Lathe-geometrins vertexordning.
  for (const materialIndex of [2, 0, 1]) {
    const start = reordered.length;
    for (let segment = 0; segment < materialIndices.length; segment += 1) {
      if (materialIndices[segment] !== materialIndex) continue;
      for (let radial = 0; radial < segments; radial += 1) {
        const sourceStart = (radial * materialIndices.length + segment) * 6;
        for (let offset = 0; offset < 6; offset += 1) {
          reordered.push(source.getX(sourceStart + offset));
        }
      }
    }
    groups.push({ start, count: reordered.length - start, materialIndex });
  }

  geometry.setIndex(reordered);
  geometry.clearGroups();
  groups.forEach((group) => geometry.addGroup(group.start, group.count, group.materialIndex));
  geometry.computeBoundingSphere();
  return geometry;
}

function createDiscGeometries(): LodGeometries {
  return {
    high: createDiscGeometry(96),
    medium: createDiscGeometry(48),
    low: createDiscGeometry(24),
  };
}

function createMarkerGeometry(radius: number, height: number, segments: number) {
  const profile = [
    new Vector2(0, -height / 2),
    new Vector2(radius * 0.72, -height / 2),
    new Vector2(radius * 0.92, -height * 0.38),
    new Vector2(radius, -height * 0.12),
    new Vector2(radius, height * 0.18),
    new Vector2(radius * 0.92, height * 0.38),
    new Vector2(radius * 0.68, height / 2),
    new Vector2(0, height / 2),
  ];
  const geometry = new LatheGeometry(profile, segments);
  geometry.computeBoundingSphere();
  return geometry;
}

function createMarkerGeometries(radius: number, height: number): LodGeometries {
  return {
    high: createMarkerGeometry(radius, height, 32),
    medium: createMarkerGeometry(radius, height, 16),
    low: createMarkerGeometry(radius, height, 8),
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

function updateDiscMaterials(lod: LOD, resources: DiscResources, rotation: number) {
  // Vid noll är ljusa sidan uppåt, vid pi den mörka. Kanten byts vid flipens mitt.
  const materials = Math.cos(rotation) >= 0 ? resources.materials : resources.darkMaterials;
  lod.levels.forEach((level) => {
    const mesh = level.object as Mesh;
    if (mesh.material !== materials) mesh.material = materials;
  });
}

const Disc = memo(function Disc({ index, color, resources }: { index: number; color: Player; resources: DiscResources }) {
  const group = useRef<Group | null>(null);
  const rotation = useRef(color === "dark" ? Math.PI : 0);
  const target = useRef(rotation.current);
  const previousColor = useRef(color);
  const born = useRef<number | null>(null);
  // Materialet för starten väljs här; senare byten sker i useFrame utan ny LOD.
  const lod = useMemo(() => createLatheLod(
    resources.geometries,
    color === "dark" ? resources.darkMaterials : resources.materials,
    DISC_LOD_DISTANCES,
  ), [resources]);

  useFrame((state, delta) => {
    const object = group.current;
    if (!object) return;
    if (born.current === null) born.current = state.clock.elapsedTime;

    if (previousColor.current !== color) {
      target.current += Math.PI;
      previousColor.current = color;
    }

    rotation.current = MathUtils.damp(rotation.current, target.current, 9, delta);
    object.rotation.x = rotation.current;
    updateDiscMaterials(lod, resources, rotation.current);

    const age = state.clock.elapsedTime - (born.current ?? state.clock.elapsedTime);
    const t = Math.min(1, age / 0.42);
    const ease = 1 - Math.pow(1 - t, 3);
    const remaining = Math.abs(target.current - rotation.current);
    const flipProgress = Math.min(1, Math.max(0, 1 - remaining / Math.PI));
    const lift = Math.sin(flipProgress * Math.PI) * 0.38;

    object.position.y = DISC_REST_Y + (1 - ease) * 1.25 + lift;
    object.scale.setScalar(Math.max(0.001, ease));
  });

  return (
    <group ref={group} position={[squareX(index), 1.4, squareZ(index)]}>
      <primitive object={lod} />
    </group>
  );
});

function TurnToken({ current, resources, position }: { current: Player; resources: DiscResources; position: [number, number, number] }) {
  const group = useRef<Group | null>(null);
  const rotation = useRef(current === "dark" ? Math.PI : 0);
  const target = useRef(rotation.current);
  const previousColor = useRef(current);
  const scale = 0.42;
  const lod = useMemo(() => createLatheLod(
    resources.geometries,
    current === "dark" ? resources.darkMaterials : resources.materials,
    DISC_LOD_DISTANCES,
  ), [resources]);

  useFrame((_, delta) => {
    const object = group.current;
    if (!object) return;

    if (previousColor.current !== current) {
      target.current += Math.PI;
      previousColor.current = current;
    }

    rotation.current = MathUtils.damp(rotation.current, target.current, 8, delta);
    const remaining = Math.abs(target.current - rotation.current);
    const progress = Math.min(1, Math.max(0, 1 - remaining / Math.PI));
    object.rotation.x = rotation.current;
    updateDiscMaterials(lod, resources, rotation.current);
    object.position.y = position[1] + Math.sin(progress * Math.PI) * 0.12;
  });

  return (
    <group ref={group} position={position} scale={scale}>
      <primitive object={lod} />
    </group>
  );
}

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
    const scale = MathUtils.damp(object.scale.x, active ? 1.16 : 1, 12, delta);
    object.scale.setScalar(scale);
    object.position.y = MathUtils.damp(object.position.y, active ? 0.088 : 0.074, 12, delta);
  });

  return (
    <group ref={group} position={[squareX(index), 0.074, squareZ(index)]}>
      <primitive object={lod} />
    </group>
  );
});

function GhostDisc({ index, color, resources }: { index: number; color: Player; resources: DiscResources }) {
  const group = useRef<Group | null>(null);

  useFrame((state) => {
    if (!group.current) return;
    group.current.position.y = 0.43 + Math.sin(state.clock.elapsedTime * 3) * 0.035;
    group.current.rotation.y = state.clock.elapsedTime * 0.35;
  });

  return (
    <group ref={group} position={[squareX(index), 0.43, squareZ(index)]}>
      <mesh geometry={resources.geometries.high}>
        <meshPhysicalMaterial
          color={color === "light" ? "#f4f5f0" : "#111514"}
          transparent
          opacity={0.35}
          roughness={0.38}
          metalness={0}
          clearcoat={0.18}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

function ScorePlaque({
  position,
  rotation = [0, 0, 0],
  tone,
  label,
  value,
  active,
}: {
  position: [number, number, number];
  rotation?: [number, number, number];
  tone: Player;
  label: string;
  value: number;
  active: boolean;
}) {
  const canvas = useMemo(() => {
    const element = document.createElement("canvas");
    element.width = 512;
    element.height = 256;
    return element;
  }, []);
  const texture = useMemo(() => {
    const result = new CanvasTexture(canvas);
    result.colorSpace = SRGBColorSpace;
    return result;
  }, [canvas]);

  useEffect(() => {
    const context = canvas.getContext("2d")!;
    context.clearRect(0, 0, 512, 256);
    context.textAlign = "center";
    context.fillStyle = active ? "#dff5e6" : "#9eaea4";
    context.font = "600 26px Arial, sans-serif";
    context.fillText(label.toUpperCase(), 256, 52);
    context.fillStyle = tone === "light" ? "#f5f7f4" : "#aab4ae";
    context.font = "700 116px Georgia, serif";
    context.fillText(String(value).padStart(2, "0"), 256, 174);
    context.fillStyle = active ? "#69d89a" : "#465a4e";
    context.fillRect(186, 207, 140, active ? 5 : 2);
    texture.needsUpdate = true;
  }, [active, canvas, label, texture, tone, value]);

  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <group position={position} rotation={rotation}>
      <RoundedBox args={[3.15, 0.18, 1.35]} radius={0.07} smoothness={5} castShadow receiveShadow>
        <meshPhysicalMaterial
          color={tone === "light" ? "#2b332f" : "#151a18"}
          roughness={0.82}
          metalness={0}
          clearcoat={0}
          clearcoatRoughness={1}
          envMapIntensity={0.15}
        />
      </RoundedBox>
      <mesh position={[0, 0.096, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <planeGeometry args={[2.7, 1.35]} />
        <meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

function RaycastController({
  interactive,
  validSet,
  onPlay,
  onOutsideBoard,
  setHovered,
}: {
  interactive: boolean;
  validSet: Set<number>;
  onPlay: (index: number) => void;
  onOutsideBoard: () => void;
  setHovered: (index: number | null) => void;
}) {
  const { camera, gl } = useThree();
  const pickPlane = useRef<Mesh | null>(null);
  const raycaster = useMemo(() => new Raycaster(), []);
  const pointer = useMemo(() => new Vector2(), []);

  useEffect(() => {
    const element = gl.domElement;
    const activePointers = new Map<number, { x: number; y: number }>();
    let dragged = false;
    let multiTouch = false;
    let suppressClickUntil = 0;

    const pick = (clientX: number, clientY: number) => {
      if (!pickPlane.current) return null;
      const rect = element.getBoundingClientRect();
      pointer.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );
      camera.updateMatrixWorld();
      pickPlane.current.updateWorldMatrix(true, false);
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObject(pickPlane.current, false)[0];
      return hit ? boardIndexFromPoint(hit.point.x, hit.point.z) : null;
    };

    const clearHover = (cursor = "grab") => {
      setHovered(null);
      element.style.cursor = cursor;
    };

    const handleDown = (event: PointerEvent) => {
      if (activePointers.size === 0) {
        dragged = false;
        multiTouch = false;
        suppressClickUntil = 0;
      }
      activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (activePointers.size > 1) multiTouch = true;
      clearHover("grabbing");
    };

    const handleMove = (event: PointerEvent) => {
      const start = activePointers.get(event.pointerId);
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) dragged = true;
      if (activePointers.size > 1) multiTouch = true;

      if (activePointers.size > 0 || dragged || multiTouch) {
        clearHover(activePointers.size > 0 ? "grabbing" : "grab");
        return;
      }
      if (!interactive) {
        clearHover();
        return;
      }

      const index = pick(event.clientX, event.clientY);
      const valid = index !== null && validSet.has(index);
      setHovered(valid ? index : null);
      element.style.cursor = valid ? "pointer" : "grab";
    };

    const handleUp = (event: PointerEvent) => {
      const cameraGesture = dragged || multiTouch;
      activePointers.delete(event.pointerId);
      if (activePointers.size === 0) {
        if (cameraGesture) suppressClickUntil = performance.now() + 250;
        dragged = false;
        multiTouch = false;
      }
      element.style.cursor = activePointers.size > 0 ? "grabbing" : "grab";
    };

    const handleClick = (event: MouseEvent) => {
      const suppress = performance.now() < suppressClickUntil;
      suppressClickUntil = 0;
      activePointers.clear();
      if (suppress || event.button !== 0) {
        element.style.cursor = "grab";
        return;
      }

      const index = pick(event.clientX, event.clientY);
      if (index === null) {
        onOutsideBoard();
        element.style.cursor = "grab";
        return;
      }
      if (!interactive) {
        element.style.cursor = "grab";
        return;
      }
      if (validSet.has(index)) {
        onPlay(index);
        setHovered(null);
      }
      element.style.cursor = "grab";
    };

    const handleCancel = (event: PointerEvent) => {
      activePointers.delete(event.pointerId);
      if (activePointers.size === 0) {
        dragged = false;
        multiTouch = false;
        suppressClickUntil = 0;
      }
      clearHover(activePointers.size > 0 ? "grabbing" : "grab");
    };

    const handleLeave = () => {
      if (activePointers.size === 0) clearHover("default");
      else setHovered(null);
    };

    element.style.cursor = "grab";
    element.addEventListener("pointerdown", handleDown);
    element.addEventListener("pointermove", handleMove);
    element.addEventListener("pointerup", handleUp);
    element.addEventListener("pointercancel", handleCancel);
    element.addEventListener("click", handleClick);
    element.addEventListener("pointerleave", handleLeave);
    return () => {
      element.removeEventListener("pointerdown", handleDown);
      element.removeEventListener("pointermove", handleMove);
      element.removeEventListener("pointerup", handleUp);
      element.removeEventListener("pointercancel", handleCancel);
      element.removeEventListener("click", handleClick);
      element.removeEventListener("pointerleave", handleLeave);
      element.style.cursor = "default";
    };
  }, [camera, gl, interactive, onOutsideBoard, onPlay, pointer, raycaster, setHovered, validSet]);

  return (
    <mesh ref={pickPlane} position={[0, 0.074, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[8, 8]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} side={DoubleSide} />
    </mesh>
  );
}

function writeGridLineInstances(mesh: InstancedMesh) {
  const matrix = new Matrix4();
  const scale = new Vector3();
  GRID_LINES.forEach((line, index) => {
    matrix.makeRotationX(-Math.PI / 2);
    scale.set(line.scale[0], line.scale[1], line.scale[2]);
    matrix.scale(scale);
    matrix.setPosition(line.position[0], line.position[1], line.position[2]);
    mesh.setMatrixAt(index, matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
}

function createGridLineMesh(geometry: PlaneGeometry, material: MeshStandardMaterial | MeshBasicMaterial) {
  const mesh = new InstancedMesh(geometry, material, GRID_LINES.length);
  mesh.name = "painted-grid";
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  writeGridLineInstances(mesh);
  return mesh;
}

function createBoardLod(green: CanvasTexture): BoardLodResources {
  const geometry = new BoxGeometry(8, 0.12, 8);
  const lineGeometry = new PlaneGeometry(1, 1);
  const detailMap = green.userData.roughnessMap ?? green.userData.bumpMap;
  const normalMap = green.userData.normalMap;
  const createFeltMaterial = (detail: "high" | "medium") => new MeshPhysicalMaterial({
    map: green,
    normalMap,
    normalScale: new Vector2(detail === "high" ? 0.85 : 0.65, detail === "high" ? 0.85 : 0.65),
    roughnessMap: detailMap,
    color: "#ffffff",
    roughness: 1,
    metalness: 0,
    clearcoat: 0,
    envMapIntensity: detail === "high" ? 0.24 : 0.2,
    sheen: detail === "high" ? 0.38 : 0.3,
    sheenColor: "#789c86",
    sheenRoughness: 0.92,
  });
  const lowMaterial = new MeshStandardMaterial({
    map: green,
    normalMap,
    normalScale: new Vector2(0.4, 0.4),
    roughnessMap: detailMap,
    color: "#ffffff",
    roughness: 1,
    metalness: 0,
    envMapIntensity: 0.12,
  });
  const materials: BoardLodResources["materials"] = [
    createFeltMaterial("high"),
    createFeltMaterial("medium"),
    lowMaterial,
  ];
  const lineParameters = {
    color: "#030605",
    roughness: 0.88,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    depthWrite: false,
    toneMapped: false,
  };
  const lineMaterials: BoardLodResources["lineMaterials"] = [
    new MeshStandardMaterial(lineParameters),
    new MeshStandardMaterial(lineParameters),
    new MeshBasicMaterial({
      color: "#030605",
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      depthWrite: false,
      toneMapped: false,
    }),
  ];
  const lod = new LOD();
  lod.name = "felt-board-lod";
  lod.autoUpdate = true;

  LOD_KEYS.forEach((key, index) => {
    const group = new Group();
    group.name = `board-${key}`;
    const board = new Mesh(geometry, materials[index]);
    board.name = `felt-${key}`;
    board.castShadow = true;
    board.receiveShadow = true;
    const lines = createGridLineMesh(lineGeometry, lineMaterials[index]);
    group.add(board, lines);
    lod.addLevel(group, BOARD_LOD_DISTANCES[index]);
  });

  return { lod, geometry, lineGeometry, materials, lineMaterials };
}

const FeltBoard = memo(function FeltBoard({ green }: { green: CanvasTexture }) {
  const resources = useMemo(() => createBoardLod(green), [green]);

  useEffect(() => () => {
    resources.geometry.dispose();
    resources.lineGeometry.dispose();
    resources.materials.forEach((material) => material.dispose());
    resources.lineMaterials.forEach((material) => material.dispose());
  }, [resources]);

  return <primitive object={resources.lod} />;
});

const IntersectionMarkers = memo(function IntersectionMarkers({ resources }: { resources: MarkerResources }) {
  const markers = useMemo(() => INTERSECTION_MARKERS.map(([x, z]) => {
    const lod = createLatheLod(resources.geometries, resources.material, MARKER_LOD_DISTANCES);
    lod.name = "intersection-plastic-marker";
    lod.position.set(x, 0.072, z);
    return lod;
  }), [resources]);

  return (
    <>
      {markers.map((marker, index) => <primitive key={index} object={marker} />)}
    </>
  );
});

function GameScene({ 
  board,
  current,
  validMoves,
  interactive,
  hovered,
  setHovered,
  onPlay,
  onOutsideBoard,
  scores,
  lightLabel,
  darkLabel,
  isGameOver,
  cameraResetKey,
}: {
  board: Board;
  current: Player;
  validMoves: Move[];
  interactive: boolean;
  hovered: number | null;
  setHovered: (index: number | null) => void;
  onPlay: (index: number) => void;
  onOutsideBoard: () => void;
  scores: Record<Player, number>;
  lightLabel: string;
  darkLabel: string;
  isGameOver: boolean;
  cameraResetKey: number;
}) {
  const { size } = useThree();
  const wide = size.width / Math.max(1, size.height) >= 1.15;
  const shadowMapSize = size.width < 768 ? 2048 : 4096;
  const textures = useMemo(() => {
    const result = {
      green: createFeltTexture("#0a5c3c", "#063d2a", "#2c7a55", 131),
      graphite: createPlasticTexture("#202623", "#0d1210", "#414a45", 139),
      discLight: createPlasticTexture("#eef1ed", "#b8c0ba", "#ffffff", 149),
      discDark: createPlasticTexture("#171c1a", "#050807", "#3d4641", 151),
      table: createStoneTexture(),
    };
    result.table.repeat.set(10, 10);
    result.table.userData.bumpMap.repeat.set(10, 10);
    return result;
  }, []);

  const resources = useMemo<DiscResources>(() => {
    const edgeLight = new MeshPhysicalMaterial({
      map: textures.discLight,
      bumpMap: textures.discLight.userData.bumpMap,
      roughnessMap: textures.discLight.userData.roughnessMap,
      bumpScale: 0.009,
      color: "#ffffff",
      roughness: 0.62,
      metalness: 0,
      clearcoat: 0.08,
      clearcoatRoughness: 0.62,
      envMapIntensity: 0.38,
      ior: 1.46,
      specularIntensity: 0.5,
    });
    const edgeDark = new MeshPhysicalMaterial({
      map: textures.discDark,
      bumpMap: textures.discDark.userData.bumpMap,
      roughnessMap: textures.discDark.userData.roughnessMap,
      bumpScale: 0.009,
      color: "#ffffff",
      roughness: 0.6,
      metalness: 0,
      clearcoat: 0.1,
      clearcoatRoughness: 0.6,
      envMapIntensity: 0.36,
      ior: 1.46,
      specularIntensity: 0.5,
    });
    const light = new MeshPhysicalMaterial({
      map: textures.discLight,
      bumpMap: textures.discLight.userData.bumpMap,
      roughnessMap: textures.discLight.userData.roughnessMap,
      bumpScale: 0.012,
      color: "#ffffff",
      roughness: 0.58,
      metalness: 0,
      clearcoat: 0.1,
      clearcoatRoughness: 0.58,
      envMapIntensity: 0.42,
      ior: 1.46,
      specularIntensity: 0.55,
    });
    const dark = new MeshPhysicalMaterial({
      map: textures.discDark,
      bumpMap: textures.discDark.userData.bumpMap,
      roughnessMap: textures.discDark.userData.roughnessMap,
      bumpScale: 0.012,
      color: "#ffffff",
      roughness: 0.56,
      metalness: 0,
      clearcoat: 0.12,
      clearcoatRoughness: 0.6,
      envMapIntensity: 0.38,
      ior: 1.46,
      specularIntensity: 0.52,
    });
    return {
      geometries: createDiscGeometries(),
      materials: [edgeLight, light, dark],
      darkMaterials: [edgeDark, light, dark],
    };
  }, [textures]);

  const markerResources = useMemo<{ move: MarkerResources; intersection: MarkerResources }>(() => {
    const moveMaterial = new MeshPhysicalMaterial({
      color: "#c7d8cc",
      roughness: 0.36,
      metalness: 0,
      clearcoat: 0.32,
      clearcoatRoughness: 0.38,
      envMapIntensity: 0.7,
      ior: 1.46,
      transparent: false,
    });
    const moveActiveMaterial = new MeshPhysicalMaterial({
      color: "#f4fff6",
      roughness: 0.3,
      metalness: 0,
      clearcoat: 0.42,
      clearcoatRoughness: 0.32,
      envMapIntensity: 0.8,
      ior: 1.46,
      transparent: false,
    });
    const intersectionMaterial = new MeshPhysicalMaterial({
      color: "#101a15",
      roughness: 0.34,
      metalness: 0,
      clearcoat: 0.3,
      clearcoatRoughness: 0.4,
      envMapIntensity: 0.65,
      ior: 1.46,
      transparent: false,
    });
    return {
      move: {
        geometries: createMarkerGeometries(0.072, 0.028),
        material: moveMaterial,
        activeMaterial: moveActiveMaterial,
      },
      intersection: {
        geometries: createMarkerGeometries(0.058, 0.024),
        material: intersectionMaterial,
      },
    };
  }, []);

  const frameMaterial = useMemo(() => new MeshPhysicalMaterial({
    map: textures.graphite,
    bumpMap: textures.graphite.userData.bumpMap,
    roughnessMap: textures.graphite.userData.roughnessMap,
    bumpScale: 0.003,
    color: "#ffffff",
    roughness: 0.62,
    metalness: 0,
    clearcoat: 0.1,
    clearcoatRoughness: 0.45,
    envMapIntensity: 0.6,
    ior: 1.46,
  }), [textures]);

  useEffect(() => () => {
    Object.values(textures).forEach((texture) => {
      const maps = new Set([texture.userData.bumpMap, texture.userData.roughnessMap, texture.userData.normalMap].filter(Boolean));
      maps.forEach((map) => map.dispose());
      texture.dispose();
    });
    Object.values(resources.geometries).forEach((geometry) => geometry.dispose());
    resources.materials.forEach((material) => material.dispose());
    resources.darkMaterials.forEach((material) => {
      if (!resources.materials.includes(material)) material.dispose();
    });
    Object.values(markerResources).forEach((marker) => {
      Object.values(marker.geometries).forEach((geometry) => geometry.dispose());
      marker.material.dispose();
      marker.activeMaterial?.dispose();
    });
    frameMaterial.dispose();
  }, [frameMaterial, markerResources, resources, textures]);

  const validSet = useMemo(() => new Set(validMoves.map((move) => move.index)), [validMoves]);

  return (
    <>
      <FreeCamera resetKey={cameraResetKey} />
      <RaycastController
        interactive={interactive}
        validSet={validSet}
        onPlay={onPlay}
        onOutsideBoard={onOutsideBoard}
        setHovered={setHovered}
      />
      <color attach="background" args={["#101513"]} />
      <fog attach="fog" args={["#101513", 35, 90]} />

      <Environment resolution={256} frames={1}>
        <color attach="background" args={["#1c2421"]} />
        <Lightformer form="rect" intensity={3} color="#f4f7f5" position={[-5, 7, 4]} scale={[7, 5, 1]} rotation={[0, -Math.PI / 2, 0]} />
        <Lightformer form="rect" intensity={1.6} color="#dce8ff" position={[6, 4, 1]} scale={[6, 6, 1]} rotation={[0, Math.PI / 2, 0]} />
        <Lightformer form="rect" intensity={2} color="#ffffff" position={[0, 6, -8]} scale={[9, 4, 1]} />
        <Lightformer form="circle" intensity={1.2} color="#e6fff0" position={[0, 8, 5]} scale={[4, 4, 1]} rotation={[Math.PI / 2, 0, 0]} />
      </Environment>

      <ambientLight intensity={0.42} color="#f4f7f5" />
      <hemisphereLight args={["#e8eef5", "#101713", 0.65]} />
      <directionalLight
        position={[-6, 10, 7]}
        intensity={2.3}
        color="#fff1dc"
        castShadow
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-camera-left={-8.5}
        shadow-camera-right={8.5}
        shadow-camera-top={8.5}
        shadow-camera-bottom={-8.5}
        shadow-camera-near={1}
        shadow-camera-far={30}
        shadow-bias={-0.00005}
        shadow-normalBias={0.006}
        shadow-radius={4}
      />
      <spotLight position={[7, 8, -4]} intensity={28} angle={0.5} penumbra={1} color="#dce8ff" />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.43, 0]} receiveShadow>
        <planeGeometry args={[80, 80]} />
        <meshPhysicalMaterial
          map={textures.table}
          bumpMap={textures.table.userData.bumpMap}
          bumpScale={0.02}
          roughness={0.82}
          metalness={0}
          clearcoat={0}
          clearcoatRoughness={0.8}
          envMapIntensity={0.45}
        />
      </mesh>

      <RoundedBox
        args={[9.25, 0.36, 9.25]}
        radius={0.055}
        smoothness={4}
        position={[0, -0.23, 0]}
        material={frameMaterial}
        castShadow
        receiveShadow
        raycast={() => null}
      />

      <RoundedBox args={[8.08, 0.1, 8.08]} radius={0.025} smoothness={3} position={[0, -0.055, 0]} receiveShadow raycast={() => null}>
        <meshStandardMaterial color="#02251a" roughness={0.96} metalness={0} />
      </RoundedBox>

      {[
        { position: [0, -0.01, 4.23] as [number, number, number], args: [8.96, 0.22, 0.5] as [number, number, number] },
        { position: [0, -0.01, -4.23] as [number, number, number], args: [8.96, 0.22, 0.5] as [number, number, number] },
        { position: [4.23, -0.01, 0] as [number, number, number], args: [0.5, 0.22, 7.96] as [number, number, number] },
        { position: [-4.23, -0.01, 0] as [number, number, number], args: [0.5, 0.22, 7.96] as [number, number, number] },
      ].map((rail, index) => (
        <RoundedBox
          key={index}
          args={rail.args}
          radius={0.028}
          smoothness={4}
          position={rail.position}
          material={frameMaterial}
          castShadow
          receiveShadow
          raycast={() => null}
        />
      ))}

      <FeltBoard green={textures.green} />
      <IntersectionMarkers resources={markerResources.intersection} />

      {board.map((cell, index) => cell ? (
        <Disc key={index} index={index} color={cell} resources={resources} />
      ) : null)}

      {interactive && validMoves.map((move) => (
        <MoveMarker
          key={move.index}
          index={move.index}
          active={hovered === move.index}
          resources={markerResources.move}
        />
      ))}

      {interactive && hovered !== null && validSet.has(hovered) && (
        <GhostDisc index={hovered} color={current} resources={resources} />
      )}

      <ScorePlaque
        position={wide ? [-6.35, -0.32, 0.8] : [-2.25, -0.32, 5.55]}
        rotation={wide ? [0, -0.12, 0] : [0, 0, 0]}
        tone="light"
        label={lightLabel}
        value={scores.light}
        active={current === "light" && !isGameOver}
      />
      <ScorePlaque
        position={wide ? [6.35, -0.32, 0.8] : [2.25, -0.32, 5.55]}
        rotation={wide ? [0, 0.12, 0] : [0, 0, 0]}
        tone="dark"
        label={darkLabel}
        value={scores.dark}
        active={current === "dark" && !isGameOver}
      />
      <TurnToken current={current} resources={resources} position={[3.65, 0.1 + DISC_HALF_HEIGHT * 0.42 + 0.006, 4.23]} />

      <ContactShadows
        position={[0, -0.425, 0]}
        opacity={0.45}
        scale={28}
        blur={3.2}
        far={12}
        resolution={2048}
        frames={1}
        color="#000000"
      />
    </>
  );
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

async function copyText(text: string) {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Reservvägen nedan fungerar även när Clipboard API nekas i en inbäddad förhandsvisning.
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    return typeof document.execCommand === "function" && document.execCommand("copy");
  } catch {
    return false;
  } finally {
    textarea.remove();
  }
}

const controlClass = "rounded-full border border-[#72c495]/25 bg-[#19211d] px-3 py-2 text-xs font-medium text-[#e2ebe5] transition hover:border-[#72c495]/60 hover:bg-[#243029] disabled:cursor-not-allowed disabled:opacity-35";
const iconButtonClass = "grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[#72c495]/20 bg-[#19211d] text-[#c6d2cb] transition hover:border-[#72c495]/55 hover:text-[#f5faf7] disabled:cursor-not-allowed disabled:opacity-30";

function IconButton({ label, onClick, disabled = false, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" className={iconButtonClass} onClick={onClick} disabled={disabled} aria-label={label} title={label}>
      {children}
    </button>
  );
}

function UndoIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10a6 6 0 0 1 6 6v1" />
    </svg>
  );
}

function ResetIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 11a8 8 0 1 0-2.34 5.66" />
      <path d="M20 4v7h-7" />
    </svg>
  );
}

function CameraIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
      <path d="m4 7.5 8 4.5 8-4.5M12 12v9" />
      <path d="M18.5 4.5A8.5 8.5 0 0 1 20.5 12" />
    </svg>
  );
}

function MenuIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7h16M4 12h16M4 17h16" />
      <circle cx="9" cy="7" r="2" fill="currentColor" stroke="none" />
      <circle cx="15" cy="12" r="2" fill="currentColor" stroke="none" />
      <circle cx="11" cy="17" r="2" fill="currentColor" stroke="none" />
    </svg>
  );
}

function PeerSettings({
  role,
  status,
  message,
  offerCode,
  answerCode,
  offerInput,
  answerInput,
  copiedCode,
  pending,
  onChooseRole,
  onOfferInput,
  onAnswerInput,
  onStartHost,
  onStartGuest,
  onAcceptAnswer,
  onLeave,
  onCopy,
}: {
  role: PeerRole | null;
  status: PeerStatus;
  message: string;
  offerCode: string;
  answerCode: string;
  offerInput: string;
  answerInput: string;
  copiedCode: "offer" | "answer" | null;
  pending: boolean;
  onChooseRole: (role: PeerRole) => void;
  onOfferInput: (value: string) => void;
  onAnswerInput: (value: string) => void;
  onStartHost: () => void | Promise<void>;
  onStartGuest: () => void | Promise<void>;
  onAcceptAnswer: () => void | Promise<void>;
  onLeave: () => void;
  onCopy: (code: string, kind: "offer" | "answer") => void | Promise<void>;
}) {
  const busy = status === "preparing" || status === "connecting";
  const connected = status === "connected";
  const signalClass = "mt-2 w-full resize-none rounded-xl border border-[#72c495]/20 bg-[#101713] p-3 font-mono text-[10px] leading-relaxed text-[#c6d2cb] outline-none transition placeholder:text-[#65766c] focus:border-[#72c495]/60";

  return (
    <section className="mt-5 rounded-2xl border border-[#72c495]/20 bg-[#19211d] p-4" aria-label="Peer to peer-inställningar">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-[10px] uppercase tracking-[0.2em] text-[#899a90]">Multiplayer</div>
          <h3 className="mt-1 font-serif text-xl text-[#f2f6f3]">Peer to peer</h3>
        </div>
        <span className="rounded-full border border-[#72c495]/25 px-2 py-1 text-[9px] uppercase tracking-[0.16em] text-[#a7b8ae]">WebRTC</span>
      </div>

      {!role ? (
        <div className="mt-4">
          <p className="text-xs leading-relaxed text-[#a7b8ae]">Spela direkt mellan två webbläsare. Värden är ljus och börjar, gästen är mörk.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => onChooseRole("host")} className={`${controlClass} px-2`}>Bli värd</button>
            <button type="button" onClick={() => onChooseRole("guest")} className={`${controlClass} px-2`}>Anslut som gäst</button>
          </div>
        </div>
      ) : (
        <div className="mt-4">
          <div className={`rounded-xl border px-3 py-2 text-xs leading-relaxed ${status === "error" ? "border-[#d89b8b]/35 bg-[#3a2420]/50 text-[#efc1b5]" : connected ? "border-[#72c495]/35 bg-[#17301f]/60 text-[#b9e4c8]" : "border-[#72c495]/15 bg-[#101713] text-[#a7b8ae]"}`} aria-live="polite">
            {message}
          </div>

          {connected ? (
            <div className="mt-3 rounded-xl bg-[#101713] p-3 text-xs leading-relaxed text-[#c6d2cb]">
              Du spelar <strong className="font-medium text-[#f2f6f3]">{role === "host" ? "ljusa" : "mörka"}</strong> brickor. Trafiken går direkt till motspelaren.
              {pending && <div className="mt-2 text-[#a7b8ae]">Väntar på värdens bekräftelse …</div>}
            </div>
          ) : role === "host" ? (
            <div className="mt-3 space-y-4">
              {!offerCode ? (
                <button type="button" onClick={onStartHost} disabled={busy} className={`${controlClass} w-full`}>
                  {busy ? "Skapar inbjudan …" : "Skapa inbjudningskod"}
                </button>
              ) : (
                <>
                  <div>
                    <label htmlFor="offer-code" className="block text-[10px] uppercase tracking-[0.16em] text-[#899a90]">1. Skicka inbjudningskoden</label>
                    <textarea id="offer-code" readOnly value={offerCode} rows={5} className={signalClass} spellCheck={false} onFocus={(event) => event.target.select()} />
                    <button type="button" onClick={() => onCopy(offerCode, "offer")} className={`${controlClass} mt-2 w-full`}>
                      {copiedCode === "offer" ? "Kopierad" : "Kopiera inbjudan"}
                    </button>
                  </div>
                  <div>
                    <label htmlFor="answer-input" className="block text-[10px] uppercase tracking-[0.16em] text-[#899a90]">2. Klistra in gästens svarskod</label>
                    <textarea id="answer-input" value={answerInput} onChange={(event) => onAnswerInput(event.target.value)} rows={4} className={signalClass} placeholder="Klistra in svarskoden här …" spellCheck={false} autoCapitalize="off" autoCorrect="off" />
                    <button type="button" onClick={onAcceptAnswer} disabled={busy || !answerInput.trim()} className={`${controlClass} mt-2 w-full`}>
                      {busy ? "Aktiverar …" : "Anslut med svarskoden"}
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="mt-3 space-y-4">
              {!answerCode ? (
                <div>
                  <label htmlFor="offer-input" className="block text-[10px] uppercase tracking-[0.16em] text-[#899a90]">1. Klistra in värdens inbjudningskod</label>
                  <textarea id="offer-input" value={offerInput} onChange={(event) => onOfferInput(event.target.value)} rows={5} className={signalClass} placeholder="Klistra in inbjudningskoden här …" spellCheck={false} autoCapitalize="off" autoCorrect="off" />
                  <button type="button" onClick={onStartGuest} disabled={busy || !offerInput.trim()} className={`${controlClass} mt-2 w-full`}>
                    {busy ? "Skapar svar …" : "Skapa svarskod"}
                  </button>
                </div>
              ) : (
                <div>
                  <label htmlFor="answer-code" className="block text-[10px] uppercase tracking-[0.16em] text-[#899a90]">2. Skicka svarskoden till värden</label>
                  <textarea id="answer-code" readOnly value={answerCode} rows={5} className={signalClass} spellCheck={false} onFocus={(event) => event.target.select()} />
                  <button type="button" onClick={() => onCopy(answerCode, "answer")} className={`${controlClass} mt-2 w-full`}>
                    {copiedCode === "answer" ? "Kopierad" : "Kopiera svarskod"}
                  </button>
                  <p className="mt-2 text-[11px] leading-relaxed text-[#899a90]">Kanalen öppnas när värden har klistrat in och aktiverat svaret.</p>
                </div>
              )}
            </div>
          )}

          <button type="button" onClick={onLeave} className="mt-4 w-full rounded-full px-3 py-2 text-xs text-[#a7b8ae] transition hover:bg-[#243029] hover:text-white">Avsluta P2P</button>
        </div>
      )}

      <p className="mt-4 border-t border-[#72c495]/10 pt-3 text-[10px] leading-relaxed text-[#899a90]">WebRTC krypterar speltrafiken. Koderna innehåller tillfälliga nätverksuppgifter och ska bara delas med din motspelare. Vissa brandväggar och NAT-typer kräver en TURN-relätjänst; utan TURN är anslutningen direkt P2P när nätverket tillåter det.</p>
    </section>
  );
}

export default function App() {
  const [state, dispatch] = useReducer(gameReducer, createInitialState());
  const [mode, setMode] = useState<GameMode>("cpu");
  const [difficulty, setDifficulty] = useState<Difficulty>("normal");
  const [hovered, setHovered] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [resultDismissed, setResultDismissed] = useState(false);
  const [cameraResetKey, setCameraResetKey] = useState(0);
  const [peerRole, setPeerRole] = useState<PeerRole | null>(null);
  const [peerStatus, setPeerStatus] = useState<PeerStatus>("idle");
  const [peerMessage, setPeerMessage] = useState("Välj om du vill vara värd eller gäst.");
  const [peerSynced, setPeerSynced] = useState(false);
  const [peerPending, setPeerPending] = useState(false);
  const [offerCode, setOfferCode] = useState("");
  const [answerCode, setAnswerCode] = useState("");
  const [offerInput, setOfferInput] = useState("");
  const [answerInput, setAnswerInput] = useState("");
  const [copiedCode, setCopiedCode] = useState<"offer" | "answer" | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuButtonRef = useRef<HTMLDivElement | null>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const channelRef = useRef<RTCDataChannel | null>(null);
  const roleRef = useRef<PeerRole | null>(null);
  const stateRef = useRef(state);
  const connectedRef = useRef(false);
  const intentionalCloseRef = useRef(false);
  const peerGenerationRef = useRef(0);
  stateRef.current = state;

  const lightMoves = useMemo(() => getValidMoves(state.board, "light"), [state.board]);
  const darkMoves = useMemo(() => getValidMoves(state.board, "dark"), [state.board]);
  const validMoves = state.current === "light" ? lightMoves : darkMoves;
  const isGameOver = lightMoves.length === 0 && darkMoves.length === 0;
  const thinking = mode === "cpu" && state.current !== HUMAN_PLAYER && !isGameOver;
  const localPeerPlayer: Player | null = peerRole === "host" ? "light" : peerRole === "guest" ? "dark" : null;
  const peerConnected = mode === "p2p" && peerStatus === "connected" && peerSynced;
  const interactive = !isGameOver && (
    mode === "local"
    || (mode === "cpu" && state.current === HUMAN_PLAYER)
    || (mode === "p2p" && peerConnected && !peerPending && state.current === localPeerPlayer)
  );

  const scores = useMemo(() => state.board.reduce((result, cell) => {
    if (cell) result[cell] += 1;
    return result;
  }, { light: 0, dark: 0 } as Record<Player, number>), [state.board]);

  useEffect(() => {
    if (mode !== "cpu" || state.current === HUMAN_PLAYER || isGameOver) return;
    if (!validMoves.length) return;

    const timer = window.setTimeout(() => {
      const move = chooseCpuMove(state.board, state.current, difficulty);
      if (move) dispatch({ type: "play", index: move.index });
    }, 700);

    return () => window.clearTimeout(timer);
  }, [difficulty, isGameOver, mode, state.board, state.current, validMoves]);

  useEffect(() => {
    if (isGameOver) setResultDismissed(false);
  }, [isGameOver, state.moveNumber]);

  useEffect(() => () => {
    document.body.style.cursor = "default";
  }, []);

  const closeMenu = useCallback(() => setMenuOpen(false), []);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (menuRef.current?.contains(target) || menuButtonRef.current?.contains(target)) return;
      // Canvas-klick hanteras av raycastern så att klick på brädet inte stänger menyn.
      if (target instanceof HTMLCanvasElement) return;
      closeMenu();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeMenu();
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [closeMenu, menuOpen]);

  const disposePeer = useCallback(() => {
    peerGenerationRef.current += 1;
    intentionalCloseRef.current = true;
    connectedRef.current = false;
    const channel = channelRef.current;
    const pc = peerRef.current;
    channelRef.current = null;
    peerRef.current = null;
    if (channel) {
      channel.onopen = null;
      channel.onmessage = null;
      channel.onclose = null;
      channel.onerror = null;
      try { channel.close(); } catch { /* Kanalen är redan stängd. */ }
    }
    if (pc) {
      pc.onconnectionstatechange = null;
      pc.ondatachannel = null;
      try { pc.close(); } catch { /* Anslutningen är redan stängd. */ }
    }
  }, []);

  useEffect(() => () => disposePeer(), [disposePeer]);

  const sendPeerMessage = useCallback((message: PeerMessage) => {
    const channel = channelRef.current;
    if (!channel || channel.readyState !== "open") return false;
    try {
      channel.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }, []);

  const commitHostState = useCallback((next: GameState) => {
    if (roleRef.current !== "host") return;
    stateRef.current = next;
    dispatch({ type: "sync", snapshot: next });
    sendPeerMessage({ t: "state", snapshot: snapshotOf(next) });
    setPeerSynced(true);
    setPeerPending(false);
    setResultDismissed(false);
  }, [sendPeerMessage]);

  const failPeer = useCallback((message: string) => {
    if (intentionalCloseRef.current) return;
    disposePeer();
    setPeerStatus("error");
    setPeerSynced(false);
    setPeerPending(false);
    setOfferCode("");
    setAnswerCode("");
    setCopiedCode(null);
    setPeerMessage(message);
    setHovered(null);
  }, [disposePeer]);

  const handlePeerMessage = useCallback((raw: string) => {
    let parsed: unknown;
    try { parsed = JSON.parse(raw); } catch { return; }
    if (!parsed || typeof parsed !== "object" || !("t" in parsed)) return;
    const message = parsed as PeerMessage;

    if (message.t === "bye") {
      failPeer("Motspelaren lämnade spelet.");
      return;
    }
    if (message.t === "error") {
      if (typeof message.message === "string") {
        setPeerPending(false);
        setPeerMessage(message.message);
      }
      return;
    }
    if (message.t === "hello") {
      if (roleRef.current === "host" && connectedRef.current) {
        sendPeerMessage({ t: "state", snapshot: snapshotOf(stateRef.current) });
      }
      return;
    }
    if (message.t === "state") {
      if (roleRef.current !== "guest" || !isSnapshot(message.snapshot)) return;
      const restored: GameState = { ...message.snapshot, board: [...message.snapshot.board], history: [] };
      stateRef.current = restored;
      dispatch({ type: "sync", snapshot: restored });
      setPeerSynced(true);
      setPeerPending(false);
      setResultDismissed(false);
      setPeerMessage("Ansluten. Spelståndet är synkroniserat.");
      return;
    }
    if ((message.t === "move" || message.t === "reset") && roleRef.current === "host" && connectedRef.current) {
      const current = stateRef.current;
      const result = reduceHostPeerMessage(current, message);
      if (!result.accepted) {
        sendPeerMessage({ t: "state", snapshot: snapshotOf(current) });
        if (message.t === "move") sendPeerMessage({ t: "error", message: "Draget kunde inte verifieras på värdens bräde." });
        return;
      }
      commitHostState(result.state);
    }
  }, [commitHostState, failPeer, sendPeerMessage]);

  const setupChannel = useCallback((channel: RTCDataChannel, generation: number) => {
    channelRef.current = channel;
    channel.onopen = () => {
      if (generation !== peerGenerationRef.current) return;
      intentionalCloseRef.current = false;
      connectedRef.current = true;
      setPeerStatus("connected");
      setHovered(null);
      if (roleRef.current === "host") {
        setPeerMessage("Ansluten. Du spelar ljusa och börjar.");
        commitHostState(createInitialState());
        sendPeerMessage({ t: "hello" });
      } else {
        setPeerSynced(false);
        setPeerPending(false);
        setPeerMessage("Ansluten. Synkroniserar spelet …");
        sendPeerMessage({ t: "hello" });
      }
    };
    channel.onmessage = (event) => {
      if (generation === peerGenerationRef.current && typeof event.data === "string") handlePeerMessage(event.data);
    };
    channel.onclose = () => {
      if (generation === peerGenerationRef.current) failPeer("P2P-kanalen stängdes. Motspelaren kan ha kopplat från.");
    };
    channel.onerror = () => {
      if (generation === peerGenerationRef.current) failPeer("Ett fel uppstod i P2P-kanalen. Försök ansluta igen.");
    };
  }, [commitHostState, failPeer, handlePeerMessage, sendPeerMessage]);

  const watchConnection = useCallback((pc: RTCPeerConnection, generation: number) => {
    pc.onconnectionstatechange = () => {
      if (generation !== peerGenerationRef.current) return;
      if (pc.connectionState === "failed") {
        failPeer("Direktanslutningen misslyckades. Nätverket kan kräva en TURN-relätjänst.");
      } else if (pc.connectionState === "closed" && !intentionalCloseRef.current) {
        failPeer("P2P-anslutningen stängdes.");
      } else if (pc.connectionState === "disconnected" && connectedRef.current) {
        connectedRef.current = false;
        setPeerStatus("connecting");
        setPeerSynced(false);
        setPeerPending(false);
        setPeerMessage("Tillfälligt nätverksavbrott. Försöker återansluta …");
      } else if (pc.connectionState === "connected" && channelRef.current?.readyState === "open") {
        connectedRef.current = true;
        setPeerStatus("connected");
        if (roleRef.current === "host") {
          setPeerSynced(true);
          sendPeerMessage({ t: "state", snapshot: snapshotOf(stateRef.current) });
        } else {
          setPeerSynced(false);
          sendPeerMessage({ t: "hello" });
        }
        setPeerMessage("P2P-anslutningen är återställd.");
      }
    };
  }, [failPeer, sendPeerMessage]);

  const leavePeer = () => {
    disposePeer();
    roleRef.current = null;
    setPeerRole(null);
    setPeerStatus("idle");
    setPeerMessage("Välj om du vill vara värd eller gäst.");
    setPeerSynced(false);
    setPeerPending(false);
    setOfferCode("");
    setAnswerCode("");
    setOfferInput("");
    setAnswerInput("");
    setCopiedCode(null);
    const fresh = createInitialState();
    stateRef.current = fresh;
    dispatch({ type: "sync", snapshot: fresh });
    setHovered(null);
    setResultDismissed(false);
  };

  const choosePeerRole = (role: PeerRole) => {
    disposePeer();
    intentionalCloseRef.current = false;
    roleRef.current = role;
    setPeerRole(role);
    setPeerStatus("idle");
    setPeerMessage(role === "host" ? "Skapa en inbjudningskod och skicka den till din motspelare." : "Klistra in värdens inbjudningskod för att skapa ett svar.");
    setPeerSynced(false);
    setPeerPending(false);
    setOfferCode("");
    setAnswerCode("");
    setAnswerInput("");
    setCopiedCode(null);
    const fresh = createInitialState();
    stateRef.current = fresh;
    dispatch({ type: "sync", snapshot: fresh });
    setHovered(null);
    setResultDismissed(false);
  };

  const startHost = async () => {
    if (!isPeerSupported()) {
      setPeerStatus("error");
      setPeerMessage("Den här webbläsaren stöder inte WebRTC.");
      return;
    }
    disposePeer();
    const generation = peerGenerationRef.current;
    intentionalCloseRef.current = false;
    roleRef.current = "host";
    setPeerRole("host");
    setPeerStatus("preparing");
    setPeerMessage("Skapar inbjudan …");
    setPeerSynced(false);
    setPeerPending(false);
    setOfferCode("");
    setAnswerCode("");
    setAnswerInput("");
    setCopiedCode(null);
    const fresh = createInitialState();
    stateRef.current = fresh;
    dispatch({ type: "sync", snapshot: fresh });

    try {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      peerRef.current = pc;
      watchConnection(pc, generation);
      setupChannel(pc.createDataChannel("reversi", { ordered: true }), generation);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (generation !== peerGenerationRef.current) return;
      setPeerMessage("Samlar nätverkskandidater …");
      await waitForIceGathering(pc);
      if (generation !== peerGenerationRef.current) return;
      const sdp = pc.localDescription?.sdp;
      if (!sdp) throw new Error("Webbläsaren skapade ingen giltig inbjudan.");
      const code = await packSignal("offer", sdp);
      if (generation !== peerGenerationRef.current) return;
      setOfferCode(code);
      setPeerStatus("waiting");
      setPeerMessage("Skicka inbjudningskoden till gästen och klistra sedan in svarskoden.");
    } catch (error) {
      if (generation !== peerGenerationRef.current) return;
      disposePeer();
      setPeerStatus("error");
      setPeerSynced(false);
      setPeerPending(false);
      setPeerMessage(peerErrorMessage(error));
    }
  };

  const startGuest = async () => {
    if (!isPeerSupported()) {
      setPeerStatus("error");
      setPeerMessage("Den här webbläsaren stöder inte WebRTC.");
      return;
    }
    disposePeer();
    const generation = peerGenerationRef.current;
    intentionalCloseRef.current = false;
    roleRef.current = "guest";
    setPeerRole("guest");
    setPeerStatus("preparing");
    setPeerMessage("Läser inbjudan …");
    setPeerSynced(false);
    setPeerPending(false);
    setOfferCode("");
    setAnswerCode("");
    setCopiedCode(null);
    const fresh = createInitialState();
    stateRef.current = fresh;
    dispatch({ type: "sync", snapshot: fresh });

    try {
      const payload = await unpackSignal(offerInput);
      if (generation !== peerGenerationRef.current) return;
      if (payload.kind !== "offer") throw new Error("Koden är en svarskod, inte en inbjudan.");
      const pc = new RTCPeerConnection(RTC_CONFIG);
      peerRef.current = pc;
      watchConnection(pc, generation);
      pc.ondatachannel = (event) => {
        if (generation === peerGenerationRef.current) setupChannel(event.channel, generation);
      };
      await pc.setRemoteDescription({ type: "offer", sdp: payload.sdp });
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (generation !== peerGenerationRef.current) return;
      setPeerMessage("Samlar nätverkskandidater …");
      await waitForIceGathering(pc);
      if (generation !== peerGenerationRef.current) return;
      const sdp = pc.localDescription?.sdp;
      if (!sdp) throw new Error("Webbläsaren skapade inget giltigt svar.");
      const code = await packSignal("answer", sdp);
      if (generation !== peerGenerationRef.current) return;
      setAnswerCode(code);
      setPeerStatus("waiting");
      setPeerMessage("Skicka svarskoden till värden. Kanalen öppnas när värden aktiverar den.");
    } catch (error) {
      if (generation !== peerGenerationRef.current) return;
      disposePeer();
      setPeerStatus("error");
      setPeerSynced(false);
      setPeerPending(false);
      setPeerMessage(peerErrorMessage(error));
    }
  };

  const acceptAnswer = async () => {
    const pc = peerRef.current;
    const generation = peerGenerationRef.current;
    if (!pc || roleRef.current !== "host") {
      setPeerMessage("Skapa en inbjudan först.");
      return;
    }
    setPeerStatus("connecting");
    setPeerMessage("Aktiverar svarskoden …");
    try {
      const payload = await unpackSignal(answerInput);
      if (generation !== peerGenerationRef.current) return;
      if (payload.kind !== "answer") throw new Error("Koden är en inbjudan, inte en svarskod.");
      await pc.setRemoteDescription({ type: "answer", sdp: payload.sdp });
      if (generation !== peerGenerationRef.current) return;
      setPeerStatus("waiting");
      setPeerMessage("Svarskoden är aktiverad. Väntar på den direkta kanalen …");
    } catch (error) {
      if (generation !== peerGenerationRef.current) return;
      setPeerStatus("error");
      setPeerMessage(peerErrorMessage(error));
    }
  };

  const copyCode = async (code: string, kind: "offer" | "answer") => {
    const copied = await copyText(code);
    setCopiedCode(copied ? kind : null);
    if (!copied) setPeerMessage("Kopieringen misslyckades. Markera koden och kopiera den manuellt.");
  };

  const resetCamera = useCallback(() => {
    setCameraResetKey((value) => value + 1);
    setHovered(null);
  }, []);

  const play = useCallback((index: number) => {
    if (!interactive) return;
    if (mode === "p2p") {
      const current = stateRef.current;
      if (peerRole === "host" && current.current === "light") {
        const next = gameReducer(current, { type: "play", index });
        if (next !== current) commitHostState(next);
      } else if (peerRole === "guest" && current.current === "dark") {
        const sent = sendPeerMessage({ t: "move", index, moveNumber: current.moveNumber });
        if (sent) {
          setPeerPending(true);
          setPeerMessage("Draget skickat till värden …");
        } else {
          setPeerMessage("Draget kunde inte skickas. Kontrollera anslutningen.");
        }
      }
    } else {
      dispatch({ type: "play", index });
    }
    setHovered(null);
  }, [commitHostState, interactive, mode, peerRole, sendPeerMessage]);

  const reset = () => {
    if (mode === "p2p") {
      if (peerStatus !== "connected") return;
      if (peerRole === "host") {
        commitHostState(createInitialState());
      } else if (peerRole === "guest") {
        const sent = sendPeerMessage({ t: "reset" });
        if (sent) {
          setPeerPending(true);
          setPeerMessage("Begäran om nytt spel skickad till värden …");
        }
      }
    } else {
      dispatch({ type: "reset" });
    }
    setHovered(null);
    setResultDismissed(false);
  };

  const changeMode = (nextMode: GameMode) => {
    if (nextMode === mode) return;
    if (mode === "p2p") leavePeer();
    setMode(nextMode);
    const fresh = createInitialState();
    stateRef.current = fresh;
    dispatch({ type: "sync", snapshot: fresh });
    setHovered(null);
    setResultDismissed(false);
  };

  const undo = () => {
    if (mode === "p2p") return;
    dispatch({ type: "undo", steps: mode === "cpu" ? 2 : 1 });
    setHovered(null);
    setResultDismissed(false);
  };

  const turnText = mode === "cpu"
    ? (state.current === HUMAN_PLAYER ? "Din tur" : "Datorns tur")
    : mode === "local"
      ? `${state.current === "light" ? "Ljus" : "Mörk"} spelares tur`
      : peerStatus !== "connected"
        ? "P2P är inte ansluten"
        : !peerSynced
          ? "Synkroniserar P2P …"
          : peerPending
            ? "Väntar på värden …"
            : state.current === localPeerPlayer
              ? "Din tur · P2P"
              : "Motspelarens tur · P2P";
  const status = mode === "p2p" && !peerConnected
    ? `P2P · ${peerMessage}`
    : isGameOver
      ? "Spelet är slut"
      : thinking
        ? "Datorn tänker …"
        : state.notice
          ? `${state.notice} · ${turnText}`
          : `${turnText} · ${validMoves.length} möjliga drag`;

  const resultTitle = scores.light === scores.dark
    ? "Oavgjort"
    : mode === "cpu"
      ? (scores.light > scores.dark ? "Du vinner" : "Datorn vinner")
      : mode === "local"
        ? `${scores.light > scores.dark ? "Ljusa" : "Mörka"} vinner`
        : localPeerPlayer && scores[localPeerPlayer] > scores[otherPlayer(localPeerPlayer)]
          ? "Du vinner"
          : "Motspelaren vinner";

  const lightLabel = mode === "cpu"
    ? "Du · ljus"
    : mode === "local"
      ? "Spelare 1 · ljus"
      : peerRole === "host"
        ? "Du · ljus"
        : peerRole === "guest"
          ? "Motspelare · ljus"
          : "Värd · ljus";
  const darkLabel = mode === "cpu"
    ? "Datorn · mörk"
    : mode === "local"
      ? "Spelare 2 · mörk"
      : peerRole === "guest"
        ? "Du · mörk"
        : peerRole === "host"
          ? "Motspelare · mörk"
          : "Gäst · mörk";

  return (
    <div className="relative flex h-[100dvh] min-h-[560px] w-full flex-col overflow-hidden bg-[#101513] font-sans text-[#eef4f0]">
      <header className="relative z-20 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[#72c495]/15 bg-[#101513] px-4 sm:h-20 sm:px-6">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <div className="font-serif text-xl tracking-[0.16em] text-[#f2f6f3] sm:text-2xl">REVERSI</div>
            {mode === "p2p" && (
              <span className={`rounded-full border px-2 py-0.5 text-[9px] uppercase tracking-[0.14em] ${peerStatus === "connected" ? "border-[#72c495]/40 text-[#9bd7ae]" : "border-[#72c495]/20 text-[#899a90]"}`}>
                {peerStatus === "connected" ? "P2P ansluten" : "P2P"}
              </span>
            )}
          </div>
          <p className="mt-1 max-w-[220px] truncate text-[11px] text-[#a7b8ae] sm:max-w-none" aria-live="polite" title={status}>
            {status}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <IconButton
            label={mode === "p2p" ? "Ångra är avstängt i P2P" : "Ångra senaste draget"}
            onClick={undo}
            disabled={mode === "p2p" || !state.history.length}
          >
            <UndoIcon />
          </IconButton>
          <IconButton label="Nytt spel" onClick={reset} disabled={mode === "p2p" && !peerConnected}>
            <ResetIcon />
          </IconButton>
          <div ref={menuButtonRef} className="contents">
            <IconButton
              label={menuOpen ? "Stäng spelmeny" : "Öppna spelmeny"}
              onClick={() => setMenuOpen((value) => !value)}
            >
              <MenuIcon />
            </IconButton>
          </div>
        </div>
      </header>

      <main className="relative min-h-0 flex-1">
        <Canvas
          className="absolute inset-0"
          shadows
          dpr={[1, 2]}
          camera={{ position: [0, 15.5, 9.5], fov: 38, near: 0.1, far: 120 }}
          gl={{ antialias: true, powerPreference: "high-performance" }}
          onCreated={({ gl }) => {
            gl.toneMapping = ACESFilmicToneMapping;
            gl.toneMappingExposure = 1.12;
            gl.shadowMap.enabled = true;
            gl.shadowMap.type = PCFShadowMap;
          }}
        >
          <GameScene
            board={state.board}
            current={state.current}
            validMoves={validMoves}
            interactive={interactive}
            hovered={hovered}
            setHovered={setHovered}
            onPlay={play}
            onOutsideBoard={closeMenu}
            scores={scores}
            lightLabel={lightLabel}
            darkLabel={darkLabel}
            isGameOver={isGameOver}
            cameraResetKey={cameraResetKey}
          />
        </Canvas>
        <div className="absolute right-3 top-3 z-10 flex items-center gap-2">
          <span className="hidden rounded-full border border-[#72c495]/20 bg-[#19211d]/90 px-3 py-2 text-[10px] uppercase tracking-[0.16em] text-[#a7b8ae] backdrop-blur-sm sm:inline">
            Fri kamera
          </span>
          <IconButton label="Återställ kamera" onClick={resetCamera}>
            <CameraIcon />
          </IconButton>
        </div>
      </main>

      {isGameOver && !resultDismissed && (
        <div className="absolute inset-0 z-20 grid place-items-center bg-black/45 p-6 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rounded-3xl border border-[#72c495]/30 bg-[#18211c]/95 p-8 text-center shadow-2xl">
            <div className="text-[10px] uppercase tracking-[0.3em] text-[#a7b8ae]">Spelet är slut</div>
            <h2 className="mt-3 font-serif text-4xl text-[#f2f6f3]">{resultTitle}</h2>
            <div className="mt-6 flex items-center justify-center gap-8">
              <div>
                <div className="font-serif text-4xl text-[#f2f6f3]">{scores.light}</div>
                <div className="mt-1 text-[10px] uppercase tracking-widest text-[#899a90]">Ljusa</div>
              </div>
              <div className="h-10 w-px bg-[#72c495]/25" />
              <div>
                <div className="font-serif text-4xl text-[#aeb9b2]">{scores.dark}</div>
                <div className="mt-1 text-[10px] uppercase tracking-widest text-[#899a90]">Mörka</div>
              </div>
            </div>
            <div className="mt-8 flex flex-col gap-2">
              <button type="button" onClick={reset} disabled={mode === "p2p" && !peerConnected} className="rounded-full bg-[#72c495] px-5 py-3 text-sm font-semibold text-[#0b1810] transition hover:bg-[#93d9ae] disabled:cursor-not-allowed disabled:opacity-40">Spela igen</button>
              <button type="button" onClick={() => setResultDismissed(true)} className="rounded-full px-5 py-2 text-xs text-[#a7b8ae] transition hover:text-white">Visa slutbrädet</button>
            </div>
          </div>
        </div>
      )}

      {menuOpen && (
        <div
          ref={menuRef}
          id="game-menu"
          role="dialog"
          aria-label="Spelmeny"
          className="absolute right-3 top-[72px] z-30 max-h-[75dvh] w-80 max-w-[90vw] overflow-y-auto rounded-3xl border border-[#72c495]/30 bg-[#18211c]/95 p-5 shadow-2xl backdrop-blur-md sm:right-6 sm:top-[88px] sm:w-[22rem]"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[10px] uppercase tracking-[0.24em] text-[#a7b8ae]">Reversi</div>
              <h2 className="mt-1 font-serif text-2xl text-[#f2f6f3]">Spelmeny</h2>
            </div>
            <button type="button" onClick={closeMenu} className="rounded-full px-3 py-2 text-xs text-[#a7b8ae] transition hover:bg-[#243029] hover:text-white">Stäng</button>
          </div>

          <div className="mt-5 text-[10px] uppercase tracking-[0.2em] text-[#899a90]">Motståndare</div>
          <div className="mt-2 grid grid-cols-3 rounded-full border border-[#72c495]/20 bg-[#19211d] p-1">
            <button
              type="button"
              aria-pressed={mode === "cpu"}
              onClick={() => changeMode("cpu")}
              className={`rounded-full px-2 py-2 text-xs transition ${mode === "cpu" ? "bg-[#72c495] text-[#0b1810]" : "text-[#a7b8ae] hover:text-white"}`}
            >
              Dator
            </button>
            <button
              type="button"
              aria-pressed={mode === "local"}
              onClick={() => changeMode("local")}
              className={`rounded-full px-2 py-2 text-xs transition ${mode === "local" ? "bg-[#72c495] text-[#0b1810]" : "text-[#a7b8ae] hover:text-white"}`}
            >
              Lokalt
            </button>
            <button
              type="button"
              aria-pressed={mode === "p2p"}
              onClick={() => changeMode("p2p")}
              className={`rounded-full px-2 py-2 text-xs transition ${mode === "p2p" ? "bg-[#72c495] text-[#0b1810]" : "text-[#a7b8ae] hover:text-white"}`}
            >
              P2P
            </button>
          </div>

          {mode === "cpu" && (
            <div className="mt-4">
              <label htmlFor="difficulty" className="block text-[10px] uppercase tracking-[0.2em] text-[#899a90]">Svårighetsgrad</label>
              <select
                id="difficulty"
                value={difficulty}
                onChange={(event) => setDifficulty(event.target.value as Difficulty)}
                className={`${controlClass} mt-2 w-full cursor-pointer outline-none`}
              >
                <option value="easy">Lätt</option>
                <option value="normal">Normal</option>
                <option value="hard">Svår</option>
              </select>
            </div>
          )}

          {mode === "p2p" && (
            <PeerSettings
              role={peerRole}
              status={peerStatus}
              message={peerMessage}
              offerCode={offerCode}
              answerCode={answerCode}
              offerInput={offerInput}
              answerInput={answerInput}
              copiedCode={copiedCode}
              pending={peerPending}
              onChooseRole={choosePeerRole}
              onOfferInput={setOfferInput}
              onAnswerInput={setAnswerInput}
              onStartHost={startHost}
              onStartGuest={startGuest}
              onAcceptAnswer={acceptAnswer}
              onLeave={leavePeer}
              onCopy={copyCode}
            />
          )}

          <details className="mt-5 rounded-2xl border border-[#72c495]/15 bg-[#19211d] p-4 text-xs leading-relaxed text-[#c6d2cb]">
            <summary className="cursor-pointer font-medium text-[#e2ebe5]">Regler och kamera</summary>
            <ul className="mt-3 list-disc space-y-2 pl-4">
              <li>Ljusa börjar. Små solida plastmarkörer visar giltiga drag.</li>
              <li>Stäng in motståndarens brickor för att vända dem. Har du inget drag står du över.</li>
              <li>De fyra markerade gridkorsen har små mörka plastmarkörer utan ringar.</li>
              {mode === "p2p" && <li>Ångra är avstängt i P2P. Nytt spel synkas mellan båda spelarna.</li>}
            </ul>
            <p className="mt-3 text-[#a7b8ae]">Dra för att rotera, scrolla eller nyp för zoom och använd högerdrag eller två fingrar för panorama. Kameraknappen återställer vyn.</p>
            <p className="mt-2 text-[#899a90]">Klick utanför spelplanen stänger menyn. Escape fungerar också.</p>
          </details>
        </div>
      )}
    </div>
  );
}
