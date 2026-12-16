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
- Confidence tiers (`high`, `medium`, `low`), `--min-confidence`, `--fail-on` with a documented exit status, `--json`
  output and `// idorbite-ignore` suppression comments.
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
- `src/cli.ts` is exercised by `npm run verify:package`, not by unit tests.
