# Papers, labels and emails that say the right thing

| | |
|---|---|
| Branch | `fix/fu-papers` on GitHub, from `main` `05b5fee86` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): what customers, vendors and the electricity company read |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane |

## Brief
The look of the papers is the design proposal's; this slice repairs what they say, cut off or leave out. The points come from the visual audit of 23-12-2026; the codes in brackets are its findings. Read them first: `git show origin/docs/audit-print-mail:docs/14-reviews/2026-12-ux-audit/print-mail.md`. **Needs:** nothing unmerged.

**Looks are not this slice's.** The owner approves the design proposal before any of it is built, so change what a screen does, says or offers, with the parts it already uses. Move nothing, restyle nothing, and add no new kind of component. A point that cannot be fixed without a new layout is reported and left to the visual build.

1. **A company has a phone, an email and a website** (F2, high): fields on the company, in its Edit dialog and its proof page, printed in the company block of every paper only when recorded. No value is invented; the client gives them.
2. **A label holds a real name** (F3, F4, high): with the longest item code, serial and bin code the contracts allow, nothing is cut that tells one from another; test at the limits.
3. **Package labels can be printed** (F5, high; INV-07): from a dispatch, by the worker and the dialog the other labels use, for those who print labels today.
4. **A collection challan names the hub** (F6, high). **A delivery names where the goods left from**, and a transfer gives both addresses (F14). **A paper with no value is called a stock transfer only when it is one** (F15): confirm whether a delivery can reach that state.
5. **The wrong-password email names the right screen** and the time (F7, high; F41); **the invitation says who invited, for which company, how long the link works and what to do after** (F26, F27). Keep the emails plain text.
6. **Nobody sends an unfinished paper unknowingly** (F8, F23): preparing a kit, a pack, a quote or a proforma names what is missing before it is made. The pack never prints the office's own list. Making it stays possible.
7. **The purchase order prints the hub's address and the order's note** (F13); its email is signed with the sender's name (F28).
8. **A count with no stock says so** (F18); **the pack's diagram is whole** (F20); **its corrections name the right screen** (F21); **the proof page prints the UPI ID** (F22).
9. **PDFs are tagged** (F24), if the renderer's option holds for the hosted browser as well; measure the time and size it adds.
10. **The salary workbook** has wrapped and frozen headings and prints landscape (F25).

**Tests:** each point gets a test that fails before the fix.

**Early check:** points 1 and 3 with their migration and tests.

**Files owned:** `apps/web/src/print`, `src/mail`, `workers/pdf`, `components/labels`, `components/companies/companies-screen.tsx`'s Edit dialog, the company's command, contract and schema, `packages/domain/src/hr/salary-sheet-file.ts`; migrations and tests.

**Do not touch:** `print/documents.ts` and `render-job.ts` beyond what a point needs (fu-files-guides changes both: keep your changes small and apart); `channels-dialog.tsx`; signing blocks, page numbers, column names and the papers' order (the proposal); tax and rounding.

**Review checklist:** no cost figure or note meant for the office on a paper; the new fields' denied and wrong-company tests; an old document is not made again; the PDF baselines that change are named.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-papers <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-papers blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
