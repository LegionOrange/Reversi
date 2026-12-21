import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const readme = read("README.md");
const materialDoc = read("docs/material-model.md");
const encoder = read("scripts/materials/encode-textures.mjs");
const felt = read("src/visuals/felt.ts");
const fibers = read("src/visuals/FeltLODSystem.tsx");
const documentation = `${readme}\n${materialDoc}`;
const grouped = (value: number) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

test("napped cloth documentation matches the executable example constants", () => {
  assert.match(felt, /NAP = Math\.PI \* 0\.25/);
  assert.match(felt, /FELT_TEXTURE_SIZE = 512/);
  assert.match(felt, /FELT_TEXTURE_REPEAT = 8/);
  assert.match(felt, /FELT_FIBER_COUNT = 12000/);
  assert.match(felt, /random\(\) < 0\.8/);
  assert.match(felt, /NAP \+ \(random\(\) - 0\.5\) \* 1\.2/);
  for (const value of [512, 8, 12000]) {
    assert.ok(documentation.includes(grouped(value)), `Documentation includes ${grouped(value)}`);
  }
  assert.match(materialDoc, /45°/);
  assert.match(materialDoc, /80 %/);
  assert.match(materialDoc, /20 %/);
  assert.match(materialDoc, /0,015/);
  assert.match(materialDoc, /deterministisk/);
});

test("material and optional fiber documentation matches executable values", () => {
  assert.match(felt, /bumpScale: 0\.015 \* bumpMultiplier/);
  assert.match(felt, /detail === "high" \? 1\.0 : 0\.76/);
  assert.match(felt, /sheenColor: "#52c478"/);
  assert.match(felt, /sheenRoughness: 0\.65/);
  assert.match(materialDoc, /1,0 \/ 0,76/);
  assert.match(materialDoc, /#52c478/);
  assert.match(materialDoc, /0,65/);
  assert.match(materialDoc, /avstängda som standard/);

  const chunks = Number(fibers.match(/FELT_FIBER_CHUNK_COUNT = (\d+)/)?.[1]);
  const perChunk = Number(fibers.match(/FELT_FIBERS_PER_CHUNK = (\d+)/)?.[1]);
  const instances = chunks * chunks * perChunk;
  const triangles = instances * 8;
  assert.equal(instances, 36864);
  assert.equal(triangles, 294912);
  assert.ok(documentation.includes(grouped(perChunk)));
  assert.ok(documentation.includes(grouped(instances)));
  assert.ok(materialDoc.includes(grouped(triangles)));
  assert.match(fibers, /lengthClass < 0\.002/);
  assert.match(fibers, /lengthClass < 0\.08/);
  assert.match(materialDoc, /0,2 % per instans/);
  assert.match(materialDoc, /7,8 % per instans/);
});

test("legacy encoded maps remain archived but are not loaded by the app", () => {
  const app = read("src/App.tsx");
  const directory = new URL("../scripts/materials/encoded/", import.meta.url);
  const parts = readdirSync(directory)
    .filter((name) => /^felt-normal\.webp\.b64\.\d{3}$/.test(name))
    .sort();
  assert.equal(parts.length, 7);
  assert.match(encoder, /NORMAL_CHUNK_BYTES = 240000/);
  assert.match(encoder, /CHUNK_BYTES = 720000/);
  assert.doesNotMatch(app, /FELT_TEXTURE_URLS|useTexture\(|felt-normal\.webp/);
  assert.match(materialDoc, /Arkiverade texturfiler/);
  assert.match(materialDoc, /används inte av den nya filten/);

  for (const stale of [
    "120 000 korta",
    "1 500 längre",
    "8 192 instanser",
    "81 920 trianglar",
    "1,15 / 0,90 / 0,45",
    "0,75 / 0,60",
    "96 % upphöjda",
    "fyra balanserade",
  ]) {
    assert.equal(documentation.includes(stale), false, `Stale documentation: ${stale}`);
  }
});

test("interaction feedback documentation matches the executable defaults", () => {
  const app = read("src/App.tsx");
  const debug = read("src/visuals/MaterialDebugPanel.tsx");
  const motion = read("src/visuals/motion.ts");
  assert.match(debug, /exposure: 1\.10/);
  assert.ok(documentation.includes("1,10"));
  assert.match(app, /aspect < 0\.85 \? 0\.92 : 1/);
  assert.ok(documentation.includes("8 %"));
  assert.match(motion, /INTRODUCTION_DURATION_SECONDS = 0\.56/);
  assert.ok(documentation.includes("0,56"));
  assert.match(motion, /FLIP_PULSE_ORIGIN_DELAY_SECONDS = 0\.12/);
  assert.match(motion, /FLIP_PULSE_CELL_DELAY_SECONDS = 0\.075/);
  assert.ok(documentation.includes("0,12 s plus 0,075 s"));
  assert.match(app, /flipPulseDelay\(index, isNewMove \? lastMove : null, reducedMotion\)/);
  assert.match(materialDoc, /samma `MeshBasicMaterial`-instans/);
  assert.match(materialDoc, /utan att brickan eller kanten byter färg/);
  assert.doesNotMatch(materialDoc, /standardexponering 1,05|standardexponering 1,20|Kanten byter material|tidigare positionerna exakt/);
});
