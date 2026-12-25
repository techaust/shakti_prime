# fu-next-person: whoever comes next hears of it

**Branch:** `fix/fu-next-person`, from `join/two`. **Tier A** (events, notices and what they may say to whom), two reviews. **Model:** Opus 5.6 at high.

## Why
Seat 1 walked the joined product from end to end ([joined-walk](joined-walk.md)): nearly all that is still open lies between two areas, and most of that is one thing. Somebody finishes their part, and the one whose turn it is is told nowhere: W7, W9, W13, W14, W24, W32, W35, W37, W43, W45.

## The early check, before any code (`report: fu-next-person early check`, then wait for the lead)
One table of every handover in the product, story by story: what happened; whose turn it is now (by role and by who is really on it, never "everybody with the right"); what they need to know; where it stands (**Home and the list it leads to, always; the bell only for what cannot wait for the next look at Home; push only for what cannot wait an hour**); what makes it go away (the act itself, not a click); what the notice may say to whom (no price to a store, no name to who may not open the customer); how many a day that is for the busiest person. What is told today stands in it too, so that nothing is told twice. At least:
- an order confirmed whose goods are not there; goods that arrived for a waiting order; a purchase order to approve, approved, late;
- a lead sized without a quote, a quote made and not sent, an order made from a signed quote and not confirmed; a hold released: to who made the order;
- papers for the electricity company to answer, answered; a check to sign off; a survey that found other figures than the quote was made on: to who sold it;
- an order cancelled, a dispatch that left and arrived: to who sold it, on their own page of the order and the customer's history;
- leave and claims asked for, decided; a payment taken out of Tally from an order that counted on it.
Say which already exist on the branches still to join (`feat/vs-home-work`, `feat/vs-stock`, `feat/vs-sales`, `feat/vs-visits`, `fix/fu-told-whatsapp`), read there, so that each is built once.

## Then
The events exist for most of it (`packages/contracts/src/events/catalogue.ts`); a new notice kind goes the way of AGENTS §6 (both checks hold every kind there is). One notice for one thing: ten lines of one order are one. Quiet hours and the settings of notices hold for all.

## Done when
- Each row has its test: the event, the one person, the words by role, that it goes away, that nobody else is told, that it comes once when the event comes twice.
- The stories 1, 2, 4 and 5 walked again by what people are told alone.
- No page limit is raised.

## Report

### 25-12-2026, seat 20 (lane 1146): early check, every handover in the product

**83 handovers. Told today: 21. Told wrongly: 11** (too many people, too often, or the wrong words). **Told nowhere: 33. Built on a branch still to join: 14. The record's own page is enough: 4.** Read in the code on `f8b350182` and in the branches named below; nothing was run, and no code, test or migration was written.

**The five worst:**
1. **An order is confirmed and nobody in the stores hears of it** (H20 to H22): not that goods are missing, not that they have come and stand in the receiving bin, not that a whole order can be sent. Each step waits until somebody thinks of looking.
2. **A visit stays with somebody who cannot come** (H72, H73): a role changed or a last day recorded tells no Project Manager, and the customer waits for nobody.
3. **The seller is the last to know** (H12, H13, H15, H18, H47, H59): quote not made, quote not sent, order not confirmed, hold released, survey with other figures, order cancelled.
4. **A project from an order belongs to nobody and nobody is told** (H40, H46, H50, H51, H54): then its survey, the answer it waits for and its next step stay on its own page.
5. **A person never hears what was decided about them** (H65, H68, H71), and a data leak with 72 hours on the clock reaches nobody (H77).

**One fault under all of them: a bell ends by a click and by nothing else.** After a notice is written only two commands touch `read_at` (`commands/notifications/own.ts:27`, `:69`). So a lead already called, a hold already released and a chat already answered stay on the bell, and a number nobody can bring to nought is not looked at. `left_can_sign_in` and `project_step_late` alone read what is true now, and they stay unread too.

#### How to read the tables
- **E+** the event is in `events/catalogue.ts` and a worker listens; **E** it is there and nobody listens; **none** there is no event. Of the catalogue's 149 events 68 are listened to.
- **Whose turn** names the row's own column. Where no row names a person, the turn is a role's in that company, and the table says so.
- **Where it belongs** keeps the run file's rule: Home and its list always; the bell only for what cannot wait for the next look at Home; push only for what cannot wait an hour. Where the table says *Home* and no more, a bell was weighed and left out.
- **If that person is not there.** *Left, or no role any more:* a bell reaches nobody (`app.notice_recipient_ok()`, 0119:109), except where a definer names who comes next: the project's managers (H44, H55, H56), whoever holds the right (H16, H19). *Away today:* nothing in the product asks. *None named:* the role the table gives. The rule that would answer all three once is under "What I would build".
- **A day** is for the busiest person. *L* is the blueprint's size (2,000 leads a day over 45 callers, `01-blueprint.md:22`, `:580`) or the client's own 10 qualified leads a caller a day (`checklist-answers.md:158`). Every other number is my estimate, for 10 orders, 12 dispatches and 3 purchase orders a day in the busiest company and 100 people on the staff. No count of the client's stands behind those.

#### A. From the enquiry to the order

`owner` is `opportunities.owner_id`. If the owner may no longer sign in, `app.notice_recipient_ok()` tells nobody: such leads reach `leads_without_owner` only once somebody takes them away from the person. An `L` in *A day* means the size of the blueprint.

| No. | What happened | The event | Whose turn, by the row | What they need to know | Today | Where it belongs | What ends it | To whom, saying what | A day |
|---|---|---|---|---|---|---|---|---|---|
| H1 | An enquiry is given to a caller: `crm.lead.ingest`, `crm.opportunity.assign` | `crm.opportunity.assigned`, E+ | the owner; not when they took it themselves | who, where, what for | told: bell `lead_assigned` with push; Home `leads_new` | Home; bell stays: the first call has a limit in minutes | the first call | owner only; the customer's name by their own right | 45 L |
| H2<br>W2 W3 W18 W50 | An enquiry nobody can take, or a qualified lead with no converter free: `crm.enquiry.route`, `.hand_over` | `crm.enquiry.routed`, E+ | the team lead in `inbox_items.assignee_id`; none: the General Manager | a new enquiry, not called yet; or qualified, nobody free | **wrong**: bell `enquiry_routed` in words for another case; the Inbox of every role with the company's reach, where anybody's *Done* takes it away; not on their Home | Home `leads_without_owner` of the lead and the manager; bell stays | the assignment, not *Done* | the assignee and the leads above; nobody else sees it | 20 L, my estimate |
| H3 | A new lead is past its first-call limit: the scan, `app.notice_late_first_calls()` (0119:273) | none, the scan | the owner; then their team lead | how many, whose | **wrong**: bell to **every General Manager, one a lead**; Home `first_calls_late` as well | Home only, of the lead, the manager and the caller | the call | team lead: names of the team's leads | up to 200 a scan |
| H4 | A lead is qualified and handed over: `crm.opportunity.hand_over` | `crm.opportunity.assigned`, E+ | the new owner, the converter | who, what they want | told: bell; Home `leads_handed_over` | as today | the first call of the converter | owner | 20 L |
| H5 | Many leads are given on at once: `crm.lead.reassign_all` (up to 500, `reassign-all.ts:18`) | `crm.opportunity.assigned`, one a lead, E+ | the new owner | how many, from whom | **wrong**: **up to 500 bells and 500 pushes** in one minute | one bell: "38 leads were given to you" | the first look at each | owner | rare |
| H6<br>W17 | A lead leaves somebody: given to another, merged (`crm.lead.merge`) | `crm.opportunity.assigned` names only the new owner | nobody's: the old owner has nothing to do | that it is with a colleague | its page is enough: the old notice opens *We couldn't find this screen* | not told; the page says "with a colleague now" | – | no customer's name, no colleague's name | 5 |
| H7 | A colleague is given a follow-up: `crm.task.create` with `assigneeId` | none; the scan covers `callback` and `nurture` alone | `tasks.assignee_id` | what to do, by when | **nowhere**:  when it is given; a `follow_up` or `review` is not told when it is due either | Home, the callbacks line, as soon as it is due | the task done or put off | assignee | 3 |
| H8 | A callback is due, or a call was missed: the scan; `calls.missed.recorded` | E+ and the scan | `tasks.assignee_id`; the lead's owner | who, since when | told: bell `call_due`, `missed_call`; Home `callbacks_late` | as today; push is right, it cannot wait an hour | the call | assignee | 20 L |
| H9 | A chat waits for a person: the scan after 10 minutes | none, the scan | `whatsapp_threads.assignee_id` | who, since when | told: bell `whatsapp_reply_waiting`; Home `chats_waiting` | as today | the reply | assignee | 15 L |
| H10 | A duplicate; an enquiry that joined a nurtured lead | `crm.duplicate.found`, `crm.lead.attached`, E+ | the owners of both; the owner | which two; that they asked again | told: bell | bell for the second; the first is a line on the lead's page | merged or dismissed; the call | owner | 3 |
| H11 | A lead is sized and its customer has no price tier: `sales.quote.create` refuses | none; `crm.sizing.recorded`, E+, is near | an Executive: only `pricing.write` sets it | who, whose lead, what is wanted | **nowhere**: the converter reads that an Executive must, and rings one (story 1, step 6) | Home of the Executives, a line "3 customers need a price tier" | the tier set | Executive | 3 |
| H12<br>W7 W5 | A lead is sized and has no quote: `crm.sizing.record` | `crm.sizing.recorded`, E+ (the assistant alone) | the owner | who, the size, what is missing | **nowhere**: falls off *What to do next*; `feat/vs-sales` lists it under *New quote* | Home of the converter and the store, "Make the quote" | a quote of that size | owner | 5 |
| H13<br>W7 | A quote is made and not sent: `sales.quote.create` | `sales.quote.created`, E | the owner, else `quotes.created_by` | who, how much, until when | **nowhere**: `feat/vs-sales` has the view *Not sent* | Home, "Send the quote", from the hour after it is made | sent, withdrawn, quoted again | owner; the price is theirs to read | 3 |
| H14 | A quote did not reach the customer, ran out, or was accepted late | `sales.quote.sent`, `messaging.button.pressed`, E+; the scan | who sent it; the owner | which, what now | told: bell, three kinds; Home `quotes_lapsing_today`, `quotes_unanswered` | as today | sent again; quoted again | owner | 3 |
| H15<br>W7 W30 | An order is made from a signed quote, or its hold has gone, and is not confirmed: `sales.quote.accept` | `sales.quote.accepted`, E+ (told); `sales.order.created`, E | `sales_orders.created_by`; made by the platform from WhatsApp: the lead's owner | the order, that nothing goes out before *Confirm* | **nowhere**: bell `quote_accepted` says it is accepted, not that a press is missing; `feat/vs-sales` lists it as *confirmation* | Home, "Confirm the order", of the maker and the General Manager; the bell's words name it | confirmed or cancelled | maker, manager | 2 |

