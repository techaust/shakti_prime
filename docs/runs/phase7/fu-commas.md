# fu-commas: a comma is never read as something the person did not mean

**Branch:** `fix/fu-commas`, from `join/two`. **Tier:** B (figures of stock, prices and payments), one review by a seat that built none of it. **Model:** Opus 5.6 at high.

## Why
"7,5" typed for seven and a half is read as 75 wherever a box or a file simply takes the commas out. The rule stands in `packages/ui/src/commas.ts` (`withoutCommas()`, `commaProblem()`): a comma counts only between thousands as people here write them, everything else is refused in words with what to write. Receiving and the order's form use it on `join/two`; Stock, Sales, returns and prices bring it for their own boxes. The rest does not have it yet.

## What to do
1. **The website's other boxes:** `components/catalogue/item-form.tsx`, `screens/agents.ts` (a limit in rupees), `screens/catalogue.ts`, `screens/finance.ts`, `screens/home.ts`, `screens/project-qc.ts` (a measured value), `screens/sizing.ts`, and every other place that takes commas out of what a person typed (search `replaceAll(',', '')` and `replace(/,/g`). One helper, one sentence (`common.number.*`, `useCommaWords()`); what was typed stays in the box. `screens/stock-counts.ts` is `feat/vs-stock`'s: leave it.
2. **The files people bring:** `packages/domain/src/imports/` (opening stock's quantity and cost, items' unit factor, prices, dealers' dues and every other number): a cell with a comma that is no thousands mark is a problem of that row, named with what to write, and never a number. The rule then belongs where `packages/domain` and the browser both reach it without a new dependency between them: say in the early part of the report where you put it, and why.
3. **The phone:** `apps/field` (`capture.ts`, `draft-kinds.ts`, `checklist-answers.ts`): here a single comma is read as a point, which is another rule in one product. Decide by what a field engineer's keyboard really gives, keep one rule for both if you can, and never turn 1,200 into 1.2: that is the worst of all today.
4. **What a machine writes** (Tally's XML, a website's lead, an AI's answer) is not typed by a person: read each, say whether its form can carry a decimal comma, and leave it alone where it cannot.

## Done when
- A table of every number a person can type or bring, the box or column, what "7,5", "1,2", "1,200", "12,34", "1,25,000", "1,250,000" and "0,75" do before and after, on the website, in a file and on the phone.
- One test holds the whole: a new place that takes commas out by itself fails it.
- No page limit is raised; the phone's tests pass. `report: fu-commas done`.

## Report

### Report, 25-12-2026, seat 5's cloud VM
**Where the rule stands, and why.** The rule is `withoutCommas()` and `commaProblem()`, as they were. It stands in `packages/contracts/src/commas.ts`, which the domain and the phone already depend on, and its equal copy stays in `packages/ui/src/commas.ts` for the browser.
- `packages/ui` does not take it from the contracts because two things stop it. The fence `shakti/browser-contract-types` lets browser code, `packages/ui/src` included, take only types from `@shakti/contracts`, since every module of it is held to load Zod (AGENTS §3). And `packages/ui` does not depend on the contracts, so an import would need a new dependency and a changed lockfile, which the brief rules out.
- A test compares the two files as text and tries both over the same spellings, so one cannot change alone. The same pattern holds the browser's copies of contract values (`contract-values.test.ts`).

**Built** (skills loaded: none; no new command or table)
- Website: every box that took commas out reads by the rule, keeps what was typed and says how to write it (`useCommaWords()`; `useSentCommas()`, new, for a form whose boxes keep their own text). The six inputs of `type="number"` are text boxes, since Chromium drops the comma as it is typed.
- Files: `packages/domain/src/imports/number-cell.ts` reads the numbers of opening stock, items and vendors; the finding `comma_unclear` names the row and the field, and the check and the download of rows to correct say what to write.
- Phone: `apps/field/src/typed-number.ts`, one rule with the website.
- A website's lead: a number whose comma is not clear is left out.
- The guard: `apps/web/src/comma-rule.test.ts` reads every source file of `apps` and `packages` and tries each replacement on "7,5" and "1,200", so the spelling does not matter; it also sees `split` with `join`, `parseFloat`, `parseInt`, a query's `replace` and `type="number"`. What it cannot see: a pattern built by `new RegExp()` or imported from another file. Planted as a real file, `replace(/[,\s]/g, '')` failed it; fourteen spellings stand in it as tests.
- Help (`imports.md`, `general.md`), one line in AGENTS §4 and one in the design system §6.

**The phone, and what is proven.** `keyboardType="decimal-pad"` only asks Android for a keyboard with a decimal key; React Native then takes whatever the keyboard or a paste gives (`InternalKeyListener` in its own `ReactEditText.kt`), so a comma can reach the box. Which keys a given keyboard app draws in Indian English or Hindi is not proven by anything in the repository. So the box asks, with the exact number to write, and 1,200 is 1200.
- What an older version kept: a draft holds the text as typed. "6,5" is shown again as typed and asked for as 6.5; it is not turned by itself. A save already waiting to be sent holds a number, so "30,5" sent as 30.5 is known as saved.
- "1,200" that an older version put in a waiting save as 1.2 is sent again as 1200 only where the draft is still on the phone beside it. Where the draft is gone, nothing tells such a 1.2 from a real one, and it goes to the office as it is.

**Decisions the brief did not settle**
1. `1,250,000` stays refused, on the phone too, where an amount took it before: the rule's own test already refuses commas grouped the Western way.
2. Whole numbers (months, days, points, leads) are asked for without commas, never with a point.
3. The lower and upper ends that `type="number"` carried on the boxes are gone. They refused nothing (the forms are `noValidate`); the server's limits stand. `SIZING_INPUT_LIMITS` is now read by its test alone.
4. The readers of the website are the lines `feat/vs-stock` already has, taken word for word to keep the join small.

**Checks** (Postgres on 54331, 25-12-2026)

| Check | Result |
|---|---|
| Security suites | db 128 files, 4,044 passed; domain 240 files, 4,638 passed and 2 failed, neither this slice's (below); web 89 files, 1,073 passed, 3 skipped |
| Unit tests | contracts 398, ui 307, domain 4,861, phone 719, web 4,639 with 1 skipped: all passed |
| Journeys of the 19 specs whose boxes changed | 402 passed on the three screens, the six comma steps among them; 10 skipped, journeys of agents and lead sources that run on one screen only. Run with `--ignore-snapshots --retries=0` |
| Typecheck (web, domain, contracts, ui, phone), `pnpm lint`, `format:check`, copy lint | clean |
| `pnpm build` | passes |
| `js-budget` | one page over, not raised (below) |
| `check-doc-links.py` | fails on `vs-buying.md` naming `vs-stock.md`, which is not on this branch |

**Tests added.** Unit: the rule and the guard (34), the readers (34), the four forms that had `type="number"` (4), an amount of a claim (1), the sentences of a file's rows (3), a file's numbers and a workbook's own (18), a website's lead (1), the phone (17). On Postgres: opening stock by a file, to `stock_movements` and its cost (1); a price, a dealer's dues and an expense from the box to the row (6). Journeys: a comma step in each of `customers`, `lead-sources`, `handover`, `dealer-credit`, `expenses` and `price-master`. No list or search changed, so there is no `EXPLAIN`.

**Pictures.** I expect none to change, but could not compare them here, outside the Playwright image. No picture holds one of the new sentences. The one that shows boxes which had `type="number"` is `customer-sizing` (`customers.spec.ts`, three screens): look at it first.

**The page over its limit.** `/procurement/orders/[id]/edit` weighs 188.05 kB against 188. Of its 17 files, 15 are byte for byte those of a build of `20bedf812`; the other two are under 0.5 kB each and, as far as read, hold the names of parts loaded later. So this slice has no kilobyte to give back there, and no limit was raised. `join/two` already carries the trim (`b42f09345`, 1.4 kB less on both forms); the check stays red on this branch until the two are joined.

**Failures that stand without this slice**
- `tests/commands/document-collection.test.ts`, "asks for the papers the page showed, not for one taken off since": the same failure on `20bedf812` (`[]` for `['identity_proof']`). `join/two` has changed that test since, in `ef4df357a`; not run here.
- `tests/queries/order-views.test.ts`, "count as many as they list": past its 20 seconds on a used database, here and on `20bedf812` alike; 7 seconds on a fresh one. The read of the orders' views slows as rows gather: for the lead.
- `undone-records.test.tsx` failed once beside a typecheck and passed three times alone. Its `press()` waits 40 ms by the clock for a dialog whose code is loaded as it is asked, and the waiting screen already holds the title the test looks for, so on a busy machine the second press can meet the page's own button. That is read from the code, not reproduced. Nothing of it is changed here; not mended.

**For whoever joins the branches** (tried with `git merge-tree` against `origin/join/two` of 25-12-2026, which has `feat/vs-stock` in it)
- Conflicts: `en.json`, `item-form.tsx`, `credit-forms.tsx`, `claim-editor.tsx`, `terms-editor.tsx`. `join/two` has a `comma-boxes.test.tsx` of its own; this slice's is now `comma-kept.test.tsx`, and both stay.
- `LEAVING` in `comma-rule.test.ts` allows `stock-counts.ts`; take it out, since `feat/vs-stock` has put that file right.
- `feat/vs-leads` and `feat/vs-customers` rework the lead facts, the sizing, the converters, the score rules and more, and still hold `type="number"`. The guard names each line until it goes.

**What a reviewer should try first**
1. Type "7,5" into Sanctioned load in a lead's sizing, and "1,25,000" into a price: the first stays and is asked for as 7.5, the second is saved as 1,25,000.
2. Bring an opening stock file with "7,5" as a quantity, once as CSV and once as a workbook with a real 7.5 in the cell: the first is a row to correct, the second is 7.5.
3. On the phone, "1,200" in a survey is 1200, and "6,5" is asked for as 6.5. Then open the app over a draft an older version kept.
4. Plant `typed.replace(/[,\s]/g, '')` in any source file: `comma-rule.test.ts` fails and names it.

### Every number a person can type or bring (written first, 25-12-2026, cloud seat)
What the ways **T**, **B**, **P** and **R** do today was run, not guessed: the functions themselves over the seven spellings and the edges, and an `<input type="number">` in the journeys' own Chromium, typed and pasted, in four languages. Of the way **N**, returns, a kit, a tax rate, an incentive's percentage, a pipeline's whole numbers and the days of a file were run; the other boxes named with it were read, not run. Each place does one of these; the edge column holds what differs most.

| Way | `7,5` | `1,2` | `1,200` | `12,34` | `1,25,000` | `1,250,000` | `0,75` | Edges |
|---|---|---|---|---|---|---|---|---|
| **T**, the commas are taken out | 75 | 12 | 1200 | 1234 | 125000 | 1250000 | 75 | `1,` is 1; `0,750` is 750; `1.200,50` is refused, but 1.2005 where the places after the point are not counted (**T+**) |
| **B**, a box of `type="number"`: the browser itself drops the comma as it is typed or pasted, in every language, and marks nothing wrong | 75 | 12 | 1200 | 1234 | 125000 | 1250000 | 75 | the person sees `75` in the box |
| **P**, the first comma is read as a point (phone) | 7.5 | 1.2 | **1.2** | 12.34 | no number | no number | 0.75 | `0,750` is 0.75 |
| **R**, the rule of `commas.ts` | asked for `7.5` | asked for `1.2` | 1200 | asked for `12.34` | 125000 | asked for without commas | asked for `0.75` | `1,`, `1.200,50` and `01,200` are asked for without commas; `0,750` as `0.750` |
| **N**, no comma is taken at all | refused | refused | refused | refused | refused | refused | refused | the box's own sentence |

**The website.** `components/` and `screens/` are under `apps/web/src`. The lines are those of before this slice. After it, "asked for" is said at the box in the one sentence of `common.number`, and what was typed stays; only adjusting and moving stock still says the box's own sentence, which `feat/vs-stock` changes on its branch.

| Box | Read by | Today | After |
|---|---|---|---|
| A price on a draft list (`components/pricing/price-box.tsx`); a price for one item (`set-price.tsx:113`) | `moneyFromTyped()`, `screens/format.ts:41` | T | R |
| A dealer's credit limit and what a dealer owes (`dealer-credit/credit-forms.tsx:127`, `:223`) | the same | T | R |
| An expense's amount (`expenses/claim-lines.ts:130`, `claim-editor.tsx:245`) | the same | T | R |
| A loan's amount and the sanctioned amount (`loans/loan-dialogs.tsx:37`) | the same | T | R |
| A project cost's rate (`projects/charge-form.tsx:48`); a supplier's credit (`inventory/warranty-dialogs.tsx:317`); Tally's stock value (`finance/month-stock-form.tsx:119`); what an incentive pays for one (`screens/incentive-rules.ts:71`) | the same | T | R |
| A project cost's quantity (`projects/charge-form.tsx:47`) | `quantityFromTyped()`, `screens/project-qc.ts:13` | T | R |
| A measured value of a site check (`projects/check-form.tsx:124`) | `numberAnswer()`, `project-qc.ts:27` | T+ | R |
| A checklist item's least and most (`projects/checklist-form.tsx`) | `boundFromTyped()`, `project-qc.ts:38` | T+ | R |
| An agent's daily limit (`agents/agents-screen.tsx:486`) | `paiseFromRupees()`, `screens/agents.ts:126` | T | R |
| A payment term's percentage or amount (`finance/terms-editor.tsx:66`) | `twoDecimals()`, `screens/finance.ts:63`; the running total `percentTotal()` counts a comma as nothing | T | R |
| A target (`targets/targets-screen.tsx`) | `parseTargetValue()`, `screens/home.ts:160` | T | R |
| An item's specifications (`catalogue/item-form.tsx:201`) | `specNumber()`, `screens/catalogue.ts:59` | T | R |
| Stock units in a bought unit (`catalogue/item-form.tsx:68`) | its own | T | R |
| A pump curve's flow and head (`catalogue/curve-form.tsx`) | `curveNumber()`, `screens/catalogue.ts:75` | T | R |
| A vendor quote's smallest order (`procurement/quote-form.tsx:129`) | its own | T | R |
| The six and three measurements of a sizing (`sizing/sizing-panel.tsx:80`) | the browser, then `measurement()`, `screens/sizing.ts:40` | B | R |
| Bore depth, HP, monthly bill, roof area and load of a lead (`leads/qualification-card.tsx:183`) | the browser, then `qualificationInput()`, `screens/lead-sources.ts:20` | B | R |
| A score rule's points, from and to (`pipelines/score-form.tsx:211`, `:279`, `:290`) | the browser, then `screens/pipeline-settings.ts:36`, `:43` | B | R, without commas for the points and the days |
| Open leads one converter takes (`converters/converters-screen.tsx:300`) | the browser, then `Number()` | B | R, without commas |
| A counted quantity (`inventory/counts/counting-screen.tsx`) | `screens/stock-counts.ts:84` | T | T: `feat/vs-stock`'s, which has it on its branch |
| An order's quantity and rate, goods received, a quote's rate, stock adjusted or moved (`procurement/order-lines.tsx`, `receive-screen.tsx`, `quote-form.tsx:128`, `inventory/stock-dialogs.tsx:92`), a visit's radius (`hr/office-form.tsx`, `NumberStepper`) | `typed-quantity.ts`, `typed-rate.ts`, `number-value.ts` | R | R |
| A quote's and a direct order's quantity; picking, returns, leftovers and surplus; a reorder level and quantity; a package's weight; a referral commission; a tax rate and a share; an incentive's percentage; a sanctioned load; days of leave, credit, lead time and warranty; a site's place in two boxes; minutes and hours of a shift and a pipeline; records of a privacy breach | a pattern of digits and a point, or `Number()`, or the command's own check | N | N |
| An office's place, "28.02, 73.31" (`screens/office-place.ts`); PIN codes and districts, one after another | a comma parts two things | not a number with a comma | unchanged |
| A kit's quantity (`catalogue/kit-form.tsx`) | `kitQuantity()`, `screens/catalogue.ts` | N | R |

**A file people bring** (`packages/domain/src/imports`; CSV and XLSX). A cell that holds a real number in a workbook reaches the check as `7.5` or `1200`, whatever the sheet shows, so no comma is ever in it. No file brings prices, dealers' dues or expenses: those are typed.

| Column | Today | After |
|---|---|---|
| Opening stock: quantity and unit cost (`opening-stock-preview.ts:148`, `:151`) | T | R |
| Items: stock units in a bought unit (`items.ts:164`) | T | R |
| Items: warranty months; vendors: payment days and lead days (`items.ts:157`, `vendors.ts:48`) | N, "This value is not right" | R, without commas, since they are whole |

**The phone** (`apps/field`).

| Box | Today | After |
|---|---|---|
| A survey's depths, lengths, flow and load (`capture/draft-kinds.ts:97`) | P | R |
| A checklist's number (`jobs/checklist-answers.ts:23`) | P | R |
| An expense's amount (`capture/capture.ts:151`) | R, but `1,250,000` and `0,75,000` are taken and nothing says what to write | R |

**What a machine writes.**

| Where | Can its form carry a decimal comma? | Done |
|---|---|---|
| Tally's XML (`apps/tally-connector/src/tally/xml.ts:243`, `:253`, `:259`) | Not in anything the repository holds: the export its tests read writes `-126500.00`, `2 Nos` and `53601.69/Nos`, with a point and no grouping. Nothing here proves it of every Tally a client may run. | left alone |
| A website's or an advert's lead (`packages/domain/src/crm/ingest-map.ts:78`) | Yes: a customer types "7,5 HP" into the form, and the machine only carries it. It was 75 HP on the lead. | a comma that is not clear leaves the number out, as the file's own rule says of a value that does not read ("left out, never guessed") |
| A model's answer to a question of the Vault (`packages/domain/src/ai/ask/grounding.ts:339`) | A model could write one. The figure is only looked for among the facts and never saved: run with a fact of 7.5 HP, "It is 7,5 HP" is looked for as 75 and comes out as "It is [unsourced] HP". | an agent's file: named, not changed |
| The WhatsApp assistant's claims and money (`ai/concierge/claims.ts:579`, `filter.ts:289`) | The same: compared with what may be said, never saved. | an agent's file: named, not changed |
| The voice benchmark's transcripts (`apps/web/src/integrations/voice/benchmark/normalise.ts:350`) | Speech put into words, two of them compared; no figure is kept. | left alone |
| The orchestrator's date (`ai/orchestrator/prompt.ts:68`) | No number: the comma after "Thursday". | an agent's file: named, not changed |

### 25-12-2026, 19:48, the lead: the review ruled; seat 8 mends what it found

43 spellings over 27 readers, down to the ledger: thank you. You mend them yourself on this branch, after one merge of `origin/join/two`; the lead reads the difference.
- **1, high, first:** a row of a CSV with more filled cells than the headings is a problem of that row, never a valid one, in your words; the matching step says it before the rows are checked, with how many. A row with fewer cells than headings, and a heading row with a comma of its own, are looked at too. The figures of opening stock are the first case of the test.
- **2, high:** `feat/vs-returns` brings it; it is about to be joined, and `main` does not get this branch without it.
- **3 to 9** by your smallest mends: 3 by the save's own reader; 4 for every box of the terms; 5 with a sentence for a number that is none, wherever `commaWords()` answers nothing and the form stops; 6 to 9 as you wrote them (9 is `feat/vs-customers`', which you join now: put it there).
- **10 to 15:** with them, each being a line or a test. 14, a website's lead: left out, never guessed.
- Each seen red once. No limit is raised (`/targets` and `/inbox` stand at theirs). `report: fu-commas mends`. The customers' join goes first.

### The mends of the review, 25-12-2026, seat 8's cloud VM
**Two merges of `join/two`.** `5ecea50a1` (at `241cf5805`, clean) and `c0b88b89c` (at `cf86c7920`): the second because the customers, the returns and the shell's panels, joined meanwhile, clashed with four files here. `join/two`'s messages stand with this branch's seven sentences added; a sizing has left the customer's page, so its comma step went from `customers.spec.ts` to `converting.spec.ts`.

"Red" is what failed on the code before the mend.

| No. | Done | Commit | Red before |
|---|---|---|---|
| 1 | A filled cell past the last heading is kept as "No heading 1", "No heading 2" and makes its row one to correct (`more_than_headings`), for every kind of file, for commas, semicolons, tabs and workbooks. The matching step says how many such rows there are before they are checked; the download of rows to correct brings each out whole, and brought back uncorrected it is refused again. Empty extra cells refuse nothing. No migration. | `84a48a246` | 10 cases of `parse.test.ts`; on Postgres `…,7,5,100` and `1,200,80` were valid rows, now two to correct and nothing in `stock_movements` |
| 2 | Not here: `feat/vs-returns` brought it, and it is in with the second merge. | | |
| 3 | `percentTotal()` reads by `twoDecimals()`, the save's own reader. | `1d3e683ef` | "40.000" beside 60 gave 100 % |
| 4 | A box of the terms (name, kind, figure, days) forgets its sentence as it changes; the sum's sentence goes with any share, and with a payment added or removed. Only the box of the last press is read out. | `1d3e683ef` | the old sentence stood under the share put right, the sum's under another |
| 5 | The most leads of a converter: anything that is no whole number is told so, and the sentence goes as one types. The score rules had the same silence for "five" and "₹5" and say it too. Every other user of `commaWords()` has a sentence of its own to fall back on (read one by one). | `1d3e683ef` | nothing was said of "₹1,200" |
| 6 | The lead's facts and the sizing stop before anything is sent when a box holds no number, and say "Write a number, such as 1200 or 7.5." or, of a depth, a bill and a roof, "Write a whole number, such as 7 or 8." A bill may carry its ₹. | `1d3e683ef` | "7.5 kW" was sent, with no sentence at the box |
| 7 | `commaProblem()` knows 1,250,000 and 125,000: "Write 1250000, without commas.", on the phone and in files too. Of what is counted whole, "7,5" is asked for as a whole number. Both copies are equal. | `1d3e683ef` | the rule's table and the box of a dealer's days |
| 8 | `useSentCommas()` gives the first wrong box of the last press `role="alert"`, drawn anew at each press. | `1d3e683ef` | no alert on the page |
| 9 | Not here: put on `feat/vs-customers` by the agent of that lane, and in with the second merge. | | |
| 10 | A line each in `comma-boxes.test.tsx`: the terms' share and amount first, a month's stock, an incentive's amount, a loan's two amounts, a price sheet's box, a vendor quote's rate and smallest order, a site check, a checklist's range, a target; on the phone a checklist's sentence. A credit note's new form (`claim-forms.test.tsx`, from the returns) tries "1,5" itself, with its own sentence. | `84c3a6b5d` | the sentences taken out: see "Where it stands" |
| 11 | `LEAVING` is gone; a `filter` before a `join('')` is seen; the phone's `app` folder is read. Without `LEAVING` the guard found one more, in `use-say-earlier.ts`, which `join/two` had just mended. | `1d3e683ef` | the two planted filters passed, and `expenses.tsx` was not read |
| 12 | The help says what the boxes do: most take thousands' commas, any other comma is not saved and is asked for again, and a number without commas is taken everywhere. The load on the bill and the load they allow name the number. `feat/vs-sales` does read both builders by the rule. | `84c3a6b5d`, `1d3e683ef` | "such as 3 or 5.5" of "1,5" |
| 13 | Digits by a pattern in the facts, the days of a payment, the phone's numbers and what it reads back, and the records of a breach, where an emptied box was saved as 0. | `1d3e683ef` | "0x10" was 16, "1e3" 1000, "0x1F" 31 days |
| 14 | A website's lead: a number followed by a space or comma and a digit, or that begins with its point (".5 HP" was 5), is left out. | `1d3e683ef` | "1, 200 ft" was 1 |
| 15 | `comma-readers.test.ts` went into `typed-commas.test.ts`; the double line is out. | `84c3a6b5d`, `1d3e683ef` | |

**Decisions the ruling did not settle**
1. Workbooks are held to finding 1 as well: a CSV cut by its commas, opened and saved in Excel, holds the same wrong figures.
2. "No heading 1" and its like are reserved: a file that has such a heading is read as one of these downloads.
3. Boxes that take no comma at all (a referral's commission, a parcel's weight, a tax rate and its shares, a leave's days, a vendor's days, a shift's minutes) are as they were, and the help no longer says otherwise.

**What finding 1 cannot see.** A cut row that still fits under the headings, because its last cells were left out (`H,A1,SKU,7,5,100` under six headings, the last one Notes), looks like any other row. So does one under a heading row that was itself cut (`Price, per unit` without quotes is two headings). Nothing in the file tells them apart; the check's list of rows, read before they are added, is what is left.

**Where it stands** (25-12-2026, 16:50 UTC)
- Every finding the ruling names has its mend committed and pushed; 2 and 9 came with the joins. The sentences of finding 10 were taken out together: 12 web tests and the phone's one failed, one for each box.
- Green: typecheck of all five workspaces; the web units near the mends; format; copy lint; the build.
- `js-budget`: 11 pages over, all by what `join/two` weighed; against the customers' lane's newer build this branch adds 0.13 kB to `/targets` (188.9 of 189 there) and nothing to `/inbox`.
- Journeys, first turn (imports, handover, finance, lead-sources; three screens): 114 passed, 9 failed. The imports step's expectation is mended; the rest are not this branch's (a tele-caller's list has no number to press; the proforma and one lead source ran out of time) and are run again.
- Not run: the second turn (converting, pipelines, privacy, subsidy), whole lint, the whole unit suites, the Postgres suites after the second merge.

## Review
**Reviewed 25-12-2026, seat 8's cloud VM, by a seat that built none of it.** Read and run at two commits of `join/two`: `d883ece27` (this branch's own join) and `ccf86e5b8` (after `feat/vs-leads`). My probes of the readers, seven web forms, the files and the phone gave the same answers, line for line, at both, so each finding stands at both unless it says otherwise. Lines are those of `d883ece27`; where `ccf86e5b8` differs it follows after a stroke. Postgres (54333) was used at `ccf86e5b8` only.

**In short.** The rule itself holds: in 43 spellings over 27 readers of the website, 24 over the phone's, and a CSV and a workbook down to `stock_movements`, no reader that uses it took a comma for something else, and what was typed stayed in every box tried. Two ways to save a number nobody meant remain, both older than this slice: a file whose comma is not in quotes (1), and a line of a return that is dropped (2). Payment terms save nothing wrong; two things there need mending (3, 4).

### Findings

| No. | Weight | Seen | Where | From |
|---|---|---|---|---|
| 1 | high | confirmed, to Postgres | `packages/domain/src/imports/parse.ts:395` | before |
| 2 | high | confirmed | `components/returns/return-form.tsx:46`, `log-leftovers-form.tsx:52` | before |
| 3 | medium (high by the lead's rule) | confirmed | `screens/finance.ts:58` | before |
| 4 | medium | confirmed | `components/finance/terms-editor.tsx:169` | the join |
| 5 | medium | confirmed | `components/converters/converters-screen.tsx:266`, `:304` | this slice |
| 6 | medium | confirmed, but for what Chromium did before | `sizing/sizing-panel.tsx:84` / `:89`, `leads/qualification-card.tsx:172` / `:197` | this slice |
| 7 | medium | confirmed | `components/screens/use-comma-words.ts:15` | this slice's use of it |
| 8 | medium | confirmed in jsdom, no screen reader used | `components/screens/use-sent-commas.ts:27` | this slice |
| 9 | medium | read only | `components/customers/customer-dialogs.tsx:434` | before |
| 10 | low | confirmed | the tests of the sentences | this slice, and the join for the terms |
| 11 | low | confirmed | `apps/web/src/comma-rule.test.ts:276` | the join, and this slice |
| 12 | low | read only | `apps/web/help/general.md:15` | this slice |
| 13 | low | confirmed | `screens/lead-sources.ts:42`, `terms-editor.tsx:80`, `apps/field/src/typed-number.ts:13` | before |
| 14 | low | confirmed | `packages/domain/src/crm/ingest-map.ts:82` | before |
| 15 | low | read only | two tests of the same readers; a line twice | the join |

**1. A CSV whose comma is not in quotes is read as two cells, and the wrong figures go into stock.** Whoever brings opening stock from a file written by hand or by a simple export. `H,A1,SKU,7,5,100` under five headings is 7 pieces at ₹5; `1,200,80` is 1 piece at ₹200. Both rows are checked as right and are added: in `stock_movements` stood 7.000 at 5.0000 and 1.000 at 200.0000, where 7.5 at 100 and 1,200 at 80 were meant. The rest of the row lands in a made-up "Column 6", and the matching step only says that this column "has no place yet". No table, guard or test of the slice knows it. A file saved by Excel puts the quotes there itself, and one parted by semicolons or tabs is read rightly.
- To see it: the four lines above as `plain.csv`, kind opening stock.
- Smallest fix: in `parseImportFile()`, for a CSV, a row with more filled cells than the heading row names is a problem of that row, never a valid one, with a sentence such as "This row has more parts than the headings. Put a number with a comma in quotes, or write it without commas."

**2. A line of a return or of leftovers whose number is not read is left out without a word.** Whoever records goods coming back. With "7,5" for the cable and 3 for the pipe, Record return sent one line, the pipe; the leftovers form with "1,200" and 3 did the same. Nothing is said at the box, and the cable is never in the return. The run file's table says of these boxes "refused".
- `use-leftovers-dialog.tsx:49` has the same shape (read only).
- Smallest fix: none here. `feat/vs-returns` takes these forms away and its `number-boxes.test.tsx` asks for this very thing (read, not run). Until it is joined the fault is live on `join/two`: do not release without it.

**3. The total of the payment terms reads the boxes by another rule than the save.** `percentTotal()` uses `Number()`, the save `twoDecimals()`. With "40.000", "4e1" or "0x28" beside 60 the page says "The percentages add up to 100 %." in the quiet tone, while the press refuses that box. Nothing wrong is saved, and no comma does it: "37,5" counts as nothing and the total says 60 %. So I weigh it medium, although the lead's rule names it high.
- Smallest fix, one line: `const n = Number(twoDecimals(value) ?? 0);`.

**4. A share put right as asked is told that it is wrong.** An Executive who typed "40,5", read "Write 40.5, with a point." and does so sees, at the first digit, "Enter a percentage above 0 and up to 100, with up to two decimal places.", under a correct 40.5, until the next press. It is an alert, so a screen reader speaks over the typing. `problem()` looks at what stands in the box now, but keeps the reason of the last press. Before the join the old sentence stood there too, but did not change as one typed.
- Smallest fix: forget a box's problem as that box changes: in `change()`, `setWrong((w) => new Map([...w].filter(([k]) => k !== at(id, 'value'))))` when `patch.value` is given. The days and the name have the same stale sentence, from before.

**5. The most leads of a converter: Save does nothing and says nothing.** A team lead who writes "₹1,200", "1, 200" or "1,200 leads". `withoutCommas()` refuses it, `commaWords()` has no words for it (it takes spaces and ₹ out first, and letters are not its matter), and the form returns. No sentence, nothing sent.
- Smallest fix: `error={wrong ? (commaWords(maxOpen, true) ?? t('dialog.maxOpenWrong')) : …}` with one new sentence, and the same for what is `NaN` ("1 200", "abc"), which goes to the server now.

**6. The boxes that were `type="number"` now take letters and signs, and what is said of them helps nobody.** A caller who pastes "₹1,800" as the monthly bill, or types "1 800" or "7.5 kW", reads "Some details are missing or incorrect. Please check and try again." The schema of facts and sizings names no sentence, and a sizing leaves the unread number out, so the server hears of a missing one. What was typed stays and nothing is saved. Before this slice Chromium did not let the sign or the letter into the box (from knowledge of the browser, not run).
- Smallest fix: when a box is not empty and its reader gives no number, say "Enter a number, such as 1200 or 7.5." before anything is sent. Take ₹ off the bill, as `moneyFromTyped()` does.

**7. Of a number counted whole, "Write the number without commas." can be followed to the letter into the wrong number.** "7,5" becomes 75 and "40,5" becomes 405, which the box then saves. It is said of a depth, a bill, a roof, points, the most leads, a dealer's days, and in a file of months and days. It names no number either; nor does it for "1,250,000", where only 1250000 can be meant.
- Smallest fix: for `whole` with a `withPoint`, a sentence of its own: "Write a whole number, such as 7 or 8."; and `withPoint`'s fellow for `1,250,000`: "Write 1250000, without commas."

**8. The comma's sentence is not read out in the forms that use `useSentCommas()`.** `Field` shows an error as plain text, and a server's refusal is an alert only because `FieldFailureSentence` makes it one. In the sizing and the facts the keyboard goes to the box before the sentence is drawn: as the focus came, the box was described by nothing. Whoever presses Enter in that box already has the focus there, and hears nothing at all. In the terms it is right (`role="alert"` on the first).
- The sentence is tied to the box by `aria-describedby`, so it is heard on coming back to it.
- Smallest fix: `said()` gives `<span role="alert">` for the first box of the last press.

**9. A customer's site with one of its two place boxes empty is saved at 0.** Latitude "28.6" with no longitude gives `{ lat: 28.6, lng: 0 }`, which the schema takes: a place in the sea off Africa. It has nothing to do with a comma, but it is a number nobody typed. "28,6" is refused.
- Smallest fix: send `Number.NaN` for the empty one of the two, or ask for both.

**10. Thirteen faults no unit test catches.** With all of them planted together at `ccf86e5b8` the whole unit suite of `web` still passed (510 files, 5,417 tests). Twelve are the comma's sentence taken away, so that the box says its general sentence again: the terms' own, joined by hand; an agent's limit; the month's stock; an incentive's amount; a warranty credit; a loan's two amounts; the price sheet's box; a vendor quote's rate; a site check; a checklist's range; a target. The other is in 11. The price sheet's box has a step in the journey `price-master`. On the phone a checklist's sentence is as bare: its whole suite passed without it.
- Smallest fix: `comma-boxes.test.tsx` has one line per box; add these to it, the terms first.

**11. What the guard does not know.**
- `LEAVING` still lets `stock-counts.ts` take commas out, though `feat/vs-stock` is joined and the line is gone. The run file asked the joiner to remove it. With the old reader planted back the guard passed; only the readers' test failed.
- `[...value].filter((c) => c !== ',').join('')` in `percentTotal()` passed the guard and every other test tried. The report names only `new RegExp()` and imported patterns as unseen.
- It reads `src` folders only, so not the phone's pages in `apps/field/app` (347 lines, no reader there today).
- Smallest fix: take `LEAVING` out; count a `filter` before a `join`; add `app` to `SOURCES`.

**12. The help promises more than the boxes do.** "Commas are for thousands only, such as 1,200 … the box says how to write it." The boxes of the way **N** take no comma at all: a quote's and a direct order's quantity say "Choose an item and a quantity on every line." of "1,200", where both were given, and a referral's commission gives the server's general sentence. `feat/vs-sales` reads the two builders by the rule (read only). Still with nobody: the commission, a parcel's weight, a tax rate and its shares, a kind of leave's days, a vendor's days, a shift's minutes, the records of a breach.
- `projects/details-form.tsx:203` reads by the rule, but says "such as 3 or 5.5" where its neighbours name the number.

**13. `Number()` takes "0x10" as 16 and "1e3" as 1000** in the facts of a lead, the days of a payment ("0x1F" was sent as 31) and the phone's survey and checklist. Nobody types it by chance. Smallest fix: the pattern `measurement()` already has.

**14. A website's lead still guesses at a comma with a space.** "1, 200 ft" is 1, "7 , 5 HP" is 7 and "1 200" is 1, though the comment says "not guessed". Smallest fix: leave out a number followed by a space or comma and another digit.

**15. Left by the join.** `comma-readers.test.ts` and `typed-commas.test.ts` try nearly the same readers; keep one. `packages/contracts/src/index.ts` has `export * from './changed-meanwhile'` twice (harmless).

### Checked and right
- **Payment terms:** "1,5", "7,50", "1.200,50", "37,5", "40,0" and "1,00" are refused at the box with the number to write; "1,25,000" is sent as 125000.00 and "1,200.50" as 1200.50; "₹ 1,200", "1 200", "-1,200" and Devanagari digits are refused with "such as 25000 or 25000.50". What was typed stays, the box is focused and the sentence read out.
- **The lead's facts and the sizing at `ccf86e5b8`:** both are text boxes with the comma's words again after the hand join; `type="number"` planted there is caught twice, and the stop taken out is caught. **Add a lead and Walk-in** hold no number but a PIN code and a phone, and take none by this rule. No box of Calling, Converting or a lead's page takes another.
- **The readers:** all seven spellings of the table do what its last row says. A no-break space round a number is taken off; between thousands it is refused, but in a cost's quantity, a site check and a vendor's rate or smallest order, where "1 200" is 1200, as meant.
- **Files:** a real 7.5 in a workbook, shown any way, is 7.5; the text "7,5", also in rich text, "1.200,50", "1,5" and "7,50" are rows to correct that name the field; a formula's 7.5 is 7.5; "₹1,200", "1 200" and Devanagari digits are "not right". With semicolons "7,5" is a row to correct and "1,200" is 1200.
- **The phone:** the same rule and the same sentence; a refused box sends nothing. Of an older app's waiting saves, "1,200" kept as 1.2 stays unsaved and is 1200, the others count as saved, and a claim of "1,250,000" is asked for again.
- **The join's own settlements:** `en.json` gained this slice's two sentences and lost nothing (compared key by key); the two copies of the rule are equal; `comma_unclear` and `gstin_invalid` both stand; the claim and credit forms hold both sides.
- **Suites at `ccf86e5b8`, all passing:** the domain's opening stock and vendors on Postgres (29), the phone's whole unit suite, the tests of `src/imports` and of the lead's map, and the web tests near these forms. `tests/typed-commas.test.ts` failed 3 of 6 there, since a price is now sent with what its page showed; `bed1f27f3` on `join/two` mends it (seen, not run).

### Faults planted, one at a time, each put back
Web and domain against the tests near them, the phone against its whole suite; with nothing planted all passed.

| Fault | Caught by |
|---|---|
| `percentTotal()` with `replaceAll(',', '')`; `twoDecimals()` by `match` and `join`; `type="number"` in the kit and on the facts; `replace` in a query | the guard |
| the old reader of a counted quantity; a money reader by `filter` | the readers' tests, not the guard |
| the rule loosened in both copies; one copy changed | the rule's own tests |
| the stop taken out of the facts, the sizing and the score rules; the sentence of a converter and of an expense | `comma-kept.test.tsx`, `claim-editor.test.tsx` |
| the sentence of a dealer's limit, days and dues, a set price, a cost's quantity, a curve and a kit | `comma-boxes.test.tsx` |
| the phone reading the first comma as a point, forgetting an older app's save, and a spend without its sentence | the phone's tests |
| a vendor's days not asked; `comma_unclear` as `invalid`; a lead's comma taken out | the domain's tests |
| `percentTotal()` by `filter`; the twelve sentences of 10; a checklist's sentence on the phone | **nothing** |

### Not run
- The journeys: I cannot sign in here. I read the comma steps in `customers`, `lead-sources`, `handover`, `dealer-credit`, `expenses` and `price-master`; they check what the box says and that the text stays, and would fail if either went.
- Chromium, a phone, a screen reader, the pictures, `js-budget`, the build, lint and typecheck; the whole security suites; anything on Postgres at `d883ece27`.
- The forms of a dealer's credit, a loan, a warranty claim, a target, an agent's limit, a price list, an incentive and a month's stock were read, and their readers run, but I did not mount them.
