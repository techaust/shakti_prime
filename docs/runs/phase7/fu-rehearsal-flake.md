# The stock audit rehearsal's test fails now and then

| | |
|---|---|
| Branch | `fix/fu-rehearsal-flake` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): it may be the stock count itself |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 13, Opus 5.6 at high, 23-12-2026 |
| State | built, for review |
| Next step | the review lane |

## Brief
`apps/web/tests/stock-audit-rehearsal.test.ts:69` failed in CI on pull request 464 (run 51358801035, job "Security suite, web", 23-12-2026): `RH-XLFLD-B: expected [ '+1.000', '+2.000', '-1.000', '-1.000' ] to deeply equal [ '+2.000', '-1.000', '-1.000' ]`. The serial that was found should net to nothing; its other half is not there. fu-settings-safety's builder saw the same file fail once and did not explain it. Pull request 464 changes the opening stock's import and its undo, vendors' undo, messaging and leave; it may or may not be the cause.

1. **Find the cause, by running and not by reading alone.** The test alone, 60 times on `main` and 60 times on `origin/fix/fu-hr-leave`, and the web suite's order around it; the random hub code (`XLFLD` among them) put in by hand; what the four counts and the ledger hold when it fails.
2. **If it is the product** (a count that posts one half of a found serial, a race between two counts, an order that is not fixed): that is a stock error. Mend it at the root with its own test seen to fail, and say what a store would have seen.
3. **If it is the test or the rehearsal script:** mend that, with no assertion dropped.
4. Say plainly whether pull request 464 may merge as it is.

**Report the cause as soon as it is known** (`report: fu-rehearsal-flake early check`), then go on.

**Files owned:** the rehearsal's script, loader and tests; the count's commands and definers only if point 2 holds.

**Do not touch:** the imports, `fix/fu-hr-leave` itself, fu-stock-truth's screens.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-rehearsal-flake <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-rehearsal-flake blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 23-12-2026, seat 13: early check (the cause)

**Pull request 464 may merge as it is.** The fault is on `main` too, pull request 464 does not touch it, and no stock is posted wrong. Until this slice merges the test can fail on any pull request, at about one web suite in 80 at this VM’s speed and more often on a faster machine; a rerun of the failed job is then safe when the message is this one (`'+1.000'` too many).

**The cause.** It is the product, in what the posted count's review reads, not in what the count posts.
- A count that finds a serial in another bin posts two movements in one transaction: out of the old bin, into the bin it was found in. Both carry the same `moved_at`, the transaction's time.
- `app.stock_count_review()` (0303) works out where a serial was when its line was counted from its first movement since, `order by m.moved_at, m.id`. `app.uuid_v7()` has a millisecond and then random bits, so two ids of one millisecond stand in no order.
- When both movements are written in one millisecond and the id of the one in is the lower, the review takes the movement in as the first. It comes from no bin, so the old bin's line reads "the ledger held 0, counted 0, no difference" in place of "held 1, counted 0, one less". The find's `+1.000` is left with nothing against it: the four differences CI printed.

**Shown by data** (two fresh databases, `main` on 54331 and `946cf4d93` on 54334; the test's own rehearsal, its assertion, the ledger's rows, and the removal, looped in one process):

| Run | `main` | `fix/fu-hr-leave` |
|---|---|---|
| 80 rehearsals (320 counts) as the code is | 1 count failed (the 60 first: 0) | 1 count failed (the 60 first: 1) |
| Finds whose two ids share a millisecond, over the 336 counts posted as the code is | 4 | 4 |
| Of those, the movement in has the lower id | 1, `RH-KZEFR-B` | 1, `RH-UXOCH-A` |
| Ids set by hand: one millisecond, the movement in lower (5 rehearsals) | 20 of 20 counts fail, each with CI's four differences | the same |
| Ids set by hand: one millisecond, the movement out lower (5 rehearsals) | 0 of 20 fail | 0 of 20 |

- In every one of the 40 counts made to fail: both movements posted, out first; the serial in stock in the bin it was found in; the balances 2 and 1, as counted; the ledger equal to the count and the ledger check with no row. In CI's failed run the test of exactly that passed too.
- The hub code plays no part: `RH-XLFLD` put in by hand passed on both.

