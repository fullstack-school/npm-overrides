// One override per case. `before` is installed first when the case needs an existing lockfile.

import type { Files } from './project.ts';
import type { Packages } from './registry.ts';

export type Case = {
  id: string;
  label: string;
  packages: Packages;
  before?: Files;
  after: Files;
  at: string; // where the package lands under node_modules
  asked: string; // the version the override asks for
};

const app = (fields: object): Files => ({ 'package.json': { name: 'app', ...fields } });
const monorepo = (rootFields: object, api: object): Files => ({
  'package.json': { name: 'app', workspaces: ['apps/api'], ...rootFields },
  'apps/api/package.json': { name: 'api', version: '1.0.0', ...api },
});

// #region packages
const PACKAGES: Packages = {
  parent: { '1.0.0': { dependencies: { child: '^1.0.0' } } },
  child: { '1.0.0': {}, '1.1.0': {}, '2.0.0': {} }, // 2.0.0 is the patched one
};
const parent = { dependencies: { parent: '1.0.0' } };
const patch = { overrides: { child: '2.0.0' } };
// #endregion packages

const twice = (range: string) => ({
  ...parent,
  overrides: { mid: { child: range }, parent: { other: { mid: { child: range } } } },
});

export const plain = {
  packages: PACKAGES,
  before: app(parent),
  after: app({ ...parent, ...patch }),
};

// #region workspace
export const workspace = {
  packages: PACKAGES,
  before: monorepo({}, parent), // only apps/api depends on parent
  after: monorepo(patch, parent), // the override goes in the root
};
// #endregion workspace

export const CASES: Case[] = [
  {
    id: 'workspace',
    label: 'Reached through a workspace, lockfile exists',
    ...workspace,
    at: 'child',
    asked: '2.0.0',
  },
  {
    id: 'new-workspace-dep',
    label: 'New dependency of a workspace (npm #10512)',
    packages: { b: { '1.1.0': {}, '2.0.0': {} }, child: { '1.0.0': {}, '1.1.0': {} } },
    before: monorepo({}, {}),
    after: monorepo(
      { dependencies: { b: '^1.0.0' }, overrides: { child: '1.0.0' } },
      { dependencies: { b: '2.0.0', child: '^1.0.0' } },
    ),
    at: 'child',
    asked: '1.0.0',
  },
  {
    id: 'scoped',
    label: 'Scoped rule, clean install (npm #10513)',
    packages: {
      a: { '1.0.0': { dependencies: { f: '1.0.0' } } },
      f: { '1.0.0': { dependencies: { b: '^1.0.0', c: '^1.0.0' } } },
      b: { '1.1.0': { dependencies: { c: '1.x' } }, '2.1.0': {} },
      c: { '1.1.0': { dependencies: { e: '>=2.0.0' } }, '2.1.0': {} },
      e: { '1.0.0': {}, '2.1.0': {} },
    },
    after: app({
      dependencies: { a: '1.0.0', b: '2.1.0', c: '^2.0.0' },
      overrides: { 'b@^1.0.0': { c: '$c' }, a: { e: '1.0.0' } },
    }),
    at: 'e',
    asked: '1.0.0',
  },
  {
    id: 'two-scopes',
    label: 'Two scopes on one package, clean install',
    packages: {
      parent: { '1.0.0': { dependencies: { other: '1.0.0', mid: '1.0.0' } } },
      other: { '1.0.0': { dependencies: { mid: '1.0.0' } } },
      mid: { '1.0.0': { dependencies: { child: '^1.0.0' } } },
      child: { '1.0.0': {}, '1.1.0': {} },
    },
    after: app(twice('1.0.0')),
    at: 'child',
    asked: '1.0.0',
  },
  {
    id: 'alias',
    label: 'Dependency declared through an npm: alias',
    packages: {
      ...PACKAGES,
      parent: { '1.0.0': { dependencies: { 'child-cjs': 'npm:child@^1.0.0' } } },
    },
    after: plain.after,
    at: 'child-cjs',
    asked: '2.0.0',
  },
  {
    id: 'bundled',
    label: 'Dependency bundled in its parent',
    packages: {
      ...PACKAGES,
      parent: {
        '1.0.0': {
          dependencies: { child: '^1.0.0' },
          bundleDependencies: ['child'],
          files: { 'node_modules/child/package.json': '{"name":"child","version":"1.1.0"}' },
        },
      },
    },
    after: plain.after,
    at: 'parent/node_modules/child',
    asked: '2.0.0',
  },
  {
    id: 'wrong-file',
    label: "Override in the workspace's package.json",
    packages: PACKAGES,
    after: monorepo({}, { ...parent, ...patch }),
    at: 'child',
    asked: '2.0.0',
  },
  {
    id: 'key-version',
    label: "Key's version range matches nothing",
    packages: PACKAGES,
    after: app({ ...parent, overrides: { 'parent@2': { child: '2.0.0' } } }),
    at: 'child',
    asked: '2.0.0',
  },
  {
    id: 'typo',
    label: 'Typo in the package name',
    packages: PACKAGES,
    after: app({ ...parent, overrides: { chlid: '2.0.0' } }),
    at: 'child',
    asked: '2.0.0',
  },
  {
    id: 'resolutions',
    label: "Yarn's resolutions field",
    packages: PACKAGES,
    after: app({ ...parent, resolutions: { child: '2.0.0' } }),
    at: 'child',
    asked: '2.0.0',
  },
];
