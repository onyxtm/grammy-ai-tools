# Security Policy

## Supported Versions

Security updates are provided for the latest published minor line of all `@onyxtm/*` packages.

## Reporting a Vulnerability

1. Do not open a public issue for undisclosed vulnerabilities.
2. Report details privately to the maintainers with:
   - affected package(s) and version(s)
   - impact and attack scenario
   - reproduction steps or PoC
   - proposed remediation if available
3. Expect an initial triage response within 72 hours.

## Response Process

1. Confirm report validity and assign severity.
2. Prepare and test a fix in a private branch.
3. Publish patched versions and release notes.
4. Disclose remediation details after patch availability.

## Security Baselines

- Node.js `>=20`
- CI blocking gates (`lint`, `typecheck`, `test`, `coverage`, `smoke`)
- Production dependency audit gate (`pnpm run audit:prod`)
- Publish artifact verification gate (`pnpm run verify:publish`)

