# Contributing to PluralDelta

## Report a problem

Open a [GitHub issue](https://github.com/kennyruk/pluraldelta/issues/new) with the two language tags, a tiny pair of invented JSON catalogs, the command you ran and the result you expected. Include the count that exposed the problem if you know it. Avoid publishing private translations or customer data.

Run this command to record the runtime’s language data.

```sh
node -p "JSON.stringify({node:process.version,icu:process.versions.icu,cldr:process.versions.cldr})"
```

## Work on a change

1. Use a current Node.js version with full ICU. Clone your fork and create a topic branch.
2. Add a regression test with the smallest failing case. Keep messages short and explain any unusual plural rule. For a language-specific issue, include a reference to [Unicode CLDR](https://www.unicode.org/cldr/charts/latest/supplemental/language_plural_rules.html) or the i18next docs.
3. Update the implementation and any affected declarations, examples or docs. The browser and CLI share `index.js`. Keep the core free of Node imports.
4. Run `node --test`, `npm run demo` and `npm run build`. If you changed the browser UI, open `dist/PluralDelta.html` offline. Check keyboard controls, one failing example, a passing example and the JSON export.
5. Open a pull request describing the behavior change and how you checked it. Leave generated bundles and package archives out of the commit.

Useful contributions include more real-world plural transitions, new regression fixtures and improvements to error messages. Please discuss changes to the report format before implementing them.
