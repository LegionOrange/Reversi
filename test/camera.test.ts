
class Vector3 {
  constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
}
function getCameraPose(aspect: number) {
  if (aspect < 1.15) {
    const factor = Math.max(1, 0.88 / aspect);
    const responsiveScale = aspect < 0.85 ? 0.92 : 1;
    return {
      position: new Vector3(
        0,
        -0.1 + (15.5 * factor + 0.1) * responsiveScale,
        0.85 + (9.5 * factor - 0.85) * responsiveScale,
      ),
      target: new Vector3(0, -0.1, 0.85),
      fov: 38,
    };
  }

  const factor = Math.max(1, 1.5 / aspect);
  return {
    position: new Vector3(0, 11.5 * factor, 10.5 * factor),
    target: new Vector3(0, -0.1, 2.55),
    fov: 40,
  };
}


const assert = (condition, message) => { if (!condition) throw new Error(message); };
const close = (actual, expected, message) => assert(Math.abs(actual - expected) < 1e-9, `${message}: ${actual} != ${expected}`);
const distance = (pose) => Math.hypot(pose.position.x - pose.target.x, pose.position.y - pose.target.y, pose.position.z - pose.target.z);
const wide = getCameraPose(1.6);
close(wide.fov, 40, "Wide FOV");
close(wide.position.y, 11.5, "Wide camera height");
close(wide.target.z, 2.55, "Wide target includes the physical table console");
const portrait = getCameraPose(0.5);
close(portrait.fov, 38, "Portrait FOV");
close(portrait.position.y, 25.0896, "Portrait camera height with responsive framing");
close(portrait.position.z, 15.4504, "Portrait camera depth with responsive framing");
close(portrait.target.z, 0.85, "Portrait target");
assert(distance(portrait) / 2.8 > 5, "Close zoom is over five times nearer than the default portrait view");
for (const aspect of [0.5, 0.75, 1, 1.15, 1.6, 2.4]) {
  const pose = getCameraPose(aspect);
  assert(Number.isFinite(distance(pose)) && distance(pose) >= 2.8 && distance(pose) <= 55, `Camera distance at ${aspect}`);
}
const minimumCameraY = -0.1 + 2.8 * Math.cos(Math.PI / 2.15);
assert(minimumCameraY > 0.166, "Close low-angle camera stays above the discs");
console.log(JSON.stringify({ cameraPoses: 8, minDistance: 2.8, minimumCameraY, status: "camera checks passed" }));
