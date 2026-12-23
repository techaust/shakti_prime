# Returns, leftovers and warranty claims (vs-returns)

| | |
|---|---|
| Branch | `feat/vs-returns` on GitHub, from `main` after `feat/vs-stock` has merged |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | the brief drafted by seat 5 (lane 544) as part A2 of [vs-stock](vs-stock.md), Opus 5.6; moved here by seat 17 (lane 746) |
| State | brief drafted; starts after the early check of vs-stock |
| Next step | the early check |

## Brief
This is part A2 of the brief of [vs-stock](vs-stock.md), moved here word for word; the points and the reads keep their numbers. What all parts share stays in that file and binds this slice too: what to read first, the split and its addresses, what it waits for, the rules for every screen, what a read must keep to, the early check, the journeys and their weight, the files two slices use, what not to touch, the review checklist, what is built beside it and how the slice runs. Its reports are `report: vs-returns <stage>`, in this file. The marks **(lead to confirm)** are answered by [visual-borders §2](visual-borders.md#2-the-marked-choices), the rows `stock`, which hold where this brief says otherwise.

### Part A2, screen by screen

6. **Returns and leftovers** (`/inventory/returns`, `/[id]`, `/new`, `/inventory/surplus`, `/surplus/log`). Inventory 1 to 3, 12, 24, 27, 30, 37, 39.
   - **One page, three tabs:** *To do*, *Leftovers*, *Finished*. `/inventory/surplus` leads to its tab, so old links hold. A return's row says from whom, why, since when and what it waits for, with one button.
   - **Record a return**, started here. **New:** the last deliveries to choose from, with a search, in place of a delivery's number known by heart; and from a purchase receipt for goods that go back to a vendor.
   - **The return:** items are decided one at a time: back on the shelf (and its bin), to leftovers, or written off (and why), for a part of the quantity too. `DisposeReturnInput` already takes this line by line, so nothing is written in a new way. A wrong number is answered beside its box. Finished lines fold up.
   - **New:** a tip on a line when an order waits for the same item in that hub. It says so and links to the item; it sets nothing aside.
   - **Leftovers:** where each came from, what is left, and **new:** which dispatch being picked could use it. *Write off* is under the row's menu, with a question. Logging leftovers uses the same form as a return's lines.
   - **Kit:** tabs with counts, the list with one button a row, radio buttons, number with minus and plus, the question.
   - **Reads:** S9, S12 to S14.

7. **Warranty claims** (`/inventory/warranty`, `/[id]`). Inventory 11, 12, 14, 16.
   - **The list:** *With us*, *With the vendor*, *Finished*; the oldest first; what each waits for, what is wrong, since when.
   - **Start a claim** from here. **New:** today it starts on a customer or a serial. The customer is searched, then their products with the last day of each warranty; one out of warranty is shown with its date and cannot be chosen; *I do not know which one yet* is a choice, as the command allows (`RaiseWarrantyClaimInput`).
   - **The claim:** the band with its next step, the steps bar, what happened as a log, the product. Costs for a cost reader. *Turn down* is under More, with its reason.
   - The vendor's answer is a credit note with its amount, the one settlement the command takes (`SettleWarrantyClaimInput`). The drawing's "a new one in its place" is not built: a replacement comes in as a goods receipt, and the form says so. (lead to confirm)
   - The drawing turns the band yellow after ten days without an answer. Nobody set that limit, so the page shows the days and no colour. The number is a question for the owner. (lead to confirm)
   - **Reads:** S15.

### The reads that are missing
| Read | What it answers | Built on | Cost (estimate) |
|---|---|---|---|
| S12 returns with names and what they wait for | customer or vendor, reason, lines to decide | `listReturns()` | under 20 ms (open returns were 5.7 ms on fu-stock-truth's branch) |
| S13 deliveries and receipts to start a return from | the last ones with customer and first item | S9 | under 50 ms |
| S14 leftovers that a dispatch can use; an order waiting for a returned item | a link, never a hold | `listSurplusSuggestions()` turned round; `reservation_needs` | under 50 ms |
| S15 claims of several states, oldest first; products of a customer with ended warranties | the list and *Start a claim* | `listWarrantyClaims()`, `listClaimSerials()` | under 20 ms |

### Journeys
| Part | Spec | The main work it does |
|---|---|---|
| A2 | `returns.spec` | started from the last deliveries, each item decided, leftovers logged and used; back to a vendor |
| A2 | `warranty.spec` | started from the list, to the vendor, credited; turned down |

### Files owned
Paths under `apps/web/src` unless they start with `packages` or `apps`.

| | Files |
|---|---|
| Pages, `app/(bos)/` | `inventory/` `returns`, `surplus`, `warranty` |
| Components, `components/` | the rest of `returns`; `inventory/` `warranty-*`, `raise-claim-button` |
| `screens/` and `actions/` | `returns`, `warranty` |
| `packages/domain/src/` and the contracts beside them | new files in `queries/inventory` |
| Journeys and help, `apps/web/` | its specs; `help/inventory-{returns,surplus,warranty}.md` |

### Questions for the owner
1. After how many days without an answer from a vendor does a warranty claim need a person? The drawing shows ten; nothing is set.

## Report

## Review
