# Discovery workshop pack — Shakti Prime BOS

Prepared 27-09-2026 · last updated 02-11-2026. For: the Shakti group owners, the sales head, Accounts, the group's CA and its engineering head. Prepared by the development team.

> **Blocking work now.** The system already runs on the setting written under "Today" for each question below, chosen by the development team or the owner. Your answer replaces that setting, and a few answers hold up work still to be built. Until each arrives, the system keeps its "Today" setting, or leaves the data empty where there is none.
>
> | Question | What your answer replaces or holds up |
> |---|---|
> | PRICE-4 · HSN code and GST rate per item, with PRICE-5 and the CA's worked examples | Quotes: no line can be priced without a rate |
> | SALE-1 · Document number format | Quotes, and next sales orders: every document is numbered in today's format until Accounts confirm or change it |
> | PRICE-1, PRICE-2, PRICE-3 · Tiers, price lists and kit prices | Quotes: every price comes from the list for the customer's tier |
> | CRM-1, CRM-2 · Stages and required details per segment | The pipeline settings and the calling screen's checklist: today every pipeline has the same six stages and no stage needs a detail |
> | CRM-3 · Lead priority rules | The order of the calling queue: today every lead starts level |
> | CALL-1 · Call outcomes | The call outcomes on the calling screen: today the pack's example list is in use |
> | CALL-2, CALL-3, CALL-5 · Scripts, retries and nurture follow-up | The calling screen: the scripts are still to be written; retries and nurture calls follow today's days |
> | CALL-4 · Lock period after handover | The handover to lead converters, built next: 48 hours today |
> | CRM-5 · Referral partner commissions | Commission rules, and commission recorded on a confirmed order |
> | SALE-4 · Dealer credit limits and days | Sales orders with the credit check, being built now |
> | CRM-4 · The current CRM's export | The customer import, which is built and waits for the real file, and the move of the group's data |
> | ENG-1 · Engineering values for sizing | Pump and rooftop sizing, which every quote relies on: it uses common values until they are confirmed |

This pack lists every question the system needs the group to answer before or during Phase 1, and the later questions for Phases 3 to 5, in one place. Each question says why it matters, the choices, what the system does today until you decide, and who should answer. Part A lists what is already decided, so everyone sees the full picture. Part B is the open questions, grouped by area of the business. Part C is a record sheet for the answers.

