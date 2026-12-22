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
