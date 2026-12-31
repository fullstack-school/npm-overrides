import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { CASES, plain, workspace } from '../src/cases.ts';
import { checkOverrides } from '../src/check-overrides.ts';
import { type Files, Project } from '../src/project.ts';
import { type Packages, startRegistry } from '../src/registry.ts';

const app = (fields: object): Files => ({ 'package.json': { name: 'app', ...fields } });
const parent = { parent: '1.0.0' };
const alias = CASES.find((c) => c.id === 'alias')?.packages as Packages;

async function check(files: Files, packages = plain.packages) {
  const registry = await startRegistry(packages);
  const p = new Project('12.2.3', registry.url).write(files);
  const install = await p.npm('install');
  registry.close();
  const result = install.code ? undefined : checkOverrides(p.dir);
  p.done();
  return { install, result };
}

describe('overrides that work pass the check', { concurrency: 4 }, () => {
  const good: [string, Files, Packages?][] = [
    ['plain', plain.after],
    ['a workspace, clean install', workspace.after],
    ['a range', app({ dependencies: parent, overrides: { child: '^2.0.0' } })],
    ['under a parent', app({ dependencies: parent, overrides: { parent: { child: '2.0.0' } } })],
    [
      'under parent@1.0.0',
      app({ dependencies: parent, overrides: { 'parent@1.0.0': { child: '2.0.0' } } }),
    ],
    [
      'two scopes merged into one rule',
      app({ dependencies: parent, overrides: { mid: { child: '1.0.0' } } }),
      CASES.find((c) => c.id === 'two-scopes')?.packages,
    ],
    [
      'a $reference to a direct dependency',
      app({ dependencies: { ...parent, child: '2.0.0' }, overrides: { child: '$child' } }),
    ],
    [
      'an alias, keyed by its own name',
      app({ dependencies: parent, overrides: { 'child-cjs': 'npm:child@2.0.0' } }),
      alias,
    ],
  ];
  for (const [name, files, packages] of good)
    test(name, async () => {
      const { result } = await check(files, packages);
      assert.deepEqual(result?.problems, []);
      assert.equal(result?.applied, 1);
    });
});

test('an alias gets the key to use instead', async () => {
  const { result } = await check(plain.after, alias);
  assert.deepEqual(result?.problems, [
    'child: asked for 2.0.0, node_modules/child-cjs is 1.1.0 (an alias: use "child-cjs": "npm:child@2.0.0")',
  ]);
});

test('a direct dependency with another spec fails the install with EOVERRIDE', async () => {
  const { install } = await check(
    app({ dependencies: { child: '^1.0.0' }, overrides: { child: '2.0.0' } }),
  );
  assert.equal(install.code, 1);
  assert.match(install.out, /EOVERRIDE/);
});
