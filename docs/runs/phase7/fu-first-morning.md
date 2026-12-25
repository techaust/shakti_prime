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

## Review
