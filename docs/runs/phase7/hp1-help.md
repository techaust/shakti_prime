# HP1 In-app help, feedback and the guides per role (Phase 7)

| | |
|---|---|
| Branch | `feat/hp1-help` on GitHub, from `main` `4534c16e` (last migration 0291) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | C ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | briefed 30-11-2026 06:45 UTC; builder on Opus 5.5 at high effort (the seat's own account), stopped blocked and started again on the lead's answer 30-11-2026; done 30-11-2026 on Opus 5.5 at high effort |
| State | fixes done (lane 223) |
| Next step | the lead: re-check, journeys and Linux baselines, integration |

## Brief
Build [phase7 §4 HP1](../../03-roadmap-appendix/phase7.md#4-slices-in-detail) with question 5 as decided. Points settled here:

1. **Help content** is Markdown in the repository, one file per screen under `apps/web/help/` (English, the §11 copy rules). A registry maps each route of `nav.ts` to its file.
   - A test fails when a route in `nav.ts` has no help file.
   - `copy-lint` (or a small check beside it in its own package; no new package) runs the banned-words, placeholder and exclamation rules over the Markdown.
   - Write the help for the screens on `main` now. Screens added later get their help in their own slices: say so in the report for the run files' template.
2. **The panel:** a Help button in the top bar and the `?` key open a side panel with the current screen's help, rendered server-side from the Markdown (no new Markdown package if the repository has one; else stop and report). It works in both themes, with axe in a journey.
3. **Feedback:** a button in the panel files `feedback.submit` (any signed-in person: the route, the text up to a named length, the person). It goes to the Executive's inbox as a notification type of its own (the `notifications_type_check` gains it; carry `main`'s latest list). Audited; no screenshot or file.
4. **Guides per role:** a one-page guide for each role (tele-caller, sales, store, accounts, project, GM, Executive) as a print template (ADR 0009, always light), from the same Markdown, downloadable from the panel by people in that role.
5. The Hinglish training videos are the client's (question 5); nothing in Hinglish here.

Files owned: `apps/web/help/`, the help registry and panel, `feedback.submit` and its notification type, the role guides' template.

Do not touch: screens' own code beyond the top bar's button.

Review checklist: every `nav.ts` route has help; the copy rules hold in the Markdown; feedback is audited and reaches only the Executive; the guides render light.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 7 design](../../03-roadmap-appendix/phase7.md) (§1 to §6, and your slice's lines in §4) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the seven-day push (seats protocol v2, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - the unit tests of each package you touched;
  - `pnpm test:security` when you touched schema, policies, definers, commands or queries;
  - `pnpm copy-lint` when you touched `en.json`;
  - `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply;
  - `pnpm format:check` (Prettier);
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: <slug> <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: <slug> blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0291 on 30-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (from 30-11-2026):** Phase 6's AU1 and Phase 7's DP1, HP1, LT1 and SR1, each on its own seat; the integration queue of Phases 3 to 5 merges meanwhile (J3, H3, FN3, J6, FN4, F4, D2, TC3, J9, TC4), so `main` moves under you: touch no file those slices own, and keep to your own files and the shared registration points.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 30-11-2026, seat (cloud VM, worktree `hp1-help`): blocked
**Question.** Brief point 2 says the panel renders the help "server-side from the Markdown (no new Markdown package if the repository has one; else stop and report)". The repository has none:
- no workspace (`apps/web`, `apps/field`, `apps/tally-connector`, `apps/voice-agent`, `packages/*`, `tools/copy-lint`) lists a Markdown parser or renderer (`marked`, `markdown-it`, `remark`, `micromark`, `react-markdown`, `unified`, `showdown`, `snarkdown`, none);
- the store under `node_modules/.pnpm` holds none either, not even as a transitive dependency (`mammoth` converts Word files to HTML and does not parse Markdown);
- the code's own Markdown handling is limited to reading sections of the documents in tests and the `docs:` generators; nothing renders Markdown to HTML.

Which way should HP1 go?
1. **A small renderer of our own** in `apps/web/src/help/` for a fixed subset (headings `#` to `###`, paragraphs, `-` and `1.` lists, `**bold**`, inline links to app routes only), escaping every character it does not recognise, with unit tests; anything outside the subset fails a test, so the help files stay inside it. No package, no lockfile change. This is the builder's suggestion: the help files are ours, short and reviewed, so a full CommonMark parser is not needed.
2. **The owner approves a package** (for example `marked`), which changes `apps/web/package.json` and `pnpm-lock.yaml`; a lead or the owner adds it, since a builder may not.
3. **The help in a structured form** (a typed TypeScript or JSON file per screen) in place of Markdown, which departs from the design's "Markdown in the repository".

**Done so far.** Nothing beyond reading the brief, the design (phase7 §2 question 5 and §4), `AGENTS.md` and the code: `nav.ts` holds 51 routes, which the help registry will cover. No code is committed.

**Assumptions.** None taken; the brief names this case as a stop.


### 30-11-2026, the lead: answer to the blocked question
Option 1, with one change: the renderer turns the fixed subset into React elements, never an HTML string (no `dangerouslySetInnerHTML`), so nothing in a help file can reach the page as markup. The subset is headings `#` to `###`, paragraphs, `-` and `1.` lists, `**bold**`, and links whose target is an app route from `nav.ts` (any other target fails a test). Text outside the subset fails a unit test over every help file, and the renderer's own tests cover escaping by construction (a `<script>` line renders as text). No package, no lockfile change. The design's "Markdown in the repository" holds. Go on from here to `report: hp1-help done`.

### 30-11-2026, seat (cloud VM, worktree `hp1-help`, Postgres 54332): done
Built from the lead's answer (option 1, React elements). Skills loaded: `add-table` and `add-command` (their checklists, every line checked); the brief names none.

**What was built**
- **Help content:** `apps/web/help/<menu id>.md` for each of the 50 screens of `nav.ts`, `apps/web/help/general.md` for a screen outside the menu, and seven guides in `apps/web/help/guides/` (`tele-caller`, `sales`, `store`, `accounts`, `project`, `general-manager`, `executive`). Each screen's title is its name in the menu. The text comes from the screens' own catalogue sentences and their code; nothing is invented for the client.
- **Reader and registry:** `apps/web/src/help/markdown.ts` reads the subset into a block tree and names every mark outside it. `apps/web/src/help/registry.ts` maps a path to the longest matching menu item (`general` elsewhere) and each staff role to its guide. `apps/web/src/help/content.ts` reads files on the server, only by a registry name.
- **Panel:** `apps/web/src/components/help/help-button.tsx` sits in the top bar (`app-shell.tsx`, one block) and handles the `?` key through `apps/web/src/screens/help.ts`. It opens `help-panel.tsx`, loaded on first use: the screen's help drawn by `help-blocks.tsx` as React elements (no HTML string, no `dangerouslySetInnerHTML`), the role's guide link, and the feedback form. The action is `apps/web/src/actions/help.ts` (`loadHelp`, `sendFeedback`).
- **Feedback:**
  - Contracts in `packages/contracts/src/help.ts`, with the named length `HELP_FEEDBACK_MAX_LENGTH` = 1000.
  - Table `help_feedback`: generated migration 0292 and RLS migration 0293, with `app.notice_feedback_people()`.
  - Permission `help.feedback.read`: Executive only, agent-forbidden, with its seed, its row in SECURITY §3.2 and its labels.
  - Command `help.feedback.submit`: `profile.write` own, people only. Its audit records `helpScreen` and `characters`, not the words. It emits the event `help.feedback.submitted`.
  - The notify worker writes the notice `feedback_received` to the company's active Executives except the sender. `notifications_type_check`, `notification_preferences_type_check` and `notifications_subject_type_check` carry `main`'s latest list plus the new values, `NOT VALID`.
  - The notification centre shows the words, the screen and the sender, which `listNotices` reads under the reader's own policies. The notice links to the screen; a push opens Home.
- **Guides:** `apps/web/src/print/guide-template.ts` prints light through the escaping builder (ADR 0009). The route `apps/web/src/app/(bos)/home/guide/route.ts` prints the caller's own role guide once per process with the shared renderer and downloads it. HR Admin has no guide and gets 404.
- **Copy check:** `tools/copy-lint` checks every `.md` under `apps/web/help` a block at a time (`checkMarkdown`, `markdownDirs`).
- **Registration points:**
  - `en.json`: the `help` namespace, plus `notifications`, `pushAlerts`, `activity`, `adminRoles` and `print.guide`.
  - Events and notify: the event catalogue, the worker registry, `EVENT_JOB_ROUTES` and `notifyInputOf`.
  - Permissions, the testing lists, the fixture and the matrix.
  - Messages and values: the `bos` client namespaces (`help`), and `contract-values` (`HELP_FEEDBACK_MAX_LENGTH`).
  - Config: `next.config.ts` `outputFileTracingIncludes` (the help files with every route, and Chromium and the guides with `/home/guide`).
- **Documents:** the "Built (HP1)" record in `phase7.md` §4; DATABASE §4.1 (the definer) and §6.10 (the table and the notice values); SECURITY §3.2; `pnpm db:docs` regenerated.

**Checks files changed (each needs the owner's `checks-ok`)**
- `apps/web/js-budget.json`: six pages raised by 1 kB each, with reasons, for the shell's Help button and its key: `/inventory/hubs` 247.6, `/admin/integrations` 245.6, `/inventory/serials/[id]` 243.4, `/admin/activity` 241.6, `/calling` 209.2, `/imports/new` 205.2. This is after moving `isTypingTarget` into `screens/keyboard.ts` (re-exported from `screens/calling.ts`), which saved about 0.5 kB.
- Not in the checks list, but changed: `tools/copy-lint/copy-lint.config.json` (`markdownDirs`, and the button keys `sendFeedback` and `downloadGuide`) and `apps/web/next.config.ts`.

**Tests added**
- db security `help-feedback.test.ts`: 6 tests. The role × company matrix and `grants.test.ts` cover the new table.
- domain `tests/commands/help-feedback.test.ts`: 5 tests (refusals, wrong company, validation, the happy path with its audit and event, and the notice reaching only the Executive with its words). `agent-refusals.test.ts` has the new people-only input.
- web unit tests:
  - `help/markdown.test.ts`: 4 tests.
  - `help/registry.test.ts`: 7 tests. Every menu screen has a file, no stray file, every file inside the subset, titles match the menu, guide length, path mapping, role guides.
  - `components/help/help-blocks.test.tsx`: 3 tests (`<script>` renders as text, a `javascript:` link renders as words).
  - `print/guide-template.test.ts`: 3 tests.
  - `screens/help.test.ts`: 3 tests.
  - `contract-values.test.ts`: one more expectation.
- copy-lint `rules.test.ts`: 3 tests. contracts `catalogue.test.ts`: the subscribed list.
- Journeys `apps/web/e2e/help.spec.ts`: 6 tests. Help and `?` with axe on the panel and the snapshot `help-panel`; a help link; the guide download; `?` on Converting staying the workspace's own; HR Admin's panel with no guide and 404; feedback reaching the Executive's centre; each guide printing on one A4 page with the snapshot `print-guide-tele-caller`. `e2e/setup/print-pages.ts` writes the guides' print pages.

**Checks run (this VM)**
- `pnpm test:security`: db 2358 passed (76 files), domain 1814 passed (129), web 550 passed (47). The first run failed only `agent-refusals.test.ts`, before the input was added.
- Unit tests: contracts 347 passed, db 172 passed, domain 3253 passed, web 1362 passed with 1 skipped, copy-lint 20 passed.
- `pnpm typecheck`: clean. `pnpm copy-lint`: "catalogues, templates and help files are clean". `pnpm format:check`: "All matched files use Prettier code style!". `pnpm db:docs`: regenerated.
- `pnpm build`: passed. `pnpm --filter web js-budget`: "Every page is within its budget (87 pages)", after the raises above.
- `pnpm lint`: the first whole run found one error, in `e2e/help.spec.ts`, fixed in `f10ad4645`. The second whole run is clean (exit 0), with `pnpm --filter web typecheck` clean after it.
- `pnpm --filter @shakti/domain machines:docs`: not needed, no machine changed.

**EXPLAIN (ANALYZE), the notice list with the feedback join** (`noticeListSql`, as an Executive of company 3 with 60 feedback notices, limit 21, under RLS):
```
Nested Loop Left Join (actual time=0.197..0.275 rows=21 loops=1)
  ->  Nested Loop Left Join (actual time=0.171..0.195 rows=21 loops=1)  Join Filter: (n.subject_type = 'feedback')
        ->  Limit -> Sort (top-N heapsort) -> Index Scan using notifications_user_created_idx on notifications n (rows=60)
        ->  Index Scan using help_feedback_pkey on help_feedback f (actual time=0.003..0.003 rows=1 loops=21)
              Index Cond: (id = n.subject_id)  Filter: (policy initplan AND entity_id = n.entity_id AND entity_id = ANY (entity_ids))
  ->  Index Scan using principals_pkey on principals pr (rows=1 loops=21)
Planning Time: 12.427 ms   Execution Time: 1.848 ms
```
No new list or search screen; the feedback is read only through this join.

**Not run, or uncertain**
- **Journeys:** none ran. No Playwright browser is installed on this VM, and a seat cannot sign in. The lead runs `e2e/help.spec.ts` and makes its Linux baselines: `help-panel` in each project and `print-guide-tele-caller` on desktop-light.
- **Guide download:** never printed here (no Chromium). The one-page check is the journey's. The unit proxy keeps each guide at most 420 words; the longest is 248.
- **Hosted function size:** Chromium travels with `/home/guide` as it does with the render route. Worth a look on the dev deployment.
- **Document weight:** adding `help` to the `bos` namespaces adds a little to every staff page's HTML. The journeys' document-weight check is not run here.

**Decisions the brief did not settle**
- **Where the words live.** A notice carries no free text by design, so the words live in their own table, read only with a new permission, `help.feedback.read`. They reach the Executive by permission, not by role name (as `order_credit_held` reaches its Executives), and an Executive may grant it to another role.
- **The audit leaves out the words.** It records the screen and the length only, since `audit.read` is wider than the Executive (GM, Accounts).
- **Company of the feedback.** It is filed in the first company the person is viewing. A company is never taken from the browser.
- **Rendering.** The Markdown is read and checked on the server (`loadHelp`). The panel maps the checked block tree to React elements in the browser, rather than the action returning elements. This is robust, and the escaping holds by construction either way.
- **Guides:** separate Markdown files in the same subset and folder, not stitched from the screens' help, so each fits one page.
  - Mapping: Tele-Caller CC is the tele-caller guide; Tele-Caller LC and Sales Team Lead the sales guide; Store and Inventory Managers the store guide; Project Manager and Field Engineer the project guide.
  - HR Admin has none: not in the brief's seven.
- **Guide route.** It lives under `/home/guide`. A top-level `/help` folder would need a messages scope and a layout of its own (`client-namespaces.test.ts`) for a route with no page.
- **The `?` key** yields to a screen that used it (Converting's key list, through `defaultPrevented`), to another open dialog and to a field being typed in.

**For the run files' template:** screens added after HP1 bring their own `apps/web/help/<menu id>.md`. `registry.test.ts` fails for a menu item without one.

### 30-11-2026, seat (cloud VM, worktree `hp1-help`, Postgres 54333): fixes (lane 223)
Each finding of the review, fixed as the lead triaged it:

1. **The words never reach `audit_logs` (high).** `help.feedback.submit` now declares `auditInput`: the screen, the company and the character count, never the text. A refused call is audited the same way, through `execute.ts`, which uses the same function.
   - Domain test "keeps the feedback as the person…" reads the whole audit row as JSON (`to_jsonb(a)::text`). It checks `input_json` is `{entityId, screen, characters}` and that no word of the feedback appears anywhere in the row. It runs the same check on the event's payload.
   - The new daily-limit test checks the refused call's audit row the same way.
2. **The `?` key on Converting.** `SCREENS_WITH_OWN_HELP_KEY` in `apps/web/src/screens/help.ts` (`['converting']`) lists the screens whose own `?` does something else.
   - `isHelpShortcut()` takes the help screen of the current path and yields there, whatever order the listeners run in. The Help button still works there.
   - Unit test in `screens/help.test.ts` covers `/converting` and pages under it. The journey case is kept and now waits for the workspace's key list to show.
3. **The Executive's guide.** It now says who sees costs, margins and supplier rates is set for each role on Roles. As seeded: costs and margins by the Executive and Accounts roles; supplier rates by the Executive, Accounts and Inventory Manager roles (`role-permissions.ts`).
4. **The guide goes through the render worker and its file, as a quotation does.**
   - **Request:** `help.guide.request` (`profile.write` own, people only) emits `print.document.requested` for the new document type `role_guide`. Its version names the guide (`guideVersion`, as a purchase order's version names its copy). HR Admin is refused.
   - **Print:** the render worker prints it through `documents.ts` (`roleGuide`: reads the guide's Markdown, no database read) into a new file purpose `role_guide`. That purpose is written only by the worker and read by every principal of the company, since it holds only the guide's words (`app.file_purpose_grant()` redefined from U2's latest, with the purpose check widened `NOT VALID`).
   - **Panel:** "Get your guide", then "Your guide is being prepared…", then "Open guide", which opens the file at its signed address (`waitForFile`, `useOpenFile`), or the slow sentence after 90 seconds. All the words are in `en.json`.
   - **Removed:** `/home/guide` and its Chromium include are gone. `next.config.ts` ships Chromium to no new route; it only adds the guides' Markdown to the render route. ADR 0009, DEPLOY §1 and the config comment hold as written.
   - **Moved:** `GUIDES`, `ROLE_GUIDES` and `guideFor` moved to `packages/contracts/src/help.ts`, where the domain command uses them.
5. **Guide links.** A unit test in `help/registry.test.ts` checks every link of every guide against each served role's seeded grants (`grantsForRole`) and `nav.ts`'s `requires`. A link must open for every role the guide serves, or its line must name only roles that can open it. It found five, now fixed:
   - Targets and Lead converters, and the Walk-in customer line: each line now starts "As a Sales Team Lead" or "As a Store Manager".
   - Visit schedule: the line now starts "As a Project Manager".
   - Payment terms in the accounts guide: the link is dropped (Accounts cannot open it); the line now says an Executive sets them.
6. **Daily limit.** `WORKSHOP_DEFAULTS.help.feedbackPerDay` = 10 a person a day in India, refused with the reason `feedback_daily_limit` and its catalogue sentence.
   - The sender cannot read feedback, so the command asks the new definer `app.help_feedback_sent_since(since)`. It checks `profile.write:own`, sets `search_path = ''` and takes a transaction lock of the caller's own, so two sends at once count each other. It is added to 0293, which no hosted database holds.
   - Domain test: ten sent, the eleventh refused and audited without its words, and another person unaffected. The state-machine docs were regenerated for the new default.
7. **Tele-caller guide:** "Greet the customer politely by name, and say which company you call from."

**Migrations:** 0293 gains `app.help_feedback_sent_since()`. New: 0294 (`files_purpose_check` with `role_guide`, `NOT VALID`) and 0295 (`app.file_purpose_grant()` with `role_guide`). 0295 redefines U2's 0280 definition: at the merge, check it against `main`'s latest, as slice-integration §10 says.

**Checks files changed:** none in this round. `tools/copy-lint/copy-lint.config.json` (not on the checks list) swaps the button key `downloadGuide` for `prepareGuide` and `openGuide`.

**Tests added or changed**
- Domain `help-feedback.test.ts`: 5 tests become 8. The audit row and the event hold no word of the feedback; the daily limit; the guide request's event and refusals.
- `agent-refusals.test.ts` gains the `help.guide.request` input.
- db security: `files.test.ts` and `tally.test.ts` know the `role_guide` file (a connector reads it as it reads a logo). The fixture has one guide file per company. The matrix reads it with the company.
- Web:
  - `screens/help.test.ts` +1;
  - `help/registry.test.ts`: the guide-link test, and the guide list now from the contracts;
  - `print/documents.test.ts` +2: each guide printed through the registry, and an unknown version refused.
- Domain `files/purposes.test.ts`: `role_guide` among the printed purposes.
- `e2e/help.spec.ts`: the guide journey now goes Get your guide → ready → Open guide → the PDF at its signed address. HR Admin sees no Get your guide.

**Checks run (this VM, 54333, through the lock)**
- `pnpm test:security`: db 2358 passed, domain 1818 passed. Web 549 passed and 1 failed: `outbox-event-route.test.ts` "the publisher delivers a subscribed event to its worker", which passed alone (25 of 25), so a timing failure under load. The run before that one failed only on the two db tests fixed in `test(help): the guide file in the connector…`.
- Unit tests: contracts 347, db 172, domain 3253, web 1366 passed with 1 skipped, copy-lint 20.
- `pnpm typecheck`: 12 of 12 tasks. `pnpm copy-lint`: clean. `pnpm db:docs` and `machines:docs`: regenerated.
- `pnpm build`: passed. `pnpm --filter web js-budget`: "Every page is within its budget (87 pages)", with no budget change this round.
- `pnpm lint`: the first whole run of the round found one error (`require-await` in `request-guide.ts`), fixed; the second whole run is clean (exit 0). `pnpm format:check`: "All matched files use Prettier code style!".

**Not run:** the journeys (no Playwright browser on this VM, and no sign-in on a seat). The guide is never printed here: the render worker's Chromium is the journey's.

## Review

### 30-11-2026, cloud VM (reviewer, 7ec5ba278 against origin/main 747b63db4)
| # | Severity | Finding | State |
|---|---|---|---|
| 1 | High | **The feedback's words are audited after all, and reach the GM and Accounts** (confirmed). `submit-feedback.ts` declares no `auditInput`, so the runner stores the whole parsed input in `audit_logs.input_json` (`run-command.ts:538-548`, `auditedInput()` → `redactForAudit(input)`, which removes no `text` key). After `pnpm test:security` on 54331, both `help.feedback.submit` rows hold `input_json = {"text": "The filters are hard to find on a phone", "screen": "leads", "entityId": 3}` beside the clean `after_json`. `audit.read` is held by Executive, General Manager and Accounts (seed), and `listAuditLog` (`actions/admin.ts:383`) returns `toAuditLogDto()`'s `input` (`query-audit.ts:106`) to their browsers. The brief, the design's Built record, DATABASE §6.10 and the panel's own copy ("Your message goes to the Executives") all promise otherwise. The domain test "audits it without its words" asserts only `after_json`, so it cannot catch this. Fix: `auditInput: ({ text, ...rest }) => ({ ...rest, characters: text.length })` on the command, and assert `input_json` has no `text` (and does not contain the words) in `help-feedback.test.ts`. | open |
| 2 | Medium | **On Converting, `?` opens the help panel and suppresses the workspace's own key list** (confirmed by reading the code path; the journey was not run here). Both listeners sit on `window` (`help-button.tsx:35`, `converting-screen.tsx:205`) and run in the order they were added. The Help button's listener is added once when the shell mounts. The header precedes `{children}` in `app-shell.tsx`, React runs passive effects in tree order, and Converting's effect re-subscribes on every change of `lead`, `panel`, `moveTo` and the rest. So the Help listener runs first, sees `defaultPrevented === false` and no dialog, opens the panel and calls `preventDefault()`, and Converting's handler then returns at `event.defaultPrevented`. `isHelpShortcut`'s unit test passes `defaultPrevented` in by hand, so it proves nothing about the order. The journey "the ? key on Converting" should fail at integration, and the design's Built line "the Converting workspace keeps its own `?`" does not hold. Fix in the button alone (the brief keeps screens' code out of reach): decide after the event has finished, e.g. `setTimeout(() => { if (!event.defaultPrevented && !otherDialogOpen()) toggle(); })` (the key has no default action outside a field). Add a jsdom test that registers a screen listener after the Help one and presses `?`. | open |
| 3 | Medium | **The Executive's guide says something the system does not do, about cost data** (confirmed). `help/guides/executive.md`: "Only you see supplier rates, costs and margins." The seed gives `finance.cost.read` to Accounts and `procurement.rate.read` to Accounts and the Inventory Manager (`role-permissions.ts:154,207`), and the accounts guide itself tells Accounts to keep costs private. The Executive is the person who grants roles, so this misleads them about who reads cost data. Fix: e.g. "Supplier rates, costs and margins are seen only by Executives, Accounts and, for supplier rates, the Inventory Manager. Share them only with the people who need them." | open |
| 4 | Medium | **A second function now prints with Chromium in a person's request, and the documents still say the render route alone does** (confirmed). `/home/guide` launches `sharedPrintRenderer()` in the request, and `next.config.ts` ships the serverless Chromium with it. ADR 0009 ("Rendering runs in the `/api/v1/workers/pdf/render` QStash worker…", "travels with that route alone"), DEPLOY §1 ("ships the serverless Chromium and the print fonts with that route alone") and the comment above `outputFileTracingIncludes` in `next.config.ts` ("the one function that prints") are now wrong. The hosted function's size and its cold start (a person waits for Chromium to unpack, up to `maxDuration` 60 s) are untested; the builder flagged them too. Fix: record the exception in ADR 0009 (guides only, kept per process, no company data), DEPLOY §1 and the config comment, and check the function size on the dev deployment before merging. Printing the seven guides at build time into static files would remove the runtime print altogether, an option for the lead. | open |
| 5 | Low | **Shared guides send some of their roles to screens they cannot open** (confirmed with a scratch check of each guide's links against `STAFF_MATRIX` and `nav.ts`'s `requires`). Field Engineer → [Visit schedule] (`projects.schedule.write` at company); Inventory Manager → [Walk-in customer] (`crm.lead.write` and `crm.account.write`); Accounts → [Payment terms] (`finance.payment.write` at all companies). The sales guide's Targets and Lead converters links sit under "If you lead a team", so they are fine. Fix: word those lines for the roles that have the screen ("If you book visits…"), or drop the link. Follow-up. | open |
| 6 | Low | **One feedback per click tells every Executive, with no limit** (plausible). Nothing bounds how often a person sends feedback; each send writes a notice, and a push where push is on, for every active Executive of the company. A person, or a stuck double-submit across panel openings, could fill the Executives' centres. Fix: a per-person daily cap in the command (a count of the author's rows today under a constant), or one notice per author per hour that later feedback joins. Follow-up. | open |
| 7 | Low | **A Hinglish word in an English guide** (plausible, a copy-rule call). `guides/tele-caller.md`: "Greet the customer by name with "ji"". The brief says nothing in Hinglish here, and §11.5 keeps Roman-script Hinglish to caller scripts and voice. Fix: "Greet the customer politely by name…", leaving the greeting's words to the script. Follow-up or one line. | open |

**Checked and sound (with evidence):**
- *Nothing in a help file reaches a page as markup.* A scratch script (outside the worktree) fed `parseHelp` → `HelpBlocks` (`renderToStaticMarkup`) and `renderGuide` a title with `<script>`, a `<script>` line, `<img src=x onerror=…>`, `[x](javascript:alert(4))`, a `data:text/html;base64,…` link, `//evil.example/leads`, `https://…`, `/leads?x=1`, `/%6C%65ads`, an unclosed `**`, `**<b>…</b>**` in a heading, `[<svg onload=…>](/leads)`, quotes, code fences, tables, entities and a 400,000-character line. Every mark came out as escaped text, every bad link as its words; the one `<a>` was `href="/leads"`. Each of the 14 marks was named as a problem. The guide's HTML holds no `<script`, `<img`, `<svg` or `href=`, and its CSP is `default-src 'none'`. A link renders only through `helpRoute()` (an exact `nav.ts` href), in the panel as in the parser. Pathological lines parse in 4 to 26 ms. There is no `dangerouslySetInnerHTML`, and the guide's title enters the file name only through `[^A-Za-z0-9 ,.-]` stripping.
- *Files are read only by a registry name:* `loadHelp` maps the path through `helpScreenOf()` (`activeNavId` over `NAV_ITEMS`, else `general`). `screenHelp()` refuses any name outside `HELP_SCREENS`, and `guideHelp()` any outside `GUIDES`. The guide route takes no input at all. `guideFor()` uses `Object.hasOwn`, so `toString` gets no guide (tested).
- *`help.feedback.submit`:* `peopleOnly`, `profile.write` own, `requireEntity`, `.strict()` input with `trim().min(1).max(1000)` and the screen a code (`help_feedback_body_check` and `help_feedback_screen_check` back them in the database). The insert policy pins `author_id = app.user_id()` and the request's companies. There is no `returning`, no update or delete grant, and one idempotency key per form, cleared on success (`useCommand`). The event payload is the screen and the author's id only, and it is in the agent refusal sweep (`PEOPLE_ONLY_INPUTS`). The company comes from the session, never the browser.
- *Isolation:* `help_feedback` is in `ENTITY_TABLES` with a fixture row per company, a matrix rule `grant('help.feedback.read','entity')` and its `grants.test.ts` row. `FORCE` RLS, the select policy to `app_user, app_reader`, and the read needs the permission for the row's company (null settings deny through `app.entity_ids()`/`app.has_perm`). `help.feedback.read` is Executive-only in the seed and in `AGENT_FORBIDDEN_PERMISSIONS`. The notice list reads the words through a lateral join under the reader's own policies (`notices.ts`), and a GM's list does not show them (domain test).
- *The definer:* `app.notice_feedback_people()` checks `app.require_notice_sender()` in its body, sets `search_path = ''`, is revoked from `public`, `readonly_reporter` and `app_reader` and granted to `app_user`. It filters by company, the permission, `notice_recipient_ok()` and the author; the db test covers a suspended Executive, another company's Executive and the sender. It mirrors `notice_reorder_people()`.
- *Guide route:* only the caller's own `roleKey` picks the guide; 401 signed out (including the `totp_required` throw), 404 for HR Admin; `private, no-store`. The template is light (`baseCss` pins `lightTokens()` and `color-scheme:light`; tested), A4, with no links.
- *Notice type lists:* `notifications_type_check`, `notification_preferences_type_check` and `notifications_subject_type_check` carry `main`'s list (no notice change on `main` since the branch point, 747b63db4) plus the new values, `NOT VALID`, schema and contracts in step.
- *Copy:* every new string is in `en.json`, and the button keys are added to the copy-lint config. `pnpm copy-lint` here: "catalogues, templates and help files are clean". A grep of the 58 help files for technical words found none. The screen help I sampled (leads, admin-users, admin-roles, admin-agents, settings-tax, inventory-valuation, ask, voice, dealer-credit, general) and the guides' keys (`N`, `D`, `/`, `1`–`9`, from `calling.ts`) match the code, apart from findings 3, 5 and 7.
- *Budgets and config:* six raises of 1 kB each, each with its measurement and reason, after moving `isTypingTarget` into `screens/keyboard.ts`. The panel is a `next/dynamic` chunk, so only the button and the key handler join the shell. `outputFileTracingIncludes` gives `./help/*.md` to every route (`/**`, a few dozen kB) and the guides to `/home/guide`. `js-budget.json` needs the owner's `checks-ok`.
- *Suites, here, through the lock:* `pnpm test:security` on 54331 exit 0, with db 2358 passed (76 files), domain 1814 (129) and web 550 (47). The web help units (`src/help`, `src/components/help`, `guide-template`, `screens/help`, `contract-values`): 6 files, 24 tests passed.

**Not checked:** none of the journeys in `e2e/help.spec.ts` ran (no sign-in on a seat): the panel with axe and `help-panel` in each project, the `?` on Leads and the link, the guide download, the `?` on Converting (finding 2 predicts a failure), HR Admin's 404, feedback reaching the Executive's centre, and each guide printing on one page with `print-guide-tele-caller`. No screenshots exist on the branch, so the layout is unchecked. `pnpm build`, `js-budget`, typecheck and the whole lint were not re-run (the builder's report shows them clean). The hosted function size of `/home/guide`, and the document weight of adding `help` to every staff page's messages, are unchecked. Outside the brief, not a finding: BLUEPRINT §11's "What's new" panel and walkthroughs are not built.


### Re-check, 30-11-2026, cloud VM (reviewer, `b7cb55c37..8c0c32489`, Postgres 54331 fresh)
| # | Verdict | Evidence |
|---|---|---|
| 1 | Fixed | `submit-feedback.ts` declares `auditInput: ({ text, ...rest }) => ({ ...rest, characters: text.length })`. A refusal goes through the same function (`execute.ts:253-256`), and an input that fails to parse is recorded as null. After `pnpm test:security` on 54331, all 14 `help.feedback.submit` audit rows have `input_json` of `{screen, entityId, characters}` only, the refused one (`failed`, `conflict`) included. None of them, read whole as `to_jsonb(a)::text`, matches any word sent ("filters", "hard to find", "phone", "Note number", "unwanted", "Still room"). All 13 `help.feedback.submitted` payloads are `{v, screen, authorId}`, with 0 matches. The domain test now checks the whole row and the payload. |
| 2 | Fixed (journey not run) | `isHelpShortcut()` now returns false first on any screen in `SCREENS_WITH_OWN_HELP_KEY` (`['converting']`). `HelpButton` passes `helpScreenOf(pathname)` through a ref updated on each path change, so on Converting the Help listener never claims `?`, whichever listener runs first. Converting's own handler (`converting-screen.tsx`, unchanged) then toggles its key list. On Leads no other listener uses `?`, so Help opens. `screens/help.test.ts` covers `/converting`, `/converting/<id>`, `/calling` and `/profile`. I checked the listener code and the unit test, not a browser: the journey "the ? key on Converting", which now waits for the key list, is the lead's at integration. |
| 3 | Fixed | `guides/executive.md` now points to Roles and names the seeded holders: costs and margins with Executive and Accounts; supplier rates with Executive, Accounts and Inventory Manager. This matches `role-permissions.ts:154,207`. |
| 4 | Fixed | `/home/guide` is deleted, and `sharedPrintRenderer`/`chromiumForRuntime` are imported only by `workers/pdf/deps.ts` and `print/renderer.ts`. `next.config.ts` gives the Chromium `bin` only to `/api/v1/workers/pdf/render`, which also takes `./help/guides/*.md`; `/**` takes only `./help/*.md`. `help.guide.request` (people only, `profile.write` own, HR Admin `not_found`) emits `print.document.requested` for `role_guide`, and the worker prints it through `documents.ts` (`roleGuide`, no database read; an unknown version is refused). ADR 0009 ("Rendering runs in the `/api/v1/workers/pdf/render` QStash worker … triggered by `print.document.requested`", "travels with that route alone") and DEPLOY §1 are untouched and now true again; the config comment holds. `app.file_purpose_grant()` in 0295 is `main`'s latest (0280, U2) plus the two `role_guide` lines, compared line by line. `files_purpose_check` in 0294 is `main`'s list plus `role_guide`. |
| 5 | Fixed | `registry.test.ts` "links each guide to screens every role it serves can open, or names the roles a line is for" checks each link against `visibleNav(grantsForRole(role))` for every role the guide serves. It passes here. The fixed lines name "As a Project Manager", "As a Sales Team Lead" and "As a Store Manager", and the Payment terms link is dropped ("which an Executive sets", true: `finance.payment.write` at all companies is the Executive's alone). |
| 6 | Fixed | `WORKSHOP_DEFAULTS.help.feedbackPerDay` = 10. The command counts through `app.help_feedback_sent_since()`: it checks `profile.write:own` and a user, sets `search_path = ''`, takes `pg_advisory_xact_lock` on the caller, is revoked from `public`, `readonly_reporter` and `app_reader`, and is granted to `app_user`. On 54331, the busy person's ten "Note number" rows are `ok` and the eleventh is `failed`/`conflict` (`feedback_daily_limit`, with a catalogue sentence in `en.json`), without its words. The next send by another person is `ok`. |
| 7 | Fixed | `guides/tele-caller.md`: "Greet the customer politely by name, and say which company you call from." |

**New from the fix, Low (confirmed by reading):** every "Get your guide" prints and stores a new file. `help.guide.request` mints a fresh `fileId` per call (`request-guide.ts`), the render worker's `roleGuide.fileId` is that id, and `GuideSection` keeps no file between panel openings. So each press costs a render-worker Chromium run and a `role_guide` file kept for good, with no limit; the per-process cache of the removed route is gone. Fix: a stable file id per company and guide (and the guides' content, e.g. a hash of the Markdown, so a deploy that changes a guide prints it again), as `purchaseOrderPdfFileId()` does. A second request then finds the stored file, and the worker answers `duplicate`. Follow-up.

**Runs here, through the lock:** `pnpm test:security` on a fresh 54331 exit 0: db 2358 passed (76 files), domain 1818 (129), web 550 (47). Web units (`src/help`, `src/components/help`, `guide-template`, `documents`, `screens/help`): 6 files, 32 tests passed. Domain `files/purposes` and `workshop-defaults`: 9 passed. `pnpm copy-lint`: clean.

**Not checked:** the journeys (no sign-in here). That includes `?` on Converting and Leads, the guide's Get your guide, Open guide and PDF path through the in-process render worker, HR Admin without the button, and the print and panel snapshots. No screenshots are on the branch yet. `pnpm build`, `js-budget`, typecheck and the whole lint were not re-run here (the builder's fix report shows them clean).

**Verdict:** the seven findings are fixed. Nothing blocks the merge. The one new Low is a follow-up.

## Integration

### Integration prep after #339, 01-12-2026, cloud seat (worktree `hp1-help`, Postgres 54331; integrate.sh on 54340): blocked at the journeys
Took `main` `06d9c373` (J3 #329, #331, LT1 #333, #334, FN3 #335, #336, DR1 #338, #339) into the branch from `3b645038` (saved in `../hp1-help-premerge.sha`) with a merge commit, following slice-integration §5: merge commit `ec298421`, pushed. `main` had not moved past `06d9c373` when the prep started.
- **Install:** `pnpm install --offline --frozen-lockfile`: "Lockfile is up to date"; the lockfile is `main`'s.
- **Migrations:** `renumber-migrations.mjs origin/main 3b645038` moved `0292_hp1_help_feedback` to `0300`, `0293_hp1_help_feedback_rls` to `0301`, `0294_hp1_role_guide_files` to `0302` and `0295_hp1_role_guide_files_rls` to `0303`, with journal times after `main`'s 0299. `pnpm db:generate`: "No schema changes, nothing to migrate". `pnpm db:docs` run after the last edit of `05-database.md`, whose HP1 citations now read 0300 to 0303.
- **How the conflicts were settled:**
  - `merge-union.py` (each hunk read): `activity-details.tsx` (HP1's `helpNavItem` import and `nav` translations beside J3's document imports and `documents`), `contract-values.test.ts` (HP1's import moved below J3's names, so its comment does not cover them), `workshop-defaults.ts` and its test (HP1's `help` beside J3's `documents`).
  - `en.json`: `merge-json.py`, no key changed by both sides, no key twice. Copy-lint config: `merge-copylint.py`; the button keys are exactly `main`'s and HP1's, none twice.
  - By hand: `05-database.md`'s `files` row is `main`'s (J3's `account_id`) with HP1's `role_guide` purpose; `js-budget.json` is `main`'s with HP1's raises put back (below).
  - The data documents, the migration journal and snapshots: `main`'s, then regenerated.
- **What the merge broke, and the fixes:**
  - `app.file_purpose_grant()` (0303) was U2's 0280 plus `role_guide`, which dropped J3's `when 'customer_document' then 'documents.write:own'` (0293). It is now 0293's line for line plus HP1's two `role_guide` lines (checked with `diff`: two added lines), edited after the renumbering; its header comment names J3's as the base.
  - The help registry's test (every menu item has a help file) failed on `main`'s two new menu items: commit `2ff15c9e` adds `apps/web/help/finance-ageing.md` (FN3's Payments due by age) and `settings-document-requirements.md` (J3's Document requirements), written from the screens' own copy; `copy-lint` and the 19 help unit tests pass.
  - `js-budget.json` (commit `5d5c5dfb`): the four pages both sides raised take HP1's 1 kB on top of `main`'s (`/admin/activity` 243, measured 242.0; `/admin/integrations` 247, 246.1; `/inventory/hubs` 249, 248.0; `/inventory/serials/[id]` 245, 243.9), `/calling` 210 (209.5) and `/imports/new` 206 (205.5) keep HP1's raise, and three pages the merge put over are raised by 1 kB: `/price-master` 253 (252.3), `/inventory/stock/[entityId]/[itemId]` 252 (251.1), `/catalogue` 251 (250.2). No other page is within 0.1 kB of its budget (the closest, `/converting`, 212.7 of 213).
- **Redefinitions checked against `main`'s latest:**
  - `notifications_type_check`, `notification_preferences_type_check` (0300): `main`'s latest is U2's 0277; HP1's holds every value of it plus `feedback_received`, `NOT VALID`. J3 and FN3 add no notice type.
  - `notifications_subject_type_check` (0300): `main`'s latest is U2's 0274; HP1's holds every value plus `feedback`.
  - `files_purpose_check` (0302): `main`'s latest is U2's 0279 (J3's `customer_document` was already in it); HP1's holds every value plus `role_guide`.
  - `app.file_purpose_grant()` (0303): fixed as above.
  - `app.platform_only_permissions()`, `app.role_may_hold()`, `app.next_document_no()`, `document_sequences_doc_type_check`, the activity checks: HP1's migrations redefine none of them (grep over 0300 to 0303), so FN3's `finance.reminders.process` and J3's lines stand as on `main`. The lead's note expected HP1 to redefine the first two; it does not.
  - Foreign keys: HP1's two are on its own table (`help_feedback.entity_id`, `author_id`, no update action).
- **Keys used twice:** none in `BOS_PREFIXES` (28), `CLIENT_SCOPES` (31 scopes, no namespace twice in one scope), `en.json`, the copy-lint button keys, the audit labels (`ACTIONS` 314, `EVENT_NAMES` 102, `CODE_GROUPS` 107, `FIELD_KINDS` 442; HP1's `helpScreen` and `characters` once each), or the matrix fixture's offsets (HP1's `0xd0` and `0xd1` are used nowhere else). HP1's journey writes no digit run longer than six (`Date.now()`'s last six digits) and adds no seed row.
- **Typecheck right after the merge** (`heavy.sh pnpm typecheck`): `Tasks: 12 successful, 12 total`.
- **Part 1** (`install lint format copylint generated typecheck`): `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0.
- **Part 2** (`unit`): `=== INTEGRATION PARTIAL (unit)`: contracts 349 (27 files); db 189 (16); domain 3259 (131); web 1386 passed, 1 skipped (187); ui 107 (11); tokens 146 (3); copy-lint 20 (1); voice 49 (5); voice-agent 23 (5); tally-connector 68 passed, 1 skipped (11).
- **Part 3** (`security dbverify`): `=== INTEGRATION PARTIAL (security dbverify)`: db 2422 passed (78 files), domain 1862 passed (132), web 569 passed, 2 skipped (49). `db:verify`: "every migration is applied as it is on disk".
- **Part 4** (`audit build jsbudget gitleaks`): `=== INTEGRATION FAILED`, with audit rc=1 on the two answered advisories (glob GHSA-qxr8-q827-836c, cross-spawn GHSA-ghv9-86vm-4v8m: "2 vulnerabilities found, Severity: 1 moderate | 1 critical, 3 ignored") and jsbudget rc=1 on the three pages above; build rc=0, gitleaks rc=0. After the budget commit, `build jsbudget gitleaks` again: `=== INTEGRATION PARTIAL (build jsbudget gitleaks)`, every step rc=0. Per the lead's note the audit step is answered; no package or checks file other than `js-budget.json` changed.
- **Journeys, desktop-light** (`fresh-db.sh shakti-pg-hp1-help 54331`, then `heavy.sh pnpm --filter web e2e:snap -- --project=desktop-light --update-snapshots=changed`): the seed passed ("18 roles and 3 projects ready"), then Playwright stopped while loading the specs, before any journey ran:
  ```
  TypeError: Module "file:///home/user/shakti-wt/hp1-help/packages/contracts/src/templates/customer-names.json" needs an import attribute of "type: json"
      at eval (<anonymous>:1:1)
  Listing tests:
  Total: 0 tests in 0 files
  ```
  The same on the host: `playwright test --list --project=desktop-light help.spec.ts` fails with these lines, and `--list leads.spec.ts` lists 29 tests. The cause is the slice's own journey, not the merge: `e2e/help.spec.ts:4` imports the value `GUIDES` from `@shakti/contracts`, whose index loads `commands/crm/ingest.ts`, which imports `customer-names.json` with no import attribute (as on `3b645038` and long before); Playwright's loader rejects it, and one spec that fails to load stops the whole run. `help.spec.ts` is unchanged by the merge; no other journey imports a value from `@shakti/contracts` (`voice.spec.ts` imports only types). The fix is the slice's, for example reading the guide names from `apps/web/help/guides/` with `readdirSync`, as the spec already reads the guides' files.
- **Not done:** no picture was written (the run loaded no spec), so desktop-dark, phone, the verification runs and the baselines' commit were not started. Once `help.spec.ts` loads, the journeys and baselines run again for each project on a fresh database.
- **Heavy lock:** free at the end (no `~/.shakti-heavy.lock`); no app is left on 3031.

### Integration prep after #339, continued, 01-12-2026, cloud seat (worktree `hp1-help`, Postgres 54331): blocked at the phone journeys
The lead accepted the merge as done and gave this lane the journey's load failure (lane 268). No further `main` taken in.
- **The load failure** (commit `e59c4333`): `help.spec.ts` reads the guide names from `apps/web/help/guides/` (`readdirSync`, `.md` names; `registry.test.ts` keeps the folder equal to `GUIDES`) and imports nothing from `@shakti/contracts`. `playwright test --list` on desktop-light, desktop-dark and phone: "Total: 287 tests in 59 files" each. Typecheck (`web`), `eslint apps/web/e2e --max-warnings 0` and Prettier on the spec pass.
- **Two more fixes to the slice's own journey, found by the first runs** (commits `2d929558`, `384f031d`):
  - The `help-panel` picture was a full page: below the fixed panel it showed the Calling queue and the activity other journeys write, with unmasked times (`01-12-2026 12:04`), so it could not match a second run. Taken as the panel instead, `snap()` grows the screen to the page's height (the panel is as tall as the screen) and drew the page's masks across it. It now pictures the screen's help itself (the panel's block holding "How to work the queue"). The panel's header, guide and feedback parts are still checked by the journey's own expectations and axe. One mask of the Calling screen under the panel covers the "Good to know" heading in the picture; it is the same on every fresh database.
  - "the ? key on Converting" failed both tries on a fresh database (`getByText('Show or hide this list')` hidden: the key was pressed before the screen's code had started). Both `?` presses in the spec now repeat until the list or panel shows, as `converting.spec.ts` presses its keys.
- **desktop-light** (`fresh-db.sh shakti-pg-hp1-help 54331` before each run): update `--update-snapshots=changed`: 286 passed, 1 skipped (10.9m), 95 pictures changed and `help.spec.ts/print-guide-tele-caller.png` new; after the two journey fixes, update again: `help-panel.png` written; verify on a fresh database: **286 passed, 1 skipped (10.8m), nothing changed**. Committed in `4dacf146` ("test(e2e): hp1-help's Linux baselines").
- **desktop-dark**: update: 270 passed, 17 skipped (10.8m), the same 95 pictures changed and `help-panel.png` new (the print guide is light only); verify on a fresh database: **270 passed, 17 skipped (9.8m), nothing changed**. Committed in `4844cc6f`.
- **What changed in the pictures** (each compared with its old one, the differing pixels drawn over it):
  - The top bar of every staff screen (93 of the 95 in each project): a third masked button, Help, beside the notification bell and Agent Inbox, and the search box 22 px to the left. Below the bar only anti-aliasing at some button corners and icons (about 3,500 changed pixels on a 1280 × 800 picture in light, 4,700 in dark).
  - `notifications.spec.ts/notification-settings.png`: 38 px taller, with HP1's new row "Feedback sent about a screen" under "A lender turned down a loan for your customer".
  - `files.spec.ts/branding-dialog.png`, `print.spec.ts/proof-dialog.png`, `purchase-orders.spec.ts/purchase-order-email-dialog.png`: the blurred screen behind the dialog. Apart from the Help button, it now shows the menu entries and the Companies screen's Numbers buttons that `main` has (Messages, Playbook, Ask the Business, Talk to Shakti, Warranty claims, Leave). Their old pictures were within the 1 % allowance without them.
  - `triage.spec.ts/triage-proposals.png`: the Help button, and "Back to agents" drawn hovered. The same on the second update and both verify runs.
  - New: `help.spec.ts/help-panel.png` (light and dark: the Calling help, its numbered steps and the Home link) and `help.spec.ts/print-guide-tele-caller.png` (light: the tele-caller's guide on one A4 page, its four parts, no links).
- **phone: blocked by the slice's Help button.** Update `--update-snapshots=changed` on a fresh database: **18 failed, 1 flaky, 17 skipped, 3 did not run, 248 passed (52.3m)**. All 18 failures time out on a covered click, as in:
  ```
  1) [phone] › e2e/catalogue.spec.ts:52:3 › as an Executive, acting for every company › the GST rates, and the add rate dialog
     Error: locator.click: Test timeout of 60000ms exceeded.
       - waiting for getByRole('dialog', { name: 'Add a GST rate' }).getByRole('button', { name: 'Cancel' })
       - <p id="rate-source-helper" class="text-text-subtle text-xs">Optional. The notification or circular, up to 120…</p> from <div class="flex flex-col gap-1.5">…</div> subtree intercepts pointer events
  ```
  The others: catalogue.spec.ts:104, collections.spec.ts:110, finance.spec.ts:105, hr.spec.ts:68, imports.spec.ts:165, knowledge-audio.spec.ts:30, orders.spec.ts:41 and :138, pipelines.spec.ts:85, playbook.spec.ts:26, procurement.spec.ts:203, quotes.spec.ts:33, roles.spec.ts:16, uat.spec.ts:215 and :399, voice.spec.ts:123, whatsapp-quotes.spec.ts:62 (flaky: handover.spec.ts:65). The cause is the top bar on a phone: for a person with the company switcher and Agent Inbox (an Executive acting for every company, a team lead), Open menu, the company, Search, Help, the bell, Agent Inbox and Your account no longer fit 400 px. The page grows to **442 px wide** (`phone/catalogue.spec.ts/tax-rates.png` written 442 × 1676 where its baseline is 400 × 1676; the account button sits past the bar's edge). Dialogs then open off the screen's middle and their buttons are covered. `main` changed nothing in `components/shell` or `packages/ui` since the branch point, so the merge did not cause it. The fix is the slice's: the phone top bar must fit with Help in it (for example Help in the account menu on a phone, or a narrower bar), then the phone journeys and baselines run on a fresh database. The phone pictures the run wrote (110, at the wider page) were discarded, not committed.
- **The killed run and the lock:** the phone run passed this session's 30-minute limit for a background command (it ran 52 minutes because of the 18 timeouts), and the session stopped its task. That killed `heavy.sh` and `snap-in-linux.ts` but not the Playwright container or `next start`. The container finished on its own at 08:32 UTC and exited (`--rm`); I then stopped the orphaned `next start` on 3031. **The heavy lock `~/.shakti-heavy.lock` is still held by that run's `heavy.sh` (PID 32237, gone), made at 07:39 UTC.** Per the seat notes I did not remove it; `heavy.sh` clears it at its first wait after 09:09 UTC.
- **Not done:** the phone verify run, the phone baselines and "report: hp1-help prepped after 339".

### Integration prep after #339, finished, 01-12-2026, cloud seat (worktree `hp1-help`, Postgres 54331): prepped
The lead's decision on the phone top bar (lane 271), built here in commit `96cea7dd`:
- Below the `md` breakpoint the top bar shows no Help button (`max-md:hidden` on `HelpButton`'s button). The account menu gains "Help for this screen" (`shell.helpForScreen`), shown on a phone only (`useIsPhone`), which opens the same panel through a window event (`components/help/open-help.ts`, `OPEN_HELP_EVENT`); `HelpButton` stays mounted on every width, so the panel and the `?` key are unchanged. On `md` and wider nothing changes, so the desktop-light and desktop-dark baselines committed in `4dacf146` and `4844cc6f` stand.
- `help.spec.ts`: on a phone, `openHelp()` opens the panel from the account menu. A new phone-only journey, "the top bar on a phone", signs in as the Executive, shows All companies on Home, checks there is no Help button, checks `document.documentElement.scrollWidth` equals `window.innerWidth`, and opens Help from the account menu.
- **Checks:** `pnpm --filter web typecheck`; `eslint apps/web/src/components/help apps/web/src/components/shell apps/web/e2e --max-warnings 0`; Prettier on the changed files; `pnpm copy-lint` ("catalogues, templates and help files are clean"); the shell, help, screens/help, nav and i18n unit tests: 9 files, 70 tests passed. `heavy.sh pnpm build && pnpm --filter web js-budget`: "Tasks: 2 successful, 2 total", "Every page is within its budget (89 pages)", none within 0.1 kB (the closest `/converting` 212.8 of 213).
- **The heavy lock:** the killed run's lock cleared at 09:09 UTC, as `heavy.sh` does; I did not remove it. Every check after that went through the lock, and none is left held.
- **phone, how it was split:** each run is three Playwright shards on the same database, one after the other in a fixed order, each through `heavy.sh` and each well under 30 minutes. Shard 1/3 runs through `pnpm --filter web e2e:snap`, which seeds. Shards 2/3 and 3/3 run through `pnpm --filter web exec tsx e2e/setup/snap-in-linux.ts`, the same runner without seeding again. `fresh-db.sh shakti-pg-hp1-help 54331` runs before the update and again before the verify.
  - Update (`--project=phone --update-snapshots=changed --shard=n/3`): 106 passed, 3 skipped (3.3m); 96 passed, 13 skipped (3.0m); 107 passed, 1 skipped (3.0m). No failure, no flake.
  - Verify on a second fresh database (`--project=phone --shard=n/3`): **106 passed, 3 skipped (3.2m); 96 passed, 13 skipped (3.0m); 107 passed, 1 skipped (3.3m); nothing changed**. The six help journeys pass on the phone (the print one is light-only and skipped), the new top-bar check among them.
  - Pictures (commit `f73a42a7`, "test(e2e): hp1-help's Linux baselines"): `phone/notifications.spec.ts/notification-settings.png` is 57 px taller with the row "Feedback sent about a screen", and `phone/help.spec.ts/help-panel.png` is new (the Calling help at the phone's width). No other phone picture changed: the phone top bar is as on `main`.
- **Totals for the prep:** desktop-light verify 286 passed, 1 skipped; desktop-dark verify 270 passed, 17 skipped; phone verify 309 passed, 17 skipped over three shards (each shard repeats the sign-in setup). The integrate.sh parts are as in the first entry above.

### Integration prep after F4, 02-12-2026, cloud VM (worktree `hp1-help`, Postgres 54331; integrate.sh on 54340): prepped
Took `main` `7e0c3bd8` (FN4 #337, #340, #341, H3 #343, #344, #345, #346, D2 #347, #350, F4 #349) into the branch from `97179a06` (saved in `../hp1-help-premerge.sha`) with a merge commit, following slice-integration §5: merge commit `4e3b3ed4`, pushed. `main` had not moved past `7e0c3bd8` at the end.
- **Install:** `pnpm install --offline --frozen-lockfile`: done; the lockfile is `main`'s.
- **Migrations:** `renumber-migrations.mjs origin/main 97179a06` moved `0300_hp1_help_feedback` to `0320`, `0301_hp1_help_feedback_rls` to `0321`, `0302_hp1_role_guide_files` to `0322` and `0303_hp1_role_guide_files_rls` to `0323`, with journal times after `main`'s 0319. `pnpm db:generate`: "No schema changes, nothing to migrate" (before and after the redefinition edits). `pnpm db:docs` run after the last edit of `05-database.md`, whose HP1 citations now read 0320 to 0323.
- **How the conflicts were settled:**
  - The 113 pictures, the migration journal and snapshots and `docs/data/`: `main`'s, then remade or regenerated.
  - `merge-union.py` (each hunk read): `contracts` `notifications.ts` (four hunks), `api/files.ts`, `print/print.ts`, `events/catalogue.test.ts`; `db` `entity-matrix-fixture.ts`, `security/files.test.ts` (two), `role-entity-matrix.test.ts`; `domain` `files/limits.ts`, `purposes.ts`, `purposes.test.ts`; `web` `contract-values.ts` (two), `contract-values.test.ts` (two), `print/documents.ts` (two). HP1's lines sit beside D2's, F4's, FN4's and H3's.
  - `en.json`: `merge-json.py`, no key changed by both sides, no key twice. Copy-lint config: `merge-copylint.py`; the button keys are exactly the union of `main`'s and HP1's (361, none twice), the rest of the file `main`'s plus HP1's `markdownDirs`.
  - By hand: the schema's `notifications` type and subject checks and `files_purpose_check` are `main`'s lists with HP1's value last; `documents.test.ts` expects `role_guide` then `delivery_challan`; `05-database.md`'s `notifications` and `files` rows are `main`'s with HP1's values, and the `role_guide` purpose line follows D2's.
  - `js-budget.json`: `main`'s whole, HP1's earlier raises dropped; raised again only where the build measured a page over (below).
- **Redefinitions checked against `main`'s latest** (value lists compared by script, the function with `diff`):
  - `notifications_type_check`, `notification_preferences_type_check` (0320): `main`'s latest is D2's 0309; HP1's had lost `eway_bill_lapsing` and `eway_bill_lapsed`. Now 0309's list plus `feedback_received`, `NOT VALID` as before.
  - `notifications_subject_type_check` (0320): `main`'s latest is D2's 0309; HP1's had lost `dispatch`. Now 0309's list plus `feedback`.
  - `files_purpose_check` (0322): `main`'s latest is F4's 0317 (after D2's 0305); HP1's had lost `arrival_photo`, `challan_pdf`, `attendance_selfie` and `expense_receipt`. Now 0317's list plus `role_guide`.
  - `app.file_purpose_grant()` (0323): `main`'s latest is F4's 0318 (after D2's 0306); HP1's was J3's 0293 plus `role_guide` and had lost D2's and F4's four lines on each side. Now 0318's body line for line plus HP1's two `role_guide` lines (`diff`: two added lines); its header comment names F4's as the base.
  - Each was edited after the renumbering; outside the value lists the four statements are byte for byte as before.
  - Not redefined by HP1 (grep over 0320 to 0323): `app.platform_only_permissions()` (D2's 0310), `app.role_may_hold()`, D2's `files_dispatch_people` (0314), F4's `files_attendance_selfie_hr_read` (0318), and D2's notice and watch functions. HP1's own functions `app.notice_feedback_people()` and `app.help_feedback_sent_since()` are defined nowhere on `main`.
  - Foreign keys: HP1's two are on its own table (`help_feedback.entity_id`, `author_id`).
- **Keys used twice:** none in `en.json`, the copy-lint button keys, `NOTICE_TYPES` (22), `NOTICE_SUBJECT_TYPES` (11), `FILE_PURPOSES` (27), `BOS_PREFIXES` (29), `CLIENT_SCOPES` (32 scopes, no namespace twice in one), the audit labels (`ACTIONS` 337, `EVENT_NAMES` 106, `CODE_GROUPS` 112, `FIELD_KINDS` 463), the event catalogue (106), the registry (140), the testing tables (163), the journey users (16), or the matrix fixture's file offsets (HP1's `0xd0` and `0xd1` are used nowhere else; `main`'s files use `0xc0` to `0xc3`, `0xc8`, `0xc9`).
- **Typecheck right after the merge** (`heavy.sh pnpm typecheck`): `Tasks: 12 successful, 12 total`.
- **What the merge broke, and the fixes:**
  - The help registry's test (every menu item has a help file) failed on `main`'s four new menu items. Commit `c276158e` adds `apps/web/help/inventory-dispatch.md` (D2's Dispatch), `inventory-counts.md` (H3's Stock counts), `my-expenses.md` (F4's My expenses) and `stock-valuation-checks.md` (FN4's Month-end stock check), written from each screen's own copy. `pnpm copy-lint`: "catalogues, templates and help files are clean"; Prettier clean; the help unit tests 16 passed.
  - `js-budget.json` (commit `ca5dac89`): ten pages over by the Help button beside D2's and F4's menu entries, each raised by 1 kB: `/inventory/stock/[entityId]/[itemId]` 253 (measured 252.3), `/catalogue` 252 (251.3), `/inventory/hubs` 250 (249.1), `/admin/integrations` 248 (247.0), `/inventory/serials/[id]` 246 (245.3), `/admin/activity` 243 (242.3), `/converting` 214 (213.3), `/calling` 211 (210.1), `/imports/new` 207 (206.1), `/customers/[accountId]` 206 (205.2). Every other page passes on `main`'s budget, so HP1 raises nothing else. The closest after the raises is `/price-master`, 252.8 of 253 (passes; CI may measure slightly more).
  - `js-budget.json` (commit `46ddf4c4`): the document budget of `/leads` 50 (the phone journey measured 49.4 kB against `main`'s 49; the shell's help words beside D2's and F4's).
- **Part 1** (`install lint format copylint generated typecheck`): `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0.
- **Part 2** (`unit`): first `=== INTEGRATION FAILED` (web: `src/help/registry.test.ts`, 2 failed, the four missing help files); after `c276158e`: `=== INTEGRATION PARTIAL (unit)`: contracts 349 (27 files); db 192 (16); domain 3363 (134); web 1408 passed, 1 skipped (191); ui 107 (11); tokens 146 (3); copy-lint 20 (1); voice 49 (5); voice-agent 23 (5); tally-connector 68 passed, 1 skipped (11).
- **Part 3** (`security dbverify`): `=== INTEGRATION PARTIAL (security dbverify)`: db 2533 passed (82 files), domain 1946 passed (136), web 583 passed, 2 skipped (50). `db:verify`: "every migration is applied as it is on disk".
- **Part 4** (`audit build jsbudget gitleaks`): first `=== INTEGRATION FAILED` with only jsbudget rc=1 (the ten pages above); after `ca5dac89`: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`, every step rc=0: audit "All found vulnerabilities were already reviewed and decided to be ignored" (5 moderate), build "Tasks: 2 successful", "Every page is within its budget (98 pages)", gitleaks "32 commits scanned", "no leaks found".
- **Journeys and Linux baselines** (`fresh-db.sh shakti-pg-hp1-help 54331` before every run; `heavy.sh pnpm --filter web e2e:snap -- --project=<project>`):
  - desktop-light: update `--update-snapshots=changed` 297 passed, 2 skipped (9.6m), 57 pictures changed, none new; verify **297 passed, 2 skipped (9.0m), nothing changed**. Commit `d2093bc9`.
  - desktop-dark: update 281 passed, 18 skipped (9.0m), the same 57 changed; verify **281 passed, 18 skipped (9.0m), nothing changed**. Commit `bc239a43`.
  - phone: update 280 passed, 1 failed, 1 flaky, 17 skipped (8.2m), 2 pictures changed. The failure was `leads.spec.ts:66` ("/leads sends 49.4 kB of HTML (gzip), over its document budget of 49 kB"), fixed by `46ddf4c4`; the flaky one, `calling.spec.ts:93`, missed the toast "Call saved. The lead moved to Qualified." once and passed on its retry (not the merge's; it passes in every other run). Verify **282 passed, 17 skipped (8.1m), nothing changed**, no flake. Commit `5e5341b2`.
- **What changed in the pictures** (each compared with `main`'s, the differing pixels drawn over it, and looked at):
  - 55 of the 57 desktop pictures in each theme (every staff screen with the top bar, among them `main`'s new `dispatch.spec.ts`, `expenses.spec.ts` and `stock-counts.spec.ts` pictures): only the top bar changed (x 600 to 1167, y 6 to 41): a third masked button, Help, beside the notification bell and Agent Inbox, and the search box moved left. Nothing below the bar.
  - `roles.spec.ts/roles.png` (desktop both themes, and phone): the Executive's count reads 82 permissions where `main`'s reads 81 (HP1's `help.feedback.read`), plus the top bar on desktop.
  - `notifications.spec.ts/notification-settings.png`: 38 px taller on desktop and 57 px on phone, with HP1's row "Feedback sent about a screen" above D2's two e-way bill rows.
  - No other phone picture changed: the phone top bar has no Help button, as on `main`. The help pictures (`help-panel.png`, `print-guide-tele-caller.png`) matched as committed.
- **Heavy lock:** free at the end; no app left on 3031.
- **For the lead:** `js-budget.json` is a checks file, so the pull request waits for the owner's `checks-ok`. The chain ahead (AU1, TC3, J9, FN5) means one more take of `main`; each slice that adds a notice type or a file purpose there moves the four redefinitions above again.

### Integration prep after RP1a, 02-12-2026, cloud VM (worktree `hp1-help`, Postgres 54331; integrate.sh on 54340): prepped
Took `main` `e8073244f` (AU1 #351, TC3 #353, J9 #354, FN5 #355, J6 #356, J4 #357, #358, #342, #360, J7 #359, RP1a #361) into the branch from `2efa3e2d4` (saved in `../hp1-help-premerge.sha`) with a merge commit, following slice-integration §5: merge commit `698ad4434`, pushed. `main` moved to `650f41bb9` (#362, #352) while the journeys ran; it is not in this prep (below).
- **Install:** `pnpm install --offline --frozen-lockfile`: done; the lockfile is `main`'s.
- **Migrations:** `renumber-migrations.mjs origin/main 2efa3e2d4` moved `0320_hp1_help_feedback` to `0345`, `0321_hp1_help_feedback_rls` to `0346`, `0322_hp1_role_guide_files` to `0347` and `0323_hp1_role_guide_files_rls` to `0348`, with journal times after `main`'s 0344 (1796170590880; HP1's 1796170591880 to 1796170594880). `pnpm db:generate`: "No schema changes, nothing to migrate" (before and after the redefinition edits). `pnpm db:docs` run after the last edit of `05-database.md`, whose HP1 citations now read 0345 to 0348.
- **How the conflicts were settled:**
  - The 60 pictures, the migration journal and snapshots and `docs/data/`: `main`'s, then remade or regenerated.
  - `merge-union.py` (each hunk read): `screens/audit.ts` (four), `workers/events/registry.ts`, `workers/qstash.ts`; `contracts` `events/catalogue.ts` (two), `index.ts`, `notifications.ts` (six); `db` `schema/index.ts`, `testing/entity-matrix-fixture.ts` (four), `testing/index.ts`, `grants.test.ts`, `role-entity-matrix.test.ts`; `domain` `command/registry.ts` (two), `notifications/notify.ts`, `index.ts`, `agent-refusals.test.ts`. HP1's lines sit beside AU1's, J4's, J7's, J9's, TC3's, FN5's, J6's and RP1a's.
  - `en.json`: `merge-json.py`, no key changed by both sides, no key twice. Copy-lint config: `merge-copylint.py`; the button keys are exactly the union of `main`'s 398 and HP1's (401, none twice), the rest `main`'s plus HP1's `markdownDirs`.
  - By hand: `notification-panel.tsx` (`main`'s `NoticeView` import and `NoticePage` with HP1's `helpNavItem` import); `queries/notifications/notices.ts` (HP1's feedback columns and AU1's `company_name` both in the row, the select and the DTO); the schema's notifications type and subject checks (`main`'s lists with HP1's value last); `05-database.md` (HP1's two definer rows beside AU1's).
  - `js-budget.json`: `main`'s whole, HP1's earlier raises dropped; raised again only where the build measured a page over (below).
- **Redefinitions checked against `main`'s latest** (value lists compared by script, the function with `diff`); each edited after the renumbering:
  - `notifications_type_check`, `notification_preferences_type_check` (0345): `main`'s latest is AU1's 0322; HP1's had lost `agent_acted` and `agent_demoted`. Now 0322's list plus `feedback_received`, `NOT VALID` as before.
  - `notifications_subject_type_check` (0345): `main`'s latest is AU1's 0322; HP1's had lost `agent_config`. Now 0322's list plus `feedback`.
  - `files_purpose_check` (0347): `main`'s latest is still F4's 0317 (J6's `qc_photo` was already in the list); HP1's holds all 26 values plus `role_guide`, unchanged.
  - `app.file_purpose_grant()` (0348): `main`'s latest is J6's 0337; HP1's (F4's 0318 plus `role_guide`) had lost J6's two `qc_photo` lines. Now 0337's body line for line plus HP1's two `role_guide` lines (`diff`: two added lines); its header comment names J6's as the base.
  - Not redefined by HP1 (grep over 0345 to 0348): `app.platform_only_permissions()` (J7's 0342), `app.role_may_hold()` (J9's 0328, after AU1's 0321), AU1's `app.notice_executives()` and its agent definers. HP1's own `app.notice_feedback_people()` and `app.help_feedback_sent_since()` are defined nowhere on `main`; the helpers they call (`app.notice_recipient_ok()`, `app.require_notice_sender()`) are still 0119's.
  - Foreign keys: HP1's two are on its own table (`help_feedback.entity_id`, `author_id`).
- **Keys used twice:** one, fixed: the matrix fixture's `role_guide` file was `per(e, 0xd1)` in `files`, which J7's WhatsApp photo (`sentPhoto`) also takes in `files`; it moves to `0xdd`, used nowhere else (committed in the merge). HP1's `help_feedback` row keeps `0xd0` (its own table; TC3's link, J7's request and FN5's cost use `0xd0` in theirs). None in `en.json`, the copy-lint button keys, `NOTICE_TYPES` (24), `NOTICE_SUBJECT_TYPES` (12), `NOTICE_EVENT_TYPES` (16), `FILE_PURPOSES` (27), the audit labels (`ACTIONS` 388, `EVENT_NAMES` 123, `CODE_GROUPS` 128, `FIELD_KINDS` 517), the registry (377) or the testing tables (`ENTITY_TABLES` 140).
- **Typecheck right after the merge** (`heavy.sh pnpm typecheck`): `Tasks: 12 successful, 12 total`.
- **The help of `main`'s new screens** (commit `1e2e07a9a`): `apps/web/help/reports.md` (RP1a's `/reports`; `/reports/[report]` takes it as the longest matching menu item), `reconciliation.md` (TC3), `settings-checklists.md` (J6's Quality checklists), `finance-expenses.md` (FN5's Expense claims), `projects-documents.md` (J7's Documents to check) and `projects-subsidy.md` (J4's Subsidy approvals), each written from the screen's own catalogue sentences. Nothing is left out: every menu item has its file. `pnpm copy-lint`: "catalogues, templates and help files are clean"; the help unit tests 19 passed; Prettier clean.
- **Part 1** (`install lint format copylint generated typecheck`): `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0.
- **Part 2** (`unit`): `=== INTEGRATION PARTIAL (unit)`: contracts 349 (27 files); db 200 (16); domain 3560 (141); web 1452 passed, 1 skipped (200); ui 107 (11); tokens 146 (3); copy-lint 20 (1); voice 49 (5); voice-agent 23 (5); tally-connector 68 passed, 1 skipped (11).
- **Part 3** (`security dbverify`): `=== INTEGRATION PARTIAL (security dbverify)`: db 2796 passed (89 files), domain 2171 passed (146), web 595 passed, 2 skipped (52). `db:verify`: "every migration is applied as it is on disk".
- **Part 4** (`audit build jsbudget gitleaks`): first `=== INTEGRATION FAILED` with only jsbudget rc=1 (twelve pages over); after `d2adb0146`: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`, every step rc=0: audit "All found vulnerabilities were already reviewed and decided to be ignored" (5 moderate), build "Tasks: 2 successful", "Every page is within its budget (107 pages)", gitleaks "36 commits scanned", "no leaks found".
- **`js-budget.json`** (commit `d2adb0146`), each reason with its measure: `/price-master` 255 (measured 254.7), `/inventory/stock/[entityId]/[itemId]` 255 (254.2), `/catalogue` 254 (253.2), `/leads` 253 (252.4), `/imports/[entityId]/[jobId]` 246 (245.3), `/admin/agents` 240 (239.5), `/converting` 215 (214.0), `/calling` 211 (210.7), `/imports/new` 207 (206.7), `/customers/[accountId]` 206 (205.8), each by 1 kB; `/admin/integrations` 250 (249.0) and `/admin/activity` 245 (244.0) by 2 kB, since a measure of a whole kB rounded can be over the next one. The closest page after the raises is `/inventory/valuation`, 249.5 of 250 (`main`'s budget).
- **Journeys and Linux baselines** (`fresh-db.sh shakti-pg-hp1-help 54331` before every run; `heavy.sh pnpm --filter web e2e:snap -- --project=<project>`):
  - desktop-light: update `--update-snapshots=changed` 329 passed, 2 skipped (11.7m), 39 pictures changed, none new; verify **329 passed, 2 skipped (11.3m), nothing changed**. Commit `cef850971`.
  - desktop-dark: update 312 passed, 19 skipped (10.3m), the same 39 changed; verify **312 passed, 19 skipped (10.2m), nothing changed**. Commit `c9fdfb189`.
  - phone: update 313 passed, 18 skipped (8.9m), 1 picture changed (`notification-settings.png`). `roles.png` still read 84 permissions, a change under the allowance, so on a fresh database `--update-snapshots=all --grep "the roles, and a change undone on one role"` remade it (passed, 15.3s; 85 permissions). Verify on a fresh database **313 passed, 18 skipped (9.4m), nothing changed**. Commit `0c95f2a69`.
  - No failure and no flaky journey in any of the six runs.
- **What changed in the pictures** (each compared with `main`'s, the differing pixels drawn over it, and looked at):
  - 37 of the 39 desktop pictures in each theme: only the top bar (y 6 to 41): a third masked button, Help, beside the notification bell and Agent Inbox, and the search box moved left; nothing below the bar. They are the pictures `main`'s slices made or remade without HP1: AU1's `admin-agents`, J7's `documents-to-check`, FN5's three expense pictures, J6's four QC pictures, J4's `subsidy-tab`, RP1a's `reports-library`, the home pages, and the rest `main` remade for its menu entries.
  - `roles.spec.ts/roles.png` (desktop both themes, and phone): the Executive's count reads 85 permissions where `main`'s reads 84 (HP1's `help.feedback.read`), plus the top bar on desktop.
  - `notifications.spec.ts/notification-settings.png`: 38 px taller on desktop and 57 px on phone, with HP1's row "Feedback sent about a screen" above AU1's two agent rows.
  - The help pictures (`help-panel.png` in each project, `print-guide-tele-caller.png`) matched as committed; the phone top bar is as on `main` (Help is in the account menu below `md`).
- **Heavy lock:** free at the end; no app left on 3031.
- **For the lead:**
  - `main` is now `650f41bb9`: #352 (`fix/shell-menu-budget`) changes `app-shell.tsx`, `nav.ts` and the whole of `js-budget.json`, and #362 FN5's expense query. `git merge-tree` shows no conflict, but HP1's Help button sits in `app-shell.tsx` and HP1's twelve raises are against the budgets #352 rewrote, so one more take of `main` is needed: rerun at least `build jsbudget` and the desktop journeys (the shell changed).
  - `js-budget.json` is a checks file, so the pull request waits for the owner's `checks-ok`.
  - `05-database.md`'s `notifications` row lists the subject types without AU1's `agent_config` (as on `main`); HP1 adds `feedback` and left AU1's line as it is.

### Integration prep ahead on VC1, 03-12-2026, cloud VM (worktree `hp1-help`, scratch branch `prep/hp1-help`, Postgres 54331; integrate.sh on 54340): blocked at the lint
An ahead-prep on VC1's head (the lead's D4): the scratch branch `prep/hp1-help`, made from `feat/hp1-help` at `327e4c267` (saved in `../hp1-help-premerge.sha`), took `main` `fbc80351c` (#352, #362, #363, HR2 #364, docs #367) and then VC1's head `fba3bb18b` (`feat/vc1-voice-command`, its migrations 0349 to 0352) by two merge commits, following slice-integration §5: `b3fbc8b77` (main) and `8f0143309` (VC1), both pushed. Nothing was pushed to `feat/hp1-help`.
- **Install:** `pnpm install --offline --frozen-lockfile` after each merge: done; the lockfile is `main`'s.
- **Migrations:** after the first merge `renumber-migrations.mjs origin/main 327e4c267` moved HP1's four to 0349 to 0352 (after HR2's 0348); after the second `renumber-migrations.mjs origin/feat/vc1-voice-command 327e4c267` moved them to `0353_hp1_help_feedback`, `0354_hp1_help_feedback_rls`, `0355_hp1_role_guide_files` and `0356_hp1_role_guide_files_rls`, with journal times after VC1's 0352 (1796215104589; HP1's 1796215105589 to 1796215108589). The script leaves an earlier run's files under the base's numbers, so the first run's 0349 to 0352 HP1 files were removed by hand; each moved file is byte for byte HP1's SQL as the last prep left it. 357 journal entries, no tag twice, each time later than the one before. `pnpm db:generate`: "No schema changes, nothing to migrate" after each renumbering. `05-database.md`'s HP1 citations now read 0353 to 0356 (the two definer rows, the `role_guide` purpose line and the `help_feedback` row); `pnpm db:docs` run after.
- **How the conflicts were settled:** the pictures (99 from `main`, VC1's two `voice-start.png`), the migration journal and snapshots and `docs/data/`: the other side's, then regenerated. `en.json`: `merge-json.py` each time, no key changed by both sides, no key twice. The copy-lint config: `merge-copylint.py` each time (for VC1 the conflict's closing marker was renamed to the one the helper reads); the button keys are the union, 407 after `main` and 408 after VC1(`confirmCommand`), none twice, with HP1's `markdownDirs`. `js-budget.json`: `main`'s whole, HP1's earlier raises dropped (not measured yet, below). Every other file merged without a marker.
- **Redefinitions checked against `main`'s latest** (value lists compared by script, the function with `diff`): neither HR2 (0345 to 0348) nor VC1 (0349 to 0352) redefines any object HP1 does; VC1's only redefined check is its own `voice_sessions_mode_check`, and VC1 adds no permission, notice type or file purpose.
  - `notifications_type_check`, `notification_preferences_type_check` (0353): `main`'s latest is still AU1's 0322; HP1's is its 23 values plus `feedback_received`, none lost, none twice.
  - `notifications_subject_type_check` (0353): AU1's 0322's 11 plus `feedback`.
  - `files_purpose_check` (0355): `main`'s latest is still F4's 0317 (FN5's 0333 only names it in a comment); 0317's 26 values plus `role_guide`.
  - `app.file_purpose_grant()` (0356): `main`'s latest is still J6's 0337; `diff` shows HP1's two `role_guide` lines added and nothing else.
  - DP1's review item 12 (AU1 restates `app.platform_only_permissions()` and `app.role_may_hold()`, HP1 `files_purpose_check`): HP1 redefines neither function (their latest are J7's 0342 and J9's 0328), and AU1 never touched `files_purpose_check`, so nothing of AU1's is lost here. DP1 has not merged: whichever of DP1 and HP1 merges second carries the other's `files_purpose_check` value (`privacy_export` beside `role_guide`).
- **Keys used twice:** none in `en.json`, the copy-lint button keys, `NOTICE_TYPES` (25), `NOTICE_SUBJECT_TYPES` (12), `NOTICE_EVENT_TYPES` (19), the command registry's imports (179) or the matrix fixture (VC1's `voice_commands` rows use `0xa9` and `0xaa` in their own table; HP1's keep `0xd0` in `help_feedback` and `0xdd` in `files`).
- **What the merge broke, and the fixes** (commit `775cf236f`):
  - #352 moved `activeNavId()` from `nav.ts` to `components/shell/nav-entry.ts`; the help registry imports it from there.
  - HR2 added three menu items, so the registry's test needs their help: `apps/web/help/hr-attendance.md` (My attendance), `hr-attendance-team.md` (Team attendance) and `hr-offices.md` (Offices), each written from the screen's own catalogue sentences. VC1 adds no menu item, so no file is due for it; `voice.md` (Talk to Shakti) still names Ask and Teach only, not VC1's Command mode: left out, as HP1's rule asks only for a file per menu item.
  - The help, nav and registry unit tests 24 passed; `pnpm copy-lint` "catalogues, templates and help files are clean"; Prettier and ESLint clean on the files.
- **Typecheck right after the merges** (`heavy.sh pnpm typecheck`): `Tasks: 12 successful, 12 total`.
- **Part 1** (`install lint format copylint generated typecheck`): `=== INTEGRATION FAILED`, only lint rc=1 (`urls_not_on_54340=0`; format, copylint, generated and typecheck rc=0, Prettier "All matched files use Prettier code style!"). The failure lines:
  ```
  FATAL ERROR: Ineffective mark-compacts near heap limit Allocation failed - JavaScript heap out of memory
  [ELIFECYCLE] Command failed with exit code 1.
  ```
- **Part 2** (`unit`): `=== INTEGRATION PARTIAL (unit)`: contracts 355 (29 files); db 201 (16); domain 3659 (143); web 1492 passed, 1 skipped (204); ui 107 (11); tokens 146 (3); copy-lint 20 (1); voice 51 (5); voice-agent 36 (6); tally-connector 68 passed, 1 skipped (11); field 68.
- **Why the lint ran out, measured** (each part of `tools/lint/run.mjs` alone through the lock, peak resident memory sampled each second; the heap is the runner's 6 GB unless named):
  - `apps/web/src` 4.19 GB, the rest of `apps` 3.94 GB, the rest of `packages/domain` 2.57 GB, the other packages 2.95 GB, `tools` 1.46 GB, the root 0.30 GB: each rc=0.
  - `packages/domain/src`: out of its heap (rc=134, 6.59 GB) in the run alone too; with a 10 GB heap it passes at 7.31 GB; one later run at 6 GB passed at 6.43 GB, so the part sits at its edge.
  - One file holds it: `packages/domain/src/command/unmasked-fields.test.ts` alone is out of the 6 GB heap (6.53 GB) and peaks at 6.80 GB with 10 GB (39 s; `no-unsafe-enum-assignment` 22 s of it). Every other file of `command/` peaks under 1.8 GB alone, `registry.ts` 1.57 GB. Typing the test's `Object.values(commands)` as `AnyCommand[]` did not lower it (tried and taken back).
  - Without HP1's two commands in the registry (taken out for the measure only, then restored) the file still peaks at 6.50 GB and `packages/domain/src` at 7.17 GB: the merged tree of `main` and VC1 is at the edge already, and HP1's two commands add about 0.3 GB. VC1's own prep passed the lint (7m19s) just under it.
- **Not run:** parts 3 (`security dbverify`) and 4 (`audit build jsbudget gitleaks`), `js-budget.json`'s measure, the journeys and the Linux baselines: the lane stops on a failure outside the merge.
- **For the lead:** the whole-repository lint needs a decision of the lead's on `main` (the domain source part's heap, or that test file's types): no split of the runner's parts helps, since the one file alone exceeds 6 GB. AG1, J10 and J8 each add commands too, so `main` meets it as they merge. Once `main` lints, this prep continues from part 1; the scratch branch's tree is `08c5392724c85f81622a6968882002d753a16c9c` (`775cf236f`).
- **Heavy lock:** free at the end; no app on 3031; no background wait left running.
