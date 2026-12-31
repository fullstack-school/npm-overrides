// A tiny npm registry for tests: packuments and tarballs built in memory, on a random port.
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';

export type Manifest = {
  dependencies?: Record<string, string>;
  bundleDependencies?: string[];
  files?: Record<string, string>; // extra files in the tarball
};
export type Packages = Record<string, Record<string, Manifest>>;

// A gzipped tar with files under package/, which is all an npm tarball is.
function tarball(files: Record<string, string>): Buffer {
  const parts: Buffer[] = [];
  for (const [name, body] of Object.entries(files)) {
    const data = Buffer.from(body);
    const header = Buffer.alloc(512);
    header.write(`package/${name}`, 0);
    header.write('0000644\0', 100);
    header.write('0000000\0', 108);
    header.write('0000000\0', 116);
    header.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124);
    header.write('00000000000\0', 136);
    header.write('        ', 148);
    header.write('0', 156);
    header.write('ustar\0', 257);
    header.write('00', 263);
    let sum = 0;
    for (const byte of header) sum += byte;
    header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
    parts.push(header, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  parts.push(Buffer.alloc(1024));
  return gzipSync(Buffer.concat(parts));
}

export async function startRegistry(packages: Packages) {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://localhost:${(server.address() as AddressInfo).port}`;
  const answers = new Map<string, Buffer | string>();

  for (const [name, releases] of Object.entries(packages)) {
    const versions: Record<string, object> = {};
    for (const [version, { files = {}, ...rest }] of Object.entries(releases)) {
      const manifest = { name, version, ...rest };
      const tgz = tarball({ 'package.json': JSON.stringify(manifest), ...files });
      const path = `/${name}/-/${name}-${version}.tgz`; // npm's own layout
      answers.set(path, tgz);
      const integrity = `sha512-${createHash('sha512').update(tgz).digest('base64')}`;
      versions[version] = { ...manifest, dist: { tarball: url + path, integrity } };
    }
    const latest = Object.keys(releases).at(-1);
    answers.set(`/${name}`, JSON.stringify({ name, 'dist-tags': { latest }, versions }));
  }

  server.on('request', (req, res) => {
    const body = answers.get(decodeURIComponent((req.url ?? '/').split('?')[0]));
    if (typeof body === 'string') res.setHeader('content-type', 'application/json');
    res.writeHead(body ? 200 : 404).end(body ?? '{"error":"Not found"}');
  });

  return {
    url,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
