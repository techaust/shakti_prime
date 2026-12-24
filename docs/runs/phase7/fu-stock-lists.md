# Stock's lists say what happened, in the order it happened

| | |
|---|---|
| Branch | `fix/fu-stock-lists` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | outlined by the lead on the PC, Opus 5.6 at high, 23-12-2026; brief drafted by seat 18 (lane 727), Opus 5.6 at high, 23-12-2026; built by seat 15 (lane 785), Opus 5.6 at high, 23-12-2026 |
| State | reviewed, ready for the prep |
| Base | `origin/fix/fu-orders-without-prices` at `bcd529c30` (the merge line: `main` to #474, migrations to 0454, `fix/fu-stock-truth` in it), taken in by the merge commit `6cb36a5ad` |
| Next step | the prep: `main` taken in, the migration renumbered, the pictures compared |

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

### 23-12-2026, seat 15 (a cloud VM), the build

**Stage:** done. Everything is built and checked; what was not run is said where it applies.

**What was built**
1. **Movements in their order.** `app.stock_move()` draws the batch's ids once every lock is held, sorts them and gives them out in the order of the lines. The four lists' queries and indexes are unchanged.
2. **A find names its old bin.** `foundFrom` (`binCode`, `hubCode`, `hubName`, `inCount`) on a review line (`packages/contracts/src/inventory/counts.ts`). `foundFromBin()` in `counts-plan.ts` is shared by the plan of the post and the live review, so the bin named is the bin the post takes the unit from; a posted count reads its own movement out. The two sentences are on the review (`review-screen.tsx`) and on the sheet (`stock-count-template.ts`, `counts/[id]/sheet/page.tsx`).
3. **Goods that left are not held.** `app.line_availability()`: dispatched is on the road, plus delivered, less returned; held is ordered, less waiting, less dispatched, never below 0. Seen by query on the journeys' data: goods on the road were "held 1, dispatched 0" and are "held 0, dispatched 1".

Migration `packages/db/migrations/0461_fu_stock_lists.sql` (custom, journal place 455). Documents: `docs/05-database.md`, `docs/03-roadmap-appendix/phase3.md`, `docs/data/`.

**The two functions against their latest text on `main`** (`0391_r2_returns_surplus_rls.sql`; no branch on GitHub redefines either, searched 23-12-2026 22:56 UTC). Grants are repeated unchanged.

`app.stock_move()`, the whole difference:

```diff
@@ declarations
+  v_new_ids uuid[];
@@ after the locks, before pass 2
+  -- (a comment of four lines)
+  select pg_catalog.array_agg(x.id order by x.id) into v_new_ids
+    from (select app.uuid_v7() as id
+            from pg_catalog.generate_series(1, pg_catalog.cardinality(v_lines))) x;
@@ pass 2
-    v_movement := app.uuid_v7();
+    v_movement := v_new_ids[v_line.ord];
```

`app.line_availability()`, the whole difference, in the branch of a confirmed order (comments left out):

```diff
-        select d.sales_order_line_id, d.item_id, d.qty_delivered - d.qty_returned as kept
-          from app.order_line_delivered(p_id) d)
+        select g.sales_order_line_id, g.item_id, sum(g.qty) as gone
+          from (select d.sales_order_line_id, d.item_id, d.qty_delivered - d.qty_returned as qty
+                  from app.order_line_delivered(p_id) d
+                union all
+                select dl.sales_order_line_id, dl.item_id, dl.qty_picked
+                  from public.dispatches t
+                  join public.dispatch_lines dl on dl.dispatch_id = t.id
+                 where t.sales_order_id = p_id and t.state = 'in_transit'
+                   and dl.sales_order_line_id is not null) g
+         group by g.sales_order_line_id, g.item_id)
-             case when v_counts and not h.hidden then l.qty - l.qty_backordered end,
+             case when v_counts and not h.hidden
+                  then greatest(0, l.qty - l.qty_backordered - coalesce(k.gone, 0)) end,
-             case when v_counts and not h.hidden then coalesce(k.kept, 0) end
+             case when v_counts and not h.hidden then coalesce(k.gone, 0) end
-          select min(case when l.kit_id is null then coalesce(dv.kept, 0)
-                          else pg_catalog.floor(coalesce(dv.kept, 0) * l.qty / n.qty_needed) end) as kept
+          select min(case when l.kit_id is null then coalesce(dv.gone, 0)
+                          else pg_catalog.floor(coalesce(dv.gone, 0) * l.qty / n.qty_needed) end) as gone
```

**Tests added**

| File | New | Seen to fail before the mend |
|---|---|---|
| `packages/domain/tests/queries/line-availability.test.ts` | 4 | yes, all 4. The kit's first failure was its own set-up, so the file was run again with the old text of `app.line_availability()` put back on the database: 4 failed of 4, the kit with `[[2, 0, 0]]` where `[[1, 0, 1]]` is right. The new text was then restored from the migration: 4 passed |
| `packages/domain/tests/queries/inventory.test.ts` | 1 | yes: 40 movements of one serial on the card, the history and the report, across pages |
| `packages/domain/tests/commands/returns.test.ts` | 1 | yes: 60 units into leftover stock. An older case lost its `.sort()`, so it now asks for the order too |
| `packages/domain/tests/commands/stock-counts.test.ts` | 3 | yes; the two on `foundFrom` failed because the field did not exist |
| `packages/domain/src/commands/inventory/counts-plan.test.ts` | 2 | no: they test the new function |
| `apps/web/src/print/templates.test.ts`, `review-screen.test.tsx` | 1 and 3 | no: they test the new sentences |
| `apps/web/e2e/stock-counts.spec.ts` | 2 journeys in each project | no: written with the screens |

The run on the unmended code: 9 failed, 45 passed of 54 (the kit counted among the 9).

**Checks**

| Check | Result |
|---|---|
| Typecheck, whole repository | 12 of 12 tasks; `web` again after the last edit of the spec, exit 0 |
| Lint, `node tools/lint/run.mjs --format json` | 7 of 7 parts complete, 0 errors, 0 warnings, empty error log; `apps/web/e2e` again: 204 files, 0 problems |
| `format:check`, `copy-lint`, `db:generate`, `machines:docs` | clean, no change |
| Unit tests | `web` 2,793 passed, 1 skipped; `domain` 4,425; `contracts` 382; `db` 240 |
| Build and `js-budget` | exit 0; all 137 pages within budget (review 200.8 of 210, sheet 175.9 of 184) |
| Document links | 1 bad link, in `fu-label-files.md`, not of this slice |
| Database suites, chosen files only | `db` 5 files, 506 passed; `domain` 68 files, 922 passed and 2 failed. The two (`list-sort`, `screen-lists`) failed on the 20,000 items of the volume measurement in the same database; once those were archived both files passed, 18 of 18 |
| The whole `pnpm test:security`, once, unbroken, on an empty database, on the final code (`a9b8ef4ea`; only empty commits and this report after it) | exit 0 in 32 min 36 s, none from the cache: `db` 120 files, 3,898 passed; `domain` 202 files, 3,311 passed; `web` 77 files, 859 passed and 3 skipped. The 3 are the cases that need the real OCR, skipped by the suites' own condition; this slice changes neither file |

**Journeys** (empty database, fresh seed, production build, `--trace off --ignore-snapshots`): 219 passed, 4 skipped, none failed, none retried, 9.2 minutes.

| Project | Passed | Skipped |
|---|---|---|
| sign-in set-up | 19 | 0 |
| desktop-light | 68 | 0 |
| desktop-dark | 66 | 2 |
| phone | 66 | 2 |

Specs: `stock-counts`, `inventory` (stock card), `inventory-home` (movements report), `labels`, `reservations`, `orders`, `orders-without-prices`, `dispatch`, `dispatch-gates`, `returns`, `warranty`, `quotes`. The four skipped are two print cases of `labels.spec.ts` that run in desktop-light only. The review and the sheet were also looked at in desktop-light and phone.

**Pictures the prep must remake**
- **Expected:** none.
- **Checked, by the data and the code:** the old and the new function were run over every order in the database after the journeys. Both answered for the same 59 orders (78 lines); the others show no figures in either, being without lines, cancelled, or (one order of the cost journey) inserted by its fixture without stock needs. The shown figures differ only on orders with goods on the road or delivered (`JRN/SO/2098-99/` D, G, R and T numbers), and no `snap()` pictures the items table of one of those. The orders pictured (`order-page`, `order-without-prices`, `reservations-*`, `finance-order-payments-*`) have no such dispatch. `count-review` is taken before the new count starts, and the count sheet has no baseline.
- **Not checked:** no picture was compared with its baseline (`--ignore-snapshots`). The prep's comparison settles it.

**Volume**

| Measured | `main`'s text | This slice |
|---|---|---|
| Opening batch of 10,000 lines, three runs each, alternating | 7,493, 7,285, 7,395 ms | 7,154, 7,086, 7,088 ms |
| Availability of a 40-line order, median of 40 calls, two rounds | 2.7, 2.7 ms | 3.2, 3.1 ms |

`EXPLAIN (ANALYZE)` as an Inventory Manager, 500,214 movements and 10,156 items:

| List | Time | Index |
|---|---|---|
| Stock card, first page and next page | 1.186 and 1.008 ms | `stock_movements_card_idx`, top-N sort |
| A serial's history | 0.660 ms | `stock_movements_serial_idx` |
| Movements report, a month's transfers | 14.651 ms | `stock_movements_entity_moved_idx` |
| Old bins of a posted count of 500 finds | 0.241 ms | `stock_movements_ref_idx` |
| Other movements on a count's review | 0.259 ms | |

The whole review with 500 finds: 39 ms live, 23 to 31 ms posted.

**For the prep**
- **Number 0461 is taken twice more:** `fix/fu-missing-papers` (`0461_fu_missing_papers_project_check.sql`) and `feat/vs-prices` (`0461_dealer_order_credit_rls.sql`). Whoever merges later moves. A trial merge with `fix/fu-missing-papers` conflicts in `_journal.json`, `0452_snapshot.json`, `data-dictionary.md` and `erd.md` only. The number stands in `docs/05-database.md` too.
- **Base held:** `bcd529c30`, by the merge commit `6cb36a5ad`. Neither `main` nor the line was taken in again.

**Assumptions**
- When the reader cannot see the old bin (stock may be adjusted but not read), no old bin is named, rather than a sentence with a gap.
- The hub is shown by its name; its code is in the answer too.
- A cancelled count, and a line that cannot post, name no old bin.
- No skill was loaded: the brief names none.

**Follow-ups, not of this slice**
- Movements written before this migration keep their ids, so an old batch can still read out of order. The ledger is append-only, so this is not repaired.
- On a phone the count sheet's frame shows the paper's width and is cut at the right, as it was; the new sentence under the net value is cut with it. `count-sheet-frame.tsx` is `vs-print`'s.

## Review

### 24-12-2026, seat 9 (a cloud VM), the review

**Verdict:** ready for the prep. No critical, high or medium finding. Three low ones, none of which holds the merge, and one thing for the prep.

Reviewed at `d450b1f6c`, against its base `bcd529c30`; `main` is at `4ca005c5c` (last migration 0454).

**Findings**

| # | Severity | Where | What is wrong, and when | Fix | Certainty |
|---|---|---|---|---|---|
| 1 | low | `apps/web/src/components/inventory/availability.tsx:9`, the status words of `app.line_availability()` | An order whose goods have all left reads "In stock" in green above "0 held · 2 dispatched" (seen on the order page of an order on the road and of a delivered one). The badge only says that nothing waits. It is older than the slice, but the old "2 held" hid it. The brief says to leave the status words | A follow-up for `vs-sales`: another word, or no badge, once nothing is held or waiting | confirmed, seen in the browser |
| 2 | low | `packages/domain/src/queries/inventory/reservations.ts:69` beside the Stock column | Once an order's goods are picked and not yet sent, the column says "2 held" and the list under it, "Stock held for orders", says "No stock is held", since the list shows active holds only. Older than the slice, and the brief keeps picked goods held | A follow-up for `vs-sales`: the list says what is picked, or its empty text does | confirmed: the figures by data, the list's words by reading |
| 3 | low | `packages/contracts/src/inventory/reservations.ts:150` | The comment on `dispatched` says "none until dispatches exist, D2". Dispatches exist, and the slice changes what the figure means | One line: what left and has not come back, on the road or delivered | confirmed, by reading |

**For the prep:** `feat/vs-prices` holds 0461 and 0462, and `fix/fu-missing-papers` has moved to 0455, whose snapshot number (0455) is this slice's too. Whichever merges later moves. A trial merge with `main` has no conflict; one with `feat/vs-prices` conflicts in `_journal.json`, `data-dictionary.md` and `erd.md` only. No other branch on GitHub redefines either function.

**`app.stock_move()`**
- Text against `main`'s latest (`0391_r2_returns_surplus_rls.sql`): one declaration, the statement that makes the ids after the last lock, and the line that takes one. Nothing else differs.
- Read in the database, for both functions: owner `postgres`, security definer, empty `search_path`. `app.stock_move()` is executable by `app_user` alone, `app.line_availability()` by `app_user` and `app_reader`.
- 400 random batches (gains, losses, transfers, serials, reversals, an archived bin) through both texts side by side, in one transaction each: 200 accepted by both with the same movements in the same order, balances, serials and costs; 200 refused by both with the same code, message and detail. The new ids rise in the order given in all 200.
- 300 rounds of three sessions at once over the same four bins, two of them in opposite order: 900 accepted, no deadlock, every balance equal to the sum of its movements, no two batches' ids interleaved.
- A batch that waited for another's locks took later ids, 20 of 20. Two sessions moving one serial: one wins and the other is refused `stock_serial_not_in_bin`, 60 of 60.
- `app.goods_receipt_unpost()` reads ids as time: by reading, ids made at the start of the second pass still come after everything that held the locks before.

**`app.line_availability()`, at every stage**
- 25 orders of five lines (a plain item on two lines, one with decimals, one tracked by serial, a kit), each taken through up to 40 random steps: a dispatch made, picked, readied, sent, delivered or cancelled, leftovers reused, goods returned and put back, stock arriving, backorders filled, holds released. 4,065 lines read, with the old text beside the new.
- Against figures counted from the tables: held (active holds and what is picked and has not left), waiting and dispatched were right every time, and came to what was ordered every time, kits too. The old text did not add up on 459 lines. Status and waiting never differ between the two texts.
- A kit line's held is worked out from the other two, so it was checked by the sum, and its dispatched from its parts. A kit that waits for one part reads "0 held" while its other parts are held (129 lines), the same in both texts.

**The other figures that lean on "held"**

| Figure | How checked |
|---|---|
| The order page, with and without prices, as the Inventory Manager, Accounts and the Executive | by data and in the browser, one figure for all three |
| The holds list of an order | by data at each stage: equal to the active holds |
| `stock_balances.qty_reserved`, which the stock list, the stock card, stock on hand and the reorder level read | by data after the runs: 323 balances, all equal to their active holds. The queries themselves are unchanged and only read |
| Backorders: an item's list, the report, "Some of the goods are not in stock yet" | the order line's figure against its needs by data, 679 lines, none different; the queries only read |
| The quote builder and the assistants' quote and sizing facts | only read: they go through `app.preview_availability()`, which the slice does not touch. No assistant reads `app.line_availability()` |
| `app.stock_alert_counts()` and the lapse reminders | only read: active holds and needs, unchanged |

**A find that the ledger had somewhere else**
- The bin named is the one the post uses: one function serves both. Live, posted, moved on since, cancelled, written off and refused cases have tests.
- In the browser on a posted count, light, dark and phone: the Inventory Manager sees the bin and no word on the total; the Executive sees both, on the review and the sheet. The counter (the Store Manager), Accounts, the GM and the tele-caller get "We couldn't find this screen" for the review and the sheet. On the counting screen neither the page nor its source names the old bin (the source holds the catalogue's sentence with its blanks, no bin).
- Layout is sound. On a phone the sheet is cut at the right, as the report says and as it was before.

**The tests fail without the change**
- `main`'s text of both functions put back in the database: 7 failed, 47 passed of 54, the seven the report names for the functions.
- The posted and cancelled branches of `oldBins()` taken out: 2 failed, 15 passed of 17.
- All put back (the functions checked by checksum), then 14 files, 186 passed.

**Also run**

| What | Result |
|---|---|
| Journeys, three projects, `--ignore-snapshots`: `stock-counts`, `inventory`, `inventory-home`, `orders`, `orders-without-prices`, `reservations`, `dispatch`, `returns`, `quotes` | 208 passed, none failed or retried, 8.0 minutes |
| `db` suites `grants`, `reservations`, `stock-counts` | 454 passed |
| Unit tests of the sheet, the review screen and the plan | 38 and 11 passed |
| `pnpm build`, `copy-lint` | pass |
| Document links | 1 bad link, in `fu-label-files.md`, not of this slice |

**What had run on the database:** migrated and seeded fresh; then the probes above, before any suite; then the suites; then the journeys' seed and the journeys. The probes' items, orders and movements are still in it. The probe files were never committed.

**Not run:** the whole `pnpm test:security`, the whole journey set, `dispatch-gates`, `labels` and `warranty` journeys, lint, typecheck, `js-budget`, the plans and the volume measurement (the report's figures stand unchecked), and any comparison of pictures with their baselines. In the browser, a live count was seen through the journeys only.
