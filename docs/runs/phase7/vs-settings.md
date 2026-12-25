# Company, people, teams and a person's own profile (vs-settings)

| | |
|---|---|
| Branch | `feat/vs-settings` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A (confirmed, mark 1): it adds reads across companies. Two reviews |
| Usage | the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted on seat 13 (lane 548), Opus 5.6 at high, 23-12-2026; brought up to date on seat 2 (lane 687), Opus 5.6 at high, 23-12-2026; cut on seat 12 (lane 694), Opus 5.6 at high, 23-12-2026; the early check built on seat 19 (lane 825), Opus 5.6 at high, 24-12-2026; the screens on seat 11 (lane 863), Opus 5.6 at high, 24-12-2026 |
| State | ready for `main`, 25-12-2026: both reviews, their check and the lead's last points are in |
| Next step | the Linux pictures and the pull request; the owner's `checks-ok` for three new lines in `js-budget.json` |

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

**Plans,** as `app_reader` with row policies on, by `packages/domain/tests/spike/settings-people-explain.ts` as committed: 1,303 people, 80,000 leads, 1.23 million rows of the audit trail over 90 days, 3,000 refused tries within the hour on one account. The database held an earlier run of the script, so this is twice what it makes, and several times the staff there will be.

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
2. **A fault of the filter row** (`components/shell/list-filters.tsx`, `vs-shell`'s), found here on a clean database: **a link pressed right after typing is undone.** The row sends what was typed 300 ms after the last letter (`TYPING_REST_MS`). A link pressed within that time starts its page, then the row's own `router.replace()` runs and takes its place, so the person stays on the list. To make it happen: on People, view All, type a name that already shows and press it within 300 ms. The trace had the person's page asked for, and the list again 84 ms later. The window is those 300 ms, less where the page asked for arrives sooner. Seen on People, once; by the code, every list with the filter row's search has it. A way out: drop the waiting search once a link is followed. **My journey (`field-phones.spec.ts`) now waits for the list, so no journey shows the fault any more:** `vs-shell` needs one of its own.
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

**5. Beside the drawing,** looked at beside it in light, dark, 400 and 320 px; what was not is in 12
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

**7. Outside my files,** one line each: `activity-details.tsx` imports `useDeviceName` from its own file, since the sheet it came from is gone; `palette-words.ts` gains the old names; `style-rules.test.ts` loses five folders and `page-actions.test.ts` one page; `first-load.test.ts` and `record-place.test.ts` say what the pages are now; three lines in `js-budget.json`; `settings-page.test.ts` knows Teams, the line `feat/vs-shell` has too; `several-company-reads.ts` in domain's security tests gains two lines (see 13).

**8. Found, not mine**
- **The weight of an order's page depends on who shares its parts.** With the plain table in Payment terms, `/orders/[entityId]/[orderId]` grew from 210.9 to 212.2 kB (limit 212) though nothing of it changed: `rows-table.tsx` was then used by that page alone and the bundler cut it otherwise. With `RowsTable` in both it is 211.0. `vs-money`, which owns that part, should expect it.
- `PageMore` gives no way to name its button for the focus after a dialog; my pages look for the button in a span of their own.
- The filter row's fault, above.
- With no signal a tab, like every link of the app, ends on the browser's own page.
- `ownPresence()` and the two switches of `components/theme.tsx` have no page any more.

**9. Weight,** kB of 1,000 bytes, no limit raised: `/admin/users` 210.5 to 190.9, `/settings/companies` 186.6 to 179, `/settings/whatsapp-templates` 186.1 to 180.8, `/admin/roles` 184.1 to 179, one role 184.6 to 183.7, `/admin/teams` 208.1, `/settings/profile` 188.4. New: a person 210.1 (line 220), a company 192.5 (202), a message 186.9 (196).

**10. Plans,** as `app_reader` with policies on, by `tests/spike/settings-people-explain.ts` (796 people, 40,000 leads, 600,000 rows of the trail)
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
- **Change,** by what the pages now show, as no run compared pictures: `admin` (companies, team-members); `field-phones` (team-member-phones); `teams` (teams); `roles` (roles); `catalogue` (tax-rates, tax-rates-one-company); `whatsapp-quotes` (whatsapp-templates); `finance` (finance-payment-terms); `loans` (lenders-add); `profile` (profile); `files` (branding-dialog); perhaps `print` (proof-dialog) and `shell` (settings, whose line now says People).
- **Gone:** none.
- Looked at beside the drawing, in light and on the phone, most in dark and at 320 px too: the pages and forms. Not looked at: a message's error, the lender's, branding and proof dialogs.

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
| Typecheck and lint, whole repository | both passed, 12 of 12 workspaces typechecked |
| `format:check`, `copy-lint`, `db:docs` with nothing stale | passed |
| Unit tests of domain and contracts | passed |
| Unit tests of web | 3,187 passed, 1 skipped, in 341 files, on `5a660bf29`; since then only comments changed in the app |
| Links of the documents | one broken, in `fu-label-files.md`, which `main` has too |

- **The suite was not run whole again after its one failure.** `several-company-reads.test.ts` found two reads of this slice that its list did not name, `countUsers` and `readUser`. They stand now beside `listUsers`, as reads no team rule decides: they give people and roles, and a person's open leads only to a reader of every lead of the company. On `fa3eec8ca` that file passed (10) on the same database, and the web part ran after it; db and the rest of domain stand from the run before it, since when only that list, one journey and this file changed.
- `handover`, which failed on the used database, **passes on a clean one** in all three projects: most likely team leads left in company 2 by my own suite had taken the lead; that was not traced.
- Two of the skips are mine: the journey that takes a company to Ready and the one that changes a person's numbers in Password and devices run in desktop-light alone, as every project reads the same company and the same person. Their screens are opened, tested with axe and pictured in dark and on the phone all the same. This slice adds no other skip.

### 24-12-2026, the lead: what a person read is what happens

`fix/fu-read-then-done` has looked at every command a person starts (its run file, section 3). High rows of this area: **a company's bank account overwritten by an older form (tried).** On that branch the commands take `seen` and refuse, with who changed what; the helper comes first (`report: fu-read-then-done helper`). In this slice's fix round the screens send what they showed, keep what was typed, show what changed and ask again. If the round is over before the branch is there, say so in the report and leave it: the last round there does it.

### 24-12-2026, the lead: the review of the general settings

A review that looked where money is decided. **All are mended in one round,** H1 first:

1. **H1, the rule in one sentence: a person types and reads the last day a rate applies.** The pages, the dialogs, the help and the trail's words say "Last day"; what the tax engine keeps (the first day it no longer applies) stays as it is and is worked out at one place, both ways. A test on the day itself, the day before and the day after, through the engine and not through the page's own reckoning, for a rate, a split and a rate of a kit; and no two rates stand as applying on one day.
2. **H2:** by `fix/fu-read-then-done`; the bank account is in this slice's round when its helper is there.
3. **M1** goes to `fix/fu-person-leaves`, which mends the command; here the sentence, and the way in.
4. **M2:** the count under *No access* with *Move all leads*. **M3:** the check character is checked, in the one schema everything uses (vendors and customers too; an import says it at the row).
5. **M4:** each value says what is wrong with it, from the schema; no "some details" where the page knows which.
6. **M5:** in force first; a start more than a year away is asked about. **M6:** the question names what stops, for whom.
7. **M7:** a message without a template can be switched off; the command allows it.
8. **M8:** the one rule of `readUser()` for every read of a person.
9. **L1 to L7** as the reviewer says. The bank account's and GSTIN's rows of seat 7's second review join this round if they come in time.

Then `report: vs-settings fixes` with your scores and the list of pictures; seat 12 looks again.

### 24-12-2026, the lead: the second review, into the same round

4,646 answers and none different; the rest joins the round: **D1 and D3** are H1. **D2:** a rate or a split nobody has used yet (no quote, order, invoice or price that carries it) can be taken back by whoever may set it, with its reason in the trail; one that was used cannot, and the refusal says so; a sooner rate may be set before one that is to come, which then follows it. The command by the recipe of `add-command`, with its denied, wrong-company and happy tests. **D5** is M8, for sign-ins and phones. **D7:** the check character, and a GSTIN another company of the group has is refused by name. **D8:** the trail names what changed of a bank account, never the figures. **D9:** numbers out of use, their reference and the DLT header to `admin.entities.write` alone. **D4 and D6** go to `fix/fu-person-leaves`.

### 24-12-2026, seat 16 (lane 944): the fix round

**Finished, but for H2.** Every other finding marked to fix is mended here or stands with the branch that has its command.

**Open, first**
- **H2 is not mended here: a company's bank account can still be overwritten by an older form.** Two people open the bank details; the second to save puts back what the first had changed, with no word said. The helper is mended first on `fix/fu-read-then-done` and merges by itself; the areas then take it from `main`. Its run file's order list has it: "`feat/vs-settings`: the bank account; then tax, channels, templates, callers' profiles".
- **Migration 0479 stops on a database where two companies have one GSTIN** (`entities_gstin_unique`). Nothing of it is applied then. Whoever runs it: `select id, legal_name, gstin from entities where gstin in (select gstin from entities where gstin is not null group by gstin having count(*) > 1);`, have the Executive hold both against the companies' GST certificates, correct or empty the wrong one in Settings › Companies, with the version already running, and run it again. No hosted database exists.
- **M1, D4, D6:** the command is `fix/fu-person-leaves`'s. Here are only the sentence and the way in.
- **The pictures cut a button away that the page has.** `snap.ts` gives a table with a masked time fixed columns, and the column of the row's button, whose heading is not seen, is left with no width: *Sign out* is missing from `profile`, `person` and `team-member-phones` on the desktop. I looked at `profile` itself without the helper: the button is there. The other two use the same table; I did not look at them so. The helper serves every slice, so it is not changed here; best before those pictures are made.
- **Price lists / Catalogue** stands on Catalogue › Items and not on Kits, the shell's row of tabs. Not this slice's.
- `main` was not taken in.

**What was done.** "Failed first" is the new test run against the code as it was at 8ef955a71, by putting the old files back; H1 and D3 by taking the conversion out, which is what the old code did.

| No. | Done | Test, and how it failed on the old code |
|---|---|---|
| H1, D1, D3 | A person types and reads the last day. The two ways to end a rate meet in `packages/domain/src/tax/last-day.ts` alone; the engine and the tables are unchanged. Pages, dialogs, help and trail say "Last day" | `last-day.test.ts`, `tax.test.ts`, `quotes.test.ts`: the day before, the day, the day after, through the engine, for a code, an item, a split and a kit. Without the conversion 10 unit and 9 Postgres tests fail |
| H2 | Left, above | |
| M1 | Somebody who never signed in is told to be sent to *Forgot your password?* | `roles-form.test.tsx`: the old sentence promised their own password |
| M2 | *No access* says how many open leads stay, with *Move all leads*; Needs you names somebody at work whose leads were left in a company | `roles-form.test.tsx`, `people.test.ts`: neither was said |
| M3, D7 | The check character is checked in `EntityGstinSchema`, which companies, vendors, the vendor import and customers use; a GSTIN another company has is refused by its name, and by a unique index for two at once | `gstin.test.ts`, `update-entity.test.ts`, `import-vendors.test.ts`, `company-gstin.test.ts`: the wrong one was saved |
| M4 | 26 reasons, given by the schemas, each with its sentence | `actions.test.ts`: 13 values of a company and bank, 2 of an invitation, 4 of a rate and split; each answered `validation_failed` |
| M5 | *Applying now*, *Still to come*, then the earlier ones; a first day more than a year away is asked about | `tax-settings-screen.test.tsx`: the old page had no such parts and no question. `tax.test.ts` holds the page's rule to the engine's |
| M6 | A question that names what stops, for which company and number | `channels-dialog.test.tsx`: one press did it |
| M7 | A message is switched off without a template, and on only with one | `message-form.test.tsx`, `whatsapp-quotes.test.ts`: refused |
| M8, D5 | One rule, `assertPersonInRequest()`, for a person, their sign-ins and their phones | `admin-lists.test.ts`, `field-foundation.test.ts`: both reads answered |
| L1 | The boxes are counted after the draw | `tax-settings-screen.test.tsx`: Cancel lost the date with no question |
| L2 | Each wrong payment says so at its own box, the first has the focus, and the older failure goes | `terms-editor.test.ts` holds the form's rules to the schema's. **Not shown failing:** the old form had no such function |
| L3 | "This browser", without a Sign out beside it | `people.test.tsx`: not marked |
| L4 | "Look for them in People", at the email | `admin-users.test.ts`, `actions.test.ts`: no box was named |
| L5 | The band names the companies, with how many in each | `people.test.tsx`: not named |
| L6 | The badges in these rows wrap on a phone (`wrapping-badge.tsx`; the kit's badge is unchanged). Main's People page did the same, and is mended too | Measured at 400 px and twice the text: 496, 412 and 423 before, 400 after. `settings-people.spec.ts` keeps it. A long role in a closed `select` is still cut by the browser |
| L7 | The role on the line of its company's name, still 44 px high | `settings-people.spec.ts`. **Not run on the old code** |
| D2 | `tax.rate.take_back`, `tax.composite.take_back`, with a reason; one a quote, an order or a purchase order carries is refused; a sooner rate goes before one to come | `tax.test.ts`, `quotes.test.ts`, `tax-take-back.test.ts`: denied, one company, happy, a quote made at the same moment. New commands, so nothing old to fail |
| D8 | The trail says whether an account was recorded and which parts changed, no digit of it | `bank-details.test.ts`: trail, event and notices searched for every figure and the last four digits, which the old trail held |
| D9 | Numbers out of use, their reference and DLT header by `admin.entities.write` alone, in the read and in the action | `dial-rules.test.ts`, `actions.test.ts`, each role: a General Manager was answered |

**Migrations:** 0477 to 0480 since `main` was taken in: `planned_to` and its indexes; the two definers that take back and `app.unused_tax_rows()`; a milestone without a template and `entities_gstin_unique`; `app.company_with_gstin()`. 0479 is the one that can stop, above.

**Decided here, for the lead to overrule**
- Tally's own GSTIN schema stays by shape alone: a mistyped one in the accountant's books must not lose a voucher.
- The phone number's sentence comes from the shared schema, so every form that takes one now names it, not this slice's alone.
- `planned_to` keeps the end a person gave when a sooner rate shortens it, so that taking that one back gives it back.
- Opening Prices and tax to take a rate back is for whoever may set it, for every company.

**Test data put right,** made-up GSTINs with a wrong check character: `update-entity`, `customer-edits`, `unmasked-fields`, `actions`, `companies`, `settings-company.spec.ts`, `setup/reconciliation.ts`, the print fixtures. Seeds hold none. Left, since they never pass the schema: contracts `api/fixtures.ts`, `masking/model-text.test.ts`; domain `redact`, `tax`, `golden`, `input-masking`, `export`, `logger`, `sizing-agent`; db `vendors.test.ts`; web `company.test.tsx` and the Tally and print template tests; the connector's.

**For other slices:** referral rules (`crm.commission_rule.set`, `vs-settings-work`) and price lists (`price-master-screen.tsx`, `vs-prices`) show their end date as H1 did, the first day without.

**Plans,** 506 rates, `EXPLAIN (ANALYZE)`: the list of rates 0.54 ms, the unused ones 0.34 ms. The quote, order and purchase order lines were few (35, 22, 4), read whole; with full reads turned off the plan takes the three new indexes, 0.36 ms. Not tried on a large number of lines.

**Found while the pictures were compared, and mended (dd296a59d):** on People, with one company viewed, your own row read "Executive, , , Agro Solar Hub,": your own roles come from every company, and the page handed the list the names of those viewed only. It is this slice's, from before this round. `people-page.test.tsx` failed on the old page; `admin.spec.ts` reads the row too.

**The journeys**

| Run | Code and database | Result |
|---|---|---|
| 1 | app of 6ff14413e; 54332 new and empty; 29 files, 3 projects, pictures compared | 546 passed, 130 failed, 1 passed on its second try, 9 did not run, 74 skipped |
| 2 | the same app, tests of ded0eae6b; the same database, used, seeded again; the 20 files that failed but `uat`, pictures not compared | 306 passed, none failed, 40 skipped |
| 3 | app and tests of dd296a59d; used; admin, teams and the three of settings, pictures not compared | 169 passed (three of them my own looks), none failed, 6 skipped |
| 4 | the same; used; `uat`, which I had left out of run 2 | 34 passed |

"No lender" and "score rules" passed in run 1: in the rehearsal they had met rows of earlier runs.

The 130 by cause:

| | Failures | |
|---|---|---|
| A picture only | 119 | 45 pictures, below. One of them, `team-members`, showed the fault above |
| The journey had to follow this round | 10 | A wrong UPI ID says "Check the UPI ID. It is written like name@bank, with no spaces." (3) and a wrong mobile number "Please check the phone number. Enter the 10-digit mobile number." (6), where both said "Some details are missing or incorrect…" (M4). Taking a number out of use asks first (M6) (1) |
| The journey's own | 1 | Teams, dark: the message of the leads moved lay over the menu's *Archive* while the pointer rested on it. The journey now moves the pointer off and waits |

- The 9 that did not run stand behind a failed one in their file: three journeys (`lead-sources` :151, `reconciliation` :132 and :164) in three projects. All passed in run 2.
- The one that passed on its second try is `channels.spec.ts:137`: *Line of business* had not filled in for the company chosen. It passed at once in run 2; the cause was not looked for.

**The 45 pictures** (119 with their projects), each stored one beside mine. In light I opened every one but `print-proforma`, `print-handover-kit`, `print-proof` and `print-label-package`, which I measured; dark and phone I measured, and opened sixteen.

| What changed it | Pictures |
|---|---|
| This round (8; 14) | `tax-rates`, `tax-rates-one-company` (Applying now, Last day); `team-members` (the own row); `print-quote`, `print-proforma`, `print-handover-kit`, `print-discom-pack`, `print-proof`, by one character: the made-up GSTIN has its right check character |
| Earlier in this slice (10; 30) | `companies`, `team-member-phones`, `teams`, `roles`, `whatsapp-templates`, `finance-payment-terms`, `lenders-add`, `profile`, `branding-dialog`, `proof-dialog` |
| The shell and kit the branch stands on: logo, bar, menu, page heads, the space of a page (22; 66) | `not-found-tele-caller`, `activity-log`, `design`, `catalogue-items`, `catalogue-kits`, `catalogue-read-only`, `catalogue-item-stock`, `imports-new-items`, `imports-upload`, `imports-identity-left-out`, `imports-list`, `imports-row-counts`, `collections-ageing`, `customer-sizing`, `customers-list`, `finance-order-payments-accounts`, `finance-order-payments-converter`, `lead-sources`, `procurement-vendors`, `procurement-compare`, `procurement-vendor-sheet-no-rates`, `reconciliation-waiting-receipt` |
| Only how this VM draws letters, words and layout the same (5; 9) | `print-quote-real`, `print-label-serial`, `print-label-package`; `collections-order-reminders` and `order-loan-paid-out`, whose card is also 1 px narrower by the shell |

**To make again:** the 18 of the first two rows are this slice's; the 22 are the shell's, if its prep has not made them. **To make new,** none is stored: `settings-company` (company, company-form-error, lenders), `settings-people` (people-needs-you, person, person-roles, person-fine, invite-error), `settings-safety` (whatsapp-message-error); and of the shell, `shell` (menu-executive, menu-tele-caller, person-menu, phone-bar, settings). None was made or committed here.

**Checks,** on the code of dd296a59d unless said

| Check | Result |
|---|---|
| The whole security suite, one clean run on 54340 (new and empty), 24-12-2026 18:55 to 19:27, on 2484349ce | db 3,917 in 123 files, domain 3,495 in 209, web 885 in 80 with 3 skipped (they need the real OCR, which only its own switch turns on); `dbverify` passed; INTEGRATION PARTIAL (`security dbverify`), rc=0 |
| Unit, whole | domain 4,448 and web 3,210 (1 skipped) on dd296a59d; contracts 385, db 240, ui 253 on 6ff14413e, untouched since |
| Typecheck 12 of 12, whole lint, `format:check`, copy-lint; `db:generate`, `db:docs`, `machines:docs` | passed, nothing stale, on 2484349ce |
| Build, `js-budget` | passed, 142 pages inside their limits |
| `check-doc-links.py` | one bad link, in `fu-label-files.md`, not of this slice |

**The suite failed once before, by a fault of mine.** That run (18:01 to 18:25, on dd296a59d) gave db 3,917 passed, domain 17 failed and 191 skipped in 11 files, web not started.
- 10 of the 11 files had one cause: `tax-take-back.test.ts`, new in this round, put up the shared entity-matrix fixture and never took it down. Its rows then stood in every later file: its bin took other suites' stock and could not be deleted (`returns`, and the four files that put the fixture up themselves); its call result, checklist and dispatches were read as the company's own (`crm-pipelines`, `projects`, `inventory-home`).
- "Paid below nothing" is the same, and was not assumed: in company 3 the fixture links a receipt of ₹1.00 to its milestone `…b03a2`, whose paid amount is 0. `reconciliation` and `incentives` match company 3's receipts, take that link up as altered and undo it: 0 less 1. "00:30 IST" is only the name of the two incentives cases.
- Shown on 54332: after the old file, the same 13 tests of `crm-pipelines`, `returns` and `inventory-home` fail. Mended in 2484349ce; no assertion was changed. The clean run is the proof of the mend.
- The 11th, `search-phone-plan` ("tele_caller_cc 4821"), is older than the slice: its caller has no lead, so the planner may rightly look up no phone. It passed in the clean run and may fail again by chance. a0ef0caee on `fix/fu-small-ones` mends it; it is not on `main` yet.

**54332 needs making again** before another use: the proof left the fixture stuck in it.

**Not run or not shown:** L2, L7 and D2 on the old code (table above); the journey's new line on the own row was not run on the old page (its unit test was); the journeys outside the 29 files; Lighthouse, `pnpm audit` and the secret scan, which are the prep's or CI's.

**My scores,** on the ten points, from the pages and pictures I looked at in this round; the lenders' page I saw only by its dialog

| Screen | Review | Now | What keeps it from 10 |
|---|---|---|---|
| Companies | 9 | 9 | not changed |
| A company, its form and dialogs | 7.5 | 8.5 | H2 |
| Prices and tax | 6 | 9 | each part is one long list, with no search |
| Message templates, a message | 8 | 9 | the band does not name the messages |
| Payment terms, their form | 7.5 | 8.5 | H2 |
| Lenders | 8.5 | 8.5 | H2 |
| People, the invitation | 8.5 | 9 | the filters run off a phone's edge and slide |
| A person, their roles | 7.5 | 8.5 | M1's command; H2; a long role is cut in its closed box |
| Roles, one role | 9 | 9 | long on a phone |
| Teams | 8.5 | 9 | H2 |
| Password and devices | 9 | 9 | not changed but for "This browser" |

**Skill loaded:** `add-command`.

### 25-12-2026, the lead: made ready while it is checked

Seat 4 looks at the fixes; beside it this branch is made ready for `main`, so that nothing waits afterwards: `origin/main` (with #489 to #491) by a merge commit, each conflict read on both sides; migrations after `main`'s last with their journal times, `pnpm db:generate` finding nothing and `pnpm db:docs`; every function and check they redefine compared with `main`'s latest text (slice-integration §10); the phone's rows where cards still stand; the page budgets; typecheck, lint, unit tests, build. What the check finds comes on top, by the same lane, medium and more before the merge. The suites and journeys run on GitHub: no database is waited for. The report lists the pictures that are new or changed. `report: vs-settings ready`, once the check stands and its points are in.

### 25-12-2026, seat 16 (lane 1051): made ready for `main`

**All of the list is done.** Seat 7's check came after it, and its points are in the entry of lane 1082 below, with the figures that stand now.

**Open, first**
- **Two people on one form, the rest:** a number of a company, a template, a rate and a split, a caller's profile, payment terms, a lender, a team's name, a person's roles. The lead gave these to one last round on `fix/fu-read-then-done` ("the rest is one last round here once the areas are on `main`", in its run file), so they are left. Until then the second person still saves over the first there without a word.
- **`org.entity.update` may clash at the join.** That branch's run file speaks of the command mended on a session's branch of its own, which `main` does not have. Keep this slice's: it has the form with it.
- **A bank account that no longer opens cannot be replaced by the command any more.** Nobody could do it on the screen before either, since the form reads the account first. It takes a lost key; the way out is a migration that empties `bank_json`, then the form.
- **`/admin/teams` stands at 209.0 of 210 kB.** Within its limit, with little left.
- **On a used database `update-entity.test.ts` fails after the journeys:** both give a company the GSTIN `08ABCDE1234F1Z0`, and one GSTIN belongs to one company now. On GitHub each has a database of its own; here I emptied RCREF's and all 11 passed.
- `check-doc-links.py` names one dead link, in `fu-label-files.md`. It stands on `main` alike.

#### 1. `main` taken in
`23547e136` (#489 to #491), by the merge commit `eaf6d7b4d`: 24 conflicts, no picture among them. Migrations 0459 to 0462 are **0477 to 0480**, after `main`'s 0476; `pnpm db:generate` finds nothing; `db:docs` and `machines:docs` leave nothing changed.

#### 2. What is on both sides
| What | `main`'s version | The result |
|---|---|---|
| Functions of the migrations (`app.take_back_tax_rate`, `app.take_back_composite_rule`, `app.unused_tax_rows`, `app.company_with_gstin`) | has none of these names | new ones only; no function of `main` is redefined, `app.platform_only_permissions()` among them |
| Checks and indexes (`tax_rates_planned_check`, `composite_supply_rules_planned_check`, `whatsapp_milestones_active_check`, `entities_gstin_unique`, five indexes on tax lines) | has none of these names | new ones only |
| `whatsapp_milestones_milestone_check` | 0472 adds `visit_cancelled` | not touched here; `main`'s stands |
| `whatsapp_milestones.template_id` | not null | null allowed for a message switched off, as this slice has it |
| `grants.test.ts` | adds `app.team_actuals(…)` | both it and `app.unused_tax_rows()` |
| `shared-writes.ts`, `right-deciders.test.ts`, `shared-write-commands.ts`, `several-company-reads.ts`, `command-inputs.ts`, `reader-parity.test.ts`, `refusal-coverage.test.ts`, the registry | new entries | every one of `main`'s is there; `listUsers` in `reader-parity` has the arguments of this slice |
| Message catalogue | compared key by key with the base and both sides | every key `main` added or changed has its text, but `whatsappTemplates.helper.visit_cancelled`: the group is gone here, so its words went into "When it goes out" and "What it carries" |
| Customer messages | a ninth, *Site visit cancelled* | has its row, its page and its sentences; two unit tests count nine |
| Open leads (`countOpenLeads`, `TeamRowDto.leadsLeft`, `TeamPeopleDto.leadsLeft`) | null for whoever does not see every lead, never a smaller number | carried into the new pages: Teams says so under the table, the form of roles says it at the team and at *No access* (a new sentence and its test) |
| What is said once leads have moved | never "none" to whoever sees a part | **no conflict showed this:** the function stood in a new file here, with the old rule. The typecheck found it; `main`'s rule and its test are there |
| `use-command.ts`, `result.ts` | add `conflicts`, `asRead` | beside this slice's `name` |
| `audit.ts` | `bankAccount` | taken out on purpose in the fix round: the trail names the parts only |
| Help and exit-gate actions | name *WhatsApp templates* | the page's name now, *Message templates* |

#### 3. The bank account (H2), by the recipe of `AGENTS.md` §5
- **What a person meets.** Two people have the form open, one saves another account, the other corrects the branch: nothing is saved, and the form says that it changed, when and by whom, and which parts (*Account number*, *IFSC*), with no value. *Open this page again* reads the account anew: a box nobody changed takes the newer value, a typed one keeps its own with "Saved now: …" under it, and the first that changed has the focus.
- **How.** The form sends back a mark of each of the four parts (`seen`, `bankFacts()`, `markOf()`); the command reads the account again under the company's lock and calls `assertAsRead()`. The key service is not asked a second time under the lock unless the account changed. `seen` is required with an account and refused without one.
- **Who changed it** comes from the trail, not from the company's row: that one names whoever last changed anything, an address too. Who may not read the trail is told no name.
- **Tests, written first:** 6 on Postgres in `bank-details.test.ts` (the older form refused, with a search of the answer and the trail for every value and the last six digits; an address changed since does not take the blame; an account saved again unchanged passes; a first account over somebody's first, and one taken away; a change still open, on two connections; a form of an older version). 6 in `bank-dialog.test.tsx`. One journey with two windows, axe and the focus. Three faults put in one at a time (compared with what was read before the lock, another name, nothing compared) were each caught.
- The form's own words were wrong since the fix round: "The Activity log keeps only the last four digits". It keeps none, and says so now.
- **`EXPLAIN (ANALYZE)`** of the query for the name: each month's part by `audit_logs_aggregate_created_idx`, a sequential scan of the one month with 115 rows in it; 0.25 ms.

#### 4. The phone
Every list of this slice is a `PlainTable`, so the rows of `vs-kit-rows` came by themselves. Looked at in ten pages at 400 px, then chosen: Companies, Lenders and Message templates have the state at the right; what a role is for and what a person needs stand on a line of their own, without the column's name; Companies leaves out the brand name and the GST state code, which its page has.

#### 5. Pictures: none made
To make again: `tax-rates`, `tax-rates-one-company`, `team-members`, `print-quote`, `print-proforma`, `print-handover-kit`, `print-discom-pack`, `print-proof`, `companies`, `team-member-phones`, `teams`, `roles`, `whatsapp-templates` (one message more), `finance-payment-terms`, `lenders-add`, `profile`, `branding-dialog`, `proof-dialog`, and the shell's five. New: `company`, `company-form-error`, `lenders`, `people-needs-you`, `person`, `person-roles`, `person-fine`, `invite-error`, `whatsapp-message-error`. The kit measures the button's column in a picture now, so *Sign out* should no longer be cut away; I have not seen one.

#### Checks, each through the lock
- `pnpm typecheck` 12 of 12; whole `pnpm lint`; `format:check`; `copy-lint`; `pnpm build`; `js-budget`, 142 pages within their limits. **No limit raised**; the three new pages have a first one each, from the fix round.
- **Unit:** domain 4,562, web 3,709 (1 skipped) and one that still counted eight messages, mended and run again with its folder, contracts 395, db 249, ui 275, field 702, tally connector 151 (1 skipped), tokens 218, voice agent 72, voice 51, copy-lint 20. In the one run of all of them at once `unique-numbers.test.ts` went over its limit of 5 seconds; alone it passed three times, then with the whole of db.
- **Security files that the merge or H2 touches:** db 20 files, 1,329; domain 32 files, 598 (one after the GSTIN above was emptied); web 11 files, 214.
- **Journeys, pictures ignored, on 54332:** 15 files of the settings, 263 passed, 12 skipped.
- **Not run:** the whole security suite and the other journeys, which GitHub runs.

**Skill loaded:** `add-command`.

### 25-12-2026, the lead: the last points before the merge

Seat 7's check: nothing critical, high or medium of this slice's own is open. Now, in one go: **N1, N2, N3, N4 and N5** as the check proposes (N4 for the customer's and the supplier's form, with a test that an older mistyped GSTIN does not stop a change of the name, and that a changed one is still checked); of **N6** the date in one piece and a button in the band "9 people need a team" that leads to them; **N7** the same question as for a start far away. The rest of H2 and M1 stay with their own slices.

Then lint, types, the unit tests, the suites and the journeys of the area, and `report: vs-settings ready`. No further review: the lead reads the difference and GitHub runs every check.

### 25-12-2026, seat 16 (lane 1082): the last points, ready for `main`

**N1 to N7 are in, as the lead's list has them.** Each has a test that failed first. `main` moved at 02:18 UTC to `7044118d4` (#493, the new Home) and is taken in by a merge commit: one conflict, in `en.json`, where the new Home drops its old words; compared key by key, every change of both sides is there. It has no migration and no line of `js-budget.json`; ours stay 0477 to 0480.

**For the lead, first**
- **What stays open is with other slices:** the rest of H2 and of M1 (`fix/fu-read-then-done`, `fix/fu-person-leaves`), as you ruled. The other open points stand in the entry of lane 1051.
- **Of N6 two things are left as they were,** not on your list: the uneven rows of Teams on a phone, and the empty *Solar split* beside the empty *Lenders*.
- **N2 lies in a part that every page uses** (`components/shell/page.tsx`, `globals.css`). At the usual size of text every bar measured before and after is the same to the pixel, so no picture changes for it.
- **Two shared parts have a new, optional piece:** `Question` has `focusAfter`, for a focus that goes elsewhere than to what opened it; a refused save names the other wrong fields too (`others` in `ActionResult`), which only the two forms of a company read today. Nothing changes for whoever does not use them.
- **`procurement.vendor.update` reads a GSTIN that is left out as "keep it",** with its state and PAN; before, it emptied it. The form is the only caller that leaves it out; the import and its undo always send it.
- **`/admin/teams` stands at 209.1 of 210 kB** with the band's button in it. No limit was raised.

| No | What a person meets now | Where | Its test |
|---|---|---|---|
| N1 | Once a rate or a split is taken back, the focus is on *Add a rate* or *Add a split*; *Keep the rate* leaves it on the row's own button | `take-back-question.tsx`, `question-dialog.tsx` | `tax-settings-screen.test.tsx`; the journey in `catalogue.spec.ts` |
| N2 | Where large text leaves the bar of a phone no room, its buttons go one under another, and the page still ends above them | `page.tsx`, `globals.css` | `settings-people.spec.ts`: a company, its form and People at 400 and 320 px with twice the text, no word cut and nothing under the bar; it failed first on *Edit details*, 24 px too wide. `page.test.tsx` |
| N3 | Every wrong box of a company's details and of its bank account is marked at the first try, each with its own sentence; the focus goes to the first | `result.ts`, `every-field-failure.tsx`, the two forms | `company-details-form.test.tsx`, `bank-dialog.test.tsx`, `result.test.ts` |
| N4 | A customer or a supplier with an older mistyped GSTIN can be renamed; one that is typed anew is checked | `customer-dialogs.tsx`, `vendor-form.tsx`, the vendor's command | Both forms (`customer-dialogs.test.tsx`, `vendor-form.test.tsx`) and both commands on Postgres (`customer-edits.test.ts`, `procurement.test.ts`): the name alone is saved and the GSTIN stays; a mistyped one that is sent is refused at its box; one taken away takes its state and PAN along |
| N5 | *Change the date* leads to *Applies from* | `use-start-question.tsx` | `tax-settings-screen.test.tsx`; the journey |
| N6 | A date stays in one piece in both questions; the band "9 people need a team" has *See them in People*, which opens that company's people who need somebody | `take-back-question.tsx`, `teams-screen.tsx` | `tax-settings-screen.test.tsx`, `teams.test.tsx`, the journey in `teams.spec.ts` |
| N7 | A first day that has passed is asked about like one far away: "That day is in the past. Quotes already made do not change. Check the date." Today is not | `use-start-question.tsx` | `tax-settings-screen.test.tsx`; the journey |

**The pages with a bar, looked at for N2:** the 8 an Executive opens without a record's number (People, Teams, Leads and Prices and tax among them), a company, its form, an invitation and the form of `/design`, on a phone 400 and 320 px wide, at the usual size of text and at twice it: no word is cut and no button reaches past the edge. A company's bar has three lines at twice the text up to 393 px, 355 px high at the most; in a window under 480 px high it moves with the page, as before.

**Pictures, beside the list of lane 1051:** `teams`, for the band's button, which stands on that list already. None new.

**Documents:** `docs/08-design-system.md` §5 has the bar's rule; the help page of Prices and tax has the question.

#### Checks, each through the lock
- `pnpm typecheck` of contracts, domain, ui and web; whole `pnpm lint`; `format:check`; `copy-lint`; `pnpm build`; `js-budget`, 142 pages within their limits.
- **Unit:** web 3,725 (1 skipped), ui 275, contracts 395, domain 4,562.
- **On Postgres:** the whole of web, 84 files, 1,007 passed (3 skipped); 7 files of domain, 147 passed (customers, suppliers, their import, a company).
- **Journeys, pictures ignored, on 54332:** 22 files on three projects, 720 passed, 46 skipped, 1 failed: `channels.spec.ts` counted "Not checked yet" over the whole region, and a suite (`visit-cancelled.test.ts`) had left RCREF a WhatsApp number in this shared database. It reads its own number's row now, and passed when run again.
- **One suite's input was mended:** `actions.test.ts` sent a bank account without what its form showed (`seen`), which now comes back as a second wrong field. It sends it, as the form does, and has a case with two wrong boxes.
- **Not run:** the db suite, the rest of the domain's and the other journeys, which GitHub runs. No picture was made.

**With `main` at `7044118d4` in,** run again and passed: typecheck 12 of 12, whole lint, `format:check`, `copy-lint`, build, `js-budget` (142 pages, `/admin/teams` 209.1 of 210 kB); unit web 3,810 (1 skipped), domain 4,568, contracts 395; on Postgres the new Home's reads, `reader-parity` and `several-company-reads` (113) and web's `home-day` and `actions` (75). **Not run with it: any journey,** so that GitHub's run is the first of the journeys with the new Home; the journeys above ran before the merge.

### 25-12-2026, the lead: the join with "a person who leaves"

The pages, their pictures (GitHub's run 51709042093) and three journeys are in (`598aec8ab`). `fix/fu-person-leaves` goes to `main` before this branch, inside `feat/vs-areas` (`origin/feat/vs-areas`, which holds `main`, the erasure and it). It built onto the old Team members what these pages drew anew, so this is a piece of building, not a merge. Take `origin/feat/vs-areas` in; `tools/integration/renumber-migrations.mjs` moves this slice's four migrations behind its last. Then, on the new pages:

- **Needs you** names whoever left and can still sign in (*Suspend*, *Change roles*, *Look at all companies*), and whose sign-in the night closed (*Put back* leads to the staff record, *Open their sign-in*), above the teams and roles that are missing; the tab's number counts them. The same facts come from `listLeftSignIns()` and `listNightClosed()`; no second read.
- **A person's page** says *Left* only while no staff list has them (`shownStatus()`), what still stands in their name (`StandingSection`), and offers *Suspend* with what the page showed (`seen`), *Reactivate* for somebody who left with its words, *Change roles* for somebody whose sign-in is closed, and *Invite again*. `letIn` of this slice and `reactivate`, `inviteAgain` of the other: one word for one act, on both sides.
- **The list** has the state *Left* in its tabs or filter, and is read again after an act above it.
- `personHref()` leads to `/admin/users/<id>`: `person-leaves.spec.ts` expects the old address and follows.
- `listUsers()` answers `left` and `needs`; `right-deciders.test.ts` keeps all four functions; every word of both in `en.json` that has no place any more goes.
- `person-leaves.spec.ts` and `settings-people.spec.ts` run in three projects; the picture `home-left-sign-in` stays as it is.

Then lint, types, the unit tests, the suites of both areas, the build and `js-budget`, and `report: vs-settings joined`. Another seat reviews the join.

### 25-12-2026, seat 16 (lane 1103): the join with "a person who leaves"

Built in the cloud VM, on 54332. Another seat reviews it.

#### First: what failed or was not run
- **Four cases of the whole domain suite failed, on the database the journeys had used; I mended none of them.** The other 4,198 passed.
  - `update-entity.test.ts`, "records the GSTIN and address": the journey `settings-company` had given RCREF the same GSTIN. Known since lane 1082; with RCREF's emptied all 13 of the file passed.
  - `inbox-rights.test.ts`, "gives nothing of a chat of another company": the test looks for its draft in the first 100 of Shakti Supreme's Inbox, and the journeys' seed left 131 open there.
  - `order-views.test.ts` and `quote-views.test.ts`, "are searched by the customer's name or the number": they count every customer called Gopal and Bhanwar, and the journeys make customers of those names.
  - No file of these three is touched by this slice. The cause of the last two is read from the cases and the journeys' names, not proved on a fresh database: GitHub gives the suite one of its own.
- **After the suites, one journey failed on the last build:** "the pictures of People", in `settings-people.spec.ts`, and on the phone "a role stands on the line of its company's name". They look for people of the seed on the first page of the list, and the suites had made some hundreds more in that company. Both passed on the fresh database. Since then only a property's name and one sentence changed; on that build I ran the two files on a desktop alone, and everything else in them passed.
- **Not run:** the journeys outside the settings, HR, the shell, the notices and the field phones; the secret scan (it needs `docker`).
- **Pictures: none made.** The list is below.

#### Where each thing of `fix/fu-person-leaves` stands now
| On the old Team members | Now |
|---|---|
| "Left, and can still sign in" above the list (`LeftSignIns`) | People › *Needs you*, above the list, the same component. *Suspend* asks there, *Change roles* opens the form of roles (`?change=roles`), and from one company it says to choose All companies |
| "Sign-ins closed because they left" (`ClosedLastNight`) | the same place, under it. *Put back* leads to the staff record, and only whoever keeps the staff list has it; *Reactivate* for somebody back on the list |
| One person's row with the two lists narrowed to them (`?person=`) | the person's page. The band at the top says when they left and offers *Suspend* or *Change roles*. The old address leads to the page |
| "Still in the name of" (`StandingSection`) under one person | the same section on the person's page, by the same rule (`handsOver()`). *Move all leads* is a button there, since the page would lead to itself; where the band already offers the leads, they are not said twice |
| *Left* and *Suspended* in the list (`shownStatus()`) | the list and the person's page. The list has a tab *Left*; somebody a staff list has back stands under *Suspended* |
| *Reactivate* in the row's menu, with a sentence for somebody who left | the person's page, More › *Reactivate*, with that sentence |
| *Send invitation again* in the row's menu | the person's page: in the band "has not signed in yet", and under More |
| *Change roles* for a closed sign-in | the person's page, its first button |
| *Suspend* in the row's menu | the person's page, More › *Suspend*; the same question, which sends `seen` only where the page named the person as gone |
| The rows read again after an act above them | the list starts again from its first page, so that no row added by *Load more* says what is no longer so |
| Home's part, HR's pages, the notice, the push, the night's run, every command and database function | as that branch has them. The notice leads to the person's page, the push to People |
| The journey `person-leaves.spec.ts` | the same steps on the new pages, and new ones: the person's page while they can still sign in, *Needs you* with its number, the tabs *Left* and *Suspended* |
| `leaving.test.tsx`, `leaving.test.ts`, `notices.test.ts`, `user-roles.test.ts`, `admin-lists.test.ts` | kept, with the new addresses and words. `handsOver()` takes the one person's facts in place of a list |

**One word for one act:** *Reactivate*, *Suspend*, *Send invitation again*. "Let them work again" of this slice is gone. *Let them try again* stays: it lifts the lock after wrong passwords, which is another act.

**Words of that branch that changed or went,** each looked for by its key:
- `users.suspendDialog` and `users.reactivateDialog` are gone: `leaving.suspend` and `leaving.reactivate` say the same, once. The sentences for somebody who left, and for somebody with no password, went there with them.
- The three questions end in a question mark, as every question on these pages does: "Suspend …?", "Reactivate …?", "Send … the invitation again?". The button that keeps things as they are is *Cancel* in the first two.
- "Team members" reads "People" in the push, the two sentences about reactivating, the help page, `phase5.md` §6.4, `05-database.md`, `incidents.md` and `CLAUDE.md`.
- "Ask an Executive to open their sign-in" is "Ask an Executive to reactivate their sign-in".

#### One read
`countUsers()` answers the people *Needs you* names, from `listLeftSignIns()` and `listNightClosed()`, so the number on the tab and the names under it are one read. A person who is in several of the lists counts once. `readUser()` answers one person's part of it.

#### What is on both sides
| What | The result |
|---|---|
| Migrations | this slice's four are the last, 0488 to 0491, with later journal times; `pnpm db:generate` finds nothing. No function, policy, grant or check is redefined by both sides |
| `right-deciders.test.ts` | all four functions: `take_back_composite_rule`, `take_back_tax_rate`, `person_has_left`, `user_has_password` |
| Message catalogue | compared key by key with the base and both sides: no key was changed on both. Of that branch's keys only those named above differ |
| Every other file both sides changed (69) | compared line by line with what each side had added; every line not found was looked at, and is one of the moves above or a comment |
| Setting a tax rate or split | that branch's `seen` and this slice's last day together: compared with the period in force on the first day, under the same lock, before an overlap is refused |
| A supplier's GSTIN | left out it stays, and `seen` is compared |
| `as-read-list.test.ts` | `tax.rate.take_back` and `tax.composite.take_back` are new under what waits |
| `home-accounts.png`, three projects | both sides had drawn it: I took theirs, so it has to be drawn again |

#### What I decided
- **Somebody gone for good is asked for less.** No team, no "not signed in yet" and no refused sign-in is said of them: *Suspend* is the one thing to do. Their open leads are still said. Somebody another company has at work, or only taken off a record, is asked for all of it.
- **A filter narrows the named people too.** Without one all are named, somebody without a role in the companies viewed as well.
- **The names stand on *Needs you* alone**, not above the other tabs.

#### Access
The commands decide as before; none is changed. New cases on Postgres: HR, a General Manager, Accounts, a team lead, an agent and the workers are refused the list, the counts and the person's page. An Executive of another company gets no name, no number and "not found". In the browser code: from one of a person's two companies neither *Suspend*, *Change roles*, *Reactivate* nor *Send invitation again* is offered.

#### Pictures for the lead
- **To draw again, in three projects:** `team-members` and `people-needs-you` (the tab *Left*), `put-back` (one word), `home-accounts`.
- **As they are:** `home-left-sign-in`, `mark-as-left`, `person`, `person-fine`, `person-roles`, `invite-error`. I held `person` and `person-roles` against the lead's on a desktop: the same but for this VM's letters and the sign-ins of my own runs. The other four I did not compare.

#### Open, for the lead
- **On a phone a role stands about 4 pixels lower than its company's name** on a person's page (2 on a desktop), in the pictures already drawn as well. The test of L7 does not see it: it measures the name's box, which is stretched to the height of the link. The mend is one word in the kit's `Facts`, and moves every page with a link in such a list, so I left it.
- **Beyond 100 people who left and can still sign in** the list says "The first 100 people", as that branch has it; the number on the tab and a person's own band then know only those.
- **Inviting somebody who is invited already** sends a new link and says "Invitation sent"; that the command answers `alreadyInvited` is said nowhere yet, on either side.
- The commands of this slice that wait for `seen` still wait, *Suspend* beside whoever left excepted.
- `useDialogPart()` of that branch and `onDemand()` of this one do the same work; I kept both.

#### Checks, each through the lock
- **Journeys, pictures ignored, on 54332 while it was fresh:** `person-leaves` and `settings-people` in three projects, 80 passed, 6 skipped (only for a phone). The rest of the settings, `admin`, `shell`, `hr`, `notifications` and `field-phones` on a desktop and a phone, 251 passed, 21 skipped.
- **Suites on Postgres, whole:** db 129 files, 4,044 passed; domain 227 files, 4,198 passed and the 4 above failed; web 86 files, 1,039 passed, 3 skipped.
- **Unit:** contracts 397, domain 4,645, db 250, ui 275, copy-lint 20, field 702. Web 4,092 passed, 1 skipped and one failed: `page-actions.test.ts` took a property of `StandingSection` called `actions` for the header's. It is called `buttons` now, and the files of `screens`, `shell`, `users` and `leaving` pass (903).
- `pnpm typecheck` of contracts, db, domain, web and field; whole `pnpm lint`; `copy-lint`; `format:check` named one test file, mended; `db:generate` finds nothing; `db:docs` and `machines:docs` change nothing; `check-doc-links.py` names the one dead link of `fu-label-files.md`, which `main` has too.
- **`pnpm build` and `js-budget`:** 162 pages within their limits, none raised. `/admin/users` 190.7 of 215 kB, `/admin/users/[id]` 213.3 of 220, `/admin/teams` 209.2 of 210, `/home` 183.9 of 185.
- **The time of the reads,** with 600 more people, 60 of whom left (`settings-people-explain.ts`, which makes staff records now), 2,706 people in all, as `app_reader`, the middle of 20 runs: the counts with the named people 106 ms, *Needs you* 103 ms, *Left* 29 ms, the other tabs 24 ms, one person 16 ms. From one company 48, 54, 20, 22 and 15 ms. `EXPLAIN (ANALYZE)`: a page of everyone 11 ms, everyone of the companies 2 ms, the open leads of 326 people with a closed sign-in 5 ms, the refusals by the lock 40 ms. The group has far fewer people than this.

**Skills loaded:** none new for this lane; it adds no command and no table.

## Review

### 24-12-2026, seat 12 (lane 908): review, on `b6de8c52b`

**Verdict: not yet. One high finding of its own (H1, two lines and a sentence); then it can merge, with H2 left to `fix/fu-read-then-done`.** Access is sound, and nearly every sentence I tried was true.

How: the production build of this commit on a fresh database, 26 people made by the app's own auth and commands, driven in Chromium and at the actions straight. *Tried* means I ran it; *read* means by the code alone. "Main" says `main` has it too.

#### Findings
| | Where | What happens, to whom | How | Smallest fix |
|---|---|---|---|---|
| **H1 high** | `screens/tax.ts:18`, `tax.test.ts:8`, `taxSettings.columns.to` and both dialogs' `to` | **The last day a GST rate says it applies is taxed at another rate.** *Until* is the first day the rate no longer applies (`packages/domain/src/tax/resolve-rate.ts:18`). Accounts enters 5 % "Applies until 31-03-2027": on 31-03-2027 the rate is 18 %. New here: `byForce()` and its test call that day the rate's own, so on the day a rate changes, two rates stand as applying (HSN 8541, 18 % and 5 %, both on 24-12-2026). The dialog's words are main's | tried | Ended is `effectiveTo <= today`, the test with it. Show the day before as the last day, or say "Ends on (the first day it no longer applies)" in both dialogs and the column |
| **H2 high, known** | `users/roles-form.tsx`, `finance/terms-editor.tsx`, `companies/channels-dialog.tsx`, `company-details-form.tsx`, `loans/lender-dialog.tsx`, `teams/team-dialogs.tsx` | **The others of the bank account's kind.** The second person saves an older form, both read "saved", the first one's change is gone: a role given in a third company, the payment terms, a number's reference, one same box of a company, a lender's name, a team's name. `fu-read-then-done` has roles, terms, numbers and the company among what is to be mended, and **calls `crm.lender.update` and `admin.team.rename` safe, since the input names everything it changes**: true of what is stored, but the first person is still overwritten unawares. Low for those two. Main | tried, all six | As the lead has it: the commands take what was seen |
| M1 | `domain/commands/admin/user-status.ts:98`, `users.reactivateDialog` | An invited person who is suspended and let back "can sign in again with their own password", and never had one. They stand as Working, no longer as invited, are offered as someone to give leads to, and a new invitation is refused (email taken). Their way in may be *Forgot your password?* (not tried); no page says so. The command is main's, the page is new | tried | Back to `invited` when they never signed in, or a sentence of its own for them |
| M2 | `users/roles-field.tsx:88`, `queries/admin/person-needs.ts:50` | *No access* in a company leaves the person's open leads there, and the form says nothing (3 leads). Their page then says "with 5 open leads", not where; Needs you does not name them. Teams does say "3 open leads left behind". The form is main's | tried | A line under *No access* with the count the form already has, and Move all leads |
| M3 | `contracts/commands/org/update-entity.ts:19` | A GSTIN with a wrong check character is saved (`08AAPFU0939F1Z1`, right with `V`), no longer counts as missing, and prints on every paper. Main | tried | Check the character in `EntityGstinSchema` |
| M4 | the forms of a company, bank, invitation, rate, terms | Nearly every wrong value gets one sentence, "Some details are missing or incorrect. Please check and try again.", at its box and with the text kept, but never what is wrong: 12 of a PIN, letters in an account number, an IFSC, an email, an end before its start. Main | tried, 25 values | A reason a field in the schemas, as the phone number and the GSTIN's state have |
| M5 | `tax-settings-screen.tsx:233` | Future rates stand above the one in force, with nothing that says which applies now; the brief wants the one in force first. A start in the year 2926 is taken without a word | tried | In force first, then "From …"; ask about a start more than a year away |
| M6 | `companies/channels-dialog.tsx:112` | *Take out of use* stops a company's WhatsApp or calls on one press, with no question; the report's checklist says nothing serious does. *Bring back* undoes it. Main | tried | The kit's `Question`, naming what stops |
| M7 | `whatsapp-templates/message-form.tsx:62` | A message with no template cannot be switched off, so it is counted in red for good; a new company starts at 8. The drawing says "Choose a template, or switch this message off". The report does not name this difference | tried | Take *off* with no template, or say it cannot be; a change of the command |
| M8 | `queries/admin/list-users.ts:280` | An Executive of one company who asks the action straight reads the sign-ins (network address, browser, hours) of a person who works only in another; an unknown id answers nothing, and the page itself is not found. Main | tried | The rule of `readUser()` in `listUserSessions()` |
| L1 | `companies/form-changes.ts:39` | A date typed alone in Add a rate or Add a split is lost by Cancel with no question: the hidden box is counted before it changes | tried | Count after the draw |
| L2 | `finance/terms-editor.tsx:284` | A wrong payment is told at the foot, not at its box, and one try can leave two sentences there | tried | Name the box; clear the older failure |
| L3 | `users/person-sessions.tsx` | On your own page this browser is not marked, and its Sign out ends the sign-in you are using | tried | "This browser", as on Password and devices |
| L4 | `en.json:122`, `errors.invite_email_taken` | "Check the team list": the page is called People; and the sentence stands at the foot, not at the email | tried | "Look for them in People", with the field |
| L5 | `person-screen.tsx:215` | The band of a leaver's leads does not say in which company, though the page has the numbers by company; leads move one company at a time | tried | Name them |
| L6 | Teams, Message templates | At twice the text on 400 px both scroll sideways (480 and 412); the long role is cut in its box | tried | Let the row wrap |
| L7 | `person-screen.tsx:355` | On a phone the role stands lower than its company's name, by its 44 px target | seen | Align to the first line |

#### Sound
- **Who may open what:** 16 people of the eleven roles on 31 addresses, and 13 of them on 41 actions (`setRolePermissions` was stopped by its input before its right, so that one is not shown). Every page of the slice is not found for whoever lacks its right, with no name in its data; all counts, people, roles, teams, terms and bank details are refused. Accounts opens Prices and tax alone, reads it from one company and writes it from all four. General Manager and HR open none.
- **Main's reads that answer everyone** through the action, with or without a page: a company's numbers and calling switch, its templates and tax settings. No secret among them; `loadCompanyNumbers()` says "for the Executive" and is not.
- **Another company's id** and one that does not exist answer alike on every page. From one company nothing is offered that is refused, and nothing of the other company is in the page.
- **A role edited to read less** (Accounts without GST): signed out at once, the page gone at the next sign-in. A role's own form refuses the second person, with what to do.
- **True as said:** the lock's band, question and lift; a role change ends the sign-in while the person works; a suspended person's leads stay; an invitation sent again changes no role.
- **No signal:** the page stands, what was typed is kept, the sentence is right. **Keyboard:** 60 stops on a role's page, none hidden. **Axe:** none, 18 screens in 7 looks. No error in the console.
- **Do not touch:** kept; no command, right, lockout rule, kit or shell file changed but one line of a shell test. The two new skips are as reported, no limit was raised, no check weakened. The one test that proves the wrong thing is H1's.

#### Beside the drawing
Differences the report does not name: M7; the band of templates does not name the messages (acceptable: See them does); a changed permission has its note but not the coloured box (acceptable); *Change roles* is the filled button beside a band's action (acceptable, one a page); forms stand in the middle, not at the left (acceptable). The list of settings beside a page starts at 1536 px, `vs-shell`'s own later choice. Cards on a phone are not counted: `vs-kit-rows` changes them.

#### The brief's checklist
| Line | |
|---|---|
| 10/10 | M5 to M7 stand against it; the rest holds |
| Nothing lost | holds for what I opened |
| Access | holds, but for M8 in the action |
| Writes | none new, one row a change; a double press on Sign out acted once; H2 |
| Serious actions | M6 |
| Truth | H1, M1, M2 |
| Phone | holds; L6, L7 |
| Weight and speed | the build passes; budgets and plans are the report's, not run again |

#### Scores, on the ten points
| Screen | | What keeps it from 10 |
|---|---|---|
| Companies | 9 | brand and state say little beside the badge |
| A company, its form and dialogs | 7.5 | M3, M4, M6 |
| Prices and tax | 6 | H1, M5 |
| Message templates, a message | 8 | M7 |
| Payment terms, their form | 7.5 | H2, L2 |
| Lenders | 8.5 | H2 |
| People, the invitation | 8.5 | M4, L4 |
| A person, their roles | 7.5 | H2, M1, M2, L3, L5 |
| Roles, one role | 9 | long on a phone |
| Teams | 8.5 | H2, L6 |
| Password and devices | 9 | four number boxes for someone who never calls |

#### Not checked
The security suite: **the seat session should run it whole once**, since it has not passed whole on this code. The journeys, `js-budget` and `EXPLAIN` were not run again. Not tried: *Forgot your password?* for M1; a slow connection and a failed read; a long list of people; the printed proof, a logo or letterhead put up; the field app's phones beyond the list; a WhatsApp review coming in; whether each older paper keeps its old address (a quote keeps its file, read; the others not followed). A screen reader was not used, only the names and roles axe reads.

### Second review, data and rights (seat 7)

24-12-2026. **No critical and no high finding. One fault of the slice's own (D1), a one-line fix worth making before the merge; the others are older than the slice and are follow-ups.** The slice opens no way to read or change what a role or company may not.

**How the slice was bounded.** By `git log --first-parent origin/main..HEAD`: its own work is `4ca005c5c..605b5655c` (outside the documents) and `67e31e4a7..HEAD`, which is linear after the merge of `feat/vs-shell`. That merge's own resolutions are three lists (two export lists and the reads of `reader-parity.test.ts`). In that range there is **no migration, no table, no policy and no command**: the slice changes reads (`listUsers`, `countUsers`, `readUser`, `personNeeds`, `peopleWithoutTeam`, `missingPaperDetails`, a template's `statusAt`), contracts and pages. Migrations 0455 to 0458 are `fu-teams`'. Code tested: `f402c59ca`, on this slot's own Postgres, migrated and seeded once, with made-up records.

**How each finding is known.** *Tried* is a script that ran the real command or read as a real person of that role, on the database; *read* is the code only. "Older" is a fault `main` has too, named because these pages open it to people.

| No. | Severity | Whose | Where | What is wrong, and when it shows | Fix | Known by |
|---|---|---|---|---|---|---|
| D1 | Medium, *confirmed* | **The slice's** | `apps/web/src/screens/tax.ts:18`, `tax.test.ts:8` and `:13` | On the day a new rate or a new solar split starts, Prices and tax shows the old one among those that apply, beside the new one. The end date is the first day a rate no longer applies (`effectiveOn()`, `packages/domain/src/tax/resolve-rate.ts:17`; the exclusion constraints say the same); `byForce()` keeps it one day longer, and its unit test asserts that wrong rule ("last day"). With 12 % ending and 18 % starting on the day of the test, the page's rule kept both and the tax engine used 18 % alone. Beside it: a rate still to come stands in the same list, above the one that applies today, with nothing but its date to tell them apart. | `row.effectiveTo <= today`, and the test's "last day" row moved to the ended ones. Follow-up: mark a rate that starts later. | Tried |
| D2 | Medium, *confirmed* | Older | `commands/tax/set-tax-rate.ts`, `set-composite-rule.ts` | A mistyped rate cannot be put right for its own first day, and no command ends or removes one. The same day and the day before are both refused (`tax_rate_overlap`); only a later day is taken, so the wrong rate applies for at least a day. Once a rate to come is recorded, nothing can be changed before that day: a sooner rate was refused both open-ended and ending where the next one starts. The same holds for the split. | A command that withdraws a rate not yet used on a paper, audited; the owner's and the CA's word first. | Tried |
| D3 | Medium, *confirmed* | Older | `en.json` `Applies until` (the two forms and the column) | The date typed there is the first day **without** the rate. A person who types the last day of a rate leaves that day with no rate, or with the general one. The slice's own code read the words the wrong way (D1). | Word the box and the column by what they do ("Stops on"), or take the last day and store the day after. | Tried: a rate until a day did not apply on it |
| D4 | Medium, *confirmed* | Older; the new Needs you view relies on it | `commands/admin/user-status.ts`, `reactivateUser`; `queries/admin/person-needs.ts:68` | A person invited, suspended before their first sign-in and let back becomes `active`. They then stand under Working and need nobody, though they never signed in and have no password. Inviting them again is refused (`invite_email_taken`), and the question before it says they can sign in with their own password, which is untrue. Their one way in is the forgotten-password screen (read). | Let back somebody with no first sign-in as `invited`. Until then `personNeeds` could ask by the missing first sign-in instead of the status. | Tried |
| D5 | Medium, *confirmed* | Older | `queries/admin/list-users.ts:280` `listUserSessions`; `queries/field/devices.ts:17` `listMobileDevices` | An Executive of company 2 alone reads the sign-ins (network address, browser, times) and phones (model, app version, times) of a person who works only in company 1, by the person's id. The page answers `user_missing`; these two server actions do not check. Ending the sign-in or signing out the phone is refused. The comment over `listMobileDevices` says row security keeps the phones to people the caller may sign out; the policy `mobile_devices_account_read` does not. It takes an Executive of one company and an id they are not shown. | The check `readUser` makes, in both reads, with a wrong-company test each. | Tried |
| D6 | Low, *confirmed* | Older | `commands/admin/shared.ts:160`, `app.active_executive_count()` | "The last Executive" counts anyone with the role in any company. With two Executives of the group and one of company 1 alone, both group Executives were taken down at once and only the third was left. Nobody could then change a role or a tax rate, invite into company 2 or give the group back. An Executive whose only company is archived is counted too, though they can open nothing. | Count those who hold the role in every active company. | Tried |
| D7 | Low, *confirmed* | Older | `packages/contracts/src/commands/org/update-entity.ts`; the company page's **Ready** | The same GSTIN is accepted for two companies, and so is one whose check character is wrong. The page then says Ready, and every paper carries it. | Check the last character, and refuse a GSTIN another company has. | Tried |
| D8 | Low, *confirmed* | Older | `commands/org/update-entity.ts:36` `audited()` | A bank account changed to another with the same last four digits, another IFSC and another branch leaves a trail row whose before and after are the same. Somebody who looks for a redirected payment sees no change. | Record which parts changed, by name only ("account number", "IFSC", "branch"). | Tried |
| D9 | Low, *confirmed* | Older | `apps/web/src/actions/org.ts:127` `loadCompanyNumbers` | The page of a company is an Executive's, but this read answers every role of the company, a store manager included. It gives the numbers out of use with the provider's reference and the DLT header. No other company's are given. | Ask `admin.entities.write` in the out-of-use read. | The read tried as each role; the action read |

The two forms that can overwrite a newer change (a person's roles, a company's bank account) are the lead's own finding of 24-12-2026 (`seen`, `fix/fu-read-then-done`); `setUserRoles` and `updateEntity` still take no version here, so that work must reach these forms.

**Tried and found sound**
- **Each command by each role.** 26 commands and 18 reads behind these pages, by the eleven roles, of company 1, of company 2, of both and of all four, on records of company 1; each command ran for real and was rolled back.
  - People, teams, companies, numbers, lenders, templates, terms, the calling switch and the proof page: the Executive alone, and refused from company 2.
  - Phones: the Executive, General Manager and Project Manager of the person's company.
  - Tax: the Executive and Accounts, only with all four companies. A role's rights: the Executive with all four.
  - Move all leads: the Executive and General Manager; a team lead was refused for people outside their team.
  - `messaging.milestone.set` was let through or refused by role as it should be, but my template did not fit the message, so its saving was not seen.
- **Who needs somebody.** 140 made-up people with random roles, teams, statuses, refused sign-ins, lifted locks and leads, worked out a second time by my own script and compared for three choices of company, four filters and five views: 4,646 answers, none different. The counts match the lists, the pages of a list lose and repeat nobody, a person's page matches their row, and the team need matches Admin › Teams.
- **A person of two companies, from one.** Only that company's role, needs and leads are told; all four changes of access are refused, and the page's note agrees. Their sign-ins and phones are shown whole, since they belong to the person.
- **A right taken away and given back** (tax rates, from Accounts). Every holder's sign-ins and phones ended; a person read afresh was refused; an older version of the page was refused; given back, it worked. The trail holds both, with the rights before and after and how many people it touched. A right meant for the Executive cannot be given.
- **A role archived with people in it.** No command archives a role. Made by hand in the database, the person keeps their other company and loses that one. The page still shows the role, and saving it unchanged is refused (`role_missing`). A team with people in it, suspended ones too, cannot be archived.
- **The last Executive.** Suspending or taking down oneself is refused; two who take each other down at once leave one, but for D6.
- **Bank account.** Sealed in the database; opened only for an Executive of that company, on the server; one company's sealed value does not open on another; no clear number or IFSC in the trail, the outbox, the idempotency rows or the notices, after refused and failed saves too. Opening it leaves no trail row, which SECURITY §5 states. The GSTIN is not sealed: it is on every paper, and every role of the company can read it.
- **Tax.** Two rates saved at once, for one day or for two: one is saved, the other refused. A date in the past is taken, back to 1990, with no word about it on the page. Each rate closed, carried on or added has its own row in the trail.
- **The trail of the rest.** Invitation (email masked), roles, suspension, letting back, authenticator reset, lock lifted, sign-in and phone ended, team, number, lender, terms: who, what, before and after. No secret in any of them.

**The plans, once.** `tests/spike/settings-people-explain.ts` through the lock, on this slot's database with my probe rows in it: 1,071 people, and the script's 40,000 leads and 600,000 trail rows. The middle of 20 runs, for the four companies and for one: the counts 43 and 21 ms; Needs you 54 and 29 ms; Working 18 and 16 ms; everybody 19 and 16 ms; one person 10 and 10 ms. The longest single run was 69 ms. The trail, the leads and the locks are read by index; the full reads are of `users`, `user_entity_roles` and `roles`, and of trail months still empty.

**Not checked**
- **No journey was run.** I read `settings-people.spec.ts` and `settings-company.spec.ts` whole, and only the changed lines of the other twenty specs of the slice. None tries the day a rate changes (D1), or an invited person suspended and let back (D4).
- The security, domain and web suites were not run by me: I judged that probes by role and company would tell more here. CI must run them.
- The screens by eye, the words, axe, phone width, the JavaScript budget and Lighthouse: seat 12's part, or CI's.
- The letterhead's upload and the import of leads by role; the server actions through a browser (I called the commands and reads beneath them); the one minute a signed-in person's rights may stay in memory on a second server.

### Check of the fixes (seat 4, lane 1052)

Under way since 24-12-2026, 19:52 UTC, on the code of `d8e46fb0e` (built once at `a223e679b`, whose only differences are in this file). Everything below is added to as it is found; the verdict comes last.

### Check of the fixes, taken over (seat 7, lane 1067)

24-12-2026, on the code of `64038e321` (what follows it is in this file alone; `origin/main` had nothing newer). Seat 4 had written no result, so nothing is taken over from it and every point is tried anew.

**Verdict: it may be made ready. No critical, high or medium fault of the slice's own is open.** H1 and the bank account's H2 are settled. Two low points take a line or so and are best put in before the merge (N1, N2). What stays open of H2, M1, D4 and D6 is left by the lead's rulings to `fix/fu-read-then-done` and `fix/fu-person-leaves`, and is still true on this branch until those merge.

**How it was tried.** Real commands and reads as people of each role, by scripts on this slot's own Postgres, migrated and seeded for this; the production build with the journeys' seed and sign-in, driven in Chromium. *Read* means by the code alone. Every record is made up.

#### The findings again, by the way they were found

- **H1, D1, D3, the last day of a rate.** 5 % for a code, 3 % for an item and a 60:40 split on a kit, from 01-03-2029, last day 31-03-2029. A quote and a dealer's order made at nine moments around both ends, India's time (the last second of 28-02, midnight of 01-03, midday of 30-03, 00:00, 05:29 and 23:59:59 of 31-03, 00:00 and 05:29 of 01-04). The new rates hold from the first second of the first day to the last second of the last day, the old ones before and after. The order had the code and the item only. A rate of one day, and one until changed, are right too. The page's rule beside the engine's for 366 days and two kinds: 732 comparisons, none different, always one rate a day. An order from an accepted quote copies its lines (read).
- **H2, a company's bank account.** Two windows, one at 1280 px and one at 320 px in the dark: the second is told "This changed while it was open on your screen", when and by whom, and which parts (*Account number*, *IFSC*). What was typed stays, a box shows what is saved now, and a third change in between is told as well. On two connections, 25 rounds: one saved and one refused each time. The refusal names who changed the account, not who changed the address after it, and an address changed in between stops nobody. The account's number, its last four digits and its IFSC are not in the answer the browser got. In the trail, the outbox, the idempotency rows, the notices and 72 log lines there is no value and no mark. The same press twice with its key saves once.
- **D2, taking back.** A sooner rate goes before one to come; the same or the next one's first day is refused; taking it back gives back the earlier end; the right rate is then taken for the same day. Random plans and their undoing against a plain calendar: 39,066 comparisons, none different. Two people at once, 12 times: no gap and no overlap. **While a dealer's order is being made with the rate, 30 times:** the order kept its rate and the take-back was refused (1), or the order was refused with "A GST rate changed while this was being saved. Try again to use the new rate." (22), or it was made with the older rate (7). No line stands on a rate that is gone.
- **M3, D7, the GSTIN.** 525 of 525 single wrong letters are caught, `08AAPFU0939F1Z1` with them. On the page a double says "RCREF already has this GSTIN. Check the GSTIN of both companies."
- **M8, D5; D9; D8; M2; M7:** as the table says.

#### What the fixes brought with them

- **The four migrations** come after `main`'s last, in order (481 in the journal, 481 applied on an empty base). `entities_gstin_unique` stops on a base that has a double and leaves nothing half done, as the builder says; no hosted base exists. 0478 fills `planned_to` for older rows: where a typed end was also the next rate's first day it stays empty (8 of my 46 ended rows), since the old rows cannot tell the two apart. Taking the next one back then lets the earlier go on until changed (read). No matter while no base is older than this.
- **The four definers** have an empty `search_path`, run for the app's role alone (`unused_tax_rows` for the reader too), and check their right in the body. DATABASE and SECURITY name them. Both take-back commands stand in the agents' refusal list.
- **Rights.** Taking back: the Executive and Accounts with all four companies; with one or two companies refused, and the nine other roles refused. "Not used yet" is told to nobody else. The holder of a GSTIN is told to an Executive alone. On the pages, a General Manager, team lead, caller, store, stock, project, field and HR person open none of the slice's pages but Password and devices, and a person's name is not in the refused page's data. Accounts of one company reads Prices and tax with no *Add* and no *Take back*.
- **`seen` with an account.** An account without it, with a part missing or one too many, or `seen` without an account is refused with the sentence to refresh. Made-up marks are refused.
- **`main`'s merge and the message texts.** 398 keys that `main` added or changed: all have `main`'s words but one, whose group is gone on purpose. Nothing `main` removed is back.
- **Tests run by me:** the two new Postgres files (9), the domain's tax tests (74), nine web files of these forms (36), the journeys `settings-company` and `settings-people` in three projects, pictures not compared (33 passed, 6 skipped).

#### New findings

None blocks the merge.

| No. | Severity | Where | What is wrong, and when it shows | Fix | Known by |
|---|---|---|---|---|---|
| N1 | Low, *confirmed*; **best now** | `tax-settings-screen.tsx`, `returnFocusTo` of the take-back question | After a rate is taken back by the keyboard the focus is nowhere: it goes back to the row's own *Take back*, and the refreshed list then removes that row. The next Tab starts at the top of the page. | After a rate is taken back, give the focus to *Add a rate* (or *Add a split*); keep the row's button for Cancel | Tried twice, 3.5 seconds after |
| N2 | Low, *confirmed*; **best now** | The phone bar on a company's page | At 400 px with the text at twice its size, *Edit details* is cut at its edge and its pencil is lost (112 px of words in an 89 px button). On People, *Roles* runs 4 px over. The other nine pages looked at have none. | Let the bar's buttons go one under another when they do not fit | Tried, measured and seen |
| N3 | Low, *confirmed* | A company's form, the bank account | With two wrong boxes only the first is marked; the second is told at the next try. The tax and payment terms forms mark all. | Mark every box the schema names | Tried |
| N4 | Low, *confirmed for customers* | `customer-dialogs.tsx:260`, `vendor-form.tsx:106` | A customer or supplier with an older mistyped GSTIN cannot have their name changed until it is put right or emptied, since the form sends it along. The sentence stands at the GSTIN. | Send the GSTIN only when it was changed, as a company's form does | The customer's command tried; both forms read |
| N5 | Low, *confirmed* | The question for a start more than a year away | *Change the date* gives the focus to *Save rate*, not to the date. | Give it to *Applies from* | Tried |
| N6 | Low, seen | Several | On a phone a date breaks at its hyphen ("25-12-" and "2026" on two lines) in the take-back question; the rows of Teams wrap unevenly; the band "9 people need a team" offers no button; an empty *Solar split* and an empty *Lenders* look different. | Keep a date in one piece; the rest as the design has it | Seen |
| N7 | Low, *confirmed*, older | Prices and tax | A first day in the past is still taken without a word. | Ask, as for a start far away | Tried |

#### The screens

24 views at 1280, 400 and 320 px, light and dark (144 pictures), and at 400 px with twice the text: no axe finding, no sideways scroll, no error in the console, no target under 44 px on a phone. My measure for cut text missed N2; I found it by eye. **Keyboard:** up to 70 stops on five pages, none hidden, each with its ring. **Offline:** a rate's form keeps what was typed, says "The answer did not arrive. Check your connection and try again." and saves once the signal is back; the bank account's form says that it did not open. **Beside the drawing,** each screen it has (a company, templates, one message, people, one person, roles, one role) is there with its parts and order; the bands are violet where the drawing has yellow, and the list of settings beside a page starts at 1536 px, both the shell's. Prices and tax, terms, lenders and Teams are not drawn one by one.

| Screen | Seat 12 | Seat 16 | Now | What keeps it from 10 |
|---|---|---|---|---|
| Companies | 9 | 9 | 9 | brand and state say little beside the badge |
| A company, its form and dialogs | 7.5 | 8.5 | 8.5 | N2, N3; the rest of H2 (details, numbers) |
| Prices and tax | 6 | 9 | 8.5 | N1, N5, N7; one long list with no search; the rest of H2 |
| Message templates, a message | 8 | 9 | 9 | the band does not name the messages; the rest of H2 |
| Payment terms, their form | 7.5 | 8.5 | 8.5 | the rest of H2 |
| Lenders | 8.5 | 8.5 | 8.5 | the rest of H2 |
| People, the invitation | 8.5 | 9 | 9 | the filters slide off a phone's edge |
| A person, their roles | 7.5 | 8.5 | 8.5 | M1's command; the rest of H2 |
| Roles, one role | 9 | 9 | 9 | long on a phone |
| Teams | 8.5 | 9 | 8.5 | uneven rows on a phone, no button in the band; the rest of H2 |
| Password and devices | 9 | 9 | 9 | four number boxes for someone who never calls |

#### All findings of both reviews

| No. | State | How it is known |
|---|---|---|
| H1 | Settled | Tried: quotes and orders at nine moments, 732 days compared |
| H2 | **Settled in part:** the bank account. The forms for roles, terms, numbers, a company's details, lenders and teams still overwrite without a word: left by the lead's ruling to `fix/fu-read-then-done` | The bank account tried, two windows and two connections; the others read |
| M1 | **Settled in part:** the sentence and the way in. The person still becomes Working: left by the lead's ruling to `fix/fu-person-leaves` | Tried whole: the question sends them to *Forgot your password?*; the email came, its link took a first password, and one is now kept. Signing in with it was not tried |
| M2 | Settled | Tried: the line and *Move all leads* under *No access*, the band after saving, the row in Needs you; 4,209 answers beside my own reckoning, none different |
| M3 | Settled | Tried: 525 wrong letters, and seat 12's own |
| M4 | Settled, but for N3 | Tried on the pages: 10 wrong values of a company, 2 of a bank account, an email, an end before its start, a date that does not exist, shares that are not 100; each has its own sentence |
| M5 | Settled | Tried: *Applying now*, *Still to come*; the year 2926 is asked about |
| M6 | Settled | Tried: the question names what stops, the company and the number; Escape keeps it |
| M7 | Settled | Tried on the page and by the command: off without a template saves, on without one is refused |
| M8 | Settled | Tried: an Executive of another company is refused the sign-ins and the phones |
| L1 | Settled | Tried: a last day typed alone, then Cancel, asks first |
| L2 | Settled | Tried at 1280 and 320 px: two wrong payments, each at its box, the focus on the first |
| L3 | Settled | Tried: "This browser" on one's own page, with no *Sign out* beside it |
| L4 | Settled | Tried: "Someone already has this email. Look for them in People." at the email, with the focus |
| L5 | Settled | Tried: "They are at Shakti Supreme (2) and Shakti Motor Pumps (1)." |
| L6 | Settled for Teams and Message templates; N2 is beside it | Tried: no sideways scroll at twice the text; the journey |
| L7 | Settled | The journey, and seen |
| D1, D3 | Settled, with H1 | As H1 |
| D2 | Settled | Tried: 39,066 comparisons, two people at once, an order made at the same moment |
| D4 | Left by the lead's ruling, as M1 | Tried: still `active` with no password |
| D5 | Settled, as M8 | As M8 |
| D6 | Open, left by the lead's ruling to `fix/fu-person-leaves` | Read: the count is unchanged here |
| D7 | Settled | Tried: a double refused by name, two at once by the index |
| D8 | Settled | Tried: the trail names the parts, no digit |
| D9 | Settled | Tried as each role: numbers out of use for the company's Executive alone |

#### Not checked

- The security suite whole, `EXPLAIN` with many order lines, `js-budget`, Lighthouse and `pnpm audit`: not run by me; the builder's runs or CI's. The other journeys, and the pictures against their stored ones.
- A purchase order at the ends of a rate (it reads the same table; read). An order made of a kit.
- A screen reader; a slow connection; a logo or letterhead put up; the printed proof.
- My bank check in two windows was one person in both; two different people were tried by the commands. One's own phones, whose list asks for the authenticator app.
- An account that no longer opens was tried by the command: reading, replacing and taking it away are all refused. The builder has named it; the way out is a migration.

**The slot's database (54332) is used:** it holds my made-up people, rates to 2069 and leads. It needs making again before any picture or suite.

### 25-12-2026, seat 9 (lane 1155): the join with "a person who leaves", on `c8efbdad8`

**Verdict: it may merge, through `join/two`; nothing has to come first.** Nothing critical, high or medium is open; four are low. Nothing the old Team members did is missing. Two buttons are offered and then refused, J1 and J2; both came with `fix/fu-person-leaves`, and the join left them.

This seat built neither side. *Tried* is on a production build with invented people, and each command was also run as each viewer and undone. "One" is an Executive of RCREF alone, and an Executive of all with RCREF chosen: they were offered the same everywhere. "All" is all companies chosen. HR and the General Manager get "We couldn't find this screen" on both People pages.

| Of the old Team members | Now | One | All | HR | Command agrees |
|---|---|---|---|---|---|
| Invite | People, *Invite a person* | the company viewed | every company | no | yes; tried by the journey |
| Invite again | the person's band and More | only where all their companies are viewed | yes | no | yes; tried |
| Change roles, a closed sign-in too | the person's first button | as above | yes; somebody who left was given another role and stayed *Left* | no | yes; tried |
| Suspend somebody who left (`seen`) | Home, *Needs you*, the person's band and More | the button, or "Choose All companies" where they work elsewhere too | yes; *Change roles* first where another company has them at work | no | yes but **J2**; tried |
| Suspend anybody else (no `seen`) | More | only where all their companies are viewed | yes | no | yes; the call carried no `seen`; tried |
| Reactivate: left; back on the list; no password yet | More; for a sign-in the night closed also Home and *Needs you* | on the person's page only where all is viewed; **in the night's list always (J1)** | yes; no password gives *Invited* | reads "Ask an Executive to reactivate their sign-in" | yes but **J1**; tried |
| Unlock after wrong passwords | *Let them try again* in the band, for an hour after a refusal | yes | yes | no | yes; tried. Allowed and not offered without a refusal on record, as the drawing decided |
| Reset the second step of sign-in | More | where one is set up and all is viewed | yes | no | yes; the command tried, the question read |
| Sign out of browsers and phones | sections of the page | shown, no *Sign out* where they work elsewhere too | yes | no | read |
| Move all leads | the band, *Still in the name of*, More | yes, in the companies viewed | yes | no | yes; tried by the journey |
| What stands in the name | the person's page; HR's page | tried with a team led alone; gone once a staff list has them back | as One | HR's own page; what HR may not read is not listed, as before | a read |
| Left and can still sign in; closed at night | Home and *Needs you* | who has a role here, no other company named | everyone | Home has the second alone, with *Put back* | tried |
| *Left*, *Suspended* in the list | the tabs, the row, the badge | tried | tried | no | tried |
| `?person=` | leads to the page; nobody here: the list with a sentence | tried | tried | no | tried |
| The notice's link; the push's | the person's page; People | read | read | read | read, with their unit tests |

**The join's own risks**
- One word for one act: *Reactivate* everywhere; *Let them try again* is only the lock. Sound.
- The number is the names: 10 for One and 11 for All, counted by hand against the names. The list is read again after an act. Sound.
- Two companies, left one: One is told to choose All companies and reads no other company's name. A person of another company alone is on no list and in no number, and their page is not found. Sound.
- A stale page: HR put the person back while the page was open; *Suspend* was refused with "They are not on it", now "They are on it again". Sound.
- Migrations: 0488 to 0491 are in order. They only create four functions that no other migration defines, so nothing of the other side is replaced. `main` now has a 0488 and 0489 of its own, so this branch cannot go in with these numbers; `ab19e522b` has the same four files as 0495 to 0498, in order.
- Words: every key of the two groups has a place.

**`ab19e522b` holds the join unchanged:** no line differs in the People pages, `components/users`, `components/leaving`, their screens' helpers, the admin commands and queries, `queries/hr/leaving.ts`, the two journeys, or the words under `users` and `leaving`. HR's person page asks for the menu's `my-leave` there, and the links of what stands in a name still find their screens. Nothing is lost.

| # | Rank | Where | What happens | Smallest mend |
|---|---|---|---|---|
| J1 | Low while `signInAfterLeaving` is `tell`; medium once it is `close`. *Confirmed*, on Home and People | `closed-last-night.tsx:68`; `NightClosedDto` has no `canChangeAccess` | Somebody the night closed is back on RCREF's list and has a role in Agro Solar Hub too. From RCREF *Reactivate* is offered, then refused: "This person also works in a company you are not viewing" | Answer `canChangeAccess` with the row, and say "Choose All companies" in place of the button, as the list above it does |
| J2 | Low, *confirmed*, on Home and People | `left-sign-ins.tsx:58` | An Executive who left reads their own name with *Suspend*, and is refused: "You can't suspend your own access". Their own page rightly offers nothing | No button on the reader's own line; "Ask another Executive" in its place |
| J3 | Low, *confirmed* | `person-screen.tsx:443` | With `seen` taken out of the page's *Suspend*, all 3,990 of web's unit tests pass, and the journey cancels that question. A later change could suspend somebody HR has just put back | One test, or the journey presses it there on a stale page |
| J4 | Low, *confirmed* | `admin/users/[id]/page.tsx:85` | With the page never reading what stands in the name, the same tests pass and no journey looks for that section | One test of the page |

**Rules taken out, one at a time, all put back:** `handsOver()` without who can still sign in, *Send invitation again* without the company condition, the band's *Suspend* without its step, a person's page read whatever the company, the number without whom the night closed: each failed a test that names it. J3 and J4 failed none.

**The builder's open items:** the phone's 4 pixels: right, low (about 5 in my picture). Beyond 100 people: right, low, read only. "Invited already" said nowhere: right, low; no screen reads `alreadyInvited`. The commands that wait for `seen`: right, no finding. The two helpers: right, no finding.

**Run:** `pnpm build`; `person-leaves` and `settings-people` on a desktop and a phone, pictures ignored: 45 passed, 3 skipped (phone only); `person-leaves.test.ts` and `people.test.ts` on Postgres, 91 passed; my walk. **Not run:** the dark project, every other journey, the pictures against their stored ones, the whole suites, lint and types. **Left out for time:** signing out a browser or a phone by hand, the notice and the push delivered. The slot's database (54331) holds my invented people.
