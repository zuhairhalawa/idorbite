import pc from 'picocolors';
import { relative } from 'node:path';
import type { Finding, Confidence } from './types.js';

const COLOR: Record<Confidence, (s: string) => string> = {
  high: (s) => pc.bold(pc.red(s)),
  medium: (s) => pc.yellow(s),
  low: (s) => pc.dim(s),
};

const toEscape = (c: string) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0');

// Characters a terminal acts on instead of printing: C0 and C1 controls (ESC starts escape sequences,
// and U+009B is a one-character CSI on terminals that honour C1 controls), the Unicode line and
// paragraph separators, and the bidirectional marks, embeddings, overrides and isolates.
const UNSAFE_FOR_TERMINAL = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g;

// The same set minus C0 controls, which JSON.stringify already writes as escapes.
const UNSAFE_IN_JSON = /[\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g;

/**
 * The scanned project is untrusted input, and handler names, file paths, routes and guard text are
 * copied from it into the report. Replace control characters (including ESC, which starts terminal
 * escape sequences) and Unicode bidirectional controls with a visible \uXXXX form, so a scanned
 * file cannot clear the screen, set the window title or reorder the text of a finding.
 */
export function sanitizeForTerminal(s: string): string {
  return s.replace(UNSAFE_FOR_TERMINAL, toEscape);
}

export function reportPretty(findings: Finding[], root: string): string {
  if (findings.length === 0) {
    return pc.green('✓ idorbite: no sibling-authorization gaps found.');
  }
  const lines: string[] = [];
  lines.push(pc.bold(`idorbite — ${findings.length} possible authorization gap(s)\n`));
  for (const f of findings) {
    const loc = sanitizeForTerminal(`${relative(root, f.handler.file)}:${f.handler.line}`);
    const tag = COLOR[f.confidence](`[${f.confidence.toUpperCase()}]`);
    lines.push(`${tag} ${pc.cyan(loc)}  ${pc.dim(sanitizeForTerminal(f.handler.method))} ${sanitizeForTerminal(f.handler.name)}`);
    lines.push(`  ${sanitizeForTerminal(f.message)}`);
    const sibs = f.guardedSiblings
      .map((g) => `${g.name} (${g.guards.map((x) => x.detail).join(', ')})`)
      .slice(0, 3)
      .join('; ');
    lines.push(pc.dim(`  guarded siblings: ${sanitizeForTerminal(sibs)}`));
    lines.push('');
  }
  const high = findings.filter((f) => f.confidence === 'high').length;
  // No suppression comment is implemented, so the footer must not suggest one.
  lines.push(pc.dim(`Not proof of a vulnerability — review each.`));
  if (high) lines.push(COLOR.high(`${high} high-confidence — look at these first.`));
  return lines.join('\n');
}

/**
 * JSON output is often printed to a terminal too. JSON.stringify escapes C0 controls but writes C1
 * controls, line separators and bidirectional controls as raw characters. They can only occur inside
 * JSON strings, so writing them as \uXXXX escapes keeps the document valid and parses to the same data.
 */
export function reportJson(findings: Finding[], root: string): string {
  return JSON.stringify(
    findings.map((f) => ({
      confidence: f.confidence,
      score: Number(f.score.toFixed(2)),
      file: relative(root, f.handler.file),
      line: f.handler.line,
      method: f.handler.method,
      handler: f.handler.name,
      route: f.handler.routePath,
      resource: f.resourceKey,
      message: f.message,
      guardedSiblings: f.guardedSiblings.map((g) => ({
        name: g.name,
        guards: g.guards.map((x) => x.detail),
      })),
    })),
    null,
    2,
  ).replace(UNSAFE_IN_JSON, toEscape);
}
