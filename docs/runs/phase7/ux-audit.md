# The visual audit (Phase 7, step 3: before the design proposal)

| | |
|---|---|
| Branch | one per area, `docs/audit-<area>`, from the push's documents branch |
| Runs on | the seats (seats protocol v2.2); one seat per area, all twelve at once |
| Tier | C: documents only |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the lead reads the twelve audits and writes the design proposal's brief; the owner approves the proposal before any screen is built |

## Brief
The owner wants every part a person sees to be 10/10 ([DECISIONS](../../11-decisions.md), 20-12-2026 and 23-12-2026). This audit says what stands between each screen and that bar, so that the design proposal answers real problems. It proposes nothing to build by itself and changes no code.

The owner named two problems to start from: **the side menu has too many items and confuses people**, and **action buttons are scattered, company settings among them**.

Read first: `CLAUDE.md`, `docs/08-design-system.md` whole, blueprint §11, and the module document of your area. Load the skill `web-design-guidelines`.

### How to look
1. **The pictures come first.** `apps/web/e2e/__screenshots__/<project>/<spec>/` holds the Linux pictures of `desktop-light`, `desktop-dark` and `phone`. Open every picture of your area in all three (the Read tool shows a PNG), and name each one you opened.
2. **Then the screens with no full-page picture.** On your slot's own database: `pnpm db:migrate && pnpm db:seed`, `pnpm --filter web e2e:seed`, `pnpm build`, and the app started as `apps/web/playwright.config.ts` starts it. Sign in as the journeys do (`apps/web/e2e/auth.setup.ts`) with a throwaway Playwright script kept outside the repository, and take each missing screen in light, dark and at 400 px. Heavy commands go through `bash tools/integration/heavy.sh`.
3. **Then the code of each screen,** for what a picture cannot show: which component and tokens it uses, its empty, loading and error states, its keyboard order, and its actions for each role.

### What to record for each screen
A table row per screen, then its findings. Each finding has a number, a severity, the picture or `file:line` that shows it, and one plain sentence on what a person would struggle with.

| Point | The question |
|---|---|
| 1 Tokens and components | Any hard-coded value, one-off component or spacing that differs from its neighbours? |
| 2 Layout | Which kind of page is it (list, form, detail, settings, board, dashboard)? Does it follow the others of its kind? |
| 3 Actions | Every button and link that acts: where it sits, its variant, whether the main action is obvious, and which roles see it |
| 4 Menu | How does a person reach it? Does it need its own menu entry, or does it belong inside another screen? |
| 5 Words and states | Plain words; the empty, loading and error states, each seen or marked "not seen" |
| 6 Accessibility | WCAG 2.2 AA, beyond axe: target size, focus not hidden, focus order, headings, dragging with an alternative |
| 7 Weight | The page's limit and size in `apps/web/js-budget.json` |
| 8 Pictures | Light, dark and phone: which exist, and which are missing |
| 9 Critique | A score of 1 to 10 for the screen as it is, with the one change that would raise it most |

Severity: **high** (a person cannot do the task, or does the wrong thing), **medium** (slow, confusing or inconsistent), **low** (finish).

### What to write
Your one file, `docs/14-reviews/2026-12-ux-audit/<area>.md`:
1. a summary of at most ten lines: the worst five problems, in order;
2. the table of screens with their scores;
3. the findings;
4. the actions table: every action of the area, where it sits today, and the roles that see it;
5. what each role comes to this area to do, most frequent first, with the evidence (permissions, workflows, the PRD's requirement numbers); mark a guess as a guess;
6. what you did not see, and why.

Commit a picture of your own only where it shows a finding and no picture in the repository does: at most eight, each under 200 KB, in `docs/14-reviews/2026-12-ux-audit/pictures/<area>-<name>.png`, holding seeded records only.

Before you finish: `python3 tools/integration/check-doc-links.py` names no broken link in your file. Commit at least every 20 minutes and push after each commit. The last commit's subject is `audit: <area> done`.

### The areas
| Area | What it covers |
|---|---|
| `shell` | The side menu for each of the roles (count the entries each role sees, from `apps/web/src/nav.ts` and the seeded grants), the top bar, company switcher, search palette, notification centre, help panel, profile menu, the shell on a phone, the not-found and error screens |
| `home` | The home page for each role, the Executive's briefing card, the reports library and every report, Targets. For each role: what the page shows today, what the role must see and act on first, and which figures already have a query |
| `leads` | Leads list and board, new lead, walk-in, calling, converting, messages, customers and the customer page, duplicates, converters |
| `sales` | Quotes, the quote builder, orders, the order builder and page, dealer credit, Price Master, catalogue and kits |
| `inventory` | The inventory overview, stock, stock card, hubs, dispatch and picking, returns, leftover stock, counts, serials, warranty, valuation, inventory reports |
| `procurement` | Vendors, comparison, purchase orders (list, edit, page, receive), receipts, and imports |
| `projects` | Projects and the project page with every tab, schedule, documents to check, subsidy, maintenance contracts |
| `finance-hr` | Every `/finance` screen, Tally checks, `/expenses`, and every `/hr` screen |
| `settings` | Every `/settings` and `/admin` screen: companies, pipelines, tax, templates, checklists, lenders, users, roles, activity, integrations, assistants and their reports, privacy. The owner named this area's buttons |
| `public-knowledge` | The landing page, sign-in, two-factor, forgotten and new password, the privacy notice; then Knowledge, Playbook, Ask, Talk to Shakti and the Agent Inbox |
| `print-mail` | Every template of `apps/web/src/print` (quote, proforma, challan, purchase order, labels, guides, handover kit, DISCOM pack, count sheet, salary sheet), rendered with the seeded company, and every account and notification email (`apps/web/src/auth/mail-copy.ts` and the mailer), as a mail program shows it |
| `field-system` | The field app's screens (`apps/field/app`, `apps/field/src/screens`), in light, dark and with a large font; then the shared system: `packages/tokens`, every component of `packages/ui`, charts, icons, motion, and a count of where each kind of page, header, action row, table, empty, loading and error state is built in more than one way |

### Screens with no picture today
Take these yourself (point 2 of *How to look*), in your area: `/admin/privacy`, `/admin/privacy/incidents` and one incident, one role's editor, `/converters`, one person's page in HR, a count's sheet, a new return, the leftover stock log, a new purchase order, its edit and receive screens, and `/procurement/receipts`. Only a dialog or one part is pictured of: the assistants' reports and samples, their runs, `/admin/integrations/tally`, `/finance/reconciliation`, `/finance/stock-valuation`, attendance, holidays, incentive rules, leave, offices, salary sheets, a stock count and its review, `/projects/subsidy`, `/settings/lenders` and the single reports. `/tally-checks` is pictured empty only.

## Report
Each area's report is its audit file.
