#!/usr/bin/env node
// Verifies the artifact users would receive from npm: packs the project, checks the tarball
// contents, installs it into a throwaway project outside the repository, and runs the installed
// `idorbite` executable (the .cmd shim on Windows, the symlink elsewhere) against a small project.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(fileURLToPath(new URL('..', import.meta.url)));
const isWin = process.platform === 'win32';
const tmp = mkdtempSync(join(tmpdir(), 'idorbite-verify-'));
const proj = join(tmp, 'proj');
let failures = 0;

// Quote one argument for the shell that spawnSync uses: /bin/sh on POSIX, cmd.exe on Windows.
const q = (value) => {
  const s = String(value);
  if (isWin) {
    // cmd.exe has no escape for a double quote inside a quoted argument, and Windows paths cannot
    // contain one. Backslashes are path separators there and must stay as they are.
    if (s.includes('"')) throw new Error('cannot quote an argument containing a double quote for cmd.exe: ' + s);
    return '"' + s + '"';
  }
  // Inside double quotes, sh gives \ " $ and ` a special meaning; escape all four.
  return '"' + s.replace(/[\\"$`]/g, '\\$&') + '"';
};

function sh(cmd, cwd) {
  const r = spawnSync(cmd, { shell: true, cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

function check(name, ok, detail) {
  if (!ok) failures++;
  console.log((ok ? 'PASS' : 'FAIL') + ' | ' + name + (detail ? ' | ' + detail : ''));
}

try {
  // 1. Pack (this runs the build through `prepack`) and inspect the tarball.
  const pack = sh('npm pack --json --pack-destination ' + q(tmp), repo);
  if (pack.status !== 0) throw new Error('npm pack failed: ' + pack.stderr);
  const info = JSON.parse(pack.stdout)[0];
  const paths = info.files.map((f) => f.path);
  console.log('Tarball: ' + info.filename + ' (' + paths.length + ' files, ' + info.size + ' bytes)');
  const allowed = (p) => ['package.json', 'README.md', 'LICENSE', 'CHANGELOG.md'].includes(p) || p.startsWith('dist/');
  check('tarball contains only dist/, README, LICENSE, CHANGELOG, package.json', paths.every(allowed), paths.filter((p) => !allowed(p)).join(', '));
  check('tarball has no source maps', !paths.some((p) => p.endsWith('.map')));
  check('tarball has no tests, fixtures, sources or scripts', !paths.some((p) => /^(test|src|scripts|docs|\.github)\//.test(p) || p.endsWith('.log')));
  check('tarball has the CLI entry, the library entry and its types', ['dist/cli.js', 'dist/index.js', 'dist/index.d.ts'].every((p) => paths.includes(p)));

  // 2. Install into a fresh project outside the repository.
  mkdirSync(proj);
  writeFileSync(join(proj, 'package.json'), JSON.stringify({ name: 'verify', version: '1.0.0', private: true }));
  const inst = sh('npm install ' + q(join(tmp, info.filename)) + ' --no-audit --no-fund', proj);
  check('npm install of the tarball succeeds', inst.status === 0, inst.status === 0 ? '' : inst.stderr);
  if (inst.status !== 0) throw new Error('install failed');

  // 3. Run the installed executable against copies of the repository's fixtures.
  const bin = join(proj, 'node_modules', '.bin', isWin ? 'idorbite.cmd' : 'idorbite');
  const gap = join(tmp, 'gap');
  const clean = join(tmp, 'clean');
  cpSync(join(repo, 'test', 'fixtures', 'next'), gap, { recursive: true });
  mkdirSync(clean);
  cpSync(join(repo, 'test', 'fixtures', 'nest', 'safe.controller.ts'), join(clean, 'safe.controller.ts'));

  const run = (args) => sh(q(bin) + ' ' + args.map(q).join(' '), proj);
  let r = run(['--help']);
  check('--help exits 0 and shows usage', r.status === 0 && r.stdout.includes('Usage: idorbite'), 'exit=' + r.status);
  r = run([gap]);
  check('a project with a gap is reported as HIGH and exits 1', r.status === 1 && r.stdout.includes('[HIGH]') && r.stdout.includes('documents'), 'exit=' + r.status);
  r = run([gap, '--fail-on', 'none']);
  check('--fail-on none exits 0 for the same project', r.status === 0 && r.stdout.includes('[HIGH]'), 'exit=' + r.status);
  r = run([gap, '--json']);
  let doc;
  try {
    doc = JSON.parse(r.stdout);
  } catch {
    doc = null;
  }
  check(
    '--json emits a JSON array with the documented fields',
    r.status === 1 &&
      Array.isArray(doc) &&
      doc.length === 1 &&
      doc[0].confidence === 'high' &&
      doc[0].method === 'GET' &&
      doc[0].resource === 'dataroomdocument' &&
      typeof doc[0].file === 'string' &&
      typeof doc[0].line === 'number' &&
      Array.isArray(doc[0].guardedSiblings),
    'exit=' + r.status,
  );
  r = run([clean]);
  check('a project where every sibling guards has no findings and exits 0', r.status === 0 && r.stdout.includes('no sibling-authorization gaps found'), 'exit=' + r.status);
} catch (e) {
  failures++;
  console.log('FAIL | ' + (e instanceof Error ? e.message : String(e)));
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

console.log(failures === 0 ? 'PACKAGE VERIFICATION PASSED' : 'PACKAGE VERIFICATION FAILED (' + failures + ')');
process.exitCode = failures === 0 ? 0 : 1;
