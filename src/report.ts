import pc from 'picocolors';
import { relative } from 'node:path';
import type { Finding, Confidence } from './types.js';

const COLOR: Record<Confidence, (s: string) => string> = {
  high: (s) => pc.bold(pc.red(s)),
  medium: (s) => pc.yellow(s),
  low: (s) => pc.dim(s),
};

/**
 * The scanned project is untrusted input, and handler names, file paths, routes and guard text are
 * copied from it into the report. Replace control characters (including ESC, which starts terminal
 * escape sequences) and Unicode bidirectional overrides with a visible \uXXXX form, so a scanned
 * file cannot clear the screen, set the window title or reorder the text of a finding.
 */
export function sanitizeForTerminal(s: string): string {
  return s.replace(
    /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,
    (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
  );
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
  lines.push(pc.dim(`Not proof of a vulnerability — review each. Suppress with // idorbite-ignore.`));
  if (high) lines.push(COLOR.high(`${high} high-confidence — look at these first.`));
  return lines.join('\n');
}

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
  );
}
