# Releasing

**Status:** nothing has been released yet. There is no Git tag, no GitHub release and no npm package named
`idorbite`. Publishing to npm is optional: the tool works from a source checkout (see the README). This file describes
both a release without npm and a release with npm.

A version tag (`v<version>`) runs [`release.yml`](../.github/workflows/release.yml). Its `check` job always runs the
checks and packs the tarball. Its `stage` job uploads that tarball to npm's stage queue through
[trusted publishing](https://docs.npmjs.com/trusted-publishers). The `stage` job is skipped unless the repository
variable `NPM_PUBLISH` is `true`, and it can only succeed after a trusted publisher has been configured for the package
on npmjs.com. No npm token is stored in this repository. Even then nothing becomes public until a maintainer approves
the staged version with 2FA.

The upload step of this workflow has never run. The first release through it is also its first real test.

## 1. Prepare the version

In a pull request:

- set the version with `npm version <version> --no-git-tag-version --ignore-scripts`;
- move the entries under `Unreleased` in `CHANGELOG.md` to a `## [<version>] - <date>` section;
- set `version` and `date-released` in `CITATION.cff`.

Merge it once CI passes.

## 2a. Release without npm

```sh
git fetch origin
git tag -a v<version> <merge-commit> -m "idorbite v<version>"
git push origin refs/tags/v<version>
```

The `check` job runs and attaches the tarball to the workflow run. The `stage` job is skipped, because `NPM_PUBLISH`
is not set. Create the GitHub release for the tag, paste the changelog section as the notes and attach the `tarball`
artifact. The README keeps the install-from-source steps.

## 2b. Release with npm

Requirements from npm's documentation (read 2026-12-16): trusted publishing needs npm 11.5.1 or later and Node.js
22.14.0 or later on a GitHub-hosted runner; `npm stage publish` needs npm 11.15.0 or later; the `repository.url` in
`package.json` must match this repository exactly; and a new trusted publisher that has no successful publish within 2
days expires. The workflow meets the first three. The last one means: do the steps below in one sitting.

### First release only: create the package

A trusted publisher is a setting of an existing package, and `idorbite` does not exist on npm yet. The first upload
therefore has to come from a logged-in maintainer. From a clean checkout of the commit to be released:

```sh
npm ci
npm run verify:package
npm stage publish --access public
```

npm then creates the package with a public placeholder version `0.0.0-stage` and holds the real version in the stage
queue. Approving it on the [Staged Packages page](https://www.npmjs.com/settings/zuhairhalawa/staged-packages)
publishes it. A version published this way has **no provenance**, because it was built on a personal machine.

To get provenance on the very first version instead, do not approve that staged entry: configure the trusted publisher
(next step), push the tag, approve the entry that the workflow stages, and reject the one staged by hand. npm's
documentation does not describe this sequence, so treat it as untested.

### Allow this workflow to upload

In this repository's settings, under Secrets and variables, Actions, Variables, add the repository variable
`NPM_PUBLISH` with the value `true`.

On npmjs.com open the package, then Settings, then Trusted Publisher, then GitHub Actions:

| Field | Value |
| --- | --- |
| Organization or user | `zuhairhalawa` |
| Repository | `idorbite` |
| Workflow filename | `release.yml` |
| Environment name | `npm-release` |
| Allowed actions | Leave `npm publish` and `npm dist-tag` unticked, so only staging is allowed |

Or, with npm 11.15 or later:

```sh
npm trust github idorbite --file release.yml --repo zuhairhalawa/idorbite --env npm-release --allow-stage-publish
```

npm does not check these values when they are saved. A mistake only shows up when the workflow runs.

### Tag, approve, check

```sh
git fetch origin
git tag -a v<version> <merge-commit> -m "idorbite v<version>"
git push origin refs/tags/v<version>
```

The workflow stops if the tag does not match `package.json`, if the commit is not on `main`, or if that version is
already on npm. Do not move a tag or reuse a version.

The `check` job's summary shows the tarball's sha1 and integrity. Compare the sha1 with the entry on the Staged
Packages page, then approve it with 2FA.

```sh
npm view idorbite@<version> version dist.shasum dist.integrity dist.attestations
npx idorbite@<version> --help
```

`dist.attestations` is present only for a version uploaded by the workflow. Then create the GitHub release as in 2a,
and change the README's install section to the npm commands.

## If something goes wrong

- **The `stage` job is skipped:** the repository variable `NPM_PUBLISH` is not `true`.
- **The upload fails with an authentication error:** the trusted publisher is missing, expired or has a wrong value.
  Fix it and re-run the failed job. The tag does not need to change.
- **The checks fail:** fix the problem under a new version. Do not move the tag.
- **The staged package is wrong:** reject it on the Staged Packages page and release a new version.
