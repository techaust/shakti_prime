# The menu, the top bar and the shared layouts (vs-shell)

| | |
|---|---|
| Branch | `feat/vs-shell` on GitHub, from `main` `0bdb8d685` (last migration 0413; this slice adds none) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): what each person's grants put in front of them, on every staff page (the lead confirms it) |
| Usage | the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted by seat 3 (lane 540), Opus 5.6 at high, 23-12-2026; built to the early check, then the frame (lane 692), by seat 18, Opus 5.6 at high, 23-12-2026 |
| State | the frame (part one, points 1 to 9) built by seat 18, reviewed by seats 11 and 12, both reviews' findings mended (lanes 798 and 809), and put on the line that goes first, `fix/fu-customers-across` (lane 834), 24-12-2026; part two is not begun |
| Next step | GitHub's run on the report commit of lane 896 (the last pictures), whose entry names the pictures it will still find out of date; then the merge, behind `fix/fu-customers-across` |

## Brief
The owner approved the design on 23-12-2026. This slice builds the frame every staff page stands in: the short menu, the bars, the person's menu, the page's header and the way into the settings. Read first: the page of the visual build (`git show origin/docs/design-approved:docs/runs/phase7/visual-build.md`), [the design system](../../08-design-system.md) §5, §6 and §11 as vs-kit leaves them, the audit's [shell](../../14-reviews/2026-12-ux-audit/shell.md), and the drawing: `app.js`, `kit.css`, `pages/settings.js`, `pages/setup.js` (`SETS`, `shell`, `set-all`) and the "Company and person" part of `pages/system.js` (`git show origin/docs/design-proposal:docs/13-client-packs/design-proposal/<file>`), with the report of the lane `system`. Blueprint §11.1 and §11.4 stand.

Codes such as F4 are the shell audit's findings. A choice marked "(the lead confirms it)" is this brief's own, not the outline's or the drawing's. Roles are shortened as in the audit: E Executive, G General Manager, TL Sales Team Lead, CC Tele-Caller (Cold Calling), LC Tele-Caller (Lead Calling), SM Store Manager, IM Inventory Manager, PM Project Manager, FE Field Engineer, AC Accounts, HR HR Admin.

### Split in two (the lead confirms it)
The outline holds two pieces of work that do not need each other, and together they are more than a day's build with a full set of pictures.
- **Part one, `vs-shell`: points 1 to 9, this branch.** The frame. It changes the picture of nearly every staff page, and all the areas wait for it.
- **Part two, `vs-shell-panels`: points 10 to 14, a branch of its own that the lead opens.** Search, notices, notification settings, Help, the profile page and the not-found and error screens. It changes few pictures, no area waits for it, and it runs beside vs-home. Its brief is points 10 to 14 with this file's rules.

A builder on `feat/vs-shell` builds part one only.

### What it needs
| Slice | Why | Part |
|---|---|---|
| vs-kit (`feat/vs-kit`) | the ground, page tabs, the More menu, the switch, the question, the filter that is on or off, the icon table, `/design` out of `nav.ts` | both |
| fu-shell-search (`fix/fu-shell-search`) | its points 1 to 5 are what the search box does, 6 is changing company on a record, 7 the boundaries of the shell's parts, 8 the not-found page. Only point 1's queries are built, and the box does not use them yet | both |
| fu-page-weight (`fix/fu-page-weight`) | `DeferredMenu`, the theme's code split, `first-load.test.ts` and the lower limits this slice must stay inside | both |
| fu-settings-safety (`fix/fu-settings-safety`) | it changes `role-editor.tsx`, where point 4 changes one line | one |

Build nothing on a branch that has not merged. If one of the first three is still open, stop and report; if only fu-settings-safety is, leave its line out and name it in the report.

### Part one: the frame

**1. One table says where every screen belongs.** `nav.ts` stays what it is: the list of screens with their grants, which the page guards, the help files and search read. A new server-only table, `apps/web/src/menu.ts`, places each of its ids in exactly one of: Home, an entry of an area, Reports, the top bar, My work, a group of the settings, or an action (the lead confirms it). An entry shows when the person can open at least one of its screens, and opens the first of those. Its screens become the page's tabs (point 6), so nothing loses its way in while the areas are rebuilt.

| Area | Entry | Its screens, by `nav.ts` id | Shown to the seeded roles |
|---|---|---|---|
| Sales | Leads | `leads`, `duplicates`, `converters` | E G TL CC LC SM PM AC |
| | Calling | `calling` | E G TL CC LC SM |
| | Converting | `converting` | E G TL LC SM |
| | Messages | `messages` | E G TL CC LC SM |
| | Customers | `customers` | all but HR |
| | Quotes | `quotes` | E G TL CC LC SM PM AC |
| | Orders | `orders` | all but HR |
| | Prices and items | `price-master`, `catalogue` | all but FE and HR |
| | Targets | `targets` | E G TL |
| Stock | Stock | `inventory-home`, `inventory-stock`, `inventory-hubs`, `inventory-valuation` | E G SM IM PM AC |
| | Dispatch | `inventory-dispatch` | the same |
| | Returns and leftovers | `inventory-returns`, `inventory-surplus` | the same |
| | Stock counts | `inventory-counts` | the same |
| | Warranty claims | `inventory-warranty` | the same |
| Buying | Purchase orders | `procurement`, at `/procurement/orders`, with `/procurement/receipts` | the same |
| | Vendors | `procurement`, at `/procurement`, with `/procurement/vendors` and `/compare` | the same |
| Projects | Projects | `projects` | E G LC PM FE AC |
| | Visit schedule | `projects-schedule` | E G PM |
| | Papers and approvals | `projects-documents`, `projects-subsidy`, `projects-cmc` | E G PM FE AC |
| Money | Payments due | `finance-ageing` | E G TL LC AC |
| | Dealer credit | `dealer-credit` | E AC |
| | Expense claims | `finance-expenses` | E G TL PM AC |
| | Tally work | `reconciliation`, `tally-checks`, `stock-valuation-checks` | E AC |
| | Job costs | `finance-job-costs` | E AC |
| People | Attendance | `hr-attendance-team` | E G TL PM HR |
| | Leave to decide | `hr-leave`, for a holder of `hr.leave.approve` at team | E G TL HR |
| | Staff | `hr-people` | E G TL HR |
| | Incentives | `hr-incentives`, for a holder of `hr.incentive.manage` | E HR |
| | Salary sheets | `hr-salary-sheets` | E AC HR |
| Knowledge | Ask | `ask` | E G TL IM PM AC |
| | Files | `knowledge` | all |
| | Playbook | `knowledge-playbook` | E G |

- **Outside the areas:** `home` and `reports` are entries of their own; `inbox` and `voice` are in the top bar; `hr-leave`, `hr-attendance`, `my-expenses` and `hr-incentives` are My work; `leads-new` and `leads-walk-in` are actions, reached from Leads and from search (F9). `design` is gone with vs-kit.
- **By grants, never by a role's name.** The last column is what the seeded grants give today, worked out from `packages/db/seeds/role-permissions.ts`; a customised role gets what its own grants open.
- **Two screens are in two places,** since one page holds a person's own and what they decide: `/hr/leave` and `/hr/incentives`. `procurement` is named twice as well, once for each of its two addresses. The test below allows these three alone. For a person who has both, the address marks the entry under People (the lead confirms it).
- **A Field Engineer reads vendors but gets no Buying,** as drawn: both entries ask for `inventory.stock.read` for the company. The page itself and search stay open to them (the lead confirms it).
- **Hubs and bins stays a tab of Stock.** The drawing puts it in the settings, for the Executive alone, but six roles read it, and three of them would get a Settings entry for that one line (the lead confirms it).
- **An address below a screen** (`/leads/board`, `/orders/<id>`) belongs to it by the longest match, as `activeNavId()` does now.

**2. The menu.** What changes for the person: at most 14 lines in place of 74, their daily screens on top, and one place to look for the rest (F1, F2, F3, F9).
- **At nine screens or fewer the menu is flat,** with no area. Above that: Home, the pinned screens, the heading "All work", the areas, Reports; then at the foot Settings and the person (point 5). One area is open at a time, and none is loaded later.
- **The pins** are drawn per role and are an order, not a right: each shows only if the person's grants open it. They are read by the role's key, which cannot change when the role is customised (the lead confirms it). A flat menu puts its pins first, then the rest in the table's order, so that Calling leads for a tele-caller (the lead confirms it).

| Role | Entries today | Screens in areas | Pins | Entries then |
|---|---|---|---|---|
| Executive | 74 | 32 | Orders, Payments due, Leads | 14 |
| General Manager | 48 | 27 | Leads, Orders, Visit schedule | 14 |
| Accounts | 38 | 22 | Payments due, Expense claims, Tally work | 14 |
| Project Manager | 32 | 19 | Visit schedule, Projects, Papers and approvals | 13 |
| Sales Team Lead | 28 | 16 | Leads, Calling, Targets | 10 |
| Store Manager | 28 | 16 | Customers, Converting, Quotes, Stock | 10 |
| Inventory Manager | 23 | 12 | Dispatch, Stock, Purchase orders | 10 |
| Tele-caller, Lead Calling | 21 | 11 | Converting, Messages, Quotes, Orders | 10 |
| Tele-caller, Cold Calling | 18 | 8 | Calling, Leads, Messages, Customers | 10, flat |
| HR Admin | 16 | 6 | Attendance, Leave to decide, Staff | 10, flat |
| Field Engineer | 12 | 5 | Projects, Customers | 7, flat |

- **It keeps its place (F4).** On a full load the area of the open screen is open and its line is in sight; following a link moves nothing; opening an area does not scroll. A pinned screen marks its pin and opens no area.
- **The current line can be seen in both looks (F27):** the surface on the ground with a line round it, and the icon in the accent. The drawing's dark one is still faint: the line there is `--border-strong`, measured at 3:1 or more against the ground (the lead confirms it).
- **Collapsed to icons it stays,** although the drawing does not show it, because the wide lists need the room (the lead confirms it). It shows Home, the pins, one icon per area, Reports, Settings and the person. Pressing an area opens the menu at that area. Every name shows on the pointer and on the keyboard's focus (F5). The icons are vs-kit's, one per thing.
- **The logo** is the approved one from `components/brand`, not the letter S (F26).
- **Kit:** the icon table and the tokens; the menu itself is the shell's own part. No count stands on an entry, so the menu reads nothing.

**3. The top bar.** What changes: it says the company, offers search and holds what waits, and nothing overlaps.
- **From the left:** the company, search ("Find a customer, order or screen"), then Talk to Shakti for whoever holds `voice.use` (F17), the Agent Inbox, notices and Help. The words in the box follow what the role can search (part two, point 10); until then fu-shell-search's stand.
- **At 320 and 360 px:** the company, search, Agent Inbox and notices, each 44 px or more; a long company name is cut before anything overlaps (F18, F19, F29). Help and Talk are in the Menu sheet there. The page is never wider than the screen, for an Executive with two-digit counts too.
- **Kit:** the deferred menu for the company's list, the button, the icons. The search box and the counts are the shell's own.
- **A count** sits beside its icon's edge, not over it, up to 99+ (F20).
- **The company's list:** a tick marks the chosen one and the coloured dots go (F28). A person of one company reads its name, with no button.
- **Not built as drawn:** the line in that list saying beforehand whether the open order stays. The shell does not know which company an open record belongs to. The page says it afterwards, with the way back, as fu-shell-search's point 6 builds it (the lead confirms it).

**4. The phone's bar and menu.** What changes: the day's screens are under the thumb (F2).
- **A bar at the foot below 768 px:** Home, the first three pins, Menu; a role with fewer has fewer. Each is at least 44 px, with a name of one word from the catalogue (`shell.phoneBar.*`) in the 12 px label size, not the drawing's 11 (the lead confirms it). A name that does not fit at 320 px gets a shorter word, never a smaller size.
- **Menu opens the sheet that exists,** with the whole menu at 44 px a line, then Talk to Shakti, Help and the person's menu.
- **Kit:** the sheet, the icons. The bar is new, and the shell's own.
- **Nothing hides behind the bar:** the page ends above it with the device's safe area, and so do a page's action bar (point 6), the incoming call card (`components/calls/screen-pop.tsx`, now 16 px from the foot) and the one sticky bar there is (`role-editor.tsx`, `bottom-0`). Those two files get that one change. The keyboard's place is never under a bar (WCAG 2.4.11).

