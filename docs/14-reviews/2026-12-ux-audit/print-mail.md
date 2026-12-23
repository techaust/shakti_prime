# Visual audit: printed documents and email (`print-mail`)

Brief: [ux-audit](../../runs/phase7/ux-audit.md). Seen in a cloud session on 23-12-2026, on the slot's own seeded database. Every template of `apps/web/src/print`, the salary workbook and the nine emails were rendered and looked at page by page. Paths below start at `apps/web/src` unless they name another folder.

## 1. Summary: the worst five, in order
1. **Papers that are signed have nowhere to sign.** The delivery challan asks for "Received in good condition" with no line for a signature, name or date, so it is weak proof of delivery (F1).
2. **No paper says how to reach the company.** No phone, email or website is printed on a quote, a proforma, a challan, a purchase order or a warranty card, and the company record has no field for them (F2).
3. **Labels fail on real names.** A long item code or serial pushes the company name off the 50 × 25 mm label, a long bin code loses its end, and package labels cannot be printed at all (F3, F4, F5).
4. **Papers can tell the reader something wrong.** A collection challan prints "Collected at" over the customer's name; the wrong-password email sends people to the home screen for a form that is not there; an incomplete kit or pack goes out with "Not recorded yet" (F6, F7, F8).
5. **The papers have drifted apart.** Seven documents carry copies of one style: page numbers, headings, totals, signing blocks and column names differ, and a normal seven-line quote spills three lines onto a second page (F9, F10, F11).

## 2. The documents, emails and screens
"Light only" is the design rule for print ([design system](../../08-design-system.md), section on theming), so dark and phone pictures of a paper are not missing. Weight applies only to the screens a paper is reached from: a PDF or an email loads no page script.

| Document or screen | 1 Tokens and parts | 2 Kind and layout | 3 Actions | 4 How it is reached | 5 Words and states | 6 Accessibility | 7 Weight limit | 8 Pictures in the repository | 9 Score, and the change that raises it most |
|---|---|---|---|---|---|---|---|---|---|
| Quotation | Tokens; the source of the copied style | A4 letter; 2 pages for 7 lines | none on paper | Quote page | Plain; preparing and late seen in code only | PDF not tagged | `/quotes/[entityId]/[quoteId]` 221 kB | light HTML, light PDF (2 pages) | 6: fit an ordinary quote on one page, with a person to call |
| Proforma | Shares the quote's style | A4 letter, 2 pages | none | Order page, Payments | Plain; cancelled seen | not tagged | order page 231 kB | light HTML | 5: put what to pay now, how and by when together at the top |
| Purchase order | Own copy; one hard-coded weight | A4 letter | none | Purchase order page | Plain; cancelled seen | not tagged | 242 kB | **none** | 5: print the delivery address, a contact and the order's note |
| Delivery challan | Own copy | A4 letter | none | Dispatch page | One wrong label (F6) | not tagged | 230 kB | **none** | 4: a proper receiving block: name, signature, date |
| Stock count sheet (paper) | Own style | A4 list, 3 pages for 44 lines | none | Count review | Plain; no word for an empty count | not tagged (browser print) | n/a | **none** | 4: show the differences first |
| `/inventory/counts/[id]/sheet` (screen) | Kit button; a fixed-size frame | One of a kind: a paper inside a page | 1 primary | Link in the count review, opens a new tab | Empty seen (blank table); error in code only | Frame scrolls both ways at 400 px | 199 kB | **none** (light, dark and phone taken here) | 4: fit the paper to the screen |
| Handover kit | Own copy | A4 booklet, 7 pages | none | Project page, Handover | "Not recorded yet" reaches the customer | not tagged | 243 kB | light HTML | 5: one warranty table with whom to call |
| DISCOM pack | Own copy | A4 booklet, 5 pages | none | Project page, stage card | Office to-do list inside the pack | not tagged; diagram text about 7 pt | 243 kB | light HTML | 5: keep the office's list out of what is sent |
| Serial label 50 × 25 | Own style in points | Label | none | Serial page | Plain | not tagged, no title | 247 kB | light | 4: fit long codes |
| Bin label 50 × 25 | as above | Label | none | Hubs and bins | Plain | as above | 246 kB | light | 5: never cut the bin code |
| Package label 100 × 50 | as above | Label | none | **Cannot be reached** | Plain | as above | n/a | light | 2: make it printable from a dispatch |
| Letterhead proof page | Shares the company block | A4 letter | none | Settings, Companies, each row | Plain; missing details named | not tagged | 235 kB | light | 7: show the UPI ID |
| Role guides (seven) | Own style | One A4 page | none | Help panel | Plain | not tagged | in the shared shell | light, tele-caller only | 6: use the empty half page for larger text |
| Salary sheet workbook | Bare spreadsheet | Excel, two sheets | none | `/hr/salary-sheets/[month]` | Plain; headings cut | Header row not frozen | 237 kB | screens only, not the file | 4: landscape, wrapped and frozen headings |
| Invitation and reset emails (2) | Plain text | Letter | a long raw link | Team members; Forgot your password | Plain, thin | Link has no readable name | n/a | **none** | 4: a readable link, and who sent it and why |
| Security notices (6) | Plain text | Letter | none | Sent by an event | One wrong instruction (F7) | Good: real text | n/a | **none** | 6: correct the instruction, name the time |
| Purchase order email | Plain text | Letter with the PDF | reply | Purchase order page | Plain | Good | n/a | **none** (its dialog has) | 5: sign it with a person's name and phone |

