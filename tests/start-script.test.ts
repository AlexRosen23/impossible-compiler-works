// scripts/start.sh must not serve an old UI. It built web/dist only when it was missing, so after an update the app
// kept showing the page built weeks earlier, and /compiler/ (added later) answered 404. Stub `npx` and `node` stand in
// for the build and the servers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const REPO = path.resolve(import.meta.dirname, '..');
const DAY = 86_400;

/** A copy of start.sh next to a UI source of the given age (days) and, unless null, a build of the given age. */
function start(source: string, sourceAge: number, distAge: number | null): string[] {
  const tmp = mkdtempSync(path.join(tmpdir(), 'witness start '));
  const put = (rel: string, age: number, body = '') => {
    const f = path.join(tmp, 'app', rel);
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(f, body);
    const t = Date.now() / 1000 - age * DAY;
    utimesSync(f, t, t);
  };
  try {
    for (const f of ['web/index.html', 'web/src/main.tsx', 'src/core/parser.ts', 'wings/compiler/core/lexer.ts', 'bridge/bridge.ts']) put(f, 90);
    put('node_modules/pkg/new.js', 0); // installed files are not UI sources
    put('wings/compiler/node_modules/pkg/new.js', 0);
    put(source, sourceAge);
    if (distAge !== null) for (const f of ['web/dist/index.html', 'web/dist/compiler/index.html']) put(f, distAge);
    mkdirSync(path.join(tmp, 'app/scripts'));
    copyFileSync(path.join(REPO, 'scripts/start.sh'), path.join(tmp, 'app/scripts/start.sh'));
    const log = path.join(tmp, 'log');
    mkdirSync(path.join(tmp, 'bin'));
    for (const name of ['npx', 'node']) {
      writeFileSync(path.join(tmp, 'bin', name), `#!/bin/sh\necho "${name} $*" >> "${log}"\n`);
      chmodSync(path.join(tmp, 'bin', name), 0o755);
    }
    const r = spawnSync('bash', [path.join(tmp, 'app/scripts/start.sh')], { env: { PATH: `${tmp}/bin:/usr/bin:/bin` }, encoding: 'utf8', timeout: 20_000 });
    assert.equal(r.status, 0, r.stderr);
    return existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter((l) => l.startsWith('npx')) : [];
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
const BUILD = ['npx vite build --config web/vite.config.ts'];

test('start builds the UI when there is no build', () => assert.deepEqual(start('web/src/main.tsx', 90, null), BUILD));

for (const source of ['web/src/main.tsx', 'src/core/parser.ts', 'wings/compiler/core/lexer.ts', 'bridge/bridge.ts'])
  test(`start rebuilds the UI when ${source} is newer than the build`, () => assert.deepEqual(start(source, 1, 30), BUILD));

test('start keeps a build that is newer than every source', () => assert.deepEqual(start('web/src/main.tsx', 30, 1), []));
