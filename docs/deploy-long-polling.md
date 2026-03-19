# Long Polling Deployment

## Environment

- `BOT_TOKEN`
- `OPENAI_API_KEY` (or another provider key)
- `REDIS_URL` (optional)
- `POSTGRES_URL` (optional)

## Start

```bash
pnpm --filter @onyxtm/example-01-basic-chat dev
```

Use `@grammyjs/runner` for high-throughput long polling workers.

## Validation Checklist

1. Update lag remains near zero after startup.
2. p95 handler latency is within baseline.
3. Provider fallback and retry rates are stable.
4. Memory/RAG adapters pass health checks.

## Related Runbooks

- `docs/operations-runbook.md`
- `docs/incident-playbook.md`
- `docs/slo-alerting.md`
- `docs/production-readiness-checklist.md`
