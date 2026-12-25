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
| `projects.subsidy.gate.approve` | `seen { submittedAt }`: which sending of the papers the page showed | `seen` is required; line in `ASKS`. The command's side is part two's. Papers sent back are the state machine's to refuse, so `projects.subsidy.gate.reject` stays as it is |
| `documents.request.create` | `seen { requirementKeys }`: every paper of the step not filed yet, not the customer's alone, since that is what the command compares | Stays optional and stands in `ALSO_WITHOUT_A_PAGE` (an assistant's draft); line in `ASKS`. The question always sends it |
| `crm.commission_rule.set` | `seen { openRule }`: the rule still going of the partner chosen, or none | Added by the lead on 25-12-2026. `seen` is required; line in `ASKS` |

Step 4 of the brief says that a price change already names its list's version and day. In the code it did not: it sent the list, the price, the reason and `draftOnly`. So nothing is asked for twice now.

**Names.** Who changed a project's people or details, and whom, is named only when they have a role in a company of the request (`peopleOfCompanies()`), by one read for the page and the command (`projectPeople()`). When two people changed what the page showed, nobody is named, since the trail's answer has no order. The audit trail keeps the people of `seen` by their ids alone.

**On the screens.** The typed list says under its row what a colleague set meanwhile, from what to what, keeps what was typed, and the next Enter saves. Set a price and the two project forms use the shared box (`ChangedFacts`), which takes the keyboard. In the project forms a box nobody typed in shows what stands now; whom a colleague put on or took off stays so, beside the ticks made here.

The answer to an approval is read again behind the notice, so the load, the papers and who sent them are the new ones, while the day and the load typed stay. Papers sent again without a load can only be recorded as sent back. The question before a WhatsApp message names the papers missing now, and says so when none of them is the customer's any more. The form of a commission rule says the rule still going, as it was read and as it is, for the partner chosen and no other.

`packages/domain/src/command/changed-meanwhile.ts` and its contract are used by no command of the projects' people or details now. They stay: the settings use them, and the lead counts what those send under `opened` or `shown` as `seen`.

**A typed price goes over another only on a press.** The journey found that leaving the box saved it, so whoever was told of a colleague's price and then went elsewhere wrote over it. Now only Enter, Try again or another price typed does. And a price set while the person typed over the one being saved is asked about at the next save, since the box had said nothing of it. Both have a test that fails without the mend. The journey's accessibility check also found that Try again was announced by other words than those on it; the words are mended.

**A paper two steps ask for.** The Papers tab lists it once, under the first of them, while an ask for the later step names it too. The question there left it out, and with `seen` the first press would have been refused for a change nobody made. The tab now has each step's own papers (`missingOf` of `ProjectPapersDto`, from the read it made already), so the question names what is asked for. No company has such a paper as seeded; an Executive can set one.

### The merges

- `feat/vs-areas` (cec0396fa): two conflicts, `as-read-list.test.ts` and `projects.test.ts`; both sides stand.
- `join/two`, in place of `fix/fu-as-read-b`, as the lead asked (63d02f57e, and once more at 9dd39ff2c, which holds `fix/fu-chance-tests`): conflicts in `subsidy.test.ts` and `price-lists.test.ts` alone. Clashes no conflict showed, all in part two's tests: the approval's test sent `shown`, the commission's changes sent nothing, and the papers' project had no step for the new Papers tab to stand at.
- `as-read-waits.test.ts` still stands beside `as-read-list.test.ts` in `join/two`. The three lines of this slice are taken out of both; the rest of the file goes as its own words say, line by line with the areas.

### Files

- Contracts: `commands/pricing/set-price.ts`, `commands/pricing/price-lists.ts`, `commands/sales`, `commands/catalogue`, `projects/projects.ts`, `projects/subsidy.ts`, `projects/waiting.ts`.
- Commands and reads: `commands/pricing`, `commands/catalogue`, `commands/sales`, `commands/projects/assign-project.ts`, `project-shared.ts`, `subsidy-flow.ts`, `queries/projects/project-people.ts` (new), `project-staff.ts`; the list `command/as-read-list.test.ts`.
- Web: `components/pricing/use-typed-prices.ts`, `set-price.tsx`, `sheet-actions.tsx`; `components/projects/use-project-form.ts`, `details-form.tsx`, `people-form.tsx` and their two pages; `changed-meanwhile.tsx` is gone; `answer-form.tsx`, `ask-papers.tsx` and where it stands; `components/pipelines/commission-dialog.tsx`; `messages/en.json`.
- Callers that now send what stands: the demonstration data, `tools/load/seed/fixtures.ts`, three set-ups of the journeys and `apps/web/tests/actions.test.ts`.

