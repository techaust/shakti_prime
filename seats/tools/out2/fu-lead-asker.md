# A lead knows which person asked

| | |
|---|---|
| Branch | `fix/fu-lead-asker` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): every way a lead is made, and whose data it is |
| Usage | outlined by the lead on the PC, Opus 5.6 at high, 24-12-2026 |
| State | outline, to be drafted into a brief; production waits for it |
| Next step | the brief lane; the build waits for `fix/fu-erase-own` |

## Brief
Found by `fu-erase-own` (its second question): a lead names its customer and not the person of the customer who asked, so an erasure or a copy of somebody's data cannot tell whose a lead is when several people are on one customer. It is cheapest before the first real lead. **Needs:** `fix/fu-erase-own`.

1. **One nullable column,** `opportunities.contact_id`, to a person of the lead's customer, set wherever a lead is made: the form, the walk-in, the enquiries from ads, forms, WhatsApp and calls, the imports, the assistants, the API. The list of ways is read from the code and held by a test, so that a new way sets it too.
2. **When it is not known,** it stays empty and nobody guesses. When the lead's person is joined, moved or erased, it follows by the rules of those commands.
3. **Who reads it:** the erasure and the copy (`fu-erase-own`'s order of proof gains it), the lead's page and the call bar (whom to ask for), the quote's and the visit's messages where they choose a person today by another rule. Say what each does now.
4. **No screen is redrawn here:** the visual slices show it; name for them where.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-lead-asker <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-lead-asker blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
