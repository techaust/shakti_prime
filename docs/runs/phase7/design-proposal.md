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
