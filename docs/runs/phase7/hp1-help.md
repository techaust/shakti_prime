# HP1 In-app help, feedback and the guides per role (Phase 7)

| | |
|---|---|
| Branch | `feat/hp1-help` on GitHub, from `main` `4534c16e` (last migration 0291) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | C ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | briefed 30-11-2026 06:45 UTC; builder on Opus 5.5 at high effort (the seat's own account), stopped blocked and started again on the lead's answer 30-11-2026; done 30-11-2026 on Opus 5.5 at high effort |
| State | built, report done |
| Next step | the lead: review, journeys and Linux baselines, integration |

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

