# Imports: the right words, counts and warnings

| | |
|---|---|
| Branch | `fix/fu-imports-truth` on GitHub, from `main` `05b5fee86` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): an import's counts, and vendors added twice |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane |

## Brief
Seven kinds of file go through screens written for three, and the counts of four are wrong. The points come from the visual audit of 23-12-2026; the codes in brackets are its findings. Read them first: `git show origin/docs/audit-procurement:docs/14-reviews/2026-12-ux-audit/procurement.md`. **Needs:** nothing unmerged.

**Looks are not this slice's.** The owner approves the design proposal before any of it is built, so change what a screen does, says or offers, with the parts it already uses. Move nothing, restyle nothing, and add no new kind of component. A point that cannot be fixed without a new layout is reported and left to the visual build.

1. **Every kind has its own words** (P1, high; P25): vendors, items, opening stock and installed base never read as PIN codes or post offices, in the matching, the check, the adding, the end and the undo. A test walks every kind through every message, so a new kind without words fails.
2. **The counts are true for every kind** (P30, high): new and already-there are counted from what the import did.
3. **A vendor already on the list is not added again unnoticed** (P45, high): a file's vendor with no GSTIN whose name matches one of the company, or another row of the file, is shown in the check step for the person to decide, by the rule the imports of customers use. The Add a vendor form gives the same warning. A vendor with a GSTIN is matched as today.
4. **Rows that need correcting can be downloaded** (P27) with their reason in plain words, holding only the file's own columns, with spreadsheet formulas made harmless as the other downloads do.
5. **The check step claims nothing before it happened** (P28): no "What happened to each row" with zeros, and no advice the step does not offer.
6. **The end leads on** (P29): each kind links to what it added, for those who may open it.

**Tests:** each point gets a test that fails before the fix.

**Early check:** points 2 and 3 with their tests.

**Files owned:** `apps/web/src/components/imports`, `app/(bos)/imports`, `packages/domain/src/imports/vendors.ts`, `packages/domain/src/queries/imports`, `components/procurement/vendors-screen.tsx`'s add form only, their tests.

**Do not touch:** identity numbers left out of a file (their rules stay); who may import what (the owner's); the matching step's layout.

**Review checklist:** the counts against a real import of each kind on Postgres; no identity number in a download; another company's vendor is never named.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-imports-truth <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-imports-truth blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
