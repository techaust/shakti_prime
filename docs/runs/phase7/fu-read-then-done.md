# What a person read is what happens (fu-read-then-done)

| | |
|---|---|
| Branch | `fix/fu-read-then-done` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): money, stock and rights |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026, from the reviews of `feat/vs-money`, `feat/vs-settings-people` and `feat/vs-returns`; early check and helper by seat 9, Opus 5.6 at high, 24-12-2026; the second half of the commands by seat 11, Opus 5.6 at high, 24-12-2026, finished by seat 9, Opus 5.6 at high, 25-12-2026; its mends by seat 9, Opus 5.6 at high, 25-12-2026 |
| State | the shared helper is built (answer 1); the full suite of the merged code needs a fresh database; answers 2 to 5 wait for their lane |
| Next step | CI on the branch, the pictures of `design-more`, the lead's review and the merge; then the command side of the 75 |

## Brief
**What three reviews found within a day:** a month's claims were paid with another sum than the question named, because a colleague had paid one meanwhile; a payment was matched with an amount that had changed since; *Use again* wrote back the hours of a shift as an older list held them; two Executives editing one person's roles, the second in silence over the first. No lock was missing: each command took its rows properly and then did something the person had never read.

**First the list, and nothing built.** Go through **every command** of the registry that a person starts from a screen (`packages/domain/src/commands`), and ask of each: *between the page and the press, what can somebody else change, and what does this command then do?*

| Answer | Meaning |
|---|---|
| **safe** | it adds something of its own, or the input names everything the effect depends on, or the state machine refuses the moved record in words that say so |
| **silent** | it does more, less or something else than the page said (a sum, a set of records, a price, an amount of stock, whom a message goes to) |
| **overwrites** | it writes whole rows or lists as an older page held them |
| **wrong words** | it refuses, with a sentence that is untrue for what happened, or is written down as a denied call |

One row for each that is not *safe*: the command, the screen and its question, how it is met, what is at stake, the smallest mend. **Try the ten that weigh most** on two real connections and say what happened. Money, stock, prices, orders, dispatches, purchase orders, payments, credit limits, incentives, salary sheets, rights and consent come first.

**The pattern to use:** `expectedUpdatedAt`, the fingerprint of `admin.role.permissions.set`, the record's version of an undo in Tally work. One helper for all if two of them say the same thing. The refusal says what changed, by whom, and shows the record as it is now; what was typed stays.

Report `early check` with the list and wait for the lead's word on it: the areas are being rebuilt at the same time, so some mends go to their own slices. **Already given out:** `finance.*` (`feat/vs-money`), the settings of people (`feat/vs-settings-people`), a person's roles (`fix/fu-two-tabs`), warranty claims and returns (`feat/vs-returns`). The areas' branches hold newer screens: read a command on `main`, and its question on the area's branch.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-read-then-done <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-read-then-done blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 24-12-2026, seat 9: early check

Nothing is built: only this file is changed. Read on `main` at `b5176ecab`, with the screens of the areas' branches as they were on 24-12-2026. Lines are of `packages/domain/src/commands`. No skill was loaded: the brief names none, and nothing was built that one covers.

#### 1. The counts
Taken from `registry.ts` itself, every command placed once.

| Who starts it | Commands |
|---|---|
| A person, from a screen of the web app | 332 |
| A person, from the field app alone | 6 |
| Runs inside another command, or when a person approves an assistant's draft | 11 |
| An assistant or an AI run | 22 |
| A worker, a webhook, a printed document or the Tally connector | 87 |
| **The registry** | **458** |

| Answer, of the 338 a person starts | Commands | Given out already | Open |
|---|---|---|---|
| safe | 241 | | |
| silent | 47 | 11 | 36 |
| overwrites | 48 | 11 | 37 |
| wrong words | 2 | 0 | 2 |
| **Together** | **338** | **22** | **75** |

The 11 that run inside another: `catalogue.item.restore`, `crm.enquiry.route`, `projects.subsidy.registration.approve`, `projects.subsidy.feasibility.approve`, `projects.subsidy.net_meter.install`, `agents.reversal.note`, `messaging.reply.send`, `messaging.template.request`, `hr.salary_sheet.file.record`, `crm.phone.dnd_record`, `crm.lead.rescore`. The 22 of the assistants: `crm.duplicate.suggest`, `projects.sla.alert`, `agents.run.record`, `agents.note.record`, `agents.briefing.record`, `calls.transcript.attach`, `calls.transcript.reserve`, `calls.transcript.record_failure`, `calls.summary.hold`, `knowledge.file.record_index`, `knowledge.file.record_transcript`, `knowledge.playbook.record_check`, `knowledge.ask.record`, `documents.intake.receive`, `documents.intake.scan`, `documents.intake.mask`, `documents.intake.classify`, `projects.visit.bind`, `projects.visit.offer`, `projects.visit.propose`, `voice.session.token`, `voice.command.propose`. The other 87 are called only by the workers, the webhook, ingest, Tally and voice routes, the printed documents, the delivery check and Realtime (`apps/web/src`).

#### 2. The ten that weigh most, tried
Each with the real commands as `app_user`, which is neither a superuser nor exempt from row security, on the local Postgres: the first person's page is read, the second person's change is committed, then the first presses, through `executeCommand()`. An eleventh came with little work. **None of the eleven was refused.** Each first person was told it was done, and the audit trail holds the press as `ok`.

| | Command | The first person read | Meanwhile | The press left | Audit trail |
|---|---|---|---|---|---|
| 1 | `pricing.list.approve` | a price of 48,000.00 | the price set to 4,800.00 | the list live at 4,800.00 | the approval's time, no price |
| 2 | `sales.credit.release` | limit 50,000.00, exposure 53,440.00 | the dealer's debt recorded as 900,000.00, from 40,000.00 | the hold released; the order was then confirmed | the reason and that the hold is off, not the exposure it was released at |
| 3 | `sales.dealer_terms.set` | limit 500,000.00, 30 days | the limit lowered to 100,000.00 | 500,000.00 and 45 days | the new terms, with nothing before them (`before_json` null) |
| 4 | `procurement.po.update` | 10 at 100.00 and 2 at 900.00 | the first line set to 60 at 88.00 | 10 at 100.00 again, with the first person's note | the note and *2 lines* before and after. The quantities sent stand in the row's input, so a change of quantity is found only by comparing two presses; **no rate is kept, on purpose, and nothing says that one changed** |
| 5 | `inventory.count.post` | 1 line, 2 metres short of 100 | sent back, counted as 10 and submitted | 90 metres taken out, stock 10 in place of 98, under the note *Two metres short* | the movement of 90 and the note |
| 6 | `inventory.dispatch.ready` | 10 of 10 picked and 0 of 4 | 1 of the 4 picked | the challan numbered and sent to print with 11 pieces; its value 60,000.00, not 40,000.00 (the e-way bill limit is judged on it) | draft to ready and the number, no quantity |
| 7 | `sales.order.cancel` | a draft | confirmed, a commission of 1,521.38 accrued | the confirmed order and its commission cancelled, the accepted quote withdrawn | all three, confirmed to cancelled |
| 8 | `org.entity.update` | the bank account ending 4519 | set to the one ending 2222 | 4519 again, with the first person's branch address | 2222 before and 4519 after |
| 9 | `catalogue.kit.update` | 1 pump and 10 panels | 14 panels | 10 panels, with the first person's new name | both lists, in full |
| 10 | `inventory.stock.adjust` | 20 in the bin | five broken recorded, 15 left | the same five recorded again, 10 left | a second loss of 5 |
| 11 | `projects.slot.confirm` | 10-03 at 10:00, engineer A | moved to 12-03 at 16:00, engineer B | the new time and engineer confirmed; the event that tells the customer carries the new time | proposed to confirmed, no time |

- **How far *two connections* goes.** In all but 5 and 8 the second person's change was held open on one connection while the first person's page was read on another (the two backend ids were written down and differ), and then committed. In 5 the second person's recount and new count were committed after the first person had read the review, and only the submit was held. In 8 the change needs the key that seals the account, so the three steps ran one after another, each in its own transaction, and no backend id was written down.
- **What does hold:** posted while the recount was still open, 5 was refused in true words (`stock_count_transition_not_allowed`) and written down as `failed`.
- **What changed in the ranking:** `hr.incentive.confirm_month` was among my ten. Its definer showed that after the close the set can only shrink, so the bank account took its place.
- **By reading only:** every other row below, and every safe command.

**To try one again**, in a test file kept out of the repository, with the set-up of the suite named: `heldCommand()` (`packages/domain/tests/held-command.ts`) runs the second person's command and holds it; read the first person's page with `asPrincipal()`; `commit()`; then `executeCommand()` as the first; read the rows and `audit_logs` by the press's `requestId` with `asMigrator()`. Set-ups: 1 and 9 `price-lists.test.ts`; 2, 3 and 7 `orders.test.ts`; 4 `purchase-orders.test.ts`; 5 `stock-counts.test.ts`; 6 and 10 `dispatch.test.ts`; 8 `bank-details.test.ts`; 11 `schedule.test.ts`. The files I used are in the seat's scratch folder (`fu-read-then-done/tries`) and go with the machine. They should not stay as tests: they assert today's faults. Each mend brings its own test, the same three steps with a refusal at the end.

#### 3. What is not safe, by the slice that should take it
The slice is the branch that holds the newer screen. *As read* means the record's `updatedAt` or a fingerprint of what the page showed.

**`feat/vs-prices`** (7, of which 1 given out)

| Command, on `main` | Answer | How it is met | At stake | Smallest mend |
|---|---|---|---|---|
| `pricing.list.approve` `pricing/price-lists.ts:214` | silent | "From {from}, quotes use this list's prices." A colleague changes a price in the draft after the approver read it, and that price goes live. **Tried, 1** | High: every quote from that day | The approval sends a fingerprint of the draft's prices (`pricing.price.set` with `draftOnly` closes only the other side) |
| `pricing.list.archive` `pricing/price-lists.ts:355` | silent | Read as a draft to set aside; a colleague approves it meanwhile, and the press withdraws an approved list and gives its days back to the one before | Medium: which list prices quotes | The input names the state read |
| `sales.dealer_terms.set` `sales/dealer-credit.ts:54` | overwrites | The form fills in limit and days. A colleague lowers the limit, the first changes only the days, and the old limit is back. **Tried, 3** | High: credit | The terms read (their id) go with the save |
| `catalogue.kit.update` `catalogue/kits.ts:104` | overwrites | "Its items and quantities are replaced as a whole when you save": a new name puts back older quantities. **Tried, 9** | High: what is quoted and picked | The kit as read |
| `catalogue.item.update` `catalogue/items.ts:183` | overwrites | The item form saves every field as it was opened | Medium: HSN, unit, whether stock is kept | The item as read |
| `catalogue.pump_curve.set` `catalogue/pump-curve.ts:12` | overwrites | The whole curve is written as the form held it | Medium: sizing | The curve as read |
| `pricing.price.set` `pricing/set-price.ts:13` | silent, given out | A price typed for a draft lands in a list approved meanwhile | High | `draftOnly` is on the branch |

**`feat/vs-sales`** (7)

| Command, on `main` | Answer | How it is met | At stake | Smallest mend |
|---|---|---|---|---|
| `sales.credit.release` `sales/release-credit.ts:15` | silent | The page shows the exposure and the limit; "The order can then be confirmed once, even though it is over the credit check." The dealer's debt is recorded anew meanwhile, and the release covers any amount. **Tried, 2** | High: money owed | The release names the exposure and limit read, worked out again under the lock |
| `sales.order.cancel` `sales/cancel-order.ts:65` | silent | Read as a draft; a colleague confirms it, and the press cancels the confirmed order with its commission. **Tried, 7** | High: a confirmed sale | The input names the state read |
| `sales.quote.accept` `sales/accept-quote.ts:140` | silent | Accepting withdraws every other open quote of the lead, one sent since the page was read too, and the dialog names none | Medium: the customer's other offers | The dialog lists them and sends their ids |
| `sales.quote.withdraw` `sales/withdraw-quote.ts:17` | silent | Read as a draft, sent to the customer since | Low | The input names the state read |
| `sales.quote.send` `sales/send-quote.ts:24` | silent | It goes to the chat with the newest message from the customer at the press; a second contact may have written since | Low to medium: whom it goes to | The input names the chat, as `messaging.reply.send` does |
| `crm.loan.reject` `crm/loans-reject.ts:19` | silent | Read as applied, sanctioned since; the sanctioned loan is turned down | Low | The input names the state read |
| `crm.account.tier.set` `crm/set-account-tier.ts:19` | silent | Two people set the tier; the last word stays and neither is told | Low: a price tier | The tier read |

**`feat/vs-buying`** (11)

