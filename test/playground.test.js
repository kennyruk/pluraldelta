import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { buildPage } from '../web/build.js';

// Exercise the bundled UI against a small in-memory DOM. No browser installation.
function page() {
  class Element {
    children = [];
    handlers = {};
    value = '';
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren() { this.children = []; }
    addEventListener(name, fn) { this.handlers[name] = fn; }
    click() { this.handlers.click(); }
  }
  const html = buildPage();
  const ids = [...html.matchAll(/ id="([\w-]+)"/g)].map(m => m[1]);
  const ui = Object.fromEntries(ids.map(id => [id, new Element()]));
  ui.preset.value = 'fr-incomplete';
  const document = { createElement: () => new Element(), getElementById: id => ui[id] };
  const script = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
  runInNewContext(script, { document }, { timeout: 3000 });
  return ui;
}
test('offline bundle includes its license, runs standalone, and switches examples', () => {
  const html = buildPage();
  assert.match(html, /MIT License/);
  assert.doesNotMatch(html, /<(script|link|img)\b[^>]+(?:src|href)=/i);
  const ui = page();
  assert.equal(ui.problems.children.length, 3);
  assert.equal(ui.rows.children.length, 4);
  for (const [key, n] of [['ar', 6], ['fr', 4], ['ja', 2]]) {
    ui.preset.value = key;
    ui.load.click();
    assert.equal(ui.rows.children.length, n);
    assert.equal(ui.summary.textContent, 'All checks passed');
    assert.equal(ui.save.disabled, false);
  }
});
test('invalid input and stale results cannot be exported', () => {
  const ui = page();
  ui.target.value = 'invalid';
  ui.target.handlers.input();
  assert.equal(ui.save.disabled, true);
  ui.check.click();
  assert.equal(ui.summary.textContent, 'Check your input');
  assert.equal(ui.rows.children.length, 0);
  assert.equal(ui.save.disabled, true);
});
test('a local file replaces the selected catalog and updates its language tag', async () => {
  const ui = page();
  const file = { name: 'ja.json', size: 4, text: async () => '{}' };
  await ui.rightfile.handlers.change({ target: { files: [file] } });
  assert.equal(ui.to.value, 'ja');
  assert.equal(ui.target.value, '{}');
  assert.equal(ui.problems.children.length, 2);
});
