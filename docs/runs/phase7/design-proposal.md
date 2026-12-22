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
