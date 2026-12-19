import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const felt = app.slice(app.indexOf("function createFeltTexture"), app.indexOf("function getCameraPose"));

test("public name is Reversi everywhere", () => {
  assert.doesNotMatch(app, /Ateljé|atelje/i);
  assert.match(html, /<title>Reversi<\/title>/);
  assert.match(html, /lang="sv"/);
  assert.match(readme, /^# Reversi$/m);
});

test("first-move lifecycle cannot call LOD dispose", () => {
  assert.doesNotMatch(app, /\blod\.dispose\s*\(/);
  assert.doesNotMatch(app, /\bmarker\.dispose\s*\(/);
  assert.match(app, /Object\.values\(resources\.geometries\)[\s\S]*?\.dispose\(\)/);
  assert.match(app, /resources\.materials\.forEach\(\(material\) => material\.dispose\(\)\)/);
});

test("felt is continuous and non-repeating", () => {
  assert.match(felt, /const size = 2048;/);
  assert.match(felt, /texture\.repeat\.set\(1, 1\)/);
  assert.match(felt, /bumpMap\.repeat\.set\(1, 1\)/);
  assert.match(felt, /ClampToEdgeWrapping/);
  assert.doesNotMatch(felt, /repeat\.set\(4, 4\)/);
  assert.match(app, /new BoxGeometry\(8, 0\.12, 8\)/);
  assert.doesNotMatch(app, /ringGeometry|circleGeometry|RingGeometry|CircleGeometry/);
});

test("photorealistic materials and supported soft shadows", () => {
  assert.match(app, /PCFShadowMap/);
  assert.doesNotMatch(app, /PCFSoftShadowMap/);
  assert.match(app, /shadow-radius=\{4\}/);
  assert.match(app, /roughness: 0\.32,[\s\S]*?clearcoat: 0\.48,[\s\S]*?clearcoatRoughness: 0\.28,[\s\S]*?envMapIntensity: 0\.85/);
  assert.match(app, /roughness: 0\.34,[\s\S]*?clearcoat: 0\.42,[\s\S]*?clearcoatRoughness: 0\.3,[\s\S]*?envMapIntensity: 0\.75/);
  assert.doesNotMatch(app, /<pointLight/);
});

test("previous PWA is linked to its verified archive", () => {
  assert.match(readme, /archive\/pre-react-main/);
  assert.match(readme, /e4f53a24122eac2d9ab02ab29fa53ccda208a686/);
});
