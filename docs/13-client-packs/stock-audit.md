# Physical stock audit — Shakti Prime BOS

Prepared 05-12-2026. For: the Inventory Manager, who runs the audit, with the Store Manager, an Executive and Accounts of each company.

This audit is the first item of the Phase 3 exit gate (ROADMAP §5): the stock counted at both sites reconciles with the system's ledger. It runs in the final phase with the client's own people ([exit-gate-actions §11](exit-gate-actions.md#11-phase-3-final-phase-checklist)). The count tool was proven first on a rehearsal with made-up stock ([stock](../04-architecture-appendix/stock.md), *Audit rehearsal (G3)*).

**What reconciles means:** for each site and each company, every item and serial in every bin was counted, each difference was reviewed and posted with its reason, and after posting the system holds exactly what was counted. Stock belongs to a company, so a site holding stock of two companies has one count per company.

People are named here by their role only. The signed copy, with names, stays with the client.

## 1. Before the count
- [ ] The count date for each site is agreed with the store staff, and the receipts and dispatches of that day are planned around it. A movement made during a count is allowed and shown on its review, but fewer movements make a cleaner count.
- [ ] Every bin of each site has its label (**Inventory › Hubs and bins**, the site, **More** › **Print the bin labels**).
- [ ] The Store Manager and every counter can sign in, and each phone or scanner reads a bin label and a serial label into the scan field.
- [ ] No count of the site is open (**Inventory › Stock counts**).
- [ ] Allow a working day per site; a site with many serial-tracked items may need two.

## 2. Counting one site for one company
1. The Inventory Manager opens **Inventory › Stock counts** › **Start a count**, chooses the company and the site, **The whole hub**, and presses **Start count**.
2. The Store Manager and the counters count bin by bin on the counting screen: a quantity for each item, and each serial scanned or typed. Counters do not see what the system expects. Stock found in a bin the screen does not list is added where it was found. When every bin is counted, press **Send for review**.
3. The Inventory Manager opens the review and reads each difference and the movements made during the count. **Count again** sends a line back to the counters; once it is counted again, the review shows the new count.
4. For each serial missing, the Inventory Manager writes its reason.
5. An Executive opens the same review, chooses **Show the value at cost** under More, checks the value of each difference and approves. The review's values show only to an Executive: no other role both opens a count's review and reads costs.
6. The Inventory Manager posts the count. Each difference becomes a count movement; a serial missing is written off with its reason, and a serial found is taken in where it was counted.
7. The Inventory Manager prints the count sheet (`/inventory/counts/{id}/sheet`) and attaches it to this form.
8. Accounts reads the posted count's values afterwards: **Inventory overview** › **Stock reports** › **Stock movements**, the company, the count's day and the reason **Stock count**, which lists each count movement with its value.

## 3. Checking that the ledger equals the count
- [ ] On **Stock** › **All items**, the site and the company: each item shows what the count sheet says was counted, and its page shows the bins.
- [ ] The night after posting, the system's ledger check finds nothing for the company (the developer confirms that no `stock.ledger_mismatch` alert came for it).

## 4. Record, one table for each site and company

**Site:** ______________________  **Company:** ______________________

| Item | Entry |
|---|---|
| Count date | |
| Counted by (roles) | Store Manager, and ___ counters |
| Lines counted | |
| Lines with a difference | |
| Differences by item | On the attached count sheet |
| Serials missing, with their reasons | On the attached count sheet |
| Posted on | |
| The ledger equals the count | Yes / No |
| If No: what differs, and what was done | |

| Sign-off | Role | Signature | Date |
|---|---|---|---|
| Counted | Store Manager | | |
| Reviewed and posted | Inventory Manager | | |
| Values checked and approved | Executive | | |
| Posted values read | Accounts | | |

Copy the record for each site and company: two sites, each with the stock of every company it holds.

## 5. When the ledger does not equal the count
Do not adjust stock to make the two agree. Tell the developer the same day, with the site, the company and the count's date; the developer finds the cause ([INCIDENTS §29](../runbooks/incidents.md#29-the-ledger-check-found-a-difference)). The audit for that site and company is signed again once the cause is fixed and the check finds nothing.
