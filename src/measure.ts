// npm run measure: patch qs in fixtures/orders-api five ways and count what the lockfile changes.
// Uses registry.npmjs.org, with --before so the same versions exist on every run.
import { execFile } from 'node:child_process';
import { cpSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { type Npm, Project } from './project.ts';

const TODAY = '2026-12-31T00:00:00Z';
const fixture = join(import.meta.dirname, '../fixtures/orders-api');
const npm = (process.argv[2] ?? '12.2.3') as Npm;
const locked = JSON.parse(readFileSync(join(fixture, 'package-lock.json'), 'utf8')).packages;
const isPackage = (path: string) => path.includes('node_modules/');

const WAYS: [string, string, (p: Project) => Promise<unknown>][] = [
  ['npm install', '^6.16.1', async () => {}],
  ['npm update qs', '^6.16.1', (p) => p.npm('update', 'qs', '--before', TODAY)],
  ['npm update qs', '6.14.1', (p) => p.npm('update', 'qs', '--before', TODAY)],
  ['npm update', '^6.16.1', (p) => p.npm('update', '--before', TODAY)],
  [
    'delete both, install',
    '^6.16.1',
    (p) => p.remove('package-lock.json', 'node_modules').npm('install', '--before', TODAY),
  ],
];

const rows = await Promise.all(
  WAYS.map(async ([name, override, fix]) => {
    const p = new Project(npm);
    cpSync(fixture, p.dir, { recursive: true, filter: (f) => !f.includes('node_modules') });
    const pkg = JSON.parse(readFileSync(join(p.dir, 'package.json'), 'utf8'));
    await p.npm('install'); // the repo as it was
    p.write({ 'package.json': { ...pkg, overrides: { qs: override } } });
    await p.npm('install');
    await fix(p);
    const now = p.lock();
    const paths = Object.keys(now).filter(isPackage);
    const changed = paths.filter((k) => locked[k] && locked[k].version !== now[k].version).length;
    const added = paths.filter((k) => !locked[k]).length;
    const removed = Object.keys(locked).filter((k) => isPackage(k) && !now[k]).length;
    const qs = paths.filter((k) => k.endsWith('/qs') && !k.includes('@types'));
    const ls = await p.npm('ls', '--all');
    const tests = await promisify(execFile)('npm', ['test'], { cwd: p.dir }).then(
      ({ stdout }) => stdout.match(/pass (\d+)/)?.[1],
      () => 'failed',
    );
    p.done();
    const versions = qs.map((k) => now[k].version).join(' + ');
    return { name, override, changed, added, removed, versions, ls: ls.code, tests };
  }),
);

console.log(`npm ${npm}, ${Object.keys(locked).filter(isPackage).length} packages in the lockfile`);
for (const r of rows)
  console.log(
    `qs ${r.override}`.padEnd(12),
    r.name.padEnd(22),
    `${r.changed} changed, ${r.added} added, ${r.removed} removed`.padEnd(34),
    `qs ${r.versions}`.padEnd(20),
    `ls exit ${r.ls}, ${r.tests} tests pass`,
  );
