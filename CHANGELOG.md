# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

Nothing has been released yet: there is no Git tag, no GitHub release and no npm package. `0.1.0` is the version in
`package.json` and will be the first release.

### Added

- Static detection of sibling-handler authorization gaps: handlers are grouped by the resource they touch, and a
  handler with no object-level guard is reported when its siblings on the same resource have one.
- NestJS controllers (`@Controller`, `@Get`/`@Post`/`@Put`/`@Patch`/`@Delete`, `@Param`, permission decorators).
- Next.js App Router route handlers (`route.ts` exporting `GET`/`POST`/..., including wrapped handlers such as
  `withTeamApi(handler)`).
- Confidence tiers (`high`, `medium`, `low`), `--min-confidence`, `--fail-on` with a documented exit status and
  `--json` output.
- `npm run typecheck`, `npm run coverage` and `npm run verify:package` (packs the project, installs the tarball into a
  temporary project and runs the installed executable).
- Continuous integration on Linux, macOS and Windows with Node.js 20, 22, 24 and 26; CodeQL analysis; Dependabot
  updates.
- A release workflow that stages the package on npm through trusted publishing. It is switched off until a
  maintainer enables it (see `docs/RELEASING.md`).
- `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `CITATION.cff` and `docs/RELEASING.md`.
- Regression tests for the seven detection rules that were added without tests: public and out-of-band NestJS
  routes, OAuth callbacks, custom actor parameter decorators, `@MembershipRoles`, `validate...Ownership()` calls,
  `export const GET = handler` and tenant-scoped `getXOrThrow({ workspace })` fetches, each next to a control case that
  is still flagged.

### Changed

- The README documents installation from source. It previously told users to run `npx idorbite`, which does not work
  because the package is not on npm.
- Node.js 20 or later is required (was 18).
- Dependencies with known vulnerabilities were updated: `ts-morph` 24.0.0 to 28.0.0, `vitest` 2.1.8 to 4.1.12, `tsx`
  4.19.2 to 4.23.16. Scanner output for the bundled fixtures is unchanged.
- The report footer no longer says "Suppress with // idorbite-ignore": no suppression comment was ever implemented.
  The README, `SPEC.md` and this changelog no longer describe one.
- The README now describes only what the repository shows: the OWASP ranking is cited, the "How it works" example is
  the bundled fixture, the supported decorators and the confidence tiers match the code, and the statement that
  `@UseGuards` does not count as a check (it does) was corrected. A test compares the README's sample output with the
  real output.
- `SPEC.md` no longer lists third-party projects as bugs "found by hand". It links two public reports instead, one
  with a fix and one with a published advisory.
- The package description and `CITATION.cff` name the supported frameworks instead of "JS/TS web backends".

### Removed

- `LAUNCH.md`, promotional launch copy that told readers to run `npx idorbite` (there is no npm package) and made
  claims the repository does not support.
- `docs/demo.gif`, a recording that typed `npx idorbite` and showed output that differs from what the CLI prints. The
  README shows the real output of the bundled fixture instead.

### Fixed

- A NestJS parameter decorator that injects the client's user agent or IP address, such as `@GetUserAgent()`,
  `@ReqUserAgent()` or `@GetUserIp()`, no longer makes an unguarded handler count as scoped to the caller. The
  actor-parameter rule matched `getuser` inside those names, so such a handler was not reported.

### Security

- Control characters and Unicode bidirectional controls copied from scanned code (handler names, paths, routes, guard
  text) are escaped in the pretty report, so a scanned file cannot send escape sequences to the terminal.
- `--json` output writes C1 controls, the line and paragraph separators and bidirectional controls as `\uXXXX`
  escapes. The output stays valid JSON and parses to the same data.

### Known limitations

- The scanner is a heuristic ranker, not a prover. It does no data-flow analysis, misses checks made in a service layer
  it cannot see, and can report a handler that is public on purpose.
- Only NestJS controllers and Next.js App Router handlers are supported.
- `@UseGuards(...)` counts as an authorization check whatever guard it names, so a handler behind an
  authentication-only guard is not reported.
- Parameter decorators are recognised as the caller by name. Apart from user-agent and IP decorators, an unrelated
  decorator whose name contains an actor word, such as `@GetUserLocale()`, still makes an unguarded handler count as
  scoped.
- There is no suppression comment for a reviewed false positive.
- `src/cli.ts` is exercised by `npm run verify:package`, not by unit tests.
