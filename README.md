# idorbite 🦈

**Find broken object-level authorization (IDOR / BOLA) in JS/TS backends — the #1 API security risk — by spotting handlers that forgot the check their siblings have.**

<p align="center">
  <img src="docs/demo.gif" alt="idorbite flagging a broken object-level authorization gap" width="820">
</p>

> The recording above types `npx idorbite`. The package is **not on npm yet**, so that command does not
> work today. Install from source as described under [Install](#install).

The most common access-control bug in real apps isn't exotic. It's one route handler that
queries a resource *without* the ownership/tenant scope that every sibling handler on that same
resource applies. `idorbite` finds those gaps with a real AST — no API key, fully offline.

## Install

`idorbite` is not published to npm yet. Install it from source. You need git and Node.js 20 or later.

```bash
git clone https://github.com/zuhairhalawa/idorbite.git
cd idorbite
npm ci
npm run build
```

Check that the build works by scanning the fixture that ships with the repository:

```bash
node dist/cli.js test/fixtures/next
```

```
idorbite — 1 possible authorization gap(s)

[HIGH] app/api/teams/[teamId]/datarooms/[id]/documents/route.ts:5  GET GET
  GET /api/teams/[teamId]/datarooms/[id]/documents has no object-level authorization check, but 2 sibling(s) on "dataroomdocument" do (POST /api/teams/[teamId]/datarooms/[id]/documents, GET /api/teams/[teamId]/datarooms/[id]/stats). Review for broken object-level authorization.
  guarded siblings: POST (teamId); GET (teamId)

Not proof of a vulnerability — review each. Suppress with // idorbite-ignore.
1 high-confidence — look at these first.
```

The command exits with status 1 here, because the fixture contains a high-confidence finding (see `--fail-on` below).

To scan your own project, pass its path:

```bash
node dist/cli.js /path/to/your/project/src
```

Optionally, put an `idorbite` command on your `PATH`. Run this once inside the clone:

```bash
npm link
idorbite /path/to/your/project/src
```

`npm unlink -g idorbite` removes the command again.

## Why it works

Across real-world breaches (and a drawer full of published advisories), the same shape recurs:

```ts
// ✅ every other handler scopes to the caller's tenant
export const POST = withTeamApi(async (req, { params }) =>
  prisma.dataroomDocument.create({ where: { id: params.id, teamId: req.teamId } }));

// ❌ this one forgot — any team can read any dataroom's documents
export const GET = withTeamApi(async (req, { params }) =>
  prisma.dataroomDocument.findMany({ where: { dataroomId: params.id } }));
```

Authentication wrappers (`withTeamApi`, `@UseGuards`, `getServerSession`) don't save you here —
the handler is authenticated, it just never checks the object belongs to you. `idorbite` keys on the
**object-scope** signal (a `where { teamId }`, a `verifyOwnership()` call), not on authentication, so
it catches exactly this class.

## What it supports

- **NestJS** controllers (`@Controller`, `@Get/@Post/...`, `@Param`, `@HasPermission`, `@Impersonation`, …)
- **Next.js App Router** route handlers (`route.ts` exporting `GET`/`POST`/…, incl. wrapped `withX(handler)`)
- Pages Router & Express: on the roadmap.

## Usage

These examples use the `idorbite` command created by `npm link`. Without it, run `node dist/cli.js` from the
clone with the same arguments.

```bash
idorbite [path]                 # scan a directory (default: .)
idorbite ./src --json           # machine-readable output
idorbite ./src --min-confidence medium
idorbite ./src --fail-on high   # non-zero exit for CI (default: high)
idorbite ./src --fail-on none   # always exit 0
```

Exit status: `1` when a finding at or above the `--fail-on` level exists, otherwise `0`.

Confidence tiers: **high** (≥2 siblings guard, the handler takes an object id, this one doesn't),
**medium** (weaker signals), **low** (review only).

### JSON output

`--json` prints an array with one object per finding, highest score first (`[]` when there is nothing to report):

| Field | Meaning |
| --- | --- |
| `confidence` | `high`, `medium` or `low` |
| `score` | Ranking score between 0 and 1, two decimals |
| `file`, `line` | Location of the handler, `file` relative to the scanned path |
| `method`, `handler`, `route` | HTTP method, handler name (for Next.js the exported method name) and route path |
| `resource` | The resource (database model or service) the handler shares with its siblings |
| `message` | The same sentence as in the text report |
| `guardedSiblings` | Siblings that do have a check: `name` and `guards` (the signals found, for example `teamId` or a decorator) |

Text copied from the scanned code is escaped in both outputs: control characters and Unicode bidirectional controls
appear as escapes (`\uXXXX`, or JSON's short forms such as `\n`), so printing a report cannot change your terminal.
In JSON the escapes are standard, so parsing returns the original text.

## Honest limitations

`idorbite` is a **ranker, not a prover**. It does not do taint analysis — it flags handlers worth a
human look and tells you *which sibling guards and how*. It will miss gaps where the scope is applied
in a way it can't see, and it will occasionally flag a handler that's fine for a reason it can't know
(a genuinely global/public read). It never claims a vulnerability. Treat findings as leads, highest
confidence first. Suppress a reviewed false positive with `// idorbite-ignore`.

## Contributing and security

- How to report a wrong or missing finding, set up a development checkout and what a pull request needs:
  [CONTRIBUTING.md](CONTRIBUTING.md). Changes to scanner behaviour need a test.
- Security problems in idorbite itself: [SECURITY.md](SECURITY.md). Please do not open a public issue.
- Changes are recorded in [CHANGELOG.md](CHANGELOG.md).

## License

MIT