**5. The person's menu.** What changes: whose account is open is in sight, and a caller turns new leads off in two presses (F21).
- **The button** is the kit's `Avatar` with the name and the role, at the foot of the side menu and of the phone's sheet. It takes the place of the top bar's button, and its name stays "Your account".
- **It holds, in order:** Taking new leads; My work; Notification settings; Password and devices; light, dark or as the device; Stronger contrast; Sign out. The drawing's foot goes straight to My work, so that nobody could sign out; the lane `system` drew this menu to mend it, and it is the one to follow.
- **Taking new leads** is the kit's switch over the command that exists (`crm.caller_profile.set_presence`), for a holder of `crm.lead.write`. The product keeps it per company, so a person of several companies gets one switch for each company in view, by name, where the drawing has a single one (the lead confirms it).
- **My work** opens `/hr/leave`, whose tabs are the four screens of a person's own (point 6). vs-money makes the one page that gathers them and changes this entry's address in its own slice (the lead confirms it).
- **Password and devices** opens `/settings/profile`, unchanged in part one.
- **Signing out** keeps what it does now, the theme forgotten on a shared desk included.
- **Kit:** the deferred menu, the switch, the radio buttons. The menu loads on its first use, as today.

**6. The page's header, one part for every page.** `components/shell/page.tsx`, used by 134 files, takes the drawing's form; what changes for the person is that the way back, the title and the buttons are always in one place.
- **New parts of it,** all optional: `back` (a small link above the title), `badge` (the state beside it), `primary`, `secondary`, `more` (the kit's More menu). On a phone the three actions stand in a bar above the phone's bar; a page with More alone keeps it beside the title.
- **`actions` stays for now** and is drawn as today, so no area's page changes here: 32 page files under `app/(bos)` use it. A test holds the list of the files that still do; it may only get shorter, and each area takes its own off.
- **The way back is not guessed.** About 32 files draw a link of their own today, so an automatic one would stand twice. Each area moves its own into `back` (the lead confirms it).
- **Tabs between the screens of one entry** are drawn by the header itself, from the table of point 1, when the open address is one of two or more the person may open: Leads, Duplicates and Lead converters, for example. They use the kit's page tabs without counts. An area that draws its own views passes `tabs` and the header's go.
- **Widths, headings and `main`** stay as they are: one `h1`, one main region.

**7. The filter row, a part ready for the lists.** `components/shell/list-filters.tsx`: the search box, then the kit's filters, in one row that applies at once and keeps its choices in the address, so that the way back and a change of company keep them; "Clear them" when something is on. On a phone the row scrolls sideways inside itself, 44 px high. A search under the least number of letters says so. It is shown and tested on `/design`; no list uses it yet, because each list is an area's (the lead confirms it).

**8. The settings, one place (new page `/settings`).** What changes: the 21 administration entries, Imports and Incentive rules leave the menu for one list, grouped by what they are about.
- **The page** lists only what the person may open, each with one line on what it is for: the Executive 23 screens, HR 5, a General Manager 4, Accounts 2. A person who may open none gets the not-found page, and no Settings entry.

| Group | Screens, by `nav.ts` id |
|---|---|
| Company | `settings-companies`, `settings-tax`, `settings-whatsapp-templates`, `settings-payment-terms`, `settings-lenders` |
| Sales | `settings-pipelines`, `settings-lead-sources` |
| Projects | `settings-project-steps`, `settings-checklists`, `settings-document-requirements` |
| People | `admin-users`, `admin-roles`, `hr-shifts`, `hr-holidays`, `hr-leave-types`, `hr-offices`, `hr-incentive-rules` |
| Safety | `admin-privacy`, `admin-activity` |
| Connections | `admin-integrations`, `admin-tally`, `imports`, `admin-agents` |

- **On each of these screens** the same list stands at the left from 1280 px, the open one marked; below that the header's way back says "Settings". The header draws both from the table, so no settings page changes here. At 1280 px the page beside the list is about 740 px wide: look at the widest grids (Activity log, Roles) and report what is cut, do not mend it.
- **Kit:** the section with its heading, the list line, the header's tabs and way back.
- **"Who takes leads"** of the drawing's list is `converters`, which a Team Lead opens: it stays a tab of Leads (the lead confirms it). "Call results and scores" is inside `settings-pipelines` until vs-settings parts them.
- **No state stands beside a line.** The drawing's "2 missing", "3 to fix" and "3 need you" are three reads that belong to those screens; vs-settings adds them (see the reads).

**9. The names people read.** The menu takes the drawing's names at once: Payments due, Tally work, Staff, Prices and items, Attendance, Files, Ask. A page's own title is its area's to change, so until then "Staff" opens a page called "People"; the old names stay search words (F6, F7). The new words are new keys under `shell.menu.*`; `nav.*` keeps its keys, which the help, the notices, search and the landing page read. The report lists each entry whose page has another title.

### Part two: what opens over the page

**10. Search (F10 to F16).** What it finds and in what order is fu-shell-search's. Here it gets the drawing's form: people and dealers, then orders, quotes and projects, then screens, then things to start; the matched letters stronger; one line under each name; on a phone the whole screen with Close.
- **An empty box** shows the person's pinned screens and what they can start: Add a lead, Walk-in customer (a Store Manager's first job, F9), New import, Invite a person, each by its grants.
- **Nothing found** offers "Add as a new lead" to a holder of the two grants New lead asks for. **A failed search** says so in sight, keeps the screens it matched and offers Try again.
- **The focus frame** is whole (F16). `packages/ui/src/command-palette.tsx` changes for all this.
- **What the drawing shows and the product cannot do:** staff found by a General Manager, a Team Lead or HR. The search of team members asks for `admin.users.write`, the Executive's alone. The box says for those roles only what it can search. A search of staff over `employees` would be new, with its own rules; it is not built here (the lead confirms it). The line under a customer is the kind and the village; the pump's size and what they asked for are not in the search's answer.

**11. Notices (F30, F31, F36 to F38).** What changes: a notice says who and which company, without opening it.
- **New, then Earlier,** each a line with an icon, what happened, the customer and the number, the time and the company. The title looks like a link; one small button marks a notice read. "Not read yet" on every card goes.
- **A late step** asks "Is it right that this step is late?" with "Yes, I am on it" and "No, it is on time", which are the two reasons the command knows (`in_hand`, `not_late`).
- **An empty list says what will come for this person,** by the kinds they can get (point 12). HR gets none today, and is told so.
- **Not as drawn:** no rupee amounts, item names or places in a notice. The product keeps them out on purpose, and a notice may be read by somebody who may not see the amount.

**12. Notification settings, `/settings/notifications` (F32, F33, F36).** What changes: only the kinds a person can get, grouped, with room for a thumb.
- **Which kinds:** a new table in `packages/contracts/src/notifications.ts` gives each of the 32 kinds what the notify worker asks for today. Most follow a grant; seven of the definers choose people by the role's key (General Manager, Inventory Manager, Executive), and the table says the same for their kinds. A suite on real Postgres proves that every person the definers name is somebody the table shows the kind to, for every seeded role: hiding a kind a person does get would take away their only way to stop it.
- **Saving** sends only the kinds shown; the command already keeps a kind left out as it was.
- **Quiet hours** in the 24-hour clock on every device, and the switch for alerts on this device at the end. **Kit:** the tick box, the switch, the section.

**13. Help, the profile page.**
- **Help (F34, F35, F39):** the reader's own part. `home.md`, the one file whose lines are each about another role, gets them marked by the grant they speak of, and the server sends only the reader's. HR reads that it has no one-page guide. On a screen where `?` does something else, the panel says so instead of "Press ?".
- **Password and devices, `/settings/profile` (F40):** the password, where the person is signed in and the phone for calls, with one heading style and one place for its buttons. The theme, the contrast and Taking new leads have moved to the person's menu and leave this page; its title changes with it.

**14. Not found and failed (F42 to F46, F48).** The three messages take the kit's one failed state, centred, with the same buttons.
- **A record that is not there** names its kind and leads to its list ("See all orders"); a screen that is not there keeps today's words, so that nobody learns what is hidden. The kind comes from the address, never from a read. The case of another company is fu-shell-search's.
- **A read that failed on a page** gets Try again in the shared `FailureMessage`, where the caller can read again.
- **The last-resort page** gets Try again (F48).
- **Left as it is:** an address that leads nowhere has no menu for a signed-in person (F47, low). Keeping the menu needs a page that takes every unknown address, and it would send a signed-out visitor to sign-in instead (the lead confirms it).

### The reads
None of the menu, the bars, the header, the tabs, the settings list or the kinds of notice reads the database: they come from the grants already in the session. Costs marked "estimate" were not measured; the builder measures the two that are built.

| Read | Part | Tables, indexes and policies | Cost |
|---|---|---|---|
| `loadOwnPresences()`, new: a person's presence in every company in view, in place of one read for each | one | `caller_profiles` by `caller_profiles_user_entity_unique (user_id, entity_id)`, at most 4 rows; policy `caller_profiles_read` (own row, company of the request). A company with no row reads as away, as `loadOwnPresence()` does | under 1 ms (estimate); read when the person's menu opens, never with a page |
| `listNotices()`, changed: the number and the customer of a notice about a project, a dispatch or a purchase order, which it does not name today | two | the page of at most 21 notices is cut first, on `notifications_user_created_idx` under `notifications_read`; then for each row at most one row by primary key from `projects`, `dispatches` or `purchase_orders`, and its `accounts` or `vendors` row, each under that table's own read policy, so what the person may not read stays empty | up to 2 more key lookups a notice, a few ms a page (estimate); measure it with the notifications spike beside [hot-reads](../../04-architecture-appendix/hot-reads.md)'s figures |
| The company's name on a notice | two | none: the shell already holds the person's companies by id | nothing |
| The three states on the settings list | not here | for vs-settings: companies from `entities` (4 rows, `entities_read`); "to fix" from the definers `/admin/integrations` reads now; "need you" has no query | companies under 1 ms (estimate); the others are vs-settings' to name |

No table, migration, policy, permission or command is new. If one turns out to be needed, stop and report.

### New functions of the drawing
- The bar at a phone's foot, the pins and the areas (points 2 and 4).
- The page `/settings` (point 8), and a person's own switches in the person's menu (point 5).
- The filter row that keeps its choices in the address (point 7).
- A notice that names its customer and company, and settings by what a person can get (points 11 and 12).
- Search over customers, projects, dispatches, purchase orders and vendors, and by everyday words, is new too, and is fu-shell-search's.

