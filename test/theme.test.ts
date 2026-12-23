import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const theme = read("src/visuals/theme.ts");
const home = read("src/visuals/HomeScene.tsx");
const app = read("src/App.tsx");
const readme = read("README.md");
const inspiration = read("docs/agent-team/v4-inspiration.md");

test("rumstema erbjuder Studio och Hemma med Studio som standard", () => {
  assert.match(theme, /export type RoomTheme = "studio" \| "home"/);
  assert.match(theme, /value: "studio", label: "Studio"/);
  assert.match(theme, /value: "home", label: "Hemma"/);
  assert.match(app, /useState<RoomTheme>\(\(\) =>\n?\s*new URLSearchParams\(window\.location\.search\)\.get\("theme"\) === "home" \? "home" : "studio"\);/);
  assert.match(app, /data-theme=\{roomTheme\}/);
  assert.match(app, /ROOM_THEME_OPTIONS\.map/);
  assert.match(app, /data-testid="console-theme-accessible"/);
  assert.match(app, /aria-expanded=\{expanded\}/);
  assert.match(readme, /## Rumstema/);
});

test("Hemma byter ljus och möblering men vidrör aldrig spelplanens träffytor", () => {
  assert.match(app, /<HomeLighting/);
  assert.match(app, /<HomeTable/);
  assert.match(home, /fönsterljus/);
  assert.match(home, /HomeWindow/);
  const interactive = home.match(/onPointerOver|onClick|onPointerDown/g);
  assert.equal(interactive, null);
  const disabledRaycasts = home.match(/raycast=\{\(\) => null\}/g) ?? [];
  assert.ok(disabledRaycasts.length >= 12, `Endast ${disabledRaycasts.length} avstängda raycasts`);
});

test("hemmascenens texturer genereras deterministiskt och frigörs", () => {
  assert.match(home, /createWoodTexture\(\)/);
  assert.match(home, /createLinenTexture\(\)/);
  assert.match(home, /createCeramicTexture\(\)/);
  assert.doesNotMatch(home, /https?:\/\//);
  assert.match(home, /textures\.wood\.userData\.bumpMap\.dispose\(\)/);
  assert.match(home, /textures\.linen\.userData\.bumpMap\.dispose\(\)/);
  assert.match(home, /textures\.ceramic\.dispose\(\)/);
  assert.match(inspiration, /valbart tema/);
});
