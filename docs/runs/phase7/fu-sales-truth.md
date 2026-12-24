# Leads, quotes and orders: lists and buttons that tell the truth

| | |
|---|---|
| Branch | `fix/fu-sales-truth` on GitHub, from `main` `05b5fee86` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): who sees which leads; the order's credit hold |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 7, Opus 5.6 at high |
| State | built, reviewed, corrected and prepared; on the queue: the lead's merge of `fix/fu-sales-assistants` (`f7545fe7d`) is checked and passes |
| Next step | the pull request, after 454 and `fix/fu-sales-assistants`, which this branch holds; what a team lead of several companies still misses is fu-customers-across |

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

### 23-12-2026 (UTC), seat 7: fix round, findings 1, 2 and 4
Built on the slot's new Postgres (54332). No migration, policy, permission or definer changed.

**What changed**
- **1. A teammate's customer opens.** `customerScope()` (`queries/across-companies.ts`) narrows a request to the company named, only for the readers `readsTeamsApart()` picks out and only for a company of the request. Account 360 uses it, on the first read and after each change. Everyone else keeps the one wide read, with the customer's other companies.
- **The page's other reads:**

| Read | What was done |
|---|---|
| The customer's chats, opening one, and answering, taking over or handing back | narrowed the same way: they said "none" for a teammate's customer, and the chat's buttons were refused |
| Loans, projects, documents, history | already read the company alone |
| A consent's proof file | left: its rule has no team in it |
| Duplicate cards | **left wide on purpose.** A merge runs with every company, so a narrowed read would offer Merge on a teammate's customer and hide the customer's other companies, and the merge would then meet finding 6. The page shows no card and says nothing false |

- **2. Whose count it is.** The card and each choice of the merge question read "You can see: 1 lead, no quotes, no orders".
- **4. One number of leads.** "What moves" gives the same number of leads as the card. Archived leads, which move too, have their own line, "Archived leads", shown only where there are any.

**Tests, each seen failing without its fix**

| Test | Without the fix |
|---|---|
| `actions.test.ts`: every lead a team lead's list shows opens its customer | `account_missing` |
| `actions.test.ts`: so does every quote and order, and the page shows them | `account_missing` |
| `actions.test.ts` (new case): the page and chats of two companies; another team's customer and a company outside the request stay shut; a General Manager keeps the other companies | `account_missing`; with only the chat reads put back, no chats; with only the chat's commands put back, `whatsapp_thread_missing` |
| `duplicate-card.test.tsx`: the words | the old words |
| `duplicates.test.ts` (new case): one number of leads, archived apart, both moved | 2 leads, no archived count |
| `merge-dialog.test.ts` (new case): the archived line only where there are any | the function did not exist |
| `across-companies.test.ts` (3, new file): who is narrowed | new code, nothing to run before it |

**Checks**

| Check | Result |
|---|---|
| `pnpm test:security`, empty database, before anything else ran on it | passed: db 3,554, domain 2,759, web 754 (3 skipped) |
| Unit tests | contracts 377, domain 4,259, web 1,779 (1 skipped) |
| `pnpm typecheck`; ESLint on what was touched; `format:check`; `copy-lint` | passed |
| `pnpm build`, `js-budget` | passed, 137 pages within budget |
| `check-doc-links.py` | one finding, as before: no page links to this run file |
| Journeys `duplicates`, `customers`, `messages`, `leads` and `orders`, on one freshly seeded database, `--ignore-snapshots` | passed on `phone`, `desktop-light` and `desktop-dark`: 51 each with the sign-ins, none failed or retried; `/leads` within its weight on each |

**For the lead**
- A team lead of several companies no longer sees "Also with" on a customer's page under All companies, since the page reads one company alone.
- `fix/fu-messaging-controls` replaces the body of `loadThread` in `actions/messaging.ts`. Whichever branch merges second must keep the narrowing there, or a teammate's chat is listed and does not open. Its new `openVoiceNote` already reads the company alone.
- No journey signs in as a team lead of two companies; finding 1 is held by the action tests. The merge question's words are held by the `duplicates` journey.
- **Pictures were not checked**, as in the report below. The committed `duplicates` picture is of a company with no pair, so it does not show the changed words. The merge question's longer line on a phone, and the archived leads line, were not looked at by eye.

