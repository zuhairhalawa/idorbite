# Security policy

idorbite is a static analysis tool. It parses the JavaScript and TypeScript files of the project you point it at and
prints findings. It does not execute, import or build the scanned code, does not use the network and collects no
telemetry.

## Reporting a vulnerability

Please report security problems privately through GitHub's
[private vulnerability reporting](https://github.com/zuhairhalawa/idorbite/security/advisories/new) for this
repository. Do not open a public issue for an unfixed vulnerability.

Include the idorbite version or commit, your operating system and Node.js version, and a minimal input that reproduces
the problem. You can expect an acknowledgement within a few days. Fixes are noted in [CHANGELOG.md](CHANGELOG.md).

## What counts as a vulnerability

Report these privately:

- Scanning a project causes idorbite to execute code from that project or to write outside its own output.
- A crafted input file makes idorbite hang or exhaust memory in a way that a normal large project would not.
- Output that contains terminal escape sequences taken from the scanned code.
- A problem in a dependency that is reachable through idorbite.

These are ordinary bugs, not vulnerabilities. Please open a normal issue for them:

- A real authorization gap that idorbite does not report (a false negative).
- A handler that idorbite reports although it is correctly protected (a false positive).

idorbite ranks handlers for human review. A clean result is not evidence that a codebase has no authorization flaws.

## Supported versions

There is no release yet. Until the first release, fixes are made on the `main` branch. After that, only the latest
`0.x` release receives fixes.
