# fu-first-morning: a company with nothing in it says what comes first, and who does it

**Branch:** `fix/fu-first-morning`, from `join/two`. **Tier:** B, one review by a seat that built none of it. **Model:** Opus 5.6 at high.

## Why
Seat 1 walked through an empty company ([joined-walk](joined-walk.md), story 7): W48, W49, W50, with W6 and W39 beside them. The group's people meet exactly this on their first day, twice: on production with made-up data, and after the clean start.

## What to do
1. **Home of an Executive while the company is not ready:** in the place of "Nothing waits for you right now", the few things that stop the first quote, the first purchase and the first day at work, in their order, each with who does it, how far it is and the way there: the companies' details and letterhead, GST rates and the split, teams and people with their roles, items with their HSN, a price list approved, a hub with its bins, a pump's curve where pumps are sold, the staff list with a shift and kinds of leave, the numbers and lead sources. Read from what really stops a command, by one read, and gone by itself once it is done; never a tour, never a percentage. For the other roles: what is missing for their work and whom to ask.
2. **Every list of the joined areas in an empty company:** nothing there yet, why, and who adds the first one; never "No … match" where nothing was filtered (W49).
3. **The first converter and the first caller (W50):** both switches in one place and in one language; whoever sets one sees whether the other is on; the person's own Home says that leads do not reach them and why.
4. W6: a business line whose items are taxed one by one is not offered a split. W39: "HR has not given you days in this company yet."
5. **The demo data** gets what its first quote and first receipt need: GST rates, a pump's curve, a hub with bins, vendors with items, staff with shifts and leave, some stock with and without serial numbers. The numbers are made up and stand as such (`demo-data-target.ts` guards where it may go).

Pages still to come (stock, sales, customers, leads, the assistants) are on their own branches: write what they need into the report as a list by branch, and change nothing of theirs.

## Done when
- A journey from the first sign-in of an empty company to the first quote sent, the first order bought and the first person at work, by following only what the pages say; another after the demo data.
- Each line of the list is held by a test against the command it stands for: what the page calls ready, the command takes.
- No page limit is raised. `report: fu-first-morning early check` with the list, its order and its words before it is drawn; go on without waiting.

## Report

### Early check, 25-12-2026 (cloud VM, seat 1, lane 1145)
The list as it will stand, before it is drawn. One query, `homeFirstSteps`, answers it for one company at a time as the person acts there; the page puts the companies together. A line stands only while its command would refuse, and goes by itself. Nothing is stored, dismissed or counted in per cent.

**Where.** On Home, in the place of "Nothing waits for you right now", or under "Waits for you" while something waits. Its heading is "What comes first". A line is one thing to do: what, how far it is, what it stops, who does it, and one button for whoever may do it. Who may not reads whom to ask and gets no button.

**The order and the words** (as an Executive of several companies reads them)

| | Line | It says | It stands for | Who | Way |
|---|---|---|---|---|---|
| 1 | Fill in the companies' details | "Missing for Agro Solar Hub: address, GST number and bank account. Quotes and proformas go out without them." | `missingPaperDetails()`, what the quote page warns by. The one line that refuses nothing: the paper goes out with gaps | You | the company's page |
| 2 | Set the GST rates | "No rate is set yet, so no item can be quoted and no purchase order approved." / "3 of 12 items have no rate, so they can't be quoted and a purchase order with one can't be approved." / "No split of goods and services is set for home rooftop solar, so supply and installation can't be quoted there as one job." | `resolveRate()` (`tax_rate_missing`), `resolveCompositeRule()` (`composite_rule_missing`) | You or Accounts, with the CA's figures | Tax rates |
| 3 | Invite the people | "Nobody but an Executive can sign in for RCREF yet." / "3 people are invited and have not signed in yet." / "2 people have no team, so their work can't be shared or measured." | an active person for `crm.opportunity.assign`; `peopleWithoutTeam()` (`target_caller_no_team`) | You | Team members, or Teams |
| 4 | Add the items you sell | "No item is on sale yet, so there is nothing to quote or buy." | `loadQuoteSources()`, `orderItems()` | You, the General Manager or the Inventory Manager | Prices and items |
| 5 | Approve a price list | "No price list is in use for Shakti Supreme, so no quote can be made there." / "A list is drafted and waits for approval." / "Customers of Shakti Supreme buy at Dealer price, and no such list is in use." | `livePriceList()` (`price_list_missing`) | You | Price lists |
| 6 | Give a pump its curve | "None of the 3 pumps on sale has one, so no farmer can be quoted a pump." Only where a pump is on sale | `listSizingPumps()`, `pumpDutyPoint()` | You, the General Manager or the Inventory Manager | the pump, or the items |
| 7 | Add a hub | "Goods have nowhere to arrive yet, so nothing can be bought." | `deliveryHub()` and the receipt's bins | You | Hubs |
| 8 | Add a vendor | "A purchase order needs one." | `activeVendor()` | You or the Inventory Manager | Vendors |
| 9 | Start the staff list | "Missing for RCREF: a shift, a kind of leave and the first person. Until then nobody can check in or ask for leave there." | `checkShift()`, `assertLeaveTypeOffered()`, `ownEmployee()` | You or HR | the first that is missing |
| 10 | Choose who takes qualified leads | "Nobody is set to in Agro Solar Hub, so each one goes to the Sales Team Lead." Only once somebody there works on leads | `qualifiesAsConverter()` | You, the General Manager or the Sales Team Lead | Lead converters |
| 11 | Connect where leads come from | "No lead form and no number is set for RCREF, so every lead is typed in by hand." | an ingest source or an incoming number in use | You | Lead sources |

