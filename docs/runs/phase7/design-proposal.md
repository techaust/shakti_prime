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
