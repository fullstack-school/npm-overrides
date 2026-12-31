import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { plain, workspace } from '../src/cases.ts';
import { type Files, type Npm, Project } from '../src/project.ts';
import { startRegistry } from '../src/registry.ts';

let registry: Awaited<ReturnType<typeof startRegistry>>;
before(async () => {
  registry = await startRegistry(plain.packages);
});
after(() => registry.close());

const started = async (npm: Npm, files: Files) => {
  const p = new Project(npm, registry.url).write(files);
  assert.equal((await p.npm('install')).code, 0);
  assert.equal(p.installed('child'), '1.1.0');
  return p;
};

describe('one package, override added to an existing lockfile', { concurrency: 4 }, () => {
  test('npm 8.5.5 ignores it, and npm ci passes', async () => {
    const p = await started('8.5.5', plain.before);
    assert.equal((await p.write(plain.after).npm('install')).code, 0);
    assert.equal(p.installed('child'), '1.1.0');
    assert.equal((await p.npm('ci')).code, 0);
    p.done();
  });
  for (const npm of ['8.6.0', '10.9.11', '11.21.3', '12.2.3'] as Npm[]) {
    test(`npm ${npm} applies it with a plain install`, async () => {
      const p = await started(npm, plain.before);
      assert.equal((await p.write(plain.after).npm('install')).code, 0);
      assert.equal(p.installed('child'), '2.0.0');
      p.done();
    });
    test(`npm ${npm} ci refuses the lockfile until you install`, async () => {
      const p = await started(npm, plain.before);
      const ci = await p.write(plain.after).npm('ci');
      assert.equal(ci.code, 1);
      assert.match(ci.out, /lock file's child@1\.1\.0 does not satisfy child@2\.0\.0/);
      p.done();
    });
  }
});

describe('workspaces, the same override in the root', { concurrency: 4 }, () => {
  for (const npm of ['10.9.11', '11.21.3', '12.2.3'] as Npm[]) {
    // #region workspace-test
    test(`npm ${npm}: install and ci exit 0 and keep the old version`, async () => {
      const p = await started(npm, workspace.before);
      p.write(workspace.after); // the root now asks for child 2.0.0
      assert.equal((await p.npm('install')).code, 0);
      assert.equal(p.installed('child'), '1.1.0');
      assert.equal((await p.npm('ci')).code, 0);
      assert.equal(p.installed('child'), '1.1.0');

      assert.equal((await p.npm('update', 'child')).code, 0);
      assert.equal(p.installed('child'), '2.0.0');
      assert.equal((await p.npm('ls', '--all')).code, 0);
      p.done();
    });
    // #endregion workspace-test
  }
  const tries: [string, string[], string[], string][] = [
    ['package-lock.json deleted', ['package-lock.json'], ['install'], '1.1.0'],
    ['node_modules deleted', ['node_modules'], ['install'], '1.1.0'],
    ['both deleted', ['package-lock.json', 'node_modules'], ['install'], '2.0.0'],
    ['npm install --force', [], ['install', '--force'], '1.1.0'],
    ['npm dedupe', [], ['dedupe'], '1.1.0'],
    ['npm update with no name', [], ['update'], '2.0.0'],
  ];
  for (const npm of ['10.9.11', '11.21.3', '12.2.3'] as Npm[])
    for (const [name, removed, args, want] of tries)
      test(`npm ${npm}, ${name}: ${want}`, async () => {
        const p = await started(npm, workspace.before);
        await p
          .write(workspace.after)
          .remove(...removed)
          .npm(...args);
        assert.equal(p.installed('child'), want);
        p.done();
      });
  test('npm 12.2.3: a plain install applies it when the root depends on parent too', async () => {
    const both = (files: Files): Files => ({
      ...files,
      'package.json': { ...files['package.json'], dependencies: { parent: '1.0.0' } },
    });
    const p = await started('12.2.3', both(workspace.before));
    await p.write(both(workspace.after)).npm('install');
    assert.equal(p.installed('child'), '2.0.0');
    p.done();
  });
});
