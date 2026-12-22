# Stock and purchase orders: nothing hidden, nothing on one press

| | |
|---|---|
| Branch | `fix/fu-stock-truth` on GitHub, from `main` `05b5fee86` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): stock changes, dispatch gates, purchase approval |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane |

## Brief
Actions that change stock or commit money too easily, and lists that lose their oldest rows. The points come from the visual audit of 23-12-2026; the codes in brackets are its findings. Read them first: `git show origin/docs/audit-inventory:docs/14-reviews/2026-12-ux-audit/inventory.md`, `git show origin/docs/audit-procurement:docs/14-reviews/2026-12-ux-audit/procurement.md`. **Needs:** nothing unmerged.

**Looks are not this slice's.** The owner approves the design proposal before any of it is built, so change what a screen does, says or offers, with the parts it already uses. Move nothing, restyle nothing, and add no new kind of component. A point that cannot be fixed without a new layout is reported and left to the visual build.

1. **The oldest dispatch and return can be reached** (inventory 3, high): both lists load more, as Leftover stock does, and say how many wait. Oldest first where the list is work to do.
2. **Send off is offered only when it can be done** (5, high): while an e-way bill, a loan, a payment or a panel certificate is missing, the sheet names what is missing and who records it, and Send off is not the main action. **Mark ready** (6, high) likewise when nothing is picked. The server's gate stays exactly as it is.
3. **Post count asks first** (8, high), with the number of lines that change stock. **A count not yet started can be cancelled** from the counts list or the counting screen (9, high).
4. **Receiving starts from an empty count** (procurement P2, high): the quantity ordered stands beside the box and is not in it; before saving, the person sees what is short or over.
5. **Nobody is given a hub they did not choose** (P3, high): Deliver to starts empty when there is more than one.
6. **A purchase order's lines are not lost** (P4, high): changing the vendor or leaving a part-filled order asks first. **The company** (P5) of a new order is chosen, or named plainly, when the top bar says All companies.
7. **Approve and Mark sent ask first** (P13), naming the vendor and the total to those who may read rates. **The person who drafted an order is not offered Approve** (P11); the page says who can.
8. **Removing a reorder rule asks first** (28), and the reorder card's words name an action that exists (P12).
9. **A dialog's way out is never called Cancel beside a Cancel action** (inventory 15): use one plain wording in the dialogs you own.
10. **The keyboard keeps its place** after a return's line is decided and after a line is removed (27, P23).

**Tests:** each point gets a test that fails before the fix.

**Early check:** points 1, 2 and 3 with their tests.

**Files owned:** `apps/web/src/components/dispatch` except `dispatch-gates.tsx`, `returns`, `inventory`, `procurement`; the pages under `app/(bos)/inventory` and `app/(bos)/procurement`; their queries and tests.

**Do not touch:** `dispatch-gates.tsx` (fu-sales-truth); the stock ledger, the gates and the approval rule in the domain; finding a dispatch by number (fu-shell-search); tables cut on a phone (the visual build).

**Review checklist:** no gate is weaker; no cost figure reaches a role without its permission; paging is keyset and stable; a double press posts once.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-stock-truth <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-stock-truth blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
