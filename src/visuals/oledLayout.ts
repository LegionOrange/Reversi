export const OLED_WIDE_POSITION: [number, number, number] = [0, -0.18, 5.9];
export const OLED_PORTRAIT_POSITION: [number, number, number] = [0, -0.18, 7.2];
export const OLED_CONSOLE_HALF_HEIGHT = 90;
export const OLED_VIEWPORT_BOTTOM_MARGIN = 24;

export function getOledViewOffsetY(projectedCenterY: number, viewportHeight: number) {
  if (!Number.isFinite(projectedCenterY) || !Number.isFinite(viewportHeight) || viewportHeight <= 0) {
    return 0;
  }
  const lowestCenterY = viewportHeight - OLED_VIEWPORT_BOTTOM_MARGIN - OLED_CONSOLE_HALF_HEIGHT;
  return Math.max(0, projectedCenterY - lowestCenterY);
}
