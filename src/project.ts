// Runs one npm version in a fresh folder, with an empty HOME and its own cache.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

export const NPMS = {
  '8.5.5': 'npm8_5',
  '8.6.0': 'npm8_6',
  '10.9.11': 'npm10',
  '11.21.3': 'npm11',
  '12.2.3': 'npm12',
} as const;
export type Npm = keyof typeof NPMS;
export type Files = Record<string, object>;
export type Result = { code: number; out: string };

export class Project {
  root = mkdtempSync(join(tmpdir(), 'overrides-'));
  dir = join(this.root, 'app');
  npmVersion: Npm;

  constructor(npm: Npm, registry?: string) {
    this.npmVersion = npm;
    mkdirSync(join(this.root, 'home'), { recursive: true });
    mkdirSync(this.dir);
    if (registry) writeFileSync(join(this.dir, '.npmrc'), `registry=${registry}/\n`);
  }

  write(files: Files) {
    for (const [file, json] of Object.entries(files)) {
      mkdirSync(dirname(join(this.dir, file)), { recursive: true });
      writeFileSync(join(this.dir, file), `${JSON.stringify(json, null, 2)}\n`);
    }
    return this;
  }

  // async: the registry answers from this same process
  npm(...args: string[]): Promise<Result> {
    const cli = resolve(
      import.meta.dirname,
      '../node_modules',
      NPMS[this.npmVersion],
      'bin/npm-cli.js',
    );
    const child = spawn(process.execPath, [cli, ...args], {
      cwd: this.dir,
      env: {
        PATH: process.env.PATH ?? '',
        HOME: join(this.root, 'home'),
        npm_config_cache: join(this.root, 'cache'),
        npm_config_update_notifier: 'false',
        npm_config_audit: 'false',
        npm_config_fund: 'false',
      },
    });
    let out = '';
    child.stdout.on('data', (d) => {
      out += d;
    });
    child.stderr.on('data', (d) => {
      out += d;
    });
    return new Promise((done) => child.on('close', (code) => done({ code: code ?? 1, out })));
  }

  // the version on disk, not the one the lockfile names
  installed(path: string): string | undefined {
    const file = join(this.dir, 'node_modules', path, 'package.json');
    return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).version : undefined;
  }

  lock(): Record<string, { version?: string }> {
    return JSON.parse(readFileSync(join(this.dir, 'package-lock.json'), 'utf8')).packages;
  }

  remove(...paths: string[]) {
    for (const p of paths) rmSync(join(this.dir, p), { recursive: true, force: true });
    return this;
  }

  done() {
    rmSync(this.root, { recursive: true, force: true });
  }
}
