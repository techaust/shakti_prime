# A customer hears that their visit is cancelled

| | |
|---|---|
| Branch | `fix/fu-visit-cancelled` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B: a message to customers ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | outlined by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | outline, to be drafted into a brief |
| Next step | the brief lane; the build waits for `fix/fu-visits-end` on `main` |

## Brief
**The owner, 23-12-2026:** a customer is told by WhatsApp when a confirmed visit of theirs is cancelled. **Needs:** `fix/fu-visits-end`, which cancels visits with their project and names each command that does.

1. **When.** A confirmed visit still to come is cancelled: by hand on the schedule, by the end or hold of its project, by the cancelling of its order. A visit only proposed, already past, or booked again in the same act is not told. Several visits cancelled at once are one message. A visit moved to another day is not a cancellation: find out what the customer hears of that today, and say it.
2. **What.** Which visit, its day, that it is cancelled, and whom to call. No reason that is the company's own affair, no promise of a new day. In the customer's language as the other templates have it, in plain words by the design system's §11.
3. **How.** By the messaging that exists: a service template, the consent and the quiet hours of the other visit messages, once however often the event comes, and held as they are when a number's quality is low. The template needs Meta's approval: it joins the list of templates in the client's pack and the code's own list, and until it is approved nothing is sent and the schedule says that the customer was not told, so that somebody calls.
4. **The person who cancels sees it before they press:** that the customer will be told, or that they will not and why (no number, no consent, template not approved).

**Early check:** the event, the message and its rules with their tests, before any screen.
**Review checklist:** nobody is told twice or of somebody else's visit; no message after the project of a customer who asked for no messages; the draft replies of `fu-visits-end` do not say the opposite.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-visit-cancelled <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-visit-cancelled blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
