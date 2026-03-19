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