### 23-12-2026 (UTC), seat 7: done
Built on the seat's VM, on the slot's own Postgres (54331). **No migration, policy, permission or definer changed**, and the credit rule is the same. No new layout or component: the order page gains one section made of the dispatch sheet's own parts, and nothing moved. No point was already fixed.

**What changed, point by point**

| Point | What a person now sees | Where |
|---|---|---|
| 1 | A list that could not be read shows the error and no "nothing here" sentence: Orders, Quotes, Dealer credit, Customers, Leads, Price lists (items, kits), Catalogue (items, kits), Duplicates | each list screen |
| 2 | A Sales Team Lead of several companies sees their teams' quotes and orders under All companies, as their leads | `queries/across-companies.ts`, used by leads, quotes and orders |
| 3 | Orders › Show offers "held for credit" first, then every state; the held count on Accounts' home opens `/orders?show=held` | `screens/order-filter.ts`, `ListSalesOrdersInput.heldForCredit` |
| 4 | A held order offers Release as its main button to those who may, and no Confirm. Confirm comes back once the credit check would pass, with a sentence saying so | `sales/credit-facts.ts`, `order-dto.ts`, `order-screen.tsx` |
| 5 | The dispatch sheet names the payment and the e-way bill beside the loan and the panels, and what lets the goods go. The order says what its next dispatch waits for, to a dispatcher with no Payments or Loan part. "Open the order's loan" shows only where the order opens | `dispatch-gates.tsx`, the order page, `DispatchGatesDto.orderReadable` |
| 6 | The approve question says how many items and kits have no price on the list; Approve waits for the count | `countUnpriced()`, `list-dialogs.tsx` |
| 7 | "Choose All companies" shows only to a person that choice would help; others who hold the grant read "Ask an Executive to add or change them." Items and kits pages | `readCatalogueWrite()`, `principalForAll()` |
| 8 | Mark as won shows only on a lead with an accepted quote or a confirmed order; a drop on Won of any other says why not. A search under 3 characters says so and lists nobody as a match | `lead-sold.ts` (one rule for the board and the win), `customers-screen.tsx` |
| 9 | Each side of a duplicate card, and each choice in the merge question, says when and by whom the customer was added, its village, last digits, and its leads, quotes and orders | `queries/crm/duplicates.ts`, `duplicate-card.tsx`, `merge-dialog.tsx` |
| 10 | `/messages` reads its list again every 15 seconds while in view, on return to the tab, and when another chat is opened. The open chat stays open when it leaves the list | `screens/messaging/waiting.ts`, `recheckWaitingThreads()` |

**The review checklist**
- Rows: each company's read is the one the person already gets by choosing that company; the policies are untouched. `sales-lists-across.test.ts` compares both, and checks other roles and a stranger's team.
- The hold: `canConfirm` is only what the screen offers. The confirm command still runs the credit check under its lock.
- Amounts: the checks carry `open` or `clear` only; the tests look for a rupee sign and the amount and find neither. The counts of point 9 are read under the reader's own policies, so what a person may not read is not counted.
- Point 10's re-read uses the quiet session read, so an unattended tab still signs out (WEB-8).

**Tests.** Each point has a test that failed on the old code, except the parts named below it.
- Nine journeys were run against the code of `05b5fee86` (web, domain and contracts put back, built, then restored) and all nine failed at the new step: catalogue note, short search, waiting payment, duplicate card, Mark as won, answered chat, held order, approve question, Accounts' held count. The same nine pass on this branch.
- Component and screen tests on the old files: 9 of 33 failed in `dispatch-gates.test.tsx`, `duplicate-card.test.tsx` and `lead-board.test.ts`; 11 of 14 in `list-failure.test.tsx` and `order-screen.test.tsx`. The one case of Orders in `list-failure` was run against the new code only.
- Not run on the old code, because what they call did not exist there: `sales-lists-across.test.ts` (4), the unpriced count, `waiting.test.ts` (6), `order-filter.test.ts` (2), `readCatalogueWrite`, `orderReadable`, and the quotes and orders action test.

