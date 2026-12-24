# Papers, labels and emails (vs-print)

| | |
|---|---|
| Branch | `feat/vs-print` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A for the papers (part A), B for labels and emails (part B) ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)); lead to confirm |
| Usage | the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted on seat 20 (lane 550), Opus 5.6 at high; built on seat 3 (lane 735), taken over and finished on seat 14 (lane 791), the review's fixes on seat 15 (lane 853), the last three on seat 11 (lane 941), Opus 5.6 at high |
| State | part A built and reviewed; the review's six findings and the last check's three are mended, with migrations and pictures ready; the screen of point 9 is not built |
| Next step | the prep takes `main` in, moves the three migrations behind its last one and merges; then the screen of point 9, since `vs-shell` is on `main` (#487) |

## Brief
Every paper, label and email that leaves the system looks like one company's, says first what its reader came for, and can be signed, paid or answered. The owner approved the direction on 23-12-2026. Read `visual-build.md` first (`git show origin/docs/design-approved:docs/runs/phase7/visual-build.md` until it is on `main`), then [the audit of the papers and emails](../../14-reviews/2026-12-ux-audit/print-mail.md) whole (its findings are F1 to F43 below), [the design system](../../08-design-system.md) §6 and §11, [ADR 0009](../../adr/0009-chromium-html-pdf-and-print.md) and [the print notes](../../04-architecture-appendix/print.md). The drawing's part is `pages/public.js` and `pages/public.css` in `origin/docs/design-proposal:docs/13-client-packs/design-proposal/`: open `paper-quote`, `paper-proforma`, `paper-challan`, `paper-labels` and `mail-invite`, and read the lane `public` in its report (`git show origin/docs/design-proposal:docs/runs/phase7/design-proposal.md`).

**Needs, merged first:** `fix/fu-papers` (it repairs what the papers say and changes nearly every file below), `fix/fu-files-guides` (the guides' edition, and `print/documents.ts`), `vs-kit` (tokens, the parts the count sheet's screen uses); `vs-shell` for points 9 and 14. File lines below are those of `fix/fu-papers` at `374b704da`, unless `main` is named.

**Marks:** *(new)* is a function the product does not have today. *(lead to confirm)* is a choice of this brief, not of the owner or the drawing.

### Two builds, split by file
All of it is more than about a day of building, so it is two builds that share only `en.json` and `print.spec.ts` and can run side by side *(lead to confirm)*. The cut is after point 10.

| | Part A: the papers | Part B: labels and emails |
|---|---|---|
| Points | 1 to 10 | 11 to 14 |
| Tier | A: what a customer is asked to pay, and a definer that reads money | B |
| Migration | one, custom | none |
| Branch and run file | `feat/vs-print`, this file | the lead's to name, for example `vs-labels-mail`, with points 11 to 14 moved there |

### What a paper is made of
**1. One style for the seven papers** (F9, F11, F33, F34, F37, F39). The seven are the quotation, the proforma, the purchase order, the delivery challan, the stock count sheet, the handover kit and the pack for the electricity company. Today only the proforma shares the quotation's style (`print/quote-template.ts:74`); the other five each hold their own (`challan-template.ts:18`, `purchase-order-template.ts:24`, `stock-count-template.ts:46`, `handover-kit-template.ts:26`, `discom-pack-template.ts:39`). A new `print/paper.ts` holds the parts once, and each template is made of them; the company's proof page and the role guides take its head and foot. React parts of the kit cannot be used in a printed page, so `paper.ts` takes the kit's tokens (`@shakti/tokens`, light) and nothing else. Its parts:
   - **Head:** the letterhead strip and logo when recorded; the company's name and the paper's name at the same size; the address on one line, so that a PIN code never stands alone; GSTIN, phone, email and website, each only when recorded; at the right the paper's own facts. A dark line closes it: violet goes from every paper, since it is Shakti Prime's and not the company's.
   - **Answers:** one grey band of at most three things the reader looks for first.
   - **Table:** the heading repeats on every page, no row breaks, figures in line at the right.
   - **Totals,** with rows of one height, and the total in words.
   - **Signing block** (point 2) and **foot** (point 3).
   - **One word for one thing:** "Number" (the paper's own), "Date", "Order" (the sale's; the one name decided on 13-10-2026, where the drawing says "Sales order"), "Quantity", "Rate (₹)", "GST", "Before GST (₹)", "Total", "Total in words". A column of money names ₹ in its heading.
   - **Sizes:** nothing under 12 px (9 pt), the foot included, which is 8 pt today. Weights are the tokens' only.

**2. The signing block** (F1). One part, used five ways. A line is printed for whatever is not known, to be filled in by hand; a name is printed only when a record holds it.

| Paper | Who signs | Filled in from the records |
|---|---|---|
| Quotation | For the company: signature, name. **Accepted by the customer:** name, date, signature *(lead to confirm)* | who prepared it |
| Proforma | For the company: signature, name | who issued it |
| Purchase order | For the company: signature, name | who approved it (`approvedByName`, already read) |
| Delivery challan | Handed over by: name, date and time, signature. Received by: name, date and time, missing or damaged, signature | the driver, when recorded |
| Count sheet | Counted, reviewed, approved: name, date, signature | nothing; who started a count is not always who counted |
| Pack for the electricity company | Its own block (`discom-pack-template.ts:174`), in the shared look; its words do not change | nothing |

   The handover kit has none. The customer's lines on the quotation are not in the drawing: staff upload a signed copy to accept a quote (`packages/domain/src/commands/sales/accept-quote.ts:26`, PRD SAL-05), and the paper gives the customer nowhere to sign it. The block never breaks over two pages.

**3. Page numbers** (F9). Every paper says "Page 1 of 2" at the foot at the right, and the company, the paper and its number at the left, so that a loose sheet is known. "Printed on" stays where a paper has it today. The count sheet is printed by the browser, not the worker (`count-sheet-frame.tsx:23`), so its numbers come from the page's own print rules (`@page` with margin boxes); if the browser in use prints none, report it, and do not add a script to the frame.

**4. What stands on which page** (F10). Measured on the drawing with seven lines: without the foot its quotation fills about 933 px and its proforma about 1,000 px, while our margins (15 mm, 18 mm at the foot) leave 998 px. The drawing shows no letterhead strip (up to 40 mm, 151 px) and no bank account on the quotation. So:
   - **Without a letterhead strip,** seven lines fit one page on the quotation and on a proforma of two payments, with the bank account on two lines. A test holds both. It is tight: if a tax row for each rate or the customer's signature takes the proforma or the quotation over, the builder reports it and uses the rule below, and never makes the text smaller.
   - **When a second page is needed,** the totals, the words, the terms and the signing block go over together with the last line of the table. A last page never holds only the terms, as it does today.

### The papers, one by one
**5. Quotation.** The customer reads at the top what it costs with GST, until when the prices hold, and whom to ask (F2). Then the lines, the tax for each rate *(new, F31)*, the total in words, the terms, and the two signatures. "Prices hold until" leaves the facts at the right. The bank account stays, on two lines (see "Beside the drawing"). `renderQuote` and its fixture keep their names and arguments, because `/design` draws them (`app/(bos)/design/page.tsx:22`).

**6. Proforma** (F12). What to pay now and how stand together at the top; the payments and the totals follow the lines.
   - **What to pay now** *(new)*: what is still unpaid of the payments that are due (`due` and `part_paid`), added up by a pure function in `packages/domain`, never in the template. When nothing is due yet, the box names the next payment and when it falls due, and asks for nothing. When the order has no payment plan, it shows the total to pay without "now". It says "as on" the paper's date, because a proforma is printed when it is issued and not again when money arrives.
   - **No "By 08-12-2026".** The product holds the day a payment fell due (`due_on`, `packages/db/src/schema/finance.ts:241`), not a last day to pay. The box says "Pay now"; a payment not yet due prints its event ("Before dispatch"), as today.
   - **The code to pay by UPI** *(new)* is printed only when all four hold: a UPI ID is recorded, the proforma is not cancelled, something is due now, and the payments are planned. It is the link the payment reminders already send (`upiIntentLink()`, `packages/domain/src/finance/upi.ts:21`): the UPI ID, the company, the amount and the proforma's number. The UPI ID is printed under it in letters. With no UPI ID there is no code, no empty frame and no word about UPI. A test reads the code back with `jsqr` and compares each part.
   - **A cancelled proforma** says so in the same place, in the danger colour and in words, with the date it was cancelled, and shows neither bank account, UPI ID nor code. Today it still shows where to pay.

**7. Purchase order.** The band tells the vendor where to deliver (with the address `fu-papers` prints), by when, and whom to ask at the company (the person who approved it, and the company's phone when recorded). The table takes the shared column names; the note stands under it; totals as on the quotation. A copy without rates keeps its sentence. The page-wide "Cancelled" gives way to the same band as the proforma's, so that both say it one way *(lead to confirm)*; the copy as approved (version 1) stays unmarked.

**8. Delivery challan** (F1, F6, F14, F38). The band shows where the goods leave from, where they go, and the vehicle, driver, e-way bill and packages. A collection says "Collected from" the hub and "Collected by" the customer; a transfer is titled "Delivery challan, stock transfer" and shows no value. A kit's parts hang under it as one thing. Then the two signing boxes.
   - **The paper lacks an e-way bill that is recorded after it is printed.** The challan is printed once, when the dispatch is marked ready (`packages/domain/src/commands/inventory/dispatch.ts:257`). An e-way bill may be recorded before that step, after it or on the road (`packages/domain/src/state-machines/machines/dispatch.ts:175`), and a second PDF cannot be attached (`packages/db/migrations/0310_d2_dispatch_watch.sql:254` on `main`). The vehicle and driver are optional at that step too. So each of the three prints its value, or a line to write it on. Printing the challan again once they are recorded is open question 4.

**9. Stock count sheet and its screen** (F16, F17). The paper opens with how many lines differ; then the lines with a difference, then those not counted, then the rest, each group under its heading. Figures and their headings stand in line; a bin code never breaks. Values show only to a reader of costs, as today. On `/inventory/counts/[id]/sheet` the paper fits the width of the screen, a phone included, at its full height without a second scroll bar, with "Read it larger" beside it, as the drawing does for papers on a phone *(new)*. Print is the page's one main action, in the header of `vs-shell`; the way back leads to the count. A failed read keeps the page and offers Try again (the kit's failed state). Loading: the kit's shape for a record.

**10. Handover kit, pack, proof page and guides.**
   - **Kit** (F19): the cards become one table: product, serial numbers, warranty from, warranty until; serials of one product with the same dates share a row, so 25 panels are one row and not three pages. Under it, whom to call with the serial number at hand: the company's phone and email, only when recorded. Other items carry their unit *(new read)*. No claim terms are written: they are the client's.
   - **Pack** (F20, F43): the shared head on each part; the diagram's words at 9 pt or more on paper (they are about 7 pt now: 11 px in a drawing 810 wide, `print/sld.ts:36`), its boxes set again to make room; a serial number never breaks over two lines; no table leaves one row alone on a page. What each part declares, and when, does not change.
   - **Proof page:** the shared head and foot, so that it still proves what the papers print; the UPI code *(new)* beside the UPI ID, so that a wrong ID is found by scanning before a customer pays it (F22).
   - **Role guides** (F40): text at 15 px, still one page each, which a test holds for all seven (tried on `fix/fu-papers`' guides: the longest fills about 670 of 998 px); the shared foot. Their words do not change. HR Admin has no guide (`packages/contracts/src/help.ts:61`): not this slice's, listed below.
   - **PDFs made here and in CI space their letters as the hosted ones do** (F35): `print/renderer.ts` starts the local browser with `--font-render-hinting=none`, which the hosted one already has.
   - **The note of what a paper lacks** (`components/files/paper-gaps.tsx`, from `fu-papers`) takes the kit's look for a notice. Where it stands on each screen belongs to that screen's slice.

### Labels
**11. Labels, tried at their size** (F3 to F5). The words tell people what they read last.
   - **Item** (50 × 25 mm): the item's name on two lines, its code, the serial number largest, the company last.
   - **Bin** (50 × 25 mm): the end of the code large enough to read across the aisle, what comes before it smaller above. The rule is one tested function: the last pieces of the code, cut at its dashes, up to five letters *(lead to confirm)*; a short code is large whole.
   - **Package** (100 × 50 mm): "2 of 5" largest, then who and where, the hub and the challan number. The drawing's "Dispatch D-0341" stays "Challan number", as `fu-papers` settled.
   - **Nothing that identifies is cut.** The drawing shows only the end of a very long serial and says the code holds the rest. The code holds the record's id, not the serial (`print/label-template.ts:3`), and `fu-papers`' tests hold that the longest codes print whole. Its steps (`print/label-fit.ts`) stay, worked out again for the new widths.
   - **The code on the small labels** goes from 23 to 18.5 mm with its white border, as drawn. That gives the words 4.5 mm more, and makes each module exactly 4 dots at 203 dpi (0.5 mm; today about 5). The package's stays 46 mm.
   - **Tried in the build:** each kind, ordinary, longest and widest, drawn at 203 dpi and read back with `jsqr` (`e2e/labels.spec.ts:229` does this now), no part outside the label, and each picture looked at in real size.
   - **Tried on paper:** not possible yet, because the client's printer and stock are not named ([client-actions](../../13-client-packs/client-actions.md), item 22). The trial stays row Q1 of [exit-gate-actions](../../13-client-packs/exit-gate-actions.md); nobody prints a real label before it. The report gives the lead a sheet of the nine labels to print, and says plainly that no paper was scanned.

### Emails
**12. One plain letter for the ten emails** (F26, F42). They are the invitation, the sign-in link without an inviter, the new password, the wrong password, the authenticator reset, the password changed, the new password chosen, the authenticator set up, the new backup codes, and the purchase order to a vendor. Today each is text only (`mail/ses-mailer.ts:29`), and a link is a three-line address.
   - **Each goes out in two forms** *(new)*: the text, as `fu-papers` leaves it, and the same words set as a letter. `MailMessage` (`packages/domain/src/ports/mailer.ts`) gets an optional `html`; SES sends both; the console and the recipient-only mailers print what they print now, so no link reaches a log.
   - **The letter:** the words "Shakti Prime" (the drawing's mark is an inline drawing many mail programs drop), a heading, the message, one button where there is something to do, then short questions with their answers. Always light. It is built with the escaping builder of the papers (`print/html.ts`), with the tokens' light values written in. It loads nothing: no picture, no font, no script, no tracking. It reads at 320 px and with a mail program's own larger text.
   - **The button's address** is only ever the site's own, and the text form shows it in full.
   - **A greeting** uses the first name, by §11's rule for staff: the first word of the name as recorded, or the whole name when that word is one letter or an initial.

**13. What the emails say.**
   - **Invitation** (F26, F27): who invites, for which companies, the role the person gets in each *(new read)*, until when the button works, how to sign in later, and what to do when it has stopped working.
   - **New password:** when it was asked for, and until when it works.
   - **Wrong password** (F7, F41): the time of the last try; the button "Change my password" opens `/settings/profile#change-password`, where the person signs in first; if it was them, nothing to do. It never says "Nobody got in", as drawn: the system does not check that when it writes.
   - **The other five notices** (F41): what changed stands in the subject and the heading, so that "changed" and "chosen from a link" are told apart, with the time and what to do.
   - **Purchase order** (F28): on the company's name, not Shakti Prime's: the order's number, that it is attached, and the sender's name. A reply goes to the sender, as today. No total and no rate in the text.

**14. The words match the screens.** An email that names a button or a place takes the name from the catalogue key the screen uses, as `fu-papers`' test does (`auth/mail-copy.test.ts:93`). `vs-shell` moves the person's menu and `vs-public` the sign-in pages: take `main` in after each and read the ten emails again.

### Reads that are missing, and what each costs

| For | What is missing | How | Cost |
|---|---|---|---|
| 6 | each payment's `paid_amount` and `due_on`; the proforma's `cancelled_at` | three more fields in `app.proforma_for_print()` and its schema (`queries/finance/proforma-print.ts:20`) | none to speak of: the same rows of one order, by `payment_milestones_order_seq_unique` |
| 5, 6 | the tax for each rate | no read: the lines carry it already. A pure function adds the lines by rate; a works contract's line stands as its own row with both its rates, never split again. The rows add up to the document's CGST, SGST and IGST, which a test holds over the golden set | none |
| 7 | who approved the order | no read: `approvedByName` is in the order already loaded | none |
| 10 | the unit of the kit's other items | one more field in `app.handover_kit_for_print()`, from `fu-papers`' latest version of it | none to speak of |
| 13 | the role in the invitation | one more join in `invitationFacts()` (`queries/admin/invitation.ts:14`), with the Executive's own rights | one indexed join for one person |

The two definers go in one custom migration, made from the latest version of each on `main`. Grants, permission check (`files.process`), company check and empty `search_path` stay as they are, and the denied and wrong-company tests run again. There is no new list or search, so no new `EXPLAIN` at volume; give the two definers' times before and after.

### Beside the drawing: what it shows that the product cannot do, or must not

| The drawing shows | What we build | Why |
|---|---|---|
| A quotation without a bank account, "Please pay nothing against this quotation" | the bank account stays; the sentence is left out | PRD SAL-05 asks for the bank details on it. Open question 1 |
| "Delivered, installed and started up" under the total | left out | no record says what a quote includes beyond its lines |
| The salesperson's own phone number | the name of who prepared it, and the company's phone when recorded | a staff number on a customer's paper is a choice about people. Open question 2 |
| "Kavita Rathore, sales", "Gopal Sharma, store" | the name alone | the papers' reads hold no job title; who handed over a collection is not recorded, so a line |
| A phone number for each hub, and for the customer on the challan | the hub's name and address only | a hub has no phone field (`packages/db/src/schema/stock.ts:33`), and the challan's read leaves the customer's number out on purpose. Open question 5 |
| "By 08-12-2026" on each payment | the event | no such date exists (point 6) |
| The company beside the hub on a package label | the hub alone, as today | it would redefine `app.labels_for_print()` for one word; take it when that function next changes |
| "tell your team lead, Kavita Rathore" in an email | "tell your manager", as today | the sign-in service reads no teams, and should not |
| "Print the order" on an order's page (`pages/sales.js`) | nothing here | there is no paper for an order. `vs-sales` leaves the entry out. Open question 8 |

### One name for each paper's button
For the slices that own the screens (F29, F30); this slice changes none of them. "Open the quotation", "Open the proforma", "Open the purchase order", "Open the challan", "Open the kit", "Open the pack", "Open the labels", "Open the proof page", "Print the count sheet". One place: the page's header, or the row of the thing the paper belongs to.

### Open questions, not settled here
**The owner's or the client's**
1. Does a quotation keep the bank account, as PRD SAL-05 says, or lose it, as drawn? Until answered it stays.
2. May a staff member's own phone number stand on a customer's paper? (`users.phone` exists, filled at invitation when given.) Until answered: the company's.
3. Accounts, with each company's bank: may the code carry the exact amount when it is large? A bank or UPI app may refuse a payment above its limit. Until answered it carries the amount, as the reminders do, with the bank account beside it.
4. Should the challan be printed again once the e-way bill, vehicle and driver are recorded? That is a second version of the document, with its own rule for which copy counts: a slice of its own. Until then, lines to write on.
5. Should a hub have a phone number of its own? A column, its form in Hubs and bins, and two definers.
6. The label printer and its stock (point 11).
7. Should a vendor get an email when an order sent to them is cancelled (F28)? Not drawn, not built.
8. Does the group want a paper for a confirmed order?
9. A guide for HR Admin (F40): its words are to be written and agreed first.

**The lead's to confirm**
10. The split and the two tiers; the customer's signature on the quotation; one look for "Cancelled"; the rule for a bin's large part; emails in two forms, where `fu-papers` was told to keep them plain text for its own slice.
11. `/inventory/counts/[id]/sheet` belongs here and not to `vs-stock`, because it is the paper's own frame. `vs-stock` keeps the count, its review and the link to the sheet, and decides when the link shows (the drawing: once the count is posted).

### Tests, journeys and pictures
- **Unit, part A:** `paper.ts` (each part, empty and full); every template keeps `fu-papers`' assertions; no template file holds a style that `paper.ts` has; what to pay now (due, part paid, none due, waived, no plan, cancelled); the tax by rate over the golden set, a works contract included; the four conditions of the UPI code, one false at a time; the signing block's table above, row by row; page counts of point 4 and of the seven guides.
- **Unit, part B:** the bin rule at its limits; every label read back; each email's two forms say the same words and hold the same one address; a name with markup in it stays text; the log mailers never print the letter.
- **On Postgres:** both definers (denied, wrong company, happy path, the new fields); the invitation's role; `apps/web/tests/pdf-render.test.ts` and `handover-kit-render.test.ts` for the new fields.
- **Journeys:** `print.spec.ts`, `print-pdf.spec.ts`, `labels.spec.ts`, `help.spec.ts`; `stock-counts.spec.ts` for the sheet's screen in light, dark and phone with axe, and its Print button; a proforma issued and cancelled, both PDFs opened; a new `mail.spec.ts` for the letters.
- **Pictures, papers** (light only, one project, as now). New: purchase order, purchase order cancelled, challan of each kind, count sheet with differences, proforma cancelled, proforma with nothing due, proforma without a UPI ID, quotation without a letterhead. Changed: every `print-*` picture, both `print-quote-pdf-page-*`, `print-guide-tele-caller`, and those of the screens that show the note of point 10 (`fu-papers`' report lists them).
- **Pictures, emails:** invitation, wrong password and purchase order at 640 and 400 px, light.
- The builder names each picture that changes; the baselines are made in the Linux image by the prep. Print them on an office printer if the lead can: the report says whether anyone did.

### Files owned
**Part A**
- `apps/web/src/print/`: the new `paper.ts`; every `*-template.ts` but the label's; `company.ts`, `documents.ts`, `renderer.ts`, `sld.ts`, `paper-gaps.ts`, `discom-pack-facts.ts`, `fixtures/`; their tests.
- `apps/web/src/components/files/paper-gaps.tsx`; `components/inventory/counts/count-sheet-frame.tsx`; `app/(bos)/inventory/counts/[id]/sheet/`.
- `packages/domain/src/queries/finance/proforma-print.ts`, the new pure functions in `src/finance` and `src/tax`, each in a file of its own; `packages/contracts/src/projects/handover.ts` (the kit's print schema only); one custom migration.
- `apps/web/e2e/print.spec.ts` (but its label tests), `print-pdf.spec.ts`, `setup/print-pages.ts`, `support/quote-pdf.ts`; in `stock-counts.spec.ts` the sheet's steps only.

**Part B**
- `apps/web/src/print/label-template.ts`, `label-fit.ts`, `labels.test.ts`; `e2e/labels.spec.ts` and the label tests of `print.spec.ts`.
- `apps/web/src/mail/`; `src/auth/mail-copy.ts` with its test; the two calls that send a link in `src/auth/create-auth.ts`; the words in `src/workers/procurement-mail.ts`; `packages/domain/src/ports/mailer.ts`; `queries/admin/invitation.ts`; the new `e2e/mail.spec.ts`.

**Both,** in keys that do not meet: `print.*` and `inventory.counts.printSheet.*` for part A, `print.label.*` and `mail.*` for part B, in `en.json`. In the documents, single lines: the row "Print templates" of the design system §6, `print.md`, and the lines of the phase designs and TESTING the change makes untrue.

### Do not touch
- **Shared:** `packages/ui`, `packages/tokens` and `/design` (`vs-kit`); the shell (`vs-shell`); `print/styles.ts`, `html.ts` and `qr.ts`, which both parts read: a part that needs a change there reports it.
- **The screens a paper opens from:** the quote and order pages (`vs-sales`), payments, claims and salary sheets (`vs-money`), dispatch, purchase orders, hubs, serials, counts and `labels-dialog.tsx` (`vs-stock`), project pages (`vs-projects`), Companies and its dialogs, `proof-dialog.tsx` included (`vs-settings`), the help panel (`vs-shell`), sign-in and password pages (`vs-public`).
- **The salary workbook:** done in `fu-papers`; nothing here.
- **What a figure means:** prices, tax, rounding, words for amounts, payment plans, the number series, the dispatch gate, which stage's pack declares what, WhatsApp templates and reminders.
- Any stored PDF: nothing printed before is made again.

### Weight
A paper and an email load no page script. The count sheet's page stays inside its limit in `js-budget.json`; no limit rises. A quotation still prints within the times of `fu-papers`' report, and 500 labels inside the render route's budget; give both.

### Early check
- **Part A:** `paper.ts` with the quotation and the proforma on it, the migration with its tests, and the two pure functions, with pictures of both papers from the repository's fixture, with and without a letterhead. Then stop. The other papers follow once the lead has read these.
- **Part B:** the three labels at 203 dpi with their read-back, and the invitation in both forms. Then stop.

### Review checklist
- No template adds, multiplies or rounds; every sum on paper equals the record's; the tax rows equal the heads, for a works contract too.
- The UPI code is absent whenever one of its four conditions fails, and says the amount, payee and number of its own proforma.
- A cancelled paper shows nowhere to pay.
- No cost, margin, supplier rate or office note on a customer's paper; no customer's phone number; nothing from another company.
- Nothing is printed as known that no record holds; every blank to fill in has room for a pen.
- The definers keep their grants and checks, and start from the latest version on `main`.
- Each paper opened and looked at page by page: with a letterhead and without, one line and forty, the longest names; in black and white too.
- Labels: nothing that identifies is cut; the report does not claim a scan from paper.
- Emails: one address, the site's own; no remote content; markup in a name stays text; the text form is complete alone; no link in a log.
- Every word by §11, one name for one thing; the 10/10 checklist of `visual-build.md` for the count sheet's screen, and its points 1, 5, 9 and 10 for each paper and email.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-print <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-print blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### Early check, 23-12-2026, seat 3
Part A, points 1 to 10. The base is `fix/fu-stock-truth` at `4956db1a2` with `main` at `809114a64`; no other branch is taken in, and that one is not followed if it moves. The migration follows 0445.

- **The figures first.** `print/fixtures/papers.ts` makes 54 papers from records, their amounts worked out by the tax engine (a challan's values are fixed strings): every kind, one line and forty, 5, 12 and 18 %, both places of supply, the solar split, zero values, cancelled, the longest names, nothing recorded. What each printed before anything changed is in `print/fixtures/figures-before.json`; `print/figures.test.ts` holds today's papers to it (every line, total, amount in words, amount, rate, quantity and date). It is kept. The one figure gone is the bank account of a cancelled proforma, as point 6 asks.
- **The definers.** `app.proforma_for_print()` answers each payment's `paidAmount` and `dueOn` and the proforma's `cancelledAt`; `app.handover_kit_for_print()` answers the unit of each other item. Guard, company filter, empty `search_path` and grants are as they were. Tests on Postgres, on both request pools: every staff role, every agent, the worker without its permission, the worker of another company, no context, and the exact list of fields answered. Eleven changes were made to the two functions on this slot's database, one at a time (permission check, whole guard, company filter, each field, a leaked cancel reason, the reader's grant); each one failed a test, and the originals were put back.
- **The pure functions.** `proformaAsk()` (`finance/proforma-ask.ts`), `taxByRate()` (`tax/tax-by-rate.ts`, held over the golden set) and `upiPayeeLink()` (`finance/upi-payee.ts`).
- **The one style** is `print/paper.ts`; the quotation, the proforma, the challan and the purchase order are made of it, the signing block with it. Seven lines fit one page on the quotation and on a proforma of two payments, with nothing made smaller. What closes a paper (totals, words, terms, signatures) is the last row of the lines' table: Chromium keeps nothing else with the last line once a table has run over a page.

Next: the count sheet, the kit, the pack, the proof page, the guides, the renderer's flag, the note of what a paper lacks, the journeys, then the screen of point 9.

### Done, 23-12-2026, seat 3
Part A, points 1 to 8 and 10, and the paper of point 9. **The screen of point 9 is not built:** it needs the header of `vs-shell`, which this base does not hold. Ran in the cloud VM, worktree `vs-print`, Postgres on 54331. No skill was loaded: the brief names none for part A.

**What each point became**
1. **One style:** `apps/web/src/print/paper.ts` holds the head, the band of answers, the lines, the totals, the tax for each rate, the cancelled box, the places to sign and the foot. `paper.test.ts` fails when a template writes one of its rules again or uses the accent. The smallest type is 12 px.
2. **Places to sign:** as the brief's table. A name is printed only from a record; every other thing is a line to write on.
3. **Page numbers:** "Page 1 of 2" with the company, the paper and its number on every page; the count sheet's come from its own `@page` rules, since the browser prints it. Read back from Chromium's PDF; not tried in another browser.
4. **Pages:** seven lines fit one page on the quotation and on a proforma of two payments, without a letterhead strip. What closes a paper goes over together with the last line, held for 26 lengths of four papers. With a strip, or with three payments of which some money came in, seven lines take two pages.
5. **Quotation:** the price with GST, until when it holds and whom to ask stand first; the tax for each rate is new; the bank account stays on two lines; two signatures.
6. **Proforma:** what to pay now and how, by `proformaAsk()`; the code to pay, on its four conditions; cancelled in words and red with the day, and nowhere to pay.
7. **Purchase order:** where, by when and whom to ask first; the shared cancelled box; version 1 stays unmarked; the approver's name at the signature.
8. **Delivery challan:** the band, a line to write on for a vehicle, driver or e-way bill not yet recorded, a kit's parts under it, two boxes to sign. A cancelled challan has the box too.
9. **Count sheet, the paper:** opens with how many lines differ, then three groups; the serial number stands under the item, so nine columns became eight and no word breaks.
10. **Kit:** one table of warranties, the serials of a product with the same dates in one row, whom to call, units. **Pack:** the shared head on each part, the diagram drawn again so that its words print at 9 pt, serials whole, no row alone. **Proof page:** the shared head and foot and a code that names the payee and asks for no sum. **Guides:** 15 px, one page each. **Renderer:** `--font-render-hinting=none` locally and in CI. **Note of what a paper lacks:** the kit's `NoticeBand`.

**No figure changed**
- `print/figures.test.ts` compares 54 papers with what the old templates printed from the same records (`figures-before.json`, written before any template changed): the totals, the words, every line and every other figure are equal. The kinds: quotation, proforma, purchase order, challan, count sheet, kit, pack and proof page, with 5, 12 and 18 %, both places of supply, the works contract's split, forty lines, zero, cancelled.
- `e2e/print-pdf.spec.ts` reads the same figures from the printed PDFs. It found one fault in this slice, an account number of 18 digits broken over two lines, which is mended.
- Gone on purpose: the account number of a cancelled proforma. Changed in form only: the count sheet's values carry ₹ in the heading, and the kit prints a date once for all serials it holds for.
- The tax for each rate adds up to the value before GST and to each tax on every quotation and proforma.

**Definers:** as the early check says; nothing changed since. Best of 20 runs on this database, before and after: `proforma_for_print()` 0.18 and 0.19 ms with 26 buffers, `handover_kit_for_print()` 1.00 and 0.99 ms with 34. The slice adds no list and no search. A paper prints in 0.17 to 0.33 s here; the quotation took 0.17 to 0.20 s before and 0.18 to 0.28 s now.

**Each paper, looked at page by page** (one page and many, the longest names, nothing recorded, cancelled where the paper can be, a letterhead, and black and white), on the points of the checklist that speak of paper: 1 shared parts, 5 plain words and empty states, 9 beside the drawing, 10 the critique. The approved drawing has the quotation, the proforma and the challan; the others are judged against those. The critique is my own, by the audit's questions: `design:design-critique` is not in this session.

| Paper | 1 | 5 | 9 | 10 | What keeps it under 10 |
|---|---|---|---|---|---|
| Quotation | 10 | 10 | 9 | 9 | the bank account, which the drawing leaves out, makes the foot full; with a letterhead strip seven lines take two pages |
| Proforma | 10 | 10 | 9 | 9 | dense at seven lines; seven lines and three payments take a second page once some money came in |
| Delivery challan | 10 | 10 | 9 | 9 | a second page for four lines when it is cancelled; the e-way bill's number is not set in groups of four, as drawn |
| Purchase order | 10 | 10 | 9 | 9 | not drawn; the lower half is empty on a short order |
| Count sheet | 10 | 9 | 9 | 8 | many narrow columns; its screen waits |
| Handover kit | 10 | 10 | 9 | 9 | a product without dates shows two blank cells; the serials take a long column |
| Pack | 10 | 10 | 9 | 9 | five part pages with little on them, which the parts require; its words are left as they were |
| Proof page | 10 | 10 | 9 | 9 | the longest names run over to a second page |
| Guides | 10 | 10 | 9 | 9 | the lower third of the page stays empty |

**Beside the drawing, each difference with its reason:** the bank account on the quotation (the lead's answer to Q1); "Accepted by the customer" (the lead's answer); "Order" for "Sales order" (decided on 13-10-2026); no "By" date on a proforma, since no last day to pay is recorded; "As on" the day it is printed; the UPI ID in letters under the code; the tax for each rate (point 5).

**Tests seen to fail without their guard:** the eleven changes to the definers (early check), and the one-style rule.

**Checks:** this seat stopped before it recorded any of its last ones; those of seat 14 below are the ones that count.

**Decisions the brief did not settle**
- "As on" is the day the paper is printed, not the day it was issued: the paid sums are read when it prints.
- A payment partly paid with no day due yet is not asked for, as the reminders do. What came in for the payments asked is said beside the sum.
- No payment plan: "Total to pay", without a code. Nothing due: "Nothing to pay now", the next payment, the bank account and the UPI ID in letters.
- The large sums in the bands leave out ".00", as drawn; the totals keep it.
- The proforma's note that it asks for payment is left off a cancelled one; with nothing due it says only that it is not a tax invoice (seat 14).
- The name under "Handed over by" is the driver's, and a blank line on a collection.
- The tax for each rate is not on the purchase order: its lines carry no tax split.
- A company's email and website stand without a label; phone and GSTIN keep theirs.
- `e2e/support/pixels.ts` repeats a small function of `labels.spec.ts`, which is seat 5's file; that spec can import it after both merge.

**Questions for the lead**
1. A proforma's PDF is made at its issue. If it is asked for again after money came in, does it print again with the new sum, or must the first stand? It stands as today; nothing here prints it twice.
2. The kit's sentence "If a product does not work, call …" is this slice's wording. It promises nothing, but a customer reads it: please read it once.
3. Does a cancelled challan want the reason or the day? Its read gives neither, so it says only that it is cancelled.
4. The purchase order's cancelled box has no day for the same cause.

**For the prep**
- The migration follows 0445 and redefines both functions from their latest version on this base; check them against `main` again.
- Linux baselines to make again: `print-quote`, `print-quote-real`, `print-proforma`, `print-handover-kit`, `print-discom-pack`, `print-proof`, `print-guide-tele-caller`, `print-quote-pdf-page-1` and `-2`, `design-parts` (all projects; it draws the quotation), and any picture that holds the note of what a paper lacks. New: `print-purchase-order`, `print-challan-delivery`, `print-count-sheet-no-values`. The label pictures and `help-panel` also differ in this VM, by how it draws letters and by words that came with the base; this slice changes neither.
- Seat 5 shares `en.json` (this slice's keys are all under `print`) and `print.spec.ts` (the label tests are untouched).

**Not done, not run or uncertain**
- The screen of point 9 (the paper at the width of the screen, "Read it larger", Print in the header, the way back, Try again).
- Nothing was printed on paper, and no code was scanned with a phone: the codes are read back by `jsqr` from pictures at 300 dpi.
- Firefox and Safari may print the count sheet without page numbers; only Chromium was tried.

### Done, taken over, 23-12-2026, seat 14 (lane 791)
Ran in the lead's cloud VM, worktree `vs-print`, Postgres on 54332, on the branch as seat 3 left it (`05fe14b10`). No skill was loaded: the brief names none for part A. What follows is what this seat ran and saw itself; the report above is seat 3's, corrected where its text was untrue (listed below).

**How it stands.** Points 1 to 8 and 10, and the paper of point 9, are built. **The screen of point 9 waits for `vs-shell`,** which was not on `main` at `4ca005c5c`; nothing of that branch was taken in.

**The papers, printed again and looked at.** All 54 papers and the 7 guides went through the real renderer (`createPrintRenderer(chromiumForRuntime())`) to PDF, 114 pages, 0.11 to 0.25 s each, and every page was opened as a picture: each kind ordinary, long, with the longest names, with nothing recorded and cancelled, the quotation, proforma and challan beside the drawing, and four of them also in black and white. Seat 3's scores are fair and stand, with the changes below.

**Found and mended**
1. A proforma with nothing due yet said "Nothing to pay now" at the top and "This proforma asks for payment" at the foot. It now says "This is not a tax invoice; the tax invoice follows from our accounts." when nothing is due or everything is settled.
2. A proforma whose total is zero and that has no payment plan asked for "₹0" and a reference to write with the payment. `proformaAsk()` now answers that nothing is to be paid, as it did already with a plan.
3. The hub's code stood as a bare "JPR" under the hub's address on a challan, which a customer cannot read. It now follows the hub's name, "Jaipur godown (JPR)", as on the count sheet and the labels' screens.
4. A date in the kit's maintenance sentence broke over two lines ("28-11-" and "2026"). `datesUnbroken()` in `paper.ts` keeps it whole.
5. A PIN code on a challan could stand alone on a line; it is tied to the word before it, as in the head.
6. A count with no lines said "0 of 0"; it says "None".
7. A database suite, `apps/web/tests/purchase-order-render.test.ts`, still looked for the old cancelled mark by its style name (`class="cancelled"`), which no paper has now, so it failed on this branch. It asks for the paper's sentence instead, "Please do not send goods against this order.", absent from version 1 and present on version 2, so it holds as much as before. A search of the suites, the unit tests and the journeys for the other 13 style names that are gone found no further one.

8. On a quotation with several terms beside the code to scan, the label "Terms" broke into "Term" and "s". No paper of the fixtures has that; this seat found it on the journey's own picture. The label no longer shrinks, and `print.spec.ts` counts its lines. A scan in the browser of the 54 papers and the seed's print pages at two widths (134 views) for a word broken in its middle found this one before the mend and none after.

Each has a test. Seen to fail without its guard: 1, 2, 4 and 8 (7 was the failure itself), the cancelled proforma's box in the template, and the cancelled state in `proformaPrintOf()` (which the figures' test catches too, by the bank account).

**The figures.** `figures-before.json` was made again by this seat from the old templates (the tree at `6595a94ca`, where no template differs from the base): it is equal to the one kept, for all 54 papers. Old and new totals, lines and words are equal on every quotation, proforma, purchase order and challan, for example quotation of seven lines ₹3,35,331.00 and ₹3,35,331.00, forty lines ₹26,92,306.00 and ₹26,92,306.00, the largest ₹88,96,99,999.00 and ₹88,96,99,999.00. The count sheet's net value was not set as a total before; it is the same sum.

**A cancelled proforma** shows nowhere to pay: the text of its PDF holds no bank, account number, IFSC or UPI, and the page no picture and no code.

**The definers** were compared with the latest version of each on `main` (`e3b147768`: 0266 and 0428): the only differences are the four fields. Their timings are seat 3's.

**Corrected in the text above:** 54 papers, not 55 (the testing document too); a challan's values in the fixture are fixed strings and do not add up to its total, so its picture shows lines of ₹1,30,200.00 under a total of ₹3,05,172.68; the duplicated checklist, "How this slice runs" and "Report" sections stand once.

**Checks of this seat, on the branch as it is left**
| Check | Result |
|---|---|
| `pnpm typecheck` | 12 of 12 tasks; `web` again after the last change: passed |
| `pnpm lint`, whole repository, and `eslint` of each folder touched | passed; `apps/web/e2e` and `src/print` again after the last change |
| `format:check`, `copy-lint` | passed |
| Unit tests, whole packages | web 2,734 passed and 1 skipped (290 files), domain 4,329 (170), contracts 382 (33), db 240 (18); after mend 8 the papers' 256 again (15 files) |
| `pnpm test:security`, in full, once | db 3,803 passed (117 files); domain 3,014 (191); web 821 passed, 3 skipped and **1 failed** (74 files): the test of mend 7. After the mend that file and the four others that print papers: 37 passed, 1 skipped (5 files). After mend 8 the quotation's and the purchase order's: 28 (2 files). The suite was not run in full a second time: since that run only that test, one style rule and one journey changed |
| `pnpm build`, `js-budget` | passed; 137 pages within their budget; both again after mend 8 |
| `pnpm db:docs` | no difference |
| `check-doc-links.py` | 1 finding, `vs-kit.md` has no page that names it: it stands so in this branch's base, and reports on `main` name it too |
| Journeys: `print`, `print-pdf`, `help`, `stock-counts`, `labels` | see below |

**The journeys** ran on the database the suites had used, seeded before each run, in this VM's Chromium.
- With the pictures compared: 68 passed, 17 failed, each on a picture, 3 passed on the first try and failed only when a later picture made Playwright repeat their block, and 3 did not run behind those. The fonts of this VM differ (the labels, which part A does not touch, differ too), and the papers' pictures are to be made again, so this says nothing for or against a picture.
- With the pictures not compared (`--ignore-snapshots`), so that every step behind them runs: 91 passed, 54 skipped (light only, or another width), none failed.
- After mend 8, on the final build, the same specs took two seeded runs to pass between them. The first: 90 passed, 1 failed, the new assertion, which measured the wrong thing and was mended. The second: 88 passed, and the test of feedback failed in the three projects, because the day's 10 messages were used up by the runs before; it had passed in the first. A run in between without the seed failed on the counts and the feedback and is not counted.

**Not done or not known**
- The screen of point 9, as above.
- Nothing was printed on real paper, and no code was scanned with a phone.
- The count sheet's page numbers were not tried in Firefox or Safari.
- "Seven lines fit one page" holds for a quotation with one term and no code to scan, which is what the loader gives today. With four terms and a code (the spike's own quotation) seven lines take two pages, with or without a letterhead; the last line goes over with what closes the paper, as the rule asks.

**For the prep, beside seat 3's list**
- `main` was not taken in. A dry merge with `4ca005c5c` clashes in four generated files only: `data-dictionary.md`, `erd.md`, `_journal.json` and `0446_snapshot.json`. `main` holds a 0446 of its own and reaches 0454, so the migration moves after it, and the two rows of `docs/05-database.md` that name 0446 move with it.
- The mends change the quotation's pictures (8) and `print-challan-delivery` (3), all already on seat 3's list, and no other. No picture was committed.
- A run of the journeys needs its seed each time, and at most three runs a day on one database: each sends three messages of feedback, and a person may send 10 a day.

**Questions for the lead:** seat 3's four stand, and this seat adds one.
5. A proforma with nothing due still shows the bank account and the UPI ID, so that a customer may pay early. Is that wanted, or should the box show them only when something is asked for?

### Fixes, 24-12-2026, seat 15 (lane 853), in the cloud

The six findings of the review, as the lead answered them, then `main` (#478, and #483 once it had merged).

| # | What changed | Its test, seen to fail without the change |
|---|---|---|
| 1 | Every page of a cancelled proforma, challan and purchase order says "Cancelled on" and the day in India, over the foot in red. The day of a challan and an order is their `state_changed_at`, answered by both definers only while the state is `cancelled`; the reason is in neither answer of a challan, and on no paper. Version 1 of an order, as approved, stays unmarked | `paper`, `templates`, `challan-template` and `purchase-order-template` tests: 4 failed with the foot's words taken out, 1 with the order's alone. `print-pdf.spec.ts` reads every page of a proforma of 40 lines, an order of 60 and a challan of 40: failed |
| 2 | A dispatch cancelled after its challan was numbered asks for the challan again as version 2. `delivery_challans.cancelled_pdf_file_id` holds the marked file beside the first, `app.attach_challan_pdf()` takes the version, and lets version 2 in for a cancelled dispatch alone, once. The dispatch sheet opens the marked one, says that it is being prepared until then, and says that an earlier one was printed | The cancel asking for version 1 again: 1 failed. The definer without "only when cancelled", then without "once": 1 failed each. The worker without its two refusals: 1 failed each |
| 3 | A payment the customer's loan holds back is not asked for: the box says "Nothing to pay now" and what the payment waits for, with no amount and no code to pay. The payments' table still lists it, with "once the loan is paid out" | `proforma-ask.test.ts`: 1 failed. The definer never saying it: 1 failed |
| 4 | One line under the payments, "The rest of the total is not asked for.", when a payment was waived; not on a cancelled proforma | `documents.test.ts`: 1 failed |
| 5 | On a cancelled order the vendor and the place of supply keep a least width | `print.spec.ts`, with a long address between them, counting lines at 180 mm: failed |
| 6 | The fixture's challans have line values from the tax engine, and their total is their sum | `figures.test.ts`: 10 failed with the old total |

**The migrations** are `0461_vs_print_cancelled_challan` (made from the schema) and `0462_vs_print_papers`. For the hours when `main` ended at 0454 the numbers jumped while the journal's places did not, which the journal test and `renumber-migrations.mjs` both take; since #483 there is no gap. No later migration of `main` redefines one of the five functions. `pnpm db:generate` reports no changes.

**Taking `main` in** needed hands in three places: `en.json` (both sides' words of the count sheet), `docs/08-design-system.md` (this slice's row of print templates, `main`'s landing page) and `stock-count-template.ts`: the sentence `main` prints for a serial found in another bin, and the one beside the net value, now stand in this slice's sheet, and `main`'s tests of them pass.

**Decided here**
1. Two columns, so neither file replaces the other and an event delivered twice changes nothing.
2. A dispatch cancelled before its challan was printed prints the marked one only, so the screen never speaks of an earlier one that nobody has.
3. A challan cancelled before it had a number prints nothing.
4. The marked challan's file has the same name as the first, as the order's has.
5. The test's record of the figures before the slice (`figures-before.json`) was read again for the five challans, from the old template at `6595a94ca`, because their fixture's values changed. The other papers' records are untouched.
6. `render-job.ts`, the dispatch sheet's page and `dispatch-actions.tsx` are outside the files this slice owns; finding 2 needs them.

**Checks,** on `main` at `69f78ed67` (#483) taken into the branch; `main` was not taken in again
| Check | Result |
|---|---|
| `pnpm test:security`, whole, once and unbroken, on an empty database, on the code of `61018de53` (28 min 51 s) | db 3,912 passed (121 files); domain 3,451 passed (209); web 875 passed and 3 skipped (79): the three need the OCR model, which CI has (one in `phase4-identity`, two in `customer-documents`) |
| Unit tests of the papers and their worker (`src/print`, `src/workers/pdf`); domain `src/finance` | 289 passed (16 files); 54 passed (6 files) |
| `pnpm typecheck`; ESLint on the files changed, in four groups; `format:check`; `copy-lint` | passed |
| `pnpm build`; `js-budget` | passed; 138 pages within their budget |
| Journeys `print`, `print-pdf`, `help`, `dispatch`, three projects, pictures not compared (before #483; the runs of the pictures below repeat them after it) | 81 passed, 58 skipped (light only, or another width) |
| `check-doc-links.py` | 1 finding, a path in `fu-label-files.md`, which stands so on `main` |

**The pictures** were made with `e2e:snap` in the Linux image, one project at a time, each on its own fresh database, for the specs `design`, `discom-packs`, `dispatch`, `finance`, `help`, `print`, `print-pdf`, `project-handover`, `quotes` and `subsidy`. Each one changed was opened beside its old one.
| Project | Made | Compared, second seeded run |
|---|---|---|
| Light | 13 changed, 6 new; 113 passed | 108 passed, 2 failed; `help`, `print` and `print-pdf` once more: 58 passed, 1 skipped |
| Dark | 4 changed; 88 passed, 33 skipped | 83 passed, 33 skipped, 2 failed |
| Phone | 4 changed; 89 passed, 32 skipped | 84 passed, 32 skipped, 2 failed |

- **New, in light:** `print-purchase-order`, `print-challan-delivery`, `print-count-sheet-no-values`, and the cancelled order, challan and proforma. **Changed in all three projects:** `discom-packs-card`, `project-handover`, `quote-page`, `subsidy-tab`. The other nine changed ones are papers.
- **The two failures of each second run** come from the used database: `dispatch.spec.ts` needs an order with no dispatch yet, and `finance-payment-terms` shows one more published version. Both passed on the fresh database, with their pictures unchanged. No comparison on a second fresh database was made for them.
- `design-parts` was drawn anew in the three projects, and no pixel differs.
- `project-handover` on the phone shows the tab "Documents" darker, because the journey's pointer rests on it: the same in two runs, and inside the allowance. The spec is another slice's and was left.
- The narrow item column of `print-quote-real` comes from the pictures' own stylesheet, which fixes the widths of a masked table; the paper itself is not so.

**Not run or not known**
- The whole journey set, and the whole-repository lint in one go (it was run on the files changed).
- Nothing was printed on real paper, and no code was scanned with a phone.
- No `EXPLAIN`: there is no new list or search.
- `vs-projects` also holds migrations 0461 and 0462: whichever merges second moves its own.

### The last three, 24-12-2026, seat 11 (lane 941), in the cloud

Findings A, B and C of the check of the fixes are mended. The handover kit had B's fault too, and is mended with it.

| | What changed | Its test, seen to fail without the change |
|---|---|---|
| A | `cancelDispatch()` reads the challan again after its definer has answered, and asks for version 2 when there is one | `dispatch.test.ts`, the two transactions held side by side: only version 1 was asked for, 1 failed |
| B | `app.attach_proforma_pdf()` takes the version. Version 1 goes on a live proforma with no file, or is the file it has; version 2 goes on a cancelled one alone. It answers `attached`, `superseded` for a version 1 that comes after the cancel, or `refused`. A superseded print ends its job well, with a line in the log (`print.superseded`) and no audit row, so the queue does not bring it again | The new `proforma-render.test.ts`, four orders of events, run on the old code with the old definer: 4 failed |
| B, the kit | `app.attach_handover_kit()` compared when each file was recorded, which is when its print ended, so a kit asked for first and printed slowly replaced the newer one. It now compares the files' ids: each is the id of the event that asked, a UUIDv7, so their order is the order of asking | `handover-kit-render.test.ts`: 1 failed |
| C | "Our UPI ID" when nothing is due and no bank account is recorded. "Pay by UPI" stands when the total is asked for | `templates.test.ts`: 1 failed |

**The migration** is `0463_vs_print_late_papers`, a new one, custom. Both definers start from `main`'s latest text (0268 and 0378, by a search of all of `origin/main`'s migrations at `7ccf03c51`, last 0471); guard, company filter, empty `search_path`, revokes and grants stand. The old proforma signature of three arguments is dropped. The definer list (`phase5.ts`) and the isolation suite's arguments follow, and so do rows 463 and 524 of `docs/05-database.md`, which name 0463: the prep moves them with the number.

**Whether a late older print can replace a newer one,** every definer that attaches a file, and the papers that have none
| Paper | Can it? | Why |
|---|---|---|
| Delivery challan | No | Two columns, one for each version, each set once (`app.attach_challan_pdf()`); the orders below |
| Proforma | It could, mended | Finding B |
| Handover kit | It could, mended | The row above; the test shows it |
| Purchase order | No | Nothing is attached: a file's id is worked out from the order and the version (`purchaseOrderPdfFileId()`), and the screen picks the version by the order's state |
| Quotation | No | One print is asked for, when the quote is made; the definer takes a file only while there is none or it is the same (0110). A changed quote is a new quote |
| Pack for the electricity company | No | Each request makes a new pack, the file has the pack's id, and a pack takes one file (0354). The screen ranks the packs by when they were asked for |
| Labels | No | Each sheet has its own id and is opened by it; nothing is attached |
| Count sheet | No | It is a page the browser prints; no file is stored |
| Salary sheet | No | One file for each version of the sheet, set once; another is refused (0393) |
| Role guide | No | The file's id holds the guide's edition, and only the edition printed now retires others |
| Proof page of a company | No | Only proofs with a lower id are retired. See "Beside it" |
| Customer's data export | No | It takes only the file last asked for (`export_requested_file_id`, 0367) |
| Not papers: a call's recording and transcript, a WhatsApp file | No | Each is set once (0169, 0440, 0185) |

**The orders of events again,** with the real commands, worker and Chromium, from scripts outside the repository; each paper opened was read page by page
| Order of events | Challan: stored, opens | Proforma: stored, opens |
|---|---|---|
| Cancelled before the worker prints; the events in order, out of order, and each twice | marked only, marked | marked only, marked |
| Cancelled during the first print, the marked one done first (**B**) | both, marked | both, marked; the check had found the first there, with "Pay now" and a code |
| The same, each event delivered again | not tried | both, marked, no failure |
| Cancelled during the first print, the marked one after it | both, marked | first only, nothing until the marked one is there; then both, marked |
| Cancelled after the print, before the marked one; for the proforma the first event again too | first only, nothing | first only, nothing |
| Then the prints twice at once, and each once more | both, marked | both, marked, no failure |
| Two people cancel | one print asked for, marked | one print asked for, marked |
| Cancel first, ready waiting behind it | none asked for, nothing | |
| Ready first, cancel waiting behind it (**A**), the prints in order and out of order | versions 1 and 2 asked for, marked | |

The kit was tried the same way: asked for again during the first print, it names the later one, and the customer is told of that one alone. The check's row with a cancel between the worker's two reads, set by SQL, was not repeated; nothing it touches changed.

**Decided here**
1. A version 1 is not attached to a cancelled proforma even when it has no file. The lead's words let it in while there is none, but for the moments until the marked one the Payments tab would have offered a paper that says "Pay now", and for good if the marked print failed.
2. A proforma cancelled before its first print prints the marked one only, as the challan does.
3. The definer answers a word and not yes or no, so that the worker can tell a late print from a real mismatch. A mismatch still fails and is tried again.
4. The audit trail of a cancel that waited behind a "ready" now says the dispatch was `ready` before. It said `draft`, from the same early read.

**A red unit test of this branch, found on the way and mended.** The domain's `event-emitters.test.ts` failed in 2 of its 4 tests since `ac4691002`, the start of the review's fixes: `requestChallanPrint()` asked for the print from above the commands, and the event catalogue did not name `inventory.dispatch.cancel` under `print.document.requested`. CI would have stopped the merge. The test takes an `emit` inside a command or in a function outside `commands/`, so the function had to move, or be written out twice; it moved, doing the same, to `packages/domain/src/stock/challan-print.ts`; the catalogue names the cancel, and `docs/data/events.md` is made again.

**Beside it, not mended:** a proof page printed late retires nothing newer, but it stays `ready` itself until the next proof, so a bank account changed in those seconds stays readable in that one file by its id, to whoever may edit companies. It is as old as the proof page, and was read in the code, not tried.

**Pictures:** none changes. The one proforma picture that could, `print-proforma`, has a bank account.

**Checks,** all through the lock. The code of A, B and C is that of `e31c6ca3f`. The whole suite ran on the commit before the move above; since then `requestChallanPrint()` moved, and the catalogue gained one name. The whole suite was not run again for that; what was is in the rows that name `b06f36db2` and `95f65d8c5`, which hold the same code, the final one.
| Check | Result |
|---|---|
| `pnpm test:security`, whole, once and unbroken, on the empty database 54336, at `7fb7e3654` (41 min 27 s, nothing from the cache) | db 3,912 passed (121 files); domain 3,452 passed (209); web 880 passed and 3 skipped (80), the three that need the OCR model |
| On 54331 before it, at `2ffc42d56`: the db files `finance`, `handover-cmc`, `phase5-isolation`, `phase4-sweep`, `grants`, `right-deciders`; the domain files `finance`, `project-handover`, `dispatch` | 671 passed; 77 passed |
| Unit tests, whole: contracts, db, domain, web, at `6491c183c` | 382, 242, 4,454 and 3,261 passed (1 skipped in web); domain 2 failed, the test above, mended since |
| Typecheck of contracts, db, domain and web, at `e31c6ca3f` | passed |
| ESLint on every file changed; `format:check`; `copy-lint`; `db:generate`; `db:docs`, at `2ffc42d56` | passed; no schema changes; the two documents made again |
| **On the final code,** `b06f36db2`: typecheck of domain; ESLint on `domain/src/stock`, `domain/src/commands/inventory` and `contracts/src/events`; `format:check`; `db:docs`; `dispatch.test.ts` | passed, 36 in the last |
| **On the final code,** `95f65d8c5`: the domain's unit tests, whole, `event-emitters` with them | 4,456 passed (174 files) |
| **On the final code,** `95f65d8c5`, on 54331, new and empty since the VM started again: the domain files `dispatch` (with the side-by-side test of A), `dispatch-holds`, `dispatch-return-lists`, `dcr-loan-gates`, `phase4-sweep` | 107 passed, 1 failed in its own set-up, below |
| **On the final code,** `95f65d8c5`: the web render files of the challan, the purchase order, the proforma and the kit; the db's `src/docs` | 19 passed; 23 passed |
| `check-doc-links.py` | 1 finding, the path in `fu-label-files.md` that stands so on `main` |

**The one failure** is in `dcr-loan-gates.test.ts`, "with a way to the order only for a reader of it", a file this branch does not touch. It makes its quote with `(select id from price_lists limit 1)`, and this new database held no price list (counted: 0), since the file that makes one had not run. All 26 tests of the file passed in the whole suite. It was not run again with a list there, so the cause is read, not shown by a pass.

**Not run on the final code,** because the `vs-leads` lane held the lock with its own whole suite: the typecheck of contracts and `web`, ESLint on all the changed files at once, the unit tests of contracts and `web`, `copy-lint`, `db:generate` and the whole security suite. Each passed on the code before the move. GitHub's run covers them on the pull request.

**Not run at all:** the build and `js-budget`, since no code outside the worker's documents and the templates changed in the app; the journeys and the pictures, since no screen changed; the whole-repository lint. The prep runs them after taking `main` in. No `EXPLAIN`: there is no new list or search. Nothing was printed on real paper.

### 24-12-2026, the lead's answers to the five questions

1. The first stands: a paper that was sent is never printed again with other figures. 2. Read: it stays as it is. 3 and 4. Yes, the day: "Cancelled on 24-12-2026", on the challan and on the purchase order, from what the record already holds; it goes with the fixes of the review. No reason on either, since the driver and the vendor read them. 5. Wanted: the bank account and the UPI ID stand on every proforma, under words that ask for nothing when nothing is due.

## Review

### Part A, the papers (24-12-2026)

**Verdict: no critical and no high finding, so nothing here blocks the merge.** Two medium findings should go with the ruled "Cancelled on" fix, because they touch the same box. The figures, the tax, the codes and who may open what are sound.

| # | Severity | Where | What is wrong, and when | Fix | Certainty |
|---|---|---|---|---|---|
| 1 | medium | `apps/web/src/print/paper.ts:102` (`footWords`) and `:403` (`cancelledBox`), as the order's, challan's and proforma's templates use them | A cancelled paper of more than one page says so on its first page only. A 60-line order cancelled in the app printed 4 pages: page 4, with the total and the place to sign, has no word of it. The same on a 40-line proforma (page 3) and a 7-line challan (page 2). Before this slice the order's "Cancelled" was fixed, so it stood on every page. A vendor who holds the last sheet has an order that looks valid. | "Cancelled" in the foot of every page, which names the paper so that a loose sheet is known; a test that reads each page of a long cancelled paper | confirmed |
| 2 | medium | `packages/db/migrations/0310_d2_dispatch_watch.sql:254` (`app.attach_challan_pdf()`, older than the slice), `packages/domain/src/commands/inventory/dispatch.ts:462` | A dispatch cancelled after its challan was printed, which is the usual order of things, keeps the unmarked challan: "Open challan" on the cancelled dispatch gave the old paper with no word of it. The box, and the ruled day in it, print only when the cancel comes before the worker has printed. | The lead decides: print a second, marked version on cancel, as the order and the proforma have, or stop offering the paper on a cancelled dispatch. Otherwise the ruled day is almost never seen on a challan | confirmed |
| 3 | low | `packages/domain/src/finance/proforma-ask.ts`, `apps/web/src/print/proforma-template.ts:120` | A payment that waits for the customer's loan prints "Nothing to pay now", "Next, payment 1 of 2: ₹175", "On confirmation", though the order is confirmed: the paper contradicts itself and does not name the loan. | Read `loan_gate` in `app.proforma_for_print()` and say that the payment waits for the loan | confirmed (the gate set by SQL) |
| 4 | low | `apps/web/src/print/proforma-template.ts`, `paymentsTable` | When a payment was waived, the payments listed come to ₹26,307 under a total of ₹52,615, with no word about the rest. | One line that says the rest is not asked for, or the lead's word that it stays | confirmed (the waiver set by SQL) |
| 5 | low | `apps/web/src/print/purchase-order-template.ts:151` | On a cancelled order the row of three answers squeezes its sides: "Place of / supply", "Rajasthan / (08)", and "GSTIN:" parted from its number, while the middle has room to spare. | Give the outer two a least width | confirmed |
| 6 | low | `apps/web/src/print/fixtures/papers.ts:355`, `:401` | The delivery challan of the tests has four lines of ₹1,30,200.00 under a total of ₹3,05,172.68, so no test or picture of it can show that lines and total agree. | Give the lines values that add up, and assert it | confirmed |

**For the fixer of "Cancelled on <day>"**
- The record holds the day. Neither `purchase_orders` nor `dispatches` has a `cancelled_at`; both have `state_changed_at`, set by the cancel, and no state follows it. Answer it only when the state is `cancelled`, as a day in IST: a cancel at 01:00 IST is the day before in UTC.
- `app.purchase_order_for_print()` (last written in 0427) already answers `cancelReason`. It is not printed, and must stay so; `app.challan_for_print()` (last written in 0426) must not gain it. Start both from `main`'s version in a new migration, and add the field to their strict schemas.
- Version 1 of an order, as approved, stays unmarked.

**For the prep**
- `app.proforma_for_print()` and `app.handover_kit_for_print()` differ from `main`'s last versions (0266, 0428) by the four new fields alone: guard, company filter, empty `search_path`, revokes and grants stand. `main` has not changed them since the base. Compare again after the merge.
- The migration moves after 0454 with a later journal time, and so do the two rows of `docs/05-database.md` that name 0446. The snapshot, the journal, `data-dictionary.md` and `erd.md` are the only conflicts; make them again, never by hand.
- `documents.ts`, `en.json`, `domain/src/index.ts`, `handover-cmc.test.ts` and five documents merge by themselves; read them once. `main`'s `package_label_sheet` in `documents.ts` must survive.
- #474 and #475: the slice changes no file permission and gives no price back. The Inventory Manager is refused the quotation and the proforma. That role still opens the purchase order (`procurement.rate.read`, the same on `main`) and the challan with its values, which `main`'s SECURITY allows.

**What was printed and looked at.** The built app on this VM, each paper through its own button as the role that has it, every kind rasterised and opened: quotations of 1, 7 and 40 lines, two with a works contract, two to another state, one of a company with nothing recorded; proformas due, part paid, nothing due, held by a loan, one payment waived, all paid, no plan, cancelled, and on a letterhead with a logo; purchase orders of 1 and 60 lines and cancelled; challans for delivery, collection, a 61-line transfer with 60 serials, 40 lines, and cancelled; packs for feasibility and net meter, empty and full; kits small and with 62 serials and 60 other items; proof pages full and empty; a count sheet of 120 lines, with and without values. A quotation holds at most 40 lines (`QUOTE_MAX_LINES`), so sixty was tried where it is possible.

**Sound**
- **Figures:** the subtotal, tax, rounding and total of six quotations, their proformas and three orders, worked out again from quantity and rate in the database, agree to the paisa: CGST and SGST inside the state, IGST outside, the 70:30 split at 5 % and 18 %. Totals in words agree on the papers read. A challan's total is before rounding (₹41,054.26 beside an order of ₹41,054), as before the slice.
- **Codes:** read back with `jsqr` from grey pages at 100, 150, 200 and 300 dpi: the UPI ID, the name, the sum due (what was received taken off) and the proforma's number; the proof page's code asks for no sum. No code on a paper that asks for nothing or is cancelled.
- **Who may open what:** 15 signed-in people and one signed out, each against ten papers and a guessed id, by replaying the app's own call. Another company's paper, a guessed id and signed out were refused every time, and a tele-caller was refused a colleague's quotation. The count sheet opens for the Executive and the Inventory Manager only, and shows values to the Executive alone.
- **What a paper carries:** titles and file names hold the paper's kind and number. The reasons I wrote for cancelling and waiving are in none of the PDFs, and no cost is on the transfer.
- **Black and white:** nothing is told by colour alone; the payment due is bold, and "Cancelled" is a word in a box.
- **Beside the drawing:** quotation, proforma and challan follow it; the differences are those the brief lists.
- **The tests fail without the change:** five breaks (a payment with no due day counted, money received forgotten, a waived payment listed, the order's and the challan's cancelled box taken out) failed 1, 3, 1, 1 and 1 tests. Each was undone.

**Run:** web print, files and PDF worker units 266 passed; domain finance and tax units 115; `finance` and `handover-cmc` security files 35; domain `finance` commands 27; the four render suites 32; the sign-in setup 19; the `print`, `print-pdf` and `help` journeys 65 passed and 50 skipped, pictures not compared. The two security files first failed on my own test records (a number series I had used); they passed once those were cleared.

**Not run or not shown**
- The full security suite, the whole-repository lint and typecheck, `js-budget`, and the `labels` and `stock-counts` journeys.
- The pictures against their baselines: the fonts here differ.
- A kit's challan was seen from the tests' records only, not printed through the app. The role guides were checked by the journey, not opened one by one.
- Payment states, the delivered material of the full pack and kit, and the net meter stage were set by SQL, since nothing in the app records a receipt by hand.
- `zxing` would not load here, so one decoder read the codes. No paper was printed on a printer, and no phone scanned a code.
- Not in this review: the screen of point 9 (it waits for `vs-shell`), and the labels and the emails, which are part B on another branch.

### The check of the fixes (24-12-2026, seat 5, lane 937)

**Verdict: it may merge: the six findings are mended, and of the three new ones none is critical or high; the first is one small change in the command this slice wrote, and the second is as old as the proforma's PDF on `main`.**

Checked at `0bc92f735`, on the lane's own database, with the real commands, worker and Chromium, from scripts outside the repository.

**The six findings**
| # | Now | Proof |
|---|---|---|
| 1 | Mended | A challan of 3 pages with 40 serials and an order of 4 pages, cancelled in the app: every page opened as a picture and read as text says "Cancelled on" and the day, in red over the foot, the first page in its box too (`paper.ts:152`). A challan cancelled at 01:10 on 22-12 in India, still the 21st in UTC, says 22-12-2026. With the foot's words taken out 4 tests failed |
| 2 | Mended, but for new finding A | The orders of events below. Both files are kept, and the sheet opens the marked one (`dispatch/[id]/page.tsx:124`) |
| 3 | Mended | Five held states: no amount to pay, no code, and what the payment waits for (`proforma-ask.ts:66`). A payment due without the loan is asked for alone |
| 4 | Mended | "The rest of the total is not asked for." stands with one payment waived, and not on a cancelled proforma; the test fails without that rule |
| 5 | Mended | The order's own print and its picture: "Rajasthan (08)" and the GSTIN whole (`purchase-order-template.ts:36`) |
| 6 | Mended | The four lines come to ₹3,07,442.00, the total printed, which the fixture now adds up itself |

**The lead's answers:** 1, held: no paper is printed again but on a cancel. 2, nothing to do. 3 and 4, done, with no reason on either. 5, done but for new finding C.

**New findings**
| | Severity | Where | What is wrong, and when | Mend | Certainty |
|---|---|---|---|---|---|
| A | low | `packages/domain/src/commands/inventory/dispatch.ts:508` (`cancelDispatch`) | It decides on `d.challanId`, read before `app.dispatch_cancel()` takes the lock, and that definer cancels a draft and a ready dispatch alike. One person marks ready while another cancels: both succeed, the dispatch is cancelled with a numbered challan, and only version 1 was asked for, which the worker rightly leaves. No marked challan is ever printed, and the sheet says for good "is being printed again, marked cancelled. Refresh the page in a moment". No unmarked paper is offered. The window is milliseconds | Read the challan after the definer has answered, as `changed()` does, and ask for version 2 when there is one; a test with the two transactions held side by side | confirmed, twice in two |
| B | medium, on `main` too | `app.attach_proforma_pdf()`, last written in `0268_fn1_fix_round_rls.sql:290`, not changed here | On a cancelled proforma it takes any file recorded after the cancel, and is not told the version. The first print is still running when the proforma is cancelled, and the marked one is done first: the first then replaces it. The cancelled proforma opens a paper with no word of it, "Pay now" and a working UPI code. It stays so, since nothing asks for the marked one again. It needs an issue and a cancel within the seconds of one print. Beside it, the first event delivered again after the cancel ends in `proforma_pdf_mismatch`, so the queue tries it again for nothing | Give the definer the version, as the challan's has: version 1 only while no file is attached or it is the same file, version 2 only when cancelled. A follow-up, or with A | confirmed |
| C | low | `apps/web/src/print/proforma-template.ts:174` | A company with a UPI ID and no bank account: beside "Nothing to pay now" stands the heading "Pay by UPI", which asks. The lead's fifth answer wants words that ask for nothing | Another heading when nothing is due, in the lead's words | confirmed |

**A paper cancelled, in every order tried** (what "Open challan" opens on the cancelled dispatch)
| Order of events | Versions stored | It opens |
|---|---|---|
| Cancelled before the worker prints; the events in order, out of order, and each twice | marked only | marked |
| Cancelled between the worker's read and its attach, the marked one printed after it or before it | both | marked |
| Cancelled between the worker's two reads (the state set by SQL) | version 1, itself marked; the second is still to come | nothing yet |
| Cancelled after the print; each job run twice at the same time, then once more | both, one file each | nothing until the marked one is stored, then marked |
| Two people cancel | both; the second person is told `dispatch_transition_not_allowed`, one print asked for | marked |
| Cancel first, ready behind it | none; ready is refused, no number drawn | no button |
| Ready first, cancel waiting behind it | none | nothing, for good (A) |

No unmarked challan is offered for a cancelled dispatch in any of them. The purchase order, cancelled while its first print ran: both versions stored, and Download offers version 2 from the cancel on; version 1 stays unmarked, as ruled. The proforma: marked in every order but B's.

**Who may open which challan,** both versions alike, through the app's own `openFile`, 14 roles and signed out: the Executive, GM, Inventory Manager, Store Manager, Project Manager and Accounts of the company. Refused: the Sales Team Lead, both tele-callers, the Field Engineer, HR and three agents; every role of another company (the Executive holds all four); a guessed id; signed out. Someone who may open the marked one may still open the first by its id, which no screen gives. The order's PDF: the Executive, Inventory Manager and Accounts of the company alone, of nine roles.

**The proforma's sums.** Twenty states, each sum worked out from the rows as the tables' owner: due, part paid (₹17,283.25 after ₹10,000.35), two due, paid early, held by a loan (applied, sanctioned, turned down, let through), a gate with no loan, waived, waived and held, all waived, all paid, none due, no plan, cancelled, cancelled with one waived. All agree to the paisa. `jsqr` read a code on the eight that ask for a payment due, each with that same sum, and none on the other twelve.

**What a driver and a vendor read.** The reason of the cancel, the item's cost, the reason of a waiver and the lender's name are in none of the texts. The order's note is printed, and its field is "Note to the vendor".

**The definers.** Compared with `origin/main` today, last migration 0471, by a search of all its migrations. Last written there: `proforma_for_print` 0266, `handover_kit_for_print` 0428, `challan_for_print` 0426, `purchase_order_for_print` 0427, `attach_challan_pdf` 0310. **`main` has redefined none of the five since this branch's base (#483), so the merge drops nothing of its.** The four readers differ by their new fields alone; guard, company filter, empty `search_path`, revokes and grants stand, and the live grants agree. `attach_challan_pdf` gained the version, and the old one of three arguments is dropped. The new column has its foreign key with the company and its index.

**For the prep:** `main` now has its own 0461 to 0471, so both migrations move behind its last one. A trial merge conflicts in the two snapshots, the journal, `data-dictionary.md` and `erd.md` alone; make them again.

**Run:** `src/print` and `src/workers/pdf` passed; domain `src/finance` 54; `challan-render` and `purchase-order-render` 12. Two breaks were tried and undone (1 and 4 in the table).

**Not checked:** the dispatch sheet in a browser (its rule was read, and its query run); a bank account on a proforma of this run, only the UPI ID; the event through the real queue (the worker was called with the events' own ids and contents); the other suites, lint, typecheck, build and journeys; the pictures against their baselines; real paper and a phone.
