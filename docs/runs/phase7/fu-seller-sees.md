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

## Review
