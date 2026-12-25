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

### Every number a person can type or bring (written first, 25-12-2026, cloud seat)
What each does today was run, not guessed: the functions themselves over the seven spellings and the edges, and an `<input type="number">` in the journeys' own Chromium, typed and pasted, in four languages. Each place does one of these; the edge column holds what differs most.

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


## Review
