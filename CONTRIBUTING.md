# Contributing

Bug reports, false-positive and false-negative reports, and pull requests are welcome. Everyone taking part is
expected to follow the [code of conduct](CODE_OF_CONDUCT.md).

## Reporting problems and proposing changes

- **Bugs, false positives, missed gaps, feature ideas:** open an issue at
  <https://github.com/zuhairhalawa/idorbite/issues>. For a wrong or missing finding, include the smallest handler code
  that shows it (two or three sibling handlers are usually enough), the framework, and the output of
  `idorbite <path> --json`. Remove anything private first.
- **Security problems in idorbite itself:** do not open an issue. Follow [SECURITY.md](SECURITY.md).
- **Changes:** this project uses GitHub pull requests against `main`. For anything larger than a small fix, open an
  issue first so the approach can be agreed before you write code.

## Setup

You need git and Node.js 20 or later.

```bash
git clone https://github.com/zuhairhalawa/idorbite.git
cd idorbite
npm ci
npm run typecheck
npm test
npm run build
```

| Script | Purpose |
| --- | --- |
| `npm run typecheck` | Strict TypeScript check of `src/` and `test/` (fixtures excluded), with unused locals and parameters as errors |
| `npm test` | Run the vitest suite |
| `npm run coverage` | Run the suite with v8 coverage; prints a table and writes `coverage/coverage-summary.json` |
| `npm run build` | Compile `src/` to `dist/` |
| `npm run verify:package` | Pack the project, install the tarball into a temporary project and run the installed executable |
| `npm run dev -- <path>` | Run the CLI from source |

## Layout

| Path | Contents |
| --- | --- |
| `src/extract/` | Framework extractors: NestJS controllers, Next.js App Router handlers |
| `src/guards.ts` | Detection of authorization signals (decorators, guard calls, scoped queries) |
| `src/resource.ts` | What resource a handler acts on |
| `src/analyze.ts` | Grouping by resource, flagging and scoring |
| `src/report.ts`, `src/cli.ts` | Output and the command line |
| `test/`, `test/fixtures/` | Tests and the small projects they scan |

## Testing policy

- Every change to what the scanner reports needs a test in the same pull request. That covers a new framework or
  extractor, a new guard signal, a change to grouping or scoring, and every false-positive or false-negative fix.
- A fix comes with a regression test that fails without the fix.
- Detection tests use a fixture under `test/fixtures/` that reproduces the code shape. Write fixtures yourself; do not
  paste code from other projects. A fixture for a false-positive fix needs the handler that was wrongly flagged, and a
  fixture for a false-negative fix needs the unguarded handler and the guarded siblings.
- Add a negative case when a new signal could match harmless code.
- Changes to output or exit status are tested through `reportPretty`, `reportJson` or `scripts/verify-package.mjs`.
- Do not delete or weaken a test to make a change pass. If a test is wrong, say why in the pull request.

Coverage is measured (`npm run coverage`) and shown in the CI run summary. There is no coverage threshold; the number
is information, not a gate.

## Requirements for a pull request

- `npm run typecheck`, `npm test`, `npm run build` and `npm run verify:package` pass. CI runs them on Linux, macOS and
  Windows with Node.js 20, 22, 24 and 26, and also runs `npm audit` and CodeQL.
- One topic per pull request, with `README.md` and `CHANGELOG.md` updated when behaviour changes.
- The scanned project is untrusted input: never execute, import or build it, and pass anything copied from it through
  `sanitizeForTerminal` before printing it.
- No network access, no telemetry, and no new runtime dependency without a reason given in the pull request.
- Wording in findings stays factual: idorbite reports a handler to review, never a confirmed vulnerability.

By contributing you agree that your contributions are licensed under the MIT License.
