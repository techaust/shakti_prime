# Settings and administration (vs-settings)

| | |
|---|---|
| Branch | `feat/vs-settings` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A (lead to confirm), by `visual-build.md`'s last line: it adds reads across companies, and parts B and C each add a write. Two reviews |
| Usage | the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted on seat 13 (lane 548), Opus 5.6 at high, 23-12-2026 |
| State | brief drafted |
| Next step | the lead reads and edits this brief, answers *For the lead*, and cuts parts B and C into run files and branches of their own |

## Brief
The settings become pages that say what is missing, what waits for a person and what a choice does. Read `visual-build.md` first (`git show origin/docs/design-approved:docs/runs/phase7/visual-build.md` until it is on `main`), then the drawing's `pages/setup.js`, `setup.css` and `settings.js` with the lane `setup`'s report (all on `origin/docs/design-proposal`, folder `docs/13-client-packs/design-proposal/`, the report in the phase's run file `design-proposal.md`), and the audit [settings](../../14-reviews/2026-12-ux-audit/settings.md) (findings S1 to S26).

**Needs, merged first:**
- `vs-kit` (every part named below) and `vs-shell` (the page header with the way back, actions and More; tabs, filters; the settings hub);
- `fu-settings-safety` (the questions, the lists held per company, Add that never replaces; it changes ten of these files), `fu-messaging-controls` (the templates page, numbers out of use), `fu-papers` (a company's phone, email and website; `companyPaperGaps()`), `fu-page-weight` (Team, the activity and privacy sheets, the limits);
- part C also: `fu-voice-fallbacks` (voice spend and its stop), `fu-test-suites` (the Tally commands' group rule), `fu-money-confirm` (it shares `queries/tally/connector.ts`), `fu-sales-assistants` (`shadow-review-sheet.tsx`), `fu-inbox-knowledge` (`webhooks-health.tsx`);
- part A also: SR1 sessions and lockout (`feat/sr1-sessions-lockout`), which rewrites the sign-in lock;
- part B also: `fu-sales-truth` (it changes `queries/crm/list-board-leads.ts`).

Line numbers below are `main`'s on 23-12-2026 (`cfb84f977`), under `apps/web/src/` unless the path says otherwise. The `fu-*` slices move them: find the code again first.

### The split
The area has 34 addresses today, and this brief adds 13. That is more than a day, and still more than a day in two halves, so it is **three slices** (lead to confirm). They meet in no folder and can be built side by side.

| Part | Slice | Screens | Code today (lines of components) |
|---|---|---|---|
| A | `vs-settings` (this file) | company, people and a person's own settings | about 5,100 |
| B | `vs-settings-work` (new) | how sales and projects run: stages, call results, lead sources, steps, checklists, papers | about 3,700 |
| C | `vs-settings-systems` (new) | what runs by itself: connections, Tally, the assistants, privacy, the activity log | about 6,600, and 1,500 of the two reports in `screens/` |

If the lead wants two slices only, A and B are one and C stays alone; that first half is then likely to pass a day.

### What vs-shell must give (the area slices change no shell file)
- The hub's groups and entries as the drawing's `SETS`, from each person's grants, with the way back **Settings** on a phone.
- Two hub entries that have no menu entry today: **Call results and scores** (`/settings/call-results`) and **Referral partners** (`/settings/referrals`), both under `crm.config.write:all`. Their `nav.ts` ids `settings-call-results` and `settings-referrals` need a help file each, since every id has one (`help/registry.test.ts:28`). If `vs-shell` has merged without them, part B adds these two entries and nothing else there (lead to confirm).
- A page header that holds a record's **badge**, takes a form's Save and Cancel, stays in sight on a long page and becomes the bar at the foot of a phone. Roles, a pipeline and an assistant need it.
- **Numbers on the hub** ("2 missing", "3 need you", "3 to fix") are three reads on every opening of the hub. They are left out (lead to confirm); each page says it when opened. A and C keep their answers in functions the hub could call later.

### Rules for every screen of the area
1. **Kit parts only.** Each point names its parts; a part that is missing is reported, not built here.
2. **One company per page.** Where a page is one company's, its **page tabs** are the companies the person works in; one company shows no tabs. The page opens at the company chosen at the top, else the first, and the address carries it (`?company=<id>`, as `components/projects/steps-screen.tsx` and `screens/agent-runs.ts` do today) so that Back and a link keep it (S12). `fu-settings-safety` point 9 does the opening; keep its tests.
3. **Reading and changing are two states.** A page shows its values; one button in the header changes them. No setting saves by itself except a switch that names itself.
4. **Unsaved changes** are counted in the badge, and leaving asks (`fu-settings-safety` point 7's question). Its rule is reused, never written again.
5. **Permissions, checks, audit rows and events stay as they are.** The new commands and reads are only those listed under each part.
6. **Every state:** each `loading.tsx` uses the kit's shape of its page; the five addresses without one (S25: pipelines, lead sources, document requirements, notifications, Tally) and each new page get one. A failed read keeps the page and offers Try again. An empty list has its one button.
7. **Words** go in `en.json` only, by §11. Business lines have one set of names in the whole area: Farmer pumps, Home rooftop solar, Commercial solar projects, Dealers (S22). They are the catalogue's labels; the pipelines' own names in the database are the client's to rename on the page.
8. **Weight.** Most of these pages stand 1 to 2 kB under their limit. Dialogs, editors, charts and More load where they are used. No limit rises. **A new page needs a line of its own in `js-budget.json`** (a page with none fails), and that file is a check, so the pull requests of A, B and C each need the owner's `checks-ok`.
9. **Help:** the pages under `apps/web/help/` named after a screen of the part say what the screen now is.

## Part A: company, people, your own settings (this slice)

### Company
1. **Companies** (`/settings/companies`; `components/companies/companies-screen.tsx`). Today four companies show five equal buttons each (`:108` to `:151`, S4) and "Not set" reads like a value (S20).
   - A **plain table**, name first, with the brand, the state and one badge: "Ready", or "2 things missing". A row opens the company's page and has no button.
   - The person sees at once which company cannot print a whole quote.
2. **A company's own page, new** (`/settings/companies/[id]`, guarded as the list is). It gathers the five dialogs of the list.
   - Header: way back Companies, the badge, **Edit details** as the main action, **Print a proof page** as the other; More holds Logo and letterhead, Bank account and Phone numbers.
   - The **band**: "Quotes print without a GSTIN and a bank account", with **Add them**, which opens the first missing thing.
   - Three **sections** of **label-and-value lists**: On every paper (registered name, GSTIN, address, phone, email, website, letterhead with the day it was added); Payments (bank account, UPI ID); Phone numbers (calls, WhatsApp, and the numbers out of use with Bring back from `fu-messaging-controls`). A missing value says Missing where a paper needs it and Not added where it does not. The bank account shows only that it is recorded: the DTO never carries it (`packages/contracts/src/dto/entity.ts:20`).
   - **What counts as missing** is what `companyPaperGaps()` names (address, GSTIN, bank account; `packages/domain/src/queries/org/paper-gaps.ts` on `fix/fu-papers`). Its rule is taken out as a pure function that both use, so a quote and this page never disagree. A missing UPI ID, logo or phone number is shown and not counted (lead to confirm).
   - **Read:** no new query. `listEntities` and `listEntityChannels` (`actions/org.ts`) and `listCompanyBranding` (`actions/files.ts:142`) exist; an id outside the person's companies answers as not found.
3. **Prices and tax** (`/settings/tax`), not drawn. Two tabs, GST rates and Solar split; the rate in force first and the older ones behind "Earlier rates"; one main action, Add a rate, with Add a split on its own tab. The one-company Accounts wording is `fu-settings-safety`'s (S10); keep it. No rate, date or rule changes.
4. **Message templates** (`/settings/whatsapp-templates`; S8, S11). Today 32 forms with 32 Save buttons.
   - Company **tabs with counts** of the messages that do not go out; the **band** "2 messages do not reach customers", with See them, which filters the table.
   - A **plain table**: Message, Template, State (Goes out, Switched off, No template, Waiting for WhatsApp, Refused by WhatsApp). A row opens **one message's page, new** (`/settings/whatsapp-templates/[message]?company=`): the template, what it carries, a **switch**, one Save. Save with no template answers with an error on the box (`templates-screen.tsx:178` returns in silence today).
   - Register a template and its dialog are `fu-messaging-controls`'s, placed in the header.
   - **Read:** `listWhatsAppTemplateSettings` holds it all (`packages/domain/src/queries/messaging/milestones.ts:159`); the state is a pure function over it.
   - **Not possible:** the text customers read (only the name, label and values are kept, `packages/db/src/schema/whatsapp.ts:320`) and "sent for approval on"; the page shows the day the state last changed (`status_at`).
5. **Payment terms and Lenders**, not drawn, by the layout of the others. Payment terms: company tabs, business line as chips, the terms in force as the table, earlier versions folded, **Change terms** in the header. Lenders: company tabs, a table with In use or Not used, **Add a lender** in the header; a row opens its dialog.

### People
6. **Team** (`/admin/users`; `components/users/users-screen.tsx`). It opens on the people who need something.
   - **Page tabs with counts:** Needs you, Working, Invited, Suspended, All. With nobody in Needs you the page opens on Working and says so. A **filter row** that applies at once: name or email, company, role. The address keeps view and filters.
   - A **plain table**: Person (with roles and companies beneath), What it is about, Last here. A row opens the person. **Roles** and **Invite a person** in the header; `?invite=1` still opens the invitation (`screens/palette.ts:57`).
   - **Needs you, new**, holds three facts and no judgement: could not sign in within the last hour; suspended or gone but still owns open leads; invited and never signed in. How many days an invitation may wait is nobody's setting, so none is invented: it counts from the first day (lead to confirm).
7. **A person's own page, new** (`/admin/users/[id]`). It takes the place of eight actions behind three dots.
   - Header: way back Team, the name, a badge only when something is wrong, "Lead Converter, with 37 open leads". **Change roles**, and More with Move all leads, Reset authenticator app and Suspend (or Let them work again), each with its question and each only when `screens/user-roles.ts` allows it.
   - The **band** only when the person was refused by the sign-in lock: "Locked out after wrong passwords. The last try was today at 10:42. Speak to the person first." with **Let them try again**, which is today's `admin.user.lock.clear`. Today that action is offered for everyone (`screens/user-roles.ts:48`).
   - **Sections:** What they can do (each company with its role, the role a link; "No access" where none); Signing in (email, phone, authenticator app, last signed in); Signed in on (the browsers of `listUserSessions` and the phones of `phones-sheet.tsx`, one Sign out a row).
   - Words use the person's name or "they": no gender is recorded, so the drawing's "Let her try again" cannot be written.
   - Your own page shows the same without the actions a person may not take on themselves.
8. **Roles** (`/admin/roles`). A table: the role with one sentence on what it is for, how many people hold it, and "Changed 04-12-2026" when an Executive has changed it. The sentence is catalogue text about the role as seeded; for a changed role the date says it may differ (lead to confirm). `listRoles` has every value (`packages/domain/src/queries/admin/roles.ts:62` to `:74`).
9. **One role** (`/admin/roles/[roleKey]`; `components/roles/role-editor.tsx`, 80 equal boxes and a bar that hides the keyboard's place, S14).
   - **Page tabs with counts:** Can do, Not given, Other roles only (with why: Executives only, cost holders, or kept by the Executive). **Find a permission** filters as one types. Sections by module, as `byModule()` groups them today; the drawing's own grouping is not taken (lead to confirm).
   - Can do and Not given follow the **saved** role: a changed row stays where it is, marked "Was own" or "Was not given", so nothing jumps while a person works.
   - **Undo changes** and **Save changes** in the header that stays in sight. Save asks with the list of changes, the people it reaches and the cost warning it has today (`save-role-dialog.tsx`, `costWarning()`). The version check stays. No new read.

### Your own settings
10. **Your profile** (`/settings/profile`), not drawn (S23). Sections in one column: Your mobile numbers (one form with a box per company and one Save, which sends only the changed ones through today's command and says which failed), Taking new leads, Where you are signed in, Password (an ordinary button), Sign out. The addresses `#dial-phone` and `#change-password` keep working (`components/calling/call-bar.tsx:255`, `components/shell/profile-menu.tsx:122`).
11. **Notification settings** (`/settings/notifications`; S13).
    - Kinds are grouped by the work they belong to, with a **tick box** for here and one for the phone, and one Save. Quiet hours take the product's own time boxes, not the browser's (`notification-settings.tsx:117`, `:131`).
    - **Only the kinds a person can receive.** No list of who receives what exists; the recipients sit in each command. A pure map in `packages/domain` from each `NOTICE_TYPES` entry to the grants of its recipients, with a test that every kind is in it, checked against the commands that write each kind. When a kind's recipients cannot be told from grants, it is shown to all. The command keeps saving every kind, so a hidden one keeps its value (lead to confirm; if the map proves unsure, group only and say so).

### New in the domain
| Read | For | How, and its cost |
|---|---|---|
| `admin.users.list` takes `view`, `q`, `entityId`, `roleKey` | 6 | the same query with more conditions; the staff list is a few hundred rows and is sorted whole today (`list-users.ts:27`) |
| `admin.users.counts` | 6 | one grouped read of `users`, joined to the two reads below |
| Open leads per person | 6, 7, and the person's Move all leads | `opportunities` grouped by `owner_id` for a page's people, open and not archived, in the request's companies, off `opportunities_entity_owner_idx`; for Needs you, only suspended or gone people |
| Refused by the lock in the last hour | 6, 7 | the newest `auth.sign_in` rows refused as locked per person, off `audit_logs_actor_created_idx`, newer than their last sign-in and their last lift. Such rows name no company, so the policy `audit_logs_read` shows them only to `audit.read:all`; a person without it sees no band |
| `admin.user.read` | 7 | `loadUserDto()` (`packages/domain/src/queries/admin/user-dto.ts:12`) behind `admin.users.write:all` and the scope rule of `assertUserInScope()`, with the two reads above |

**Why the audit trail and not the lock itself:** the lock is kept per account **and address** in the key-value store, so "is this person locked" has no answer there without a new record written at every failure (`packages/domain/src/auth/lockout.ts:85`). The trail has the refused try (`auth/create-auth.ts:678`, with the person as the actor when the email is known), and SR1's branch keeps the row. The page therefore says when the person was last refused, never that they are locked everywhere (lead to confirm).

**What the drawing shows and the product cannot (A):** "5 wrong passwords" as a number (the trail tells it only by counting rows; leave the number out); the text of a WhatsApp message; a role's sentence that follows its changes.

**Early check (A):** the five reads with their tests before any screen: denied (no grant; the GM), wrong company, one person's page for someone outside the reader's companies, a suspended owner with leads in two companies while only one is in the request, a lift that ends the band, a sign-in that ends it, a try from another person's email that names no account; the notice map with its completeness test; the gaps function used by quote and page alike; `EXPLAIN (ANALYZE)` at volume of the leads per person and the refused tries (`packages/domain/tests/spike/lists.ts` is where today's lists are measured).

**Journeys (A):** mend `admin`, `access`, `roles`, `channels`, `print`, `files`, `catalogue`, `whatsapp-quotes`, `finance`, `loans`, `profile`, `sign-ins`, `notifications`, `handover` (all `apps/web/e2e/*.spec.ts`; none loses a check). New: `settings-company.spec.ts` (from the badge through Add them to Ready) and `settings-people.spec.ts` (Needs you, a locked person let in again, a suspended person's leads moved). Pictures in light, dark and phone of every page of points 1 to 11, with the band and without it, and one form with an error. A person made by one journey must not enter another's Needs you picture.

**Files owned (A):** `app/(bos)/settings/{companies,tax,whatsapp-templates,payment-terms,lenders,profile,notifications}/**`; `app/(bos)/admin/{users,roles}/**`; `components/{companies,tax,whatsapp-templates,users,roles,profile}/**`; `components/finance/{payment-terms-screen,terms-editor}.tsx`; `components/loans/{lenders-screen,lender-dialog}.tsx`; `components/notifications/notification-settings.tsx`; `screens/{companies,user-roles,roles}.ts`; `actions/{admin,org,tax,whatsapp-templates}.ts`; `packages/domain/src/queries/admin/**`, `queries/org/**`; their contracts, tests, help files and `en.json` keys; their lines of `js-budget.json`.

**Do not touch (A):** the commands, `auth/**`, `lockout.ts`; `components/converters` (vs-leads), which takes `MoveLeadsForm` and `useMoveLeadsNotice` from `components/users/user-dialogs.tsx` (`converters-screen.tsx:27`): keep both exports as they are; the rest of `components/finance`, `components/loans` and `components/notifications`; `actions/profile.ts`'s theme part (vs-shell).

## Part B: how sales and projects run (`vs-settings-work`)

1. **Pipelines and stages** (`/settings/pipelines`; five settings on one page of 5,800 px, S9).
   - Business lines as **page tabs with their open leads**; a table Stage, Needed before a lead moves on, Open leads; the Times as a label-and-value list; **Change this pipeline** in the header. When a company has a pipeline of its own it is a tab beside the shared ones, named with the company.
   - The page reads only its own setting; today it reads six at once (`app/(bos)/settings/pipelines/page.tsx:37`).
2. **Change a pipeline, new page** (`/settings/pipelines/[key]/edit`): names, order, needs and times, saved **once**. Rows with the name on its own line, move up and down as buttons, remove, Add a stage; Won and Lost close the list. The needs open in a small dialog of tick boxes over `RECORDED_STAGE_EXIT_FIELDS`. A stage that cannot be removed says why on the row, not after Save, for what the page can know (protected, first, closing, open leads).
   - **New command `crm.pipeline.save`** (`crm.config.write:all` as the five it joins, and people only). One transaction: it locks the pipeline and its stages as the five commands do, applies names, needs, times, new stages, removed stages and the order, and writes one audit row per changed thing. It **shares the five commands' own checks** by taking them out as functions (`packages/domain/src/commands/crm/pipeline-settings.ts:143`, `:158`, `:172` and `archiveStage`'s refusals), never copying them. It carries the pipeline as the person opened it and refuses with `conflict` when another Executive changed it meanwhile; the page keeps what was typed. A shared pipeline still needs a request for every company.
   - The five commands stay in the registry, since API callers and tests use them (lead to confirm).
   - Save with nothing changed answers "Nothing has changed" (`components/pipelines/pipeline-card.tsx:89` is silent, S8).
3. **Call results and scores, new address** (`/settings/call-results`). Tabs: Shared by all, then each company. The call results as a read table with the number key a caller presses; the score as a read list; **Change call results** and **Change the score** each open today's editor.
   - **The business line stays.** A list can belong to a company, a business line or both (`packages/domain/src/queries/crm/pipeline-settings.ts:234`); the drawing shows the company alone. Chips below the tabs keep the choice, and the page says which list applies where: "This company uses the shared list" (`dispositionPrecedence()`).
   - "A lead starts at 50" is true (`packages/db/src/schema/opportunities.ts:49`) and is said from that constant, not typed.
4. **Referral partners, new address** (`/settings/referrals`), with the commission rules as its second tab: `referrals-editor.tsx` moved, not changed in what it does. Commission figures nobody has set show as not set.
5. **Lead sources** (`/settings/lead-sources`): company tabs; a table Source, Where its leads go, Last lead, State (Connected, Not finished, Website key off); a row opens the source with its keys. **Add a source** in the header. A source whose questions are not matched is "Not finished", from `mapIsComplete()`.
6. **Steps** (`/settings/project-steps`): company tabs, then per business line a table Step, What it asks for; **Change these steps** opens a page of its own (`/settings/project-steps/edit?company=&line=`) with each name on its own line (the name box is unusable on a phone today, S1; `fu-settings-safety` point 3 mends the row). Publishing asks: "Projects already running keep the steps they have." **The number of them is left out:** counting them needs a new read, and the sentence is enough (lead to confirm).
   - **What the step's line shows, new:** the number of checks in its checklist and of papers asked for. Checklists join by the step's key (`listChecklists` answers by step, `packages/domain/src/queries/projects/qc-queries.ts:100`). Papers belong to fixed steps per kind of installation (`DOCUMENT_STEP_KEYS`, `packages/contracts/src/documents/index.ts:62`), so a step of the client's own never has papers: it says nothing, never "none". Both are existing reads run side by side, one company at a time.
7. **Checklists** (`/settings/checklists`): company tabs and business-line chips; a table Step, What is asked, Last changed; a row opens the checklist's page (`/settings/checklists/edit?company=&line=&step=`) with one row an item, and Save publishes a new version as today. Saving an empty list asks first, since it removes the checklist.
8. **Papers to collect** (`/settings/document-requirements`): company tabs, chips Standard installation and PM Surya Ghar; the papers under each step with Must have or Good to have; the switch "A person looks at every paper before it is filed" with its question (`trial-setting.tsx`).
   - **Add a paper, new page** (`/settings/document-requirements/new`): the step, the paper, must or good. Papers the step has are shown and cannot be chosen, with a link to change them (`requirementsToAdd()` and the command's `mode`, both `fu-settings-safety`'s).
   - **The order stays changeable:** a requirement has a position (`packages/domain/src/queries/documents/documents.ts:127`), which the drawing forgets. The row's More has Move up and Move down: two calls of `documents.requirement.set`, and one that fails leaves the order as the page then reads it again.

**New read (B):** open leads per stage of the shown pipelines, `opportunities` grouped by stage for open leads in the request's companies, off `opportunities_pipeline_stage_idx`. The board counts so already (`packages/domain/src/queries/crm/list-board-leads.ts:117`): take its count out as a function. The figure is of the companies the person views, while a removal is refused for any lead in any company (`app.stage_has_open_leads()`), so the refusal still needs its sentence.

**Early check (B):** `crm.pipeline.save` with denied, wrong-company, one-company-on-a-shared-pipeline and happy-path tests; every refusal of the five commands met through it; two Executives at once; a lead moved into a stage while it is removed; all or nothing (a refused removal leaves the new names unsaved); the audit rows; the command in the registry's lists; the count with its `EXPLAIN (ANALYZE)`. A property test that the save equals the five commands run in turn is worth its time.

**Journeys (B):** mend `pipelines`, `lead-sources`, `projects`, `qc-costs`, `documents`, `settings-safety`; new `settings-pipeline-save.spec.ts` (change three things, save once, a second Executive is told). Pictures of points 1 to 8, each editor on a phone with a long name.

**Files owned (B):** `app/(bos)/settings/{pipelines,call-results,referrals,lead-sources,project-steps,checklists,document-requirements}/**`; `components/{pipelines,lead-sources}/**`; `components/projects/{steps-screen,checklists-screen}.tsx`; `components/documents/{requirements-screen,trial-setting}.tsx`; `screens/{pipeline-settings,lead-sources}.ts`; `actions/{crm-settings,lead-sources}.ts`; `commands/crm/pipeline-settings.ts`, `queries/crm/pipeline-settings.ts` and the count taken out of `list-board-leads.ts`; their contracts, tests, help files, `en.json` keys and `js-budget.json` lines.

**Do not touch (B):** `components/documents/flow-choice.tsx` beyond its use (the customer's papers use it, `customer-documents.tsx`); the rest of `components/projects` and `components/documents` (vs-projects); the leads board (vs-leads); any default of `workshop-defaults.ts`.

## Part C: what runs by itself (`vs-settings-systems`)

### Connections
1. **Is everything working?** (`/admin/integrations`; ten sections and no line that says whether all is well, S15).
   - The page's first line answers: "Yes. All connections are working." or "No. 2 of 8 connections need a person.", with the time it was checked. A read that failed is never a Yes: "One connection could not be checked."
   - **What to do:** the **to-do list**, one button a row, each in words for the office: a silent Tally computer (See the computer), a source not finished (Connect it, to part B's page), deliveries that failed (Process again), messages that failed to go out (Send again), a nightly task that did not run.
   - **All connections:** a table Connection, Last 24 hours, Last, State. The figures are the last **24 hours** as counted, not the drawing's "Today" (`packages/contracts/src/api/admin-integrations.ts`, `received24h` and the rest).
   - **Check again** in the header; More holds Time one message, Check waiting files again and **See the details**.
   - A new page, `/admin/integrations/details`, holds what is there today for whoever repairs: failed deliveries, undelivered events, queues, the nightly tasks, WhatsApp's numbers. Every button of today keeps its place there.
   - **How:** a pure function over `readIntegrationHealth()`'s answer gives the verdict, the list and the states, with a unit test per state. No new read. Its limits are those the health check and its alerts use; none is invented.
   - Voice's spend and stop (`fu-voice-fallbacks`) stand on the assistants' page and as one row here (lead to confirm).
   - **Leads without an owner** (`unowned-leads.tsx`) go to Leads: `vs-leads` shows them. Until it has merged they stay on the details page (lead to confirm the order).
2. **Tally** (`/admin/integrations/tally`; S16). The **band** for a silent computer, with what to say to the office. A card per computer (last heard, what it reads, its version) with More: Make a new key, Stop this computer. A table of the companies read, with More: Read again from the start, Stop reading it. **Set up a computer** in the header; its More has Link a Tally company and Add a new version.
   - **Set up a computer, new page** (`…/tally/new`): numbered steps, the key with a **Copy** button, then "Waiting for the computer to answer", which asks the page's own read every 10 seconds for 10 minutes and then offers Check again. The key is shown once, kept only in the page, never logged and never in the address; leaving asks.
   - **Add a version, new page** (`…/tally/versions`): `tally-releases.tsx` moved out of the daily page.
   - The Tally checks stay with `vs-money` (`tally-checks-screen.tsx`, `confirm-check-dialog.tsx`).

### The assistants
3. **Plain names, in the catalogue only.** Lead sorting, WhatsApp replies, Call notes, Draft quotes, Project follow-up and Morning briefing for `agents.names`; Practises, Suggests, Asks first and On its own for `agents.autonomy`; "assistant" for "agent" in every sentence. A search finds 37 values in `en.json` with an old name, six of them error sentences (`errors.call_recording_pending` among them). The keys, roles, action types, permissions, `agent-defaults.ts`, prompts and eval sets are not touched. The Inbox, Home and Activity log read the same keys, so they change too: `vs-insight` uses these names (lead to confirm the names).
   - The assistants' own texts to staff may still say an old name, since those come from prompts. List any you find; change none.
4. **Assistants** (`/admin/agents`).
   - **Stop all assistants stands in sight** in the header, as a danger button, never under More. One question, with what stops and what does not: "They stop from their next step. What already waits in the Inbox stays there, and cannot be approved until they work again. Calls, messages by people and leads go on." **Stop all assistants** or **Let them work**. It is shown to whoever holds `agents.killswitch`, on a phone in the bar at the foot. When all are stopped the page says so in a band, with **Start them again**, which asks too.
   - Today it is one press (`components/agents/agents-screen.tsx:246`), and `fu-settings-safety`'s brief keeps it so. The approved drawing asks; this brief follows the drawing: two presses, nothing to type (lead to confirm). A stop that fails keeps the question open with the reason and Try again, and never looks like a success.
   - At a company, the button says **Stop all at** that company, since that is what the command does there. Viewing every company it stops the group.
   - A band when an action type has earned its sign-off (See its record). **Figures:** Spent today with the limits' sum, or "No limit set"; This month beside last month by the same day.
   - A table: the assistant with one sentence on its work, What it may do, Spent today, People agreed. "What the words mean" is folded below. An assistant with no limit is "Off, no daily limit".
5. **One assistant, new page** (`/admin/agents/[agent]?company=&view=`), three tabs.
   - **What it may do:** each kind of work with its choice; a kind that only practises says so without a box; a kind that earned it has "Let it do this on its own", with the question, which is today's `agents.promotion.signoff`. Then the daily limit. One **Save changes**; More holds Stop this assistant.
   - The page works at the group or at a company, as today. The drawing puts a company's box above a limit "for all four companies": the limit saved is always the level's in the box, and the group's limit is named beneath it.
   - **New command `agents.settings.save`** (`agents.autonomy.write:all`, people only): one assistant at one level, its limit and its kinds of work together, each through `upsertAgentConfig()` and the checks of `agents.config.set` taken out as one function (`packages/domain/src/commands/agents/config.ts:83`, `:122`). On its own is refused as today: only the sign-off gives it. It carries the values the person saw and refuses with `conflict` when they changed, since the nightly check can take an assistant back in between. One audit row per changed setting. (Lead to confirm; without it, one Save would be up to six separate writes that can fail half-way.)
   - A General Manager sees the same page to read, with Stop and without the boxes.
   - `/admin/agents?company=<id>` keeps working: a notice links to it (`app/(bos)/admin/agents/page.tsx:41`).
6. **Its record**, one page in place of five reports (S18; `agents/{shadow,copilot,concierge,sizing,orchestrator}`). The old addresses redirect to the tab with the company and dates they carried.
   - Company and period in the address (at most 92 days, `packages/contracts/src/triage.ts:63`). **Figures:** People agreed, Suggested, Cost of one lead; a verdict sentence from the promotion rule's own figures; **the weekly line** with the goal as a second line and the figures as a table (new); By kind of work; Where people did something else, with **Look at a few** in place of the five sample pages, which stay as they are; Print.
   - **Two measures are never mixed:** how far practice matched what people did (`shadow-pack.ts`, `shadow-report.ts`) and how often people approved without a change, which alone earns On its own (`packages/domain/src/ai/promotion.ts:46`). Each figure says which it is; the drawing's one "People agreed" does not.
   - What only one assistant has (WhatsApp replies' hand-offs and refused texts, Lead sorting's repeats) stays as a section of its tab. Morning briefing has no report: the tab says it writes a summary and suggests nothing.
   - Under 200 decisions the verdict says how many there are, and a week without decisions is a gap in the line, not 0 %.
7. **What it did** (`/admin/agents/runs`, and one run): the tab opens the same list with the assistant chosen, for people with `AGENT_TRACES_REQUIRE` only, which a General Manager does not hold. Company and ending filters, Show more.
   - A run's page: what it was for, how it ended and why, the lead's or project's name as a link, then "The full text", folded.
   - **Possible with a small read:** the name of what the run was about. `agent_run_traces` keeps its subject (`packages/db/src/schema/agents.ts:368`), so a page of runs is joined to the lead, customer or project under the reader's own policies; a run without a trace has no name and says "Not recorded".
   - **Not possible:** "What it read" and "Who was present" as facts, and the sentence why for every kind. Only a proposal's `note` and the filter's reason exist, so the page shows those, and otherwise how it ended. To record more is a change to the agents, which this build does not make.

### Safety
8. **Privacy cases** (`/admin/privacy`, a case, incidents), not drawn. Views with counts (Open, All) in place of links; a table with the customer first and the day it is due, in words when it is near; a case's page says what it waits for in the band. An incident's buttons keep `fu-settings-safety`'s words. The company stays a tab: cases of every company at once would be a new read and is **not built** (lead to confirm).
9. **Activity log** (`/admin/activity`), not drawn: the filter row applies at once with the dates and outcome in the address; the person's name first, then what they did; the details sheet unchanged. On a phone a row is two lines (S21).

### New in the domain
| Read or write | For | How, and its cost |
|---|---|---|
| `agents.settings.save`, a write | 5 | as point 5 says |
| Last month to the same day | 4 | `readAgentSpend()` (`queries/agents/spend.ts:29`) reads from the first of last month instead of this month, with one more filtered sum: about twice the rows of `agent_runs`, off `agent_runs_entity_created_idx`. A 31st compares with last month's last day. `fu-voice-fallbacks` owns the file until it merges |
| The agents' page may read spend | 4 | `loadAgentSettings()` already has today's spend per level; the month needs the read above under either agent control, as `app.voice_spend()` has it, not under `admin.integrations.write` |
| Share by week | 6 | two groupings by IST week over the scans the report makes already: the practised actions (`shadowedSql()`, `shadowActionsSql()`; `agent_actions_shadow_idx`) and the decisions (`agent_actions_record_idx`). At most 14 rows |
| Subject's name of a page of runs | 7 | one lookup per run by the trace's unique key, then three reads by id |

**What the drawing shows and the product cannot (C):** the names of customers a message did not reach (health holds a count; the names are in the chats, so the row says how many and opens Messages); "3 leads wait in a form nobody connected" (no read finds them; the row names the source that is not finished, without a number); a customer's name on a run with no trace; the two facts of point 7.

**Early check (C):** `agents.settings.save` with denied (a General Manager, an agent), wrong company, group level from one company, On its own refused, an unknown kind, a change made meanwhile, a demotion between opening and saving, all or nothing, audit rows; the four reads with their denied and wrong-company tests and `EXPLAIN (ANALYZE)` at volume; the verdict function's table of states, a failed read included. State in the report that no path of `EVAL_PATHS` (`.github/workflows/automerge.yml:131`) changed.

**Journeys (C):** mend `integrations`, `tally`, `tally-read-again`, `tally-releases`, `agents`, `autonomy`, `agent-traces`, `triage`, `copilot`, `concierge`, `shadow-pack`, `phase6-reports`, `sizing-agent`, `orchestrator`, `privacy`, `admin` (activity), and the old names wherever a journey reads them (`messages`, `click-to-dial`, `roles`). New: `assistants.spec.ts` (stop all by keyboard and on a phone, an approval refused meanwhile, start again; one Save for two choices and a limit) and `everything-working.spec.ts` (a Yes, a No with its button, a read that failed). A journey that stops all assistants stops them for every other journey on that database: it stops them at one company and in one project, and starts them again whatever happens, as `agents.spec.ts` does for one assistant today (its `KILL_SWITCH`). Pictures of points 1 to 9 in both states of the stop.

**Files owned (C):** `app/(bos)/admin/{integrations,agents,privacy,activity}/**`; `components/{integrations,privacy,activity}/**`; `components/tally/{tally-connectors-screen,read-again-button,read-again-dialog,tally-releases}.tsx`; `components/agents/{agents-screen,agent-runs,agent-run-trace,agent-shadow-report-page,shadow-*,print-*}.tsx`; `screens/{agents,agent-runs,shadow-report,integrations,privacy,audit}.ts`, `screens/{copilot,concierge}/**`; `actions/{agents,agent-runs,copilot,concierge,integrations,tally-releases,tally-read-again,privacy}.ts` where a screen above is the only caller; `queries/agents/{settings,spend,runs,shadow-report,shadow-pack,copilot}.ts`, `commands/agents/config.ts`; the `agents.*` names and levels of `en.json`; their contracts, tests, help files and `js-budget.json` lines.

**Do not touch (C):** `packages/domain/src/ai/**` (all of it, not the eval paths alone), `apps/voice-agent`, `packages/voice`; `components/agents/{inbox-screen,edit-suggestion-dialog}.tsx` (vs-insight) and `quote-suggestion-panel.tsx` (vs-sales); `components/tally/{tally-checks-screen,confirm-check-dialog}.tsx` (vs-money); `observability/integration-health.ts` beyond what the verdict needs; the alerts' thresholds; retention and masking of traces.

## Not in this area
| Screen | Where | Why |
|---|---|---|
| Shifts, Leave, Holidays, Offices, Incentive rules | `vs-money` | their files are in `components/hr`, their findings in the audit finance-hr. The hub lists them; `vs-money` takes rules 1 to 9 for them (lead to confirm) |
| Hubs and bins; Bring in a file | `vs-stock` | its outline holds stock and imports |
| Who takes leads (`/converters`) | `vs-leads` | no lane drew it; it shares the handover with the leads' screens (lead to confirm) |
| The hub itself, the menu, theme and Sign out | `vs-shell` | |
| May a Project Manager read steps, checklists and papers | the owner | left open by the lane `setup`; nothing changes until it is answered |

## For the lead
1. The split in three, the names and branches of B and C, and Tier A for each.
2. The question before Stop all assistants (part C, point 4), against `fu-settings-safety`'s one press.
3. The six assistants' names and four levels, before `vs-insight` builds on them.
4. The two new commands: `crm.pipeline.save` and `agents.settings.save`.
5. "Needs you" and the lock read from the activity record (part A, points 6 and 7).
6. The hub without numbers, and its two new entries in `vs-shell`'s brief now, before it is built.
7. The owner's `checks-ok` on three pull requests, for the new pages' lines in `js-budget.json`.
8. Every other choice marked (lead to confirm) above.

## Review checklist
- **The 10/10 checklist** of `visual-build.md`, screen by screen, for each role that opens it: Executive all; General Manager the assistants, privacy, activity; Accounts tax and activity; everyone their profile and notifications. A person with one company sees no company tabs.
- **Nothing lost:** each action, box and sentence of today's page has its new place, listed in the report beside the drawing's differences. `?invite=1`, `?company=`, the profile's two anchors and the five old report addresses still work.
- **Access:** every new page has `screenAccess()`; an id in the address outside the person's companies is not found, with the same answer as one that does not exist; every new read and write is refused for the wrong role and company on the server, whatever the page hides.
- **Writes:** one press one transaction; the checks are shared, not copied; `conflict` keeps what was typed; one audit row per change, no secret in it; a double press acts once.
- **Serious actions:** each question names what happens; the stop is in sight, works by keyboard and at 320 px, and its failure cannot be missed; Tally's key is nowhere but on the page.
- **Truth:** a missing value says so; no figure, limit, name or date of the drawing is in the code, a test's expected copy or a picture; a failed read is never "all is well"; the two measures of agreement are named apart; nobody is called locked when only a try was refused.
- **No assistant changed:** no file of `packages/domain/src/ai`, no prompt, default, eval set or action type.
- **Phone:** the header's actions in the bar at the foot, names on their own line in every editor, no table cut, 44 px targets, focus never under the bar.
- **Weight and speed:** no limit raised; a page reads only what it shows; `EXPLAIN (ANALYZE)` for each new read.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-settings <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-settings blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Built beside you
| Slice | Meets this one where |
|---|---|
| `vs-kit`, `vs-shell` | before it; their files are closed to it |
| `vs-home` | after `vs-shell`; reads the assistants' names |
| `vs-leads` | Who takes leads, Move all leads' form, leads without an owner, the leads board's count |
| `vs-sales` | the quote's draft panel; prices, never the tax page |
| `vs-stock` | hubs and bins, bringing in a file |
| `vs-projects` | the rest of `components/projects` and `components/documents` |
| `vs-money` | Tally checks, `components/hr`, the rest of `components/finance` |
| `vs-insight` | the Inbox, the assistants' names, reports |
| `vs-public`, `vs-print`, `vs-field` | the proof page's look is `vs-print`'s; nothing else |
| `vs-settings-work`, `vs-settings-systems` | parts B and C, once cut out; shared lists only |
| SR1 sessions and lockout (`feat/sr1-sessions-lockout`), in the merge queue | the sign-in lock and session length: part A waits for it |
| The `fu-*` slices | those under **Needs**; by their diffs of 23-12-2026 the others touch no file of this area but `screens/audit.ts` and the shared lists, which take lines from several (for example `fu-hr-leave`, `fu-files-guides`) |
| CL1, the client's answers | sets values on these pages (companies, templates, terms) whenever they arrive; it changes no screen |

## Report

## Review
