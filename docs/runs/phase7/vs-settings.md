# Company, people, teams and a person's own profile (vs-settings)

| | |
|---|---|
| Branch | `feat/vs-settings` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A (confirmed, mark 1): it adds reads across companies. Two reviews |
| Usage | the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted on seat 13 (lane 548), Opus 5.6 at high, 23-12-2026; brought up to date on seat 2 (lane 687), Opus 5.6 at high, 23-12-2026; cut on seat 12 (lane 694), Opus 5.6 at high, 23-12-2026; the early check built on seat 19 (lane 825), Opus 5.6 at high, 24-12-2026; the screens on seat 11 (lane 863), Opus 5.6 at high, 24-12-2026 |
| State | the screens, their journeys and tests are built; the suites and the journeys wait for fresh databases |
| Next step | the suites whole and the journeys in the three projects, each on a fresh database; then the report *done* |

## Brief
The settings become pages that say what is missing, what waits for a person and what a choice does. Read first, on `main`: `visual-build.md` and `visual-borders.md` (this folder), its *Settled after this page was drafted* included, which **holds where this brief says otherwise**; then the drawing's `pages/setup.js`, `setup.css` and `settings.js` with the lane `setup`'s report (all on `origin/docs/design-proposal`, folder `docs/13-client-packs/design-proposal/`, the report in the phase's run file `design-proposal.md`), and the audit [settings](../../14-reviews/2026-12-ux-audit/settings.md) (findings S1 to S26; those of this slice are S3 to S5, S7, S8, S10 to S12, S14, S20 to S23 and S25).

**How a choice is marked.** "(confirmed, mark 5)" is a choice the lead has confirmed, by its number in the rows *settings* of `visual-borders.md` §2; "border 5" is a row of its §1; "(ruled by the lead, 23-12-2026, answer 5)" is one of the lead's twelve answers to the brief of the whole area; another source is named in words. "(lead to confirm)" is still open, and all of those stand under *For the lead*.

### The split
The area has 33 addresses on `main`, `fu-teams` adds one, and the settings slices add 13, three of them here. That is more than a day, and still more than a day in two halves, so it is **three slices**, and a fourth, `vs-settings-people`, all with a brief of their own (confirmed, mark 2; border 2). They meet in no folder and can be built side by side; they merge in the order A, B, C.

| Part | Slice | Screens | Code today (lines of components) |
|---|---|---|---|
| A | `vs-settings` (this file) | company, people, teams and a person's own profile | about 5,800, `fu-teams`' screens included |
| B | `vs-settings-work` | how sales and projects run: stages, call results, lead sources, steps, checklists, papers | about 3,700 |
| C | `vs-settings-systems` | what runs by itself: connections, Tally, the assistants, privacy, the activity log | about 6,600, and 1,500 of the two reports in `screens/` |

B is `vs-settings-work.md` on `feat/vs-settings-work`, C is `vs-settings-systems.md` on `feat/vs-settings-systems` (ruled by the lead, 23-12-2026, answer 12).

**Needs, merged first.** On `main` at `dbef41625`: SR1 sessions and lockout, `fu-papers`, `fu-page-weight`, `fu-field-jobs`, and `fu-sales-truth`, which `vs-shared` stands on. **Not on `main` on 23-12-2026, 15:45 UTC:**

| Slice | What it brings |
|---|---|
| `vs-kit-more` | the fold and a plain table's sorting sign; every other part named below came with `vs-kit`, on `main` since #465 |
| `vs-shell` | the page's header with the way back, badge, actions and More, the count of unsaved changes among them; tabs, the filter row; the settings list |
| `vs-shared` | `openLeadsByPerson()` (`queries/crm/open-leads.ts`) |
| `fu-settings-safety` | the one guard, the questions, `useScopedList()` and `ListWait` (rules 4 and 6); it changes files of all three slices of the settings |
| `fu-group-writes` | what is offered from one company (rule 10): `UserDto.canChangeAccess` |
| `fu-shell-search` | a person found in search opens `/admin/users?person=<id>` |
| `fu-teams` | `/admin/teams`, the Team field in Invite a person and in Change roles, `needsTeam()`; it takes `fu-group-writes` in first |
| `fu-messaging-controls` | Register a template, numbers out of use, the switch for click-to-dial, which this brief calls calling from the screen |

**When it starts.** The slice starts once `vs-shell` has the header that counts unsaved changes (ruled by the lead, 23-12-2026, answer 4) and the rest of the table is on `main`. `fu-phone-empty` is not waited for: whichever of the two comes second takes in the other's parts (its run file, *Built beside you*).

Line numbers below are `main`'s at `dbef41625`, under `apps/web/src/` unless the path says otherwise. The slices above move them: find the code again first.

### What vs-shell gives (the area slices change no shell file)
- **The settings list,** `/settings`, from each person's grants (`apps/web/src/menu.ts`, `SETTINGS_GROUPS`; built on `feat/vs-shell`): Company, Sales, Projects, People, Safety, Connections. From 1280 px the list stands at the left of each of these screens; below that the header's way back says **Settings**. Neither is drawn by a page. A page below a listed one gives its own way back.
- **Its lines are the names of the screens.** Each page takes its line's name as its title: Prices and tax, Message templates. The words are the group `settingsList` of `en.json`; this slice changes one line there, *Team members*, to **People** (ruled by the lead in `fu-teams`' run file).
- **Teams** has its line beside People. A line needs its `nav.ts` id (`admin-teams`, from `fu-teams`), so whichever of `fu-teams` and `vs-shell` merges second puts it in the table.
- **Phones** has its line under People, for whoever holds `field.device.revoke` (point 7 says who comes to it and how). `fu-phone-empty` brings the page and its `nav.ts` id, so the line goes into the table as the one of Teams does (lead to confirm).
- **The header of a form:** it holds a record's badge, takes Save and Cancel, counts the unsaved changes, stays in sight on a long page and becomes the bar at the foot of a phone. Roles need it (point 9). `vs-shell` builds it (border 30; ruled by the lead, 23-12-2026, answer 4, who gives it to that slice's next lane), beside its `back`, `badge`, `primary`, `secondary` and `more`.
- **No numbers on the list** ("2 missing", "3 need you"; confirmed, mark 4): each page says it when opened. This slice keeps its answers in functions the list could call later.

### Rules for every screen of the area
The three slices of the settings keep the same ten rules under the same numbers.
1. **Kit parts only.** Each point names its parts; a part that is missing is reported, not built here.
2. **One company per page.** Where a page is one company's, its **page tabs** are the companies the person works in; one company shows no tabs. The page opens at the company chosen at the top, else the first, and the address carries it (`?company=<id>`, as `components/projects/steps-screen.tsx` and `screens/agent-runs.ts` do today) so that Back and a link keep it (S12). A company chosen at the top narrows the request to it, so the first company is that one already (`fu-settings-safety`'s report, point 9): keep its journeys. `vs-settings-people` departs from this rule for three pages, and says why.
3. **Reading and changing are two states.** A page shows its values; one button in the header changes them. No setting saves by itself except a switch that names itself.
4. **One guard, one question.**
   - Unsaved changes are counted in the badge, and leaving asks. The guard is `fu-settings-safety`'s `useLeaveGuard(unsaved)` (`components/screens/use-leave-guard.tsx`), which holds a link, Back, Forward and the closing of the tab; its `ask` is for a choice on the page that would drop the changes, such as another company's tab. What leaves by code calls `askBeforeLeaving()` (`components/screens/unsaved.ts`). No other guard is written or used: `fu-money-confirm`'s `leave-guard.ts` is not for these pages.
   - A question before a serious action is the kit's `Question`. The strong actions that `fu-settings-safety` made ask (its point 5) keep their words, one key for each opening, and Cancel, Escape and the corner button held while the action runs.
5. **Permissions, checks, audit rows and events stay as they are.** The new commands and reads are only those listed under *New in the domain*.
6. **Every state:** each `loading.tsx` uses the kit's shape of its page. Each new page gets one. **A list that is read in the browser waits as `fu-settings-safety` has it:** `useScopedList()` holds one company's list at a time, and `ListWait` stands in its place while it is read or after it failed, with Try again; Add and Save are off meanwhile, and nothing of the company before stays. A failed read keeps the page and offers Try again. An empty list has its one button.
7. **Words** go in `en.json` only, by §11. Business lines have one set of names in the whole area: Farmer pumps, Home rooftop solar, Commercial solar projects, Dealers (S22). They are the catalogue's labels. A page whose message group is not in its line of `i18n/client-namespaces.ts` shows no words; the first of the three slices to merge owns that file's lines and `layout.tsx` of `/settings` and `/admin`, the others add theirs (border 24).
8. **Weight.** `fu-page-weight` set each page's limit about 5 % over its measured size, some 9 kB. Dialogs, editors, charts and More load where they are used. No limit rises. **A new page needs a line of its own in `js-budget.json`** (a page with none fails), and that file is a check, so this slice's pull request needs the owner's `checks-ok`, which is asked for at the pull request (ruled by the lead, 23-12-2026, answer 12).
9. **Help:** the pages under `apps/web/help/` named after a screen of this slice say what the screen now is, and go with it (border 26); *Files owned* lists them.
10. **What cannot be done from here is not offered** (`fu-group-writes`; ADR 0016). The server's answer decides, never a role's name.
    - **A record of the whole group** is changed only while the person acts for every active company: GST rates and splits, a role's permissions.
    - **A record of one company** is changed while that company is in the request: its details and numbers, templates, terms, lenders, teams.
    - **A person** is changed only where every company they work in is viewed (`canChangeAccess`): Change roles, Suspend, Let them work again, Reset authenticator app, the end of a sign-in. Their phones and their leads follow one company.
    - What is left out is said once on the page, in the words of `users.groupNote`: choose All companies at the top, and "If you do not work in every company, ask an Executive who does."

## The screens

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
   - Two other things are called People: the settings group this line stands in, and the staff list of HR (`/hr/people`), until `vs-people` renames that one Staff. Both may stand until `vs-people` merges, and the menu says Staff from `vs-shell` on (ruled by the lead, 23-12-2026, answer 6).
   - **Page tabs with counts:** Needs you, Working, Invited, Suspended, All. With nobody in Needs you the page opens on Working and says so. A **filter row** that applies at once: name or email, company, role. The address keeps view and filters.
   - A **plain table**: Person (with roles, companies and team beneath), What it is about, Last here. A row opens the person. **Invite a person** is the header's main action and **Roles** the other; `?invite=1` still opens the invitation (`screens/palette.ts:57`).
   - **Today's columns and saved views** (`ViewsMenu` and `useGridView` in `users-screen.tsx`) have no place in the drawing and go. The four views and the filters in the address take their place. Views saved on other lists stay (ruled by the lead, 23-12-2026, answer 8).
   - **A person found in search** opens `/admin/users?person=<id>`. It leads to that person's own page (point 7), so a saved link keeps working; an id the reader may not open shows the list with a sentence. Today the two branches differ: `fu-shell-search` shows that person alone with *Show everyone* (`personHref` in `screens/palette.ts`), and `fu-teams` puts the row first (its own `personHref` in `screens/user-roles.ts`). The person's page takes the place of both, and one `personHref` remains (ruled by the lead, 23-12-2026, answer 2).
   - **Needs you, new**, holds four facts and no judgement:
     - could not sign in within the last hour;
     - suspended or gone but still owns open leads;
     - invited and never signed in. How many days an invitation may wait is nobody's setting, so none is invented: it counts from the first day (confirmed, mark 6);
     - **needs a team**, the two gaps of `fu-teams` (`TeamGapSchema`): at a company the person's role sees a team's work and they have none there, so they see only their own; or they take calls there without a team, so no target can be set for them. The people are the ones `teamsScreen` lists at the head of Teams, by the same rule (`needsTeam()`, `packages/domain/src/auth/needs-team.ts`), so the two pages never disagree. The row names the company and opens Change roles.
   - **Invite a person** and **Change roles** keep `fu-teams`' Team box beside each company's role, with every note line: joins, moves to or leaves a team with how many leads go along, needs a team, "No team", and that a change signs the person out.
7. **A person's own page, new** (`/admin/users/[id]`). It takes the place of eight actions behind three dots.
   - Header: way back People, the name, a badge only when something is wrong, and the role by its name in the catalogue with the open leads: "Tele-Caller (Cold Calling), with 37 open leads". **Change roles**, and More with Move all leads, Reset authenticator app and Suspend (or Let them work again), each with its question and each only when `screens/user-roles.ts` allows it.
   - Where the reader does not view every company the person works in (`canChangeAccess` is false), Change roles, Suspend, Let them work again, Reset authenticator app and the end of a sign-in are not there, and one note says why (rule 10). Move all leads stays, and so does Sign out for a phone, from any company the person works in.
   - **Two counts of leads, two wordings.** The header's is open leads (`openLeadsByPerson()` of `vs-shared`). The note on a change of team counts open leads **and** those set aside for later, since both move (`countOpenLeads` of `fu-teams`). The first says "open leads", the second names both, so they never look like one figure with two values (ruled by the lead, 23-12-2026, answer 5).
   - The **band** only when the person was refused by the sign-in lock: "Locked out after wrong passwords. The last try was today at 10:42. Speak to the person first." with **Let them try again**, which is today's `admin.user.lock.clear`. Today that action is offered for everyone (`screens/user-roles.ts:48`). The command refuses unless every company of the person is viewed (`assertUserInScope()`), yet `fu-group-writes` leaves it offered: here the button follows `canChangeAccess` like the others, the band stays without it, and the note says what to do from one company (ruled by the lead, 23-12-2026, answer 3).
   - **Sections:** What they can do (each company with its role, the role a link, **and the team there**, a link to Teams; "No access" where none, "No team" with what it means where the role needs one); Signing in (email, phone, authenticator app, last signed in); Signed in on (the browsers of `listUserSessions` and the phones of `phones-sheet.tsx`, one Sign out a row).
   - **Phones:** with `fu-phone-empty`, a phone has **Sign out and empty**, **Empty this phone** and **Keep what is on it**, and a sentence for each state. Every button and sentence of its points 4 and 8 stays, here, in its sheet or on Phones.
   - **Phones is a page of its own,** `/admin/phones`, for whoever holds `field.device.revoke` (ruled by the lead, 23-12-2026, answer 1). `fu-phone-empty` builds it, and this slice keeps it. A General Manager and a Project Manager may open it for the people of their own companies (the owner, 23-12-2026; the row is in `docs/11-decisions.md` on `origin/docs/status-23-12`, not yet on `main`). They hold no `admin.users.write`, so neither the list nor a person's own page is open to them, and Phones opens nothing else of it.
     - An Executive reaches Phones from a person's page and from the list of settings; a General Manager and a Project Manager from their list of settings, where it is the line **Phones** under People.
     - A Project Manager gets Settings for that one line: 14 lines then, the most a menu may have.
   - Words use the person's name or "they": no gender is recorded, so the drawing's "Let her try again" cannot be written.
   - Your own page shows the same without the actions a person may not take on themselves.
