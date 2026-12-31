# npm-overrides

[![ci](https://github.com/fullstack-school/npm-overrides/actions/workflows/ci.yml/badge.svg)](https://github.com/fullstack-school/npm-overrides/actions/workflows/ci.yml) [![Node 24.7+](https://img.shields.io/badge/node-24.7%2B-2f6f4f)](https://nodejs.org) [![Article](https://img.shields.io/badge/article-fullstack.school-2f6f4f)](https://fullstack.school/npm-overrides/) [![Open in Codespaces](https://img.shields.io/badge/open_in-Codespaces-24292f?logo=github&logoColor=white)](https://codespaces.new/fullstack-school/npm-overrides)

Ten npm overrides that `npm install` ignores with exit 0, one test per case on npm 10, 11 and 12, plus a check that fails CI on every one of them.

<!-- run -->
```console
$ npm run demo --silent
npm 12.2.3, root package.json: "overrides": { "child": "2.0.0" }
npm install        exit 0  child 1.1.0
npm ci             exit 0  child 1.1.0
npm ls --all       exit 1  child 1.1.0
npm update child   exit 0  child 2.0.0
npm ls --all       exit 0  child 2.0.0
check-overrides: 1 applied, 0 not
```

## What it shows

From the article [npm overrides not working: try npm update, keep the lockfile](https://fullstack.school/npm-overrides/):

- In a workspaces repo with a lockfile, `npm install` and `npm ci` exit 0 and skip a correct root override on npm 10.9.11, 11.21.3 and 12.2.3. `npm update <package>` applies it.
- On npm 12.2.3, `npm ls --all` reports 3 of the 10 ignored overrides and `npm ci` stops on 2. `src/check-overrides.ts` reports all 10.
- Patching `qs` in an agent-built API changed 1 package version with `npm update qs`, and 41 with `package-lock.json` and `node_modules` deleted (150 packages, 31 Dec 2026).

## Run it

```bash
git clone https://github.com/fullstack-school/npm-overrides.git && cd npm-overrides
npm install
npm test
```

`npm test` runs five npm versions from `node_modules` against a local registry: no network, about 20 seconds. `npm run cases` prints the exit codes per case. `npm run measure` patches the API in `fixtures/orders-api` and needs registry.npmjs.org.

## Use it in your project

Copy `src/check-overrides.ts`, add `semver` to your dev dependencies, and run it after `npm ci`:

<!-- include: .github/workflows/overrides.yml#workflow -->
```yaml
overrides:
  runs-on: ubuntu-24.04
  steps:
    - uses: actions/checkout@v7
      with:
        persist-credentials: false
    - uses: actions/setup-node@v7
      with:
        node-version-file: .nvmrc
    - run: npm ci
    - name: npm ci in the API
      run: npm ci
      working-directory: fixtures/orders-api
    - name: Every override is in the lockfile
      run: node src/check-overrides.ts fixtures/orders-api
```

## How it works

| File | What it does |
|---|---|
| `src/cases.ts` | The ten overrides npm ignores, each with the packages and `package.json` files that show it |
| `src/run-case.ts` | Installs a case, then runs `npm ls`, the check and `npm ci` on it |
| `src/check-overrides.ts` | Walks `package-lock.json` from the root and compares every dependency an override names with its version |
| `src/registry.ts`, `src/project.ts` | An in-memory npm registry, and a fresh folder with its own `HOME` and cache for each run |
| `src/measure.ts` | Patches `qs` in the API five ways and counts what the lockfile changes |
| `fixtures/orders-api` | An Express API Claude Code wrote, with a lockfile dated 1 October 2026. It keeps a vulnerable `qs` on purpose |
| `results/2026-12-31` | The recorded runs, and what six Claude Code runs did with the same `qs` report |

The check matches overrides the way npm does, innermost scope first, and also looks behind `npm:` aliases:

<!-- include: src/check-overrides.ts#match -->
```ts
// npm's own order: the innermost scope's rules first, then outwards. The one difference:
// an npm: alias is matched on the package it points at as well as on the alias.
function match(scope: Rule, alias: string, real: string, wanted: string): Rule | undefined {
  for (let s: Rule | undefined = scope; s; s = s.parent)
    for (const rule of s.parent ? [...s.children, s] : s.children) {
      if (rule.name !== alias && rule.name !== real) continue;
      if (!semver.validRange(wanted) || semver.intersects(wanted, rule.range)) return rule;
    }
}
```

## What the tests prove

- With one package and an existing lockfile, npm 8.5.5 ignores a new override and npm 8.6.0 and later apply it with a plain `npm install`.
- In a workspaces repo, deleting only `package-lock.json` or only `node_modules`, `npm install --force` and `npm dedupe` all leave the old version. `npm update <package>`, or deleting both, applies the override. So does a plain install when the root depends on the same parent.
- On npm 11.21.3 and 12.2.3, `npm update <package>` fixes all three cases that `npm ls` reports.
- npm 11.21.3 and 12.2.3 drop an override when two scopes name the same package, on a clean install; npm 10.9.11 applies it.
- Ten ignored overrides fail the check, and eight working ones pass it: plain, a range, scoped, scoped to a version, two scopes merged into one, a `$` reference, an alias key, and a workspace after a clean install.
- Overriding a direct dependency with a different spec fails the install with `EOVERRIDE`.

## Limits

The check reads `package-lock.json` version 2 or 3. An override that points at a git URL, a file or a dist-tag is listed as not checked. Behavior is pinned to the npm versions in `package.json`; a newer release may fix a case, and the tests will say so.

MIT licence. Questions and corrections: [open an issue](https://github.com/fullstack-school/npm-overrides/issues).
