# PR workflow

`main` is protected. Every change lands through a PR and the `ci-gate` check.

## Branches

```bash
pnpm feature:branch "claim intake"   # feature/<epoch>-claim-intake
pnpm fix:branch "login redirect"     # fix/<epoch>-login-redirect
```

Feature PRs carry the full template: summary, Mermaid diagrams, verification
commands and a recording.

Fix PRs carry a short body. CI runs `verify` and the smoke BDD suite. Add a full
scenario when the fix changes a claim flow.

Markdown-only PRs skip `verify` and `e2e`. The `ci-gate` check passes after the
change detector sees only `*.md` files.

## PR body

Use `.github/pull_request_template.md`.

- Describe what changed and why.
- Add one Mermaid `sequenceDiagram` per flow added or changed.
- List exact commands a reviewer can run.
- Attach the recording for feature PRs.

## Recording

```bash
pnpm db:up
pnpm db:test:create
pnpm db:test:reset
pnpm record:flow @flow:auth-login
```

The script runs the tagged scenario with video on, converts it to H.264 MP4 and
writes it to `artifacts/`. `artifacts/` is gitignored.

Attach it with GitHub CLI:

```bash
pnpm attach:recording <pr-number> artifacts/_flow_auth-login.mp4
```

`attach:recording` uses `gh pr comment --attach`. If the installed `gh` predates
the flag, the script downloads a pinned CLI release to the user cache.

GitHub supports `mp4`, `mov` and `webm`. Limit: 10MB on a free plan, 100MB on a
paid plan. H.264 is the most compatible codec. Keep recordings short and do not
commit them.

## CI gate

CI runs this detector first:

- Markdown-only change: `ci-gate` passes. Nothing else runs.
- `fix/*` branch: `verify` plus the `@smoke` BDD suite.
- `feature/*` branch: `verify`, the full BDD suite and a production build.

`ci-gate` is the only required status check. Branch protection cannot exempt a
PR by its head branch, so the exception lives in the workflow.

## Branch protection

- `ci-gate` is required and must run on the latest `main`.
- Pull requests are required; zero approvals because the repo is solo.
- Linear history. No force pushes or branch deletion.
- Admin enforcement is on. Use a PR even as the owner.
- Break glass: temporarily relax the rule in GitHub settings, merge, then restore
  it. Do not leave `main` unprotected.

## Local checks before push

```bash
pnpm verify
pnpm test:bdd -- --grep "@flow:auth-login"
```
