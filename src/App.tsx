import React, { memo, Suspense, useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, OrbitControls, RoundedBox, useTexture } from "@react-three/drei";
import {
  ACESFilmicToneMapping,
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  LOD,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from "three";
import type { PerspectiveCamera } from "three";
import { configureFeltTextures, createFeltMaterial } from "./visuals/felt";
import type { FeltMaterialSettings, FeltTextureSet } from "./visuals/felt";
import { FeltFiberLOD } from "./visuals/FeltLODSystem";
import { createPlasticTexture, disposePlasticTexture } from "./visuals/plastic";
import {
  DISC_HALF_HEIGHT,
  DISC_LOD_DISTANCES,
  LOD_KEYS,
  MARKER_LOD_DISTANCES,
  createDiscGeometryVariants,
  createDiscMaterials,
  createLatheLod,
  createMarkerGeometries,
  discVariant,
  discYaw,
} from "./visuals/pieces";
import type { DiscResources, MarkerResources } from "./visuals/pieces";
import { DiscContactShadows, FeltEdgeOcclusion, StudioLighting } from "./visuals/SceneSetup";
import { HomeLighting, HomeTable } from "./visuals/HomeScene";
import { ROOM_THEME_OPTIONS } from "./visuals/theme";
import type { RoomTheme } from "./visuals/theme";
import { DEFAULT_VISUAL_SETTINGS, MaterialDebugPanel } from "./visuals/MaterialDebugPanel";
import type { VisualSettings } from "./visuals/MaterialDebugPanel";
import { MotionPreferenceContext, usePrefersReducedMotion } from "./visuals/MotionPreference";
import {
  CAMERA_DAMPING_FACTOR,
  DISC_FLIP_LAMBDA,
  INTRODUCTION_DURATION_SECONDS,
  MARKER_MOTION_LAMBDA,
  TURN_TOKEN_FLIP_LAMBDA,
  dampMotionToRest,
  discNeedsNextFrame,
  flipLift,
  flipProgress,
  flipPulseDelay,
  flipWaveAxis,
  GHOST_HOVER_LIFT,
  GHOST_HOVER_YAW,
  GHOST_MOTION_LAMBDA,
  GHOST_REST_Y,
  introductionEase,
  motionNeedsNextFrame,
} from "./visuals/motion";
import { PerformancePanel, PerformanceRecorder } from "./visuals/PerformanceDiagnostics";
import { DemandClock } from "./visuals/DemandClock";
import { EMPTY_PERFORMANCE_SNAPSHOT } from "./visuals/performance";
import type { PerformanceSnapshot } from "./visuals/performance";
import { TableConsole } from "./TableConsole";
import {
  BRIGHTNESS_OPTIONS,
  DIFFICULTY_OPTIONS,
  brightnessActionFromUv,
  consoleActionFromUv,
  difficultyActionFromUv,
  isConsoleActionEnabled,
} from "./visuals/tableConsole";
import type { ConsoleAction, TableConsoleState } from "./visuals/tableConsole";
import type { Difficulty, GameMode, Player } from "./gameTypes";

type Cell = Player | null;
type Board = Cell[];
type Move = { index: number; flips: number[] };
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

type GridLineInstance = {
  position: [number, number, number];
  scale: [number, number, number];
};

type BoardLodResources = {
  lod: LOD;
  geometry: BoxGeometry;
  lineGeometry: PlaneGeometry;
  intersectionGeometry: CircleGeometry;
  materials: (MeshPhysicalMaterial | MeshStandardMaterial)[];
  lineMaterials: (MeshStandardMaterial | MeshBasicMaterial)[];
};

const HUMAN_PLAYER: Player = "light";
const FELT_TEXTURE_URLS = {
  albedo: `${import.meta.env.BASE_URL}materials/felt/felt-albedo.jpg`,
  normal: `${import.meta.env.BASE_URL}materials/felt/felt-normal.webp`,
  roughness: `${import.meta.env.BASE_URL}materials/felt/felt-roughness.jpg`,
};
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
const GRID_LINE_WIDTH = 0.02;
const DISC_REST_Y = BOARD_TOP_Y + DISC_HALF_HEIGHT + 0.003;
// Porträttkameran ligger cirka 30–35 enheter bort. Behåll detaljerna på det avståndet.
const BOARD_LOD_DISTANCES = [0, 34, 58] as const;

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
const INTERSECTION_MARKER_RADIUS = 0.058;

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

  context.fillStyle = "#242a28";
  context.fillRect(0, 0, 512, 512);
  heightContext.fillStyle = "#808080";
  heightContext.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 4200; i += 1) {
    const shade = Math.floor(25 + random() * 34);
    const heightShade = Math.floor(92 + random() * 72);
    const x = random() * 512;
    const y = random() * 512;
    const size = 0.5 + random() * 2.5;
    const alpha = 0.05 + random() * 0.11;
    context.globalAlpha = alpha;
    context.fillStyle = `rgb(${shade - 2}, ${shade + 2}, ${shade})`;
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
    context.strokeStyle = i % 3 === 0 ? "#66736d" : "#0c100f";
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

function createStudioPoolTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(256, 256, 12, 256, 256, 252);
  gradient.addColorStop(0, "rgba(154, 174, 161, 0.52)");
  gradient.addColorStop(0.38, "rgba(112, 137, 121, 0.28)");
  gradient.addColorStop(0.72, "rgba(62, 82, 70, 0.10)");
  gradient.addColorStop(1, "rgba(20, 28, 24, 0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 512, 512);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function getCameraPose(aspect: number, distanceScale = 1) {
  const portrait = aspect < 1.15;
  const factor = portrait
    ? Math.max(1, 0.88 / aspect)
    : Math.max(1, 1.5 / aspect);
  const target = portrait
    ? new Vector3(0, -0.1, 0.85)
    : new Vector3(0, -0.1, 2.55);
  const position = portrait
    ? new Vector3(0, 15.5 * factor, 9.5 * factor)
    : new Vector3(0, 11.5 * factor, 10.5 * factor);

  // Phone-sized portrait screens get a modestly closer default framing.
  // The debug multiplier remains relative to this new standard pose.
  const responsiveScale = aspect < 0.85 ? 0.92 : 1;
  const combinedScale = distanceScale * responsiveScale;
  if (combinedScale !== 1) {
    position.sub(target).multiplyScalar(combinedScale).add(target);
  }
  return { position, target, fov: portrait ? 38 : 40 };
}

function FreeCamera({ resetKey, distanceScale }: { resetKey: number; distanceScale: number }) {
  const reducedMotion = React.useContext(MotionPreferenceContext);
  const { camera, size, invalidate } = useThree();
  const controls = useRef<React.ComponentRef<typeof OrbitControls> | null>(null);
  // Endast CI:s uttryckliga macro-URL:er får närgångna poser. Spelaren behåller
  // samma zoomgränser; små porträttskärmar har en något närmare standardpose.
  const captureMacro = useMemo(
    () => new URLSearchParams(window.location.search).get("capture") === "macro",
    [],
  );
  const captureDisc = useMemo(
    () => new URLSearchParams(window.location.search).get("capture") === "disc",
    [],
  );

  const applyPose = useCallback(() => {
    const instance = controls.current;
    if (!instance) return;

    // Felt macro looks at the center of an empty square, away from ink and
    // discs. Disc macro looks across the front rim of the initial light piece.
    // These diagnostic lenses reveal texel- and fiber-scale detail that the
    // ordinary playing camera deliberately never approaches.
    const feltTarget = new Vector3(-1.5, BOARD_TOP_Y, -1.5);
    const discTarget = new Vector3(squareX(27), DISC_REST_Y + 0.012, squareZ(27) + 0.27);
    const pose = captureDisc ? {
      position: discTarget.clone().add(new Vector3(0.12, 0.24, 0.4)),
      target: discTarget,
      fov: 32,
    } : captureMacro ? {
      position: feltTarget.clone().add(new Vector3(0, 0.32, 0.48)),
      target: feltTarget,
      fov: 30,
    } : getCameraPose(size.width / Math.max(1, size.height), distanceScale);
    const perspective = camera as PerspectiveCamera;
    const damping = instance.enableDamping;

    // Töm kvarvarande dämpning före en exakt återställning av kameran.
    instance.enableDamping = false;
    instance.update();
    camera.position.copy(pose.position);
    instance.target.copy(pose.target);
    perspective.fov = pose.fov;
    perspective.clearViewOffset();
    camera.lookAt(pose.target);
    camera.updateProjectionMatrix();
    instance.update();
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    instance.update();
    instance.saveState();
    instance.enableDamping = damping;
    invalidate();
  }, [camera, captureDisc, captureMacro, distanceScale, invalidate, size.width, size.height]);

  useEffect(() => applyPose(), [applyPose, resetKey]);

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enablePan
      enableDamping={!reducedMotion}
      dampingFactor={CAMERA_DAMPING_FACTOR}
      onChange={() => invalidate()}
      rotateSpeed={0.65}
      panSpeed={0.75}
      zoomSpeed={0.85}
      minDistance={captureMacro || captureDisc ? 0.12 : 2.8}
      maxDistance={55}
      minPolarAngle={0.12}
      maxPolarAngle={Math.PI / 2.15}
      screenSpacePanning={false}
    />
  );
}

