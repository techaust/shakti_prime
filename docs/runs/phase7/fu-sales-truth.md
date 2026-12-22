# Leads, quotes and orders: lists and buttons that tell the truth

| | |
|---|---|
| Branch | `fix/fu-sales-truth` on GitHub, from `main` `05b5fee86` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): who sees which leads; the order's credit hold |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 7, Opus 5.6 at high |
| State | early check: points 2 and 5 built below the screens |
| Next step | the lead reads the early check, then the lane goes on with the screens and the other points |

## Brief
Lists that hide rows without saying so, and buttons that offer the wrong next step. The points come from the visual audit of 23-12-2026; the codes in brackets are its findings. Read them first: `git show origin/docs/audit-sales:docs/14-reviews/2026-12-ux-audit/sales.md`, `git show origin/docs/audit-leads:docs/14-reviews/2026-12-ux-audit/leads.md`. **Needs:** nothing unmerged.

**Looks are not this slice's.** The owner approves the design proposal before any of it is built, so change what a screen does, says or offers, with the parts it already uses. Move nothing, restyle nothing, and add no new kind of component. A point that cannot be fixed without a new layout is reported and left to the visual build.

1. **A list that cannot be read never says there is nothing** (sales S1, high): Orders and Quotes keep the error and show no empty sentence. Look for the same code in every list built the same way in the folders you own, and fix those too.
2. **A Sales Team Lead of several companies sees their team's leads with All companies chosen** (leads L1, high). The list and the board must agree. Read ADR 0008, `packages/db/src/context.ts` and the team scope's policy first: widen nothing for anyone else, and prove it with tests per role and company. If the policy itself must change, that is the early check.
3. **Held orders can be listed** (S2, high): the Show filter offers every state an order can be in, held for credit first, and the held count on Accounts' home opens that list.
4. **A held order's main button is not Confirm** (S3, high): with a hold, Release is the main action for those who may, and Confirm is not offered until the hold is gone.
5. **The warehouse learns early that a payment is due** (S4, high): the order's and the dispatch's checks name every reason a dispatch waits, payments included, with no amount shown to a role that may not see it.
6. **A price list is approved knowingly** (S11, high): the approve question says how many items have no price.
7. **The note about All companies** (S10) is shown only to a person who has that choice; the others are told who can do it.
8. **Mark as won** (leads B2) is offered only on a lead that can be won. **A short search says so** (leads C4) and does not show every customer as a match.
9. **Two customers of one name can be told apart** in the merge question and on the duplicate's card (leads D1, D2): when each was added, by whom, its village, last digits, and how many leads, quotes and orders it holds.
10. **An answered chat leaves the waiting list, and a new one appears, without a reload** (leads M1, high), through the Realtime channel or the read the page already uses.

**Tests:** each point gets a test that fails before the fix.

**Early check:** points 2 and 5 with their tests.

**Files owned:** `apps/web/src/components/quotes`, `orders`, `pricing`, `catalogue/items-screen.tsx`, `duplicates`, `customers/customers-screen.tsx`, `leads`, `dispatch/dispatch-gates.tsx`; `screens/orders.ts`, `screens/lead-board.ts`, `screens/messaging/messages-screen.tsx`; the queries behind them; their tests.

