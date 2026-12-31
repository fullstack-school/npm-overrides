import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { CASES } from '../src/cases.ts';
import type { Npm } from '../src/project.ts';
import { runCase } from '../src/run-case.ts';

// exit codes of [npm ls --all, npm ci] after an npm install that exited 0
const EXPECTED: Record<string, [ls: number, ci: number]> = {
  workspace: [1, 0],
  'new-workspace-dep': [1, 1],
  scoped: [1, 1],
  'two-scopes': [0, 0],
  alias: [0, 0],
  bundled: [0, 0],
  'wrong-file': [0, 0],
  'key-version': [0, 0],
  typo: [0, 0],
  resolutions: [0, 0],
};

for (const npm of ['11.21.3', '12.2.3', '10.9.11'] as Npm[])
  describe(`npm ${npm}`, { concurrency: 4 }, () => {
    for (const c of CASES)
      test(c.label, async () => {
        const r = await runCase(npm, c);
        assert.equal(r.install, 0);
        if (npm === '10.9.11' && c.id === 'two-scopes') {
          assert.equal(r.installed, c.asked); // npm 10 applies this one
          assert.deepEqual([r.ls, r.ci, r.check], [0, 0, 0]);
          return;
        }
        assert.notEqual(r.installed, c.asked);
        // npm 10 also calls the new workspace dependency fine
        const quiet = npm === '10.9.11' && c.id === 'new-workspace-dep';
        assert.deepEqual([r.ls, r.ci], quiet ? [0, 0] : EXPECTED[c.id]);
        assert.equal(r.check, 1, 'the check reports it');
      });
  });
