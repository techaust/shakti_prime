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

## Review
