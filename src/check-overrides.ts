// Fails when package-lock.json doesn't do what the root package.json's overrides say.
//   node src/check-overrides.ts [folder]
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import semver from 'semver';

type Deps = Record<string, string>;
type Entry = {
  name?: string;
  version?: string;
  resolved?: string;
  link?: boolean;
  inBundle?: boolean;
  dependencies?: Deps;
  devDependencies?: Deps;
  optionalDependencies?: Deps;
  peerDependencies?: Deps;
};
type Overrides = { [key: string]: string | Overrides };
type Rule = {
  key: string;
  name: string;
  range: string;
  value?: string;
  parent?: Rule;
  children: Rule[];
  hits: number;
};

const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const label = (r: Rule): string => (r.parent?.key ? `${label(r.parent)} > ${r.key}` : r.key);

function parseRules(key: string, value: string | Overrides, parent?: Rule): Rule {
  const [, name, range] = key.match(/^(@?[^@]*)@?(.*)$/) ?? [];
  const own = typeof value === 'string' ? value : value['.'];
  const rule: Rule = { key, name, range: range || '*', parent, children: [], hits: 0 };
  if (typeof own === 'string') rule.value = own || '*';
  if (typeof value === 'object')
    for (const [k, v] of Object.entries(value))
      if (k !== '.') rule.children.push(parseRules(k, v, rule));
  return rule;
}

// #region match
// npm's own order: the innermost scope's rules first, then outwards. The one difference:
// an npm: alias is matched on the package it points at as well as on the alias.
function match(scope: Rule, alias: string, real: string, wanted: string): Rule | undefined {
  for (let s: Rule | undefined = scope; s; s = s.parent)
    for (const rule of s.parent ? [...s.children, s] : s.children) {
      if (rule.name !== alias && rule.name !== real) continue;
      if (!semver.validRange(wanted) || semver.intersects(wanted, rule.range)) return rule;
    }
}
// #endregion match

export type Checked = { problems: string[]; applied: number; unchecked: string[] };

export function checkOverrides(dir = '.'): Checked {
  const pkg = read(join(dir, 'package.json'));
  const lock: Record<string, Entry> = read(join(dir, 'package-lock.json')).packages;
  if (!lock) throw new Error('package-lock.json has no "packages": write it with npm 7 or later');
  const problems = new Set<string>();
  const unchecked = new Set<string>();
  const good = new Set<string>();
  const root = parseRules('', pkg.overrides ?? {});

  const locate = (from: string, name: string) => {
    for (let at = from; ; at = at.includes('/') ? at.slice(0, at.lastIndexOf('/')) : '') {
      const path = `${at && `${at}/`}node_modules/${name}`;
      if (lock[path]) return path;
      if (!at) return undefined;
    }
  };

  const verify = (rule: Rule, path: string, alias: string, real: string, from: string) => {
    let value = rule.value;
    if (!value) return;
    if (value.startsWith('$')) {
      const { devDependencies, optionalDependencies, dependencies } = pkg;
      const ref = { ...devDependencies, ...optionalDependencies, ...dependencies };
      value = ref[value.slice(1)] as string;
    }
    const swap = value?.match(/^npm:(@?[^@]+)@?(.*)$/);
    const range = swap ? swap[2] || '*' : value;
    if (!semver.validRange(range)) {
      unchecked.add(`${label(rule)}: ${rule.value} isn't a version range`);
      return;
    }
    const { version = '', inBundle } = lock[path];
    if ((!swap || swap[1] === real) && semver.satisfies(version, range)) {
      good.add(path);
      return;
    }
    let why = '';
    if (inBundle) why = ` (bundled inside ${from}, npm can't replace it)`;
    else if (alias !== real && rule.name === real)
      why = ` (an alias: use "${alias}": "npm:${real}@${range}")`;
    problems.add(`${label(rule)}: asked for ${value}, ${path} is ${version}${why}`);
  };

  // #region walk
  // Follow every dependency from the root, carrying the override scope down with it.
  const seen = new Map<string, Set<Rule>>();
  const visit = (at: string, scope: Rule) => {
    const scopes = seen.get(at) ?? new Set();
    if (scopes.has(scope)) return;
    seen.set(at, scopes.add(scope));
    const e = lock[at];
    const wanted: Deps = { ...e.peerDependencies, ...e.optionalDependencies, ...e.dependencies };
    if (!at.includes('node_modules/')) Object.assign(wanted, e.devDependencies);
    if (!at) for (const [p, l] of Object.entries(lock)) if (l.link) wanted[p.slice(13)] ??= '*';
    for (const [alias, spec] of Object.entries(wanted)) {
      const path = locate(at, alias);
      if (!path) continue; // an optional or peer dependency that isn't installed
      const real = lock[path].name ?? alias;
      const rule = match(scope, alias, real, spec.replace(/^npm:@?[^@]+@?/, ''));
      if (rule) {
        rule.hits++;
        verify(rule, path, alias, real, at);
      }
      visit(lock[path].link ? (lock[path].resolved as string) : path, rule ?? scope);
    }
  };
  visit('', root);
  // #endregion walk

  const unused = (rule: Rule) => {
    if (rule.key && !rule.hits) problems.add(`${label(rule)}: matches nothing in the lockfile`);
    else for (const child of rule.children) unused(child);
  };
  unused(root);
  for (const { link, resolved } of Object.values(lock)) {
    const file = join(dir, resolved ?? '', 'package.json');
    if (link && existsSync(file) && read(file).overrides)
      problems.add(`${resolved}/package.json: npm only reads overrides in the root package.json`);
  }
  if (pkg.resolutions) problems.add('resolutions: npm ignores it, use overrides');
  if (pkg.pnpm?.overrides) problems.add('pnpm.overrides: npm ignores it, use overrides');
  return { problems: [...problems], applied: good.size, unchecked: [...unchecked] };
}

if (import.meta.main) {
  const { problems, applied, unchecked } = checkOverrides(process.argv[2]);
  for (const p of problems)
    console.log(process.env.GITHUB_ACTIONS ? `::error file=package.json::${p}` : `✖ ${p}`);
  for (const u of unchecked) console.log(`? ${u}, not checked`);
  console.log(`overrides: ${applied} applied, ${problems.length} not`);
  process.exitCode = problems.length ? 1 : 0;
}
