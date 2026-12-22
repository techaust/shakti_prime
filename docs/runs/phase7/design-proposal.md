# The design proposal: drawing it (Phase 7, step 3)

| | |
|---|---|
| Branch | one per lane, `design/<lane>`, from `docs/design-proposal`; the lead gathers them there |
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
| `system` | The system page: colours (what stays, what changes, the new chart colours beside the old), type, spacing, corners, icons (one per thing), motion; every control in each state; tabs, notice, table, dialog, sheet, toast; empty, loading and failed; the search box; the notification list | shell, field-system |

**Before you finish:** no console error on any page of the drawing; your pages reached from the Page list and, where they are menu screens, from the menu; no page wider than the phone. The report says which findings of the audit your pages answer, which they do not and why, and what you added to the kit's wishes. It is short, in the Report section, under your lane's name.

## How this slice runs
- **Your role:** you draw one lane, you are not the lead. `CLAUDE.md` calls every session the lead; that does not apply to you. Never open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service, force-push, delete a branch or install a package.
- **Where:** a seat of the push; work only in the worktree your lane prompt names. Run anything heavy through `bash tools/integration/heavy.sh`. No database is needed.
- **Push** after every commit, at least every 20 minutes. The last commit is `report: design-<lane> done`; there is no early check.
- **Stop trigger:** a decision above that cannot work for your area. Push `report: design-<lane> blocked` with the reason and what you would do.

## Report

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