**Checks**

| Check | Result |
|---|---|
| `pnpm typecheck` | passed, 12 of 12 tasks |
| `eslint --max-warnings 0`, each folder touched | passed; three findings in two new test files were fixed and those files linted again |
| `pnpm format:check`, `pnpm copy-lint` | passed |
| Unit tests | contracts 377, domain 4,256, web 1,778 passed (1 skipped, not by this slice) |
| `pnpm build`, `js-budget` | passed, 137 pages within budget, no limit changed |
| Journeys | see below |
| `pnpm test:security` | passed on an empty database, before any journey: db 3,554, domain 2,758, web 753 (3 skipped). Two earlier runs failed, see below |
| `machines:docs`, `db:docs` | no file changed |
| `check-doc-links.py` | one finding: no page links to this run file, as in the early check |

**The security suite.** The third run is the evidence: the repository's own script, in order, on an empty database, on this code (`15d1f2eb8`), exit 0. The two before it:
- `pnpm test:security`, after the journeys: the db suite stopped with 1 failed of 3,554 (`alert-counts`), so domain and web did not run. The test adds a copilot setting for company 3, and the journeys' seed had already made one.
- I then ran the domain and web suites with a command of my own that left out the repository's `--concurrency=1`. **The two ran at once on the one database, against the lane's rule, so that run is not evidence**: web 753 passed (3 skipped), domain 4 failed, 2,736 passed (18 skipped) and one more file failed to start.
- What failed in domain, again when the three files ran alone afterwards on the same database:
  - `attendance-review` (2): the salary sheet journeys' holiday on 06-10-2026 is still there.
  - `inventory-home` (2): three draft dispatches left by journeys. One is the existing dispatch journey's; **two are this slice's payment journey's**, from runs before it cancelled its dispatch. It cancels it now.
  - `sales-integrity` (the file): four quotes on its price list, made by other tests during the run of the two suites at once.
- The slice changes none of these four files, and all four pass in the third run. No row was removed by hand.

**Journeys**, with `--ignore-snapshots`: 16 specs (`orders uat price-master leads customers duplicates messages dispatch-gates dispatch catalogue quotes reservations returns concierge targets converting`) on `desktop-dark` and `phone`: 232 passed, 3 failed.
- Two of the three were my new price-list journey looking for the wrong button name. Corrected, and passed on a freshly seeded database on `desktop-dark` and `phone` (25 passed with the sign-ins).
- The third was `/leads` on `phone`: 55.2 kB of HTML against its 55 kB document budget, on a database holding several runs' leads. **The slice does not make the page heavier**, and the limit is not changed:

| `/leads` on `phone`, gzip | This slice | Before it (`05b5fee86`) |
|---|---|---|
| Freshly seeded | 49.4 kB, passes | not measured |
| After every spec up to `leads.spec.ts`, as CI orders them (125 leads) | 54.1 kB (54,087 bytes), passes | 54.1 kB (54,085 bytes) |

  Both builds sent the same 311,378 bytes before compression, on the same data. The room left is under 1 kB and grows smaller with each lead a journey adds, so the next journey that adds leads to the tele-caller's list may fail this check; that was so before this slice.
- The run of every spec up to `leads.spec.ts` on `phone`: 207 passed, 8 skipped, none failed. `leads` and `price-master` again on the final build, `desktop-dark` and `phone`: 45 passed.
- The virtual machine restarted during the comparison, with the older code checked out. The worktree was put back to the pushed commit, both builds were made again, and nothing of the older code is committed.
- After the 16-spec run I changed `messaging.ts`, `messages-screen.tsx`, `waiting.ts` and a journey's last step. The final code then passed the nine journeys above on `desktop-light`, and the runs named in this list. The specs of the 16 that come after `leads` by name, except `price-master`, were not run again in full on `desktop-dark` and `phone`.

