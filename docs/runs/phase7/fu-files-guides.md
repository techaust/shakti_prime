# Stored files, guides and tracing (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-files-guides` on GitHub, from `main` `59924ec2a` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): files with personal data, workers |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane |

## Brief
Small gaps in how files are stored, printed and packed. Read the G1, J3, HP1 and DP1 run files first. The items come from [STATUS's open follow-ups](../../10-status.md#open-follow-ups). **Needs:** nothing unmerged.

1. **A retired proof page's bytes are deleted in the end.** `apps/web/src/print/documents.ts` deletes after its commit, and a failed delete is never tried again (`retire-rendered.ts`). Have the files sweep delete again the keys of files retired as `file_replaced`, never a key another live file uses.
2. **The OCR worker's files are packed with the app.** `apps/web/next.config.ts` keeps `tesseract.js` external, but `outputFileTracingIncludes` names only Chromium, fonts and help. Add its worker script and `tesseract.js-core` for the route that masks, prove it from the build's own trace file in a test, and note for production's first deploy that hosted masking is smoke-tested there.
3. **An unchanged guide is not made again.** `request-guide.ts` makes a new file each time. Derive the document's version from the company, the guide and a hash of its Markdown and template, and hand back the ready file when there is one; two people asking at once get one file.
4. **DP1 review R4:** `packages/domain/tests/queries/privacy.test.ts` still turns a guard off with `alter table`; the guard is `before update` only, so take those lines out.
5. **The audit redactor and barcodes:** add cases to `packages/domain/src/audit/redact.test.ts` that a 13-digit barcode starting 890 is kept and a phone number is still masked in the same record.

**Early check:** point 1 with its tests.

**Files owned:** the files named above and their tests; `docs/04-architecture-appendix/ocr.md` and `print.md` where they become untrue.

**Do not touch:** what may be stored or shown; the masking rules themselves; uploads never filed (J3 L5), whose period is the owner's.

**Review checklist:** the sweep can never delete a file still in use, tested with a shared key; the trace test fails when a file is left out; the guide's hash changes with its words and template; no personal data in a log line.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-files-guides <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-files-guides blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
