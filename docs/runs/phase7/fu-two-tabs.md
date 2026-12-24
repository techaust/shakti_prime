# The company in two tabs, a link with no signal, and three small ones

| | |
|---|---|
| Branch | `fix/fu-two-tabs` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): which company a person works in |
| Usage | outlined by the lead on the PC, Opus 5.6 at high, 24-12-2026; built by seat 12, Opus 5.6 at high, 24-12-2026 |
| State | early check: the table of point 1 and its mend, points 4 and 5 |
| Next step | the lead reads the early check; the frame's part waits for `feat/vs-shell` |

## Brief
From the reviews of the menu (`origin/review/vs-shell-1`, M6, M8, L11) and of the public pages (`origin/feat/vs-public`, N2, N4). All of it was on `main` before those slices.

1. **Two tabs, two companies.** The company in view is a cookie, so a change in one tab holds for all. A link pressed in the other tab then shows the new company's records under a top bar that still names the old one.
   - The top bar and the page never name two companies: a tab hears that the company changed in another one (`BroadcastChannel`, and once more when the tab comes back to the front, for a browser that slept), and shows the new one.
   - **Work not saved in that tab is never thrown away for it.** With something unsaved the tab stays as it is and says which company is now chosen in the other tab, with two ways: go on here, which brings this tab's company back, or go to the new one, which asks first as every leave does (`askBeforeLeaving()`).
   - **What is saved goes to the company the form was opened for,** whatever the cookie says by then. Search every write that takes its company from the request's context and not from the form or the record. For each say what happens today, tried on real Postgres; where it could write into the other company it is refused with a sentence, or carries its company. This table is the early check.
   - A person of one company sees nothing of this.
2. **A menu link with no signal** gives the browser's own error page in place of the app. The page stays and says that there is no signal; the link works again once there is one. The same for a link inside a page, where one place can do it for all.
3. **A device set to more contrast** (`prefers-contrast: more`) gets the app's stronger contrast until the person has chosen in the app; the choice in the app wins.
4. **A salary sheet's download address after signing in** leads to an empty page, since the way back drops its query. It leads to that month's page.
5. **The assistants' review sheet on paper from the dark theme** has a black edge: `LightOnPaper`, as other papers have.

**The frame is being changed beside you:** `components/shell` is `feat/vs-shell`'s until it merges. Take that branch in for points 1 to 3 once the lead says so; the table of point 1, and 4 and 5, need nothing of it.

**Tests first, seen to fail:** two tabs in one browser context, with and without unsaved work, on the computer and the phone; a tab that slept; each write of the table; a link with no signal, then with it again.

**Not here:** the guard on each area's forms (New lead first). It is each area's.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-two-tabs <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-two-tabs blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 24-12-2026, seat 12 (cloud): the early check

#### Writes that did land in the wrong company
Each was seen on real Postgres through the real action or route (`apps/web/tests/two-tabs.test.ts`, seven cases failed before the mend), with a person of companies 1 and 2 whose roles are rows of the database. All are mended on this branch.

| Weight | Write | What happened |
|---|---|---|
| **High** | A person's roles, `admin.user.role.set` (`apps/web/src/actions/admin.ts:104`, `set-user-roles.ts:58`) | The form was opened for company 1 and showed the one role there. The person was then given a role in company 2, and the cookie said all companies. The save took the role in company 2 away without a word: the command replaces the roles in every company in view. |
| **High** | Ask the Business, `POST /api/v1/ask` | A question asked on a page of company 1 was answered from company 2's records and kept under company 2. |
| Medium | Talk to Shakti, `POST /api/v1/voice/session` | The same way in: the session took the companies of the cookie (`sessions.ts:79`). The trial was written with the mend, so this one was read in the code before it, not seen to land. |
| Medium | Feedback, `sendFeedback` (`help.ts`, `principal.entityIds[0]`) | Kept under company 2, whose Executives are told. After the role in company 1 was taken away, the same. |
| Low | Mark all notices read | Marked company 2's notices read, which the list never showed. |
| Low | The role guide, `requestGuide` | The file was filed under company 2. |

