# The design proposal: drawing it (Phase 7, step 3)

| | |
|---|---|
| Branch | one per lane, `design/<lane>`, from the proposal's branch; the lead gathers them there |
| Runs on | the seats (seats protocol v2.2); eleven lanes at once |
| Tier | C: a clickable drawing and documents; no application code |
| Usage | the direction, the kit and the pattern pages by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the lead puts the lanes together and shows the owner; **nothing of it is built in the app before the owner approves it** |

## Brief
The owner wants every part a person sees to be 10/10 ([DECISIONS](../../11-decisions.md), 20-12-2026 and 23-12-2026), and decides from this drawing. It is a set of static pages in [`docs/13-client-packs/design-proposal/`](../../13-client-packs/design-proposal/index.html), opened with any small web server from the repository's root. The lead drew the shell, the menu of every role, Home, a list, a record, a form and a settings page; your lane draws its area in the same language, answering [the audit](../../14-reviews/2026-12-ux-audit/readme.md) of it.

Read first: your area's audit whole, [the design system](../../08-design-system.md) §1 to §7 and §11, and the kit's `app.js`, `kit.css`, `pages/home.js`, `pages/sales.js` and `pages/settings.js`. Open those pages in Chromium in light, dark and phone before you draw. Load the skill `web-design-guidelines` if your session has it.

### The language, decided
1. **The day comes first.** The one bold thing in the product is the day line on Home, with the sun at the present hour. Everything round it stays quiet: no second decoration, no gradient, no shadow under a card.
2. **One menu, short.** At most 14 entries for the largest role and flat for a small one. An action is not a menu entry. A setting is not a menu entry. A person's own leave, attendance, claims and incentives are under My work.
3. **One place for actions:** the page's header, at the right; on a phone a bar at the bottom. One main action a page at most, one other beside it, the rest under More. A row carries at most one button. A serious action is under More, and its question names what happens on the button itself.
4. **The way back** is a small link above the title.
5. **A record says what it waits for** and who moves it on, before its details. When it waits for nobody, the band is not there.
6. **A list opens on what needs a person,** with views and their counts; search and filters are one row and apply at once; the first column is the name people use, a document's number under it.
7. **A page is read, not boxed.** Sections stand on the page with a heading. A box goes round something only when it is one thing to act on.
8. **A figure has a comparison or an action.** A figure that is zero and needs nothing is left out. Charts use `--c1` to `--c5` in that order, one axis, a line's name at its end, and the figures in words for a screen reader.
9. **Plain words,** by §11: a new person understands each on the first day. An empty state says what comes next with one button; a failed read keeps the page and offers Try again.
10. **A phone is drawn, not shrunk:** 44 px targets, no table cut at the edge, the main action in reach of the thumb.

### How to draw
- **Files:** only `pages/<lane>.js` and `pages/<lane>.css` (every selector starts with `.<lane>-`). They are in `index.html` already. Never change `kit.css`, `app.js`, `index.html` or another lane's file: what you miss in the kit goes into your report as one line, with how you did it meanwhile.
- **A page:** `page('<id>', { title, group: '3', nav: '<menu id>', role: '<roles that open it>', why, html: role => ... })`. The ids of the menu are in `AREAS`; use them, so that the menu's links work, and make the links between your own pages work. `why` is two sentences at most, for the owner: what changes for the person, and why.
- **Use the kit's helpers** (`head`, `tabs`, `filters`, `block`, `next`, `todo`, `facts`, `fig`, `btn` with `ask`, `st`) before writing markup.
- **What is on the page** is real work with invented records: Indian names, Rajasthan's places, the catalogue's kind of items, rupees with lakh commas, DD-MM-YYYY, 24-hour times. Every sum adds up. No real person, phone number or GSTIN; a phone number is never written out. Costs and margins only for the roles that may see them.
- **Do not add a function the product does not have,** unless the audit names it as missing; mark it in `why` as new.
- **Each page in three looks:** 1360 px light and dark, and Phone. Take the pictures with a throwaway Playwright script kept outside the repository, look at each one, and mend what is cut, crowded or uneven. Run axe over each page in light and dark. Do not commit pictures.

### The lanes
| Lane | Draws | Audits |
|---|---|---|
| `homes` | Home of the nine other roles, as `HOME.G`, `HOME.T`, `HOME.L`, `HOME.S`, `HOME.I`, `HOME.P`, `HOME.F`, `HOME.A`, `HOME.H`: each from the audit's list of what the role must see and act on first, with what a query already answers | home |
| `workspaces` | Calling, Converting (one workspace, two queues), Messages, Leads (list and board), the customer's page, two records that may be one customer | leads |
| `quotes` | Quotes, the quote builder with its item search and running total, a quote sent, Prices and items, Dealer credit | sales |
| `stock` | Stock and an item's page, Dispatch and one dispatch at each step, picking on a phone, a count and its review, Purchase orders, one order, receiving, Vendors and one vendor | inventory, procurement |
| `projects` | Projects, one pump project and one PM Surya Ghar project, the visit schedule, Papers and approvals as one queue | projects |
| `money` | Payments due, Expense claims and one claim with its receipts beside it, Tally work, Job costs, Attendance to decide, Leave to decide, My work (own leave, attendance, claims, incentives), Salary sheets | finance-hr |
| `insight` | Reports as one library, one report with its chart and table, Targets, the Agent Inbox, Ask and Files | home, public-knowledge |
| `public` | The landing page, sign-in, the code, a new password, the privacy notice (`bare: true`); a quotation, a delivery challan with its signing block, a proforma, a label; the invitation email | public-knowledge, print-mail |
| `field` | The field app on a phone (`bare: true`, its own five-part bar): Today, a job with its next work first, the survey, a checklist, the signature, Check in, a claim, no signal, changes to check | field-system |
| `setup` | Settings: pipelines and stages, team and one role, message templates, steps and checklists, Is everything working, Tally, the assistants and one assistant's report | settings |
| `rest` | What no other lane holds: Returns and leftovers (the list, one return being decided line by line, logging leftovers), Warranty claims and one claim, Imports (the list, choosing a file for each kind, matching, the check with rows to correct, done), Staff and one person, Incentives and one statement, Talk to Shakti (before, during, what it wants to do), a recording and the dialog that adds a file in Files. `imports` has no menu entry: it opens from Settings and from More on the list it fills | inventory, procurement, finance-hr, public-knowledge |
| `system` | The system page: colours (what stays, what changes, the new chart colours beside the old), type, spacing, corners, icons (one per thing), motion; every control in each state; tabs, notice, table, dialog, sheet, toast; empty, loading and failed; the search box; the notification list | shell, field-system |

**Before you finish:** no console error on any page of the drawing; your pages reached from the Page list and, where they are menu screens, from the menu; no page wider than the phone. The report says which findings of the audit your pages answer, which they do not and why, and what you added to the kit's wishes. It is short, in the Report section, under your lane's name.

## How this slice runs
- **Your role:** you draw one lane, you are not the lead. `CLAUDE.md` calls every session the lead; that does not apply to you. Never open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service, force-push, delete a branch or install a package.
- **Where:** a seat of the push; work only in the worktree your lane prompt names. Run anything heavy through `bash tools/integration/heavy.sh`. No database is needed.
- **Push** after every commit, at least every 20 minutes. The last commit is `report: design-<lane> done`; there is no early check.
- **Stop trigger:** a decision above that cannot work for your area. Push `report: design-<lane> blocked` with the reason and what you would do.

