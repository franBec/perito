# Coolify deployment

Target: `https://perito.pollito.tech` on the Coolify host
`https://coolify.pollito.tech`.

The stack is a Docker Compose application:

- `db` — Postgres 17, private network, named volume.
- `web` — Next.js standalone image, port 3000, domain on this service.
- `worker` — added with Slice 2. Same image, no domain.

GitHub Actions is the only deploy trigger. Coolify auto-deploy stays off.

## 1. Prepare secrets

Generate values in a local terminal. Do not commit them.

```bash
openssl rand -hex 32          # POSTGRES_PASSWORD (hex keeps the URL valid)
openssl rand -base64 48       # BETTER_AUTH_SECRET
openssl rand -base64 18       # DEMO_PASSWORD
openssl rand -hex 32          # DEMO_RESET_TOKEN
```

Keep the demo password for the submission notes.

## 2. Create the Compose resource

In Coolify:

1. Create a project and production environment for Perito.
2. Add a resource → Docker Compose.
3. Source: GitHub `franBec/perito`.
4. Branch: the deploy PR branch first. Switch to `main` after merge.
5. Docker Compose location: `/docker-compose.yml`.
6. Environment:

```text
POSTGRES_PASSWORD=<hex>
BETTER_AUTH_SECRET=<secret>
BETTER_AUTH_URL=https://perito.pollito.tech
DEMO_EMAIL=demo@perito.pt
DEMO_PASSWORD=<demo password>
EMAIL_GATEWAY=mock
INSURER_GATEWAY=mock
LLM_MODE=live
OPENROUTER_API_KEY=
DEMO_MODE=true
DEMO_RESET_TOKEN=<hex>
```

7. Domain: `perito.pollito.tech`, service `web`, port `3000`.
8. Health check path: `/api/health`.
9. Turn **Auto Deploy off**.
10. Deploy.

The first start runs migrations and seeds the demo advisor. Both are idempotent.

## 3. Wire GitHub Actions

Create a Coolify API token named `perito-ci`. Give it deploy permission. Keep it
out of chat and logs.

Copy the Compose resource UUID from the Coolify resource URL or API response.
Set the repository secrets:

```bash
gh secret set COOLIFY_HOST -R franBec/perito --body "https://coolify.pollito.tech"
gh secret set COOLIFY_DEPLOY_UUID -R franBec/perito
gh secret set COOLIFY_API_TOKEN -R franBec/perito
gh secret set DEMO_PASSWORD -R franBec/perito
```

`gh secret set` prompts for the value.

## 4. Verify the branch deployment

```bash
curl -fsS https://perito.pollito.tech/api/health
```

Expected:

```json
{ "ok": true, "service": "perito" }
```

Then:

```bash
PW_BASE_URL=https://perito.pollito.tech \
DEMO_PASSWORD=<demo password> \
pnpm test:bdd:prod
```

A successful login reaches `/dashboard`.

## 5. Merge and confirm automation

1. Merge the deploy PR into `main`.
2. CI runs `ci-gate`, then the `deploy` job.
3. Coolify rebuilds and restarts the stack.
4. `prod-smoke` waits for health and runs the login scenario.
5. The next non-markdown merge triggers the same path.

Markdown-only merges skip deploy and production smoke.

## Operations

- Logs: Coolify → resource → web → logs.
- Shell: Coolify terminal on the `web` service.
- Database: private only. Do not expose it publicly.
- Backups: enable Coolify volume backups if the plan allows. The data is
  synthetic, but a backup makes the demo recoverable.
- Migrations: `docker/entrypoint.sh` runs `scripts/migrate.mjs` before the server.
- Seed: `SEED_DEMO=true` by default. Set it to `false` if the demo advisor should
  not be refreshed on restart.
- Rollback: redeploy the previous commit from Coolify.

### Demo reset

`/settings` has the reset control. It asks for `DEMO_RESET_TOKEN` when one is
configured; the demo login alone is not enough. In production an unset token
disables the reset. For a machine or a script, the API requires the same token:

```bash
curl -fsS -X POST https://perito.pollito.tech/api/demo/reset \
  -H "Authorization: Bearer $DEMO_RESET_TOKEN" \
  -H "content-type: application/json" \
  -d '{"confirm":"RESET"}'
```

The reset deletes every non-eval claim, document, email, approval, submission
and its uploads, then restores the seeded demo claim and the four handover
cases. It keeps the demo advisor and the eval history. It is safe to run
repeatedly. `DEMO_RESET_TOKEN` must be at least 32 characters; without it the
route returns 404. Never put the token in a URL, a log or a screenshot.
`DEMO_MODE=true` shows the demo banner. `DEMO_NOW` is optional and only fixes
the seeded audit event date; leave it unset in production so worker timestamps
stay real.

The worker service arrives with Slice 16. Until then, production claims stay at
their pre-worker state and the claim page stops auto-refreshing after two
minutes.

## Troubleshooting

- **`POSTGRES_PASSWORD is required`** — set the env var in the Compose resource.
- **Migration retries then fails** — check the `db` healthcheck and that the
  password has no URL-breaking characters.
- **Login loops back** — `BETTER_AUTH_URL` must be the public HTTPS origin, not
  `localhost`.
- **Deploy job fails with a missing secret** — set all four GitHub secrets.
- **Coolify builds twice** — turn off Coolify Auto Deploy. GitHub Actions owns
  the trigger.
- **Probes hit the old version during a slow build** — wait for Coolify to show
  the new deployment as finished, then rerun `prod-smoke`.
