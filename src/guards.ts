import { Node, SyntaxKind } from 'ts-morph';
import type { GuardSignal } from './types.js';

/** Authorization decorators (NestJS and common libs). Matched on the decorator's name. */
const GUARD_DECORATORS =
  /^(Permissions?|RequirePermissions?|HasPermissions?|RequiresPermissions?|UseGuards|Roles?|HasRoles?|MembershipRoles?|RequireMembership|CheckPolicies|CheckAbilities|HasAbilit(y|ies)|Auth|Authorize|RequireAuth|Scopes?|RequiresScopes?|HasScopes?|RequireScopes?|Can|Ability)$/i;

/**
 * Parameter decorators that inject the current actor (user/session/account/org). A handler that
 * pulls the authenticated principal and uses it is scoping to that actor — a strong auth signal.
 * Matched as a substring so custom variants like @GetUserFromRequest / @GetOrgFromRequest count.
 */
const ACTOR_PARAM =
  /(impersonation|getuser|currentuser|authuser|autheduser|loggedinuser|requser|requestuser|user.?from.?request|getuserid|getorg|org.?from.?request|getsession|session.?from.?request|getaccount|account.?from.?request|getmember|getworkspace|workspace.?from.?request|getteam|gettenant|principal|^user$|^session$|^account$|^org$|^me$|^actor$|^viewer$)/i;

/**
 * Decorators whose names contain an actor word but inject request metadata, not the actor:
 * @GetUserAgent(), @ReqUserAgent(), @GetUserIp(). They say nothing about who owns the object.
 */
const NOT_ACTOR_PARAM = /user.?(agent|ip)/i;

/** Call-expression names that strongly imply an authorization/ownership check. */
const GUARD_CALL =
  /(verif(y|ies).*access|assert[A-Z_]|assertcan|^can[A-Z]|can[A-Z]\w*access|check.*perm|check.*access|ensure.*(owner|access|member|permission)|validate\w*(owner|access|member|permission|ownership)|authoriz|requireaccess|requireperm|hasperm|haspermission|hasaccess|canaccess|checkowner|validatepermission|guard)/i;

/** Property keys that imply a query is scoped to the current actor/tenant. */
const SCOPE_KEYS =
  /^(userId|ownerId|createdById|authorId|teamId|workspaceId|projectId|accountId|organizationId|orgId|tenantId|memberId|customerId|companyId)$/;

/** Query-builder/ORM call names near which a scope key counts as a scoped query. */
const QUERY_CALL = /^(find|findOne|findFirst|findUnique|findMany|findUniqueOrThrow|findOneOrThrow|count|aggregate|update|updateMany|delete|deleteMany|get|where|createQueryBuilder|andWhere)/i;

/** Call names that fetch/authorize a resource; when handed the tenant/actor they scope the object. */
const OWNERSHIP_FETCH = /^(get|find|fetch|load|resolve|ensure|assert|require|verify|authoriz|check|can|has)[A-Z]/;

/** Identifier/property names that denote the authenticated tenant or actor. */
const TENANT_TOKEN =
  /^(workspace|user|session|account|team|org|organization|member|actor|viewer|currentUser|authUser|principal|me|ctx)$/i;

/** Detect guard signals inside a handler function node, given its decorator names/text. */
export function detectGuards(
  body: Node | undefined,
  decoratorTexts: string[],
  paramDecoratorNames: string[] = [],
): GuardSignal[] {
  const out: GuardSignal[] = [];
  const seen = new Set<string>();
  const add = (s: GuardSignal) => {
    const k = s.kind + ':' + s.detail;
    if (!seen.has(k)) {
      seen.add(k);
      out.push(s);
    }
  };

  for (const d of decoratorTexts) {
    const name = d.replace(/^@/, '').match(/^[A-Za-z_]\w*/)?.[0] ?? '';
    if (GUARD_DECORATORS.test(name)) add({ kind: 'decorator', detail: d.length > 60 ? d.slice(0, 57) + '...' : d });
  }

  for (const p of paramDecoratorNames) {
    if (ACTOR_PARAM.test(p) && !NOT_ACTOR_PARAM.test(p)) add({ kind: 'scoped-query', detail: `@${p} (actor-scoped)` });
  }

  if (!body) return out;

  body.forEachDescendant((node) => {
    if (Node.isCallExpression(node)) {
      const callName = calleeName(node);
      if (callName && GUARD_CALL.test(callName)) {
        add({ kind: 'call', detail: callName });
      } else if (callName && OWNERSHIP_FETCH.test(callName) && callArgsCarryTenant(node)) {
        // e.g. getDomainOrThrow({ workspace, domain }) — fetches AND scopes to the tenant
        add({ kind: 'call', detail: `${callName}(tenant-scoped)` });
      }
    }
    // scoped query: a property assignment whose key is a scope key, sitting inside a query call
    if (Node.isPropertyAssignment(node) || Node.isShorthandPropertyAssignment(node)) {
      const key = node.getName();
      if (SCOPE_KEYS.test(key) && insideQueryCall(node)) {
        add({ kind: 'scoped-query', detail: key });
      }
    }
  });

  return out;
}

/** Get the called function's simple name: foo(), a.b.foo(), this.svc.foo() -> "foo". */
export function calleeName(call: Node): string | undefined {
  const expr = call.asKind(SyntaxKind.CallExpression)?.getExpression();
  if (!expr) return undefined;
  if (Node.isIdentifier(expr)) return expr.getText();
  if (Node.isPropertyAccessExpression(expr)) return expr.getName();
  return undefined;
}

/** Does any argument of this call carry the authenticated tenant/actor (so the fetch is scoped)? */
function callArgsCarryTenant(call: Node): boolean {
  const args = call.asKind(SyntaxKind.CallExpression)?.getArguments() ?? [];
  const isTenant = (name: string) => TENANT_TOKEN.test(name) || SCOPE_KEYS.test(name);
  for (const arg of args) {
    if (Node.isIdentifier(arg) && isTenant(arg.getText())) return true;
    if (Node.isPropertyAccessExpression(arg) && isTenant(arg.getName())) return true;
    if (Node.isObjectLiteralExpression(arg)) {
      for (const prop of arg.getProperties()) {
        if ((Node.isPropertyAssignment(prop) || Node.isShorthandPropertyAssignment(prop)) && isTenant(prop.getName())) {
          return true;
        }
      }
    }
  }
  return false;
}

/** Is this node nested inside a call whose name looks like an ORM/query method? */
function insideQueryCall(node: Node): boolean {
  let cur: Node | undefined = node.getParent();
  let hops = 0;
  while (cur && hops < 8) {
    if (Node.isCallExpression(cur)) {
      const n = calleeName(cur);
      if (n && QUERY_CALL.test(n)) return true;
    }
    cur = cur.getParent();
    hops++;
  }
  return false;
}
