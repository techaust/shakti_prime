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