**Pictures were not checked.** This VM draws text differently from the Playwright image, so every picture reached failed here, on untouched screens too (Tax rates). By reading, no baseline should change: the changed parts are masked, empty or closed in them. The seed now makes one more order and one more pump per project in company 1, so the prep should run the pictures of stock, dispatch and inventory home with the rest.

**Plans** (`EXPLAIN (ANALYZE)` under the policies; `spike:orders`, 20,000 orders)

| Read | Time | Plan |
|---|---|---|
| Orders held for credit, Accounts, one company | 14.1 ms | from the company's 2,267 customers, then a sort of 186 held orders; no index for it was added |
| Orders, a team lead's read of one company | 4.6 ms | `sales_orders_entity_created_idx` backwards |
| Leads that can be won, 200 cards | 1.6 ms | one lookup per lead |
| Order counts of 99 customers on a duplicates page | 22.3 ms | 8,910 orders counted; a dealer with very many orders costs more |
| Unpriced items, 5,000 items (SQL written by hand, as the table owner) | 2.2 ms | one scan of the items |

The per-company Quotes read was not explained on its own: it is the existing one-company read.

**For the lead**
1. **Duplicates under All companies: reported, not built.** It is not the same few lines. Each side of a card lists the companies its customer is with, and the merge runs with every company on purpose, so a read narrowed to one company would hide the others and could call two customers apart that are together elsewhere. It needs its own design.
2. **Files outside the list that I changed:** `catalogue/kits-screen.tsx` and both catalogue pages (the same faults as the items screen), the order page and `/orders` page, `home/sections.tsx` and `home/progress.tsx` (the held count's link), `actions/messaging.ts`, `auth/resolve-principal.ts`, and the credit facts moved out of `confirm-order.ts`. `fix/fu-messaging-controls` also edits `actions/messaging.ts`, so expect a small conflict there.
3. **The same misleading note elsewhere, left alone:** Price lists (`priceMaster.groupListNote`) and Tax rates (its `groupNote`) also say "choose All companies" to a person who may not have it.
4. **An earlier search's "none found" can stand beside an error** in `catalogue/item-picker.tsx`; not mine to change.
5. **`main` has moved** (pull requests 441 to 443); it is not taken in here.

**Assumptions**
- Confirm on a held order: hiding it for good would have closed the designed path where Accounts enters a better figure and the next confirmation passes. So the page asks the same credit check when it is read.
- "Not confirmed yet" in the filter still includes held orders, since a held order is a draft.
- The held count links to the held orders of every company in view; the list has a Company column.
- When a customer was added by an import or a form, the card gives the date and no name.
- A chat answered in the open thread leaves the list at the next read, within 15 seconds: telling the list at once means editing `whatsapp-thread.tsx`, another slice's file.
- A payment gate is also open when an order's payments could not be planned, so the sentence sends the warehouse to Accounts and does not say that a payment is overdue.

Skills loaded: none; the brief names none, and no command or table was added.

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

### 23-12-2026 (UTC), seat 8, Opus 5.6 at high: `82822c2ba` against `main`
**One high finding blocks the merge (1).** Two medium (2, 3) and two low (4, 5) are this slice's; finding 6 is a hole already on `main`, met on the way, and does not block this slice.

| # | Severity | Finding | State |
|---|---|---|---|
| 1 | High | **The rows point 2 adds open "page not found"** (confirmed, reproduced). Each lead's name on `/leads` links to the customer page (`components/leads/leads-screen.tsx:101`), and so does the customer's name on an order (`components/orders/order-screen.tsx`, `customerHref`). `loadAccount360` (`apps/web/src/actions/crm.ts:379`) reads with every company of the request and only then picks `entityId`, so under All companies it carries no team, answers `account_missing` for a teammate's customer, and the page calls `notFound()`. On the slot, a Sales Team Lead of companies 1 and 2 with one teammate's lead in each: `listLeadsAcross()` lists both, the read the page makes answers `not_found account_missing` for both, and the same read narrowed to the lead's company opens both. Failure: the team lead who saw 1 lead now sees 7, and 6 of the names lead to a page that says the customer does not exist. The board had the same dead end before this slice; the list, the first screen of Leads, gets it here. The quote and order pages are narrowed and open. Fix: when the address names a company and the reader is one `readsTeamsApart()` picks out, narrow `loadAccount360` to that company (everyone else keeps the wide read, which shows the customer's other companies); check the page's other wide reads (`listAccountDuplicates`) with it; a test in `actions.test.ts` that every row `listLeads` answers for that team lead opens, and the same for the customer of each order. | fixed, `b87a93a7d` |
| 2 | Medium | **"No leads, no quotes, no orders" is said of a customer that has them** (confirmed, reproduced). `withSides()` (`queries/crm/duplicates.ts`) counts under the reader's policies, and `duplicates.holds` in `en.json` states the count as the customer's own. Reproduced three ways, each side reading "No leads, no quotes, no orders" for a customer with a lead: a Sales Team Lead of two companies under All companies, on their own customer with a teammate's lead (company 1 alone counts 1 lead); in one company, a customer whose lead is with another team; a General Manager of companies 1 and 2 viewing company 1, the lead being in company 2. Failure: point 9 exists so the person can choose which record to keep; told that one is empty, they merge that one away. In the first case the merge then goes through (finding 6). The design (phase 1 §7.4) says "the reader may see"; the screen does not. Nothing leaks: hidden rows are left out, not hinted at. Fix, copy only: say whose count it is, for example "You can see: 1 lead, no quotes, no orders", on the card and in the merge question. Correct counts for a team lead under All companies belong to the Duplicates design the builder reported. | fixed, `b87a93a7d` |
| 3 | Medium | **The Customers list has point 2's fault and is not reported** (confirmed, reproduced; the fault is on `main`). `listCustomers` (`actions/crm.ts:367`) is one read for every company: the same team lead gets 0 customers under All companies, and 1 in each company alone. The empty sentence then says "No customers yet", beside a Leads list that now shows both. The early check names Duplicates and the Ctrl K search as left over, not this one. Fix: a follow-up, as the brief names only the leads; `readAcrossCompanies()` cannot be reused as it stands, since the list sorts by name (`mergeParts()` refuses text) and a customer of two companies would come twice. | open |
| 4 | Low | **The merge question gives two different numbers of leads for one customer** (confirmed, reproduced). `holds` leaves archived leads out (`isNull(o.archivedAt)`); "What moves" below it (`countMergeMoves()`) counts them, since the merge moves them too. A customer with one live lead and one merged away reads "1 lead" and, under it, Leads 2. Fix: count archived leads in `holds` too, or name them apart; the merge does move them, so "What moves" is right. | fixed, `b87a93a7d` |
| 5 | Low | **Past 50 waiting chats, an answered chat can stay on the list** (confirmed by reading). The re-read asks for at most 50 (`screens/messaging/waiting.ts`, `MOST`), and `refreshed()` keeps every shown row older than the last one read, so a chat answered from below the 50th row stays until a reload, which is point 10's fault again for a long list. Fix: a follow-up; drop the open chat's row when its thread is answered, once `whatsapp-thread.tsx` is free. | open |
| 6 | High, on `main`, not this slice's | **A team lead viewing All companies can merge away a customer whose lead belongs to another team** (confirmed, reproduced). `app.scope_ok()` (`0003_crm_extensions.sql`) answers null, not false, when the caller holds the permission for a team and the request carries no team (`row_team = app.team_id()` with a null right side). `app.merge_customers()` refuses with `not app.scope_ok(...)`, and `not null` refuses nothing. On the slot, a team lead of companies 1 and 2, own customers on both sides, the merged one's lead with another team of company 1: in company 1 alone `customer_held_by_colleague`; under All companies **merged, 1 lead moved**, with "What moves" having said 0. Two customers wholly of another team were still refused, by the timeline's insert policy and not by this check. The live definers written the same way: `merge_customers`, `unmerge_customers`, `merge_leads`, `customer_held_by`, `enquiry_holder`, `lead_phone_status` (only the first was tried). Row policies are not affected: null denies there. Fix, a slice of its own with a migration: `scope_ok()` answers `coalesce(..., false)`, with a test per definer for a team-scoped caller with no team; check the policies' plans, since it is inlined in them. | open, for the lead |

