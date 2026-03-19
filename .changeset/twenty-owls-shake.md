---
"@onyxtm/grammy-ai": patch
"@onyxtm/grammy-ai-providers": patch
"@onyxtm/grammy-ai-storage-redis": patch
"@onyxtm/grammy-ai-storage-postgres": patch
"@onyxtm/grammy-ai-rag": patch
"@onyxtm/grammy-ai-rag-pgvector": patch
"@onyxtm/grammy-ai-rag-pinecone": patch
"@onyxtm/grammy-ai-rag-qdrant": patch
"@onyxtm/grammy-ai-mcp": patch
"@onyxtm/grammy-ai-evals": patch
"create-grammy-ai": patch
---

Harden production readiness and release operations:

- add webhook-mode e2e coverage across all 8 examples
- add operations runbook, incident playbook, and SLO/alerting defaults
- enforce release gates with `ready:prod`, dependency audit, and publish artifact verification
- add governance files (`LICENSE`, `SECURITY.md`, `CONTRIBUTING.md`) and dependency automation (`dependabot`)
- harden CI/release workflows with permissions, concurrency, and provenance-ready publishing
- improve scaffold templates with env validation, error handling, graceful shutdown, and webhook health endpoint