No write of money, stock, an order or a consent landed in the wrong company.

#### The table
The registry holds **454** commands; all were looked at. `packages/domain/tests/security/company-of-a-write.test.ts` sends each from a form of company 1 (with company 1's own records where the fixture has them) while company 2 is in view. "Before" is what the first run of it gave, without the mend.

| Group | Commands | Where the company comes from | Opened for 1, sent with 2 in view, before | After the role in 1 was taken away | Now |
|---|---|---|---|---|---|
| Money, stock, orders, consent, customers and the rest that name their company | 257 | the form's `entityId`; the action narrows the request to it or the handler checks it (`requireEntity`, `assertEntityInScope`) | all refused, nothing written: 250 tried with a whole input, 7 more once they had one | refused, the same way | refused, `company_changed`. The sentence before was "You don't have access to this. Ask your manager" |
| Of one record: pipelines and stages 5, tag, referral code, price and price lists 3, stock counts 5, purchase orders 6, goods received 2, reorder rule, supplier quote withdrawn, employees 2, leave 5, attendance corrections 4 and review, phone and sign-in 2, team members 4, vault file, conversation deleted, dead letter, voice proposal confirmed or discarded 2 | 48 | the record's own row, read under row security | refused, nothing written: 43 "not found", 5 "works in a company you are not viewing" | the same | 43 refused with `company_changed`; the 5 of a person's account (suspend, reactivate, end a sign-in, reset the two-step sign-in, clear a lock) keep "This person also works in a company you are not viewing. Switch to all companies and try again.", which is true and names the way |
| Of the whole group: catalogue 7, hubs and bins 6, GST 2, Tally connectors and release 5, group price list, referral commission, role permissions, voice stop, feature switch | 25 | the group; needs every company in view | all refused | refused | refused, `company_changed` |
| Companies chosen in the form: an invitation | 1 | the roles in the form | refused | refused | refused |
| **The companies in view**: roles, all notices, a question, a talk | 4 | the request | **landed** (above) | **landed** | run in the form's own companies, or refused |
| **The view's first company, chosen by the action**: feedback, guide (counted in the 257: the commands name a company) | (2) | `principal.entityIds[0]` | **landed** | **landed** | the form's own company, or refused |
| The supplier list, one for the group: change, archive, contact, item's supplier | 4 | none; the event is filed under the company in view | the test's supplier did not exist: "not found" | | safe: no record of a company |
| Of no company: theme, contrast, own sign-ins 2, saved views 2, notice settings, push 2, notices read by id, live updates, a new supplier, file recheck, queue check, webhook replay | 15 | none | saved, or refused for its own reason; by id a notice out of view is not marked (0 read) | the same | unchanged, and listed with why |
| Sent by no page: the platform's own 98, a talk's own token 2 | 100 | the platform, or the talk's session | no tab sends them | | unchanged |

- **Reads whose answer feeds a write.** Prices, tax, numbers, the pipeline and its stage are read inside the command for the company the form names. To try what a list of the other company can put into a form, the first run also sent every company form for company 2 with company 1's records, both in view: 38 were accepted. 35 of them name no record of a company. The other three (a vault file indexed again or archived, a directive retired) act on the record's own company and file their audit row there.
- **A customers import** may name any company in view, row by row; a row that names none goes to the job's own company (`preview-job.ts:694`).
- **How I know none is left out.** The test walks the registry. A second part reads the source with the scanner of `command-writes.ts`, which now also finds every place that takes a company from the request: 29 places, each listed with why it is safe. A new command, or a new such place, fails until it is listed.
- **In numbers:** looked at 454; safe before 448; landed 6, mended 6; open 0. **On the final test:** 334 are sent by a page for a company (the 331 of the first four rows but `agents.run.record`, which an agent sends, and the four that take the view). 329 are refused with `company_changed`, and 5 with a sentence of their own that already names the way (the second row).

#### The mend
**A form says which companies it was opened for, and the one entry point compares.** `useCommand()` sends `{ key, openedFor }` where it sent the key; `commandOptions()` reads it; `executeCommand()` answers `company_changed` ("This was opened for a company you are not viewing now. Choose that company at the top of the screen, then try again."). The six writes that took the view run in exactly `openedFor`, and are refused when it is not said. The companies sent are only compared: the request context still refuses any that the person does not have in view (tried: a person of one company naming another).
- `openedFor` is taken when the form opens and stays the form's own. So a page drawn again for company 2 around what was typed for company 1 cannot save it into company 2.
- A form opened for company 1 still saves there when all companies are in view.
- A repeat of a save under its key gives its first answer. The sentence does not say "nothing was saved", since a repeat of a save whose answer was lost may follow a change of company.
- **Weighed against it:** refusing every write once the cookie differs (refuses right writes, such as company 1 with all in view); a company field on the six alone (smaller, but the others keep the misleading sentence, a redrawn page stays open, and a new write starts unprotected); binding the company to the address (right in the long run, but every link changes).

#### Points 4 and 5
- **4:** `signInPath()` leads a salary sheet's download back to `/hr/salary-sheets/{month}` (`session-gate.ts`, `DOWNLOAD_OF`). A purchase order's PDF is named by its path alone and still opens. Merges with `feat/vs-public` without a conflict.
- **5:** seen in Chromium: the review sheet printed from the dark theme with background graphics on has an edge of `rgb(18, 18, 18)`, and white after the mend. `LightOnPaper` is on `feat/vs-public` only, so the root is made light by one line in `print-sheet.tsx`; no copy of the component. **Once vs-public is on `main`,** that line gives way to `<LightOnPaper />` in the sheet.

#### Checks (measured so far; the VM's lock is held by another seat's `pnpm test:security`)
| Check | Result |
|---|---|
| Typecheck, all 12 tasks | passed |
| `two-tabs`, `notifications`, `ask-route`, `guide-request`, `actions`, `list-actions` on Postgres | 95 of 96; the one failure was a wrong variable name in the test, mended since; to run again |
| `company-of-a-write` on Postgres, each write that names only its record with a real one of company 1 | 337 of 337 |
| Unit tests of the parts touched | the first run 198 of 199, `opened-for` 4 of 4 after its mend; `session-gate` and `proxy` 20 of 20; `print-sheet` 1 of 1 |
| `pnpm copy-lint`, `pnpm format:check` | clean, before the last edits; to run again |
| Lint of the folders touched | 11 errors, all mended; to run again |
| `check-doc-links.py` | 1 bad link, on `main` before this slice: `docs/runs/phase7/fu-label-files.md` names `docs/status-23-12` |
| `pnpm test:security` in full, all unit tests, build, js-budget, journeys | the suite is running since 01:01 UTC; the rest waits behind it |

Written meanwhile, not part of the early check and not tested yet: the server and stylesheet part of point 3 (one migration: `users.contrast` is empty until the person has chosen; its backfill, tried in a transaction undone after, emptied 43 of 44 people and kept the one who had chosen) and a guard for links pressed with no signal, both outside `components/shell`.

#### Assumptions
- Actions keep the parameter name `idempotencyKey`, though it may now hold the key with the companies: a new name would touch 40 files for nothing a reader gains.
- A bare key still works, for the calls outside the BOS's own screens.

#### For the lead
- Not of this slice, found on the way: two Executives, both viewing all companies, editing one person's roles at the same time: the later save still wins over the earlier one. The role editor has a fingerprint for that; this form has none.
- A signed-in cookie that has ended gives a download address an empty 401 page, not the sign-in page (`file/route.ts`, `pdf/route.ts`).
- Skills loaded: none; the slice adds no command, table or screen.

## Review
