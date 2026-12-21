export const INTRODUCTION_DURATION_SECONDS = 0.56;
export const DISC_FLIP_LAMBDA = 6;
export const FLIP_PULSE_ORIGIN_DELAY_SECONDS = 0.12;
export const FLIP_PULSE_CELL_DELAY_SECONDS = 0.075;
export const TURN_TOKEN_FLIP_LAMBDA = 5.5;
export const MARKER_MOTION_LAMBDA = 8;
export const CAMERA_DAMPING_FACTOR = 0.06;
export const GHOST_REST_Y = 0.43;
export const GHOST_BOB_FREQUENCY = 2.2;
export const GHOST_YAW_SPEED = 0.25;

/** Three.js MathUtils.damp equivalent, with an explicit reduced-motion path. */
export function dampMotion(
  current: number,
  target: number,
  lambda: number,
  delta: number,
  reducedMotion: boolean,
): number {
  if (reducedMotion) return target;
  const blend = 1 - Math.exp(-lambda * Math.max(0, delta));
  return current + (target - current) * blend;
}

export const MOTION_REST_EPSILON = 0.0001;

/** Demand rendering stops only after motion has reached an exact rest state. */
export function motionNeedsNextFrame(current: number, target: number): boolean {
  return Math.abs(target - current) > MOTION_REST_EPSILON;
}

export function dampMotionToRest(
  current: number,
  target: number,
  lambda: number,
  delta: number,
  reducedMotion: boolean,
): number {
  if (reducedMotion || !motionNeedsNextFrame(current, target)) return target;
  const next = dampMotion(current, target, lambda, delta, reducedMotion);
  return motionNeedsNextFrame(next, target) ? next : target;
}

export function discNeedsNextFrame(
  introductionActive: boolean,
  elapsedSeconds: number,
  flipStart: number | null,
  rotation: number,
  target: number,
  reducedMotion: boolean,
): boolean {
  if (reducedMotion) return false;
  return introductionActive
    || (flipStart !== null && elapsedSeconds < flipStart)
    || motionNeedsNextFrame(rotation, target);
}

export function resetDemandClock(clock: { oldTime: number }, timestamp: number) {
  if (Number.isFinite(timestamp)) clock.oldTime = timestamp;
}

export function introductionEase(ageSeconds: number, reducedMotion: boolean): number {
  if (reducedMotion) return 1;
  const t = Math.min(1, Math.max(0, ageSeconds / INTRODUCTION_DURATION_SECONDS));
  return 1 - Math.pow(1 - t, 3);
}

export function flipLift(
  rotation: number,
  target: number,
  reducedMotion: boolean,
  height: number,
): number {
  if (reducedMotion) return 0;
  const remaining = Math.abs(target - rotation);
  const progress = Math.min(1, Math.max(0, 1 - remaining / Math.PI));
  return Math.sin(progress * Math.PI) * height;
}

export function flipWaveDistance(index: number, origin: number | null): number {
  if (origin === null) return 0;
  const rowDistance = Math.abs(Math.floor(index / 8) - Math.floor(origin / 8));
  const columnDistance = Math.abs((index % 8) - (origin % 8));
  return Math.max(rowDistance, columnDistance);
}

/** Rotation axis whose positive turn tips the disc away from the placed piece. */
export function flipWaveAxis(index: number, origin: number | null): [number, number, number] {
  if (origin === null || index === origin) return [1, 0, 0];
  const dx = (index % 8) - (origin % 8);
  const dz = Math.floor(index / 8) - Math.floor(origin / 8);
  const length = Math.hypot(dx, dz);
  if (length === 0) return [1, 0, 0];
  return [dz / length, 0, -dx / length];
}

export function flipPulseDelay(index: number, origin: number | null, reducedMotion: boolean): number {
  if (reducedMotion || origin === null) return 0;
  return FLIP_PULSE_ORIGIN_DELAY_SECONDS + flipWaveDistance(index, origin) * FLIP_PULSE_CELL_DELAY_SECONDS;
}

export function flipProgress(rotation: number, target: number): number {
  if (target <= 0) return 1;
  return Math.min(1, Math.max(0, rotation / target));
}

export function ghostHeight(elapsedSeconds: number, reducedMotion: boolean): number {
  return reducedMotion
    ? GHOST_REST_Y
    : GHOST_REST_Y + Math.sin(elapsedSeconds * GHOST_BOB_FREQUENCY) * 0.035;
}

export function ghostYaw(elapsedSeconds: number, reducedMotion: boolean): number {
  return reducedMotion ? 0 : elapsedSeconds * GHOST_YAW_SPEED;
}
