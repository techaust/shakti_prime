# fu-seller-sees: whoever sold it can answer the customer

**Branch:** `fix/fu-seller-sees`, from `join/two`. **Tier A** (who may read what), two reviews. **Model:** Opus 5.6 at high.

## Why
The customer rings the person who sold the system. Today that person reads "No projects with this company yet" of a project that is finished, has a menu entry Projects that is always empty, and has no way to raise a warranty claim nor a word about who can ([joined-walk](joined-walk.md), W12 and W27).

## The owner's decision, 25-12-2026
Whoever sold an order sees how its project stands, and may raise a warranty claim for their own customer. The stores go on from there.

## What to do
1. **A narrow read for the seller:** of the projects of orders they sold (the lead's owner today, and their team lead by the team's reach): the stage, the next visit's day, what the project waits for in plain words, and who runs it. **No** costs, no papers or their numbers, no subsidy money beyond what the customer page already shows them, no notes of the crew. A definer or a policy that checks it, never a wider permission than the role needs; `projects.read` keeps its meaning for everybody else.
2. **Where:** the customer's page and the order's page. Who has no project page of their own has no empty *Projects* in the menu. Nowhere does a page say there is none when there is one that the person may not open.
3. **A warranty claim** by the seller, for a customer they may open and goods delivered on that customer's orders, through the existing command: a grant of its own for the seller's roles, so the rest of the stores' work stays closed. They then see their claim's state, and the stores see who raised it and are told.
4. **When the lead changes hands** the new owner sees it and the old one does not; a person who left sees nothing.

`feat/vs-customers` rebuilds the customer's page and comes to `join/two` soon: do the rights, the reads and their tests first, the page last, on it.

## Done when
- `report: fu-seller-sees early check` with a table of every role against every field before the build; go on without waiting.
- The denied, wrong-company, wrong-owner and happy cases of each read and of the claim, on both pools; the whole answers searched for a cost, a number of a paper and another person's customer.
- Story 1 and story 2 of the walk, from the converter's chair. No page limit is raised.

## Report

### 25-12-2026, seat 16 (lane 1172): the early check

Before any code. Opus 5.6 at high.

**Who "whoever sold it" is.** The order's lead decides, as it stands at the moment of the read: its owner today, and the team lead whose team the lead is in today. It is the reach a person already has over the lead (`app.scope_ok()` on the lead's owner and team), so nobody learns of an order they could not open. Not the person who made the quote or pressed Confirm: that would leave the old owner in.

**What follows for an order with no lead.** A dealer's own order has no lead, so it has no seller by this rule: its project and its goods are told to nobody through this read, and a claim on them stays with the stores. The page then says nothing of a project; it does not say that there is none. Letting the dealer's owner in would be a wider reading, so it is for the lead to decide.

**Every role against every field,** of an order sold on a lead of the company. "Own page" is `projects.read` as it stands, unchanged.

