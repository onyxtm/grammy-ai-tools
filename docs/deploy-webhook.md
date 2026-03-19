# Webhook Deployment

## Requirements

- Public HTTPS endpoint
- Telegram webhook configured for your bot
- Health checks for provider/storage/retriever dependencies
- Observability (logs + metrics + traces)

## Run template

```bash
pnpm --filter @onyxtm/example-08-failover-retry-observability dev
```

Use reverse proxy or platform ingress (Fly, Render, Railway, Kubernetes Ingress, etc.).

## Validation Checklist

1. Endpoint returns `200` to Telegram updates.
2. `getMe` and command handling succeed after deploy.
3. Webhook non-2xx ratio stays below alert threshold.
4. Fallback provider and safety events remain in expected range.

## Related Runbooks

- `docs/operations-runbook.md`
- `docs/incident-playbook.md`
- `docs/slo-alerting.md`
- `docs/production-readiness-checklist.md`
