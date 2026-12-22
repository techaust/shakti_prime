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
- Already met on `docs/design-proposal` (390b5bc28): the focus on a text box, and a finished event that reads clearly. The lane's own rules for both do no harm and can go.
- The phone is 780 px high in the gathered kit, which cuts a bare page that does not scroll itself. `.public-page` does since the commit after 5458edbce, which `docs/design-proposal` does not have yet; every other bare page needs the same.
- A bare page has no top, foot or skip link in the kit; mine are `outside()` in `public.js`.
- A field (label, box, help, error, show password) and a row of looks have no helper; mine are `field()` and `strip()`.

**Checks,** on the gathered drawing (390b5bc28) with this lane's last files: all 26 looks in light, dark, phone and dark phone (104 pictures, all looked at): no axe violation (WCAG 2.0 to 2.2, A and AA), no text under 4.5:1 in light or dark, nothing outside the page, no paper longer than its A4 sheet, no label cut, no target under 44 px on the phone but the tick box, whose row is 44 px. No page wider than 360, 390, 780 and 1,000 px. No console error on any of the 53 pages of the gathered drawing. Every link and form was pressed through, with the focus on the new heading, and the banned words were searched for (none; "500" occurs only inside amounts). The skill `web-design-guidelines` was loaded; its rules are on an outside site that was not reached, so the design system and WCAG were used.

**Lint fails:** `eslint` on `public.js` gives 37 errors, all `no-undef` (the names `app.js` shares, `document`), as the lane `field` reported for its own file. The mend is in `eslint.config.mjs`, a checks file, so it was left to the lead.
