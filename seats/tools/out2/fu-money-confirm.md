# Finance and HR: ask before it is done, and show what was sent

| | |
|---|---|
| Branch | `fix/fu-money-confirm` on GitHub, from `main` `05b5fee86` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): payments, Tally checks and claims |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane |

## Brief
One press does large things, and a person cannot reopen what they sent. The points come from the visual audit of 23-12-2026; the codes in brackets are its findings. Read them first: `git show origin/docs/audit-finance-hr:docs/14-reviews/2026-12-ux-audit/finance-hr.md`. **Needs:** nothing unmerged.

**Looks are not this slice's.** The owner approves the design proposal before any of it is built, so change what a screen does, says or offers, with the parts it already uses. Move nothing, restyle nothing, and add no new kind of component. A point that cannot be fixed without a new layout is reported and left to the visual build.

1. **Tally checks: Confirm only after the records were opened** (4, high), and it asks, saying how many records are marked removed and how many payments that undoes.
2. **Unlink asks first** (5, high), naming the payment and the order. **Link names what it links** when the match is a suggestion.
3. **Removing a holiday and archiving an office ask first** (6), saying whose days change. **Add a holiday** starts with no company chosen (53).
4. **A person can open a claim they sent** (10, high): its lines, receipts, state and the reason it was turned down, read-only; a claim turned down can be copied into a new one with its receipts, through the commands that exist. If that needs a new command, build it by AGENTS §5 and make it the early check.
5. **Leaving an unsaved claim asks first** (36).
6. **A claim's date is India's** (19): a claim begun before 05:30 shows its own day. Look for the same cut of a UTC time in the folders you own.
7. **One word for one state** (38, 40): the owner and the approver read the same words, and "Waiting for me" says whose turn it is.
8. **A failed search does not leave the old list as if it matched** (41).
9. **The keyboard keeps its place** after Remove and after New claim (44).

**Tests:** each point gets a test that fails before the fix.

**Early check:** points 1 and 4 with their tests.

**Files owned:** `apps/web/src/components/tally/tally-checks-screen.tsx`, `components/finance/reconciliation-screen.tsx`, `components/finance/expense-*.tsx`, `components/expenses`, `components/hr/holidays-screen.tsx`, `offices-screen.tsx`, `people-screen.tsx`; the claims' queries; their tests.

**Do not touch:** `components/hr/leave-screen.tsx` and `person-screen.tsx` (fu-hr-leave); ageing and job costs (fu-finance-speed); the Tally tombstone rule; who approves a claim.

**Review checklist:** a double press acts once; a person opens only their own claims; a receipt is never shared between two claims in a way that lets it be paid twice unnoticed.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-money-confirm <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-money-confirm blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