const Disc = memo(function Disc({
  index,
  color,
  resources,
  lastMove,
  moveNumber,
}: {
  index: number;
  color: Player;
  resources: DiscResources;
  lastMove: number | null;
  moveNumber: number;
}) {
  const reducedMotion = React.useContext(MotionPreferenceContext);
  const invalidate = useThree((state) => state.invalidate);
  const group = useRef<Group | null>(null);
  const flipAxis = useRef(new Vector3(1, 0, 0));
  const flipDelta = useRef(new Quaternion());
  const flipTo = useRef(new Quaternion().setFromAxisAngle(
    flipAxis.current,
    color === "dark" ? Math.PI : 0,
  ));
  const flipFrom = useRef(flipTo.current.clone());
  const rotation = useRef(0);
  const target = useRef(0);
  const previousColor = useRef(color);
  const previousMoveNumber = useRef(moveNumber);
  const flipStart = useRef<number | null>(null);
  const born = useRef<number | null>(null);
  const introductionComplete = useRef(reducedMotion);
  const geometries = resources.geometries[discVariant(index)];
  // Samma fasta tvåsidiga material används före, under och efter vändningen.
  const lod = useMemo(() => createLatheLod(
    geometries,
    resources.materials,
    DISC_LOD_DISTANCES,
  ), [geometries, resources]);

  useEffect(() => { invalidate(); }, [color, invalidate, lastMove, moveNumber, reducedMotion, resources]);

  useFrame((state, delta) => {
    const object = group.current;
    if (!object) return;
    if (born.current === null) born.current = state.clock.elapsedTime;

    const isNewMove = moveNumber > previousMoveNumber.current;
    if (previousColor.current !== color) {
      // Begin at the visible orientation and premultiply the next logical turn.
      // This keeps a changed world axis from snapping an already flipped disc.
      flipFrom.current.copy(object.quaternion);
      flipAxis.current.set(...flipWaveAxis(index, lastMove));
      flipDelta.current.setFromAxisAngle(flipAxis.current, Math.PI);
      flipTo.current.premultiply(flipDelta.current);
      rotation.current = 0;
      target.current = Math.PI;
      flipStart.current = state.clock.elapsedTime + flipPulseDelay(index, isNewMove ? lastMove : null, reducedMotion);
      previousColor.current = color;
    }
    previousMoveNumber.current = moveNumber;

    // Väntande brickor står still tills vågen följer draglinjen till dem.
    const flipStarted = reducedMotion || flipStart.current === null || state.clock.elapsedTime >= flipStart.current;
    if (flipStarted) {
      rotation.current = dampMotionToRest(rotation.current, target.current, DISC_FLIP_LAMBDA, delta, reducedMotion);
    }
    const progress = flipProgress(rotation.current, target.current);
    object.quaternion.copy(flipFrom.current).slerp(flipTo.current, progress);

    const age = state.clock.elapsedTime - (born.current ?? state.clock.elapsedTime);
    if (reducedMotion || age >= INTRODUCTION_DURATION_SECONDS) introductionComplete.current = true;
    const ease = introductionComplete.current ? 1 : introductionEase(age, reducedMotion);
    const lift = flipStarted ? flipLift(rotation.current, target.current, reducedMotion, 0.38) : 0;

    object.position.y = DISC_REST_Y + (1 - ease) * 1.25 + lift;
    object.scale.setScalar(Math.max(0.001, ease));

    if (discNeedsNextFrame(
      !introductionComplete.current,
      state.clock.elapsedTime,
      flipStart.current,
      rotation.current,
      target.current,
      reducedMotion,
    )) invalidate();
  });

  return (
    <group ref={group} position={[squareX(index), 1.4, squareZ(index)]}>
      <group rotation={[0, discYaw(index), 0]}>
        <primitive object={lod} />
      </group>
    </group>
  );
});

