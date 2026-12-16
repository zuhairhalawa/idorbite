// Regression tests for the detection rules added on 2026-11-06 in "Improve Next.js handler resolution
// and precision" (de97efe) and "Reduce false positives from real-world dogfooding" (96bbb71). Those
// commits changed what the scanner reports without adding tests. Every rule is tested next to a
// control case that differs only in the signal the rule looks for, so a test fails if the rule is
// removed and also if it starts to match everything.
import { describe, it, expect, afterAll } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { scan } from '../src/scan.js';

const tmp = mkdtempSync(join(tmpdir(), 'idorbite-rules-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

let n = 0;
/** Write files into a new project directory, scan it and return the names of the flagged handlers. */
function flagged(files: Record<string, string>): string[] {
  const root = join(tmp, `p${n++}`);
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  return scan(root).findings.map((f) => (f.handler.name === f.handler.method ? `${f.handler.method} ${f.handler.routePath}` : f.handler.name));
}

/**
 * A NestJS controller with two handlers that scope `project` to the caller (userId in the query) and
 * one more handler, `variant`, that reads a project by id without that scope.
 */
function nest(variant: { route: string; name: string; params?: string; decorators?: string; body?: string }): Record<string, string> {
  const body = variant.body ?? 'return this.prisma.project.findUnique({ where: { id } });';
  return {
    'projects.controller.ts': `
import { Controller, Get, Patch, Param, Body, Query } from '@nestjs/common';

@Controller('projects')
export class ProjectsController {
  constructor(private prisma: any) {}

  @Get('/:id')
  async getProject(@Param('id') id: string, userId: string) {
    return this.prisma.project.findFirst({ where: { id, userId } });
  }

  @Patch('/:id')
  async renameProject(@Param('id') id: string, userId: string, @Body() body: any) {
    return this.prisma.project.updateMany({ where: { id, userId }, data: body });
  }

  @Get('${variant.route}')
  ${variant.decorators ?? ''}
  async ${variant.name}(@Param('id') id: string${variant.params ? ', ' + variant.params : ''}) {
    ${body}
  }
}
`,
  };
}

describe('control: the unscoped sibling is flagged', () => {
  it('flags a handler that reads the object without the scope its siblings apply', () => {
    expect(flagged(nest({ route: '/:id/export', name: 'exportProject' }))).toEqual(['exportProject']);
  });
});

describe('NestJS: routes that are public or authenticated out of band (96bbb71)', () => {
  it.each(['/public/:id', '/cron/:id', '/internal/:id', '/_internal/:id', '/webhooks/:id', '/webhook/:id', '/health/:id', '/.well-known/:id'])(
    'does not flag a handler under %s',
    (route) => {
      expect(flagged(nest({ route, name: 'readProject' }))).toEqual([]);
    },
  );

  it('matches whole path segments only: /publication/:id is still flagged', () => {
    expect(flagged(nest({ route: '/publication/:id', name: 'readProject' }))).toEqual(['readProject']);
  });

  it('treats a handler that takes both @Query("state") and @Query("code") as an OAuth callback', () => {
    const params = "@Query('state') state: string, @Query('code') code: string";
    expect(flagged(nest({ route: '/:id/link', name: 'finishLink', params }))).toEqual([]);
  });

  it('still flags a handler that takes only @Query("code")', () => {
    const params = "@Query('code') code: string";
    expect(flagged(nest({ route: '/:id/link', name: 'finishLink', params }))).toEqual(['finishLink']);
  });
});

describe('NestJS: authorization signals (96bbb71)', () => {
  it.each(['GetUserFromRequest', 'GetOrgFromRequest'])('counts a custom @%s() actor parameter as scoping', (decorator) => {
    const src = nest({ route: '/:id/export', name: 'exportProject', params: `@${decorator}() actor: any` });
    src['projects.controller.ts'] += `\ndeclare function ${decorator}(): ParameterDecorator;\n`;
    expect(flagged(src)).toEqual([]);
  });

  it('counts @MembershipRoles(...) as an authorization decorator', () => {
    const src = nest({ route: '/:id/export', name: 'exportProject', decorators: "@MembershipRoles(['owner'])" });
    src['projects.controller.ts'] += `\ndeclare function MembershipRoles(r: string[]): MethodDecorator;\n`;
    expect(flagged(src)).toEqual([]);
  });

  it('counts a validate...Ownership() call as an authorization check', () => {
    const body = 'await validateProjectOwnership(id);\n    return this.prisma.project.findUnique({ where: { id } });';
    const src = nest({ route: '/:id/export', name: 'exportProject', body });
    src['projects.controller.ts'] += `\ndeclare function validateProjectOwnership(id: string): Promise<void>;\n`;
    expect(flagged(src)).toEqual([]);
  });

  it('does not count a validate...() call that is not about ownership, access, membership or permission', () => {
    const body = 'await validateProjectName(id);\n    return this.prisma.project.findUnique({ where: { id } });';
    const src = nest({ route: '/:id/export', name: 'exportProject', body });
    src['projects.controller.ts'] += `\ndeclare function validateProjectName(id: string): Promise<void>;\n`;
    expect(flagged(src)).toEqual(['exportProject']);
  });
});

describe('NestJS: parameter decorators that inject request metadata are not the caller', () => {
  // The actor rule matches decorator names by substring (getuser, requser, requestuser, ...). These
  // decorators inject the client's user agent or IP address, which says nothing about who owns the
  // object, so the handler must still be reported.
  it.each(['GetUserAgent', 'ReqUserAgent', 'RequestUserAgent', 'GetUserIp', 'RequestUserIp', 'UserAgent'])(
    'still flags a handler whose extra parameter is @%s()',
    (decorator) => {
      const src = nest({ route: '/:id/export', name: 'exportProject', params: `@${decorator}() meta: string` });
      src['projects.controller.ts'] += `\ndeclare function ${decorator}(): ParameterDecorator;\n`;
      expect(flagged(src)).toEqual(['exportProject']);
    },
  );

  it.each(['GetUser', 'CurrentUser', 'GetUserId', 'ReqUser'])('still counts @%s() as the caller', (decorator) => {
    const src = nest({ route: '/:id/export', name: 'exportProject', params: `@${decorator}() actor: any` });
    src['projects.controller.ts'] += `\ndeclare function ${decorator}(): ParameterDecorator;\n`;
    expect(flagged(src)).toEqual([]);
  });
});

// The README's "What it supports", "How it works" and "Limitations" sections describe these cases.
describe('NestJS: behaviour documented in the README', () => {
  it.each(["@HasPermission('project:read')", "@Roles('admin')"])('counts %s as an authorization decorator', (decorator) => {
    const name = decorator.slice(1, decorator.indexOf('('));
    const src = nest({ route: '/:id/export', name: 'exportProject', decorators: decorator });
    src['projects.controller.ts'] += `\ndeclare function ${name}(p: string): MethodDecorator;\n`;
    expect(flagged(src)).toEqual([]);
  });

  it('counts an @Impersonation() parameter as the caller', () => {
    const src = nest({ route: '/:id/export', name: 'exportProject', params: '@Impersonation() actor: any' });
    src['projects.controller.ts'] += `\ndeclare function Impersonation(): ParameterDecorator;\n`;
    expect(flagged(src)).toEqual([]);
  });

  it('does not count a getServerSession() call as an object-level check', () => {
    const body = 'await getServerSession(authOptions);\n    return this.prisma.project.findUnique({ where: { id } });';
    const src = nest({ route: '/:id/export', name: 'exportProject', body });
    src['projects.controller.ts'] += `\ndeclare const authOptions: unknown;\ndeclare function getServerSession(o: unknown): Promise<unknown>;\n`;
    expect(flagged(src)).toEqual(['exportProject']);
  });

  it('known gap: counts @UseGuards(AuthGuard(...)) as a check, so an authentication-only handler is not reported', () => {
    const src = nest({ route: '/:id/export', name: 'exportProject', decorators: "@UseGuards(AuthGuard('jwt'))" });
    src['projects.controller.ts'] += `\ndeclare function UseGuards(g: unknown): MethodDecorator;\ndeclare function AuthGuard(s: string): unknown;\n`;
    expect(flagged(src)).toEqual([]);
  });

  it('known gap: counts an unrelated @GetUserLocale() parameter as the caller', () => {
    const src = nest({ route: '/:id/export', name: 'exportProject', params: '@GetUserLocale() locale: string' });
    src['projects.controller.ts'] += `\ndeclare function GetUserLocale(): ParameterDecorator;\n`;
    expect(flagged(src)).toEqual([]);
  });
});

/**
 * A Next.js App Router route file for /api/links/[linkId] whose PATCH and DELETE scope `link` to the
 * workspace, plus a GET given as source text.
 */
function nextLinks(get: string): Record<string, string> {
  return {
    'app/api/links/[linkId]/route.ts': `
import { prisma } from '@/lib/prisma';
import { withWorkspace } from '@/lib/auth';

export const PATCH = withWorkspace(async ({ params, workspace, body }: any) =>
  prisma.link.update({ where: { id: params.linkId, workspaceId: workspace.id }, data: body }));

export const DELETE = withWorkspace(async ({ params, workspace }: any) =>
  prisma.link.delete({ where: { id: params.linkId, workspaceId: workspace.id } }));

${get}
`,
  };
}

describe('Next.js: handler resolution and ownership fetches (de97efe)', () => {
  it('control: flags an inline GET that reads the link without the workspace scope', () => {
    const get = 'export const GET = withWorkspace(async ({ params }: any) => prisma.link.findUnique({ where: { id: params.linkId } }));';
    expect(flagged(nextLinks(get))).toEqual(['GET /api/links/[linkId]']);
  });

  it('resolves `export const GET = handler` to a local const and analyses its body', () => {
    const get = `const handler = withWorkspace(async ({ params }: any) => prisma.link.findUnique({ where: { id: params.linkId } }));
export const GET = handler;`;
    expect(flagged(nextLinks(get))).toEqual(['GET /api/links/[linkId]']);
  });

  it('resolves `export const GET = handler` to a local function declaration', () => {
    const get = `async function handler({ params }: any) {
  return prisma.link.findUnique({ where: { id: params.linkId } });
}
export const GET = handler;`;
    expect(flagged(nextLinks(get))).toEqual(['GET /api/links/[linkId]']);
  });

  it('counts getXOrThrow({ workspace, ... }) as fetching the object scoped to the tenant', () => {
    const get = `export const GET = withWorkspace(async ({ params, workspace }: any) => {
  const link = await getLinkOrThrow({ workspace, linkId: params.linkId });
  return prisma.link.findUnique({ where: { id: link.id } });
});
declare function getLinkOrThrow(x: any): Promise<any>;`;
    expect(flagged(nextLinks(get))).toEqual([]);
  });

  it('does not count the same fetch when it is not given the tenant', () => {
    const get = `export const GET = withWorkspace(async ({ params }: any) => {
  const link = await getLinkOrThrow({ linkId: params.linkId });
  return prisma.link.findUnique({ where: { id: link.id } });
});
declare function getLinkOrThrow(x: any): Promise<any>;`;
    expect(flagged(nextLinks(get))).toEqual(['GET /api/links/[linkId]']);
  });
});
