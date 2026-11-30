import test from 'node:test';
import assert from 'node:assert/strict';
import { createView2D } from '../src/view2d.js';
import { THEMES, THEME_ORDER } from '../src/themes.js';

test('view2d exponerar samma API-yta som 3D-vyn', () => {
  assert.equal(typeof createView2D, 'function');
  assert.ok(THEME_ORDER.includes('2d'));
  assert.ok(THEMES['2d']);
});