Dialogs that lead to a paper (proof, bin labels, serial label again, purchase order email) follow the kit, have one clear primary button at the right and stack it on top at 400 px: 8. Their pictures exist in light, dark and phone, except that I opened the purchase order email dialog in light only.

## 3. Findings
Own pictures are in `pictures/`; "render" means a page I drew from the template and did not keep.

### High
- **F1. Nowhere to sign.** `print/challan-template.ts:232-235` ends in "Received in good condition" and "For {company}" on one line, with no rule, name, date or room; the quote (`print/quote-template.ts:247-248`), proforma (`print/proforma-template.ts:217-218`) and purchase order (`print/purchase-order-template.ts:220-221`, [picture](pictures/print-mail-purchase-order.png)) end in "For {company}" only. A driver has no agreed place for the receiver to sign, and a vendor or bank cannot see who signed for the company.
- **F2. No way to reach the company.** `CompanyPrint` (`print/company.ts:21-31`) and `packages/db/src/schema/entities.ts` hold no phone, email or website, so no paper prints one. A farmer holding a quote or a warranty card does not know whom to call.
- **F3. The serial label overflows.** `print/label-template.ts:60` hides what does not fit: with the item code "SMP-SUB-075-3PH-100M" and a 23-character serial (my own test values; a serial may hold 100 characters, `packages/contracts/src/inventory/stock.ts:34`), the company name is cut in half at the top and the serial's second line sits on the bottom edge. The item name is already cut to "Pump controller with remote…" in the repository's own `print-label-serial`. Store staff cannot read the label and must scan it.
- **F4. A long bin code is cut.** The name is held to two lines (`print/label-template.ts:65`), while a bin code may hold 41 characters (`packages/contracts/src/inventory/stock.ts:26`); "RACK-12-SHELF-04-B" lost its end. The end is what tells one shelf from the next, so stock goes in the wrong bin.
- **F5. Package labels cannot be printed.** The template exists, but no worker prints it (`print/documents.ts:766-769`, `workers/pdf/job.ts:92-96`) and no screen offers it, while the store guide says "Print QR labels for serials, bins and packages" (`apps/web/help/guides/store.md:14`) and the PRD asks for them (INV-07). The store looks for a button that is not there.
- **F6. A collection challan names the wrong place.** For a collection, `print/challan-template.ts:137` prints "Collected at" and then the customer's name, never the hub. The guard at the gate reads that the goods were collected at the customer's.
- **F7. The wrong-password email sends people to the wrong screen.** `mail.signInAttempts.body` (`apps/web/messages/en.json:1511`) says "change your password from the home screen"; the form is in the profile menu, on `/settings/profile#change-password` (`components/shell/profile-menu.tsx:122`). A worried person looks on Home, finds nothing and gives up.