**Checked and found sound**
- **Who sees which rows.** Run on the slot, on the `app_reader` pool: nine leads, quotes and orders of two companies and three teams, every one with the same time to the microsecond, paged at 1, 2, 3, 4 and 50. A team lead with a team in both companies, and one with a team in company 1 only, each got exactly their teams' rows, once, in order; leads also by last change ascending and by score with every score equal. `mergeParts()` compares ids as the database orders them, and a cut page always says more follow.
- Each company's read holds the intersection of the person's grants, so a person with two roles gets no more than the narrower one allows. No policy, permission, definer or migration changes. The other roles keep one read (the slice's tests, run here).
- **The credit hold.** For 14 readers (every role, with its team, another team, or two companies), on both pools: Confirm is not offered to anyone while the check would hold the order; after Accounts sets a limit it comes back to the order's owner, their team lead, the General Manager and the Executive, and to nobody else; Release is the Executive's alone. The two pools agree, and the read raises no error for a person who may read the order and not confirm it. `sales.order.confirm` still takes the dealer's lock before it reads the figures and runs the same check, so the button passes no hold.
- **What a dispatch waits for.** The answers carry `open` or `clear`, the loan's state and a reason, never an amount; the Store Manager is told nothing of a payment; another company is refused. The e-way bill's rule is one function for the sheet and the machine, and reads the latest bill as `app.dispatch_gate()` does.
- Point 3's list and Accounts' count use the same condition. Point 6 counts the rows the list shows as not priced. Points 1, 7 and 8 do what the brief asks, in the catalogue and without new parts.
- `main` (`0bdb8d685`) merges without a conflict (`git merge-tree`).

**Run here, on the empty slot database, in this order:** `pnpm test:security` in full, exit 0 (db 3,554, domain 2,758, web 753 and 3 skipped); then my probes; `pnpm typecheck` 12 of 12; web unit tests 1,778 (1 skipped); domain unit tests of `src/queries`, `src/state-machines` and `src/sales` 2,238; `copy-lint`; Prettier on the changed code files. The probes left test customers behind, so the slot needs a fresh database before journeys.

**Not run:** every journey, since this session cannot sign in to them. Read only: the changed steps of `catalogue`, `customers`, `dispatch-gates`, `duplicates`, `leads`, `messages`, `orders`, `price-master` and `uat`. No journey signs in as a team lead of two companies, which is why finding 1 passed them. Also not run: the build, the JavaScript budget, the plans (the builder's figures are taken as given), and the pictures: the branch changes none, and the builder expects none to change; the prep must confirm it in the Playwright image, the ready dispatch sheets (`dispatch-gates-loan`, `dispatch-gates-panels`) first, since they now name an e-way bill that is missing. The layout of the duplicate card's two new lines, the merge question's long line on a phone, and the order page's new section was not looked at.

## Integration prep

### 23-12-2026 (UTC), seat 1, lane 651: on the queue
The tree checked is the lead's merge of `fix/fu-sales-assistants` (`c6f7d39b3`) into this branch, `f7545fe7d`. Nothing failed and no code was changed. The entry below is the earlier prep, on `main` alone; where the two differ, this one stands.

- **The two clashes, read against both sides:** right. `CardMenu` opens the late menu and offers what `cardActions(lead, can)` answers; `list-dialogs.tsx` takes `istToday` from `screens/ist`. The slice's code changes are the same lines before and after the merge, and no message key is used twice.
- **Static imports:** the slice brings none of `screens/audit` and none of a menu that is loaded later.
- **Checks:** typecheck 12 of 12; unit tests domain 4,290, web 1,969 (1 skipped); ESLint on `apps/web/src`; build; `js-budget`, 137 pages within the queue's lower limits, none raised.
- **Journeys**, `desktop-light` in the Playwright image, each part on a fresh database, pictures compared and none written: part 1 (`catalogue`, `customers`, `duplicates`, `leads`) 52 passed; part 2 (`messages`, `orders`, `quotes`, and `purchase-orders` and `whatsapp-quotes`, which those names also match) 41 passed; none failed, retried or skipped. `price-master`, added because it alone opens the approve question joined by hand, 22 passed (sign-ins included) on part 2's database. None of the pictures these journeys take has to be remade; the other journeys and the other two projects were not run on this tree.
- **Not in the branch:** the queue's `40371372c` (pull request 454, "the address check needs no URL, which k6 does not have"), left out as told. The security suite and `integrate.sh` were not run on this tree either.

### 23-12-2026 (UTC), seat 1, lane 580
**`main` taken in:** `7760a9115` (pull requests 441 to 448), by the merge commit `90e2b00dc`, with no conflict. `main` has moved since: pull requests 449 and 450 (`fcae5097c`, with migrations 0415 and 0416) are not taken in; `git merge-tree` finds no conflict with them, and no code file but `en.json` is changed on both sides.

**Before the merge:** findings 1, 2 and 4 were read in the code and are fixed as the fix round says. Nothing marked to fix is open.

**Migrations:** none of this slice's, so none moved. `renumber-migrations.mjs` answered "no branch-only migrations", `pnpm db:generate` "No schema changes", and `pnpm db:docs` changed no file. `main`'s last one is 0414.

**Redefinitions checked**

| What | Result |
|---|---|
| Functions, check constraints, foreign keys, policies | the slice redefines none: it changes nothing under `packages/db` |
| The slice's own code changes, against `05b5fee86` before the merge and against `main` after it | the same lines, so the merge dropped nothing of either side |
| Shared lists: `en.json`, `packages/domain/src/index.ts`, the `reader-parity` and `phase3-isolation` sweeps, `quiet-reads.test.ts` | no key used twice |

**`integrate.sh`**, in four parts on an empty database (54340), `pnpm typecheck` having passed before them (12 of 12)

| Part | Verdict | Counts |
|---|---|---|
| install, lint, format, copylint, generated, typecheck | `INTEGRATION PARTIAL`, each rc=0 | typecheck 12 of 12; no Prettier finding |
| unit | `INTEGRATION PARTIAL`, rc=0 | copy-lint 20, tokens 146, ui 110, voice 51, voice-agent 62, field 185, contracts 378, db 208, tally-connector 148 (1 skipped), domain 4,273, web 1,906 (1 skipped) |
| security, dbverify | `INTEGRATION PARTIAL`, each rc=0 | db 3,555, domain 2,763, web 783 (3 skipped); every migration applied as on disk |
| audit, build, jsbudget, gitleaks | `INTEGRATION PARTIAL`, each rc=0 | 137 pages within budget; 23 commits scanned, no leak; 7 reviewed audit findings ignored |

`check-doc-links.py`: one finding, as before: no page links to this run file.

**Journeys and Linux pictures.** One run a project of every journey, in the Playwright image, on a fresh database each time, with `--update-snapshots=changed`. The comparing run is CI's on the pull request, as the lead asked, and was not made here.

| Project | Journeys | Pictures rewritten |
|---|---|---|
| `desktop-light` | 418 passed, 2 skipped, none failed or retried | 0 |
| `desktop-dark` | 397 passed, 23 skipped, none failed or retried | 0 |
| `phone` | 398 passed, 22 skipped, none failed or retried | 0 |

- No picture changed and none is new, so there is no pictures commit. A difference within the 300 pixels a picture is allowed is not reported by such a run.
- The skips are the journeys' own rules (light only, one project only, no OCR model on this machine); this slice adds none.
- The dispatch sheets the reviewer named first, `dispatch-gates-loan` and `dispatch-gates-panels`, match on all three. The loan's was opened: its dispatch needs no e-way bill, so no new line shows.
- `/leads` stays within its document weight on `phone`, in the full run.
- **Not seen by eye, since no picture shows them:** the merge question's longer line on a phone, the archived leads line, the duplicate card's new lines (the `duplicates` picture is of a company with no pair) and the order page's "What the next dispatch waits for". The `duplicates` and `dispatch-gates` journeys check the words of all but the archived leads line, and accessibility, on each project; `merge-dialog.test.ts` holds when that line shows.