### Tests

- Two people on two connections, both orders, a refused press that writes nothing (`expectHeldToPage`): five cases of `pricing.price.set` in `as-read-prices.test.ts`; the people of a project (3 cases) in `projects.test.ts`; the details (2) in `subsidy.test.ts`. The other prices' commands have theirs from part one.
- An approval and a commission rule have the same test from part two. An ask for papers has the press after the change from part two, and here the other order: a press that meets a paper being taken off asks for those its page showed and does not wait, as if it had come first.
- Seen to fail without the check: `pricing.price.set` 4, the people 2, the details 1; without the turn by name, 1 (two first prices at once).
- `tests/as-shown.ts` (new) fills `seen` as the page would show it, for the tests that are about something else.
- Web: three new cases of the typed list, one of the single price, and the two project forms (what changed is said and takes the keyboard, what was typed stays, the next press passes); the same of the answer to an approval (2), the ask for papers (`ask-papers.test.tsx`, 2) and the commission rule (`commission-dialog.test.tsx`, 2).
- Journeys: `price-master.spec.ts`, "as two Executives on one price list"; `subsidy.spec.ts`, "as the Project Manager while the General Manager has the same forms open". Neither takes a picture.

### Reads

`projectPeople()` is two reads (`EXPLAIN (ANALYZE)`, 3,080 assignments made for it and rolled back): the people of one project through `project_assignments_person_unique`, 77 rows in 0.09 ms; their names in 0.09 ms, where the planner reads the small tables whole (291 people, 59 roles) and takes `principals_pkey` and `user_entity_roles_user_entity_key` when it may not.

### For the lead

1. **A question: one line of `.github/workflows/ci.yml`.** The load seed (`tools/load/seed/fixtures.ts`) reads the draft with `readPriceSheet` before it approves it, since `pricing.list.approve` asks for what the page showed. So its changes should run the load harness in CI, and `LOAD_PATHS` has to name the file. The line

   `^packages/domain/src/queries/(files/file-queries|org/list-entities|platform/outbox-health|pricing/(list-prices|price-tiers))\.ts$`

   would become

   `^packages/domain/src/queries/(files/file-queries|org/list-entities|platform/outbox-health|pricing/(list-prices|price-sheet|price-tiers))\.ts$`

   A builder may not touch the workflows. Until the line is there, `apps/web/e2e/support/ci-journeys.test.ts` ("the load harness in CI: runs for every file of the app its seed imports") stays red on this branch. The pull request then needs `checks-ok`, as `feat/vs-areas` does already for `js-budget.json`. May I add it, or will you?

2. **`/procurement/orders/[id]/edit` is 0.1 kB over its limit on `join/two` itself**, so `js-budget` fails there too. It is for purchasing's slice to mend.

### Checks

On e07396226 and, for what changed after it, on 3c5eae298, in the cloud VM of seat 9.

- `pnpm test:security` on a new database (e07396226): the db suite 4,044 passed; the domain suite 4,644 passed and 3 failed, each a test of part two that the joins had left behind (under "The merges"). They are mended, and their files run again with `project-handover` and `project-board`: 154 passed. The failure kept the web suite from starting; run by itself on 3c5eae298: 1,067 passed, 3 skipped.
- Unit tests: contracts 398, db 259, domain 4,839, ui 307 passed; web, on 3ef94cbcc, 4,573 passed, 1 skipped, 1 failed (`ci-journeys.test.ts`, point 1 above).
- Typecheck and `format:check`, `copy-lint`: green. `db:generate` and `db:docs`: no change.
- Build: passed. `js-budget`: `/home` 183.9 kB of 185. One page is over, `/procurement/orders/[id]/edit`, 188.1 kB of 188: the same 188.1 on `join/two` alone (9dd39ff2c, built and measured in a worktree of its own), so purchasing's and not this slice's. No limit is raised.
- Whole-repository lint: green. Build, `js-budget`, typecheck, lint, `format:check` and `copy-lint` ran again after the last change of the code, with the same results.
- Journeys, on a new database seeded once, retries off, 13 files: `price-master`, `subsidy`, `catalogue`, `dealer-credit`, `projects`, `document-collection`, `discom-packs`, `pipelines`, `project-handover`, `orders`, `orders-without-prices`, `finance`, `qc-costs`. In each of desktop light, dark and phone: 107 passed, 1 failed, always the new price journey. `price-master` then ran whole on the final build and passed, 34 of 34 (its sign-ins included) in each of the three. What its failures were:
  - light: the words of Try again (mended in the app);
  - dark: leaving the box saved the price over a colleague's (mended in the app);
  - phone: the journey waited for a sentence that the band "Arvind Mehta approved this list" replaces at once. It now waits for the band, that the keyboard is there, and that it names the price not saved. It also takes an earlier day at a second attempt, since a draft begins with the prices of the approved list before it.
