# @onyxtm/grammy-ai Monorepo

Production-grade grammY AI tooling powered by Vercel AI SDK v6.

## Quick start

```bash
pnpm install
pnpm build
pnpm test
pnpm smoke
```

## Test layers

- Unit/integration tests in all packages
- Webhook-mode end-to-end tests for all `examples/01..08`
- Smoke tests for quick scenario checks

## Workspaces

- `packages/*`: publishable packages
- `examples/*`: runnable example bots and smoke tests
- `docs/*`: deployment and usage guides

## Operations Docs

- `docs/deploy-webhook.md`
- `docs/deploy-long-polling.md`
- `docs/operations-runbook.md`
- `docs/incident-playbook.md`
- `docs/slo-alerting.md`
