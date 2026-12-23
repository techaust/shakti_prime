# Settings and administration (vs-settings)

| | |
|---|---|
| Branch | `feat/vs-settings` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A (confirmed, mark 1): it adds reads across companies, and parts B and C each add a write. Two reviews |
| Usage | the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted on seat 13 (lane 548), Opus 5.6 at high, 23-12-2026; brought up to date on seat 2 (lane 687), Opus 5.6 at high, 23-12-2026 |
| State | brief up to date with what is ruled on 23-12-2026 by 15:00 UTC; the draft's twenty marked choices are settled |
| Next step | the lead answers the open points under *For the lead* and cuts parts B and C into run files and branches of their own; then the early check, once its row under *Needs* is on `main` |

## Brief
The settings become pages that say what is missing, what waits for a person and what a choice does. Read first, on `main`: `visual-build.md` and `visual-borders.md` (this folder), its *Settled after this page was drafted* included, which **holds where this brief says otherwise**; then the drawing's `pages/setup.js`, `setup.css` and `settings.js` with the lane `setup`'s report (all on `origin/docs/design-proposal`, folder `docs/13-client-packs/design-proposal/`, the report in the phase's run file `design-proposal.md`), and the audit [settings](../../14-reviews/2026-12-ux-audit/settings.md) (findings S1 to S26).

**How a choice is marked.** "(confirmed, mark 5)" is a choice the lead has confirmed, by its number in the rows *settings* of `visual-borders.md` §2; "border 5" is a row of its §1; another source is named in words. "(lead to confirm)" is still open, and all of those stand under *For the lead*.

**Needs, merged first.** On `main` at `dbef41625`: SR1 sessions and lockout, `fu-papers`, `fu-page-weight`, `fu-field-jobs`, `fu-sales-truth`, `fu-sales-assistants`. **Not on `main` on 23-12-2026, 15:00 UTC:**

| Slice | What it brings | For |
|---|---|---|
| `vs-kit`, then `vs-kit-more` | every part named below; from the second the fold and a plain table's sorting sign | A, B, C |
| `vs-shell` | the page's header with the way back, badge, actions and More; tabs, the filter row; the settings list | A, B, C |
| `vs-shared` | `openLeadsByStage()` and `openLeadsByPerson()` (`queries/crm/open-leads.ts`) | A, B |
| `fu-settings-safety` | the one guard, the questions, `useScopedList()` and `ListWait` (rules 4 and 6); it changes files of all three parts | A, B, C |
| `fu-group-writes` | what is offered from one company (rule 10): `UserDto.canChangeAccess`, `canProcessAgain` | A, C |
| `fu-shell-search` | a person found in search opens `/admin/users?person=<id>` | A |
| `fu-teams` | `/admin/teams`, the Team field in Invite a person and in Change roles, `needsTeam()`; it takes `fu-group-writes` in first | A |
| `fu-messaging-controls` | Register a template, numbers out of use, the switch for click-to-dial, which part A calls calling from the screen | A |
| `fu-voice-fallbacks`; `fu-test-suites`; `fu-money-confirm`; `fu-inbox-knowledge` | voice's spending and its stop; the Tally commands' group rule; `queries/tally/connector.ts` and `confirm-check-dialog.tsx`; `webhooks-health.tsx` | C |
| `fu-joined-customers` | it changes a privacy case's page and dialogs | C |

The early check of a part needs neither the kit nor the shell (`visual-borders.md` §4, step 1): it starts once the other slices of its row are on `main`. `fu-phone-empty` is not waited for: whichever of the two comes second takes in the other's parts (its run file, *Built beside you*).

Line numbers below are `main`'s at `dbef41625`, under `apps/web/src/` unless the path says otherwise. The slices above move them: find the code again first.

### The split
The area has 33 addresses on `main`, `fu-teams` adds one, and this brief adds 13. That is more than a day, and still more than a day in two halves, so it is **three slices** here, and a fourth, `vs-settings-people`, has a brief of its own (confirmed, mark 2; border 2). They meet in no folder and can be built side by side; they merge in the order A, B, C.

| Part | Slice | Screens | Code today (lines of components) |
|---|---|---|---|
| A | `vs-settings` (this file) | company, people, teams and a person's own profile | about 5,800, `fu-teams`' screens included |
| B | `vs-settings-work` (new) | how sales and projects run: stages, call results, lead sources, steps, checklists, papers | about 3,700 |
| C | `vs-settings-systems` (new) | what runs by itself: connections, Tally, the assistants, privacy, the activity log | about 6,600, and 1,500 of the two reports in `screens/` |

The branches of B and C are not opened yet, so what this file says of them is their brief until the lead cuts it out.

### What vs-shell gives (the area slices change no shell file)
- **The settings list,** `/settings`, from each person's grants (`apps/web/src/menu.ts`, `SETTINGS_GROUPS`; built on `feat/vs-shell`): Company, Sales, Projects, People, Safety, Connections. The five people settings are three lines of it: *Shifts, leave and holidays*, *Offices*, *Incentive rules*. From 1280 px the list stands at the left of each of these screens; below that the header's way back says **Settings**. Neither is drawn by a page. A page below a listed one gives its own way back.
- **Its lines are the names of the screens.** Each page takes its line's name as its title: Prices and tax, Message templates, Checklists, Papers to collect, Privacy cases, Is everything working?, Tally, Assistants. The words are the group `settingsList` of `en.json`; part A changes one line there, *Team members*, to **People** (ruled by the lead in `fu-teams`' run file).
- **Teams** has its line beside People. A line needs its `nav.ts` id (`admin-teams`, from `fu-teams`), so whichever of `fu-teams` and `vs-shell` merges second puts it in the table.
- **Two lines more** (confirmed, mark 3): **Call results and scores** (`/settings/call-results`) and **Referral partners** (`/settings/referrals`), both under `crm.config.write:all`. They have no page yet, so they come with part B (border 18; `vs-shell`'s early check, 5.2): the `nav.ts` ids `settings-call-results` and `settings-referrals`, their two lines in `menu.ts`, and a help file each, since every id has one (`help/registry.test.ts:28`). Part B changes nothing else there.
- **The header of a form:** it holds a record's badge, takes Save and Cancel, counts the unsaved changes, stays in sight on a long page and becomes the bar at the foot of a phone. Roles, a pipeline and an assistant need it. Border 30 gives it to `vs-shell`; that slice's brief has `back`, `badge`, `primary`, `secondary` and `more`, and says nothing of the count or of a header that stays (lead to confirm: it is added there, before `vs-shell` is built).
- **No numbers on the list** ("2 missing", "3 need you", "3 to fix"; confirmed, mark 4): each page says it when opened. A and C keep their answers in functions the list could call later.

### Rules for every screen of the area
1. **Kit parts only.** Each point names its parts; a part that is missing is reported, not built here.
2. **One company per page.** Where a page is one company's, its **page tabs** are the companies the person works in; one company shows no tabs. The page opens at the company chosen at the top, else the first, and the address carries it (`?company=<id>`, as `components/projects/steps-screen.tsx` and `screens/agent-runs.ts` do today) so that Back and a link keep it (S12). A company chosen at the top narrows the request to it, so the first company is that one already (`fu-settings-safety`'s report, point 9): keep its journeys. `vs-settings-people` departs from this rule for three pages, and says why.
3. **Reading and changing are two states.** A page shows its values; one button in the header changes them. No setting saves by itself except a switch that names itself.
4. **One guard, one question.**
   - Unsaved changes are counted in the badge, and leaving asks. The guard is `fu-settings-safety`'s `useLeaveGuard(unsaved)` (`components/screens/use-leave-guard.tsx`), which holds a link, Back, Forward and the closing of the tab; its `ask` is for a choice on the page that would drop the changes, such as another company's tab. What leaves by code calls `askBeforeLeaving()` (`components/screens/unsaved.ts`). No other guard is written or used: `fu-money-confirm`'s `leave-guard.ts` is not for these pages.
   - A question before a serious action is the kit's `Question`. The strong actions that `fu-settings-safety` made ask (its point 5) keep their words, one key for each opening, and Cancel, Escape and the corner button held while the action runs.
