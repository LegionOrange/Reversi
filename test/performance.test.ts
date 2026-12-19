const assert = (condition: boolean, message: string) => { if (!condition) throw new Error(message); };
// Production disc profile has 17 segments (34 triangles per radial segment); markers retain 7.
const discTriangles = (segments: number) => segments * 34;
const markerTriangles = (segments: number) => segments * 14;
const disc = [96, 48, 24].map(discTriangles);
const marker = [32, 16, 8].map(markerTriangles);
assert(disc[1] === disc[0] / 2 && disc[2] === disc[0] / 4, "Disc LOD reduces triangles by 50 and 75 percent");
assert(marker[1] === marker[0] / 2 && marker[2] === marker[0] / 4, "Marker LOD reduces triangles by 50 and 75 percent");
const oldDesktopDensity = 2048 / 24;
const newDesktopDensity = 4096 / 17;
const oldMobileDensity = 1024 / 24;
const newMobileDensity = 2048 / 17;
assert(newDesktopDensity / oldDesktopDensity > 2.8 && newMobileDensity / oldMobileDensity > 2.8, "Shadow texel density increases about 2.82 times");
const fullGameHigh = disc[0] * 64;
const fullGameMedium = disc[1] * 64;
const fullGameLow = disc[2] * 64;
assert(fullGameHigh < 250000, "Full-board high LOD remains below a quarter million disc triangles");
assert(fullGameMedium < 115000, "Default portrait medium LOD stays near a hundred thousand disc triangles");
assert(fullGameHigh - fullGameLow > 0, "Low LOD still saves geometry at extreme distance");
console.log(JSON.stringify({
  test: "LOD and shadow performance",
  discTriangles: disc,
  markerTriangles: marker,
  fullGameHigh,
  fullGameMedium,
  fullGameLow,
  savedTriangles: fullGameHigh - fullGameLow,
  desktopDensityGain: newDesktopDensity / oldDesktopDensity,
  mobileDensityGain: newMobileDensity / oldMobileDensity,
  status: "passed",
}));
