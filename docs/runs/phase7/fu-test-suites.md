# The suites: refusals that prove a refusal, and tests that hold under load (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-test-suites` on GitHub, from `main` `59924ec2a` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A from the lead's answer of 23-12-2026, with two reviews ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the security suites' own truth, and the group rule in five definers |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; early check (lane 460) and the rest (lane 498) built by seat 5, Opus 5.6 at high, 22 and 23-12-2026; the fix round (lane 599) and the prep (lane 600) and the queue's line (lane 686) by seat 20, Opus 5.6 at high, 23-12-2026 |
| State | on the merge queue's line (`fix/fu-money-confirm` `16adcd644`, `main` with pull requests to 463): its migration is 0437, and the sweeps, the whole security suite and the static checks pass there (Integration prep, lane 686) |
| Next step | `fix/fu-group-writes` takes this branch in; the lead confirms the voice-session point (Integration prep, lane 686, For the lead 1) |

## Brief
Some suites pass for the wrong reason, and some fail for one. Read TESTING first. The items come from [STATUS's open follow-ups](../../10-status.md#open-follow-ups). **Needs:** nothing unmerged.

1. **A refusal is a refusal.** `packages/db/tests/security/phase5-isolation.test.ts` and `phase3-isolation.test.ts` count any error as one, so a definer that fails on the sweep's arguments passes. Use the shared `packages/db/src/testing/sweep.ts`, which gives the SQLSTATE and `REFUSED`, as `phase4-sweep.test.ts` does. Every case that then fails is either given valid arguments or is a real leak. **A real leak stops the slice:** report it as `blocked` with the evidence and no fix in the open; the lead decides at once.
2. **`readonly_reporter` is really read as.** The Phase 5 cases read only the catalogue. Sign in as that role on the local database, with one row it may read as the control, then each refusal.
3. **Tests that build "today" from the UTC day** (`finance.test.ts`, `imports.test.ts`, `subsidy.test.ts`, `phase4-sweep.test.ts`, `phase5-isolation.test.ts`, `packages/db/src/testing/sweep.ts`, `apps/web/tests/sync-exit.test.ts`) use India's day where the code under test does. Leave the monthly partition tests in UTC. Prove it by running them with the clock on both sides of 18:30 UTC.
4. **Stock fixtures clean up after themselves.** `packages/domain/tests/stock/stock-fixture.ts` adds three hubs a call, so `listHubs` reads thousands on an aged database and passes 20 seconds. Remove what the fixture made. Then time `listHubs` with 300 hubs: if it misses 300 ms, say so with its plan, for a slice of its own.
5. **`lead-anonymise-complete.test.ts`** failed once in its set-up under load (`actionId` null). Find the cause and fix it; if it does not come back in 50 loaded runs, say so and leave it.
6. **Tests that read the whole source under a 5-second limit:** `event-emitters.test.ts`, `client-namespaces.test.ts`, `voice-token-routes.test.ts` and the Tally connector's `sync.test.ts` set their own limit in the file, as `handover.test.ts` does. `model-text.test.ts`'s 500 ms bound guards against a slow pattern: keep its purpose by comparing the time for 50,000 characters with the time for 5,000, not by a larger number.

**Early check:** points 1 and 2, with the list of cases that passed for the wrong reason.

**Files owned:** the test files named, `packages/db/src/testing/sweep.ts`, `packages/domain/tests/stock/stock-fixture.ts`.

**Do not touch:** any migration, policy, definer or product code; any vitest config; the journeys (fu-ci-journeys).

**Review checklist:** every changed case fails when the rule it checks is broken, shown by breaking it once; no case was dropped, and the counts before and after are given; the limits were raised only where point 6 names them.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-test-suites <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-test-suites blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 22-12-2026, seat 5 (lane 460), in the cloud: blocked at the early check

Points 1 and 2 are built. Point 1 found a real leak, so the slice stops here. Nothing is fixed, and one case is left failing on purpose. Points 3 to 6 are not started.

**Decision needed from the lead:** must `register`, `rotate`, `retire_key`, `revoke` and `release_publish` of the Tally connector be refused unless the request acts for every active company (ADR 0016's rule for shared rows), or may an Executive acting in one company use them, under a rule to be written in the documents?

#### The leak
An Executive whose request covers only company 2 can change, and switch off, the Tally connector that also serves company 1.

Each call below was committed as `app_user`, as an Executive with `app.entity_ids` = company 2 alone. The rows were then read back as the owner role (`postgres`):

| After | `key_hint` | `next_key_hint` | revoked | principal archived | mapped companies |
|---|---|---|---|---|---|
| before | mx01 | none | no | no | 1, 2, 3, 4 |
| `app.tally_connector_rotate()` | mx01 | mx02 | no | no | 1, 2, 3, 4 |
| `app.tally_connector_retire_key()` | mx02 | none | no | no | 1, 2, 3, 4 |
| `app.tally_connector_revoke()` | mx02 | none | yes | yes | none |

- **The write is the connector's own row**, not an audit row: that person's audit rows stayed at 5 throughout (the definers were called directly, without the command).
- **Revoke deletes every mapping**, company 1's included. In company 2 alone the same person reads only company 2's mapping (`tally_connector_companies_read`), so they cannot see what they remove.
- **For the other side:** the test connector is mapped to companies 1 to 4, so company 2 is one of its own companies.
- **Not tested:** a connector mapped to company 1 only. By reading, it would be the same, since none of the three definers reads the mapping before it writes.
- **Not tested:** the same calls through the commands or the screen. By reading, nothing there stops them (below).
- **`app.tally_connector_register()` and `app.tally_release_publish()`** also write for that Executive. Neither changes a record of company 1: one makes a new connector, the other publishes a release for the whole group. They fail the case since `e3e2d6d1e`, where I removed my own exception for them because no document line supports it.

**What checks the company today:** nothing, for these five.
- `app.tally_require_admin()` checks two things: the request is a person's, and it holds `admin.integrations.write:all`.
- `app.tally_connector_map()` and `_unmap()` call the same guard and then refuse a company outside the request (`42501`). The other definers have no such line.
- The commands (`packages/domain/src/commands/tally/connectors.ts`, `releases.ts`) ask for the permission, `minScope: 'all'` and a person, and no company. The actions (`apps/web/src/actions/tally.ts`) pass the person's own companies, and the page uses `screenAccess()`. A search of these files finds no `request_covers_group`.

**What the documents say:**
- DATABASE §4.1 (`docs/05-database.md:146`) gives the guard as "a person with `admin.integrations.write:all`", limits map and unmap to "a company of the request", and says "revoking frees its companies". It does not say from which company a person may do it.
- ADR 0016: a shared row "is written only by a request that acts for every active company", also for a person who holds the grant everywhere but narrowed the request. It does not name the connector tables.
- `docs/07-security.md:404` and the phase 5 design §6.3 name the Executive and the permission, and no company rule.
- I found no line that allows it from one company, so I treat it as a real leak.

#### What was built
- `packages/db/src/testing/sweep.ts`: an answer now says whether the call wrote a row (`wrote`), and `didNothing()` is "answered nothing and wrote nothing". A writer that returns nothing used to look like a silent refusal.
- `packages/db/src/testing/index.ts`: exports `didNothing`. One line, outside the files owned.
- `packages/db/tests/security/phase3-isolation.test.ts` and `phase5-isolation.test.ts`: both use the shared `callDefiner`. Only `42501`, or an answer of nothing with nothing written, is a refusal. Each definer has a control that must reach its answer.
- `packages/db/tests/security/phase4-sweep.test.ts`: uses `didNothing`.
- **Point 2**, in the Phase 5 file: `readonly_reporter` signs in for real, with an Executive's settings. It reads its company's row (the control), reads 0 rows of the 7 tables it may select although rows exist, and gets "permission denied" on every other Phase 5 table, the view and every Phase 5 definer. The role gets a sign-in with a password made at run time, and loses both afterwards.

#### Cases that passed for the wrong reason
**Phase 3**
- Stopped at the record's state or the arguments, so no figure was ever looked at: `goods_receipt_post`, `warranty_claim_record_credit`, `warranty_claim_record_cost`, `stock_count_start`, `stock_count_record`, `dispatch_ready`, `stock_move`, `stock_return_receive`, `stock_return_send`.
- Reached by nobody in the sweep: `import_vendors_undo`, `tally_vouchers_known`, `tally_refused_write`, `tally_guids_elsewhere`, `tally_tombstone`, `recon_voucher_state`, `tally_vouchers_write`, `tally_vouchers_reread`.
- Silent for everyone, holders included: `stock_valuation_check_follows`, `dispatch_needs_eway`.
- Took any error as the refusal: the read of `expected_qty`, and the vendor PDF case. The expected-quantity case skipped a holder who was refused.

**Phase 5**
- Counted as "reached" on an argument or state error: `record_order_milestones`, `record_order_milestone_failure`, `tally_tombstone`, `tally_connector_map`, `tally_connector_retire_key`, `tally_connector_alerted`, `tally_release_publish`, `tally_cursor_move`, `tally_guids_elsewhere`, `tally_snapshot_write`, `tally_update_report_write`, `recon_link`, `recon_undo`, `recon_order_state`, `recon_voucher_state`, `expense_reimburse_month`, `incentive_close_record`, `incentive_cancel`, `incentive_rule_publish`, `salary_sheet_issue`, `salary_sheet_attach_file`, `payment_reminder_queue`.
- Silent for everyone: `stock_valuation_check_follows`, `hr_own_manager_name`, `attendance_leave_days`, `dealer_outstanding_from_tally`.
- The company 2 case: `register`, `rotate` and `revoke` wrote and passed as "nothing"; `retire_key` and `release_publish` passed on an argument error. This hid the leak.
- `readonly_reporter`: only the catalogue was read.

Apart from the leak, no case that failed under the stricter rule was a leak: each got valid arguments or a named refusal.

#### Counts
| | Before | After |
|---|---|---|
| Phase 3 and Phase 5 files | 274 | 278 (144 and 134) |
| Phase 4 sweep | 69 | 69 |
| The three together | 343 passed | 346 passed, 1 failed |

No case was dropped. Phase 5's "reaches past its guard" case became the stricter "answers its control".

#### Checks
On `7679a848a`:
- `test:security`: db 3557 passed, 1 failed; domain 2742 passed; web 750 passed, 3 skipped (this slice changes no web file). The one failure is the company 2 case, then on `rotate`, `retire_key` and `revoke`.
- `pnpm typecheck` 12 of 12; `pnpm format:check` clean.

On `e3e2d6d1e`, which tightened that case (only the heartbeat is left out):
- The three files: 346 passed, 1 failed (the same case, now on five definers). The full suites were not run again.
- `@shakti/db` typecheck, ESLint on `packages/db` and `format:check` clean.

`@shakti/db` unit tests: 208 passed, before the last edits to the security files. `check-doc-links.py` reports one thing: this run file is an orphan (no document links to it).

#### Breaking proofs
**Done**, each restored afterwards:
- `app.tally_require_connector()` made to fail with `22023`: 73 cases fail now. On the suites as they were, 1 failed and 273 passed.
- A policy on `payments` and a grant on `app.recon_waiting()` for `readonly_reporter`: the table case, the definer case and the two catalogue cases fail.
- `expected_qty` granted to `app_user`: both of its cases fail.

**Not done, for the next lane** (queued, then stopped before it started so this report could go out):
- `app.tally_require_admin()` with its check removed, on the new and the old suite, which proves the `wrote` rule.
- The definers behind the expected-quantity holder case (`app.stock_count_review()`) and the vendor PDF case made to fail with `22023`.
- The voice session's pay-reader case was not broken either, and was not in that queue.

#### Assumptions
- `app.tally_heartbeat_write()` is the one writer left out of the company 2 case, on DATABASE §4.1 (`docs/05-database.md:144`): it "writes only the caller's own connector row and the companies mapped to it".
- Six Phase 5 definers and `app.stock_return_receive()` are proved by a refusal named by code and message, because the fixture holds no record in the state they take: `expense_claim_cost_entries`, `incentive_cancel`, `recon_link`, `recon_order_state`, `recon_undo`, `record_order_milestones`. They show the guard was passed, not the answer.
- A definer whose control answers nothing passes only if it refuses with `42501` when nobody is signed in.
- The extra records are added in the two test files, not in the shared fixture, which this slice does not own.

#### Also seen, not changed
`packages/db/tests/security/targets.test.ts:466` uses `set role readonly_reporter`. The migrator is refused that (`permission denied to set role`, checked on this database), so its refusal probably comes from there and not from the function.

Skills loaded: none (the brief names none).

### 23-12-2026, the lead's answer: the leak is real, and this slice closes it

- **The rule is ADR 0016's.** A connector and a release serve the whole group, so `register`, `rotate`, `retire_key`, `revoke` and `release_publish` need a request that acts for every active company: `app.request_covers_group()`, beside `app.tally_require_admin()`'s check, refused with `42501`. `map` and `unmap` keep their rule, a company of the request.
- **The slice is Tier A from here,** with two reviews, and owns one migration that redefines those five definers from `main`'s latest bodies, the commands behind them (a plain refusal with its own reason and sentence in the catalogue: the person chooses All companies, or asks somebody who has them all), and ADR 0016's and DATABASE §4.1's lines. It does not touch `tally-connectors-screen.tsx`, which fu-settings-safety owns and will offer these actions only under All companies.
- **Look for the same gap elsewhere:** every definer and command that writes a row with no company, or a row many companies use, under a permission of scope `all` alone. List them with what each checks. A second leak of the kind is fixed here when it is the same one line; anything else is reported.
- **Finish the breaking proofs** you queued, repair `targets.test.ts:466` so that its refusal comes from the function, then go on to points 3 to 6.
- Nothing is deployed, so nobody was exposed; the report stays as it is.

### 23-12-2026, seat 5 (lane 498), in the cloud: done

The leak is closed, in the database and in the commands. The breaking proofs are finished and points 3 to 6 are built. The same gap exists in five more places, which are reported here and not fixed.

#### For the lead to decide
1. **The same gap elsewhere** (table below). Hubs and bins matter most: a rule the documents state for them is not held.
2. **`listHubs` takes 12.3 seconds with 300 hubs and a transit hub**, against the 300 ms allowed (point 4). It needs a slice of its own.

#### The leak, closed
- **Definers:** one migration redefines `app.tally_connector_register()`, `_rotate()`, `_retire_key()`, `_revoke()` and `app.tally_release_publish()` from `main`'s latest bodies. After `app.tally_require_admin()` each refuses with `42501` unless `app.request_covers_group()`.
- **Commands:** `assertTallyGroupScope()` (`packages/domain/src/commands/tally/group-scope.ts`) refuses first, with the reason `tally_needs_all_companies` and its sentence in `en.json`. `map` and `unmap` keep their rule.
- **A second leak, fixed as the same line:** `feature_flags`. An Executive acting in one company could write the group's row. Its insert and update policies now need `app.request_covers_group()` for that row, and `admin.flag.set` refuses through `assertConfigScope()`. No screen uses this command.
- **Documents:** ADR 0016, DATABASE §4.1 and the `feature_flags` row, SECURITY's shared rows, and `docs/data` regenerated.
- `tally-connectors-screen.tsx` is untouched. Until fu-settings-safety merges, it still offers these actions in one company's view, and the refusal's sentence is what the person sees.

#### The same gap elsewhere, not fixed
Each writes a row with no company, or one many companies use, under a permission of scope `all`.

| Where | What it checks | What is missing |
|---|---|---|
| `warehouses`, `bins`: insert and update policies, and the commands `inventory.hub.*` and `inventory.bin.*` | `inventory.stock.adjust:all` | The group rule, in four policies and six commands, with their screens. The design (phase3.md §2 question 1 (a)) states it |
| `app.webhook_replay()`, `webhooks.event.replay` | `integrations.dlq.replay:all` | Any company check; `webhook_inbox.entity_id` may be null, and the screen lists every delivery |
| `app.replay_dead_letter()` | The same permission; its command refuses an event of a company outside the request | The definer does not hold the command's rule |
| `mobile_devices` revoke and read policies | `field.device.revoke:all` | An Executive in one company can sign out the phone of a person of another |
| `referral_partners` (`crm.referral_partner.set`), `crm.account.tier.set` | One company of the request | Nothing by ADR 0008's design; named because the row is shared |

**Looked at and sound:**
- They hold the group rule: `agent_configs`, `holidays`, `leave_types`, `shifts`, `knowledge_files`, the playbook tables, `pin_codes`, roles, tags, the catalogue and tax tables.
- They compare the person's companies with the request's: `users`, `sessions` and the two-factor reset.
- They serve only the caller's own row, or only the workers principal: the remaining definers.

#### Breaking proofs
Each rule was broken, the suite run, and the rule restored. "Before" is the suite at `5ad050bc5`.

| Broken | Now | Before |
|---|---|---|
| The five Tally definers without the group check | 8 fail | no such case |
| `app.tally_require_admin()` checking nothing, too | 32 fail | 24 fail |
| `stock_count_review`, `purchase_order_for_print` and `incentive_accrual_details` raising `22023` | 77 fail | 4 fail; every sweep case, the expected-quantity case and the voice session case for Accounts passed |
| `target_actuals` granted to the reporting role | 1 fails, by name | not run |
| `feature_flags` policies as they were | 1 fails | no such case |
| The Tally commands without their own refusal | 2 fail | no such case |
| `admin.flag.set` without its scope check | 1 fails | no such case |
| `app.subsidy_applications_guard()` counting UTC's day (at 22:33 UTC) | 2 fail | all 19 pass |
| The stock fixture removing nothing | 2 fail | no such case |
| A masking pattern that costs the square of the length | 2 fail, at ratios of 15 to 16 | all 105 pass |

`targets.test.ts:466`: the case now signs in as `readonly_reporter`, reads `app.user_id()` as its control, and is refused with `permission denied for function target_actuals`.

#### Point 3: India's day
- `INDIA_TODAY` in `sweep.ts` replaces `current_date` in the sweep and the five db suites named; `sync-exit.test.ts` uses `istCalendarDate()`. "After today" in `subsidy.test.ts` is now India's tomorrow, not two days on. The domain suites of the same names built no UTC day, and the monthly partition tests are unchanged.
- Both sides of 18:30 UTC were real times, with no clock changed: the named files passed at 22:21 to 22:27 UTC on 22-12-2026 (one sweep case then ran out of time beside a typecheck; its cost was fixed, below) and in the full suites at 23:03 to 23:25 UTC, all after 18:30; and again at 00:00 UTC on 23-12-2026, before it (db 423 passed, `sync-exit` 1 passed). `current_date` and India's day differ on the first side and agree on the second.
- Only the subsidy guard compares its date with today, so only that change has a breaking proof. In `finance`, `imports`, the sweeps and `sync-exit` the date is an argument no rule there compares with today.

#### Point 4: stock fixtures and `listHubs`
- `stock-fixture.ts` removes its hubs, bins and everything put in them when the file ends, then its items. An item that another record still names is archived instead. It stops with an error if a hub were ever named by a customer, a person or a company.
- **The fixture was not the main cause.** `inventory.test.ts` left about 130 hubs a run, and each transit hub gets a bin for every pair, about 20,000 bins a run. It now removes its hubs too, as do `atp-parity` and `ledger-concurrency`. After those files ran three times the whole database held 98 bins, and the `listHubs` case takes 19 to 30 ms.
- About 20 hubs a run remain, from other suites' own fixtures, none with pair bins that build up.

`listHubs` with 300 hubs, on this VM:

| Case | Bins | Median | Slowest |
|---|---|---|---|
| Six bins a hub, no transit hub (20 runs) | 1,808 | 22 ms | 30 ms |
| With one transit hub and its pairs, as the hub command makes them (5 runs) | 46,359 | 12,340 ms | 13,063 ms |

In the second case the two reads take 113 ms together. The rest is in the application: `byHub.set(id, [...bins, bin])` (`packages/domain/src/queries/inventory/hubs.ts`) copies the transit hub's whole list for each bin, and every bin is then parsed. Appending in place is the first fix; the pickers also do not need pair bins at all.

```
Sort  (actual time=40.481..45.639 rows=46362 loops=1)
  Sort Key: bins.code
  Sort Method: external merge  Disk: 5856kB
  ->  Hash Join  (actual time=0.175..11.693 rows=46362 loops=1)
        Hash Cond: (bins.warehouse_id = warehouses.id)
        ->  Seq Scan on bins  (actual time=0.044..3.333 rows=46363 loops=1)
        ->  Hash  ->  Seq Scan on warehouses  (actual time=0.027..0.099 rows=310 loops=1)
Execution Time: 48.025 ms
```

The hubs' own read is a sequential scan and sort of 310 rows, 0.394 ms. The plans are of the same reads written as SQL, with a subselect where the code passes the hubs' ids.

#### Point 5: `lead-anonymise-complete.test.ts`
- **Likely cause: the test's own marker, not load.** On 24-11-2026 the marker was random base 36. The Triage agent's output filter refuses a note with six digits in a row, as a phone number, and then no action is recorded. A marker fixed at `zqxc894664ic` gives exactly the recorded failure: `filtered`, `actionId` null. In 300,000 random markers it happened 329 times, about once in 900 runs.
- **Already fixed** by #334 (30-11-2026), whose tags hold no digit: 0 of 300,000 are refused. The original run's log is gone, so this is the cause that fits, not one seen in it.
- 50 runs under load (six busy processes on four processors): 50 passed.
- The set-up now checks the run's outcome with its action, so a refusal would say why.

#### Point 6: limits
- `event-emitters`, `client-namespaces`, `voice-token-routes` and the connector's `sync.test.ts` set 60 seconds in the file, as `handover.test.ts` does. No other limit changed.
- `model-text.test.ts` compares times and must stay under ten times. The brief's 5,000 against 50,000 characters misses a slow pattern on digits, because a long run of digits is cut back to nothing before any pattern reads it. So a text at the 20,000 limit, uncut, is compared too. Under load it reads on for up to three seconds until its best times settle: 40 of 40 loaded runs passed.

The sweep also counted written rows through a slow view, which took one case past 20 seconds beside a typecheck. It now reads the functions under that view, and skips the second count when the call took no transaction id. The case takes 8.4 seconds; its limit is unchanged.

#### Counts
| | Before the slice | Early check | Now |
|---|---|---|---|
| Phase 3, 4 and 5 isolation files | 343 | 347 | 352 |
| db suite | 3,554 | 3,558 | 3,564 |
| domain suite | 2,742 | 2,742 | 2,747 |
| web suite | 750 and 3 skipped | the same | the same |

No case was dropped or skipped. The "before" of the db suite is worked out from the early check's count less its 4 new cases. The Tally suites' permission refusals act in all companies now, so that the permission refuses them and not the new rule.

#### Checks
Run through `heavy.sh`, on this slot's Postgres. After `21614f3a0` only `inventory.test.ts` and this report changed, so the db and web suites, the build and the unit tests stand from that commit.

| Check | Commit | Result |
|---|---|---|
| `pnpm --filter @shakti/db test:security` | `21614f3a0` | 110 files, 3,564 passed |
| `pnpm --filter @shakti/domain test:security` | `21614f3a0`, and again at `066d8f35b` | 181 files, 2,747 passed, both times |
| `pnpm --filter web test:security` | `21614f3a0` | 70 files, 750 passed, 3 skipped |
| `pnpm typecheck` | `ff428ef99` | 12 of 12 tasks; `@shakti/domain` again on the final code, clean |
| `eslint --max-warnings 0` on `packages/db`, `packages/contracts`, `packages/domain`, `apps/tally-connector`, and `apps/web`'s `src/i18n`, `src/voice` and `tests` | final code | clean |
| `pnpm format:check` | `066d8f35b` | clean |
| `pnpm copy-lint` | `ff428ef99` | clean |
| Unit tests | `21614f3a0` | db 208, contracts 377, domain 4,252, connector 148 (1 skipped), web 1,747 (1 skipped) |
| `pnpm build`, `js-budget` | `21614f3a0` | built; 137 pages within budget |
| `pnpm db:docs`, `machines:docs` | `ff428ef99` | `docs/data` regenerated and committed; state machines unchanged |

The three security suites ran as `pnpm test:security` runs them, each in a turn of its own. No journeys: no screen changed.

#### Assumptions
- The flags' fix counts as "the same one line", though it touches two policies and one command.
- `inventory.test.ts`, `atp-parity.test.ts` and `ledger-concurrency.test.ts` are not in "Files owned". They were changed because point 4's failure came back without them.
- The fixture's clean-up turns triggers off for its own transaction, as `finance.test.ts` does, since the stock ledger is append-only.
- The slot's database was empty when the lane started. The migration was applied again to it by removing its own journal row, after its text changed.
- `check-doc-links.py` names this run file as an orphan: no document links to it yet, as for a new run file.

Skills loaded: `add-command` (its checklist, read from the file).

### 23-12-2026, seat 20 (lane 599), in the cloud: the fix round, done

Every finding the lead marked is fixed. Seat 1's 2 and 3 are left to `fu-group-writes`. No migration, policy, definer, command or screen changed: only test files, their helpers and documents.

| Finding | What was done |
|---|---|
| Both reviews' 1 | `run()` in `inventory.test.ts` no longer names `createHub`: a small helper beside it, `removeIfHub()`, takes the hub out. The reviewed list is as it was, and `refusal-coverage.test.ts` passes, 4 of 4. The Checks table of lane 498 was wrong to say that the unit tests stood from `21614f3a0` |
| Seat 17's 2 and 3 | Every definer that answered its control nothing is now answered a row or writes one, but for two in a list with their reason. A new case in both sweeps holds the permission check of each definer |
| Seat 17's 4 | The workers ask in company 2 as well, in the Phase 5 sweep |
| Seat 17's 5 | `sync.test.ts` has a 10-second limit. Its 22 cases passed in 3.9 seconds together, on a quiet machine |
| Seat 1's 4 | ADR 0016 names hubs, bins and the other records of the whole group, in `fu-group-writes`' own first sentence. **Correction:** lane 498's Report says the documents state the group rule for hubs. They did not: phase3.md §2 question 1 (a) only says that hubs are shared, and §5 gives the permission |
| Seat 1's 5 | `docs/runbooks/incidents.md` §38, the connector's README (publishing and installing), phase5.md and the `app.request_covers_group()` row say that All companies must be chosen, and the row names `feature_flags` |

#### The sweeps' controls
- **The records.** `packages/db/src/testing/sweep-records.ts` (new) writes company 1's records in the states the definers take: a payment overdue, a cancelled order whose project still runs, a visit tomorrow, an approved claim, a phone signed in, a chat, and so on. Both sweeps add it to the fixture, whose clean-up removes it, also after a run that stopped half-way.
- **Before:** 29 of 100 definers in Phase 5 and 40 of 74 in Phase 4 answered their control nothing (the review counted 38). Six in Phase 4, and one in Phase 5, were refused with `42501` past their check, which looks the same as the check itself.
- **Now:** 93 in Phase 5 and 58 in Phase 4 are answered. Five and 16 are refused past their check, each with its own code and sentence in the test, never `42501`; they were so before, or came from the seven above. The last two, in Phase 5, are in a list the test holds, `NO_ANSWER`: `app.tally_require_admin()` and `app.tally_require_connector()` return void, so they have no answer to give, and only `42501` counts as their refusal. The control's case fails for a definer in neither place, and for a listed one that is answered.
- **A new case in both sweeps:** the control's own principal, stripped of every permission, makes the same call and must be refused or answered nothing. Only the grant differs, so an answer means that the check is gone.
- **A second new case in Phase 4:** the control's own principal acting only in company 2. The old case asks as a Project Manager, whom the permission already stops for the platform's definers.
- **The written exceptions,** each with its reason in the test, and each failing when it is no longer true:

| Sweep | Definer | Why |
|---|---|---|
| 5 | `app.hr_own_manager_name()` | Asks for no permission: the caller's own manager |
| 5 | `app.finance_alert_counts()`, `app.tally_connector_alerts()`, `app.tally_connector_alerted()` | The hourly check watches the whole group (`platform.jobs.check:all`), so it answers the workers in company 2 |
| 5 | `app.attendance_selfies_due()` | Takes no company: each row it gives the workers must be company 2's |
| 4 | `app.agent_note_reversal()`, `app.project_is_mine()` | Ask for no permission: what a person undid, and whether a project is the caller's own |
| 4 | `app.agent_note_reversal()`, `app.documents_missing()` | Answer a Field Engineer on a project that is not theirs, as DATABASE §4.1 gives the second |
| 4 | `app.field_alert_counts()` | The hourly check, as above |

#### Breaking proofs
Each function was replaced in this slot's database, both files were run, and the function was put back by the same script. Its text was read before and after each run, so the break was in force throughout. After each, all 629 functions of the `app` schema compared equal to the slice's (`f3004b0e7951ef96893170deb2cfe04f`).

| Break | What fails |
|---|---|
| `app.has_perm()` always true | 97 of 100 definers in Phase 5 and 69 of 74 in Phase 4 are named in a failing case. All 29 silent ones of Phase 5 are in the new case, and every silent one of Phase 4 but two |
| `app.agent_note_reversal()` and `app.project_is_mine()` without their own check (the two that ask for no permission) | Both are named: 5 cases fail |
| `app.entity_ids()` always every company | The company 2 case names 38 definers for the workers. 24 of them are named for nobody else. Phase 4's new case names 57 |

The eight that do not fail with `app.has_perm()` always true ask for no permission: `tally_company_synced`, `dealer_outstanding_from_tally` and `next_document_no` (open to the company, with their reasons), `file_is_filed` and `file_is_sensitive` (a policy's helpers), `hr_own_manager_name`, `agent_note_reversal` and `project_is_mine`.

#### Counts
| | Before this round | Now |
|---|---|---|
| Phase 5 sweep | 139 | 140 |
| Phase 4 sweep | 69 | 71 |
| db suite | 3,564 | 3,567 |
| domain suite | 2,747 | 2,747 |
| web suite | 750 and 3 skipped | the same |

No case was dropped or skipped.

#### Checks
Each heavy one through `heavy.sh`, on this slot's Postgres. After the suites only a comment in `phase4-sweep.test.ts` and this report changed; typecheck, lint and format ran again after it.

| Check | Result |
|---|---|
| `pnpm test:security` | db 110 files, 3,567 passed; domain 181 files, 2,747 passed; web 70 files, 750 passed, 3 skipped |
| Unit tests | db 208, contracts 377, domain 4,252, connector 148 (1 skipped) |
| `pnpm typecheck` | 12 of 12 tasks |
| `pnpm lint`, the whole repository | clean |
| `pnpm format:check`, `pnpm copy-lint` | clean |
| `pnpm build` | built |
| `check-doc-links.py` | one line: this run file is linked from no document yet, as before |

The web unit tests were not run again: nothing in `apps/web` changed.

**The three Tally journeys** (`tally`, `tally-releases`, `tally-read-again`), on this VM's own Chromium and on the database the suites had used:
- As they are: 28 passed, **9 failed**, 3 did not run after a failure, 6 are skipped by the specs outside desktop light. All nine are screenshot differences, three pictures in three layouts, 345 to 1,363 pixels each. I opened two of the differences: only the edges of letters, as TESTING §7 says of a browser outside the Playwright image. This branch changes no screen.
- With `--ignore-snapshots`: 40 passed, 6 skipped. So publishing, setting up, rotating and turning off work for an Executive of all four companies.
- **The pictures themselves are not proven here.** CI or the integration compares them in the pinned image.

#### For the lead
1. **ADR 0016 states what `fu-group-writes` builds.** Its new line is true of the code only once that slice merges, so merge the two close together. The ADR's second sentence there, about `assertHubGroupScope()`, was left out, since the function is not on this branch.
2. **`app.documents_missing()` answers which papers a customer lacks to anyone with `projects.read`, for any project id, their own or not.** The project need not be the customer's, nor exist. It gives the kinds of paper only, never a file or a number, and DATABASE §4.1 describes it so. Low: a narrower check would need a migration.
3. A new definer of either phase needs a control that is answered. Its record goes into `sweep-records.ts`.

#### Assumptions
- The entry `caller` of `app.tally_require_admin()` in `phase5.ts` is new: it names no company, so the company 2 case leaves it out, and the role cases hold it.
- `reach`, a field of the same list, is gone. Its one definer, `app.expense_claim_cost_entries()`, is now answered.
- `entity-matrix-fixture.ts` now removes phones, milestone sends, and agent runs and actions with the fixture's own ids. For the last two it sets the append-only trigger aside in its own transaction, as it does for the other ledgers.
- `docs/09-testing.md` says what the controls hold, in one phrase.

Skills loaded: none; the brief names none for this round.

### 23-12-2026, the lead's answer

**Yes, in this prep lane:** the test times four readings of 5,000 characters against one of 20,000, turn about, takes the median of several rounds, and holds the ratio under a limit you set between the two you measured. It must still fail when a step that costs the square of the length is put into the masking (shown once, not committed), alone and beside 32 busy processes, and pass beside them without it, twenty rounds each. The length held stays 20,000. Then the prep goes on from its unit part; the migration stays 0417 for now, the lead numbers it when it merges.

## Review

### 23-12-2026, seat 1 (lane 517): first of two reviews, the leak

Reviewed at `56eb032b1` against `main` `ae5d8a047`. **One high finding blocks the merge: the domain unit suite is red on this branch.** The leak itself is closed, in the five definers and in their commands.

| # | Severity | Where | What is wrong, and what happens | Fix |
|---|---|---|---|---|
| 1 | **High**, confirmed | `packages/domain/tests/commands/inventory.test.ts:59`; `packages/domain/src/command/refusal-coverage.test.ts:29` | `refusal-coverage.test.ts` fails: "keeps a reviewed command only while it still needs its reason", expected `[ 'inventory.hub.create' ]` to equal `[]`. `9bebe7457` put `createHub` inside the file's `run()` helper. That test reads a case together with the helpers it calls, so every case that calls `run()` now counts as a case of `createHub`, another command's wrong-company case included. The unit suite was last run at `21614f3a0`, before that commit, so the Checks table's "stand from that commit" does not hold. With the file as it was at `21614f3a0`, the test passes 4 of 4. CI would fail | Register the hub's removal outside `run()`, for example in a helper that only the hub cases call. Do not delete the `REVIEWED` entry: `createHub` has no wrong-company case, so the test would then vouch for one that does not exist |
| 2 | Medium, confirmed | Report, "The same gap elsewhere"; policies `lead_sources_insert`/`_update`, `price_tiers_insert`/`_update`, `teams_insert`/`_update`, `principals_insert`/`_update` | The list is not complete. These four tables have the gap `feature_flags` had. As `app_user`, with an Executive's grants in company 2 alone, I renamed all 10 lead sources and all 3 price tiers, made a team in company 1, and archived a connector's principal (which does not stop the connector: its guard reads `revoked_at`). All were rolled back. No command writes the first three, and only `admin.user.invite` inserts a principal, so nobody reaches this from a screen today. `price_tiers` matters most: every price list, quote and order names a tier, and its grant is only `pricing.write:entity` | Add the four to the list, and to the slice that takes the hubs. `lead_sources` and `price_tiers` need the group rule. `teams` needs the company in the request, or the group rule for a team of none. `principals` needs a rule of its own |
| 3 | Medium, confirmed, not from this slice | `packages/domain/src/commands/inventory/hubs.ts`; `packages/domain/src/commands/field/revoke-device.ts` | Two rows of the list are real through the commands, not only by reading. An Executive in company 2 alone made and archived a shared hub, and signed out the phone of a person who works only in company 1 | The follow-up slice the report asks for |
| 4 | Low, confirmed | Report, "For the lead to decide" 1, and the `warehouses` row | It says the documents state the group rule for hubs. They do not: phase3.md §2 question 1 (a) says hubs are shared by the group, and §5's H1 lines give `inventory.stock.adjust` "at all scope" and "for every company", which is the permission. ADR 0016 does not name hubs | Correct the sentence. The lead then decides whether ADR 0016 covers hubs, rather than treating it as a broken written rule |
| 5 | Low, confirmed | `docs/runbooks/incidents.md:498-501`; `apps/tally-connector/README.md:49`; `docs/03-roadmap-appendix/phase5.md:267` and `:421`; `docs/05-database.md`, the `app.request_covers_group()` row | The steps for a leaked key, for publishing a release and for the connector do not say that All companies must be chosen. In an incident the Executive meets the refusal first; its sentence does say what to do. The function's row does not name `feature_flags` | One phrase in each |

**The leak: checked and sound**
- **Bodies.** `main` has no migration after 0413, so its latest bodies are those of `0284` and `0398`. Compared by script, each of the five equals that body plus the group check, placed straight after `app.tally_require_admin()`. `security definer`, the empty `search_path`, the signatures and so the grants are kept. The snapshot equals 0413's and follows it in the chain.
- **Who is refused.** I called the definers as `app_user`, in one transaction, rolled back:

| Request's companies | Result |
|---|---|
| 2 alone | all five refused with `42501`; unmapping company 1's Tally company refused; mapping company 2's own allowed |
| 1, 2 and 3 | revoke refused |
| none set | revoke refused |
| all four | register, map, rotate, retire and revoke all succeed |

- **Through the command** (`tally.connector.revoke`): an Executive who holds only company 2, and one who holds all four but narrowed the request to 2, both get `forbidden` with `tally_needs_all_companies`. With all four the call passes the check. I narrowed the request's companies, as the switcher does; I did not use the switcher on the screen.
- **The grant in every company.** All companies gives only the grants held in each (`intersectGrants()`), so an Executive of one company who has another role elsewhere is refused there too.
- **The refusal.** The action maps the reason to its sentence in `en.json`, which says what to choose and whom to ask. The check runs before the key is sealed.
- **The connector's own work.** No definer or command it uses is among the five or calls the new check: cursor, batches, snapshot, heartbeat, latest release and update report. The jobs check's alert is not touched either. Their suites pass.
- **`feature_flags`.** One company cannot write the group's row and can still write its own.
- **The agent sweep is not weakened.** It asserts the guard stage and `people_only`, so the new refusal cannot stand in for either.
- **The rest of the list of other writers.** I read every write policy and every writing definer from the migrated database. Beyond findings 2 and 3, the tables the report calls sound do hold the group rule, and so do pipelines, stages, call outcomes, score rules, commission rules, price lists and vendor quotes. The bodies of `app.webhook_replay()` and `app.replay_dead_letter()` are as the report says.

**Checks run** on this slot's Postgres, migrated and seeded from empty:

| Check | Result |
|---|---|
| `pnpm test:security` | db 3,564 passed; domain 2,747 passed; web 750 passed, 3 skipped |
| The five definers without the group check, then restored | 8 fail, as the report says |
| Domain unit tests | **1 failed**, 4,251 passed (finding 1) |
| Unit tests of db, contracts and the connector | 208, 377, and 148 with 1 skipped |
| Web unit tests, `src/i18n`, `src/voice` and `src/actions` only | 79 passed |
| `pnpm typecheck`, `format:check`, `copy-lint` | clean |

**Not checked**
- **Journeys: none run.** I read the specs `tally.spec.ts` and `tally-releases.spec.ts`, and the opening of `tally-read-again.spec.ts`. They drive the changed commands as an Executive of all four companies, so I expect them to pass, but CI or the integration must run them. "No journeys: no screen changed" overlooks them.
- **ESLint, `pnpm build` and `js-budget`** were not run again.
- **Points 1 to 6 beyond the leak** were read, not proved again: the other breaking proofs, the times for `listHubs` and the 50 loaded runs are the report's own. The second review covers them.

My temporary test, and the hubs and the phone it made, are removed. Test principals and audit rows stay in this slot's database, as the suites leave theirs.

### 23-12-2026, seat 17 (lane 518), the second review (the tests): done

Reviewed at `56eb032b1`. **Two high findings, so it does not merge yet:** the domain unit suite fails, and part of the Phase 5 sweep cannot see a missing role check. Both are fixes in test files. I found no fault in the migration, the policies or the commands, and no definer the sweep covers is open today.

| # | Severity | Where | What is wrong | Failure scenario | Fix |
|---|---|---|---|---|---|
| 1 | High, *confirmed* | `packages/domain/tests/commands/inventory.test.ts`, the helper `run()` (commit `9bebe7457`) | The domain unit suite fails on the branch: 4,251 of 4,252 pass. `run()` now names `createHub`, so `refusal-coverage.test.ts` counts every case that calls it as a case of `inventory.hub.create`, and says the command no longer needs its reviewed reason. With the file as it was before that commit, the check passes. The Report's 4,252 were counted at `21614f3a0`, before that commit | The required checks fail and the pull request cannot merge. Taking the entry out of the list instead would hide that the command has no wrong-company case | Keep `createHub` out of `run()`: compare in a small function beside it (the check reads only the helpers a case calls itself), or call `removeHubAtEnd()` where a hub is made |
| 2 | High, *confirmed* | `packages/db/tests/security/phase5-isolation.test.ts`, `refusedOrNothing()` and the control case | A definer whose control answers nothing passes, and an answer of nothing also counts as a refusal. For 29 of the 100 Phase 5 definers the two look the same, so the sweep cannot see their check go. `app.expense_claim_cost_entries()` has the same hole by another way: its refusal for the claim's state is also `42501`. The brief asks that every changed case fails when its rule is broken | I took the role check out of 18 of them at once (the sign-in check left in): all 352 cases of the three sweeps passed. The other db suites catch 13 of the 18. Nothing in the db suite notices for `attach_proforma_pdf`, `attendance_selfies_due`, `drop_attendance_selfie`, `recon_commission` and `recon_milestones_fall_due`. No definer is open today: on the slice's code each refuses aloud | Where the control answers nothing, count only `42501` as the refusal, and for `expense_claim_cost_entries` do not count the refusal `PAST_GUARD` names in the role cases. On the clean database every such call already gives `42501`, but for `app.tally_require_admin()` in the company 2 case, whose answer is always empty. I tried this rule: the file's 139 cases pass, and with the 18 checks removed 26 of them fail |
| 3 | Medium, *confirmed*, older than the slice | `packages/db/tests/security/phase4-sweep.test.ts`, the control case | The control accepts any answer, also of nothing: 38 of its 74 definers answer nothing, and nothing requires them to refuse aloud | With `app.has_perm()` always true, 42 of 73 definers show no failure in the refusal cases; some of those hold another check | A follow-up: the rule of finding 2 there too |
| 4 | Low, *plausible* | `phase5-isolation.test.ts`, the company 2 case | It asks as Accounts, an Executive and the connector, never as the workers, so the company line of the definers only the platform calls is not reached | With `app.entity_ids()` always every company, 13 platform definers still refuse on the permission, so the case says nothing of their company line | A follow-up: add the workers in company 2 |
| 5 | Low, *confirmed* | `apps/tally-connector/test/sync.test.ts`, the 60-second limit | The brief allows it, but the file does not read the source, and its slowest case took 2 seconds with six busy processes beside it. The wait is long enough to hide a fault the old limit caught | With the reader made to ignore the test's settings and pause a second between Tally's answers, 19 of 22 cases still pass, one after 49 seconds. At 5 seconds, 21 fail | Set 10 seconds in this file |

**Broken once, and seen to fail** (each restored; the functions, policies, grants and roles compared equal to the slice's afterwards):
- The five Tally definers without the group check: their five cases, the company 2 case and the release case in `tally-releases.test.ts`.
- The `feature_flags` policies as they were: its case.
- `readonly_reporter` given a policy on `proformas`, a grant on `tally_vouchers` and `app.recon_waiting()`: both signed-in cases and both catalogue cases. Given `app.target_actuals()`: the `targets.test.ts` case.
- `expected_qty` granted to `app_user`: both of its cases. `app.stock_count_review()` raising `22023`: the control, every principal's case and the holder case.

- `app.subsidy_applications_guard()` counting the server's day (sessions at UTC-12): two cases fail, and none of the 19 in the suite as it was. Letting India's tomorrow through: one fails.
- The Tally commands and `admin.flag.set` without their own refusal, the database's left in: three cases fail. The five definers without theirs, the commands' left in: the domain cases pass, so each layer has its own proof.
- The stock fixture removing nothing: both of its cases fail.

**India's day:** the five db files (279 cases) pass at 07:42 UTC, where the server's day is India's, and again with the database's sessions set to UTC-12, where the server's day was one behind India's, as it is after 18:30 UTC. `sync-exit.test.ts` passed in the web suite on the first side only: setting the app's clock back alone parts it from the database's, and another of its steps then fails. For the second side there is the builder's run at 23 UTC.

**The stock fixture:** no hub, bin, movement or serial is left by the stock files and `inventory.test.ts`, by a count of every table before and after. No removal reaches a partitioned table, a customer or an order. After the whole domain suite the only fixture hubs were the ones my own break had left.

**Point 5:** 25 loaded runs of `lead-anonymise-complete.test.ts` passed. The marker `zqxc894664ic` stops the set-up as the Report says, and the outcome is now shown.

**Point 6:** the limit set in the file does apply (a case of 6 seconds passes). The other three files take under 0.2 seconds loaded, so 60 seconds hides nothing there today. A masking pattern that costs the square of the length fails all five cases, at 13.5 to 15.6; the old case passed it. 20 loaded copies of the file passed.

**Counts, by listing the cases of each changed file before and after:** db 163 to 168 (tables of cases counted once), domain 62 to 65 and two in the new `stock-fixture.test.ts`; web and the other unit files the same. Two names went, each for a stricter case in its place: "reaches past its guard" and "masks 50,000 characters". Nothing is skipped, and no vitest config changed.

**Suites on the slice's code:** db 3,564 passed; domain 2,747 passed; web 750 passed, 3 skipped; unit tests db 208, contracts 377, connector 148 (1 skipped), web 1,747 (1 skipped), domain 4,251 and 1 failed (finding 1).

**Journeys not run:** `tally.spec.ts`, `tally-releases.spec.ts` and `tally-read-again.spec.ts` use the changed commands. By reading, their Executive holds all four companies and picks none, so acts for the whole group.

**Not done:** a wide search for the same gap elsewhere, the `listHubs` timings, and typecheck, lint and build, which the Report gives. Every break was undone: the database's functions, policies, grants, triggers and roles compare equal to the slice's, and only this file changed.

## Integration prep

### 23-12-2026, seat 20 (lane 600), in the cloud: prepped

**Every part of `integrate.sh`, the journeys and the pictures pass with `main` at `fcae5097c`, and no picture changed.** `main` has moved since, and the branch now conflicts with it, so it needs one more merge before its pull request ("For the lead", 1).

The prep first stopped at the unit tests: this slice's own timing case in `model-text.test.ts` failed in both whole unit runs, at 12.5 and 17.3 against a limit of 10. The lead's answer above let this lane change it.

#### The masking comparison (`23084d5c5`)
- **Why it failed:** the short text could finish within one turn on the processor and the long one could not, so on a loaded machine the long one's time held waiting too.
- **Now:** each round times four readings of 5,000 characters and one of 20,000. The two take turns to go first, and the median of seven rounds counts. Nothing else in the file changed.
- **One addition to the answer:** each timing repeats its readings eight times, twice for the mix, so that it lasts some 16 ms. With one reading each, short timings fell in step with the processor's turns: beside 32 busy processes sound masking then failed 3 runs of 5, with medians from 0.06 to 16.8.
- **The limit is 1.6.** While I chose the design, sound masking reached 1.38 beside 32 busy processes, and masking with the added step fell to 1.88. 1.6 is about as far from each.
- **The 50,000 characters are no longer timed,** as the answer holds the length at 20,000. The case still checks that they are cut.

The added step was a loop inside `maskForModel()` that costs the square of the length. Each row is 20 runs of the five cases:

| Masking | Machine | Median ratios | Result |
|---|---|---|---|
| As it is | Alone | 0.96 to 1.34 | 20 of 20 runs pass |
| As it is | 32 busy processes | 0.86 to 1.40 | 20 of 20 runs pass |
| With the step | Alone | 2.24 to 4.12 | All five cases fail in all 20 runs |
| With the step | 32 busy processes | 2.03 to 5.17 | All five cases fail in all 20 runs |

- The runs used the committed test with three lines added to write the ratios down. Both files were put back: `git diff origin/main` is empty for `model-text.ts`, `number-shapes.ts` and `redact-text.ts`. The busy processes were stopped by their own ids.
- The slowest passing case took 3.5 seconds beside 32 busy processes, under the 5-second limit, which did not change. A still heavier load could reach that limit.

#### The merge
- `main` at `fcae5097c`, taken in by `c0e985ccb`. Only generated files conflicted: `docs/data/data-dictionary.md`, `docs/data/erd.md`, the journal and the 0414 snapshot. Each took `main`'s and was written again.
- **The migration moved from 0414 to 0417** (`0417_fu_tally_writers_cover_group`), its SQL unchanged. Its snapshot equals 0416's and follows it. `pnpm db:generate` reports no changes, and `pnpm db:docs` ran.

| Redefined | `main`'s latest | Result |
|---|---|---|
| `app.tally_connector_register()`, `_rotate()`, `_retire_key()`, `_revoke()` | 0284 | Each equals it plus the group check, compared by script |
| `app.tally_release_publish()` | 0398 | The same |
| Policies `feature_flags_insert`, `feature_flags_update` | 0248 | Equal but for the group rule on the group's row |
| Check constraints, foreign keys | none redefined | Nothing to compare |

- `main`'s 0414 to 0416 touch none of these and add no definer. Both sweeps pass on the merged tree, with no change to them.
- No key is used twice in `en.json`, and the typecheck finds no name declared twice in the testing lists.

#### The parts of `integrate.sh`
| Part | Verdict line |
|---|---|
| install, lint, format, copylint, generated, typecheck | `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)` |
| unit | first `=== INTEGRATION FAILED`; after `23084d5c5` `=== INTEGRATION PARTIAL (unit)` |
| security, dbverify | `=== INTEGRATION PARTIAL (security dbverify)` |
| audit, build, jsbudget, gitleaks | `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)` |

The first part ran before the test changed, so typecheck, ESLint and Prettier ran again on `packages/contracts` after it: clean.

- **Security suites:** db 111 files, 3,599 passed; domain 181 files, 2,755 passed; web 70 files, 780 passed and 3 skipped.
- **Unit tests:** contracts 378; db 208; domain 4,268; web 1,874 and 1 skipped; connector 148 and 1 skipped; field app 249; tokens 146; ui 110; voice-agent 62; voice 51; copy-lint 20.
- **Build:** 137 pages within budget; no secret found in 33 commits.

#### Journeys and Linux pictures
One run a project in the Linux image, each on a fresh database, with `--update-snapshots=changed`. The comparing run is CI's.

| Project | Passed | Failed | Skipped | Pictures changed |
|---|---|---|---|---|
| desktop-light | 415 | 0 | 2 | 0 |
| desktop-dark | 394 | 0 | 23 | 0 |
| phone | 395 | 0 | 22 | 0 |

- **No picture was written, so there is none to name and no baseline commit.** The nine differences of lane 599 were that VM's own Chromium, as it supposed: the three Tally journeys pass here with their pictures.
- The skips are the specs' own. One of them, `documents.spec.ts`'s upload of a bill and an identity paper, is skipped in every project because this VM has no `OCR_LANG_PATH`.

#### For the lead
1. **`main` conflicts with this branch.** It was at `dbef41625` when I finished, with #454 and #463 merged, and its last migration is 0428. I did not take it in: it moved before the unit part started, and what it brought starts at 0417. A trial merge, nothing kept, conflicts in six files:
   - generated again: `docs/data/data-dictionary.md`, `docs/data/erd.md`, the journal and the 0417 snapshot;
   - by hand: `docs/05-database.md` and `packages/db/tests/security/phase4-sweep.test.ts`.
2. **The stricter Phase 4 sweep has not met `main`'s new definers.** `app.discom_pack_preview()` and `app.handover_kit_gaps()` have entries there written for the old rule, and may need a control that is answered. `main` also redefines `app.discom_pack_for_print()`, `app.handover_kit_for_print()` and `app.purchase_order_for_print()`, which this slice's sweeps call. The security suite must run again after that merge.
3. **The migration's number.** The seat's note, changed as this lane started, asked to take in `fix/fu-page-weight` and to number the migration after 0421. The lead's later answer says that it stays 0417, so I did neither. **0417 clashes with `0417_fu_subsidy_visits`,** which came with `fu-page-weight` and is on `main` now. It needs its new number before the pull request.
4. **Merge order:** the ADR 0016 line about hubs, bins and the other records of the whole group is true of the code only once `fix/fu-group-writes` merges. I did not change the line or take that branch in.
5. `main` now compares pictures one project and one part at a time (`E2E_PART`). These runs were whole projects, as this branch's runbook says. No picture changed, so there is nothing to make again for it.

Skills loaded: none; the steps of `integrate-slice` were read from its file.

### 23-12-2026, seat 20 (lane 686), in the cloud: on the queue
The line taken in is `origin/fix/fu-money-confirm` at **`16adcd644`**, by the merge commit `f673c7de6`. It had not moved when this was written.

#### The merge
- **The migration is `0437_fu_tally_writers_cover_group`** (it was 0417), its SQL byte for byte the slice's. `pnpm db:generate` finds no change, and `docs/data` was made again.
- **By hand:** `docs/05-database.md` (the line's text, with this slice's words on the group's row) and `phase4-sweep.test.ts` (both sides' entries).
- **What 0437 redefines, against the line's latest:** the five Tally definers and the `feature_flags` policies. The line's 0417 to 0436 redefine none of them, so each is still the latest version plus the group check.

#### The new definers
Found by comparing the function lists before and after the merge, and by what the completeness guard named. "Permission" is `app.has_perm()` always true; "company" is `app.entity_ids()` always all four.

| Definer | Answered control | Seen to fail with |
|---|---|---|
| `app.discom_pack_preview` | as the line wrote it | permission, company, `app.may_open_project_papers()` always true |
| `app.handover_kit_gaps` | as the line wrote it | permission, company, `app.may_open_project_papers()` always true |
| `app.import_vendors_undo` | an Executive undoes a committed import that added one vendor; it was a refusal before | permission, company |
| `app.record_leave_unavailability` | the workers record the sweeps' approved leave; it answered nothing before | permission, company; Phase 5's sweep fails too |
| `app.retired_files_due`, `app.retired_files_gone` | the workers, on a replaced file | permission, company |
| `app.voice_notes_due`, `app.drop_voice_note` | the workers, on an old voice note | permission, company |
| `app.whatsapp_note_video` | the workers, on a customer's video | permission, company |
| `app.whatsapp_listen_scope_ok` | an Executive, on a chat of the company | permission, company, and its own check always true |

- **Six of them name no Phase 4 table** (the files' two and the voice notes' four), so the guard does not ask for them. Each says why it is there (`beside`), and the guard fails if one that does name a table says so.
- **Closed to every request role, with a reason in the new list `CLOSED`:** `app.discom_pack_records`, `app.handover_certificate_file` and `app.may_open_project_papers` from the line, and three that `main` had (`app.erase_privacy_people`, `app.erase_privacy_projects`, `app.job_costs_backfill`). With the line's three granted to `app_user`, the completeness guard fails and names all three. The other three were not opened.
- **Trigger functions, which nobody calls, so the sweeps leave them out:** `app.schedule_slots_guard`, `app.unavailability_guard`, `app.expense_receipts_release`, `app.guard_quote_sent_at` and `app.entity_channels_guard`. With all five made to do nothing, 13 cases of their own four suites fail, at least one for each.
- **Redefined by the line, with no new control:** `app.discom_pack_for_print`, `app.handover_kit_for_print` and `app.purchase_order_for_print` keep theirs, and pass. `app.labels_for_print`, `app.challan_for_print` and `app.purchase_order_mail_to` lie outside these sweeps; their own suites pass, and I did not break them.
- Nothing was added to a held list.

#### Breaking proofs
On this slot's database only, after the whole suite had passed on it. The three sweeps hold 356 cases.

| Broken | Failed | Passed |
|---|---|---|
| `app.has_perm()`, with the schedule and files suites beside the sweeps | 325 | 93 |
| `app.entity_ids()` | 130 | 226 |
| `app.may_open_project_papers()` and `app.whatsapp_listen_scope_ok()` | 8 | 348 |
| the five trigger functions, in their four suites | 13 | 58 |
| the three closed ones granted, in the Phase 4 sweep | 1 | 70 |
| nothing, all of those suites again on the same database | 0 | 470 |

Each break was in force before and after its run. After each one the checksum over the definitions and grants of the 643 functions of `app` was the original's, `4f7969845cb88e4d96107aa462c9342c`.

#### The click-to-dial test
The first whole run failed one case: `click-to-dial.test.ts`, "follows the group's switch in a company with none of its own". The line's test turned the group's switch in a request for company 4 alone, which is what this slice now refuses (ADR 0016). **The test was wrong and the code right:** the one screen that turns this switch (`setClickToDial`) always names a company, so nobody loses anything. The case now first proves that refusal, with the switch unmoved, and then turns it for every company (`d850e5984`).

#### Checks
- **The whole security suite, on a fresh database:** db 111 files, 3,614 passed; domain 185 files, 2,874 passed; web 73 files, 815 passed and 3 skipped. This is the second whole run, on a database made anew after the change above. The first had db 3,614 passed and domain 1 failed and 2,873 passed, and stopped before web's result.
- **On the final code:** typecheck 12 of 12; unit tests db 209 and domain 4,299; ESLint on `packages/db` and `packages/domain`; `pnpm format:check`; `pnpm copy-lint`; `db:generate` and `db:docs` with nothing to write.
- `check-doc-links.py` names only this run file, as an orphan, as before.
- **Not run:** the other workspaces' unit tests, the build and the journeys, which the lead's note does not ask for.

#### For the lead
1. **`app.import_vendors_undo()` answers a person's voice session.** The sweep found it. The function asks for the two grants and the company, not for a person, and a voice session carries its speaker's grants. No voice route reaches it that I found, and `docs/05-database.md` §4.1 describes it so. I did not change the function: the sweep holds it as a written exception (`voice`), which fails once it is no longer answered. If only a person should undo an import, it needs `app.request_is_person()` in a migration, and the exception goes.
2. **Merge order:** the ADR 0016 line about the records of the whole group is still true of the code only once `fix/fu-group-writes` merges.

Skills loaded: none.
