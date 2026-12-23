# Stock's lists say what happened, in the order it happened

| | |
|---|---|
| Branch | `fix/fu-stock-lists` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | outlined by the lead on the PC, Opus 5.6 at high, 23-12-2026; brief drafted by seat 18 (lane 727), Opus 5.6 at high, 23-12-2026; built by seat 15 (lane 785), Opus 5.6 at high, 23-12-2026 |
| State | building |
| Base | `origin/fix/fu-orders-without-prices` at `bcd529c30` (the merge line: `main` to #474, migrations to 0454, `fix/fu-stock-truth` in it), taken in by the merge commit `6cb36a5ad` |
| Next step | the journeys and the whole security suite, each on a fresh database |

## Brief
Three small faults, found by reviews on 23-12-2026; each older than the slice that met it.

**Needs, both merged first:** `fix/fu-stock-truth` (it changes the count's review screen) and `fix/fu-orders-without-prices` (it puts the stock column on a second order page). Neither was on `main` when this was drafted. Start this slice when both are.

**The lines below** are `main`'s at `1d9eade01` (last migration 0441). A line from a branch says so: `fix/fu-stock-truth` at `487f91716`, `fix/fu-orders-without-prices` at `d34ba5c07`. Neither branch changes `app.stock_move()`, `app.line_availability()` or `app.stock_count_review()`; read the latest text again before you start.

**How each fault was confirmed:** by running, on 23-12-2026, a throwaway test outside the repository on a database migrated to 0441. The candidate mends of points 1 and 3 were tried there too, then taken out again. The figures are marked "ran"; everything else is by reading.

### 1. Two movements of one moment in their true order

**What is true today**
- Four lists order by `moved_at desc, id desc`: the stock card (`packages/domain/src/queries/inventory/stock.ts:240`, its cursor at `:234`), a serial's history (`stock.ts:303`), the movements report (`reports.ts:361`, its cursor at `:360`) and the other movements on a count's review (`counts.ts:428`; the count's own are left out there).
- `moved_at` is the transaction's start, so every movement of one batch has the same one. The id then decides, and `app.uuid_v7()` (`packages/db/migrations/0024_db_hardening.sql:77`) is random within a millisecond.
- `app.stock_move()` is the one production writer. Its latest text is `packages/db/migrations/0391_r2_returns_surplus_rls.sql:117`, and it draws one id per line inside its second pass (`:584`).
- Three batches move one serial twice: a count's find (out, then in), returned units sent to leftover stock (out of quarantine, then in) and goods going back to a supplier (into quarantine, then out; the same in a warranty claim, `packages/domain/src/commands/inventory/warranty.ts:643-661`).
- Ran: of 60 returned units sent to leftover stock in one step, 21 show "out of quarantine" as their newest line though they are in stock. One serial moved 40 times in one batch has 22 of 40 lines out of place on the card, the history and the report alike. A posted count of 60 finds showed none wrong: the plan writes all the outs before all the ins, so the two of one serial are rarely made in the same millisecond. A count of one or a few finds is where it can happen.

**The choices, and what each costs**

| Choice | What it takes | What it costs |
|---|---|---|
| **A. Rising ids within a batch** (recommended; lead to confirm) | One custom migration that redefines `app.stock_move()` with one change: after the locks and before the second pass, make as many ids as there are lines, sort them, and give them out in the lines' order | No column, index, cursor or contract changes, and all four lists are right at once. It orders one call only: two calls in one transaction within a millisecond stay undecided (no production path found that moves one serial or item so). Movements already written keep their ids |
| B. A sequence column written with the movement | A schema migration on `stock_movements`, which is append-only and under forced row-level security; new indexes for the lists; two cursors of a new shape; the schema, the data documents and the fixtures | Existing rows have no true order to be given: a default numbers them as they lie on disk, and the append-only trigger refuses a later correction. Adding it with a default rewrites the table under a lock. The table has no partitions, and one function writes it, so those two cost nothing |
| C. An order that needs neither (into a bin above out of it) | The four queries | Wrong: a count goes out then in, a supplier return in then out, so no one rule is right. It also leaves the indexes the lists page by |

- With A, ran: 0 of 60 and 0 of 40 out of place. Twelve existing test files (187 tests: the ledger, reservations, returns, dispatches, counts, purchase orders, opening stock and the inventory queries) passed with it and point 3's mend in place.
- **The ids are drawn after the locks, never before.** `app.goods_receipt_unpost()` (`0273_u2_purchase_orders_rls.sql:659`, its comparisons at `:722` and `:731`) reads a later id as a later movement, which holds only because the id is taken once the balance is locked. Its rule for ids of one millisecond stays as it is.
- Do not change `app.uuid_v7()`: every table's ids come from it. (lead to confirm)
- **Left as it is:** two transactions that overlap can list in the order they began, not the order they wrote. That is `moved_at`'s meaning, and no reviewer raised it.

**What else reads the same.** `fu-rehearsal-flake.md`'s report lists the other readers of a movement's id; its review found no quantity, value or decision that depends on this order. With A, those that go through a batch by id (a reversal, the leftover lots) follow its written order too. `packages/domain/tests/commands/returns.test.ts:446` sorts "because their ids do not order them": take that comment and its sort out.

### 2. A find that the ledger had somewhere else

**What is true today**
- A serial found where the ledger does not have it posts two movements, out of its old bin and into the new one (`packages/domain/src/commands/inventory/counts-plan.ts:169-199`). When the old bin is not part of the count (another hub, or a bin not chosen), no line of the review or the sheet says so (`packages/domain/src/queries/inventory/counts.ts:350`).
- Ran: 60 pumps that the records had in one hub, found in another. The review says `+1.000` and `+1,250.50` on each line and a net of `75,030.00`, before and after the post. The 120 movements come to nothing for the company. No field names the other hub.
- Bin by bin, every line is right. What is missing is the sentence.

**The smallest right mend** (each choice: lead to confirm)
1. **No migration.** `app.stock_count_review()` already returns the serial's state and bin, and `readReviewLines()` reads them (`counts.ts:216-230`).
2. **One nullable field on `StockCountReviewLineDto`** (`packages/contracts/src/inventory/counts.ts:261`): `foundFrom`, with the bin's code, the hub's code and name, and whether that bin has a line for the serial in this count.
   - **Live count:** set when the line has one more than the records, can post, and its serial is in stock in another bin. The plan and the query share one pure function in `counts-plan.ts`, so the review names what the post will do.
   - **Posted count:** read from the count's own movement of that serial out of another bin, because the serial may have moved since. `postedValues()` reads those movements already, but joined to their costs; this read must not need `finance.cost.read`.
   - **Cancelled count:** null. A serial that was written off and is found again has no old bin: null.
3. **No extra line** for the old bin. `fix/fu-stock-truth` refuses a post when the number of lines that change stock is not the number the person saw (`seenChanges`).
4. **The words**, on the review and the printed sheet, under the serial number. Draft: "The records had it in bin {bin}, {hub}." For whoever sees values, beside the net value, when at least one find came from a bin outside the count. Draft: "Some items were found here but recorded in another bin. Moving them does not change the company's total stock." Both go in `en.json`, append-only, under `inventory.counts.review` and `print.stockCount`.
5. **The figures stay.** Differences, values and the net are unchanged.
6. **Blind counting holds.** The review needs `inventory.stock.adjust`. The counter's sheet, its contract and its errors never carry `foundFrom`.

**What else reads the same:** the printed sheet's page (`apps/web/src/app/(bos)/inventory/counts/[id]/sheet/page.tsx:70`), its template (`apps/web/src/print/stock-count-template.ts:12` and `:151`), and the rehearsal's loader (`apps/web/scripts/stock-audit-rehearsal-loader.ts:446`), which reads other fields and needs no change.

### 3. Goods that left are not held

**What is true today**
- `app.line_availability()` (latest text `0391_r2_returns_surplus_rls.sql:986`) answers, for a confirmed order: held = ordered less waiting (`:1047`), waiting (`:1048`), dispatched = delivered less returned (`:1049`, through `app.order_line_delivered()`, `:857`).
- Ran: an order of 5 with 4 in stock, 3 of them sent.

| Stage | Held today | Waiting | Dispatched today | Held, mended | Dispatched, mended |
|---|---|---|---|---|---|
| Confirmed, picked, ready | 4 | 1 | 0 | 4 | 0 |
| On the road | 4 | 1 | 0 | 1 | 3 |
| Delivered | 4 | 1 | 3 | 1 | 3 |
| 2 of the 3 returned | 2 | 3 | 1 | 1 | 1 |

- **The fault is wider than the outline says:** delivered goods are counted as held too, so a delivered order reads "4 held, 3 dispatched" for 5 ordered. One mend puts both right.
- One reader, `packages/domain/src/queries/inventory/availability.ts:62`, feeds the order page and the quote page (`apps/web/src/components/quotes/quote-tables.tsx:100` and `:192`) and, on `fix/fu-orders-without-prices`, the order page without prices.

**The choices**
- **A (recommended; lead to confirm):** dispatched = what left and has not come back (on the road and delivered, less returned); held = ordered less waiting less dispatched, never below zero. Picked and ready goods stay held: they are still in the hub. The migration redefines the function's body; its columns, the contract, the words and the screens stay.
- B: a fourth number, "on the way". The function's columns change, so it is dropped, made again and granted again, with the contract, the copy and the screens. If it is wanted, it belongs to `vs-sales`, which redraws these screens.

**Rules for A**
- The table above is one untracked item. Kits, leftovers and serials were not run.
- `app.order_line_delivered()` does not change: it decides whether an order is complete, and whether it may be cancelled. Read what is on the road beside it, from the lines of the order's `in_transit` dispatches (`qty_picked`, leftovers included).
- A kit line counts whole kits by its least component, as today. A kit of which one component left still reads as held.
- The status words (`covered`, `partly_covered`, `short`) do not change, nor does the draft order's or quote's branch, nor what a reader without `inventory.stock.read` gets (no numbers), nor the hiding of an item under a live count.

### Tests that fail today

| Test | How it fails today | Confirmed |
|---|---|---|
| A batch of 40 back-and-forth transfers of one serial reads newest first in its given order, on the card, the history and the report, also across a page's edge | 22 of 40 out of place | ran; the page's edge by reading |
| The same batch, made during a live count, on the count's review | same order clause | by reading |
| 60 returned units sent to leftover stock: each one's newest line is the one into stock | 21 of 60 wrong. By chance, so use many units, never one | ran |
| A find from another hub, and one from a bin not chosen, names the old bin on the live and the posted review, and after the serial has moved on | no such field | other hub ran, live and posted; the rest by reading |
| The printed sheet says where the unit came from | no such text | by reading |
| On the road: held 1, waiting 1, dispatched 3 of 5 | held 4, dispatched 0 | ran |
| Delivered, and part returned: held, waiting and dispatched come to what was ordered | 8 of 5, then 6 of 5 | ran |

**Tests that pass today and must still pass:** a receipt's reversal and its "moved on" refusals (`packages/domain/tests/commands/purchase-orders.test.ts`); the ledger suite; the page's edge test at `packages/domain/tests/queries/inventory.test.ts:181`; `reservations.test.ts` and `returns.test.ts` in `packages/domain/tests/commands`, where `returns.test.ts:472` still reads `[1, 2]`; blind counting (`stock-counts.test.ts:276` and `:417`).

**Early check (Tier B):** once the migration, the review's query and contract, and their tests are committed, before any screen or template, write a short report, push `report: fu-stock-lists early check`, and stop. The tests to commit first: the batch's order on all four lists and across a page's edge; the 60 returned units; a receipt's reversal still refused once its goods moved on; a find from another hub and from a bin not chosen, live, posted and moved on since, read with and without `finance.cost.read`; no `foundFrom` in anything a counter reads; the availability table above, with a kit, a leftover reused, and a reader who gets no numbers.

**Then:** the review's and the sheet's sentences, their unit tests, one journey, and the documents. No journey covers a serial found in another bin today: extend `apps/web/e2e/stock-counts.spec.ts`. Its picture `count-review` changes only if its own rows gain a find; keep the find in a count of its own if you can, so no baseline moves.

### Files owned
- This slice's migration: one custom file with `app.stock_move()` and `app.line_availability()`.
- `packages/domain/src/queries/inventory/counts.ts`, `packages/domain/src/commands/inventory/counts-plan.ts` (the shared function only), `packages/contracts/src/inventory/counts.ts` (the one field).
- `apps/web/src/components/inventory/counts/review-screen.tsx`, `apps/web/src/app/(bos)/inventory/counts/[id]/sheet/page.tsx`, `apps/web/src/print/stock-count-template.ts`: the sentences only.
- The tests named above, `apps/web/src/print/templates.test.ts`, `packages/domain/tests/stock/ledger.test.ts` and `packages/db/tests/security/reservations.test.ts`.
- The lines this makes untrue in `docs/05-database.md` (`:127` `app.stock_move()`, `:178` `app.line_availability()`, `:817` `stock_movements`) and `docs/03-roadmap-appendix/phase3.md` (`:116`, `:183`, `:218`, `:306`).

### Do not touch
- `app.uuid_v7()`, `app.goods_receipt_unpost()`, `app.order_line_delivered()`, `app.stock_count_review()`, the reservation, dispatch and return definers, and any migration already on `main`.
- `stock.ts` and `reports.ts` in `queries/inventory`: with choice A their order is right as written.
- `apps/web/src/components/inventory/availability.tsx`, `quotes/quote-tables.tsx`, the order pages and the words "held", "waiting" and "dispatched".
- `count-sheet-frame.tsx`, the rehearsal's scripts, and the count's posting rules.
- The empty stock column of a cancelled order: `fix/fu-orders-without-prices` mends it.

### Review checklist
- `app.stock_move()` differs from its latest text on `main` in its ids alone: compare the two texts. Locks, their order, refusals, costs, grants, `search_path` and the ids it returns, in the order given, are the same. The ids are drawn after the locks.
- `app.line_availability()` keeps its signature, its grants and both other branches. Held, waiting and dispatched come to what was ordered at every stage (a part-sent kit aside).
- The plan (`EXPLAIN (ANALYZE)`) of the card, the history and the report is as before, and a large opening batch is no slower than on `main`, measured on a quiet machine. Making and sorting 10,000 ids took 64 ms. A 10,000-line batch took 5 to 25 seconds with the mend while other agents ran, and in one run on `main`'s own text it passed the 30-second limit, so those times compare nothing.
- No expected quantity, difference or old bin reaches a counter: contract, route, screen, errors.
- No value shows without `finance.cost.read`, and `foundFrom` shows without it. The live review's old bin is the one the post takes the unit from.
- Differences, values, the net and the posting are unchanged.
- The copy is plain English and final; no baseline changed that the brief does not name.

### Built beside you
- **To merge before you:** `fix/fu-stock-truth` and `fix/fu-orders-without-prices`.
- **Your files, next:** the visual slices are briefs only today. `vs-stock` redraws the count's review, `vs-print` the count sheet and its page, `vs-sales` the stock column. Merge before them; whichever merges after you keeps the sentences and the meaning of "held".
- **Migrations:** `fu-group-writes`, `fu-calls-lists`, `fu-visits-end`, `fu-label-files` and others in the queue carry their own. None on GitHub on 23-12-2026 redefines the two functions you do; search again when you take `main` in, since a later redefinition from an older text would drop your change without a conflict.
- **`vs-shell`** and the other `fu-*` slices of [the push plan](push-plan.md) and [the status](../../10-status.md) share `en.json` with you: append only.

### For the lead to decide
1. Point 1: choice A, B or C (A recommended).
2. Point 2: the field, and the two sentences as final copy.
3. Point 3: choice A or B (A recommended), and that delivered goods are mended with it.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-stock-lists <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-stock-lists blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 23-12-2026, the lead's answers

1. Point 1: **A**. 2. Point 2: the field as drafted, and both sentences stand as final copy. 3. Point 3: **A**, delivered goods with it. Every mark (lead to confirm) of the brief stands as proposed. The build opens once `fix/fu-stock-truth` and `fix/fu-orders-without-prices` are on `main`.

## Review