function TurnToken({ current, resources, position }: { current: Player; resources: DiscResources; position: [number, number, number] }) {
  const reducedMotion = React.useContext(MotionPreferenceContext);
  const invalidate = useThree((state) => state.invalidate);
  const group = useRef<Group | null>(null);
  const rotation = useRef(current === "dark" ? Math.PI : 0);
  const target = useRef(rotation.current);
  const previousColor = useRef(current);
  const scale = 0.42;
  const lod = useMemo(() => createLatheLod(
    resources.geometries[0],
    resources.materials,
    DISC_LOD_DISTANCES,
  ), [resources]);

  useEffect(() => { invalidate(); }, [current, invalidate, reducedMotion, resources]);

  useFrame((_, delta) => {
    const object = group.current;
    if (!object) return;

    if (previousColor.current !== current) {
      target.current += Math.PI;
      previousColor.current = current;
    }

    rotation.current = dampMotionToRest(rotation.current, target.current, TURN_TOKEN_FLIP_LAMBDA, delta, reducedMotion);
    object.rotation.x = rotation.current;
    object.position.y = position[1] + flipLift(rotation.current, target.current, reducedMotion, 0.12);
    if (motionNeedsNextFrame(rotation.current, target.current)) invalidate();
  });

  return (
    <group ref={group} position={position} scale={scale} rotation={[0, 0.37, 0]}>
      <primitive object={lod} />
    </group>
  );
}

const MoveMarker = memo(function MoveMarker({ index, active, resources }: { index: number; active: boolean; resources: MarkerResources }) {
  const reducedMotion = React.useContext(MotionPreferenceContext);
  const invalidate = useThree((state) => state.invalidate);
  const group = useRef<Group | null>(null);
  const lod = useMemo(() => createLatheLod(resources.geometries, resources.material, MARKER_LOD_DISTANCES), [resources]);

  useEffect(() => {
    const material = active ? (resources.activeMaterial ?? resources.material) : resources.material;
    lod.levels.forEach((level) => {
      (level.object as Mesh).material = material;
    });
    invalidate();
  }, [active, invalidate, lod, resources]);

  useFrame((_, delta) => {
    const object = group.current;
    if (!object) return;
    const targetScale = active ? 1.16 : 1;
    const targetY = active ? 0.088 : 0.074;
    const scale = dampMotionToRest(object.scale.x, targetScale, MARKER_MOTION_LAMBDA, delta, reducedMotion);
    const y = dampMotionToRest(object.position.y, targetY, MARKER_MOTION_LAMBDA, delta, reducedMotion);
    object.scale.setScalar(scale);
    object.position.y = y;
    if (motionNeedsNextFrame(scale, targetScale) || motionNeedsNextFrame(y, targetY)) invalidate();
  });

  return (
    <group ref={group} position={[squareX(index), 0.074, squareZ(index)]}>
      <primitive object={lod} />
    </group>
  );
});

