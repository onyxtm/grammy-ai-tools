# SLO and Alerting Defaults

## SLO Overview

Recommended initial objectives for production bots using `@onyxtm/grammy-ai`:

1. Availability SLO: `99.9%` successful update handling per 30 days
2. Latency SLO: `95%` of updates processed in <= `3s` (end-to-end)
3. Safety SLO: `99.99%` of blocked-policy inputs do not produce unsafe output

## SLIs

## 1) Availability SLI

- Numerator: updates with successful processing and valid response path
- Denominator: all incoming updates accepted by webhook/poller

## 2) Latency SLI

- Measure: end-to-end processing time per update
- Track p50/p95/p99 across:
  - provider request latency
  - tool execution latency
  - total middleware latency

## 3) Safety SLI

- Numerator: policy-violating input that is correctly blocked/sanitized
- Denominator: all policy-violating inputs detected

## Alerting Policy

## Page Immediately (SEV-1/2)

1. Availability error budget burn > 14x for 5m
2. Webhook non-2xx ratio > 5% for 5m
3. Safety bypass detected

## Ticket / Warning (SEV-3/4)

1. p95 latency > 2x baseline for 15m
2. fallback provider usage > 30% for 30m
3. token burn > +25% over expected for 15m

## Burn-Rate Model

Use multi-window burn alerts (recommended):

- Fast burn: 5m/1h windows
- Slow burn: 30m/6h windows

Page when both windows exceed target thresholds.

## Suggested Metrics

- `bot_updates_total`
- `bot_update_failures_total`
- `bot_update_duration_ms`
- `ai_requests_total`
- `ai_request_duration_ms`
- `ai_tokens_total`
- `ai_fallback_total`
- `tool_calls_total`
- `tool_call_failures_total`
- `safety_blocks_total`

## Dashboard Minimums

1. Incoming updates and error rate
2. End-to-end latency percentiles
3. Provider success/fallback split
4. Tool success/failure + duration
5. Token volume and estimated cost
6. Safety block events and reasons

## On-Call Defaults

- Primary on-call: platform/backend engineer
- Secondary on-call: AI/runtime owner
- Escalation timeout:
  - SEV-1: 5 minutes
  - SEV-2: 15 minutes

## Quarterly Review

1. Recalculate SLOs against observed traffic and user impact.
2. Adjust thresholds after major architecture changes.
3. Validate alert quality (precision/recall, noise rate).
