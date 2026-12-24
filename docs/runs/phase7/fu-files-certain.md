# No file without its row, and no row without its file (fu-files-certain)

| | |
|---|---|
| Branch | `fix/fu-files-certain` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): stored papers that name a customer, their retention and an erasure's reach |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026, from the reviews of fu-label-files and fu-small-ones |
| State | briefed |
| Next step | the build |

## Brief
An erasure, the months a file is kept and the clean start all find a file by its row. A paper in the store with no row is found by none of them, and it names a customer.

1. **The row first, for every paper** (`apps/web/src/workers/pdf/render-job.ts`, `rowFirst`): today only the package labels write their `pending` row before their bytes. Every purpose the app prints does, and so does every other place that puts bytes under a key of its own (list them all: exports, the masked copies, recordings, imports, the salary sheet). One rule, in one place, with a source rule in the tests that names a new `store.put` outside it.
2. **`dropUnrecorded()` holds the row** while it reads it and deletes the bytes, so a second run of the same job cannot record a sheet whose bytes are just going. Try it with two real runs in both orders and in 120 random ones, as the review did: no sheet is ever `ready` with no bytes.
3. **A file the store will not delete:** it is counted and logged today, and the run still says it went well. When one is refused two days after it was due, whoever looks after the system is told once, by company and kind and how many, never by a customer's name, on the notice that exists for the hourly sweep; and again only when it has been well in between. Replaced files, labels, selfies, WhatsApp files, exports, erasures: all of them.
4. **The store's client has a time limit** (`apps/web/src/files/s3-store.ts`): one answer that never comes is a refusal after a stated time and not a held run. Different for a deletion and for a large upload or download; a broken upload leaves nothing under the key.
5. **What lies there already:** a listing of the bucket held against the rows, by the hourly sweep in small steps (say how many a run and how long a whole round takes at 200,000 files), that finds what has no row. Older than two days, it is deleted and counted by kind; younger, left. Nothing is deleted while the rows cannot be read in full, nor in a bucket the environment does not own. Its first round on a new environment only counts.
6. **Two small ones beside it:** the approver's note on a correction of attendance (`hr.regularisation.approve`, `.reject`) is out of the command's answer, as `LeaveDecidedDto` leaves the leave's out; and `app.import_vendors_undo()` refuses a person's voice session (`app.request_is_person()`), with the exception taken out of the sweep's test.

The production bucket's rights are in `infra/aws/files.yaml`: if point 5 needs a right the role has not (`s3:ListBucket`), say so in the report and leave the file as it is; the lead takes it to the owner.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-files-certain <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-files-certain blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