function GhostDisc({ index, color, resources }: { index: number; color: Player; resources: DiscResources }) {
  const reducedMotion = React.useContext(MotionPreferenceContext);
  const invalidate = useThree((state) => state.invalidate);
  const group = useRef<Group | null>(null);

  useEffect(() => {
    const object = group.current;
    if (!object) return;
    // A new hover gets one short impulse. It must not keep the demand loop
    // alive forever when the pointer rests over a valid move.
    object.position.y = reducedMotion ? GHOST_REST_Y : GHOST_REST_Y + GHOST_HOVER_LIFT;
    object.rotation.y = reducedMotion ? 0 : GHOST_HOVER_YAW;
    invalidate();
  }, [color, index, invalidate, reducedMotion, resources]);

  useFrame((_, delta) => {
    const object = group.current;
    if (!object) return;
    const y = dampMotionToRest(object.position.y, GHOST_REST_Y, GHOST_MOTION_LAMBDA, delta, reducedMotion);
    const yaw = dampMotionToRest(object.rotation.y, 0, GHOST_MOTION_LAMBDA, delta, reducedMotion);
    object.position.y = y;
    object.rotation.y = yaw;
    if (motionNeedsNextFrame(y, GHOST_REST_Y) || motionNeedsNextFrame(yaw, 0)) invalidate();
  });

  return (
    <group ref={group} position={[squareX(index), GHOST_REST_Y, squareZ(index)]}>
      <mesh geometry={resources.geometries[discVariant(index)].high}>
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

function RaycastController({
  interactive,
  validSet,
  onPlay,
  onOutsideBoard,
  setHovered,
  consoleState,
  onConsoleAction,
  consolePickPlane,
  consolePopupPickPlane,
}: {
  interactive: boolean;
  validSet: Set<number>;
  onPlay: (index: number) => void;
  onOutsideBoard: () => void;
  setHovered: (index: number | null) => void;
  consoleState: TableConsoleState | null;
  onConsoleAction: (action: ConsoleAction) => void;
  consolePickPlane: React.RefObject<Mesh | null>;
  consolePopupPickPlane: React.RefObject<Mesh | null>;
}) {
  const { camera, gl } = useThree();
  const pickPlane = useRef<Mesh | null>(null);
  const raycaster = useMemo(() => new Raycaster(), []);
  const pointer = useMemo(() => new Vector2(), []);
  const projected = useMemo(() => new Vector3(), []);

  useFrame(() => {
    camera.updateMatrixWorld();
    const moves = [...validSet].sort((a, b) => a - b).map((index) => {
      projected.set(squareX(index), 0.074, squareZ(index)).project(camera);
      const x = (projected.x + 1) / 2;
      const y = (1 - projected.y) / 2;
      return {
        index,
        x: Number(x.toFixed(5)),
        y: Number(y.toFixed(5)),
        visible: projected.z >= -1 && projected.z <= 1 && x >= 0 && x <= 1 && y >= 0 && y <= 1,
      };
    });
    const serialized = JSON.stringify(moves);
    if (gl.domElement.dataset.validMoves !== serialized) {
      gl.domElement.dataset.validMoves = serialized;
    }
  });

  useEffect(() => () => {
    delete gl.domElement.dataset.validMoves;
  }, [gl]);

  useEffect(() => {
    const element = gl.domElement;
    const activePointers = new Map<number, { x: number; y: number }>();
    let dragged = false;
    let multiTouch = false;
    let suppressClickUntil = 0;

    const setRay = (clientX: number, clientY: number) => {
      const rect = element.getBoundingClientRect();
      pointer.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );
      camera.updateMatrixWorld();
      raycaster.setFromCamera(pointer, camera);
    };

    const pickConsole = (clientX: number, clientY: number): {
      action: ConsoleAction | null;
    } | null => {
      if (!consoleState) return null;
      setRay(clientX, clientY);
      if (consoleState.difficultyOpen || consoleState.brightnessOpen) {
        const popup = consolePopupPickPlane.current;
        if (popup) {
          popup.updateWorldMatrix(true, false);
          const hit = raycaster.intersectObject(popup, false)[0];
          if (hit) {
            const action = consoleState.brightnessOpen
              ? brightnessActionFromUv(hit.uv)
              : difficultyActionFromUv(hit.uv);
            return { action };
          }
        }
        // Popups are modal on the virtual screen. Outside clicks are ignored,
        // never treated as a close gesture or as a move on the board behind it.
        return { action: null };
      }
      const plane = consolePickPlane.current;
      if (!plane) return null;
      plane.updateWorldMatrix(true, false);
      const hit = raycaster.intersectObject(plane, false)[0];
      return hit ? { action: hit.uv ? consoleActionFromUv(hit.uv) : null } : null;
    };

    const pick = (clientX: number, clientY: number) => {
      if (!pickPlane.current) return null;
      setRay(clientX, clientY);
      pickPlane.current.updateWorldMatrix(true, false);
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

      const consoleHit = pickConsole(event.clientX, event.clientY);
      if (consoleHit) {
        const enabled = consoleHit.action && isConsoleActionEnabled(consoleHit.action, consoleState!);
        setHovered(null);
        element.style.cursor = enabled ? "pointer" : "grab";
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

      const consoleHit = pickConsole(event.clientX, event.clientY);
      if (consoleHit) {
        if (consoleHit.action && isConsoleActionEnabled(consoleHit.action, consoleState!)) {
          onConsoleAction(consoleHit.action);
        }
        setHovered(null);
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
  }, [camera, consolePickPlane, consolePopupPickPlane, consoleState, gl, interactive, onConsoleAction, onOutsideBoard, onPlay, pointer, raycaster, setHovered, validSet]);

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

function createIntersectionMarkerMesh(geometry: CircleGeometry, material: MeshStandardMaterial | MeshBasicMaterial) {
  const mesh = new InstancedMesh(geometry, material, INTERSECTION_MARKERS.length);
  mesh.name = "painted-intersection-markers";
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  const matrix = new Matrix4();
  INTERSECTION_MARKERS.forEach(([x, z], index) => {
    matrix.makeRotationX(-Math.PI / 2);
    matrix.setPosition(x, GRID_LINE_Y, z);
    mesh.setMatrixAt(index, matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

function createBoardLod(felt: FeltTextureSet, settings: FeltMaterialSettings = {}): BoardLodResources {
  const geometry = new BoxGeometry(8, 0.12, 8);
  const lineGeometry = new PlaneGeometry(1, 1);
  const intersectionGeometry = new CircleGeometry(INTERSECTION_MARKER_RADIUS, 32);
  const materials: BoardLodResources["materials"] = [
    createFeltMaterial(felt, "high", settings),
    createFeltMaterial(felt, "medium", settings),
    createFeltMaterial(felt, "low", settings),
  ];
  // Unlit, opaque ink keeps every line, crossing and intersection dot the same
  // color. Transparent overlaps previously compounded into darker green blobs,
  // while a lit standard material developed a white Fresnel reflection in macro.
  const lineParameters = {
    color: "#101713",
    transparent: false,
    opacity: 1,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    depthWrite: false,
  };
  const lineMaterials: BoardLodResources["lineMaterials"] = [
    new MeshBasicMaterial({ ...lineParameters }),
    new MeshBasicMaterial({ ...lineParameters }),
    new MeshBasicMaterial({ ...lineParameters }),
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
    // The four dots are flat ink, not raised plastic. Sharing the exact line
    // material and Y coordinate keeps them flush with the printed grid.
    const intersections = createIntersectionMarkerMesh(intersectionGeometry, lineMaterials[index]);
    group.add(board, lines, intersections);
    lod.addLevel(group, BOARD_LOD_DISTANCES[index]);
  });

  return { lod, geometry, lineGeometry, intersectionGeometry, materials, lineMaterials };
}

const FeltBoard = memo(function FeltBoard({ felt, settings }: { felt: FeltTextureSet; settings: FeltMaterialSettings }) {
  const resources = useMemo(() => createBoardLod(felt, settings), [felt, settings]);

  useEffect(() => () => {
    resources.geometry.dispose();
    resources.lineGeometry.dispose();
    resources.intersectionGeometry.dispose();
    resources.materials.forEach((material) => material.dispose());
    resources.lineMaterials.forEach((material) => material.dispose());
  }, [resources]);

  return <primitive object={resources.lod} />;
});

function GameScene({ 
  board,
  current,
  lastMove,
  moveNumber,
  validMoves,
  interactive,
  hovered,
  setHovered,
  onPlay,
  onOutsideBoard,
  cameraResetKey,
  roomTheme,
  visualSettings,
  consoleState,
  onConsoleAction,
}: {
  board: Board;
  current: Player;
  lastMove: number | null;
  moveNumber: number;
  validMoves: Move[];
  interactive: boolean;
  hovered: number | null;
  setHovered: (index: number | null) => void;
  onPlay: (index: number) => void;
  onOutsideBoard: () => void;
  cameraResetKey: number;
  roomTheme: RoomTheme;
  visualSettings: VisualSettings;
  consoleState: TableConsoleState | null;
  onConsoleAction: (action: ConsoleAction) => void;
}) {
  const { size, gl, invalidate } = useThree();
  const consolePickPlane = useRef<Mesh | null>(null);
  const consolePopupPickPlane = useRef<Mesh | null>(null);
  const readyFrames = useRef(0);
  const shadowMapSize = size.width < 768 ? 2048 : 4096;

  useEffect(() => {
    readyFrames.current = 0;
    delete gl.domElement.dataset.sceneReady;
    invalidate();
    return () => {
      delete gl.domElement.dataset.sceneReady;
    };
  }, [gl, invalidate]);

  useFrame(() => {
    if (readyFrames.current >= 3) return;
    readyFrames.current += 1;
    if (readyFrames.current === 3) gl.domElement.dataset.sceneReady = "true";
    else invalidate();
  });

  // React mutations outside the render loop must explicitly wake demand mode.
  useEffect(() => { invalidate(); }, [
    board,
    cameraResetKey,
    consoleState,
    current,
    hovered,
    interactive,
    invalidate,
    lastMove,
    moveNumber,
    size.height,
    size.width,
    validMoves,
    visualSettings,
    roomTheme,
  ]);
  useEffect(() => {
    gl.toneMappingExposure = visualSettings.exposure * visualSettings.roomBrightness;
    invalidate();
  }, [gl, invalidate, visualSettings.exposure, visualSettings.roomBrightness]);
  const loadedFelt = useTexture(FELT_TEXTURE_URLS);
  const felt = useMemo(
    () => configureFeltTextures(loadedFelt, Math.min(16, gl.capabilities.getMaxAnisotropy())),
    [gl, loadedFelt.albedo, loadedFelt.normal, loadedFelt.roughness],
  );
  const feltSettings = useMemo<FeltMaterialSettings>(() => ({
    normal: visualSettings.feltNormal,
    sheen: visualSettings.feltSheen,
  }), [visualSettings.feltNormal, visualSettings.feltSheen]);
  const textures = useMemo(() => {
    const result = {
      graphite: createPlasticTexture("#252d29", "#101613", "#4b5650", 139, { size: 256, wear: 0.35 }),
      table: createStoneTexture(),
      studioPool: createStudioPoolTexture(),
    };
    result.table.repeat.set(10, 10);
    result.table.userData.bumpMap.repeat.set(10, 10);
    return result;
  }, []);
  const discTextures = useMemo(() => ({
    discLight: createPlasticTexture("#ebe7de", "#b8b0a2", "#fffaf0", 149, {
      size: 512,
      wear: visualSettings.plasticWear,
    }),
    discDark: createPlasticTexture("#16171a", "#08090b", "#34363a", 151, {
      size: 512,
      wear: visualSettings.plasticWear,
    }),
  }), [visualSettings.plasticWear]);

  const discGeometries = useMemo(() => createDiscGeometryVariants(), []);
  const discMaterials = useMemo(() => createDiscMaterials(discTextures, {
    roughness: visualSettings.plasticRoughness,
    clearcoat: visualSettings.plasticClearcoat,
  }), [discTextures, visualSettings.plasticClearcoat, visualSettings.plasticRoughness]);
  const resources = useMemo<DiscResources>(() => ({
    geometries: discGeometries,
    ...discMaterials,
  }), [discGeometries, discMaterials]);

  const markerResources = useMemo<{ move: MarkerResources }>(() => {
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
    return {
      move: {
        geometries: createMarkerGeometries(0.072, 0.028),
        material: moveMaterial,
        activeMaterial: moveActiveMaterial,
      },
    };
  }, []);

  const frameMaterial = useMemo(() => new MeshPhysicalMaterial({
    map: textures.graphite,
    bumpMap: textures.graphite.userData.bumpMap,
    roughnessMap: textures.graphite.userData.roughnessMap,
    bumpScale: 0.003,
    color: "#ffffff",
    roughness: 0.48,
    metalness: 0.16,
    clearcoat: 0.32,
    clearcoatRoughness: 0.3,
    envMapIntensity: 0.9,
    ior: 1.46,
  }), [textures]);

  useEffect(() => () => {
    Object.values(felt).forEach((texture) => texture.dispose());
  }, [felt]);

  useEffect(() => () => {
    disposePlasticTexture(textures.graphite);
    textures.table.userData.bumpMap.dispose();
    textures.table.dispose();
    textures.studioPool.dispose();
    frameMaterial.dispose();
  }, [frameMaterial, textures]);

  useEffect(() => () => {
    disposePlasticTexture(discTextures.discLight);
    disposePlasticTexture(discTextures.discDark);
  }, [discTextures]);

  useEffect(() => () => {
    discGeometries.forEach((variant) => {
      Object.values(variant).forEach((geometry) => geometry.dispose());
    });
  }, [discGeometries]);

  useEffect(() => () => {
    discMaterials.materials.forEach((material) => material.dispose());
  }, [discMaterials]);

  useEffect(() => () => {
    Object.values(markerResources).forEach((marker) => {
      Object.values(marker.geometries).forEach((geometry) => geometry.dispose());
      marker.material.dispose();
      marker.activeMaterial?.dispose();
    });
  }, [markerResources]);

  const validSet = useMemo(() => new Set(validMoves.map((move) => move.index)), [validMoves]);

  return (
    <>
      <FreeCamera resetKey={cameraResetKey} distanceScale={visualSettings.cameraDistance} />
      <RaycastController
        interactive={interactive}
        validSet={validSet}
        onPlay={onPlay}
        onOutsideBoard={onOutsideBoard}
        setHovered={setHovered}
        consoleState={consoleState}
        onConsoleAction={onConsoleAction}
        consolePickPlane={consolePickPlane}
        consolePopupPickPlane={consolePopupPickPlane}
      />
      {roomTheme === "home" ? (
        <>
          <color attach="background" args={["#221b12"]} />
          <fog attach="fog" args={["#221b12", 32, 82]} />
          <HomeLighting
            shadowMapSize={shadowMapSize}
            roomBrightness={visualSettings.roomBrightness}
          />
        </>
      ) : (
        <>
          <color attach="background" args={["#0b100f"]} />
          <fog attach="fog" args={["#0b100f", 32, 82]} />
          <StudioLighting
            shadowMapSize={shadowMapSize}
            fillLight={visualSettings.lightFill}
            roomBrightness={visualSettings.roomBrightness}
          />
        </>
      )}

      {roomTheme === "home" ? (
        <HomeTable roomBrightness={visualSettings.roomBrightness} />
      ) : (
        <>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.43, 0]} receiveShadow>
            <planeGeometry args={[80, 80]} />
            <meshPhysicalMaterial
              map={textures.table}
              bumpMap={textures.table.userData.bumpMap}
              bumpScale={0.014}
              roughness={0.68}
              metalness={0}
              clearcoat={0.16}
              clearcoatRoughness={0.55}
              envMapIntensity={0.65}
            />
          </mesh>

          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, -0.428, 1.8]}
            raycast={() => null}
          >
            <planeGeometry args={[28, 22]} />
            <meshBasicMaterial
              map={textures.studioPool}
              transparent
              opacity={0.5}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        </>
      )}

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

      <FeltBoard felt={felt} settings={feltSettings} />
      <FeltFiberLOD
        boardTopY={BOARD_TOP_Y}
        density={visualSettings.fiberDensity}
        distance={visualSettings.fiberDistance}
      />
      <FeltEdgeOcclusion boardTopY={BOARD_TOP_Y} />
      <DiscContactShadows board={board} boardTopY={BOARD_TOP_Y} squareX={squareX} squareZ={squareZ} />

      {board.map((cell, index) => cell ? (
        <Disc
          key={index}
          index={index}
          color={cell}
          resources={resources}
          lastMove={lastMove}
          moveNumber={moveNumber}
        />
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

      <TurnToken current={current} resources={resources} position={[3.65, 0.1 + DISC_HALF_HEIGHT * 0.42 + 0.006, 4.23]} />

      {consoleState && (
        <TableConsole
          state={consoleState}
          pickPlaneRef={consolePickPlane}
          popupPickPlaneRef={consolePopupPickPlane}
        />
      )}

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

function IconButton({ label, onClick, disabled = false, expanded, children }: { label: string; onClick: () => void; disabled?: boolean; expanded?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" className={iconButtonClass} onClick={onClick} disabled={disabled} aria-expanded={expanded} aria-label={label} title={label}>
      {children}
    </button>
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
  const reducedMotion = usePrefersReducedMotion();
  const [state, dispatch] = useReducer(gameReducer, createInitialState());
  const [mode, setMode] = useState<GameMode>("cpu");
  const [difficulty, setDifficulty] = useState<Difficulty>("normal");
  const [difficultyOpen, setDifficultyOpen] = useState(false);
  const [brightnessOpen, setBrightnessOpen] = useState(false);
  const [hovered, setHovered] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [resultDismissed, setResultDismissed] = useState(false);
  const [cameraResetKey, setCameraResetKey] = useState(0);
  const [visualSettings, setVisualSettings] = useState<VisualSettings>(DEFAULT_VISUAL_SETTINGS);
  const [roomTheme, setRoomTheme] = useState<RoomTheme>(() =>
    new URLSearchParams(window.location.search).get("theme") === "home" ? "home" : "studio");
  const [debugMaterials] = useState(() => new URLSearchParams(window.location.search).get("debug") === "1");
  const [performanceDiagnostics] = useState(() => new URLSearchParams(window.location.search).get("perf") === "1");
  const [diagnosticCapture] = useState(() => {
    const capture = new URLSearchParams(window.location.search).get("capture");
    return capture === "macro" || capture === "disc";
  });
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
  const performanceTarget = useRef<PerformanceSnapshot>({ ...EMPTY_PERFORMANCE_SNAPSHOT });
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

  useEffect(() => {
    if (!difficultyOpen && !brightnessOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setDifficultyOpen(false);
      setBrightnessOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [brightnessOpen, difficultyOpen]);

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
    setDifficultyOpen(false);
    setBrightnessOpen(false);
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
    setDifficultyOpen(false);
    setBrightnessOpen(false);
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

  const selectConsoleAction = (action: ConsoleAction) => {
    if (action === "difficulty") {
      if (mode === "cpu") {
        setDifficultyOpen((value) => !value);
        setBrightnessOpen(false);
      }
      return;
    }
    if (action === "brightness") {
      setBrightnessOpen((value) => !value);
      setDifficultyOpen(false);
      return;
    }
    if (action === "closeDifficulty") {
      setDifficultyOpen(false);
      return;
    }
    if (action === "closeBrightness") {
      setBrightnessOpen(false);
      return;
    }
    if (action === "undo") {
      setDifficultyOpen(false);
      setBrightnessOpen(false);
      if (mode !== "p2p" && state.history.length > 0) undo();
      return;
    }
    if (action === "reset") {
      setDifficultyOpen(false);
      setBrightnessOpen(false);
      if (mode !== "p2p" || peerConnected) reset();
      return;
    }
    const brightnessOption = BRIGHTNESS_OPTIONS.find((option) => option.value === action);
    if (brightnessOption) {
      if (brightnessOpen) {
        setVisualSettings((current) => ({ ...current, roomBrightness: brightnessOption.brightness }));
      }
      setBrightnessOpen(false);
      return;
    }
    const difficultyOption = DIFFICULTY_OPTIONS.find((option) => option.value === action);
    if (difficultyOption && mode === "cpu" && difficultyOpen) {
      setDifficulty(difficultyOption.value);
    }
    setDifficultyOpen(false);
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
  const gameInProgress = state.moveNumber > 0 && !isGameOver && !menuOpen;
  const consoleState: TableConsoleState = {
    lightScore: scores.light,
    darkScore: scores.dark,
    lightLabel,
    darkLabel,
    current: state.current,
    status,
    moveNumber: state.moveNumber,
    mode,
    difficulty,
    difficultyOpen,
    brightnessOpen,
    roomBrightness: visualSettings.roomBrightness,
    canUndo: state.history.length > 0,
    canReset: mode !== "p2p" || peerConnected,
    isGameOver,
  };

  return (
    <div
      className="relative flex h-[100dvh] min-h-[560px] w-full flex-col overflow-hidden bg-[#0b100f] font-sans text-[#eef4f0]"
      data-reduced-motion={reducedMotion ? "true" : "false"}
      data-testid="game-state"
      data-mode={mode}
      data-difficulty={difficulty}
      data-difficulty-open={difficultyOpen ? "true" : "false"}
      data-brightness-open={brightnessOpen ? "true" : "false"}
      data-room-brightness={visualSettings.roomBrightness}
      data-current={state.current}
      data-move-number={state.moveNumber}
      data-light-score={scores.light}
      data-dark-score={scores.dark}
      data-can-undo={consoleState.canUndo ? "true" : "false"}
      data-can-reset={consoleState.canReset ? "true" : "false"}
      data-console-mounted={diagnosticCapture ? "false" : "true"}
      data-console-kind="3d"
      data-theme={roomTheme}
    >
      <header className={`game-header relative z-20 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[#72c495]/15 bg-[#0b100f] px-4 sm:h-20 sm:px-6${gameInProgress ? " game-header-dimmed" : ""}`}>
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
          <div ref={menuButtonRef} className="contents">
            <IconButton
              label={menuOpen ? "Stäng spelmeny" : "Öppna spelmeny"}
              onClick={() => setMenuOpen((value) => !value)}
              expanded={menuOpen}
            >
              <MenuIcon />
            </IconButton>
          </div>
        </div>
      </header>

      <main className="game-surface relative min-h-0 flex-1">
        <Canvas
          className="absolute inset-0"
          frameloop="demand"
          shadows
          dpr={[1, 2]}
          camera={{ position: [0, 15.5, 9.5], fov: 38, near: 0.1, far: 120 }}
          gl={{ antialias: true, powerPreference: "high-performance" }}
          onCreated={({ gl }) => {
            gl.toneMapping = ACESFilmicToneMapping;
            gl.toneMappingExposure = DEFAULT_VISUAL_SETTINGS.exposure;
            gl.shadowMap.enabled = true;
            gl.shadowMap.type = PCFShadowMap;
          }}
        >
          <MotionPreferenceContext.Provider value={reducedMotion}>
            <DemandClock />
            {performanceDiagnostics && <PerformanceRecorder target={performanceTarget} />}
            <Suspense fallback={null}>
              <GameScene
                board={state.board}
                current={state.current}
                lastMove={state.lastMove}
                moveNumber={state.moveNumber}
                validMoves={validMoves}
                interactive={interactive}
                hovered={hovered}
                setHovered={setHovered}
                onPlay={play}
                onOutsideBoard={closeMenu}
                cameraResetKey={cameraResetKey}
                visualSettings={visualSettings}
                roomTheme={roomTheme}
                consoleState={diagnosticCapture ? null : consoleState}
                onConsoleAction={selectConsoleAction}
              />
            </Suspense>
          </MotionPreferenceContext.Provider>
        </Canvas>
        {!diagnosticCapture && (
          <div className="console-a11y-controls" role="group" aria-label="Spelkonsolens kontroller" data-testid="console-accessible">
            <button
              type="button"
              data-testid="console-undo-accessible"
              onClick={() => selectConsoleAction("undo")}
              disabled={!isConsoleActionEnabled("undo", consoleState)}
            >
              Ångra senaste draget
            </button>
            <button
              type="button"
              data-testid="console-reset-accessible"
              onClick={() => selectConsoleAction("reset")}
              disabled={!isConsoleActionEnabled("reset", consoleState)}
            >
              Nytt spel
            </button>
            <button
              type="button"
              data-testid="console-difficulty-accessible"
              aria-expanded={difficultyOpen}
              onClick={() => selectConsoleAction("difficulty")}
              disabled={!isConsoleActionEnabled("difficulty", consoleState)}
            >
              Svårighetsgrad
            </button>
            <button
              type="button"
              data-testid="console-theme-accessible"
              aria-pressed={roomTheme === "home"}
              onClick={() => setRoomTheme(roomTheme === "home" ? "studio" : "home")}
            >
              Växla rumstema ({roomTheme === "home" ? "Hemma" : "Studio"})
            </button>
            <button
              type="button"
              data-testid="console-brightness-accessible"
              aria-expanded={brightnessOpen}
              onClick={() => selectConsoleAction("brightness")}
              disabled={!isConsoleActionEnabled("brightness", consoleState)}
            >
              Rummets ljusstyrka
            </button>
            {difficultyOpen && DIFFICULTY_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                data-accessible-difficulty={option.value}
                aria-pressed={difficulty === option.value}
                onClick={() => selectConsoleAction(option.value)}
                disabled={!isConsoleActionEnabled(option.value, consoleState)}
              >
                {option.label}
              </button>
            ))}
            {difficultyOpen && (
              <button
                type="button"
                data-testid="console-close-difficulty-accessible"
                onClick={() => selectConsoleAction("closeDifficulty")}
              >
                Stäng svårighetsgrad
              </button>
            )}
            {brightnessOpen && BRIGHTNESS_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                data-accessible-brightness={option.value}
                aria-pressed={visualSettings.roomBrightness === option.brightness}
                onClick={() => selectConsoleAction(option.value)}
                disabled={!isConsoleActionEnabled(option.value, consoleState)}
              >
                {option.label} · {option.detail}
              </button>
            ))}
            {brightnessOpen && (
              <button
                type="button"
                data-testid="console-close-brightness-accessible"
                onClick={() => selectConsoleAction("closeBrightness")}
              >
                Stäng ljusstyrka
              </button>
            )}
          </div>
        )}
        {debugMaterials && <MaterialDebugPanel settings={visualSettings} onChange={setVisualSettings} />}
        {performanceDiagnostics && <PerformancePanel target={performanceTarget} />}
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

          <div className="mt-5 text-[10px] uppercase tracking-[0.2em] text-[#899a90]">Rum</div>
          <div className="mt-2 grid grid-cols-2 rounded-full border border-[#72c495]/20 bg-[#19211d] p-1">
            {ROOM_THEME_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={roomTheme === option.value}
                data-room-theme={option.value}
                title={option.detail}
                onClick={() => setRoomTheme(option.value)}
                className={`rounded-full px-2 py-2 text-xs transition ${roomTheme === option.value ? "bg-[#72c495] text-[#0b1810]" : "text-[#a7b8ae] hover:text-white"}`}
              >
                {option.label}
              </button>
            ))}
          </div>

          {mode === "cpu" && (
            <p className="mt-3 text-xs leading-relaxed text-[#a7b8ae]">
              Välj Lätt, Normal, Svår eller Expert på 3D-konsolen framför brädet.
            </p>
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
              <li>De fyra gridkorsen har platta prickar i samma mörka material som rutnätet.</li>
              <li>Varje spelmark har en ljus och en mörk sida som vänds fysiskt.</li>
              <li>3D-konsolen på bordet samlar poäng, turstatus, ångra och fyra CPU-nivåer.</li>
              <li>Rumstemet i spelmenyn byter mellan procedurell studio och Hemma med fönsterljus, ljust träbord, linneduk, böcker, kaffe och växter.</li>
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