import type { Difficulty, GameMode, Player } from "../gameTypes";

export type ConsoleAction = "undo" | Difficulty;

export type TableConsoleState = {
  lightScore: number;
  darkScore: number;
  lightLabel: string;
  darkLabel: string;
  current: Player;
  status: string;
  moveNumber: number;
  mode: GameMode;
  difficulty: Difficulty;
  canUndo: boolean;
  isGameOver: boolean;
};

export type TableConsoleLayout = {
  width: number;
  depth: number;
  z: number;
  screenWidth: number;
  screenDepth: number;
};

export const CONSOLE_TEXTURE_WIDTH = 1024;
export const CONSOLE_TEXTURE_HEIGHT = 512;
export const CONSOLE_BODY_Y = -0.32;
export const CONSOLE_BODY_HEIGHT = 0.18;
export const CONSOLE_BODY_TOP = CONSOLE_BODY_Y + CONSOLE_BODY_HEIGHT / 2;
export const CONSOLE_BEZEL_HEIGHT = 0.035;
export const CONSOLE_BEZEL_RADIUS = 0.016;
export const CONSOLE_BEZEL_Y = CONSOLE_BODY_TOP + 0.012;
export const CONSOLE_SCREEN_Y = CONSOLE_BEZEL_Y + CONSOLE_BEZEL_HEIGHT / 2 + 0.02;
export const CONSOLE_FRAME_INSET = 0.18;

export const DIFFICULTY_OPTIONS: ReadonlyArray<{
  value: Difficulty;
  label: string;
  shortLabel: string;
}> = [
  { value: "easy", label: "Lätt", shortLabel: "LÄTT" },
  { value: "normal", label: "Normal", shortLabel: "NORMAL" },
  { value: "hard", label: "Svår", shortLabel: "SVÅR" },
  { value: "expert", label: "Expert", shortLabel: "EXPERT" },
];

export type ConsoleButtonRect = { x: number; y: number; width: number; height: number };

const difficultyX = 278;
const difficultyWidth = 694;
const difficultyGap = 12;
const difficultyButtonWidth = (difficultyWidth - difficultyGap * 3) / 4;

export const CONSOLE_BUTTON_RECTS: Readonly<Record<ConsoleAction, ConsoleButtonRect>> = {
  undo: { x: 52, y: 364, width: 190, height: 92 },
  easy: { x: difficultyX, y: 364, width: difficultyButtonWidth, height: 92 },
  normal: { x: difficultyX + (difficultyButtonWidth + difficultyGap), y: 364, width: difficultyButtonWidth, height: 92 },
  hard: { x: difficultyX + (difficultyButtonWidth + difficultyGap) * 2, y: 364, width: difficultyButtonWidth, height: 92 },
  expert: { x: difficultyX + (difficultyButtonWidth + difficultyGap) * 3, y: 364, width: difficultyButtonWidth, height: 92 },
};

export const CONSOLE_ACTIONS: ReadonlyArray<ConsoleAction> = [
  "undo",
  ...DIFFICULTY_OPTIONS.map((option) => option.value),
];

export function getTableConsoleLayout(aspect: number): TableConsoleLayout {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1.6;
  const portrait = safeAspect < 1.15;
  const width = portrait ? 8.2 : 5.4;
  const depth = portrait ? 3.9 : 2.7;
  return {
    width,
    depth,
    z: portrait ? 6.85 : 5.9,
    screenWidth: width - CONSOLE_FRAME_INSET * 2,
    screenDepth: depth - CONSOLE_FRAME_INSET * 2,
  };
}

export function getConsoleActionCenter(action: ConsoleAction) {
  const rect = CONSOLE_BUTTON_RECTS[action];
  return {
    u: (rect.x + rect.width / 2) / CONSOLE_TEXTURE_WIDTH,
    v: 1 - (rect.y + rect.height / 2) / CONSOLE_TEXTURE_HEIGHT,
  };
}

export function consoleActionFromUv(uv: { x: number; y: number } | null | undefined): ConsoleAction | null {
  if (!uv || !Number.isFinite(uv.x) || !Number.isFinite(uv.y)) return null;
  const x = uv.x * CONSOLE_TEXTURE_WIDTH;
  const y = (1 - uv.y) * CONSOLE_TEXTURE_HEIGHT;
  for (const action of CONSOLE_ACTIONS) {
    const rect = CONSOLE_BUTTON_RECTS[action];
    if (x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height) {
      return action;
    }
  }
  return null;
}

export function isConsoleActionEnabled(action: ConsoleAction, state: TableConsoleState) {
  if (action === "undo") return state.mode !== "p2p" && state.canUndo;
  return state.mode === "cpu";
}

export function getConsoleActionWorldPoint(
  action: ConsoleAction,
  layout: TableConsoleLayout,
): [number, number, number] {
  const { u, v } = getConsoleActionCenter(action);
  return [
    (u - 0.5) * layout.screenWidth,
    CONSOLE_SCREEN_Y,
    layout.z + (0.5 - v) * layout.screenDepth,
  ];
}