**Contents:** [Part A — Decisions already taken](#part-a--decisions-already-taken) · [Part B — Open questions](#part-b--open-questions): [B1 Leads and customers](#b1-leads-and-customers-crm), [B2 Tele-calling](#b2-tele-calling-call), [B3 Pricing and tax](#b3-pricing-and-tax-price), [B4 Quotes, orders and credit](#b4-quotes-sales-orders-and-dealer-credit-sale), [B5 Stock](#b5-stock-and-dispatch-stock--needed-before-phase-3), [B6 Projects](#b6-projects-and-subsidy-proj--needed-before-phase-4), [B7 Finance and Tally](#b7-finance-and-tally-fin--the-tally-visit-is-needed-before-the-tally-test-and-phase-5), [B8 People](#b8-people-hr--needed-before-phase-5), [B9 Privacy and telecom law](#b9-privacy-consent-and-telecom-law-law), [B10 Accounts](#b10-accounts-and-ownership-acc), [B11 Engineering values](#b11-engineering-values-eng), [B12 Words](#b12-the-words-the-system-uses-term) · [Part C — Answer record](#part-c--answer-record)

**How to use it:** read Part A before the workshop and tell us if anything there is wrong. In the workshop, go through Part B in order; for each question pick an option or write your own. Where the answer needs data (a price list, a document list, a policy), bring the file or send it within a week.

**Who answers:**
- **Owner:** an Executive of the group, for business rules and approvals.
- **Sales head:** for pipelines, calling, scripts and targets.
- **Accounts:** for invoices, credit, Tally and document numbers.
- **CA:** for GST, record keeping and retention.
- **Project manager** and **HR admin:** for their own areas where named.
- **Engineering head:** for the values the pump and rooftop sizing uses.

---

## Part A — Decisions already taken

These are settled. They are listed so the group can see them; each can still be changed, and the note says how much work a change would be. Built today:
- A1.1 to A1.5 (the call language is stored on each contact; the scripts and voice it steers come in Phases 1 and 2);
- A2.1, A2.2 and A2.5, and A2.4 in the assistants' permissions (the first assistant, lead sorting, starts in Phase 1);
- A2.3: the fixed set of roles, the screen where an Executive changes what a role may do, and the updates that keep an edited role's changes;
- in A3: the mandatory authenticator app, the price lists and tiers, and the masking of card photos (the document store that keeps them arrives with projects in Phase 4).

Also built: the quote validity and re-quote, and a repeat enquiry joining the open lead. Settled and arriving later: the credit release comes with sales orders in Phase 1; Tally is read by the connector in Phase 5.

### A1. Taken by the group on 27-09-2026
| # | Decision | What it means day to day |
|---|---|---|
| A1.1 | **One customer record for the whole group.** A customer who buys from two companies is one record, with a separate relationship and owner in each company. | A farmer who bought a pump from Shakti Motor Pumps and asks Agro Solar Hub about solar appears once, with both histories on one page. Each company's team sees the customer only through its own relationship. |
| A1.2 | **"All companies" view uses the narrowest role.** A person who holds different roles in different companies sees, in the "All companies" view, only what every one of those roles allows. | To use a wider role in one company, switch to that company in the top bar. |
| A1.3 | **Who may run imports.** Executives in all companies; the General Manager in the companies where they hold that role. | Other roles cannot upload lead or customer files. |
| A1.4 | **English on every screen; Hinglish only where people speak to customers.** Screens, messages, emails and documents are in English. Caller scripts, the voice assistant's speech and training videos are in Hinglish written in Roman letters. | Each customer has a call language: Hinglish (default) or English. It changes only the caller script and the voice assistant, never screens or documents. |
| A1.5 | **Design direction.** A calm, dense design in the style of Linear, with one indigo accent colour, light and dark themes, and the Inter typeface. | The design is shown for sign-off in `design-signoff.md`. |

### A2. Taken by the development team, open to the group's review
These were needed to finish the security work. Each is a small change if the group prefers otherwise.

| # | Decision | Alternative if the group prefers |
|---|---|---|
| A2.1 | **A customer looked after by a colleague is routed to that colleague.** If a tele-caller tries to create a lead for a customer another caller in the same company already looks after, the system stops and asks them to have their team lead pass the enquiry to the colleague who owns the relationship. | The lead owner could see the customer, or the relationship could move with the lead. |
| A2.2 | **One owner contact per customer.** A farm or household has exactly one owner contact; family members are added as "family" contacts. | Allow two owner contacts (for example husband and wife). This can create duplicate leads. |
| A2.3 | **Roles are fixed; their permissions are editable.** The eleven roles stay; an Executive can change what each role may do, and an edited role keeps its changes after every update. | Allow new custom roles. |
| A2.4 | **AI assistants for lead sorting and caller help work without customer names and phone numbers.** | Let them see names and phones, which makes their suggestions easier to read but widens who sees personal data. |
| A2.5 | **Sign-in lockout.** Repeated wrong passwords lock that person on that network address, with growing delays; the account owner gets an email on every tenth failure. After 50 wrong passwords in an hour, from any places together, the account waits until that hour ends, or until an Executive lifts the lock. A stranger trying from one place cannot lock an Executive out; one trying from many places can, for up to an hour at a time. | Lock the whole account after repeated failures, which is stricter but lets anyone lock out a known person. |

### A3. From the approved blueprint
- **Fixed prices from the Price Master, with no discounts anywhere.** Prices come from tiers (Retail, Dealer, Commercial); a quote cannot change a price.
- **A quote is valid for 15 days.** After that it can be re-quoted at current prices in one click.
- **Tally stays the statutory ledger and is only read.** The system never writes to Tally.
- **The authenticator app is mandatory** for Executives, the General Manager and Accounts.
- **Aadhaar numbers are never stored.** Only the last four digits and a masked copy of the card are kept.
- **Only an Executive can release a dealer order held for credit**, and every release is recorded.
- **A repeat enquiry for the same need within 30 days joins the open lead** instead of creating a new one.

---

## Part B — Open questions

Numbering: the letters say the area (CRM for leads and customers, CALL for tele-calling, PRICE for pricing and tax, SALE for quotes, orders and credit, STOCK, PROJ, FIN, HR, LAW for privacy and telecom law, ACC for accounts and ownership, ENG for engineering values, TERM for the words the system uses), and the number has one digit, as in CRM-5. The [glossary](../12-glossary.md#requirement-and-question-ids) explains how these differ from the development team's own numbers.

### B1. Leads and customers (CRM)

**CRM-1 · Pipeline stages per segment** — Sales head, Owner
- *Context:* each segment (Farmer Pumps, Residential Rooftop, Commercial EPC, Dealer and Wholesale) has its own pipeline. Stages drive the board, reports and targets.
- *Options:* keep the same six stages for all four; or give each segment its own stages (for example "Site survey booked" for rooftop, "Sample order" for dealers).
- *Today:* all four pipelines have New, Contacted, Qualified, Quoted, Won and Lost. Executives can change stages in Settings › Pipelines and stages.
- *Bring:* the stages each team uses today, in order.

**CRM-2 · Required details before a lead can move stage** — Sales head
- *Context:* a lead can be stopped from moving forward until key details are filled in, for example the village and pump depth before "Qualified".
- *Options:* list the required details per stage and segment; or keep it open and rely on managers.
- *Today:* no stage requires any detail.
- *Bring:* per segment, the details a caller must have before Qualified, before Quoted and before Won.

**CRM-3 · Lead priority rules** — Sales head
- *Context:* the calling queue is ordered by a lead score, callbacks due and response time. The score starts from simple rules.
- *Options:* weight by source (for example walk-in and missed call first), by segment, by district, by pump size or system size, by age of the lead.
- *Today:* no priority rules are set, so every lead starts at the same score and the queue orders by callbacks due, then the score and the lead's age. Executives add rules in Settings › Call results and scores.

**CRM-4 · The current CRM and sheets** — Sales head
- *Context:* the move from the current CRM and sheets needs to know what they hold and in what format.
- *Needed:* the current CRM's name, an export file of a few hundred rows (any fields), and the list of sheets in use.

**CRM-5 · Referral partner commissions** — Owner
- *Context:* referral partners get a code; leads with the code are credited to them, and commission is recorded once the sale is confirmed.
- *Options:* a fixed amount per sale, a percentage of order value, or a rate per kW or per HP; paid on order, on payment received, or on installation.
- *Today:* partners have codes, and an Executive can enter commission rules on Settings › Referral partners (none is entered); when an order of a credited lead is confirmed, the commission is recorded by the partner's rule in force that day, and nothing is recorded while there is no rule.

**CRM-6 · Loan partners and banks** — Owner, Accounts
- *Context:* customer loans (bank or scheme loans, including the PM Surya Ghar loan route) are tracked from applied to sanctioned to disbursed, and can hold a payment step or a dispatch until the money arrives.
- *Needed:* the banks and loan partners in use, and whether dispatch should wait for disbursement for each.

**CRM-7 · How far the lead-sorting assistant may change a lead's priority** — Sales head, Owner
- *Context:* the lead-sorting assistant (it runs in trial mode first, suggesting only) may suggest raising or lowering a lead's priority score set by the CRM-3 rules. A limit keeps its change small.
- *Options:* a fixed number of points either way (for example 10); or a share of the score; or no changes by the assistant at all.
- *Today:* the assistant is not built yet; no limit is set, and it changes no score until one is.

### B2. Tele-calling (CALL)

**CALL-1 · Call outcomes (dispositions) per segment** — Sales head
- *Context:* the caller presses one number key to record how a call went. The list must be short (nine at most) and the same for every caller in a segment.
- *Options:* a common list, for example Interested, Call back later, Not reachable, Switched off, Wrong number, Not interested, Already bought, Qualified; or a list per segment.
- *Today:* the example list above is in use for the whole group, with the next step each outcome sets; an Executive changes it in Settings › Call results and scores.
- *Bring:* the outcomes callers write in the sheets today.

**CALL-2 · Call scripts** — Sales head
- *Context:* scripts are shown on the caller's screen in Hinglish (Roman letters), or English for a customer who prefers it. One opening, the qualification questions, and the answers to common objections, per segment.
- *Needed:* the scripts callers use today, or a recording of a good call per segment. The development team writes them in the agreed style for the sales head to approve, and a caller reads each one aloud before it goes live.

**CALL-3 · Retry rule for unanswered leads** — Sales head
- *Context:* an unanswered lead is dialled again automatically, then moved to nurture (a slower follow-up).
- *Options:* how many attempts (for example 3 or 5), the gap between them (same day, next day), and what happens after the last attempt.
- *Today:* the owner's default of 05-10-2026, for the sales head to confirm: three attempts in all, on the day of the first call, the next day and day 3, each at the start of calling hours (9 AM); after the third unanswered attempt the lead moves to nurture.

**CALL-4 · Handover from cold caller to lead converter** — Sales head
- *Context:* when a cold caller marks a lead "Qualified", it goes to a lead converter by turn, weighted by who is present, their current load, their languages and segments. The lead then stays with that converter for a fixed time before it can be moved.
- *Options:* the lock period per pipeline (24 h, 48 h, 72 h); whether converters specialise by segment or by language; the maximum open leads per converter.
- *Today:* 48 hours, the same for every pipeline.

**CALL-5 · Nurture follow-up** — Sales head
- *Context:* a lead that is not ready to buy moves to nurture and is followed up on a schedule.
- *Options:* for example day 7, day 30 and day 90, by call or WhatsApp message.
- *Today:* the owner's default of 05-10-2026, for the sales head to confirm: a call on day 7, day 30 and day 90 after the lead enters nurture, each at the start of calling hours (9 AM), then none; WhatsApp follow-up comes with Phase 2.

**CALL-6 · Targets and leaderboards** — Sales head, Owner
- *Context:* each caller and team sees live progress against daily, weekly and monthly targets. The same targets later drive incentives.
- *Needed:* the measures (calls made, leads qualified, orders, kW sold) and the numbers per caller level and team.
- *Today:* no number is set; the Targets page takes them from the sales head, per caller and team, for a day, a week or a month. The measures are the calls a caller logged, the leads they moved to Qualified, the orders they confirmed and the kW of the leads those orders were for (the recommended kWp of a rooftop sizing, the motor kW of a pump sizing), for the sales head to confirm.

**CALL-7 · Call volumes and team size** — Sales head
- *Context:* the running-cost estimate assumes about 45 callers making about 4,500 dial attempts a day, about 2,500 of them answered, averaging 3 minutes.
- *Needed:* today's real numbers: callers (cold and converters), dials a day, answered calls, average call length, and the number of seats needed.

**CALL-8 · Logging a call that ran past 9 PM** — Sales head
- *Context:* calls may start only between 9 AM and 9 PM. A call that started before 9 PM is often saved a few minutes after it, and its outcome would be lost if the system refused it.
- *Options:* how long after 9 PM such a call may still be logged (for example 10, 15 or 30 minutes).
- *Today:* 15 minutes, for the sales head to confirm: a call that started before 9 PM can be logged until 9:15 PM, and a call that started before 9 AM or from 9 PM is refused.

### B3. Pricing and tax (PRICE)

**PRICE-1 · Price tiers and who gets which** — Owner, Sales head
- *Context:* every quote takes its prices from one tier, chosen by the customer type (household, farm, business, dealer, referral partner).
- *Options:* keep Retail, Dealer and Commercial, or add tiers (for example a large-dealer tier); map each customer type to a tier.
- *Today:* Retail, Dealer and Commercial exist; no mapping from customer type to tier is set, so an Executive gives each customer its tier on the customer's page, and a customer without one cannot be quoted.

**PRICE-2 · One price list for the group, or one per company** — Owner
- *Context:* a price list can be shared by all four companies or set for one company.
- *Options:* shared lists for all; per-company lists for some products; per-company lists for all.
- *Today:* a price list can be either; none is loaded.
- *Bring:* the current price lists.

**PRICE-3 · Kit prices** — Owner
- *Context:* a kit (for example a 5 HP solar pump set) is sold as one line.
- *Today:* each kit has its own fixed price on each price list (Price lists › Kits), set by an Executive like any other price.
- *Needed:* only whether to keep fixed kit prices. The other choice, the sum of its parts' prices, would be built if the group prefers it.

**PRICE-4 · HSN code and GST rate per item** — CA, Accounts
- *Context:* every item needs its HSN code and GST rate, with the date each rate starts. A rate change applies only to documents made on or after its date; issued quotes keep the rate they were made with.
- *Today:* no tax rates are loaded; the system will not price a line without one.
- *Bring:* the item list with HSN and current GST rate, from Tally or the CA.

**PRICE-5 · Place of supply and rounding** — CA
- *Context:* GST is split into CGST and SGST inside Rajasthan, and charged as IGST outside it. The system needs one rule for the state of supply and one rounding method.
- *Proposed method:* the state of the customer's site; if there is no site, the state in the customer's GSTIN; if neither, the company's own state. Each tax amount rounds to the paisa on every line; CGST and SGST are rounded separately; the document total rounds to the rupee with the difference shown as round-off.
- *Needed:* the CA's agreement or changes, and five to ten worked examples (real past invoices with the names removed) that the system must reproduce exactly. These become the tax engine's test cases.

**PRICE-6 · Solar composite supply (70:30)** — CA
- *Context:* solar EPC and rooftop contracts are valued as 70% goods and 30% services, each taxed at its own rate.
- *Proposed:* applied only to lines marked as works contract in the Residential Rooftop and Commercial EPC segments, with the shares and rates dated so a change applies from its date.
- *Needed:* confirmation of the shares, the rates for each part, and which products or contracts use it.

### B4. Quotes, sales orders and dealer credit (SALE)

**SALE-1 · Document number format** — Accounts, Owner
- *Context:* quotes, sales orders, proformas, challans, purchase orders and warranty claims (code WC) are numbered per company and per financial year (for example 2026-27), with no gaps.
- *Options:* for example `ASH/Q/2026-27/0001`, `SMP-SO-26-27-0001`, or the formats used today.
- *Today:* numbering by company, document type and financial year works, without gaps; until you decide, quotes use the first example, `ASH/Q/2026-27/0001` (the company's code, the document's code, the year and a four-digit number), which changes in one place.
- *Bring:* a sample of each document as issued today.

**SALE-2 · Letterheads, logos and bank details** — Accounts
- *Needed:* for each company: the letterhead, logo (with a version for dark backgrounds), GSTIN, registered address, bank account for payments and the UPI ID. An Executive enters these in Settings › Companies; they are never stored in the code.

**SALE-3 · How a customer accepts a quote** — Owner
- *Options:* a WhatsApp reply ("YES"); a WhatsApp reply confirmed with a one-time code; a signed copy uploaded by staff. Any combination can be allowed.
- *Today:* all three are planned; the default for each segment is not set.

**SALE-4 · Dealer credit limits and days** — Accounts, Owner
- *Context:* a new dealer order is held when the dealer's outstanding plus the new order is above their limit, or when any invoice is overdue beyond their credit days.
- *Needed:* each dealer's credit limit and credit days, per company.
- *Today:* Accounts enter them on the Dealer credit screen; a dealer with no limit has every order held until an Executive releases it.

**SALE-5 · Do confirmed but undelivered orders count against the credit limit?** — Accounts
- *Options:* yes, count them (safer); or count only invoiced amounts.
- *Today:* yes, they count: the orders confirmed after Accounts entered their newest outstanding figure, or on a day after its date, are added to it.

**SALE-6 · Dealer outstanding before the Tally link** — Accounts
- *Context:* until the Tally link is live (Phase 5), dealer outstanding is entered by hand.
- *Needed:* who enters it and how often (daily or weekly).
- *Today:* Accounts enter it on the Dealer credit screen with the date it stands at and the number and date of the oldest unpaid invoice; how often is not set.

### B5. Stock and dispatch (STOCK) — needed before Phase 3

**STOCK-1 · Stock in Tally and valuation practice** — Accounts, CA
- *Today:* stock reports flag an item held with no movement for 180 days, and the Inventory overview counts such items; the number can be changed.
- *Needed:* whether stock is kept in Tally for each company, how it is valued today, and who does the month-end count.

**STOCK-2 · Negative average cost** — Accounts, CA
- *Context:* stock cost is worked out as a moving average. After a return while the stock count is below zero, the average can come out negative.
- *Options:* allow it and correct it at the next purchase; or stop the movement until stock is corrected; or hold the last positive average.
- *Today:* the cost fields accept any value, including a negative one, until this is decided.
- *Also needed:* when goods go back to a supplier after a receipt, whether they should leave stock at the receipt's purchase rate or at the average cost (today: at the average cost, which the return leaves as it was).

**STOCK-3 · E-way bill practice and threshold** — Accounts
- *Context:* a dispatch above the e-way bill threshold cannot leave "ready" until the e-way bill number, validity and vehicle are entered.
- *Today:* the threshold is ₹50,000 and can be changed; the people who sent a dispatch and the Inventory Managers are warned 6 hours before its e-way bill lapses on the road, and again once it has lapsed.
- *Needed:* confirmation of the threshold, who generates e-way bills (in Tally or on the portal), whether e-invoicing applies to any company, and whether a stock transfer between the company's own godowns counts its value with GST for the threshold (today a transfer is counted at the stock's average cost, without GST).
- *Today, goods back to a supplier:* a supplier return above the threshold needs its e-way bill and vehicle too, its value worked out at the receipt's rate with GST.

**STOCK-4 · How long stock is held for an order** — Accounts, Owner
- *Context:* when a sales order is confirmed, stock is set aside for its lines. A hold on an order that is never dispatched should end, so the stock can be sold to someone else.
- *Options:* a fixed time (for example 7, 15 or 30 days), then a reminder or the hold ends; or until the order is cancelled.
- *Today:* stock comes in Phase 3; nothing is held yet.

### B6. Projects and subsidy (PROJ) — needed before Phase 4

**PROJ-1 · Documents per project type and subsidy step** — Project manager
- *Needed:* for the standard install and for each PM Surya Ghar step, the list of documents the customer and the team must provide, and which are mandatory before the step can close.

**PROJ-2 · Standard install steps** — Project manager
- *Today:* site survey, material dispatched, installation, commissioning and handover (`WORKSHOP_DEFAULTS.projects.standardSteps`), copied into each new project whose company has published no steps of its own for the business line; an Executive publishes each company's own steps per business line on Settings › Project steps, and a running project keeps the steps it started with.
- *Needed:* confirmation, or the steps used today.

**PROJ-3 · When a person checks a document the system sorted** — Project manager
- *Context:* documents customers send on WhatsApp (a bill, an ID card, a photo) are sorted by type and filed against the right requirement. When the system is not sure enough of the type, a person confirms it.
- *Options:* a person checks every document for the first weeks, then only the ones the system is less sure of; or a person always checks.
- *Needed:* the choice. The development team proposes the level of "sure enough" after a trial on real documents, for the project manager to agree.

**PROJ-4 · Field days: travel time and days without signal** — Project manager
- *Context:* the scheduling board warns when two visits are too close together to travel between, and the field app must keep working where there is no mobile data.
- *Today:* the scheduling board reckons the time between two visits as the straight-line distance between the two sites × 1.4 for the roads, at 30 km/h, plus 15 minutes between visits, and offers visit times within 09:30 to 18:00 (`WORKSHOP_DEFAULTS.projects.schedule`); no map service is used for it. A site visit the WhatsApp assistant offers a customer is taken to last 2 hours (`WORKSHOP_DEFAULTS.projects.visitMinutes`). The field app keeps the engineer's booked visits from 14 days ahead (`WORKSHOP_DEFAULTS.field.visitDaysAhead`, F3), more than the 5 days it is designed to work offline.
- *Needed:* the usual travel time to allow between two visits (for example 30 or 60 minutes, or by distance), how long a site visit usually takes, and the longest time an engineer works without mobile data. The app is designed to work 5 days offline.

**PROJ-5 · Warranty start and the maintenance contract (CMC)** — Project manager
- *Context:* at a project's handover the system dates the warranty of each product installed and, for a PM Surya Ghar installation, opens its maintenance contract (CMC), reminds the General Manager ahead of each year of the contract and of its end, and lists every contract by its state on Projects › CMC register. The owner decided that every PM Surya Ghar installation gets a CMC at its handover.
- *Today:* each warranty starts on the handover day, not the delivery day (`WORKSHOP_DEFAULTS.projects.handover.warrantyStartsAt`); a contract runs 5 years from the handover (`WORKSHOP_DEFAULTS.projects.handover.cmc.termYears`); the General Manager is reminded 30 days before each year of the contract begins, and a contract is marked due for renewal 30 days before it ends (`WORKSHOP_DEFAULTS.projects.handover.cmc.reminderDaysBefore`). The handover kit names the contract's dates but lists no covered work.
- *Needed:* whether a warranty starts at the handover or at delivery; how long a contract runs for each scheme and what it covers; and how many days ahead the General Manager should be told.

**PROJ-6 · How long a project step may wait** — Project manager
- *Context:* the Project Orchestrator tells a project's manager (or the General Managers, when nobody runs the project) when its current step has waited too long, and asks the customer again for missing papers.
- *Today:* every step may stay current for 7 calendar days in India before its manager is told; a step still late is raised again after 3 days; missing papers are asked for again after 3 days (`AGENT_DEFAULTS.orchestrator.stepSlaDays`, `slaRepeatDays` and `documentChaseDays`, the owner's decision of 01-12-2026).
- *Needed:* confirmation of the 7, 3 and 3 days, or the days per step of the standard list and of the PM Surya Ghar flow.

### B7. Finance and Tally (FIN) — the Tally visit is needed before the Tally test and Phase 5

**FIN-1 · Tally set-up** — Accounts
- *Needed:* the Tally companies for each of the four companies, the Tally version, whether the "Buyer Order No." field is filled today, and a time for the Tally discovery visit.
- *In the system until answered:* a job's revenue is each sales invoice's amount less its entries on ledgers whose names hold CGST, SGST, UTGST, IGST or Cess (`WORKSHOP_DEFAULTS.finance.gstLedgerWords`, the lead's decision of 01-12-2026). *Needed at the visit:* the names of each company's GST ledgers in Tally, so that rule finds every one of them.

**FIN-2 · Record retention periods** — CA
- *Proposed (from the blueprint):* financial records, proformas, sales orders and audit records 8 years; customer identity copies and subsidy documents the life of the project plus 8 years; call recordings 12 months (the written summary is kept); WhatsApp media 3 years; leads with no sale 24 months after the last contact, then anonymised; field photos the life of the project plus 5 years.
- *In the system until answered:* a customer and all their leads are anonymised once there was no contact with them for 24 months (nothing about them changed, no message or call either way, no paper sent, uploaded or filed; a message or call from a number several customers have counts for each of them), in every company that knows them, together with every customer record joined into theirs (joining two records counts as a change, so the 24 months start again on that day), provided that no lead of theirs ever reached the Qualified stage or was won, and that they have no quote, order, commission, product with a serial number, warranty claim, dealer credit or referral-partner record. A customer is kept, whatever the time, while they are a dealer or referral partner, or while a company holds them as a customer without any lead; what keeps one of the joined records keeps them all. A request the person made about their data also counts as contact, and nothing is removed while it is being answered. Anonymising removes the person's name, numbers, email, address, village and notes, the papers filed for them, the electricity consumer number and the files they sent on WhatsApp, everywhere, the history of changes included, and keeps the fact of each consent with its signed form, which holds the person's name; the CA says whether that form is kept or deleted too. A refused entry in the history of changes keeps none of the person's details from the start. A message another system sends in (a WhatsApp message, a lead form, a call update) keeps what it said for 30 days after it was handled and is removed 90 days after it arrived (`WORKSHOP_DEFAULTS.retention.webhookPayloadDays` and `webhookRowDays`, the owner's decision of 13-11-2026). A call's recording is removed 12 months after the call and the call's record is kept (`WORKSHOP_DEFAULTS.retention.callRecordingMonths`). A project, its steps and the people named on it are kept 8 years after it was completed or cancelled, as its order is (`WORKSHOP_DEFAULTS.retention.projectYears`, for the CA). The file of a dispatch's package labels, which names the customer and the place, is deleted 30 days after it was printed, whatever became of the dispatch (a sheet whose printing broke off half way, which nobody can open, about a day after), and the labels can be printed again while the dispatch is ready to leave or on the road (`WORKSHOP_DEFAULTS.retention.packageLabelDays`, the lead's ruling, told to the owner on 23-12-2026). Incentive rules, each month's incentive statements and their releases are kept as pay records, with nothing removed, until the CA gives their period (proposed 8 years, as financial records). An Ask the Business conversation is removed 90 days after it was last used, and each question and answer 90 days after it was asked (`WORKSHOP_DEFAULTS.retention.askDays`, the owner's decision of 13-11-2026); each person may spend ₹50 a day on it and the group ₹1,000 (`AGENT_DEFAULTS.ask`).
- *Needed:* the CA's confirmation or changes.