#### B. A dealer and the credit

`credit_held_at` keeps the hold; the rule and its figures are read only with `sales.credit.release` or `.write` (D3 of `feat/vs-sales`).

| No. | What happened | The event | Whose turn, by the row | What they need to know | Today | Where it belongs | What ends it | To whom, saying what | A day |
|---|---|---|---|---|---|---|---|---|---|
| H16<br>W31 | An order is held: `sales.order.confirm` | `sales.order.credit_held`, E+ | an Executive (`sales.credit.release`) | who, how far over | told: bell to them and the maker; Home `orders_held` of the Executive and the manager | as today; Accounts' Home comes with `feat/vs-home-work`; "An Executive decides" | released, confirmed, cancelled | the figures to who may read them; the rest: "waits, an Executive decides" | 3 |
| H17<br>W30 | Accounts enter lower dues and the order could be confirmed: `sales.dealer_outstanding.record` | none | `created_by`, no longer the Executive | that it can be confirmed now | **wrong**: both Homes go on saying *held* and *Decide* | leaves `orders_held` and joins "Confirm the order" | confirmed | maker: no figure | 1 |
| H18<br>W32 | An Executive releases the hold: `sales.credit.release` | `sales.order.credit_released`, E | `created_by`; made by the platform: the lead's owner | that it waits for their *Confirm* | **nowhere**: the line leaves both Homes | Home "Confirm the order" and the **bell**: a dealer waits, goods are not held yet | confirmed or cancelled | maker: that it is released, never the reason or a figure | 3 |
| H19 | The payments of an order could not be planned | `finance.milestones.plan_failed`, E+ | Accounts: every holder of `finance.payment.write` | which order, why | told: bell `payments_not_planned` | as today; no person is named on such work | planned by hand | Accounts, Executives | rare |

#### C. The goods

No row names who in the stores looks after an order: the turn is the Inventory Manager's of that company. Where a company has two, both see the line and the first to act takes it. **Only counts, items and the customer's name go to a store; no price ever.**

