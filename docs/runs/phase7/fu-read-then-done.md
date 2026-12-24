# What a person read is what happens (fu-read-then-done)

| | |
|---|---|
| Branch | `fix/fu-read-then-done` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): money, stock and rights |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026, from the reviews of `feat/vs-money`, `feat/vs-settings-people` and `feat/vs-returns` |
| State | briefed |
| Next step | the list first (early check), then the mends the lead confirms |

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

### 24-12-2026, seat 9: early check (partial, the reading goes on)
By reading on `main`, not yet counted and not yet tried. The registry holds 458 commands.
- **Overwrites:** `sales.dealer_terms.set`, `procurement.po.update`, `procurement.vendor.update`, `procurement.vendor.contact.set`, `procurement.item_vendor.set`, `procurement.reorder_rule.set`, `inventory.hub.update`, `inventory.bin.update`, `catalogue.item.update`, `catalogue.kit.update`, `catalogue.pump_curve.set`, `org.channel.set`, `projects.project.assign`, `projects.crew.save`, `projects.slot.move`, `projects.subsidy.application.update`, `projects.template.publish`, `projects.checklist.publish`, `crm.score_rule.set`, `crm.disposition.set`, `crm.source.set`, `crm.caller_profile.set`, `crm.referral_partner.set`, `messaging.template.register`; given out: `finance.terms.publish`, `hr.employee.update`, `hr.shift.set`, `hr.leave_type.set`, `hr.attendance.site.set`, `hr.holiday.set`, `admin.user.role.set`, the return's lines.
- **Silent:** `pricing.list.approve`, `pricing.list.archive`, `sales.credit.release`, `sales.order.cancel`, `sales.quote.accept`, `sales.quote.withdraw`, `sales.quote.send`, `procurement.po.cancel`, `procurement.grn.post`, `inventory.count.post`, `inventory.stock.adjust`, `inventory.dispatch.ready`, `inventory.dispatch.cancel`, `hr.incentive.confirm_month`, `hr.salary_sheet.issue`, `hr.incentive.rule.archive`, `admin.user.invite`, `projects.slot.confirm`, `projects.slot.cancel`, `crm.lead.reassign_all`, `crm.opportunity.assign`, `crm.customer.merge`, `messaging.message.send`; given out: `finance.expense.reimburse`, `finance.recon.link`, `finance.milestone.waive`, `pricing.price.set`, `inventory.count.record`, the return's receive and send.
- **Wrong words:** `procurement.po.send` when the vendor's people were saved again since.

### 24-12-2026, the lead: rows for the list

- `crm.opportunity.stage.move`: a page read before the lead moved on sends it back without a word (review 2 of `feat/vs-leads`, D7).
- `projects.project.assign`, `projects.subsidy.application.update` and the gate's answer: given out to `feat/vs-projects`.
- `crm.disposition.set`, `crm.score_rule.set`, `projects.template.publish`, `projects.checklist.publish`, `documents.requirement.set`: given out to `feat/vs-settings-work`.

## Review
