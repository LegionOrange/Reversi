import type { Difficulty, GameMode, Player } from "../gameTypes";

export type MainConsoleAction = "undo" | "reset" | "difficulty" | "brightness";
export type BrightnessAction = "brightnessDim" | "brightnessNormal" | "brightnessBright" | "brightnessMax";
export type DifficultyPopupAction = Difficulty | "closeDifficulty";
export type BrightnessPopupAction = BrightnessAction | "closeBrightness";
export type PopupConsoleAction = DifficultyPopupAction | BrightnessPopupAction;
export type ConsoleAction = MainConsoleAction | PopupConsoleAction;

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
  difficultyOpen: boolean;
  brightnessOpen: boolean;
  roomBrightness: number;
  canUndo: boolean;
  canReset: boolean;
  isGameOver: boolean;
};

export type TableConsoleLayout = {
  width: number;
  depth: number;
  z: number;
  screenWidth: number;
  screenDepth: number;
  popupWidth: number;
  popupDepth: number;
};

export const CONSOLE_TEXTURE_WIDTH = 1024;
export const CONSOLE_TEXTURE_HEIGHT = 512;
export const CONSOLE_SCALE = 0.4;
export const CONSOLE_TILT_DEGREES = 12;
export const CONSOLE_TILT_RADIANS = CONSOLE_TILT_DEGREES * Math.PI / 180;
export const CONSOLE_BODY_HEIGHT = 0.18 * CONSOLE_SCALE;
export const CONSOLE_BEZEL_HEIGHT = 0.035 * CONSOLE_SCALE;
export const CONSOLE_BEZEL_RADIUS = 0.016 * CONSOLE_SCALE;
export const CONSOLE_FRAME_INSET = 0.18 * CONSOLE_SCALE;
export const CONSOLE_BEZEL_LOCAL_Y = CONSOLE_BODY_HEIGHT / 2 + 0.004 + CONSOLE_BEZEL_HEIGHT / 2;
export const CONSOLE_SCREEN_LOCAL_Y = CONSOLE_BEZEL_LOCAL_Y + CONSOLE_BEZEL_HEIGHT / 2 + 0.004;
export const CONSOLE_SCREEN_Y = 0.08;
export const CONSOLE_CENTER_Y = CONSOLE_SCREEN_Y - CONSOLE_SCREEN_LOCAL_Y * Math.cos(CONSOLE_TILT_RADIANS);
// Menus share the exact screen footprint. The tiny normal offset only prevents
// z-fighting; it must never move controls outside the physical display.
export const CONSOLE_POPUP_LOCAL_Y = CONSOLE_SCREEN_LOCAL_Y + 0.001;
export const CONSOLE_POPUP_LOCAL_Z = 0;
export const TABLE_SURFACE_Y = -0.43;
export const CONSOLE_SUPPORT_HEIGHT = CONSOLE_CENTER_Y
  - CONSOLE_BODY_HEIGHT / 2 * Math.cos(CONSOLE_TILT_RADIANS)
  - TABLE_SURFACE_Y;

export const DIFFICULTY_OPTIONS: ReadonlyArray<{
  value: Difficulty;
  label: string;
  shortLabel: string;
  detail: string;
}> = [
  { value: "easy", label: "Lätt", shortLabel: "LÄTT", detail: "Slump" },
  { value: "normal", label: "Normal", shortLabel: "NORMAL", detail: "Evaluering + slump" },
  { value: "hard", label: "Svår", shortLabel: "SVÅR", detail: "Minimax · djup 3" },
  { value: "expert", label: "Expert", shortLabel: "EXPERT", detail: "Minimax · djup 4" },
];

export const BRIGHTNESS_OPTIONS: ReadonlyArray<{
  value: BrightnessAction;
  label: string;
  shortLabel: string;
  detail: string;
  brightness: number;
}> = [
  { value: "brightnessDim", label: "Dämpat", shortLabel: "DÄMPAT", detail: "60 %", brightness: 0.6 },
  { value: "brightnessNormal", label: "Normal", shortLabel: "NORMAL", detail: "100 %", brightness: 1 },
  { value: "brightnessBright", label: "Ljust", shortLabel: "LJUST", detail: "140 %", brightness: 1.4 },
  { value: "brightnessMax", label: "Max", shortLabel: "MAX", detail: "180 %", brightness: 1.8 },
];

