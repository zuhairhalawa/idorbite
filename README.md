# idorbite 🦈

**A static scanner for NestJS and Next.js App Router backends. It reports route handlers that lack the
object-level authorization check their sibling handlers apply (IDOR / BOLA).**

Broken object level authorization is API1 in the
[OWASP API Security Top 10 (2023)](https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/).
The shape `idorbite` looks for is one route handler that reads or changes a resource *without* the ownership or tenant
scope that the other handlers on the same resource apply. It parses the code with
[ts-morph](https://github.com/dsherret/ts-morph) (the TypeScript compiler API), needs no API key and makes no network
requests.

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

Not proof of a vulnerability — review each.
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

## How it works

The fixture above, `test/fixtures/next/app/api/teams/[teamId]/datarooms/[id]/documents/route.ts`, has this shape:

```ts
export const GET = withTeamApi(async (req: any, { params }: any) => {
  const { id: dataroomId } = params;
  // BUG: filtered only by dataroomId — no teamId scope
  return prisma.dataroomDocument.findMany({ where: { dataroomId, folderId: null } });
});

export const POST = withTeamApi(async (req: any, { params }: any) => {
  const { id: dataroomId } = params;
  const dr = await prisma.dataroom.findUnique({ where: { id: dataroomId, teamId: req.teamId } });
  return prisma.dataroomDocument.create({ data: { dataroomId: dr.id } });
});
```

Both handlers are wrapped by `withTeamApi`, so both require a logged-in caller, but only `POST` checks that the object
belongs to the caller's team. `idorbite` groups handlers by the resource they touch (here `dataroomDocument`) and
looks in each one for an object-level signal: a query scoped by a key such as `teamId` or `userId`, a call such as
`verifyFolderAccess()`, or an authorization decorator. A wrapper such as `withTeamApi` and a call such as
`getServerSession()` do not count, so the `GET` above is reported.

## What it supports

- **NestJS** controllers: `@Controller` with `@Get`, `@Post`, `@Put`, `@Patch`, `@Delete` and `@All`, path parameters,
  authorization decorators such as `@Permissions(...)`, `@HasPermission(...)`, `@Roles(...)` and `@UseGuards(...)`, and
  parameter decorators that inject the caller, such as `@GetUser()` or `@Impersonation()`.
- **Next.js App Router** route handlers: `route.ts` files exporting `GET`, `POST` and so on, including handlers wrapped
  in a function such as `withTeamApi(handler)`.
- Not supported: the Next.js Pages Router (`pages/api`), Express, Fastify and other frameworks.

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

Confidence tiers (see `score` in `src/analyze.ts`):

- **high**: at least two siblings have a check, they make up at least 60% of the handlers on the resource, and the
  reported handler takes an object id from its path;
- **medium**: at least one sibling has a check and the checked siblings make up at least 40% of the handlers;
- **low**: any other handler without a check that has at least one checked sibling.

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

## Limitations

`idorbite` is a **ranker, not a prover**. It does not do taint analysis — it flags handlers worth a
human look and tells you *which sibling guards and how*. It will miss gaps where the scope is applied
in a way it can't see, and it will occasionally flag a handler that's fine for a reason it can't know
(a genuinely global/public read). It never claims a vulnerability. Treat findings as leads, highest
confidence first.

Known gaps, each covered by a test in `test/detection-rules.test.ts`:

- `@UseGuards(...)` counts as an authorization check whatever guard it names. A NestJS handler protected only by an
  authentication guard, such as `@UseGuards(AuthGuard('jwt'))`, is therefore not reported even when its siblings scope
  the object.
- Parameter decorators are recognised as "the caller" by name. A decorator whose name contains `GetUser`,
  `CurrentUser`, `GetOrg`, `GetSession` and similar counts as scoping even if it injects something else, for example
  `@GetUserLocale()`. User-agent and IP decorators such as `@GetUserAgent()` and `@GetUserIp()` are excluded.

There is no suppression comment yet: a reviewed false positive cannot be silenced in the source. Use
`--min-confidence` or `--fail-on` to choose what is shown and what fails a CI run.

## Contributing and security

- How to report a wrong or missing finding, set up a development checkout and what a pull request needs:
  [CONTRIBUTING.md](CONTRIBUTING.md). Changes to scanner behaviour need a test.
- Security problems in idorbite itself: [SECURITY.md](SECURITY.md). Please do not open a public issue.
- Changes are recorded in [CHANGELOG.md](CHANGELOG.md).

## License

MIT