## Report

### field (23-12-2026, seat 18, a cloud session)
**Drawn:** `pages/field.js` and `pages/field.css`, 12 pages in the Page list and 26 more that the buttons open. On a desktop a page shows two or three phones side by side (the screen, then the same screen a moment later or on another job); in Phone only the first shows. The pages: Today, a job, the survey, a checklist, material, the signature, Check in, Claims, no signal, changes to check, Settings, opening the app. Material, Settings and opening the app are beyond the lane's list: the bar and the job link to them, and the audit names a fault in each.

**Checks, on every field page:** 190 looks (light, dark, Phone in light and dark, and a 360 px phone) with axe, console errors, anything past the phone's edge, targets under 44 px and cut labels: 0 findings. Every link between the pages opens a page, every hidden page is reached, all 10 questions open and close, and all 43 pages of the drawing open with no console error. All 12 pages were looked at in light, dark and Phone, and the hidden pages in most of these.

**For the lead, `pnpm lint` fails on the drawing:** its last part lints `docs/`, and the pages use the globals of `app.js`, so ESLint reports `no-undef` (158 in `field.js`, 64 in `app.js` and `home.js`), and nothing else in `field.js`. It was so before this lane and will be so for every lane. It was left alone, because `eslint.config.mjs` is a checks file; the drawing's folder needs its globals named there, or to be ignored, before the branch goes to `main`.

**Findings of the audit answered:** F2, F4 (the way back is the job), F5, F6, F8 to F22 (F7 as "Found just now", F13 as "you can still check in"), F23 (a question before visit done, submit, remove, clear and sign out; taking back a survey photo is not drawn), F24 to F29, and F3's screen. F21 is answered for a finished step; a check-in or claim the office refused is not drawn on changes to check. F1 is a fault of the program that slice `fu-field-jobs` mends; the drawing shows each task starting clean. S1 to S20 belong to the lane `system`.

**New, and marked so in `why`:** the drawing of the borewell beside its three depths; a checklist sent back that keeps the right answers; what is left over at the site; accepting without a drawn signature; whether the person is in, and the day's check-ins; the list of what the phone keeps, by name. Two more need data the phone does not hold now: who changed a value at the office and when (changes to check), and who marked a step done.

**For the owner:** may a customer accept with a tick and a name in place of a signature? The checklist's items and limits are invented; the real ones are the workshop's.

**Decided here:** Today carries the day line down the screen, with the sun, since it is the app's Home, and Check in lists the day in the same way. The bar reads Today, Check in, Claims, To check, Settings, and leaves the screen while the customer signs and while the camera is open. Answers save as they are typed, so Save answers and Save for later are gone.

**Wishes for the kit, and what was done meanwhile:**
- In Phone the height of 780 px never applies, because `.app` is the container its own rule asks about, so the bar sits at the end of a long page. The field pages set their own height.
- `.b` as a link takes the colour round it, so it is grey inside `.empty`. Set again for the field pages.
- Icons missing: no signal, fingerprint. Drawn in `field.js` from Lucide.
- `head` has More without a place to go; a More that opens a sheet was made here (`moreTo`, `sheet`).
- A choice with its mark, a number with its unit, an answer with its own error, a photo tile and a row that opens something are made here as `pick`, `num`, `photos` and `lines`; the other lanes will need the first three.
- Home has one axe finding in light and dark (`landmark-unique`, the side menu) and one in Phone (`scrollable-region-focusable`, the day line).

**Not done:** the rules of the skill `web-design-guidelines` were not fetched, because they are on a site a builder may not reach; WCAG 2.2 AA and the design system were used.
### `homes`: 23-12-2026, drawn on a seat (lane 475, seat 3)
**Drawn** in `pages/homes.js` and `pages/homes.css`: `HOME.G`, `.T`, `.L`, `.S`, `.I`, `.P`, `.F`, `.A` and `.H`, shown by Home for each role, and each a page of its own in the Page list (`homeg` to `homeh`). Two more pages: `homequiet` (little waits, no target set) and `homepartly` (one part failed, one loading).