**Could a store see one half of a found serial posted? No.** The posting plan makes both movements in one batch, and the ledger refuses the half in alone while the serial is in stock (tried: `stock_serial_exists`). What a store could see, once in some hundred finds: the posted count's review and its sheet for the record showing the old bin's line as moved during the count with no difference, so the sheet's total difference, and its net value, one unit too high. Nothing stored is wrong. The same reading in another hub's live count (the serial posted away by the first hub's count) can name the wrong line as moved, or name none; tried, and the ledger stays right, because a line whose serial moved is refused until it is counted again.

**fu-settings-safety's failure of this file is another fault.** Its log (read) shows two 20-second time-outs, in "refuses a second rehearsal" and "removes what it left", with `rehearsal.hubs` alone taking 24 to 27 seconds on a database an earlier run had filled; the differences' test passed there.

**The mend, in this lane:** the review works out a serial's place as it already does a quantity's: where it is now, less its movements into the bin since, plus those out. No order is asked for.

### 23-12-2026, seat 13: the mend (lane 688)

**What was built**
- `packages/db/migrations/0437_fu_rehearsal_flake_count_review.sql`: `app.stock_count_review()` from its latest text on `main` (0303; neither `main` nor `fix/fu-money-confirm`, to 0436, redefines it), with one reading changed. What the ledger held of a serial in the bin when its line was counted is where the serial is now, less its movements into the bin since, plus those out of it. The answer is kept between none and one, for a movement whose transaction began before the count and was written after a later one. Signature, grants and every other column are as they were. No row is changed and none needs to be: the review reads the ledger each time, so counts posted earlier read right as well.
- Tests: two in `packages/db/tests/security/stock-counts.test.ts` with the ids set by hand in both orders, on both pools: the review of the count that posted the find, and the other hub's live count that had missed the serial. Both fail on 0303's function, on the lower-in-id serials only (`expected 1, received 0`), and pass on the new one. The posted count's review is now compared with the review before the post in `packages/domain/tests/commands/stock-counts.test.ts` (one assertion more).
- The rehearsal's script, loader and test are unchanged: the test was right.
- Documents: `docs/05-database.md` (the count's reads), `docs/03-roadmap-appendix/phase3.md` §7.3, `docs/data/` made again.

**The number 0437 and the gap.** The file and its snapshot carry 0437; the journal entry has `idx` 429, because `packages/db/src/journal.test.ts` fails on a gap in `idx`, and a time after 0436's. The migrator goes by the journal's order and time, so it applies 0437 after 0428 with no complaint. `db:generate` says "No schema changes"; a new migration made here would be called 0430, from the journal's last `idx`. The prep renumbers the migration, and `docs/05-database.md` names it once.

**Looked for: any other reading that takes the order of two movements of one transaction from their ids.** Searched: every `app` function in the database that names a stock table (140 of 637, by their text as migrated), the two views, and every query in `packages/*/src`, `apps/*/src` and the scripts that reads `stock_movements` or `stock_movement_costs`, on `main` and on `fix/fu-money-confirm`; for `order by` with an id, `moved_at`, `distinct on`, window functions, `min` and `max` of an id, and comparisons of ids.

| Where | What it reads | Verdict |
|---|---|---|
| `0303:520`, `app.stock_count_review()` | a serial's first movement since its count, by time and id | **mended here** |
| the same function, `serial_moved_since`; `0303:161`, `app.stock_count_moved()` | whether any moved, and sums | sound: no order |
| `queries/inventory/stock.ts:240` (the stock card), `:303` (a serial's history); `queries/inventory/reports.ts:361` (the movements report); `queries/inventory/counts.ts:428` (movements during a count) | newest first, by time and id | **reported:** the pages neither lose nor repeat a row, but the two movements of one find, or of a returned unit sent to surplus (`0391`, `app.stock_return_dispose()`), can be listed in the wrong order. No figure is worked out from it |
| `0273:710`, `app.goods_receipt_unpost()`; `imports/opening-stock.ts:74`, `reverseOpeningStock()` | the order the movements are reversed in, by id | **reported, small:** quantities and values are right in any order. When the reversal takes an item's stock to nothing and its lines had different costs, the average left on the item is the last line's, whichever that is |
| `0273:722` and `:731`, the same function | an id above the receipt's movement, or one of the same millisecond, counts as since | sound: the tie is on the refusing side, as its comment says |
| `0391:1802`, `app.stock_return_receive()` | the last movement by which a dispatch sent a serial out | sound: a dispatch sends a serial out once |
| `0391:1875`, `:2062`, `:2392` | the order leftover lots are written in | sound: each lot names its own movement |
| `0391:786`, `app.surplus_pool_mirror()`; `queries/inventory/returns.ts:406`, `:439`, `:443` | the oldest leftover lots first | sound: lots of one moment are equal in age, and all are at zero value |
| `0261:1043`, `app.fill_backorders()` | what came in after a moment | sound: a sum |
| `0363:159`, `:271` (a warranty replacement's cost) | the latest `moved_at` | sound: only the time is read |
| `0231:692`, `app.stock_balance_check()`; `queries/inventory/stock.ts:353` (the valuation); `reports.ts:139`, `:152`, `:321` | sums, a latest time, a period | sound: no order |
| `commands/inventory/dispatch.ts:165`, `returns-shared.ts:206`, `procurement/receipt-moves.ts:21` | audit rows, by id | sound: each row names its own movement |
| `stock/events.ts:30`; `counts-plan.ts` | the order given | sound: not by id |
| `queries/finance/job-costs.ts:412` | a movement by its id | sound |

**Recommended follow-up, not built** (it is the ledger's own write path, outside this slice's files): let `app.stock_move()` hand a batch's ids out in rising order (make as many as there are lines, sort them, give them in turn). That puts the reported lists right for every batch posted afterwards, in one place.

**`EXPLAIN (ANALYZE)`**, the review's statement for 20,000 serials found in another bin (40,000 lines, 200,000 movements of these serials, both movements of each find of one moment):

| | Time | Wrong old-bin lines |
|---|---|---|
| as 0303 has it | 394 ms | 9,821 of 20,000 |
| mended | 452 ms | 0 |

Both read `stock_movements_serial_idx` (`serial_id`, `moved_at`), about two rows a line. The existing spike (`count-explain.ts`, 20,000 lines of untracked items) answers the review in 502 ms.

**On demand again, after the mend:** 5 rehearsals with the ids set by hand and the movement in lower: 0 of 20 counts fail (20 of 20 before). The two-hub case names the right line as moved.

### 23-12-2026, seat 13: done

**Pull request 464 may merge as it is**, as the early check says. The mend above is complete; this slice's code is `620d284e4`, and only this report comes after it.

**Checks**

| Check | On | Result |
|---|---|---|
| The whole security suite, an empty database (54335), `turbo run test:security --concurrency=1 --continue` | `620d284e4` | exit 0: db 3,596 passed (111 files); domain 2,810 passed (181 files); web 799 passed, 3 skipped (71 files) |
| `pnpm lint`, whole repository | `620d284e4` | exit 0 |
| `pnpm format:check`, whole repository | `620d284e4` | exit 0 |
| `pnpm typecheck`, whole repository | `570e4e124`; `@shakti/db` again on the change after it | 12 of 12 tasks |
| Unit tests of db, domain and contracts | `570e4e124`; after it only a security test changed | 4,881 passed (214 files) |

- **The three skipped web tests** are those that need the real reading of a scanned paper (`phase4-identity.test.ts`, `customer-documents.test.ts`), which this VM does not have. They have nothing to do with this slice, and CI ran them on pull request 464 (no skip in its log).
- **An earlier whole run failed, on `90fbc47ab`:** db 3,595 passed and 1 failed, and it stopped before domain and web. It was this slice's own new test: its movements had no cost row beside them, and `stock-ledger.test.ts` ("a movement and its cost stay as written") picks any movement and expects one. The fixture now writes the costs, as the ledger does; no assertion changed.
- **Not run:** `pnpm build`, `js-budget`, journeys and copy-lint, since nothing in `apps/web`, no screen and no copy changed; `machines:docs`, since no state machine changed.
- `python3 tools/integration/check-doc-links.py` names one thing, this run file as linked from nowhere, as it was at the brief.

**Assumptions**
- The serial's answer is kept between none and one, rather than left to show an impossible number when a movement waited behind a later one.
- The lists that can show the two movements in the wrong order are reported and not changed, as lane 688 asks for files outside the brief.

**Skills loaded:** none; the brief names none. The migration redefines one function and adds no table or command.

**Uncertain:** nothing in the mend. The rate at which the test failed was measured on this VM only (1 count in 320 on each branch).

## Review