- The other 12 files ran once in each project, on the builds before those two mends, which touch the price box, one sentence and nothing else.
- The full suite did not run again in one piece after the three tests were mended; nothing of the database, the domain or the contracts changed since the web suite on 3c5eae298.
- The look, at 1280, 400 and 320 px, light and dark, each form as a refused save leaves it: a price typed on the list, Set a price, an item, a pump's curve, a kit, a dealer's limit and days, a project's details, its people, the answer to an approval, the ask for papers, a commission rule. A script that is not in the branch gave the page the refusal, so the server took no part in it; what the server answers is the journeys' and the suites' to prove. What was typed stays, the notice says what stood and what stands, nothing is wider than the screen, and the accessibility check of each passes. Nothing had to be changed.
- Pictures: these runs did not compare them (`--ignore-snapshots`; only the Linux image can) and wrote none, and `git status` is clean. No form of this slice changes at rest and the new journeys take none, so I expect none to be made; the lead's run in the Linux image is what proves it, first of all `price-master`, `subsidy`, `document-collection`, `catalogue`, `dealer-credit` and `pipelines`.

### 25-12-2026, the lead: `fix/fu-as-read-b` is in `join/two`

It stands joined there since 12:16 India time, with the projects' and the settings' newer words (`submittedAt` beside the day and the load of an approval; the papers' `requirementKeys` before the customer's are picked out; `lastDay` in the commission). Take in `origin/join/two` in place of its own branch: it holds `feat/vs-areas` as it goes to `main`, purchasing, and both parts. One line more is this slice's: `crm.commission_rule.set`, whose form does not send `seen` yet (WAITS, `fix/fu-seen-areas`). What the settings already send under `opened` or `shown` counts as `seen` in the list and needs no second name.

## Review

Draft, seat 17 (lane 1108). The suite, the trials of every command and the broken rules are done; the journeys and the browser follow and may change what is said of the screens.

**Run so far**

- `pnpm test:security`, whole, once, on a new database: db 4,044, domain 4,648, web 1,067 passed and 3 skipped, no failure.
- Every command of the table by one script, two people on two connections, the first change still open when the second presses: 12 of 12 refuse the press made on an older reading once the first is committed, let it through when it is taken back, write nothing on a refusal (every table counted and hashed), keep the record as the colleague left it, tell what the page then shows and by whom, and answer a repeat with its key alike without a second row. Eleven wait for the open change; the ask for papers does not, as the slice says.
- Every command as thirteen roles, one company of several, another company, without the reads and without the price's: who may not press is told nothing. No refusal carries a cost, and a price goes only to who reads prices.
- 40 people typing one first price at once: one saved, 39 told, no deadlock. 75 presses of prices, approvals, withdrawals and new lists crossed on two lists: no deadlock. A typed price takes 11 ms on this machine.
- 41 rules broken one at a time in the commands and the pages: 33 fail a test. The rest are weighed below.

**Not caught by a test, so far**

- `projectChangedBy()` naming one of two people who changed a project (`packages/domain/src/commands/projects/project-shared.ts`): the slice's own rule, "nobody where more than one did", has no test.
- `SetPrice` keeping what it was told of one list for another, and reading the page again after closing.
- `AnswerForm` taking the page's newer sending as read in place of the one it was opened with.

**Seen in the browser, two people at once, to be mended**

- Set a price, a press whose answer is lost, a colleague's price meanwhile, the press again: the colleague's price is written over with no notice and no name. The page's live price is sent as read (`apps/web/src/components/pricing/set-price.tsx`, `useAsRead` on `list?.price`). With nobody else about, the same press again is saved a second time under a new key.
- The typed list with one row in sight, or its last row: Enter twice 60 to 300 ms apart, or Enter held down, writes over a colleague's price before anybody could read that it was there (`apps/web/src/components/pricing/price-box.tsx`).

The other forms (an item, a kit, a commission rule, a dealer's terms, a project's details, the ask for papers) keep what was typed, name who and what, take the focus, and pass at the next press; a lost answer there is refused with the notice as it should be. The curve, the people and the answer follow. The journeys of the price master and the subsidy pass, 61 of 61.
