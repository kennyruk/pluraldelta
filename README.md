# PluralDelta

**[Try PluralDelta in your browser](https://pluraldelta.vercel.app/)** · No installation required. Your translation files stay on your device.

[![Tests on Windows and Linux](https://github.com/kennyruk/pluraldelta/actions/workflows/test.yml/badge.svg)](https://github.com/kennyruk/pluraldelta/actions/workflows/test.yml) · [MIT](LICENSE) · Node.js 20+ · Zero runtime dependencies

**Which count breaks a translation?** PluralDelta checks i18next JSON v4 catalogs and gives you numbers to reproduce missing forms in your app. Use it in a terminal, in CI, through the JavaScript API, or in an offline browser window.

English and French can both have `messages_one` and `messages_other`. A key diff passes. With current French plural data, a million selects `messages_many`. A fallback can hide the gap until users see the wrong wording.

| Count | English asks for | French asks for |
| ---: | --- | --- |
| 0 | `messages_other` | `messages_one` |
| 1 | `messages_one` | `messages_one` |
| 2 | `messages_other` | `messages_other` |
| 1,000,000 | `messages_other` | **`messages_many`** |

## Try it in a minute

The [live demo](https://pluraldelta.vercel.app/) opens with three errors in the French example. Check the missing form at 1,000,000 and the renamed placeholder. Select **French · corrected** and click **Load** to see all checks pass.

To run the same example locally, use these commands.

```sh
git clone https://github.com/kennyruk/pluraldelta.git
cd pluraldelta
node bin/pluraldelta.js examples/en.json examples/fr-incomplete.json --to fr --probes
```

The example deliberately exits with status 1. It catches a missing form and the change from `{{name}}` to `{{nom}}`. Try the corrected catalogs next.

```sh
npm run demo
node bin/pluraldelta.js examples/en.json examples/ja.json --probes
```

**Prefer a browser?** Run `npm run build` and open `dist/PluralDelta.html`. It works offline. Paste catalogs or open JSON files, change language tags, run the check and export a report. No server, remote scripts or uploads. The file picker accepts up to 2 MiB per file.

## Add it to a project

Install from GitHub. Pin a reviewed commit in your lockfile for repeatable builds.

```sh
npm install --save-dev github:kennyruk/pluraldelta
npx --no-install pluraldelta locales/en.json locales/fr.json locales/ar.json --strict
```

For a layout such as `locales/fr/common.json`, specify the tags explicitly.

```sh
npx --no-install pluraldelta locales/en/common.json locales/fr/common.json --from en --to fr --format json --probes
```

| Option | Effect |
| --- | --- |
| `--from TAG` | Override the source filename’s language tag |
| `--to TAG` | Override one target’s tag. For multiple targets, name the files with their tags. |
| `--literal` | Compare keys literally and skip plural grouping |
| `--probes` | Show a sample for each observed pair of plural forms |
| `--format text`, `json` or `github` | Choose readable output, an array of reports, or Actions annotations |
| `--strict` | Fail on warnings as well as errors |

Exit status is **0** for a pass, **1** for findings, **2** for input, configuration or runtime errors. The CLI writes diagnostics to stdout and invalid input errors to stderr. The web export contains one report object. The JSON CLI always returns an array of reports, including filenames.

### Example GitHub Actions step

After checking out your app, setting up Node and running `npm ci`, add this step to a job.

```yaml
- name: Check translations
  run: npx --no-install pluraldelta locales/en.json locales/fr.json locales/ja.json --format github --strict
```

### JavaScript and TypeScript

```js
import { audit, parseCatalog, samplePairs } from '@kennyruk/pluraldelta';

const en = parseCatalog('{"file_one":"One file","file_other":"{{count}} files"}');
const ar = parseCatalog('{"file_other":"{{count}} ملف"}');
const report = audit(en, ar, { from: 'en', to: 'ar', probes: true });

for (const d of report.diagnostics) {
  console.log(d.code, d.path, d.count);
}
// missing-form /file_zero 0
// missing-form /file_one 1
// missing-form /file_two 2
// missing-form /file_few 3
// missing-form /file_many 11

console.log(samplePairs('en', 'fr')); // also accepts a third argument, 'ordinal'
```

Use `parseCatalog` on raw JSON to reject duplicate keys, even escaped equivalents. Calling `audit` on objects is fine when a parser has already checked duplicates. TypeScript declarations ship alongside the ESM entry point.

## How the checks work

- Group plural families by **parent path, stem and type**. Check both catalogs against their own `Intl.PluralRules` categories. Cardinal `_zero` can explicitly override 0. In a locale with a native zero category the form is required.
- Compare placeholders such as `{{user.name}}` and `{{price, number}}`. Reordering and repetition are fine. In plural families, translators may omit `count` or use it where the source spells a number out. Other names present in every source variant are required. Unknown variables and new unescaped interpolations are errors.
- Check for missing, blank and extra messages, array/object mismatches, and malformed interpolation delimiters. Extra keys and unused forms are warnings. Paths use [JSON Pointer](https://www.rfc-editor.org/rfc/rfc6901) escaping, so nested keys and literal dots stay distinct.
- Generate examples from small integers, larger boundaries and fractions. Keep the first count for each observed source/target pair. The category check uses the full list supplied by the runtime even if no example is found. Probes are a finite sample. They show the requested key before fallback.
- Fail explicitly when the runtime lacks a locale’s plural data. For example, try `node -p "Intl.PluralRules.supportedLocalesOf(['rw'])"` before checking Kinyarwanda. If it returns an empty array, supply an Intl polyfill with appropriate data in your app or use `--literal` for structural checks. Plain messages can be checked without plural data.

## Boundaries

This checker targets [i18next JSON v4](https://www.i18next.com/misc/json-format) with default suffixes and interpolation. It does not run the app or judge the quality of a translation. A missing form may resolve through [i18next fallback](https://www.i18next.com/translation-function/plurals). The checker asks for explicit coverage. Runtime ICU and CLDR versions can change results.

A source `_other`, explicit `_ordinal_*` or at least two cardinal suffixes signal a family. A lone `step_one` stays literal. Use `--literal` for catalogs whose labels happen to end in these suffixes. Context names are part of the stem. ICU MessageFormat, custom separators, interval syntax, nesting expressions and rich-text markup are outside the current scope. Empty containers do not generate messages. Inputs must be JSON objects with string leaves, up to 80 nested containers. Keep private key names out of public CI logs.

## Contribute

Run `npm test`. No dependency installation is needed to work on this repository. See [the contribution guide](CONTRIBUTING.md) for a small reproducible case and [the test workflow](.github/workflows/test.yml) for supported CI environments.

Maintained by [Kenny Rukundo](https://github.com/kennyruk). The initial implementation and tests were developed with OpenAI Codex. Released under the [MIT license](LICENSE).
