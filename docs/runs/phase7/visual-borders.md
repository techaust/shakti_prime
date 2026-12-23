# The borders between the visual briefs (Phase 7, step 3)

One page to confirm the twelve visual briefs at once, beside [the visual build's rules](visual-build.md). The lead confirmed every ruling, every advice and the order on 23-12-2026. Where a brief says otherwise, this page holds. A choice marked O is built by its advice until the owner says otherwise; one marked C waits for the client only where its row says so.

**Contents:** [What was read](#what-was-read) · [1. Borders](#1-borders) · [2. The marked choices](#2-the-marked-choices) · [3. New reads and functions](#3-new-reads-and-functions) · [4. Order](#4-order) · [5. The kit](#5-the-kit)

## What was read
- **Briefs**, each whole, on 23-12-2026: `vs-shell` 75da6a8cb, `vs-home` f66ed9fca, `vs-leads` dfe64c1a2, `vs-sales` f69bbbaca, `vs-stock` e929e3ff9, `vs-projects` 876736b51, `vs-money` e35c2f62a, `vs-insight` 2cb78807c, `vs-settings` 37086d256, `vs-public` 4033ccae8, `vs-print` e9e0c2f18, `vs-field` 051639b61; `vs-kit` at f07ceab41 (07:27 UTC, still being built). Code: `main` at ae5d8a047 (06:54 UTC) and the `fix/fu-*` branches.
- **Merged fix slices,** from the log of `main` at that commit: fu-dev-scripts alone (#443, 22-12-2026). Every other `fu-*` branch and SR1 (#444) is unmerged.
- **How the borders were found:** a script set the paths, routes, journeys and message groups of each brief's *Files owned* and *Do not touch* against the 6,264 paths of `main` and the fix branches, folders and wildcards opened out. What two claim or none claims is in section 1.
- **The slices, by short name:** `shell`, `panels` (`vs-shell-panels`), `home`, `home-work`, `leads`, `customers`, `sales`, `prices`, `stock`, `returns`, `buying`, `projects`, `visits`, `money`, `people`, `insight`, `assistants`, `settings`, `settings-work`, `settings-systems`, `public`, `print`, `labels-mail`, `field`, `field-2`. That is 25 builds beside the kit. Three more are proposed: `shared`, `settings-people` and `close` (borders 1 to 3).

**The marks "(lead to confirm)", counted by script:** 183. Of these, 11 only explain the mark, so 172 are choices, and section 2 names every one by its number in its brief, counted from the top.

| shell | home | leads | sales | stock | projects | money | insight | settings | public | print | field | All |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 20 | 10 | 12 | 20 | 25 | 18 | 18 | 10 | 21 | 13 | 6 | 10 | 183 |
| not a choice: 2 | 2 | 3 | 2 | 3 | 3 | 2 | 2 | 21 | 2 | 2 | none | 11 |

## 1. Borders
**Ruled already by the lead:** `home-forms.tsx` is `settings`'; the root error and not-found pages are the shell's (its part `panels`); corners, the phone's text size and the menu's icons come with `shell`, from `feat/vs-kit-looks`.

### Three small slices that settle many borders
| # | Slice | What it holds | Why |
|---|---|---|---|
| 1 | `shared`, Tier A, half a day, beside `shell` | (a) `img-src` in `csp.ts` with its test and SECURITY's line, and one picture viewer in `components/files`; (b) `packages/domain/src/sales/ready-to-quote.ts`, the rule whole; (c) the hold of an action, `components/screens/use-held.ts`; (d) open leads by stage and by person, one function each, in a file of their own | `projects` and `money` both claim (a), and `visits` and `people` need it; `leads` and `sales` both write (b); `leads` and `assistants` both write (c); `leads`, `customers`, `settings` and `settings-work` need (d). No branch may stand on another, so the second one would build it again. **Without this slice:** (a) goes to `projects`, (b), (c) and (d) to `leads`, and the others merge after them |
| 2 | `settings-people`, Tier B | `/hr/{shifts,holidays,leave-types,offices,incentive-rules}`, their five screens (1,880 lines), `hr-text.ts`, `iso-day.ts`, their five help files | **Nobody has them:** `settings` gives them to `money` (mark 19), and `money`'s table of files gives them to `settings`. The hub lists them and their finance-hr findings are open |
| 3 | `close`, last | Home's tab Figures into Reports; the list of old type sizes emptied; the old question and guard parts gone; Leads without an owner off the settings; the six role guides; dead message keys | Each brief leaves these for "when the others have merged", and none is the last |

### Claimed by two
| # | What | Claimed by | Owner, and why |
|---|---|---|---|
| 4 | `components/agents/quote-suggestion-panel.tsx` | `assistants`; `settings` gives it to `sales` | **`assistants`.** Only `inbox-screen.tsx` loads it, at `/inbox`; `sales` says itself that it is theirs |
| 5 | `components/dispatch/dispatch-gates.tsx`, `actions/dispatch-gates.ts` | `sales` leaves them to `stock`, which claims them | **`stock`.** The dispatch's page and a serial's page use it; the order's page draws `OrderDispatchChecks` from it, so its name and props stay. fu-sales-truth and fu-stock-truth both change it first |
| 6 | `components/inventory/reservations-panel.tsx`, `actions/reservations.ts` | `sales`, `stock` | Panel: **`sales`** (the order loads it); `stock` only moves `ChangeDialog` to a file of its own. Actions: **`stock`** |
| 7 | `/settings/notifications`, `notification-settings.tsx`, the map from a kind of notice to who receives it | `panels` (in `packages/contracts`), `settings` (in `packages/domain`) | **`panels`,** page and map: it owns the rest of that folder, and its empty state needs the map. `settings` drops its point 11 |
| 8 | `/settings/profile`, `components/profile` | `panels`, `settings` | **`settings`,** with `home-forms.tsx`, which the page draws. `panels` drops that half of its point 13. The addresses `#dial-phone` and `#change-password` stay |
| 9 | `screens/stock-valuation.ts` and its journey | `stock`, `money` | **`money`.** It is the month-end check's (`/finance/stock-valuation`); no stock page imports it. `/inventory/valuation` is `stock`'s |
| 10 | `queries/admin/invitation.ts` | `labels-mail`; `settings` by its folder | **`labels-mail`:** one join for the letter |
| 11 | `screens/concierge` (`draft-line`, `visit-offers`, `keys`), `screens/copilot/copilot-panel.tsx` | `leads`; `settings-systems` by its folders | **`leads`:** the chat, Calling and Converting draw them. `settings-systems` has the two reports, `concierge-report.tsx` and `copilot-report.tsx` |
| 12 | `actions/agents.ts` | `assistants`, `settings-systems` | Each its own functions: the inbox's, and the settings' and reports'. Names stay, since `sales`, `leads` and the shell call them |
| 13 | `queries/projects/subsidy.ts`, `screens/projects.ts`; between two parts also `shell-palette.tsx` (`shell`, `panels`) and three files of the field app (`field`, `field-2`) | `projects`, `visits` | **`projects`;** `visits` adds its queue in a new file and merges second. The other two pairs are built one after the other, so the first part has them first. The projects list keeps `segment` and `step` in its address, which `insight` opens |
| 14 | `queries/crm/list-board-leads.ts` | `customers`, `settings-work` | **`customers`;** its count by stage goes to `shared` |
| 15 | `components/finance/job-figures.tsx`, `rows-table.tsx`, `payment-terms-screen.tsx` and `terms-editor.tsx` | `projects`, `sales` and `settings` beside `money` | `money`, `sales` and `settings`, in that order. All four briefs agree once `money`'s table is confirmed |
| 16 | `packages/contracts/src/projects/handover.ts`, `app.handover_kit_for_print()` | `projects` by its folder, `print` | `projects`; `print` adds the unit, one field |
| 17 | `role-editor.tsx`, `tokens.ts`, `command-palette.tsx`, `first-load.test.ts`, `components/privacy/grievance-contact-list.tsx` | `shell` or `panels` beside `settings`, the kit and `public`; the last by `settings-systems` and `public` | In that order: `settings`, the kit, the kit, `shell`, `public` (only its pages show it). The other changes only the lines it names, after the owner has merged |
| 18 | Lines of `nav.ts` and `menu.ts` after `shell` | seven slices | `shell` owns both. One line each: `insight` (Reports for the Store Manager), `prices`, `projects`, `visits`, `customers` (Duplicates under Customers), `people` (My work's address in the person's menu, which its brief says it does not touch), `settings-work` (two ids, with a help file each) |
| 19 | The names of the buttons that open a paper | `print` ("Open the quotation"), `sales` ("Open document"), `stock` ("Download the PDF") | `print`'s names, in the owner's screens |
| 20 | The six assistants' names and four levels | `settings-systems`, `assistants`, `home` | `settings-systems` writes them with its early check; the others read the same keys |

### Claimed by none, though one needs it
| # | What | Owner, and why |
|---|---|---|
| 21 | `components/loans/account-loans.tsx`, `loan-dialogs.tsx`, `actions/loans.ts`, `queries/crm/loans.ts` | `customers`, whose page shows them; the order's panel is `sales`' and also uses the dialogs, so props stay. Lenders are `settings`' |
| 22 | `screens/scan`, `components/inventory/use-inventory-text.ts`; `components/files/photo-place.tsx`, `send-file.ts`, `wait-for-file.ts`, `use-open-file.ts` | The first two are `stock`'s, and `returns` and `buying` use them unchanged. The four of `components/files` are `projects`' (three of the four screens that take a photo are its own) |
| 23 | Actions and helpers no brief names | `customers`: `document-names.ts`, `use-open-document.ts`, `actions/{documents,pin-codes}.ts`. `leads`: `actions/{sizing,dialling}.ts`. `sales`: `actions/finance.ts`. `settings`: `actions/{profile,sign-ins}.ts`. `projects`: `actions/discom-packs.ts`. `shell`: `actions/screen-pop.ts` |
| 24 | `layout.tsx` of `/leads`, `/inventory`, `/settings`, `/admin` (which words reach the browser), `i18n/client-namespaces.ts` | The area's first slice; the second adds its line. A new page without its line shows no words |
| 25 | The message group `sizing`; `qualification`, which `customers` lists though the card is `leads`'; the shared groups `loans`, `holds`, `documents`, `agents`, `common`, `errors` | `sizing` and `qualification` are `leads`'. In a shared group each slice changes only the keys its own files read, and adds new ones under a group of its own |
| 26 | 46 of the 75 help files: a script finds them in no brief | Each goes with its page. `leads`, `customers`, `money`, `people` and the three settings slices do not list theirs. `general.md` is `panels`' |
| 27 | The six role guides that `print` prints and nobody corrects | `close`; `projects` has the seventh |
| 28 | Journeys no brief names | `call-transcript`: `leads`. `ocr-trace`, `webhooks`: `settings-systems`. `field-phones`: `settings`. `session`: `customers`. `deferred-menus`: `shell` |
| 29 | `components/screens/{confirm-dialog,decision-dialog,leave-guard,use-leave-guard,views-menu}` | `shell` keeps them working; no area adds another. **fu-money-confirm and fu-settings-safety each create `confirm-dialog.tsx`, with different contents:** whichever merges second takes the first one's |
| 30 | The form's header that stays in sight and counts unsaved changes, with a bar at the foot | `shell`: asked by `settings`, `insight` (Targets) and `sales`; its brief has a header without the count |
| 31 | The list row's address for one lead (`leadHref`, `screens/palette.ts`) | `leads` changes that one function (its question 5) |
| 32 | The role's name "Tele-Caller (Lead Calling)", which `home` calls an internal name and leaves to `settings` or the lead; the seed says "Lead Conversion" | `settings`, in `en.json` alone, once the lead has given the words |

### Work no slice has
| # | What | Ruling |
|---|---|---|
| 33 | The Inventory Manager opens every order without the prices they may not see | A fix slice of its own, `fu-orders-without-prices`, Tier A, before `sales`, whose lists and page it shapes |
| 34 | A package label's file deleted after 30 days | A fix slice, Tier A (a worker and its definer), beside anything |
| 35 | The papers and projects of a joined customer: `app.merge_customers()` moves neither | A fix slice, Tier A, before `customers`: a test first, since it was read and not run |
| 36 | `fu-phone-signout`: no brief | The lead briefs it once SR1 has merged; `field` waits for it |
| 37 | `fu-field-leftovers` (what is left over at a site) | After `field-2`, once its rule is settled (section 2, field 9) |
| 38 | Hubs, bins and the other records of the whole group | **Has a slice:** fu-group-writes. `stock` says nobody takes it; that is out of date |

### Journeys that several slices change
The owner comes first and the others stand in brackets. Each slice changes only the steps on its own screens, and the later one takes the file as `main` has it.

- **`panels`:** `notifications`, `help` (shell, print). **`settings`:** `access` (shell), `admin`, `roles` (settings-systems), `finance` (sales), `profile`, `sign-ins` (none, by border 8). **`settings-systems`:** `privacy` (public).
- **`leads`:** `converting` (home, sales), `concierge`, `copilot`, `messages` (assistants, settings-systems), `sizing-agent`, `whatsapp-quotes` (sales, settings, assistants), `click-to-dial` (panels, settings-systems). **`customers`:** `customers` (sales, prices), `loans` (sales, settings), `documents` (settings-work), `triage` (assistants, settings-systems), `handover` (panels, settings, assistants), `uat` (sales).
- **`sales`:** `quotes` (shell), `orders` (prices). **`prices`:** `catalogue` (settings). **`stock`:** `inventory` (shell), `inventory-home` (home, insight, shell), `reservations`, `dispatch-gates` (sales), `stock-counts` (print). **`returns`:** `returns` (sales). **`buying`:** `imports` (prices).
- **`projects`:** `projects`, `qc-costs` (sales, settings-work), `subsidy` (visits), `project-handover` (shell). **`visits`:** `visits` (leads), `document-collection` (customers). **`money`:** `job-costs` (home, projects), `collections` (sales), `tally` (settings-systems), `stock-valuation` (stock).
- **`insight`:** `targets`, `reports`, `margins` (home), `phase6-reports` (settings-systems). **`assistants`:** `agents` (settings-systems), `orchestrator` (home, settings-systems). **`print`:** `print` (labels-mail, settings). **`labels-mail`:** `labels` (stock).

### Where two briefs disagree on a fact
| Fact | They say | The code |
|---|---|---|
| Why a claim was turned down | `field`: nothing stores a reason. `money` shows it | **`money` is right:** `expense_claims.rejection_reason` (`packages/db/src/schema/attendance-expenses.ts:182`), written by `expense-approval.ts`. What is missing is only the field in the phone's pull, so `field-2` can add it there |
| The line of steps | `projects`: no other area draws it. `leads`, `stock` and `returns` draw one too | The kit has built it (`packages/ui/src/step-line.tsx`). Nobody else builds one |
| Taking new leads, and Sign out | `shell` moves them to the person's menu; `settings` keeps them on Your details | Not a fact of today: follow `shell`, once |

### Settled after this page was drafted
| What | Ruling |
|---|---|
| `vs-shared` (border 1) and `vs-settings-people` (border 2) | Briefed on `feat/vs-shared` and `feat/vs-settings-people`; `vs-settings` and `vs-money` leave the five people settings screens to the second |
| The settings list | *Shifts, leave and holidays* is one line that holds three screens as tabs; *Offices* and *Incentive rules* are the other two. `shell` makes `menu.ts` able to say it |
| The month's calendar of `people` | It lets one day be picked, takes a mark with a spoken label, a first and a last month, and works inside a dialog, since `settings-people` uses it |
| Words | "Kinds of leave" for leave types and "Paid out" for a released incentive, on the pages of `people` and `settings-people` alike |
| Borders 33, 35, 36 | Briefed and being built: fu-orders-without-prices, fu-joined-customers, fu-phone-signout |

## 2. The marked choices
**How it is said:** a row holds the plain confirmations of one brief, each with its number and its choice; a choice that needs a word of its own has a row. Whose: L the lead, O the owner, C the client. "Yes" means as the brief has it.

| Brief | No. and choice | Advice | Whose |
|---|---|---|---|
| shell | 1 Tier B; 3 two parts, `panels` second; 4 each menu id in one place; 5 Leave and Incentives in two places, marked under People; 6 no Buying for a Field Engineer; 7 Hubs and bins a tab of Stock; 8 pins by the role's key; 9 a flat menu starts with the pins; 18 Who takes leads a tab of Leads; 19 staff search for others than the Executive not built; 20 an unknown address has no menu; 10 the dark line of the present entry `border-strong`; 11 the menu folds to icons; 12 the company list does not say whether an open order stays; 13 the phone's bar, one-word names at 12 px; 14 one switch for new leads for each company; 16 each area moves its own way back; 17 the filter row shown on `/design` only | Yes. 16: with the page's own slice, so that no page has two ways back | L |
| shell | 15 My work opens `/hr/leave` until `money`'s part | Yes; `people` changes the address (border 18) | L |
| home | 1 Tier B; 3 two parts; 4 `/home?list=` shows the rows until the area's own list can; 5 twelve marks a lane; 6 several roles on one page; 8 the morning card short; 9 handed-over leads by their lock; 10 a journey for each role | Yes. 1: it is A if a read crosses companies in one statement | L |
| home | 7 the tab Figures until `insight` takes it | Yes, but `insight` does not take it: `close` does | L |
| leads | 1 the branch `feat/vs-customers`; 2 Tier A twice; 5 ten seconds to undo; 7 the number keys can be turned off; 8 a draft over 600 characters goes as the person's own; 10 My calls in the header; 11 what Needs attention holds; 12 the filter by source set by the address | Yes | L |
| leads | 4 the stage line built there; 6 who owns the hold; 9 the step `quote_ready` between two others | 4 no: the kit has it now. 6 `shared`. 9 yes, on `shared`'s rule | L |
| sales | 1 Tier A twice; 3 `prices` split off; 4 Follow up holds quotes run out in the last 15 days; 5 the first item and how many more; 6 the grid leaves; 8 one builder for both; 10 no Send again; 11 no phone number on a quote; 12 the tax of each line folded; 13 one Needs attention for all roles; 14 Since from the confirmation where no time is kept; 16 the entry points to `/price-master`; 17 the group's price with All companies; 18 each price saved by the command that exists; 19 only a draft typed down; 20 owing with no limit set counts | Yes | L |
| sales | 7 ready to quote, written once; 9 the search box with suggestions | 7 in `shared`. 9 the kit: four slices ask (section 5) | L |
| sales | 15 a dealer's limit and dues shown before the order is made | Yes: the same people read it a step later, once it is held. **A new right to see** | O |
| stock | 1 two more branches; 2 Tier A; 4 three parts; 5 the rights held in every company chosen; 6 opens on what runs low for who may order; 7 an item an order waits for is listed without a rule; 8 no "there are now" box; 9 Extend only near its day; 11 a hold said once; 12 the trip's form; 13 the WhatsApp sentence; 14 no undo of one pick; 15 no "new one in its place"; 17 the tabs nobody drew are here; 18 Goods received into Received; 19 no running total on the purchase form; 21 a tab's count stops at 99; 22 `listHubs()` repaired and `listHubNames` added; 24 a line in `js-budget.json`; 25 the table of shared files | Yes | L |
| stock | 10 the comparison of quotes over a category stays | Yes, under More | O |
| stock | 16 no colour after ten days without a vendor's answer | Yes: show the days; the number is not ours to choose | O |
| stock | 20 three new writes for imports | Build Throw away, and the ready-made file; the other two not now | L |
| stock | 23 who may change hubs, in a fix slice | Yes: fu-group-writes | L |
| projects | 1 the branch `feat/vs-visits`; 2 and 5 Tier A; 4 two parts; 6 the order of what a project waits for; 7 nothing dragged between steps; 8 a rooftop's other stages without days; 9 the way to a map outside; 12 one company at a time on the board; 13 over five columns slide; 14 a drop asks first; 15 a leave's line cannot be removed; 16 the queue's filters; 17 a Field Engineer keeps the queue of their own; 18 its lines of the menu | Yes | L |
| projects | 10 the parts built there; 11 the content policy | 10 the line of steps from the kit, the other three there. 11 `shared` | L |
| money | 1 Tier B; 3 `people` split off; 4 addresses stay, `/my-work` new; 5 four age groups; 6 the band says receipts to match; 7 the tabs of claims; 8 Approve on the row only within a limit; 10 four Tally tabs, each an address; 12 Incentives only with a line; 13 More does not repeat the person's menu; 16 the office from those kept; 17 one company at a time | Yes. 8: with no limit set, every row says Open | L |
| money | 9 the content policy; 11 the sum taken back; 14 the month's calendar; 18 the table of shared files; 15 Accept all goes | 9 `shared`. 11 leave it out, as the read does on purpose. 14 `people` builds it, and `settings-people` uses it for holidays: `visits` draws a week, not a month. 18 as section 1. 15 yes, as drawn; the report names it as a function taken away | L |
| insight | 1 Tier B; 3 `assistants` split off; 4 the Store Manager keeps the stock reports; 5 one meaning of Orders; 6 working days if a query has them; 7 Undo waits in the page; 8 Add both for calls only; 9 a file as its text, in parts | Yes. 6: calendar days otherwise, and the sentence says which | L |
| insight | 10 four parts asked of the kit | Section 5: three yes, the dot plot no | L |
| settings | 1 Tier A; 3 two hub entries more; 4 no numbers on the hub; 5 what counts as missing; 6 an invitation counts from the first day; 7 a sentence for each role; 8 permissions by module; 10 "refused in the last hour" from the activity record; 11 the five commands stay; 12 the number of running projects left out; 13 voice's spending on the assistants' page; 15 the assistants' names; 17 `agents.settings.save`; 18 one company's privacy cases | Yes. 3: put them in `shell`'s table now | L |
| settings | 2 three parts; 9 the map of who receives a notice | 2 four, with `settings-people`. 9 yes to the map, in `panels` | L |
| settings | 14 Leads without an owner go to Leads; 20 Who takes leads goes to `leads` | Yes, both with `customers`; 14 taken off the settings by `close` | L |
| settings | 16 Stop all assistants asks first | Yes: one question, nothing typed. It stays in sight, as the rules say, and it changes fu-settings-safety's one press | L |
| settings | 19 shifts, holidays, leave types, offices and incentive rules to `money` | No: `settings-people` | L |
| public | 1 Tier B; 3 three kit modules and a notice; 4 no script of its own; 5 the code last; 6 the credit on the landing page; 7 its own form parts; 8 the companies at the end; 9 the four parts as drawn; 10 no date until one is given; 11 the check when needed; 12 waits of 10 and 3 seconds; 13 one slice | Confirmed by the lead | L; the date of 10 is C |
| print | 1 Tier A and B; 3 two parts, the second on `feat/vs-labels-mail`; 5 one look for Cancelled; 6 a bin's large part; 4 a place for the customer to sign a quotation | Yes. 4: staff already upload a signed copy | L |
| field | 1 and 3 Tier B, then A; 2 two parts; 4 no package; 5 the theme kept on the phone; 6 the order of what comes next; 7 Save for later goes; 10 how its journeys and pictures are made | Yes | L |
| field | 8 the table of what is not built | Yes, less the claim's reason, which exists (section 1) | L |
| field | 9 `fu-field-leftovers`, a slice of its own | Yes. Whether stock moves at the site or when the store receives it is a rule of the business | L; the rule O |

### Questions the briefs leave without the mark
| Brief | Question | Advice | Whose |
|---|---|---|---|
| sales Q1, Q2 | Q1 "Retail" or "Farmer" for the price; Q2 Follow up a day before, or five | Q1 Retail stays. Q2 a day, the notice's own window | O |
| sales Q3 to Q5 | Q3 is mark 15, Q4 is mark 9, Q5 is marks 1 and 3 | As there | O; L; L |
| leads Q1, Q3 to Q6 | Q1 two builders; Q3 a joined customer's papers; Q4 the daily target and the first call's limit; Q5 one line of `palette.ts`; Q6 PRD TEL-03 before the drawing | Yes to Q1, Q5, Q6. Q3 border 35. Q4 both show as not set | L; Q4 C |
| leads Q2 | "Customer asked for no more calls" where no consent is on record | Offer it only where there is one, and Close as lost elsewhere. A record of a refusal is a slice of its own | O |
| stock, owner's 1 to 3 | 1 is mark 16; 2 is mark 10; 3 who may import | Nothing changes for 3 | O |
| projects | PROJ-6 the days a step may wait; PROJ-1 the papers of each step | Neither stops the build | C |
| insight 1 to 8 | 1 to 7 are marks 3, 4, 5, 7, 9, 6 and 10; 8 the recording's question only before Teach | 8 no: before every talk, as the blueprint has it | L; 8 O |
| settings, for the lead 1 to 8 | 1 mark 2; 2 mark 16; 3 mark 15; 4 `crm.pipeline.save` and mark 17; 5 marks 6 and 10; 6 marks 3 and 4; 7 `checks-ok` on three pull requests; 8 the rest. Beside them: whether a Project Manager reads steps, checklists and papers | Yes to both commands; `checks-ok` is the owner's. For the Project Manager nothing changes until answered | L; 7 and the last O |
| print 1, 2, 4, 5, 7, 8, 9 | the bank account on a quotation; a person's own phone on a paper; the challan printed again; a hub's phone; an email for a cancelled order; a paper for a confirmed order; a guide for HR | 1 it stays. 2 the company's phone. 4, 5, 7, 8, 9 not built | O |
| print 3; 6 | the exact sum in the UPI code; the label printer and its stock | 3 it carries the sum, with the bank account beside it | C |
| print 10, 11 | 10 the split, the signature, one look for Cancelled, the bin's rule, emails in two forms; 11 the count sheet's page is `print`'s | Yes | L |
| field | beside the marks: no typeface of our own, Your other jobs stays, Settings keeps four things, the borewell only a picture; 18 leftovers, mark 9; 19 a customer who cannot sign | Yes. 19 waits; no slice builds it | L; 18, 19 O |

## 3. New reads and functions
**Rule:** one read, one owner. Where two need it, the first of the two to merge (section 4) builds it, and the second imports it. Costs are the briefs' own; "est." was reasoned, not measured, and every one is measured again at the early check.

### Asked for by more than one
| Read or rule | In the briefs | Cost | Built by; used by |
|---|---|---|---|
| Picture policy and viewer; ready to quote; the hold; open leads by stage and by person | border 1; settings A and B, leads R7 | leads by person small, by `opportunities_entity_owner_idx`; ready to quote not measured: over 100 ms, only the leads changed in 90 days | `shared`; as border 1 |
| Late first calls by person; leads with no owner | home M4, M5; leads R3, R4, R8 | M5 cheap. R3 adds to a view of 127 to 316 ms: no second pass over the leads | `home`; `leads`, `customers` |
| Chats that wait | home M2; leads R5 | one row; the list small, over partitions | count `home`; list `leads`, on the same condition |
| Callbacks of the day | home M1; leads R2 | cheap; R2 in the queue's own statement (57 to 94 ms) | `home`; `leads` proves the counts equal |
| What a project waits for, and late | home M6, M17; projects' rule; visits' queue | 58 ms for four companies, 37 ms for the largest | `home` counts by `stepClock()`; the rule `projects`; `visits` and `home-work` import it |
| Papers missing at a step, for many projects | projects, visits | one by one 0.6 s: a definer over a list, aim under 50 ms | `projects`; `visits` |
| Visits of the day; checks to sign off for a company (index I3) | home M18, M17; visits | at most 10 rows; I3 only if its plan needs it | `home`; I3 by `home-work`, never by `visits` |
| Running low; how far a count is; dispatches with what holds them; deliveries by day (index I1) | home M15, M16, M13; stock S2, S11, S7, S8 | S2 100 to 300 ms, the dearest; S11 under 50; S7 50 to 100 as a set; S8 under 20 | S2, S11, S7 `stock`; M13 and I1 `home`; M15 and M16 imported by `home-work` |
| Purchase orders to approve, expected and late | home M10, M14; buying B1 | at most 10 rows; B1 20 to 60 ms, 50 to 150 with a search | M10 `home`; B1 `buying`; M14 `home-work`, by B1's rule |
| Money past its date; who to ask first | home M11, M19; money 1 | 43 to 107 ms at 30,000 orders, on fu-finance-speed's statement | M11 `home`; the page `money`; M19 `home-work` takes its first five |
| Claims to check and to pay, Tally's four counts | home M21; money 4, 5 | small | `money`; `home-work` |
| A dealer against the limit | home M22; prices R14, R15; sales R6 | R14 123 to 137 ms for 200 dealers; R15 1 ms | one function from `homeCredit()`: `prices`; `home-work` imports. The definer is `sales`' |
| Held orders (index I2) | home M12; sales R7, R8 | R7 7 to 14 ms; R8 74 ms, 126 with the loans | top three and I2 `home`; lists and counts `sales` |
| Who is at work today; who is away on some days | home M8, M23; money 14, 12 | a few statements a company; 12 medium, no index on days | M8 `home`; the rest `people`; `home-work` imports 12 |
| Jobs over budget | insight point 7; money 10 | insight none more (233 ms, sorted in code); money's is dear: summary p95 311 to 324 ms | the rule and the count `money`; `insight` uses the rule |
| What a company's papers lack | settings A; sales | none: a pure function out of fu-papers' `companyPaperGaps()` | `settings`; `sales` imports what fu-papers has |
| A customer's name in a list's search | sales, stock S9, S13, buying B1, visits | 6 to 109 ms, by fu-shell-search's `app.customer_search_ranked()` | nobody writes another; S9 needs a definer for dispatches, `stock` |

### Asked for by one
| Slice | Reads, with their cost | New functions |
|---|---|---|
| `shell`, `panels` | `loadOwnPresences()` under 1 ms, est.; `listNotices()` names a project, dispatch or purchase order: two look-ups a notice, est. | the header's places, filter row, phone's bar, settings hub; notices by kind, Help for the reader's own role |
| `home`, `home-work` | M3 the converter's lines; M7 this week beside last; M9 orders by day, at most 62 rows a company; M12 companies and unpriced lists; all est.; M20 reminders sent today (index I4 if needed) | the day line, this week, orders compared |
| `leads` | R1 the lead's page, small; R4 the converters' team, medium; R6 answered today and all chats, **an index** on `whatsapp_threads`, medium without it | a lead's page, undo, number keys off, Answered today |
| `customers` | R8 the leads list 18 to 46 ms today; R9 its counts, medium; R10 customers 85 to 108 ms, With open work not measured; R11, R13 small; R12 the page in parts, less than 142 to 171 ms | **`crm.contact.add`**; history searched |
| `sales` | R1 10 ms; R2 8 to 11 ms; R4 less than today; R5 7 to 13 ms; R6 1 ms, **`app.dealer_order_credit`**; R9 a few rows; R3 on `shared`'s rule | who a quote is for, item search, running total, credit box, an order's history |
| `prices` | R10 2 ms; R11 3 ms; R12 5 and 11 ms; R13 2.2 ms | an item's page, a list typed down, a dealer's page |
| `stock`, `returns` | S1 under 50 ms by item; S3 shared with S2; S4 under 20; S5 and S6 under 10; S9 50 to 150; S10 under 10; S16 under 5; S12 under 20 ms; S13 and S14 under 50; S15 under 20 | search of dispatches, a vendor's rates on an item; a return and a claim started here, a tip on waiting orders |
| `buying` | B2 under 50 ms; B3 under 20; B4 20 to 60; B5 under 20 | **`imports.job.discard`**, a ready-made file, a vendor's page |
| `projects` | states 3.3 ms; Finished 1 ms; papers asked for and filed under 1 ms, est.; people 20 ms; villages in the search, to measure | By step; an answer and its day in one save; Handed in on; a sign-off closes its step (**four commands changed**) |
| `visits` | the queue 12 ms; papers to check under 1 ms, est.; papers asked for a few ms, est.; one visit under 2 ms, est.; visits waiting 3.2 ms a company | one queue, Move to the first free time |
| `money` | 2, 3, 7 small; 6, 9 medium; 8 to measure | which order a Tally change touches |
| `people` | 11, 15 small; 13, 14, 16 medium; 17 inside the read that takes 817 ms for 2,000 people | My work, who else is away, a month's calendar |
| `insight` | the period before 8 ms a month, 60 to 110 a year; leads by business line 80 to 103; the slowest tenth about 68; targets about 16 | comparison, Copy last month, bars with a table |
| `assistants` | Decided in 30 days, **an index** on `done_at`; waiting by kind; files by name; a file's passages; rules from a file; the Playbook's counts: none measured | undo, Add both, a file read in parts |
| `settings`, `settings-work` | users by view and counts; refused in the last hour, by `audit_logs_actor_created_idx`; `admin.user.read`; the count by stage, from `shared` | a person's page, find a permission; **`crm.pipeline.save`** |
| `settings-systems` | last month to the same day, twice the rows; a run's subject; the share by week, at most 14 rows; spending for either control | **`agents.settings.save`**, a verdict on the connections |
| `public` | none | the check out of sight, Send it again, Print, links to the officers |
| `print`, `labels-mail` | three fields in `app.proforma_for_print()`, a unit in the kit's; the role in an invitation, one join | what to pay now, UPI code, tax by rate, read larger; emails as letters |
| `field`, `field-2` | none; then A own check-ins of two days, B two names by key | theme on the phone, what comes next, earlier answers, what this phone keeps, a choice for each answer |

## 4. Order
**Every slice waits for** the kit, `shell` and fu-page-weight, unless its row says otherwise. fu-page-weight merges after fu-shell-search.

| Slice | Waits for as well |
|---|---|
| `shell`; `panels` | `shell`: fu-shell-search, and fu-settings-safety for one line. `panels`: `shell`, fu-files-guides |
| `shared` | fu-sales-truth. Not `shell`, not the kit (the hold's notice comes with its users) |
| `home`; `home-work` | `home`: fu-sales-truth, fu-finance-speed, fu-stock-truth, fu-projects-truth, fu-hr-leave, fu-inbox-knowledge. `home-work`: `home`, `stock`, `buying`, `money`, `projects`, `prices`, `people` |
| `leads`; `customers` | `leads`: `shared`, fu-sales-truth, fu-messaging-controls, fu-sales-assistants, fu-voice-fallbacks (it changes the call's text; the brief does not name it). `customers`: `leads`, fu-shell-search, border 35 |
| `sales`; `prices` | `sales`: `shared`, fu-sales-truth, fu-sales-assistants, fu-shell-search, fu-finance-speed, fu-papers, fu-stock-truth, border 33. `prices`: `sales` |
| `stock`; `returns`; `buying` | `stock`: fu-stock-truth, fu-papers, fu-shell-search, fu-sales-truth, fu-group-writes, `home` for I1 (else `stock` makes it). `returns`: `stock`. `buying`: fu-imports-truth, fu-stock-truth, fu-papers and fu-shell-search |
| `projects`; `visits` | `projects`: `shared`, fu-projects-truth, fu-papers, fu-shell-search. `visits`: `projects`, fu-visits-race, fu-hr-leave |
| `money`; `people` | `money`: `shared`, fu-money-confirm, fu-finance-speed. `people`: `money`, fu-hr-leave, fu-field-jobs |
| `insight`; `assistants` | `insight`: fu-sales-assistants, fu-finance-speed, fu-stock-truth. `assistants`, which shares no file with it: `shared`, fu-inbox-knowledge, fu-voice-fallbacks, fu-files-guides, fu-projects-truth |
| `settings`; `settings-work`; `settings-systems` | `settings`: `shared`, SR1, fu-settings-safety, fu-messaging-controls, fu-papers, fu-shell-search and fu-field-jobs (both change the list of people; the brief does not name them). `settings-work`: `shared`, fu-settings-safety. `settings-systems`: SR1, fu-voice-fallbacks, fu-test-suites, fu-money-confirm, fu-sales-assistants, fu-inbox-knowledge, fu-settings-safety |
| `settings-people` | fu-hr-leave, fu-money-confirm, `people` for the calendar |
| `public`; `print`; `labels-mail` | **None waits for `shell`.** `public`: fu-papers. `print`: fu-papers, fu-files-guides, fu-stock-truth. `labels-mail`: fu-papers, SR1, fu-field-jobs. `print`'s point 9 needs the shell's header, and `labels-mail`'s point 14 reads `public`'s words: each comes last in its slice |
| `field`; `field-2` | **Neither waits for `shell` or fu-page-weight.** `field`: SR1, fu-field-jobs, fu-projects-truth, fu-phone-signout. `field-2`: `field` |

**The fix slices to merge first:** fu-shell-search, then fu-page-weight (every area waits for them), fu-sales-truth, fu-papers, fu-stock-truth, fu-settings-safety, SR1 with fu-field-jobs. fu-test-suites goes before fu-group-writes. fu-ci-journeys and fu-merge-guard free no slice.

**Twelve seats.** A review goes to a seat of another number, so in each step the seats without a build take the reviews.

| Step | Opens when | Side by side |
|---|---|---|
| 1 | the kit, fu-shell-search and fu-page-weight are on `main` | Whole builds: `shell`, `shared`, `public`, `print`, `labels-mail`, `field` (6); `shared` can open before the kit is on `main`, and `field` waits for fu-phone-signout, which has no brief yet. **Early checks,** which are reads, commands and their tests and touch no screen, as soon as the fix slices of their row are on `main`: `home`, `stock`, `projects`, `money`, `settings`, `buying` (6). `leads` and `sales` start once `shared` has merged, `settings-systems` as a seat falls free |
| 2 | `shell` is on `main` | Twelve: `home`, `panels`, `leads`, `sales`, `stock`, `buying`, `projects`, `money`, `insight`, `settings`, `settings-work`, `settings-systems` |
| 3 | the first of each pair is on `main` | Nine: `customers`, `prices`, `returns`, `visits`, `people`, `assistants`, `field-2`, `settings-people` after `people`, `home-work` last; three seats review. `assistants` may come earlier, in any free seat |
| 4 | all are on `main` | `close`, then pictures and journeys once over the whole |

- **They merge one after another,** each taking `main` in first. In step 2: `home` (its indexes and counts), `projects`, `stock`, `buying`, `leads`, `sales`, `money`, `insight`, `settings`, `settings-work`, `settings-systems`; `panels` anywhere.
- **Never at the same time:** `shell` with a slice that makes staff pictures; the two parts of one area, unless the first is past its early check and both know their files.
- **`checks-ok` from the owner** for new lines in `js-budget.json`: `shell`, `leads`, `customers`, `prices`, `buying`, `projects`, `visits`, `money`, `people`, and the settings slices with new pages.

## 5. The kit
Read at f07ceab41. The kit's lane builds what two or more ask and lists the rest.

| Asked | By | In the kit | Ruling |
|---|---|---|---|
| Tabs, band, section, facts, figures, things to do, plain table, empty, failed and loading states, More, question, tick box, radio buttons, switch, filter, number with minus and plus; the notice band; the line of steps | all areas; public, shell; projects, leads, stock, returns | built | none |
| Tick box, facts, band and notice, day line, each a module of its own that a public page can import | public | built, each with its own entry in the package's `exports` | none |
| Day line: a thing of the whole day, a mark as a link, words read out, no script | home, public | built | its two-lane form on a phone: `home` looks at it on `/design` before it starts |
| A choice of period, and a sorting sign on a table's heading | home, insight | plain table has no sorting | **kit**: two ask |
| Search box with suggestions, by keyboard | sales, buying, visits, returns | no | **kit**: four ask, and an accessible one is not built twice |
| A list beside the chosen item, one at a time on a phone | assistants, leads, money | no | **kit** |
| Notice with a button and a clock that stops | leads, assistants | toast only | **kit** the notice; the hold's logic is `shared`'s |
| Bar at the foot that counts changes; form header that stays | insight, settings, sales | no | **`shell`** (border 30) |
| Question with a box of its own (a weight, a day, a list) | stock, money, insight | a reason box only | **kit**: room for one field of the caller's |
| Bar against a limit or a goal | sales, money, insight, home | bar chart, no single bar | **kit**; Home's `ProgressMeter` then goes |
| A fold ("Earlier rates", "HSN and GST of each item") | sales, settings, returns, leads | no | **kit**: the browser's own `details`, in the kit's look |
| Picture viewer; photo with a caption | money, projects, visits, people | no | viewer `shared`; caption `projects` |
| Dot plot | insight | bars and lines | **not built:** bars, over budget first, say the same |
| Month's calendar; strip of days | people, `settings-people` | no | `people`, in `components/hr` |
| Ticked list; history of a record | projects; sales has a history too | no | `projects` the first; each its own history, drawn with the kit's section and facts |
| Sun, ground, high-contrast colours and icon names for the phone | field | tokens built; icons are the web's | `field` draws its own icons by the kit's table of names |
| Corners, sizes, 15 px on a phone; menu icons | shell | on `feat/vs-kit-looks` | merges with `shell` |