5. **Permissions, checks, audit rows and events stay as they are.** The new commands and reads are only those listed under each part.
6. **Every state:** each `loading.tsx` uses the kit's shape of its page; the four addresses without one (S25: pipelines, lead sources, document requirements, Tally) and each new page get one. **A list that is read in the browser waits as `fu-settings-safety` has it:** `useScopedList()` holds one company's list at a time, and `ListWait` stands in its place while it is read or after it failed, with Try again; Add and Save are off meanwhile, and nothing of the company before stays. A failed read keeps the page and offers Try again. An empty list has its one button.
7. **Words** go in `en.json` only, by §11. Business lines have one set of names in the whole area: Farmer pumps, Home rooftop solar, Commercial solar projects, Dealers (S22). They are the catalogue's labels; the pipelines' own names in the database are the client's to rename on the page. A page whose message group is not in its line of `i18n/client-namespaces.ts` shows no words; the first of the three slices to merge owns that file's lines and `layout.tsx` of `/settings` and `/admin`, the others add theirs (border 24).
8. **Weight.** `fu-page-weight` set each page's limit about 5 % over its measured size, some 9 kB. Dialogs, editors, charts and More load where they are used. No limit rises. **A new page needs a line of its own in `js-budget.json`** (a page with none fails), and that file is a check, so the pull requests of A, B and C each need the owner's `checks-ok`.
9. **Help:** the pages under `apps/web/help/` named after a screen of the part say what the screen now is, and go with it (border 26); each part's *Files owned* lists them.
10. **What cannot be done from here is not offered** (`fu-group-writes`; ADR 0016). The server's answer decides, never a role's name.
    - **A record of the whole group** is changed only while the person acts for every active company: GST rates and splits, a role's permissions, the referral commission, a pipeline, call results or scores shared by all, the Tally computers with their keys and versions.
    - **A record of one company** is changed while that company is in the request: its details and numbers, templates, terms, lenders, teams, steps, checklists, papers.
    - **A person** is changed only where every company they work in is viewed (`canChangeAccess`): Change roles, Suspend, Let them work again, Reset authenticator app, the end of a sign-in. Their phones and their leads follow one company.
    - What is left out is said once on the page, in the words of `users.groupNote`: choose All companies at the top, and "If you do not work in every company, ask an Executive who does."

## Part A: company, people, teams, your own profile (this slice)

### Company
1. **Companies** (`/settings/companies`; `components/companies/companies-screen.tsx`). Today four companies show five equal buttons each (`:108` to `:151`, S4) and "Not set" reads like a value (S20).
   - A **plain table**, name first, with the brand, the state and one badge: "Ready", or "2 things missing". A row opens the company's page and has no button.
   - The person sees at once which company cannot print a whole quote.