| Role | Which orders | Stage | Next visit's day | What it waits for | Who runs it | Raise a claim | The claim's facts |
|---|---|---|---|---|---|---|---|
| Lead Converter | leads they own today | yes | yes | yes | yes | yes | yes |
| Store Manager | leads they own today | yes | yes | yes | yes | yes | yes (and the stores' list, which the role reads already) |
| Sales Team Lead | leads of the team they lead today | yes | yes | yes | yes | yes | yes |
| Cold Caller | none | no | no | no | no | no | no |
| Executive | all | own page | own page | own page | own page | yes, as today and here | the stores' sheet |
| General Manager, Project Manager, Accounts | the company's | own page | own page | own page | own page | no, as today | the stores' list, as today |
| Inventory Manager | all, as the stores | no, as today | no | no | no | as today | the stores' sheet, now with who raised it |
| Field Engineer | the projects they are on | own page | own page | own page | own page | no | no |
| HR | none | no | no | no | no | no | no |
| Every agent, `system:workers`, a voice session | none | no | no | no | no | no | no |

The Cold Caller holds no right to sell and hands a lead over once it is qualified: left out, the narrower way. An Executive can give the role either right in the editor.

**Every case against every field,** for a Lead Converter, a Store Manager and a Sales Team Lead:

| Case | Project facts | Claim raised | Claim's facts |
|---|---|---|---|
| An order of a lead of their own | the four facts | yes, for goods delivered on it | yes |
| Their own lead with this customer, and an order of the same customer on another person's lead | the first order only | the first order only | the first order only |
| The team lead | every lead of the team | the same | the same |
| The team lead, a lead moved to another team | nothing | refused | nothing |
| Another company of the group, the same customer | nothing | refused | nothing |
| The lead changed hands | the new owner at once, the old one nothing, from the next read | the same | the new owner reads the claim the old one raised; the old one no longer does |
| A person who left, or lost the role | nothing: they hold no right there. Their team lead still reads it | refused | nothing |
| A joined customer | follows the order, which moves with its lead | the same | the same: the claim names its order |
| An order with no lead, a dealer's | nothing | refused | nothing |
| A project on hold or cancelled | the state, never the reason | goods delivered, yes | yes |

**What each field is.**
- *Stage:* the project's state, and "Step 2 of 5" with the step's name.
- *Next visit's day:* the day in India of the next visit that is confirmed. Not the hour, not who comes. A visit only kept is "a visit is being arranged": its day is not promised yet.
- *What it waits for:* one plain sentence out of the one rule the project pages use (`projectWaiting()`), cut to a short list: on hold, the subsidy steps, our papers, papers from the customer, a visit to arrange, the visit, a check, the goods, the electricity company, the subsidy portal, the subsidy, the next step.
- *Who runs it:* the Project Manager's name, or that nobody is named yet.
- *The claim's facts:* its number, the day, the product, the fault as it was written down, and where it stands in four words: with the stores, looked at, replacement given, rejected.

**Never in the answer, by the shape of what the database returns:** the project's number, a reason (of a hold, a cancel, a returned paper, a check, a rejected claim), the names or the number of the papers missing, an application or meter number, the load, any money, a crew's or an engineer's name, a survey, a serial number, a supplier, a return reference, a hub, a dispatch or challan number, and any customer's name.

**None or not yours.** One sentence stands in both cases: "Projects of orders you sold show here." For the customer's page it is the same whether the customer has no project, or one on somebody else's order; a refused press names the same reason for an order that does not exist, one of another company and one of another person. "No projects with this company yet" stays for whoever reads all of the company's projects.

**How the read is made: definers, not policies.** A policy opens rows, and a row of a project, a visit or a claim holds what the table above refuses (a reason, a number, an engineer, a supplier). So two narrow functions answer the columns above and nothing else, and every policy of projects, steps, visits, papers, dispatches and claims stays as it is. Each has an empty search path, refuses anyone but a person, checks its permission, the company and the lead itself, and is run by `app_user` and `app_reader` alone. What is missing of papers comes back as two yes or no: the customer's, ours.

**The rights: two new permissions.**
- `projects.sold.read`: Lead Converter and Store Manager `own`, Sales Team Lead `team`, Executive `all`. `projects.read` keeps its meaning and its holders.
- `inventory.warranty.raise`: the same roles. It opens the raising of a claim that names a delivered order in reach, in `inventory.warranty.raise` (the command that exists), and nothing else: no list of the stores, no serial, no other step. The command's two old shapes (a customer, a serial) still ask for `inventory.warranty.write`, so a role that holds it today keeps what it has.
- Both are on the list of what no agent may hold; no agent and no system role is given either. A customised role gets them at the next seed, as every permission created after its change; it keeps the rest.

**The claim.** It names its order (a new column) and its product, from the goods delivered on that order and not all come back. The stores identify the serial, as today. Of one product of one order only one claim may wait to be looked at: a second person, or a second press, is told that one waits already (a unique index, so two at once cannot both pass); once the stores have identified the serial, the next broken piece can be claimed. The stores see who raised it, and are told in the bell: whoever handles claims in the company, else the Executives, never the person who raised it.

**The menu.** Whoever reads only projects they are named on has *Projects* in the menu and in search only while they are named on one. It is asked at each page load, by two indexes. The address still opens.

**Left out on purpose:** the reason of a rejected claim and of a hold (written by others for themselves; the page says whom to ask); a word to the seller when the claim moves on (the page shows it); the claims the stores raise by themselves, which name no order; a dealer's own order; the search box, which finds no project for a seller; the assistants.

### 25-12-2026, 16:35, the lead: the early check is approved

The table, the two definers, the two rights and what is never said stand as written; so does one sentence for "none" and "not yours". Go on.

**A dealer's own order, which has no lead,** is where a claim is most likely, so it is not left out: there the reach is the one by which the person opens that order today (the dealer's owner, their team lead), read by the same function, so that nobody learns of an order they could not open. `feat/vs-sales` (seat 18) has the latest word on who may make and open a dealer's order: ask its rule, do not write a second one. If no such reach exists today, say so and leave it out.

