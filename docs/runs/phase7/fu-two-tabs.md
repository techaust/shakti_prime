# The company in two tabs, a link with no signal, and three small ones

| | |
|---|---|
| Branch | `fix/fu-two-tabs` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): which company a person works in |
| Usage | outlined by the lead on the PC, Opus 5.6 at high, 24-12-2026; built by seat 12, then by seat 19 (lane 858), Opus 5.6 at high, 24-12-2026; the fix round by seat 11 (lane 1092), Opus 5.6 at high, 25-12-2026; the join by seat 11 (lane 1209), the same |
| State | the fix round is done and looked at by seat 14, who lets it go to `main` with the join; joined with `join/two` at 0d671aee7 by seat 11 (lane 1209) |
| Next step | the lead: a new database at 54336 and the three suites once unbroken; then into `join/two`, whose later commits (up to b80598ef2 on 25-12-2026) are not in here |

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

### 24-12-2026, seats 12 and 19 (cloud worktree): the early check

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

No write of money, stock or a consent landed in the wrong company through an action or a route.

**A second way in, found by seat 19 and mended: a form that names only its record.** A tab left open on company 1 is drawn again for company 2 when a save in it refreshes the page. If a form outlives that and is handed a record of company 2, the form names no company, so the record's own row decided, and what was typed for company 1 was saved into company 2.
- Sent on real Postgres before the mend, opened for company 1 with a record of company 2: **13 writes landed** (a pipeline renamed, a stage added, a tag archived, leave asked for, adjusted and cancelled, an attendance correction cancelled, a purchase order closed, a supplier's quote withdrawn, a reorder rule removed, a voice proposal confirmed, a conversation deleted, a vault file opened). The rest of the 63 were stopped by the state of the record, so they were not safe for a reason of their own.
- Weight: low today. It was found by sending, and no screen looked at does it: a page of one record turns into "not found", and the lists looked at (pipelines, tags) give each form its record's id as its key, so another record is another form. Nothing held the next screen to that.
- Now the runner reads the companies of the audit rows of what a form changed, and stores nothing when none of them is one the form was opened for (`auditOfForm()` in `execute.ts`). All 63 save nothing, with company 2 in view and with all in view.
- Ten are listed as not held, each with why (`NOT_HELD` in the test): the five on a person's account and a person's phone, which are of no company; an invitation, whose companies are chosen in the form; an event sent again and an order printed again, which carry nothing typed; and the order of stages, which changed nothing in the fixture and is audited per stage when it does.

#### The table
The registry holds **454** commands; all were looked at. `packages/domain/tests/security/company-of-a-write.test.ts` sends each from a form of company 1 (with company 1's own records where the fixture has them) while company 2 is in view. "Before" is what the first run of it gave, without the mend.

| Group | Commands | Where the company comes from | Opened for 1, sent with 2 in view, before | After the role in 1 was taken away | Now |
|---|---|---|---|---|---|
| Money, stock, orders, consent, customers and the rest that name their company | 257 | the form's `entityId`; the action narrows the request to it or the handler checks it (`requireEntity`, `assertEntityInScope`) | all refused, nothing written: 250 tried with a whole input, 7 more once they had one | refused, the same way | refused, `company_changed`. The sentence before was "You don't have access to this. Ask your manager" |
| Of one record: pipelines and stages 5, tag, referral code, price and price lists 3, stock counts 5, purchase orders 6, goods received 2, reorder rule, supplier quote withdrawn, employees 2, leave 5, attendance corrections 4 and review, phone and sign-in 2, team members 4, vault file, conversation deleted, dead letter, voice proposal confirmed or discarded 2 | 48 | the record's own row, read under row security | refused, nothing written: 43 "not found", 5 "works in a company you are not viewing" | the same | 43 refused with `company_changed`; the 5 of a person's account (suspend, reactivate, end a sign-in, reset the two-step sign-in, clear a lock) keep "This person also works in a company you are not viewing. Switch to all companies and try again.", which is true and names the way. With a record of company 2 under a form opened for 1: refused too, `company_changed` (above) |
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
- **In numbers:** looked at 454; landed from a form left as it was 6, mended 6; landed from a form drawn again with the other company's record 13 more, mended 13; open 0. **On the final test:** 334 are sent by a page for a company (the 331 of the first four rows but `agents.run.record`, which an agent sends, and the four that take the view). 329 are refused with `company_changed`, and 5 with a sentence of their own that already names the way (the second row).

#### The mend
**A form says which companies it was opened for, and the one entry point compares.** `useCommand()` sends `{ key, openedFor }` where it sent the key; `commandOptions()` reads it; `executeCommand()` answers `company_changed` ("This was opened for a company you are not viewing now. Choose that company at the top of the screen, then try again."). The six writes that took the view run in exactly `openedFor`, and are refused when it is not said. The companies sent are only compared: the request context still refuses any that the person does not have in view (tried: a person of one company naming another).
- `openedFor` is taken when the form opens and stays the form's own. So a page drawn again for company 2 around what was typed for company 1 cannot save it into company 2.
- A form opened for company 1 still saves there when all companies are in view.
- A repeat of a save under its key gives its first answer. The sentence does not say "nothing was saved", since a repeat of a save whose answer was lost may follow a change of company.
- **Weighed against it:** refusing every write once the cookie differs (refuses right writes, such as company 1 with all in view); a company field on the six alone (smaller, but the others keep the misleading sentence, a redrawn page stays open, and a new write starts unprotected); binding the company to the address (right in the long run, but every link changes).

#### Points 4 and 5
- **4:** `signInPath()` leads a salary sheet's download back to `/hr/salary-sheets/{month}` (`session-gate.ts`, `DOWNLOAD_OF`). A purchase order's PDF is named by its path alone and still opens. Merges with `feat/vs-public` without a conflict.
- **5:** seen in Chromium: the review sheet printed from the dark theme with background graphics on has an edge of `rgb(18, 18, 18)`, and white after the mend. `LightOnPaper` is on `feat/vs-public` only, so the root is made light by one line in `print-sheet.tsx`; no copy of the component. **Once vs-public is on `main`,** that line gives way to `<LightOnPaper />` in the sheet.

#### The migration: `users.contrast` is empty until the person has chosen
Not asked for the early check, but on the branch since it began, so checked with it.
- It drops the default and the "not null" of `users.contrast`, and empties it for everyone whose audit trail has no successful `profile.contrast.set`. No table, policy, grant or definer changes; `users_contrast_check` stays and still refuses another word.
- Tried on real Postgres in a transaction undone after, with six people as the table stood before: never chose, refused, changed only the theme, or suspended by another person: empty; chose standard, chose high: kept. A new person starts empty.
- The migrator reads `audit_logs` past row security (`migrate.ts` refuses to start otherwise), so no choice is lost to a hidden row.
- **Order of a release:** code from before this slice reads an empty contrast as a fault and lets nobody in. Nothing is deployed, so no such code meets it; if that changes before the merge, the code goes out one release before the migration (DATABASE §8 step 4).
- **Its number, 0455, is taken on other branches** and the prep renumbers it: `0455_fu_teams` (`fix/fu-teams`, and with it `feat/vs-shell`, `feat/vs-labels-mail`, `feat/vs-leads`, `feat/vs-money`, `feat/vs-people`, `feat/vs-projects`, `feat/vs-visits`, `fix/fu-customers-across`, `fix/fu-stock-lists`, `fix/fu-team-day`), `0455_fu_missing_papers_project_check` (`fix/fu-missing-papers`), `0455_vs_buying_import_discard`, `0455_vs_leads_chats_index` (`feat/vs-customers`), `0455_vs_stock_dispatch_find_rls` (`feat/vs-stock`, `feat/vs-returns`), `0455_dealer_order_credit_rls` (`feat/vs-sales`), `0455_fu_calls_lists_imports`, `0455_fu_erase_own`, `0455_fu_leave_cancel` and `0455_fu_visit_cancelled`. None of them touches `users.contrast`.

#### Checks (seat 19, on the present commit)
| Check | Result |
|---|---|
| `company-of-a-write` and `set-contrast` on Postgres | 405 of 405; seen to fail before the second mend: 20 of the 73 forms drawn again, 7 of them now among the ten not held |
| `two-tabs`, `notifications`, `ask-route`, `guide-request`, `actions`, `list-actions` on Postgres | 96 of 96 |
| Typecheck, all 12 tasks | passed |
| Lint of every folder touched, one at a time | clean. All folders in one run went past 4.6 GB of memory and yet ended with code 0, so that run was not counted |
| Unit tests | domain 4,423, web 2,798 (1 skipped, as on `main`), db 240, contracts 382, tokens 210, ui 253: all pass. `refusal-coverage` first failed because `two-tabs` now gives the two "mark read" commands their other-company case; their two written excuses are taken out, as that test asks |
| `pnpm db:generate`, `pnpm db:docs` | nothing to change |
| `pnpm build`, `js-budget` | passed; all 137 pages within budget |
| `pnpm copy-lint`, `pnpm format:check` | clean |
| `check-doc-links.py` | 1 bad link, on `main` before this slice: `docs/runs/phase7/fu-label-files.md` names a branch as if it were a path |
| `pnpm test:security` in full, each suite on a fresh database | run by the seat session on `37cdab0fa`: db 3,898 in 120 files, domain 3,702 in 202, web 872 passed and 3 skipped in 78; none failed |
| Journeys and pictures | not run: they come with the frame's part |

Also on the branch, not part of the early check: the server and stylesheet part of point 3, and the guard for a link pressed with no signal (point 2), both outside `components/shell`; their journeys (`two-tabs.spec.ts`, `profile.spec.ts`) have not run.

#### Assumptions
- Actions keep the parameter name `idempotencyKey`, though it may now hold the key with the companies: a new name would touch 40 files for nothing a reader gains.
- A bare key still works, for the calls outside the BOS's own screens.

- Someone whose role in the form's company was taken away reads the same sentence, though they can no longer choose that company; the refusal does not know why the company left the view.
- A form opened for company 1 whose save changes records of company 1 and of another company with it (a customer both share) is stored: one record of its own company is enough.

#### For the lead
- **The contrast migration's place in a release:** code from before this slice cannot read an empty contrast and would let nobody sign in. Nothing is deployed, so nothing meets it now; once something is, the code goes out one release before the migration.
- **The number 0455 is taken** on many other branches (listed under "The migration"); `0455_fu_teams` is the main one, and `feat/vs-shell` carries it. The migration is renumbered after the last one when that branch is taken in.
- **What the new guard refuses, and what it lets pass:** a write is refused when *every* company record it changed is of a company the form was not opened for. A write that changes a record of the form's company and one of another passes. That is right, because some writes belong to several companies by design (a customer two companies share, an import whose rows name their companies), and one record of its own company shows the form was sent where it was meant to go; the request context still refuses any company the person does not have in view. What it cannot catch is a form that changes its own company's record and, by a mistake of the page, another company's with it.
- **Ten commands are not held by that guard:** suspend, reactivate, end a sign-in, reset the two-step sign-in, clear a lock and revoke a phone (a person's account and phone are of no company); the invitation (its companies are chosen in the form); an event sent again and an order printed again (nothing typed goes with them); and the order of stages (nothing moved in the trial; a stage that moves is audited, and so held).
- After the early check, still to build: point 1 in the frame (the tab that hears of the change, and the choice when something is unsaved), the switch of point 3, and every journey. A person who has not chosen, on a device set to more contrast, sees the stronger contrast while the profile's switch says off (`theme.tsx`, `ContrastSwitch`): it is to show what the device gives.
- Not of this slice, found on the way: two Executives, both viewing all companies, editing one person's roles at the same time: the later save still wins over the earlier one. The role editor has a fingerprint for that; this form has none.
- A signed-in cookie that has ended gives a download address an empty 401 page, not the sign-in page (`file/route.ts`, `pdf/route.ts`).
- Skills loaded: none; the slice adds no command, table or screen.

### 24-12-2026, the lead: the early check is approved, go on

1. The migration, the guard and its ten exceptions stand, each for the reason given. The names `idempotencyKey` and the bare key stay.
2. **Go on with the frame's part:** `feat/vs-shell` is built and reviewed, only its pictures are still being made; it is on this branch, take its newest in. Point 1 (the tab that hears of the change, and the choice when something is unsaved), the switch of point 3 (it shows what the device gives until the person has chosen), and every journey. `feat/vs-shell-panels` works in the same frame: touch the switcher, the banner and the profile's switch, not the bell, Help or the search.
3. **The two finds outside this slice belong here after all, since both are about two places at once:** the form for a person's roles gets the fingerprint the role editor has, so that a second save says what changed meanwhile; and a download opened after the sign-in ended leads to the sign-in page and back, never to an empty page.
4. Report `done` with the journeys, and the pictures that change.

### 24-12-2026, seat 19 (cloud worktree, lane 902): the frame's part, done

`main` (at #485) and `feat/vs-shell`'s newest are taken in. The contrast migration is now `0472_contrast_until_chosen`, after `0471_fu_team_day_rls`; it is the same migration as the one the lead read as 0455.

#### Point 1: a tab hears of the company chosen in another one
- **Hearing:** `company-tabs.ts` tells and listens (`BroadcastChannel`); a tab also looks when it comes back to the front, when Back brings a page as it stood, and when a save is refused for the company. A message only says "look": the answer is asked of the server (`companyInView()` in `actions/company.ts`, which does not extend the sign-in), since the cookie is the truth and no script can read it.
- **Nothing in hand:** the tab loads its page again in the company now chosen, with the filters that still make sense there (`addressAfterSwitch()`). It is loaded and not only drawn again, because a list or a form would keep what it holds of the company left. It never names two companies. Where the address stays the same the person comes back to where they were reading, also on a list that comes a moment after the page (`reading-place.ts`).
- **Work in hand:** the tab stays and asks "Another tab now shows Shakti Motor Pumps". **Go on here** (it has the focus; Escape means the same) puts this tab's company back for every tab (`stayInCompany()`, a company the person holds a role in only) and leaves the page as it is. **Change this tab** goes through `askBeforeLeaving()`, so a guarded page asks its own question first and "Keep editing" loses nothing.
- **What counts as work in hand** (`work-in-hand.ts`): what a screen guards; a field that holds something else than when the person came to it, also where the form no longer shows it; an open dialog; a live talk (`keepTab()` in `voice-screen.tsx`). A search or a filter does not count when the page's address holds it, since the page opens with it again; one the address does not hold does count, as an item looked for in a form. In doubt it asks. So a form no area guards yet is safe here too.
- **A question and not a band on the page:** most forms stand in a dialog, and over an open dialog nothing outside it can be pressed, so a band would show the two ways and let nobody take them.
- **When it comes:** neither the question nor the new page comes while the person is pressing, typing or scrolling; it waits until they have paused for 1.5 seconds (`pause.ts`). A tab at the back with work in hand asks only once it is at the front.
- **A hurried key:** a key pressed in the question's first 0.7 seconds was meant for the page. The question goes away at once, the key lands where the focus was, and the question comes again at the next pause (`first-moment.ts`). Escape and a press of "Change this tab" do nothing in that moment.
- One company: `OtherTabCompany` draws nothing, listens to nothing and asks nothing.

#### Point 2: one way out that was still open
"Leave" in a guarded page's own question went on to the link with no signal, and the browser's error page took the place of the work. The page now stays, says that there is no signal, and stays guarded (`useNoSignal()` in `no-signal.tsx`, `use-leave-guard.tsx`).

#### Point 3: the switch
Until a contrast is chosen the switch shows what the device asks for, on the profile and in the person's menu, and changes with it; nothing is saved or written to the cookie. From the first press on, the choice wins. A first choice that cannot be saved goes back to following the device.

#### The two finds
- **A person's roles changed meanwhile:** the form sends the roles and teams it was filled in from (`rolesRead`, required by the action), and `admin.user.role.set` compares them after its lock and refuses with `user_roles_changed_meanwhile`. Nothing is written and nobody signed out. The form then reads the person again and says company by company what was and what is, keeps what was chosen in it, and takes the change over where nothing was chosen; the second press saves. Seen to fail first on Postgres: the second Executive's save went through.
- **A file opened after the sign-in ended:** both addresses that answer a file on the staff pages (a salary sheet, a purchase order's PDF) go to the sign-in page and back, or to the authenticator page (`download-caller.ts`); a test finds any new one. Seen to fail first: both answered an empty 401. Their links no longer ask for a download themselves, since a browser would then have saved the sign-in page as the file; the address answers a download anyway. A file that is not there answers a sentence in place of an empty page.

#### Page weight
The build first put 37 pages over their JavaScript budget. No budget was raised (`js-budget.json` is untouched); what no page waits for now comes after it:
- The question and its hook, the guard for a link with no signal, and the call card that already came late, through one part, `AfterPage` (`screens/after-page.tsx`). With no signal it asks again when the tab comes back to the front. Only the noting of what is typed (`typed-fields.ts`) is there from the start.
- The way back to sign-in (`signInAfter()`, now in `screens/sign-in-after.ts`) is fetched when a sign-in has ended, and no longer by every page with a form. The checks on the address in `session-gate.ts` are unchanged. If the code does not come, the person goes to sign-in without a way back.
- The least room left is on `/calling`: 198.7 kB of 199. A slice that adds to the shell will meet that limit first.

#### Assumptions
- A tab with nothing in hand in front of the person, in a second window, moves too: the company is one for the browser.
- After a form was saved and stays on the page with its words, the tab still asks. Asking once too often was taken over losing work once.
- An order's PDF comes back to the PDF itself after signing in, as its address names it whole; a salary sheet comes back to its month.
- A script that replaces roles without reading them (the demonstration data) leaves `rolesRead` out.

#### Limits
- `navigator.onLine` can say "online" on a network that is dead; the press then gives the browser's own page as before.
- The guard for a link with no signal comes just after the page: a signal lost in that moment gives the browser's own page.
- What a person has chosen by buttons alone, outside a dialog and on a page that guards nothing, is not seen as work in hand.

#### What a tab loses that moves by itself
Kept: the address with its filters, the place on the page, and everything typed, ticked, chosen in a field, guarded or in an open dialog, since then it asks and does not move. Lost, in a second window as in a tab at the back:
- rows added by "Show more", and sections opened or closed, as after any reload;
- a filter that names a person or a record of the company left, as with a switch in the tab itself;
- a choice made by buttons alone, outside a dialog, on a page that guards nothing.

#### The question, looked at
Light and dark, at 1280, 400 and 320 px, each also with text at twice its size: nothing is cut or moves sideways; with twice the text on a phone the question scrolls inside itself. "Change this tab" is in the danger colour, as "Leave" is in the page's own question, since what is not saved does not come back. By keyboard: the focus is on "Go on here", Tab stays inside, and afterwards the focus is back in the box with the cursor where it was. A Space and three letters pressed as it appeared went into the box and answered nothing. A screen reader is told an alert dialog with its title and its whole sentence, and the page behind is hidden from it.

#### Pictures that change
None is expected, and none is new: no page looks different as it opens. The seed now leaves the contrast unchosen, which looks the same on a device that asks for nothing. The question, the list of changes in Change roles and the switch on a device set to more contrast are in no picture.

#### Checks
Run in the cloud worktree, through the lock, on a480d7b11 unless a line says otherwise. The coordinator ran the three suites whole and 14 specs with their pictures on 66b1db980; what they found is mended below, and the web suite, `shadow-pack` and `public` ran again on bd0b9c488. Nothing under `packages` changed between the two.

| Check | Result |
|---|---|
| Typecheck, all 12 workspaces | passed before the last changes; `web` again on the last code, `@shakti/domain` after its own last change |
| Lint of the folders changed | clean, `apps/web/e2e` included; the whole repository in one run: not run |
| Unit tests, `web` | 3,523 passed, 1 skipped |
| Unit tests, contracts, domain, db, tokens, ui | 382, 4,455, 249, 219 and 253 passed, before the last changes to the roles' command |
| Postgres, domain: `admin-users`, `company-of-a-write` | 423 passed |
| Postgres, domain: `teams` with those two | 443 passed, before the last type change in the roles' command |
| Postgres, web: `two-tabs`, `actions` | 63 passed |
| Postgres, web: `auth-actions`, `field-push`, `mobile-auth` with those two | 164 passed, on an earlier commit of this part |
| Build and `js-budget` | passed, every page in its budget |
| `copy-lint`, `format:check` | passed |
| Document links | one bad link, in `fu-label-files.md`, on `main` before this slice |
| The db suite whole, by the coordinator, on 66b1db980 | 3,963 passed (122 files) |
| The domain suite whole, the same | 4,045 passed (215 files) |
| The web suite whole, the same | 931 passed, 3 skipped, 2 failed (81 files): the order's PDF asked for signed out, below |
| Postgres, web: `phase3-isolation`, `purchase-order-render`, on the mend | 15 passed |
| `two-tabs` (11 journeys), computer and phone, no second try | all passed; the reading place six times over as well |
| `profile`, `teams`, `leave-guard`, computer and phone | passed on ddfc3b804, before the last change to the reading place |
| `session`, `salary-sheet`, `roles`, `calling`, `ask`, `voice`, `voice-command`, computer | passed on ddfc3b804 |
| `purchase-orders`, computer | passed in the whole run; on ddfc3b804 two failed, sending and receiving an order, which a database allows once; they passed on a fresh one in the coordinator's run on 66b1db980 |
| Every journey, computer, without comparing pictures | on 9badd0d3a: 695 passed, 12 skipped, 6 failed. The six were this slice's own new journeys, mended since |
| `two-tabs` with the listener off | 8 journeys fail as they should: no question, no move. A ninth failed on the daily cap for feedback, which the runs had used up |
| "Waits until the person has stopped typing", with the wait and the first moment off | fails as it should: a letter and a space of the name are lost |
| The web suite whole, by the coordinator, on bd0b9c488, a fresh database | 933 passed, 3 skipped (81 files) |
| 14 specs in the Linux image with their pictures, by the coordinator, on 66b1db980 | light 134 passed, 10 skipped; dark 133 passed, 1 failed, 10 skipped; phone 136 passed, 1 failed, 7 skipped. Both failures are `shadow-pack.spec.ts:34`, below |
| `shadow-pack` and `public`, dark, light and phone, on the mend, without comparing pictures | passed |
| `shadow-pack` and `public` in the Linux image with their pictures, by the coordinator, on bd0b9c488, a fresh database each | light 42 passed; dark 42 passed, the print from dark among them; phone 41 passed, 1 failed: only the two pictures that are newer on `main`, below |

What the browser found, mended since: the question took a key meant for the form; an item looked for in a form did not count as work; the reading place was lost while a list was still coming; the seed gave everybody a chosen contrast; the feedback journeys shared one person's daily cap with `help.spec.ts` and are now the Executive's.

#### What the whole runs found
- **The order's PDF, signed out:** two tests on Postgres still expected the empty 401. They now ask for the exact address of the sign-in page with the way back, the same for a printed order, a draft and an order that never was, and that no stored file is read. In `phase3-isolation` the sweep over every role stood behind that line, so it had not run; it runs again and passes. `downloads-signed-out.test.ts` now also checks, for both downloads, that no query, command or file store is reached. No document or comment still says 401 for either.
- **Paper from a dark screen, a fault of `main` as well:** the theme script (`next-themes`) writes `color-scheme: dark` into the style of `<html>` itself, and no selector wins against that. So the line in `LightOnPaper` (on `main`: the privacy notice, the backup codes) and the one this slice had put into the review sheet did nothing in a dark theme. The scheme is now `!important`, in `LightOnPaper` alone, and the review sheet uses that part in place of tokens of its own.
  - What was seen, in PDFs Chromium made of both pages from a dark screen: with background graphics on, a black band round the paper, the text on white and readable; with them off, all white. The privacy notice has the band only where the printer's margins are set, the review sheet always, as it sets its own. With the mend all are white. The backup codes use the same part and were not printed; no printer and no other browser was tried.
  - What catches it: `public.spec.ts` now reads the root's scheme on paper in every project, and `shadow-pack.spec.ts` reads it in the dark project. The unit tests read only the rule's words. The check in `shadow-pack` was new in this slice and had been run in light and on the phone alone.
- **Phone pictures `concierge-review` and `concierge-review-print`:** not of this slice. The run's pictures equal `main`'s newer ones, which this branch does not hold; the difference goes when `main` is taken in. No picture was changed.

#### For the lead
- **A fault of `main`, mended here:** `LightOnPaper` does not make the root light in a dark theme, so the privacy notice prints a black band round the paper from a dark screen with background graphics on and margins set.
- **The join takes `main`'s newer pictures** `concierge-review` and `concierge-review-print` (phone). None was remade here.
- **Migration `0472_contrast_until_chosen`** is to be renumbered after `main`'s last one. The release order named in the early check stands: once something is deployed, the code goes out one release before it.
- **`/calling` stands at 198.7 of 199 kB.** `feat/vs-shell-panels` works in the same frame and may go over when the two meet.
- **What a tab loses that moves by itself** is listed above: rows added by "Show more", which sections were open, a filter of the company left, and a choice made by buttons alone on a page that guards nothing.
- **Two early-check points are closed:** the later save of a person's roles, and the empty 401 of a download.
- **Not run:** the lint of the whole repository in one run; the `web` unit tests whole on the last commits (`src/app` and `src/components` ran); every journey on the last code (the computer's ran whole on 9badd0d3a, the phone's and dark's never whole); Lighthouse; a screen reader (only what the browser hands to one was read); a real printer, the print dialog, the backup codes on paper; a browser other than Chromium; a real phone.

#### For the reviewer
- **`auditOfForm()`** in `packages/domain/src/command/execute.ts`: a write is refused when every company record it changed is of a company the form was not opened for. Ten commands are not held by it, each with its reason in the early check.
- **`rolesRead`**: required by the action, optional in the command, which compares after its lock.
- **What counts as work in hand** (`work-in-hand.ts`), since what it misses is lost when the tab moves; and the wait and the first moment of the question (`pause.ts`, `first-moment.ts`).
- **`useCommand()` fetches the way back to sign-in only when a sign-in has ended** (`screens/sign-in-after.ts`; the import line changed in ask, voice, the picture viewer and the held actions). If that code does not come, the person goes to sign-in without a way back.
- **`downloadCaller()`**: only the path goes into the way back, never the query, and nothing is read before it.

#### Skills
Loaded: none this time either; the slice adds no table and no command (one command gained an optional field).

### 25-12-2026, the lead: the review's findings, ruled

**1 to 8** are mended before the merge, 1, 2 and 4 each with a test that fails without it:

- **1:** a page drawn for another company than the frame's is not shown under the old name: the frame compares the company the page was drawn for with its own and shows its waiting state until both agree.
- **2:** a file on its way counts as work in hand, wherever the uploader stands, until its answer is there.
- **3:** the joins: this slice gives the 0.2 to 0.3 kB back on `/calling`, an order's page, `/settings/notifications` and `/admin/teams` by loading the question before leaving later. No limit is raised.
- **5:** send `openedFor` from there too; the sentence in SECURITY stays.
- **9** is a slice of its own (`fu-other-person`): a form says whose it is, as it now says for which company. Not here.

Take `main` in first. Then `report: fu-two-tabs fixes`; seat 14 checks.

### 25-12-2026, seat 11 (lane 1092): the fix round

`main` is taken in twice by a merge commit: at dc077ccf3 (#494), then at **f89d5d880 (#492)**, the last. The migration is `0479_contrast_until_chosen`, after `main`'s 0478; `db:generate` finds nothing. `feat/vs-shell-panels` is not in.

#### What was mended
| Finding | Mend |
|---|---|
| 1 | Every page says which companies it was drawn for (`DrawnFor`, which `Page` brings) and the frame compares (`InViewOnly`). When they differ the page is not drawn, a waiting page stands there, and the tab opens the address again at once; with something in hand it asks. A question to the server that got no answer is asked again when the signal is back. |
| 2 | `Uploader` marks itself while a file is on its way or uploaded (`data-holds-file`), and `workInHand()` reads the mark, so it holds wherever an uploader stands. |
| 3 | See "Weight". |
| 4 | A refusal for the company has the tab look after a question on Ask or in place of a talk, a talk, an upload, a paper or file opened, a dial, a recording and "Taking new leads" (`lookIfChanged()`). |
| 5 | Those writes send `openedFor` too (`useSentWith()`, `useSendFile()`), as do the stock report, the salary sheet's file and a voice proposal. Five writes read something before their command, and that read answered "You don't have access": they now say that the company changed (`asItsCommandSays()`). |
| 6 | The search box says that there is no signal and stays. |
| 7 | A case for each of the four. |
| 8 | The scan reads a company taken apart from the request. No command does so. |

**How 1 behaves.** An ordinary press of a link never waits and loads nothing again, for a person of two companies and for one of one (`InViewOnly` is not even drawn for the latter); a journey looks at every frame of three presses and a Back. A tab that heard nothing, a line 2.5 seconds slow, a question that got no answer until the signal was back, and Back and Forward afterwards: the second company's lead never stood under the first one's name. The page that waits is a grey block, for as long as the tab takes to load.

**Tests that fail without the mend.** 14 mends taken out one at a time on e1d9f833e, each noticed by a unit test: seven of 1, one of 2, one of 4, one of 5, one of 6, three of 7. For 1 also in the browser, on 34c3181d4: on a build that shows every page, two of its three journeys fail (the old name stays over the other company's page). The first form of those journeys proved nothing, since the person they used sees no lead of the second company; they are an Executive's now and look for a lead that is there.

**The provider.** Without `CompaniesInViewProvider` round the whole frame a source test fails (`drawn-for.test.ts`), and every page of a person of several companies now waits, so no journey of theirs passes. The same test finds a page that does not say which companies it was drawn for: it named four that came with #492. The guard's own list named one place of #492 that takes the companies from the request: the count of what confirming a Tally check would do. It only reads, for a check of the company the form names, and stands in the list with that reason. `bare-keys.test.ts` finds a screen that sends a key without the companies, and an action that drops them.

#### Weight
First load, gzip, kB; `main` is f89d5d880, built here the same way.

| Page | `main` | After the merge | With the mends of 1, 2, 4, 5 | Now | Limit |
|---|---|---|---|---|---|
| `/calling` | 198.7 | 198.9 | 199.3 | 198.8 | 199 |
| An order's page | 211.4 | 210.7 | 211.9 | 211.4 | 212 |
| `/settings/notifications` | 183.8 | 184.0 | 184.4 | 183.8 | 188 |
| `/admin/teams` | 209.1 | 210.0 (over) | 207.7 | 207.2 | 210 |
| `/converting` | 201.1 | 201.3 | 201.7 | 201.2 | 202 |
| `/converters` | 206.5 | | 204.3 | 203.8 | 210 |

"After the merge" was weighed at #494, the other columns with #492. Of 153 pages 85 are at `main`'s weight or under it, 25 are 0.1 over and 43 more; the most are `/admin/users` 0.6 and `/voice` 0.5. No limit is raised. What comes later now, or once:
- the notice that there is no signal, which every guarded form carried: the guard tells the late part by an event;
- the theme and the contrast saved on another device, which are followed right after the page and not with it (the first paint has this device's own);
- the way back to sign-in, also for pages with a picture;
- moving a person's leads in a file of its own (`move-leads.tsx`), so that Teams and the converters no longer carry the other dialogs of a person.

**Against the lower limits of `feat/vs-shell-panels`** (`/calling` 196, `/converting` 200, an order's page 208): this slice adds 0.1, 0.1 and 0.0 to whatever that branch weighs on this `main`. The two were not built together.

#### Decisions
- **An uploaded file still shown by its uploader counts as work in hand too**, not only until its answer is there: on the import page and in a quality check it is not used yet, and would be lost.
- **One test's statement changed:** `first-load.test.ts` said that the theme's follower is in the first load. It now says that it is not, that the layout brings it after the page, and what that part holds.
- **A dial, an opening and a download keep no key:** `unkeyedOptions()` takes the companies and leaves the key out, as those actions had it.
- `openDocument` and the like take what the screen sends as a last argument; a caller that leaves it out works as before.

#### Checks
The code last changed in 22b10d4dc. After it only a test changed: two lines of the guard's list, in 4c3954655. "Final" is that code with that line (3ccf7c481 and 012bbfd97 hold the same).

| Check | On | Result |
|---|---|---|
| The full security suite, one unbroken run on the new, empty 54336 | final, 3ccf7c481 | db 3,986 passed (124 files), domain 4,457 (226), web 1,064 passed and 3 skipped (86) |
| Typecheck, all workspaces | final | passed |
| Lint, the whole repository | 22b10d4dc | clean; the folder of the changed test again on the final code |
| `format:check`, `copy-lint`, `db:generate`, `db:docs`, `machines:docs` | final | clean, nothing to change |
| Unit tests, all workspaces | 9fb37d11a, the code of 22b10d4dc | web 4,130 passed and 1 skipped, domain 4,590, contracts 392, db 249, tokens 219, ui 276, tally-connector 151 and 1 skipped, voice-agent 72, voice 51, copy-lint 20 |
| Build and `js-budget` | 22b10d4dc | passed, all 153 pages in their limits |
| Journeys of 42 specs, computer, light, no second try | 516bc5aa5, the final code | 336 passed, 12 skipped |
| The same, phone | d7e4def78, the final code | 338 passed, 10 skipped |
| The same, computer, dark | d7e4def78, the final code | 332 passed, 14 skipped, 2 failed: the feedback's daily limit, below |
| `two-tabs` (17 journeys), dark, on the new, empty 54331 | final, 012bbfd97 | all passed |
| Document links | final | one bad link, in `fu-label-files.md`, `main`'s own |

The 42 specs are the slice's own and those of the screens the merge and the mends touch. Every `passed` of the journeys holds the 28 sign-ins.

**The two failures in the dark project.** Both wait for "Your feedback was sent", and the page said "You've sent as much feedback as you can today": the Executive may send ten messages a day, the slice's journeys send two a run, and it was the sixth run of the day on that database. In CI each job has a database of its own and sends two, or four when both are tried again, so the journeys stay as they are.

**What the runs before the last one found.** The first whole suite failed at the guard's list (above). Later runs on the same, used database failed once in `fail-closed` (it counts every agent there is), `leave-withdrawal` and `inbox-rights`; all three pass in the unbroken run on the empty one, so they are what a run before had left.

**Pictures.** No Linux baseline is expected to change, and none was made or compared: no page looks different as it opens. `main`'s newer pictures came with the merge.

**Not checked.** The other journeys; a browser other than Chromium; a real phone; the two branches, this one and `feat/vs-shell-panels`, built together. Finding 1 was tried with a tab that hears nothing, a slow line, a question without an answer, Back and Forward, not with work in hand at the moment the other page comes: that case is a unit test only.

#### For the lead
- **`main` has moved on** (#496, e9314a9c3) and is not taken in: seat 14 looks at this round first, and the join is a lane of its own. It clashes in nine places:
  - `en.json`: both sides' keys.
  - `use-leave-guard.tsx`: keep `noSignal()` from `leaving.ts`, not the hook, or every guarded form carries the notice again.
  - `user-dialogs.tsx`: `MoveLeadsForm` and its two neighbours are in `move-leads.tsx` now; a change of `main`'s to them goes there.
  - `qc-panel.tsx`, gone on `main`: whatever takes its photos uses `useSendFile()`.
  - `users.ts` of the contracts: `rolesRead` stays.
  - `docs/data/data-dictionary.md`, `docs/data/erd.md`: made again.
  - the snapshot of 0479 and the journal: the migration moves after `main`'s last.
  - Pages new on `main` are named by `drawn-for.test.ts`, bare keys by `bare-keys.test.ts`, places that take the companies from the request by the guard's list.
- **A branch that draws its own header in a client screen** no longer builds with `Page`, which now reads the session: it takes `PageLayout` from `page-layout.tsx`, and its page stands `<DrawnFor>` round the screen. A page test draws through `screens/render-page`, which gives the frame.
- **`useHeld()`** has no screen yet. The first one to use it must send the companies with its press; `bare-keys.test.ts` says so in its list.
- `planCall` (how a call would go out) writes a check of the number as the platform, for the company it names. It is a read to the person and sends no companies.

#### Limits
- A tab that hears nothing (it slept, or an old browser) still shows the other company's answers in its search, its notices and the bell's count until it comes back to the front: the ruling is about the page.
- A line that dies without the browser noticing is asked again at the next page or when the tab comes back to the front, not by itself.

#### Skills
Loaded: none; the round adds no table, no command and no screen.

### 25-12-2026, 21:31, the lead: the join, now

A report that names what no compiler would notice: thank you. Seat 14 looks at the round as it stands at `244f4e518`; **do not wait for it.** Every screen area and the menu panels are in `join/two` (`cf86c7920`), so this is the one take: about 70 places clash, twelve of them files that are gone there.
1. **`join/two`'s screens stand.** Your work goes into them anew where a file is gone or rebuilt, by your own rules: `bare-keys`, `drawn-for`, the guard's list and the leave guard's `noSignal()` say which places are open. No old screen comes back.
2. **`layout.tsx`:** `CompaniesInViewProvider` round the whole frame, `NoSignalLater` and `contrast` from here; no `pushKey`, and the scopes of the words from there (`PAGE_WORDS` is gone, a page's own words come by its `layout.tsx`).
3. **`Page`:** its look is in `globals.css` now (`data-action-bar`, `data-action-row`, `page-title`); keep that and your `PageLayout` apart.
4. **`ListFilters` holds a choice with no signal by itself** (`no-signal-hold.ts`), and Leads has a band of its own (`calling/signal`). Your guard, that hold and that band must say it once, not three times.
5. **`usePress()`, `RecordWatch`, `useRecordCommand()` and `seen`** came meanwhile: a press sends its companies through them too, and a repeat under its key gives its first answer as before. Hold that with a test each.
6. The migration goes after `0525`. **No limit is raised:** `/inbox`, `/targets`, `/admin/privacy/[id]`, `/leads/board`, `/leads/new`, `/leads/walk-in` and `/reports/[report]` are over already and with seat 19; say what each of them weighs with yours.
Push after every part that builds. Typecheck, lint, all unit tests, the three suites, your 42 specs, and the ones of Leads, Customers, Sales and Returns. Then `report: fu-two-tabs joined`.

### 25-12-2026, seat 11 (lane 1209): the join with join/two

`join/two` is taken in at **0d671aee7** (#496 of `main` is in it).

#### Where it stands
Kept true with each push. **Taken in:** `join/two` at 0d671aee7, by the merge commit 1d76957c4, and no later one. **Migration:** `0526_contrast_until_chosen`; `db:generate` finds nothing, nothing after 0479 touches the contrast.

**The lead's six points**
| Point | State |
|---|---|
| 1. `join/two`'s screens stand | Done. The eight screens that are gone stay gone. `DrawnFor` stands round every page whose client screen, form or later part draws the header; `PageLayout` in the client screens; the companies go with every press made by hand; the new roles form compares again (`rolesRead`), without which every save of roles would have been refused |
| 2. `layout.tsx` | Done |
| 3. `Page` | Done: `join/two`'s look in `page-layout.tsx`, `page.tsx` is `DrawnFor` round it |
| 4. One voice for no signal | Done: each of the three keeps what is its own (what stands there may be old, the list changes by itself, the link stays), and whoever speaks second leaves out that there is no signal: the filters under a page's band (`globals.css`), and the guard where a band or the filters say it. `two-tabs.spec.ts` presses a link and types in the filters with no signal on Leads, and finds it said once; it passes in the three projects |
| 5. `usePress()`, `RecordWatch`, `useRecordCommand()`, `seen` | Done, each held by a test (`press-companies.test.tsx`), with `useHeld()` as well. `usePress()` made text of what `useCommand()` hands it, which is an object now: every press on orders and quotes would have sent one broken key. In `two-tabs.test.ts` a lost press is never answered "nothing was saved" after the company changed, which passes |
| 6. The migration, no limit raised | Done. `join/two` alone, built here the same way, is over on 11 pages; with this slice the same 11 and no other. Kilobytes, `join/two` alone / with this slice / limit: `/calling` 198.4 / 198.6 / 196, `/converting` 200.4 / 200.5 / 200, `/leads/board` 194.1 / 194.2 / 193, `/inbox` 193.5 / 193.7 / 193, `/targets` 189.7 / 189.8 / 189, `/admin/privacy/[id]` 189.7 / 189.8 / 189, `/leads/new` and `/leads/walk-in` 189.0 / 189.2 / 188, `/settings/notifications` 188.0 / 188.2 / 188, `/inventory/returns` 184.1 / 184.4 / 184, `/admin/agents/runs` 183.4 / 183.7 / 183; and `/reports/[report]`, which the lead named, is inside its 195 both ways |

**Seat 14's early findings:** E1 to E5 are mended. E1: `drawn-for.test.ts` follows every import now, `import()` and `.ts` too, and judges by the syntax tree; it named ten more pages than E1 did. E2: `bare-keys.test.ts` finds a write called with nothing beside its input. E3: a read says which companies were in view (`toResult()`), and a list shows an answer of others as a refusal for the company (`useReadHere()`); a dial or a recording, which also come through `useQuery()`, write and so say nothing. E4: the waiting page loads itself again after 5 seconds. E5: such an upload can be tried again. A test each for E3, E4 and E5 is written.

**Seat 14's last word** (03c84661c) asked for a case that fails when `useQuery()` no longer looks after a refused read: it is in `press-companies.test.tsx`. Of its E7 the recording is noticed now too (`bare-keys.test.ts`). E6 and the other four of E7 stay for a follow-up, as it says.

**The mends of the join taken out, one at a time, in a copy:** 16, all noticed by a test. One was silent at first (a typed price without its companies) and has its test now (`price-sheet.test.tsx`).

**Checks since the merge**
| Check | On | Result |
|---|---|---|
| Typecheck, all 12 workspaces; format; copy-lint; `db:generate` | b701ec8e2 | passed, nothing to make; `web` and format again on 85f2e948a |
| `db:docs`, `machines:docs` | 85f2e948a | nothing changed |
| Lint, whole repository | b701ec8e2 | clean; the one test file changed since, alone: clean |
| Unit tests, all workspaces | b701ec8e2 | all passed (`@shakti/domain` 4,945) but 3 of `web`, all in the test file of the commit before; mended, and `web` whole again on 85f2e948a: **6,773 passed, 1 skipped, none failed** |
| Suite `db` | 824005e01 | **4,119 passed** |
| Suite `domain` | 824005e01 | 6,063 passed, 3 failed, in `schedule.test.ts` and `home-work.test.ts`: lists that are asked for their first 50 or 100 rows. All three passed in the first run, on the new database; each run leaves about 300 projects in it, and this was the second. The 9 that failed in the first run pass |
| Suite `web` | 85f2e948a | **1,334 passed, 3 skipped**, run by itself, since the run before stops at `domain` |
| **The three suites unbroken in one run** | | **not had.** It needs a new database at 54336, which I may not make. **One to watch there:** `reports-margins-export.test.ts` "writes no event and no notification" failed once in the first run, on the new database, with one event too many; the row was gone when I looked, alone and in the second run it passes, and I did not find where it came from. This slice touches nothing it reads |
| Build, `js-budget` | 942854bd3 | built; the 11 pages of point 6 over, no other. After it only tests, documents and one comment changed |
| The 42 specs with `returns`, `sales-start`, `lead-page` and `no-signal` (46), light | ca69fb7b0 | 410 passed, 12 failed, 26 skipped, 4 did not run |
| The same, phone | b815ba4b0 | 417 passed, 14 failed, 17 skipped, 4 did not run |
| The same, dark | ae3d4deae | 400 passed, 15 failed, 33 skipped, 4 did not run |
| `teams`, `settings-people`, light | 942854bd3 | `teams` passed; `settings-people` 1 failed, below |

The 42 hold the specs of Leads and Customers; Sales is `sales-start`, with `quotes` and `orders` of the 42. Pictures were not compared, and nothing was tried a second time. The build under test was that of 942854bd3 throughout.

**None of the failures is this slice's.** What was run on `join/two` alone (0d671aee7, built here, same database) is said for each:
| Journey | What stands in its way | On `join/two` alone |
|---|---|---|
| `document-collection` "once a day", `documents` "last four digits only", `handover` "the way to her next call", `help` "prints the role guide", `inventory-home` "each count matches", `sales-start` "why a kit is not offered", `warranty` "the new one that came" | the new screens say or place it otherwise | fails at the same line |
| `reports` "no stock value and no job costs", "tell of no price" | **to look at:** the General Manager's report library is sent the words of the margin report ("Margin share"), and the Store's page of purchase orders holds what the journey takes for a price. No figure was seen | fails at the same line |
| `privacy` "erases a person", "waits for an order under way" | the messages and the History of a customer stand in a part of their own now | not run; read on the page |
| `no-signal` "Customers", `settings-people` "a suspended person's leads" | they look for "Find a customer" and "Line of business", which are gone | not run; read on the page |
| `customers` "records a consent" (phone, dark) | each run leaves a customer of the same name, and the board then shows several | fails |
| `messages` "Answered today" (phone, dark) | the list goes by when the customer last wrote; that was seeded at 23:24, and these runs came after midnight in India. It passed in light, before midnight | passed, where an earlier run had the customer write again |
| `messages` "what they write next" (dark; 3 of 6) | an old "Play", scrolled out of sight in the chat, lies at the height of the search box, and the measure counts it | 9 of 9 passed, with other lengths of the chat |
| `knowledge` "for the whole group" (dark; 1 of 6) | the button was pressed before the page heard it; the journey waits now | passed |

**Three things of `join/two` itself, not mended here, since the files are other slices':**
- **The seed takes its own rows away.** `e2e/setup/home-work.ts` numbers its records with `…e2e8`, as `dispatch-gates-fixtures.ts` does, and clears by that number: the dispatch gate's orders and customers are gone after the first seeding, so `dispatch-gates.spec.ts` finds none, and a second seeding of the same database stops at a panel that is there already (`stock_serial_exists`). `home-work.ts` needs a number of its own; it stands so on `join/two` of 25-12-2026 (b80598ef2) too.
- **The journeys of the table above** that look for what the new screens no longer say.
- **A chat answered today leaves "Answered today" at midnight's edge:** the list goes by the customer's last message, not by the answer, so one written yesterday evening and answered this morning is under neither "Waiting" nor "Answered today".

**How I used the databases:** 54336 for the suites, twice. 54331 for the journeys, one seeding; the second one, begun by mistake, stopped at the panel above after it had given the people new sign-in codes, so I ran the seed through once more with that step skipped, uncommitted and put back.

**For the lead's join:** against `join/two` at b80598ef2 five files clash: `screens/use-command.ts` and its test, `shell/page.tsx`, `shell/page-actions.test.ts` (deleted there, changed here) and `targets/targets-grid.tsx`. In `use-command.ts` keep `useReadHere()`, `keyOf()` and the look in `leaveIfSignedOut()`; in `page.tsx` `DrawnFor` round the layout. `drawn-for.test.ts`, `bare-keys.test.ts` and `company-of-a-write.test.ts` name whatever new screen or write does not say its companies.

**Decisions of my own:** a list's answer for another company is a refusal, not a silent second read, so that nobody reads on in the wrong one; the waiting page waits 5 seconds and never loads itself under an open dialog; the words of `en.json` are `join/two`'s with this slice's 16 and no other change.

**Skills:** none loaded in this lane; the brief names none for it.

**Linux baselines:** this slice changes no picture of its own; the look is `join/two`'s.

## Review

### 25-12-2026, seat 14 (lane 1012)

Reviewed at `44133e094`. **Verdict: nothing critical or high.** No write lands in, or is answered from, a company its form was not opened for. Two medium findings, 1 and 2, are promises of this slice's own first point, so a fix round before the merge is advised; 3 decides how the join with `feat/vs-shell-panels` is made. This seat built `vs-shell-panels`, with another agent.

#### Findings

| # | Weight | Where | What is wrong, and the case | Mend | Evidence |
|---|---|---|---|---|---|
| 1 | medium | `shell/use-other-tab.ts:84` (`look`), `(bos)/layout.tsx` | **The page of one company under the name of the other.** A link pressed before the tab has caught up draws the other company's page inside the old frame. Two windows side by side, the person scrolling in one as the other changes: the customers of Shakti Supreme stood under "Shakti Motor Pumps" for 1.2 seconds. Where the tab's one look at the server got no answer it is not asked again: 20 seconds later, with the signal back, and after the next link, the bar still said Shakti Supreme over a page of Shakti Motor Pumps. A tab that hears nothing does the same until it comes back to the front, also in its search, its notices and the bell's count. Forms opened there are refused, so nothing is saved wrongly. | Keep what was heard: a link pressed while it differs loads the page whole. Ask again when no answer came (on `online`, and at the next page). For a tab that heard nothing, let each page say which company it was drawn for and compare that with the frame. | seen |
| 2 | medium | `screens/work-in-hand.ts:42`, `packages/ui/src/uploader.tsx:198` | **A file on its way is dropped without a question.** The uploader empties its own field at once, so nothing counts as work in hand outside a dialog. On the import page, with one company in view, the tab changed in the middle of an upload and the file was gone. The photos of a quality check stand on a page too (read). The report's limits name only choices made by buttons. | `keepTab()` while a file is on its way or uploaded and not used yet, in `Uploader`'s callers or in one place for all | seen |
| 3 | medium, for the join | `apps/web/js-budget.json` on `feat/vs-shell-panels` | That branch brings three limits down: `/calling` to 196, `/converting` to 200, an order's page to 208 kB. With this slice's 0.2 to 0.3 kB on top, `/calling` and an order's page come to their limit to the tenth, and `/settings/notifications` (187.9 there) and `/admin/teams` (1.1 kB heavier here) go over theirs. | Whoever merges second weighs these four first and gives weight back; no limit goes up | weighed here, added up with that branch's own figures; the two were not built together |
| 4 | low | `ask/ask-screen.tsx` (`fail`), `voice/typed-question.tsx`, `voice/voice-screen.tsx`, `files/send-file.ts` | **No way on after a refusal, in a tab that did not hear.** Only `useCommand()` calls `lookAgain()`. A question is refused with "Choose that company at the top", where that company already stands, and choosing it again does nothing. | Call `lookAgain()` there too | seen for a question and an upload, read for a talk |
| 5 | low | `files/send-file.ts`, `shell/own-presences.ts`, `actions/dialling.ts`, `salary-sheets.ts`, `inventory-reports.ts`, the openings of documents | These writes send no `openedFor`. Each names its company or record, so none lands elsewhere, but the refusal says "You don't have access to this. Ask your manager". SECURITY §3.1 says that every form sends it. | Send it from there, or correct the sentence in SECURITY | seen for an upload, else read |
| 6 | low | `components/screens/no-signal.tsx` | Enter in the search box with no signal still ends on the browser's own error page, as does whatever goes by `router.push()`. Links are held. | `useNoSignal()` in the search box's way out | seen |
| 7 | low | tests | **Four mends can go and nothing notices:** the comparison of the company a form names (`execute.ts`, `companyChanged()`; the audit guard gives the same answer behind it), the companies a talk is for (`voice-screen.tsx`; without them no talk starts, and the journey answers the route itself), `keepTab()` during a talk, and the look when Back brings a page as it stood. | A case each | tried |
| 8 | low | `tests/security/command-writes.ts` (`companyFromRequest`) | The scan does not see a company taken apart from the context (`const { entityIds } = ctx`). No command does so today. | Read binding patterns too | tried |
| 9 | medium, not of this slice | the staff frame | After another person signs in in a second tab, the first tab goes on under the first person's name while its saves are the second's. `main` has it as well (read). | A slice of its own: a form can say whose it is, as it now says for which company | seen |

#### What holds
- **The guard.** Tried on Postgres by a test of my own (not kept): 358 commands, all but the platform's own and a talk's, each sent five ways from a form opened for company 1: left as it was; drawn again for company 2, with that one or both in view; company 1 named with a record of company 2; company 2 named with a record of company 1. After each, every table was read for new rows. 120 reach their end in their own company, among them stock, payment terms, price tiers, quotes, purchase orders, leave, salary, claims, loans, papers and privacy. What was typed for company 1 landed in company 2 nowhere. What did touch company 2 is what the test's lists name.
- **`openedFor`:** missing, empty, widened and stale after a role was taken away are refused; a repeat under its key gives its first answer. The six writes that take the view run in the form's own companies; the feedback's and the guide's old mistake is refused by the runner as well.
- **`NOT_HELD`:** the ten reasons are true. A person's account and phone are of no company, the invitation names its companies, and the event and the order printed again carry nothing typed. A stage that moves is audited with its company (read, not moved).
- **The claim of completeness:** a new command and a new `ctx.entityIds[0]` each fail the test; finding 8 is its one gap.
- **In the browser** (production build, one person of two companies): a tab with nothing in hand follows; the question comes for a half-filled form, an open dialog and a search not yet in the address; a second change while it asks is taken over, and it goes by itself when the company comes back, with what was typed kept. Three tabs and two changes at once end on one company. Back, Forward and a reload afterwards, and Back after a change in the tab itself, show the company the bar names. "Mark all as read" on the other company's notices is refused, and the question follows. The question fits at 1280 px dark and 400 px light. The slice's 11 journeys passed on the computer, without a second try.
- **Signing out in one tab** leaves the other as it is, with what was typed.
- **No signal:** a link of the menu and one in a list stay and say so, and work again after; Back stays in the app.
- **Contrast:** a device set to more shows the stronger one and the menu's switch says on; switched off, that wins in this tab, in another and after a reload.
- **The way back:** eleven addresses made to lead elsewhere all go home; a salary sheet's file comes back to its month, without its query.
- **Paper:** the privacy notice from a dark theme prints on a light root.
- **The migration:** twelve kinds of people, run twice: only a chosen contrast stays, and the second run changes nothing. A new person starts empty, another word is refused.
- **The tests:** 31 mends taken out one at a time. A unit test or a suite notices 23, a journey alone stands for 4 (read), and 4 are finding 7.

#### Weight
First load, gzip, this branch beside the `main` it holds (`eea619dff`), both built here: 0.2 to 0.3 kB more on 86 of 139 pages, 0.4 to 0.6 on 36, and none on the public ones. The most: `/voice` 1.2, `/admin/teams` 1.1, `/ask` 1.0, `/admin/users` 0.9, `/admin/roles/[roleKey]` 0.7. No limit moved.

| Near its limit | Before | Now | Limit |
|---|---|---|---|
| `/calling` | 198.5 | 198.8 | 199 |
| `/admin/teams` | 208.3 | 209.4 | 210 |
| `/admin/roles/[roleKey]` | 184.6 | 185.3 | 186 |
| `/customers/[accountId]` | 192.0 | 192.3 | 193 |
| An order's page | 211.0 | 211.2 | 212 |
| `/settings/payment-terms` | 187.0 | 187.2 | 188 |
| `/converting`, `/inbox`, `/inventory/surplus`, `/settings/lead-sources` | | 0.9 left each | |

On every page from the start: the companies in view, the noting of what is typed, and the small part that asks for the rest. After the page: the no-signal guard for everybody, and the question with its hook for a person of several companies. Only when needed: the way back to sign-in.

#### The joins (`git merge-tree`)
- **`main` (`23547e136`):** five files. `user-dialogs.tsx`: keep both, `read`, `changes` and `fresh` from here and the `null` of `openLeads` from there. The migration goes after `0476`, its snapshot and the two lists of `docs/data` made again. `use-command.ts` joins by itself and keeps `asRead` and `sentWith()`.
- **`feat/vs-shell-panels`:** nine files, the seven its run file names and two documents (`help/hr-people.md`, `08-design-system.md`). To keep by meaning:
  - `layout.tsx`: from here `NoSignalLater`, `CompaniesInViewProvider` round the whole frame, and `contrast` in place of `high`; from there no `pushKey`. **Without the provider nothing fails to compile, and every form sends a bare key:** the guard is off, and feedback, the guide, a question and a talk are refused. Only a journey notices.
  - `profile/page.tsx`, `theme.tsx`: the switches are gone, as there; `useContrastChoice()` stays as here, since the person's menu uses it.
  - `profile.spec.ts`: the two journeys on the device's own contrast move to the person's menu. `first-load.test.ts`: the empty list from there, the longer time from here.
  - `notifications.ts`: both imports, and `openedCompanies` stays the last argument of "mark all". `en.json`: both.

#### Not checked
The three suites whole; the phone and the dark theme beyond the question and the paper; another browser; the change of a person's roles in two tabs in the browser (its command's test fails without the mend); the review sheet and the backup codes on paper; a talk with sound; the weight of the HTML and of what comes after the page; the two branches built together.

### 25-12-2026, seat 14 (lane 1093): check of the fixes

**Early, for the join.** The check of the round itself goes on. Looked at: the round at `6b917488a` (built, in the browser), and the join as pushed at `71578a324` (read, and `drawn-for.test.ts` run over its files by a small script).

| # | Weight | Where | What | Mend |
|---|---|---|---|---|
| E1 | **medium, open in the join** | `orders/new`, `quotes/new`, `hr/incentive-rules/new` and `admin/users` (Invite a person) | **Four pages do not say which company they were drawn for, and no test says so.** Each draws its header in a form without `DrawnFor`, so finding 1 is back on New order and New quote. `drawn-for.test.ts` names eight pages of the catalogue there and none of these: it takes a page as speaking when `<Page` stands anywhere in it, also only for its empty or failed state, it looks at a page's own imports alone (the header of these stands one file further, or behind a `.ts` that loads it), and it skips every page with a `redirect(`: ten in the join, `reports/[report]` and `duplicates` among them. | `<DrawnFor>` round the four forms. The test follows the imports, `import()` and `.ts` too, and looks at a page that redirects as at any other. |
| E2 | low, open in the join | `expenses/claim-editor.tsx`, `make()` | After `expense_claim_lines_differ` the claim is changed by `updateExpenseClaim()` with nothing beside it: no key, no companies. It names its claim and company, so it lands in the right one. `bare-keys.test.ts` looks for a key that is made and does not see a write sent without any. | Send the companies; have the test look for an action that takes `sentWith` and is called without it |
| E3 | **medium, in this round** | "Load more", a sort and a filter that read by an action (`useQuery()`), seen on Leads | **A list goes on with the other company's records under this one's name.** In a tab that did not hear, "Load more" put leads of Shakti Motor Pumps under those of Shakti Supreme in one list, and a sort showed the second company's alone. In a tab that hears, the same for as long as it waits for the person to pause (100 rows, half of them the other company's; gone when it followed). Opening one of them follows rightly. The report's limits name the search, the notices and the bell, not the lists. | In one place for every read: `toResult()` says which companies the request had in view, and `useQuery()` shows an answer of others as `company_changed` and looks. No list needs its own. |

What holds so far, at `6b917488a`: ten links pressed while the person reads, a tab that hears nothing, a look without an answer, Back, Forward, reload, three tabs, a new tab: no page stood under the other's name, each waited 0.1 to 0.3 seconds. An ordinary press never waits and loads once, for a person of one company, of two and of four. With words in the help panel as the other page comes, the tab asks, and both answers end well.

**How long E3 stands, and what a press on such a row does.** Measured in an ordinary tab, frame by frame: after one press of "Load more" the mixed list stood for **1.3 seconds**; for a person who went on scrolling it stood **for as long as they did, 7.3 seconds** in the trial. The tab waits for a pause of 1.5 seconds, so a caller who sorts and scrolls without one keeps the other company's leads under this company's name, and a tab that did not hear keeps them until it comes to the front. **A press on such a row opens the right record under the right name:** the other company's own customer, and the tab goes over to that company (seen in an ordinary tab and in one that did not hear). So the wrong name stands over the list, not over the record that is opened.

**Three more, all low, all seen:**

| # | Where | What | Mend |
|---|---|---|---|
| E4 | `screens/opened-for.tsx` (`InViewOnly`), `screens/after-page.tsx` | **The page that waits can stay.** Its way on is in the late part of the frame. When that code does not come although there is a signal, the grey block stays: 14 seconds and more in the trial, with nothing said, until the person leaves the tab and comes back. | After a few seconds without an answer `InViewOnly` loads the page itself |
| E5 | `files/send-file.ts` (`RETRYABLE`) | **A file whose upload ends while the tab asks is lost after "Go on here".** Its last step is refused for the company, the page says "Choose that company at the top", where it already stands, and there is no "Try again". | `company_changed` into `RETRYABLE` |
| E6 | `screens/leaving.ts` (`noSignal()`) | **No signal in a page's first moment is not said**, below. | Keep the last one unheard, and say it as the listener comes |

**The findings 1 to 8 at `6b917488a`:**
- **1** holds for pages, as above, and not for lists (E3).
- **2** holds: an uploaded photo of a quality check has the tab ask. The import page's file on its way asks too, and is kept but for E5. A file refused for its kind, or whose upload failed, does not hold the tab. Two uploaders at once were not tried.
- **3**: weighed here, all 153 pages inside their limits; `/calling` 198.8, an order's page 211.4, `/settings/notifications` 183.8, `/admin/teams` 207.2, `/converting` 201.2, `/converters` 203.8, as reported.
- **4 and 5** hold: the writes and the mends, below. **6** holds but for E6. **7 and 8** hold: the mends taken out, below.
- `asItsCommandSays()`, by reading, tells nothing of a company: its sentence names none, and it depends only on what the screen sent and what the person has in view.

#### The writes that now send their companies
**A right one passes, one from the other company is refused with the true sentence.** Tried on Postgres through the actions themselves, and in the browser.
- **Right ones, on Postgres, with what the screen sends beside them:** "Taking new leads" and the stock report, with the company alone or both in view and opened for one or both; an upload and its end; a customer's paper, a vault file (shown and saved) and a voice note opened; a salary sheet whose file the store refused once, made again. All pass, and each opening stands in the audit trail as before.
- **Right ones, in the browser:** the journeys of the dial with its recording, documents, the papers waiting, the vault with its recordings, the Inventory home with its report, salary sheets, the handover and the frame, without comparing pictures: 112 passed, 2 failed, neither for the company. "Has all their leads moved" does not find its person, who is past the first page of Team members after my trials on this database. "Nothing in the top bar is cut" measures the bar while the menu beside it still widens: it passed once in three, and its picture is right. The slice does not touch what it measures.
- **From the other company:** all fifteen of `two-tabs.test.ts` answer `company_changed`, the salary sheet's file of a real version too.

#### No signal before the late part has loaded
**The page stays, and nothing is said (E6).** With the late part held back, Enter in the search box closed it and did nothing, in silence; the event had no listener, and nothing was said later either, as the part was there and the signal back. With the part loaded the sentence comes. It takes a signal lost in the first moment of a page, and nothing is lost by it.

#### The mends taken out
Each put back; a unit test or a suite on Postgres had to fail. Where the files that bear on it said nothing, all unit tests of `web` ran.
- **The four of finding 7: all are noticed now**, each by its own case: the company a form names, the companies of a talk, the tab kept during a talk, Back with a page as it stood.
- **Of the new ones 26 are noticed:** the page of another company drawn, not telling the tab, not opened again, not drawn again after "Go on here", looked at late; the question and the late part asked for once the signal is back; the uploader's mark and its reader; the look after a refused question, talk, upload, file and presence; the companies left out of "Taking new leads", of a paper opened, of a dial; `asItsCommandSays()`; the sentence of no signal; the provider round the frame; a page with its own header without `DrawnFor`; a company taken apart in a command.
- **E7, low: eight are noticed by no unit test or suite.** Three stand on a journey (by its title and steps; not run without them): `DrawnFor` comparing nothing, the look after a refused save, and the page's own question before "Change this tab". **Five stand on nothing:** the look after a refused read in `useQuery()`, the look in the queue of waiting papers, the companies of a recording (`play-recording.tsx`: a call without its last argument, which neither `bare-keys` nor the types see), the search box that goes on with no signal, and `unkeyedOptions()` keeping the key it is there to leave out. The first matters most, since the mend of E3 stands on it.
- `drawn-for.test.ts` said nothing either of a page whose `Page` was put away while its import stayed: the same gap as E1.

#### Where it stands
**Done.** E1 to E5 reached seat 11 early and are mended on the branch by its report's commits (`bc327be03`, `f3cbfc1ab`). I read these and ran my own search for pages and writes over them: no page is silent any more, and no write goes without its companies. **I did not try them in the browser.** Open are E6 and E7, both low, for a follow-up; of E7 a case for `useQuery()` belongs with the join.

Not checked: the suites whole, the phone and the dark theme, two uploaders at once, a voice proposal as a right write, and the joined branch built.

**It may go to `main` with the join,** once the join's own checks are green, `two-tabs` among its journeys, and with a case that fails when `useQuery()` no longer looks after a refused read. Nothing I found stands against it.
