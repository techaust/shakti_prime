# A button pressed before the page is ready sends nothing by its address

| | |
|---|---|
| Branch | `fix/fu-early-press` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): personal details in an address |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026, from `feat/vs-leads`' report |
| State | briefed |
| Next step | try it in a browser first, then the build |

## Brief
**What was found, by reading:** a staff form built as `<form onSubmit>` has no `method`. When somebody presses Save before the page's scripts have arrived (a slow phone), the browser sends the form itself, as a plain page load, **with the name and the phone number in the address.** An address stands in the browser's history, in the server's log and in the referrer.

1. **Try it first,** in the built app with the scripts held back, on New lead, on a form in a dialog that the server draws, on the sign-in pages (they have their own way, `use-checked-form.ts`) and on a search box: what goes over the line, what the page then shows, what the log holds.
2. **No form ever sends what it holds by its address.** One rule for all, the smallest that holds it: every `<form>` of staff pages posts, or goes through one part of the kit that does. A search whose words belong in the address keeps them, and is named as such.
3. **The press is not lost without a word.** The page that was not ready either sends once it is, with what the boxes then hold (as the sign-in forms do), or stands as it was with everything typed, the button free. Decide by what the trial shows and say so; never a second record.
4. **What was typed and chosen before then counts,** as `feat/vs-leads` made it for its two forms: is that in one place that every form uses, or only there?
5. **A test over the source** that names a `<form>` which breaks the rule, so that a new one cannot come in, and one journey with the scripts held back: press, wait, one record, nothing personal in any address.

**Beside you:** every visual slice draws its forms anew on the frame's `FormPage` (`feat/vs-shell`). So the rule goes into the parts they share, and the source test lists what is still on the old pages with the branch that takes each away. Take `feat/vs-shell` in.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-early-press <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-early-press blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 24-12-2026, the lead: one more point, of the same kind

**6. A question whose code is fetched at the press.** Seen in `feat/vs-returns` (its review, finding 3): with no signal, pressing a button whose dialog is fetched only then turns the whole page into "Something went wrong on our side", and *Try again* fails again at the next press. One part of the kit or one hook opens every such question: the page stays, the button says "The question did not open. Check your signal and try again.", and the next press fetches again. The source test of point 5 names a dialog fetched in any other way, with the list of who still does it by branch. One journey: signal off, press, signal on, press.

## Review