**FIN-3 · How long an import keeps the file it was given** — Owner, CA
- *Proposed:* an uploaded import file (a list of leads or customers) is deleted once its rows are added, stopped or undone, and at the latest a week after it was uploaded; what each row of the file said (names, phone numbers, villages, notes) is cleared 30 days after the import ended or was last touched, which covers the two weeks of the parallel run and its count check, and the counts of what became of each row are kept. An Aadhaar number is never kept from an import at all: a column of them is left out when the file is read, and one written in another column keeps only its last four digits.
- *In the system until answered:* the file is deleted at the next hourly run after its import ends, or after 7 days; the rows' details are cleared after 30 days (`WORKSHOP_DEFAULTS.retention.importFileOpenDays` and `importReconciliationDays`).
- *Needed:* the owner's and the CA's confirmation or other periods.

### B8. People (HR) — needed before Phase 5

**HR-1 · Attendance rules** — HR admin
- *Needed:* office hours and shifts per site, the office geofence radius, late and half-day rules, and how field staff mark attendance.

**HR-2 · Leave and holidays** — HR admin
- *Needed:* leave types with yearly balances, who approves, and the holiday calendar for 2026-27.

**HR-3 · Incentives and expenses** — Owner, HR admin, Accounts
- *Needed:* the incentive rules per role (and for referral partners), and the expense policy: categories, daily limits, who approves, and the monthly reimbursement date.