| No. | What happened | The event | Whose turn, by the row | What they need to know | Today | Where it belongs | What ends it | To whom, saying what | A day |
|---|---|---|---|---|---|---|---|---|---|
| H20<br>W9 | An order is confirmed and goods are missing: `sales.order.confirm` | `sales.order.confirmed`, E+ (draft of the project, the customer's message) | the Inventory Manager | which items, how many, for how many orders | **nowhere**: Stock reports, *Backorders*. `feat/vs-home-work`: *Running low* counts these items among others | Home "4 orders wait for goods", opens the backorders; the quantity waited for in a new purchase order | bought (a purchase order covers it), filled or cancelled | items and orders; no price | 4 |
| H21<br>W9 | All goods of an order are held and nobody made its dispatch: `inventory.reservation.fill` | `inventory.reservation.filled`, E | the Inventory Manager | who, how many items, since when | **nowhere**: `toPick` counts dispatches already made. `feat/vs-sales` has the wait on the order alone | the same line of Home, "2 orders can be sent"; no notice an item: **ten items of one order are one** | a dispatch made | the stores: no price; what is unpaid only as "waits for a payment" | 8 |
| H22<br>W8 | Goods came in and lie in the receiving bin: `procurement.grn.post` | `procurement.receipt.posted`, E | `goods_receipts.received_by`, else the Inventory Manager | how many items, which hub | **nowhere**: the order goes on waiting though the goods are there | Home "Put 5 items on their shelves" | the bin is empty | the stores | 3 |
| H23 | Stock fell under its level and a purchase order was drafted: `procurement.reorder.draft` | `procurement.po.drafted`, E+ | the Inventory Manager, to add the rates | which vendor, how many items | **wrong**: bell `reorder_drafted` to every holder of `procurement.po.write`: each Executive too; on no Home | Home of the Inventory Manager; no bell | rates in and sent on, or cancelled | never a rate in the words | 5 |
| H24<br>W43 | A purchase order waits for approval: `procurement.po.create` | `procurement.po.drafted`, E+ (reorders told alone) | who may approve that sum: the Inventory Manager under ₹2,00,000 unless they drafted it, else an Executive | vendor, sum, for whom | on a branch: Home `purchase_orders_to_approve` of the Executive; the Inventory Manager's comes with `feat/vs-home-work` | those two Homes; no bell | approved or cancelled | the sum only with `procurement.rate.read` | 3 |
| H25<br>W43 | It is approved: `procurement.po.approve` | `procurement.po.approved`, E | `purchase_orders.drafted_by`; left: the Inventory Managers | that it can go to the vendor | **nowhere** | Home "Send 2 purchase orders" | sent or cancelled | the drafter | 3 |
| H26 | The vendor's email did not go | `procurement.po.sent`, E+ | who sent it | send the PDF yourself | told: bell `po_mail_not_sent` | as today | sent by hand | sender | rare |
| H27 | A purchase order is late: 7 days after its day | none, read | the Inventory Manager | vendor, how late | told: Home `purchase_orders_late` of the General Manager; the Inventory Manager's with `feat/vs-home-work` | as built | arrived or closed | no rate | 2 |
| H28 | Held goods are let go in 2 days: `inventory.reservation.scan` | `inventory.reservation.expiring`, E+; `.lapsed`, E+ (fill) | who may hold them longer: the Inventory Manager or the General Manager; the owner asks | which order, until when | **wrong**: bell to the owner **and** every Inventory Manager; the owner can only ring; when it lapses nobody hears | Home of the Inventory Manager; bell to the owner stays, since the customer must take the goods | held longer, sent, let go | owner: no stock figure | 2 |
| H29 | A dispatch is to be picked; may leave; its papers are in | `inventory.dispatch.ready` sends none; `crm.loan.*`, E+ | the Inventory Manager | for whom, what holds it | on a branch: `/inventory` alone | `feat/vs-home-work`: *To pick*, `dispatches_to_send`; nothing more | sent | no price; "a payment is awaited" | 12 |
| H30 | A packed dispatch has no e-way bill number | none, read | Accounts or the Inventory Manager | for whom, since when | told: Home `dispatches_without_eway` of the General Manager; both others with `feat/vs-home-work` | as built | the number recorded | the value only to Accounts | 3 |
| H31<br>W14 | A dispatch leaves: `inventory.dispatch.depart` | `inventory.dispatch.departed`, E+ | nobody's turn; the engineer who will be there needs to know | when it comes | **wrong**: bell and phone `material_dispatched` to **everybody on the project**; the seller reads only *Confirmed* | engineer with the next visit there; the seller: on the order and in the customer's History, no notice | its arrival | engineer: no price; seller: that it left, never the stock | 12 |
| H32<br>W14 | It arrives: `inventory.dispatch.deliver`, `.arrive` | `inventory.dispatch.delivered`, E | the project's owner: the step *Material* | that the next step can begin | **nowhere**: the project's band says *goods arrived* | Home, in "6 projects wait for you" (H54); the seller: order and History | the step marked | as above | 10 |
| H33 | An e-way bill ends on the road | `inventory.eway.alert`, E+ | `dispatches.created_by` and the Inventory Managers | which vehicle, until when | told: bell twice, `eway_bill_lapsing`, `_lapsed` | as today; it cannot wait | extended or arrived | stores, Accounts | rare |
| H34 | A lender turns a loan down | `crm.loan.rejected`, E+ | the lead's owner | offer another way | told: bell `loan_rejected` | as today | a new loan or a waiver | owner; no reason to a store | rare |

#### D. Money

Accounts are a role, not a person on the row: everybody with `finance.*.write` of that company, usually one.

| No. | What happened | The event | Whose turn, by the row | What they need to know | Today | Where it belongs | What ends it | To whom, saying what | A day |
|---|---|---|---|---|---|---|---|---|---|
| H35 | An order is confirmed and money is asked for before the goods: only Accounts make a proforma | `finance.milestones.planned`, E | Accounts | which orders, how much, from when | **nowhere**: Payments due lists what is due | Home "Ask for the money of 3 orders": due and no proforma yet; a question first (Q6) | the proforma made, or paid | Accounts | 5 |
| H36<br>W45 | A receipt an order counted on is gone from Tally: the snapshot, `finance.recon.match` | `tally.vouchers.tombstoned`, `finance.order.unpaid`, E+ (workers) | Accounts | which order, how much, since when | **nowhere**: Tally work says *Every record is matched* | Home and Tally work, "1 record matched to an order is gone from Tally" | a person has looked: a press kept on the record, or matched again | Accounts, Executive. The seller only that a payment is awaited | rare |
| H37 | Records in Tally with no order; the daily check held back | `tally.batch.ingested`, E+; `tally.snapshot.record` sends none | Accounts | how many, how much | on a branch: the tabs of Tally work | `feat/vs-home-work`: `tally_records_unmatched`, `tally_checks_held` | matched; confirmed | purchases without a sum | 10 |
| H38 | Tally is silent, or rows are held back | none; `tally-alerts.ts`, to the owner's error tool only | an Executive (`admin.integrations.write`) | since when, which company | **nowhere**: Connections alone; Accounts' day says *Not read today* with `feat/vs-home-work` | Home of the Executive, from the second morning | read again | Executive | rare |
| H39 | An order with money paid is cancelled: `sales.order.cancel` | `sales.order.cancelled`, E+ (the unpaid part is cancelled) | Accounts, to give it back | who, how much came in | **nowhere**: the product has no word for giving money back | not built here: the owner first (Q7) | – | Accounts | rare |

#### E. A project

`projects.owner_id` is the Project Manager; **a project made from an order has none** (`create-project.ts:187`). Then `app.notice_project_people()` tells every holder of `projects.write` for the company. *The one rule* is `ProjectWaiting` (`packages/contracts/src/projects/waiting.ts`): what a project waits for and whether it is ours.

| No. | What happened | The event | Whose turn, by the row | What they need to know | Today | Where it belongs | What ends it | To whom, saying what | A day |
|---|---|---|---|---|---|---|---|---|---|
| H40<br>W9 | A confirmed order makes a project: `projects.project.draft` | `projects.project.drafted`, E+ (the assistant) | the Project Managers, until one takes it | whose, what, where | **nowhere** | Home "2 projects nobody runs", of the Project and the General Manager | an owner named | project roles: no price | 4 |
| H41 | Somebody is given a project, or named on one: `projects.project.assign` | none | the new `owner_id`; `project_assignments.person_id` | that it is theirs | **nowhere**: an engineer hears at the first visit | it then stands in the owner's line of H54; the engineer: nothing until a visit | – | project roles: no price, no cost | 4 |
| H42 | A step needs a visit | none, read | who books: the owner, else any Project Manager | which, since when | on a branch: the schedule's queue | `feat/vs-home-work`: `visits_to_book` | booked | project roles: no price, no cost | 6 |
| H43 | A visit is booked, moved or cancelled | `projects.visit.booked`, `.cancelled`, E+ | the engineer, each of the crew | where, when | told: bell and phone, two kinds. One taken from somebody: `feat/vs-visits`, `projects.visit.people_changed`, in the same two kinds | as built | the visit over | engineer: name and place | 5 |
| H44 | The customer was not told of a visit's end, or of its time | `projects.visit.cancel_not_told`, E+; `.time_not_told` on the branch | who did it, else the project's people | ring them | on a branch: bell `visit_cancel_not_told` | `fix/fu-told-whatsapp` and `feat/vs-visits`: `visit_time_not_told` | only by a click: nothing records that call | project roles: no price, no cost | 2 |
| H45 | A customer chose a time for a visit: `projects.visit.propose` | none of its own | who books | confirm it before it passes | **nowhere**: the band says *visit to confirm* | in H54's line | confirmed or gone by | project roles: no price, no cost | 2 |
| H46<br>W13 | The survey is sent in: `projects.survey.submit` | **none** | the owner: the next step | that it is in, by whom | **nowhere**: the step still says *A visit is booked* | in H54's line; the step and *What has happened* name it | the step marked | project roles: no price, no cost | 3 |
| H47<br>W13 | And its depth, drop, load or roof differs from the size the quote was made on | **none** | the lead's owner, who sold it | which figure, from what to what; the goods may be wrong | **nowhere** | Home and the **bell**: goods may leave today. "Differs" is worked out by the sizing's own engine, not by a limit of mine (Q5) | sized again, or "The size stands", a press | owner of the lead: the measures, no address of another customer | 1 |
| H48 | Papers of the customer came in | `messaging.media.checked`, E+ | the owner; who may file them | from whom, how many | on a branch: Papers and approvals | `feat/vs-home-work`: `papers_to_file` | filed or turned down | identity papers only with `documents.sensitive.read` | 8 |
| H49 | Its papers are whole, or an approval came back: to send | `projects.subsidy.gate_rejected`, E | the owner | which step, why it came back | on a branch: the band | `feat/vs-home-work`: `approvals_to_send` | sent | project roles: no price, no cost | 3 |
| H50<br>W24 | The approval is sent: `projects.subsidy.gate.submit`, `.resubmit` | `projects.subsidy.gate_submitted`, E | who may answer and did not send it (`subsidy_gates.submitted_by`): the General Manager, another Project Manager | which, since when | **nowhere**: neither on Home nor in the bell; the queue of `feat/vs-visits` shows it | Home "2 answers of the electricity company to record"; no bell, the answer comes in days | answered | project roles: no price, no cost | 3 |
| H51<br>W24 | The answer is recorded: `.gate.approve` | `projects.subsidy.gate_approved`, E | `projects.owner_id`, else `submitted_by` | go on | **nowhere** | in H54's line | the step marked | project roles: no price, no cost | 3 |
| H52<br>W43 | A quality check is filled in: `projects.qc.submit` | `projects.qc.submitted`, E | who may sign and did not fill it in | which, by whom | on a branch: the queue | `feat/vs-home-work`: `checks_to_sign` of the Project Manager; add the General Manager, for when the manager filled it in | signed or turned down | project roles: no price, no cost | 3 |
| H53 | It is turned down | `projects.qc.rejected`, E+ | `qc_inspections.submitted_by`, while on the project | what to do again | told: bell and phone `qc_rejected` | as today | filled in again | project roles: no price, no cost | 1 |
| H54 | A step or the project can be ended: installed, signed over (`projects.handover.sign`), arrived | `projects.project.milestone_completed`, E+ (the assistant); the signature sends none | the owner | how many, the oldest first | **nowhere**: *Needs attention* of the list | Home **"6 projects wait for you"**: *the one rule*'s kinds that are ours and have no line of their own | the step marked | project roles: no price, no cost | 15 |
| H55 | A step is late: `projects.sla.alert` | `projects.sla.alerted`, E+ | the owner, else the General Managers | which, how late | **wrong**: three times: bell `project_step_late`, Home `projects_late`, the Inbox's suggestion | Home; the bell once; the Inbox no more once it is told | the step done, or answered | project roles: no price, no cost | 4 |
| H56 | The order of a project with work done is cancelled | `projects.project.order_cancelled`, E+ | the owner, else the Project Managers | close it | told: bell | as today | closed | project roles: no price, no cost | rare |
| H57 | A maintenance year begins or ends | `projects.cmc.reminder_due`, E+ | the General Managers | plan or renew | told: bell, two kinds | as today | renewed or let end | project roles: no price, no cost | 1 |
| H58 | Somebody checks in at a job with no site | `projects.project.site_missing` on the branch | the owner, else the Project Managers | enter the site | on a branch | `fix/fu-field-server`: `project_site_missing` | the site entered | who checked in is not named | rare |

#### F. A job that goes wrong

| No. | What happened | The event | Whose turn, by the row | What they need to know | Today | Where it belongs | What ends it | To whom, saying what | A day |
|---|---|---|---|---|---|---|---|---|---|
| H59<br>W35 W43 | An order is cancelled: `sales.order.cancel` | `sales.order.cancelled`, E+ (project, money, incentives) | the lead's owner, who sold it; made by hand: `created_by` | which, why | **nowhere**: not Home, not the bell, not the customer's History | the **bell**: the seller may promise something in the next hour; the steps in the customer's History | read: nothing is to be done | the seller reads the reason; the stores read "cancelled" alone | 1 |
| H60<br>W29 | A return is decided and is to be credited: `inventory.return.dispose` | `inventory.return.closed`, E | Accounts, to write the credit note in Tally | who, what came back, of which order | **nowhere** | Home of Accounts, "Write 1 credit note"; after W29's own question | Tally's credit note matched to the order | Accounts: the sum; the stores: none | 1 |
| H61 | A return is received, a count sent back, a warranty claim moved on: the stores' own next step | `inventory.return.received`, `inventory.warranty.*`, E | the same Inventory Manager | – | its page is enough: figures of `/inventory`; claims at the supplier with `feat/vs-home-work` | widen that line to every claim that is ours | – | the stores: no price | 2 |
| H62<br>W27 | A customer rings about a fault and the seller cannot raise a claim | `inventory.warranty.raised`, E | the Inventory Manager, once the seller may raise it | who, which serial | its page is enough: only they can raise it | a right first (`feat/vs-returns`, the lead); then H61's line | – | no cost | 1 |
| H63 | A stock count is begun, asked for again, or sent in | none for all three | the counters; then the Inventory Manager | which hub, how far | on a branch: Stock counts | `feat/vs-home-work`: the store's *Stock count*, `counts_to_check` | counted; posted | a counter never what was expected | 1 |

#### G. The people

`assertManagesEmployee()` (`packages/domain/src/hr/scope.ts:13`) lets **anybody with the right for the company** decide; only a team lead needs to be the person's manager. So a leave or a claim stands on several Homes and is nobody's. The rule proposed: the turn is `employees.manager_id`'s where they may decide and are not away, else the General Manager's, and HR sees all; Q1. **Nowhere is it said why somebody is away.**

| No. | What happened | The event | Whose turn, by the row | What they need to know | Today | Where it belongs | What ends it | To whom, saying what | A day |
|---|---|---|---|---|---|---|---|---|---|
| H64<br>W37 W38 W43 | Leave is asked for: `hr.leave.request` | **none** | the rule above; HR's and the General Manager's own: an Executive | who, which days, what is left, who else is away, which visits | **wrong**: Home `leave_to_decide` of the team lead and every General Manager; HR with `feat/vs-home-work`; no Executive, so HR's own request stands nowhere; a named manager who may not decide is not told | Home, of the one; add the Executive for HR's own | decided or taken back | the decider: days and dates; the kind of leave only to HR | 2 |
| H65<br>W37 W43 | It is decided, or HR takes it back: `hr.leave.approve`, `.reject`, `.withdraw` | `hr.leave.approved`, `.changed`, E+ (the schedule); refused: **none** | `leave_requests.requested_by` | yes or no, the days | **nowhere** | the **bell**, and push: people book a train on it | read | the person alone: the note stays on the page | 2 |
| H66<br>W36 | It is approved over a visit | `projects.visit.person_away` on the branch | the project's owner | which visit needs somebody | on a branch | `feat/vs-visits`: `visit_person_away`; the question before the approval was found on no branch | another person, another day, or cancelled | that they cannot come; never why | 1 |
| H67 | A check-in away from the office, or a day to correct, waits: `hr.attendance.check_in`, `hr.regularisation.request` | **none** | the rule above | who, which day | on a branch: Attendance | `feat/vs-home-work`: `attendance_to_decide` of HR; add the team lead | decided | the distance, no place on a map | 3 |
| H68 | It is decided: `hr.attendance.review`, `hr.regularisation.approve`, `.reject` | **none** | the person | whether the day counts | **nowhere** | turned down: the same bell as leave; accepted: My work alone | read | the person alone | 3 |
| H69<br>W43 | A claim is sent in: `finance.expense.claim.submit` | **none** | the rule above; then Accounts | who, how much | **wrong**: Home `claims_to_check` of the team lead; the Project Manager and Accounts with `feat/vs-home-work`; no General Manager, who may approve | Home, of the one | approved or turned down | the sum to who decides | 5 |
| H70 | The manager approved it; Accounts approved it | **none** | Accounts, another person than the manager | how many, how much | on a branch: Expense claims | `feat/vs-home-work`: `claims_to_check`, `claims_to_pay` | paid | as the record allows | 5 |
| H71<br>W43 | It is turned down: `finance.expense.claim.reject` | **none** | `expense_claims.employee_id`'s sign-in | why, and that it can be sent again | **nowhere**: My work shows it | the same bell as leave. Paid: not told, the money says so | read, or sent again | the person alone | 1 |
| H72<br>W40 | Somebody's role is changed or taken: `admin.user.role.set` | `admin.user.roles_changed`, `projects.visit_people.changed`, E+ (the schedule) | the owner of each project with a visit of theirs still to come | which visits need somebody | **nowhere**: nobody | the kind `visit_person_away` of `feat/vs-visits`, once a project | as H66 | that they cannot come; not that they changed role | rare |
| H73<br>W41 | Somebody leaves with work in hand: `hr.employee.deactivate` | `hr.employee.left`, E+ (the Executives) | the same owners; their leads: the team lead | which visits, how many leads | **nowhere**: the Executive's question names the visits once; the Project Manager hears nothing | as above, and `leads_without_owner` | as H66 | not that, nor why, they left | rare |
| H74 | They can still sign in | `hr.employee.left`, E+, and the scan | the Executives | close it | told: bell `left_can_sign_in`, whose words follow what is true; Home | as today | closed | Executives alone | rare |
| H75 | An Executive invites somebody; HR takes somebody back | `admin.user.invited`, `hr.employee.reinstated`, E | HR, to put them on the staff list; an Executive, to open the sign-in | who, which company | **nowhere**: no shift, no leave, no pay until somebody notices | Home of HR "1 person who signs in is not on the staff list"; of the Executive the other way round | on the list; opened | HR reads names of staff already | rare |
| H76 | A month is over: incentives, the salary sheet | none for either | HR, then Accounts | which month | on a branch: their pages | `feat/vs-home-work`: *Month end* | confirmed; made | as the record allows | monthly |

#### H. The office

| No. | What happened | The event | Whose turn, by the row | What they need to know | Today | Where it belongs | What ends it | To whom, saying what | A day |
|---|---|---|---|---|---|---|---|---|---|
| H77 | A person asks to see or erase their data, or a leak is found: `privacy.request.log`, `privacy.incident.record` | **none** | `privacy_requests.handled_by`, else every holder of `privacy.write` | what, and by when: 30 days, 72 hours (`workshop-defaults.ts:1026`) | **nowhere**: the pages mark it late once it **is** late | Home from the day it is logged; the **bell** at once for a leak and 5 days before a case is due | answered; the board and the people told | no name in the words | rare |
| H78 | The rest of an erasure can be done | `app.notice_erasures_ready()`, the scan | the holders of `privacy.write` | finish it | told: bell `erasure_ready` | as today | finished | no name | rare |
| H79 | Guidance is drafted for the assistants: `knowledge.playbook.draft` | `knowledge.playbook.changed`, E+ (the check) | an Executive | how many drafts | **nowhere**: the Playbook alone | Home of the Executive, with the price lists | approved or taken back | Executives | rare |
| H80 | A new price list is not whole | none, read | an Executive | which | told: Home `price_lists_unpriced` | as today | whole and approved | Executives | rare |
| H81<br>W18 | An assistant suggests something, or acted by itself | `agents.action.executed`, E+; inbox items | the lead's owner; who may do that work | what, for whom | **wrong**: the Inbox and its number, the same row at everybody with the company's reach; bell `agent_acted` for each act | the Inbox of the one; **no bell for each act**: a line a day on Home | approved, refused | as the customer's page | 10 L |
| H82 | An assistant asks for approval again; the briefing is ready; feedback came | `agents.autonomy.demoted`, `.briefing.recorded`, `help.feedback.submitted`, E+ | the Executives; the General Managers too for the briefing | – | told: three kinds of bell | the briefing: its card on Home is enough, no bell (Q3) | – | Executives | 2 |
| H83 | A file is brought in, or could not be: `imports.job.fail` | `imports.job.committed`, `.failed`, E | `import_jobs.created_by` | how many rows, what stopped it | its page is enough: the page they stand at | not told: they are looking at it; a failed one stays first in the list | – | Executives | rare |

#### Where each finding of the walk stands
W2: H2; W3: H2; W5: H12; W7: H12, H13, H15; W8: H22; W9: H20, H21, H40; W13: H46, H47; W14: H31, H32; W17: H6; W18: H2, H81; W24: H50, H51; W27: H62; W29: H60; W30: H15, H17; W31: H16; W32: H18; W35: H59; W36: H66; W37: H64, H65; W38: H64; W40: H72; W41: H73; W43: H24, H25, H52, H59, H64, H65, H69, H71; W45: H36; W50: H2.

The run file's own list: goods missing H20, goods arrived H21 and H22, a purchase order to approve, approved, late H24, H25, H27; sized without a quote H12, a quote not sent H13, an order not confirmed H15, a hold released H18; papers to answer H50, answered H51, a check to sign H52, a survey with other figures H47; an order cancelled H59, a dispatch left and arrived H31, H32; leave asked and decided H64, H65, claims H69 to H71, a payment gone from Tally H36.

#### What is told today: the bell
35 kinds (`packages/contracts/src/notifications.ts:91`), written by `packages/domain/src/commands/notifications/notify.ts`. All of them end by a click.

| Kind | `notify.ts` | Who is told | Handover | What is wrong |
|---|---|---|---|---|
| `lead_assigned` | 54 | the lead's owner | H1, H4, H5 | one a lead, also when 500 move at once |
| `duplicate_found` | 70 | the owners of both | H10 | - |
| `enquiry_routed` | 84 | the assignee | H2 | words of another case; the Inbox shows it to all |
| `order_credit_held` | 95 | the maker; every holder of `sales.credit.release` | H16 | - |
| `eway_bill_lapsing`, `eway_bill_lapsed` | 111 | the maker; every Inventory Manager | H33 | - |
| `reservation_expiring` | 129 | the order's owner; every Inventory Manager | H28 | too many: the owner can do nothing in the product |
| `quote_accepted` | 146 | the owner, unless they did it | H14, H15 | does not say that *Confirm* is missing |
| `whatsapp_quote_not_sent` | 166 | who sent it | H14 | - |
| `whatsapp_quote_expired` | 186 | the owner | H14 | - |
| `enquiry_attached` | 206 | the owner, unless they did it | H10 | - |
| `po_mail_not_sent` | 224 | who sent it | H26 | - |
| `reorder_drafted` | 237 | every holder of `procurement.po.write`, all Executives too | H23 | too many; on no Home |
| `payments_not_planned` | 253 | every holder of `finance.payment.write` | H19 | - |
| `missed_call` | 269 | the owner | H8 | - |
| `project_order_cancelled` | 286 | the owner, else every `projects.write` | H56 | - |
| `loan_rejected` | 302 | the lead's or the customer's owner | H34 | - |
| `feedback_received` | 330 | the Executives | H82 | - |
| `agent_acted` | 346 | who the work was for | H81 | one for each act |
| `project_step_late` | 381 | the owner, else the General Managers | H55 | three times: here, Home, the Inbox |
| `cmc_year_due`, `cmc_ending` | 397 | the General Managers, else the Executives | H57 | - |
| `visit_assigned`, `visit_cancelled` | 414, 435 | the engineer, the crew; also their phone | H43 | - |
| `visit_cancel_not_told` | 449 | who cancelled, else the project's people | H44 | - |
| `qc_rejected` | 468 | who filled it in; also their phone | H53 | - |
| `material_dispatched` | 483 | everybody on the project; also their phones | H31 | too many: only one of them is there when it comes |
| `left_can_sign_in` | 499, 819 | the Executives | H74 | - |
| `agent_demoted` | 502 | the Executives | H82 | - |
| `chief_briefing` | 517 | the Executives and General Managers | H82 | twice: the card on Home says the same |
| `call_due` | 821 | the assignee | H8 | - |
| `quote_expiring` | 829 | the owner | H14 | - |
| `first_call_late` | 837 | every General Manager | H3 | too many: one a lead; Home says it as one line |
| `whatsapp_reply_waiting` | 845 | the assignee | H9 | - |
| `erasure_ready` | 856 | every holder of `privacy.write` | H78 | - |

Every kind is pushed to the person's browsers unless they turned it off or it is their quiet time (`notifications/push-plan.ts`). Four also reach the phones: `visit_assigned`, `visit_cancelled`, `qc_rejected`, `material_dispatched`. So today *push* and *bell* are one thing, and the run file's third step, push only for what cannot wait an hour, does not exist yet.

#### What is told today: Home and the menu
`apps/web/src/screens/home-waiting.ts:285` (what waits), `:305` (the day line alone), `:311` (behind a figure):

| Role | Lines of Home here | With `feat/vs-home-work` |
|---|---|---|
| Cold Caller | `callbacks_late`, `leads_new`, `chats_waiting` | the same |
| Lead Converter | `orders_payment_late`, `leads_handed_over`, `chats_waiting`, `quotes_unanswered`; a figure `quotes_lapsing_today` | the same |
| Team lead | `leads_without_owner`, `leave_to_decide`, `claims_to_check`; the day `team_calls_late` | the same |
| General Manager | `first_calls_late`, `purchase_orders_late`, `projects_late`, `leads_without_owner`, `orders_held`, `dispatches_without_eway`, `leave_to_decide`; a figure `people_not_in` | the same |
| Executive | `orders_held`, `purchase_orders_to_approve`, `price_lists_unpriced`; the day `first_calls_late`; figures `customers_past_due`, `projects_late` | the same |
| Store Manager | none, the old cards | `callbacks_late`, `dispatches_to_collect`, `quotes_lapsing_today`; goods out and in, running low, the count |
| Inventory Manager | none, the figures of `/inventory` | `dispatches_without_eway`, `dispatches_to_send`, `purchase_orders_late`, `purchase_orders_to_approve`, `counts_to_check`, `claims_at_supplier`; to pick |
| Project Manager | none | `projects_late`, `visits_to_book`, `checks_to_sign`, `approvals_to_send`, `papers_to_file`, `claims_to_check`; clashes |
| Field Engineer | none | the job of this hour, the next visits |
| Accounts | none, dealer credit | `dispatches_without_eway`, `orders_held`, `tally_records_unmatched`, `tally_checks_held`, `claims_to_check`, `claims_to_pay`; month end |
| HR | none | each leave asked for, `attendance_to_decide`; month end |

**The menu has two numbers and no more:** the Inbox (`components/shell/app-shell.tsx:89`) and the bell. No entry of an area carries one, and none is proposed: Home is that place.

**Told twice on purpose, and right:** a call due, a chat, a hold, a quote that ends stand on Home and on the bell. **Told twice and wrong:** H55 three times, the briefing (H82), the first call that is late (H3).

#### What is on other branches, so that each is built once

| Branch, at | What it brings of this | Left for this slice |
|---|---|---|
| `feat/vs-home-work` `8c68d355c` | the six homes; 12 kinds: `dispatches_to_send`, `counts_to_check`, `claims_at_supplier`, `visits_to_book`, `checks_to_sign`, `approvals_to_send`, `papers_to_file`, `tally_records_unmatched`, `tally_checks_held`, `claims_to_pay`, `dealers_over_limit`, `attendance_to_decide` (H24, H29, H37, H42, H48, H49, H52, H63, H67, H70, H76) | the lines of cut 2 stand on its frame. No new bell there |
| `feat/vs-sales` `bf0819499` | what an order waits for (`OrderViewWait`: credit, confirmation, payment, loan, stock, ready), its History and papers, the quotes *Not sent*, the leads ready for a quote; its run file names this slice for W7, W9, W14, W32, W35 | the lines of Home and the bells; the reads can be asked again |
| `feat/vs-stock` `a525a2a39` | who waits for an item (`ItemWaiterDto`), the dispatch list with what holds each | no word for goods to be put on a shelf, no figure for orders that wait |
| `feat/vs-visits` `850d2f346` | `visit_person_away` and `visit_time_not_told`; `projects.visit.people_changed`; one queue of papers, approvals and checks | H72 and H73 join `visit_person_away`, whose title says "will be on leave" and has to say "cannot come" |
| `fix/fu-told-whatsapp` `9f4a897ef` | `visit_time_not_told`, the same as on `feat/vs-visits` | nothing |
| `fix/fu-field-server` `bdc16dbd9` | `project_site_missing` with `projects.project.site_missing`; a check-in without a site and a claim changed on two devices are taken or refused in words | nothing: neither waits for a colleague |
| `fix/fu-erase-own`, on `main` and here | `erasure_ready` | the day a case is due, and leaks (H77) |
| `feat/vs-shell-panels` `170275d8f` | `NOTICE_REACH`, who can be told of each kind; a notice names its project, dispatch, purchase order and vendor, each by the reader's own right | each new kind needs its line there, and the suite of that branch holds it to the definers |
| `feat/vs-assistants` `bdcf2c105` | the Inbox drawn again; `decidable()` still lets routed work through for everybody in reach | W3 and W18 (H2, H81) are not mended there |

**A trap at every one of these joins:** the types check of `notifications` and of `notification_preferences` is redefined by each branch that adds a kind (`feat/vs-visits`, `fix/fu-told-whatsapp`, `fix/fu-field-server`, `main`). The last one applied wins and Git shows no conflict in the SQL. Cut 1 therefore starts after all four are in.

#### Security of it
1. **A notice stays ids and codes.** The words come from the catalogue and the names are read when the person opens the bell, under their own policies (`queries/notifications/notices.ts:77`). So somebody who may not open the customer reads "a customer". A push carries the words without any name today, and that stays.
2. **The workers' principal reads no order, lead, leave or claim** (ADR 0020). Each new bell needs one narrow definer behind `app.require_notice_sender()`, which gives back people's ids and the record's id and nothing else:
   - who sold an order, or made it when no lead stands behind it (H18, H59);
   - whether a survey differs from the size of the quote, as yes or no with the lead's owner; the figures are read by the owner on the page (H47);
   - whom a request is about: leave, correction, check-in, claim; never the reason (H65, H68, H71);
   - the owners of the projects with a visit still to come of a person, by project; not why (H72, H73);
   - the holders of `privacy.write` and the case (H77);
   - which open notices are over (the mechanism of cut 1).
3. **No price to a store.** "Orders wait for goods" and "orders can be sent" read `sales_orders`, whose row policy gives them a whole order or none. They go the way of the dispatcher's definers of `fu-orders-without-prices`: number, customer, items, no total.
4. **No supplier's rate:** a purchase order's sum stands in a line only with `procurement.rate.read`; the drafter's line says the vendor and the number.
5. **Who signs in is the Executive's to manage** (`admin.users.write`). H75 gives HR a name and a company only, for people with a role there and no staff record. Whether HR's own read answers that already is for the builder to look up; if not, it is one definer.
6. **Nothing across companies:** each event carries its company, each definer filters by it, and Home asks company by company as today. H75 names one company at a time, so HR of one does not learn of a role in another.
7. **Never why somebody is away.** H66, H72 and H73 use one sentence, "The person on this visit cannot come", so that leave, a new role and a last day look alike.
8. **What `app.notice_recipient_ok()` does not see:** it asks for an active sign-in with a role in the company, not whether the person is away today. A bell to somebody on leave waits for them. Home of the General Manager is the second pair of eyes for H18 and H47: they stand there after a day.

#### What I would build
**The turn, once** (`packages/domain/src/turns/`): who is next on an order (`created_by` if a person, else the lead's owner, else the General Manager), a project (`owner_id`, else the Project Managers), a request (Q1). The bells and Home ask the same rule, so the two cannot name different people.

**Cut 1, the bell: one lane, Tier A.** After `feat/vs-visits`, `fix/fu-told-whatsapp`, `fix/fu-field-server` and `feat/vs-shell-panels` are in.
- **A bell goes away by the act.** A definer with one question a kind marks as read what is over; the scan that runs every five minutes asks it, and so does the event that ends it. Marked, not deleted; the panel says "Done".
- **Four new kinds:** `order_changed` (released, cancelled; H18, H59), `survey_differs` (H47), `request_decided` (H65, H68, H71), `privacy_due` (H77).
- **No new kind** where words are enough: `quote_accepted` names the press that is missing (H15), `enquiry_routed` follows the lead's stage (H2), `lead_assigned` counts when many come at once (H5), `visit_person_away` takes H72 and H73.
- **Four kinds leave the bell for Home,** if the lead agrees (Q3): `first_call_late`, `reorder_drafted`, `agent_acted`, `chief_briefing`. `material_dispatched` goes to the engineer of the next visit alone, `reservation_expiring` no longer to the Inventory Managers.
- **Counted:** 35 here, 3 on the branches, 4 new, 4 fewer: 38.
- **Five new events:** `projects.survey.submitted`, `hr.leave.rejected`, `hr.attendance.decided`, `finance.expense.rejected`, `privacy.incident.recorded`. One begins to be listened to: `sales.order.credit_released`. Those of a cancelled order, leave, a role changed and a person who left have a worker already and gain the notice.
- **Touches:** `events/catalogue.ts`, `notifications.ts`, `notify.ts`, `workers/events/registry.ts`, `workers/notify/notify-event.ts`, `screens/notices.ts`, five commands that emit, one or two migrations (both checks, the definers), `en.json`, SECURITY and `docs/data`.

**Cut 2, Home: one lane, Tier A** (reads for roles without prices). After `feat/vs-home-work` and `feat/vs-sales`. Reads and lines only, no event. Each number is the length of the list it opens.

| Home of | New lines | A line that exists and joins this role |
|---|---|---|
| Lead Converter, Store Manager | make the quote (H12), send the quote (H13), confirm the order (H15, H17, H18), the survey has other figures (H47) | |
| Team lead | | `attendance_to_decide` |
| General Manager | orders not confirmed for a day; projects nobody runs; answers to record | `claims_to_check`, `checks_to_sign` |
| Executive | customers without a price tier (H11), Tally silent (H38), guidance to approve (H79), a sign-in to open (H75), privacy cases (H77) | `leave_to_decide`, for HR's own |
| Inventory Manager | orders wait for goods (H20), orders can be sent (H21), goods for their shelves (H22), purchase orders to send (H25) | reorders without rates join the approvals; `claims_at_supplier` becomes every claim that is ours |
| Project Manager | projects nobody runs (H40), answers to record (H50), projects that wait for you (H45, H46, H51, H54) | |
| Accounts | a receipt gone from Tally (H36), credit notes to write (H60) | |
| HR | who signs in and is not on the staff list (H75) | |

The Inventory Manager's list grows to ten kinds at most. It names a kind only while something waits, so the page is no longer on a quiet day; `/home` stands at 183.9 of 185 kB with the six homes, and new kinds are lines of a table, drawn by the server.

**Cut 3, on the pages: small, by the area that owns each.** The order's steps in the customer's History (`feat/vs-customers`); the survey in the project's step and in *What has happened* (projects); the quantity waited for in a new purchase order (buying); routed work in the Inbox to its person and those above, closed by the assignment (`feat/vs-assistants`); *Put on their shelves* on the receipt (buying with stock).

**The order:** cut 1's mechanism first, then its kinds, then cut 2, then the stories 1, 2, 4 and 5 walked again. Cut 3 can run beside. Two lanes never share a file but `en.json`: cut 1 owns the notices, cut 2 `queries/home` and `home-waiting.ts`.

#### What I would not tell at all
- **A dispatch that left or arrived, to the seller** by a bell: twelve a day to nobody whose turn it is. The order's page and the customer's History say it.
- **A lead that went to a colleague:** the old owner has nothing to do.
- **A claim that was paid, a correction accepted, a check signed:** the money, the day and the step say it.
- **A claim, a return or a count that moved on to its own person's next step,** and an import's end: they stand in front of it.
- **Goods for a purchase that a cancelled order had asked for:** the stock report and *Running low* are the answer, and a line would come too late to stop the vendor.
- **Every item that came in:** ten items of one order are one line; a bell an item would be the first thing people turn off.
- **A reminder of a bell:** what waits stands on Home until it is done.

#### Questions for the lead or the owner
1. **Who decides a leave or a claim?** Today anybody with the right for the company, so nobody in particular. *I recommend:* the person's named manager where they may decide and are at work, else the General Manager; HR sees all, and an Executive decides HR's own. The rights do not change, only whose list it stands on. The owner's (W38).
2. **May a bell go away by itself?** *I recommend yes,* shown as "Done" and kept. Without it four more kinds make the bell worse.
3. **May the four kinds leave the bell?** *I recommend yes* for `reorder_drafted`, `chief_briefing` and `agent_acted`; `first_call_late` is the General Manager's by the product's requirements (RPT-04, criterion 2), so that one is the owner's.
4. **Does push get a rule of its own?** *I recommend* a second default a kind: pushed at first are calls, chats, visits, e-way bills on the road, a decided request, a released or cancelled order, a leak; every other kind shows in the bell alone until the person turns push on.
5. **When does a survey differ?** *I recommend:* the sizing's own engine is run again on the survey's figures, and it differs when another size comes out or the pump no longer lifts the water. No limit in metres is invented.
6. **Who asks for a proforma, and when?** Only Accounts may make one. *I recommend* a line for them once a payment is due and none was made, after the lead has settled W10, since *before dispatch* falls due too late.
7. **What becomes of money paid on an order that is cancelled?** The product has no word for it. *I recommend* no code now: the owner and the CA say how it is given back, and until then the question before a cancellation says how much came in.
8. **Two Inventory Managers in one company:** both see the same lines, and the first act ends them. *I recommend* that this stays, with no owner on an order in the stores.
9. **How long may an order stand unconfirmed, a quote unsent, before the General Manager sees it?** *I recommend* one day for each, as named defaults the workshop can change.

**Not checked:** nothing was run, so *told* means what the code does and not what a bell showed; WhatsApp to customers is not counted as a handover; of the branches the files named were read, not their screens; `feat/vs-leads`, `feat/vs-returns` and `feat/vs-people-hr` were searched for words only.

### 25-12-2026, the lead: the table is approved, and the answers

This is the best page written in this push. **The tables, the turn as one rule, the three cuts and what is not told at all stand.** The questions:
1. **Asked of the owner,** with your recommendation (W38). Build so that the one rule of the turn holds the answer, and the rights do not change.
2. **Yes.** A bell ends by the act, is shown as *Done* and kept.
3. **Yes** for `reorder_drafted`, `chief_briefing`, `agent_acted`. `first_call_late` stays on the General Manager's bell, as the requirement says, but as **one** that counts ("12 leads are past their first call"), brought up to date by the scan and ended when none is left.
4. **Yes,** with your list of what is pushed at first. Whoever has chosen already keeps their choice.
5. **Yes,** by the sizing's own engine.
6. **Yes,** the line once a payment is due and no proforma was made; what counts as due before a dispatch comes with W10 (`fu-goods-and-money`).
7. **Asked of the owner.** Until then the question before a cancellation says how much came in, and Accounts get the line "Money came in for 1 cancelled order" (H39): it names the fact and promises nothing.
8. **Yes. 9. Yes,** one day each, named defaults.

**Now, on this branch: cut 1's mechanism and its corrections of what is told today:** the definer that ends a bell by the act, *Done* in the panel, one bell where many leads come at once (H5), the four of question 3, the push defaults, and the words of `enquiry_routed` and `quote_accepted`. The mechanism holds a kind it does not know as "ends by a click", so that a branch that joins later breaks nothing, and a test names every kind with how it ends. **The new kinds and events of cut 1 follow** once visits, what is told on WhatsApp, the field server and the shell's panels stand on `join/two`: the lead says when. **Cut 2** becomes a lane of its own after Home for work and Sales. **Cut 3** goes to the areas.

Tier A: two reviews at the end of cut 1.

### 25-12-2026, seat 20 (lane 1149): cut 1, the mechanism and the corrections

**Built, with `join/two` taken in twice at the end (`241cf5805`, then `77cb18299`).** A bell ends by the act that settles it. Opus 5.6 at high, seat 20 (lane 1149). No new kind, no new event, no right changed. **Neither type check is rewritten here.**

#### What a person sees differently
- A lead called, a hold released, a chat answered, a visit moved: the bell counts it no more, for everybody who was told, whoever did it. The panel keeps it and says **Done**; an alert that had not left is not sent.
- A colleague's leads given on at once are **one** bell, "38 leads were given to you". Leads of a next step within 30 minutes join it, and it counts again.
- The General Manager has **one** bell for each company, "12 leads are past their first call", with Home's number. It opens Home's list and ends with the last lead.
- The morning briefing, a drafted reorder and an assistant's own act ring no bell.
- Alerts come at first only for what cannot wait an hour.
- "A quote was accepted. Confirm its order", and for a new enquiry how it stands.

#### What is built
| No. | What | Where | Test |
|---|---|---|---|
| 1 | A bell ends by the act, in the act's own transaction. The runner hands every record a command changed (what it audits, inner commands' too) to `app.end_notices()` as its last statement. Whether a notice is over is worked out from the records in one function, `app.notice_over()`. So a command of a later branch ends bells without a line of its own | `notifications/notice-ends.ts`, `command/run-command.ts`, `command/execute.ts`, migrations 0522 and 0523 | `notice-kinds.test.ts`, `notice-ends.test.ts` |
| 1 | Nothing is written that is over already: an event that comes late, or while the act is going on, tells nobody | `app.write_notices()` | `notice-ends.test.ts`, "two at the same moment" |
| 1 | The scan ends what no act ends: a day gone by, a role taken away, a job's change | `app.end_notices_over()`, `scanNotices` | `notice-kinds.test.ts`, "told by a role" |
| 1 | A push is asked for once more right before it leaves | `app.notice_push_due()`, `deliver-notices.ts` | `apps/web/tests/notifications.test.ts`, `notice-ends.test.ts` |
| 1 | *Done* in the panel; no button on such a row | `notification-panel.tsx` | `notification-panel.test.tsx`, `orchestrator.spec.ts` |
| 2, H5 | One bell for many leads. Each lead keeps a row that shows nowhere (`part_of`), so the bell ends with the last. The first event of an act tells all its leads, and the others find them told | `app.notice_leads_given_on()`, `app.notice_leads_joined()`, `notify.ts` | `notice-ends.test.ts`, "many leads given on at once" |
| 3, H3 | `first_call_late` as one that counts, changed where it is; it counts again only above the most it ever said, and is never pushed twice | `app.notice_first_calls()` | `notice-ends.test.ts`, `notifications.test.ts` |
| 3, H23, H81, H82 | Three kinds told no more; their events have no listener | `RETIRED_NOTICE_TYPES`, `catalogue.ts`, `registry.ts` | `contracts/src/notifications.test.ts` |
| 4 | `ALERTED_AT_FIRST`; a switch left as it was is not stored as a choice | `push-plan.ts`, `settings.ts`, `own.ts` | `push-plan.test.ts`, `notifications.test.ts` |
| 5, H2, H15 | The words, by what is true now and by the reader's right | `screens/notice-words.ts`, `queries/notifications/notices.ts` | `notice-words.test.ts`, `whatsapp-quotes.test.ts`, `lead-ingest.test.ts` |

Other words that were or became untrue are mended: the settings' "Everything is on until you change it", and in the Executive's question before an assistant works alone, "The person it is for is told each time".

#### Every kind and how it ends
`NOTICE_ENDS` is the one list, with the commands of each kind; `notice-kinds.test.ts` fails on a kind it does not name, and on one the database takes otherwise.

| Kind | Ends when |
|---|---|
| `lead_assigned` | the person called the lead, or it is closed or somebody else's; one for many: the last of them |
| `missed_call`, `enquiry_attached` | anybody called; closed; somebody else's |
| `enquiry_routed` | a colleague's enquiry: marked done. A new lead nobody could take: called, given on or closed, whoever pressed Done |
| `duplicate_found` | merged or told apart, or neither lead is theirs |
| `call_due` | done, put off, cancelled, somebody else's |
| `whatsapp_reply_waiting` | answered, or somebody else's chat |
| `quote_expiring` | accepted, withdrawn, made again, run out, lead somebody else's |
| `quote_accepted` | its order confirmed or cancelled |
| `whatsapp_quote_expired` | a later quote; lead closed or somebody else's |
| `whatsapp_quote_not_sent` | accepted, withdrawn, made again, run out; shared another way is a click |
| `order_credit_held` | released, confirmed, cancelled |
| `payments_not_planned` | planned, or the order cancelled |
| `reservation_expiring` | held longer, picked, let go |
| `loan_rejected` | another loan, a waiver, the order cancelled |
| `po_mail_not_sent` | goods came, closed, cancelled; sent by hand is a click |
| `eway_bill_lapsing`, `_lapsed` | arrived, or a later bill; the first also when it has lapsed |
| `material_dispatched` | arrived |
| `visit_assigned` | over, moved, cancelled, somebody else's |
| `qc_rejected` | filled in again, project over, person off it |
| `visit_person_away` | somebody else goes, another day, cancelled or over, or the person is not away then |
| `project_site_missing` | the project has its site, is closed, or is somebody else's |
| `project_order_cancelled` | the project closed |
| `project_step_late` | the step done, or answered |
| `cmc_year_due`, `cmc_ending` | renewed or ended; the first also when a visit is booked |
| `erasure_ready` | finished, or it waits again |
| `left_can_sign_in` | sign-in closed, role gone, back on the list, another last day |
| `first_call_late` | by the scan, with the last late lead |
| `feedback_received`, `agent_demoted`, `visit_cancelled`, `visit_cancel_not_told`, `visit_time_not_told` | a click: nothing records that it is done |
| `reorder_drafted`, `chief_briefing`, `agent_acted` | told no more |
| any other | a click |

A bell told by a role ends for who lost the role. A thing undone and done again is a new bell: the old one stays Done.

#### The three kinds that left
| Kind | What is in people's bells | What is in their settings | Where they read it |
|---|---|---|---|
| `reorder_drafted` | ended by the migration, stays as Done | their row stays, shown nowhere | *Buying*, *Needs attention*, and the figure on Stock; the line on Home comes with cut 2 |
| `chief_briefing` | the same | the same | its card on Home |
| `agent_acted` | the same | the same | the record it changed, and the agents' page of the Executive. **The line a day on Home is cut 2's; until then nothing says it unasked** |

**Old bells:** one statement of the migration ends the unfinished bells of these three and the per-lead `first_call_late` (20,003 of 200,000 rows in 0.4 s). Every other bell stands, and the first scans end what is over, 1,000 a run and company. An old `visit_assigned` names no visit and ends by a click.

#### The locks, one order for all
1. the act's own record, as today; 2. the notice locks of the records concerned, 256 numbers, the lowest first, held to the commit, which the worker takes **before** it looks whether the thing is open; 3. rows of `notifications` by id, also for *Mark as read* and the record of a push. The worker holds no business row, so nobody who waits is waited for. Two more, taken first and by the worker alone: a person's, for leads given on, and a company's, for the late first calls.

#### Security
- `app.end_notices()` asks no permission, by design, and is listed as such in DATABASE: it takes nobody's word, reaches only the companies of the request, refuses a caller without a person, and answers nothing. Its six helpers are open to no role (`packages/db/tests/security/notifications.test.ts`).
- The other new definers ask `notifications.send`; the workers' principal gets no new grant. A person still writes `read_at` alone.
- Nothing new is shown about a customer, a price or an absence. The new columns hold two times and an id, the payload a number and a visit's id and time; the erasure deletes the rows as before and the export needs no column.

#### At volume
200,000 notices, 42,000 leads, 40,000 bells waiting in one company (`spike:notifications`): the bell's count 0.3 ms, the panel 17, 7 and 5 ms, an act 1.5 ms once its plan is made (about 20 ms on a new connection), 500 leads at once 34 ms, the scan's look at every waiting bell 0.5 s, the late first calls 24 ms. The first draft of the panel's read took 367 ms; the measure found it.

#### The two merges of `join/two`
Two merge commits, `06e353e7b` and `765b0154e`. My migrations stand behind its last, with later times and new snapshots. `en.json` was compared key by key against both sides. What git did not show:
- **Three kinds came in** and have their ends now, each with its case: `visit_person_away`, `project_site_missing`, and `visit_time_not_told`, which ends by a click because nothing records that call, and which rings an alert at first as the table's "visits".
- `projects.visit.people_changed` told who joined a crew of a visit without naming the visit. It names it, so that bell ends with the visit.
- `projects.crew.save` names the crew alone in the audit trail. `app.notice_subjects()` follows a crew to its visits now.
- Two sentences said again that a person is told each time an assistant acts by itself. They are true again.
- The line "In {company}" was removed there as unused; the bell that counts uses it.
- Returns, claims, leftovers and late questions bring no kind of notice, and no bell hangs on what they change. None of the migrations that came in redefines a function of mine.
- **`project_site_missing` can end today only with the project, or with another person to run it: no command enters a project's site.** That command is what is missing.
- Homes for the work roles: no bell says otherwise than a line there. "Somebody on a visit will be on leave" is still to become "cannot come", with the next lane, as the table says.

Taken alone, `git cherry-pick -x`: `b74a84a49` (three tests), `f4627676f` (`home-waiting.ts`) and `2c61ee8cf` (`home-work.test.ts`). A later merge meets them twice.

#### The next merge, read and not made: `join/two` at `b80598ef2`
It holds `fix/fu-erase-assistants`, `feat/vs-customers` and `feat/vs-shell-panels` now, with migrations to `0525`. A trial merge names 16 files. What to keep:
- **Snapshots 0522 and 0523, the journal, the two generated documents:** theirs, then `renumber-migrations.mjs`, which moves mine to 0526 and 0527, then `pnpm db:docs`.
- **`en.json`:** both, key by key; "In {company}" and the words of `quote_accepted` and `enquiry_routed` are mine.
- **`lead-ingest.test.ts`:** both; mine is the part from "The Sales Team Lead is told what it is", with its four imports.
- **`notification-panel.tsx`:** theirs. Its new `notice-row.tsx` takes two things of mine: the sentence from `noticeTitle()`, and for a row with `endedAt` the word Done, no button, and no place in what is new.
- **`notices.ts` (the query), `own.ts`, `settings.ts`:** both. Mine: only bells neither read nor ended count, rows with `part_of` never show, *Mark all as read* leaves what is over alone, the push default is `ALERTED_AT_FIRST`, and a switch left as it was is not stored. Theirs: which kinds a person's settings show.
- **`NOTICE_REACH`, their new list of who is told of a kind:** the settings must leave out `RETIRED_NOTICE_TYPES` too, or three switches come back that do nothing.
- **`index.ts`, the two tests, the two journeys, `phase1.md`:** both sides. Their journeys may expect a bell for the briefing, the reorder or the assistant's act: those are told no more.
- `packages/domain/tests/security/notice-reach.test.ts` and `chief-briefing.test.ts` there ask `app.notice_reorder_people()` and `app.notice_briefing_people()`, and a suite of `db` `app.notice_late_first_calls()`. Nothing of mine calls them any more; I left all three, to be dropped with those lines.
- **`fix/fu-erase-assistants`** brings no kind and no new act a bell hangs on. It redefines `app.erase_privacy_subject()`, `app.anonymise_stale_leads()` and `app.privacy_export_records()`, none of them mine. It removes chats by a job: a `whatsapp_reply_waiting` bell of one ends by the audit row `whatsapp_thread`, or by the next scan.
- **`feat/vs-customers`** brings no kind. `crm.contact.add` names a `contact`, on which no bell hangs.

#### What the lane of the new kinds finds ready
One line in `NOTICE_ENDS`, one branch in `app.notice_over()`, one case. `happenedAt` is taken from the event's id, so a late event is judged by when it happened. `count` for a bell that counts. The rule of the turn is untouched: a kind told by a role asks `app.notice_role()`, where W38's answer can go.

#### Differences from the table
- H2 says `crm.opportunity.hand_over` sends `crm.enquiry.routed`. It does not: a qualified lead nobody could take reaches the team lead as `lead_assigned`. The words for a qualified lead stand ready on `enquiry_routed`; the event is left alone.
- `material_dispatched` to one engineer and `reservation_expiring` without the Inventory Managers (H28, H31) change who is told; the order of this lane did not name them, so they are not built.

#### Decisions I took
1. **`lead_assigned` rings no alert at first.** The approved list names calls, chats and visits, and H1 says "bell stays", not alert. A caller away from the screen then hears of a new lead on Home and the bell alone. See question 1.
2. `qc_rejected` keeps its alert: H53 says "as today", and the engineer may still be on the site.
3. Leads given on "close together" means within 30 minutes of the last ones (`NOTICE_GIVEN_ON_WINDOW_MINUTES`). A lead given on by itself keeps its own bell with the customer's name.
4. A growing bell is never pushed a second time, also when its first alert was held in quiet hours.
5. Whoever once saved the settings has a row for every kind, since the page sent them all. All of these count as chosen and stay. From now on only a switch that was moved is stored.
6. `quote_accepted` says nothing of *Confirm* while the order is held for credit: the hold has its own bell.
7. The scan looks at unread bells alone. One that was read and is then settled by a job, not by a person's command, does not say Done.

#### Checks
Before the merges, on `17fe32b7d` and an empty database, the security suites gave: db 4,059 passed; domain 4,830 of 4,831, the one `customer-edits`, the base's; web 1,072 passed. After them:

| Check | Commit | Result |
|---|---|---|
| Security suite, db, empty database | `765b0154e` | 4,096 passed |
| Security suite, domain, empty database | `765b0154e` | 5,570 of 5,583; the 13 are explained below |
| The three files with those 13, and `notice-kinds`, empty database | `49fe9f52b` | 232 passed |
| Security suite, web, database already used | `49fe9f52b` | 1,287 passed, 3 skipped |
| Typecheck, domain and web | `49fe9f52b` | pass |
| Typecheck, contracts and db | `765b0154e` | pass |
| Unit tests, all packages | `49fe9f52b` | pass |
| `format:check` | `49fe9f52b` | pass |
| Whole lint | `49fe9f52b` | pass |
| Build | `49fe9f52b` | pass |
| Page weights | `49fe9f52b` | **two over:** `/inbox` 193.1 kB of 193, `/targets` 189.6 of 189. None of this lane's words is in a file either page loads first (looked for by name; the panel loads when the bell is opened), so I take it for the merged base's. No limit was raised |
| Domain: `notice-ends`, `notifications`, `notice-kinds`; typecheck and lint of the change | after the journeys' find below | 172 passed; pass |
| Build and the journeys' seed | `2f581a7b6` | pass |
| Journeys in light, dark and phone, pictures not compared: `notifications`, `shell`, `chief-briefing`, `orchestrator`, `field-notices` | `2f581a7b6` | 230 passed, 27 skipped by their own rule |
| The same for 20 more that ring or count a bell: `project-visits`, `dispatch`, `dispatch-gates`, `handover`, `expenses`, `expense-approval`, `inventory-home`, `loans`, `orders`, `orders-without-prices`, `reservations`, `quotes`, `whatsapp-quotes`, `home`, `home-work`, `leave-guard`, `projects`, `messages`, `team-lead-across`, `settings-safety` | `2f581a7b6` | 459 passed, 8 skipped, **9 failed: three journeys, each in all three**, and 21 behind them did not run |

**The three journeys that fail are the merged base's.** This branch changes none of the files they rest on. They were not run on the base alone; the causes were read in the database, the pages and the code:
- `dispatch-gates`: its fixtures and `e2e/setup/home-work.ts` use the same prefix of ids (`…e2e8`), and the second one's clean-up takes away the three orders the first has just made. The page says that the screen was not found, and 21 journeys of the file wait behind it. One of the two needs a prefix of its own.
- `home-work`, the project manager: `home.ts` puts visits of a third engineer into the same company today, so the lane of the engineer who is away has no room left on Home.
- `inventory-home`: "Running low" is a tab and a line at once, and the journey takes the name for one link.

**The journeys' seed found a fault of mine:** an event's id says when the thing happened, and an id that names a year far ahead made the database refuse the bell. A time ahead of now counts as now; a test holds it. Ids the platform makes were never touched by it.

The 13: ten of `notice-ends` failed because the suite ran after calling hours in India, where a call cannot be logged; they hold their own clock at noon now. One of `notice-ends` lacked the figures a release asks for since the sales pages. One of `field-notices` named an absence that did not exist, which my rule rightly ends at once; it writes one now. One of `home-work` was the base's, mended by `2c61ee8cf`. No rule was loosened.

**Each rule seen to fail:** 25 changes to the SQL and 10 to the TypeScript, each a rule taken out, each failed at least one test. Four survived at first; a test was added for three, and one was a condition that said nothing and went.

#### Pictures to make
`notification-settings` (words, the alerts' switches, three rows fewer), `notification-centre` (its sentence under the title), `chief-briefing-card` if the page's bell shows beside it. None was made.

#### Not done, not checked
- The new kinds, the events, Home, W38: by order.
- The whole domain suite did not run again after `765b0154e`: five files did, among them every one that failed or was changed since, on `49fe9f52b` or `2f581a7b6`. The whole db suite, the web suite, the unit tests and the whole lint were not repeated after the last change, which is one line in `notify.ts` and its test.
- The page weights were not measured on the base alone, nor again after that line, which runs on the server only.
- The journeys outside the 25 files above.
- Neither FCM nor web push was sent for real.
- `app.notice_over()` is asked row by row: 40,000 waiting bells of one company cost the scan half a second every five minutes.

#### Questions
1. **Should a new lead ring an alert at first?** *I recommend yes:* its first call has a limit in minutes, which is the rule's own measure, and one line in `ALERTED_AT_FIRST` does it. The list as approved does not name it, so I left it out.
2. **What says to a lead's owner that an assistant acted, until cut 2?** *I recommend* nothing in between: no kind of action works alone before an Executive signs it off, and the question now says that nobody is told each time.

#### Where it stands
Branch `fix/fu-next-person`, code at `2f581a7b6`, with `join/two` as it was at `77cb18299` and two of its commits after that.
- **Done:** everything of the order and its tests. The checks and what failed in them stand above.
- **Left for `join/two`:** the three journeys and the two page weights, none of them this lane's; and the next merge, as described.
- **The join must keep:** the last line of the runner, `endNotices`, and `databaseNoticeEnder` in `executeCommand()`; `ctx.audit()` naming the record that changed, since a bell ends by that name alone; the four lists together (`NOTICE_TYPES`, both checks of the database, `NOTICE_ENDS` with its branch in `app.notice_over()`); the key `notifications.companyLine`; my two migrations behind the last of `join/two`, as they are.

## Review
