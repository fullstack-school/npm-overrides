import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { CASES } from '../src/cases.ts';
import { checkOverrides } from '../src/check-overrides.ts';
import { type Npm, Project } from '../src/project.ts';
import { startRegistry } from '../src/registry.ts';

// every installed copy of a package, wherever npm put it
const copies = (p: Project, name: string) =>
  Object.entries(p.lock())
    .filter(([path]) => path.endsWith(`node_modules/${name}`))
    .map(([, entry]) => entry.version);

describe('npm update <package> fixes the three cases npm ls reports', { concurrency: 4 }, () => {
  for (const npm of ['11.21.3', '12.2.3'] as Npm[])
    for (const c of CASES.filter((c) =>
      ['workspace', 'new-workspace-dep', 'scoped'].includes(c.id),
    ))
      test(`npm ${npm}, ${c.label}`, async () => {
        const registry = await startRegistry(c.packages);
        const p = new Project(npm, registry.url);
        if (c.before) await p.write(c.before).npm('install');
        await p.write(c.after).npm('install');
        assert.equal((await p.npm('update', c.at)).code, 0);
        assert.deepEqual(copies(p, c.at), [c.asked]);
        assert.equal((await p.npm('ls', '--all')).code, 0);
        assert.deepEqual(checkOverrides(p.dir).problems, []);
        assert.equal((await p.npm('ci')).code, 0);
        registry.close();
        p.done();
      });
});
