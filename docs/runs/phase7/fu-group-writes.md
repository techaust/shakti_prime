# Shared records are written only for the whole group (follow-up)

| | |
|---|---|
| Branch | `fix/fu-group-writes` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): isolation between the companies |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane |

## Brief
fu-test-suites found that a request for one company could change the group's Tally connector, and closed it. Its first review found the same gap in more places. Read ADR 0016, ADR 0008, SECURITY §3, and that slice's report and review (`git show origin/fix/fu-test-suites:docs/runs/phase7/fu-test-suites.md`) first. **Needs:** nothing unmerged; fu-test-suites merges first.

1. **The list, made by the database and not by memory.** A test reads the catalogue for every table the request roles may write that has no `entity_id`, or whose policy for insert, update or delete does not look at the request's companies, and every definer and command that writes one. Each stands in a list of the test with its rule and the reason; a new one fails the test until it is there. It covers what the review names: `lead_sources`, `price_tiers`, `teams`, `principals`, `inventory.hub.create` and the other hub commands, and `revoke-device.ts`.
2. **The rules,** by what the record is:
   - **a record of the whole group** (lead sources, price tiers, principals, hubs, and any other the list finds): only a request that acts for every active company, `app.request_covers_group()`, as ADR 0016 has it; ADR 0016 names them;
   - **a record of one company** (a team): only that company, and only when the request holds it;
   - **a person** (signing out a phone, and what the list finds beside it): a person of a company the request holds, by the rule their other administration follows. A person who works in several companies is administered from any of them, as today.
3. **In the policies and in the commands,** both: the database refuses, and the command refuses first with a plain sentence that says to choose All companies, or who can. Reads do not change.
4. **The screens** offer these actions only to a person who can finish them, with the parts they have; no layout changes.

**Early check:** points 1 and 2 with the migration and the tests, each seen to fail on the old rule.

**Files owned:** one migration, the policies it changes from `main`'s latest, the commands it names, the test of the list, ADR 0016 and SECURITY's lines.

**Do not touch:** who holds a permission; the Tally definers (fu-test-suites); `tally-connectors-screen.tsx` and the settings editors (fu-settings-safety): name a line they need instead.

**Review checklist:** as an Executive of one company, of all four, and narrowed by the switcher, and as every other role: what each may write, before and after, by data; nothing a person does today from one company for that company is refused; no agent or worker loses a write it needs.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-group-writes <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-group-writes blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
