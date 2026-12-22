# Visual audit: the shell

The side menu for each role, the top bar, the company switcher, the search box, the notification centre, the help panel, the profile menu, the shell on a phone, and the not-found and error screens. Made on 23-12-2026 to the brief in [ux-audit](../../runs/phase7/ux-audit.md), on the production build and the journeys' seeded records. It proposes nothing to build.

**Contents:** [1. Summary](#1-summary) · [2. Screens and scores](#2-screens-and-scores) · [3. Findings](#3-findings) · [4. Actions](#4-actions) · [5. What each role comes for](#5-what-each-role-comes-for) · [6. Not seen](#6-not-seen)

Roles are shortened in the tables: E Executive, G General Manager, TL Sales Team Lead, CC Tele-Caller (Cold Calling), LC Tele-Caller (Lead Calling), SM Store Manager, IM Inventory Manager, PM Project Manager, FE Field Engineer, AC Accounts, HR HR Admin.

## 1. Summary
The shell looks calm and consistent, and is equally good in light and dark. It fails at finding things. The worst five, in order:
1. **The menu is one long list with no areas.** The Executive sees 74 entries, the General Manager 48, Accounts 38; 20 fit on a 1280 × 800 screen ([F1](#menu), F2, F3).
2. **Search opens the wrong thing.** Typing "ram" and pressing Enter opens My attendance, because pages that merely contain those letters come before the 15 matches found (F10, F12).
3. **Search cannot find a customer who has no lead,** such as a dealer, and tells the person to check the spelling (F11).
4. **On a phone, the top bar of anyone with several companies is wider than the screen,** and the search icon sits on top of the company switcher (F18, F19).
5. **Changing company on an open order shows "We couldn't find this screen",** as if the link were broken (F22).

Next in line: one part of the shell failing to load replaces the whole app (F31).

## 2. Screens and scores
Weight is first-load JavaScript, limit and last measured size, from the reasons in `apps/web/js-budget.json`. The shell has no line of its own there: it is about 20 kB of every staff page. "Own" pictures are ones made for this audit; the repository's pictures cover the menu with a mask, so none shows it.

| Screen | Kind and how it is reached | States seen | Weight | Pictures: light, dark, phone | Score | The change that would raise it most |
|---|---|---|---|---|---|---|
| Side menu, open | Menu; always on screen from 768 px | The full list for each of the 11 roles | Executive's menu is 40 kB of page text before compression, a Field Engineer's 6.5 kB | Repository: masked. Own: all three, every role | 3 | Areas by kind of work, with only the role's own daily screens in view |
| Side menu, collapsed | Menu; "Collapse menu" at its foot | With and without keyboard focus | As above | Repository: none. Own: light, dark (not on phones) | 3 | One distinct icon per area, with its name shown on focus too |
| Menu on a phone | Sheet from the left; the first top-bar button | Open; failed to load | Loaded on first use | Repository: none. Own: phone, every role | 3 | The role's few daily screens first |
| Top bar, desktop | On every staff screen | With and without counts | In every page | Repository: all, counts masked. Own: both themes | 6 | Show who is signed in |
| Top bar, phone | On every staff screen | 400, 360 and 320 px | In every page | Repository: phone. Own: every role at 400 px | 3 | Fit six controls in 320 px |
| Company switcher | Menu from the top bar; plain text for a one-company person | Open; failed to load | Loaded on first use | Repository: none. Own: all three | 5 | Say what happens to the open record |
| Search ("Search or go to") | Dialog; top bar or Ctrl K | Empty box, matches, no match, looking, failed | Loaded on first use | Repository: none. Own: all three | 3 | People and records first, pages after |
| Notification centre | Panel; the bell | List, empty, loading, failed | Loaded on first use | Repository: all. Own: all three, with states | 5 | Say who and which company in each notice |
| Notification settings | Settings form; profile menu or the centre's Settings link | Filled | 202, 201.5 kB | Repository: all | 5 | Only the kinds the role can get |
| Help panel | Panel; Help or the `?` key, on a phone the profile menu | Text, feedback error, failed | Loaded on first use | Repository: the text only. Own: all three, whole panel | 7 | Only the part about the reader's role |
| Profile menu | Menu; the last top-bar button | Open | Loaded on first use | Repository: none. Own: all three | 6 | The person's initials on its button |
| Your profile | Settings form; profile menu | Filled | 206, 203.8 kB | Repository: all | 7 | One heading style and button place for its cards |
| Incoming call | Card, by itself, for people who place calls | Customer, new number, several customers | In every page of a caller | Repository: all | 7 | Name the business line or village beside each caller |
| Not found, in the shell | Message; a closed or missing record or screen | Yes | As the page asked for | Repository: all. Own: all three | 4 | Say which of the three causes it is |
| Not found, outside the shell | Message; an address that leads nowhere | Signed in and signed out | 170, 158.3 kB | Repository: none. Own: all three | 5 | Keep the menu for a signed-in person |
| Error, in the shell | Message; a screen that fails to open | Yes, without a reference | As the page asked for | Repository: none. Own: all three | 6 | Drop "the reference below" when there is none |
| Error, whole page | Message; the shell itself fails | Yes, without a reference | None of its own | Repository: none. Own: all three | 4 | Appear far less often (F31) |
| Last-resort error | Message; the root layout fails | Not seen, read in code | None of its own | None | Not scored | Add "Try again", as the other two have |

What holds up well and should stay:
- Every colour in the shell comes from the tokens; no hard-coded value was found in `apps/web/src/components/shell`, `notifications` or `help`.
- The menu shows only what a role may open, the skip link is the first stop, menus give focus back to their button, and every icon button has a name.
- Loading states keep the shape of what is coming.

## 3. Findings
### Menu
How many entries each role gets, counted from `apps/web/src/nav.ts` with the seeded grants and checked on screen. "In view" is without scrolling at 1280 × 800 and at 400 × 860.

| Role | Entries | Work / Admin / other | In view, desktop | In view, phone | Where the role's main work sits |
|---|---|---|---|---|---|
| E | 74 | 52 / 21 / 1 | 20 | 17 | Orders 10th, Price lists 20th, Reports 38th, Team members 50th |
| G | 48 | 44 / 3 / 1 | 20 | 17 | Leads 3rd, Targets 11th, Projects 29th, Reports 35th |
| AC | 38 | 35 / 2 / 1 | 20 | 17 | Dealer credit 7th, Payments due by age 23rd, Expense claims 26th, Reconciliation 36th |
| PM | 32 | 31 / 0 / 1 | 20 | 17 | Projects 19th, Visit schedule 20th |
| SM | 28 | 27 / 0 / 1 | 20 | 17 | Walk-in customer 11th |
| TL | 28 | 27 / 0 / 1 | 20 | 17 | Leads 3rd, Targets 11th |
| IM | 23 | 22 / 0 / 1 | 20 | 17 | Procurement 9th, Dispatch 11th, Stock 14th |
| LC | 21 | 20 / 0 / 1 | 20 | 17 | Converting 5th |
| CC | 18 | 17 / 0 / 1 | 18 | 17 | Calling 4th |
| HR | 16 | 11 / 4 / 1 | 16 | 16 | People 4th |
| FE | 12 | 11 / 0 / 1 | 12 | 12 | Projects 6th |

![The menu of each role: Executive, General Manager, Accounts, Project Manager, Store Manager, Sales Team Lead, Inventory Manager, Lead Calling, Cold Calling, HR Admin, Field Engineer](pictures/shell-menus-by-role.png)

| No. | Severity | Where | What a person struggles with |
|---|---|---|---|
| F1 | High | Picture above; `sidebar-nav.tsx:42`, `nav.ts:78` | The work entries are one unbroken list with no heading (52 of them for the Executive), so a person reads the list from the top to find one screen. The Executive's menu is 2,578 px tall in a 703 px space, more than three and a half screens. |
| F2 | High | Table above | A role's main work is often far down: a Project Manager's Projects is 19th and Accounts' Reconciliation 36th, below stock and personal entries they rarely open. On a phone it is worse: 17 entries show, so a Project Manager must scroll to reach Projects. |
| F3 | Medium | `nav.ts:455`, `:516`, `:696`, `:758` | Screens of one area are scattered. For the Executive, finance is at 11, 36, 37, 39 and 66 to 68; inventory at 23 to 29, 35 and 40; HR at 41 to 47 and again under Admin at 59 to 62. Having found one, a person cannot expect its neighbours beside it. |
| F4 | Medium | Own measurement on 8 screens | After opening a screen low in the menu, the menu starts again from the top and its highlighted entry is out of sight: on Lenders it is 1,785 px below the visible part. The person cannot see where they are. |
| F5 | Medium | ![The collapsed menu](pictures/shell-collapsed-icons.png) `nav.ts` | Collapsed, five neighbours (Inventory overview, Dispatch, Returns, Leftover stock, Stock) have the same icon, Hubs and bins and Stock counts share another, and four document screens a third. The name appears only under a mouse, never for a keyboard user. |
| F6 | Medium | `apps/web/messages/en.json`, `nav.*` | Names that sound alike sit apart: Stock, Stock counts, Stock valuation and Month-end stock check; Tally checks, Tally connector and Reconciliation; Expense claims and My expenses; Incentives and Incentive rules; Agent Inbox and Agents. People will open the wrong one. |
| F7 | Medium | `apps/web/messages/en.json`, `nav.*` | Several names are not plain words for the people who read them: CMC register, Integration health, Tally connector, Pipelines, Converting, Hubs and bins. |
| F8 | Medium | `nav.ts:835` | "Design preview", a page of colours and controls for the makers, is in the menu of all 11 roles and on their home pages. |
| F9 | Medium | `nav.ts`, `leads-new` and `leads-walk-in` | New lead and Walk-in customer are actions, not places, yet hold menu entries for six roles. The same act is "New lead" in the menu and search but "Add lead" on the Leads screen. |

Which entries need a place in the menu:

| Area today | Entries | Seen by | Own entry, or inside another screen? |
|---|---|---|---|
| Daily start | Home, Agent Inbox | All; all but FE and HR | Home yes. Agent Inbox is already in the top bar with its count, so the entry repeats it |
| Leads and calling | Leads, Calling, Converting, Messages, Customers | E G TL and callers; Customers all but HR | Yes, for those who call. E and G open Calling and Converting to look in, not to work there (guess) |
| Leads, now and then | Duplicates, Lead converters, Targets | E G TL | Duplicates and Lead converters belong inside Leads; Targets with the team |
| Lead actions | New lead, Walk-in customer | E G TL CC LC SM | Actions of Leads. Walk-in is a Store Manager's first job, so that role needs it in one press |
| Selling | Quotes, Orders, Dealer credit | Quotes E G TL CC LC SM PM AC; Orders all but HR; Dealer credit E AC | Quotes and Orders yes; Dealer credit with Accounts' work |
| Products | Price lists, Catalogue | All but FE and HR | One place: both describe the same items |
| Buying | Procurement | E G SM IM PM FE AC | Yes for IM and AC. For FE it is a list of vendors with no task behind it in their guide |
| Stock | Inventory overview, Dispatch, Returns, Leftover stock, Stock, Hubs and bins, Stock counts, Warranty claims, Stock valuation | E G SM IM PM AC; valuation E AC | Stock and Dispatch yes; the rest could open from the overview, which already leads to the stock reports |
| Projects | Projects, Visit schedule, Documents to check, Subsidy approvals, CMC register | E G PM; Projects also LC FE AC | Projects and Visit schedule yes; the other three are queues of Projects |
| Money | Payments due by age, Job costs, Expense claims, Tally checks, Reconciliation, Month-end stock check | E AC; ageing also G TL LC; claims also G TL PM | One finance area; the two Tally queues and the month-end check belong together |
| People | People, Team attendance, Incentive rules, Salary sheet for the CA, Shifts, Holidays, Leave types, Offices | HR and E; People also G TL; Team attendance also G TL PM; the sheet also AC | People and Team attendance yes; the last four are settings, Incentive rules too |
| My own | Leave, My attendance, Incentives, My expenses | All | Four entries for matters of a few minutes a month (guess); they could sit together under the person |
| Knowledge | Knowledge, Playbook, Ask the Business, Talk to Shakti | Knowledge all; Ask E G TL IM PM AC; the others E G | One place for the first three; Talk to Shakti was designed for the top bar (F17) |
| Figures | Reports | E G TL IM PM AC HR | Yes |
| Setting up | Imports and the 17 other Admin entries | E; some G or AC | One Settings place. An Executive opens most of these at set-up only (guess) |
| Makers | Design preview | All | No |

### Search
![Typing ram in search](pictures/shell-search-ram.png)

| No. | Severity | Where | What a person struggles with |
|---|---|---|---|
| F10 | High | Picture above; `palette.ts` (`paletteSections`, Go to first), `command-palette.tsx` | "ram" finds 15 records, but ten pages come first because their address or name holds the letters r, a and m somewhere. The matches are below the visible part, and Enter opens My attendance. "Suresh" offers Incentive rules and Visit schedule. |
| F11 | High | ![A dealer on the list, not found by search](pictures/shell-search-dealer.png) `actions/search.ts:25` | Search looks at leads, quotes, orders, serials and team members, never at customers. A dealer who is on the Customers list behind the box gives "Nothing matches that. Check the spelling". Projects, vendors and purchase orders are missing too. PRD RPT-03 asks for names and document numbers. |
| F12 | High | `palette.ts:70`; own run ended on `/leads/board?company=1&pipeline=farmer_pumps` | Choosing a person found by name opens the whole leads board of their business line, not that person, and nothing marks them among the cards. The Executive's acceptance pack expects "the customer opens on their page" ([step 12](../../13-client-packs/uat/executive.md)), so that step would fail. A team member found opens the whole team list (`palette.ts:155`). |
| F13 | Medium | `menu-access.ts` (`canSearch`), `en.json` `shell.paletteInput` | A Field Engineer and an HR Admin are invited to "Type a name, village, phone number or page", but only pages are searched for them. |
| F14 | Medium | Own run of 45 everyday words for five roles; `shell-palette.tsx` (keywords are the address only) | Common words do not find the screen. For the Executive "purchase order", "password", "warehouse", "outstanding", "new quote" and "stock report" find nothing; "invoice" offers Stock valuation and Dispatch, and "notification" offers Reconciliation. |
| F15 | Medium | Own picture; `shell-palette.tsx` (`status`) | When the search fails but some page matches the letters, the failure is told to screen readers only. A sighted person sees pages and concludes the customer is not in the system. |
| F16 | Low | Both pictures above; `command-palette.tsx:83`, `globals.css` (`:focus-visible`) | The box shows a heavy focus frame cut off at the top, in all three pictures. It looks like a fault each time the box opens. |

### Top bar and phone
![The top bar at 360 px](pictures/shell-phone-bar-360.png)

| No. | Severity | Where | What a person struggles with |
|---|---|---|---|
| F17 | Medium | [Design system §5](../../08-design-system.md#5-layout), `app-shell.tsx:221` | The Talk to Shakti microphone, designed for the top bar for Executives and General Managers, is not there; it is the 19th menu entry. |
| F18 | High | Picture above; own measurement; `menu-triggers.tsx:33`, `app-shell.tsx:221` | For anyone with several companies and an Agent Inbox (E, TL), the bar needs 386 px. On a 360 px phone the profile button is half off the screen and every page slides sideways; at 320 px the page is 369 px wide. This breaks the rule of no sideways scroll and WCAG 1.4.10. One-company roles fit. |
| F19 | High | Same picture; at 400 px the switcher ends at 226 px and search starts at 198 px | The search icon is drawn over the arrow of the company switcher, 28 px into it, at 400 px as well. Neither icon can be read, and a press on the arrow opens search. |
| F20 | Medium | Own pictures of the desktop bar; `app-shell.tsx:94`, `notification-bell.tsx` | The count covers most of the Agent Inbox icon once it has two digits, and both counts have the same colour. A Project Manager sees 42 there with no way to tell shared items from their own. |
| F21 | Medium | `menu-triggers.tsx` (`ProfileTriggerButton`) | The profile button is a plain outline of a person. At a shared desk nobody sees whose account is open without pressing it, although the kit has an initials avatar. |
| F22 | High | ![After changing company on an order](pictures/shell-company-switch.png) `company-switcher.tsx:50` | With an order of one company open, choosing another company returns to the same address, and the person reads "We couldn't find this screen. The link may be old or typed wrongly". They did nothing wrong, and nothing says the order belongs to the other company. |
| F23 | Medium | Same line; own run | Changing company also drops the filters of the screen: the leads board at Farmer Pumps comes back on its first line of business. |
| F24 | Medium | Targets and Lenders with "All companies" chosen | A screen that needs one company adds a second chooser of its own, as buttons on Targets and as a list on Lenders. The top bar still says "All companies" while the page shows one. |
| F25 | Medium | Own measurement: 78 presses of Tab | From the top of the page an Executive passes 74 menu links before the company switcher, notifications or profile; the skip link jumps past the top bar as well. |
| F26 | Low | `app-shell.tsx:57` | The shell draws a plain letter S in a square. The approved logo is used on the landing page and privacy notice only. |
| F27 | Low | `sidebar-nav.tsx`; measured 1.09:1 in light, 1.07:1 in dark | The highlight behind the current entry can hardly be seen, more so in dark. The darker words and coloured icon carry it. |
| F28 | Low | Own picture of the switcher; `company-switcher.tsx` | The dot that marks the chosen company has the same shape and colour as the dot of Shakti Supreme, so two dots stand side by side when it is chosen. |
| F29 | Low | `app-shell.tsx:262`; measured 36 × 44 px | On a phone the search button is 36 px wide, under the design's 44 px. It passes WCAG 2.5.8. |

### Notifications, help and profile
![The notification centre](pictures/shell-notices.png)

| No. | Severity | Where | What a person struggles with |
|---|---|---|---|
| F30 | Medium | Picture above; `notification-panel.tsx` (`detail`) | A notice about a quote, order or project gives its number and no customer, and no notice names its company even with "All companies" chosen. `notifications.companyLine` exists in the catalogue and is not used here. The person opens each one to learn what it is about. |
| F32 | Medium | Own picture of a Project Manager's empty centre; `en.json:7474` | "When a lead is given to you, a call falls due or a quote is about to lapse, it shows here" is shown to every role. A Project Manager gets none of the three; visits, late steps and material are theirs. |
| F33 | Medium | `notification-settings.png`, all three | Every role gets the same 32 kinds with 64 tick boxes in one list, e-way bills and lenders included. On a phone it is 3,624 px long, and Save is at its foot. |
| F34 | Medium | `notifications.spec.ts/notification-settings.png` on the phone; `notification-settings.tsx:80` | The tick boxes are 16 px and the words beside them do not tick them. They pass WCAG 2.5.8 by their spacing, but miss the design's 44 px in the field. |
| F35 | Medium | `packages/contracts/src/help.ts:61`; own check | The HR Admin is the one role with no one-page guide, and the panel does not say so. |
| F36 | Medium | Own picture of Home's help | Help for Home lists what each kind of role sees, seven lines of which one or two are about the reader. |
| F37 | Low | `notification-settings.png`, light and dark | The hint says "24-hour clock, such as 21:30" under a box that shows 10:00 PM. The box follows the browser's own setting. |
| F38 | Low | `notification-centre.png`, all three; `notification-panel.tsx` | "Mark as read" starts 12 px to the right of the words above it, the title that opens the notice does not look like a link, and every card repeats "Not read yet". Three of the four lines are not about the event. |
| F39 | Low | `orchestrator-late-notice.png`, all three | "Not needed: tell us why" followed by "Not late" and "In hand" reads as a question and two states. It is not clear that a press removes the notice. |
| F40 | Low | `screens/help.ts`; `en.json:13630` | The panel says "Press ? on any screen to open it", but on Converting that key shows the list of keys. |
| F41 | Low | `profile.png`, all three; `notification-settings.png` | The two pages differ in finish: Change password is a wide outlined button, Save settings a narrow filled one, and Appearance is the only card without a heading. |

### Not-found and error screens
![Help failed to load](pictures/shell-menu-failed.png)

| No. | Severity | Where | What a person struggles with |
|---|---|---|---|
| F31 | High | Picture above; `app-shell.tsx` (the parts loaded on first use have no error boundary of their own) | When the help panel or the phone menu cannot be downloaded, on a weak signal or after a release, the whole app is replaced by the error page, and the form the person was filling goes with it. The company switcher in the same case does nothing at all and says nothing. |
| F42 | Medium | Same picture, and the error in the shell; `en.json:1748` | The page says "tell your manager the reference below", and there is no reference below. This happens whenever the fault is in the browser, since only the server's faults carry one. |
| F43 | Medium | `not-found-tele-caller.png`, all three; `not-found.tsx` | One sentence covers three cases: the role may not open the screen, the record is gone or in another company, and the address is wrong. The only way on is Home, even from a missing order, where Orders is the useful step. Hiding that a screen exists is deliberate ([SECURITY](../../07-security.md)); the record case need not share its words. |
| F44 | Medium | Own pictures of Orders and the Activity log with a failed read, of the notification centre and of Help | A failed read says "Please try again in a minute" with no button to try again and an otherwise empty page, while the error screens have "Try again". |
| F45 | Low | `not-found.tsx:8`, `error.tsx`, `(bos)/error.tsx` | The three messages are laid out in three ways: in the middle of the page or at its top, and with "Go to the home screen" as a filled button, an outlined button or a link. |
| F46 | Low | `not-found.tsx:8`; measured 896 px of page in 800 px | Inside the shell the not-found page scrolls with nothing to scroll to, and puts a second main region inside the first, which a screen reader announces twice. The tab still names the area, such as "Orders". |
| F47 | Low | Own pictures; `not-found.tsx` | For an address that leads nowhere, a signed-in person loses the menu, company and search. |
| F48 | Low | `global-error.tsx` | The last-resort page has no "Try again", only a link home. |

## 4. Actions
Roles as [above](#visual-audit-the-shell); "All" is all 11. The three actions in search are the only ones there.

| Action | Where it sits today | Look | Seen by |
|---|---|---|---|
| Open a screen | Side menu; on a phone the menu sheet; search; "Where to go" on Home | Link with icon | All, 12 to 74 each |
| Collapse or expand the menu | Foot of the side menu | Quiet button | All, from 768 px |
| Open or close the menu | First in the phone's top bar; the sheet's corner | Icon button | All, on a phone |
| Go to Home | Name at the top of the menu; not in the phone's bar | Link | All |
| Choose a company | Left of the top bar | Quiet button, menu | People with several companies; seeded E, TL and HR |
| Search or go to | Middle of the top bar; Ctrl K | Outlined box, icon on a phone | All (records for all but FE and HR) |
| New lead | Search, menu; "Add lead" on Leads | Row; link; filled button | E G TL CC LC SM |
| New import | Search, under Actions | Row | E G |
| Invite a person | Search, under Actions | Row | E |
| Help | Top bar; `?`; on a phone the profile menu | Icon button; row | All |
| Get your guide, then Open guide | Help panel, after the text | Outlined, then filled | All but HR |
| Send feedback | Foot of the help panel | Filled | All |
| Open notifications | Top bar | Icon button with count | All |
| Open a notice | The notice's title | Plain text | All |
| Mark as read | Each unread notice | Quiet button | All |
| Mark all as read | Head of the centre | Outlined, never hidden, greyed when nothing is unread | All |
| Show more | Foot of the list | Outlined | All, over 20 notices |
| Not late, In hand | On a late project step's notice | Two outlined buttons | People given that notice |
| Settings | Head of the centre; "Notification settings" in the profile menu | Link; row | All |
| Turn on or off alerts | Foot of the centre; notification settings | Button, not seen | All, once alerts are set up |
| Save settings | Foot of notification settings | Filled | All |
| Open the Agent Inbox | Top bar and second menu entry | Icon button with count; link | All but FE and HR |
| Appearance: same as device, light, dark | Profile menu; Your profile | Rows; three-part switch | All |
| Higher contrast | Your profile only | Switch | All |
| Your profile, Change password | Profile menu | Rows; both open one page | All |
| Taking new leads | Your profile | Tick box per company | E G TL CC LC SM |
| Your phone for calls: Save | Your profile | Beside its box | People who place calls |
| Change password | Your profile | Wide outlined button | All |
| Sign out another device | Your profile | Outlined, then a password | All |
| Sign out | Foot of the profile menu | Row, no question asked | All |
| Open customer, Add as new lead | Incoming call card | Outlined | People who place calls |
| Try again, Go to the home screen | Error screens | Filled; outlined or link | All |

Two places are missing an obvious main action: the not-found screen for a record (its list) and a failed list (try again). Taking new leads is something a Lead Converter changes through the day (guess), yet it is the second card of a page behind a menu.

## 5. What each role comes for
What each person needs the shell to put in reach, most frequent first. The order comes from the role's printed guide (`apps/web/help/guides`) and its [acceptance pack](../../13-client-packs/uat/executive.md) where there is one; "how often" was never measured, so every order is a reading of those, not a count.

| Role | Comes for, in order | Evidence | What gets in the way today |
|---|---|---|---|
| E | Home; Agent Inbox; orders held for credit; approving rules, price lists and purchase orders; finding a customer; now and then people, roles and settings | Guide "Your day" and "Approvals"; pack steps 1 to 12; PRD §2, RPT-01, RPT-03, SAL-01, AI-04 | 74 entries, 21 of them set-up; search (F10 to F12); F22, since this role works across companies |
| G | Home for late first calls; Leads; Orders and Projects that are stuck; Duplicates, Lead converters, Targets; Stock; Ask the Business | Guide; pack steps 1 to 11; PRD §2, CRM-03, TEL-02, TEL-06, AI-02 | Projects is 29th, Reports 35th |
| TL | Home for the team's progress; Leads to reassign; Calling and Converting for the team; Targets; Lead converters | Guide "If you lead a team"; pack steps 1 to 8; TEL-02, TEL-06 | 28 entries; on a phone F18 and F19 when the lead has two companies |
| CC | Calling all day; Leads; New lead; finding a lead by phone number | Guide; pack steps 1 to 10; TEL-01, TEL-05 | Little in the menu; search puts pages before people |
| LC | Converting all day; Messages; Quotes; Orders; presence | Guide; pack steps 1 to 10; TEL-03, SAL-03, SAL-05 | Presence is hidden in Your profile |
| SM | Walk-in customer; Converting and Quotes for that customer; Orders; stock at the counter and goods in and out | Guide; pack steps 1 to 9; CRM-01 (a walk-in in under 30 seconds) | Walk-in is 11th, with no short way to it: search has New lead only |
| IM | Stock and Dispatch; receiving goods in Procurement; Returns and Warranty claims; Stock counts | Guide "Goods coming in" and "going out"; INV-02, INV-04, INV-05, INV-08; no pack | Receiving is two screens inside Procurement, and "purchase order" and "receive" do not find it |
| PM | Projects; Visit schedule; Documents to check; Subsidy approvals; whether material is on its way | Guide; PRJ-01 to PRJ-04; no pack | Projects is 19th, after nine stock and buying entries |
| FE | Projects and visits; documents; own attendance and expenses, mostly in the field app | PRD §2 names the Android app; PRJ-04, HR-01, FIN-07; no pack | Search has pages only; the web shell matters less here (guess) |
| AC | Home for dealers on hold; Dealer credit; payments on Orders; Reconciliation and Tally checks; Expense claims; at month end the stock check and the salary sheet | Guide; pack steps 1 to 8; SAL-07, FIN-03, FIN-04, FIN-06, FIN-07, HR-04 | Daily Tally work is 35th and 36th, under personal entries |
| HR | Leave to decide; Team attendance; People; monthly salary sheet; now and then shifts, holidays and offices | HR-01 to HR-04 and the grants; no guide and no pack, so the order is a guess | HR settings are under Admin, away from the rest; no guide (F35); search finds no person |

Common to all: own leave, attendance, incentives and expenses, four entries in every menu.

## 6. Not seen
- **Pictures opened in the repository, each in `desktop-light`, `desktop-dark` and `phone`:** `notification-centre`, `notification-settings`, `help-panel`, `not-found-tele-caller`, `profile`, `screen-pop-customer`, `screen-pop-new-lead`, `screen-pop-several` and `orchestrator-late-notice` (27 pictures). `design.png` is left to the `field-system` area and `print-guide-tele-caller.png` to `print-mail`.
- **Made for this audit and not kept:** the menu of each role in light, dark and on a phone, and each part of the shell with its states in all three. Eight are kept, in `pictures/`.
- **The last-resort error page:** it needs the root layout itself to fail. Read in code only.
- **An error screen with its reference:** the failures that could be caused safely were in the browser, which have none. The reference was seen on a failed list.
- **Alerts turned on, off or blocked:** alerts are not set up on a local run, so only "Alerts are not set up yet" was seen. "Your guide is being prepared" and its later steps were not run.
- **Higher contrast:** turning it on writes to the person's profile, and no picture was taken.
- **The shell with a person's own larger text, a real screen reader or a real phone:** Chromium only, at 1280 × 800, 400, 360 and 320 px.
- **Focus hidden under the top bar when tabbing backwards** (WCAG 2.4.11) was not measured. Nothing in this area is dragged.
- **The online list behind the `web-design-guidelines` skill:** builders may reach no outside site, so the check used the design system and WCAG 2.2 instead.
- **The JavaScript sizes** are the budget file's own last measurements, not measured again.