The pump's curve stands before the hub, since it stops the first quote; otherwise the order is the brief's. The vendor is not in the brief's list and is here because no purchase order is made without one.

**When a line is done.** Each line has the reach of its own sentence. An item without a GST rate can neither be quoted nor bought, so line 2 stands while any item on sale has none. A pump without a curve can still go to a dealer, so line 6 goes with the first pump that has one. Line 5 goes once a list is in use and every price tier given to a customer of the company has one.

**The other roles** read the same lines where they are stopped by them or may mend them, by their grants and not by the name of their role: whoever makes quotes 2, 4, 5 and 6; whoever makes purchase orders 2, 4, 7 and 8; Accounts 1 and 2; HR 9; whoever gives out leads 10. The heading is then "What your work still needs", and the line ends "Ask an Executive." No figure or name comes from a table the person may not read.

**A person's own lines**
- Callers and converters: "New leads do not come to you" with "Taking new leads is off for you in Agro Solar Hub." and the button "Turn on".
- A converter nobody has set: "Qualified leads do not come to you" with "You are not set to take them in Agro Solar Hub. Ask your Sales Team Lead." When both are off, both are said in one line.
- Everybody but an Executive, on no staff list of the companies in view: "You are not on the staff list", "So you can't check in, ask for leave or claim what you spent. Ask HR."

### 25-12-2026, the lead: the early check is approved as it stands

The order, the words and the rule "a line stands while its command would refuse" are right, and so is the vendor. Two things on the way:
- A line that several companies share is one line with their names, never one for each; more than three names are "and 1 more".
- On the first morning after the clean start the Executive meets this list with eleven lines: the first one or two stand open with their button, the rest is one line each. It must read in ten seconds.

### Report, 25-12-2026 (cloud VM, seat 1, lane 1145)

**What it does now**
- **Home** says what comes first while a company cannot make its first quote, first purchase or first day at work: eleven lines in one fixed order, each with who takes it, what is missing and a button. The first two stand open, the rest are one line each, a line shared by companies names three and then "and 1 more". It stands in the quiet place, or under what waits. The other roles read "What your work still needs" with whom to ask, and only the lines that stop them. A caller reads that leads do not reach them, why, and turns their own switch on there.
- **The lists** of items, kits, price lists, GST rates, staff, vendors, kinds of leave, purchase orders, projects and Tally records say in an empty company that nothing is there yet, why, and who adds the first one (W49).
- **Converters and callers** (W50): a person's page shows both switches in the same words, and says when only one is on; the menu under one's own name says it too.
- **W6:** a split is offered only for work taxed as one job. **W39:** "HR has not given you days in this company yet."
- **A pump without a curve** has the button for it where the curve is missing.
- **The demo data** brings a rate of 10 % on its own items, the pumps' curves, a hub with a bin and stock with and without serial numbers, two vendors with what they supply, a shift, a kind of leave and the staff. `remove` takes it out again.

