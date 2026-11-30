import test from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, THEME_ORDER } from '../src/themes.js';

const REQUIRED = [
  'label', 'accentCss', 'bg', 'fog', 'tileTop', 'tileAlt', 'frame', 'frameEdge',
  'discBlack', 'discWhite', 'discSide', 'particle', 'scenery', 'roomFloor', 'roomWall',
  'roomGlass', 'labelColor', 'tableRim', 'tableFelt', 'roundTable', 'exposure', 'panelCss', 'textCss', 'mutedCss', 'envIntensity', 'icon',
];

test('fem teman finns registrerade', () => {
  assert.deepEqual(THEME_ORDER, ['classic', 'western', 'cyberpunk', 'tron', 'mistral', 'glass', '2d']);
});

test('alla teman har nödvändiga fält', () => {
  for (const name of THEME_ORDER) {
    const t = THEMES[name];
    assert.ok(t, name);
    for (const k of REQUIRED) assert.ok(k in t, `${name} saknar ${k}`);
    assert.ok(Array.isArray(t.particle) && t.particle.length >= 3, `${name} particle`);
  }
});

test('sceneries är giltiga och western/bar har rundat bord', () => {
  const ok = new Set(['room', 'western', 'bar', 'tron']);
  for (const name of THEME_ORDER) assert.ok(ok.has(THEMES[name].scenery), name);
  assert.equal(THEMES.western.roundTable, true);
  assert.equal(THEMES.western.scenery, 'western');
  assert.equal(THEMES.cyberpunk.scenery, 'bar');
  assert.equal(THEMES.cyberpunk.roomGlass, true);
  assert.equal(THEMES.glass.glassTop, true);
  assert.equal(THEMES.glass.smokeHover, true);
  assert.equal(THEMES.glass.glassTiles, true);
});