**The audit's findings these pages answer:** F1, F2, F3, F5, F6, F8, F11, F12, F13, F20, F24, F26, F30, F31, F32, F33 and F34; F4 in the drawing's words (each line names the records its button opens; the screens' filters belong to their lanes); F7 in part (no line sends a person to a screen they cannot open, and a missing target says who sets it; "no limit is set" is not drawn, since here a limit is set); F22 and F27 for Home.
**Not answered here:** F9 (the Executive's page is the lead's), F10, F14, F15, F17 to F19, F21, F23, F25, F28 and F29 (reports and Targets, lane `insight`), F16 (the menu, the lead's), F35 (the company switcher, the shell).

**What the drawing shows and no query answers yet:**
- General Manager: this week beside last week (marked new).
- Sales Team Lead: the hours of a team's callbacks (marked new; `listTeamQueues` gives counts only) and the names behind a late call.
- Lead Converter, when little waits: how many sent quotes have no answer.
- Store and Inventory Manager: the customer who collects today is a `collect` dispatch, but nothing records the day they come.
- HR: who else in the team is away on the days asked for was not checked against `getLeaveScreen`.
- **A dispatch has no planned hour** (the table keeps when it was packed, left and arrived), and a purchase order has a day only. These pages draw what left, what is packed since when, and "expected today" as a long bar; the pattern page Home gives the Executive "Kotputli" at 12 and "Dausa" at 16, which the product cannot know today.

**Decisions the brief did not settle:** a role whose work has one clear start has its main action in the header (L, S, I, P, F, and T); G, A and H have it on the first row, as the Executive's page does. Accounts has no "Record a payment", because payments come from Tally. The Lead Converter's list shows an order waiting for a payment, not one held for credit: in the drawing's one day the only held order is another company's.

**Wishes for the kit, and how each was done meanwhile:**
- The phone frame never takes its 780 px height (`.stage.phone .app` sits in a container query on `.app` itself), so the bars stand at the page's end and a short page shows grey: a minimum height on `.homes-page`.
- The day line: grey words on a done event are 4.24:1 (`--muted` used); the sun's line runs through the words (events drawn above it); an hour on a phone is too narrow for a name (996 px wide line) and a long event loses its words when scrolled (they stay in sight); it cannot take the keyboard's focus, and its spoken label does not say its items (both added).
- `block` links are 22 px high on a phone (44 px), and a date breaks over two lines (`nowrap`).
- Missing helpers, drawn as `.homes-` styles: a target's bar, bars with a value, a choice of period, a sort heading, a failed part and a loading part.
- For the shell: two landmarks share the name "Main", and the drawing's `why` line stands outside a landmark (axe's best-practice rules, on every page).

**Checks:** 11 pages, each at 1360 px light and dark and as a phone light and dark (44 pictures, looked at and mended): no console error, nothing past the phone's edge, no target under 44 px on a phone, one main button a page. axe over WCAG 2.0 to 2.2 A and AA: no violation in the 44; its best-practice rules name only the two shell points above. All 16 pages of the drawing opened from the Page list with no console error, Home opened as all 11 roles, and the links to the walk-in form and the order followed. The outside rules of the `web-design-guidelines` skill were not read (their page is outside the sites a slice may reach); `dataviz` was loaded for the bars.

**For the lead:** `pnpm lint` reads this folder (docs are left out of Prettier only) and fails on it: 218 errors here, 104 of them in `app.js`, `icons.js`, `home.js`, `sales.js` and `settings.js`, nearly all `no-undef`, because the pages share their helpers as plain scripts. The 114 of `homes.js` are all `no-undef`. The branch needs the folder named in `eslint.config.mjs` before its pull request; that file is a checks file, so no lane touched it.
### public (seat 17, cloud, 23-12-2026)
**Drawn** in `pages/public.js` and `pages/public.css`: 12 entries of the Page list, 26 looks. A page with several looks keeps them in one entry, with a small row above it ("In this drawing: First visit, Wrong password"). They are the landing page, sign in, forgotten password, the code, setting up the code, a new password, the privacy notice, a quotation, a proforma (to pay, cancelled), a delivery challan (delivery, collection, between hubs), labels (an item, a bin, a package) and the emails (invitation, new password link, wrong password notice).

**Answered from `public-knowledge`:** F26, F27, F28, F29 (one button opens the app on the phone, new), F46 to F52. F47 and F52 share one top, one foot and one look for a link on every public page. **From `print-mail`:** F1 and F2 (signing blocks, and a phone and an email under the company's name), F3, F4, F5 (new), F6, F7, F9, F10, F11 for these three papers, F12 (the UPI code is new), F14, F15, F26, F27, F31, F32, F33, F34, F37, F38, F39, F41, F42 for these three emails.

**Not answered, and why:**
- `public-knowledge` F1 to F25, F30 to F45, F53, F54: signed-in screens, drawn by `insight`, `system` and the kit.
- `print-mail` F13, F16 to F20, F28, F43: the purchase order and its email, the count sheet, the handover kit and the DISCOM pack are not in this lane. The header, the band of answers, the signing block and the foot fit all of them.
- F8, F21 to F23, F29, F30: what warns before a paper goes out, and where its button stands, belong to the pages it is opened from. One name is proposed for it: "Open the quotation", "Open the challan".
- F24, F25, F35, F40: a tagged PDF, the salary workbook, letter spacing in the PDF and the role guides are not things a drawing settles.
- F36 half: the company's and the paper's names are now equal in size and the violet is gone, but the four companies' papers differ at a glance only once their logos are here.

**For the lead and the owner to know:**
- Needed in the records before this can be built: a phone and an email per company (F2), a hub's address and phone (F14), the date a proforma was cancelled, a date for each version of the privacy notice, and the inviting person's name in the invitation.
- The robot check shows itself only when it needs the person; whether the check we use allows that on our plan is to be confirmed.
- The code on the 50 × 25 mm labels goes from 23 to 18.5 mm with its white border, which gives long codes their room. It must be tried on the real printer and scanner first.
- The proforma's dates ("By 08-12-2026") are the due dates of the order's payments; a payment due on an event without a date prints the event.
- The GST rates, HSN codes and amounts are invented. Phone numbers, GSTINs and account numbers are dots, and the codes to scan lead nowhere.
- The notice's words are today's, put in lists and a table. One heading is longer ("How to use your rights"); the client's legal review should see it again.

**Kit wishes:**
- A text box shows no focus: `.inp input` takes the outline off and nothing puts it on `.inp`. Mine have it (`.public-page .inp:focus-within`).
- `.ev.done` on the day line is 4.2:1 in light, under 4.5:1. Mine uses `--muted`.
- `.stage.phone .app` sits inside the container query of `.app` itself, so it never applies: the phone is as tall as the page, and the bottom bar and the header's buttons stand at the end of the page, not of the screen. My pages do not need it.
- A bare page has no top, foot or skip link in the kit; mine are `outside()` in `public.js`.
- A field (label, box, help, error, show password) and a row of looks have no helper; mine are `field()` and `strip()`.

**Checks:** all 26 looks in light, dark, phone and dark phone (104 pictures, all looked at): no axe violation (WCAG 2.0 to 2.2, A and AA), no text under 4.5:1 in light or dark, nothing outside the page, no paper longer than its A4 sheet, no label cut, no target under 44 px on the phone but the tick box, whose row is 44 px. No page wider than 360, 390, 780 and 1,000 px. No console error on any of the 17 pages in the list. Every link and form was pressed through, with the focus on the new heading, and the banned words were searched for (none; "500" occurs only inside amounts). The skill `web-design-guidelines` was loaded; its rules are on an outside site that was not reached, so the design system and WCAG were used.
### quotes (lane 477, seat 15, cloud, 22-12-2026)
**Drawn**, in `pages/quotes.js` and `pages/quotes.css` only. In the Page list: Quotes; Quotes, when they cannot be read; Who a new quote is for; New quote; New dealer order; A quote not sent yet, sent and ran out; Prices and items; One item and its prices; A new price list before approval; Dealer credit; One dealer's credit. The other views of the lists (such as Quotes: Accepted, Kits and Price lists) open from their tabs. The menu's Quotes, Prices and items and Dealer credit lead to them. The flow can be clicked: make a quote, send it, record its acceptance; the searches of the lists and the builder's items, quantities and total work.

**Beyond the lane's line:** New dealer order (the audit's findings on both builders) and One dealer's credit. **New in the product, marked in `why`:** New quote from the list with its step for choosing the lead (S33, S21), and prices typed down the list (S36). Not marked: the quote page's Call and Message buttons, and the running total, which replaces Work out the quote.

**Checked:** 23 pages and six more looks as other roles (29 in all), each at 1360 px light, dark and Phone: axe 4.14.1 over WCAG 2.1 A and AA found nothing in the app area, no console error, nothing wider than the phone, targets 44 px on the phone except the way back, tabs and heading links, which are the kit's. A script checked 63 things in the three looks (search, add, short stock, remove, a missing quantity, leaving, send, accept, More, approve, the focus after each), axe included; all passed on the last run. The pictures of the main pages were looked at one by one, not every view in every look. The current web interface guidelines were not fetched (an outside site); the skill's rules were applied from knowledge. No application check applies and none was run.

**Findings of [sales](../../14-reviews/2026-12-ux-audit/sales.md) answered:** S1, S7, S9, S11, S14 to S25, S26 (the file is named, its picture is an icon), S27 to S30, S33, S35 to S40, S56, S58; for Quotes, Prices and Dealer credit also S6, S31, S32, S50, S51, S52, S53.

**Not answered:** S2 to S5, S8, S12, S13, S42 to S46, S49 (the lead's Orders and order pages); S10 (a person of one company is not offered Add item: drawn only as a role's buttons); S34 in part (the maker's column and an order by urgency are there, column choice and saved views are not); S41 and S54 (the item form is not drawn); S47, S48, S55 in part (one table style and rule, no history for a kit); S57 and S59 (toasts and loading, the lane `system`).

**Wishes for the kit** (done meanwhile in the lane's own files):
- More opens a menu: `more()` is a button that does nothing.
- A dialog that can hold boxes, keeps the focus inside, goes on after yes, and comes up from the bottom on a phone.
- `.chip` needs `flex:none; white-space:nowrap` on a phone: the filters' words break over two lines (seen on Orders too).
- `table.cards` on a phone: the `.wide` cell after the right-hand cell, and the whole card opens the record; the name's link on Orders is 19 px high.
- A page with `hide` leaves the Page box empty: a page needs the name of the list it belongs to.
- A checkbox drawn from the tokens (S58), a quantity with minus and plus, a list of dated lines, a Load more row.
- `.day` cannot be reached by keyboard on a phone (axe, on Home).

**For the lead to decide:**
- The product calls the price list Retail; Home in the drawing calls it Farmer, so these pages say Farmer. One word must win.
- The record page of the lead has its main button in the band; rule 3 puts it in the header, so a quote has it in the header. The band holds it only for a decision (a held order, a list to approve).
- "New dealer order" on Orders has no link yet; the page is `#order-new`. "Open the quote" on the order has none either; the quotes are `#quote`.
- The top bar shows one company to a Lead Converter, while the drawn quotes and orders of Kavita are of several companies.
- The tax shares behind the totals are invented and stay in the drawing's code; no rate is shown.
### insight (23-12-2026, seat 12, cloud)
- **Drawn:** 21 pages in the Page list (`pages/insight.js`, `pages/insight.css`): Reports as one library; three reports (where leads and orders come from, job costs against budget, days for each project step), one with dates it cannot use and one that did not open; Targets; the Agent Inbox (waiting, a late step, a draft quote, just decided, decided); Ask (an answer, a new question, while it looks, earlier questions on a phone); Files, words found inside a file, a file open; and the Playbook, which no lane had and the menu opens. The other suggestions and rules are pages too, opened from their lists.
- **Checks:** 53 page and role pairs, each in light and dark at 1360 px with axe (WCAG A and AA and its best practices): no violation, no console error. The same 53 in Phone: nothing past the edge. The pictures of every listed page were looked at in all three looks and mended. Every link of the menu's screens goes only where the role may go. No application code, so no unit or security suite ran. No list was built, so there is no `EXPLAIN`. Skills loaded: `web-design-guidelines` (its rules are on a site this session may not reach, so the design system and WCAG were used) and `dataviz`.
- **Audit `home`, answered:** F10 (Download in one place), F14 and F15 (one library, five stock reports for the Inventory Manager, the twins folded), F17 and F29 (choices stay; ready periods that apply at once), F18 and F19 (steps in order; plain words for the statistics), F21 (jobs over budget first), F23 (targets in one grid, changed, cleared and copied), F25 (the message beside the date; the cursor is said in the note), F28 (figures at the right); F16 and F22 in part (one name per report; Payments due and Incentives stay menu entries, as the menu is decided). The other findings are Home's and the shell's.
- **Audit `public-knowledge`, answered:** Inbox F1, F4, F5, F16 to F18, F31 to F33, F35; Files F2, F12 to F15, F36, F37; Playbook F3, F10, F11, F19, F20, F34; Ask F6 to F8, F23, F24, F40 to F42; F30 on these pages ("assistant" throughout, "Agent Inbox" kept as the top bar's name).
- **Not answered, and why:** F9 in part and F21, F22, F43, F44 (Talk to Shakti is in no lane's list, and the microphone in the top bar opens nothing yet); F25 (loading states are the `system` lane's); F38 (the dialog that adds a file) and F39 (a recording's page) are not drawn; F45 (every page now shares one edge, but the kit names no width for reading); F18's reason for a rejection: Decided and Undo stand in for it. F26 to F29 and F46 to F54 are other lanes'.
- **New in the product, marked on the pages:** last month beside this month in a report, Copy last month, Undo within 10 seconds, the Decided list, and one press for the two calls to plan. The Undo needs each decision held 10 seconds before it runs.
- **Decisions taken:** Accounts and the Inventory Manager see an empty inbox, because no suggestion today is theirs to decide; the question itself is the heading of an answer in Ask; on a phone the Undo stands above the buttons, in reach of the thumb, where the design system says a notice goes at the top; the bars of the leads report are four steps of `--c1`, since a lead that became an order is also a lead, quoted and qualified; `--c2` marks what is over budget or behind.
- **Wishes for the kit:** (1) the phone is not 780 px high, because `.app` is its own container and the rule on it never applies, so the bottom bar stands under the whole page and a short page shows the ground below it; (2) a chip shrinks and breaks its words on a phone (`flex:none`, one line; done here); (3) in a card list a figure after a full-width cell falls to a row of its own (`grid-auto-flow:dense`; done here); (4) a card's link is 19 px high on a phone, `.crumb` and a block's link 22, a tab 42 or 43 (the whole row opens here; the others remain); (5) a chart's words shrink with it on a phone, on Home too (two widths drawn here); (6) `aside.side` needs a name, or axe reports it beside any other `aside`; (7) More opens nothing (a small menu is drawn here); (8) the top bar shows 6 in the inbox for every role: hide it for Accounts and the Inventory Manager; (9) HR Admin's Reports holds one report that its menu already has: drop the entry; (10) an undrawn page of a kind says "This screen is not drawn", which 10 of the reports show.
- **For the lead:** `eslint` checks this folder and fails on it (238 errors, in the kit's own files too, `no-undef` and unused names): the pull request needs the folder among the ignores of `eslint.config.mjs`, which is a checks file.
### setup (22-12-2026, a seat's cloud session, worktree `setup`)
**Drawn:** 27 pages in `pages/setup.js` and `pages/setup.css`, 26 of them in the Page list as "3: Settings: …" (the form for a new connector version opens from Tally's More only).

| Part | Pages |
|---|---|
| The way in | `set-all`, one list of settings per role, which a phone needs |
| Sales | `set-pipelines`, `set-pipeline-edit`, `set-results`, `set-results-failed` (a list that did not load) |
| Messages | `set-templates`, `set-template` |
| Projects | `set-steps`, `set-steps-edit`, `set-checklists`, `set-checklist-edit`, `set-papers`, `set-paper-add` |
| Team | `set-team`, `set-person`, `set-roles`, `set-role` |
| Is everything working | `set-working`, `set-working-fine` |
| Tally | `set-tally`, `set-tally-key`, `set-tally-version` |
| Assistants | `set-assistants`, `set-assistant`, `set-report`, `set-runs`, `set-run` |

**The audit's findings answered** ([settings](../../14-reviews/2026-12-ux-audit/settings.md)): S1 (a step's and an item's name has its own line), S2, S3 (a failed list leaves nothing old and no Save), S5 (one place for the buttons; see the choices), S6 with `set-all`, S7 (stopping the assistants, an office computer or a Tally company asks first), S8, S9, S11, S14, S15, S16, S17, S18 and S19 (one report page for every assistant).

**Answered in part:** S12 (every setting shows which company it is about, by tabs, or by a box where the page already has tabs; that it follows the company chosen at the top is not shown, as the drawing's switcher is still), S21 (people and assistant runs as short cards; not the Activity log), S22 (business lines, role names and the lock button; not the verbs of the screens not drawn), S25 (a failed read is drawn; not the loading picture or the empty lists), S7 (not Disconnect a lead form, a website key or a calling number).

**Not answered:** S4 and S20 are the lead's Companies page. S10 (a tax rate for one company's Accounts), S13 (notification settings), S23 (your profile) and S24 (a privacy incident) are screens the brief does not give this lane; Prices and tax, Payment terms, Lenders, Lead sources, Who takes leads, Hubs and bins, HR's four, Privacy cases and Activity log open a page that says they are not drawn. S26 is the shell's.

**New, not in the product today:** a page per person in place of the row's menu, the view "Needs you" in Team, the line that sets each role apart, the open leads beside each stage, a checklist's and a step's papers on the step's own line, the share by week on an assistant's record, and the one sentence on why an assistant did something (it is written today only as a note, for some kinds of work).

**Choices the brief did not settle:**
- The assistants are named by their work: Lead sorting, WhatsApp replies, Call notes, Draft quotes, Project follow-up, Morning briefing. How far each may go is Practises, Suggests, Asks first, On its own (today Shadow, Suggest, Needs approval, Automatic). The `insight` lane should use the same names.
- A long page that is changed keeps Cancel and Save in its header, which stays in sight; a short form keeps them under its last box, as in `leadform`.
- A page whose only action is More shows it beside the title on a phone, not as an almost empty bar.
- Stop all assistants is under More, by rule 3. The owner may want it one press nearer, as it is the emergency stop.
- A General Manager sees an assistant without its boxes and without "What it did", as the permissions are today. Whether a Project Manager may read steps, checklists and papers is still the owner's question from the audit.

**Wishes for the kit** (each done meanwhile in `setup.css` or `setup.js`):
- `settings.js` links every line of its list to itself: `href="#${SETUP_TO[x]||'settings'}"` opens this lane's pages (`setup.js` sets `SETUP_TO`). Until then, from the menu, they are reached through the Page list only. Its page also opens for G, A and H, who may not open Companies; `set-all` lists what each may.
- `.set nav{display:none}` on a phone also hides the views (`nav.tabs`) inside a settings page; it should name the list only.
- `more()` opens nothing: a menu that closes on Escape and gives the focus back.
- `.inp` shows no focus ring, since its `input` has `outline:0`.
- In dark, `var(--shadow)` is `none`, which makes the whole `box-shadow` of `.nav[aria-current]` void, so the chosen line has no edge.
- On a phone: a `todo` row's button squeezes its words (it goes under them), `next` does the same with words in place of a button, `.chip` wraps, a block's heading and link wrap word by word, `.tabs a` is 43 px high, and the chosen view can be out of sight to the right.
- `.f.err small` colours the helper red as well as the error.
- A switch, a select, a tick list, rows that move and a line chart with a goal line, with a size of its own for a phone (a scaled chart has 5 px letters there, Home's too).
- Axe on the lead's pages: two unnamed `aside` landmarks on Home and the order, and the phone's day line cannot take the keyboard's focus.

**Checked:** Playwright's Chromium over all 27 pages at 1360 px light, 1360 px dark and Phone: axe (WCAG 2.2 A and AA and best practice) 0 findings, nothing wider than the phone, nothing under 44 px on a phone except links within a line, at most one main button a page, 0 console errors; the pages of G, A and H the same way. All 43 pages of the drawing: 0 console errors. By keyboard, on the four long pages, no stop is covered by a bar. More, the questions, moving a row, finding a permission and the copy button work, and every link leads to a page. Each picture was looked at.

**Not done:** the skill `web-design-guidelines` was loaded, but its rules come from a public site that an agent may not reach, so the design system and WCAG 2.2 were used. No screen reader, no zoom, no real phone, and no phone in dark. No repository check (lint, typecheck, tests) was run, as no code of the app changed.
### workspaces (22-12-2026, cloud seat 14)
**Drawn,** in `pages/workspaces.js` and `pages/workspaces.css` only: Calling (the team, one lead at a time, after a saved call, a call that is not saved), Converting (the team, one lead, its calls and messages), Messages and one chat, Leads as a list and a board, a lead, Customers, a customer in five views, and two records of one customer. 24 pages, 19 in the Page list; the other 5 are the parts of a lead and two more chats, reached by their links.

**Findings answered** ([the audit](../../14-reviews/2026-12-ux-audit/leads.md)):
- Leads: L1 to L7. Board: B1 to B5; B6 except the day a parked lead returns, which the question now asks for. "Mark as won" is gone: Won comes with the customer's yes.
- Calling: K1 to K11. The one main button is Call, the same on a phone, so the number is never shown to be dialled by hand. Converting: V1 to V5.
- Messages: M1 to M6. Customers: C1 to C3, C5 to C7, C9 to C11. Duplicates: D1 to D5. Converters: R1 and R3 (the menu entry goes, and each person's open leads stand beside their limit in the team view).

**Not answered here:** N1 to N7 (the lead's page *A form: New lead* draws the one form; the consent tick of N5 is not on it) and R2, R4, R5 (Settings, Who takes leads, no lane draws it). K12 (the focus ring), M7 (the skeleton) and C8 (a tag question with no tags) are for the build and the `system` lane. C4 needs an answer from the owner of the search: the box should say "Type one more letter" under it; it is not drawn.

**New, and marked so in the page's note:** a lead's own page, Undo after a saved call, switching the number keys off, a second person on a customer, the view of answered chats (M5), the search and filters of the leads list (L2) and the search in a customer's history.

**Decisions the brief did not settle:** a person who leads a team opens Calling and Converting on the team, not on a queue of their own; "Join" in place of "Merge"; Customers has its own list page, since the customer's page needs one to return to; the outcomes keep the client's names and numbers, each with what it does under it; Kavita's and the other limits, targets of 40 calls and "within 30 minutes" are invented, like every figure.

**Checked:** axe-core 4.14.1 over the 24 pages for every role that opens them, in light, dark and phone, 510 runs, no finding; no console error on any page of the drawing at 1360, 1024 and 400 px; no page wider than its screen; at most one main button a page; every link leads to a page or a menu screen. Each page looked at in the three looks. The rules of the skill `web-design-guidelines` were not read: they are on a site this session may not reach.

**Wishes for the kit,** with what these pages do meanwhile:
- The phone frame has no fixed height: `.stage.phone .app` stands inside `@container app`, and a container cannot match its own query, so the bar with the main action sits at the end of the page, not under the thumb, and short pages end in grey. Not mended here; it touches every lane. Moving that one rule out of the container block mends it.
- `more()` opens nothing. Mine is a small menu (`menuOf`), so the owner sees what is under More.
- `ask` cannot lead on to a page nor hold choices; mine carry a marker and radio buttons in the question's text.
- `table.cards` on a phone puts the last amount or button on a row of its own, 12 px off the edge (the Orders page too); mine puts it at the right of the name (`.workspaces-cards`).
- `.chip` breaks its words over two lines on a phone; it needs `flex:none` and `white-space:nowrap`.
- `.tabs` does not bring the chosen view into sight on a phone.
- The search box in the top bar wraps its words at 1024 px.
- A page with `hide` leaves the Page list blank.
### `system`, 23-12-2026 (IST), in the cloud (seat 4)
**Drawn,** in `pages/system.js` and `pages/system.css` only, eleven pages:
- **The system,** seven pages joined by tabs, reached from the Page list since the staff menu loses the page of colours (S16, F8): `system` (colours, the chart colours beside today's), `system-type` (type, distances, corners, shadows, movement), `system-icons`, `system-controls`, `system-parts`, `system-states`, `system-shell` (the company, the person, the top row at 360 and 320 px).
- **The shell's own,** opening over the page a person is on: `search`, `notices`, `help`; and `noticeset`. Each changes with the role.

**Checked:** every page of the drawing in light, dark and phone with one Playwright run and axe (WCAG 2.2 A and AA): 47 of 48 clean, the one left is the kit's (below); no console error, nothing wider than the phone; my pictures looked at and mended. A second run pressed the parts on a desktop and a phone (search by keyboard, notices, sorting, choosing rows, side sheet, More, the question, Undo, Try again, changing company, saving; the return of focus and Escape) and opened the five role pages as each of the 11 roles. No banned word, no button over 24 characters. ESLint passes on my file. Skills: `web-design-guidelines` (its online list may not be fetched, so WCAG 2.2 and the design system were used) and `dataviz` (its colour check was run on both palettes).

**Findings answered:**
- shell: F10 to F16 (search), F19, F20, F22, F23, F26, F28, F29, F30 to F33, F35 to F38, F41 to F48; F18 for the top row at 360 and 320 px; F21 on the person's menu; F34 only in that the panel now says HR has no guide. The kit's menu already answers F1 to F3, F6 to F9, F17 and F25.
- field-system: S1 to S16, S18 to S20, and S17 in the shape of loading, not in which of the 15 pages lack it.

**Not answered:** F4 (the menu keeps its place) and S9's check on class names are behaviour for the build; F5's collapsed menu is not in the kit's shell, so only its icons are answered; F24 (a second company chooser) belongs to `insight` and `setup`; F27 is the kit's: the current entry is clear in light and still faint in dark; F39 (the `?` key on Converting) I answered by listing the keys inside Help; F40 (Your profile) is not a page here, and its parts moved to the person's menu. The field app's F1 to F29 are the lane `field`.

**For the lead to decide or confirm:**
1. **The new chart colours pass only as neighbours.** Neighbours differ by at least 17.4 in light and 18.3 in dark (15 is the least), and by 11.8 and 12.6 with red-green colour-blindness (8 is the least). Out of order they do not: `--c3` and `--c5` look alike to a colour-blind reader (1.4 in light), and so do `--c2` and `--c4` in dark (1.3; 6.7 even with full sight). So the page says: every line or part carries its name, and at most three lines to a chart, which do pass in any order. The kit's comment "checked for colour-blind readers" should say the same. Today's six fail even as neighbours (3.6 in light, 5.9 in dark).
2. Mine, not in the brief: company dots go (a tick marks the chosen one); a message with an action stays 10 s, not 4; the kit's distances of 14, 18, 22, 26, 28, 30 and 36 are rounded onto the scale of four; the person's menu opens from the initials, holds Taking new leads, light or dark and Sign out, and leads to My work.
3. The top bar's search, bell and help buttons, and Ctrl K, open my pages from every page of the drawing, by two listeners in `system.js` marked "The shell's own buttons lead here".
4. HR receives no kind of notice today, so its list is empty and says so. New in the drawing, and named missing by the audit: search over customers, dealers, projects, vendors and purchase orders, and by everyday words.

**The kit's wishes** (meanwhile done in my css unless noted):
- `pnpm lint` reads this folder and already fails on `app.js`, `icons.js`, `home.js`, `sales.js` and `settings.js` (undefined globals). My file names its globals in a comment; the folder needs an entry in `eslint.config.mjs`, a checks file, before it goes to `main`. Not done.
- Nowhere in the shell to sign out or change light and dark: the link at the foot goes straight to My work. Not done.
- The bell shows 3 for every role; `notices` sets it right only while open.
- Home on a phone: the day line cannot be reached by keyboard (axe, `tabindex="0"`), and the letters of the line chart shrink to about 6 px because the drawing scales. Not done; my chart is drawn to the width it has.
- On a phone: tabs are 43 px high and the line under the chosen one is cut to 1 px; a filter's words wrap; `.bh` links are 22 px; words in place of a button squeeze a notice; a card's amount in `orders` stands 12 px short of the edge; a dialog fills the window, not the phone.
- A notice for "went wrong" in red; `.empty .b` takes the grey of its text; a tick for a filter that is on.
- Attendance, Leave to decide and Visit schedule have three calendars that look alike, side by side for HR; the area Stock and the screen Stock have two different icons. Not done.
### stock (lane 478, seat 19, in the cloud, 22-12-2026 UTC)
**Drawn** in `pages/stock.js` and `pages/stock.css`: 24 pages in the Page list under "3", and 44 more behind their tabs, rows and buttons (each view of a list, each dispatch and order a row names, each order's own form and receiving page). Stock and one item; Dispatch and one dispatch at its five steps; picking on a phone and its end; Stock counts, counting, its end and the review; Purchase orders, one order at four points, the new order form, receiving in two states; Vendors and one vendor. The same dispatch goes from picked to delivered by pressing its buttons, and purchase order PO-0421 from approval to sent.

**Checked** with a throwaway script, outside the repository:
- 68 pages at 1360 px light, 1360 px dark and Phone: 204 of 204 with no axe finding (WCAG 2.0 to 2.2, A and AA), no console error, one main heading, nothing past the edge.
- Every page of the lane for every role that opens it, on a desktop and a phone: no dead link, no link to a page the role may not open, no button label over 24 characters, no page wider than the phone, and no supplier rate or cost for the General Manager, the Project Manager or the Store Manager. Every other page of the drawing was drawn once for the Executive in both widths: no console error, no overflow.
- 11 pages with questions: each question opens, closes with Escape and gives the focus back, to the More button when it came from there; axe over the first question of each, light and dark. The menu behind More likewise on two pages.
- **Lint: `stock.js` has 190 `no-undef` errors, all of one kind:** every page file uses the kit's names (`page`, `head`, `btn`), and the repository's lint does not know them; the lead's `sales.js` has 26. `pnpm lint` takes `docs/` in, so it will fail on the drawing until `eslint.config.mjs` leaves the folder out, a file of the lead's and of `checks-ok`. The three other errors it found in `stock.js` are mended.
- I looked at the 24 listed pages in all three looks. Of the 44 behind them I looked at about half, mostly in one or two looks; the script covered the rest.

**Findings answered.** Inventory: 1 and 3 (for Dispatch), 4 to 9, 12 to 15, 21, 25, 26, 28, 30 and 34; 10, 11, 16 and 17 with the kit's menu and header; 18 to 20, 22, 37 and 39 in part. Procurement: P2 to P11, P13 to P15, P17, P19 to P21, P24, P34 to P40 and P42; P16 and P18 in part.

**Not answered, and why:**
- Not in this lane's list, so their menu entries still say "not drawn": Returns and leftovers (inventory 2, 24, 27), Warranty claims, the serial's page (38), Hubs and bins (23, in Settings), the stock reports and the valuation (29, in Reports), Imports (P1, P25 to P32, P45). **No lane of the brief lists Returns and leftovers, Warranty claims or Imports.**
- 31, 32, P33 and P43 (loading and empty states): the `system` lane's. P23 (the keyboard's place after Remove) is behaviour a drawing cannot show.
- 22: Adjust stock says what the bin holds, but its serial numbers and camera are not drawn. 37 and 39 end with Returns and leftovers. P16 and P18: a vendor with no items, and taking an item off a vendor, are not drawn.
- 20: the order on a dispatch links to Orders, since only one order is drawn; serial numbers stay text.
- P41, and three actions of the stock card: releasing or moving a hold, reversing a movement, and the list the vendor search opens are not drawn.
- P12: the reorder draft says what it lacks and who approves it; no "send for approval" is drawn, since the product has none.
- P22: the small tick box is gone from the order form with "Use the vendor's quote", which became the quoted rate under the box.
- 35, 36, 40 and 41: words and shell. The pages use "vendor" and "hub" throughout.

**Decisions the brief left open, for the lead:**
- Stock opens on Running low for the Executive, the General Manager and the Inventory Manager, and on All items for the three who look things up. Purchase orders opens on Needs attention for those who write orders, and on Due in for the others.
- The Compare quotes screen becomes a part of the item's page, with an Order button on each vendor. **Comparing across a whole category goes with it; the owner may want to keep that.**
- The Goods received list becomes the Received view, and a receipt is read on its order.
- The count's sheet is printed only once the count is posted (25: it signs, it does not count on).
- Marked new in `why`: finding any dispatch by the search, and the vendor's own page. The band about a quote that has ended reads what the vendor sheet knows today.
- The quote and stock figures agree with the lead's pages (SO-1184, SO-1168, PO-0421); nothing shows a planned time of departure, because the product records none.

**Wishes for the kit,** and what was done meanwhile:
- `more()` opens nothing: a menu of its own, `.stock-more`.
- A box inside a question, and a page to go to after "yes": `box()` and `data-stock-go`. A long question has no scroll on a low screen.
- `.next` on a phone squeezes a short text at its right: `.stock-who` puts it on its own line. The words "band with who moves it on" deserve a helper.
- `table.cards` puts the last cell on a row of its own when a `wide` cell stands before it, and only the name can be pressed: `.stock-t` puts it at the right of the first line and makes the whole row press.
- `.chip` breaks over two lines on a phone: its words are wrapped in `nowrap`. Dates and paper numbers break at their hyphens: joined in the lane's own code.
- The class `now` of the day line is global, so no other part can use the name.
- Not mended, the kit's own: the way back is 22 px high on a phone and a tab 43 px, a section's link 22 px; the Page box is empty on a page marked `hide`; choosing a role that may not open the page still draws it.
- A bar of steps (`.stock-steps`), a bin tile and a pinned foot for a form on a phone may serve `projects` and `field`.

**Not done:** the live web interface guidelines of the skill `web-design-guidelines` were not fetched (a builder reaches no such site); the design system and WCAG were used. No screen reader and no real phone.
### projects
23-12-2026, in the cloud on seat 20 (lane 479), branch `design/projects`. Usage: Opus 5.6 at high, seat 20.

**Drawn**, in `pages/projects.js` and `pages/projects.css`: 31 pages, all in the Page list.
- **Projects (5):** what needs attention, going on with those on hold, by step, finished, maintenance contracts.
- **One pump project (6) and one PM Surya Ghar project (7, with its portal details):** steps, survey, papers, checks, costs, handover. Beside them: recording the electricity company's answer, a rooftop handed over, the people on a project.
- **Visit schedule (6):** day, week, one visit, booking, time away, crews.
- **Papers and approvals (4):** for you to do, waiting for others, a paper beside its form, sending for approval.

All lists and counts come from one invented set of 20 projects. An engineer and a converter see only their own, and costs show only to an Executive and Accounts.

**Checks:** each of the 31 pages at 1360 px light and dark and on the phone, as the Executive and as the Project Manager (186 looks): no axe finding, no console error, nothing wider than the screen. As the General Manager, Field Engineer, Accounts and Lead Converter: axe in light on every page they open, no finding. No money on a page of a role that may not see it, every link leads to a page or a menu screen, and the three menu screens open from the menu. All 36 pages of the drawing load without a console error. I looked at the menus, questions, search, photo and forms opened, a selection in dark and on the phone.

**The audit's findings**
- **Answered:** A1 to A4, A6, A8; L1 to L9; P1 to P6, P8; T1, T3 to T12; V1 to V13; D1 to D4; S1 to S3, S5, S6; X1, X2, X4, X6.
- **In part:** A5 (closing a step by its sign-off asks first; the plain Mark done of a step without a check is not drawn). L1 (the list is searched; the top bar's search is the shell's).
- **Not drawn:** A7 (a message that clears while typing is behaviour), P7 (the browser tab's title: it should be the customer and the village), T2 (the Papers tab does not yet say that papers of this project wait to be checked), S4 (no queue here is long enough for Load more).
- **Other lanes:** X3 is `homes`; X5 and loading and failed screens are `system`; P9 and X7 are the shell's error page.
- **Actions of today without a place in the drawing:** Mark done, Complete project, Start subsidy steps, the stage moves without an approval (such as Agreement signed), Record a visit as done, the crew's form, Unfile. Their place is the band of the record or More.

**Decided here, for the owner to see**
- Maintenance contracts are a view of Projects, not of Papers and approvals, because Accounts read them and have no Papers and approvals in the menu.
- Checks to sign off are in the Papers and approvals queue.
- New, and marked so in `why`: search by customer, village and number; the view by step; one press that signs a check off and closes its step (two commands today); a name for each survey photo; the day papers were handed in.
- The day view has a column per engineer and the hours downward, as the design system says. With all companies chosen it still shows one company's engineers; many engineers would need the filter or a sideways scroll, which is not drawn.

**Wishes for the kit** (what I did meanwhile, in my own files)
- `more()` opens nothing: a menu of my own, `moreMenu`, with the actions and their questions.
- `ask` has no field: a labelled box placed in its text. Its focus is not kept inside the dialog.
- On the phone `.chip` shrinks and breaks over two lines, and `.crumb`, `.bh a` and `.tabs a` are under 44 px: set right for my pages under `.projects-page`.
- A phone header with only More makes an empty bar at the bottom: it stays at the title.
- Dates break at their hyphens: each is kept whole by a small function.
- No date field, select or choice card in the kit: my own.
- A menu page opened by a role that may not see it still draws after a change of role: my costs pages say so themselves.
- **For the lead, before the pull request:** ESLint fails on the drawing's scripts, the kit's own included (`no-undef`, and `no-unused-vars` in `app.js`), because no rule set covers browser scripts under `docs/`. The folder needs an entry in `eslint.config.mjs`, which is not mine to change and needs `checks-ok`.

**Not done:** the skill `web-design-guidelines` reads its rules from an outside site, which a builder may not reach, so I worked from the design system. The picture script ran outside the heavy-command lock: a few static pages in one headless browser, while another lane's suite held it.
### money, 22-12-2026, in the seat's cloud session
**Built:** `pages/money.js` and `pages/money.css`, 67 pages of which 22 are in the Page list (the others are the views and the single records behind them). Each list opens the record that was pressed, and a question's answer moves the list on, up to its empty state; a reload starts again.

| Screen | Pages |
|---|---|
| Payments due | the list by age, one page for each customer |
| Expense claims | three views, one page for each claim with its receipts beside it, paying a month |
| Tally work | to match, find the order, daily check and its records, month-end stock and its form, matched |
| Job costs | over budget, all jobs, by business line, by engineer, one page for each job |
| Attendance, Leave to decide | to decide, today, this month; the two weeks' calendar; one page for each decision |
| My work | overview, attendance, leave, claims, incentives, ask for leave, new claim, a claim turned down |
| Salary sheets | the month due by company, the check of a month |

**Findings answered** ([finance-hr](../../14-reviews/2026-12-ux-audit/finance-hr.md)): 4, 5, 7 to 11, 13 to 18, 20 to 31, 34 to 40, 44, 46 to 48, 50 and 52; 1 and 2 by the kit's menu. In part: 19 (a claim is named by its day; the wrong day before 05:30 is a fault of the code), 45 (a spend says what it lacks; one missing part is drawn).

**Not answered:** 3, 6, 32, 33, 42 and 53 are Settings (lane `setup`); 41 and 51, a failed read and loading, are the lane `system`'s; 12 and 43 need the Staff page and 49 the page of a person not on the staff list. **Staff and the Incentives of the whole company are in the menu but in no lane's list**, so they open the kit's "not drawn" page; confirming a month's incentives is therefore drawn nowhere.

**New, and marked so on the page:** one page of what a customer owes; what each record gone from Tally changes on its order; who else is away; Copy into a new claim. Built from what the product already holds, but not on these screens today: the line on Payments due that a payment in Tally may cover a sum, "No reason noted" on a month-end difference, and the drawing of how far a check-in was.

**Decided here, for the lead to check**
- A decision (Approve, Accept, Make the sheet) and its Turn down stand in the page's header, never in the band, which only says what the record waits for. In the kit's order page the band holds the button.
- "Mark 24 as removed" is a plain button in the header, not under More: it is the page's only action, it comes after the records, and its question names the sum it takes back.
- A claim within the limits is approved from its row, one over a limit says Open. "Accept all shown" of Team attendance is left out: each decision is its own.
- "Turned down" and "Paid" are the only words for a claim's two ends, for its owner and its approver; "Match" takes the place of "Link", and "Undo" of "Unlink".
- Spending limits, incentive rates, the 200 metres and the holidays are invented figures of the drawing, not client answers.
- My work carries Your details, Light or dark and Sign out under More, since the menu has no other place for them. Its Incentives tab shows only for roles drawn with a rule (Tele-caller, Lead Converter, Sales Team Lead, Store Manager).
- Every order link opens the kit's one order.

**Wishes for the kit** (each done meanwhile in `money.css` or `money.js`): More that opens a menu; a dialog with a field for the reason; the toast; a class for words only a screen reader hears; a row whose whole area opens its record; a phone card's amount at the top right; 44 px for tabs, a heading's link and the way back on a phone (43, 22 and 20 px today); chips that do not wrap; the chosen tab scrolled into sight; a date that never breaks over two lines; the Page list naming the parent of a page with `hide` (blank today). Also: an `<aside>` in a page fails axe beside the shell's own (`landmark-unique`), and Home's day line fails `scrollable-region-focusable` on a phone.

**Checked:** in Chromium 1360 px light and dark, and Phone in both, on every one of the 67 pages: axe (WCAG 2.2 A and AA and its best practices) 0 findings, 0 console errors, nothing wider than the phone, no target under 44 px. Each page as each role that opens it (283 views): no dead link, no link to a page closed to that role, at most one main action. Twelve questions answered from start to end, with axe on each dialog and focus on the page's title after it. The listed pages were looked at in light and phone, and the shared layouts in dark. No application code, database or package was touched. Each file of the drawing, the kit's own included, fails `pnpm exec eslint <file>` with `no-undef` (64 in `app.js` and `home.js`, 323 in `money.js`), because `eslint.config.mjs` does not know these browser pages: the lead leaves the folder out of lint or gives it browser globals before the pull request. The skill `web-design-guidelines` was loaded; its rule list is on a site a session may not reach, so its rules were applied from WCAG 2.2 and the design system.

### rest (lane 492, seat 19, in the cloud, 22-12-2026 UTC)
Branch `design/rest`. Usage: Opus 5.6 at high, seat 19. The skill `web-design-guidelines` was loaded; its rules are on an outside site a builder may not reach, so the design system and WCAG were used.

**The money lane:** `design/money` (commit 40ed83944, read only) drew neither Staff nor Incentives of the menu, so both are here. It did draw a person's own incentives in My work, which I left out; my statement of Arjun Singh has the same figures.

**Drawn**, in `pages/rest.js` and `pages/rest.css`: 46 pages in the Page list, and 77 behind them that a press opens.
- **Returns and leftovers:** the list, one return decided item by item, going back to a vendor, recording a return, the leftovers, logging them.
- **Warranty claims:** the list by who has the next move, one claim at each step, turned down, starting one.
- **Imports:** the list, the seven kinds, the file for each kind, matching, the rows to correct, those that may be there already, done.
- **Staff:** something missing, everyone, left; a person; adding and changing.
- **Incentives:** the month, a month to confirm, referral partners, one statement of each.
- **Talk to Shakti:** before, during, on a weak line, what it wants to do, the rules, after.
- **Files:** a recording, correcting its words, adding a file, a file that cannot be added.

**Checks**
- Each of the 123 pages as every role that opens it, at 1360 px and on the phone, light and dark (1,412 looks): no console error, nothing wider than the screen, no target under 44 px on the phone, no more than one main button, no label over 24 characters, no link that leads nowhere or to a screen the role may not open. axe found one thing in that run, on two tabs of the leads import; mended, and those pages run again as each role without a finding.
- After the last edits, every page once more as its first role, in the four looks (492): no finding of any kind.
- 61 behaviours by script, over the desktop and the phone, all pass: deciding a return, a replacement, correcting and undoing an import, setting a shift, confirming a month, a talk, adding a file, Escape and focus. All 431 pages of the drawing load without an error.
- Looked at by eye: all 123 pages in light, in dark and on the phone, as the Executive; pages that differ only by the person or the order, on small contact sheets. The phone in dark was looked at for 12 of them. Other roles were checked by script only.
- ESLint on the final `rest.js`, through the lock: 275 findings, every one `no-undef` for the names of the kit (known, with the lead). It exits 1 for them. Nothing else.

**The audits' findings**
- **Answered:** inventory 2, 24, 27, and what `stock` left of 37 and 39; procurement P1, P25 to P30, P32, P45; finance-hr 12, 13 to 15, 17, 18, 31 and 39 for Staff and Incentives, 21 and 22 of its page list; public-knowledge F8, F21, F22, F38, F39, F43, F44.
- **In part:** F9 (Talk leaves the menu and names its three uses; Ask and the Playbook are other lanes'). finance-hr 28 (Staff has a search and filters, no sorting).
- **Not drawn:** P31 (who may bring in vendors and stock is the owner's; the Inventory Manager still cannot). finance-hr 33 and 42 (offices and incentive rules are settings). 41 (a failed search is `system`'s).

**New, and marked so in `why`:** a dispatch that can use a leftover; a ready-made file for each kind; correcting or downloading rows; asking about a vendor of the same name; throwing away an import; a person's month on their page; playing a recording from a line.

**Decided here, for the owner to see**
- An import asks for a company only where the kind belongs to one; vendors, items and PIN codes are for all four.
- Staff opens on what is missing for HR and the Executive, on the list for a General Manager and a Team Lead.
- What is not decided on in an import is left out, never added.
- A commission settled by a credit note is cancelled by a person, with a reason; it is not cancelled by itself.
- A phone number shows its last four digits only.

**For other lanes and the kit**
- **Nothing leads to Imports yet:** the settings pages have no entry for it, and More on the leads, customers, vendors, items and stock does not open it (Items opens a dialog of its own). The pages are `imports` and `import-new`.
- **On a phone nothing opens Talk to Shakti:** the microphone of the top bar is not shown there, and it has no menu entry. It needs a place in the phone's Menu.
- In Files, my script leads "Add a file" and the row "A good first call" to my pages; `insight` could link them itself.
- Links to `attendance-month` and to one leave open Attendance and Leave until `design/money` is in; they then lead to its pages by themselves.
- No play icon in the kit: drawn in my file. A menu, a date field, a select and choice cards are my own, as in `stock`.
- `no-undef` on every lane's script is with the lead.

**Not done:** no screen reader and no real phone. The picture scripts ran outside the lock, one browser at a time.
