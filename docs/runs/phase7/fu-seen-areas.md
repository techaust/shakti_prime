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

**25-12-2026, seat 9 (lane 1107), in a cloud session's worktree.** Usage: built by seat 9, Opus 5.6 at high, 25-12-2026.

### What each command does now

| Command | What the page sends | What was decided |
|---|---|---|
| `pricing.list.approve`, `pricing.list.archive` | as part one made it | `seen` is required; line in `ASKS` |
| `pricing.price.set` | `seen { state, price }`: the price beside the box, and the state of the list | Takes the place of `draftOnly`, which said the same of the list and nothing of the price. `price_list_not_draft` stays the sentence of a price typed on a draft that was approved meanwhile. Changes of one price take turns by name, since the first price of an item has no row to lock. Whoever may set prices and not read them (no role today) is refused without a word, as the approval does |
| `sales.dealer_terms.set`, `catalogue.kit.update`, `catalogue.pump_curve.set` | as part one made it | `seen` is required; lines in `ASKS` |
| `catalogue.item.update` | as part one made it | Stays optional and stands in `ALSO_WITHOUT_A_PAGE`: the import runs it. The form always sends it |
| `projects.project.assign` | `seen { owner, people }`, each with the name the page gave them | Takes the place of `shown`. The old way drew the page afresh and lost what was typed, and gave no values |
| `projects.subsidy.application.update` | `seen`: the nine details of the form | The same |
| `projects.subsidy.gate.approve`, `documents.request.create` | | Wait for the review of `fix/fu-as-read-b`, which has the commands' side |

Step 4 of the brief says that a price change already names its list's version and day. In the code it did not: it sent the list, the price, the reason and `draftOnly`. So nothing is asked for twice now.

**Names.** Who changed a project's people or details, and whom, is named only when they have a role in a company of the request (`peopleOfCompanies()`), by one read for the page and the command (`projectPeople()`). When two people changed what the page showed, nobody is named, since the trail's answer has no order. The audit trail keeps the people of `seen` by their ids alone.

**On the screens.** The typed list says under its row what a colleague set meanwhile, from what to what, keeps what was typed, and the next Enter saves. Set a price and the two project forms use the shared box (`ChangedFacts`), which takes the keyboard. In the project forms a box nobody typed in shows what stands now; whom a colleague put on or took off stays so, beside the ticks made here.

`packages/domain/src/command/changed-meanwhile.ts` and its contract are used by no command of this branch now. They stay, because `feat/vs-settings-work` has the same files and uses them.

### Files

- Contracts: `commands/pricing/set-price.ts`, `commands/pricing/price-lists.ts`, `commands/sales`, `commands/catalogue`, `projects/projects.ts`, `projects/subsidy.ts`, `projects/waiting.ts`.
- Commands and reads: `commands/pricing`, `commands/catalogue`, `commands/sales`, `commands/projects/assign-project.ts`, `project-shared.ts`, `subsidy-flow.ts`, `queries/projects/project-people.ts` (new), `project-staff.ts`; the list `command/as-read-list.test.ts`.
- Web: `components/pricing/use-typed-prices.ts`, `set-price.tsx`, `sheet-actions.tsx`; `components/projects/use-project-form.ts`, `details-form.tsx`, `people-form.tsx` and their two pages; `changed-meanwhile.tsx` is gone; `messages/en.json`.
- Callers that now send what stands: the demonstration data, `tools/load/seed/fixtures.ts`, three set-ups of the journeys and `apps/web/tests/actions.test.ts`.

### Tests

- Two people on two connections, both orders, a refused press that writes nothing (`expectHeldToPage`): five cases of `pricing.price.set` in `as-read-prices.test.ts`; the people of a project (3 cases) in `projects.test.ts`; the details (2) in `subsidy.test.ts`. The other prices' commands have theirs from part one.
- Seen to fail without the check: `pricing.price.set` 4, the people 2, the details 1; without the turn by name, 1 (two first prices at once).
- `tests/as-shown.ts` (new) fills `seen` as the page would show it, for the tests that are about something else.
- Web: three new cases of the typed list, one of the single price, and the two project forms (what changed is said and takes the keyboard, what was typed stays, the next press passes).
- Journeys: `price-master.spec.ts`, "as two Executives on one price list"; `subsidy.spec.ts`, "as the Project Manager while the General Manager has the same forms open". Neither takes a picture.

### Reads

`projectPeople()` is two reads (`EXPLAIN (ANALYZE)`, 3,080 assignments made for it and rolled back): the people of one project through `project_assignments_person_unique`, 77 rows in 0.09 ms; their names in 0.09 ms, where the planner reads the small tables whole (291 people, 59 roles) and takes `principals_pkey` and `user_entity_roles_user_entity_key` when it may not.

### For the lead

1. **A question: one line of `.github/workflows/ci.yml`.** The load seed (`tools/load/seed/fixtures.ts`) reads the draft with `readPriceSheet` before it approves it, since `pricing.list.approve` asks for what the page showed. So its changes should run the load harness in CI, and `LOAD_PATHS` has to name the file. The line

   `^packages/domain/src/queries/(files/file-queries|org/list-entities|platform/outbox-health|pricing/(list-prices|price-tiers))\.ts$`

   would become

   `^packages/domain/src/queries/(files/file-queries|org/list-entities|platform/outbox-health|pricing/(list-prices|price-sheet|price-tiers))\.ts$`

   A builder may not touch the workflows. Until the line is there, `apps/web/e2e/support/ci-journeys.test.ts` ("the load harness in CI: runs for every file of the app its seed imports") stays red on this branch. The pull request then needs `checks-ok`, as `feat/vs-areas` does already for `js-budget.json`. May I add it, or will you?

### Checks

CHECKS_HERE

### 25-12-2026, the lead: `fix/fu-as-read-b` is in `join/two`

It stands joined there since 12:16 India time, with the projects' and the settings' newer words (`submittedAt` beside the day and the load of an approval; the papers' `requirementKeys` before the customer's are picked out; `lastDay` in the commission). Take in `origin/join/two` in place of its own branch: it holds `feat/vs-areas` as it goes to `main`, purchasing, and both parts. One line more is this slice's: `crm.commission_rule.set`, whose form does not send `seen` yet (WAITS, `fix/fu-seen-areas`). What the settings already send under `opened` or `shown` counts as `seen` in the list and needs no second name.

## Review