`fix/fu-goods-and-money` (seat 15, the plan alone for now) lets a credited return end a part of an order: "goods delivered and not all come back" is its question too. One function, by whichever is built first.

### 25-12-2026, seat 16 (lane 1172): all but the pages

Built in the cloud VM, Opus 5.6 at high. Skills loaded: `add-command`, `add-table`. **Not finished:** the customer's page waits for `feat/vs-customers`, and both pages for `feat/vs-shell-panels`, on `join/two`; at 13:44 UTC neither was there.

**What failed or was not run.**
- Not run: the build, `js-budget`, every journey (`e2e/sold-orders.spec.ts` and its seed are written and have never run), and the whole security suite, which waits for the pages so that it runs once.
- Lint, whole repository: 2 errors, and web typecheck: 3 errors, all at `e2e/person-leaves.spec.ts` line 172, which this branch does not touch; `join/two` has it mended.
- Unit tests, whole: 1 failed, mine (`text-sm` for a type role in `sold-warranty.tsx`), mended since; that file and those of the menu, the notices and the words then ran green (101). The whole run was not made again.
- Domain, `tests/commands` with the slice's own files: 11 failed and 3,536 passed. The 11 are in `handover`, `knowledge-audio`, `playbook-check`, `playbook`, `teams-work` and `teams`, on the inbox, the Playbook and a transcript. This branch changes none of them or what they run; `join/two` has later commits on the same commands. I did not run them on the base alone, so that they came with it is read from the diff, not proven.
- `agent-refusals`: what still fails is `knowledge.playbook.edit`'s input, mended on `join/two`. `shared-writes`: `agents.inbox.complete` is not on the list; it came with `89a6e8ebb`, and **`join/two`'s list does not hold it either**.

**Built.**
- Two rights, `projects.sold.read` and `inventory.warranty.raise`: Lead Converter and Store Manager `own`, Sales Team Lead `team`, Executive `all`; no agent and no system role, by the list of what no agent may hold.
- Three reads in the database, `app.sold_projects()`, `app.sold_warranty_goods()` and `app.sold_warranty_claims()`, on both pools, with `readSoldProjects()` and `readSoldWarranty()` over them. No read policy changed.
- The claim through `inventory.warranty.raise` in a third shape, an order and a product: `warranty_claims.sales_order_id`, a policy of its own for that insert, one claim waiting per order and product by a unique index.
- `inventory.warranty.raised` tells whoever handles claims in the company, else the group's, never the one who raised it. The stores' sheet names who raised it.
- The menu, the tabs and the search box leave *Projects* out for whoever reads only their own projects and is named on none. `/projects` says "You are named on no project going on" to them.
- The order's page holds *Project* and *Warranty*. To be finished with the two branches.
- Migrations `0504` and `0505` (to be renumbered: `join/two` stands at 0511).