### B9. Privacy, consent and telecom law (LAW)

**LAW-1 · Which consent a caller may record** — Owner, with legal advice
- *Context:* consent decides which number a lead may be called from (service numbers only with recorded consent) and is the evidence under the data protection law and the telecom registration. Once recorded, a consent cannot be edited; it can only be withdrawn.
- *Options:*
  1. Callers may record consent from a signed walk-in form and from a spoken "yes" on a recorded call, each tied to the exact consent wording shown or read.
  2. Callers may record only the signed walk-in form; spoken consent is not accepted.
  3. Callers record no consent; only web forms, WhatsApp opt-in and imports with evidence count.
- *Also needed:* whether each version of the consent wording must be stored and linked to every consent (recommended).
- *Today:* any of the five sources (web form, WhatsApp opt-in, walk-in form, spoken, import) can be recorded when a lead is created, or later on the customer's page with an optional proof file; a recorded consent is never edited, only withdrawn.

**LAW-2 · Consent per company or for the whole group** — Owner, with legal advice
- *Context:* a customer who agreed to hear from Agro Solar Hub may or may not have agreed to hear from Shakti Motor Pumps. The telecom registration and the data protection law look at each company separately.
- *Options:* consent per company; or one consent for the group, with the privacy notice naming all four companies.
- *Today:* one consent for the group.

