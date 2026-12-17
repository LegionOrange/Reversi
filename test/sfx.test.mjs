import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { sfx, setMuted, isMuted } from '../src/sfx.js';
import { squareName, createInitialBoard, idx } from '../src/othello.js';

const here = dirname(fileURLToPath(import.meta.url));

test('sfx: alla effekter är no-op utan AudioContext (Node) och kastar inte', () => {
  setMuted(false);
  for (const fn of ['click', 'place', 'invalid', 'pass', 'win', 'lose', 'draw', 'rage']) {
    assert.doesNotThrow(() => sfx[fn]());
  }
  assert.doesNotThrow(() => sfx.flip(5));
});

test('sfx: mute-flagga', () => {
  setMuted(true);
  assert.equal(isMuted(), true);
  assert.doesNotThrow(() => sfx.win());
  setMuted(false);
  assert.equal(isMuted(), false);
});

test('squareName: A-H/1-8-notation', () => {
  assert.equal(squareName(idx(0, 0)), 'A1');
  assert.equal(squareName(idx(0, 7)), 'H1');
  assert.equal(squareName(idx(7, 0)), 'A8');
  assert.equal(squareName(idx(3, 3)), 'D4'); // startbricka
  assert.equal(squareName(idx(4, 4)), 'E5');
  const b = createInitialBoard();
  assert.equal(b[idx(3, 4)], 1); // E4 svart
  assert.equal(b[idx(4, 3)], 1); // D5 svart
  assert.equal(b[idx(3, 3)], 2); // D4 vit
  assert.equal(b[idx(4, 4)], 2); // E5 vit
});

test('i18n: nya sfx/hint-nycklar finns i både en och sv', () => {
  const src = readFileSync(join(here, '..', 'src', 'i18n.js'), 'utf8');
  const enStart = src.indexOf('  en: {');
  const svStart = src.indexOf('  sv: {');
  assert.ok(enStart > 0 && svStart > enStart);
  const en = src.slice(enStart, svStart);
  const sv = src.slice(svStart);
  for (const key of ['sound_on:', 'sound_off:', 'hint:', 'hint_tip:', 'hint_move:', 'hint_none:']) {
    assert.ok(en.includes('    ' + key), `en saknar ${key}`);
    assert.ok(sv.includes('    ' + key), `sv saknar ${key}`);
  }
});

test('sw.js cachar sfx.js', () => {
  const sw = readFileSync(join(here, '..', 'sw.js'), 'utf8');
  assert.ok(sw.includes('./src/sfx.js'));
});
