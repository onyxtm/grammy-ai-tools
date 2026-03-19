# Operations Runbook

## Scope

This runbook covers day-2 operations for bots built with `@onyxtm/grammy-ai` in production:

- Webhook and long-polling operation
- Provider/router reliability
- Storage and RAG dependencies
- Capacity, cost, and safety controls

## Runtime Baseline

- Node.js `>=20`
- `grammy@1.41.1`
- `ai@6.0.116`
- Production process manager: container orchestrator, systemd, or managed runtime
- Structured logs and OpenTelemetry enabled by default in production

## Required Environment

- `BOT_TOKEN`
- At least one provider key (for example `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, `GROQ_API_KEY`)
- Optional storage and retrieval:
  - `REDIS_URL`
  - `POSTGRES_URL`
  - Vector provider credentials if used (Pinecone/Qdrant)

## Readiness Checklist

Before each deploy:

1. `pnpm run ready:prod` passes on the target commit.
2. Provider fallback chain is configured and tested.
3. Limits are set:
   - `requestsPerMinute`
   - `maxConcurrentPerSession`
   - tool-level timeout and budget
4. Safety policy is enabled:
   - blocked patterns
   - moderation hooks
   - prompt-injection checks
5. Health endpoints/checks return green for:
   - provider router
   - memory adapter
   - retriever adapter

## Standard Operating Procedures

### Deploy (Webhook)

1. Deploy new revision.
2. Health-check dependencies (`provider`, `storage`, `retriever`).
3. Set Telegram webhook to the active endpoint.
4. Verify webhook response success ratio and processing latency for 10 minutes.
5. Announce deploy completion.

### Deploy (Long Polling)

1. Deploy new revision.
2. Start bot with runner/concurrency settings.
3. Verify update lag and handler latency.
4. Keep previous revision available for rollback.

### Rollback

1. Roll traffic back to prior stable revision.
2. If webhook mode, repoint webhook if endpoint changed.
3. Confirm error rate and latency recover.
4. Record incident timeline and root cause ticket.

## Capacity Management

Track at minimum:

- Incoming updates per second
- AI requests per second
- p50/p95/p99 AI latency
- Token usage per request and per minute
- Tool-call success/failure ratio

Scale triggers:

- CPU > 70% sustained for 15 min
- p95 end-to-end latency > 2x baseline for 15 min
- queue/update lag > 60s

## Cost Guardrails

Mandatory production defaults:

- Per-chat request budgets
- Tool timeout caps
- Max AI steps per turn
- Provider/model routing by cost tier

Operational response:

1. If hourly token burn > expected +25%, switch to lower-cost fallback model tier.
2. Reduce max context and retrieval count.
3. Tighten rate limits until steady-state resumes.

## Data and Backup

### Redis

- Configure persistence mode (`AOF` or snapshotting) based on retention policy.
- Backup cadence: every 6 hours minimum for conversational memory that must be retained.

### Postgres / pgvector

- Daily base backup + WAL archiving.
- Recovery drill at least monthly.

### Recovery Drill Target

- RPO <= 24h
- RTO <= 60 min

## Security and Secret Rotation

1. Rotate provider/API tokens quarterly or on compromise.
2. Rotate immediately after suspected leakage.
3. Use secret manager; avoid static `.env` in production hosts.
4. Confirm redaction hooks remove secrets from logs/traces.

## Weekly and Monthly Maintenance

### Weekly

- Review top error categories
- Review slowest prompt/tool routes
- Verify fallback usage remains within expected range

### Monthly

- Dependency patch review
- Prompt regression/eval run
- Incident postmortem action review
- Backup restore test