export type ConsoleButtonRect = { x: number; y: number; width: number; height: number };

export const CONSOLE_BUTTON_RECTS: Readonly<Record<MainConsoleAction, ConsoleButtonRect>> = {
  difficulty: { x: 408, y: 22, width: 96, height: 104 },
  brightness: { x: 520, y: 22, width: 96, height: 104 },
  undo: { x: 54, y: 366, width: 132, height: 112 },
  reset: { x: 838, y: 366, width: 132, height: 112 },
};

export const DIFFICULTY_BUTTON_RECTS: Readonly<Record<Difficulty, ConsoleButtonRect>> = {
  easy: { x: 42, y: 96, width: 452, height: 174 },
  normal: { x: 530, y: 96, width: 452, height: 174 },
  hard: { x: 42, y: 292, width: 452, height: 174 },
  expert: { x: 530, y: 292, width: 452, height: 174 },
};

export const BRIGHTNESS_BUTTON_RECTS: Readonly<Record<BrightnessAction, ConsoleButtonRect>> = {
  brightnessDim: DIFFICULTY_BUTTON_RECTS.easy,
  brightnessNormal: DIFFICULTY_BUTTON_RECTS.normal,
  brightnessBright: DIFFICULTY_BUTTON_RECTS.hard,
  brightnessMax: DIFFICULTY_BUTTON_RECTS.expert,
};

const CLOSE_POPUP_RECT: ConsoleButtonRect = { x: 800, y: 20, width: 182, height: 58 };

export const POPUP_BUTTON_RECTS: Readonly<Record<DifficultyPopupAction, ConsoleButtonRect>> = {
  ...DIFFICULTY_BUTTON_RECTS,
  closeDifficulty: CLOSE_POPUP_RECT,
};

export const BRIGHTNESS_POPUP_BUTTON_RECTS: Readonly<Record<BrightnessPopupAction, ConsoleButtonRect>> = {
  ...BRIGHTNESS_BUTTON_RECTS,
  closeBrightness: CLOSE_POPUP_RECT,
};

export const CONSOLE_ACTIONS: ReadonlyArray<MainConsoleAction> = ["undo", "reset", "difficulty", "brightness"];
export const DIFFICULTY_ACTIONS: ReadonlyArray<Difficulty> = DIFFICULTY_OPTIONS.map((option) => option.value);
export const BRIGHTNESS_ACTIONS: ReadonlyArray<BrightnessAction> = BRIGHTNESS_OPTIONS.map((option) => option.value);
export const POPUP_ACTIONS: ReadonlyArray<DifficultyPopupAction> = [...DIFFICULTY_ACTIONS, "closeDifficulty"];
export const BRIGHTNESS_POPUP_ACTIONS: ReadonlyArray<BrightnessPopupAction> = [...BRIGHTNESS_ACTIONS, "closeBrightness"];

export function getTableConsoleLayout(aspect: number): TableConsoleLayout {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1.6;
  const portrait = safeAspect < 1.15;
  const width = (portrait ? 8.2 : 5.4) * CONSOLE_SCALE;
  const depth = (portrait ? 3.9 : 2.7) * CONSOLE_SCALE;
  const screenWidth = width - CONSOLE_FRAME_INSET * 2;
  const screenDepth = depth - CONSOLE_FRAME_INSET * 2;
  return {
    width,
    depth,
    z: portrait ? 5.55 : 5.2,
    screenWidth,
    screenDepth,
    popupWidth: screenWidth,
    popupDepth: screenDepth,
  };
}

function getRectCenter(rect: ConsoleButtonRect) {
  return {
    u: (rect.x + rect.width / 2) / CONSOLE_TEXTURE_WIDTH,
    v: 1 - (rect.y + rect.height / 2) / CONSOLE_TEXTURE_HEIGHT,
  };
}

export function getConsoleActionCenter(action: MainConsoleAction) {
  return getRectCenter(CONSOLE_BUTTON_RECTS[action]);
}

export function getDifficultyActionCenter(action: DifficultyPopupAction) {
  return getRectCenter(POPUP_BUTTON_RECTS[action]);
}

export function getBrightnessActionCenter(action: BrightnessPopupAction) {
  return getRectCenter(BRIGHTNESS_POPUP_BUTTON_RECTS[action]);
}

