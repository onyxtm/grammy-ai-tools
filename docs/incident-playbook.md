# Incident Playbook

## Severity Model

- `SEV-1`: bot unavailable or safety bypass in production
- `SEV-2`: major degradation (high error rate, major latency regression)
- `SEV-3`: partial degradation with acceptable workaround
- `SEV-4`: low-impact issue, no user-visible outage

## Roles

- Incident Commander (IC): drives response and decisions
- Operations Lead: executes technical mitigation
- Communications Lead: status updates and stakeholder comms
- Scribe: timeline and action capture

## First 10 Minutes

1. Declare severity and open incident channel.
2. Freeze non-incident deploys.
3. Confirm blast radius:
   - all users or subset
   - all commands or specific handlers
4. Collect current metrics:
   - error rate
   - webhook success ratio
   - p95 latency
   - provider failure/fallback rates
5. Apply immediate mitigation (rollback, failover, throttling).

## Containment Actions by Failure Mode

### Provider Outage / Model Timeout Spike

1. Force provider router to fallback chain.
2. Lower `maxSteps` and tool timeouts.
3. Reduce concurrency per chat.
4. Monitor recovery and fallback saturation.

### Telegram Webhook Failures (4xx/5xx)

1. Validate webhook URL, TLS cert, and ingress health.
2. Check signature/secret mismatch (if used).
3. Verify bot process can parse updates and respond `200` quickly.
4. Re-register webhook after endpoint fix.

### Storage Outage (Redis/Postgres)

1. Switch to degraded mode (short-lived in-memory sessions if acceptable).
2. Disable memory-dependent commands if required.
3. Restore storage and replay minimal state when possible.

### Safety/Moderation Regression

1. Immediately block affected command paths.
2. Force strict moderation mode.
3. Roll back to last known-safe revision.
4. Audit logs for potentially unsafe responses.

### Cost Runaway

1. Switch to low-cost provider/model tier.
2. Reduce context and retrieval depth.
3. Enforce stricter rate and budget limits.

## Communication Template

### Initial

`We are investigating elevated errors in <service>. Impact started at <time>. Next update in <15 min>.`

### Mitigation Applied

`Mitigation applied: <rollback/failover/throttling>. Current status: <recovering/stable>.`

### Resolved

`Incident resolved at <time>. Root cause analysis and follow-up actions will be shared by <date>.`

## Exit Criteria

An incident can be closed when all are true:

1. Error rate and latency returned to normal range.
2. Fallback usage is stable and expected.
3. No ongoing safety violations.
4. Monitoring confirms stability for at least 30 minutes.

## Postmortem

Complete within 3 business days:

1. Timeline with UTC timestamps.
2. Root cause and contributing factors.
3. What detected late and why.
4. Corrective and preventive actions.
5. Owners and due dates for each action item.
