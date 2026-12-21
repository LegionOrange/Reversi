import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const readme = read("README.md");
const materialDoc = read("docs/material-model.md");
const generator = read("scripts/materials/generate_felt.py");
const encoder = read("scripts/materials/encode-textures.mjs");
const felt = read("src/visuals/felt.ts");
const fibers = read("src/visuals/FeltLODSystem.tsx");
const manifest = JSON.parse(read("public/materials/felt/felt-manifest.json"));
const documentation = `${readme}\n${materialDoc}`;
const grouped = (value: number) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const swedishDecimal = (value: number) => value.toFixed(2).replace(".", ",");

test("generator documentation matches constants and manifest statistics", () => {
  assert.match(generator, /SHORT_FIBERS = 240000/);
  assert.match(generator, /LONG_FIBERS = 600/);
  assert.match(generator, /NEPS = 700/);
  assert.match(generator, /float\(rng\.random\(\)\) < 0\.98/);
  assert.equal(manifest.shortFibers, 240000);
  assert.equal(manifest.longFibers, 600);
  assert.equal(manifest.neps, 700);

  for (const value of [manifest.shortFibers, manifest.longFibers, manifest.neps]) {
    assert.ok(documentation.includes(grouped(value)), `Documentation includes ${grouped(value)}`);
  }
  assert.match(materialDoc, /98 % upphöjda/);
  assert.ok(materialDoc.includes(swedishDecimal(manifest.albedoGreen.std)));
  assert.ok(materialDoc.includes(swedishDecimal(manifest.height.std)));
  assert.ok(materialDoc.includes(swedishDecimal(manifest.normalBlueMean)));
});

test("material and fiber documentation matches executable values", () => {
  assert.match(felt, /detail === "high" \? 1\.8 : detail === "medium" \? 1\.35 : 0\.7/);
  assert.match(felt, /detail === "high" \? 0\.95 : 0\.72/);
  assert.match(materialDoc, /1,8 \/ 1,35 \/ 0,7/);
  assert.match(materialDoc, /0,95 \/ 0,72/);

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

test("encoded normal-map documentation matches the actual chunk set", () => {
  const directory = new URL("../scripts/materials/encoded/", import.meta.url);
  const parts = readdirSync(directory)
    .filter((name) => /^felt-normal\.webp\.b64\.\d{3}$/.test(name))
    .sort();
  assert.equal(parts.length, 7);
  assert.match(encoder, /NORMAL_CHUNK_BYTES = 240000/);
  assert.match(encoder, /CHUNK_BYTES = 720000/);
  assert.match(readme, /sju numrerade block om högst 240 000 binära byte/);
  assert.match(materialDoc, /aktuella filen använder sju block/);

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
  assert.match(debug, /exposure: 1\.20/);
  assert.ok(documentation.includes("1,20"));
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
  assert.doesNotMatch(materialDoc, /standardexponering 1,05|Kanten byter material|tidigare positionerna exakt/);
});