### Medium: what reaches the reader
- **F8. Unfinished papers go out.** The handover kit gives the customer whole pages with a certificate's name and "Not recorded yet" while its cover promises the certificate (`print/handover-kit-template.ts:96,136,201-204`); the DISCOM pack carries the office's own to-do list to the electricity company (`print/discom-pack-template.ts:470`), and prints the heading for missing facts even above "Every fact in this pack is recorded." Nobody is stopped or warned before it is sent.
- **F9. Page numbers differ or are absent.** The quote and proforma say "Page 1 of 2", the pack "1/5" (`print/discom-pack-template.ts:632`), and the challan, purchase order, kit and count sheet nothing. A lost page of a challan is not noticed.
- **F10. A normal quote takes two pages.** Seven lines with a letterhead, logo and bank account push only the terms and "For {company}" to page 2 (`print-pdf.spec.ts/print-quote-pdf-page-1` and `-2`). The customer gets a near-empty second sheet and may lose the terms.
- **F11. One style copied, then changed.** The quote's style (`print/quote-template.ts:74-107`) is shared by the proforma only; the challan, purchase order, kit and pack each hold a copy. The results differ: "Quantity" or "Qty", "Rate (₹)" or "Rate", GST before or after the rate, violet or black headings, three signing styles, a small "Cancelled" badge on a proforma and a page-wide mark on a purchase order. The papers do not look like one company's.
- **F12. The proforma hides what to do.** The bank account and UPI ID are on page 1 and the payment dates and the reference to quote on page 2; the amount due now is not marked; the UPI ID is plain text with no code to scan; a cancelled proforma still shows where to pay. The customer has to work out how much to send.
- **F13. The purchase order leaves the vendor guessing.** It gives a hub's name and no address or contact (`print/purchase-order-template.ts:134`, [picture](pictures/print-mail-purchase-order.png)), and never prints the note written on the order, though the order holds one (`packages/domain/src/queries/procurement/order-queries.ts:267`). The vendor must phone to ask where to deliver.
- **F14. The challan does not say where the goods left from.** A delivery names no hub, and a transfer names the two hubs without addresses. A driver new to the route has no destination address for a transfer.
- **F15. A challan with no value is called a stock transfer.** `print/challan-template.ts:223-224` prints "Stock moved between the company's own hubs. Not a sale." whenever the value is absent, a delivery included. I did not confirm that a delivery can reach this state.
- **F16. The count sheet buries the differences.** Every line prints, the zero ones too, with a difference only in bold; four of 44 lines differed over 3 pages, with no list or count of them. "Counted" and "Value" stand left over right-aligned figures, since `print/stock-count-template.ts:53` overrides the number style; the bin code breaks as "A-" and "02"; pages 2 and 3 name neither the hub nor the count. A reviewer signs without seeing what matters.
- **F17. The count sheet's screen does not fit.** The paper sits in a frame of 794 × 1123 px (`components/inventory/counts/count-sheet-frame.tsx:8,36-43`): at 400 px it is cut to its first columns and scrolls sideways ([picture](pictures/print-mail-count-sheet-phone.png)), and a longer sheet scrolls inside the page. The text touches the frame's edge, as the paper's margin is not drawn.
- **F18. An empty count prints a blank table.** With no stock in the chosen bin the sheet shows headings, no word, and "Net value of the differences: ₹0.00"; its status reads "Not started" above "Started 23-12-2026" (same picture). A person cannot tell an empty bin from a fault.
- **F19. The warranty cards waste three pages.** 25 panels make 25 near-identical wide cards, half empty (`print/handover-kit-template.ts:42,154`), with no company, contact or way to claim; quantities have no unit ("DC cable 30"). The customer cannot find the one that matters.
- **F20. The pack's diagram is cut and small.** The last box ends exactly on the drawing's edge (640 + 160 = 800, `print/sld.ts:31,34,38`), so its right border is lost ([picture](pictures/print-mail-diagram-cut.png)); its text prints at about 7 pt over an empty half page. An electricity officer has to strain to read the one technical drawing.
- **F21. The pack names the wrong place to correct the installer.** It says "Correct these records on the project" (`apps/web/messages/en.json:4558`) for the company's GSTIN and address too, which are in Settings, Companies. The project manager looks in the wrong place.
- **F22. The proof page does not prove the UPI ID.** `print/letterhead-proof-template.ts` prints no UPI ID, though the proforma does. A mistyped UPI ID is first seen by a customer who pays it.
- **F23. Papers print without the company's details and nobody is told.** The four companies are seeded with a name only; a quote or proforma then prints with no GSTIN, address or bank account, and no screen warns. Staff can send an unusable proforma.
- **F24. PDFs carry no structure.** `print/renderer.ts:102` does not ask for a tagged PDF (`pdfinfo` reports "Tagged: no" for the five I checked: quote, purchase order, label, guide, pack). A screen reader reads a quote as one run of words, with no headings or table.
- **F25. The salary workbook does not print or read well.** Every column is 16 wide (`packages/domain/src/hr/salary-sheet-file.ts:239-241`), so headings such as "Days worked on a day off" are cut; no row is frozen; converted to paper it takes 5 portrait pages, and names appear on the first only. The CA must rework it before use.
- **F26. The set-password link looks like a trap.** The invitation shows a three-line address with `api/auth/reset-password` and `callbackURL=%2Fset-password` in it ([picture](pictures/print-mail-set-password-email.png)), does not say who invited the person, for which company or what Shakti Prime is, and its subject "Your Shakti Prime sign-in" does not say it is an invitation. A new tele-caller may well delete it.
- **F27. The invitation has no way back.** It does not say what to do when the link has expired after a day, nor the address to sign in at later. A person who opens it on the second day is stuck.
- **F28. The purchase order email is unsigned.** It ends with the company's name, with no person, phone, delivery date or total (`apps/web/messages/en.json:1535`), and comes from a no-reply address while asking for a reply (the reply does go to the sender, `mail/ses-mailer.ts:25`). A vendor may not trust it, and is sent no email when the order is cancelled.
- **F29. One action, many names.** "Open PDF", "Download PDF", "Open the document", "Open challan", "Open the kit", "Open the pack", "Open the labels", "Print sheet": see the actions table. People who learn it on one screen have to look for it again on the next.
- **F30. Document buttons sit in different places.** Quote: a section under the facts; proforma: the end of a table row; purchase order and challan: the row of state buttons under the title; kit: beside a sentence, twice on one screen (`project-handover.spec.ts/project-handover`); proof page: one of five buttons in each Companies row, wrapped over three lines (`admin.spec.ts/companies`); count sheet: a link. Nobody can guess where the paper is.