function actionFromUv<T extends string>(
  uv: { x: number; y: number } | null | undefined,
  actions: ReadonlyArray<T>,
  rects: Readonly<Record<T, ConsoleButtonRect>>,
): T | null {
  if (!uv || !Number.isFinite(uv.x) || !Number.isFinite(uv.y)) return null;
  const x = uv.x * CONSOLE_TEXTURE_WIDTH;
  const y = (1 - uv.y) * CONSOLE_TEXTURE_HEIGHT;
  for (const action of actions) {
    const rect = rects[action];
    if (x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height) {
      return action;
    }
  }
  return null;
}

export function consoleActionFromUv(uv: { x: number; y: number } | null | undefined): MainConsoleAction | null {
  return actionFromUv(uv, CONSOLE_ACTIONS, CONSOLE_BUTTON_RECTS);
}

export function difficultyActionFromUv(uv: { x: number; y: number } | null | undefined): DifficultyPopupAction | null {
  return actionFromUv(uv, POPUP_ACTIONS, POPUP_BUTTON_RECTS);
}

export function brightnessActionFromUv(uv: { x: number; y: number } | null | undefined): BrightnessPopupAction | null {
  return actionFromUv(uv, BRIGHTNESS_POPUP_ACTIONS, BRIGHTNESS_POPUP_BUTTON_RECTS);
}

export function isConsoleActionEnabled(action: ConsoleAction, state: TableConsoleState) {
  if (action === "closeDifficulty") return state.difficultyOpen;
  if (action === "closeBrightness") return state.brightnessOpen;
  if (action === "difficulty") return state.mode === "cpu";
  if (action === "brightness") return true;
  if (action === "reset") return state.canReset;
  if (action === "undo") return state.mode !== "p2p" && state.canUndo;
  if (BRIGHTNESS_ACTIONS.some((value) => value === action)) return state.brightnessOpen;
  return state.mode === "cpu" && state.difficultyOpen;
}

function localPointToWorld(
  layout: TableConsoleLayout,
  x: number,
  y: number,
  z: number,
): [number, number, number] {
  const cosine = Math.cos(CONSOLE_TILT_RADIANS);
  const sine = Math.sin(CONSOLE_TILT_RADIANS);
  return [
    x,
    CONSOLE_CENTER_Y + y * cosine - z * sine,
    layout.z + y * sine + z * cosine,
  ];
}

export function getConsoleCenterWorldPoint(layout: TableConsoleLayout): [number, number, number] {
  return localPointToWorld(layout, 0, CONSOLE_SCREEN_LOCAL_Y, 0);
}

export function getConsoleActionWorldPoint(
  action: MainConsoleAction,
  layout: TableConsoleLayout,
): [number, number, number] {
  const { u, v } = getConsoleActionCenter(action);
  return localPointToWorld(
    layout,
    (u - 0.5) * layout.screenWidth,
    CONSOLE_SCREEN_LOCAL_Y,
    (0.5 - v) * layout.screenDepth,
  );
}

function getPopupActionWorldPoint(
  center: { u: number; v: number },
  layout: TableConsoleLayout,
): [number, number, number] {
  return localPointToWorld(
    layout,
    (center.u - 0.5) * layout.popupWidth,
    CONSOLE_POPUP_LOCAL_Y,
    CONSOLE_POPUP_LOCAL_Z + (0.5 - center.v) * layout.popupDepth,
  );
}

export function getDifficultyActionWorldPoint(
  action: DifficultyPopupAction,
  layout: TableConsoleLayout,
): [number, number, number] {
  return getPopupActionWorldPoint(getDifficultyActionCenter(action), layout);
}

export function getBrightnessActionWorldPoint(
  action: BrightnessPopupAction,
  layout: TableConsoleLayout,
): [number, number, number] {
  return getPopupActionWorldPoint(getBrightnessActionCenter(action), layout);
}

export function getConsolePopupCenterWorldPoint(layout: TableConsoleLayout): [number, number, number] {
  return localPointToWorld(layout, 0, CONSOLE_POPUP_LOCAL_Y, CONSOLE_POPUP_LOCAL_Z);
}

export function getDifficultyPopupCenterWorldPoint(layout: TableConsoleLayout): [number, number, number] {
  return getConsolePopupCenterWorldPoint(layout);
}

export function getBrightnessPopupCenterWorldPoint(layout: TableConsoleLayout): [number, number, number] {
  return getConsolePopupCenterWorldPoint(layout);
}