**The table as it stands in the code** is the early check's, with these lines changed or made plainer:

| Case | Project facts | Claim raised | Claim's facts |
|---|---|---|---|
| A dealer's own order, its owner in the company or their team lead | the four facts | yes | yes |
| A dealer's order opened through a lead of that dealer, by somebody who is not the dealer's owner | nothing | refused | nothing |
| Two sellers of one customer | each their own order | each their own | each their own |
| A lead with no owner | the team lead alone | the same | the same |
| A connection with no request on it | refused | no | refused |

**What an error tells.** An order the person cannot open answers `order_missing`, as one that does not exist. An order they open and did not sell answers "not delivered on an order you sold, or it came back", as does a product that was never on it. This is one word more than the early check said ("the same reason"); it is about an order they already have open.

**Tests.** New: `sold-orders.test.ts` 26 (8 of them on each pool), `sold-warranty.test.ts` 15, `sold.test.ts` 3, `menu-grants.test.ts` 2, one each in `enum-sync`, `project-board` and `notices`. Added to: `grants`, `phase4-sweep` (both), `phase3-isolation`, `warranty`, `agent-refusals`' inputs, `several-company-reads`, `catalogue`, `qstash`. Green: the four database suites, `needs-team`, both sweeps, `phase3-isolation`, the web's nine security files (143), typecheck of contracts, db and domain, `format:check`, `copy-lint`, `db:docs`, `machines:docs`; `db:generate` finds nothing.

