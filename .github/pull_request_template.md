<!--
Feature PRs: fill every section.
fix/* PRs: fill What/Why and Verification only. Skip Flows and Recording unless behavior changed.
Markdown-only PRs: CI gate passes automatically. Fill What/Why only.
-->

## What and why

<!-- Two or three sentences. Link the roadmap slice if there is one. -->

## Flows

<!-- One Mermaid sequence diagram per flow added or changed. Delete for docs-only/fix. -->

```mermaid
sequenceDiagram
  actor Advisor
  participant UI
  participant Action
  participant UseCase
  participant Repo
  participant DB

  Advisor->>UI: submit the form
  UI->>Action: server action
  Action->>UseCase: run the use case
  UseCase->>Repo: load or save
  Repo->>DB: SQL
  DB-->>Repo: rows
  Repo-->>UseCase: domain data
  UseCase-->>Action: result
  Action-->>UI: { ok: true, data } or { ok: false, error }
```

## Verification

<!-- Exact commands a reviewer can run. Use the scenario tag from the feature. -->

```bash
pnpm db:up
pnpm db:test:create
pnpm db:test:reset
pnpm verify
pnpm test:bdd -- --grep "@flow:auth-login"
```

For a docs-only change:

```bash
pnpm verify
```

## Recording

<!-- Feature PRs only. Run the command, attach the MP4, delete the local file. -->

```bash
pnpm record:flow @flow:auth-login
gh pr create --title "..." --body-file .github/pull_request_template.md --attach artifacts/_flow_auth-login.mp4
```

## Checklist

- [ ] `pnpm verify` passes.
- [ ] `pnpm test:arch` passes.
- [ ] A BDD scenario covers the changed flow, or the change is docs/fix only.
- [ ] No `@/db`, Drizzle schema or row type reaches `app`, `components` or feature UI.
- [ ] Errors are mapped at the boundary to `AppErrorShape`; no cause or stack in the UI.
- [ ] Human approval gates are unchanged. Nothing auto-sends.
- [ ] Roadmap updated when a slice lands.
- [ ] Recording attached for feature PRs.
