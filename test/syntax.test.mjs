import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('alla src-filer + sw.js passerar node --check (syntax)', () => {
  const files = [
    ...readdirSync(join(root, 'src')).filter((f) => f.endsWith('.js')).map((f) => join('src', f)),
    'sw.js',
    'tools/serve.mjs',
    'tools/make-icons.mjs',
  ];
  for (const f of files) {
    execFileSync(process.execPath, ['--check', join(root, f)], { stdio: 'pipe' });
  }
  assert.ok(files.length >= 10);
});
