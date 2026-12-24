/** PluralDelta. No filesystem, network or Node imports in this module. */
const suffix = /^(.+?)(_ordinal)?_(zero|one|two|few|many|other)$/s;
const join = (base, name) => base + '/' + name.replaceAll('~', '~0').replaceAll('/', '~1');
const familyId = (stem, type) => type + ':' + stem;
const order = ['zero', 'one', 'two', 'few', 'many', 'other'];

/** Parse valid JSON and catch duplicate property names before their values are lost. */
export function parseCatalog(input) {
  if (typeof input !== 'string') throw new TypeError('Expected JSON text');
  const text = input.replace(/^\uFEFF/, '');
  const value = JSON.parse(text);
  // JSON.parse already validated the syntax. A string followed by ":" is a key.
  const stack = [];
  const tokens = /"(?:[^"\\]|\\.)*"\s*:|"(?:[^"\\]|\\.)*"|[{}[\]]/g;
  for (const { 0: token, index } of text.matchAll(tokens)) {
    if (token === '{' || token === '[') {
      if (stack.length >= 80) throw new RangeError('Catalog exceeds 80 nested containers');
      stack.push(new Set());
    } else if (token === '}' || token === ']') {
      stack.pop();
    } else if (token.endsWith(':')) {
      const key = JSON.parse(token.slice(0, -1));
      const keys = stack.at(-1);
      if (keys.has(key)) {
        const line = text.slice(0, index).split('\n').length;
        throw new SyntaxError('Duplicate key ' + JSON.stringify(key) + ' on line ' + line);
      }
      keys.add(key);
    }
  }
  flatten(value); // Enforce the same shape constraints as the object API.
  return value;
}

function flatten(root) {
  if (!root || typeof root !== 'object' || Array.isArray(root)) {
    throw new TypeError('Catalog root must be a JSON object');
  }
  const leaves = new Map();
  const containers = new Map();
  function visit(value, path, depth) {
    if (typeof value === 'string') {
      leaves.set(path, value);
      return;
    }
    if (value === null || typeof value !== 'object') {
      throw new TypeError('Expected a string or container at ' + path);
    }
    if (depth >= 80) throw new RangeError('Catalog exceeds 80 nested containers');
    containers.set(path, Array.isArray(value) ? 'array' : 'object');
    for (const [k, v] of Object.entries(value)) visit(v, join(path, k), depth + 1);
  }
  visit(root, '', 0);
  return { leaves, containers };
}

function candidates(leaves) {
  const groups = new Map();
  for (const [path, text] of leaves) {
    const cut = path.lastIndexOf('/') + 1;
    const match = path.slice(cut).match(suffix);
    if (!match) continue;
    const [, base, ordinal, category] = match;
    const stem = path.slice(0, cut) + base + (ordinal || '');
    const type = ordinal ? 'ordinal' : 'cardinal';
    const id = familyId(stem, type);
    if (!groups.has(id)) groups.set(id, { stem, type, forms: new Map() });
    groups.get(id).forms.set(category, { path, text });
  }
  return groups;
}

function localeTag(value) {
  if (typeof value !== 'string' || !value) throw new TypeError('Supply from and to locale tags');
  return Intl.getCanonicalLocales(value)[0];
}

function rulesFor(locale, type) {
  if (!Intl.PluralRules.supportedLocalesOf([locale], { localeMatcher: 'lookup' }).length) {
    throw new RangeError('No Intl.PluralRules data for ' + locale +
      ' in this runtime. Install locale data or use literal mode to skip plural checks.');
  }
  return new Intl.PluralRules(locale, { type });
}

// Integers first so a translator gets a simple repro whenever possible.
// Include million boundaries and fractions for rules missed by small integer scans.
const counts = [
  ...Array.from({ length: 201 }, (_, i) => i),
  500, 800, 1000, 1001, 1011, 10000, 100000, 1000000, 1000001, 2000000,
  ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 21, 22, 100].flatMap(
    n => [0.1, 0.2, 0.5, 0.01, 0.11, 0.12, 0.001].map(f => n + f))
];

function pairPlan(from, to, type, leftZero, rightZero) {
  const a = rulesFor(from, type);
  const b = rulesFor(to, type);
  const select = (rules, n, zero) => n === 0 && zero ? 'zero' : rules.select(n);
  const pairs = new Map();
  for (const count of counts) {
    const source = select(a, count, leftZero);
    const target = select(b, count, rightZero);
    const key = source + '/' + target;
    if (!pairs.has(key)) pairs.set(key, { count, source, target });
  }
  return {
    pairs: [...pairs.values()],
    source: a.resolvedOptions().pluralCategories,
    target: b.resolvedOptions().pluralCategories
  };
}

/** Return one example per observed combination of source and target plural categories. */
export function samplePairs(from, to, type = 'cardinal') {
  return pairPlan(localeTag(from), localeTag(to), type, false, false).pairs;
}

