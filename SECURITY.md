# Security Policy

## Supported versions

While `reporig` is pre-1.0 (`0.x`), security fixes are provided for the latest published release.

| Version | Supported |
|---|---|
| Latest `0.x` | Yes |
| Older `0.x` | No |

## Reporting a vulnerability

**Do not open a public GitHub issue, pull request, or comment to report a security vulnerability.**

Report vulnerabilities privately through GitHub Private Vulnerability Reporting:

https://github.com/timothyjordan/reporig/security/advisories/new

Please include as much of the following as you can:

- Affected `reporig` version or commit SHA
- Affected component (for example, CLI engine, skill installer, `linear-cli.mjs` template, or `reporig.dev`)
- Clear steps to reproduce or a minimal proof of concept
- Assessment of potential impact and any suggested remediation

## Scope

In scope for `timothyjordan/reporig`:

- `reporig` CLI and engine scripts under `skills/reporig/scripts/`
- Git clone, symlink, path traversal, and file-write safeguards during `apply` and `update-skills`
- Bundled templates under `skills/reporig/scripts/templates/` (including `linear-cli.mjs`)
- Release and CI workflows under `.github/workflows/`
- The `reporig.dev` web application under `site/`

Out of scope:

- Vulnerabilities inside upstream third-party skill repositories. Please report those directly to the upstream repository owners. If a pack listed in `reporig`'s curated catalog is compromised or serving malicious content, please report that privately using the link above so we can remove it promptly.

## Response and disclosure process

- **Acknowledgment:** We aim to acknowledge new private reports within 7 days.
- **Investigation and fix:** We will work with you in the private GitHub Security Advisory to confirm the issue, develop a fix, and prepare a patched release.
- **Coordinated disclosure:** Once a fix is released, we will publish the security advisory and credit the reporter unless anonymity is requested.