2. **A company's own page, new** (`/settings/companies/[id]`, guarded as the list is). It gathers the five dialogs of the list.
   - Header: way back Companies, the badge, **Edit details** as the main action, **Print a proof page** as the other; More holds Logo and letterhead, Bank account and Phone numbers.
   - The **band**: "Quotes print without a GSTIN and a bank account", with **Add them**, which opens the first missing thing.
   - Three **sections** of **label-and-value lists**: On every paper (registered name, GSTIN, address, phone, email, website, letterhead with the day it was added); Payments (bank account, UPI ID); Phone numbers (calls, WhatsApp, the numbers out of use with Bring back, and the switch for calling from the screen, all three from `fu-messaging-controls`' numbers dialog). A missing value says Missing where a paper needs it and Not added where it does not. The bank account shows only that it is recorded: the DTO never carries it (`packages/contracts/src/dto/entity.ts:25`, `bankDetailsSet`).
   - In the numbers list every row keeps its buttons in the same place: today the 160-series row drops them to a line below while the others have them beside (`origin/docs/fu-late-finds-2`, *Goes to a visual slice*).
   - **What counts as missing** is what `companyPaperGaps()` names (address, GSTIN, bank account; `packages/domain/src/queries/org/paper-gaps.ts`, on `main`). This slice takes its rule out as a pure function, which `vs-sales` then imports, so a quote and this page never disagree (`visual-borders.md` §3). A missing UPI ID, logo or phone number is shown and not counted (confirmed, mark 5).
   - **Read:** no new query. `listEntities` and `listEntityChannels` (`actions/org.ts`) and `listCompanyBranding` (`actions/files.ts:142`) exist; an id outside the person's companies answers as not found.
3. **Prices and tax** (`/settings/tax`), not drawn. Two tabs, GST rates and Solar split; the rate in force first and the older ones behind "Earlier rates"; one main action, Add a rate, with Add a split on its own tab. "Earlier rates" is the kit's fold (`vs-kit-more`). Rates and splits are the group's: from one company there is no Add, and the note says why, in the words of `fu-settings-safety` for Executive and Accounts (S10); keep them. No rate, date or rule changes.
4. **Message templates** (`/settings/whatsapp-templates`; S8, S11). Today 32 forms with 32 Save buttons.
   - Company **tabs with counts** of the messages that do not go out; the **band** "2 messages do not reach customers", with See them, which filters the table.
   - A **plain table**: Message, Template, State (Goes out, Switched off, No template, Waiting for WhatsApp, Refused by WhatsApp). A row opens **one message's page, new** (`/settings/whatsapp-templates/[message]?company=`): the template, what it carries, a **switch**, one Save. Save with no template answers with an error on the box (`templates-screen.tsx:177` returns in silence today).
   - Register a template and its dialog are `fu-messaging-controls`'s, placed in the header. On a phone its box *Sent by the system as* cuts off its first choice (`origin/docs/fu-late-finds-2`): the whole choice is readable at 320 px.
   - **Read:** `listWhatsAppTemplateSettings` holds it all (`packages/domain/src/queries/messaging/milestones.ts:159`); the state is a pure function over it.
   - **Not possible:** the text customers read (only the name, label and values are kept, `packages/db/src/schema/whatsapp.ts:320`) and "sent for approval on"; the page shows the day the state last changed (`status_at`).
5. **Payment terms and Lenders**, not drawn, by the layout of the others. Payment terms: company tabs, business line as chips, the terms in force as the table, earlier versions folded, **Change terms** in the header. Lenders: company tabs, a table with In use or Not used, **Add a lender** in the header; a row opens its dialog. The lenders list is this slice's; an account's loans (`components/loans/account-loans.tsx`, `loan-dialogs.tsx`, `actions/loans.ts`) are `vs-customers`' (border 21).

### People
6. **People** (`/admin/users`; `components/users/users-screen.tsx`). The screen called Team members takes the name **People** here, and `/admin/teams` is **Teams** (ruled by the lead, `fu-teams`' run file). It opens on the people who need something.
   - **The name changes everywhere it is read:** `nav.adminUsers`, the page's title and caption, the settings list, the search, the activity log's screen names, the permission's label, the help page, and every sentence that sends a person to "Team members" (14 values of `en.json` on `main` hold the words, and `fu-teams` adds more). A sentence that means the staff themselves keeps "team member".
   - Two other things are called People: the settings group this line stands in, and the staff list of HR (`/hr/people`), until `vs-people` renames that one Staff (lead to confirm: the order of the two merges, or that both may stand for a day).
   - **Page tabs with counts:** Needs you, Working, Invited, Suspended, All. With nobody in Needs you the page opens on Working and says so. A **filter row** that applies at once: name or email, company, role. The address keeps view and filters.
   - A **plain table**: Person (with roles, companies and team beneath), What it is about, Last here. A row opens the person. **Invite a person** is the header's main action and **Roles** the other; `?invite=1` still opens the invitation (`screens/palette.ts:57`).
   - **Today's columns and saved views** (`ViewsMenu` and `useGridView` in `users-screen.tsx`) have no place in the drawing. The four views and the filters in the address stand for them, and the list keeps no saved view (lead to confirm; else they go under More).
   - **A person found in search** opens `/admin/users?person=<id>`. It leads to that person's own page (point 7), so a saved link keeps working; an id the reader may not open shows the list with a sentence. Today the two branches differ: `fu-shell-search` shows that person alone with *Show everyone* (`personHref` in `screens/palette.ts`), and `fu-teams` puts the row first (its own `personHref` in `screens/user-roles.ts`) (lead to confirm: the person's page takes the place of both, and one `personHref` remains).
   - **Needs you, new**, holds four facts and no judgement:
     - could not sign in within the last hour;
     - suspended or gone but still owns open leads;
     - invited and never signed in. How many days an invitation may wait is nobody's setting, so none is invented: it counts from the first day (confirmed, mark 6);
     - **needs a team**, the two gaps of `fu-teams` (`TeamGapSchema`): at a company the person's role sees a team's work and they have none there, so they see only their own; or they take calls there without a team, so no target can be set for them. The people are the ones `teamsScreen` lists at the head of Teams, by the same rule (`needsTeam()`, `packages/domain/src/auth/needs-team.ts`), so the two pages never disagree. The row names the company and opens Change roles.
   - **Invite a person** and **Change roles** keep `fu-teams`' Team box beside each company's role, with every note line: joins, moves to or leaves a team with how many leads go along, needs a team, "No team", and that a change signs the person out.
7. **A person's own page, new** (`/admin/users/[id]`). It takes the place of eight actions behind three dots.
   - Header: way back People, the name, a badge only when something is wrong, and the role by its name in the catalogue with the open leads: "Tele-Caller (Cold Calling), with 37 open leads". **Change roles**, and More with Move all leads, Reset authenticator app and Suspend (or Let them work again), each with its question and each only when `screens/user-roles.ts` allows it.
   - Where the reader does not view every company the person works in (`canChangeAccess` is false), Change roles, Suspend, Let them work again, Reset authenticator app and the end of a sign-in are not there, and one note says why (rule 10). Move all leads stays, and so does Sign out for a phone, from any company the person works in.
   - **Two counts of leads, two wordings.** The header's is open leads (`openLeadsByPerson()` of `vs-shared`). The note on a change of team counts open leads **and** those set aside for later, since both move (`countOpenLeads` of `fu-teams`). The first says "open leads", the second names both, so they never look like one figure with two values (lead to confirm).
   - The **band** only when the person was refused by the sign-in lock: "Locked out after wrong passwords. The last try was today at 10:42. Speak to the person first." with **Let them try again**, which is today's `admin.user.lock.clear`. Today that action is offered for everyone (`screens/user-roles.ts:48`). The command refuses unless every company of the person is viewed (`assertUserInScope()`), yet `fu-group-writes` leaves it offered: here the button follows `canChangeAccess` like the others, and the band stays without it (lead to confirm).
   - **Sections:** What they can do (each company with its role, the role a link, **and the team there**, a link to Teams; "No access" where none, "No team" with what it means where the role needs one); Signing in (email, phone, authenticator app, last signed in); Signed in on (the browsers of `listUserSessions` and the phones of `phones-sheet.tsx`, one Sign out a row).
   - **Phones:** with `fu-phone-empty`, a phone has **Sign out and empty**, **Empty this phone** and **Keep what is on it**, and a sentence for each state. Every button and sentence of its points 4 and 8 stays, here or in its sheet.
   - **A General Manager and a Project Manager may open Phones** for the people of their own companies, by `field.device.revoke`, and nothing else of this page (the owner, 23-12-2026; the row is in `docs/11-decisions.md` on `origin/docs/status-23-12`, not yet on `main`). They hold no `admin.users.write`, so neither the list nor this page is open to them. Where they find Phones is not settled: `fu-phone-empty` names no address, and the settings list has no line for a Project Manager at all (lead to confirm; `fu-phone-empty` builds it, and this slice keeps it).
   - Words use the person's name or "they": no gender is recorded, so the drawing's "Let her try again" cannot be written.
   - Your own page shows the same without the actions a person may not take on themselves.
8. **Roles** (`/admin/roles`). A table: the role with one sentence on what it is for, how many people hold it, and "Changed 04-12-2026" when an Executive has changed it. The sentence is catalogue text about the role as seeded; for a changed role the date says it may differ (confirmed, mark 7). `listRoles` has every value (`packages/domain/src/queries/admin/roles.ts:62` to `:74`).
   - **One role's name:** the catalogue says "Tele-Caller (Lead Calling)" and the seed "Tele-Caller (Lead Conversion)" (`packages/db/seeds/roles.ts:28`). It is changed here for every screen, in `en.json` alone, once the lead has given the words (border 32; lead to confirm the words).
9. **One role** (`/admin/roles/[roleKey]`; `components/roles/role-editor.tsx`, 80 equal boxes and a bar that hides the keyboard's place, S14).
   - **Page tabs with counts:** Can do, Not given, Other roles only (with why: Executives only, cost holders, or kept by the Executive). **Find a permission** filters as one types. Sections by module, as `byModule()` groups them today; the drawing's own grouping is not taken (confirmed, mark 8).
   - Can do and Not given follow the **saved** role: a changed row stays where it is, marked "Was own" or "Was not given", so nothing jumps while a person works.
   - **Undo changes** and **Save changes** in the header that stays in sight. Save asks with the list of changes, the people it reaches and the cost warning it has today (`save-role-dialog.tsx`, `costWarning()`). The version check stays, and so does the guard on leaving. A role's permissions are the group's: from one company the page is to read, with the note of rule 10. No new read.

### Your own profile
10. **Your profile** (`/settings/profile`, which `vs-shell` names *Password and devices*), not drawn (S23). This slice holds the page (border 8), `components/profile` and `components/auth/home-forms.tsx`, though `vs-shell`'s second part still claims it in its brief (lead to confirm: a line there).
    - Sections in one column: Your mobile numbers (one form with a box per company and one Save, which sends only the changed ones through today's command and says which failed), Where you are signed in, Password (an ordinary button).
    - **Taking new leads and Sign out** are in the person's menu with `vs-shell`, as the theme and contrast are. Each stands in one place: this page drops its own when the menu has it, and loses nothing before.
    - The addresses `#dial-phone` and `#change-password` keep working (`components/calling/call-bar.tsx:293`, `components/shell/profile-menu.tsx:122`).
11. **Notification settings are not here.** `/settings/notifications`, `notification-settings.tsx`, the map of who receives which notice and quiet hours' time boxes are `vs-shell-panels`' (border 7; mark 9 is confirmed for that slice).

### Teams
12. **Teams** (`/admin/teams`; `components/teams/**`), built by `fu-teams` in today's look and taken over here with its files.
    - Company as **page tabs** where the person works in more than one; a **plain table**: Team, Team lead ("No team lead" in words), People. A row opens the team's people. **Add a team** is the one main action.
    - The list at its head stays, as the **band** with the people under it: who needs a team, and why (sees only their own work, or no target can be set). Each name opens the person.
    - Rename and Archive go under the row's More, with their dialogs. Archive stays refused while anybody is in the team, and the question says how many before it is pressed, as today. An archived team stays in the list, folded, since its name can be used again.
    - A person in a team's list opens their own page (point 7), where the team is changed through Change roles. No second way to change it is made.
    - Its words, rules, commands and reads (`listTeamOptions`, `teamsScreen`, `listTeamPeople`) stay as they are but for "in Team members", which becomes "in People"; its help page `admin-teams.md` says the same.

### New in the domain
| Read | For | How, and its cost |
|---|---|---|
| `admin.users.list` takes `view`, `q`, `entityId`, `roleKey` | 6 | the same query with more conditions; the staff list is a few hundred rows and is sorted whole today (`list-users.ts:29`); each row carries its teams, as `fu-teams` leaves the DTO |
| `admin.users.counts` | 6 | one grouped read of `users`, joined to the two reads below and to `needsTeam()` |
| Open leads per person | 6, 7 | **not written here:** `openLeadsByPerson()` of `vs-shared` (`packages/domain/src/queries/crm/open-leads.ts`), for a page's people; for Needs you, only suspended or gone people. It needs `crm.lead.read`, which an Executive has |
| Refused by the lock in the last hour | 6, 7 | the newest `auth.sign_in` rows refused as locked per person, off `audit_logs_actor_created_idx`, newer than their last sign-in and their last lift. Such rows name no company, so the policy `audit_logs_read` shows them only to `audit.read:all`; a person without it sees no band |
| `admin.user.read` | 7 | `loadUserDto()` (`packages/domain/src/queries/admin/user-dto.ts:12`) behind `admin.users.write:all` and the scope rule of `assertUserInScope()`, with the two reads above |

**Why the audit trail and not the lock itself** (confirmed, mark 10): the lock is kept per account **and address** in the key-value store, so "is this person locked" has no answer there without a new record written at every failure (`packages/domain/src/auth/lockout.ts:171`, `createSignInGuard`). The trail has the refused try (`auth/create-auth.ts:767` on, with the person as the actor when the email is known). Since SR1 its `detail` is `locked` for one address and `account_capped` for the account as a whole (50 tries in an hour, `SIGN_IN_ACCOUNT_CAP`); both count here. The page therefore says when the person was last refused, never that they are locked everywhere.

**What the drawing shows and the product cannot (A):** "5 wrong passwords" as a number (the trail tells it only by counting rows; leave the number out); the text of a WhatsApp message; a role's sentence that follows its changes.

**Early check (A):** the reads with their tests before any screen: denied (no grant; the GM), wrong company, one person's page for someone outside the reader's companies, a suspended owner with leads in two companies while only one is in the request, a person who needs a team at one company of two, a lift that ends the band, a sign-in that ends it, a try refused by the account's cap, a try from another person's email that names no account; the gaps function used by quote and page alike; `EXPLAIN (ANALYZE)` at volume of the refused tries and of the list with its counts (`packages/domain/tests/spike/lists.ts` is where today's lists are measured).

**Journeys (A):** the files of this slice are `admin`, `access`, `roles`, `finance`, `profile`, `sign-ins`, `field-phones` (border 28) and, with its page, `teams` from `fu-teams`. In a file another slice owns, only the steps on these pages change: `whatsapp-quotes`, `loans`, `handover`, `catalogue`, `print`, and `channels`, `files`, `settings-safety`, which the borders page gives to nobody (all `apps/web/e2e/*.spec.ts`; none loses a check). New: `settings-company.spec.ts` (from the badge through Add them to Ready) and `settings-people.spec.ts` (Needs you, a locked person let in again, a suspended person's leads moved, a person given the team they need, one company viewed with the note in place of the actions). Pictures in light, dark and phone of every page of points 1 to 10 and 12, with the band and without it, and one form with an error. A person made by one journey must not enter another's Needs you picture.

**Files owned (A):** `app/(bos)/settings/{companies,tax,whatsapp-templates,payment-terms,lenders,profile}/**`; `app/(bos)/admin/{users,roles,teams}/**`; `components/{companies,tax,whatsapp-templates,users,roles,teams,profile}/**`, `proof-dialog.tsx` included; `components/auth/home-forms.tsx`; `components/finance/{payment-terms-screen,terms-editor}.tsx`; `components/loans/{lenders-screen,lender-dialog}.tsx`; `screens/{companies,user-roles,roles}.ts`; `actions/{admin,org,tax,whatsapp-templates,teams,profile,sign-ins}.ts` (`profile` and `sign-ins` by border 23); `packages/domain/src/queries/admin/**` but `invitation.ts`, `queries/org/**`; their contracts, tests and `en.json` keys; the help files `admin-{users,roles,teams}.md` and `settings-{companies,tax,whatsapp-templates,payment-terms,lenders}.md`; their lines of `js-budget.json` and `client-namespaces.ts`.

**Do not touch (A):** the commands, `auth/**`, `lockout.ts`; `queries/admin/invitation.ts` (`vs-labels-mail`, border 10); `components/converters` (`vs-customers`), which takes `MoveLeadsForm` and `useMoveLeadsNotice` from `components/users/user-dialogs.tsx` (`converters-screen.tsx:27`): keep both exports as they are; `/settings/notifications` and `components/notifications` (`vs-shell-panels`); an account's loans (`vs-customers`); the rest of `components/finance` and `components/loans`; the theme and the person's menu (`vs-shell`); `components/screens/**` (`vs-shell`, border 29).

## Part B: how sales and projects run (`vs-settings-work`)
The guard, the question, the waiting lists and what is offered from one company are rules 4, 6 and 10; each point's lists and editors take them.

1. **Pipelines and stages** (`/settings/pipelines`; five settings on one page of 5,800 px, S9).
   - Business lines as **page tabs with their open leads**; a table Stage, Needed before a lead moves on, Open leads; the Times as a label-and-value list; **Change this pipeline** in the header. When a company has a pipeline of its own it is a tab beside the shared ones, named with the company.
   - The page reads only its own setting; today it reads six at once (`app/(bos)/settings/pipelines/page.tsx:37`).
2. **Change a pipeline, new page** (`/settings/pipelines/[key]/edit`): names, order, needs and times, saved **once**. Rows with the name on its own line, move up and down as buttons, remove, Add a stage; Won and Lost close the list. The needs open in a small dialog of tick boxes over `RECORDED_STAGE_EXIT_FIELDS`. A stage that cannot be removed says why on the row, not after Save, for what the page can know (protected, first, closing, open leads).
   - **New command `crm.pipeline.save`** (`crm.config.write:all` as the five it joins, and people only). One transaction: it locks the pipeline and its stages as the five commands do, applies names, needs, times, new stages, removed stages and the order, and writes one audit row per changed thing. It **shares the five commands' own checks** by taking them out as functions (`packages/domain/src/commands/crm/pipeline-settings.ts:143`, `:158`, `:172` and `archiveStage`'s refusals), never copying them. It carries the pipeline as the person opened it and refuses with `conflict` when another Executive changed it meanwhile; the page keeps what was typed. A shared pipeline still needs a request for every company, and a company's own one that company (rule 10): where the save would be refused, **Change this pipeline** is not offered and the note says why. (Confirmed: `visual-borders.md` §2, the new commands.)
   - The five commands stay in the registry, since API callers and tests use them (confirmed, mark 11).
   - Save with nothing changed answers "Nothing has changed" (`components/pipelines/pipeline-card.tsx:89` is silent, S8).
3. **Call results and scores, new address** (`/settings/call-results`; confirmed, mark 3). Tabs: Shared by all, then each company. The call results as a read table with the number key a caller presses; the score as a read list; **Change call results** and **Change the score** each open today's editor.
   - **The business line stays.** A list can belong to a company, a business line or both (`packages/domain/src/queries/crm/pipeline-settings.ts:234`); the drawing shows the company alone. Chips below the tabs keep the choice, and the page says which list applies where: "This company uses the shared list" (`dispositionPrecedence()`).
   - "A lead starts at 50" is true (`packages/db/src/schema/opportunities.ts:49`) and is said from that constant, not typed.
4. **Referral partners, new address** (`/settings/referrals`), with the commission rules as its second tab: `referrals-editor.tsx` moved, not changed in what it does. Commission figures nobody has set show as not set.
5. **Lead sources** (`/settings/lead-sources`): company tabs; a table Source, Where its leads go, Last lead, State (Connected, Not finished, Website key off); a row opens the source with its keys. **Add a source** in the header. A source whose questions are not matched is "Not finished", from `mapIsComplete()`.
6. **Steps** (`/settings/project-steps`): company tabs, then per business line a table Step, What it asks for; **Change these steps** opens a page of its own (`/settings/project-steps/edit?company=&line=`) with each name on its own line (the name box is unusable on a phone today, S1; `fu-settings-safety` point 3 mends the row). Publishing asks: "Projects already running keep the steps they have." **The number of them is left out:** counting them needs a new read, and the sentence is enough (confirmed, mark 12).
   - **What the step's line shows, new:** the number of checks in its checklist and of papers asked for. Checklists join by the step's key (`listChecklists` answers by step, `packages/domain/src/queries/projects/qc-queries.ts:100`). Papers belong to fixed steps per kind of installation (`DOCUMENT_STEP_KEYS`, `packages/contracts/src/documents/index.ts:62`), so a step of the client's own never has papers: it says nothing, never "none". Both are existing reads run side by side, one company at a time.
7. **Checklists** (`/settings/checklists`): company tabs and business-line chips; a table Step, What is asked, Last changed; a row opens the checklist's page (`/settings/checklists/edit?company=&line=&step=`) with one row an item, and Save publishes a new version as today. Saving an empty list asks first, since it removes the checklist.
8. **Papers to collect** (`/settings/document-requirements`): company tabs, chips Standard installation and PM Surya Ghar; the papers under each step with Must have or Good to have; the switch "A person looks at every paper before it is filed" with its question (`trial-setting.tsx`).
   - **Add a paper, new page** (`/settings/document-requirements/new`): the step, the paper, must or good. Papers the step has are shown and cannot be chosen, with a link to change them (`requirementsToAdd()` and the command's `mode`, both `fu-settings-safety`'s).
   - **The order stays changeable:** a requirement has a position (`packages/domain/src/queries/documents/documents.ts:127`), which the drawing forgets. The row's More has Move up and Move down: two calls of `documents.requirement.set`, and one that fails leaves the order as the page then reads it again.

**No read of its own (B):** the open leads of each stage come from `openLeadsByStage()` of `vs-shared` (`packages/domain/src/queries/crm/open-leads.ts`), which the leads board uses too. For whether a stage can go, ask it with `states: ['open', 'nurture']`, since leads set aside hold a stage as well. The figure is of the companies the person views, while a removal is refused for any lead in any company (`app.stage_has_open_leads()`), so the refusal still needs its sentence.

**Early check (B):** `crm.pipeline.save` with denied, wrong-company, one-company-on-a-shared-pipeline and happy-path tests; every refusal of the five commands met through it; two Executives at once; a lead moved into a stage while it is removed; all or nothing (a refused removal leaves the new names unsaved); the audit rows; the command in the registry's lists. A property test that the save equals the five commands run in turn is worth its time.

**Journeys (B):** mend `pipelines` and `lead-sources`, and in the files of others only the steps on these pages: `projects`, `qc-costs` (`vs-projects`), `documents` (`vs-customers`), `settings-safety` (from `fu-settings-safety`). New `settings-pipeline-save.spec.ts` (change three things, save once, a second Executive is told). Pictures of points 1 to 8, each editor on a phone with a long name.

**Files owned (B):** `app/(bos)/settings/{pipelines,call-results,referrals,lead-sources,project-steps,checklists,document-requirements}/**`; `components/{pipelines,lead-sources}/**`; `components/projects/{steps-screen,checklists-screen}.tsx`; `components/documents/{requirements-screen,trial-setting}.tsx`; `screens/{pipeline-settings,lead-sources}.ts`; `actions/{crm-settings,lead-sources}.ts`; `commands/crm/pipeline-settings.ts`, `queries/crm/pipeline-settings.ts`; its two ids in `nav.ts` and two lines in `menu.ts`; their contracts, tests and `en.json` keys; the help files `settings-{pipelines,lead-sources,project-steps,checklists,document-requirements}.md` and the new `settings-{call-results,referrals}.md`; their lines of `js-budget.json` and `client-namespaces.ts`.

**Do not touch (B):** `components/documents/flow-choice.tsx` beyond its use (the customer's papers use it, `customer-documents.tsx`); the rest of `components/projects` and `components/documents` (`vs-projects`, `vs-customers`); the leads board and `queries/crm/list-board-leads.ts` (`vs-customers`, border 14); `unownedIngestLeads()` in `actions/lead-sources.ts` (`vs-close` takes it out); any default of `workshop-defaults.ts`.

## Part C: what runs by itself (`vs-settings-systems`)

### Connections
1. **Is everything working?** (`/admin/integrations`; ten sections and no line that says whether all is well, S15).
   - The page's first line answers: "Yes. All connections are working." or "No. 2 of 8 connections need a person.", with the time it was checked. A read that failed is never a Yes: "One connection could not be checked."
   - **What to do:** the **to-do list**, one button a row, each in words for the office: a silent Tally computer (See the computer), a source not finished (Connect it, to part B's page), deliveries that failed (Process again), messages that failed to go out (Send again), a nightly task that did not run.
   - **All connections:** a table Connection, Last 24 hours, Last, State. The figures are the last **24 hours** as counted, not the drawing's "Today" (`packages/contracts/src/api/admin-integrations.ts`, `received24h` and the rest).
   - **Check again** in the header; More holds Time one message, Check waiting files again and **See the details**.
   - A new page, `/admin/integrations/details`, holds what is there today for whoever repairs: failed deliveries, undelivered events, queues, the nightly tasks, WhatsApp's numbers. Every button of today keeps its place there.
   - **How:** a pure function over `readIntegrationHealth()`'s answer gives the verdict, the list and the states, with a unit test per state. No new read. Its limits are those the health check and its alerts use; none is invented.
   - **Process again** is offered only where the server says it can be done (`canProcessAgain`, `fu-group-writes`): from one company the note stands in its place.
   - Voice's spend and stop (`fu-voice-fallbacks`) stand on the assistants' page and as one row here (confirmed, mark 13).
   - **Leads without an owner** (`unowned-leads.tsx`): `vs-customers` shows them in Leads. Here they move to the details page as they are, and `vs-close` takes them off once Leads has them (confirmed, mark 14; border 3).
2. **Tally** (`/admin/integrations/tally`; S16). The **band** for a silent computer, with what to say to the office. A card per computer (last heard, what it reads, its version) with More: Make a new key, Stop this computer. A table of the companies read, with More: Read again from the start, Stop reading it. **Set up a computer** in the header; its More has Link a Tally company and Add a new version.
   - **Set up a computer, new page** (`…/tally/new`): numbered steps, the key with a **Copy** button, then "Waiting for the computer to answer", which asks the page's own read every 10 seconds for 10 minutes and then offers Check again. The key is shown once, kept only in the page, never logged and never in the address; leaving asks.
   - **Add a version, new page** (`…/tally/versions`): `tally-releases.tsx` moved out of the daily page.
   - **From one company** only the links of that company to its Tally company can be changed. A computer, its keys, its stop and its versions are the group's (`fu-settings-safety`, `fu-test-suites`): their buttons are left out and the note says to choose All companies, or whom to ask.
   - The questions keep `fu-settings-safety`'s words, and so does the key's hint in "Turn old key off", which its fix round is still settling: take it as it merges.
   - The Tally checks stay with `vs-money` (`tally-checks-screen.tsx`, and `confirm-check-dialog.tsx`, which `fu-money-confirm` adds).

### The assistants
3. **Plain names, in the catalogue only.** Lead sorting, WhatsApp replies, Call notes, Draft quotes, Project follow-up and Morning briefing for `agents.names`; Practises, Suggests, Asks first and On its own for `agents.autonomy`; "assistant" for "agent" in every sentence. A search finds 37 values in `en.json` with an old name, six of them error sentences (`errors.call_recording_pending` among them). The keys, roles, action types, permissions, `agent-defaults.ts`, prompts and eval sets are not touched. The Inbox, Home and Activity log read the same keys, so they change too. The six names and four levels are confirmed (mark 15); this slice writes them **with its early check**, before `vs-home`, `vs-insight` and `vs-assistants` build on them (border 20).
   - The assistants' own texts to staff may still say an old name, since those come from prompts. List any you find; change none.
4. **Assistants** (`/admin/agents`).
   - **Stop all assistants stands in sight** in the header, as a danger button, never under More. One question, with what stops and what does not: "They stop from their next step. What already waits in the Inbox stays there, and cannot be approved until they work again. Calls, messages by people and leads go on." **Stop all assistants** or **Let them work**. It is shown to whoever holds `agents.killswitch`, on a phone in the bar at the foot. When all are stopped the page says so in a band, with **Start them again**, which asks too.
   - Today it is one press (`components/agents/agents-screen.tsx:246`), and `fu-settings-safety` keeps it so. The question is confirmed (mark 16): two presses, nothing to type, and the button never leaves the sight. A stop that fails keeps the question open with the reason and Try again, and never looks like a success.
   - At a company, the button says **Stop all at** that company, since that is what the command does there. Viewing every company it stops the group.
   - A band when an action type has earned its sign-off (See its record). **Figures:** Spent today with the limits' sum, or "No limit set"; This month beside last month by the same day.
   - A table: the assistant with one sentence on its work, What it may do, Spent today, People agreed. "What the words mean" is folded below. An assistant with no limit is "Off, no daily limit".
5. **One assistant, new page** (`/admin/agents/[agent]?company=&view=`), three tabs.
   - **What it may do:** each kind of work with its choice; a kind that only practises says so without a box; a kind that earned it has "Let it do this on its own", with the question, which is today's `agents.promotion.signoff`. Then the daily limit. One **Save changes**; More holds Stop this assistant.
   - The page works at the group or at a company, as today. The drawing puts a company's box above a limit "for all four companies": the limit saved is always the level's in the box, and the group's limit is named beneath it.
   - **New command `agents.settings.save`** (`agents.autonomy.write:all`, people only): one assistant at one level, its limit and its kinds of work together, each through `upsertAgentConfig()` and the checks of `agents.config.set` taken out as one function (`packages/domain/src/commands/agents/config.ts:83`, `:122`). On its own is refused as today: only the sign-off gives it. It carries the values the person saw and refuses with `conflict` when they changed, since the nightly check can take an assistant back in between. One audit row per changed setting. (Confirmed, mark 17: without it, one Save would be up to six separate writes that can fail half-way.)
   - The group's level is changed only while every company is viewed, a company's own from that company (rule 10): the box of levels offers only what can be saved.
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
8. **Privacy cases** (`/admin/privacy`, a case, incidents), not drawn. Views with counts (Open, All) in place of links; a table with the customer first and the day it is due, in words when it is near; a case's page says what it waits for in the band. An incident's buttons keep `fu-settings-safety`'s words. The company stays a tab: cases of every company at once would be a new read and is **not built** (confirmed, mark 18).
   - **The register offers a lost phone as an entry** (the owner, 23-12-2026; `fu-phone-empty` builds it, `origin/docs/status-23-12` has the row). Its place in the register's new look is kept: whichever of the two merges second does it.
   - `grievance-contact-list.tsx` lies in `components/privacy` and is `vs-public`'s (border 17).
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

**Early check (C):** `agents.settings.save` with denied (a General Manager, an agent), wrong company, group level from one company, On its own refused, an unknown kind, a change made meanwhile, a demotion between opening and saving, all or nothing, audit rows; the four reads with their denied and wrong-company tests and `EXPLAIN (ANALYZE)` at volume; the verdict function's table of states, a failed read included. State in the report that no path of `EVAL_PATHS` (`.github/workflows/automerge.yml:409`) changed.

**Journeys (C):** mend `integrations`, `webhooks`, `ocr-trace`, `tally-read-again`, `tally-releases`, `autonomy`, `agent-traces`, `shadow-pack` and `privacy`. In the files of others, only the steps on these pages and the old names: `tally` (`vs-money`), `triage` (`vs-customers`), `concierge`, `copilot`, `messages`, `click-to-dial`, `sizing-agent` (`vs-leads`), `agents`, `orchestrator` (`vs-assistants`), `phase6-reports` (`vs-insight`), `admin` for the activity log and `roles` (`vs-settings`). New: `assistants.spec.ts` (stop all by keyboard and on a phone, an approval refused meanwhile, start again; one Save for two choices and a limit) and `everything-working.spec.ts` (a Yes, a No with its button, a read that failed). A journey that stops all assistants stops them for every other journey on that database: it stops them at one company and in one project, and starts them again whatever happens, as `agents.spec.ts` does for one assistant today (its `KILL_SWITCH`). Pictures of points 1 to 9 in both states of the stop.

**Files owned (C):** `app/(bos)/admin/{integrations,agents,privacy,activity}/**`; `components/{integrations,activity}/**`, `components/privacy/**` but `grievance-contact-list.tsx`; `components/tally/{tally-connectors-screen,read-again-button,read-again-dialog,tally-releases}.tsx`; `components/agents/{agents-screen,agent-runs,agent-run-trace,agent-shadow-report-page,shadow-*,print-*}.tsx`; `screens/{agents,agent-runs,shadow-report,integrations,privacy,audit}.ts`, `screens/concierge/concierge-report.tsx`, `screens/copilot/copilot-report.tsx`; `actions/{agents,agent-runs,copilot,concierge,integrations,tally-releases,tally-read-again,privacy}.ts` where a screen above is the only caller (`actions/agents.ts` is shared: each slice changes its own functions and keeps every name, border 12); `queries/agents/{settings,spend,runs,shadow-report,shadow-pack,copilot}.ts`, `commands/agents/config.ts`; the `agents.*` names and levels of `en.json`; their contracts and tests; the help files `admin-{integrations,tally,agents,privacy,activity}.md`; their lines of `js-budget.json` and `client-namespaces.ts`.

**Do not touch (C):** `packages/domain/src/ai/**` (all of it, not the eval paths alone), `apps/voice-agent`, `packages/voice`; `components/agents/{inbox-screen,edit-suggestion-dialog,quote-suggestion-panel}.tsx` (`vs-assistants`, border 4); `screens/copilot/copilot-panel.tsx` and `screens/concierge/{draft-line,visit-offers,keys}` (`vs-leads`, border 11); `components/tally/{tally-checks-screen,confirm-check-dialog}.tsx` (`vs-money`); `observability/integration-health.ts` beyond what the verdict needs; the alerts' thresholds; retention and masking of traces.

## Not in this area
| Screen | Where | Why |
|---|---|---|
| Shifts, Leave, Holidays, Offices, Incentive rules | `vs-settings-people` | a slice of its own with its own brief (confirmed, mark 19; border 2). The settings list has them in three lines |
| Notification settings, the map of notices, quiet hours | `vs-shell-panels` | border 7 |
| Hubs and bins; Bring in a file | `vs-stock` | its outline holds stock and imports; `fu-group-writes` decides who changes a hub |
| Who takes leads (`/converters`) | `vs-customers`, the second part of the leads' brief | no lane drew it; it shares the handover with the leads' screens (confirmed, mark 20) |
| The settings list itself, the menu, theme, Taking new leads and Sign out | `vs-shell` | |
| May a Project Manager read steps, checklists and papers | the owner | open; nothing changes until it is answered (`visual-borders.md` §2) |

## For the lead
**Settled.** All twenty choices the draft had marked are answered by `visual-borders.md` §2, rows *settings*, which the lead confirmed on 23-12-2026: 1 to 20 as numbered in the text, and both new commands. Ruled elsewhere: Team members becomes People and `/admin/teams` is Teams (`fu-teams`' run file); three lines for the five people settings (`visual-borders.md`, *Settled after this page was drafted*); who opens Phones and the entry for a lost phone (the owner, 23-12-2026).

**Open (lead to confirm):**
1. **Phones for a General Manager and a Project Manager:** the address and the way to it (point 7). `fu-phone-empty` builds it and names none; `vs-shell`'s settings list has no line for a Project Manager.
2. **`/admin/users?person=`:** it opens the person's own page, in place of the two different answers of `fu-shell-search` and `fu-teams` (point 6).
3. **Let them try again from one company:** offered by `fu-group-writes`, refused by the command. Here it follows `canChangeAccess` (point 7).
4. **The header that counts unsaved changes** and stays in sight is `vs-shell`'s by border 30, and its brief does not have it.
5. **Two counts of a person's leads,** open and open with those set aside, each named in words (point 7).
6. **The name People** beside `/hr/people`, which is called People until `vs-people` renames it Staff, and beside the settings group of the same name (point 6).
7. **The words for the role** the catalogue calls "Tele-Caller (Lead Calling)" (point 8; border 32 waits for them).
8. **Saved views and columns** of the list of people go, unless they are to stand under More (point 6).
9. **The two new lines of the settings list:** `visual-borders.md` says "in `shell`'s table now" in §2 and that `settings-work` adds the ids in border 18; `vs-shell`'s early check says each comes with its own slice. This brief has part B add them.
10. **`vs-shell`'s second part** still has `/settings/profile` in its brief; border 8 gives it to this slice.
11. **`origin/docs/fu-late-finds`** says in its *left over* lines that `vs-settings-people` draws Team members again. It is this slice, by the borders page; the fault itself, a notice that covers a row's menu, is given to `vs-shell` by `origin/docs/fu-late-finds-2`.
12. **The branches and run files of parts B and C,** and the owner's `checks-ok` on the three pull requests, for the new pages' lines in `js-budget.json`.

## Review checklist
- **The 10/10 checklist** of `visual-build.md`, screen by screen, for each role that opens it: Executive all; General Manager the assistants, privacy, activity; Accounts tax and activity; everyone their profile. A person with one company sees no company tabs.
- **Nothing lost:** each action, box and sentence of today's page has its new place, listed in the report beside the drawing's differences. The Team box and its notes, every button of a person's phones, the switch for calling from the screen and the note for one company are among them. `?invite=1`, `?person=`, `?company=`, the profile's two anchors and the five old report addresses still work.
- **Access:** every new page has `screenAccess()`; an id in the address outside the person's companies is not found, with the same answer as one that does not exist; every new read and write is refused for the wrong role and company on the server, whatever the page hides. From one company, nothing is offered that the server would refuse, and the note says what to do.
- **Writes:** one press one transaction; the checks are shared, not copied; `conflict` keeps what was typed; one audit row per change, no secret in it; a double press acts once.
- **Serious actions:** each question names what happens; the stop is in sight, works by keyboard and at 320 px, and its failure cannot be missed; one guard holds every page with unsaved work, and no second question or guard is made; Tally's key is nowhere but on the page.
- **Truth:** a missing value says so; no figure, limit, name or date of the drawing is in the code, a test's expected copy or a picture; a failed read is never "all is well"; the two measures of agreement are named apart; nobody is called locked when only a try was refused; People and Teams give the same names to who needs a team.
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
| `vs-kit`, `vs-kit-more`, `vs-shell` | before it; their files are closed to it |
| `vs-shared` | before it: the two counts of open leads |
| `vs-shell-panels` | notification settings and the map of notices; the person's menu's sheets |
| `vs-settings-people` | the five settings pages of HR; it shares no file, and takes the rules above but for the company's tabs |
| `vs-home` | after `vs-shell`; reads the assistants' names |
| `vs-leads`, `vs-customers` | Who takes leads, Move all leads' form, leads without an owner, the leads board, an account's loans, the chat's drafts |
| `vs-sales`, `vs-prices` | imports the rule of what a company's papers lack; prices, never the tax page |
| `vs-stock` | hubs and bins, bringing in a file |
| `vs-projects` | the rest of `components/projects` and `components/documents` |
| `vs-money` | Tally checks, the rest of `components/finance` |
| `vs-people` | `/hr/people`, which it renames Staff |
| `vs-insight`, `vs-assistants` | reports; the Inbox with the quote's draft panel; the assistants' names |
| `vs-public`, `vs-print`, `vs-labels-mail` | the grievance contacts; the proof page's look (its dialog is part A's); the invitation's letter |
| `vs-settings-work`, `vs-settings-systems` | parts B and C, once cut out; shared lists only |
| `vs-close` | last: it takes the list of leads without an owner off the details page, and what is left of older questions and guards |
| SR1 sessions and lockout | on `main`: the sign-in lock and the length of a session |
| `fu-phone-empty` (briefed, not built) | a person's phones and the privacy register: whichever comes second takes in the other's |
| `fu-told-before` | its point 5 changes the sentence part C shows when the assistants' group level is changed from one company (`agents_need_all_companies`): keep it |
| The `fu-*` slices | those under **Needs**; the others meet this area in `screens/audit.ts` and the shared lists |
| CL1, the client's answers | sets values on these pages (companies, templates, terms) whenever they arrive; it changes no screen |

## Report

### 23-12-2026, the lead's answers to the twelve open points

1. **Phones** is a page of its own, `/admin/phones`, for whoever holds `field.device.revoke`. `fu-phone-empty` builds it. An Executive reaches it from a person's page and from the list of settings; a General Manager and a Project Manager from their list of settings, where it is a line named Phones under People. A Project Manager gets Settings for that one line (14 lines then, the most a menu may have).
2. **Yes:** `?person=` opens the person's own page; an id the reader may not open shows the list with a sentence.
3. **Yes:** Let them try again is offered only where the command accepts it (`canChangeAccess`), and the note says what to do from one company.
4. **`vs-shell` builds it** (border 30). The lead gives it to that slice's next lane; part A starts once it is there.
5. **Yes:** two counts, two wordings.
6. **Yes:** both may stand until `vs-people` merges. The menu says Staff from `vs-shell` on.
7. **The catalogue's words stand:** Tele-Caller (Lead Calling) and Tele-Caller (Cold Calling). People know them, and no screen changes.
8. **Yes:** saved views and columns of this list go. The four views and the filters in the address take their place. Views saved on other lists stay.
9. **Each line comes with its own slice;** part B adds its two. `vs-shell` adds none.
10. **This slice holds `/settings/profile`;** `vs-shell` leaves it alone.
11. **Yes:** Team members is drawn here; the notice over a row's menu is `vs-shell`'s.
12. Part B is `feat/vs-settings-work` with `docs/runs/phase7/vs-settings-work.md`, part C `feat/vs-settings-systems` with `docs/runs/phase7/vs-settings-systems.md`. A brief lane cuts them out. The owner's `checks-ok` is asked at each pull request.

## Review
