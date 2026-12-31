import type { Case } from './cases.ts';
import { checkOverrides } from './check-overrides.ts';
import { type Npm, Project } from './project.ts';
import { startRegistry } from './registry.ts';

export type Outcome = {
  installed?: string;
  install: number;
  ls: number;
  ci: number;
  check: number;
  problems: string[];
};

// #region run
// Add the override, install, then ask npm ls, npm ci and the check whether it took.
export async function runCase(npm: Npm, c: Case): Promise<Outcome> {
  const registry = await startRegistry(c.packages);
  const p = new Project(npm, registry.url);
  if (c.before) await p.write(c.before).npm('install');
  const install = await p.write(c.after).npm('install');
  const installed = p.installed(c.at);
  const ls = await p.npm('ls', '--all');
  const { problems } = checkOverrides(p.dir);
  const ci = await p.npm('ci');
  registry.close();
  p.done();
  const check = problems.length ? 1 : 0;
  return { installed, install: install.code, ls: ls.code, ci: ci.code, check, problems };
}
// #endregion run
