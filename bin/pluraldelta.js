#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { parseArgs } from 'node:util';
import { audit, parseCatalog } from '../index.js';

const usage = `Usage: pluraldelta SOURCE.json TARGET.json [MORE.json ...] [options]

Locale tags come from filenames (en.json, ar.json, pt-BR.json).
  --from TAG      Override the source locale
  --to TAG        Override the target locale for one target
  --literal       Treat plural suffixes as ordinary key names
  --probes        Emit example counts for each observed plural transition
  --format NAME   text (default), json or github
  --strict        Treat warnings as a failing exit status
  -h, --help      Print this help

Exit 0 = pass, 1 = findings, 2 = invalid input or configuration.`;

function tag(file) {
  return basename(file, extname(file));
}

function read(file) {
  try {
    return parseCatalog(readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(file + ' — ' + err.message);
  }
}

// Keep catalog-controlled text on a single line, including in CI logs.
const clean = s => s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, c =>
  '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
const escapeData = s => clean(s).replaceAll('%', '%25');
const escapeProperty = s => escapeData(s).replaceAll(':', '%3A').replaceAll(',', '%2C');

function print(result, format) {
  const { sourceFile, targetFile, from, to, errors, warnings, families } = result;
  console.log(clean('PluralDelta  ' + from + ' → ' + to + '  ' + targetFile));
  for (const d of result.diagnostics) {
    const file = d.side === 'source' ? sourceFile : targetFile;
    const hint = d.count === undefined ? '' : ' (count=' + d.count + ')';
    const msg = d.path + ' — ' + d.message + hint;
    if (format === 'github') {
      console.log('::' + d.severity + ' file=' + escapeProperty(file) +
        ',title=PluralDelta ' + d.code + '::' + escapeData(msg));
    } else {
      console.log(clean('  ' + d.severity + ' [' + d.code + '] ' + file + '#' + msg));
    }
  }
  for (const p of result.probes) {
    console.log(clean('  count=' + p.count + '  ' + p.source + ' → ' + p.target +
      (p.targetPresent ? '' : ' [missing]')));
  }
  console.log('  ' + families + ' families · ' + errors + ' errors · ' + warnings + ' warnings');
}

function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    help: { type: 'boolean', short: 'h' }, from: { type: 'string' }, to: { type: 'string' },
    format: { type: 'string', default: 'text' }, strict: { type: 'boolean' },
    literal: { type: 'boolean' }, probes: { type: 'boolean' }
  } });
  if (values.help) {
    console.log(usage);
    return 0;
  }
  const [sourceFile, ...targets] = positionals;
  if (!targets.length) throw new Error(usage);
  if (values.to !== undefined && targets.length !== 1) throw new Error('--to requires exactly one target');
  if (!['text', 'json', 'github'].includes(values.format)) throw new Error('Unknown output format');
  const source = read(sourceFile);
  const reports = targets.map(targetFile => ({
    sourceFile, targetFile,
    ...audit(source, read(targetFile), {
      from: values.from ?? tag(sourceFile), to: values.to ?? tag(targetFile),
      literal: values.literal, probes: values.probes
    })
  }));
  if (values.format === 'json') console.log(JSON.stringify(reports, null, 2));
  else for (const result of reports) print(result, values.format);
  return reports.some(r => r.errors || (values.strict && r.warnings)) ? 1 : 0;
}

try {
  process.exitCode = main();
} catch (error) {
  console.error('pluraldelta: ' + (error.message === usage ? usage : clean(error.message)));
  process.exitCode = 2;
}