### Low: finish
- **F31.** A quote with several GST rates prints CGST and SGST totals without the rate or a split, and "Amount (₹)" does not say it is before GST; a business buyer has to work it out.
- **F32.** Mixed terms: "Order number" is both the purchase order's own number and the sales order's on a challan; staff may quote the wrong one.
- **F33.** The totals table stretches to the height of the block beside it (`print/quote-template.ts:92`): rows are about 24 px without a bank account and 45 px on a proforma with one and a UPI ID; the paper looks uneven.
- **F34.** Labels such as "Amount in words" and "Terms" keep the browser's own space around them and others do not, so the gaps look accidental.
- **F35.** Letters are spaced unevenly in PDFs made locally and in CI ("It em", "Qt y"), as in the purchase order picture. Rendering with `--font-render-hinting=none` removed it; only a hosted runtime takes the serverless browser's own settings (`print/renderer.ts:53-56`), so the baselines may not show what customers will get.
- **F36.** The document's name is smaller (16 px) than the company's (20 px), and all four companies share Shakti Prime's violet; staff of four companies cannot tell papers apart at a glance.
- **F37.** Footers print at 8 pt, under the 12 px smallest size of the screens, and the purchase order's "Cancelled" uses a weight outside the token set (`print/purchase-order-template.ts:49`).
- **F38.** On a challan a line separates a kit from its first part, and "Value with GST" has no ₹; the kit is harder to read as one thing.
- **F39.** When an address has no district, the PIN prints on a line of its own; it looks like a mistake.
- **F40.** The guides fill half a page at 13 px; HR Admin has none (`packages/contracts/src/help.ts:61`), and three guides serve two roles each with lines that begin "As a …". A reader has to skip the other role's lines.
- **F41.** The wrong-password email gives no time, while four of the other five notices do; "password was changed" and "new password was chosen" read almost alike. A person cannot match it to what they did.
- **F42.** The emails say "tell your manager" with no name or number, and greet by full name where the design system uses first names for staff; they read as cold and leave the person to find the contact.
- **F43.** Serial numbers in the pack break at a hyphen across lines, and a table leaves one row alone on a page; a serial can be copied wrongly.