8. **Roles** (`/admin/roles`). A table: the role with one sentence on what it is for, how many people hold it, and "Changed 04-12-2026" when an Executive has changed it. The sentence is catalogue text about the role as seeded; for a changed role the date says it may differ (confirmed, mark 7). `listRoles` has every value (`packages/domain/src/queries/admin/roles.ts:62` to `:74`).
   - **The two callers' names stand** as the catalogue has them, Tele-Caller (Lead Calling) and Tele-Caller (Cold Calling): people know them, and no screen changes (ruled by the lead, 23-12-2026, answer 7), which closes border 32. The seed's own name for the first is "Tele-Caller (Lead Conversion)" (`packages/db/seeds/roles.ts:28`).
9. **One role** (`/admin/roles/[roleKey]`; `components/roles/role-editor.tsx`, 80 equal boxes and a bar that hides the keyboard's place, S14).
   - **Page tabs with counts:** Can do, Not given, Other roles only (with why: Executives only, cost holders, or kept by the Executive). **Find a permission** filters as one types. Sections by module, as `byModule()` groups them today; the drawing's own grouping is not taken (confirmed, mark 8).
   - Can do and Not given follow the **saved** role: a changed row stays where it is, marked "Was own" or "Was not given", so nothing jumps while a person works.
   - **Undo changes** and **Save changes** in the header that stays in sight. Save asks with the list of changes, the people it reaches and the cost warning it has today (`save-role-dialog.tsx`, `costWarning()`). The version check stays, and so does the guard on leaving. A role's permissions are the group's: from one company the page is to read, with the note of rule 10. No new read.

### Your own profile
10. **Your profile** (`/settings/profile`, which `vs-shell` names *Password and devices*), not drawn (S23). This slice holds the page (border 8), `components/profile` and `components/auth/home-forms.tsx`, and `vs-shell` leaves it alone (ruled by the lead, 23-12-2026, answer 10).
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

**What the drawing shows and the product cannot:** "5 wrong passwords" as a number (the trail tells it only by counting rows; leave the number out); the text of a WhatsApp message; a role's sentence that follows its changes.

**Early check:** the reads with their tests before any screen: denied (no grant; the GM), wrong company, one person's page for someone outside the reader's companies, a suspended owner with leads in two companies while only one is in the request, a person who needs a team at one company of two, a lift that ends the band, a sign-in that ends it, a try refused by the account's cap, a try from another person's email that names no account; the gaps function used by quote and page alike; `EXPLAIN (ANALYZE)` at volume of the refused tries and of the list with its counts (`packages/domain/tests/spike/lists.ts` is where today's lists are measured).

**Journeys:** the files of this slice are `admin`, `access`, `roles`, `finance`, `profile`, `sign-ins`, `field-phones` (border 28) and, with its page, `teams` from `fu-teams`. In a file another slice owns, only the steps on these pages change: `whatsapp-quotes`, `loans`, `handover`, `catalogue`, `print`, and `channels`, `files`, `settings-safety`, which the borders page gives to nobody (all `apps/web/e2e/*.spec.ts`; none loses a check). New: `settings-company.spec.ts` (from the badge through Add them to Ready) and `settings-people.spec.ts` (Needs you, a locked person let in again, a suspended person's leads moved, a person given the team they need, one company viewed with the note in place of the actions). Pictures in light, dark and phone of every page of points 1 to 10 and 12, Phones among them, with the band and without it, and one form with an error. A person made by one journey must not enter another's Needs you picture.

**Files owned:** `app/(bos)/settings/{companies,tax,whatsapp-templates,payment-terms,lenders,profile}/**`; `app/(bos)/admin/{users,roles,teams}/**`, and `app/(bos)/admin/phones/**` once `fu-phone-empty` has made it (lead to confirm); `components/{companies,tax,whatsapp-templates,users,roles,teams,profile}/**`, `proof-dialog.tsx` included; `components/auth/home-forms.tsx`; `components/finance/{payment-terms-screen,terms-editor}.tsx`; `components/loans/{lenders-screen,lender-dialog}.tsx`; `screens/{companies,user-roles,roles}.ts`; `actions/{admin,org,tax,whatsapp-templates,teams,profile,sign-ins}.ts` (`profile` and `sign-ins` by border 23); `packages/domain/src/queries/admin/**` but `invitation.ts`, `queries/org/**`; their contracts, tests and `en.json` keys; the help files `admin-{users,roles,teams}.md` and `settings-{companies,tax,whatsapp-templates,payment-terms,lenders}.md`; their lines of `js-budget.json` and `client-namespaces.ts`.

**Do not touch:** the commands, `auth/**`, `lockout.ts`; `queries/admin/invitation.ts` (`vs-labels-mail`, border 10); `components/converters` (`vs-customers`), which takes `MoveLeadsForm` and `useMoveLeadsNotice` from `components/users/user-dialogs.tsx` (`converters-screen.tsx:27`): keep both exports as they are; `/settings/notifications` and `components/notifications` (`vs-shell-panels`); an account's loans (`vs-customers`); the rest of `components/finance` and `components/loans`; the theme and the person's menu (`vs-shell`); `components/screens/**` (`vs-shell`, border 29).

## Not in this area
| Screen | Where | Why |
|---|---|---|
| Shifts, Leave, Holidays, Offices, Incentive rules | `vs-settings-people` | a slice of its own with its own brief (confirmed, mark 19; border 2). The settings list has them in three lines: *Shifts, leave and holidays*, *Offices*, *Incentive rules* |
| Hubs and bins; Bring in a file | `vs-stock` | its outline holds stock and imports; `fu-group-writes` decides who changes a hub |
| Who takes leads (`/converters`) | `vs-customers`, the second part of the leads' brief | no lane drew it; it shares the handover with the leads' screens (confirmed, mark 20) |
| The settings list itself, the menu, theme, Taking new leads and Sign out | `vs-shell` | |

## For the lead
**Settled.** The choices the draft had marked are answered by `visual-borders.md` §2, rows *settings*, which the lead confirmed on 23-12-2026: here 1, 2, 4 to 10, 19 and 20. Ruled elsewhere: Team members becomes People and `/admin/teams` is Teams (`fu-teams`' run file); three lines for the five people settings (`visual-borders.md`, *Settled after this page was drafted*); who opens Phones (the owner, 23-12-2026). The lead's answers of 23-12-2026 that concern this slice stand in the text by their numbers: 1 to 8, 10 and 12.

Team members is drawn here (ruled by the lead, 23-12-2026, answer 11), though `origin/docs/fu-late-finds` says in its *left over* lines that `vs-settings-people` draws it again; the fault itself, a notice that covers a row's menu, is `vs-shell`'s (`origin/docs/fu-late-finds-2`).

**Open (lead to confirm):**
1. **The line of Phones in the settings list, and its look.** Answer 1 gives the page to `fu-phone-empty`. This brief takes its line into `menu.ts` as the one of Teams (whichever of `fu-phone-empty` and `vs-shell` merges second), and its folder into *Files owned* for the new look. Answer 9 has each line come with its own slice and `vs-shell` add none; `menu.ts` itself comes with `vs-shell`, so the lines of Teams and Phones cannot come with a slice that merges before it.
2. **`fu-phone-empty`'s run file** names neither `/admin/phones` nor its `nav.ts` id, its help file (every id has one, `help/registry.test.ts:28`) or its line in `js-budget.json`; it needs answer 1 before it is built. `vs-shell`'s table of settings gives a General Manager four lines and a Project Manager none.
3. **When the early check starts.** `visual-borders.md` §4, step 1, opens it before the kit and the shell; answer 4 has the part start once the header is there. This brief follows the answer for the whole slice. If the early check, which draws no screen, may go first, only *When it starts* and *Next step* change.
4. **The callers' names.** Border 32 has them changed here, and two briefs lean on it: `vs-close` checks that it was done, `vs-home` leaves it to this slice. Answer 7 changes nothing, so those lines fall away.
5. **The profile.** The second part of `vs-shell`'s brief still claims `/settings/profile` and `components/profile` (its point 13 and its files); it needs answer 10.

## Review checklist
- **The 10/10 checklist** of `visual-build.md`, screen by screen, for each role that opens it: Executive all; Accounts tax; General Manager and Project Manager Phones; everyone their profile. A person with one company sees no company tabs.
- **Nothing lost:** each action, box and sentence of today's page has its new place, listed in the report beside the drawing's differences. The Team box and its notes, every button of a person's phones, the switch for calling from the screen and the note for one company are among them. `?invite=1`, `?person=`, `?company=` and the profile's two anchors still work.
- **Access:** every new page has `screenAccess()`; an id in the address outside the person's companies is not found, with the same answer as one that does not exist; every new read is refused for the wrong role and company on the server, whatever the page hides. From one company, nothing is offered that the server would refuse, and the note says what to do.
- **Writes:** no new one; `conflict` keeps what was typed; one audit row per change, no secret in it; a double press acts once.
- **Serious actions:** each question names what happens; one guard holds every page with unsaved work, and no second question or guard is made.
- **Truth:** a missing value says so; no figure, limit, name or date of the drawing is in the code, a test's expected copy or a picture; nobody is called locked when only a try was refused; People and Teams give the same names to who needs a team.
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
| `vs-shared` | before it: the count of open leads by person |
| `vs-shell-panels` | notification settings and the map of notices; the person's menu's sheets |
| `vs-settings-work`, `vs-settings-systems` | parts B and C; shared lists only |
| `vs-settings-people` | the five settings pages of HR; it shares no file, and takes the rules above but for the company's tabs |
| `vs-leads`, `vs-customers` | Who takes leads, Move all leads' form, an account's loans |
| `vs-sales`, `vs-prices` | imports the rule of what a company's papers lack; prices, never the tax page |
| `vs-stock` | hubs and bins, bringing in a file |
| `vs-money` | the rest of `components/finance` |
| `vs-people` | `/hr/people`, which it renames Staff |
| `vs-print`, `vs-labels-mail` | the proof page's look (its dialog is this slice's); the invitation's letter |
| `vs-close` | last: what is left of older questions and guards |
| SR1 sessions and lockout | on `main`: the sign-in lock and the length of a session |
| `fu-phone-empty` (briefed, not built) | a person's phones and the page Phones: whichever comes second takes in the other's |
| The `fu-*` slices | those under **Needs**; the others meet this area in `screens/audit.ts` and the shared lists |
| CL1, the client's answers | sets values on these pages (companies, templates, terms) whenever they arrive; it changes no screen |

## Taken from the brief of the whole settings area
The brief stood in this file at `7129170f9`, with this slice as its part A. What this file gave away is in two others: all of part B in `vs-settings-work.md` on `feat/vs-settings-work`, all of part C in `vs-settings-systems.md` on `feat/vs-settings-systems`. The rules for every screen and *How this slice runs* stand in all three.

| Of the old brief | Here | Given away |
|---|---|---|
| Points | A 1 to 12, all, with their numbers | B 1 to 8 to `vs-settings-work`; C 1 to 9 to `vs-settings-systems` |
| Rules for every screen | 1 to 10, with their numbers; in rules 6, 7 and 10 what belongs to these screens | the rest of those three to the slice whose screens they name |
| What `vs-shell` gives | the settings list, its names, Teams, Phones, the header of a form, no numbers | the two lines more to `vs-settings-work` |
| Domain, what the product cannot, early check, journeys, files owned, do not touch | all those marked (A) | those marked (B) and (C) to their slices |
| Marks | 1 (tier), 2 (the split), 4 (no numbers), 5 (what counts as missing), 6 (an invitation's first day), 7 (a role's sentence), 8 (permissions by module), 9 (notification settings), 10 (the audit trail), 19 (the settings of HR), 20 (Who takes leads) | 3, 11 and 12 to `vs-settings-work`; 13 to 18 to `vs-settings-systems` |
| Borders | 2, 7, 8, 10, 21, 23, 24, 26, 28, 29, 30, 32 | 14 and 18 to `vs-settings-work`; 3, 4, 11, 12, 17 and 20 to `vs-settings-systems` |
| Findings | S3 (rule 6, Lenders), S4 (point 1), S5 (the header's one place, every point), S7 (2, with rule 4), S8 (4), S10 (3), S11 (4), S12 (rule 2), S14 (9), S20 (1 and 2), S21 (6), S22 (rule 7, and points 7 and 8), S23 (10), S25 (rule 6) | S1, S2 and S9 to `vs-settings-work`; S15 to S19 and S24 to `vs-settings-systems`; S6 and S26 are `vs-shell`'s, S13 is `vs-shell-panels`' |
| The lead's answers | 1 (points 7 and *What vs-shell gives*), 2, 6 and 8 (6), 3 and 5 (7), 4 (*Needs*), 7 (8), 10 (10), 11 (*For the lead*), 12 (*The split*, rule 8) | 9 to `vs-settings-work`; 4 and 12 also stand in both others |
| Not in this area | the settings of HR, hubs and imports, who takes leads, the settings list; notification settings are point 11 | what a Project Manager may read to `vs-settings-work` |

## Report

### Early check, 24-12-2026, seat 19 (lane 825)
Built from `main` at `4ca005c5c` (#475), taken in by a merge commit. No migration, no index, no definer, no command, no screen and no message key.

**What the brief waits for, as it is on `main` today:** `vs-shared`, `fu-group-writes` and `fu-shell-search` are there. `fu-settings-safety` is **not**; nothing here needs it. `fu-teams` is not.

**Built**

| What | Where |
|---|---|
| `admin.users.list` takes `view` (`needs_you`, `working`, `invited`, `suspended`, `all`), `q`, `entityId`, `roleKey`; each row carries `needs` | `listUsers()` in `packages/domain/src/queries/admin/list-users.ts`; `packages/contracts/src/dto/people.ts` and `reads.ts` |
| `admin.users.counts`, under the same filters | `countUsers()`, same file |
| `admin.user.read`: the person, their needs, their open leads by company | `readUser()`, same file |
| What a person needs: the one rule for the list, the counts and the page | `personNeeds()` in `queries/admin/person-needs.ts` |
| What a company's papers lack, one pure function | `missingPaperDetails()` in `queries/org/missing-paper-details.ts`, asked by `companyPaperGaps()`; it takes an `EntityDto`, so the page can ask it with no read |

The needs are three facts: `sign_in_refused` with its time, `leaves_open_leads` with their number, `never_signed_in` with the day of the invitation. `users-screen.tsx` changed by one type on one line; it shows what it showed. `docs/07-security.md` §2 says where the refusal is read from.

**The lock's refusals** are read through the caller's own rights: `audit_logs_read` and `audit.read:all`. Without that grant no query runs and the answer is the same as for nobody refused. No definer was needed.

**Tests:** `packages/domain/tests/queries/people.test.ts` (25, on Postgres) and `missing-paper-details.test.ts` (4, unit). Each line of the brief's *Early check* but the team one has a case: six roles refused, the General Manager among them; a company outside the request; one person's page for someone outside it, answered exactly as an unknown id; a suspended owner with leads in two companies, one of them in the request; a lift and a sign-in that end the band, and a later refusal that starts it again; the account's cap; a try that names no account; an administrator without `audit.read:all`; the gaps from the list of companies and before a quote. Beside them: every view's count equals its list, under six filters in three requests. `reader-parity.test.ts` has the two new reads and the view `needs_you`, with a refused person in its data; `admin-lists.test.ts` names the new field.

**Plans,** as `app_reader` with row policies on, by `packages/domain/tests/spike/people-explain.ts` as committed: 1,303 people, 80,000 leads, 1.23 million rows of the audit trail over 90 days, 3,000 refused tries within the hour on one account. The database held an earlier run of the script, so this is twice what it makes, and several times the staff there will be.

| Statement (`Execution Time`) | Executive, four companies | Executive, one company | How |
|---|---|---|---|
| Refused by the lock | 48.0 ms (1,127 people) | 10.2 ms (427) | one look-up a person on `audit_logs_actor_created_idx`, in the partitions the last hour can be in; the lifts on `audit_logs_aggregate_created_idx`, by the same hour |
| Open leads of suspended people | 11.4 ms (176) | 0.4 ms (26) | `opportunities_queue_idx` |
| Everyone of a filter | 1.5 ms | 1.1 ms | the staff list whole |
| A page of the list | 8.6 ms | 3.7 ms | sorted whole, `canChangeAccess` asked of the 51 rows alone |
| A page by name, role and company | 4.9 ms | 4.6 ms | as above |

| Read, middle of 20 runs (longest) | Four companies | One company |
|---|---|---|
| The counts | 49.6 ms (123.1) | 24.2 ms (28.4) |
| The list, `needs_you` | 66.9 ms (123.9) | 33.6 ms (49.2) |
| The list, `working` | 17.1 ms (28.3) | 19.4 ms (35.6) |
| The list, `all` | 20.3 ms (31.4) | 20.6 ms (37.1) |
| One person | 9.7 ms (16.2) | 10.6 ms (23.8) |

At half the volume (642 people) the refusals took 10.3 ms, the counts 25.6 ms and `needs_you` 33.2 ms. No plan asks for an index. The first plan read the lifts over every month of the trail; the look-up is now bound to the hour.

**Checks,** at `7c804a1a6`, the last commit that changed code:

| Check | Result |
|---|---|
| `pnpm typecheck` | 12 of 12 packages |
| ESLint on the folders touched, no warning allowed | passed |
| Prettier | the whole repository passed before the one line of `users-screen.tsx`, then every file changed |
| Unit tests | `@shakti/domain` 4,427; `web` 2,789 and 1 skipped, which this slice did not touch; `@shakti/contracts` 382 |
| On Postgres, one file at a time | `people` 25, `admin-lists` 9, `list-sort` 10, `reader-parity` 8, `project-handover` 14; of `web`, `actions` 47 and `demo-data` 9 |
| `test:security` whole, each on a fresh database of its own, as CI has it (run by the seat's session on `605b5655c`) | db 3,898 in 120 files; domain 3,327 in 202; web 859 and 3 skipped in 77; none failed |
| `pnpm build` and `js-budget` (the same, on `605b5655c`) | passed; all 137 pages within budget |

Failed on the way: `admin-lists.test.ts` once, since the new test's people sorted after its own, which it reads as the last of the list; they now sort first. The same case failed once more on the rows that first run had left in this database, and passed when those were renamed there. The typecheck once, on the row type in `users-screen.tsx`.

**Did not run here:** the journeys; no screen changed.

**Waits for `fu-teams`:** the fourth need (`needsTeam()` with `TeamGapSchema`: the company and why), its share of the count and of the view, and the test *a person who needs a team at one company of two*. Its place: one more kind in `PersonNeedSchema` and one more read in `personNeeds()`; the list, the counts and the page then follow by themselves. The team of each role is on the rows today as an id (`entityRoles[].teamId`); its name comes from `listTeamOptions`. Its gap `may_do_without` is not one of the two the brief counts.

**Assumptions, for the lead**
1. *Invited and never signed in* is the state Invited. Who has set a password and not signed in yet is Working, with no last sign-in, and is not in Needs you.
2. The view Suspended leaves out a person who has left; All shows them, and Needs you while they have open leads. No command sets that state today.
3. Someone suspended or gone is not said to be refused by the lock: they cannot sign in whatever it says, and lifting it would change nothing.
4. Open leads are counted only for a reader who sees every lead of the companies (`crm.lead.read` for a company or wider). Any other administrator gets no number, never a smaller one.
5. A company outside the request, as a filter, is refused (`forbidden`), as `openLeadsByPerson()` does.
6. The counts take the list's filters. The page asks without them to choose the view it opens on.
7. The server actions for `countUsers()` and `readUser()` come with the screens that call them.

**Seen, not touched:** `SIGN_IN_DETAILS` in `apps/web/src/screens/audit.ts` has no `account_capped`, so the activity log shows that refusal as "Account capped", from the code itself; it is `vs-settings-systems`' screen. `check-doc-links.py` finds one broken link, in `fu-label-files.md`, which is on `main`.

### 24-12-2026, the lead's answers to the early check

Approved, all seven assumptions. `fix/fu-teams` is on the line with `feat/vs-shell`: the fourth need and its test come now, with the screens. *Account capped* in the activity log is `vs-settings-systems`'.

### 24-12-2026, seat 11 (lane 863): the screens

**For the lead, first**
1. **`checks-ok` from the owner:** `js-budget.json` has three new lines, for a person's page, a company's and a message's. No existing limit was raised.
2. **A fault of the filter row** (`components/shell/list-filters.tsx`, `vs-shell`'s), found here on a clean database: **a link pressed right after typing is undone.** The row sends what was typed 300 ms after the last letter (`TYPING_REST_MS`). A link pressed within that time starts its page, then the row's own `router.replace()` runs and takes its place, so the person stays on the list. To make it happen: on People, view All, type a name that already shows and press it within 300 ms. The trace had the person's page asked for, and the list again 84 ms later. The window is the 300 ms after the last letter, shorter only where the page asked for comes first; on a slow line it does not. Every list with the filter row's search has it. A way out: drop the waiting search once a link is followed. **My journey (`field-phones.spec.ts`) now waits for the list, so no journey shows the fault any more:** `vs-shell` needs one of its own.
3. **What waits for `fix/fu-phone-empty`:** the page Phones with its line in the settings' list, Empty this phone and Keep what is on it, and with them a General Manager's and a Project Manager's checks.
4. **An order's page stands at 211.0 kB of 212.** Nothing of it changed, but it grows when Payment terms stops sharing `components/finance/rows-table.tsx` with it: the bundler then cuts the two otherwise, and it was 212.2 (point 8). `vs-money` should expect it.
5. **"Prices" in the lane's note** is taken as what this brief holds of them: tax and payment terms. Price lists are `vs-prices`'.
6. `feat/vs-shell` has moved on since (`831cac5fe`, with `main` to #479). It is not taken in; a trial merge conflicts in `finance.spec.ts` alone.
`feat/vs-shell` was taken in at `bfd94f74e` by a merge commit (two conflicts in lists of exports, both sides kept): it brings the frame, `fu-settings-safety`'s guard and `fu-teams`. No migration, command, right or lockout rule changed. Skills loaded: none; the brief names none by name, and `design:design-critique` is not in this session, so the critique below is by the audit's nine questions.

**1. Below the screens**
- **The need of a team:** `needs_team` in `PersonNeedSchema` (the company and why), from `peopleWithoutTeam()` in `queries/admin/teams.ts`, which `teamsScreen()` asks too, so People and Teams name the same people. The new tests failed first (3 of 29), then passed.
- `RegisteredTemplateDto` adds the day a template's review last changed to `listWhatsAppTemplateSettings()`, which the brief wants shown.
- Two actions: `countUsers()`, `readUser()`.

**2. What a person sees**
| Page | Now |
|---|---|
| Companies | a plain table with one badge: Ready, or how many things are missing |
| A company, new | the band with Add it or Add them, which opens the first missing thing; three sections; its numbers out of use and the switch for calling on the page. Edit details is a `FormPage` (`?edit=details`, `address` or `gstin`) |
| Prices and tax | two tabs, one main action on each; what has ended is folded |
| Message templates | company tabs that count what does not reach customers; the band; one row a message; the registered templates under them |
| A message, new | its template, WhatsApp's review with its day, what it carries; Save with no template says so on the box |
| Payment terms, Lenders | company tabs; the business line as chips, in the address; Change terms is a `FormPage`; a lender's row opens its dialog |
| People | five views with counts, a filter row, both in the address; opens on Needs you, or on Working and says so. Invite a person is a `FormPage` (`?invite=1`) |
| A person, new | a band for each need; what they can do, signing in, signed in on, phones; Change roles is a `FormPage` (`?change=roles`); the rest under More, each with its question |
| Roles, one role | one sentence a role; three views with counts, Find a permission, the count and Save in the header that stays, a question that lists the changes |
| Password and devices | the numbers in one form with one Save, where the person is signed in, the password |
| Teams | company tabs; who needs one first; More on the row; the archived ones folded |

`?person=` leads to the person's page, or to the list with a sentence; `?company=`, `#dial-phone` and `#change-password` work as before. The name People stands wherever Team members stood, but for sentences that mean the staff.

**3. Shared by these pages,** in `components/companies`: `company-tabs`, `form-changes` (the count of boxes that differ), `form-dialog` (a dialog's form with the one guard), `on-demand` (a dialog that cannot be fetched leaves the page standing and says so; `next/dynamic` put the error screen in its place), `read-failed`, `page-loading`, `failure-sentence`; and `screens/company-page.ts`. The guard is `useLeaveGuard()` alone.

**4. Nothing lost: where today's things went**
| Was | Is |
|---|---|
| The company's five buttons, GSTIN, address, UPI and bank columns | its own page |
| The numbers' Bring back and the switch for calling | on the company's page; Add, Change and Take out of use in the dialog |
| 32 forms of templates | a page for each message |
| A lender's Rename and Switch off | one dialog: the name, and Offer it when a loan is recorded |
| People's columns, saved views and row menu | the views and filters; the person's page. **Saved views of this list go,** as answer 8 has it |
| Lift sign-in lock, for everyone | Let them try again, on the band alone |
| The phones' and sign-ins' sheets, with every line of them | sections of the person's page; ended ones folded, with why |
| Teams' company column and "Add a team in …" | the tabs; the header's button, and the band says to start with a team |
| The count of a role's permissions, "Standard" | gone, by the drawing: a number told nobody anything |
| Theme, contrast, Taking new leads on the profile | the person's menu, which has them |

**5. Beside the drawing,** each looked at beside it in light, dark, 400 and 320 px
| Difference | Why |
|---|---|
| The band is the accent's, not yellow | the kit: what the reader can move on is `you`; yellow waits for others |
| On a phone a row is a card, not a line | the kit's plain table |
| The way back of Roles is Settings, not People | Roles is a line of the settings' list |
| "Sign-in was refused after too many wrong passwords", no number, no "locked out" | only a refused try is known (the brief's *Truth*) |
| "Let them try again", "What they can do" | no gender is recorded |
| The message has a tick box, not a switch | the kit: a switch acts at once, and this waits for Save |
| Paused and disabled templates read "Stopped by WhatsApp", a sixth state | neither was refused |
| Cancel and Save of a form in its header, at a phone's foot | `FormPage` |
| A company's page shows brand name, state code, email, website and logo too | the form changes them |
| Payment terms draw their table with `RowsTable`, not the plain table | see 8 |

**6. Assumptions, for the lead**
1. A message somebody switched off is not counted among those that do not reach customers: it is their choice.
2. "Goes out" says the message has an approved template and is on; whether the company's WhatsApp number works is not in that read.
3. The names of business lines: Dealers here; `finance.terms.segments`, `activity` and three others still say "Dealers and wholesale", since other slices' pages read them.
4. Sign out of a browser or a phone asks first, as drawn.
5. Another company chosen at the top while a company's page is open leads to the list of companies.
6. A password half typed is not asked about: it is typed again, never kept.
7. The five open points of the brief: the merged tree settles none of them; each is taken by the brief's own choice.

**7. Outside my files,** one line each: `activity-details.tsx` imports `useDeviceName` from its own file, since the sheet it came from is gone; `palette-words.ts` gains the old names; `style-rules.test.ts` loses five folders and `page-actions.test.ts` one page; `first-load.test.ts` and `record-place.test.ts` say what the pages are now; three lines in `js-budget.json`; `settings-page.test.ts` knows Teams, the line `feat/vs-shell` has too.

**8. Found, not mine**
- **The weight of an order's page depends on who shares its parts.** With the plain table in Payment terms, `/orders/[entityId]/[orderId]` grew from 210.9 to 212.2 kB (limit 212) though nothing of it changed: `rows-table.tsx` was then used by that page alone and the bundler cut it otherwise. With `RowsTable` in both it is 211.0. `vs-money`, which owns that part, should expect it.
- `PageMore` gives no way to name its button for the focus after a dialog; my pages look for the button in a span of their own.
- The filter row's fault, above.
- With no signal a tab, like every link of the app, ends on the browser's own page.
- `ownPresence()` and the two switches of `components/theme.tsx` have no page any more.

**9. Weight,** kB of 1,000 bytes, no limit raised: `/admin/users` 210.5 to 190.9, `/settings/companies` 186.6 to 179, `/settings/whatsapp-templates` 186.1 to 180.8, `/admin/roles` 184.1 to 179, one role 184.6 to 183.7, `/admin/teams` 208.1, `/settings/profile` 188.4. New: a person 210.1 (line 220), a company 192.5 (202), a message 186.9 (196).

**10. Plans,** as `app_reader` with policies on, by `tests/spike/people-explain.ts` (796 people, 40,000 leads, 600,000 rows of the trail)
| | Four companies | One company |
|---|---|---|
| Without a team, new (`Execution Time`) | 0.69 ms, of 690 people | 0.42 ms, of 301 |
| The counts, middle of 20 runs (longest) | 35.1 ms (62.8) | 18.3 (28.6) |
| The list, Needs you | 44.7 ms (69.6) | 27.7 (37.4) |
| The list, Working | 16.6 ms (27.3) | 16.5 (38.6) |
| One person | 11.4 ms (16.8) | 10.5 (20.9) |

No plan asks for an index.

**11. The 10/10 checklist.** Marked by me; the reviewer checks it. Every screen: tokens and kit parts alone (1), the one layout of its kind (2), one main action, nothing serious on one press (3), the way back (4), words by §11 with empty, loading and failed states (5), axe with target size and focus not hidden (6), inside its limit (7), a journey in light, dark and phone (8), beside the drawing (9).

| Screen | Who opens it | Score | What keeps it from 10 |
|---|---|---|---|
| Companies | Executive | 9 | on a phone four cards of three lines say little more than their badge |
| A company, its form | Executive | 9 | the state is its GST code, not its name: no table of names is in the web app |
| Prices and tax | Executive, Accounts | 9 | a long list of rates has no search |
| Message templates, a message | Executive | 9 | "Goes out" does not know whether the company's number works |
| Payment terms, their form | Executive | 8.5 | its table is not yet the kit's (see 8); a payment is five boxes |
| Lenders | Executive | 9 | nothing says how many loans name a lender |
| People, the invitation | Executive | 9 | on a phone the role filter starts partly out of sight, as the frame's row slides; an invitation with no email and no role is told of the role first, the email at the next press, as before |
| A person, their roles | Executive | 9 | "Move all leads" cannot say where leads may go before it is opened |
| Roles, one role | Executive | 9 | a phone needs a long way down 57 permissions not given, without Find |
| Password and devices | everyone | 9 | the numbers' own Save among three sections |
| Teams | Executive | 9 | with many people without a team the teams begin low |

A General Manager and a Project Manager open none of these yet: Phones waits for `fix/fu-phone-empty`. **Lighthouse was not run** (it is not installed here); it covers public pages only.

**12. Pictures for the prep lane** (none is made here)
- **New:** `settings-company` (company, company-form-error, lenders); `settings-people` (people-needs-you, person, person-roles, person-fine, invite-error); `roles` (role, role-changed); `whatsapp-quotes` (whatsapp-message); `settings-safety` (whatsapp-message-error); `catalogue` (tax-split); `finance` (finance-payment-terms-form).
- **Change:** `admin` (companies, team-members); `field-phones` (team-member-phones); `teams` (teams); `roles` (roles); `catalogue` (tax-rates, tax-rates-one-company); `whatsapp-quotes` (whatsapp-templates); `finance` (finance-payment-terms); `loans` (lenders-add); `profile` (profile); `files` (branding-dialog); perhaps `print` (proof-dialog) and `shell` (settings, whose line now says People).
- **Gone:** none.
- Looked at beside the drawing, in light and on the phone, most in dark and at 320 px too: each new one and each changed page, save the branding and proof dialogs.

**13. Checks.** Each database was new and empty. The build and the three projects ran on the final code of the app; only tests and this file changed after.

| Check | Result |
|---|---|
| Build, `js-budget` | passed, every page inside its limit |
| Journeys, desktop-light (25 files) | 235 passed, 10 skipped |
| Journeys, desktop-dark | 216 passed, 29 skipped |
| Journeys, phone | 217 passed, 27 skipped, **1 failed**: `field-phones`, "signs a lost phone out", by point 2 above |
| `field-phones` on the phone again, journey mended, same database seeded again | 21 passed with its set-up |
| `test:security`, db | 3,906 passed in 121 files |
| `test:security`, domain | 3,472 passed, **1 failed** of 3,473: below |
| `test:security`, web, on `fa3eec8ca`, run by itself as the failure stopped the command before it | 882 passed, 3 skipped, in 80 files |
@REST@

- **The suite was not run whole again after its one failure.** `several-company-reads.test.ts` found two reads of this slice that its list did not name, `countUsers` and `readUser`. They stand now beside `listUsers`, as reads no team rule decides: they give people and roles, and a person's open leads only to a reader of every lead of the company. On `fa3eec8ca` that file passed (10) on the same database, and the web part ran after it; db and the rest of domain stand from the run before it, since when only that list, one journey and this file changed.
- `handover`, which failed on the used database, **passes on a clean one** in all three projects: team leads left in company 2 by my own suite had taken the lead.
- Two of the skips are mine: the journey that takes a company to Ready and the one that changes a person's numbers in Password and devices run in desktop-light alone, as every project reads the same company and the same person. Their screens are opened, tested with axe and pictured in dark and on the phone all the same. The other skips were there before.

## Review checklist
- **The 10/10 checklist** of `visual-build.md`, screen by screen, for each role that opens it: Executive all; Accounts tax; General Manager and Project Manager Phones; everyone their profile. A person with one company sees no company tabs.
- **Nothing lost:** each action, box and sentence of today's page has its new place, listed in the report beside the drawing's differences. The Team box and its notes, every button of a person's phones, the switch for calling from the screen and the note for one company are among them. `?invite=1`, `?person=`, `?company=` and the profile's two anchors still work.
- **Access:** every new page has `screenAccess()`; an id in the address outside the person's companies is not found, with the same answer as one that does not exist; every new read is refused for the wrong role and company on the server, whatever the page hides. From one company, nothing is offered that the server would refuse, and the note says what to do.
- **Writes:** no new one; `conflict` keeps what was typed; one audit row per change, no secret in it; a double press acts once.
- **Serious actions:** each question names what happens; one guard holds every page with unsaved work, and no second question or guard is made.
- **Truth:** a missing value says so; no figure, limit, name or date of the drawing is in the code, a test's expected copy or a picture; nobody is called locked when only a try was refused; People and Teams give the same names to who needs a team.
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
| `vs-shared` | before it: the count of open leads by person |
| `vs-shell-panels` | notification settings and the map of notices; the person's menu's sheets |
| `vs-settings-work`, `vs-settings-systems` | parts B and C; shared lists only |
| `vs-settings-people` | the five settings pages of HR; it shares no file, and takes the rules above but for the company's tabs |
| `vs-leads`, `vs-customers` | Who takes leads, Move all leads' form, an account's loans |
| `vs-sales`, `vs-prices` | imports the rule of what a company's papers lack; prices, never the tax page |
| `vs-stock` | hubs and bins, bringing in a file |
| `vs-money` | the rest of `components/finance` |
| `vs-people` | `/hr/people`, which it renames Staff |
| `vs-print`, `vs-labels-mail` | the proof page's look (its dialog is this slice's); the invitation's letter |
| `vs-close` | last: what is left of older questions and guards |
| SR1 sessions and lockout | on `main`: the sign-in lock and the length of a session |
| `fu-phone-empty` (briefed, not built) | a person's phones and the page Phones: whichever comes second takes in the other's |
| The `fu-*` slices | those under **Needs**; the others meet this area in `screens/audit.ts` and the shared lists |
| CL1, the client's answers | sets values on these pages (companies, templates, terms) whenever they arrive; it changes no screen |

## Taken from the brief of the whole settings area
The brief stood in this file at `7129170f9`, with this slice as its part A. What this file gave away is in two others: all of part B in `vs-settings-work.md` on `feat/vs-settings-work`, all of part C in `vs-settings-systems.md` on `feat/vs-settings-systems`. The rules for every screen and *How this slice runs* stand in all three.

| Of the old brief | Here | Given away |
|---|---|---|
| Points | A 1 to 12, all, with their numbers | B 1 to 8 to `vs-settings-work`; C 1 to 9 to `vs-settings-systems` |
| Rules for every screen | 1 to 10, with their numbers; in rules 6, 7 and 10 what belongs to these screens | the rest of those three to the slice whose screens they name |
| What `vs-shell` gives | the settings list, its names, Teams, Phones, the header of a form, no numbers | the two lines more to `vs-settings-work` |
| Domain, what the product cannot, early check, journeys, files owned, do not touch | all those marked (A) | those marked (B) and (C) to their slices |
| Marks | 1 (tier), 2 (the split), 4 (no numbers), 5 (what counts as missing), 6 (an invitation's first day), 7 (a role's sentence), 8 (permissions by module), 9 (notification settings), 10 (the audit trail), 19 (the settings of HR), 20 (Who takes leads) | 3, 11 and 12 to `vs-settings-work`; 13 to 18 to `vs-settings-systems` |
| Borders | 2, 7, 8, 10, 21, 23, 24, 26, 28, 29, 30, 32 | 14 and 18 to `vs-settings-work`; 3, 4, 11, 12, 17 and 20 to `vs-settings-systems` |
| Findings | S3 (rule 6, Lenders), S4 (point 1), S5 (the header's one place, every point), S7 (2, with rule 4), S8 (4), S10 (3), S11 (4), S12 (rule 2), S14 (9), S20 (1 and 2), S21 (6), S22 (rule 7, and points 7 and 8), S23 (10), S25 (rule 6) | S1, S2 and S9 to `vs-settings-work`; S15 to S19 and S24 to `vs-settings-systems`; S6 and S26 are `vs-shell`'s, S13 is `vs-shell-panels`' |
| The lead's answers | 1 (points 7 and *What vs-shell gives*), 2, 6 and 8 (6), 3 and 5 (7), 4 (*Needs*), 7 (8), 10 (10), 11 (*For the lead*), 12 (*The split*, rule 8) | 9 to `vs-settings-work`; 4 and 12 also stand in both others |
| Not in this area | the settings of HR, hubs and imports, who takes leads, the settings list; notification settings are point 11 | what a Project Manager may read to `vs-settings-work` |

## Report

### Early check, 24-12-2026, seat 19 (lane 825)
Built from `main` at `4ca005c5c` (#475), taken in by a merge commit. No migration, no index, no definer, no command, no screen and no message key.

**What the brief waits for, as it is on `main` today:** `vs-shared`, `fu-group-writes` and `fu-shell-search` are there. `fu-settings-safety` is **not**; nothing here needs it. `fu-teams` is not.

**Built**

| What | Where |
|---|---|
| `admin.users.list` takes `view` (`needs_you`, `working`, `invited`, `suspended`, `all`), `q`, `entityId`, `roleKey`; each row carries `needs` | `listUsers()` in `packages/domain/src/queries/admin/list-users.ts`; `packages/contracts/src/dto/people.ts` and `reads.ts` |
| `admin.users.counts`, under the same filters | `countUsers()`, same file |
| `admin.user.read`: the person, their needs, their open leads by company | `readUser()`, same file |
| What a person needs: the one rule for the list, the counts and the page | `personNeeds()` in `queries/admin/person-needs.ts` |
| What a company's papers lack, one pure function | `missingPaperDetails()` in `queries/org/missing-paper-details.ts`, asked by `companyPaperGaps()`; it takes an `EntityDto`, so the page can ask it with no read |

The needs are three facts: `sign_in_refused` with its time, `leaves_open_leads` with their number, `never_signed_in` with the day of the invitation. `users-screen.tsx` changed by one type on one line; it shows what it showed. `docs/07-security.md` §2 says where the refusal is read from.

**The lock's refusals** are read through the caller's own rights: `audit_logs_read` and `audit.read:all`. Without that grant no query runs and the answer is the same as for nobody refused. No definer was needed.

**Tests:** `packages/domain/tests/queries/people.test.ts` (25, on Postgres) and `missing-paper-details.test.ts` (4, unit). Each line of the brief's *Early check* but the team one has a case: six roles refused, the General Manager among them; a company outside the request; one person's page for someone outside it, answered exactly as an unknown id; a suspended owner with leads in two companies, one of them in the request; a lift and a sign-in that end the band, and a later refusal that starts it again; the account's cap; a try that names no account; an administrator without `audit.read:all`; the gaps from the list of companies and before a quote. Beside them: every view's count equals its list, under six filters in three requests. `reader-parity.test.ts` has the two new reads and the view `needs_you`, with a refused person in its data; `admin-lists.test.ts` names the new field.

**Plans,** as `app_reader` with row policies on, by `packages/domain/tests/spike/people-explain.ts` as committed: 1,303 people, 80,000 leads, 1.23 million rows of the audit trail over 90 days, 3,000 refused tries within the hour on one account. The database held an earlier run of the script, so this is twice what it makes, and several times the staff there will be.

| Statement (`Execution Time`) | Executive, four companies | Executive, one company | How |
|---|---|---|---|
| Refused by the lock | 48.0 ms (1,127 people) | 10.2 ms (427) | one look-up a person on `audit_logs_actor_created_idx`, in the partitions the last hour can be in; the lifts on `audit_logs_aggregate_created_idx`, by the same hour |
| Open leads of suspended people | 11.4 ms (176) | 0.4 ms (26) | `opportunities_queue_idx` |
| Everyone of a filter | 1.5 ms | 1.1 ms | the staff list whole |
| A page of the list | 8.6 ms | 3.7 ms | sorted whole, `canChangeAccess` asked of the 51 rows alone |
| A page by name, role and company | 4.9 ms | 4.6 ms | as above |

| Read, middle of 20 runs (longest) | Four companies | One company |
|---|---|---|
| The counts | 49.6 ms (123.1) | 24.2 ms (28.4) |
| The list, `needs_you` | 66.9 ms (123.9) | 33.6 ms (49.2) |
| The list, `working` | 17.1 ms (28.3) | 19.4 ms (35.6) |
| The list, `all` | 20.3 ms (31.4) | 20.6 ms (37.1) |
| One person | 9.7 ms (16.2) | 10.6 ms (23.8) |

At half the volume (642 people) the refusals took 10.3 ms, the counts 25.6 ms and `needs_you` 33.2 ms. No plan asks for an index. The first plan read the lifts over every month of the trail; the look-up is now bound to the hour.

**Checks,** at `7c804a1a6`, the last commit that changed code:

| Check | Result |
|---|---|
| `pnpm typecheck` | 12 of 12 packages |
| ESLint on the folders touched, no warning allowed | passed |
| Prettier | the whole repository passed before the one line of `users-screen.tsx`, then every file changed |
| Unit tests | `@shakti/domain` 4,427; `web` 2,789 and 1 skipped, which this slice did not touch; `@shakti/contracts` 382 |
| On Postgres, one file at a time | `people` 25, `admin-lists` 9, `list-sort` 10, `reader-parity` 8, `project-handover` 14; of `web`, `actions` 47 and `demo-data` 9 |
| `test:security` whole, each on a fresh database of its own, as CI has it (run by the seat's session on `605b5655c`) | db 3,898 in 120 files; domain 3,327 in 202; web 859 and 3 skipped in 77; none failed |
| `pnpm build` and `js-budget` (the same, on `605b5655c`) | passed; all 137 pages within budget |

Failed on the way: `admin-lists.test.ts` once, since the new test's people sorted after its own, which it reads as the last of the list; they now sort first. The same case failed once more on the rows that first run had left in this database, and passed when those were renamed there. The typecheck once, on the row type in `users-screen.tsx`.

**Did not run here:** the journeys; no screen changed.

**Waits for `fu-teams`:** the fourth need (`needsTeam()` with `TeamGapSchema`: the company and why), its share of the count and of the view, and the test *a person who needs a team at one company of two*. Its place: one more kind in `PersonNeedSchema` and one more read in `personNeeds()`; the list, the counts and the page then follow by themselves. The team of each role is on the rows today as an id (`entityRoles[].teamId`); its name comes from `listTeamOptions`. Its gap `may_do_without` is not one of the two the brief counts.

**Assumptions, for the lead**
1. *Invited and never signed in* is the state Invited. Who has set a password and not signed in yet is Working, with no last sign-in, and is not in Needs you.
2. The view Suspended leaves out a person who has left; All shows them, and Needs you while they have open leads. No command sets that state today.
3. Someone suspended or gone is not said to be refused by the lock: they cannot sign in whatever it says, and lifting it would change nothing.
4. Open leads are counted only for a reader who sees every lead of the companies (`crm.lead.read` for a company or wider). Any other administrator gets no number, never a smaller one.
5. A company outside the request, as a filter, is refused (`forbidden`), as `openLeadsByPerson()` does.
6. The counts take the list's filters. The page asks without them to choose the view it opens on.
7. The server actions for `countUsers()` and `readUser()` come with the screens that call them.

**Seen, not touched:** `SIGN_IN_DETAILS` in `apps/web/src/screens/audit.ts` has no `account_capped`, so the activity log shows that refusal as "Account capped", from the code itself; it is `vs-settings-systems`' screen. `check-doc-links.py` finds one broken link, in `fu-label-files.md`, which is on `main`.

### 24-12-2026, the lead's answers to the early check

Approved, all seven assumptions. `fix/fu-teams` is on the line with `feat/vs-shell`: the fourth need and its test come now, with the screens. *Account capped* in the activity log is `vs-settings-systems`'.

### 24-12-2026, seat 11 (lane 863): the screens

**For the lead, first**
1. **`checks-ok` from the owner:** `js-budget.json` has three new lines, for a person's page, a company's and a message's. No existing limit was raised.
2. **A fault of the filter row** (`components/shell/list-filters.tsx`, `vs-shell`'s), found here on a clean database: **a link pressed right after typing is undone.** The row sends what was typed 300 ms after the last letter (`TYPING_REST_MS`). A link pressed within that time starts its page, then the row's own `router.replace()` runs and takes its place, so the person stays on the list. To make it happen: on People, view All, type a name that already shows and press it within 300 ms. The trace had the person's page asked for, and the list again 84 ms later. The window is the 300 ms after the last letter, shorter only where the page asked for comes first; on a slow line it does not. Every list with the filter row's search has it. A way out: drop the waiting search once a link is followed. **My journey (`field-phones.spec.ts`) now waits for the list, so no journey shows the fault any more:** `vs-shell` needs one of its own.
3. **What waits for `fix/fu-phone-empty`:** the page Phones with its line in the settings' list, Empty this phone and Keep what is on it, and with them a General Manager's and a Project Manager's checks.
4. **An order's page stands at 211.0 kB of 212.** Nothing of it changed, but it grows when Payment terms stops sharing `components/finance/rows-table.tsx` with it: the bundler then cuts the two otherwise, and it was 212.2 (point 8). `vs-money` should expect it.
5. **"Prices" in the lane's note** is taken as what this brief holds of them: tax and payment terms. Price lists are `vs-prices`'.
6. `feat/vs-shell` has moved on since (`831cac5fe`, with `main` to #479). It is not taken in; a trial merge conflicts in `finance.spec.ts` alone.
`feat/vs-shell` was taken in at `bfd94f74e` by a merge commit (two conflicts in lists of exports, both sides kept): it brings the frame, `fu-settings-safety`'s guard and `fu-teams`. No migration, command, right or lockout rule changed. Skills loaded: none; the brief names none by name, and `design:design-critique` is not in this session, so the critique below is by the audit's nine questions.

**1. Below the screens**
- **The need of a team:** `needs_team` in `PersonNeedSchema` (the company and why), from `peopleWithoutTeam()` in `queries/admin/teams.ts`, which `teamsScreen()` asks too, so People and Teams name the same people. The new tests failed first (3 of 29), then passed.
- `RegisteredTemplateDto` adds the day a template's review last changed to `listWhatsAppTemplateSettings()`, which the brief wants shown.
- Two actions: `countUsers()`, `readUser()`.

**2. What a person sees**
| Page | Now |
|---|---|
| Companies | a plain table with one badge: Ready, or how many things are missing |
| A company, new | the band with Add it or Add them, which opens the first missing thing; three sections; its numbers out of use and the switch for calling on the page. Edit details is a `FormPage` (`?edit=details`, `address` or `gstin`) |
| Prices and tax | two tabs, one main action on each; what has ended is folded |
| Message templates | company tabs that count what does not reach customers; the band; one row a message; the registered templates under them |
| A message, new | its template, WhatsApp's review with its day, what it carries; Save with no template says so on the box |
| Payment terms, Lenders | company tabs; the business line as chips, in the address; Change terms is a `FormPage`; a lender's row opens its dialog |
| People | five views with counts, a filter row, both in the address; opens on Needs you, or on Working and says so. Invite a person is a `FormPage` (`?invite=1`) |
| A person, new | a band for each need; what they can do, signing in, signed in on, phones; Change roles is a `FormPage` (`?change=roles`); the rest under More, each with its question |
| Roles, one role | one sentence a role; three views with counts, Find a permission, the count and Save in the header that stays, a question that lists the changes |
| Password and devices | the numbers in one form with one Save, where the person is signed in, the password |
| Teams | company tabs; who needs one first; More on the row; the archived ones folded |

`?person=` leads to the person's page, or to the list with a sentence; `?company=`, `#dial-phone` and `#change-password` work as before. The name People stands wherever Team members stood, but for sentences that mean the staff.

**3. Shared by these pages,** in `components/companies`: `company-tabs`, `form-changes` (the count of boxes that differ), `form-dialog` (a dialog's form with the one guard), `on-demand` (a dialog that cannot be fetched leaves the page standing and says so; `next/dynamic` put the error screen in its place), `read-failed`, `page-loading`, `failure-sentence`; and `screens/company-page.ts`. The guard is `useLeaveGuard()` alone.

**4. Nothing lost: where today's things went**
| Was | Is |
|---|---|
| The company's five buttons, GSTIN, address, UPI and bank columns | its own page |
| The numbers' Bring back and the switch for calling | on the company's page; Add, Change and Take out of use in the dialog |
| 32 forms of templates | a page for each message |
| A lender's Rename and Switch off | one dialog: the name, and Offer it when a loan is recorded |
| People's columns, saved views and row menu | the views and filters; the person's page. **Saved views of this list go,** as answer 8 has it |
| Lift sign-in lock, for everyone | Let them try again, on the band alone |
| The phones' and sign-ins' sheets, with every line of them | sections of the person's page; ended ones folded, with why |
| Teams' company column and "Add a team in …" | the tabs; the header's button, and the band says to start with a team |
| The count of a role's permissions, "Standard" | gone, by the drawing: a number told nobody anything |
| Theme, contrast, Taking new leads on the profile | the person's menu, which has them |

**5. Beside the drawing,** each looked at beside it in light, dark, 400 and 320 px
| Difference | Why |
|---|---|
| The band is the accent's, not yellow | the kit: what the reader can move on is `you`; yellow waits for others |
| On a phone a row is a card, not a line | the kit's plain table |
| The way back of Roles is Settings, not People | Roles is a line of the settings' list |
| "Sign-in was refused after too many wrong passwords", no number, no "locked out" | only a refused try is known (the brief's *Truth*) |
| "Let them try again", "What they can do" | no gender is recorded |
| The message has a tick box, not a switch | the kit: a switch acts at once, and this waits for Save |
| Paused and disabled templates read "Stopped by WhatsApp", a sixth state | neither was refused |
| Cancel and Save of a form in its header, at a phone's foot | `FormPage` |
| A company's page shows brand name, state code, email, website and logo too | the form changes them |
| Payment terms draw their table with `RowsTable`, not the plain table | see 8 |

**6. Assumptions, for the lead**
1. A message somebody switched off is not counted among those that do not reach customers: it is their choice.
2. "Goes out" says the message has an approved template and is on; whether the company's WhatsApp number works is not in that read.
3. The names of business lines: Dealers here; `finance.terms.segments`, `activity` and three others still say "Dealers and wholesale", since other slices' pages read them.
4. Sign out of a browser or a phone asks first, as drawn.
5. Another company chosen at the top while a company's page is open leads to the list of companies.
6. A password half typed is not asked about: it is typed again, never kept.
7. The five open points of the brief: the merged tree settles none of them; each is taken by the brief's own choice.

**7. Outside my files,** one line each: `activity-details.tsx` imports `useDeviceName` from its own file, since the sheet it came from is gone; `palette-words.ts` gains the old names; `style-rules.test.ts` loses five folders and `page-actions.test.ts` one page; `first-load.test.ts` and `record-place.test.ts` say what the pages are now; three lines in `js-budget.json`; `settings-page.test.ts` knows Teams, the line `feat/vs-shell` has too.

**8. Found, not mine**
- **The weight of an order's page depends on who shares its parts.** With the plain table in Payment terms, `/orders/[entityId]/[orderId]` grew from 210.9 to 212.2 kB (limit 212) though nothing of it changed: `rows-table.tsx` was then used by that page alone and the bundler cut it otherwise. With `RowsTable` in both it is 211.0. `vs-money`, which owns that part, should expect it.
- `PageMore` gives no way to name its button for the focus after a dialog; my pages look for the button in a span of their own.
- The filter row's fault, above.
- With no signal a tab, like every link of the app, ends on the browser's own page.
- `ownPresence()` and the two switches of `components/theme.tsx` have no page any more.

**9. Weight,** kB of 1,000 bytes, no limit raised: `/admin/users` 210.5 to 190.9, `/settings/companies` 186.6 to 179, `/settings/whatsapp-templates` 186.1 to 180.8, `/admin/roles` 184.1 to 179, one role 184.6 to 183.7, `/admin/teams` 208.1, `/settings/profile` 188.4. New: a person 210.1 (line 220), a company 192.5 (202), a message 186.9 (196).

**10. Plans,** as `app_reader` with policies on, by `tests/spike/people-explain.ts` (796 people, 40,000 leads, 600,000 rows of the trail)
| | Four companies | One company |
|---|---|---|
| Without a team, new (`Execution Time`) | 0.69 ms, of 690 people | 0.42 ms, of 301 |
| The counts, middle of 20 runs (longest) | 35.1 ms (62.8) | 18.3 (28.6) |
| The list, Needs you | 44.7 ms (69.6) | 27.7 (37.4) |
| The list, Working | 16.6 ms (27.3) | 16.5 (38.6) |
| One person | 11.4 ms (16.8) | 10.5 (20.9) |

No plan asks for an index.

**11. The 10/10 checklist.** Marked by me; the reviewer checks it. Every screen: tokens and kit parts alone (1), the one layout of its kind (2), one main action, nothing serious on one press (3), the way back (4), words by §11 with empty, loading and failed states (5), axe with target size and focus not hidden (6), inside its limit (7), a journey in light, dark and phone (8), beside the drawing (9).

| Screen | Who opens it | Score | What keeps it from 10 |
|---|---|---|---|
| Companies | Executive | 9 | on a phone four cards of three lines say little more than their badge |
| A company, its form | Executive | 9 | the state is its GST code, not its name: no table of names is in the web app |
| Prices and tax | Executive, Accounts | 9 | a long list of rates has no search |
| Message templates, a message | Executive | 9 | "Goes out" does not know whether the company's number works |
| Payment terms, their form | Executive | 8.5 | its table is not yet the kit's (see 8); a payment is five boxes |
| Lenders | Executive | 9 | nothing says how many loans name a lender |
| People, the invitation | Executive | 9 | on a phone the role filter starts partly out of sight, as the frame's row slides; an invitation with no email and no role is told of the role first, the email at the next press, as before |
| A person, their roles | Executive | 9 | "Move all leads" cannot say where leads may go before it is opened |
| Roles, one role | Executive | 9 | a phone needs a long way down 57 permissions not given, without Find |
| Password and devices | everyone | 9 | the numbers' own Save among three sections |
| Teams | Executive | 9 | with many people without a team the teams begin low |

A General Manager and a Project Manager open none of these yet: Phones waits for `fix/fu-phone-empty`. **Lighthouse was not run** (it is not installed here); it covers public pages only.

**12. Pictures for the prep lane** (none is made here)
- **New:** `settings-company` (company, company-form-error, lenders); `settings-people` (people-needs-you, person, person-roles, person-fine, invite-error); `roles` (role, role-changed); `whatsapp-quotes` (whatsapp-message); `settings-safety` (whatsapp-message-error); `catalogue` (tax-split); `finance` (finance-payment-terms-form).
- **Change:** `admin` (companies, team-members); `field-phones` (team-member-phones); `teams` (teams); `roles` (roles); `catalogue` (tax-rates, tax-rates-one-company); `whatsapp-quotes` (whatsapp-templates); `finance` (finance-payment-terms); `loans` (lenders-add); `profile` (profile); `files` (branding-dialog); perhaps `print` (proof-dialog) and `shell` (settings, whose line now says People).
- **Gone:** none.
- Looked at beside the drawing, in light and on the phone, most in dark and at 320 px too: each new one and each changed page, save the branding and proof dialogs.

**13. Checks.** Each database was new and empty. The build and the three projects ran on the final code of the app; only tests and this file changed after.

| Check | Result |
|---|---|
| Build, `js-budget` | passed, every page inside its limit |
| Journeys, desktop-light (25 files) | 235 passed, 10 skipped |
| Journeys, desktop-dark | 216 passed, 29 skipped |
| Journeys, phone | 217 passed, 27 skipped, **1 failed**: `field-phones`, "signs a lost phone out", by point 2 above |
| `field-phones` on the phone again, journey mended, same database seeded again | 21 passed with its set-up |
| `test:security`, db | 3,906 passed in 121 files |
| `test:security`, domain | 3,472 passed, **1 failed** of 3,473: below |
| `test:security`, web, run by itself as the failure stopped the command before it | 882 passed, 3 skipped, in 80 files |
@REST@

- **The suite was not run whole again after its one failure.** `several-company-reads.test.ts` found two reads of this slice that its list did not name, `countUsers` and `readUser`. They stand now beside `listUsers`, as reads no team rule decides: they give people and roles, and a person's open leads only to a reader of every lead of the company. That file then passed (10); nothing else in domain changed.
- `handover`, which failed on the used database, **passes on a clean one** in all three projects: team leads left in company 2 by my own suite had taken the lead.
- The skipped journeys are those a project leaves out by its own rule; none was skipped by me.

## Review checklist
- **The 10/10 checklist** of `visual-build.md`, screen by screen, for each role that opens it: Executive all; Accounts tax; General Manager and Project Manager Phones; everyone their profile. A person with one company sees no company tabs.
- **Nothing lost:** each action, box and sentence of today's page has its new place, listed in the report beside the drawing's differences. The Team box and its notes, every button of a person's phones, the switch for calling from the screen and the note for one company are among them. `?invite=1`, `?person=`, `?company=` and the profile's two anchors still work.
- **Access:** every new page has `screenAccess()`; an id in the address outside the person's companies is not found, with the same answer as one that does not exist; every new read is refused for the wrong role and company on the server, whatever the page hides. From one company, nothing is offered that the server would refuse, and the note says what to do.
- **Writes:** no new one; `conflict` keeps what was typed; one audit row per change, no secret in it; a double press acts once.
- **Serious actions:** each question names what happens; one guard holds every page with unsaved work, and no second question or guard is made.
- **Truth:** a missing value says so; no figure, limit, name or date of the drawing is in the code, a test's expected copy or a picture; nobody is called locked when only a try was refused; People and Teams give the same names to who needs a team.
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
| `vs-shared` | before it: the count of open leads by person |
| `vs-shell-panels` | notification settings and the map of notices; the person's menu's sheets |
| `vs-settings-work`, `vs-settings-systems` | parts B and C; shared lists only |
| `vs-settings-people` | the five settings pages of HR; it shares no file, and takes the rules above but for the company's tabs |
| `vs-leads`, `vs-customers` | Who takes leads, Move all leads' form, an account's loans |
| `vs-sales`, `vs-prices` | imports the rule of what a company's papers lack; prices, never the tax page |
| `vs-stock` | hubs and bins, bringing in a file |
| `vs-money` | the rest of `components/finance` |
| `vs-people` | `/hr/people`, which it renames Staff |
| `vs-print`, `vs-labels-mail` | the proof page's look (its dialog is this slice's); the invitation's letter |
| `vs-close` | last: what is left of older questions and guards |
| SR1 sessions and lockout | on `main`: the sign-in lock and the length of a session |
| `fu-phone-empty` (briefed, not built) | a person's phones and the page Phones: whichever comes second takes in the other's |
| The `fu-*` slices | those under **Needs**; the others meet this area in `screens/audit.ts` and the shared lists |
| CL1, the client's answers | sets values on these pages (companies, templates, terms) whenever they arrive; it changes no screen |

## Taken from the brief of the whole settings area
The brief stood in this file at `7129170f9`, with this slice as its part A. What this file gave away is in two others: all of part B in `vs-settings-work.md` on `feat/vs-settings-work`, all of part C in `vs-settings-systems.md` on `feat/vs-settings-systems`. The rules for every screen and *How this slice runs* stand in all three.

| Of the old brief | Here | Given away |
|---|---|---|
| Points | A 1 to 12, all, with their numbers | B 1 to 8 to `vs-settings-work`; C 1 to 9 to `vs-settings-systems` |
| Rules for every screen | 1 to 10, with their numbers; in rules 6, 7 and 10 what belongs to these screens | the rest of those three to the slice whose screens they name |
| What `vs-shell` gives | the settings list, its names, Teams, Phones, the header of a form, no numbers | the two lines more to `vs-settings-work` |
| Domain, what the product cannot, early check, journeys, files owned, do not touch | all those marked (A) | those marked (B) and (C) to their slices |
| Marks | 1 (tier), 2 (the split), 4 (no numbers), 5 (what counts as missing), 6 (an invitation's first day), 7 (a role's sentence), 8 (permissions by module), 9 (notification settings), 10 (the audit trail), 19 (the settings of HR), 20 (Who takes leads) | 3, 11 and 12 to `vs-settings-work`; 13 to 18 to `vs-settings-systems` |
| Borders | 2, 7, 8, 10, 21, 23, 24, 26, 28, 29, 30, 32 | 14 and 18 to `vs-settings-work`; 3, 4, 11, 12, 17 and 20 to `vs-settings-systems` |
| Findings | S3 (rule 6, Lenders), S4 (point 1), S5 (the header's one place, every point), S7 (2, with rule 4), S8 (4), S10 (3), S11 (4), S12 (rule 2), S14 (9), S20 (1 and 2), S21 (6), S22 (rule 7, and points 7 and 8), S23 (10), S25 (rule 6) | S1, S2 and S9 to `vs-settings-work`; S15 to S19 and S24 to `vs-settings-systems`; S6 and S26 are `vs-shell`'s, S13 is `vs-shell-panels`' |
| The lead's answers | 1 (points 7 and *What vs-shell gives*), 2, 6 and 8 (6), 3 and 5 (7), 4 (*Needs*), 7 (8), 10 (10), 11 (*For the lead*), 12 (*The split*, rule 8) | 9 to `vs-settings-work`; 4 and 12 also stand in both others |
| Not in this area | the settings of HR, hubs and imports, who takes leads, the settings list; notification settings are point 11 | what a Project Manager may read to `vs-settings-work` |

## Report

### Early check, 24-12-2026, seat 19 (lane 825)
Built from `main` at `4ca005c5c` (#475), taken in by a merge commit. No migration, no index, no definer, no command, no screen and no message key.

**What the brief waits for, as it is on `main` today:** `vs-shared`, `fu-group-writes` and `fu-shell-search` are there. `fu-settings-safety` is **not**; nothing here needs it. `fu-teams` is not.

**Built**

| What | Where |
|---|---|
| `admin.users.list` takes `view` (`needs_you`, `working`, `invited`, `suspended`, `all`), `q`, `entityId`, `roleKey`; each row carries `needs` | `listUsers()` in `packages/domain/src/queries/admin/list-users.ts`; `packages/contracts/src/dto/people.ts` and `reads.ts` |
| `admin.users.counts`, under the same filters | `countUsers()`, same file |
| `admin.user.read`: the person, their needs, their open leads by company | `readUser()`, same file |
| What a person needs: the one rule for the list, the counts and the page | `personNeeds()` in `queries/admin/person-needs.ts` |
| What a company's papers lack, one pure function | `missingPaperDetails()` in `queries/org/missing-paper-details.ts`, asked by `companyPaperGaps()`; it takes an `EntityDto`, so the page can ask it with no read |

The needs are three facts: `sign_in_refused` with its time, `leaves_open_leads` with their number, `never_signed_in` with the day of the invitation. `users-screen.tsx` changed by one type on one line; it shows what it showed. `docs/07-security.md` §2 says where the refusal is read from.

**The lock's refusals** are read through the caller's own rights: `audit_logs_read` and `audit.read:all`. Without that grant no query runs and the answer is the same as for nobody refused. No definer was needed.

**Tests:** `packages/domain/tests/queries/people.test.ts` (25, on Postgres) and `missing-paper-details.test.ts` (4, unit). Each line of the brief's *Early check* but the team one has a case: six roles refused, the General Manager among them; a company outside the request; one person's page for someone outside it, answered exactly as an unknown id; a suspended owner with leads in two companies, one of them in the request; a lift and a sign-in that end the band, and a later refusal that starts it again; the account's cap; a try that names no account; an administrator without `audit.read:all`; the gaps from the list of companies and before a quote. Beside them: every view's count equals its list, under six filters in three requests. `reader-parity.test.ts` has the two new reads and the view `needs_you`, with a refused person in its data; `admin-lists.test.ts` names the new field.

**Plans,** as `app_reader` with row policies on, by `packages/domain/tests/spike/people-explain.ts` as committed: 1,303 people, 80,000 leads, 1.23 million rows of the audit trail over 90 days, 3,000 refused tries within the hour on one account. The database held an earlier run of the script, so this is twice what it makes, and several times the staff there will be.

| Statement (`Execution Time`) | Executive, four companies | Executive, one company | How |
|---|---|---|---|
| Refused by the lock | 48.0 ms (1,127 people) | 10.2 ms (427) | one look-up a person on `audit_logs_actor_created_idx`, in the partitions the last hour can be in; the lifts on `audit_logs_aggregate_created_idx`, by the same hour |
| Open leads of suspended people | 11.4 ms (176) | 0.4 ms (26) | `opportunities_queue_idx` |
| Everyone of a filter | 1.5 ms | 1.1 ms | the staff list whole |
| A page of the list | 8.6 ms | 3.7 ms | sorted whole, `canChangeAccess` asked of the 51 rows alone |
| A page by name, role and company | 4.9 ms | 4.6 ms | as above |

| Read, middle of 20 runs (longest) | Four companies | One company |
|---|---|---|
| The counts | 49.6 ms (123.1) | 24.2 ms (28.4) |
| The list, `needs_you` | 66.9 ms (123.9) | 33.6 ms (49.2) |
| The list, `working` | 17.1 ms (28.3) | 19.4 ms (35.6) |
| The list, `all` | 20.3 ms (31.4) | 20.6 ms (37.1) |
| One person | 9.7 ms (16.2) | 10.6 ms (23.8) |

At half the volume (642 people) the refusals took 10.3 ms, the counts 25.6 ms and `needs_you` 33.2 ms. No plan asks for an index. The first plan read the lifts over every month of the trail; the look-up is now bound to the hour.

**Checks,** at `7c804a1a6`, the last commit that changed code:

| Check | Result |
|---|---|
| `pnpm typecheck` | 12 of 12 packages |
| ESLint on the folders touched, no warning allowed | passed |
| Prettier | the whole repository passed before the one line of `users-screen.tsx`, then every file changed |
| Unit tests | `@shakti/domain` 4,427; `web` 2,789 and 1 skipped, which this slice did not touch; `@shakti/contracts` 382 |
| On Postgres, one file at a time | `people` 25, `admin-lists` 9, `list-sort` 10, `reader-parity` 8, `project-handover` 14; of `web`, `actions` 47 and `demo-data` 9 |
| `test:security` whole, each on a fresh database of its own, as CI has it (run by the seat's session on `605b5655c`) | db 3,898 in 120 files; domain 3,327 in 202; web 859 and 3 skipped in 77; none failed |
| `pnpm build` and `js-budget` (the same, on `605b5655c`) | passed; all 137 pages within budget |

Failed on the way: `admin-lists.test.ts` once, since the new test's people sorted after its own, which it reads as the last of the list; they now sort first. The same case failed once more on the rows that first run had left in this database, and passed when those were renamed there. The typecheck once, on the row type in `users-screen.tsx`.

**Did not run here:** the journeys; no screen changed.

**Waits for `fu-teams`:** the fourth need (`needsTeam()` with `TeamGapSchema`: the company and why), its share of the count and of the view, and the test *a person who needs a team at one company of two*. Its place: one more kind in `PersonNeedSchema` and one more read in `personNeeds()`; the list, the counts and the page then follow by themselves. The team of each role is on the rows today as an id (`entityRoles[].teamId`); its name comes from `listTeamOptions`. Its gap `may_do_without` is not one of the two the brief counts.

**Assumptions, for the lead**
1. *Invited and never signed in* is the state Invited. Who has set a password and not signed in yet is Working, with no last sign-in, and is not in Needs you.
2. The view Suspended leaves out a person who has left; All shows them, and Needs you while they have open leads. No command sets that state today.
3. Someone suspended or gone is not said to be refused by the lock: they cannot sign in whatever it says, and lifting it would change nothing.
4. Open leads are counted only for a reader who sees every lead of the companies (`crm.lead.read` for a company or wider). Any other administrator gets no number, never a smaller one.
5. A company outside the request, as a filter, is refused (`forbidden`), as `openLeadsByPerson()` does.
6. The counts take the list's filters. The page asks without them to choose the view it opens on.
7. The server actions for `countUsers()` and `readUser()` come with the screens that call them.

**Seen, not touched:** `SIGN_IN_DETAILS` in `apps/web/src/screens/audit.ts` has no `account_capped`, so the activity log shows that refusal as "Account capped", from the code itself; it is `vs-settings-systems`' screen. `check-doc-links.py` finds one broken link, in `fu-label-files.md`, which is on `main`.

### 24-12-2026, the lead's answers to the early check

Approved, all seven assumptions. `fix/fu-teams` is on the line with `feat/vs-shell`: the fourth need and its test come now, with the screens. *Account capped* in the activity log is `vs-settings-systems`'.

### 24-12-2026, seat 11 (lane 863): the screens

**For the lead, first**
1. **`checks-ok` from the owner:** `js-budget.json` has three new lines, for a person's page, a company's and a message's. No existing limit was raised.
2. **A fault of the filter row** (`components/shell/list-filters.tsx`, `vs-shell`'s), found here on a clean database: **a link pressed right after typing is undone.** The row sends what was typed 300 ms after the last letter (`TYPING_REST_MS`). A link pressed within that time starts its page, then the row's own `router.replace()` runs and takes its place, so the person stays on the list. To make it happen: on People, view All, type a name that already shows and press it within 300 ms. The trace had the person's page asked for, and the list again 84 ms later. The window lasts as long as the rest, or until the page asked for has come. Every list with the filter row's search has it. A way out: drop the waiting search once a link is followed. **My journey (`field-phones.spec.ts`) now waits for the list, so no journey shows the fault any more:** `vs-shell` needs one of its own.
3. **What waits for `fix/fu-phone-empty`:** the page Phones with its line in the settings' list, Empty this phone and Keep what is on it, and with them a General Manager's and a Project Manager's checks.
4. **An order's page stands at 211.0 kB of 212.** Nothing of it changed, but it grows when Payment terms stops sharing `components/finance/rows-table.tsx` with it: the bundler then cuts the two otherwise, and it was 212.2 (point 8). `vs-money` should expect it.
5. **"Prices" in the lane's note** is taken as what this brief holds of them: tax and payment terms. Price lists are `vs-prices`'.
6. `feat/vs-shell` has moved on since (`831cac5fe`, with `main` to #479). It is not taken in; a trial merge conflicts in `finance.spec.ts` alone.
`feat/vs-shell` was taken in at `bfd94f74e` by a merge commit (two conflicts in lists of exports, both sides kept): it brings the frame, `fu-settings-safety`'s guard and `fu-teams`. No migration, command, right or lockout rule changed. Skills loaded: none; the brief names none by name, and `design:design-critique` is not in this session, so the critique below is by the audit's nine questions.

**1. Below the screens**
- **The need of a team:** `needs_team` in `PersonNeedSchema` (the company and why), from `peopleWithoutTeam()` in `queries/admin/teams.ts`, which `teamsScreen()` asks too, so People and Teams name the same people. The new tests failed first (3 of 29), then passed.
- `RegisteredTemplateDto` adds the day a template's review last changed to `listWhatsAppTemplateSettings()`, which the brief wants shown.
- Two actions: `countUsers()`, `readUser()`.

**2. What a person sees**
| Page | Now |
|---|---|
| Companies | a plain table with one badge: Ready, or how many things are missing |
| A company, new | the band with Add it or Add them, which opens the first missing thing; three sections; its numbers out of use and the switch for calling on the page. Edit details is a `FormPage` (`?edit=details`, `address` or `gstin`) |
| Prices and tax | two tabs, one main action on each; what has ended is folded |
| Message templates | company tabs that count what does not reach customers; the band; one row a message; the registered templates under them |
| A message, new | its template, WhatsApp's review with its day, what it carries; Save with no template says so on the box |
| Payment terms, Lenders | company tabs; the business line as chips, in the address; Change terms is a `FormPage`; a lender's row opens its dialog |
| People | five views with counts, a filter row, both in the address; opens on Needs you, or on Working and says so. Invite a person is a `FormPage` (`?invite=1`) |
| A person, new | a band for each need; what they can do, signing in, signed in on, phones; Change roles is a `FormPage` (`?change=roles`); the rest under More, each with its question |
| Roles, one role | one sentence a role; three views with counts, Find a permission, the count and Save in the header that stays, a question that lists the changes |
| Password and devices | the numbers in one form with one Save, where the person is signed in, the password |
| Teams | company tabs; who needs one first; More on the row; the archived ones folded |

`?person=` leads to the person's page, or to the list with a sentence; `?company=`, `#dial-phone` and `#change-password` work as before. The name People stands wherever Team members stood, but for sentences that mean the staff.

**3. Shared by these pages,** in `components/companies`: `company-tabs`, `form-changes` (the count of boxes that differ), `form-dialog` (a dialog's form with the one guard), `on-demand` (a dialog that cannot be fetched leaves the page standing and says so; `next/dynamic` put the error screen in its place), `read-failed`, `page-loading`, `failure-sentence`; and `screens/company-page.ts`. The guard is `useLeaveGuard()` alone.

**4. Nothing lost: where today's things went**
| Was | Is |
|---|---|
| The company's five buttons, GSTIN, address, UPI and bank columns | its own page |
| The numbers' Bring back and the switch for calling | on the company's page; Add, Change and Take out of use in the dialog |
| 32 forms of templates | a page for each message |
| A lender's Rename and Switch off | one dialog: the name, and Offer it when a loan is recorded |
| People's columns, saved views and row menu | the views and filters; the person's page. **Saved views of this list go,** as answer 8 has it |
| Lift sign-in lock, for everyone | Let them try again, on the band alone |
| The phones' and sign-ins' sheets, with every line of them | sections of the person's page; ended ones folded, with why |
| Teams' company column and "Add a team in …" | the tabs; the header's button, and the band says to start with a team |
| The count of a role's permissions, "Standard" | gone, by the drawing: a number told nobody anything |
| Theme, contrast, Taking new leads on the profile | the person's menu, which has them |

**5. Beside the drawing,** each looked at beside it in light, dark, 400 and 320 px
| Difference | Why |
|---|---|
| The band is the accent's, not yellow | the kit: what the reader can move on is `you`; yellow waits for others |
| On a phone a row is a card, not a line | the kit's plain table |
| The way back of Roles is Settings, not People | Roles is a line of the settings' list |
| "Sign-in was refused after too many wrong passwords", no number, no "locked out" | only a refused try is known (the brief's *Truth*) |
| "Let them try again", "What they can do" | no gender is recorded |
| The message has a tick box, not a switch | the kit: a switch acts at once, and this waits for Save |
| Paused and disabled templates read "Stopped by WhatsApp", a sixth state | neither was refused |
| Cancel and Save of a form in its header, at a phone's foot | `FormPage` |
| A company's page shows brand name, state code, email, website and logo too | the form changes them |
| Payment terms draw their table with `RowsTable`, not the plain table | see 8 |

**6. Assumptions, for the lead**
1. A message somebody switched off is not counted among those that do not reach customers: it is their choice.
2. "Goes out" says the message has an approved template and is on; whether the company's WhatsApp number works is not in that read.
3. The names of business lines: Dealers here; `finance.terms.segments`, `activity` and three others still say "Dealers and wholesale", since other slices' pages read them.
4. Sign out of a browser or a phone asks first, as drawn.
5. Another company chosen at the top while a company's page is open leads to the list of companies.
6. A password half typed is not asked about: it is typed again, never kept.
7. The five open points of the brief: the merged tree settles none of them; each is taken by the brief's own choice.

**7. Outside my files,** one line each: `activity-details.tsx` imports `useDeviceName` from its own file, since the sheet it came from is gone; `palette-words.ts` gains the old names; `style-rules.test.ts` loses five folders and `page-actions.test.ts` one page; `first-load.test.ts` and `record-place.test.ts` say what the pages are now; three lines in `js-budget.json`; `settings-page.test.ts` knows Teams, the line `feat/vs-shell` has too.

**8. Found, not mine**
- **The weight of an order's page depends on who shares its parts.** With the plain table in Payment terms, `/orders/[entityId]/[orderId]` grew from 210.9 to 212.2 kB (limit 212) though nothing of it changed: `rows-table.tsx` was then used by that page alone and the bundler cut it otherwise. With `RowsTable` in both it is 211.0. `vs-money`, which owns that part, should expect it.
- `PageMore` gives no way to name its button for the focus after a dialog; my pages look for the button in a span of their own.
- The filter row's fault, above.
- With no signal a tab, like every link of the app, ends on the browser's own page.
- `ownPresence()` and the two switches of `components/theme.tsx` have no page any more.

**9. Weight,** kB of 1,000 bytes, no limit raised: `/admin/users` 210.5 to 190.9, `/settings/companies` 186.6 to 179, `/settings/whatsapp-templates` 186.1 to 180.8, `/admin/roles` 184.1 to 179, one role 184.6 to 183.7, `/admin/teams` 208.1, `/settings/profile` 188.4. New: a person 210.1 (line 220), a company 192.5 (202), a message 186.9 (196).

**10. Plans,** as `app_reader` with policies on, by `tests/spike/people-explain.ts` (796 people, 40,000 leads, 600,000 rows of the trail)
| | Four companies | One company |
|---|---|---|
| Without a team, new (`Execution Time`) | 0.69 ms, of 690 people | 0.42 ms, of 301 |
| The counts, middle of 20 runs (longest) | 35.1 ms (62.8) | 18.3 (28.6) |
| The list, Needs you | 44.7 ms (69.6) | 27.7 (37.4) |
| The list, Working | 16.6 ms (27.3) | 16.5 (38.6) |
| One person | 11.4 ms (16.8) | 10.5 (20.9) |

No plan asks for an index.

**11. The 10/10 checklist.** Marked by me; the reviewer checks it. Every screen: tokens and kit parts alone (1), the one layout of its kind (2), one main action, nothing serious on one press (3), the way back (4), words by §11 with empty, loading and failed states (5), axe with target size and focus not hidden (6), inside its limit (7), a journey in light, dark and phone (8), beside the drawing (9).

| Screen | Who opens it | Score | What keeps it from 10 |
|---|---|---|---|
| Companies | Executive | 9 | on a phone four cards of three lines say little more than their badge |
| A company, its form | Executive | 9 | the state is its GST code, not its name: no table of names is in the web app |
| Prices and tax | Executive, Accounts | 9 | a long list of rates has no search |
| Message templates, a message | Executive | 9 | "Goes out" does not know whether the company's number works |
| Payment terms, their form | Executive | 8.5 | its table is not yet the kit's (see 8); a payment is five boxes |
| Lenders | Executive | 9 | nothing says how many loans name a lender |
| People | Executive | 9 | on a phone the role filter starts out of sight, as the frame's row slides |
| A person, their roles | Executive | 9 | "Move all leads" cannot say where leads may go before it is opened |
| Roles, one role | Executive | 9 | a phone needs a long way down 57 permissions not given, without Find |
| Password and devices | everyone | 9 | the numbers' own Save among three sections |
| Teams | Executive | 9 | with many people without a team the teams begin low |

A General Manager and a Project Manager open none of these yet: Phones waits for `fix/fu-phone-empty`. **Lighthouse was not run** (it is not installed here); it covers public pages only.

**12. Checks.** Each database was new and empty; the build is the final code's.

| Check | Result |
|---|---|
| Journeys, desktop-light (25 files) | 235 passed, 10 skipped |
| Journeys, desktop-dark | 216 passed |
| Journeys, phone | 217 passed, 1 failed: point 2 above, its journey mended |
| `test:security` | running: db 3,906 passed in 121 files |

`handover`, which failed on the used database in both desktop projects, passes on a clean one: my suite's team leads in company 2 had taken the lead.

## Review checklist
- **The 10/10 checklist** of `visual-build.md`, screen by screen, for each role that opens it: Executive all; Accounts tax; General Manager and Project Manager Phones; everyone their profile. A person with one company sees no company tabs.
- **Nothing lost:** each action, box and sentence of today's page has its new place, listed in the report beside the drawing's differences. The Team box and its notes, every button of a person's phones, the switch for calling from the screen and the note for one company are among them. `?invite=1`, `?person=`, `?company=` and the profile's two anchors still work.
- **Access:** every new page has `screenAccess()`; an id in the address outside the person's companies is not found, with the same answer as one that does not exist; every new read is refused for the wrong role and company on the server, whatever the page hides. From one company, nothing is offered that the server would refuse, and the note says what to do.
- **Writes:** no new one; `conflict` keeps what was typed; one audit row per change, no secret in it; a double press acts once.
- **Serious actions:** each question names what happens; one guard holds every page with unsaved work, and no second question or guard is made.
- **Truth:** a missing value says so; no figure, limit, name or date of the drawing is in the code, a test's expected copy or a picture; nobody is called locked when only a try was refused; People and Teams give the same names to who needs a team.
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
| `vs-shared` | before it: the count of open leads by person |
| `vs-shell-panels` | notification settings and the map of notices; the person's menu's sheets |
| `vs-settings-work`, `vs-settings-systems` | parts B and C; shared lists only |
| `vs-settings-people` | the five settings pages of HR; it shares no file, and takes the rules above but for the company's tabs |
| `vs-leads`, `vs-customers` | Who takes leads, Move all leads' form, an account's loans |
| `vs-sales`, `vs-prices` | imports the rule of what a company's papers lack; prices, never the tax page |
| `vs-stock` | hubs and bins, bringing in a file |
| `vs-money` | the rest of `components/finance` |
| `vs-people` | `/hr/people`, which it renames Staff |
| `vs-print`, `vs-labels-mail` | the proof page's look (its dialog is this slice's); the invitation's letter |
| `vs-close` | last: what is left of older questions and guards |
| SR1 sessions and lockout | on `main`: the sign-in lock and the length of a session |
| `fu-phone-empty` (briefed, not built) | a person's phones and the page Phones: whichever comes second takes in the other's |
| The `fu-*` slices | those under **Needs**; the others meet this area in `screens/audit.ts` and the shared lists |
| CL1, the client's answers | sets values on these pages (companies, templates, terms) whenever they arrive; it changes no screen |

## Taken from the brief of the whole settings area
The brief stood in this file at `7129170f9`, with this slice as its part A. What this file gave away is in two others: all of part B in `vs-settings-work.md` on `feat/vs-settings-work`, all of part C in `vs-settings-systems.md` on `feat/vs-settings-systems`. The rules for every screen and *How this slice runs* stand in all three.

| Of the old brief | Here | Given away |
|---|---|---|
| Points | A 1 to 12, all, with their numbers | B 1 to 8 to `vs-settings-work`; C 1 to 9 to `vs-settings-systems` |
| Rules for every screen | 1 to 10, with their numbers; in rules 6, 7 and 10 what belongs to these screens | the rest of those three to the slice whose screens they name |
| What `vs-shell` gives | the settings list, its names, Teams, Phones, the header of a form, no numbers | the two lines more to `vs-settings-work` |
| Domain, what the product cannot, early check, journeys, files owned, do not touch | all those marked (A) | those marked (B) and (C) to their slices |
| Marks | 1 (tier), 2 (the split), 4 (no numbers), 5 (what counts as missing), 6 (an invitation's first day), 7 (a role's sentence), 8 (permissions by module), 9 (notification settings), 10 (the audit trail), 19 (the settings of HR), 20 (Who takes leads) | 3, 11 and 12 to `vs-settings-work`; 13 to 18 to `vs-settings-systems` |
| Borders | 2, 7, 8, 10, 21, 23, 24, 26, 28, 29, 30, 32 | 14 and 18 to `vs-settings-work`; 3, 4, 11, 12, 17 and 20 to `vs-settings-systems` |
| Findings | S3 (rule 6, Lenders), S4 (point 1), S5 (the header's one place, every point), S7 (2, with rule 4), S8 (4), S10 (3), S11 (4), S12 (rule 2), S14 (9), S20 (1 and 2), S21 (6), S22 (rule 7, and points 7 and 8), S23 (10), S25 (rule 6) | S1, S2 and S9 to `vs-settings-work`; S15 to S19 and S24 to `vs-settings-systems`; S6 and S26 are `vs-shell`'s, S13 is `vs-shell-panels`' |
| The lead's answers | 1 (points 7 and *What vs-shell gives*), 2, 6 and 8 (6), 3 and 5 (7), 4 (*Needs*), 7 (8), 10 (10), 11 (*For the lead*), 12 (*The split*, rule 8) | 9 to `vs-settings-work`; 4 and 12 also stand in both others |
| Not in this area | the settings of HR, hubs and imports, who takes leads, the settings list; notification settings are point 11 | what a Project Manager may read to `vs-settings-work` |

## Report

### Early check, 24-12-2026, seat 19 (lane 825)
Built from `main` at `4ca005c5c` (#475), taken in by a merge commit. No migration, no index, no definer, no command, no screen and no message key.

**What the brief waits for, as it is on `main` today:** `vs-shared`, `fu-group-writes` and `fu-shell-search` are there. `fu-settings-safety` is **not**; nothing here needs it. `fu-teams` is not.

**Built**

| What | Where |
|---|---|
| `admin.users.list` takes `view` (`needs_you`, `working`, `invited`, `suspended`, `all`), `q`, `entityId`, `roleKey`; each row carries `needs` | `listUsers()` in `packages/domain/src/queries/admin/list-users.ts`; `packages/contracts/src/dto/people.ts` and `reads.ts` |
| `admin.users.counts`, under the same filters | `countUsers()`, same file |
| `admin.user.read`: the person, their needs, their open leads by company | `readUser()`, same file |
| What a person needs: the one rule for the list, the counts and the page | `personNeeds()` in `queries/admin/person-needs.ts` |
| What a company's papers lack, one pure function | `missingPaperDetails()` in `queries/org/missing-paper-details.ts`, asked by `companyPaperGaps()`; it takes an `EntityDto`, so the page can ask it with no read |

The needs are three facts: `sign_in_refused` with its time, `leaves_open_leads` with their number, `never_signed_in` with the day of the invitation. `users-screen.tsx` changed by one type on one line; it shows what it showed. `docs/07-security.md` §2 says where the refusal is read from.

**The lock's refusals** are read through the caller's own rights: `audit_logs_read` and `audit.read:all`. Without that grant no query runs and the answer is the same as for nobody refused. No definer was needed.

**Tests:** `packages/domain/tests/queries/people.test.ts` (25, on Postgres) and `missing-paper-details.test.ts` (4, unit). Each line of the brief's *Early check* but the team one has a case: six roles refused, the General Manager among them; a company outside the request; one person's page for someone outside it, answered exactly as an unknown id; a suspended owner with leads in two companies, one of them in the request; a lift and a sign-in that end the band, and a later refusal that starts it again; the account's cap; a try that names no account; an administrator without `audit.read:all`; the gaps from the list of companies and before a quote. Beside them: every view's count equals its list, under six filters in three requests. `reader-parity.test.ts` has the two new reads and the view `needs_you`, with a refused person in its data; `admin-lists.test.ts` names the new field.

**Plans,** as `app_reader` with row policies on, by `packages/domain/tests/spike/people-explain.ts` as committed: 1,303 people, 80,000 leads, 1.23 million rows of the audit trail over 90 days, 3,000 refused tries within the hour on one account. The database held an earlier run of the script, so this is twice what it makes, and several times the staff there will be.

| Statement (`Execution Time`) | Executive, four companies | Executive, one company | How |
|---|---|---|---|
| Refused by the lock | 48.0 ms (1,127 people) | 10.2 ms (427) | one look-up a person on `audit_logs_actor_created_idx`, in the partitions the last hour can be in; the lifts on `audit_logs_aggregate_created_idx`, by the same hour |
| Open leads of suspended people | 11.4 ms (176) | 0.4 ms (26) | `opportunities_queue_idx` |
| Everyone of a filter | 1.5 ms | 1.1 ms | the staff list whole |
| A page of the list | 8.6 ms | 3.7 ms | sorted whole, `canChangeAccess` asked of the 51 rows alone |
| A page by name, role and company | 4.9 ms | 4.6 ms | as above |

| Read, middle of 20 runs (longest) | Four companies | One company |
|---|---|---|
| The counts | 49.6 ms (123.1) | 24.2 ms (28.4) |
| The list, `needs_you` | 66.9 ms (123.9) | 33.6 ms (49.2) |
| The list, `working` | 17.1 ms (28.3) | 19.4 ms (35.6) |
| The list, `all` | 20.3 ms (31.4) | 20.6 ms (37.1) |
| One person | 9.7 ms (16.2) | 10.6 ms (23.8) |

At half the volume (642 people) the refusals took 10.3 ms, the counts 25.6 ms and `needs_you` 33.2 ms. No plan asks for an index. The first plan read the lifts over every month of the trail; the look-up is now bound to the hour.

**Checks,** at `7c804a1a6`, the last commit that changed code:

| Check | Result |
|---|---|
| `pnpm typecheck` | 12 of 12 packages |
| ESLint on the folders touched, no warning allowed | passed |
| Prettier | the whole repository passed before the one line of `users-screen.tsx`, then every file changed |
| Unit tests | `@shakti/domain` 4,427; `web` 2,789 and 1 skipped, which this slice did not touch; `@shakti/contracts` 382 |
| On Postgres, one file at a time | `people` 25, `admin-lists` 9, `list-sort` 10, `reader-parity` 8, `project-handover` 14; of `web`, `actions` 47 and `demo-data` 9 |
| `test:security` whole, each on a fresh database of its own, as CI has it (run by the seat's session on `605b5655c`) | db 3,898 in 120 files; domain 3,327 in 202; web 859 and 3 skipped in 77; none failed |
| `pnpm build` and `js-budget` (the same, on `605b5655c`) | passed; all 137 pages within budget |

Failed on the way: `admin-lists.test.ts` once, since the new test's people sorted after its own, which it reads as the last of the list; they now sort first. The same case failed once more on the rows that first run had left in this database, and passed when those were renamed there. The typecheck once, on the row type in `users-screen.tsx`.

**Did not run here:** the journeys; no screen changed.

**Waits for `fu-teams`:** the fourth need (`needsTeam()` with `TeamGapSchema`: the company and why), its share of the count and of the view, and the test *a person who needs a team at one company of two*. Its place: one more kind in `PersonNeedSchema` and one more read in `personNeeds()`; the list, the counts and the page then follow by themselves. The team of each role is on the rows today as an id (`entityRoles[].teamId`); its name comes from `listTeamOptions`. Its gap `may_do_without` is not one of the two the brief counts.

**Assumptions, for the lead**
1. *Invited and never signed in* is the state Invited. Who has set a password and not signed in yet is Working, with no last sign-in, and is not in Needs you.
2. The view Suspended leaves out a person who has left; All shows them, and Needs you while they have open leads. No command sets that state today.
3. Someone suspended or gone is not said to be refused by the lock: they cannot sign in whatever it says, and lifting it would change nothing.
4. Open leads are counted only for a reader who sees every lead of the companies (`crm.lead.read` for a company or wider). Any other administrator gets no number, never a smaller one.
5. A company outside the request, as a filter, is refused (`forbidden`), as `openLeadsByPerson()` does.
6. The counts take the list's filters. The page asks without them to choose the view it opens on.
7. The server actions for `countUsers()` and `readUser()` come with the screens that call them.

**Seen, not touched:** `SIGN_IN_DETAILS` in `apps/web/src/screens/audit.ts` has no `account_capped`, so the activity log shows that refusal as "Account capped", from the code itself; it is `vs-settings-systems`' screen. `check-doc-links.py` finds one broken link, in `fu-label-files.md`, which is on `main`.

### 24-12-2026, the lead's answers to the early check

Approved, all seven assumptions. `fix/fu-teams` is on the line with `feat/vs-shell`: the fourth need and its test come now, with the screens. *Account capped* in the activity log is `vs-settings-systems`'.

### 24-12-2026, seat 11 (lane 863): the screens
`feat/vs-shell` was taken in at `bfd94f74e` by a merge commit (two conflicts in lists of exports, both sides kept): it brings the frame, `fu-settings-safety`'s guard and `fu-teams`. No migration, command, right or lockout rule changed. Skills loaded: none; the brief names none by name, and `design:design-critique` is not in this session, so the critique below is by the audit's nine questions.

**1. Below the screens**
- **The need of a team:** `needs_team` in `PersonNeedSchema` (the company and why), from `peopleWithoutTeam()` in `queries/admin/teams.ts`, which `teamsScreen()` asks too, so People and Teams name the same people. The new tests failed first (3 of 29), then passed.
- `RegisteredTemplateDto` adds the day a template's review last changed to `listWhatsAppTemplateSettings()`, which the brief wants shown.
- Two actions: `countUsers()`, `readUser()`.

**2. What a person sees**
| Page | Now |
|---|---|
| Companies | a plain table with one badge: Ready, or how many things are missing |
| A company, new | the band with Add it or Add them, which opens the first missing thing; three sections; its numbers out of use and the switch for calling on the page. Edit details is a `FormPage` (`?edit=details`, `address` or `gstin`) |
| Prices and tax | two tabs, one main action on each; what has ended is folded |
| Message templates | company tabs that count what does not reach customers; the band; one row a message; the registered templates under them |
| A message, new | its template, WhatsApp's review with its day, what it carries; Save with no template says so on the box |
| Payment terms, Lenders | company tabs; the business line as chips, in the address; Change terms is a `FormPage`; a lender's row opens its dialog |
| People | five views with counts, a filter row, both in the address; opens on Needs you, or on Working and says so. Invite a person is a `FormPage` (`?invite=1`) |
| A person, new | a band for each need; what they can do, signing in, signed in on, phones; Change roles is a `FormPage` (`?change=roles`); the rest under More, each with its question |
| Roles, one role | one sentence a role; three views with counts, Find a permission, the count and Save in the header that stays, a question that lists the changes |
| Password and devices | the numbers in one form with one Save, where the person is signed in, the password |
| Teams | company tabs; who needs one first; More on the row; the archived ones folded |

`?person=` leads to the person's page, or to the list with a sentence; `?company=`, `#dial-phone` and `#change-password` work as before. The name People stands wherever Team members stood, but for sentences that mean the staff.

**3. Shared by these pages,** in `components/companies`: `company-tabs`, `form-changes` (the count of boxes that differ), `form-dialog` (a dialog's form with the one guard), `on-demand` (a dialog that cannot be fetched leaves the page standing and says so; `next/dynamic` put the error screen in its place), `read-failed`, `page-loading`, `failure-sentence`; and `screens/company-page.ts`. The guard is `useLeaveGuard()` alone.

**4. Nothing lost: where today's things went**
| Was | Is |
|---|---|
| The company's five buttons, GSTIN, address, UPI and bank columns | its own page |
| The numbers' Bring back and the switch for calling | on the company's page; Add, Change and Take out of use in the dialog |
| 32 forms of templates | a page for each message |
| A lender's Rename and Switch off | one dialog: the name, and Offer it when a loan is recorded |
| People's columns, saved views and row menu | the views and filters; the person's page. **Saved views of this list go,** as answer 8 has it |
| Lift sign-in lock, for everyone | Let them try again, on the band alone |
| The phones' and sign-ins' sheets, with every line of them | sections of the person's page; ended ones folded, with why |
| Teams' company column and "Add a team in …" | the tabs; the header's button, and the band says to start with a team |
| The count of a role's permissions, "Standard" | gone, by the drawing: a number told nobody anything |
| Theme, contrast, Taking new leads on the profile | the person's menu, which has them |

**5. Beside the drawing,** each looked at beside it in light, dark, 400 and 320 px
| Difference | Why |
|---|---|
| The band is the accent's, not yellow | the kit: what the reader can move on is `you`; yellow waits for others |
| On a phone a row is a card, not a line | the kit's plain table |
| The way back of Roles is Settings, not People | Roles is a line of the settings' list |
| "Sign-in was refused after too many wrong passwords", no number, no "locked out" | only a refused try is known (the brief's *Truth*) |
| "Let them try again", "What they can do" | no gender is recorded |
| The message has a tick box, not a switch | the kit: a switch acts at once, and this waits for Save |
| Paused and disabled templates read "Stopped by WhatsApp", a sixth state | neither was refused |
| Cancel and Save of a form in its header, at a phone's foot | `FormPage` |
| A company's page shows brand name, state code, email, website and logo too | the form changes them |
| Payment terms draw their table with `RowsTable`, not the plain table | see 8 |

**6. Assumptions, for the lead**
1. A message somebody switched off is not counted among those that do not reach customers: it is their choice.
2. "Goes out" says the message has an approved template and is on; whether the company's WhatsApp number works is not in that read.
3. The names of business lines: Dealers here; `finance.terms.segments`, `activity` and three others still say "Dealers and wholesale", since other slices' pages read them.
4. Sign out of a browser or a phone asks first, as drawn.
5. Another company chosen at the top while a company's page is open leads to the list of companies.
6. A password half typed is not asked about: it is typed again, never kept.
7. The five open points of the brief: the merged tree settles none of them; each is taken by the brief's own choice. **Phones waits for `fix/fu-phone-empty`:** its page, its line in the settings' list, Empty this phone and Keep what is on it; the Phones checks for a General Manager and a Project Manager wait with it.

**7. Outside my files,** one line each: `activity-details.tsx` imports `useDeviceName` from its own file, since the sheet it came from is gone; `palette-words.ts` gains the old names; `style-rules.test.ts` loses five folders and `page-actions.test.ts` one page; `first-load.test.ts` and `record-place.test.ts` say what the pages are now; three lines in `js-budget.json`, which need the owner's `checks-ok`.

**8. Found, not mine**
- **The weight of an order's page depends on who shares its parts.** With the plain table in Payment terms, `/orders/[entityId]/[orderId]` grew from 210.9 to 212.2 kB (limit 212) though nothing of it changed: `rows-table.tsx` was then used by that page alone and the bundler cut it otherwise. With `RowsTable` in both it is 211.0. `vs-money`, which owns that part, should expect it.
- `PageMore` gives no way to name its button for the focus after a dialog; my pages look for the button in a span of their own.
- With no signal a tab, like every link of the app, ends on the browser's own page.
- `ownPresence()` and the two switches of `components/theme.tsx` have no page any more.

**9. Weight,** kB of 1,000 bytes, no limit raised: `/admin/users` 210.5 to 190.9, `/settings/companies` 186.6 to 179, `/settings/whatsapp-templates` 186.1 to 180.8, `/admin/roles` 184.1 to 179, one role 184.6 to 183.7, `/admin/teams` 208.1, `/settings/profile` 188.4. New: a person 210.1 (line 220), a company 192.5 (202), a message 186.9 (196).

**10. Plans,** as `app_reader` with policies on, by `tests/spike/people-explain.ts` (796 people, 40,000 leads, 600,000 rows of the trail)
| | Four companies | One company |
|---|---|---|
| Without a team, new (`Execution Time`) | 0.69 ms, of 690 people | 0.42 ms, of 301 |
| The counts, middle of 20 runs (longest) | 35.1 ms (62.8) | 18.3 (28.6) |
| The list, Needs you | 44.7 ms (69.6) | 27.7 (37.4) |
| The list, Working | 16.6 ms (27.3) | 16.5 (38.6) |
| One person | 11.4 ms (16.8) | 10.5 (20.9) |

No plan asks for an index.

**11. Checks and scores:** written once the suites and the journeys have run on fresh databases.

## Review