**LAW-3 · Privacy notice, consent wording and call-recording notice** — Owner, with legal advice
- *Needed:* approved texts for the four company websites, the walk-in form, WhatsApp opt-in and the call-recording notice, covering AI processing by overseas providers. Due before Phase 1 go-live.
- *Today:* the call-recording notice is the developer's plain wording, true whether or not a call is recorded (`WORKSHOP_DEFAULTS.calling.recordingNotice`, `packages/contracts/src/templates/voice/call-recording-notice.json`, Hinglish and English): "this call may be recorded for quality and training"; the caller says it first on a call placed from the screen, and the company's Exotel flow plays it once a flow can be attached; the approved text replaces it.

**LAW-4 · Telecom registration and numbers** — Owner
- *Needed:* the WhatsApp and calling numbers in use for each company, and the status of each company's registration on the telecom consent platform (DLT). Registration of all four companies and the promotional (140-series) and service (160-series) numbers should start now; they are needed in Phase 2.
- *Today:* the numbers are entered by an Executive on Settings › Companies › Numbers once DLT gives them; none is set. A promotional call needs a do-not-disturb check newer than 7 days (`WORKSHOP_DEFAULTS.calling.dndFreshDays`), for the owner to confirm with the scrub service chosen at registration.

**LAW-6 · WhatsApp words, limits and links** — Owner, with the sales head
- *Context:* customers write to each company's WhatsApp number; some words change what the system does, and some limits keep the numbers within Meta's rules.
- *Today (the Phase 2 design §11, for the client to confirm in the final phase):* a message that is only STOP, UNSUBSCRIBE, STOP ALL, STOP PROMOTIONS (also Meta's own button on an offer), BAND KARO, BAND KAR DO, MAT BHEJO or MESSAGE MAT BHEJO stops WhatsApp messages to that number from every company of the group, and START alone lets them come again; HUMAN, AGENT, PERSON, TALK TO A PERSON, INSAAN, INSAAN SE BAAT or KISI SE BAAT KARNI HAI hands the chat to people (`WORKSHOP_DEFAULTS.whatsapp.keywords`); offers wait once 80% of the day's limit of new chats is used (`marketingHoldShare`), counted against 250 a day until Meta reports the group's own limit (`startingLimit`); one chat gets at most 20 messages an hour (`messagesPerThreadHour`); people answer every chat until the WhatsApp assistant is built (`AGENT_DEFAULTS.concierge.handlesNewThreads`), and a chat that waits 10 minutes in calling hours sends a notice (`replyWaitMinutes`); a message may link to no site until the companies' own sites are given (`linkHosts`); a lead from a number no customer holds starts in the farm pump pipeline (`leadPipelineKey`); a customer's WhatsApp file is kept 3 years (`WORKSHOP_DEFAULTS.retention.whatsappMediaYears`, with the CA). The welcome and the stop confirmation are templates an Executive registers with their approved wording; nothing is sent while none is registered.

**LAW-5 · Voice samples** — Owner
- *Needed:* 20 to 30 short recordings of Executives speaking as they would to the assistant, in Hindi, Hinglish and English, for the speech test, which is needed before Phase 2.

### B10. Accounts and ownership (ACC)

**ACC-1 · Authenticator app for a General Manager of one small company** — Owner
- *Context:* the authenticator app is mandatory for the General Manager role.
- *Options:* mandatory whenever a person holds the GM role in any company; or only when they hold it in more than one company.
- *Today:* mandatory in every case.

**ACC-2 · Service accounts in the group's name** — Owner
- *Context:* every service account (domain, hosting, database, file storage, messaging, calling, AI, app store, code repository) must be registered to the group, with the development team as members, so the group owns its system.
- *Needed:* who in the group holds these accounts, the company card or billing account for them, and a decision on the code repository plan: move it to a group organisation on a plan that can enforce review rules before changes reach the live system. The vendor list is in `vendor-quotes.md`.

### B11. Engineering values (ENG)

**ENG-1 · Engineering values for pump and rooftop sizing** — Engineering head
- *Context:* the sizing of a pump or a rooftop system, which every quote relies on, uses the engineering values below. Each is a common textbook or trade value, not yet the group's own; each sizing stores the values it used.
- *Needed:* confirm or correct each value, and add any rule the group's engineers use that is missing.

| Value | Unit | Value in use |
|---|---|---|
| Pipe friction factor (Hazen-Williams C) for HDPE and GI pipe | — | HDPE 140, GI 120 |
| Loss in bends, valves and joints | share of the pipe's friction loss | 10% |
| Pump efficiency, submersible and surface | % | 55 and 60 |
| Motor efficiency, submersible and surface | % | 78 and 82 |
| Motor margin over the power the pump needs | % | 10 |
| Motor ratings on sale | HP | 0.5, 1, 1.5, 2, 3, 5, 7.5, 10, 12.5, 15, 20, 25, 30 |
| How far below the needed flow a chosen pump may deliver | % of the needed flow | 10 |
| How far above the needed flow a chosen pump may deliver | times the needed flow | 1.5 |
| Deepest water a surface pump can draw up (at rest plus drawdown) | m | 7 |
| Water speed in the delivery pipe above which a wider pipe is advised | m/s | 2 |
| Solar array size for a pump | times the motor's rated output | 1.3 |
| Solar module rating | Wp | 540 |
| Peak sun hours in Rajasthan | hours a day | 5.5 |
| Performance ratio of a rooftop system | — | 0.75 |
| Shade-free roof area per kWp | m² | 10 |
| Module size allowed per kW of sanctioned load | kWp per kW | 1.0 |
| Schemes whose subsidy requires DCR modules | — | PM Surya Ghar, PM-KUSUM |

### B12. The words the system uses (TERM)

**TERM-1 · The business words in the glossary** — Owner, Sales head, Project manager
- *Context:* the [glossary](../12-glossary.md) explains the words the system and its documents use. Some business terms (ALMM, CMC, DBT, DCR, DISCOM, DND, JIR, K-number) were written from general knowledge and are marked "to confirm".
- *Needed:* confirm or correct each marked term, and name any word the group uses differently, so the screens use the group's own words.

---

## Part C — Answer record

Fill one row per question during the workshop. Items marked "bring" can be sent within a week. The answers written on the client checklist on 02-11-2026 are recorded in full in [checklist-answers.md](checklist-answers.md); the system keeps each "Today" setting until the answer is confirmed and applied.

| Question | Decision | Decided by | Date | Data to follow (who, by when) |
|---|---|---|---|---|
| CRM-1 | Six stages for Shakti Supreme's solar leads: cold calling, lead converter's first contact, site visit, quotation, follow-up and negotiation, order ([checklist answers](checklist-answers.md), item 01) | The group's super admin, on the checklist | 02-11-2026 | The stages of the other businesses ([§3](checklist-answers.md#3-questions-back-to-the-group) question 3) |
| CRM-2 | The details the lead converter collects and the site survey adds (item 01), and what makes a lead qualified (item 09) | The group's super admin, on the checklist | 02-11-2026 | Whether they are required before each stage (question 3) |
| CRM-3 | | | | |
| CRM-4 | | | | |
| CRM-5 | ₹1 per watt, ₹1,000 per kW (item 01) | The group's super admin, on the checklist | 02-11-2026 | Who is paid, and when (question 5) |
| CRM-6 | | | | |
| CRM-7 | | | | |
| CALL-1 | | | | |
| CALL-2 | | | | |
| CALL-3 | Three attempts with two days between them; the third uses the "telecaller cheat code" for a final conclusion (item 01) | The group's super admin, on the checklist | 02-11-2026 | The exact days and the final call's script (question 1) |
| CALL-4 | A lead stays 7 days with one lead converter, 6 to 7 attempts in all, then is reviewed: keep, nurture or reassign (item 01) | The group's super admin, on the checklist | 02-11-2026 | Whether every business uses it, and who reviews (question 2) |
| CALL-5 | | | | |
| CALL-6 | Daily, weekly and monthly targets for the cold caller, the lead converter, the sales executive and the sales unit, with ratings and a daily report (item 09) | The group's super admin, on the checklist | 02-11-2026 | The agro team's numbers (question 11) |
| CALL-7 | | | | |
| CALL-8 | | | | |
| PRICE-1 | | | | |
| PRICE-2 | | | | |
| PRICE-3 | | | | |
| PRICE-4 | HSN codes and GST rates for pumps, switchgear, cables, solar panels, structures and inverters (item 02) | The group's super admin, on the checklist | 02-11-2026 | The other items' codes and rates (question 7); the price lists |
| PRICE-5 | Rajasthan: CGST and SGST within the state, IGST between states; the tax rounded to the nearest rupee, as the accounting software does (item 03) | The group's super admin, on the checklist | 02-11-2026 | The CA's confirmation, the rounding detail and the past invoices (question 8) |
| PRICE-6 | 70 % goods and 30 % services for solar EPC; panels and inverters at 5 %, the rest at 18 % (item 03) | The group's super admin, on the checklist | 02-11-2026 | The CA's confirmation of how the rates apply (question 9) |
| SALE-1 | `SMP/26-27/0001`, `SS/26-27/0001`, `SS/SOL/26-27/0001` for solar projects, `RCREF/0001` (item 01) | The group's super admin, on the checklist | 02-11-2026 | Agro Solar Hub's format, RCREF's year and the other documents (question 4) |
| SALE-2 | | | | |
| SALE-3 | | | | |
| SALE-4 | | | | |
| SALE-5 | | | | |
| SALE-6 | | | | |
| STOCK-1 | | | | |
| STOCK-2 | | | | |
| STOCK-3 | | | | |
| STOCK-4 | | | | |
| PROJ-1 | | | | |
| PROJ-2 | | | | |
| PROJ-3 | | | | |
| PROJ-4 | | | | |
| PROJ-5 | | | | |
| PROJ-6 | | | | |
| FIN-1 | | | | |
| FIN-2 | | | | |
| FIN-3 | | | | |
| HR-1 | 9:30 AM to 5:30 or 6:00 PM, 30 minutes lunch, 30 minutes breaks, 26 working days a month (items 09 and 17) | The group's super admin, on the checklist | 02-11-2026 | Shifts, geofence, late and half-day rules (question 12) |
| HR-2 | | | | |
| HR-3 | | | | |
| LAW-1 | | | | |
| LAW-2 | | | | |
| LAW-3 | | | | |
| LAW-4 | | | | |
| LAW-5 | | | | |
| ACC-1 | | | | |
| ACC-2 | | | | |
| ENG-1 | What is asked of a pump customer, and the rooftop structure chart for 3 to 10 kW (item 04) | The group's super admin, on the checklist | 02-11-2026 | The ENG-1 values confirmed and the solar pump chart (question 10) |
| TERM-1 | | | | |
| Part A changes, if any | | | | |

**Approval of the answers.** Once every row above is filled, an Executive of the group approves the record; the development team then applies the answers and records each one where the system uses it.

| | Name | Role | Signature | Date (DD-MM-YYYY) |
|---|---|---|---|---|
| Answers approved for the Shakti group | | Executive | | |
| Received for the development team | | | | |