### Tests, journeys and pictures
- **Unit, part one:** every id of `nav.ts` has exactly one place, but for the three named; every place names an id that exists and an address whose page asks for that id's grants; the menu of the eleven seeded roles equals the two tables above, and none has more than 14; a customised role gets by grants, and a pin it may not open is not shown; the shell's first load holds neither `nav.ts` nor `menu.ts` (extend `first-load.test.ts` and `nav-entries.test.ts`).
- **On real Postgres:** `loadOwnPresences()` for its own person, another person and a company outside the request; the settings page's guard for each role in `apps/web/tests`.
- **A new spec, `e2e/shell.spec.ts`,** in the three projects: the menu by keyboard for an Executive (areas, one open at a time, the current line in sight after a reload of a low screen); a flat menu (tele-caller); collapsed, with names on focus; the phone's bar and sheet; the person's menu, with new leads turned off and on, light and dark, sign out; the tabs of Leads; `/settings` as Executive, HR, General Manager and Accounts, and not found for a tele-caller; no page wider than the screen at 320, 360 and 400 px, for an Executive with counts of two digits; text at twice its size; axe on each.
- **Specs that name the old shell** change with it: `access`, `help`, `inventory`, `inventory-home`, `notifications`, `project-handover`, `quotes` and `support/fixtures.ts`. The navigation keeps its name "Main menu" and the button "Your account", so `support/snap.ts` masks the menu as before; the phone's bar and the person's button join its masks, because they differ by role.
- **Pictures:** new ones of the menu itself, unmasked, for one large and one flat role, the person's menu, the phone's bar and sheet, and `/settings`, in light, dark and phone. **Nearly every one of the 714 baselines changes,** since each full page shows the frame: the prep lane makes them again one project at a time on fresh databases ([slice-integration §10](../../runbooks/slice-integration.md#10-lessons)), and the review opens at least one of each kind of page in each project. No slice of an area or of Home should make pictures until this one has merged.
- **Part two:** `search` (new spec), `notifications`, `help`, `profile`, `sign-ins`, `handover` and `click-to-dial` where they meet the changed pages; the suite of point 12; the search and notice lists by keyboard; a failed read of each.
- **Weight:** the limits in `js-budget.json` are fu-page-weight's and do not rise. The menu's HTML for an Executive, 40 kB before compression today, must fall; give the figure.

### Added by the lead, 23-12-2026
1. **The one question before unsaved work is lost.** fu-settings-safety brings the guard the whole app keeps and a way for a screen to say that it holds something unsaved. The shell asks it before the company switch, a choice in the search box, voice, and Sign out; a phone's menu closes when the question is answered.
2. **Teams.** fu-teams adds `/admin/teams`: it has its line in the settings, beside team members, which the settings' own slice names People.
3. **The settings list** has three lines for the five people settings, with tabs: *Shifts, leave and holidays*, *Offices*, *Incentive rules* ([the borders page](visual-borders.md)). A line can hold several screens.
4. **The search box, the switcher and the shell's failing parts** are fu-shell-search's, which is being corrected while you begin: take it in again when it reports.
5. **The menu reads the kit's table of icons** (`packages/ui/src/icons.ts`), and `feat/vs-kit-looks` comes in here: review its corners and sizes against the drawing.

### Early check
Before any part of the frame is drawn, commit in this order and stop with `report: vs-shell early check`:
1. `apps/web/src/menu.ts` with its unit tests, and the menu each of the eleven roles gets, printed in the report.
2. `loadOwnPresences()` with its action, its suite and its `EXPLAIN (ANALYZE)`.
3. `/settings` with its guard and tests, plain, so that the lead sees who gets which line.
4. The list of files the frame will change, and any entry above that the code does not bear out.

Part two's early check: the table of kinds with its suite, and the changed notice query with its suite and plan.

### Files owned
**Part one**
- `apps/web/src/menu.ts` (new), `apps/web/src/nav.ts` (its groups and icons; no grant changes), `src/nav.test.ts`, `src/first-load.test.ts`, `src/screens/menu-access.ts`
- `apps/web/src/components/shell`, but `shell-palette.tsx`
- `apps/web/src/app/(bos)/layout.tsx`, `apps/web/src/app/(bos)/settings/page.tsx` (new), `apps/web/src/app/menu-icons.svg`
- `apps/web/src/components/theme.tsx` (the contrast as a choice of the person's menu); `apps/web/src/actions/handover.ts` (`ownPresences` only); `packages/domain/src/queries/crm/caller-profiles.ts` with its suite
- one change each: `components/calls/screen-pop.tsx`, `components/roles/role-editor.tsx`, the size of the phone's bar beside the shell's sizes in `packages/tokens/src/tokens.ts`, and the filter row's place on `/design`
- `e2e/shell.spec.ts` and the specs named above; `e2e/support/fixtures.ts`, `snap.ts`; the baselines
- `docs/08-design-system.md` §5 and its rows on the shell and the page header; the shell's keys in `en.json`

**Part two**
- `components/shell/shell-palette.tsx`, `src/screens/palette.ts`, `packages/ui/src/command-palette.tsx`
- `components/notifications`, `src/screens/notices.ts`, `src/actions/notifications.ts`, `packages/contracts/src/notifications.ts`, `packages/domain/src/queries/notifications`
- `components/help`, `src/help`, `src/screens/help.ts`, `src/actions/help.ts`, `apps/web/help/home.md`
- `app/(bos)/settings/notifications`, `app/(bos)/settings/profile`, `components/profile`
- `app/not-found.tsx`, `app/(bos)/not-found.tsx` (new, unless fu-shell-search made it), `app/error.tsx`, `app/(bos)/error.tsx`, `app/global-error.tsx`, `components/screens/failure.tsx`

### Do not touch
- **What a screen may show and to whom:** no grant, policy, command or permission changes. The menu is a courtesy; `screenAccess()` and the database stay the guard.
- **Any area's page or its title, its own back link, buttons, tabs or filters:** vs-leads, vs-sales, vs-stock, vs-projects, vs-money, vs-insight and vs-settings. The new parts wait for them in the header.
- **Home and its "Where to go" list** (vs-home), the Agent Inbox's page and Talk to Shakti's page (vs-insight), My work's page (vs-money), each settings screen (vs-settings, except the two pages named in part two).
- **The public pages** (vs-public): `app/not-found.tsx` and `app/error.tsx` are part two's, and vs-public draws neither.
- **`packages/ui` and `packages/tokens`** beyond the lines named: what the kit lacks is reported.
- **`js-budget.json`:** a new line for `/settings` alone, by the file's own rule, which needs the owner's `checks-ok`. No agent's file, `nav.ts` grant, search query or shell boundary of fu-shell-search changes.

### Review checklist
The 10/10 checklist of the visual build's page, and:
- Each role's menu against the tables above, by signing in as all eleven; a role with one grant taken away; a person of two companies with different grants.
- No screen that could be opened before is without a way in now, search not counted. Vendors for a Field Engineer is the one exception named.
- Nothing shows a screen, a count or a name to someone whose grants do not open it: the settings page's lines, the tabs, the page source.
- By keyboard alone: the menu, an area, the collapsed names, the phone's sheet, the person's menu; the focus is always in sight and comes back.
- At 320 and 360 px, with text at twice its size, with a long company name and two-digit counts: nothing overlaps, nothing is cut, no page moves sideways; a page with an action bar and a form shows its last box and its error above both bars.
- Light, dark, stronger contrast; the current line at 3:1; no colour alone.
- A second look at the picture of one page of every kind, beside the drawing.
- Weight: no limit raised, no menu table in the browser.
- Part two: no notice names what its reader may not read; every kind a role gets can be turned off; a failed part leaves the page.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-shell <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-shell blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Built beside you
| Slice | Where it stands | What it means here |
|---|---|---|
| vs-kit (`feat/vs-kit`) | being built | merges first; its parts are used, not remade |
| fu-shell-search (`fix/fu-shell-search`) | early check reported, points 2 to 8 open | merges first; owns what search, the switcher and the boundaries do |
| fu-page-weight (`fix/fu-page-weight`) | built, waits for its last runs | merges first; it adds `screens/bell.ts` and `theme-sync.tsx`, which this slice reads |
| fu-settings-safety (`fix/fu-settings-safety`) | early check reported | merges first; owns `role-editor.tsx` until then |
| fu-sales-truth, fu-hr-leave and the other `fix/fu-*` | built or in review | they change area screens only; none touches the shell |
| vs-home (`feat/vs-home`) | brief being drafted | starts after part one, beside part two; its list "Where to go" reads `nav.ts` |
| vs-leads, vs-sales, vs-stock, vs-projects, vs-money, vs-insight, vs-settings | briefs being drafted | start after part one; each takes its pages' `actions`, back links, tabs and filters into the new parts |
| vs-public, vs-print, vs-field | briefs being drafted | do not meet this slice, but for `nav.*` words on the landing page, which stay |

When this brief was written, the area slices' run files held only their outlines, so their "Files owned" could not be compared line by line: the lead checks the two profile pages against vs-settings and My work's address against vs-money.

## Report

### 23-12-2026, seat 18: early check (cloud worktree)
No frame is drawn. The menu's table, a person's own "Taking new leads" and the plain `/settings` are built; the shell on screen is unchanged. The brief names no skill, so none was loaded.

**1. The menu each role gets** (seeded grants, through `staffMenu()`; the number counts Home, pins, areas, Reports, Settings and the person)

- **Executive** (14 lines). Home; Orders, Payments due, Leads. All work: _Sales_ Leads, Calling, Converting, Messages, Customers, Quotes, Orders, Prices and items, Targets; _Stock_ Stock, Dispatch, Returns and leftovers, Stock counts, Warranty claims; _Buying_ Purchase orders, Vendors; _Projects_ Projects, Visit schedule, Papers and approvals; _Money_ Payments due, Dealer credit, Expense claims, Tally work, Job costs; _People_ Attendance, Leave to decide, Staff, Incentives, Salary sheets; _Knowledge_ Ask, Files, Playbook. Reports. Settings: Companies, Prices and tax, Message templates, Payment terms, Lenders, Pipelines and stages, Lead sources, Project steps, Checklists, Papers to collect, Team members, Roles, Shifts, leave and holidays, Offices, Incentive rules, Privacy cases, Activity log, Is everything working?, Tally, Bring in a file, Assistants.
- **General Manager** (14 lines). Home; Leads, Orders, Visit schedule. All work: _Sales_ Leads, Calling, Converting, Messages, Customers, Quotes, Orders, Prices and items, Targets; _Stock_ Stock, Dispatch, Returns and leftovers, Stock counts, Warranty claims; _Buying_ Purchase orders, Vendors; _Projects_ Projects, Visit schedule, Papers and approvals; _Money_ Payments due, Expense claims; _People_ Attendance, Leave to decide, Staff; _Knowledge_ Ask, Files, Playbook. Reports. Settings: Privacy cases, Activity log, Bring in a file, Assistants.
- **Accounts** (14 lines). Home; Payments due, Expense claims, Tally work. All work: _Sales_ Leads, Customers, Quotes, Orders, Prices and items; _Stock_ Stock, Dispatch, Returns and leftovers, Stock counts, Warranty claims; _Buying_ Purchase orders, Vendors; _Projects_ Projects, Papers and approvals; _Money_ Payments due, Dealer credit, Expense claims, Tally work, Job costs; _People_ Salary sheets; _Knowledge_ Ask, Files. Reports. Settings: Prices and tax, Activity log.
- **Project Manager** (13 lines). Home; Visit schedule, Projects, Papers and approvals. All work: _Sales_ Leads, Customers, Quotes, Orders, Prices and items; _Stock_ Stock, Dispatch, Returns and leftovers, Stock counts, Warranty claims; _Buying_ Purchase orders, Vendors; _Projects_ Projects, Visit schedule, Papers and approvals; _Money_ Expense claims; _People_ Attendance; _Knowledge_ Ask, Files. Reports.
- **Sales Team Lead** (10 lines). Home; Leads, Calling, Targets. All work: _Sales_ Leads, Calling, Converting, Messages, Customers, Quotes, Orders, Prices and items, Targets; _Money_ Payments due, Expense claims; _People_ Attendance, Leave to decide, Staff; _Knowledge_ Ask, Files. Reports.
- **Store Manager** (10 lines). Home; Customers, Converting, Quotes, Stock. All work: _Sales_ Leads, Calling, Converting, Messages, Customers, Quotes, Orders, Prices and items; _Stock_ Stock, Dispatch, Returns and leftovers, Stock counts, Warranty claims; _Buying_ Purchase orders, Vendors; _Knowledge_ Files.
- **Inventory Manager** (10 lines). Home; Dispatch, Stock, Purchase orders. All work: _Sales_ Customers, Orders, Prices and items; _Stock_ Stock, Dispatch, Returns and leftovers, Stock counts, Warranty claims; _Buying_ Purchase orders, Vendors; _Knowledge_ Ask, Files. Reports.
- **Tele-Caller (Lead Calling)** (10 lines). Home; Converting, Messages, Quotes, Orders. All work: _Sales_ Leads, Calling, Converting, Messages, Customers, Quotes, Orders, Prices and items; _Projects_ Projects; _Money_ Payments due; _Knowledge_ Files.
- **Tele-Caller (Cold Calling)** (10 lines). Home; Calling, Leads, Messages, Customers, Quotes, Orders, Prices and items, Files. No areas.
- **HR Admin** (10 lines). Home; Attendance, Leave to decide, Staff, Incentives, Salary sheets, Files. No areas. Reports. Settings: Shifts, leave and holidays, Offices, Incentive rules.
- **Field Engineer** (7 lines). Home; Projects, Customers, Orders, Papers and approvals, Files. No areas.

Every row of the brief's two tables matches the seeded grants, and the pins and the number of lines are as the brief has them. Every screen a role can open has a way in, search not counted, except vendors for a Field Engineer; `menu.test.ts` holds both, and the menu of each role. A Lead Calling caller and a Store Manager have areas; Cold Calling, HR and the Field Engineer are flat.

**2. Built**
- `apps/web/src/menu.ts`: the one table: Home, seven areas with their entries, Reports, the top bar, My work, the settings' lines, the actions and the pins. `src/screens/menu-access.ts` cuts it to a person's grants on the server (`staffMenu()`, `staffSettings()`); `components/shell/staff-menu.ts` holds what the browser may have (names of keys and addresses) and `markedEntry()`.
- `loadOwnPresences()` in `packages/domain/src/queries/crm/caller-profiles.ts`, with `ownPresences()` in `src/actions/handover.ts`.
- `/settings`: `src/app/(bos)/settings/page.tsx`, guarded by `src/screens/settings-access.ts`. Executive 21 lines for 23 screens, HR 3 for 5, General Manager 4, Accounts 2; everyone else gets the not-found screen.
- `js-budget.json`: one line for `/settings`, 183 kB (measured 174.0 plus 5 %). **It needs the owner's `checks-ok`.** No other limit changed.
- `docs/08-design-system.md` §5: two lines, on `menu.ts` and `/settings`.

**3. The plan of `loadOwnPresences()`** (`EXPLAIN (ANALYZE, BUFFERS)` as `app_user` under row-level security, 20,000 made-up rows: 5,000 people in 4 companies; removed afterwards)
Index Scan using `caller_profiles_user_entity_unique`, on the user and the companies; 4 rows. First run 12 buffers, 0.168 ms (planning 0.983 ms); second 6 buffers, 0.045 ms (planning 0.146 ms).

**4. Branches taken in,** each by a merge commit
| Branch | Commits merged | Note |
|---|---|---|
| `fix/fu-shell-search` | `b39541f9f`, `761ed06ab`, `c78192a67`, `b2e64fe29` | the last is its report *fixes* |
| `fix/fu-imports-truth` | `a75669fcd`, `526bbfeed`, `b17099fb1` | the last is its report *pictures*; it brings fu-papers |
| `feat/vs-kit` | `45d5ad000`, `3522e367a`, `ee4fbac09` | no report since; its prep runs |
| `feat/vs-kit-looks` | `718991e7c` | has not moved since |
| `main` | `04af8a9dd` | with #454 |

**Not taken in, none being a new report:** `fix/fu-shell-search` after its report (`57a5ca7bc`, its prep, which took in fu-papers), `feat/vs-kit` (`65e92a101`), and `main` `dbef41625` (#463, fu-papers), whose content is here already.

**Migration numbers.** fu-papers holds 0424 to 0428, the vendors' undo 0429, and the record search is 0430 and 0431 here, its SQL the same byte for byte. On its own branch the record search is 0429 and 0430, so whichever of the two reaches `main` second moves. This slice still adds none.

Two breaks the merges did not show as conflicts, both mended here: the search words of `design` outlived its menu entry (`palette-words.ts`), and `cn-classes.ts` did not know vs-kit-looks' `text-question`. Whoever brings vs-kit-looks and fu-shell-search together on another branch meets both.

**5. What the code does not bear out**
1. **The page's header is also drawn in the browser.** Eight client screens draw `Page` themselves (quote, order, expense claim, account, serial, warranty claim, privacy incidents, privacy case). `page.tsx` therefore cannot read `menu.ts` for the tabs and the settings' list; I plan to have the layout hand the cut-down menu over by a context.
2. **Three settings have no page to point at:** "Call results and scores" and "Referral partners" (vs-settings), and Teams (`/admin/teams`, fu-teams). A line needs a `nav.ts` id, so each comes with its own slice.
3. **Purchase orders and Vendors get no header tabs.** `procurement-tabs.tsx` already draws them, and both would show.
4. **`/settings/profile` and `/settings/notifications` start with the settings' address** but are the person's own, so they mark nothing in the menu.
5. **Walk-in has no link on Leads today.** The brief calls it an action reached from Leads; today it is reached from the side menu, Home's shortcuts and search. Once the menu loses it, Leads' header must carry it, in the frame's own slice or in vs-leads: please say which.
6. **"Prices and tax" opens a page of tax rates alone.** The name promises more than the page holds until vs-settings.
7. **`fix/fu-settings-safety` is still open,** so its question before unsaved work and the one line in `role-editor.tsx` wait.
8. **Four more specs name the old shell** than the brief lists: `deferred-menus`, `profile`, `shadow-pack` and `shell`, which exists already.
9. For a person of several companies in All companies, the role is the one with the fewest grants and the grants are those held in every company (`resolve-principal.ts`), so the pins follow that role.

**6. Entries whose page has another title** (each is its area's to change)
- Menu: Prices and items (Price lists, Catalogue); Stock (Inventory overview); Returns and leftovers (Returns, Leftover stock); Vendors (Procurement); Papers and approvals (Documents to check, Subsidy approvals, CMC register); Payments due (Payments due by age); Tally work (Reconciliation, Tally checks, Month-end stock check); Attendance (Team attendance); Leave to decide (Leave); Staff (People); Salary sheets (Salary sheet for the CA); Ask (Ask the Business); Files (Knowledge); My work (Leave).
- Settings: Prices and tax (Tax rates); Message templates (WhatsApp templates); Pipelines and stages (Pipelines and call outcomes); Checklists (Quality checklists); Papers to collect (Document requirements); Privacy cases (Privacy); Is everything working? (Integration health); Tally (Tally connector); Bring in a file (Imports); Assistants (Agents).

**7. The files the frame will change**
- `components/shell`: `app-shell`, `sidebar-nav`, `phone-menu`, `profile-menu`, `company-switcher`, `deferred-menus`, `menu-triggers`, the menu's icons, `nav-entries`, `nav-entry`, `page`; new: the phone's bar, the header's tabs, the settings' side list, `list-filters`.
- `app/(bos)/layout.tsx`, `nav.ts` (icons and groups; `more` has been empty since `/design` left), `app/menu-icons.svg`, `components/theme.tsx`, `/design`, the shell's keys in `en.json`, `docs/08-design-system.md` §5.
- One change each: `components/calls/screen-pop.tsx`, `components/roles/role-editor.tsx`, `packages/tokens/src/tokens.ts`.
- `e2e/support/fixtures.ts`, `snap.ts`, the brief's specs with the four above, and the baselines. `Page` is used by 134 files, and 32 pages pass `actions`.

**8. Tests and checks**
`7c37eab29` is the tree with every branch above; `f298a5c94` and `6c4769579` are before the last merge.

| Check | Run on | Result |
|---|---|---|
| `pnpm typecheck`, whole | `7c37eab29` | 12 of 12 |
| `pnpm test` | `7c37eab29` | 12 of 12: web 2,291 (1 skipped), domain 4,297, contracts 381, ui 216, tokens 210, db 208, the rest passed |
| `pnpm build`, `js-budget` | `7c37eab29` | built; every page within its limit (138 pages) |
| `pnpm format:check`, copy lint, `db:generate` | `7c37eab29` | clean, clean, no change |
| `pnpm lint`, whole | `7c37eab29` | clean |
| `pnpm test:security`, whole | `f298a5c94` | db 3,616, domain 2,879, web 817 passed, 3 skipped (none of them mine) |
| Journeys, "the list of the settings", in the three projects | `6c4769579` | 34 passed: 15 of them this list's, the rest signing in |

**The security suite has not run on the final tree.** The slot's database holds the undo and the record search under their old numbers with later times than fu-papers' migrations, so the migrator would pass over fu-papers'. **It needs a fresh database on 54331 before the next lane.** Nothing of mine changed between the suite's run and the last merge but classes on `/settings`, a word list, a weight limit, a journey and documents.

**Tests added:** `menu.test.ts`; `settings/page.test.tsx`; `apps/web/tests/settings-page.test.ts` (8); `apps/web/tests/own-presences.test.ts` (2); `packages/domain/tests/queries/own-presences.test.ts` (5) and a line in `reader-parity`; five journeys in `shell.spec.ts`, run in three projects; `menu.ts` kept out of the browser in `first-load.test.ts` and `nav-entries.test.ts`.

**Found by the checks and mended:** a corner class on `/settings` that the short table does not know; the search words of `design`; a lint error of fu-shell-search's, mended by its own `c78192a67`.

**Not run:** the other journeys and the pictures, which need a fresh database too; the shell on screen has not changed. So the merged branches' own journeys (the dispatch gates among them) were not run on this branch. `/settings` was seen by the journeys and axe, not by eye.

**9. Decided here, for the lead to confirm**
- The settings' names and their one-line descriptions are a message group of their own, `settingsList`, that never reaches the browser.
- The settings' list uses the drawing's names at once, as the menu does.
- Buying's two entries ask for `inventory.stock.read` for the company beside the screen's own grant, as the brief says; that is a rule of the menu and changes no grant.
- The journey for `/settings` stands in `shell.spec.ts`, with no picture, since the page is not drawn yet.

### 23-12-2026, seat 18, lane 692: done (cloud worktree)
Part one, points 2 to 9, is built: the frame of every staff page. The brief names no skill, so none was loaded.

**1. What a person sees now**
- **The menu:** at most 14 lines, by the person's grants: the pins, the areas with one open at a time, Reports; Settings and the person at the foot, always in sight. Folded, each icon says its name on the pointer and on the keyboard's focus.
- **The top bar:** the company, search, Talk to Shakti, the Agent Inbox, the notices, Help. A person of one company reads its name, with no button.
- **The phone:** a bar at the foot with Home, up to three daily screens and Menu, which opens the whole menu as a sheet.
- **The person's menu:** taking new leads for each company in view, My work, Notification settings, Password and devices, light or dark, stronger contrast, Sign out.
- **The page's header:** places for the way back, a badge, one main button, one other and More; on a phone they stand in a bar above the phone's. An entry of several screens shows them as tabs. Leads and its board carry Add lead and Walk-in customer.
- **The settings:** `/settings` in one to three columns; from 1536 px (1280 until lane 809) the same list stands beside each setting, and below that the header leads back to it.
- **The filter row** (`list-filters.tsx`) is shown on `/design?view=parts`; no list uses it yet.
- **Unsaved work:** the company list, a choice in the search box and Sign out ask first (`components/shell/leave-page.ts` over fu-settings-safety's `askBeforeLeaving()`). The phone's sheet closes for the question. If the server does not answer, the page and its changes stay and are asked about again. Voice leaves its own page by a full load, which the guard's question to the browser covers.

**2. Files beside the brief's list**
- `packages/tokens/src/tokens.ts` and `css.ts`: the menu 232 px, folded 56, the top bar 52, the phone's bar 60. `packages/ui/src/cn-classes.ts`: `phone-bar` and `rounded-tl`.
- `globals.css`: room for the bars when something is brought into sight, and a message that can be answered over an open sheet.
- `components/leads/header-actions.tsx` with the two Leads pages (the lead's answer 5).
- `help/general.md` and the words of the sign-in-attempts mail, which told people to press a button that has moved.
- `nav.ts` lost `group`; `sidebar-nav.tsx` and the companies' coloured dots are gone.
- The logo in the menu is drawn from the icon sprite, so its outlines are on no page's script; a test holds them equal to `Logo`'s.
- Specs that came with the merges and named the old phone menu: `leave-guard`, `expenses`.

**3. Mended on the way**
- Two quick filters undid each other, and fast typing lost letters (found by the new journey, before any list uses the row).
- The company change and Sign out handled no lost answer; now a message says so and the page stays.
- A message over the phone's sheet could not be pressed, and the phone's menu did not give the focus back.
- The search box gave the focus back to nothing when it closed (`packages/ui/src/command-palette.tsx`, part two's file: this one mend only).
- A date broke at its hyphens in a narrow column, as in the Activity log beside the settings list; now only the time goes below it (`components/date-time.tsx`).
- `/leads` was over its HTML limit for a tele-caller. The limit stays; the page sends fewer words: only the names in the person's own menu (`menuWords()`), the sign-in forms' words on the profile page alone, and the words of the board and the two lead forms on their own pages (`PAGE_WORDS`).

**4. Beside the drawing**

Seen by eye, each at 1280 or 1360 px and on a phone of 400 px:
- **Orders, Stock, Leads, the board and `/settings`** as an Executive or a Team Lead, light and dark; **a flat menu** as a tele-caller, light and dark, and as a Field Engineer on the phone.
- **The menu** open, folded with its hover name, and on a low screen; the phone's sheet; the company list; the person's menu of an Executive, a tele-caller and a Store Manager.
- **The settings** beside Shifts, Offices (1100 px, with the way back), the Activity log, Roles and the role editor.
- **The strained states:** 320 px; text at twice its size at 320, 400 px and on the desktop; a long company name with 99+ waiting; a long person's name; stronger contrast in light and dark; no signal while the company list and the person's menu open; the question before unsaved work, over the phone's sheet.

| Differs from the drawing | Why |
|---|---|
| The current line has a ring of the strong border | the brief asks for 3:1; the drawing's dark one is fainter |
| Settings and the person stand at the foot, always in sight | the brief's point 2 |
| Collapse menu is kept | the brief: the wide lists need the room |
| Taking new leads is a menu item with "On" or "Off" in words, one for each company | a menu may hold only menu items, so the item itself is ticked; the product keeps the answer for each company |
| No line "the order stays open" in the company list | it would be untrue for a record of another company |
| The words of the search box are fu-shell-search's | part two's |
| The phone bar's names are 12 px, at most 3.75 % of the screen's width | with doubled text they stay whole at 320 px |
| The bar's current place has a line at its top | the colour alone would say it |
| A count stands at the icon's corner in the top bar | the brief's F20: beside the icon's edge, not over it |
| The settings list stands beside a page from 1536 px, and not on a laptop of 1280 | the lead's answer to M3: three tables did not fit beside it |
| The page keeps its own title beside the settings list | the lead's answer 6, until vs-settings |
| Hubs and bins, and Who takes leads, are not in the settings | no such screens yet; each line comes with its slice (the lead's answer 2). Teams' line comes with fu-teams |
| At 320 px with doubled text the company shows as its icon | its name is in the button's words and in the list |

**5. The 10/10 checklist**

| Point | |
|---|---|
| 1 Tokens and parts | the kit's parts and tokens; four sizes added to the tokens. No value of its own but the phone bar's 3.75 % |
| 2 Layout | one frame and one page header; `/settings` is the settings kind |
| 3 Actions | the header's places; the phone's bar for them |
| 4 Menu | each role's menu as the lead confirmed it; every screen has a way in |
| 5 Words and states | copy-lint clean; loading, failed and empty seen |
| 6 Accessibility | axe on each state of `shell.spec.ts`, targets of 44 px on the phone, focus back after every part that closes; nothing is dragged |
| 7 Weight | 138 pages within their limits. **`/settings` is a new page and has a new line, 183 kB, by the file's own rule: it needs the owner's `checks-ok`.** No other limit rose. Lighthouse was not run here, where it is not installed; it passed in GitHub's run on `1a6af3410` or the tip then |
| 8 Journeys | `shell.spec.ts`. **The pictures are the prep's**, so the ones on the branch are out of date |
| 9 Drawing | section 4 |
| 10 Critique | the skill is not in this session, so by the audit's nine questions, and by the builder's own eyes: 9. What keeps it from 10: seven areas read long for an Executive until Home leads the day; the pages inside the frame still have their old headers; the filter row has no list yet |

**6. Weight**
- The menu's HTML for an Executive: 14.7 kB before compression, 40 kB before the slice.
- `/leads` for a tele-caller, right after the seed and before any journey: **48.1 kB** with 16 leads (limit 55).
- **Open: it grows with the leads.** With about 42 it weighed 55.7 kB, over the limit, so a full first page of 50 does not fit. The limit's own reason says it leaves room for one. The table's rows are drawn twice, as a table and as cards, and the list's data is sent beside them; and the 955 error sentences are 27 kB of every staff page. Both were so before this slice, which made the page lighter. A follow-up for the lead: send the error sentences only when one is needed.

**7. Decisions the brief did not settle**
- `/leads` pages: the words of one page alone are sent by that page, and `addWords()` joins them to the group its layout sent.
- Whoever holds `audit.read` or `help.feedback.read` gets the names of all screens, since those lists name any screen.
- fu-settings-safety was taken in at `e2886ba98`, because it mends the sign-in page's weight and the focus after leaving a claim. Later it pushed `be79ba89e` (how the page hears Back first), which is **not** taken in.
- `main` was last taken in at `809114a64`. **`main` after that (`e5d2ea37d`, #472, and since then `e3b147768`, #474) is left to the prep.**
  - `e5d2ea37d` conflicts in `docs/08-design-system.md`, `packages/ui/src/cn-classes.ts` and `tools/copy-lint/copy-lint.config.json`.
  - `e3b147768` adds `apps/web/messages/en.json`, `docs/05-database.md`, and `page.tsx` and `parts-gallery.tsx` of `/design`.
- Found, not mine: on Offices the company select's arrow stands far from its box (vs-settings).
- Early in the lane I once stopped servers by name rather than by process id. I did not look first whether another app was running in the VM; since then I stop my own by id.

**8. Checks**

| Check | Result |
|---|---|
| `pnpm test:security`, whole, on a fresh database, on `b92c5aeac` | db 3,799, domain 3,007, web 832 passed; 3 skipped (none of them mine) |
| `/leads` on the fresh seed | 48.1 kB, limit 55 |
| `pnpm build` and `js-budget`, on `a3009bc80` | 138 pages within their limits |
| `pnpm test`, on `581a048c3` | 12 of 12 tasks; web 2,656 passed and 1 skipped, ui 216 passed |
| The phone's journeys, whole, on a fresh seed | 528 passed, 38 skipped (other sizes' own), 10 failed: 9 of `leave-guard` and 1 of `shell`, all in how the test went, not in the app. Mended; both files pass whole |
| The desktop-light journeys, whole, on the fresh seed before, on `4c5742eee` | 559 passed, 11 skipped, 6 failed; each mended and passed since, `/leads` among them on the fresh seed |
| The desktop-dark journeys, whole, on a fresh seed | 534 passed, 41 skipped, 1 passed at its second try: `shell`'s unsaved changes, where the spec's own locator was loose. Mended: that case passed 15 of 15 without a second try, five in each project |
| `shell.spec.ts`, whole, again on desktop light and dark | passes |
| The dispatch journeys the seat asked about | pass on a fresh seed, in the three projects |
| `pnpm test:security`, the web part again, on `744b4c0aa` (the database the phone's journeys had used) | 832 passed, 3 skipped. The db and domain parts were not run again: nothing under `packages/db`, `packages/domain` or `packages/contracts` changed after their run |
| `pnpm typecheck`, `pnpm lint` (whole), `pnpm format:check`, `pnpm copy-lint`, on `581a048c3` | clean. After it only `shell.spec.ts` and this file changed; that spec was linted, type-checked and formatted by itself |
| `check-doc-links.py` | one finding, `main`'s: no document names `docs/runs/phase7/vs-kit.md`. This line now does, so the check passes with it |

### 24-12-2026, the lead: GitHub's run on `1a6af3410` or the tip then

Run [51442941327](https://github.com/techaust/shakti_prime/actions/runs/51442941327): lint, types, unit tests, the three suites, the build, the weights and Lighthouse pass. In the journeys about 450 pictures differ, as they must with a new frame: the preparation makes them. What is no picture:
- **On the phone, nine cases of `leave-guard.spec.ts`** run out of time (Back pressed again and again; Back after Escape; two quick Backs; a role put back; no Navigation API; no signal; a link in the phone's menu; Call outcomes; Lead score). If `bc7849e0a` mends them, say so with the run of that file in the three projects; else mend them first: it is how unsaved work is kept.
- Twice on a second try, so by order or time: `stock-counts.spec.ts:52` (started for a hub) in all three, `visits.spec.ts:32` (books a visit) on the desktop. Look whether the first try failed for its picture alone.

### 24-12-2026, seat 18: answers to the lead's two points
1. **`leave-guard.spec.ts` on the phone:** `bc7849e0a` mends the nine cases. The fault was the spec's: on a phone the way from one setting to another goes by the list of settings, where a name has its explanation after it, and that list is then the page before. The app asked as it should. The whole file now passes in the three projects: 29 on the phone and 28 on desktop light (each with its sign-ins), and inside the whole dark run.
2. **`stock-counts:52` and `visits:32`** are no fault of their own, by my reading of GitHub's log:
   - On the desktops the first try of both passed. A later case of the same file failed for its picture, the whole serial group was repeated, and the repeat met a count already started and a visit already booked.
   - On the phone `stock-counts:52` went the same way, and `visits:32` failed for its own picture.
   - Both passed at the first try in my runs, but those leave the pictures out. **So only the prep's new pictures can confirm this.**

**Open: the weight of `/leads`.** 48.1 kB with 16 leads, right after the seed; 55.7 kB with about 42; the limit is 55. No limit was raised.

**The web part of the security suite** ran again on the last code on a used database, the one the phone's journeys had filled, and not on a fresh one.

### 24-12-2026, seat 18, lane 798: fixes (cloud worktree)
The 14 findings of seat 11's review are mended. The code is in `f903797ea` and `2ccb412fd`. Merges taken in: `ec638ccc1` (seat 11's review, `800f01d67`) and `8a034c0b2` (seat 12's review, `370720265`); each changed this file alone. Lane 809 mends seat 12's findings next.

| # | What changed | The test, and how it was seen to fail |
|---|---|---|
| 1 | Nothing new: `bc7849e0a`, `744b4c0aa` and `ab80698c7` had mended it before this lane; the review read `bf9e771aa`. (b) is "Back pressed again and again" and "two quick Backs", which now end on Settings on a phone (`beforeRoles()`) | the whole of `leave-guard` and `shell.spec.ts:949` pass on the phone; the failures are the review's own and GitHub's |
| 2 | `list-filters.tsx`: a choice is kept until the address that carries it has arrived (`useOptimistic` inside the navigation's transition), and one that takes the last back is still asked for | new journey, each read 0.8 s late: pressed on and off, typed and cleared, and "Clear them" soon after typing. Before: the address ended on `mine=1` |
| 3 | `profile-menu.tsx`: the three lines go through `onSelect` and `leavePage()`, as Sign out. They are items now, not links, so they no longer open in a new tab | the journey of unsaved changes asks from all three. Before: the menu stayed, and the focus could not come back to the person's button |
| 4 | `form-page.tsx`, new: `FormPage` with the badge, `save`, `cancel` and `changes`. The header stays from 768 px; on a phone the count stands over the two buttons in the bar at the foot. `stays` is gone from `Page`. `/design?view=form` shows it with 30 boxes. Its words are the group `formPage`, sent to `/design` alone | three new journeys in `design.spec.ts`, with axe, in the three projects. New, so there was nothing to fail before |
| 5 | `FormPage` measures its header and its bar, and `globals.css` keeps that room | a walk of the 30 boxes by Tab and Shift+Tab, with the title as it is and with one of several lines. With the old fixed room it failed on the wide screen: 10 boxes hidden. The phone passed with it, since its bar was as tall as the room kept |
| 6 | `page.tsx`: a place counts only when it has something to draw, for the description and `actions` too | `page.test.tsx`, new: failed on the old `Page` |
| 7 | `screen-pop.tsx`: `leavePage()` round "Add as new lead" | new journey in `screen-pop.spec.ts`: failed with the call taken out of the built page (no question came) |
| 8 | `project-handover.spec.ts` opens Papers and approvals and looks for the tab of the CMC register | the Field Engineer finds no tabs there; the Project Manager, by the same steps, finds the register and opens it, so the count can fail |
| 9 | `menuWords()` always cuts the names to the screens the person may open; the Activity log's page alone gets them all (`help/screen-names.ts`) | `menu-words.test.ts`, for every role: failed on the old code (a General Manager got 73 names, not 47) |
| 10 | `listNotices` gives a feedback's screen name and address; the panel and `noticeHref` no longer take in the help registry | `first-load.test.ts` follows the bell's panel and the Activity log's sheet: failed on the old panel, which reached `nav.ts` |
| 11 | `border-strong` in light is measured against the ground: `#89888B` for `#908F92`, and `#6D6D6F` for `#747376` with stronger contrast. Every box's outline is that shade darker, so every light picture with a box changes | the pair in `contrast.test.ts`: failed at 2.93 (needs 3) and 4.29 (needs 4.5); also on `/design` |
| 12 | "Clear them" gives the keyboard's place to the row's first control | the filter journey: the box was not focused before |
| 13 | `ListFilters` takes `startsOver`, the names a choice takes off the address | `list-filter-address.test.ts`: failed on the old function |
| 14 | §5 of the design system (and a line for `FormPage`), 0445 in `docs/05-database.md`, `errors.session_is_current`, the sign-off pack; also `wireframe-review.md` line 22, which had the same old profile menu | words, checked by copy-lint and the link check |

**The question before unsaved work** already came before a change of company, a search result, voice and the rest; 3 and 7 were the ways that missed. The shell uses only `askBeforeLeaving()`, so fix/fu-settings-safety can change the guard behind it.

**Checks,** on `2ccb412fd`: typecheck of `web`, the whole lint, `format:check`, copy-lint and the document links clean; unit tests `web` 2,659 passed and 1 skipped, `tokens` 214 passed; the build, and 138 pages within limits, none raised (`/design` 231.9 kB of 243); `web`'s `tests/notifications.test.ts` 18 passed on the used database.
- **Journeys,** the three projects side by side: `shell`, `leave-guard`, `design`, `screen-pop`, `help`, `notifications`, `admin`, `profile` and `project-handover`: 313 passed, 30 skipped, 3 failed.
- Two of the three are `project-handover.spec.ts:57`, which completes the seed's project once: it had passed in an earlier run on this database, in both projects. "lists the contracts due" uses up its row the same way, so I left it out of this run.
- The third is `shell.spec.ts:888` on the phone: the store manager's switch changed under it. It passed three times alone. Lane 809 found the cause and mended it.

**Not run:** the rest of the security suite and the other journeys. The pictures are the prep's, with one new one, `design-form`.

**Open**
- `/leads` still goes over 55 kB with about 42 leads or more.
- `/settings` in `js-budget.json` needs the owner's `checks-ok`.
- `main` after `809114a64` is left to the prep.
- The Help panel still fetches `nav.ts` when it is opened. No finding asks for it, and I left it.

### 24-12-2026, seat 18, lane 809: second fixes (cloud worktree)
M1 to M4 and L1 to L9 of seat 12's review are mended. The code is in `32872b0ca`, `5e9c4fa72`, `d927f53de`, `da0a4eb8e` and `5f40a1639`. No other seat's commit came after `370720265`, which `8a034c0b2` took in. The journeys were written first and run against the build of lane 798, where each failed, unless the row says otherwise.

| | What changed | Its test |
|---|---|---|
| M1 | `phone-menu.tsx`: the sheet starts at its first link, Home | the menu opened by Enter on a phone. Before: Home had no focus |
| M2 | `globals.css`: in a device's own contrast theme only the marked line keeps a border, in `Highlight`: the menu, the phone's bar, the tabs and the settings' list | reads which lines have a border one can see. Before: every line of the menu and of the bar |
| M3 | The list stands beside a setting from 1536 px (a new step, `2xl`, in the tokens); below that the header leads back | hidden at 1280 and 1535, there at 1536. Before: there at 1280. `leave-guard` now sets 1536 px on a wide screen, so that it still leaves by that list |
| M4 | `page.tsx`: below 480 px of height the buttons stand in the page, and so do a form's header and count | 320 × 256 and 740 × 400: the bar moves with the page. Before: fixed |
| L1 | Done by 798, `f903797ea`, for the ground. The list of the settings lies on `--surface-2`, so that pair is tested too; dark with stronger contrast missed it, and its line is now `#88878B` for `#818185` | `contrast.test.ts`: the new pair failed in dark at high contrast |
| L2 | `deferred-menus.tsx`: the theme is forgotten once the sign-out has answered | a step in `profile.spec.ts`. It failed with the old order put back into the built page |
| L3 | `open-help.ts`, `help-button.tsx`: help opened from the phone's menu gives the focus back to Menu | in M1's journey, after the point where the old build stopped, so not seen to fail by itself |
| L4 | Done by 798, `f903797ea` (finding 3) | the journey of unsaved changes |
| L5 | `app-shell.tsx`, `menu-triggers.tsx`: the key, the arrow and the words of the search box go where there is no room | text at twice its size. Before: the key showed at 1280 px, and at 400 px the arrow stood 14 px past its button |
| L6 | The logo's ring stands inside | `-2px` asked of the logo and of the menu's Home. Before: `2px` |
| L7 | `page-actions.test.ts` reads `components/` too; the review's ten screens are listed, and the list only gets shorter | with an empty list it named those ten |
| L8 | `errors.document_request_no_template` says Message templates; three sentences that named Integration health, and 12 links in the help and the role guides, name what the menu names. Pages' titles are untouched | `help/ways.test.ts`, new: 12 links and one sentence failed |
| L9 | The person's button is marked on My work, the profile and the notification settings; the Agent Inbox and Talk to Shakti on their own pages | a journey for the Inbox, the profile and the notification settings, and one for My work as a Store Manager. Before: no mark on the Inbox, where the journey stopped. Talk to Shakti's mark has no journey |

**Found on the way**
- **A focus ring could not be drawn inside its part anywhere.** The rule for the ring in `globals.css` stood outside the layers, so it beat every `-outline-offset-2`: the menu's lines, the phone's bar and the kit's tabs had asked for it in vain. The offset is in the base layer now, and those rings stand inside.
- **`shell.spec.ts:888`, the journey that failed once in lane 798:** two journeys of the phone used the same Store Manager, one of them turning the switch the other reads. They can run at the same time in CI too. The one that only reads is a tele-caller now. The cause is by reading; it has passed in each run since.

**Checks,** on `5f40a1639`, for both lanes
- The whole typecheck, the whole lint, `format:check`, copy-lint and the document links are clean. Every workspace's unit tests pass (`web` 2,661 and 1 skipped, `tokens` 218, `ui` 216, `domain` 4,302, `db` 240).
- The build, and 138 pages within limits, none raised.
- `shell`, `leave-guard` and `design` in the three projects: 238 passed, 27 skipped, none failed.
- On `da0a4eb8e`, before the last colour and a test's own line: the same three with `profile`, `screen-pop` and `help`: 279 passed, 31 skipped.
- On `5e9c4fa72`: `roles`, `settings-safety`, `pipelines`, `admin`, `notifications`, `purchase-orders` and `procurement` with `leave-guard`, light and dark: 158 passed, 3 skipped.
- `web`'s `tests/notifications.test.ts`: 18 passed. The database had been used by the journeys before.
- **By eye:** Leads at 320 × 256, 740 × 400, 320 and 400 px, and at 1280 and 400 with double text; the form in a low window; Companies at 1536 px and the assistants at 1440; the marks; the rings; the contrast theme.

**Not run:** the rest of the security suite (no command, policy or migration changed), the journeys not named above, and no journey on a fresh database after the first. The pictures are the prep's: the outlines, the rings, the marks and the width of the settings change many.

**Left alone,** as the lead ruled: M5, M6, M7, M8, L10 and L11. L12 is each area's. The open points of lane 798 stand.

### 24-12-2026, seat 18, lane 834: on the line (cloud worktree)
`origin/fix/fu-customers-across` is taken in by merge commits: `47f821d6e` (`1176427af`), and its two later test commits, `b2c2f987a` (`e9184b407`), without a conflict. `packages/db` is equal to theirs, so no migration is this branch's.

**The clashes.** The lead's twelve, and one more, `tools/copy-lint/copy-lint.config.json`.

| File | Settled |
|---|---|
| `e2e/design.spec.ts` | both sides whole |
| `en.json` | both whole (`merge-json.py`): no key was changed by both; every key was compared with both sides afterwards |
| `design/page.tsx` | four views under one address: colours, parts, more parts, form |
| `parts-gallery.tsx` | their `Shelf` from its own file, our `ListFilters` |
| `profile-menu.tsx` | our items; every failure said by `useSayError()` |
| `use-company-switch.ts` | our question before leaving, their lost answer (`connection_lost`) and wait for the sentence |
| `i18n/add-messages.tsx` | our joining of groups, which also joins a page's own error sentences to the short set |
| `i18n/client-messages.tsx` | their sentences and `auth` groups first, then our cut to the names this person can meet; `PageErrorSentences` and `PageMessages` both |
| `client-namespaces.test.ts` | their `pattern` in place of our `parts`; the cases of both |
| `nav.ts` | our icons and no groups; their notes; the catalogue by `anyOf`; Teams with our Settings icon |
| `docs/08-design-system.md` | our rows, with their third view of `/design` and their rule on classes no token makes |
| `reader-parity.test.ts` | the readers of both |
| `copy-lint.config.json` | theirs: its list of button keys holds all of ours |

**What no conflict showed.**
- Teams has its line in the settings, "Teams: Who leads which callers", beside Team members, for the Executive alone (`menu.test.ts`: 24 screens in place of 23), with words for the search.
- Our own readers of `errors.*` moved to `useSayError()`: the sign-out, the person's menu, taking new leads, the company switcher. `useContrastChoice` now hands on the key alone. `use-error-words.ts` is the only file that reads the group.
- `instrumentation-client.ts`, `history-first.ts` and `app/providers.tsx` are theirs to the letter, and `leaveGuard` stands nowhere.
- Two pages new since then did not keep the header's rules. Teams drew Add a team in the page's body: it is the header's main button now. The order without prices handed over its way back as a button (`actions`): it has the way back above the title and its state beside it, as `/design` shows them. Neither joined the list of pages still to move.
- The list of reads over several companies (`several-company-reads.ts`, new on their side) lacked our `ownPresences`: it stands under "own rows", beside `ownPresence`.

**The weight.** After the merge eleven pages were over their limit in `js-budget.json` by 0.1 to 1.1 kB: both sides had added to the shell. No limit moved. The shell gives the weight back instead, 1.4 to 2.2 kB on a staff page: its eleven own icons (search, bell, Help, Talk and the rest) come from the sprite the menu's lines already use, and what signing out and changing the company do loads with the menu each stands in. All 139 pages are within their limits; the least room is 0.6 kB, on `/calling`. The lines of `/settings` (177.8 of 183) and `/admin/teams` (208.2 of 210) both stay.

`/leads` for a tele-caller, compressed, limit 55 kB: **20.3 kB** on the fresh seed with 16 leads, **29.0 kB** with a full page of 50. The open point of lanes 692 and 798 is closed.

**What the journeys showed,** which no conflict did:
- A press whose answer got lost reads "The answer did not arrive" since fu-error-words, also from the shell: three journeys waited for the older words.
- The list of the settings has 22 lines for the Executive.
- `purchase-orders.spec.ts` changes the company of an order not saved, and then the top bar's. The shell asks about unsaved work before a change of company, so the journey now answers it. The page does as before.

**Checks,** on the last commit before this report. The build is of `7a9ccdd53`: what came after it changes journeys, pictures, this file and one comment.

| Check | Result |
|---|---|
| Typecheck, the whole lint, `format:check`, copy lint | clean |
| Unit tests, none from the cache | web 3,160 and 1 skipped, domain 4,432, contracts 382, ui 253, db 240, tokens 218, tally-connector 148 and 1 skipped, voice-agent 71, voice 51, copy-lint 20: all pass |
| `several-company-reads`, `reader-parity`, `own-presences` on Postgres | 23 pass; the rest of the security suites was not run here, since no schema, policy or query changed on this branch beside them: GitHub runs them |
| Build and `js-budget` | 139 pages within their limits |
| Journeys, `desktop-light`, fresh database | the whole suite, not only the seven asked for: 644 passed, 12 skipped, 5 failed for the three reasons above; the five pass since |
| Document links | one false alarm, theirs: `fu-label-files.md` names the branch of the status documents, which reads like a folder |

Journeys on a phone, fresh database (shell, teams, orders without prices, leave-guard, public, profile, purchase orders): 121 passed, 7 skipped.

**Pictures.** `design-form` in its three projects, each on a fresh database, made and then compared (20 passed each time), and looked at: the four views, the way back, the state, Undo and Save, and the week's boxes stand as built. No other picture is changed here; the rest are the lead's.

Making them showed a fault in every picture of a staff page: the counts of the bell and the Agent Inbox stand past the edge of their buttons, so a sliver of the number stood beside the mask, and it changes from run to run. `snap.css` leaves the counts out now. The lead's run on this commit has it.

**Open.**
- The pictures of the whole app, the lead's.
- `/settings` and `/admin/teams` have lines of their own in `js-budget.json`: they need the owner's `checks-ok`.
- `/calling` has 0.6 kB of room and eight more pages 1.0 to 1.3, so an area that adds to one of them must give weight back.

### 24-12-2026, the lead: the pictures, after two of GitHub's runs

Taken from the runs, each looked at: 439 and then 104. `main` to #479 is in. For the seat, on fresh databases in the Linux image:
- **New, so GitHub cannot make them:** `menu-executive`, `menu-tele-caller`, `person-menu`, `settings` in the three projects, and `phone-bar` on the phone (`shell.spec.ts:668`, `:680`, `:942`, `:1368`, `:715`).
- **`stock-valuation-month` holds the message that something was saved** (a green edge over its first line on the phone, a line at its foot on the computer): the journey waits until it has gone, then the picture. Look for others of the kind among the element pictures.
- **`project-documents`** (`document-collection.spec.ts:48`) failed again in dark and on the phone with no new picture: see whether it stands still.
- `support/parts.ts` no longer reads folders that change under it; `settings-page.test.ts` knows Teams; the letter after wrong passwords names the menu as it now is.

### 24-12-2026, seat 18, lane 896: the last pictures (cloud worktree)

**Sixteen pictures,** made in the Linux image one project at a time, each on a fresh database, compared on a second one with nothing changed, and each opened:
- `menu-executive`: the four daily screens, "All work" with its areas, Stock open at Stock counts, Reports, and Settings at the foot; on the phone also Talk to Shakti, Help for this screen and the person.
- `menu-tele-caller`: one list of nine screens, Customers marked; on the phone Help and the person under it.
- `person-menu`: the name and role, the four companies' new leads, the three pages, light or dark, stronger contrast, Sign out.
- `settings`: the six groups, in three columns on the computer and one on the phone.
- `phone-bar` (phone): Home marked, Orders, Payments, Leads, Menu.
- `stock-valuation-month`, made again in the three projects: the month, its figures and its two versions, with no message over them. On the phone its last row still touches the bar at the foot, one pixel, as before.

**The menu's picture was as long as the page behind it** (1,857 pixels for the Executive on the phone, 6,191 for the tele-caller, whose page is the list of customers), so it would have changed with every customer another journey adds. The menu is as tall as any screen, and `snap()` made the screen as tall as the page. A picture with a `screenHeight` keeps that height now, and the two menus are taken at 1,200. The four other pictures with a `screenHeight` are shorter than theirs, so nothing changes for them.

**What did not stand still.**
- `stock-valuation-month`: the picture came right after "The stock check is corrected", whose message stays four seconds. The journey waits until it has gone (`savedMessagesGone()` in `support/snap.ts`, the wait the loans journey has).
- `project-documents` stands still. In run 51536677895 it passed, then `documents-to-check`, the next test of the file, was out of date; the file runs one test after the other, so all of it ran again on the same database, where the first try had already asked the customer today. The tab then showed today's ask, and a second ask is refused, so no later try could pass. The journey pictures the tab and asks only while the ask is the seed's of 1 April; the refusal is checked every time. The picture is unchanged.

| Test | Each of the three projects |
|---|---|
| `stock-valuation.spec.ts:35` | made once, then compared on 4 fresh databases: 4 of 4 |
| `document-collection.spec.ts:48` | 5 of 5 on fresh databases with the picture, then 5 of 5 on one where the ask was already made |

**Other element pictures.** Of the 764 pictures on the branch, only `stock-valuation-month` held a message (searched by the message's colours, then the dialogs looked at). Twelve more could: they come within seconds of a saved message on the same page, and wait now: `stock-move-dialog`, `stock-reverse-dialog`, `project-hold-dialog`, `privacy-erase-dialog`, `quote-send-dialog`, `reconciliation-waiting-receipt`, `salary-sheet-versions`, `tally-read-again-row`, and the warranty dialogs identify, replace, rma and settle.

**Nine pictures changed that this lane does not commit,** since it was asked for no others. All nine are out of date, none is a fault: a journey stops at its first picture that differs, so GitHub's two runs never reached them, and its next run will fail on them.
- Phone: `warranty-identify-dialog`, `warranty-replace-dialog`, `warranty-rma-dialog`, `warranty-settle-dialog`, `stock-reverse-dialog` ("Cancel" is now "Not now", and the labels are larger).
- `salary-sheet-versions` in the three projects: the label breaks over two lines on the phone; on the computer the table is one pixel narrower, and in light the row is no longer lit under the pointer, which this lane's wait moves away.
- `documents-to-check` in light still shows the frame from before this slice.

By the same reading, 33 more pictures, not run here, stand after one that the second run replaced and were in neither run, so some or all of them may be out of date too: `stock-hubs` (dark, phone), `order-builder`, `dealer-credit`, `project-page-engineer`, `quote-builder`, `surplus-list`, `concierge-review`, `concierge-review-print` and `copilot-review` (three projects each), `sizing-review` (light, dark), `orchestrator-review` (dark), and on the phone `set-password-saved`, `two-factor-codes`, `schedule-time-away` and `concierge-handoffs`.

**Checks:** the picture runs, 37 passed twice on the phone and 36 twice in light and in dark (`phone-bar` skipped there); typecheck of `web`, the lint of `apps/web/e2e`, its 48 support tests, copy lint and `format:check`, clean; document links, the one false alarm in `fu-label-files.md`. The build is of `5935aa194`: only journeys, pictures and this file changed after it. The security suites and the whole journey suite were not run, since nothing of the app changed.

## Review

### 23-12-2026, seat 11, lane 781: second review
Read at `bf9e771aa` against `main` `809114a64` and fu-settings-safety `e2886ba98`, without reading the other review. Each finding was made to happen in the built app, unless it says "by reading". **One high finding holds the merge: journeys that fail on the phone. The menu itself is sound.** Findings 2 to 6 are in the parts the areas will build on: mend them before the first area starts.

| # | Severity | Where | What is wrong | What happens | Mend |
|---|---|---|---|---|---|
| 1 | **High** | `e2e/leave-guard.spec.ts` (`goToSetting`), `e2e/shell.spec.ts:949` | Journeys fail on the phone. (a) `goToSetting` asks `/settings` for a link named exactly "Roles", but a line's name holds its description too. (b) With that mended, two journeys still end on "Team members", though a phone's way now goes through Settings. (c) `shell.spec.ts:949` presses Escape before the search box has come | All ten phone journeys of `leave-guard` open their page this way: the two that ran to their end as committed failed, and failed again on the retry, before I stopped the run. With (a) mended for a trial, eight passed. (c) failed two of three runs, and CI refuses a flaky journey | Find the line by its address or the start of its name; expect Settings on a phone; wait for the box before Escape |
| 2 | Medium | `components/shell/list-filters.tsx` (`asked`) | A choice taken back while the first is on its way is lost: "off" equals the old address, so it is dropped, and then the first arrives | On a page that takes 0.8 s: "Late" pressed on and off within 0.25 s ends on; "marudhar" typed and cleared comes back into the box; "Clear them" soon after typing clears nothing. The journey presses two different filters only | Keep a choice until the address that carries it has arrived, not until the address equals it |
| 3 | Medium | `components/shell/profile-menu.tsx`, its three links | Asked from My work, Notification settings or Password and devices, the question opens over the person's menu, which stays open: the guard stops the press, so the menu does not hear it | After "Leave" on a wide screen the next page lies under the open menu. After "Keep editing" on a phone the menu and its sheet still cover the form, against the lead's point 1 | Send the three through `onSelect` and `leavePage()`, as Sign out |
| 4 | Medium | `components/shell/page.tsx`, border 30 | The form's header is half there: it stays from `md` only, and the bar at a phone's foot holds the buttons without the count | On a phone "2 changes not saved" scrolls away with the title. `vs-settings`, `vs-settings-work`, `vs-sales` and `vs-insight` wait for this part. `stays`, `back`, `badge` and `tabs` have no user and no test | The count in the bar on a phone, a place on `/design` and a journey |
| 5 | Medium | `components/shell/page.tsx` (`stays`), `app/globals.css` | The header that stays covers the keyboard's place: the room kept at the top is the top bar's alone (WCAG 2.4.11) | A form of 30 boxes at 1280 px, walked with Shift+Tab: 5 boxes stand wholly behind the header, 10 with a title of three lines | Keep room for the header's own height |
| 6 | Medium | `components/shell/page.tsx:52` (`hasBar`) | `false` and `null` count as a button | `primary={may && <Button/>}` for a person who may not: an empty strip of 21 px above the phone's bar and 72 px of empty page | Test for something to draw |
| 7 | Medium, older than this slice | `components/calls/screen-pop.tsx:247` | "Add as new lead" on the card of an incoming call leaves by `router.push` and does not ask | With a role half changed the card says "Your page stays open, so nothing you were entering is lost"; its button then opened New lead with no question, and the change was gone | `leavePage()` round it |
| 8 | Low, by reading | `e2e/project-handover.spec.ts` | "CMC register" is a line of no menu now, so its count of 0 cannot fail: this journey was made weaker. The page itself is still checked by its address | It no longer proves that a Field Engineer is shown no way there | Look for the tab on Papers and approvals |
| 9 | Low | `screens/menu-access.ts`, `menuWords()` | Whoever reads the Activity log gets the names of every screen on every page | The page source of a General Manager names 26 screens they may not open, of Accounts 36 | Send them with the Activity log alone |
| 10 | Low, older than this slice | `help/registry.ts`, taken in by `notification-panel.tsx` | The first press on the bell fetches all of `nav.ts`, with addresses and grants, though `menu.ts` and the design system say the table stays on the server | A Field Engineer's browser holds it | Have the server name the screen of a feedback notice |
| 11 | Low | `components/shell/side-menu.tsx` (`row`) | In light the line round the open page is 2.93:1 against the ground; the brief asks for 3:1. Dark is 3.38 | The white of the open line is hardly seen on the ground, so the line marks the place | A shade darker in light, with the pair in `contrast.test.ts` |
| 12 | Low | `components/shell/list-filters.tsx` | "Clear them" goes as it is pressed, and the keyboard's place with it | A person by keyboard starts again from the top | Focus to the search box, or the first filter |
| 13 | Low | `components/shell/list-filter-address.ts` | A new filter keeps a page number or a cursor in the address | `?cursor=abc&page=3` stays beside `late=1`: a list that pages by its address would open in the middle | Let the row be told which names a choice takes off |
| 14 | Low | `docs/08-design-system.md` §5; `docs/05-database.md` §4.2; `errors.session_is_current`; `docs/13-client-packs/design-signoff.md` lines 21, 46, 85 | `stays` is said to make the phone's bar (`primary` and `secondary` do); the search definers are said to come from 0431 (it is 0445); two texts name the old profile menu, and the pack a menu of 240 px | A builder or a client looks in the wrong place | One line each |

**Checked and sound**
- **The menu by data:** the 73 screens and 131 pages, for the eleven roles, each grant taken away, narrowed, widened or added, and each grant alone. Nothing shown is refused. No way in is lost but vendors for whoever reads stock at own or team scope, the named exception; and New lead and Walk-in for a role that writes leads and reads none, which no seeded role does.
- **The menu in the browser,** signed in as all eleven: every screen opened by its address, set against every link of the menu, the tabs and the settings. The Executive, the Team Lead and HR in All companies and in one. The page source of the other nine roles names nothing they may not open.
- **What draws again:** a link keeps the menu, the bar and `main` in place, and draws again about 50 components of the menu and 36 of the bar; the bell's read and an area opened touch only themselves. A change of company makes the whole shell afresh, so an area the person had opened is shut.
- **Unsaved work:** the company list, search, Talk to Shakti, Sign out, the Agent Inbox, Home and the settings list all ask; "Keep editing" keeps the choice made and gives the focus back.
- **The header, by a trial page of each kind** (list, record, long form, More alone, one button) at 1280, 400 and 320 px: nothing overlaps, and the last row ends above the bars. In a phone's bar, More stands at the top of the row when a button beside it takes two lines.
- **The old headers in the new frame:** 93 addresses at 1280, 1440, 400 and 320 px, by measurement, and 19 of them by eye. No second way back, no second title. Where a page has views of its own, two rows of tabs stand (Catalogue, Returns, CMC register), for the areas. The page still moves sideways at 320 px on Procurement and its pages (65), Agents (47), Hubs and bins (29) and Integration health (13); all four did so before the slice. Orders and Customers, which did too, no longer do.
- **Own presences:** the read, its policies and its suite; pressed three times quickly, the menu and the database agree.

**Weights, `main` `809114a64` beside this branch, both built here.** By `js-budget`, a staff page's first load of JavaScript is 3.4 to 5.2 kB more, 3.7 in the middle (`/design` 6.4), and a public page's 0.1; all are inside their limits; the least room left is 1.6 kB, on one role and on Payment terms.

| Page | As | JavaScript, kB | HTML before compression, kB | HTML compressed, kB |
|---|---|---|---|---|
| `/home` | Executive | 199.4 → 203.2 | 562 → 542 | 72.2 → 69.4 |
| `/leads` | Executive | 208.2 → 211.9 | 437 → 426 | 61.6 → 60.9 |
| `/leads` | Tele-caller | 208.2 → 211.9 | 253 → 249 | 49.9 → 48.2 |
| `/leads/board` | Executive | 208.7 → 212.1 | 236 → 224 | 48.7 → 49.0 |
| `/calling` | Tele-caller | 214.9 → 218.5 | 336 → 335 | 82.5 → 82.2 |
| `/orders` | Executive | 205.6 → 209.2 | 400 → 388 | 65.6 → 65.9 |
| `/inventory/stock` | Store Manager | 207.2 → 210.8 | 361 → 360 | 65.9 → 66.4 |
| `/finance/ageing` | Accounts | 201.1 → 205.8 | 241 → 242 | 51.1 → 51.6 |
| `/hr/people` | HR Admin | 203.8 → 207.4 | 229 → 229 | 51.8 → 51.4 |
| `/projects` | Field Engineer | 201.7 → 205.2 | 246 → 245 | 56.8 → 56.5 |

JavaScript here is what the browser fetched up to about a second after the page loaded, so it is above the figures of `js-budget`.

**Journeys run,** pictures not compared: on desktop-light `shell`, `access`, `deferred-menus`, `leave-guard`, `help`, `expenses`, `inventory`, `notifications`, `procurement`, `purchase-orders`, `project-handover` and `profile`, all passed; on the phone the same but `procurement` and `purchase-orders`, all passed but those of finding 1.

**Not checked:** desktop-dark; the pictures, which are the prep's; the security suite, typecheck and lint, which were not run again; Lighthouse; a real phone or a screen reader. A customised role was checked by data, not signed in. `main` after `809114a64` is not in this branch. The database on 54331 has been used by journeys and needs to be fresh for the prep; the trial page and its build are removed.

### First review, as people, seat 12 (lane 803)

**Verdict: nothing critical or high was found, so no finding of this review blocks the merge.** Mend M1 and M2 first all the same: both are small, and every other screen stands in this frame. The merge still needs what the report names itself: the prep's pictures, `main` taken in, and the owner's `checks-ok` for the `/settings` line of `js-budget.json`.

How it was checked: the production build of `f2558b476` (no code changed after it), its server on 3032, the journeys' seed, and 26 people made for this review: the eleven roles, each with one company and with all four, one with a very long name, one of two companies, one of the second company alone, and one with a different role in each of two companies. "Slice" is what this branch made; "main's" was so before it. Every finding was seen by running it unless it says "read".

**Findings**

| | Severity | Whose | Where | What happens, and to whom | Smallest fix |
|---|---|---|---|---|---|
| M1 | Medium | slice | `components/shell/phone-menu.tsx:33` (`SheetContent`) | On a phone, Menu opened by the keyboard or a screen reader puts the focus on the first *button*, because the kit's dialog passes over links. A tele-caller, a Field Engineer and HR start on "Help for this screen", under every line of their menu; an Executive starts on "Sales", after Home and the three pins | give the sheet a first focus: its title, or the first link |
| M2 | Medium | slice; the tabs are the kit's | `side-menu.tsx:14-23`, `settings-beside.tsx:42`, `phone-bar.tsx:16,43` | In Windows' own contrast themes (`forced-colors`) a transparent border becomes a visible one, so every line of the menu, of the settings' list and of the phone's bar gets the same border, and every page tab an underline: the open page cannot be told by eye | under `forced-colors: active`, mark the current one with `Highlight`, and no border on the rest |
| M3 | Medium | slice | `settings-beside.tsx` beside wide tables | From 1280 px the list takes 244 px from each setting, and three tables no longer fit: Assistants (217 px out of sight at 1280, 57 at 1440: what was spent, the runs and the actions), Bring in a file (234 and 74), Companies (132 at 1280: part of the row's buttons). They can be reached by moving the table sideways, but nothing shows it. The brief asked to look at the widest tables and report them; the report does not | show the list from 1536 px, or leave it out beside these three until vs-settings; name them in the report |
| M4 | Medium | slice | `page.tsx:97-103`, `phone-bar.tsx:64` | At 400 % zoom (320 × 256) the three bars take 177 of 256 px on Leads, so 79 px of the page is left; on a phone on its side 177 of 400 | below about 480 px of height, let the bar of actions stand in the page, not fixed |
| M5 | Medium | main's, lighter here | `/leads`, `js-budget.json` | Measured for a tele-caller, compressed: 43.0 kB with no lead, 47.9 with 16, 54.5 with 42, **56.2 with 50**, over the limit of 55. The report names it. No check sees it: the journey measures the seed's 16. What grows with 50 rows is about 13 kB: 6.8 for the rows, drawn twice, as a table and as cards, and 5.6 for their data sent beside them (the two weighed apart). The 43 without a lead are mostly words | send the error sentences only when needed; then measure in the journey with a full page |
| M6 | Medium | main's | the company's cookie, `use-company-switch.ts` | Two tabs: tab B chooses RCREF, then a menu link in tab A shows RCREF's leads under a top bar that still says Shakti Supreme. A person can read, or start work in, the wrong company | when a tab changes company, tell the others (`BroadcastChannel`) and refresh them |
| M7 | Medium | main's; each area's | `use-leave-guard.tsx`, used by the role editor and the expense claim alone | A half-filled New lead, Walk-in customer, New purchase order, Office, payment terms, password or question to Ask is lost without a question when the company changes, or by any link. The report's "Unsaved work … ask first" does not say that only two screens hold on | each area's form calls `useLeaveGuard`; New lead first |
| M8 | Medium | main's | a menu link with no signal | The browser's own error page takes the place of the whole app: no frame, no sentence, no way on | hold the press while there is no signal and say so |
| L1 | Low | slice | `side-menu.tsx`, `settings-beside.tsx` | In the light theme the ring of the current line is 2.93:1 on the ground (dark 3.38), and the settings' list's is 2.98:1 on its own fill. The brief asks for 3:1 against the ground. The text's darker colour and the white fill help, and the ring is 3.22:1 on that fill. `contrast.test.ts` tests `border-strong` on `surface` and `bg`, not on `ground` | a slightly darker `border-strong` in light, and the pair in the test |
| L2 | Low | slice | `deferred-menus.tsx:149` | Sign out with no answer: the page stays, but the person's dark theme is already forgotten, so the screen turns light until it is loaded again | forget the theme after `signOut()` has answered |
| L3 | Low | slice | `help-button.tsx`, `app-shell.tsx` | Help opened from the phone's menu and closed again leaves the focus on nothing | give it back to the Menu button |
| L4 | Low | slice | the person's menu | With unsaved changes, My work or Notification settings asks; after Keep editing the menu is still open and the page cannot be pressed until Escape. Sign out closes it first | close the menu before asking, as Sign out does |
| L5 | Low | slice | `app-shell.tsx:222` | At 1280 px with text at twice its size the search box is 90 px wide and shows a piece of the "Ctrl K" box; at 400 px the company button's arrow is cut. The report names 320 px alone | hide the key and the arrow when there is no room |
| L6 | Low | slice | `Brand` in `app-shell.tsx` | The focus ring of the logo is cut at the screen's top and left edge | draw the ring inside (`-outline-offset-2`) |
| L7 | Low | slice, read | `page-actions.test.ts` | It reads only files under `app/(bos)`. Ten screens that give `Page` its old `actions` from `components/` escape it (an order, a quote, a customer, a serial number, a warranty claim, an expense claim, two of privacy, two of the agents), so "a new page never joins" is not held for them | read `components/` as well |
| L8 | Low | slice, read | `en.json:884`, 7371, 9002, 9024; `help/admin-integrations.md`, `help/guides/executive.md` | Sentences send people to "Settings › WhatsApp templates" and "Integration health", which the menu now calls Message templates and "Is everything working?". The pages' own titles are vs-settings'; a way that is written out is wrong now | mend line 884 here, the rest with the titles |
| L9 | Low | slice, small | the menu, the top bar | Nothing is marked on My work's screens (for whoever has no People entry), the Agent Inbox, Talk to Shakti, the profile and the notification settings. The drawing does not mark them either | `aria-current` on the person's button and on the two icons |
| L10 | Low | main's | `components/date-time.tsx` and the lists beside it | The report says a date no longer breaks at its hyphens; it still does where the list does not use that part: Orders' "Made on" at 1280 and 1440, Stock counts' "Started" at 820 | vs-sales and vs-stock use the part |
| L11 | Low | main's | tokens | A device set to more contrast (`prefers-contrast`) changes nothing; only the app's own switch does | a follow-up for the kit |
| L12 | Low | main's; each area's | sub-pages | No way back but the menu on a member of staff, a report, a stock report, Walk-in customer, Return to the supplier. The other sub-pages have one, and it leads where it belongs | each area gives `Page` its `back` |

**Is the slice weakening anything?** No. No grant, policy or command changed, no limit was raised, and no test was made softer that I could find: the new skips are for another screen size, and `unmasked` is for the pictures of the menu itself. `shell.spec.ts` waits a fixed time (`LANDED`) in several places; these only prove that nothing more happened, and none hides a failure. The 2,656 unit tests of `web` and the budgets of the 138 pages pass here too.

**The brief's checklist, line by line**

| Line | Answer |
|---|---|
| Each role's menu, signed in as all eleven | Holds, for one company and for four: 22 people, 77 addresses each. No offered line is refused, is missing or fails; the number of lines is the table's |
| One grant taken away | Holds: a Store Manager without the stock grant loses Stock from the pins and from the page's source, and `/inventory/stock` says "We couldn't find this screen". Stock counts, on another grant, stays. (It shows within a minute here because I changed the database by hand, past the command) |
| Two companies, different grants | Holds: in All companies only what both allow; one company's own menu after choosing it; a page the new company does not open says so |
| No screen without a way in | Holds, but Vendors for a Field Engineer, the exception named |
| Nothing shown to who may not open it | Holds. The source of a page names no address, settings line or company that is not the person's own; the page of a refused address shows only the not-found words. Addresses of other sites in `returnTo` lead to Home |
| The keyboard alone | Not whole: M1, L3, L4. The rest holds, and the focus is always in sight but for L6 |
| Small screens, large text, long names | Holds: no page moves sideways at any of the six widths, at 200 % text or at 200 and 400 % zoom. On 14 screens at 400 and 320 px nothing with the focus is under a bar, and the last row or button ends above them. M4 and L5 are what is left |
| Light, dark, stronger contrast, 3:1, no colour alone | M2 and L1; the rest holds, and axe is clean on every state tried |
| One page of every kind beside the drawing | Below |
| Weight | No limit raised, no table of the menu in the browser. M5 |

**Sound:** the question before unsaved work comes from the menu, the settings' list, the logo, the search box, the Agent Inbox, the person's menu, Sign out, Back, the company list and the phone's sheet; Keep editing keeps the change every time. A record of another company says whose it is. A page whose code did not arrive keeps the frame, and Try again brings it back. On a slow network the marked place changes at once. A lost count, a lost presence and a lost sign-out keep the page. An ended session goes to sign-in and comes back to the address asked for.

**Beside the drawing** (the frame, the menu, the sheet, the person's menu, `/settings`, a setting, the header, the filter row)

The twelve differences the report names I accept, each for its reason. It does not name these:

| Difference | Accepted? |
|---|---|
| The person's line says the name; the drawing says "My work" | yes: it opens more than My work |
| "Team and roles" is two lines, Team members and Roles | yes: two screens |
| The settings' lines carry no state ("2 missing", "3 to fix") | yes: the brief gives them to vs-settings |
| The sheet has the menu's grey ground, a Close, Talk to Shakti and Help; "All work" is a small label | yes |
| Leads: List and Board stand beside the actions, not in the filter row | yes until vs-leads; four buttons in a row read as one group now |
| The filter row's boxes have the strong border, and its quick filters look like buttons until pressed | yes: 3:1 for a box; vs-kit's |
| Stock's icon, the two-coloured wordmark, a larger count | yes; the counts still touch the top of the bar at two digits |

**Scores**, on the ten points of `visual-build.md` (weighed by eye; an old screen is scored as it stands now, before its area is rebuilt)

| Point | The frame | Settings | Orders, a list | An order, a record | New purchase order, a form |
|---|---|---|---|---|---|
| 1 Tokens and parts | 10 | 10 | 8 | 8 | 9 |
| 2 The one layout | 10 | 9 | 6 | 6 | 7 |
| 3 One place for actions | 9 | 9 | 7 | 5 | 7 |
| 4 The way in and back | 9 | 10 | 9 | 9 | 7 |
| 5 Words and states | 9 | 9 | 8 | 7 | 8 |
| 6 Accessibility | 8 | 8 | 9 | 9 | 9 |
| 7 Weight | 9 | 10 | 9 | 9 | 9 |
| 8 Journeys and pictures | 8 | 8 | 7 | 7 | 7 |
| 9 The drawing | 9 | 9 | 4 | 4 | 5 |
| 10 The eye | 9 | 9 | 6 | 6 | 7 |
| **All in all** | **9.0** | **9.1** | **7.3** | **7.0** | **7.5** |

- **The frame, what keeps it from 10:** M1, M2, L1 and L3 (point 6); M4, and the header's places used by Leads alone so far (3); no mark on the person's own screens (4); L8 (5); M5 (7); the pictures are not made yet (8).
- **Settings:** M3, and the page beside the list keeps its old name and head, "Integration health" beside "Is everything working?" (2, 5, 9); M2 and L1 in the list (6); the pictures (8).
- **Orders:** two filters under each other, each with its label and a Search button, seven columns with dates broken in two, no tabs for what needs attention, no main action.
- **An order:** four buttons in one row with "All orders", a way back, among them; on a phone they fill two rows above the news that the order is held; the facts have no grouping; its number breaks in two (the seed's numbers are longer than real ones).
- **New purchase order:** the way back is a button at the foot; the lines cannot be seen until a vendor is chosen; nothing is kept when the person leaves (M7).

**Not checked:** Lighthouse (not installed here). The security suite, the journeys and the pictures were not run again: my server and its people held this database; the report's own web part of the suite, too, ran last on a used database. A real phone, its keyboard (a low window stood in for it) and a real screen reader. An incoming call's card over the bar (its place is read, not seen). Whether M3's tables fitted on `main`, which I reckoned from the 244 px. Taking in `main` after `809114a64`. Part two.
