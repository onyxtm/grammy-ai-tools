# Production Readiness Checklist

This checklist is the final go/no-go for shipping `@onyxtm/grammy-ai` packages and example deployments.

## Release Gate

1. `pnpm run ready:prod` passes on the release commit.
2. `pnpm run release:ready` passes and confirms changeset status.
3. `pnpm run verify:publish` confirms all publishable tarballs include required runtime files.
4. `pnpm run audit:prod` reports no known high/critical vulnerabilities.

## Packaging Gate

1. Every published package includes dual ESM/CJS builds and `.d.ts` files.
2. Every published package includes `README.md` and valid package metadata.
3. `engines.node` is set to `>=20` for all published packages.

## Runtime Gate

1. Provider fallback chain is configured and validated in tests.
2. Rate limits, budgets, and concurrency guards are configured.
3. Safety controls are enabled (input/output guardrails and moderation hooks).
4. Storage and retriever dependencies have health checks in place.

## Operations Gate

1. Runbook is available: `docs/operations-runbook.md`
2. Incident process is available: `docs/incident-playbook.md`
3. SLO/alert defaults are available: `docs/slo-alerting.md`
4. Deployment docs are complete for webhook and long polling modes.
5. Release runbook is available: `docs/release-runbook.md`

## Example Gate

1. All 8 examples pass smoke tests.
2. All 8 examples pass webhook-mode end-to-end tests.