**Do not touch:** `send-quote.ts`, `queries/reports` and `components/reports` (fu-sales-assistants); `whatsapp-thread.tsx` and media (fu-messaging-controls); the credit rule itself; search and filters that do not exist today (the visual build's list layout).

**Review checklist:** no role or company sees a row it could not read before, except point 2's; the hold cannot be passed; no amount leaks to a role without the permission.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-sales-truth <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-sales-truth blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 22-12-2026 (UTC), seat 7: early check, points 2 and 5
Built on the seat's VM, on the slot's own Postgres (54331). **No migration, no policy, no permission and no definer changed.** No screen changed either, so nothing on a screen is fixed yet but the leads list, which uses the new read already.

**Point 2, the team lead's leads under All companies.**
- Cause: a team belongs to one company, so a request for several companies carries none (`context.ts`, AUDIT M24), and both `scopeFilter()` and `opportunities_read` then leave only the person's own leads. The board narrows its request to one company, so it had the team.
- Fix: `listLeadsAcross()` (`packages/domain/src/queries/crm/list-leads.ts`) reads the list once per company, each read narrowed as the board's is, and merges the pages (`mergeParts()` in `keyset-sort.ts`). It applies only to a person with team scope, no company scope, several companies and a team in at least one; everyone else keeps the one read. The action `listLeads` uses it, so `/leads`, its sort and Load more follow.
- Why not the policy: a wider `opportunities_read` would also have widened every table read through a lead (quotes, orders, calls, chats, tasks) and several definers. This way nobody can read a row they could not already read by choosing the company.

**Point 5, every reason a dispatch waits.**
- `readDispatchGates()` now also answers `payment` (`open`, `clear`) and `eway` (the machine's own reason, once the dispatch is ready), beside the loan and the panels. The new `readOrderDispatchGates()` answers the payment and the loan for an order before a dispatch is made. Both have their server action (`actions/dispatch-gates.ts`); `readOrderDispatchGates` has no caller until the order page's part is built.
- The payment comes from `app.order_dispatch_payment_gate()`, which already answered a holder of `inventory.dispatch.write`. No answer holds an amount.
- `ewayBillHold()` is taken out of the dispatch machine's guard, so the sheet and Send off share one rule.

**Tests added (13):** 5 in `list-leads-scope.test.ts` (list equals boards; paging and both sorts; a team only in its own company, and a stranger's team; seven other roles; one read stays as it was), 1 in `apps/web/tests/actions.test.ts`, 4 in `keyset-sort.test.ts`, 3 in `dcr-loan-gates.test.ts` (payment on order and sheet with no amount, on both pools; each e-way reason against Send off's refusal; roles and another company), and the two new reads in the `reader-parity` and `phase3-isolation` sweeps. The existing transfer test also checks a transfer's answer.
- Seen failing before the fix: the action test, run against the old `actions/crm.ts` (`expected [] to deeply equal [ …(2) ]`). Point 5's tests were not run against the old code: the answers they read did not exist there.

**Checks run**

| Check | Result |
|---|---|
| `pnpm test:security` | db 110 files, 3,554 passed; domain 180 files, 2,750 passed; web 70 files, 751 passed and 3 skipped (none by this slice) |
| Unit tests | contracts 377, domain 4,256, web 1,747 passed (1 skipped, not by this slice) |
| Typecheck: contracts, domain, web | passed |
| `eslint --max-warnings 0` | passed on `packages/contracts`, `packages/domain/src/queries`, `commands/inventory`, `state-machines`, `src/index.ts`, the changed tests and `apps/web/src/actions`; one run over all of `packages/domain` ran out of memory, so the folders ran one at a time |
| `pnpm format:check`; `machines:docs` | passed; no file changed |
| `check-doc-links.py` | one finding, from the brief's commit: no page links to this run file |
| Build, JS budget, journeys, copy-lint | not run: no screen or word changed; they belong to `done` |

**Plans** (`EXPLAIN (ANALYZE)` as `app_user`, a team reader, 40,000 leads in two companies and 13 teams, one company's read of 51 rows): by last change, `opportunities_keyset_idx` backwards, 0.39 ms; by score, `opportunities_entity_score_idx` backwards, 0.70 ms. The SQL was written by hand to match the query. The two reads of point 5 fetch one row by its id, so no plan was taken.

**Assumptions**
- A person who is a Sales Team Lead in one company and holds a narrower role in another still sees only their own leads under All companies, on the list and the board alike: All companies gives the narrowest scope (decision of 27-09-2026).
- The order's part names the payment and the loan only. The panels and the e-way bill depend on what is picked and its value, so each dispatch names its own.
- The Store Manager reads a dispatch but neither dispatches nor reads payments, so the sheet tells them nothing about a payment.

**For the lead**
1. **The same gap elsewhere (read in code, not tested).** Under All companies a Sales Team Lead's Quotes and Orders are read through the lead in one request for every company (`actions/quotes.ts:130`, `actions/orders.ts:151`), and Duplicates and the Ctrl K search also run un-narrowed, so their team's rows are probably missing there too. The checklist allows only point 2's widening, so I left them. Should this slice take Quotes and Orders the same way?
2. **The warehouse cannot open most orders (read in the policy, not tried).** `sales_orders_read` reads an order made from a quote through its lead, and the Inventory Manager holds no `crm.lead.read`, so they open dealers' orders only. For the rest they learn of the payment on the dispatch sheet, before picking, and not on the order. The sheet's link "Open the order's loan" is offered to them on such an order and should then end at not found. I will hide the link in the screens lane unless told otherwise.
3. **The other eight points still stand in the code** (`orders-screen.tsx`, `quotes-screen.tsx`, `screens/orders.ts`, `order-screen.tsx`, `messages-screen.tsx`, `customers-screen.tsx`, `cardActions()` were read; points 6, 7 and 9 only through the audit). Points 3, 8 and 9 will each need a new field or filter in a query; whether point 9's counts need a definer is not yet known.

Skills loaded: none; the brief names none, and no command or table was added.

## Review