**Where it is**
- The read: `packages/domain/src/queries/home/first-steps.ts`, one statement for each company, and the contract `packages/contracts/src/dto/home-first-steps.ts`. The page and the commands ask by the same functions: `tax/in-force.ts`, `queries/catalogue/on-sale.ts`, `queries/pricing/live-list.ts`, `procurement/delivery-hub.ts`, `hr/offered.ts`.
- The page: `apps/web/src/screens/first-steps.ts`, `components/home/first-steps.tsx`, `take-leads.tsx`, `components/users/person-leads.tsx`, `components/catalogue/add-curve.tsx`.
- The demo data: `apps/web/scripts/demo-data-setup.ts`. For tests: `packages/db/src/testing/empty-database.ts`, `apps/web/e2e/support/own-app.ts`, `apps/web/e2e/setup/empty-company.ts`.
- No migration, no new permission, no new setting. No page limit raised.

**Tests added**
- `packages/domain/tests/queries/first-steps.test.ts`: 13, each line held to its command on a database with nothing in it.
- `apps/web/src/screens/first-steps.test.ts`, `components/home/first-steps.test.ts`; cases in the tests of my leave, the order form, tax settings, reconciliation, people, own presences and the demo data.
- `apps/web/e2e/first-morning.spec.ts`: two journeys, on a database and a server of their own. One goes from the first sign-in of an empty company to the quote sent, the order sent and the staff list, by the buttons of Home alone; the other makes the quote, the order, the receipt and reads the leave with the demo data. The long walk is in desktop-light only; the other two projects check the first page.

**The plan of the read** (`packages/domain/tests/spike/first-steps-explain.ts`, 5,000 items, prices and rates; `EXPLAIN (ANALYZE)`): 31.2 ms for an Executive and 22.6 ms for a Lead Converter; whole read over 30 runs: middle 37.8 ms, longest 63.4 ms, and 26.1 ms and 42.4 ms. It scans the items on sale once, since "none has a rate" is a question about all of them.

**Decisions the brief did not settle**
- The vendor and the lead sources are lines of their own.
- When a line goes: the GST line once every item on sale has a rate; the curve line with the first pump that has one; the price-list line once a list prices something and every price tier given to a customer has one.
- The split of goods and services is named by itself once the rates are there, and only to those who quote or set taxes: no purchase waits for it.
- What belongs to every company (items, GST, curves, hubs) asks a person of one company to ask an Executive who works in all.
- The demo data leaves the companies' details, the split and the lead forms open, since they are the client's to give, so Home still asks for them.
- `loadOwnPresences()` also answers whether a converter is not set to take qualified leads; it reads the person's own role rows for it.
- `first-steps.test.ts` under `components/home` is a `.test.ts` without JSX, because lint keeps the database's testing helpers out of `.test.tsx`.
- Taken as they are from `join/two`, so that a later merge is clean: `settings-safety.spec.ts`, `vendor-form.test.tsx`, and the GSTIN check's own entry (`packages/contracts/package.json`, `imports.spec.ts`, `customer-edits.test.ts`).

**For the pages on other branches; nothing of theirs is changed here**
- `feat/vs-customers`, Lead converters: say "Taking new leads: On" or "Off" in place of "Present" and "Away", and in the form "They turn on Taking new leads themselves, in the menu under their own name".
- `feat/vs-stock`: Hubs has "No hub is set up yet"; add who adds the first one (an Executive) and why it matters. Stock and movements need a sentence of their own for "nothing yet", apart from "matches these filters".
- `feat/vs-assistants`: "No rules match these choices" and "No runs match in the last 30 days" also stand where nobody narrowed anything.
- `feat/vs-home-work`: keep `<FirstSteps>` and `viewer.first` in the new homes and in `HomeWaits`; `home/page.tsx`, `waits.tsx`, `reads.ts` and `links.test.ts` will conflict.
- `feat/vs-visits`, the visit schedule: "once an administrator adds them" names no role of ours; it is an Executive.
- `feat/vs-leads`: Calling speaks of a "140-series number", which a caller does not know.
- `feat/vs-sales`: a quote refused for the customer's missing price tier has no way there to ask for one.

**Skills loaded:** `vercel-react-best-practices`.

#### Where it stands

- **Done:** the code, the words, the documents and the tests above. The whole security suite on 0aff0516d and a fresh database: db 4,055 of 4,055 (130 files), domain 4,715 of 4,716, web 1,071 of 1,075 with 3 skipped. Both failures are mended and their files pass again on a fresh database, `order-views` run after `demo-data`: 14 of 14 and 8 of 8.
  - `apps/web/tests/own-presences.test.ts` did not know `notSet`; false is right there, since a store manager converts no leads.
  - `order-views.test.ts` counted 4 orders for "gopal" in place of 2. It is older than this slice: after the demo data, and after `duplicates`, `voice-commands` and `imports`, no order of such a customer is left. The customer search takes a name 0.4 alike, and a name with a random tag such as "gopx12k" is 0.5 alike, so now and then a tag of another suite is found; that this was the case in that run is the likely reading, not proved, since its database is gone. The two customers and the search now have the names `join/two` already gives them (0.36 alike to a plain "Gopal", 0.09 to such a tag), and the exact counts stay.
  - On 625162aa2: the web typecheck, the build and the page weights (189 pages, every one within its limit).