function placeholders(text) {
  const names = new Map();
  let malformed = false;
  const rest = text.replace(/\{\{([^{}]*)\}\}/g, (_, expr) => {
    const raw = expr.trimStart().startsWith('-');
    const name = expr.trimStart().slice(raw ? 1 : 0).split(',', 1)[0].trim();
    if (!name) malformed = true;
    else names.set(name, raw || names.get(name) || false);
    return '';
  });
  return { names, malformed: malformed || rest.includes('{{') || rest.includes('}}') };
}

/**
 * Compare JSON-compatible i18next v4 catalogs. Paths are RFC 6901 JSON Pointers.
 * Inputs are never mutated. The returned report contains keys and variable names,
 * never translated strings.
 */
export function audit(source, target, options = {}) {
  const from = localeTag(options.from);
  const to = localeTag(options.to);
  const sides = { source: flatten(source), target: flatten(target) };
  const diagnostics = [];
  const probes = [];
  const plans = new Map();
  const vars = { source: new Map(), target: new Map() };
  function report(side, path, code, message, severity = 'error', count) {
    diagnostics.push({ side, path, code, severity, message, ...(count === undefined ? {} : { count }) });
  }
  for (const [side, { leaves }] of Object.entries(sides)) {
    for (const [path, text] of leaves) {
      const { names, malformed } = placeholders(text);
      vars[side].set(path, names);
      if (!text.trim()) report(side, path, 'empty', 'Translation is blank');
      if (malformed) report(side, path, 'interpolation', 'Check the {{variable}} delimiters');
    }
  }
  for (const [path, shape] of sides.source.containers) {
    const other = sides.target.containers.get(path);
    if (other && other !== shape) report('target', path, 'shape', 'Expected ' + shape);
  }
  function compareVariables(paths, dest, plural) {
    const sets = paths.map(p => vars.source.get(p));
    const actual = vars.target.get(dest);
    const allowed = new Set(sets.flatMap(s => [...s.keys()]));
    if (plural) allowed.add('count');
    for (const name of allowed) {
      if (plural && name === 'count') continue;
      if (!actual.has(name) && sets.every(s => s.has(name))) {
        report('target', dest, 'missing-variable', 'Restore {{' + name + '}}');
      }
    }
    for (const [name, raw] of actual) {
      if (!allowed.has(name)) report('target', dest, 'unknown-variable', 'Unknown variable ' + name);
      else if (raw && !sets.some(s => s.get(name))) {
        report('target', dest, 'unescaped-variable', 'New unescaped interpolation for ' + name);
      }
    }
  }

  const left = new Map(sides.source.leaves);
  const right = new Map(sides.target.leaves);
  const families = options.literal ? new Map() : candidates(left);
  const translations = options.literal ? new Map() : candidates(right);
  let familyCount = 0;
  for (const [key, a] of families) {
    // A lone "step_one" is often just a key. A lone "_other" can be a
    // complete family in Japanese. An ordinal suffix is an explicit signal.
    if (a.type === 'cardinal' && a.forms.size === 1 && !a.forms.has('other')) continue;
    familyCount++;
    const b = translations.get(key) ?? { forms: new Map() };
    const z1 = a.type === 'cardinal' && a.forms.has('zero');
    const z2 = a.type === 'cardinal' && b.forms.has('zero');
    const planKey = [a.type, z1, z2].join(':');
    if (!plans.has(planKey)) plans.set(planKey, pairPlan(from, to, a.type, z1, z2));
    const plan = plans.get(planKey);
    for (const [side, group, remaining] of [['source', a, left], ['target', b, right]]) {
      const expected = plan[side];
      for (const category of order) {
        const form = group.forms.get(category);
        if (form) {
          remaining.delete(form.path);
          if (!expected.includes(category) && !(category === 'zero' && a.type === 'cardinal')) {
            report(side, form.path, 'unused-form', 'No ' + category + ' category for this locale', 'warning');
          }
        } else if (expected.includes(category)) {
          const example = plan.pairs.find(p => p[side] === category);
          const path = a.stem + '_' + category;
          report(side, path, 'missing-form', 'Add the ' + category + ' ' + a.type + ' form',
            'error', example?.count);
        }
      }
    }
    const paths = [...a.forms.values()].map(f => f.path);
    for (const form of b.forms.values()) compareVariables(paths, form.path, true);
    if (options.probes) {
      for (const { count, source: s, target: t } of plan.pairs) {
        probes.push({ count, type: a.type, source: a.stem + '_' + s, target: a.stem + '_' + t,
          sourcePresent: a.forms.has(s), targetPresent: b.forms.has(t) });
      }
    }
  }

  for (const path of left.keys()) {
    if (!right.has(path)) report('target', path, 'missing-key', 'Add this translation');
    else compareVariables([path], path, false);
  }
  for (const path of right.keys()) {
    if (!left.has(path)) report('target', path, 'extra-key', 'No matching source key', 'warning');
  }
  const errors = diagnostics.filter(d => d.severity === 'error').length;
  return { from, to, families: familyCount, errors, warnings: diagnostics.length - errors,
    diagnostics, probes };
}
