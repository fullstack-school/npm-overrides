// npm run cases [npm version...]: every case, with each command's exit code.
import { CASES } from './cases.ts';
import { NPMS, type Npm } from './project.ts';
import { runCase } from './run-case.ts';

const npms = (process.argv.length > 2 ? process.argv.slice(2) : ['12.2.3']) as Npm[];
for (const npm of npms) {
  if (!NPMS[npm]) throw new Error(`npm ${npm} isn't installed here`);
  const rows = await Promise.all(CASES.map(async (c) => ({ c, r: await runCase(npm, c) })));
  console.log(`npm ${npm}`.padEnd(52), 'installed  install  ls  ci  check');
  for (const { c, r } of rows)
    console.log(
      c.label.padEnd(52),
      `${r.installed}`.padEnd(10),
      `${r.install}`.padEnd(8),
      `${r.ls}`.padEnd(3),
      `${r.ci}`.padEnd(3),
      r.check,
    );
}
