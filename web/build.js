import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
export function buildPage() {
  const samples = Object.fromEntries(['en', 'fr', 'fr-incomplete', 'ar', 'ja'].map(tag =>
    [tag, JSON.parse(read('../examples/' + tag + '.json'))]));
  const core = read('../index.js').replace(/^export function /gm, 'function ');
  const script = [core, 'const samples = ' + JSON.stringify(samples).replaceAll('<', '\\u003c') + ';',
    read('ui.js')].join('\n');
  return read('template.html').replace('/* STYLE */', () => read('screen.css'))
    .replace('/* SCRIPT */', () => script)
    .replace('<!-- LICENSE -->', () => '<!--\n' + read('../LICENSE') + '-->');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(new URL('../dist/', import.meta.url), { recursive: true });
  writeFileSync(new URL('../dist/PluralDelta.html', import.meta.url), buildPage());
}
