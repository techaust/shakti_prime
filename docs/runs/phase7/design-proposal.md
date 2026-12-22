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