- **Not done:** the Linux screenshots, which the lead makes when the slice is integrated.
- **Journeys** (the 23 listed files on 625162aa2, pictures left out, one database, seeded once, none failed or flaky): desktop-light 254 passed and 14 skipped, desktop-dark 251 and 17, phone 258 and 10. What is skipped belongs to another project.
- **Next step:** one comparison of the pictures in desktop-light, then the report.
- **Not on GitHub:** nothing.

**Linux screenshots that show a page changed here** (found by reading, not by running; each in the three projects)
- Surely changed, since the seed gives no split and most callers have "Taking new leads" off, so Home gains the new part:
  - `home.spec.ts`: `home-caller`, `home-converter`, `home-lead`, `home-quiet`
  - `targets.spec.ts`: `home-team-lead`, `home-caller-with-target`, `home-team-changed`, `home-caller-no-target`, `home-caller-progress`, `home-accounts`
  - `settings-people.spec.ts`: `person` (Geeta Kumari, a caller) and `person-fine` (a team lead), which gain "Taking leads"
  - `price-master.spec.ts`: `price-master-kits-empty`, a new sentence
- To look at, and expected the same: `price-master-item` and `catalogue-item` (a cable, which has no curve), `tax-rates`, `tax-rates-one-company`, `tax-split`, `person-menu` (an Executive, who converts no leads), `my-work-overview`, `purchase-orders-list`, `procurement-vendors`, `projects-attention`, `projects-engineer`, `projects-nothing-found`, `tally-to-match`, `hr-people`, `home-general-manager`, `home-executive` and `inventory-home-gm-view` (the Figures and Stock views, which do not hold the part), and the pictures of one element on Home: `inventory-home-section`, `chief-briefing-card`, `home-left-sign-in`, `orchestrator-late-notice`, `notification-centre`.
- **A picture that would not hold still:** for whoever makes quotes or sets taxes the GST line counts items ("3 of 12 items have no rate"), and other journeys add items. In `home-converter`, `home-lead`, `home-quiet`, `home-team-lead`, `home-team-changed` and `home-accounts` the list "What is still missing" is masked.

**Older journeys that read what changed**
- No older journey asserts a sentence whose words changed; I searched the specs for each old and new one.
- These assert something on a page that now holds more, so they are where a failure would show:
  - `home.spec.ts`: the order of the parts by keyboard, text at twice its size, a finger's room for each link, one main button, and the walk through every link on Home of a person with two roles. "Nothing waits for you right now." stays for the quiet converter, since a callback comes next.
  - `targets.spec.ts`, `inventory-home.spec.ts`: Home of the other roles.
  - `handover.spec.ts`, `shell.spec.ts`: the switch "Taking new leads" in the menu; a converter nobody has set now reads "On, but you are not set to take qualified leads yet".
  - `catalogue.spec.ts`: the dialog of a split, which offers two business lines in place of all.
  - `settings-people.spec.ts`, `price-master.spec.ts`, `my-work.spec.ts`: pages with a new part or sentence.

**The split's line, checked by reading:** both journeys take, await and end "Set the split for solar" (`home.first.todo.split`), and look for "No split of goods and services is set for" (`home.first.why.split`). The component gives exactly these once a rate is in force and no item lacks one, and the button's name is "Open: Set the split for solar". Nothing to mend.

**Spec files to run in the three projects**
`first-morning.spec.ts`, `home.spec.ts`, `targets.spec.ts`, `inventory-home.spec.ts`, `settings-people.spec.ts`, `price-master.spec.ts`, `catalogue.spec.ts`, `handover.spec.ts`, `shell.spec.ts`, `my-work.spec.ts`, `procurement.spec.ts`, `purchase-orders.spec.ts`, `projects.spec.ts`, `reconciliation.spec.ts`, `hr.spec.ts`, `settings-hr.spec.ts`, `person-leaves.spec.ts`, `quotes.spec.ts`, `converting.spec.ts`, `chief-briefing.spec.ts`, `uat.spec.ts`; and `imports.spec.ts` and `settings-safety.spec.ts`, taken from `join/two`.

## Review
