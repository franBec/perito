---
description: Draft a prompt for a fresh session to plan the next roadmap slice
---

Draft a handoff prompt for a fresh LLM session. The fresh session will plan the
next Perito feature slice. It plans only; it writes no code.

The prompt must read like a senior engineer briefing a new planner, not like a
generic template. Match the shape of a good slice brief: exact repo paths,
concrete current state, the real design decisions this slice must settle, and a
clear plan-only gate.

## Gather state first

Do not rely on chat memory. Verify everything against the current tree.

1. `.opencode/plan/roadmap.md`: `## Current state`, the `Next:` line, the next
   unchecked `### Slice ...` section (Goal, Build, Acceptance) and
   `## Locked decisions`.
2. `AGENTS.md`: architecture rules, commands, testing and BDD, PR workflow,
   definition of done, known gotchas. Keep only what constrains this slice.
3. Git snapshot: `git branch --show-current`, `git status --short`,
   `git log --oneline -8`. Get the HEAD hash and subject. If the HEAD subject
   ends with `(#N)`, that is the last merged PR. Mention CI only if you actually
   checked it with `gh`; otherwise state only what the tree proves. Ignore dirt
   caused by this command file (`.opencode/commands/next-slice.md`) or by your
   own draft; report only slice-relevant changes.
4. The code this slice will touch. List real files and directories before naming
   them. Typical places: `src/features/claims/`, `src/features/llm/`,
   `src/worker/`, `src/app/(app)/claims/[id]/`, `src/db/`, `drizzle/`,
   `src/composition/`, `e2e/features/`, `e2e/steps/`, `scripts/`,
   `assets/demo-packet/`. Include only what is relevant, but be specific down to
   the file.
5. Establish which slice the current session just finished: branch name, recent
   commits, roadmap checkboxes and the working tree. If the roadmap's next
   unchecked slice already exists in the code, plan the following unchecked
   slice and note that the checkbox or `Next:` line is stale. If you cannot
   tell, keep the roadmap's next slice and flag the ambiguity in the prompt.
6. If every slice is checked, plan from `## Open items` and the P1/P2 list
   instead, and say the roadmap slices are complete.

Optional user focus (may be empty): $ARGUMENTS

If the focus names another slice, use that slice. If it narrows scope, keep the
rest of the slice under "Out of scope for this plan".

## Output

First line, plain text: `Paste this into a fresh session:`

Then exactly one fenced Markdown block. Nothing before it, nothing after it, no
second copy, no commentary around it. Do not write a draft file; return the
block directly in chat.

The block is a prompt addressed to the fresh session as "you". Aim for roughly
900-1200 words, dense, no filler. Build it from these parts, in order.

**Opening paragraph.**

One short paragraph:

- Work in `/home/pollito/Documents/code/franBec/perito`.
- `You are planning Slice N — <title> for Perito, <one-line product description>.`
- Start from `<branch>` at `<short hash>` (`<HEAD subject>`, last merged PR if
  known).
- If the tree is dirty or the branch is not `main`, say so here and tell the
  fresh session to read the working tree, not only HEAD, before planning.
- `Do not assume features exist because the README or roadmap says so. Read the
  code first.`

**`## Read first, in order` section.**

A numbered list of 8-12 exact paths, most important first. Always include
`AGENTS.md`, `docs/architecture.md`, `docs/pr-workflow.md`,
`.opencode/plan/roadmap.md` with the slice number, then the real feature,
worker, app route, schema/migration, composition, e2e and demo-asset files for
this slice. Add a short "pay special attention to" sub-list for the handful of
files that carry the design. Never invent a path; check it exists.

**`## Current state after Slice N-1` section.**

4-8 bullets of concrete facts the planner must know: what works, where it lives,
which tables and rows exist, which links are missing, which steps are local-only
or fixture-only, and which prior-slice gaps this slice inherits. These are facts,
not roadmap marketing. Include the seeded/demo data gaps that will bite.

**`## Goal` section.**

The roadmap goal, build bullets and acceptance criteria, compressed but
faithful. Keep `Build:` and `Acceptance:` as separate sub-lists so the planner
can check each criterion. Then one line of hard constraints that matter here, drawn from
`AGENTS.md` and `## Locked decisions`: hexagonal layering, Zod only, Effect at
the boundaries, citations required, human gates stay, fixture LLM in tests, no
network in CI, no real PII, one slice per PR. Do not dump every rule; only the
ones that constrain this slice.

**`## What the plan must resolve` section.**

The core of the prompt. 6-9 numbered groups of sharp design questions, each tied
to existing code and to the architecture. The planner must decide, not restate.
Name the real symbols, files and tables the planner must reconcile with, for
example `canTransitionClaimState`, `replaceDocumentPages`, `saveExtraction`,
`FixtureLlm`, `agent_runs` or the current `ClaimDetail` DTO. Cover the themes
that apply:

- Trigger, job boundaries, state transitions and transaction placement. No
  enqueue-after-commit. Which existing helper owns the transition.
- Deterministic core versus LLM-at-the-edge. Precedence, authority and
  escalation rules. What stays pure domain logic.
- Schema and migration: exact tables, columns, keys, indexes, ownership and
  claim scoping.
- Ports, adapters, fixture strategy, prompt version, schema name, validation,
  call budget and trace generalization.
- UI: component boundaries, empty/error/pending states, server versus client.
- Seed versus demo packet, deterministic BDD fixtures, and how to create the
  negative case.
- BDD scenarios with file names and `@flow:` tags. Do not add `@smoke` by
  default; include it only where the roadmap or existing suite already treats
  the flow as critical. Include unit/arch/worker-smoke coverage and what stays
  out of CI.
- Docs and delivery: which files to update, branch, commits, PR diagram,
  recording, verification commands.

Phrase each group as real questions with the competing options named. Call out
where the roadmap conflicts with the code.

**`## Output` section.**

What the fresh session must return: option analysis with a recommendation per
open decision; exact schema/migration and transaction design; algorithms and
precedence rules; LLM schema, prompt, fixture, validation and trace plan; UI
layout and states; BDD scenarios and test list; file-by-file change map; docs,
verification and PR steps; open decisions and risks. Require a final
`Ready for approval: <one-line scope>` line.

**Closing gate.**

End the block with: no code, no file edits, plan only; challenge assumptions
where the roadmap conflicts with the code; if a decision is genuinely locked by
the existing architecture, say so and proceed. Wait for the user's go-ahead
before creating a branch.
