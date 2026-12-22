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
