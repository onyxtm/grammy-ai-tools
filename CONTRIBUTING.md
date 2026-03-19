# Contributing

## Prerequisites

- Node.js `>=20`
- pnpm `>=10`

## Setup

```bash
pnpm install
```

## Development

```bash
pnpm lint
pnpm typecheck
pnpm test
```

## Production Readiness Gates

Run before opening a release PR:

```bash
pnpm run ready:prod
```

This command runs:

1. full CI gates (`lint`, `typecheck`, `test`, `coverage`, `smoke`)
2. production dependency audit (`pnpm audit --prod --audit-level=high`)
3. package publish verification (`npm pack --dry-run` checks for each publishable workspace package)

## Releases

- Use Changesets for versioning.
- CI creates/updates release PRs and publishes on merge to `main`.
- Never publish manually without passing `ready:prod`.

