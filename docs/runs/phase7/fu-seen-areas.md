# fu-seen-areas: the prices' and the projects' forms do what they showed

**Slice:** a follow-up of `fix/fu-read-then-done` (parts one and two). **Branch:** `fix/fu-seen-areas`, from `feat/vs-areas`, which holds the erasure, a person who leaves, prices, projects and part one. **Tier:** B, one review by a seat that built none of it. **Model:** Opus 5.6 at high.

## Why

Part one gave each command `seen` and left it optional wherever the area's own screens were still being drawn (`WAITS` in `packages/domain/src/command/as-read-list.test.ts`). The prices' and the projects' screens stand now, so their forms send what they showed, `seen` is required, and each line moves to `ASKS`.

## What to do

1. **Prices and items:** `pricing.list.approve`, `pricing.list.archive`, `pricing.price.set`, `sales.dealer_terms.set`, `catalogue.kit.update`, `catalogue.item.update`, `catalogue.pump_curve.set`.
2. **Projects:** `projects.project.assign`, `projects.subsidy.application.update`, `projects.subsidy.gate.approve`, `documents.request.create`. Part two (`fix/fu-as-read-b`, reported, in review at seat 16) has the commands' side of the last two: read it first, take its branch in when it is reviewed, and write nothing twice.
3. Where a command also runs with no page (an import, an assistant's draft a person approved), it stands in `ALSO_WITHOUT_A_PAGE` and `seen` stays optional there.
4. Look at the prices' own way first: a change already names its list's version and day, and the approval sends the state it showed. One way for one thing: what `seen` says is not asked for twice.
5. AGENTS §5, "What the page showed", is the recipe: the facts, the comparison under the lock, the sentence that says what was and what is, what was typed stays, and who changed it where the page may say so.

## Done when

- Each command above has the test of two people on two connections, in both orders, seen to fail on the code before; the refused press writes nothing.
- The form says what changed, keeps what was typed, and the next press goes through; one journey for prices, one for projects, in three projects.
- No page limit is raised; `js-budget` passes.
- `report: fu-seen-areas done`, with what did not run.

**How this slice runs:** as `docs/runs/phase7/fu-erase-assistants.md` says under that heading.

## Report

## Review
