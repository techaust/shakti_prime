# An erasure takes what was the asker's own, on a customer others share too

| | |
|---|---|
| Branch | `fix/fu-erase-own` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): it erases personal data, by a definer |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed; production waits for it |
| Next step | the build lane, from `fix/fu-joined-customers` |

## Brief
A person asks for their data to be erased. When theirs is the only person on the customer, everything goes. When others are on it, `app.erase_privacy_subject()` erases the person's own record and number and leaves the customer. What was only theirs then stays: a note with their name and number, a bill in their name, an upload never filed, and with a full record their identity papers. The next person's copy of their data lists them, the last four digits of an Aadhaar number among them. Seat 7 tried it on 23-12-2026 (`fu-joined-customers.md`, lane 718, finding N2, with N3). It is so on `main` too, for two people typed into one customer, with no join.

**Needs:** `fix/fu-joined-customers` (it redefines the same function and records what each join brought). Start from it.

1. **What is the asker's own.** List every table and column that can hold something of one person on a shared customer: papers and their files, uploads never filed, notes, tasks, chats and voice notes, calls and recordings, visits, sites, leads, consents, drafts and what an assistant wrote. For each, say how the data shows whose it is: a link to the person, the person's own phone number or chat, the lead they asked by, the join that brought it from a customer of their own, or nothing. Commit the list first; the suite holds it, so that a new table has to take a place in it.
2. **What is shown to be theirs goes** in the same request, as it goes today when they are alone on the customer: by the same functions, with the files' bytes, and with the same rows of the audit trail. That covers what a join brought from their own customer.
3. **What stays, stays for a reason that is told.** A tax record keeps what the law asks (as today). A project or an order under way keeps the papers it stands on; they are erased when it closes, and the request says so. Look for how the register keeps such a remainder now; if it does not, a request stays open with what is left and the day it can be done.
4. **What cannot be told apart is never guessed.** A free note, a photo or a paper with no link may be the asker's or another person's. The person who handles the request sees each of them, one line each and by the rules of who may open what, and chooses *Erase* or *Keep*; the request cannot be closed as done before each has an answer, and the answer to the asker names what was kept, by kind.
5. **The other person's copy** (`app.privacy_export_records()`) holds nothing that is shown to be somebody else's: papers, notes and numbers with a link to another person are left out.
6. **N3:** a customer an earlier request already blanked is not counted among those that stay.

**Stop triggers:** a table where whose data it is could be recorded at the source and is not (say which, and what one column more would cost: the lead decides); any doubt about what the law lets a tax record keep.

**Early check:** the list of point 1, the definers and commands of points 2, 3, 5 and 6 with their tests, and point 4's command, before its screen.

**Files owned:** `app.erase_privacy_subject()`, `app.privacy_export_records()` and the definers they call; `packages/domain/src/commands/privacy`, `queries/privacy`; the privacy case's page and dialogs; their tests. **Do not touch:** the joins themselves; retention's nightly jobs, but to say where they differ; the grievance contacts.

**Review checklist:** by data, with a search of every text, list and JSON column and of the file store for the asker's name, numbers, GSTIN and last four digits: two people on one customer, typed so, joined so, in a chain; a family on one phone; the same name twice; an order under way; a tax record; two requests at once, and a request during a join. The other person loses nothing of theirs. Every definer refuses who may not call it and fails closed. The register, the answer's words and the copy agree with what was done.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-erase-own <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-erase-own blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