## 4. Every action of the area
Roles are from the seeded grants (`role_permissions` of the seeded database); an Executive may change them. "Readers of" means every role that can open the page.

| Action (exact words) | Where it sits today | Look | Roles that see it |
|---|---|---|---|
| Print a proof page, then Open the proof page | Settings, Companies: a button in each row, then a dialog | secondary, then primary | Executive |
| Open the document | Quote page, "Quote document" section | secondary | readers of the quote |
| Send the quote | Quote page, title row | primary | Executive, General Manager, Sales Team Lead, Store Manager, Lead Converter (Tele-Caller, Lead Calling) |
| Issue proforma; Cancel proforma | Order page, Payments: heading row; table row | secondary | Executive, Accounts |
| Open PDF (proforma) | Order page, Payments, table row | secondary, small | Executive, Accounts, General Manager, Sales Team Lead, Lead Converter |
| Download PDF (purchase order) | Purchase order page, row under the title | secondary | Executive, Inventory Manager, Accounts |
| Send by email, then Send email | Purchase order page, same row, then a dialog | primary | Executive, Inventory Manager; only when approved and the vendor has a contact with an email |
| Mark sent | Purchase order page, same row | primary, or secondary beside Send by email | Executive, Inventory Manager |
| Open challan | Dispatch page, row under the title; the challan is made at Mark ready | secondary | readers of the dispatch |
| Print labels | Hubs and bins, each hub, then a dialog, then Open the labels | secondary, then primary | Executive, Inventory Manager |
| Print the label; Print the label again | Serial page, title row, then a dialog; the second asks for a reason | secondary, then primary | Executive, Inventory Manager |
| Package labels | nowhere | none | nobody |
| Print sheet (link) | Count review, status row, opens a new tab | text link | Executive, Inventory Manager |
| Print sheet (button) | Count sheet page, above the paper | primary | Executive, Inventory Manager; values for the Executive only |
| Open the kit; Prepare the kit again | Project page, Handover tab; the first a second time under Messages | primary; secondary | opening: readers of the project who may also read the customer; preparing: Executive, General Manager, Project Manager |
| Open the pack; Prepare the pack | Project page, each stage's card | secondary | opening: readers of the project's packs; preparing: Executive, General Manager, Project Manager, and a Field Engineer on the project, while the stage is open |
| Get your guide, then Open guide | Help panel, below the help text | secondary, then primary | every role but HR Admin |
| Download; Make the file again (salary sheet) | `/hr/salary-sheets/[month]`, versions table | text button; secondary | Executive, HR Admin, Accounts |
| Invite a person; Reset authenticator app | Admin, Team members | primary; menu item | Executive (each sends an email) |
| Send link | Forgotten password page | primary | everyone |

The main action is clear on every dialog. On a page it is not: the purchase order's primary changes with the vendor's contacts, and the salary sheet's Download looks like plain text (`salary-sheet.spec.ts/salary-sheet-versions`).

## 5. What each role comes here to do
Nobody works "in" printing: each paper is the end of another task, so no document needs a menu entry of its own. How often each happens is a guess, as the database holds no usage; what each may do is not.