**Plans** at 33,000 orders: [lists.md](../../04-architecture-appendix/lists.md#what-a-seller-is-told-at-volume). 4 to 20 ms, but for a dealer with 3,000 orders of its own: 279 ms for the projects and 567 ms for the warranty. Script: `packages/domain/tests/spike/sold-orders-explain.ts`.

**Pictures,** none made. New: `sold-claim-dialog`, `sold-order-project`. Likely changed: `order-page`, `home-converter` and any other page pictured as a Lead Converter or a Store Manager (the menu); those of lists that show company 2's orders or projects, by the seed's nine orders. To be read from the run.

**What I decided.**
- The dealer's order follows `app.order_person_reads()`, taken line for line from `feat/vs-sales`, and beside it the new right's own scope on the dealer: narrower than "opens it".
- The net meter's stage says "our team has to fix a day" until its visit is made, then "the electricity company": the one rule of the project's page.
- A claim goes back with its order when a join of two customers is undone; the undo's audit row does not count those.
- The reads refuse whoever is not a person by name (`people_only`), before the database does.

**For the lead.**
- `app.order_person_reads()` stands in `feat/vs-sales` as a plain `create function`: whichever goes in second must be `create or replace`.
- `app.goods_with_customer()` is the one answer to "delivered and not all come back", for `fix/fu-goods-and-money`.
- `join/two` clashes with this branch in `en.json`, the three generated documents, the migrations' numbers and journal, and `schema/notifications.ts`. The last one matters: `0504` writes the check of the notices' types again, so once it goes after `join/two`'s last it must hold `project_site_missing` and whatever else came, or it takes them away. `app.next_document_no()` in `0505` is to be held against the newest version the same way.

### 25-12-2026, seat 16 (lane 1172): joined with `join/two` at `cf86c7920`

- One merge commit, `86f89d614`. The migrations are `0526` and `0527`. `0526` holds the notices' types of `join/two` (`project_site_missing` with them) and this slice's; the subject types are the same but for `warranty_claim`. `app.order_person_reads()` is `0514`'s, left out of `0527`: it was the same line for line. `app.next_document_no()`, `app.projects_missing_documents()` and `app.projects_goods()` have no version on `join/two` newer than the one this slice started from (`0289`, `0486`, `0487`).
- `vs-returns` had made the claim's screens anew and taken the old sheet away. A claim by whoever sold the goods goes the way of one whose product is not known: it waits for the store. The new list and page now say *Which one is it?* with the product its seller named, and *By (name)* under *Reported*.
- The notice has its place in the lists `join/two` added: its icon, its group (stock) and `NOTICE_REACH`, held against `app.notice_warranty_people()` in `notice-reach.test.ts`, also with no Inventory Manager in the company.
- `PRIVACY_SHARED` names the claim's order among the keys that lead to a person's records. Whose a claim on a shared customer is, is still shown by the join alone, and one that shows nobody is kept for the warranty, as before: an order that shows its person does not yet say it for its claim (**for the lead**).

### Where it stands

- **Done:** joined with `join/two` twice (`cf86c7920`, then its state of 25-12-2026, evening, which the lead had `fix/fu-panels-after` in). The parts of the seller stand on the order's page (under the items) and on the customer's page (*Orders*; *Open now* counts the project of an order they sold, and never says there is none to whoever does not read every project). The claim's form is a `FormDialog`, as the new forms are. Help lines and tests with them.
- **Green on the first join:** the slice's own suites with the claims' and the notices' (132); the six files that failed before (122); domain `tests/security` with `shared-writes` and `agent-refusals` (314); the db suite (4,118, the 2 others mended and green in their file); the web security files (1,303); the plans, as before the join; typecheck, lint of what changed, `format:check`, `copy-lint`, the build. The pages this slice changes are under their limits.
- **Green on the second join** (`9f3de9c47`, with `join/two` at `b80598ef2`): typecheck of all 12 workspaces, the build, `js-budget` with no limit raised (order 186.4 of 208 kB, customer 183.1 of 193), `format:check`, `copy-lint`.
- **Also green there:** the whole lint; the unit tests but for one (web 6,694 of 6,696, `doors.test.ts` passed when run again alone after a time limit).
- **Failed last:** `src/screens/ask-start.test.ts`, "are only those a lookup answers under the person's grants". The test and what it tests are the same on `join/two` and came with `8849ed83b` (four questions in place of all: a holder of leads is no longer offered `leadsByStage`). Not this slice's; not touched.
- **The slice's own journey is green:** `sold-orders.spec.ts`, 9 of 9 in the three projects, pictures ignored, at `321f2d6fa`; the order's page and the customer's page also looked at on a phone and a desktop. It had found faults in its own seed and in one of its locators only (ids that `dealer-credit` has too, an approver who had submitted, a missing paper and quote, the order page's new heading), none in the product. `db:generate` finds nothing on the second join.
- **Found in the seed of `join/two`, not touched:** `e2e/setup/home-work.ts` and `e2e/dispatch-gates-fixtures.ts` both use the ids `...0000e2e8`. The home's clean-up deletes the orders of `dispatch-gates`, so after one whole seed the next one stops ("stock_serial_exists", `JDG-S-0101`), and the journeys of `dispatch-gates` may miss their orders on the first.
- **The journeys of the ten pages,** on a new database with one seed, 25-12-2026, pictures ignored: 441 passed, 11 failed, 3 flaky (30 minutes). The 11 are four journeys. Their files, and the words and screens they ask for, are the same on `join/two` at `b80598ef2`; read from the diff and the pages' snapshots, not run on `join/two` itself. None touched here:
  - `warranty.spec.ts` line 244 (three projects) presses *Start a warranty claim* on the customer's page, whose button says *Raise a warranty claim* (`en.json`, the customer's `claim`). The 3 flaky ones (line 61) are its result: the whole group runs again, and its serial is used up.
  - `converting.spec.ts` line 143 (three projects) looks for a tab *Quote*; the parts of a lead are links now, as line 52 of the same file knows. What comes after that line, the quote and the call, is not proved.
  - `help.spec.ts` line 95 (three projects) looks for "Your calls due today" in the help of Home; the help has other words now.
  - `customers.spec.ts` line 266 (desktop-dark and phone) finds the customers of the same first and last name which the journey made in the projects before, as the board's search brings near names too; desktop-light, the first, passes.
- **Not done:** the whole security suite on the second join.

## Review