| Command, on `main` | Answer | How it is met | At stake | Smallest mend |
|---|---|---|---|---|
| `procurement.po.update` `procurement/orders.ts:162` | overwrites | The form sends all lines. A colleague corrected quantity and rate; the first adds a note, and the old lines are back. **Tried, 4** | High: what is ordered and at what rate | The order as read (`updatedAt`, as the approval's `seenUpdatedAt`) |
| `procurement.po.cancel` `procurement/orders.ts:374` | silent | "The vendor will not supply this order." Read as approved, sent to the vendor since | High: goods on their way | The input names the state read |
| `procurement.po.send` `procurement/orders.ts:322` | wrong words | The vendor's people were saved again since, so the chosen person has a new id: the refusal says that person has no email address | Medium, wrong words | A reason of its own for a person no longer on the vendor, and the people keep their ids |
| `procurement.vendor.contact.set` `procurement/vendor-links.ts:20` | overwrites | All of the vendor's people are written as the form held them; one a colleague added is gone | Medium: where orders are sent | The people as read |
| `procurement.vendor.update` `procurement/vendors.ts:140` | overwrites | The form saves every field | Medium: GSTIN, terms | The vendor as read |
| `procurement.item_vendor.set` `procurement/vendor-links.ts:75` | overwrites | The vendor's code and the preferred mark as the form held them | Low | The row as read |
| `procurement.grn.post` `procurement/receipts.ts:264` | silent | Two people record the same delivery while the order has room for both | Medium: stock | The quantity already received, per line, as read |
| `procurement.reorder_rule.set` `procurement/reorder.ts:36` | overwrites | Levels as the form held them | Low | The rule as read |
| `imports.job.commit` `imports/commit-job.ts:151` | silent | "Add {count} leads": a colleague mapped and checked the file again since, and another number goes in. The branch checks again only for new matches | Medium: customers added | The check read goes with the press |
| `imports.job.map` `imports/map-job.ts:35` | overwrites | Two people map one file; the last mapping stays | Low | The job as read |
| `imports.job.rollback` `imports/rollback-job.ts:159` | wrong words | The sentence for a record that may no longer be changed is true, but the call is written down as denied (`rollback-job.ts:34`) | Low, wrong words | Refuse as `conflict` |

**`feat/vs-stock`** (8, of which 1 given out)

| Command, on `main` | Answer | How it is met | At stake | Smallest mend |
|---|---|---|---|---|
| `inventory.count.post` `inventory/counts-post.ts:47` | silent | "1 line changes stock. This cannot be undone." The line was sent back, counted again and submitted meanwhile: still one line, another quantity. **Tried, 5** | High: stock | A fingerprint of lines and quantities in place of `seenChanges` |
| `inventory.dispatch.ready` `inventory/dispatch.ts:210` | silent | "Everything picked goes in one package, and the delivery challan gets its number and is printed." A colleague picks more, or puts back, meanwhile. **Tried, 6** | High: goods, challan, value | The picked quantities as read |
| `inventory.stock.adjust` `inventory/stock.ts:205` | silent | Two people who saw the same five broken pieces each record them; both count. **Tried, 10**. (One person's form reopened after a lost answer is given out) | High: stock | The dialog shows, and the command answers with, an adjustment of the same item, bin and kind made since the page was read |
| `inventory.dispatch.cancel` `inventory/dispatch.ts:462` | silent | Read as a draft, made ready since; its challan is cancelled | Low | The state read |
| `inventory.count.cancel` `inventory/counts.ts:252` | silent | "Anything already counted is lost": read as not started, counted since | Low: work lost | The state and counted lines read |
| `inventory.hub.update` `inventory/hubs.ts:254` | overwrites | The form saves every field | Medium: address on challans | The hub as read |
| `inventory.bin.update` `inventory/hubs.ts:395` | overwrites | The form saves every field | Low | The bin as read |
| `inventory.count.record` `inventory/counts.ts:118` | overwrites, given out | A second counter replaces the first one's count | High | `replacedAnother` is on the branch |

**`feat/vs-returns`** (4, of which 4 given out)

| Command, on `main` | Answer | How it is met | At stake | Smallest mend |
|---|---|---|---|---|
| `inventory.return.update` `inventory/returns.ts:110` | overwrites, given out | The lines are written as the form held them | Medium | The return as read |
| `inventory.return.receive` `inventory/returns.ts:213` | silent, given out | Lines changed since the page was read are taken in | Medium | The return as read |
| `inventory.return.send` `inventory/returns.ts:397` | silent, given out | Lines changed since the page was read go out | Medium | The return as read |
| `inventory.surplus.unhold` `inventory/surplus.ts:144` | silent, given out | The lot's quantity as it is at the press | Low | The quantity read |

**`feat/vs-money`** (7, of which 7 given out)

| Command, on `main` | Answer | How it is met | At stake | Smallest mend |
|---|---|---|---|---|
| `finance.expense.reimburse` `finance/expense-reimburse.ts:33` | silent, given out | The month's claims as they are at the press, not the sum named | High | The sum and number read |
| `finance.recon.link` `finance/reconciliation.ts:712` | silent, given out | The amount still open as it is at the press | High | The amount read |
| `finance.milestone.waive` `finance/milestones.ts:345` | silent, given out | The amount still owed as it is at the press | High | The amount read |
| `finance.milestone.plan` `finance/milestones.ts:228` | silent, given out | The order's terms as they are at the press | Low | The terms read |
| `finance.terms.publish` `finance/terms.ts:19` | overwrites, given out | All lines as the form held them, over a newer version | Medium | The version read |
| `finance.stock_valuation.record` `finance/stock-valuation.ts:75` | silent, given out | The BOS figure as it is at the press | Low | The figure read |
| `finance.expense.claim.update` `finance/expenses.ts:293` | overwrites, given out | One's own draft, open twice | Low | The claim as read |

**`feat/vs-settings-people`** (7, of which 7 given out)

| Command, on `main` | Answer | How it is met | At stake | Smallest mend |
|---|---|---|---|---|
| `hr.employee.update` `hr/employees.ts:203` | overwrites, given out | The form saves every field | Medium | `expectedUpdatedAt`, on the branch |
| `hr.shift.set` `hr/settings.ts:55` | overwrites, given out | *Use again* and the form save every field | Medium | `expectedUpdatedAt`, on the branch |
| `hr.leave_type.set` `hr/settings.ts:210` | overwrites, given out | As the shift | Medium | `expectedUpdatedAt`, on the branch |
| `hr.attendance.site.set` `hr/attendance.ts:78` | overwrites, given out | As the shift | Medium | `expectedUpdatedAt`, on the branch |
| `hr.holiday.set` `hr/settings.ts:123` | overwrites, given out | As the shift | Low | `expectedUpdatedAt`, on the branch |
| `hr.incentive.rule.publish` `hr/incentives-rules.ts:77` | overwrites, given out | All steps as the form held them, over a newer version | High | `expectedVersion`, on the branch |
| `hr.incentive.rule.archive` `hr/incentives-rules.ts:93` | silent, given out | A newer version is archived with the one read. **Still open on the branch** | Medium | `expectedVersion` here too |

**`feat/vs-people-hr`** (2)

| Command, on `main` | Answer | How it is met | At stake | Smallest mend |
|---|---|---|---|---|
| `hr.incentive.confirm_month` `hr/incentives.ts:37` | silent | "This releases the month's incentives that wait for HR." No number is named; after the close the set can only shrink (an order cancelled) | Low | The dialog names the number and sum and sends them |
| `hr.salary_sheet.issue` `hr/salary-sheets.ts:59` | silent | Days corrected since the page was read are in the sheet; `seenVersion` guards only the sheet's number | Low: the question says "as they stand now" | The figures' fingerprint |

**`feat/vs-settings`** (9)

| Command, on `main` | Answer | How it is met | At stake | Smallest mend |
|---|---|---|---|---|
| `org.entity.update` `org/update-entity.ts:64` | overwrites | The bank form sends all details: an address of the branch corrected puts back an older account number. **Tried, 8**. (The company's other fields go one by one) | High: where customers pay | The details as read |
| `org.channel.set` `org/channels.ts:72` | overwrites | The channel is written whole | Medium: which number or mailbox sends | The channel as read |
| `crm.caller_profile.set` `crm/caller-profiles.ts:63` | overwrites | Limit, languages and lines of business are written whole | Medium: who is given leads | The profile as read |
| `messaging.template.register` `messaging/templates.ts:75` | overwrites | A newer wording is replaced by the older form's | Medium: what customers read | The template as read |
| `messaging.milestone.set` `messaging/milestones.ts:48` | overwrites | One choice, the last word stays | Low | The choice read |
| `tax.rate.set` `tax/set-tax-rate.ts:16` | silent | A new rate closes whichever rate is open at the press | Medium: tax on quotes | The rate it replaces |
| `tax.composite.set` `tax/set-composite-rule.ts:21` | silent | As the rate | Medium | The rule it replaces |
| `admin.user.invite` `admin/invite-user.ts:20` | silent | Invited by a colleague meanwhile: only the link is sent again, and the roles typed are left aside | Low | The answer says so |
| `admin.user.two_factor.reset` `admin/two-factor-reset.ts:16` | silent | Reset and set up again since; the new app is taken off too | Low | The day it was set up, as read |

**`fix/fu-two-tabs`** (1, of which 1 given out)

| Command, on `main` | Answer | How it is met | At stake | Smallest mend |
|---|---|---|---|---|
| `admin.user.role.set` `admin/set-user-roles.ts:31` | overwrites, given out | All roles are written as the form held them | High: rights | The roles as read |

**`feat/vs-settings-work`** (10)

| Command, on `main` | Answer | How it is met | At stake | Smallest mend |
|---|---|---|---|---|
| `crm.score_rule.set` `crm/score-rules.ts:123` | overwrites | The whole list as the form held it | Medium: which lead comes first | The list as read |
| `crm.disposition.set` `crm/set-dispositions.ts:68` | overwrites | The whole list | Low | The list as read |
| `crm.stage.reorder` `crm/pipeline-settings.ts:377` | overwrites | The whole order | Low | `crm.pipeline.save` on the branch |
| `crm.stage.update` `crm/pipeline-settings.ts:315` | overwrites | The list of required fields | Low | `crm.pipeline.save` on the branch |
| `crm.source.set` `crm/ingest-sources.ts:139` | overwrites | Field map and consent sentence are written whole | Medium: the consent sentence of a form | The source as read |
| `crm.referral_partner.set` `crm/referrals.ts:30` | overwrites | The form saves every field | Low | The partner as read |
| `crm.commission_rule.set` `crm/referrals.ts:189` | silent | A new rule closes whichever is open at the press | Medium: commission | The rule it replaces |
| `documents.requirement.set` `documents/documents.ts:341` | overwrites | A change writes the whole row | Low | The row as read |
| `projects.template.publish` `projects/publish-template.ts:20` | overwrites | The next version is made from an older page's steps | Medium: every new project | The version read |
| `projects.checklist.publish` `projects/qc-checklist.ts:21` | overwrites | As the steps | Medium: quality checks | The version read |

**`feat/vs-settings-systems`** (3)

| Command, on `main` | Answer | How it is met | At stake | Smallest mend |
|---|---|---|---|---|
| `agents.config.set` `agents/config.ts:113` | overwrites | One setting, the last word stays | Low | `agents.settings.save` on the branch |
| `tally.connector.rotate` `tally/connectors.ts:192` | silent | A new key replaces the one a colleague has just made and is typing in | Medium: the office stops sending | The key's hint, as `tally.connector.retire_key` does |
| `privacy.contact.set` `privacy/contact.ts:14` | overwrites | Name and address as the form held them | Low | The contact as read |

**`fix/fu-erase-own`** (1, of which 1 given out)

| Command, on `main` | Answer | How it is met | At stake | Smallest mend |
|---|---|---|---|---|
| `privacy.request.erase` `privacy/requests.ts:442` | silent, given out | What is erased is as it is at the press | High | `PrivacySeenSchema`, on the branch |

**`feat/vs-customers`** (3)

| Command, on `main` | Answer | How it is met | At stake | Smallest mend |
|---|---|---|---|---|
| `crm.account.update` `crm/customer.ts:127` | overwrites | The command takes single fields, but the dialog sends every one | Medium: GSTIN, name | The dialog sends what was changed; the customer as read |
| `crm.contact.update` `crm/customer.ts:190` | overwrites | As the customer; numbers added and removed go by their own ids | Medium: which number is first | As the customer |
| `crm.site.upsert` `crm/customer.ts:449` | overwrites | As the customer (the field app has its own stamp) | Medium: where the visit goes | As the customer |

**`feat/vs-leads`** (4)

| Command, on `main` | Answer | How it is met | At stake | Smallest mend |
|---|---|---|---|---|
| `crm.opportunity.assign` `crm/assign-opportunity.ts:41` | silent | Two managers give one lead away; the second takes it from the first one's choice without being told | Medium: whose lead it is | The owner read |
| `crm.opportunity.stage.move` `crm/move-opportunity-stage.ts:33` | silent | Moved on by a colleague since; the lead goes back | Low | The stage read |
| `messaging.message.send` `messaging/send-message.ts:27` | silent | Two people answer one chat; and a template goes out in its wording of the press | Medium: what a customer reads | The chat's newest message, as `messaging.reply.send` does |
| `calls.call.dial` `calls/dial-call.ts:115` | silent | Without a chosen number, the call goes to the contact's first number at the press | Low | The input always names the number |

**`feat/vs-projects`** (4)

| Command, on `main` | Answer | How it is met | At stake | Smallest mend |
|---|---|---|---|---|
| `projects.project.assign` `projects/assign-project.ts:15` | overwrites | The whole team is written as the form held it | Medium: who works and is told | The team as read |
| `projects.subsidy.application.update` `projects/subsidy-flow.ts:599` | overwrites | Nine fields are written as the form held them | Medium: numbers and dates of the DISCOM | The application as read |
| `projects.subsidy.gate.approve` `projects/subsidy-gates.ts:222` | silent | Returned, changed and sent again since: the approval is of papers not read | Low: the load that is fixed | The day it was sent, as read |
| `documents.request.create` `documents/request.ts:69` | silent | The papers still missing are worked out at the press | Low: what a customer is asked for | The papers named |

**`feat/vs-visits`** (4)

| Command, on `main` | Answer | How it is met | At stake | Smallest mend |
|---|---|---|---|---|
| `projects.slot.confirm` `projects/schedule-slots.ts:158` | silent | The dialog shows day and engineer; both are changed meanwhile and the new ones are confirmed and told. **Tried, 11** | High: where the customer waits | Time, engineer and crew as read |
| `projects.slot.move` `projects/schedule-slots.ts:211` | overwrites | Moved by a colleague since; the older plan wins | Medium | The visit as read |
| `projects.slot.cancel` `projects/schedule-slots.ts:281` | silent | Read as proposed, confirmed or moved since | Low | The visit as read |
| `projects.crew.save` `projects/schedule-crews.ts:67` | overwrites | The whole crew as the form held it | Medium: who is sent | The crew as read |

**`feat/vs-assistants`** (4)

| Command, on `main` | Answer | How it is met | At stake | Smallest mend |
|---|---|---|---|---|
| `knowledge.playbook.approve` `knowledge/playbook.ts:204` | silent | "Staff and the assistants follow {title} as soon as you approve." Worded anew and checked again since, it is approved in words not read | Medium: what staff and assistants follow | The version of the words read |
| `knowledge.playbook.edit` `knowledge/playbook.ts:132` | overwrites | The form saves the whole rule | Medium | The rule as read |
| `knowledge.playbook.retire` `knowledge/playbook.ts:262` | silent | The rule was worded anew since | Low | The rule as read |
| `knowledge.transcript.correct` `knowledge/transcript.ts:97` | overwrites | The whole text as the page held it | Low | The text as read |

**`feat/vs-shell`** (1)

| Command, on `main` | Answer | How it is met | At stake | Smallest mend |
|---|---|---|---|---|
| `notifications.notice.read_all` `notifications/own.ts:62` | silent | Notices that came since the panel was read are marked read too | Low | The input names the newest one read |

#### 4. The shared helper
Three branches hold the same idea three times: `assertSettingAsRead()` with `ExpectedUpdatedAtSchema` (`feat/vs-settings-people`), `{seen, value}` pairs (`feat/vs-settings-systems`) and `PrivacySeenSchema` (`fix/fu-erase-own`); `main` has several more of its own (`expectedVersion`, `seenTotal`, `seenChanges`, `seenVisits`). One helper, in `packages/domain/src/command/as-read.ts`, called on the locked row:

```ts
assertAsRead(ctx, {
  seen,    // the facts the page showed, from the input
  now,     // the same facts, read again under the lock
  by,      // who changed the record last, and when (`updated_by`, `updated_at`)
  reason,  // its sentence in the catalogue
}): Promise<void>
```

- **It compares facts, not only a time.** A form sends the fields it was filled with, a question the figures it named, and a long list a fingerprint. `updatedAt` alone is enough for a form over one row, but it stays still when only a child row changes (a price in a list, a picked quantity), and it moves when a worker touches the row.
- **The refusal** is a `conflict` with `changed` (the names of the facts that differ), `by` and `at`, and `now`, shaped by the screen's own DTO, so a cost or a rate never reaches a person who may not read it. `by` is a name only where the page shows names already.
- **The screen** keeps what was typed, shows the record as it is now, and asks again. `apps/web/src/actions/result.ts` passes on only a few details of a refusal today, so it needs one more, and `packages/ui`'s question dialog a place to show it.
- **Contracts:** `ExpectedUpdatedAtSchema` moves from `hr/people.ts` to a shared file. The new field is required of a person and left out by the assistants and workers that call the same command.
- **It settles 66 of the 75 open rows.** Of these, `crm.stage.reorder`, `crm.stage.update` and `agents.config.set` are mended on their branches already. The other 9 need their own: `sales.quote.send`, `inventory.stock.adjust`, `admin.user.invite`, `admin.user.two_factor.reset`, `calls.call.dial`, `messaging.message.send`, `notifications.notice.read_all`, `procurement.po.send`, `imports.job.rollback`.
- **The 22 given out** can keep what they have, and move to the helper when next touched.

#### 5. The mends by slice, in the order I would take them
1. **The helper first**, in this branch or in `feat/vs-prices`: every slice below waits for it.
2. `feat/vs-prices`: the approval, dealer terms, kits; then archive, items, curves.
3. `feat/vs-sales`: the release of a hold, the cancelled order; then the accepted quote.
4. `feat/vs-buying`: the order's lines and the cancelled order, and in the audit trail the quantities before and after and that a rate changed (never the rate); then the vendor's rows.
5. `feat/vs-stock`: the posted count, the ready dispatch, the adjustment. The branch's mended count screen does not cover the first.
6. `feat/vs-settings`: the bank account; then tax, channels, templates, callers' profiles.
7. `feat/vs-visits`: confirm and move; then crews.
8. `feat/vs-customers`, `feat/vs-leads`, `feat/vs-projects`, `feat/vs-settings-work`, `feat/vs-settings-systems`, `feat/vs-people-hr`, `feat/vs-assistants` and `feat/vs-shell`: their rows, none of them high.
9. `feat/vs-settings-people`, given out: `hr.incentive.rule.archive` is still open there.

#### 6. The safe commands
**The input names everything the effect depends on**, or carries the state that was read (84): `org.channel.archive`, `org.channel.restore`, `crm.lead.qualification.set`, `crm.source.archive`, `crm.ingest_key.revoke`, `crm.caller_profile.set_presence`, `crm.caller_profile.set_dial_phone`, `crm.lead.reassign_all`, `crm.pipeline.update`, `crm.duplicate.dismiss`, `crm.customer.merge`, `crm.customer.unmerge`, `crm.lead.merge`, `crm.tag.archive`, `crm.lead.tag`, `crm.lead.untag`, `crm.consent.record`, `crm.consent.withdraw`, `calls.recording.play`, `messaging.voice_note.play`, `voice.stop.set`, `inventory.hub.archive`, `inventory.bin.archive`, `inventory.stock.transfer`, `inventory.stock.reverse`, `inventory.serial.dcr_certificate.set`, `inventory.label.print`, `inventory.label.reprint`, `catalogue.item.archive`, `catalogue.kit.archive`, `admin.team.rename`, `admin.team.archive`, `admin.role.permissions.set`, `admin.user.suspend`, `admin.user.reactivate`, `admin.session.revoke`, `admin.user.lock.clear`, `profile.theme.set`, `profile.contrast.set`, `profile.session.end`, `profile.phone.sign_out`, `profile.view.delete`, `sales.target.set`, `agents.killswitch.set`, `knowledge.file.archive`, `knowledge.file.view`, `knowledge.ask.delete`, `notifications.notice.read`, `notifications.preferences.set`, `notifications.push.subscribe`, `notifications.push.unsubscribe`, `procurement.vendor.archive`, `documents.document.unfile`, `documents.document.view`, `documents.trial.set`, `documents.intake.view`, `tally.connector.map`, `tally.connector.unmap`, `tally.connector.retire_key`, `tally.connector.revoke`, `tally.release.publish`, `procurement.po.approve`, `procurement.po.pdf.request`, `procurement.reorder_rule.remove`, `hr.employee.deactivate`, `finance.recon.unlink`, `finance.stock_valuation.revise`, `projects.project.complete`, `projects.project.cancel`, `projects.subsidy.credit`, `projects.subsidy.cancel`, `admin.flag.set`, `field.device.revoke`, `crm.loan.gates.waive`, `crm.lender.update`, `projects.qc.submit`, `hr.attendance.review`, `projects.unavailability.remove`, `projects.survey.save`, `projects.survey.photo.add`, `projects.survey.photo.remove`, `projects.sla.dismiss`, `hr.salary_sheet.download`, `agents.promotion.signoff`.

**It adds something of its own** (70): `crm.ingest_key.create`, `crm.lead.create`, `crm.stage.create`, `crm.referral_partner.create`, `crm.sizing.record`, `crm.task.create`, `crm.tag.create`, `crm.note.add`, `calls.call.log`, `voice.session.start`, `pricing.list.create`, `catalogue.item.create`, `inventory.hub.create`, `inventory.bin.create`, `inventory.count.start`, `inventory.warranty.raise`, `inventory.return.create`, `inventory.surplus.log`, `inventory.report.export`, `catalogue.kit.create`, `admin.team.create`, `profile.view.save`, `imports.job.create`, `files.upload.begin`, `files.upload.complete`, `files.file.recheck`, `print.proof.request`, `sales.quote.create`, `sales.quote.requote`, `sales.order.create`, `sales.dealer_outstanding.record`, `agents.brief.request`, `calls.transcript.retry`, `knowledge.file.add`, `knowledge.file.reindex`, `knowledge.playbook.draft`, `knowledge.playbook.draft_from_file`, `crm.enquiry.take`, `procurement.vendor.create`, `procurement.quote.record`, `documents.document.file`, `tally.connector.register`, `tally.company.read_again`, `procurement.po.create`, `hr.employee.create`, `hr.leave.request`, `hr.leave.adjust`, `finance.ageing.export`, `projects.project.create`, `crm.loan.create`, `crm.lender.create`, `projects.cost.add`, `hr.attendance.check_in`, `finance.expense.claim.create`, `hr.regularisation.request`, `finance.expense.reimbursement.export`, `projects.slot.propose`, `projects.visit.book`, `projects.unavailability.record`, `help.feedback.submit`, `help.guide.request`, `privacy.request.log`, `privacy.incident.record`, `privacy.incident.note`, `projects.subsidy.open`, `projects.subsidy.pack.prepare`, `reports.report.export`, `projects.handover.kit.prepare`, `projects.cmc.renew`, `imports.job.preview`.

**The state machine, or the command's own check, refuses the moved record** in words that say so (87): `messaging.thread.hand_off`, `messaging.thread.return_to_assistant`, `crm.opportunity.nurture`, `crm.opportunity.reopen`, `crm.opportunity.win`, `crm.opportunity.lose`, `crm.stage.archive`, `crm.task.complete`, `crm.task.reschedule`, `crm.task.cancel`, `voice.command.confirm`, `voice.command.discard`, `inventory.count.recount`, `inventory.count.submit`, `inventory.warranty.identify_serial`, `inventory.warranty.reject`, `inventory.warranty.replace`, `inventory.warranty.rma_raise`, `inventory.warranty.settle`, `inventory.reservation.extend`, `inventory.reservation.release`, `inventory.reservation.move`, `inventory.dispatch.create`, `inventory.dispatch.pick`, `inventory.dispatch.eway_record`, `inventory.dispatch.depart`, `inventory.dispatch.deliver`, `inventory.return.dispose`, `inventory.return.cancel`, `inventory.surplus.reuse`, `inventory.surplus.scrap`, `integrations.dlq.replay`, `webhooks.event.replay`, `sales.order.confirm`, `agents.inbox.approve`, `agents.inbox.edit`, `agents.inbox.reject`, `agents.inbox.dismiss`, `knowledge.playbook.resolve_conflict`, `agents.inbox.complete`, `procurement.quote.withdraw`, `documents.intake.file`, `documents.intake.reject`, `tally.snapshot.confirm`, `procurement.po.close`, `procurement.grn.reverse`, `hr.leave.approve`, `hr.leave.reject`, `hr.leave.cancel`, `finance.proforma.issue`, `finance.proforma.cancel`, `projects.milestone.complete`, `projects.project.hold`, `projects.project.resume`, `crm.loan.sanction`, `crm.loan.disburse`, `projects.qc.signoff`, `projects.qc.reject`, `projects.cost.reverse`, `finance.expense.claim.submit`, `hr.regularisation.approve`, `hr.regularisation.reject`, `hr.regularisation.cancel`, `finance.expense.claim.manager_approve`, `finance.expense.claim.accounts_approve`, `finance.expense.claim.reject`, `projects.slot.done`, `privacy.request.start`, `privacy.request.answer`, `privacy.request.refuse`, `privacy.request.export`, `privacy.incident.notify`, `privacy.incident.close`, `projects.subsidy.load.enhance`, `projects.subsidy.survey.complete`, `projects.subsidy.load.sanction`, `projects.subsidy.agreement.sign`, `projects.subsidy.material.deliver`, `projects.subsidy.installation.complete`, `projects.subsidy.qc.signoff`, `projects.subsidy.gate.submit`, `projects.subsidy.gate.resubmit`, `projects.subsidy.gate.reject`, `projects.survey.submit`, `projects.handover.sign`, `inventory.dispatch.arrive`, `hr.incentive.cancel`.

Four that look unsafe and are not: `crm.lead.reassign_all` says *every open lead* and answers how many moved; `crm.customer.merge` and `crm.lead.merge` say that what the person can't see moves too; `sales.order.confirm` checks the credit again and answers *held*. My first list, pushed in the middle of the day, had the first two as silent.

#### 7. Not tried, and not sure
- No screen was opened in a browser: what a page asks is read from its code and `en.json`.
- The suites, lint, typecheck and journeys were not run: no code is changed. The try files ran alone through the lock, 11 of 11 passed; the first run had two mistakes of mine in the set-up.
- For a safe command only the one reason is given. I read the handlers, not each definer to the end, and `reports.report.export` by its contract only.
- A visit confirmed, and a price list approved, were followed as far as the event in the outbox, not to the message or the quote.
- The slot's database (54331) is now migrated, seeded and holds the rows of the tries. A builder who runs journeys here needs a fresh one.

#### 8. For the lead
1. Is the helper built here first, and do the slices take their rows after it?
2. The audit row of `procurement.po.update` does not say that a quantity or a rate changed: its before and after hold the number of lines, its input the quantities sent, and no rate is kept on purpose. I put it with `feat/vs-buying`; it is a fault of its own.
3. Assumption: a command that only sets one value, where the last word stays, is a row marked low when the older value was on the page, and safe when the press names the whole effect (a switch, a target).

### 24-12-2026, the lead: rows for the list

- `crm.opportunity.stage.move`: a page read before the lead moved on sends it back without a word (review 2 of `feat/vs-leads`, D7).
- `projects.project.assign`, `projects.subsidy.application.update` and the gate's answer: given out to `feat/vs-projects`.
- `crm.disposition.set`, `crm.score_rule.set`, `projects.template.publish`, `projects.checklist.publish`, `documents.requirement.set`: given out to `feat/vs-settings-work`.

### 24-12-2026, seat 9: the figures with the lead's rows
The report above was written before the lead's rows were read. With them 30 of the 97 rows are given out and 67 are open, of which the helper settles 58. `crm.opportunity.stage.move` is in the list, marked low there; the lead's row comes from a review and weighs it higher.

### 24-12-2026, the lead: the early check is approved, and how it is closed

The most valuable list of this push. **The answers:**

1. **The helper is built here, first,** as section 4 draws it: `packages/domain/src/command/as-read.ts`, facts and not only a time, the refusal with who, when and what, `now` through the screen's own DTO. With it `actions/result.ts` and one place in the kit's question that shows what changed. Report `report: fu-read-then-done helper` as soon as it stands with its tests: it merges at once.
2. **Then the command side of all 75 here,** by one hand, the high ones first, in the order of section 5: each command takes `seen` and refuses a difference under its lock, with the two-connection test of the eleven you tried. Until every screen sends it, `seen` may be left out by a screen named in one list of the tests (command, screen, the branch that takes it off); an assistant and a worker leave it out for good and say so there. A new command that a person starts and that is not on your safe list fails that test until somebody decides.
3. **The screens:** the slices with high rows (`vs-prices`, `vs-sales`, `vs-buying`, `vs-stock`, `vs-visits`, `vs-settings`) wire theirs in their fix round, from this branch; the rest is one last round here once the areas are on `main`. Then the list is empty and `seen` is required of a person.
4. **`procurement.po.update`:** the trail says that a quantity changed, from what to what, and that a rate changed, never the rate. Here.
5. **The nine of their own** as you put them, here too.

### 24-12-2026, seat 9: the helper (answer 1)

**What stands.** `main` (f5185a817) is in. No migration, no command of the registry and no screen but `/design` changes.

| Part | Where |
|---|---|
| The check, `assertAsRead()`, and `markOf()` for facts too long to send back | `packages/domain/src/command/as-read.ts` |
| `ExpectedUpdatedAtSchema`, `AsReadChange`, `AsReadBy` | `packages/contracts/src/as-read.ts` |
| The answer's `asRead`, let through only of a `conflict` and only whole, by the strict schema | `apps/web/src/actions/result.ts`, `components/screens/use-command.ts` |
| What a page sends and says, `useAsRead()` | `apps/web/src/components/screens/use-as-read.ts`, words in `common.changed`, `errors.changed_since_read` |
| The notice, in a question (`changed` of `Question`) or a form | `packages/ui/src/changed-facts.tsx`, shown on `/design?view=more` |
| The recipe for the areas | AGENTS §5, "What the page showed"; the notice's row in design system §6 |

```ts
assertAsRead(ctx, { seen, now, dto, by: { id, at }, reason? }): Promise<void>
// refuses: conflict, { reason: 'changed_since_read', asRead: { changed: string[], by, at, now } }
```

**How it decides**
- `seen` and `now` both pass the page's DTO for this caller. A fact outside it is neither compared, named nor given back, so a rate that changed alone is not told to a person without the rates, and a guessed one gets the same answer as a wrong one.
- `10`, `"10"` and `"10.000"` are one quantity, read as text and never as a float; an instant is one in any zone; null and a value left out are one; a list keeps its order unless its DTO sorts it. A fact the press did not send is not compared.
- `by` is a person by name, `self`, `assistant`, `system` or null. It is who saved the record last, which need not be who changed the fact named, so the sentence is "Last changed (when) by (whom)."
- `now` holds every fact sent, as a valid `seen` of the next press.

**The real use:** a test command only (`test.po.note`, `packages/domain/tests/commands/as-read.test.ts`), on a draft purchase order, changed by the real `procurement.po.update`. A command of the registry would have been one of the 75, and those come next.

**The three branches** can move without sending anything else (tests in `as-read.test.ts`): `vs-settings-people` with a DTO of `updatedAt` alone and its own `reason`; `vs-settings-systems` with cap and autonomies, where none and null are one; `fu-erase-own` with its version and choices, sorted by the DTO. `ExpectedUpdatedAtSchema` is on no `main`, only on `vs-settings-people`: when `main` is taken in there, `hr/people.ts` keeps its import by `export { ExpectedUpdatedAtSchema } from '../as-read'` in place of its own line; two different ones under one name would not compile.

**What will clash**
- **`feat/vs-settings-work` has built a second helper** for the same idea, `changedMeanwhile()` with `lockSetting()`: `details.changed` names things of a list by name (added, removed, changed, order), and who changed which from the audit trail. The two live beside each other, since mine is under `details.asRead`; the one-line conflict is in `packages/contracts/src/index.ts`. **For the lead:** keep both, a list of named things there and the facts of a record here, or let that one speak through `ChangedFacts` later. Its AGENTS line and this recipe should then name each other.
- New conflicts against today's branches, by a trial merge: `result.ts` with `vs-people`, `vs-people-hr` and `vs-stock`, `use-command.ts` with the first two (one more field beside theirs: keep both); `question.tsx`, the design system and `en.json` with `fu-early-press`. The others show none beyond what they have with `main` already.
- `design-more.png` of the three projects needs new Linux pictures (one shelf more). The seat does not run Docker.

**Tests added:** contracts 9; domain 40 without a database and 12 on real Postgres, with the change saved before the press and still open during it, a role without the rates, the audit row, the key sent again; web 10 for the hook and 1 for the answer; kit 2; one journey in three projects (focus, name and description, typed text kept, axe, 320 and 430 px at normal and double text).

**The audit input, looked at again** for the ten: `pricing.list.approve` records only the list's id, so "no price in the trail" stands; the credit release holds reason and ids, `dispatch.ready` no quantity, `slot.confirm` no time. With `seen` in the input the trail will hold what the person had read, but for what `auditInput` leaves out.

**Decided here, for the lead to overrule:** the notice takes the focus and is no alert as well, so it is read once, and a hurried Enter confirms nothing; after a refusal the next press agrees to what the notice says; `seen` that does not fit the DTO is `validation_failed`, a record that does not fit is `internal`, both without a value in the message; text that reads as a number is compared as one, so a clause `1.10` needs a letter before it in its DTO.

**Checks**
- **Fresh database needed.** The full `pnpm test:security` was green on 3bcc45786, before `main` at f5185a817 was merged: db 3,963, domain 3,642, web 908 with 3 skipped. It was the first full run of a database that this slice's own test file and one start of the suite, stopped after 43 seconds, had used before.
- **On the merged code it is not green.** It ran again on the same database, used by then by that run and by the journeys' seed: db 1 test failed and 1 file stopped (3,940 passed, 22 skipped), domain 13 failed (3,634 passed), the web part not run. I hold each for a leftover. That is a judgement and not shown by a clean run: CI has to show it before the merge.

| File | Failed | Why I hold it for a leftover |
|---|---|---|
| `packages/db/tests/security/fail-closed.test.ts` | 1 | 38 assistants for 6. Looked up: the 32 others are test ones made during the first run, 12:12 to 12:21 |
| `packages/db/tests/security/lead-anonymise.test.ts` | the file stopped | It clears its price list of the first run. Looked up: three quotes of the journeys' seed refer to that list |
| `packages/domain/tests/commands/import-vendors.test.ts` | 2 | It finds more vendors of one name than its own, and an item code that is there already |
| `packages/domain/tests/queries/shadow-pack.test.ts` | 8 | Counts too high: 233 for 120, 9 for 7, one draft twice |
| `packages/domain/tests/queries/team-lead-across.test.ts` | 1 | 100 for 126: it looks as if the list's limit of 100 is full. Not looked up |
| `packages/domain/tests/queries/inbox-rights.test.ts` | 1 | The draft is not among the first 100 of the inbox. Not looked up |
| `packages/domain/tests/commands/leave-withdrawal.test.ts` | 1 | The new person's leave is not on the schedule board. The weakest: I have no evidence beyond the used database |

- **The design journeys are not green:** `e2e/design.spec.ts`, 119 passed and 9 failed, the same three in each of the three projects. All nine are a picture comparison alone; no step failed, and the steps after each picture ran. `design-more.png` is taller by the new shelf and needs new pictures. `design-parts.png` and `design-form.png` have their size and differ in 1 % of the pixels; nothing of this slice is on those two, and I take it for the letters as this machine draws them, outside the Linux image. No other journey was run.
- Green on the merged code: `pnpm typecheck`; `pnpm lint`; `pnpm format:check`; `pnpm copy-lint`; `pnpm test` (contracts 391, domain 4,495, db 249, kit 255, web 3,476 with 1 skipped, and the rest); `pnpm build`; `js-budget`, 139 pages within their limits, none raised.
- `check-doc-links.py`, before the merge: one bad link, in `fu-label-files.md`, not of this slice.

**Left out of the next lane:** the six rows of the price area. The builder of `feat/vs-prices` builds both their command and their screen in its last round, on this helper.

**Not done:** answers 2 to 5. No page but `/design` uses the notice yet, so it is tried with the kit's words and not on a real screen. Skill loaded: `vercel-react-best-practices`.

### 24-12-2026, the lead: the helper is accepted, and what comes next

Exactly the shape it needs: facts through the reader's own DTO, so nobody learns a rate from a refusal. **Decisions:** both helpers stay, `changedMeanwhile()` for lists of named things (`feat/vs-settings-work`), this one for the facts of a record; AGENTS §5 names both, with one sentence for which is when. The three choices left to overrule stand. A clean run of the suites is GitHub's, at the join; the pictures are the lead's.

**The command side of the 75 now,** the high ones first, without the six of the prices: on this branch, in commits by area, each with its two-connection test, and the list in the tests of the screens that do not send it yet. `report: fu-read-then-done commands` when the high ones stand (they merge then), and `done` for the rest. Seat 15 reviews the helper meanwhile.

### 24-12-2026, the lead: the review of the helper, taken whole

**The helper first, before one more command is built on it: `report: fu-read-then-done helper mends`, a push of its own.** H1, M1 to M5 and L1 to L7 by the reviewer's mends, each with the reviewer's case as its test. What needed a word:

- **H1.** `seen` moves on only for a fact the notice shows with its value now. One it can only name keeps the page's own, the press stays refused, and the notice says to open the page again. Its button does that and keeps what was typed where the form can.
- **M1.** The notice and what the press sends come from one place, always. A question's own words that name a fact are made from it too.
- **M2.** `by` comes from the newest row that `now` was read from; where a child row has no such columns, neither a name nor a time is said. Saying nothing is better than naming the wrong person.
- **M4.** No optional fact. A `seen` with no fact in it is refused, as `conflict` (L1), so the person is told to open the page again, not that a detail is missing.
- **M5.** Built as `STRICT_AUDIT_FIELDS` is: outside production the runner fails a command that takes `seen` and never checked it.
- **L6.** A refused row keeps nothing of `seen`.
- **The 12 faults not tried** are tried with the mends, so each has the test that catches it.

What the commands built so far took from the old recipe is brought along in the same round. Seat 15 looks at the mends alone, then the helper merges by itself, and the areas take it from `main`.

### 24-12-2026, seat 9: the mends of the helper

H1, M1 to M5 and L1 to L7 are mended, each with the reviewer's case as its test, and `AGENTS.md` §5 follows with both helpers named. **Ready for seat 15's look. Fresh database needed** for a full `pnpm test:security`, which I leave to GitHub. The commands of the high rows are not on this branch; they wait on the session's own branch.

#### What changed

| | The mend | Where |
|---|---|---|
| H1 | `useAsRead()` takes the words of the facts. `seen` takes the value now only of a fact the notice shows; one it can only name keeps the page's own, so that press is refused again and again, and the notice says "Open this page again to read what is new, then decide." with a button that does it | `use-as-read.ts`, `changed-facts.tsx`, `en.json` |
| M1 | `seen` and the notice come from one record. It stands until the page is read again or the press passes, also when a later press fails for another reason, whose sentence then stands beside it (`otherFailure`). The recipe has a question's own words made from `seen`; `/design` shows it | `use-as-read.ts` |
| M2 | `lastChangeOf([row, ...lines])` gives the newest of the rows; a row that nobody has changed since is its maker's. `{}` where a row keeps no such columns, or can be removed without a trace | `as-read.ts` |
| M3 | Before it compares, the helper sends its own answer through the DTO once more: one that does not mean the same is `internal`, at the command's first call. The comment puts the letter on in the query and in `now` | `as-read.ts` |
| M4 | A `Set`, a `Map` or an object of a class is `internal`. A `seen` with no fact, or without one that this caller now reads, is refused with `conflict` | `as-read.ts` |
| M5 | Outside production the runner fails a command that was sent `seen` and answered without checking it; a command it runs inside does not free it | `run-command.ts`, `context.ts` |
| L1 | A `seen` that does not fit is `conflict` and its sentence, "Refresh the page and try again." | `as-read.ts` |
| L2 | A name that is no fact, a value that is not JSON and a time that is none are `internal` at the first call, before anything is compared | `as-read.ts` |
| L3, L4 | "you", and "What you read" | `en.json` |
| L5, L7 | In the recipe, steps 2 and 3 | `AGENTS.md` |
| L6 | A refused row keeps nothing of `seen`; the recipe names people's own words too | `redact.ts` |

#### The tests
- **Unit:** the helper 56, the hook 13, the runner, the redaction, the kit and `use-command`, whose hand-over of `asRead` nothing had held.
- **On Postgres:** `tests/commands/as-read.test.ts`, 15 passed. New: a price of a list changed alone names its changer and time and not the list's; a first price names its maker; a command that says nothing of its audit input keeps nothing of `seen` in a refused row.
- **Faults put in one at a time and taken out:** 30, and 30 caught: 2 in `result.ts`, 1 in `use-command.ts`, 7 in the hook, 5 in the kit, 2 in the contract, 10 in the helper, 2 in the runner, 1 in the redaction. Two of the kit's (the notice does not take the focus; it is not made anew at a second refusal) are held by the journeys, each on a build of its own. The reviewer's twelve are among them, by my reading of which twelve he meant, since the review names only the files.
- **A journey of its own** on `/design`: a question that can only name what changed is refused twice, is read out twice, and its button opens the page again. It found one fault of mine: at 320 px with text at 200 % the button's words did not fit. Mended with the kit's `roomForButtons`.

#### What a caller has to change
**`feat/vs-prices`**, which has six rows on the helper at 3d0ad48d4:
1. The words go into the hook: `useAsRead(opened, failure, { <fact>: { label, show } })`. `changed` is then the notice itself and no function; `const told = changed({ … })` becomes `changed`. Six places: `curve-form.tsx`, `item-form.tsx` (`useItemFacts()` as the third argument), `kit-form.tsx`, `credit-forms.tsx`, and the two questions of `sheet-actions.tsx`.
2. Where the failure's own sentence is shown only while there is no notice (`told === undefined ? failure : undefined`), take `otherFailure`: the notice now stays when a later press fails for another reason, and that sentence belongs beside it.
3. `assertDraftAsRead()` returns before it checks for a person who may not read prices. A press that sends `seen` then fails outside production (M5). Give such a person `z.object({})` as the DTO, which refuses with "Refresh the page", or send no `seen`.
4. `by` can stay in all six: a kit's lines, a curve and an approval already name the row that changed.
5. Words: "What you read" in place of "When you opened it", and "you". Its journey of `/design` takes this branch's.
6. `seen` that lacks a fact is now a `conflict`, not `validation_failed`. No DTO of its six has an optional fact or a transform that is not the same twice, by reading.

**`feat/vs-buying`** (`procurement.grn.post`): nothing in the command, by reading. Its screen reads `asRead` itself: H1 holds there too, by hand. **`fix/fu-field-server`** (`finance.expense.claim.update`): the check stands behind `!sameSpends(…)`, so a press with the same spends fails outside production; call `assertAsRead()` always, or `ctx.heldToPage()` where the spends are the same. **`fix/fu-erase-own`** (`privacy.request.erase`): it takes `seen` and compares in its own way; one line, `ctx.heldToPage?.()`, after that comparison, or the runner fails it. The two last will be red at their join without it.

#### What my commands of the high rows need, when I take them up again
They are not on this branch, so nothing of the old recipe could be brought along here.
- `sales.credit.release` and `inventory.stock.adjust`: the check stands behind the permission to read the facts, so a `seen` from a person without it fails outside production. It has to run always, with a DTO of nothing for them.
- `inventory.dispatch.ready`: `by` is the newest pick; to look at whether a pick can be put back without a row, and `{}` if so.
- `procurement.po.update`, `procurement.po.cancel`, `inventory.count.post`, `sales.order.cancel`, `org.entity.update`, `projects.slot.confirm`: by reading, the row they name is the row that changed, and every fact is there. Their tests on two connections say the rest, run on this helper.
- The list test already asks what M5 cannot see, that a command on no list is decided on.

#### Decided without the brief
1. The button loads the page anew (`window.location.reload()`), which is right for every page; a form that can do it and keep what was typed gives its own way as the hook's fourth argument. No form does yet, so a reason half written in a question is lost by it.
2. A fact the notice has no words for counts as one it can only name.
3. A fact of the DTO that `seen` lacks is refused also when the DTO has it as optional by mistake.
4. In production M5 writes and says nothing, as `STRICT_AUDIT_FIELDS`.
5. L6 leaves out the key `seen` whole, not "removed". The database's own function for old rows is unchanged: no row before this helper has one.

#### Checks
Each through the lock, on the code of this push.
- Green: `pnpm typecheck`; `pnpm lint`; `pnpm format:check`; `pnpm copy-lint`; `pnpm build`; `js-budget`, 139 pages within their limits, none raised; the unit tests (contracts 391, domain 4,526, db 249, kit 256, web 3,502 with 1 skipped, and the rest).
- In the first run of the unit tests one failed on its time limit under load, `serial-pattern.test.ts` of the contracts (106 ms for 50); alone and in the second whole run it passed.
- `/design`: the eight journeys of its questions in the three projects, 24 passed, with the keyboard and axe. I looked at both notices at 1280, 400 and 320 px, light and dark. No journey seed was run: one person was made on 54331 to sign in with, by a script that is not kept.
- Not run: `pnpm test:security` whole, any other journey, the Linux pictures. `design-more.png` needs new ones (it did before; the shelf has one more button).
- No skill was loaded: the brief names none.

### 25-12-2026, the lead: the review's findings, ruled

It may merge. Before the pull request, here: **3, 4, 5** as the review proposes (one line and one assertion each, seen to fail) and **8** with the lock by name. **1** and **7** go to `feat/vs-buying` with its form, **2** to whoever joins `feat/vs-settings` with this. **6** is noted for the areas that make `seen` required. Then lint, types, the unit tests and the suites touched, and `report: fu-as-read-a ready`; no further review.
### 25-12-2026, the lead: the review of part two, ruled

It may merge after one round. **M1** first: an answer waits for the chat's own turn and is held to the newest message the page showed, whoever wrote it; one that came later is said, with what was typed kept. **L1** (nobody is named when it was somebody else's change), **L2** (marks what was shown, by the notices' own ids or their moment and id), **L3, L4, L5** and the eleven assertions of **L6**, as the review proposes, each seen to fail. Take `main` in (#493, #494; the one conflict in `privacy.test.ts` keeps both). Then the unit tests, the suites touched, and `report: fu-as-read-b ready`; no further review.

The "six failing cases" were the lead's mistake: they belong to `feat/vs-insight`, which explained and mended them.

### 25-12-2026, seat 9 (lane 1115): the mends of part two

In a cloud session's worktree. `main` is taken in at dc077ccf3 (#493, #494) by one merge commit; `privacy.test.ts` keeps both sides.

#### Each point

| Point | What it does now | Its test |
|---|---|---|
| **M1** | A chat is held to the message that **arrived last**, whoever wrote it, by the greatest id. One that WhatsApp brings late is told, with the time it came; nobody is named for a customer's | `messaging.test.ts`: "Do not come today.", dated a minute before the reply on the page; and the ids of a chat in the order of arrival |
| **L1** | A dial refused for another number names nobody and no time | `click-to-dial.test.ts` |
| **L2** | "Mark all as read" takes `seenNotices { ids, more }`: it marks those the panel drew, by id, and with `more` those older than all of them | `notifications.test.ts`: a notice dated before the newest one shown, that came after |
| **L3** | DATABASE names the three advisory locks, at `commission_rules`, `tally_connectors` and `privacy_contacts` | |
| **L4** | The web action's new key holds `seen` | `apps/web/tests/actions.test.ts` |
| **L5** | The comment in `place-dial.ts` says that a dial refused there leaves no `failed` row | |
| **L6** | The code is as it was | Eleven assertions, in the suites of the seven commands |

#### Which id the Leads page sends

`newestMessageId` is the **greatest id, compared as text, of all the messages of the chat the page has read**, of either side, and null where there are none. It is not the first of `messages`: that list goes by `createdAt`, which for a customer's message is WhatsApp's own time. The contract says so at `ChatAsRead`. A late message that stands below the page's first 30 is told once, and the next press passes with what it was told.

#### How far the ids keep the order of arrival

- **A customer's message and a person's answer:** always but for two in the same millisecond. Both ids are made by the database's clock while the chat's row is locked. A person's answer had its id from the app's clock before; `queueWhatsAppMessage()` takes it from the database now (`app.uuid_v7()`), so two machines' clocks cannot turn the order round. In one millisecond the rest of an id is chance; but the second is made only after the first has been committed.
- **A message the platform sends by itself** (an update on an order, a reminder, papers asked for) has its id made as its function starts, before it waits for the chat. If it waits for an answer being sent, its id is the older one, and a page that shows that answer and not the update is not told of the update. It is the platform's own words, never the customer's. To close that too, seven functions of the database would make their id after the lock: a migration, so not done here.

#### Seen to fail

One fault at a time, put in, run and taken back: 16 faults, each found by its case and by no other: the newest by `createdAt`; the contact's last saver named; notices marked up to the newest shown, and the older ones not marked; `seen` dropped in the web action; and the eleven of L6 (an older giver named, the sheet's mark made of one page, `archived` not compared, the template's label not compared, the chat's last writer named for a template, `seen` kept in the trail for a contact, a site and a sheet, the amount kept for the incentives, and the turn taken out of `retire_key` and of `revoke`).

#### Decided without the brief

- **L2:** the ids alone would leave the older notices of a long list unread under a button that says "all". So the panel also says whether more follow, and those older than all it drew are marked. At most 500 ids: of a longer list the newest, with `more`.
- **M1:** the refusal gives the time the message arrived, out of its id. Its `createdAt` can lie before the page was opened.
- The query asks for the newest id as text, so that the planner reads the chat's own messages and not the key of every chat: with 60,000 messages, 501 of them in the chat, 0.3 ms through `(thread_id, created_at, id)`; ordered by the id itself the planner walked the primary key past 59,000 others, 9.9 ms.

#### Checks

Each through the lock, on 25-12-2026, on this lane's database (54333), new at the start.

- **The suites touched,** 14 of the domain in one go: `messaging`, `click-to-dial`, `notifications`, `opportunity`, `schedule`, `salary-sheets`, `incentives`, `customer-edits`, `tally`, `privacy`, `shared-erasure`, `joined-erasure`, `privacy-coverage` and `reader-parity`: 504 passed; `apps/web/tests/actions.test.ts`: 49 passed. After it one line of `incentives.test.ts` changed (its trail is read right on a used database too): 45 passed, and its fault was put in again and found.
- **Unit tests:** contracts 392, db 249, domain 4,584, web 3,801 with 1 skipped; no failure.
- **Green too:** `pnpm typecheck` (12 of 12), `pnpm lint` (whole), `pnpm format:check`, `pnpm copy-lint`. `pnpm db:generate`: nothing to migrate. `pnpm db:docs` wrote the three lines of L3 into the data dictionary.
- **Of `main`'s new code** I looked at what no conflict shows: `privacy.request.erase` has its own `seen` and tells the runner that it checked it; its version is among the examples of `unmasked-fields.test.ts`; the new notice kind and the new reads clash with nothing here.
- **Not run:** `pnpm test:security` whole (not asked for), the other unit tests, build, `js-budget`, journeys and pictures, since no screen changes.

## Review

### Review, the helper (seat 15, lane 977)

Judged at 3d0ad48d4 (the helper's files are the same on today's branch). `main` has none of this, so every finding is the helper's or its recipe's. *Confirmed* means run by me: the helper on 54331 with the app's own roles and real second connections, or the hook mounted.

#### High

**H1. A press after a refusal agrees to facts that nobody was shown.** *Confirmed.* `apps/web/src/components/screens/use-as-read.ts:48-54`; AGENTS §5, "What the page showed", steps 4 and 6, and its last line.
- **What happens:** `seen` takes every value of `asRead.now`, also of a fact the notice only names (no `show`: a `markOf()`, `ExpectedUpdatedAtSchema`). The notice says "Prices" and "Read what is new, then press the button again", there is nothing to read, and the next press passes.
- **Tried:** an approval of a price list held by `markOf(prices)`. A colleague sets one price from 100.00 to 1.00. Press 1 is refused with `changed: ['prices']`; press 2, sent as the hook sends it, approves the list. The price stood on no screen. The same with a form that sends the time alone, as the recipe allows: the second *Save* writes the whole form over the colleague's change, and the person was told only that there was one.
- **Smallest mend:** the hook takes `words` as its third argument and moves `seen` on only for facts with a `show`; one without keeps the page's value, so the press stays refused until the page is read again. The notice then ends with another sentence ("Open this page again to read it, then decide."), and its test covers a refusal of a mark alone. Until then no command should go by a mark or by the time alone.

#### Medium

**M1. The notice can say one figure while the press sends another.** *Confirmed on the hook.* `use-as-read.ts:54-73`.
- After a refusal (was 10, now 60) the page is read again and holds 70: a `router.refresh()` of another panel does it. `seen` is then the page's 70, but `changed()` still answers "Now 60". The person reads 60, presses, and 70 goes through without a word.
- The other way round, a refusal followed by any other failure (`connection_lost`) takes the notice away while `seen` stays 60; the question's own words, made from the page, say 10 again. The hook's test pins this as wanted ("does not bring the old facts back").
- **Mend:** `changed()` answers nothing once `last.page !== pageNow`, and it goes by `last`, not by `failure`, so it stays until the page is read again or the press passes. Recipe step 6: the words of a question that name a fact are made from `seen`, not from the page.

**M2. "Last changed … by …" is untrue when only a child row changed.** *Confirmed.* AGENTS step 2 (`by: { id: row.updatedBy, at: row.updatedAt }`), `as-read.ts:77-83`.
- `pricing.price.set` writes `price_list_items` and never the list. A price changed at 14:54:30; the refusal says `at` 14:54:29, when the list was made, and names nobody. On a list its maker touched last it says "by you, in another window", about a colleague's change, with a time before the page was opened. Step 1 to 3 followed to the letter give this. The helper's own test cannot show it, because `procurement.po.update` writes the header too.
- **Mend:** step 2 says to take `by` from the newest of the rows that `now` was read from, or to leave both out where a child keeps no such columns; one test with a child-only change.

**M3. The letter before a clause, as the comment advises, refuses for ever.** *Confirmed.* `as-read.ts:44-45`.
- "A code of that kind (a clause `1.10`) is given a letter before it by its DTO": the DTO runs over `seen` and `now` alike, and `asRead.now` is what comes out of it. Clause `1.10` is now `1.1`: press 1 is told `c1.1`, press 2 sends that and is compared as `cc1.1` with `c1.1`, press 3 the same. The person can never go on, and is shown `c1.1`. Every transform that is not the same when run twice does this.
- **Mend:** the comment and step 3 say that a transform must give the same when run twice (a sort does), and the letter is put on by the page's query and the command's `now`. Or `assertAsRead` proves it: `dto.safeParse(asRead.now)` must mean the same as `current`, else `internal`, which the command's first test shows.

**M4. Some `seen` pass without anything being compared.** *Confirmed.* `as-read.ts:47-61, 128-130`.
- A `Set` or `Map` from the DTO has no own entries, so any two are equal: `['a','b']` against `['a','c']` passes. A set is what somebody writes for "a list whose order says nothing".
- `{}`, half a `seen`, or only an unknown name passes where the DTO's facts are optional, which "one the page did not show is left out" (line 89) invites. A hand-made or older press then acts over a changed limit in silence.
- **Mend:** `meaningOf` throws `internal` for an object that is neither plain, a list nor a `Date`; `assertAsRead` refuses a `seen` with no fact as `validation_failed`; step 1 says that the facts are not optional, and that what only some may read is left out by the DTO made for the caller, not by `.optional()`.

**M5. Nothing notices a command that takes `seen` and does not check it.** *Confirmed by reading; no test or type at 3d0ad48d4 looks.* AGENTS steps 1, 2 and 8.
- Forgotten, commented out, behind an `if` or after the first write, the command writes in silence and its page looks right. The same holds for a fact the command starts to act on later and `seen` does not hold. Only a hand-written step 8 test finds the first, nothing finds the second.
- **Mend:** as with `STRICT_AUDIT_FIELDS`, outside production the runner fails a command whose parsed input has a `seen` when `assertAsRead` was not called for it (a mark on the context's transaction, set by the helper). One sentence in step 1 for the second: whoever adds an effect adds its fact.

#### Low

| | What, where | Mend |
|---|---|---|
| L1 | *Confirmed.* The rights of the person grew while the page was open (rates given), or a new version of the app asks one more fact: `seen` lacks it, `validation_failed` on `seen.lines.0.unitRate`, "Some details are missing or incorrect. Please check and try again.", at every press until the page is loaded again. Nothing on the form is wrong. `as-read.ts:112-120` | `conflict` with `reason: 'conflict'` for a `seen` that does not fit: its sentence says to refresh |
| L2 | *Confirmed.* An `asRead` that `AsReadChange` does not take (a fact named `credit_limit`, a record by id) is dropped in `result.ts:77-81`: the sentence alone, no notice, `seen` never moves on, refused again and again. A `bigint` fact and an `at` that is no time (`infinity`) throw a `TypeError` or `RangeError`, and only on the first real change, so the happy path stays green. `as-read.ts:132-140` | `AsReadChange.parse()` inside `assertAsRead`, before the comparison for the names; `internal` otherwise |
| L3 | *Confirmed.* "by you, in another window" is untrue for one's own change from the same window (a second press on a page not read again), from the phone, or through a draft one approved. `common.changed.self` | "you" |
| L4 | *Confirmed.* At a second refusal "When you opened it" stands over the value of the last refusal (60), not of the opening (10). `use-as-read.ts:46` | "What you read" |
| L5 | *Confirmed.* The time can tell what the facts keep back. A person without the rates sends a wrong quantity on purpose: the refusal gives the page's own facts, unchanged, with Meera and 16:50. So something they may not see changed then, by her. Nothing of a value. On an order the page shows the time anyway; elsewhere it may not | Step 4: leave out `at` as well as `id` where the page shows neither |
| L6 | *Confirmed.* Without `auditInput` the trail keeps `seen` whole. A refused row, which by the owner's decision keeps nothing that names a person, had `note` as "removed" and beside it `seen.notes`: "Call Ramesh ******5670, plot 4 Chomu", and the rates. Step 5 speaks of rates and costs only, and nothing checks it. No screen shows the audit input | `withoutPersonalDetails` takes `seen` out of a refused row whole; step 5 names people's words too |
| L7 | *Confirmed.* The lock and the facts in one statement (`select …, (select json_agg(…) from po_lines …) … for update`) wait for the lock and then answer the old lines (10 for 60), so the press would be held to those and pass. Step 2 says "reads again", not that it takes a second statement. And rows without a header (the claims of a month): locking them does not hold back a new one | Two half-sentences in step 2 |

#### The lead's questions, answered
- **Can a refusal tell what may not be read?** No value, no name of a fact. Another company, a missing order and a right or wrong guess give one and the same `purchase_order_missing`; without the permission `forbidden` comes before the record is looked for; a right and a wrong guess of a rate are told alike, and a change of the rate alone tells nothing. What is left is L5, a time. A person's name can be read by everyone signed in on `main` already.
- **Can two people both be told yes?** No, where the recipe's order is kept: of 12 presses at once on one order one passed and 11 were told; a change still open is waited for. At READ COMMITTED the second statement sees what was committed. L7 is the way to lose it.
- **The same key:** 6 at once acted once and all six had the answer. A refusal keeps nothing, and the key passes later. Another person's same key is another key. After a lost answer and a page read again the same key answers "already sent with different details", since `seen` is part of the input: safe, and it says to refresh.
- **Going round it:** 10 and 10.000 are one; `1e1`, `+10`, a space, other digits, accents in another form, null for a set value, an empty text, a list in another order or one longer are all refused, never let through. None at all, or null, is refused by the helper; a command that keeps `seen` optional calls no helper then, as the lead decided until the screens are done. What passes is M4. Two instants within a millisecond are one, as documented.
- **The kept answers, the logs, the API:** the kept answer is the command's own and nothing of `seen`; `/api/v1` and the voice route pass on the reason alone; the server action passes `asRead` only whole. A `conflict` is not logged by them, so its values reach neither the logs nor Sentry. The trail: L6.
- **The notice:** focus, name and description, typed text, 320 and 430 px and double text are in the builder's journey, both themes' colour pairs in the contrast test. What is wrong with it is what it says: H1, M1, M2, L3, L4.
- **The recipe, followed for a made-up approval of a price list:** it led to H1, M2 and, with the prices read without their lock, to a press that did not wait. Its own step 8 finds that last one.

#### The tests' own strength
13 faults put in one at a time and taken out again; 25 were planned.
- **Caught, 12 of 13 run:** noughts, zone, null fields, `now` past the DTO, compared before the DTO, only the changed facts given, a value in the message, self and an assistant by name, the mark by writing, the order without its lock, another time than the row's.
- **Caught by nothing, 1:** a fact sent as `undefined` counted as sent (`as-read.ts:128`). Small: over JSON it cannot come.
- **Not tried, 12,** since the lock was needed by another lane: the two in `result.ts`, the one in `use-command.ts`, the four in `use-as-read.ts`, the three of the kit and the two of the contract. By reading: the kit's tests draw on the server only, so that the notice takes the focus is held by the journey alone.

#### Not checked
No build, no browser, no picture looked at, and no real screen reader. Whether the notice is read out when a refused question is closed and opened again: the way out takes the focus then, so I doubt it (*plausible*). The full suites, lint and typecheck were not run; no code is changed. The other helper, `changedMeanwhile()`, was not read.

#### Before the six areas build on it
H1 first, then M1 and M2, which stand in every screen and every list. M3 and M4 are a few lines. M5 is worth most while the 75 are being written. Each finding was looked at once more at d788f4dfd: the helper, the hook, the notice and the recipe are the same there as at 3d0ad48d4.

### Look at the helper's mends (seat 6, lane 1026)

Judged on 799e91bde, by repeating seat 15's scenarios: the helper and the runner called with probes of my own (not kept), the hook mounted, the tests on a fresh database on 54332. **No critical and no high finding. The helper may merge as it is; N1 comes before the first screen is wired, and its mend is one sentence.** *Confirmed* means run by me, or read from end to end where it says so.

#### The mends, one by one

| | Verdict | Evidence |
|---|---|---|
| H1 | **Mended, with one way round left: N1** | A fact that is only named keeps the page's value over refusal after refusal and over another failure in between; the value moves on for a fact with a `show` alone |
| M1 | **Mended**; an untrue sentence is left: N2 | Page read again after a refusal: notice and `seen` go together. Another failure in between: both stay. Page 10, 70 and 10 again: the notice of 60 comes back and 60 is sent, so they agree, and the command refuses it. The button's reload starts from nothing |
| M2 | **Mended** for what the reviewer tried; N4 beside it | The child row alone names its changer, on Postgres. Equal times: the first row given, the header, wins; two people cannot write locked rows in one instant. A time Postgres writes with microseconds is read. Lines of a sales order, which keep no `updated_by`, do not fit the type, so nobody names them by mistake |
| M3 | **Mended** | The letter is `internal` at the first call. Not refused, as they should not be: `z.coerce.date()` over a `Date` or a text with microseconds, a `Date` turned into its text, a sort, `trim`, lower case, `-0`, `1e21`. A bare `z.date()` is refused, rightly: the next press sends text |
| M4 | **Mended in the helper**; the runner answers first: N3 | A `Set`, a `Map`, `{}`, half a `seen` and an unknown name are all refused |
| M5 | **Mended** | `internal` for an early return, for a check only in a command run inside, and for one only outside. A command that throws first tells its own refusal and writes nothing. A person in production meets nothing of it, by design. What it cannot see is listed below |
| L1 | **Partly: N3** | Rights that grew: "Refresh". A new version of the app: still the old sentence |
| L2 | **Mended** | Names, `bigint`, a time that is none: `internal` before anything is compared |
| L3, L4 | **Mended** | "you", "What you read" |
| L5, L7 | **Mended** in steps 3 and 2 of the recipe | Read |
| L6 | **Mended** | A refused row holds nothing of `seen` at any depth, on Postgres too. The log has the names of facts, the kept answer is the command's own, the key keeps a hash |

#### Findings

| | Severity | What, where | Mend |
|---|---|---|---|
| N1 | **Medium**, *confirmed on the hook* | **A page read again under an open question agrees to what was only named.** `use-as-read.ts:64, 82, 121`; AGENTS §5 step 7. Page `prices: old`, refused, notice "Prices, open this page again". Then the page is read again beneath the question (a `router.refresh()` as the refusal lands, or of another part): `seen.prices` is the new mark, the notice is gone, and the next press approves prices that nobody was shown. Step 7 tells only a **form** to keep the facts it was opened with. `feat/vs-prices` does refresh on a refusal and is safe only because its approval keeps a copy (`asked`) of its own accord | Step 7: "A question and a form give the facts they were opened with, kept as they open, never the page's as it is read again under them." |
| N2 | Low, *confirmed on the hook* | **The notice can call the old value "Now".** `use-as-read.ts:94, 103-114` ask for `show` at each drawing, while `seen` was decided at the refusal. A `show` given only when the list is short: refused, only named; then `connection_lost`, and the notice says "What you read: old. Now: old", without the button, and "press the button again". That press is refused, so nothing is written. `feat/vs-prices` met it and works around it with a state of its own (`tooMany`). Beside it: a `show` that says less than the fact (a time to the minute, "12 prices") shows the same twice and moves `seen` on | Keep the names shown in `Told` and draw from them. Step 7: "`show` says the whole fact, or is left out" |
| N3 | Low, *confirmed through the runner* | **L1 and the lead's word on M4 stop at the runner.** `run-command.ts:337-346`: a recipe-like input (`seen: Facts.strict()`, as every command on the three branches has it) refuses `{}`, a `seen` without a newer fact and one with a fact too many before the helper is asked: `validation_failed`, `seen.place`, "Some details are missing or incorrect. Please check and try again.", at every press until the page is loaded again | In `checkedInput()`: when every issue's path begins with `seen`, `conflict` with `reason: 'conflict'`. No caller changes |
| N4 | Low, *confirmed by reading* | **`lastChangeOf()` is wrong where the database or a worker writes a row and leaves `updated_by`.** The trigger moves `updated_at` all the same. `app.record_order_milestone_failure()` (0268) does it to `sales_orders`: Suresh changes the order at 14:00, the worker marks it at 14:54, and the notice says "Last changed 14:54 by Suresh"; with a line's change by another in between it names the wrong person. The commands of the high rows call it on `sales_orders` already (`sales.order.cancel`) | Step 3, to the cases of `{}`: "or is written by a worker or a function of the database that leaves `updated_by` as it was" |
| N5 | Low, *confirmed* | **Two gaps in the recipe.** It names `src/command/changed-meanwhile.ts`, which is neither here nor on `main` (only on `vs-settings-work`, `vs-visits`, `vs-projects`, `vs-home-work`). And step 2 says that the runner fails an unchecked command, but not what a command with a comparison of its own does: `ctx.heldToPage?.()` stands in no document | Merge near one of those four; half a sentence in step 2 |
| N6 | Low, *confirmed by reading* | `docs/05-database.md:457` says the runner removes "the same fields" as the function; it now leaves out `seen` as well | A few words |

#### What M5 cannot see
Tried, and each wrote in silence: a check that is not awaited (the lint's rule on promises should find it; not tried), `ctx.heldToPage()` called alone, a `seen` of each line (`lines[].seen`), a schema that is not strict and does not know `seen`, and a fact that is sent and forgotten in the DTO, which `z.object` drops without a word. A check after the first write is not seen either, but a refusal there still takes the write back. All need step 9's test, and M5 itself speaks only in a test that sends `seen`.

#### The 12 faults, and 15 more
Each put in alone, run, and taken out. *Which twelve seat 15 meant is my reading, as it was the builder's.*

| Where | The fault | Caught by |
|---|---|---|
| `result.ts` | `asRead` let through of any code; passed on unparsed | `result.test.ts`, "only of a conflict and only whole" (both) |
| `use-command.ts` | `asRead` not handed on | `use-command.hook.test.ts`, "as it came" |
| `use-as-read.ts` | `seen` takes every fact; a second refusal is told from the page; the record stands after the page was read again; it stays after the press passed | "never agrees to a fact it can only name"; "says who, when and what"; "goes by the page once that is read anew"; "keeps showing what it sends" |
| The kit | the notice does not take the focus; it is not made anew at a second refusal | **No unit test.** By reading, both `/design` journeys (`toBeFocused()` after each press); I did not run them |
| The kit | it is not described by its words | `choices.test.tsx`, "is a group named by what happened" |
| The contract | a detail of its own let through; a changed fact not given | `as-read.test.ts`, "refuses a detail of its own", "refuses a changed fact that is not given" |

The 15 more, all caught: in the hook, a second refusal not taken; in the kit, the values the wrong way round and the dialog without the notice; in the contract, a sentence for a name; in the helper, `undefined` counted as sent (the one that nothing caught before), a missing fact let through, the old sentence, no second run through the DTO, the oldest row for the newest, the maker named though changed since, a `Map` compared as nothing; in the runner, no look at all, a check that does not say so, a press without `seen` refused; in the redaction, `seen` kept.

#### For the six areas
- **The recipe to the letter** leads right on the command's side but for N4. On the page's side it leads to N1 in a question.
- **The builder's claims about other branches,** checked where a wrong one could let a write pass: `finance.expense.claim.update` does stand behind `!sameSpends()`, and `privacy.request.erase` does compare in its own way; both fail loudly, neither in silence. `fix/fu-joined-retention` and `fix/fu-lead-asker` carry the erasure's `seen` too and are not named: the same line is due there. On `feat/vs-prices` a person without the prices is now refused before the check.
- **A question for the lead:** a person who may read none of the facts is refused with "Refresh the page" for ever if the page sends `seen` for them (`sales.credit.release` and `inventory.stock.adjust` on the session's branch do so with a DTO of nothing). Such a page has to send none; that will clash with "`seen` is required of a person" once the list is empty.
- **`main`,** 68 commits ahead, touches `en.json` and `docs/08-design-system.md` of these files, nothing of the helper; a trial merge has no conflict.

#### Run, and not run
Green, each through the lock: the helper, the runner and the redaction (135), `tests/commands/as-read.test.ts` on a fresh database (15). The hook, `use-command` and `result` (27), the kit's choices (27) and the contract (9). **Not run:** the `/design` journeys and any other (nobody to sign in with), the pictures, the build, lint, typecheck, and the whole `pnpm test:security`, which is GitHub's; no finding hangs on them.

### 24-12-2026, the lead: the six points of the last look, mended

N1 in the recipe (a question, as a form, keeps the facts it was opened with). N2 in `use-as-read.ts`: what the notice could show at the refusal is kept with it. N3 in `checkedInput()`: facts of another form answer `conflict`, with the sentence that asks to refresh. N4, N5 and N6 in AGENTS §5 and DATABASE. Both code changes have a test seen to fail on the code before. The gallery's button wraps at 320 px with large text.

### 24-12-2026, the lead: the commands get two branches of their own

The helper merges from `fix/fu-read-then-done` as it stands (checked by seat 6, its six points mended, the shared rows joined). **Nothing more is pushed to that branch.** The command side of the rows goes in two halves, each from here:

- **`fix/fu-as-read-a`** (seat 9): Buying, Stock, Money, Returns, Settings (section 3's `feat/vs-settings`) and what is begun already, the high rows first. Work committed elsewhere is merged into this branch.
- **`fix/fu-as-read-b`** (seat 11): Visits first (`projects.slot.confirm` is high), then Customers, Leads, Projects, Settings of the work, Settings of the systems, People and HR, Assistants, the shell. What an area's own branch has mended already is left to it and named in the report.

Sales and Prices are built by their own slices. `seen` stays optional until the screen sends it, and the list of screens that do not send it yet stands in one test in each half. Contracts, `errors.*` and shared lists are append-only, since both halves touch them. Each command has its test on two connections, as step 9 of the recipe says. Reports: `report: fu-as-read-a done`, `report: fu-as-read-b done`, in this file.

### fu-as-read-a, seat 9 (lane 1030)

24-12-2026, Opus 5.6 at high. **The command side of this half stands but for one row.** 28 commands of Buying, Stock, Money, Returns and Settings, and `projects.slot.confirm`, now refuse a press when what its page showed (`seen`) is no longer so, each with a test on two connections; 3 more had a mend of their own, each with a plain test. What an area's branch has mended is left to it and named. [`as-read-list.test.ts`](../../../packages/domain/src/command/as-read-list.test.ts) names every command of the registry. No migration.

**No screen sends `seen` yet,** so it is optional and no press is refused for it today. What does change at once, with no screen: an order mailed to a person who is no longer on the vendor says so in a sentence of its own; a vendor's person keeps their id through a save; an import's undo that is out of reach is written down as failed, not denied; and the audit trail of a purchase order names the items whose quantity or rate changed.

#### The rows
Commits: `799e91bde` to `509ced7ed` are lane 976's, `76e84c825` to `775be0597` this lane's. High rows are in bold.

"Nobody is named" says that the refusal gives what changed and not by whom, since a worker or a database function writes that row too and leaves no name (N4 above).

| Row | State | What the page is to send |
|---|---|---|
| **`procurement.po.update`** | done, lane 976 | the hub, the date, the note and the lines, with rates only for who reads them. The trail names the items whose quantity or rate changed, never the rate |
| **`procurement.po.cancel`** | done, lane 976 | how far the order had come |
| `procurement.po.send` | done, a mend of its own | nothing. An order to a person who was taken off the vendor's people, or given another address, is refused with `purchase_order_contact_gone`; who stays under the same name and address keeps the id |
| `procurement.vendor.update` | done | the form's nine fields |
| `procurement.vendor.contact.set` | done | the people in their order |
| `procurement.item_vendor.set` | done | supplied or not, the vendor's code, preferred or not |
| `procurement.reorder_rule.set` | done | level and quantity, or that there was no rule |
| `procurement.grn.post` | mended by the area: 3c477e67c on `feat/vs-buying`, `receipts.ts` | |
| `imports.job.commit` | done | how many rows go in, and how the columns were matched |
| `imports.job.map` | done | how they were matched as the form opened |
| `imports.job.rollback` | done, a mend of its own | nothing. A record that may no longer be changed refuses as `conflict`, with the sentence it had |
| **`inventory.count.post`** | done, lane 976 | what each line with a difference was counted at |
| **`inventory.dispatch.ready`** | done, lane 976 | what each line had picked; nobody is named |
| **`inventory.stock.adjust`** | done, lane 976, and in this one for who may not read stock | what the bin held |
| `inventory.dispatch.cancel` | done | how far it had come; nobody is named |
| `inventory.count.cancel` | done | how far it had come, and how many lines were still to count; nobody is named |
| `inventory.hub.update`, `inventory.bin.update` | done | the form's fields |
| `inventory.count.record` | mended by the area: b2a2d88ba on `feat/vs-stock`, `counts.ts` (`replacedAnother`) | |
| `inventory.return.update` | done | the reason and the lines, by quantity or by serial |
| `inventory.return.receive`, `.send` | done | the lines |
| `inventory.surplus.unhold` | done | how many are held for the line; nobody is named |
| **`finance.milestone.waive`** | done | where the payment stands, its amount and what is paid of it; nobody is named, since a payment's match writes the row too |
| `finance.milestone.plan` | done | the company's terms for that kind of order, or that it published none; nobody is named |
| `finance.terms.publish` | done | the same |
| `finance.expense.reimburse`, `finance.recon.link`, `finance.stock_valuation.record` | mended by the area: 1ee4d7b57 on `feat/vs-money` (`shown`, `shownValue`) | |
| `finance.expense.claim.update` | mended by c1c79f6a3 on `fix/fu-field-server`, `expenses.ts` | |
| **`org.entity.update`** | mended by the area: 76fa91f6c on `feat/vs-settings`, with its form. Mine of lane 976 is taken out | |
| `org.channel.set` | done | the number in use, its references, checked or not; or that there was none |
| `crm.caller_profile.set` | done | converter or not, the limit, languages, lines of business. Nobody is named: the person writes the row too; being present or away is no news |
| `messaging.template.register` | done | the registered template but for Meta's word on it; nobody is named, Meta's word writes the row |
| `messaging.milestone.set` | done | which template, on or off |
| `tax.rate.set`, `tax.composite.set` | done | the rate, or the split, that the new one ends, and since when; or that there is none |
| `admin.user.invite` | done, a mend of its own | nothing. The answer says `alreadyInvited`: only a new link went out, and what was typed was not saved |
| `admin.user.two_factor.reset` | **open** | the day the app was set up is stored nowhere, and the request may not read the row there is. See *For the lead* |
| **`sales.credit.release`**, **`sales.order.cancel`** | mended by the area: 326d7abac on `feat/vs-sales`, with its screens. Mine of lane 976 are taken out | |
| **`projects.slot.confirm`** | done, lane 976 | when, and who goes; the same lines stand on half b |

`admin.user.role.set`, the rows of `feat/vs-settings-people` and of `feat/vs-prices` were given out before. Of those, `hr.incentive.rule.archive` still takes nothing on its branch.
### fu-as-read-b, seat 11 (lane 1031)

24-12-2026, Opus 5.6 at high; finished on 25-12-2026 by seat 9 (lane 1091), Opus 5.6 at high: `main` at 23547e136 taken in, every row read again against the code and the areas' heads of that day, the join tried, the checks run. **The command side of this half stands:** 22 commands hold a press to what its page showed, each with a test on two connections, and what the areas had mended already is left to them and named. No row is open. No screen on `main` sends the facts yet, since every one of them is built anew on an area's branch: `seen` stays optional, and [`as-read-waits.test.ts`](../../../packages/domain/src/command/as-read-waits.test.ts) names the 23 presses with their screens and branches. No migration, no new sentence, no agent's prompt, tool or eval set, no change of the helper.

#### The rows

| Row | State | What the page sends; who changed it |
|---|---|---|
| `projects.slot.confirm` | mended by half a: 1d8764adb and 85ac7fa7a on `fix/fu-as-read-a`, `schedule-slots.ts`. The same lines stand here | when, and who goes |
| `projects.slot.move`, `.cancel` | done, af78c4877; `feat/vs-visits` holds the same lines since 45d53eab4, and its forms send them | the same, and proposed or booked: a booked one is told to the customer |
| `projects.crew.save` | done, af78c4877; on `feat/vs-visits` as well | name, lead, people in any order, on the board or not |
| `crm.account.update` | done, eb0f31dc5 | name, type, GSTIN, billing state |
| `crm.contact.update` | done, eb0f31dc5 | name, email, language, and the numbers with the main one |
| `crm.site.upsert` | done, eb0f31dc5 | the form's fields and the point on the map |
| `crm.opportunity.assign`, `.stage.move` | done, 7e5b95b36 | whose lead it was; the stage it stood at. The name comes from the lead's timeline, since its row is saved for other reasons too |
| `messaging.message.send` | done, 7e5b95b36 | the message that arrived last in the chat, of either side, by its id; with a template also its name and what each value stands for |
| `calls.call.dial` | done, 7e5b95b36 and 8fce2ddc2 | the last four digits beside *Call* |
| `projects.project.assign`, `projects.subsidy.application.update` | mended by the area: 1af4d2e79 on `feat/vs-projects`, `assign-project.ts` and `subsidy-flow.ts` (`shown`) | |
| `projects.subsidy.gate.approve` | done, 53525fbe5 | which sending of the papers was read; the load cannot change while they are out |
| `documents.request.create` | done, 53525fbe5 | the documents missing; nobody is named |
| `crm.score_rule.set`, `crm.disposition.set`, `crm.stage.reorder` and `.update` (by `crm.pipeline.save`), `documents.requirement.set`, `projects.template.publish`, `projects.checklist.publish` | mended by the area: 3cfc51bb6 on `feat/vs-settings-work` (`score-rules.ts`, `set-dispositions.ts`, `save-pipeline.ts`, `requirements.ts`, `publish-template.ts`, `qc-checklist.ts`) | |
| `crm.source.set`, `crm.referral_partner.set` | mended by the area: 131345c6f on `feat/vs-settings-work` (`ingest-sources.ts`, `referrals.ts`) | |
| `crm.commission_rule.set` | done, aa9e058c3: the area left it open | the rule with no end that the new one ends |
| `agents.config.set` | mended by the area: 12d562567 on `feat/vs-settings-systems`, `agents/config.ts` (`agents.settings.save`) | |
| `tally.connector.rotate` | done, aa9e058c3 | both keys by their last four characters; nobody is named, the office's computer writes its row |
| `privacy.contact.set` | done, aa9e058c3 | the contact, or that there is none |
| `hr.incentive.confirm_month` | done, 591cf7be8 | to how many, and how much, as `feat/vs-people-hr` words its question |
| `hr.salary_sheet.issue` | done, 591cf7be8 | one mark of every person's row, which the check now answers (`figures`) |
| `knowledge.playbook.approve`, `.edit`, `.retire` | done, e6aeb46f8 | the rule's words; to retire, also whether it is in force. Who, without the time: the check for clashes writes the row after each wording |
| `knowledge.transcript.correct` | done, e6aeb46f8 | the time of the last correction; when, and not who |
| `notifications.notice.read_all` | done, e6aeb46f8 | `seenNotices`, the ids the panel drew and whether more follow: nothing is refused, a notice that came since stays unread |

The rows of `feat/vs-settings-people` and `fix/fu-two-tabs` were given out before and are not of this half.

**Looked at again on 25-12-2026.** Each mend left to an area still stands at its head: `feat/vs-projects` 0c3e69a07, `feat/vs-settings-work` 330953ded, `feat/vs-settings-systems` cce3962e5. Only `feat/vs-visits` (d98fc955e) has since taken up rows of this half: the four of the schedule, with the facts and names of this branch, and a check of its own for `projects.slot.propose`. Customers (5d4fa0777), Leads (126e2db7e), Assistants (3aabbe7ec), People and HR (973dfbf5a) and the shell's panels (4a48fceb9) hold none of their rows. Where a refusal names somebody, every command and every function of the database that changes the row writes who did it, by reading, so the name is right.

#### Who calls them
**A person from a page alone:** all but these.

| Command | Also run by, with nothing to send |
|---|---|
| `procurement.vendor.update`, `procurement.vendor.contact.set` | an import of vendors, and its undo |
| `projects.slot.confirm` | `projects.visit.book` |
| `inventory.stock.adjust`, `inventory.count.post`, `admin.user.invite` | the scripts of the stock rehearsal and of the demonstration data |

For the first three `seen` stays optional for good, and the list says so. The platform plans a confirmed order's payments by a command of its own (`finance.milestone.plan_confirmed`), which takes none.

#### What each area does at its screen
- **All:** the names of the facts are the contract's (`…AsRead` beside each input). Send them as the form or question was opened, make `seen` required but for the three above, and move the line from `WAITS` to `ASKS` in `as-read-list.test.ts`.
- **Buying:** `readyRows` is `validRows` less `committedRows`. The page of an import that asks the worker to carry on may send the check it has: a job already adding its rows is not compared.
- **Stock:** `toCount` is `progress.toCount` of the count's review.
- **Returns:** a line is its item, quantity, bin code and serial numbers in any order. The quantity held is `held` of the leftovers' list.
- **Money:** `steps` is null where the standard terms stand, not the standard terms themselves.
- **Settings:** `seen` is the rate that the new one will end: the one with no last day that began before the day typed. So the screen picks it when the day is typed, not when the page opens (on `feat/vs-settings`, the one that `planPeriod()` cuts). A template is sent only when the name is a registered one. A place where no message was chosen is `templateId: null, isActive: false`. The invitation's screen has to say `alreadyInvited`.

#### For the lead
1. **The two lists: keep `as-read-list.test.ts`.** It holds every command of the registry in four lists, so a new one is decided on; `as-read-waits.test.ts` holds the 23 of half b alone and drops out. At the join its lines that are mended already on a branch leave `WAITS`, `calls.call.dial` and the others keep theirs, `notifications.notice.read_all` goes under `feat/vs-shell-panels`, and the check for the name of the facts takes `seenNewestId` as it stands. `held-to-page.ts` is half b's file, byte for byte, and `as-read-press.ts` is the same on both; `held-command.ts` is theirs, with the cipher.
2. **The gap in `parseInput()`** that seat 11 named is mended in `apps/web/src/actions/support.ts`, with its test: when every issue lies under `seen`, the person is asked to refresh.
3. **What will conflict,** by trial merges of 24-12-2026, 22:45 UTC, less what each branch has with `main` already. Half b: `schedule.test.ts` (both blocks stay) and this file. `feat/vs-settings`: the contract and command of both tax rates, `tax-rows.ts` (theirs holds mine whole: take theirs), `milestones.ts`, one suite. There the rate that is ended is `cut` of their plan and no longer the open one, so `now` is read from `cut`, after `planPeriod()`. `feat/vs-stock` and `feat/vs-returns`: `counts.ts`, imports alone; `feat/vs-returns` also `support.test.ts`. `feat/vs-buying`: the imports of `purchase-orders.test.ts`. `feat/vs-sales`: `whatsapp-quotes.test.ts`. `feat/vs-customers` and `feat/vs-leads`: `handover.test.ts`. Prices, Money, Visits, Projects, Assistants, People and HR, the shell and its panels, the other three settings, `fix/fu-field-server`, `fix/fu-two-tabs` and `fix/fu-erase-own`: nothing. These are clashes of text; no branch was merged and run with this one.
4. **For `feat/vs-sales` and `feat/vs-prices`:** the first one's cancellation names whoever changed the order last (`lastChangeOf`), and the platform writes that row without a name (N4): `by: {}`. Each has a `lockDealerCredit()` of its own in `order-shared.ts`, `(ctx, row)` and `(ctx, entityId, accountId)`, under the same lock name: keep one.
5. **`admin.user.two_factor.reset`** needs a column for the day (`user_two_factor` has none) and a definer that answers it to whoever may reset: a migration, for a row that is low and takes two resets within one open page. I left it.
6. **New commands of the branches** that the list will ask about at the join: `imports.job.discard`; `tax.rate.take_back`, `tax.composite.take_back`; `finance.expense.to_pay.export`; `crm.pipeline.save`; `agents.settings.save`; `hr.incentive.rule.resume`; `crm.contact.add`; `privacy.request.item.choose`. `procurement.grn.post` goes to `ASKS` with Buying.
7. **On `main` already:** somebody who may adjust stock but not read it cannot adjust at all (`internal`, the event has no movements to name). No role as seeded is one.

#### Decided without the brief
1. Turns of their own (an advisory lock by name) where no row can be locked first, or only a definer may lock it: a company's terms of a kind of order, a return, a caller's profile, the numbers of a company's channel, the rates of a code or item, the splits of a line of business (under the name `feat/vs-settings` uses).
2. Where a row that is waited for can drop out of the read, it is read a second time: a milestone joined to its template. The links of an item are locked together, in one order, since a save for another vendor takes the preferred mark away.
3. `finance.milestone.plan` does not wait for terms being published. It plans from the terms it read and compared.
4. `inventory.dispatch.cancel` and `inventory.surplus.unhold` compare after the definer has written, under its lock; a refusal takes that back.
5. Out of the trail: the reason a return's form opened with, and what a vendor's form did. Rates and numbers of the vendors' people were kept out before and are.
6. An import being added is answered as it was, whatever the page sends: nothing is changed by the press.

#### The tests
- **New in this lane:** 26 cases in 13 suites on Postgres and 2 of `parseInput()`; with lane 976's, 35 cases rest on the check.
- **Seen to fail:** with the check made to pass everything, all of them. With a turn of its own or a second read taken out, the case of that command: the terms, the three of a return, the caller's profile, both of the tax rates, the number, the item's vendors and the milestone.

#### Checks
Each through the lock. The code is that of `775be0597`; only this file changed after it.

- **The full `pnpm test:security`,** once, as the first and only thing on a new database (no table in `public` before it), passed whole: `packages/db` 3,970 in 122 files, domain 3,720 in 216, web 1,004 in 84. 3 of web are skipped, as on `main`: they need the real text reader.
- **Green too:** typecheck; the unit tests (domain 4,550, web 3,656 and 1 skipped, contracts 392, `packages/db` 249, the kit 275); the whole lint; `format:check`; `copy-lint`; the build; `js-budget`, 139 pages within limits that are not changed.
- **Not run:** the journeys (no screen changes here), and this branch together with any other than `main` at `23547e136`.
- No list or search is new, so there is no `EXPLAIN`.

### The fix round of fu-as-read-a (seat 9, lane 1096)

25-12-2026, Opus 5.6 at high. The four points the lead gave to this branch are mended; the code is that of `09bf06c4e` and a lint of one test after it. Each assertion was written first and seen to fail: 3, 4 and 8 on the code as it was, the two of 5 with the line they hold taken out, since that code was right.

| # | Mended | The test, and how it failed |
|---|---|---|
| 3 | `procurement.vendor.update` keeps `seen` out of the trail (`auditInput`) | `procurement.test.ts`: the row of the press that passed holds no `seen`. It held it |
| 4 | `seen.lines.serialNos` is in `unmaskedFields` of `inventory.return.update`, `.receive` and `.send` | `returns.test.ts`: a serial of twelve digits, put in by hand, holds back neither a change nor a sending. The change was refused. `unmasked-fields.test.ts` has an example of each of the three: 4 of its cases failed |
| 5 | nothing; two assertions | `returns.test.ts`: the reason the form opened with is not in the trail. `import-names.test.ts`: of five rows with four added, the page's number is 1, and a press that read 5 is told so |
| 8 | `org.channel.set` takes a lock by name, company and kind of channel (as the unique index of numbers in use has it), before its one read, which was two | `update-entity.test.ts`: the press was told that there is no number; now it is told the number that stands |

**On 8.** Two replacements that both wait ahead of the press did not show the fault: the one that waits locks the row it drops, so the press waits for it too and finds the last number. It takes a second replacement that comes in between the two reads of the press. The test makes that happen each time, with somebody else holding the first row for a moment, on four connections. No other command takes this name; taking a number out of use or bringing one back locks the row alone, and the trigger's own lock on the number comes last in all three. So no two take them in the other order.

**On 4.** A serial is free text, and the test that lets no free text go unmasked does not see that here: the facts are a list that is put in order, and it tries the list, not a serial in it. Nothing is kept by it: a press passes only when the serials are those in stock, a refusal keeps nothing of `seen`, and the trail hides twelve digits by itself.

**Not here, as ruled:** 1 and 7 go to `feat/vs-buying` with its form, 2 to whoever joins `feat/vs-settings` with this, and 6 is for the areas that make `seen` required.

**Checks,** through the lock: typecheck (12 of 12); the whole lint, clean after two lines of the new test; `format:check`; `copy-lint`; the unit tests (domain 4,553, web 3,656 with 1 skipped; the other nine packages from Turbo's cache, their code being unchanged); on Postgres the suites touched, `procurement`, `returns`, `import-names`, `imports`, `update-entity` and `as-read`, 175 in 6 files, and the channel's again after the lint, 12; the list test; `db:generate` and `db:docs`, no change. `check-doc-links.py` names one path, in another slice's run file (`fu-label-files.md`).

**Not run:** the full security suite, the build, `js-budget` and the journeys. `main` at 7044118d4 (#493) is not taken in; a trial merge has no conflict.

### Review of fu-as-read-a (seat 17, lane 1081)

25-12-2026, Opus 5.6 at high. The code read is that of `775be0597`, against `main` at `23547e136`. **Verdict: it may merge.** No critical and no high finding, and nothing has to change first. One medium, which Buying takes with its form; the low ones of one line (3 and 4) can go in before the pull request.

#### Findings
Paths are under `packages/domain/src/commands/`.

| # | Severity | Where | What, and when it goes wrong | Mend |
|---|---|---|---|---|
| 1 | Medium, confirmed | `procurement/vendor-links.ts:135`, `:158` | Marking a vendor as an item's preferred one takes the mark from another vendor, and `seen` holds this pair alone. A colleague marks vendor B while this person's form of vendor A is open: the press passes, B's mark is gone, and nobody is told. That is the case which the command's own comment names, and an effect whose fact is missing (AGENTS §5, step 1). The form does not show who has the mark either | one more fact in `ItemVendorAsRead`, the vendor that has the mark now, shown on Buying's form. The links are locked already |
| 2 | Low, confirmed | `tax/set-tax-rate.ts:65`, `tax/set-composite-rule.ts:65` | A page shows 12 % with no last day; a colleague sets 18 % from June; the press sets 5 % from March. `now` is then empty: the answer says that no rate applies, and names nobody, while 12 % does. The press agreed to that ends in `tax_rate_overlap`. No wrong rate is written | `now` from `cut` of `planPeriod()` when `feat/vs-settings` joins, as the builder's note 3 says, with this case in the test |
| 3 | Low, confirmed | `procurement/vendors.ts:143` | The vendor's note and address that the form opened with stay in the trail of a press that passes (numbers in them masked). Step 6 keeps people's own words out, and the return's reason is kept out | `auditInput: (input) => ({ ...input, seen: undefined })` |
| 4 | Low, confirmed | `inventory/returns.ts:150`, `:256`, `:442` | `seen.lines.serialNos` is not in `unmaskedFields`, as step 6 asks for a serial. A serial that reads as an identity number would be masked in `seen` alone, and the press be refused for good, with the same list as what changed. No way in keeps such a serial whole today (typed ones and imported ones are masked), so nobody meets it: I had to write one by hand | the path in the three lists |
| 5 | Low, confirmed | `inventory/returns.ts:160`, `imports/commit-job.ts:210` | Two lines no test holds: the return's reason kept out of the trail, and the rows already added taken off `readyRows` in an import that was added in part. Both are right today | one assertion each |
| 6 | Low, confirmed | *Who calls them*, above | The list of callers without a page leaves some out: `tools/load/seed` (`people.ts`: invite, caller profile; `fixtures.ts`: tax rate; `volume.ts`: map and commit) and `apps/web/e2e/setup` (channels, templates, message settings, payments planned). None sends `seen`, and all work now; each stops where an area makes `seen` required | the area that makes it required gives them the facts |
| 7 | Low, confirmed, as on `main` | `procurement/orders.ts:301` | Somebody who may write an order and not read rates sends its lines: every rate of the draft goes, and the trail says nothing of it. No role as seeded is one | with Buying, or never |
| 8 | Low, plausible | `org/channels.ts:107` | Two reads find a number that was replaced once. With two replacements waiting ahead of this one, the second read finds nothing either, and the answer says that there is no number. Nothing is written over | a lock by name, as for the terms |

#### Every command, by one script
Real Postgres, two connections. "Open" is the colleague's change done and not yet committed when this person presses. For each: open and rolled back; open and committed; the older reading once more; no `seen`; a second change by a colleague, both ways; the press with what was told, with a key; the same key again. After a refusal the record is read from its table, and every table of `public` but the audit trail is compared by its count and the sum of its rows (movements, numbers used, outbox and idempotency among them).

**In every row:** the press waits for the open change; rolled back, it goes through; the older reading is refused, nothing is written, and the record is as the colleague left it; without `seen` it goes through as on `main`; what is told equals the page read again; the press agreed to goes through; the same key answers the same and writes nothing.

**Where the trial had to differ:** `inventory.count.post`, `imports.job.commit`, `inventory.dispatch.cancel` and `finance.milestone.waive` take one change by a colleague, not two. A count whose review is open again is refused by its state when the change is rolled back; a waived payment can only be refused after; `finance.milestone.plan` was tried with the terms published before the press.

| Command | Told after the open change is committed | Named |
|---|---|---|
| `procurement.po.update`, with rates | the lines, a rate alone too | who, when |
| `procurement.po.update`, without | the lines by quantity, never a rate | who, when |
| `procurement.po.cancel` | the state | who, when |
| `procurement.vendor.update` | the days to pay, then the address | who, when |
| `procurement.vendor.contact.set` | the people | who, when |
| `procurement.item_vendor.set` | the code, then the mark taken away | who, when |
| `procurement.reorder_rule.set` | level and quantity. Two first rules at once: `reorder_rule_exists`, a plain sentence, nothing replaced | who, when |
| `imports.job.map`, `imports.job.commit` | the match. A match still open: `import_job_state` | who, when |
| `inventory.count.post` | the line counted again | who sent it for review, when |
| `inventory.count.cancel` | the state and the lines to count | nobody |
| `inventory.dispatch.ready` | the pieces picked; no challan number used | nobody |
| `inventory.dispatch.cancel` | the state | nobody |
| `inventory.stock.adjust` | what the bin held: loss against loss, gain against loss, damage against gain, serials, a move to another bin | who, when |
| `inventory.hub.update`, `inventory.bin.update` | the address; the kind, then the code | who, when |
| `inventory.return.update`, `.receive`, `.send` | the lines, by quantity and by serial | who, when |
| `inventory.surplus.unhold` | the quantity held | nobody |
| `finance.milestone.waive` | a part payment: state and amount paid; a waiver by another: the state | nobody |
| `finance.milestone.plan` | the terms published since. It does not wait for terms being published: it plans what was read | nobody |
| `finance.terms.publish` | the steps | who, when |
| `org.channel.set` | the number, its reference, checked or not | who, when |
| `crm.caller_profile.set` | the limit, languages, converter; presence is no news | nobody |
| `messaging.template.register` | the parameters, then the label | nobody |
| `messaging.milestone.set` | on or off, then the template | who, when |
| `tax.rate.set`, `tax.composite.set` | the rate or split and its first day | who, when |
| `projects.slot.confirm` | who goes, then when | who, when |

**The three with a mend of their own:** `procurement.po.send` to a person taken off the vendor is refused in a sentence that is true, and one kept under the same name and address keeps the id; `imports.job.rollback` is written down as failed; a second `admin.user.invite` answers `alreadyInvited` with the first name and role unchanged. `admin.user.two_factor.reset` is open, as the builder says.

#### The lead's questions
- **Who is told what:** each command was tried as every one of the eleven roles, as an assistant and the workers, as a person without the rates, costs and credit permissions, as one without any read, and from another company. Only the roles that may press are told anything, and only what their page shows. The one restricted fact here is the purchase rate; it leaves both sides, a wrong rate sent by somebody who may not read it passes without a hint, and a form opened before the permission came is asked to refresh. Who may not read stock, returns or terms is told nothing.
- **Who and when:** right in every row. A vendor changed by an import names who added the import (read in the code: the command runs as that person). Where a worker or a function of the database writes the row, nobody is named.
- **Locks:** the row, or the name, is locked before the facts are read; for the four that only a definer may lock, they are read after it and the refusal takes all of it back. Many presses at once, in both orders (vendors, their people and items 95; stock moved both ways 60; messages 40; rates of two codes 20; dispatches 30; returns 27; terms and plans 24): no deadlock by Postgres' own count.
- **Callers that are no page:** no `/api/v1` route, field app, connector, voice agent, worker, webhook or assistant runs one of these commands (an assistant proposes a visit, and only a person confirms it). Vendor imports, their undo and `projects.visit.book` send no `seen` and work as before. So nothing is wrongly refused, and no versioned contract needs `seen`. Finding 6 is the rest.
- **The other branches:** no command is compared in two of them but `projects.slot.confirm`, by the same lines on half b. `feat/vs-buying` holds the goods receipt under the same lock of the order; `feat/vs-sales` holds releases and cancellations under its own. The rules agree. No open branch writes these facts past the locks named here, and `feat/vs-settings` uses the same name for the rates. Two things for the joins: `sales.order.cancel` still names the last writer (the builder's note 4), and where a message may have no template on `feat/vs-settings`, the second read of `messaging.milestone.set` has to be a left join.

#### The tests' own strength
44 faults put in, one at a time and each taken out again: 16 comparisons, 15 locks or second reads, 13 of masking, names and order, over 26 commands. The branch's own tests catch 42; the two others are finding 5.

#### Run, and not run
- The full `pnpm test:security`, first and alone on a new empty database (GitHub has no run of this branch), passed whole: `packages/db` 3,970 in 122 files, domain 3,720 in 216, web 1,004 in 84 with 3 skipped.
- Green too: typecheck of contracts, domain and web; the unit tests of the runner, the audit and the web's answers (348); `copy-lint`. The new sentence and the two names of the trail are plain and true.
- The trials ran on databases of their own, made by the branch's migrations and seeds and dropped again. `pg_cron` works in one database of a server alone, so a stand-in took its place there.
- Not run: the whole lint, the build, `js-budget` and the journeys (the builder ran the first three; no screen changes); this branch merged with any other.
| `projects.slot.confirm` | `projects.visit.book`, in the change that proposes the visit |
| `projects.crew.save` | the same form for a new crew, which nobody has read |
| `crm.site.upsert` | the same form for a new site; the field app's sync, which keeps its own `editedAt`; the demonstration data |
| `crm.opportunity.assign` | Triage, by itself or approved; a voice command; `crm.lead.reassign_all`; the demonstration data |
| `crm.opportunity.stage.move` | `calls.call.log`, whose result moves the lead on; the demonstration data |
| `messaging.message.send` | `messaging.template.request`, the Co-pilot's approved template. The Concierge's reply queues by its own way and is not held to it |
| `documents.request.create` | the Orchestrator's draft, when a person approves it |
| `knowledge.playbook.retire` | `knowledge.playbook.resolve_conflict` |

None of these is refused now where it was right before; the suites of the sync, the assistants, the voice commands and the call results ran green. **For these eight `seen` stays optional for good**, also when their screens send it. The seed of the journeys approves a playbook rule itself (`apps/web/e2e/setup/seed.ts`), and has to send its words once `feat/vs-assistants` makes them required.

#### What each area does at its screen
- **All:** the names of the facts are the contract's (`…AsRead` beside each input). Send them as the question or form was opened, make `seen` required but for the eight above, and move the line in the list (*At the join*).
- **Visits:** done on its branch, but `seen` is still optional there for a move and a cancellation.
- **Leads:** `newestMessageId` is the greatest id (as text) of all the messages the page has read, not the first of the thread's page, which goes by `createdAt`. Its id can only be named, so give `useAsRead()` the reading of the chat again as its fourth argument, or what was typed is lost.
- **Projects:** its branch asks only for the papers a customer gives (`asked`): its question names both those and the rest (`papers`, `notAsked`), so the facts stay all that is `missing`, compared before `asked` is made of it.
- **People and HR:** the two figures are `onConfirm` of its month's summary; `figures` comes with the check.
- **The shell:** `markAllNoticesRead()` of `actions/notifications.ts` takes only the form's key and has to pass the id on.

#### At the join
**The two lists: `as-read-list.test.ts` of the first half stays, `as-read-waits.test.ts` goes out.** The 23 lines of this half are in it already, each under `WAITS`, and it passes over the commands of this branch as it is (tried). Three changes to it are due at the join itself:

1. `feat/vs-shell` is on `main`; the line of `notifications.notice.read_all` goes under `feat/vs-shell-panels`.
2. `ALSO_WITHOUT_A_PAGE` takes `projects.crew.save`, with a reason such as *it also makes a new one, which nobody has read*, or the list asks for a required `seen` that a new crew cannot send. The other seven stand there.
3. `shapeOf()` reads one shape alone. The input of `messaging.message.send` has two, text and template, and reads as empty: on `ASKS` it fails with "the input has no `seen`" (tried). `shapesOf()` of `as-read-waits.test.ts` reads each; take it along, and ask for the facts of every shape.

Then each line moves from `WAITS` to `ASKS` with the branch whose screen sends the facts:

| Branch | Moves, and `.optional()` comes off | Moves, and stays optional |
|---|---|---|
| `feat/vs-visits` | `projects.slot.move`, `projects.slot.cancel` | `projects.slot.confirm`, `projects.crew.save` |
| `feat/vs-customers` | `crm.account.update`, `crm.contact.update` | `crm.site.upsert` |
| `feat/vs-leads` | `calls.call.dial` | `crm.opportunity.assign`, `crm.opportunity.stage.move`, `messaging.message.send` |
| `feat/vs-projects` | `projects.subsidy.gate.approve` | `documents.request.create` |
| `feat/vs-settings-work` | `crm.commission_rule.set` | |
| `feat/vs-settings-systems` | `tally.connector.rotate` (both inputs, the action's and the command's), `privacy.contact.set` | |
| `feat/vs-people-hr` | `hr.incentive.confirm_month`, `hr.salary_sheet.issue` | |
| `feat/vs-assistants` | `knowledge.playbook.approve`, `knowledge.playbook.edit`, `knowledge.transcript.correct` | `knowledge.playbook.retire` |
| `feat/vs-shell-panels` | `notifications.notice.read_all` (`seenNotices`, a name the list knows) | |

The rows mended by the areas hold their facts under other names, which `asksFor()` does not know: `shown` (`projects.project.assign`, `projects.subsidy.application.update`), `opened` (`crm.score_rule.set`, `crm.disposition.set`, `crm.pipeline.save`, `crm.source.set`, `crm.referral_partner.set`, `documents.requirement.set`) and `openedVersion` (`projects.template.publish`, `projects.checklist.publish`). Its pattern takes these names when those lines move. `agents.settings.save` has a `seen` in each of its values and none beside them. `crm.stage.reorder`, `crm.stage.update` and `agents.config.set` ask nothing themselves: the area's new command does it in their place, and no screen of its branch calls them any more. `projects.slot.propose` is on `ASKS` for `seenAway`, which `feat/vs-visits` replaces by `seenClashes` and an optional `seen`: it stays there, and in `ALSO_WITHOUT_A_PAGE`.

#### For the lead
1. **The gap in `parseInput()`,** which seat 11 found by reading, is mended with its test on `fix/fu-as-read-a` (`apps/web/src/actions/support.ts`). It is not mended here a second time, so on this branch alone facts of another form still answer "Some details are missing or incorrect. Please check and try again."
2. `feat/vs-projects` compares the load of an approval too. With `submittedAt` held to, that is a second guard and does no harm.
3. **What conflicts,** by trial merges of 25-12-2026 with the heads above, less what each branch has with `main` already. No branch was merged and run with this one.

| Branch | Where | What to keep |
|---|---|---|
| `fix/fu-as-read-a` (0f5ccba37) | `schedule.test.ts`; this file | the import of `expectHeldToPage` and both blocks; both reports. `held-command.ts` merges by itself, with this half's cipher |
| `feat/vs-visits` | `schedule-slots.ts`, `schedule-crews.ts`, `schedule.test.ts`, and the five of `feat/vs-projects`, which it holds | theirs in the two commands: every line of this branch but a comment stands there |
| `feat/vs-projects` | `subsidy.ts` of the contracts, `subsidy-gates.ts`, `documents/request.ts`, two suites | one `ApproveSubsidyGateInput` with their two fields and `seen`; both comments; in the request this check first, then their `asked` |
| `feat/vs-settings-work` | `config.ts`, `referrals.ts`, one suite | `lastDay` in place of `effectiveTo`, beside `seen`; this branch's read of the open rule, so `lt` drops out of the imports |
| `feat/vs-people-hr` | the salary sheet's contract, command and query, `phase5.ts`, `incentives.test.ts` | `figures` beside `totals`; their `salarySheetMonth(ctx, …)`, then this check |
| `feat/vs-settings-systems` | `tally.test.ts` | both |
| `feat/vs-settings` | `held-command.ts` | theirs, which takes more and fits this half's calls |
| `feat/vs-people`, `feat/vs-settings-people`, `fix/fu-field-server`; `feat/vs-money`; `fix/fu-erase-own` | `phase5.ts` and `incentives.test.ts`; `incentives.test.ts`; `privacy.test.ts` | both |

Customers, Leads, Assistants, the shell's panels, Stock, Buying, Sales, Prices, Returns and `fix/fu-two-tabs`: nothing. `feat/vs-home-work` has what `feat/vs-projects` has, and `phase5.ts`.

#### Decided without the brief
1. `calls.call.dial` takes the last four digits and not the number's id. No page holds the id, and a call by id would ring the old number in silence where a colleague had just put another first. The press is told of the new digits before the calling rules, which would speak of a number the page never showed.
2. Any newer message holds back an answer, the customer's too. It is what the chat shows; a narrower rule (a colleague's alone) is one condition.
3. Turns of their own (an advisory lock by name) where no row can be locked first: the commission rules of a partner, a connector's keys, a company's first privacy contact. The three commands on a connector's keys take the same one.
4. `crm.account.update` locks the customer before it reads, as its update does anyway, so writes about the customer do not wait.
5. Out of the trail (`auditInput`): the facts of customers, rules and salary sheets, and the amount of a month's incentives.
6. A new crew or site sent with `seen` is refused: nobody has read it.

#### The tests
- **`expectHeldToPage()`** (`packages/domain/tests/held-to-page.ts`) runs the whole of step 9 for one command: read while the change stands open, refused with nothing changed, told again of a second change still open, and passed with what it was told. AGENTS §5 names it.
- **New:** 23 cases in 15 suites on Postgres, the visit's confirmation of half a beside them, and 24 in the list. Three presses do not wait for an open change, since nothing locks what they read, and do what was read: a call, a document asked for, a sheet.
- **Seen to fail,** again on 25-12-2026 over the 15 suites (476 green before): with the check made to pass everything 23 fail, one for each command and two for a chat; with the notices' condition and the three turns of their own taken out, those 4.

#### Checks
Each through the lock, on 25-12-2026. The code is that of `58bc54587`, with `main` at 23547e136; only this file changed after it.

- **The full suite,** `pnpm test:security`, on this lane's database (54332), never migrated before: db 3,970 passed, domain 3,705 passed, web 1,004 passed and 3 skipped; no failure. Seat 11's own, on `8fce2ddc2` (54336): 3,970, 3,702 and 981 with 3 skipped.
- **Green too:** `pnpm typecheck` (12 of 12); `pnpm lint` (whole); `pnpm format:check`; `pnpm copy-lint`; `pnpm test` (domain 4,572, web 3,653 with 1 skipped, field 702, contracts 392, ui 275, db 249, tokens 218, Tally 151 with 1 skipped, the voice agent 72, voice 51, copy-lint 20; ui, tokens and copy-lint from Turbo's cache); `pnpm build`; `js-budget`, all 139 pages, no limit raised.
- **Unchanged by it:** `pnpm db:generate` (no schema change), `pnpm db:docs`, `machines:docs`. No migration.
- **Not run:** journeys, screenshots and Lighthouse, since no screen changes; `EXPLAIN`, since no list or search is new. `main` moved to 7044118d4 (#493, Home) after the suite and is not taken in: a trial merge has no conflict, and nothing was run on the two together.
- `check-doc-links.py` names one path, in another slice's run file (`fu-label-files.md`), none here.

### fu-as-read-b (seat 16, lane 1102)

Judged at 7e4c2fdaa, 25-12-2026. *Confirmed* means run here on 54333, with the app's own roles and real second connections, or seen in the test run; *read* means followed in the code from end to end.

#### Verdict

**It may merge,** once `main` is taken in (one conflict, in a test file; "At the join"). No critical and no high finding. Every command that takes `seen` refuses a page that has gone stale, also while the colleague's change stands open, and writes nothing but its one `failed` row in the trail. One medium finding (M1, the late WhatsApp message) is better mended before the Leads page sends `seen`; until then no screen meets it.

#### What was not checked

- The whole security suite, the web suites, journeys, pictures, lint, typecheck and build: not run here. The builder's own runs are above, and the whole suites run on GitHub, whose state I did not look at.
- No other branch was merged and run with this one; "At the join" was judged by reading and by trial merges.

#### The six failing cases of the domain's suite

**Not found, so none can be called mended or open.** I looked through the run file's whole history, the bodies of the commits, `ops/seats` and half a's run file; none names six failing cases. The two nearest are something else: seat 9's list for the helper (3d0ad48d4), 13 domain cases on a used database, judged there to be leftovers; and six cases of `visits.test.ts` on older slices, mended by #417. What can be said is that nothing fails here now: the 17 suites this branch touches, `visits.test.ts` among them, ran in one go on the new database, **556 passed, none failed**. Whoever gave the number should name its source.

#### Each command

Each row was met by two people on two connections, with the colleague's change first open and then committed. For all 21 in the first 15 rows: the refusal says what stands now; the refused press wrote one `failed` row, with nothing of `seen` in it, and no event, notice, activity or idempotency row; the same key again gave the same refusal; and a press that passed, sent again with its key, gave the same answer and wrote nothing more. "Names" is whom the refusal names.

| Command | Waits for an open change | Names | Judged |
|---|---|---|---|
| `projects.slot.confirm`, `.move`, `.cancel` | yes, the visit | who changed it last | sound |
| `projects.crew.save` | yes, the crew | who changed it last | sound; a new crew with `seen` is refused `conflict`; test gap L6 |
| `crm.account.update` | yes, the customer | who changed it last | sound. A customer made a dealer meanwhile is not turned back by someone without the right: the database refuses it (tried) |
| `crm.contact.update` | yes, the contact | who changed it last | sound; test gap L6 |
| `crm.site.upsert` | yes, the site | who changed it last | sound; a new site with `seen` is refused `conflict`; test gap L6 |
| `crm.opportunity.assign` | yes, the lead | who gave it, from the timeline, also when a third person changed something else since | sound; test gap L6 |
| `crm.opportunity.stage.move` | yes, the lead | who moved it, in the same way | sound |
| `crm.commission_rule.set` | yes, by a turn a partner | who changed it last | sound |
| `calls.call.dial` | no; it does what was read | who saved the contact last | the number is right, the name can be untrue (L1) |
| `documents.request.create` | no; it does what was read | nobody | sound |
| `messaging.message.send` | yes, the chat | the colleague who answered; nobody for the customer or a template | M1; test gap L6 |
| `projects.subsidy.gate.approve` | yes, the gate | who sent it for approval | sound |
| `hr.incentive.confirm_month` | yes; met while open it answers `concurrent_change`, then what changed | nobody | sound; test gap L6 |
| `hr.salary_sheet.issue` | no; it does what was read | nobody | sound; test gap L6 |
| `knowledge.playbook.edit`, `.approve`, `.retire`; `knowledge.transcript.correct`; `tally.connector.rotate` | yes, the rule, the file, the connector's turn | the rule's last writer, without a time; the transcript's time only; nobody for a connector | sound; test gap L6 for the connector |
| `privacy.contact.set` | yes, by a turn a company | who changed it last | sound, by its own case and by reading; it was not in the run that counted rows |
| `notifications.notice.read_all` | not held; marks up to the newest one shown | nobody | L2 |

- **A press without `seen`** goes through as on `main`. Every caller but a screen sends none, and none is refused: `visit.book`, `calls.call.log`, `crm.opportunity.reassign_all`, `template.request`, `knowledge.playbook.resolve_conflict`, the drafts of Triage and the Orchestrator, the voice command, the field app's sync (it has `editedAt`), and the scripts `demo-data-loader.ts`, `tools/load/seed/fixtures.ts` and `e2e/setup/seed.ts`.
- **The presses that do not wait** do no harm: the call rings the number that was read, the documents asked for are those that were read, and the sheet is worked out from what was read.
- **What a refusal tells** is no more than the page shows. The permission and the company are checked before the facts are read, the dial's first query included, and the log line carries none of it.
- **The three advisory locks** (a partner's commission rules, a connector's keys, a company's first privacy contact) are each taken before the row, and only by the commands that write those rows, so no two wait for each other in a circle (read).

#### Findings

No critical, no high.

**M1, medium, confirmed. An answer is sent though a message of the customer's was never shown.** `packages/domain/src/commands/messaging/send-message.ts:71-76`.
- The newest message is chosen by `createdAt`, which for an inbound one is WhatsApp's own sent time (`app.whatsapp_record_inbound`). One that arrives late sorts under a reply already on the page.
- **Case:** a colleague answers "At four.", the page shows it, and "Do not come today.", sent a minute before that reply, arrives. The next answer is sent, not refused. The report says that any newer message holds back an answer.
- **Smallest mend:** newest by arrival, the greatest message id, in the command and in what the Leads page sends; and this case beside the others.

**L1, low, confirmed. A dial can name a person who did not change the number.** `packages/domain/src/commands/calls/dial-call.ts:67-82`.
- **Case:** the customer was joined into another. The refusal names whoever last saved the kept customer's contact, at a time before the page was opened.
- **Smallest mend:** `by: {}`.

**L2, low, confirmed. "Mark all as read" can mark a notice nobody saw.** `packages/domain/src/commands/notifications/own.ts:79-81`.
- **Case:** a worker's transaction that began before the newest notice shown, and committed after the panel was read: its notice carries the earlier time and is marked. The window is as long as that transaction.
- **Smallest mend:** say so in the comment; it stays in the list of notices either way.

**L3, low, read. The three advisory locks are not in DATABASE.** `docs/05-database.md` names the others (the lead form's number, price lists). One line for each.

**L4, low, read. No web test holds `seen` in the new key of a connector.** `apps/web/src/actions/tally.ts:109-125` builds the command's input anew; if `seen` fell out there, nothing would fail and every press would pass. One case in the web suite. `markAllNoticesRead()` (`apps/web/src/actions/notifications.ts:167`) still sends `{}`, as the report says, so that check starts only when the panel sends the notice.

**L5, low, read. A dial refused in the first query leaves no `failed` row.** `packages/domain/src/calls/place-dial.ts:64-74`: the check there comes before the command, unlike every other refusal of this branch. A sentence in the comment, if it is wanted so.

**L6, low, confirmed. Faults that no test sees.** The code is right in each; a later change could break it in silence. One assertion each:
- `crm.opportunity.assign`: the check that the newest timeline row still tells of today's owner (`stands`, `packages/domain/src/commands/crm/opportunity-shared.ts`). Without it an older giver would be named.
- `hr.salary_sheet.issue`: the page's mark made of its 50 lines instead of the whole month. Every company with more than 50 people could then never issue a sheet.
- `projects.crew.save`: `archived` not compared.
- `messaging.message.send` with a template: another label of the template passes (its values are held by a case), and the refusal may name the last person in the chat for a change of the template.
- What the trail must not keep (`auditInput` taken off): the facts of `seen` for `crm.contact.update`, `crm.site.upsert` and `hr.salary_sheet.issue`, and the amount for `hr.incentive.confirm_month`. The case of `knowledge.playbook.approve` holds the same thing and is the pattern.
- `tally.connector.retire_key` and `.revoke`: their turn taken out. A new key made at that moment could be compared with keys that are gone.

**For the lead, confirmed, as on `main` and not this branch's.** Triage's proposal to give a lead to somebody, approved in the Agent Inbox after a manager gave the lead to another person, takes it from the manager's choice without a word. Half a's list says of `agents.inbox.approve` that the state machine refuses a record that has moved on; for this action it does not. A follow-up: hold the approval to the owner the lead had when it was proposed.

#### The tests' strength

One fault at a time in a suite, put in, run and taken back.
- **Seen to fail (20):** the kind of timeline row not asked; the customer read without a lock; `seen.email` masked; a new site said to be read; the oldest message taken for the newest; the chat not locked; the dial held only in the command, and only before it; a commission rule that starts later closed too, and no turn for a partner's rules; the order of a crew's people counted; a visit booked or proposed not compared; the gate naming nobody; the order of the papers counted; the incentives' accruals counted for people; a playbook rule naming its maker, telling a time, and its words kept in the trail; the transcript naming who saved the file; the first privacy contact without its turn.
- **Not seen (12):** the eleven of L6, and the notices' `user_id` condition, which row-level security makes good by itself, so it needs no test.
- The helper's unit tests (`as-read`, `as-read-waits`, `unmasked-fields`): 180 passed. No fault is left: the code is that of 7e4c2fdaa.

#### At the join

Read against each head and tried with `git merge-tree`; every statement of the report holds.
- Conflicts are where it lists them for half a, Visits, Projects, Settings (work), People and Settings (systems); Customers, Leads, Assistants, the shell's panels and `main` (7044118d4) have none.
- `main` has since taken `fix/fu-erase-own` (#494, dc077ccf3), so this branch now conflicts with `main` in one file, `packages/domain/tests/commands/privacy.test.ts`, as the report foretold: keep both. `unmasked-fields.test.ts`, `notifications.ts` and `privacy/index.ts` of the contracts, `AGENTS.md` and `docs/06-api.md` merge by themselves. I tried that merge for conflicts only: the privacy suites, `unmasked-fields.test.ts` and typecheck are to run on the two together.
- Its three changes to half a's list are right: `shapeOf` reads one shape only, `projects.crew.save` is missing from the presses without a page, and the other seven are there.
- The gap in `parseInput()` is mended on half a alone, as the report says, so half a goes first or with this one.
- Only Visits sends these facts so far. For every other command the guard starts when its area's page sends `seen`.