| Role | Most frequent first | Evidence |
|---|---|---|
| Tele-Caller (Lead Calling) | 1 send or open a quote; 2 open the proforma to chase a payment; 3 the sales guide | `sales.quote.send` and `finance.read` for own records; PRD SAL-05, FIN-01 |
| Tele-Caller (Cold Calling) | 1 the guide, once; 2 account emails | no document permission; `ROLE_GUIDES` |
| Sales Team Lead | 1 open the team's quotes; 2 proformas | the same permissions for the team; SAL-05 |
| Store Manager | 1 a walk-in customer's quote; 2 challans to read | `sales.quote.send` own, `inventory.stock.read`; no label or count sheet permission |
| Inventory Manager | 1 labels at goods receipt; 2 challans at dispatch; 3 purchase orders to vendors; 4 count sheets | `inventory.stock.move`, `inventory.dispatch.write`, `procurement.po.write`, `inventory.stock.adjust`; INV-04, INV-05, INV-07 |
| Project Manager | 1 the DISCOM pack for each stage; 2 the handover kit; 3 challans | `projects.write`; PRJ-03, PRJ-06 |
| Field Engineer | 1 the kit at handover; 2 the challan on site (guess) | `projects.write` own |
| Accounts | 1 issue proformas; 2 open purchase orders against bills (guess); 3 the salary sheet, monthly | `finance.proforma.write`, `procurement.rate.read`, `hr.export`; FIN-01, HR-04 |
| HR Admin | 1 the salary sheet, monthly | `hr.export`; HR-04 |
| General Manager | 1 quotes and orders to check; 2 proformas | `sales.quote.send`, `finance.read` |
| Executive | 1 invite people; 2 the company details and proof page, at set-up; 3 any of the above | `admin.users.write`, `admin.entities.write` |
| Customer, vendor, electricity company, CA | read, pay, deliver, sign, file | they see only the papers and emails |

The Store Manager, who works beside the shelves, cannot print a label: `inventory.stock.move` is the Inventory Manager's. Whether that is right is for the owner.

## 6. How it was looked at, and what was not seen
**Pictures opened in `apps/web/e2e/__screenshots__/`.** `desktop-light`: `print.spec.ts` (`print-quote`, `print-quote-real`, `print-proforma`, `print-proof`, `print-handover-kit`, `print-discom-pack`, `print-label-serial`, `print-label-bin`, `print-label-package`, `proof-dialog`), `print-pdf.spec.ts` (`print-quote-pdf-page-1`, `print-quote-pdf-page-2`), `help.spec.ts` (`print-guide-tele-caller`, `help-panel`), `labels.spec.ts` (`labels-hub-dialog`, `labels-reprint-dialog`), `quotes.spec.ts/quote-page`, `finance.spec.ts/finance-order-payments-accounts`, `dispatch.spec.ts/dispatch-sheet`, `discom-packs.spec.ts/discom-packs-card`, `purchase-orders.spec.ts` (`purchase-order-email-dialog`, `purchase-order-sheet`), `project-handover.spec.ts/project-handover`, `stock-counts.spec.ts/count-review`, `salary-sheet.spec.ts/salary-sheet-versions`, `admin.spec.ts` (`companies`, `design`). `desktop-dark` and `phone`: `proof-dialog`, both label dialogs, `purchase-order-sheet`, `project-handover`, `count-review`, `salary-sheet-versions`; `companies` on the phone. The other neighbouring screens belong to other areas' audits.

**Drawn with throwaway scripts outside the repository.** Every template twice where it carries a company: as seeded (names only) and with the repository's print fixture, whose plain grey and violet blocks stand for a letterhead and logo. The purchase order in the picture is a seeded record read through the app's own loader. The challans, the 44-line count sheet, the long labels and the salary workbook used values I made up, since no seeded record exists for them, so they show how the template behaves, not real records; the diagram's picture is the print fixture's project. The count sheet screen was taken from the running production build as an Executive, in light, dark and at 400 px. In the email picture the link's code is a stand-in phrase.

**Not seen, and why:**
- Any paper of a real company: no GSTIN, address, bank account, UPI ID, logo or letterhead is recorded yet.
- Email in a real mail program, or the sender's name as shown: no real mail was sent. I drew the text at 760 and 400 px, in light and dark, with a mail program's usual styles.
- Labels and papers on a real printer, and whether the QR codes scan from paper.
- The browser's print window for the count sheet, which a headless browser does not open; as the template sets no page rule, the browser's own margins and header may print.
- The workbook in Excel: LibreOffice was used.
- The PDF as the hosted runtime makes it, since nothing is hosted.
- The preparing, late and failed states of each document: read in code, not seen.
- An email to the owner about failed background tasks, which the Integration health page mentions: I found no such message among the nine.
- The current Web Interface Guidelines: the skill `web-design-guidelines` was loaded, but its rules are fetched from an outside site that this session may not reach, so I judged by the design system and WCAG 2.2 AA.
