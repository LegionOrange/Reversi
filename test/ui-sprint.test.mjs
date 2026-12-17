import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');
const i18n = readFileSync(join(root, 'src', 'i18n.js'), 'utf8');
const scene = readFileSync(join(root, 'src', 'scene3d.js'), 'utf8');

test('splash, regler-overlay och nya knappar finns i index.html', () => {
  for (const id of ['splash', 'rules', 'btn-rules', 'btn-rules-close', 'rules_1']) {
    assert.ok(html.includes(`id="${id}"`) || html.includes(`data-i18n="${id}"`), `saknar ${id}`);
  }
  assert.ok(html.includes('rules-list'));
});

test('i18n: rules-nycklar finns i en och sv', () => {
  const enStart = i18n.indexOf('  en: {');
  const svStart = i18n.indexOf('  sv: {');
  const en = i18n.slice(enStart, svStart);
  const sv = i18n.slice(svStart);
  for (let i = 1; i <= 6; i++) {
    assert.ok(en.includes(`    rules_${i}:`), `en saknar rules_${i}`);
    assert.ok(sv.includes(`    rules_${i}:`), `sv saknar rules_${i}`);
  }
  for (const k of ['rules:', 'rules_close:']) {
    assert.ok(en.includes('    ' + k) && sv.includes('    ' + k), k);
  }
});

test('scene3d: etiketter depth-testar och brickor har clearcoat + textur', () => {
  assert.ok(scene.includes('depthTest: true'), 'label-sprite saknar depthTest');
  assert.ok(scene.includes('MeshPhysicalMaterial'), 'premium-brickor saknas');
  assert.ok(scene.includes('makeWoodTexture') && scene.includes('makeNoiseTexture'), 'procedurala texturer saknas');
});

test('undo-knapp, draghistorik och dammpartiklar finns', () => {
  assert.ok(html.includes('id="btn-undo"'), 'btn-undo saknas');
  assert.ok(html.includes('id="move-history"'), 'move-history saknas');
  assert.ok(scene.includes('DUST_N'), 'dust-partiklar saknas');
  const main = readFileSync(join(root, 'src', 'main.js'), 'utf8');
  assert.ok(main.includes('function undoMove('), 'undoMove saknas');
  assert.ok(main.includes('history.push'), 'historik sparas inte');
  for (const k of ['undo:', 'undo_tip:', 'go_stats:']) {
    assert.ok(i18n.includes('    ' + k), `i18n saknar ${k}`);
  }
});

test('AAA-faser: InstancedMesh-rutor, Reflector (High/reflect-tema), disc-bar i header, sw cachar Reflector', () => {
  assert.ok(scene.includes('InstancedMesh'), 'rutor är inte instansierade');
  assert.ok(scene.includes("from '../vendor/Reflector.js'"), 'Reflector ej importerad');
  assert.ok(scene.includes('detectQuality'), 'GPU/quality-detektion saknas');
  const sw = readFileSync(join(root, 'sw.js'), 'utf8');
  assert.ok(sw.includes('./vendor/Reflector.js'), 'sw cachar inte Reflector.js');
  const themes = readFileSync(join(root, 'src', 'themes.js'), 'utf8');
  assert.ok(/tron:[\s\S]*?reflect: true/.test(themes), 'tron saknar reflect');
  assert.ok(/cyberpunk:[\s\S]*?reflect: true/.test(themes), 'cyberpunk saknar reflect');
  const hudStart = html.indexOf('id="hud"');
  const hudEnd = html.indexOf('</header>', hudStart);
  assert.ok(html.indexOf('id="disc-bar"') > hudStart && html.indexOf('id="disc-bar"') < hudEnd, 'disc-bar ligger inte i header');
});

test('Del 2: lägen (1P/2P/demo), inställningar, tangentbord, URL-param, revy, sidopanel, sw-meddelande', () => {
  assert.ok(html.includes('id="mode-row"') && html.includes('data-mode="demo"'), 'lägesrad saknas');
  assert.ok(html.includes('id="settings"') && html.includes('id="set-quality"') && html.includes('id="set-motion"'), 'inställningspanel saknas');
  assert.ok(html.includes('id="move-panel"') && html.includes('id="move-history-side"'), 'sidopanel saknas');
  assert.ok(html.includes('id="go-review"') && html.includes('id="btn-rev-prev"'), 'revy saknas');
  assert.ok(html.includes('id="rules-dont"'), 'onboarding-checkbox saknas');
  const main = readFileSync(join(root, 'src', 'main.js'), 'utf8');
  assert.ok(main.includes("addEventListener('keydown'"), 'tangentbords-handler saknas');
  assert.ok(main.includes('URLSearchParams'), 'URL-param saknas');
  assert.ok(main.includes('reviewStep'), 'revy saknas');
  assert.ok(main.includes("mode === 'local'"), 'lokalt 2P saknas');
  assert.ok(main.includes('sw-activated'), 'uppdateringstoast saknas');
  const sw = readFileSync(join(root, 'sw.js'), 'utf8');
  assert.ok(sw.includes("postMessage({ t: 'sw-activated'"), 'sw skickar inget meddelande');
  const css = readFileSync(join(root, 'styles.css'), 'utf8');
  assert.ok(css.includes('@media (min-width: 900px)'), 'sidopanel-media saknas');
  assert.ok(css.includes('orientation: landscape'), 'landscape-media saknas');
  assert.ok(css.includes('prefers-contrast') || main.includes('prefers-contrast'), 'a11y kontrast saknas');
  for (const k of ['mode:', 'mode_local:', 'mode_demo:', 'settings:', 'set_quality:', 'update_avail:', 'go_wins:', 'review:', 'rules_dont:', 'offline:']) {
    assert.ok(i18n.includes('    ' + k), `i18n saknar ${k}`);
  }
  const scene2 = scene;
  assert.ok(scene2.includes('setQuality') && scene2.includes('setReflectMode') && scene2.includes('setReducedMotion'), 'view-API saknas');
  assert.ok(scene2.includes('dblclick'), 'dubbelklick saknas');
});
