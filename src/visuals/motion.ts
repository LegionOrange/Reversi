export const INTRODUCTION_DURATION_SECONDS = 0.42;
export const GHOST_REST_Y = 0.43;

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

export function ghostHeight(elapsedSeconds: number, reducedMotion: boolean): number {
  return reducedMotion
    ? GHOST_REST_Y
    : GHOST_REST_Y + Math.sin(elapsedSeconds * 3) * 0.035;
}

export function ghostYaw(elapsedSeconds: number, reducedMotion: boolean): number {
  return reducedMotion ? 0 : elapsedSeconds * 0.35;
}
