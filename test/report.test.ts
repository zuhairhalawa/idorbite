import { describe, it, expect, afterAll } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scan } from '../src/scan.js';
import { reportPretty, reportJson, sanitizeForTerminal } from '../src/report.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, 'fixtures');
const tmp = mkdtempSync(join(tmpdir(), 'idorbite-report-'));

afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const ESC = '\u001b';
const BEL = '\u0007';
// Picocolors only ever emits SGR sequences (ESC [ digits m). Anything else after ESC came from the input.
const stripColors = (s: string) => s.replace(/\u001b\[\d+m/g, '');

describe('sanitizeForTerminal', () => {
  it('leaves ordinary text, including non-ASCII letters, untouched', () => {
    const text = "GET /api/teams/[teamId]/datarooms/[id] @Permissions('datarooms|create') — naïve 文档";
    expect(sanitizeForTerminal(text)).toBe(text);
  });

  it('replaces control characters and bidirectional overrides with a visible form', () => {
    expect(sanitizeForTerminal(`a${ESC}[2Jb`)).toBe('a\\u001b[2Jb');
    expect(sanitizeForTerminal(`a${BEL}b`)).toBe('a\\u0007b');
    expect(sanitizeForTerminal('a\r\nb')).toBe('a\\u000d\\u000ab');
    expect(sanitizeForTerminal('a\u009bb')).toBe('a\\u009bb');
    expect(sanitizeForTerminal('a\u202eb')).toBe('a\\u202eb');
    expect(sanitizeForTerminal('a\u2066b')).toBe('a\\u2066b');
    expect(sanitizeForTerminal('a\u061cb')).toBe('a\\u061cb');
    expect(sanitizeForTerminal('a\u2028b\u2029c')).toBe('a\\u2028b\\u2029c');
  });

  it('keeps unsafe characters out of this test file itself', () => {
    // They are written as escapes, so the source shows exactly what is tested.
    const source = readFileSync(fileURLToPath(import.meta.url), 'utf8');
    expect(source).not.toMatch(/[\u0080-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/);
  });
});

describe('report output for a scanned project', () => {
  it('prints the documented finding for the bundled Next.js fixture', () => {
    const root = join(fixtures, 'next');
    const { findings } = scan(root);
    const text = stripColors(reportPretty(findings, root));
    expect(text).toContain('idorbite — 1 possible authorization gap(s)');
    expect(text).toContain('[HIGH]');
    expect(text).toContain('GET /api/teams/[teamId]/datarooms/[id]/documents has no object-level authorization check');
    expect(text).toContain('guarded siblings: POST (teamId); GET (teamId)');
    // There is no suppression comment, so the report must not point to one.
    expect(text).not.toContain('idorbite-ignore');

    const json = JSON.parse(reportJson(findings, root));
    expect(json).toHaveLength(1);
    expect(json[0]).toMatchObject({ confidence: 'high', method: 'GET', line: 5, resource: 'dataroomdocument' });
    expect(json[0].file.replace(/\\/g, '/')).toBe('app/api/teams/[teamId]/datarooms/[id]/documents/route.ts');
  });

  it('prints exactly the sample output shown in the README', () => {
    const readme = readFileSync(join(here, '..', 'README.md'), 'utf8').replace(/\r\n/g, '\n');
    const sample = readme.match(/node dist\/cli\.js test\/fixtures\/next\n```\n\n```\n([\s\S]*?)\n```/)?.[1];
    expect(sample).toBeDefined();
    const root = join(fixtures, 'next');
    // The location is printed with the platform's path separator.
    const text = stripColors(reportPretty(scan(root).findings, root)).replace(/\\/g, '/');
    expect(text).toBe(sample);
  });

  it('says so when there is nothing to report', () => {
    const root = join(tmp, 'clean');
    mkdirSync(root);
    writeFileSync(join(root, 'safe.controller.ts'), readFileSync(join(fixtures, 'nest', 'safe.controller.ts')));
    const { findings } = scan(root);
    expect(findings).toHaveLength(0);
    expect(stripColors(reportPretty(findings, root))).toContain('no sibling-authorization gaps found');
    expect(reportJson(findings, root)).toBe('[]');
  });

  it('never passes escape sequences from scanned code through to the terminal', () => {
    const root = join(tmp, 'hostile');
    mkdirSync(root);
    const source = readFileSync(join(fixtures, 'nest', 'dataroom.controller.ts'), 'utf8');
    const marker = "@Permissions('datarooms|create')";
    expect(source).toContain(marker);
    // A guard decorator whose text clears the screen and sets the window title when printed raw.
    const hostile = source.replace(marker, `@Permissions('datarooms${ESC}[2J${ESC}]0;owned${BEL}|create')`);
    writeFileSync(join(root, 'dataroom.controller.ts'), hostile);

    const { findings } = scan(root);
    expect(findings.map((f) => f.handler.name)).toContain('getDocuments');

    const text = stripColors(reportPretty(findings, root));
    expect(text).not.toContain(ESC);
    expect(text).not.toContain(BEL);
    expect(text).toContain("@Permissions('datarooms\\u001b[2J\\u001b]0;owned\\u0007|create')");

    // JSON.stringify already writes C0 controls such as ESC and BEL as escapes.
    const raw = reportJson(findings, root);
    expect(raw).not.toContain(ESC);
    expect(raw).not.toContain(BEL);
    const guards = JSON.parse(raw)[0].guardedSiblings.flatMap((g: { guards: string[] }) => g.guards);
    expect(guards).toContain(`@Permissions('datarooms${ESC}[2J${ESC}]0;owned${BEL}|create')`);
  });

  it('writes C1 controls, line separators and bidirectional controls as escapes in JSON too', () => {
    const root = join(tmp, 'hostile-json');
    mkdirSync(root);
    const source = readFileSync(join(fixtures, 'nest', 'dataroom.controller.ts'), 'utf8');
    const marker = "@Permissions('datarooms|create')";
    // U+009B is a one-character CSI on terminals that honour C1 controls; U+202E reverses the text after it.
    const evil = '\u009b2J\u202eetaerc\u2028\u2066x\u2069';
    writeFileSync(join(root, 'dataroom.controller.ts'), source.replace(marker, `@Permissions('datarooms${evil}|create')`));

    const { findings } = scan(root);
    expect(findings.length).toBeGreaterThan(0);

    const text = stripColors(reportPretty(findings, root));
    const raw = reportJson(findings, root);
    for (const c of ['\u009b', '\u202e', '\u2028', '\u2066', '\u2069']) {
      expect(text).not.toContain(c);
      expect(raw).not.toContain(c);
    }
    expect(raw).toContain('datarooms\\u009b2J\\u202eetaerc\\u2028\\u2066x\\u2069|create');

    // Still valid JSON, and it parses back to exactly the text that was scanned.
    const guards = JSON.parse(raw)[0].guardedSiblings.flatMap((g: { guards: string[] }) => g.guards);
    expect(guards).toContain(`@Permissions('datarooms${evil}|create')`);
  });
});
