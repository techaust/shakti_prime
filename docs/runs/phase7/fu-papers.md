# Papers, labels and emails that say the right thing

| | |
|---|---|
| Branch | `fix/fu-papers` on GitHub, from `main` `05b5fee86` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): what customers, vendors and the electricity company read |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; early check, build and fix round on seat 17, Opus 5.6 at high; review on seat 4, Opus 5.6 at high |
| State | built, reviewed, fixed and prepped on the queue (`fix/fu-page-weight`, #451 to #453) ([Integration prep](#integration-prep)) |
| Next step | take `main` with #454 (seven pictures conflict, nothing else), then the pull request |

## Brief
The look of the papers is the design proposal's; this slice repairs what they say, cut off or leave out. The points come from the visual audit of 23-12-2026; the codes in brackets are its findings. Read them first: `git show origin/docs/audit-print-mail:docs/14-reviews/2026-12-ux-audit/print-mail.md`. **Needs:** nothing unmerged.

**Looks are not this slice's.** The owner approves the design proposal before any of it is built, so change what a screen does, says or offers, with the parts it already uses. Move nothing, restyle nothing, and add no new kind of component. A point that cannot be fixed without a new layout is reported and left to the visual build.

1. **A company has a phone, an email and a website** (F2, high): fields on the company, in its Edit dialog and its proof page, printed in the company block of every paper only when recorded. No value is invented; the client gives them.
2. **A label holds a real name** (F3, F4, high): with the longest item code, serial and bin code the contracts allow, nothing is cut that tells one from another; test at the limits.
3. **Package labels can be printed** (F5, high; INV-07): from a dispatch, by the worker and the dialog the other labels use, for those who print labels today.
4. **A collection challan names the hub** (F6, high). **A delivery names where the goods left from**, and a transfer gives both addresses (F14). **A paper with no value is called a stock transfer only when it is one** (F15): confirm whether a delivery can reach that state.
5. **The wrong-password email names the right screen** and the time (F7, high; F41); **the invitation says who invited, for which company, how long the link works and what to do after** (F26, F27). Keep the emails plain text.
6. **Nobody sends an unfinished paper unknowingly** (F8, F23): preparing a kit, a pack, a quote or a proforma names what is missing before it is made. The pack never prints the office's own list. Making it stays possible.
7. **The purchase order prints the hub's address and the order's note** (F13); its email is signed with the sender's name (F28).
8. **A count with no stock says so** (F18); **the pack's diagram is whole** (F20); **its corrections name the right screen** (F21); **the proof page prints the UPI ID** (F22).
9. **PDFs are tagged** (F24), if the renderer's option holds for the hosted browser as well; measure the time and size it adds.
10. **The salary workbook** has wrapped and frozen headings and prints landscape (F25).

**Tests:** each point gets a test that fails before the fix.

**Early check:** points 1 and 3 with their migration and tests.

**Files owned:** `apps/web/src/print`, `src/mail`, `workers/pdf`, `components/labels`, `components/companies/companies-screen.tsx`'s Edit dialog, the company's command, contract and schema, `packages/domain/src/hr/salary-sheet-file.ts`; migrations and tests.

**Do not touch:** `print/documents.ts` and `render-job.ts` beyond what a point needs (fu-files-guides changes both: keep your changes small and apart); `channels-dialog.tsx`; signing blocks, page numbers, column names and the papers' order (the proposal); tax and rounding.

**Review checklist:** no cost figure or note meant for the office on a paper; the new fields' denied and wrong-company tests; an old document is not made again; the PDF baselines that change are named.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-papers <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-papers blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 23-12-2026, seat 17 (cloud): early check
Points 1 and 3: schema, two migrations, contracts, commands, the render worker's read, and the papers and labels they print, with tests. Skill loaded: `add-command`. No screen is changed: the Edit dialog has no new fields yet and a dispatch has no Print labels button.

**Point 1, a company's phone, email and website.**
- `entities.phone` (E.164), `email`, `website` (as printed, without `https://`), each null until recorded, with check constraints (0414) and the column grants to `app_user`, `app_reader` and `readonly_reporter` (0415).
- `org.entity.update` takes, clears and audits them; `org.entity.updated` names them. `EntityDto` and the Activity log carry them.
- `companyBlock()` prints each one only when recorded, so the quote, proforma, challan, purchase order, handover kit, electricity company pack and proof page all do. The proof page's list has a line for each.
- No value is made up or seeded. A company's edit makes no paper again: `org.entity.updated` has no subscriber.

**Point 3, package labels.**
- `inventory.label.print` and `inventory.label.reprint` take `package` ids: `inventory.stock.move` for the company, as for the other labels; only that company's packages; never those of a cancelled dispatch. A reprint is audited on each package.
- `app.labels_for_print()` answers packages (0415; its serial and bin branches are unchanged). A label prints the hub it leaves from, the challan number, package n of m, and who and where it goes to. A transfer names the receiving hub and its address; a collection names no place.
- `DispatchSheetDto.packages` carries each package's `id`, for the button to come.
- The privacy register lists `label_sheet` as kept with its dispatch, since a package's label names the customer.

**Tests added:** 15 cases: `update-entity.test.ts` in the domain (3: denied and wrong company, bad values, recorded and cleared) and in contracts (3); `dispatch.test.ts` (4: package labels of a delivery, a transfer and a collection, refusals, reprint); `label-render.test.ts` (1, through the worker); `templates.test.ts` (2); `labels.test.ts` (1); `job.test.ts` (1, which replaces the package half of an old refusal). Five existing tests asserted that package labels are refused or lacked the new fields, and now say what is true.

**Checks**

| Check | Result |
|---|---|
| `pnpm typecheck`; `pnpm format:check`; `pnpm copy-lint` | pass |
| ESLint on `packages/contracts`, `packages/db`, `packages/domain`, `apps/web` | pass |
| Unit tests, every workspace, uncached | 12 tasks pass (web 1751, domain 4252, contracts 380, db 208) |
| `pnpm test:security` | db 3554 pass; domain 2748 pass and 1 failed; web did not start |
| After the fix: the failing file with `privacy.test.ts`; the web suite | 37 pass; web 751 pass, 3 skipped |
| `pnpm build`; `js-budget` | pass, 137 pages within budget |
| `check-doc-links.py` | one line: this run file is an orphan until a page links it, as it was before the build |

The one failure was the privacy register asking for a `label_sheet` row in its fixture (`packages/db/src/testing/privacy-subjects.ts`), now added. The whole domain suite was not run again after that one-line fixture change.

**`EXPLAIN (ANALYZE)`** of the package read, 500 labels of one dispatch (a sheet's limit), as the table owner: 47.9 ms, by `dispatches_id_entity_unique`, `delivery_challans_dispatch_unique`, `warehouses_pkey` and `dispatch_packages_no_unique`. `dispatch_packages` is scanned whole here because those 500 rows are nearly all it holds.

**Baselines that will change:** `print-label-package` (its heading) and `print-proof` (three more lines). The print fixture's company has no phone, email or website, so no other PDF picture moves. No journey was run and no baseline made: that is for the screens' lane.

**Assumptions**
1. The label prints the challan's number under "Challan number". Its fixture showed a challan number under "Dispatch number", while screens use that name for the short number (12).
2. A phone is a ten-digit Indian mobile or office line, or a number with another country's code, as everywhere in the BOS. A toll-free 1800 number is refused.
3. The Activity log shows only the last four characters of a company's phone and email, as its masking does for every such field.

**For the lead**
1. **Label sheets are never deleted.** A package label sheet keeps a customer's name and place for as long as the file exists. For a dispatch that left, the law keeps the customer anyway. For one that never left, an erasure blanks the customer but leaves this sheet, and already leaves the challan's PDF. Deleting label sheets some days after printing would close it for them; it needs a sweep, and is not built.
2. **Scanning a package's label answers "unknown".** The Phase 3 design (§7.4, Scan back) says it opens the package. The brief does not ask for it, so it is not built.
3. **Point 4, F15 is answered:** a delivery cannot print "stock transfer". A challan exists from `ready` on, and `dispatches_value_check` requires a value from then for every kind but a transfer. Only the template's fallback allows it, and point 4 will tighten that.

**Not started:** the dialogs of points 1 and 3 with their journeys, and points 2 and 4 to 10.

### 23-12-2026, seat 17 (cloud): done
All ten points are built. Skills loaded: `add-command`, `vercel-react-best-practices`. Migrations 0416 to 0418 add no table.

**What was built**

| Point | What it does now |
|---|---|
| 1 | The Edit dialog of a company has "How to reach the company": phone, email, website. An empty box means not recorded. |
| 2 | A label sets its words smaller by steps until they fit (`print/label-fit.ts`). An item code, a serial or a bin code of the longest length allowed prints whole; only a serial label's item name may end in "…". |
| 3 | A dispatch that is ready or in transit has Print the labels, and Print again with its reason, for holders of `inventory.stock.move`. |
| 4 | A challan names the hub the goods left from, with its address; a transfer gives both. Only a transfer is called one (0416). |
| 5 | The invitation says who invited, for which companies, that the link works for one day and what to do after. The wrong-password mail gives the time and the menu's own names. |
| 6, F21 | Beside the button that makes a quote, a proforma, a pack or a kit, a note lists what is not recorded and the screen each detail is recorded on. Making it stays possible. The pack no longer prints the office's list. The kit leaves out a certificate not filed and a date not recorded (0418: `app.discom_pack_preview()`, `app.handover_kit_gaps()`). |
| 7 | A purchase order prints the hub's address and its note; its mail is signed with the sender's name (0417). The form's box is now "Note to the vendor", since the vendor reads it. |
| 8 | An empty count says so; the pack's diagram has the same margin on both sides; the proof page prints the UPI ID. |
| 9 | Every PDF is tagged, with the local and the hosted Chromium. |
| 10 | The salary workbook's headings wrap and stay in view; it prints on A4 landscape, one page wide. |

**What tagging adds** (median of 7, untagged to tagged, hosted Chromium): quote 189 to 196 ms and 26 to 59 KB; pack 228 to 229 ms and 37 to 91 KB; kit 214 to 218 ms and 43 to 98 KB; 500 labels 791 to 987 ms and 1,140 to 1,810 KB.

**Tests added:** 32 cases: web units 23, domain unit 1, domain on Postgres 6, journeys 2. Assertions were added to existing tests of the challan's hub, the purchase order, the invitation, the dispatch and pack journeys, the reader definers' list, the Phase 4 sweep and the two-pool comparison. Expectations that changed because the paper changed: the pack's list on its cover, and the kit's "Not recorded yet" and empty net meter page.

**Checks**

| Check | Result |
|---|---|
| `pnpm lint` (whole repository), `pnpm typecheck`, `pnpm format:check`, `pnpm copy-lint` | pass |
| Unit tests, every workspace, uncached | 12 tasks pass (web 1779, domain 4253, contracts 380, db 208) |
| `pnpm build`, `js-budget` | pass, 137 pages within budget |
| `db:docs`, `machines:docs` | nothing stale |
| `pnpm test:security`, last whole run | db 3554 pass; domain 2755 pass; **web 749 pass, 2 failed, 3 skipped** |
| Web suite, first run on the same database, same web code | 751 pass, 3 skipped |
| Journeys of the screens touched, three projects, pictures not compared | 179 passed and 4 cases failed; after the fixes the 4 failing specs ran again whole: 65 passed, 0 failed |
| `check-doc-links.py` | one line: this run file is an orphan until a page links it, as before |

**No single run of the security suite was green from end to end.** Each test passed in at least one run on the final code, and each remaining failure comes from running on a used database:
- `orchestrator-scan.test.ts` found the project its own earlier run left; `sync.test.ts` pages by three up to 100 pages, and the projects of several runs no longer fit. Both fail every time on this database now.
- `alert-counts.test.ts` and `attendance-review.test.ts` failed after the journeys, on a row each that `e2e:seed` makes. I deleted one such row, the holiday of 06-10-2026, from this slot's test database before the last run.
- `salary-sheets.test.ts` failed in two earlier runs on a duplicate month. It picks one of 34 years at random and its rows stay, so a repeat is the likely cause; the year picked is not logged, so this is not proven.

A run on a fresh database, before any journey, settles it; CI's is one.

**Settled by the seat (23-12-2026, seat 17):** one whole `pnpm test:security` on `273911c77`, on a fresh database before any journey, exit 0: db 3554 pass, domain 2755 pass, web 751 pass and 3 skipped.

**Found by the journeys and the suites, and fixed:** the note of point 6 first showed raw message names, since its words were not in the lists sent to the browser (`i18n/client-namespaces.ts`); two new journey steps looked for the wrong text; the Phase 4 sweep and the two-pool comparison lacked the new reads.

**Baselines that will change** (worked out from the change, not compared; none was made): `print-label-serial`, `print-label-package`, `print-proof`, `print-discom-pack`, `print-handover-kit`, and wherever the note shows: `discom-packs-card`, `subsidy-tab`, `project-handover`, `quote-builder`, `quote-page`, `finance-order-payments-accounts`.

**`EXPLAIN`:** no new list or search. The two reads of point 6 are of one gate or one project and were not measured; the package labels' figure is in the early check.

**Assumptions**
1. The note of point 6 is a bordered box of text, made of classes other notes use. It is the one new thing on a screen, so the visual build should look at it.
2. A quote and a proforma are checked for the company's address, GSTIN and bank account; a pack and a kit for the address and GSTIN with their own records. A missing phone, email or website is not named.
3. The kit's certificates are named only when the company's document requirements ask for them in that project's flow.
4. After the handover, warranty dates cannot be added, and the note says so.
5. A person who may make a paper but not open it sees no note.

**For the lead**
1. **Label sheets are never deleted**, which is the owner's question. No sweep is built.
2. **Scanning a package's label answers "unknown".** It is not in this slice.
3. `print/documents.ts` changes in this lane only so that the proof page gets the UPI ID (13 lines added, 3 removed); `render-job.ts` is not changed in this lane.
4. Help pages: three lines, for Companies, Dispatch and Stock.

### 23-12-2026, seat 17 (cloud): fixes
All six findings of the review of `374b704da` are fixed. The security suite is green in one whole run on the slot's fresh database, before any journey.

| # | What changed |
|---|---|
| 1 | The dialog that records the net meter's approval names what the handover kit will print without; the dialog that records the subsidy no longer does. phase4.md says which dialog of each flow shows it. Two journeys in `project-handover.spec.ts` open the dialogs as the General Manager, on two new seeded projects: one at the net meter's approval with a delivered panel whose item has no warranty months and no commissioning report filed, one waiting for the subsidy. Both fail on the dialogs as they were before this fix (built and run) and pass now, in the three browser projects. |
| 2 | An office line prints in one piece after the country's code: 0141 2345678 is "+91 1412345678" on the papers and in the Edit dialog (`print/company-phone.ts`). A mobile is grouped as before. |
| 3 | The longest package label is now tested at the real limit, a place of 551 characters. One smaller step (about 5 pt) holds it with the customer's name whole: 42.8 mm of the 50 in Chromium. A name is cut only when it and the place are both at the limit and in capitals. |
| 4 | The comment says the count is close, not exact, and what takes in the difference. |
| 5 | The first column of both worksheets wraps, so a long name and "Standard working days in a month" are whole. Drawn through LibreOffice: the rows grow by themselves. Not opened in Excel. |
| 6 | Both comments are corrected. |

**Tests added:** 5 cases: web units 2 (`company-phone.test.ts`), domain unit 1 (`salary-sheet-file.test.ts`), and the 2 journeys above; `labels.test.ts` also asserts that only a serial label's item name may be cut, and `admin.spec.ts` expects the new form of an office line.

**Checks**

| Check | Result |
|---|---|
| `pnpm test:security`, whole, on the fresh database | exit 0: db 3554 pass, domain 2755 pass, web 751 pass and 3 skipped. It ran on `7ee1112f2`; after it only the approval dialog, the company's phone form, journey seeds and one unit test changed |
| `pnpm typecheck`, `pnpm format:check`, `pnpm copy-lint` | pass |
| ESLint on `apps/web` and `packages/domain/src/hr` | pass |
| Unit tests, every workspace, uncached | 12 tasks pass (web 1781, domain 4254, contracts 380, db 208) |
| `pnpm build`, `js-budget` | pass, 137 pages within budget |
| Journeys `admin`, `dispatch`, `project-handover`, `subsidy`, `discom-packs`, `channels`, `print`, `print-pdf`, three projects, pictures not compared | 114 passed, 34 skipped (the specs that run in one project only), 0 failed |
| `check-doc-links.py` | one line: this run file is an orphan until a page links it, as before |

The first typecheck, ESLint, JavaScript budget and seed runs failed on this round's own mistakes (a field the approval did not carry, an unneeded `?.`, 13 bytes, a project number already in use); each is fixed and ran again.

**Assumptions**
1. An office line is written without a space after its area code, because that code can be two, three or four digits long.
2. Only the company's own number changes. Staff screens still group any Indian number in fives, since `formatPhone()` also shows the 140 and 160 series, and is loaded by most pages.

**For the lead**
1. **`/inventory/surplus` is 6 bytes under its JavaScript budget of 229 kB** (228,994 bytes), so the merge with `main` may tip it over. This round adds nothing to that page and no budget was raised.
2. The approval journey stops before recording the approval: that would add a running contract to the CMC register, which another journey pictures. That the approval makes the kit is tested in the domain (`project-handover.test.ts`).
3. `subsidy-panel.tsx` differs only by the two dialogs' note and the project's id the approval dialog needs for it; git merges it with `fix/fu-projects-truth` without a conflict there.
4. No baseline was made. The new seed rows are two projects, their orders and customers, and one delivered dispatch of company 1.

### 23-12-2026, the lead's answer

**Yes to the four points; they are mended in the new prep lane (629),** which stands on the queue (`origin/fix/fu-page-weight`), as its note says.

## Review

### 23-12-2026, seat 4 (cloud, Opus 5.6 at high): review of `374b704da`
**One high finding blocks the merge: the note about an unfinished handover kit is missing where a PM Surya Ghar kit is made.** Everything else is sound or low.

| # | Severity | Where | What is wrong, and what happens | Fix |
|---|---|---|---|---|
| 1 | **High**, confirmed | `apps/web/src/components/projects/subsidy-panel.tsx:970` (`CreditDialog`) and `:851` (`DecideDialog`) | A PM Surya Ghar kit is made when the net meter approval is recorded (`subsidy-flow.ts:481`, `recordHandover()`; phase4.md line 450), not when the subsidy is credited. The approval dialog shows no note about the kit; the credit dialog shows one, though crediting makes no kit. **What happens:** the General Manager records the net meter approval for a project whose inverter has no warranty months and whose commissioning report is not filed. Nothing is said. The warranty dates are fixed without an end, and the kit goes to the customer on WhatsApp by itself (`handleHandoverKitReady`), once; a kit prepared again is never sent. Weeks later the credit dialog says "The handover kit will print without these details", which is untrue and too late. Point 6 is not met for this flow. No test shows the kit's note in any dialog, so nothing caught it. | Show `PaperGaps` for `handover_kit` in `DecideDialog` when `kind` is `approve` and the gate is `net_metering`; take it out of `CreditDialog`; correct phase4.md line 454 ("the dialogs that complete the project"); add a journey step or component test for the approval dialog |
| 2 | Low, confirmed | `apps/web/src/screens/format.ts:27`, used by `print/documents.ts:199` | The Edit dialog invites "an office line with its area code, such as 0141 and the number", and every paper then prints it grouped as a mobile: 0141 2345678 becomes "+91 14123 45678" (`admin.spec.ts` expects it). It can be dialled, but a customer does not see a Jaipur number. | Print a number that is not a mobile (first digit 1 to 5) without the mobile's grouping |
| 3 | Low, confirmed | `print/fixtures/spike-documents.ts:357`, `print/label-fit.ts` | The "longest" package label is tested with a place of 308 characters. The contracts allow 300 for the address, 120 each for the tehsil and the district, and the PIN code. Drawn at that limit, the customer's name is cut after two lines ("…"), which the `nameWhole` rule and the test say does not happen. The challan number, the package number and the place stay whole, and no ordinary label comes near it. | Use the real limit in the fixture, and either allow the cut name in the test and the comment or add a smaller step |
| 4 | Low, confirmed | `print/label-fit.ts:3-5` | The comment says the count is never less than the lines Chromium makes. In 1,200 random serial labels 43 came out taller than counted, by up to a line. None left the paper (the tallest was 23.1 mm of 25), so nothing is cut. | Correct the comment |
| 5 | Low, confirmed | `packages/domain/src/hr/salary-sheet-file.ts` (`WIDTHS.name`) | "Standard working days in a month" is cut to "…in a m" in the sheet's first column, 24 wide, on the screen and on paper; a person's name over about 26 letters is cut too. It was cut before as well, at 16. | Wrap the first column |
| 6 | Low, confirmed | `print/handover-kit-template.ts:94`; `print/fixtures/spike-documents.ts:365` | The first comment names `paperGapsOf()`, which does not exist (`handoverKitPaperGaps()`); the second says the kit prints "Not recorded yet", which it no longer does. | Two lines |

**For the owner, as the builder says:** package label sheets are never deleted. The privacy register keeps them as tax records of the dispatch, which does not fit the sheet of a dispatch that was cancelled and never left: it still names the customer and the place after an erasure.

**Checked and sound**
- **Cost and office notes:** no paper prints a cost. A transfer's challan and every label carry no value; a purchase order's rates are as before. The pack no longer prints the office's list. The only note newly printed is the purchase order's: no agent and no job writes one, and its box now says the vendor reads it.
- **Labels:** 14 labels drawn at 203 dpi, among them the longest and the widest codes, a name and place in Devanagari, and a package at the contracts' limits. Every QR code scanned from the picture. No serial, item code or bin code was cut. At its longest a serial prints at about 4 pt, so it is read by scanning.
- **Package labels by kind and role:** a delivery names the customer and the site, a transfer the receiving hub and its address, a collection no place. Only the Executive and the Inventory Manager can print them. A Field Engineer holds `inventory.stock.move` for their own only, so the command refuses them and row security hides the sheets others printed. Another company's packages and a cancelled dispatch's are refused.
- **Definers:** each of the six redefined functions was compared with its last version: only the intended lines differ. The new ones check the caller, set an empty `search_path` and are listed in DATABASE; the three internal ones are executable by no role. The two that a person calls ask for the same as the pack's and the kit's own row security.
- **The company's fields:** only the Executive changes them; a General Manager and another company are refused in tests. They are printed only when recorded, and a change makes no paper again.
- **The other notes of point 6:** quote, proforma, pack, a standard project's completion and Prepare the kit again show the note in the right place, and name details, never values.
- **Emails:** the invitation's link works for 24 hours, as it says, and its inviter and companies come from the records; the wrong-password mail's menu names match the screen and its time is India's; the order's mail is signed by its sender.
- **Tagged PDFs,** measured here with both browsers (median of 5, untagged to tagged). Hosted build: quote 10 to 14 ms and 26 to 58 KB, 500 labels 397 to 564 ms and 1,140 to 1,810 KB. Local build: 10 to 15 ms and 25 to 58 KB, 399 to 528 ms and 1,025 to 1,695 KB. The builder's sizes hold.
- **Papers drawn and looked at:** the three challans, the proof page (one page still), the kit, the pack with its whole diagram, and the salary workbook through LibreOffice.

**Run here**

| Check | Result |
|---|---|
| `pnpm test:security`, whole, on this slot's empty database | pass: db 3554, domain 2755, web 751 and 3 skipped |
| Unit tests: web (`print`, `auth`, `screens`, `i18n`, `components`, `workers`), domain `hr`, contracts | 1080 pass and 1 skipped, 73, 380 |
| `pnpm typecheck`, `pnpm copy-lint` | pass |

**Not run:** no journey, since this session cannot sign in: `admin`, `dispatch`, `discom-packs`, `print` and `print-pdf` were read only, so the new screens were not seen in light, dark or at phone width, and their axe checks were not run. Nor were the build, the JavaScript budget and ESLint, which the builder reports as passing. No Linux baseline exists yet for the pictures the builder names, so none was looked at. The labels were not printed on a real printer.

## Integration prep

### 23-12-2026, seat 17 (cloud, slot 2: Postgres 54332, app 3032; the integration database on 54340): prep blocked
**One journey of the slice fails in all three projects, and the merge did not cause it.** `purchase-orders.spec.ts:38`, "drafts a purchase order with its rate and sees the tax split", stops at line 49, with and without its retry:

```
Error: locator.waitFor: Error: strict mode violation: getByLabel('Vendor') resolved to 2 elements:
    1) <select required="" name="vendorId" id="order-vendor" …
    2) <textarea rows="2" name="notes" maxlength="1000" id="order-notes" aria-describedby="order-notes-helper" …
```

Point 7 renamed the form's box to "Note to the vendor" (`24fcc3116`), so the label "Vendor" now finds two fields. The fix round's list of journeys does not hold this spec. The rest of the test, after line 49, has not run on this branch. Everything else of the prep passed.

**For the fix round** (nothing here was changed by the prep)
1. The journey above: `getByLabel('Vendor', { exact: true })` finds the one field; then run the whole spec.
2. `discom-packs-card` on phone is not committed, so its old picture stands and CI will fail on it. The new one was taken while the notice "The pack is being prepared." still floated over the card, which depends on the runner's speed: `discom-packs.spec.ts:89` must wait for the notice to close first ([slice-integration §10](../../runbooks/slice-integration.md#10-lessons)).
3. `discom-packs-card` on desktop, light and dark, is committed but not good: the card is now taller, and the page's fixed top bar is drawn over its first line, "Feasibility" and "Not sent yet". Remake all three once the spec avoids it.
4. `print-label-package` is out of date: it still says "Dispatch number" where the label prints "Challan number". The change is under the 300 pixels a picture may differ by, so neither this run nor CI marks it. Remake it with `--update-snapshots=all --grep` for that test.

**The merge**
- **`main`:** `5500b49a2` (#448), 127 commits past `05b5fee86`. Premerge `6297d4908`, merge commit `51395fac3`. By hand: the one import of `@shakti/domain` in `auth/create-auth.ts`, which now takes both sides' names. The data dictionary and the ERD were made again by `pnpm db:docs`. No list needed a merge helper.
- **Migrations:** 0414 to 0418 are now `0415_fu_papers_company_contact`, `0416_fu_papers_labels_rls`, `0417_fu_papers_challan_hubs`, `0418_fu_papers_purchase_order` and `0419_fu_papers_paper_gaps`. `pnpm db:generate`: "No schema changes, nothing to migrate". The one number the documents cite is corrected in `05-database.md` (`entities`, 0415). The reports above keep the old numbers.
- **Redefinitions, each compared with `main`'s latest.** `main` adds only 0414, one column of `mobile_devices`, which redefines nothing, so nothing of `main` is dropped:

  | Function | `main`'s latest | What differs |
  |---|---|---|
  | `app.labels_for_print` | 0242 | the `package` branch is added |
  | `app.challan_for_print` | 0310 | both hubs' address and PIN code are added |
  | `app.purchase_order_for_print` | 0278 | the hub's address and PIN code are added |
  | `app.purchase_order_mail_to` | 0278 | the sender's name is added |
  | `app.discom_pack_for_print` | 0354 | the records move to `app.discom_pack_records` |
  | `app.handover_kit_for_print` | 0378 | the choice of the certificate's file moves to `app.handover_certificate_file` |

  New: `app.discom_pack_records`, `app.may_open_project_papers`, `app.discom_pack_preview`, `app.handover_certificate_file`, `app.handover_kit_gaps`, and three check constraints of `entities` (phone, email, website). No existing check constraint and no foreign key is redefined.
- **Shared lists:** `en.json` has no key twice and none that both sides changed; every change of each side is in the merged file (52 keys of the slice, 4 of `main`). No name twice in the audit screen's fields or the domain's exports.
- **Typecheck right after the merge:** the first try stopped before it read any code (`Exec format error`: pnpm's switch to `main`'s 12.10.1 was cut short). `repair_pnpm_self_install` of `lib.sh` mended it, and it passed, 12 of 12 tasks.
- **Fixed:** nothing. No Prettier finding.

**`integrate.sh`, in parts, through the lock, without e2e, on `51395fac3`**

| Part | Verdict | Counts |
|---|---|---|
| install, lint, format, copy lint, generated, typecheck | `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0 | typecheck 12 of 12 tasks, none cached |
| unit | `=== INTEGRATION PARTIAL (unit)`, rc=0 | tokens 146, copy-lint 20, ui 110, voice 51, voice-agent 62, contracts 381, db 208, tally-connector 148 and 1 skipped, field 185, domain 4268, web 1791 and 1 skipped |
| security, dbverify | `=== INTEGRATION PARTIAL (security dbverify)`, both rc=0 | db 3555 (110 files), domain 2759 (180 files), web 780 and 3 skipped (70 files); "every migration is applied as it is on disk" |
| audit, build, jsbudget, gitleaks | `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`, every step rc=0 | 7 advisories, all already reviewed; build 2 of 2 tasks, none cached; 137 pages within budget; 31 commits scanned, no leaks |

`/inventory/surplus` is still within its JavaScript budget: 229.0 kB of 229, with nothing to spare.

**Journeys and Linux baselines:** one run a project with `--update-snapshots=changed`, each on a fresh database, on the build above. The second, comparing run was not made: the lead's note leaves it to CI.

| Project | Result | Pictures changed |
|---|---|---|
| desktop-light | 423 passed, 1 failed, 2 skipped (19.5 min) | 12 |
| desktop-dark | 396 passed, 1 failed, 29 skipped (12.8 min) | 8 |
| phone | 397 passed, 1 failed, 28 skipped (11.9 min) | 8, of which 7 are committed |

The one failure of each is the journey above. No other journey failed or was retried.

**Pictures,** each looked at beside its old one; none is new, and `3100a5edf` holds 27:
- In all three projects:
  - `dispatch-gates-loan`, `dispatch-gates-panels`: the buttons Print the label and Print the label again (point 3). The builder's list did not name them.
  - `project-handover`, `quote-page`, `sizing-suggestion-builder`, `subsidy-tab`, `discom-packs-card`: the note of what is not recorded (point 6). `sizing-suggestion-builder` was not on the builder's list.
  - `subsidy-return-dialog`: the dialog is the same. The page behind it is longer because of the note, so a mask that belongs to that page no longer falls across the dialog.
- In desktop-light only, the papers: `print-discom-pack` (no office list, the diagram whole), `print-handover-kit` (no line for what is not recorded), `print-label-serial` (the item's name whole), `print-proof` (phone, email, website and UPI ID).
- Named by the builder and not changed: `quote-builder` and `finance-order-payments-accounts`, and `print-label-package` as said above.

**For the lead**
1. `main` moved during the prep to `fcae5097c` (#447, #449, #450) and now has its own 0415 and 0416, so this slice's migrations must move again, to 0417 to 0421. `git merge-tree` finds conflicts in `07-security.md`, the data dictionary, the ERD, two snapshots and the journal. Neither of those two migrations redefines a function or a constraint this slice does (`attendance_events_geo_check`, `app.incentive_orders_paid`, `app.incentive_close_record`, the view `app.finance_readable_orders`).
2. The prep agent ran `docker ps` and `docker images` once each, against its own rule. Both only read; nothing was changed.

### 23-12-2026, seat 17, lane 629 (cloud, slot 2: Postgres 54332, app 3032; the integration database on 54340): prepped on the queue
**Every part passes, and every journey passes in all three projects.** The four points of the entry above are mended.

**The merge**
- **The queue:** `origin/fix/fu-page-weight` at `bf0f08f61`, which holds `main` `fcae5097c` and #451 to #453. Premerge `1ba962b8e`, merge commit `86d2bced9`. The last commit before this entry is `4fcc7a5c0`, tree `38ba7711e2677243473f3f3d71695fe042d7ce74`.
- **By hand:** `07-security.md`, two paragraphs both sides had changed: both changes stay. The six pictures of `subsidy.spec.ts` took the queue's side and were made again below. The data dictionary and the ERD come from `pnpm db:docs`.
- **Migrations:** now `0422_fu_papers_company_contact`, `0423_fu_papers_labels_rls`, `0424_fu_papers_challan_hubs`, `0425_fu_papers_purchase_order` and `0426_fu_papers_paper_gaps`. `pnpm db:generate`: "No schema changes, nothing to migrate". `05-database.md` cites 0422.
- **Redefinitions against the queue's latest text:** none of its migrations, 0415 to 0421, redefines a function of this slice. The latest text of `app.handover_kit_for_print` is still 0378's, of `app.challan_for_print` 0310's, of `app.discom_pack_for_print` 0354's, of `app.labels_for_print` 0242's, and of the purchase order's two functions 0278's. So the differences are those of the table above, and nothing is dropped. No check constraint or foreign key is redefined.
- **Shared lists:** `en.json` has no key twice and none that both sides changed (52 of the slice, 37 of the queue, all in the merged file). No name twice in the audit screen's fields, the grants test's list or the domain's exports, and no project number or fixture id twice between the two slices' journeys.
- **Typecheck right after the merge:** 12 of 12 tasks.

**The four points, and one the merge broke**
1. `purchase-orders.spec.ts` finds the vendor by its exact label; the whole spec passes in the three projects.
2. and 3. `discom-packs.spec.ts` waits until the notice has closed and puts the card in the middle of the screen. All three pictures show the whole card: no notice, no top bar.
4. `print-label-package` is made again and says "Challan number".
5. **Broken by the merge:** `projects.spec.ts:31` failed in the first desktop-light run. The Projects list shows 50 rows, the latest changed first. With this slice's two seeded projects and the queue's new visit journey, the oldest journey project became the 51st. The two projects are now dated 01-04-2026, as the queue dates its own (`980e07cde`). No product code changed.

The design's line on the kit and the pack in `phase4.md` links this file; `check-doc-links.py` finds nothing.

**`integrate.sh`, in parts, through the lock, without e2e**

| Part | Verdict | Counts |
|---|---|---|
| install, lint, format, copy lint, generated, typecheck | `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0 | typecheck 12 of 12 tasks, none cached |
| unit | `=== INTEGRATION PARTIAL (unit)`, rc=0 | tokens 146, copy-lint 20, ui 122, voice 51, voice-agent 62, contracts 381, db 208, tally-connector 148 and 1 skipped, field 250, domain 4274, web 1944 and 1 skipped |
| security, dbverify | `=== INTEGRATION PARTIAL (security dbverify)`, both rc=0 | db 3588 (111 files), domain 2791 (180 files), web 795 and 3 skipped (71 files); "every migration is applied as it is on disk" |
| audit, build, jsbudget, gitleaks | `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`, every step rc=0 | 7 advisories, all already reviewed; build 2 of 2 tasks, none cached; 137 pages within budget; 106 commits scanned, no leaks |

The parts ran on `c0e213bb5` or, for the last one, `9c1b0ea15`. After them only the journeys' seed (`980e07cde`) and pictures changed. For the seed, `web`'s typecheck and ESLint on `apps/web/e2e` passed, and `format gitleaks` ran once more at the end, both rc=0.

**JavaScript limits:** no limit changed, and every page is within the queue's lower ones. `/inventory/surplus` is 200.7 kB of 210; the closest page has 7.7 kB to spare.

**Journeys and Linux baselines:** `--update-snapshots=changed`, each project on a fresh database. The comparing run is left to CI by the lead's note.

| Project | Result | Pictures changed |
|---|---|---|
| desktop-light, first run | 440 passed, 1 failed (point 5), 2 skipped | not kept |
| desktop-light, after point 5 | 441 passed, 2 skipped (14.3 min) | 4 |
| desktop-dark | 413 passed, 30 skipped (13.8 min) | 4 |
| phone | 413 passed, 30 skipped (12.6 min) | 2 |

**Pictures,** each looked at beside the queue's; none is new:
- `subsidy-tab`, all three: the note of what is not recorded.
- `subsidy-return-dialog`, all three: the dialog is the same; a mask of the longer page behind no longer falls across it.
- `schedule-visit-clash` and `visit-book-from-free-times`, light and dark: the dialogs are the same; the masked times at their right edge moved. The visit queue behind them now lists projects at the net meter stage (#451), and this slice's seeded project is one. Both themes moved by the same amount.
- From the mended specs: `discom-packs-card` in all three and `print-label-package` in light.
- The other pictures of the entry above stand: the runs found no difference in them.

**For the lead**
1. **`main` moved during the prep** to `04af8a9dd` (#454), which holds this queue and changes the journeys. `git merge-tree` finds seven conflicts, all pictures: `subsidy-return-dialog` in the three projects, and `schedule-visit-clash` and `visit-book-from-free-times` in light and dark. No migration, code or document conflicts. #454 draws a picture of one element without the masks of the page behind it, and those masks are all that this slice changed in the seven, so `main`'s side should be right for each; CI's comparing run settles it.
2. `discom-packs-card` is a picture of one element too, taken here before #454's change. Its own masked time is inside the card, so it should not move.
