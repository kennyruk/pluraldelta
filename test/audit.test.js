import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { audit, parseCatalog, samplePairs } from '../index.js';

const example = name => parseCatalog(readFileSync(new URL('../examples/' + name + '.json', import.meta.url), 'utf8'));
const english = { x_one: 'one', x_other: '{{count}}' };
const check = (a, b, options) => audit(a, b, { from: 'en', to: 'en', ...options });
const codes = report => report.diagnostics.map(d => d.code);

for (const to of ['fr', 'ar', 'ja']) {
  test('complete ' + to + ' catalog', () => {
    const report = check(example('en'), example(to), { to });
    assert.equal(report.families, 1);
    assert.deepEqual(report.diagnostics, []);
  });
}
test('equal key sets can still lack the million form', () => {
  const result = check(english, english, { to: 'fr', probes: true });
  assert.deepEqual(codes(result), ['missing-form']);
  const [d] = result.diagnostics;
  assert.equal(d.count, 1000000);
  assert.equal(d.path, '/x_many');
  assert.equal(result.probes.find(p => p.count === d.count).targetPresent, false);
});
test('one example per observed source/target pair, including zero', () => {
  const rows = samplePairs('en', 'fr');
  assert.deepEqual(rows.filter(p => p.target === 'one').map(p => p.count), [0, 1]);
  assert.equal(new Set(rows.map(p => p.source + p.target)).size, rows.length);
});
test('a collapsed target still tests both source branches', () => {
  const r = check(english, { x_other: '個' }, { to: 'ja', probes: true });
  assert.equal(r.probes.length, 2);
  assert.ok(r.probes.every(p => p.target === '/x_other'));
});
test('a one-form source can expand to six forms', () => {
  const result = audit({ x_other: '個' }, {}, { from: 'ja', to: 'ar' });
  assert.equal(result.errors, 6);
  assert.deepEqual(result.diagnostics.map(d => d.count), [0, 1, 2, 3, 11, 100]);
});
test('Arabic zero is required, English exact zero is optional', () => {
  assert.equal(check({ ...english, x_zero: 'none' }, english).errors, 0);
  assert.ok(check(english, english, { to: 'ar' }).diagnostics.some(d => d.path === '/x_zero'));
});
test('an explicit zero override is replayed before the category rule', () => {
  const rows = check(english, { ...english, x_zero: 'No items' }, { probes: true }).probes;
  assert.deepEqual(rows.map(p => p.target), ['/x_zero', '/x_one', '/x_other']);
});
test('ordinals and cardinals never borrow forms from each other', () => {
  const ordinal = { rank_ordinal_one: '1st', rank_ordinal_two: '2nd',
    rank_ordinal_few: '3rd', rank_ordinal_other: '{{count}}th' };
  const { rank_ordinal_few, ...partial } = ordinal;
  const r = check({ ...english, ...ordinal }, { ...english, ...partial }, { probes: true });
  assert.equal(r.families, 2);
  assert.equal(r.diagnostics[0].path, '/rank_ordinal_few');
  assert.equal(r.diagnostics[0].count, 3);
  assert.equal(r.probes.filter(p => p.type === 'ordinal').length, 4);
});
test('source catalog defects identify the correct side', () => {
  const [d] = check({ x_other: 'X' }, english).diagnostics;
  assert.equal(d.side, 'source');
  assert.equal(d.path, '/x_one');
});
test('unused forms are warnings', () => {
  const r = check(english, english, { to: 'ja' });
  assert.equal(r.errors, 0);
  assert.equal(r.warnings, 1);
  assert.deepEqual(codes(r), ['unused-form']);
});
test('lone _one is literal and a literal override handles ambiguous _other', () => {
  assert.equal(check({ step_one: 'A' }, { step_one: 'B' }).families, 0);
  assert.equal(check({ pick_other: 'A' }, { pick_other: 'B' }, { literal: true }).errors, 0);
});
test('different scopes and punctuation do not alias', () => {
  const src = { 'a.b': 'x', a: { b: 'y' }, 'c/d~': 'z' };
  const r = check(src, { 'a.b': 'T' });
  assert.deepEqual(r.diagnostics.map(d => d.path), ['/a/b', '/c~1d~0']);
});
test('array positions are checked separately from numeric object properties', () => {
  assert.deepEqual(codes(check({ x: ['a'] }, { x: { 0: 'a' } })), ['shape']);
  assert.equal(check({ x: ['a', 'b'] }, { x: ['c'] }).diagnostics[0].path, '/x/1');
});
test('interpolation permits reordering, repeated names and locale-specific formatting', () => {
  assert.equal(check({ x: '{{ user.name }}: {{n, number}}' },
    { x: '{{n}} {{user.name}} {{n}}' }).errors, 0);
});
test('non-count placeholders common to all plural variants remain required', () => {
  const a = { x_one: 'One in {{dir}}', x_other: '{{count}} in {{dir}} {{optional}}' };
  const r = check(a, { x_one: '{{dir}}', x_other: '{{other}}' });
  assert.deepEqual(codes(r), ['missing-variable', 'unknown-variable']);
});
test('flags unescaped variables and malformed delimiters', () => {
  assert.deepEqual(codes(check({ x: '{{name}}' }, { x: '{{- name}}' })), ['unescaped-variable']);
  assert.ok(codes(check({ x: 'a' }, { x: '{{unfinished' })).includes('interpolation'));
  assert.ok(codes(check({ x: 'a' }, { x: '{{ }}' })).includes('interpolation'));
});
test('empty translations, extra keys and missing keys are distinct', () => {
  assert.deepEqual(codes(check({ missing: 'A', empty: 'B' }, { extra: 'C', empty: '   ' })),
    ['empty', 'missing-key', 'extra-key']);
});
test('duplicate escaped JSON keys, BOM and nested scopes', () => {
  assert.throws(() => parseCatalog('{\n"a": "1", "\\u0061": "2"}'), /Duplicate key "a" on line 2/);
  const data = { a: [{ a: 'text "x": {[]}' }, { a: 'a' }] };
  assert.deepEqual(parseCatalog('\uFEFF' + JSON.stringify(data)), data);
});
test('prototype-like property names are treated as data', () => {
  const obj = parseCatalog('{"__proto__":"one","constructor":"two","toString":"three"}');
  assert.equal(check(obj, {}).errors, 3);
  assert.equal(check(obj, obj).errors, 0);
});
test('invalid shapes and runaway nesting are rejected', () => {
  for (const data of ['{"x":null}', '[]', '1', '{"y":false}', '{"x":1}']) {
    assert.throws(() => parseCatalog(data), TypeError);
  }
  assert.throws(() => parseCatalog('{"a":'.repeat(81) + '"v"' + '}'.repeat(81)), /80/);
});
test('runtime fallback is rejected for plurals but plain strings can still be compared', () => {
  assert.throws(() => check(english, english, { to: 'zz-ZZ' }), /No Intl/);
  assert.throws(() => check({}, {}, { to: 'bad_locale' }), RangeError);
  assert.equal(check({ x: 'X' }, { x: 'Y' }, { to: 'zz-ZZ' }).errors, 0);
});
test('reports have no raw messages and inputs stay immutable', () => {
  const a = Object.freeze({ k: 'some translated value' });
  const r = check(a, a);
  assert.ok(!JSON.stringify(r).includes(a.k));
  assert.deepEqual(r.probes, []);
});
test('every reported example replays against Intl, including fractional rules', () => {
  const langs = Intl.PluralRules.supportedLocalesOf(
    'am ar be br cs cy da de en es fa fr ga he hi is ja kw lt lv mk mt pl pt-PT ru sl sw uk zh'.split(' '));
  for (const locale of langs) {
    for (const type of ['cardinal', 'ordinal']) {
      const rule = new Intl.PluralRules(locale, { type });
      for (const { count, target } of samplePairs('en', locale, type)) {
        assert.equal(rule.select(count), target, locale + ' ' + count);
      }
    }
  }
  assert.ok(samplePairs('en', 'ru').some(p => p.target === 'other' && !Number.isInteger(p.count)));
});
