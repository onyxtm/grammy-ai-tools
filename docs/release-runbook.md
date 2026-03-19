# Release Runbook

This runbook is the exact path to publish `@onyxtm/*` packages safely.

## Preconditions

1. Required secrets configured in GitHub Actions:
   - `NPM_TOKEN`
   - default `GITHUB_TOKEN`
2. Branch protection enabled for `main` (required checks + PR review).
3. No unresolved `SEV-1` or `SEV-2` incidents.

## Local Preflight

Run on the commit you intend to release:

```bash
pnpm run release:ready
```

This validates:

1. full CI gates
2. production dependency audit
3. publish artifact structure for all publishable packages
4. changeset presence and release plan status

## Changeset Flow

1. Add/verify changesets in `.changeset/*.md`.
2. Merge to `main`.
3. `release.yml` runs and Changesets opens/updates the release PR.
4. Merge the release PR to trigger package publish.

## Publish Verification

After publish:

1. Confirm npm package versions updated for all affected packages.
2. Confirm release notes/changelog generated.
3. Run quick install test in a clean temp project:
   - `npm i @onyxtm/grammy-ai@latest`
   - `npm i create-grammy-ai@latest`
4. Scaffold a bot with `create-grammy-ai` and run smoke startup.

## Rollback Strategy

1. If broken package published, publish patched versions with higher SemVer (do not unpublish).
2. Use release PR + changeset for hotfix patch.
3. Document incident in `docs/incident-playbook.md` process.

