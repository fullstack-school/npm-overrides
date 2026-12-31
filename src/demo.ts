// npm run demo: a correct root override in a workspaces repo, command by command.
import { workspace } from './cases.ts';
import { checkOverrides } from './check-overrides.ts';
import { Project } from './project.ts';
import { startRegistry } from './registry.ts';

const registry = await startRegistry(workspace.packages);
const p = new Project('12.2.3', registry.url).write(workspace.before);
await p.npm('install');
p.write(workspace.after);
console.log('npm 12.2.3, root package.json: "overrides": { "child": "2.0.0" }');
for (const args of [['install'], ['ci'], ['ls', '--all'], ['update', 'child'], ['ls', '--all']]) {
  const { code } = await p.npm(...args);
  console.log(`npm ${args.join(' ')}`.padEnd(18), `exit ${code}  child ${p.installed('child')}`);
}
const { applied, problems } = checkOverrides(p.dir);
console.log(`check-overrides: ${applied} applied, ${problems.length} not`);
registry.close();
p.done();
