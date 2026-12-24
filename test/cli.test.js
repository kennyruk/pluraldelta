import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const run = (...args) => spawnSync(process.execPath, ['bin/pluraldelta.js', ...args], {
  cwd: new URL('../', import.meta.url), encoding: 'utf8'
});
const en = 'examples/en.json';
test('help and input errors', () => {
  assert.equal(run('-h').status, 0);
  for (const args of [[], [en], [en, 'missing.json'], [en, en, '--format', 'foo'],
    [en, en, en, '--to', 'en'], ['--unknown']]) {
    const res = run(...args);
    assert.equal(res.status, 2);
    assert.ok(res.stderr);
    assert.equal(res.stdout, '');
  }
});
test('report multiple targets in one JSON array', () => {
  const r = run(en, 'examples/ar.json', 'examples/ja.json', '--format=json', '--probes');
  assert.equal(r.status, 0);
  assert.deepEqual(JSON.parse(r.stdout).map(x => [x.to, x.probes.length]), [['ar', 6], ['ja', 2]]);
});
test('incomplete French sample returns a failing exit code', () => {
  const r = run(en, 'examples/fr-incomplete.json', '--to', 'fr');
  assert.equal(r.status, 1);
  assert.match(r.stdout, /count=1000000/);
  assert.match(r.stdout, /3 errors/);
});
test('strict warnings and literal matching', () => {
  assert.equal(run(en, en, '--to', 'ja').status, 0);
  assert.equal(run(en, en, '--to', 'ja', '--strict').status, 1);
  assert.equal(run(en, en, '--to', 'ja', '--strict', '--literal').status, 0);
});
test('GitHub output escapes annotation properties and never emits extra command lines', t => {
  const dir = mkdtempSync(join(tmpdir(), 'pluraldelta-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'catalog,report%.json');
  writeFileSync(file, JSON.stringify({ '\n::debug::hi%0A': 'text' }));
  const r = run(en, file, '--to=en', '--format=github');
  assert.equal(r.status, 1);
  assert.match(r.stdout, /catalog%2Creport%25.json/);
  assert.match(r.stdout, /\\u000a::debug::hi%250A/);
  assert.doesNotMatch(r.stdout, /^::debug::/m);
});
