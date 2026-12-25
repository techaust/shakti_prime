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

### 25-12-2026, 20:33, the lead: the review ruled; seat 17 mends it

Every table counted and hashed after a refused press: thank you. 1 and 2 hold `main` up, not `join/two`. Seat 17 builds all six on this branch after one merge of `origin/join/two`:
- **1:** what a form was opened with is what it sends, here as in every other form; a page read again behind it is told as a change, by name. The press again after a lost answer goes with its first key and its first reading, so that it is one save. If `record-watch` of `feat/vs-sales` (in `join/two`) fits the lists of prices, use it.
- **2:** no repeated Enter, and none in the first second after a refusal; tested both ways. Look at the other boxes that save by Enter (a count, a target, a pick).
- **3, 4:** the cases. **5:** "Sent again". **6:** `submittedAt` for the return of papers too; its line moves from SAFE to ASKS.
`report: fu-seen-areas mends`. No limit is raised.

### 25-12-2026, seat 17 (lane 1204): the mends after the review

**The merge.** One merge commit, 1271ac48a, of `origin/join/two` at 2c61ee8cf. `join/two` held this branch already but for its run file, so no file conflicted and the merged tree is `join/two`'s, with this document. The line for `LOAD_PATHS` is in it (`price-sheet` in `ci.yml`). `fix/fu-seen-buying` is not in it: `tests/as-shown.ts` stays here, and whoever comes second keeps one.

**What was built**

1. **Set a price** (`set-price.tsx`) keeps the lists as the form was opened. A page read again behind it changes nothing it says or sends: a colleague's price is refused and told by name, and the press after a lost answer goes with its first key and first reading, so it is one save. `record-watch` was looked at and not used: it closes the question and looks for the press, and then says in one sentence what the one record of the page is now. This form has several lists, stays open with the price and the reason typed, and has to say one price as read and as it is, which the shared notice does.
2. **The typed list** (`price-box.tsx`, `use-typed-prices.ts`): an Enter held down counts for nothing, nor does one in the first second after the box said that a colleague changed the price. Typing on within that second takes the words away unread, so the next press is told again. *Try again* answers a pointer at once, but not the second click of a double click. The other boxes looked at, none with the same fault, so the rule stands in one place, beside the typed prices:
   - a target (`targets-grid.tsx`): Enter in a box saves nothing; Save is a button, and the keyboard goes to the first refused box;
   - a count (`counting-screen.tsx`): Enter saves, one at a time; the command refuses nothing for another's count and says that it took its place (`inventory.count.record` still stands in WAITS);
   - a pick (`picking-screen.tsx`): Enter saves nothing, a scanner's Enter only takes a code;
   - a step's name (`name-box.tsx`): the settings keep what they were opened on after a refusal, so a second Enter is refused again;
   - every form with `ChangedFacts`: the notice takes the keyboard.
3. **A case for "nobody where two people changed it"** (`subsidy.test.ts`).
4. **The four rules of the pages**, a case each.
5. **"Sent again"** under "Now" where both sendings read alike (`alike` of a fact in `use-as-read.ts`).
6. **`projects.subsidy.gate.reject`** asks for `seen { submittedAt }`, required, compared under the lock by the same function as the approval; its line moved from SAFE to ASKS. Its only caller is the form of the answer. Whoever was told of new papers with one answer may give the other without being told twice.

AGENTS §5, SECURITY and the design system say so in one clause each.

**Decided here, beyond the ruling.** The second click of a double click on *Try again*, and typing on within the first second, are held to the same rule as a second Enter. An answer refused for papers sent again tells it once for both answers. The rule is about a colleague's price alone: after a lost answer an Enter counts at once, since it goes with the first key.

**Tests.** `after-lost.test.tsx` 6 new (the lists change between the two presses, on a draft and on a list in use, with a colleague and with nobody), `price-sheet.test.tsx` 6, `form-boxes.test.tsx` 5, `use-as-read.test.ts` 1, `subsidy.test.ts` 4 (the return beside the approval on two connections in both orders, two returns at once, who may not answer is told nothing, nobody named). 15 rules were taken out one at a time, the lock of the return among them: each fails a test. Two older cases of the typed list and the journey of two Executives now wait the second a person needs to read; what they ask is unchanged.

**Checks.** The code of the app stands since 00795e74c, but for one journey (1c01019b9).

- `pnpm test:security`, whole, once, on the new database `postgres`: db 4,092, domain 5,448, web 1,285 passed, 3 skipped, none failed.
- The whole typecheck, lint (once, unbroken), `format:check`, `copy-lint`: green. `db:docs`: no change. Unit tests: domain 4,935, web 6,171 (1 skipped), contracts 404, ui 309, db 259 and the others passed; `ci-journeys.test.ts` is green, since `join/two` has the line. The journey's file was linted, formatted and typechecked again after its change.
- Build: passed. `js-budget`: `/inbox` 193.1 of 193 kB and `/targets` 189.6 of 189 are over, the figures `fix/fu-web-types` gives for `join/two` before this lane; it has brought them down there since 2c61ee8cf. No limit is raised.
- Journeys `price-master` and `subsidy`, on a new database, retries off, pictures not compared: 46 of 46 in each of light, dark and phone. On the first run dark and phone failed one, the journey of two Executives: it pressed Enter 0.9 s after it was told, so the new rule held it back. It now holds the key down (nothing is saved), waits the second and presses.
- In the browser, on the production build, with a script that is not in the branch. Two Enters 0, 60, 120, 200, 300 and 600 ms apart, and one held 3.5 s: the colleague's 95 stands, and an Enter after it saves 90. *Try again* by pointer 0.3 s after the notice saves; a double click does not. Set a price, lost before the server or after it, on a draft and on a list in use: with a colleague's price, refused, told "What you read ₹100.00, Now ₹95.00" with the name, and saved by the next press; with nobody about, one save and one line in the price history. Where one's own lost price was saved and a colleague's came after it, the first press says that this changed and the second tells by whom. A return and an approval of papers sent again: refused, told "Sent again" within one minute, what was typed stays, and the next press passes.
- The look at 1280, 400 and 320 px, light and dark: the typed list, Set a price on a draft and on a list in use, the return and the approval as a refusal leaves them. Axe finds nothing and nothing is wider than the screen. With the text doubled the page of the answer is 4 to 18 px too wide, less than the review found for the shared top bar.
- Pictures: no form changes at rest and no journey takes a new one, so no Linux picture should change; not run in the Linux image.
- Not run: the journeys of the count, the targets and the picking, since none of those boxes was changed (read, not pressed in the browser).

**Seen, and left as it is**
- The forms of a project's details, its people and a commission rule read their facts from the page as it stands, not as it was opened. Nothing reads those pages again under an open form today, so nothing shows; whoever adds that keeps the opening there too.
- If the last list a person may change is withdrawn just as the page is read again after a lost press, the button of Set a price goes, and the open form with it.

**Where it stands.** Done. The database `postgres` on 54331 holds the suite's rows: make it again before the next journeys. This lane's other databases are dropped.

## Review

Seat 17 (lane 1108), 25-12-2026, of what this slice adds on 9dd39ff2c. **Verdict: not yet. Findings 1 and 2 change first; both are small and in the pages of the prices alone. The twelve commands, their locks, who is told what and the other forms are sound.** The line of `ci.yml` below must also be in before CI can pass.

### Findings

| # | Severity | Where | What is wrong, and how it shows | The fix |
|---|---|---|---|---|
| 1 | High, confirmed in the browser | `apps/web/src/components/pricing/set-price.tsx:120` | Set a price sends the page's live price as read (`list?.price`), not the one the form was opened with (AGENTS §5, step 7; every other form here keeps it). A press whose answer is lost has the page read again behind the form. A colleague had set 95 in place of 100 meanwhile: only the small line under the box went from "It is ₹100.00 on this list now" to "₹95.00"; no notice and no name. The press again saved 90 over the 95. It did the same on the list in use ("Use it for new quotes"), so the price counts for quotes at once. Also, with nobody else about, a press that had gone through while its answer was lost is saved a second time by the press again: what it read is another by then, so its key is new, and the audit trail and the event stand twice (the price history does not). | Keep the lists' states and prices as the form opened (`useState`, as `curve-form.tsx` and `credit-forms.tsx` do), and give `useAsRead` those. A test that gives the form other `lists` between the lost press and the next one: `after-lost.test.tsx` mocks the refresh, so it cannot see this. |
| 2 | Medium, confirmed in the browser; to be mended with 1 | `apps/web/src/components/pricing/price-box.tsx:43` | On the last box of the typed list, or the only one after a search, Enter stays in the box. Enter twice, 60 to 300 ms apart, or held down, saved 90 over a colleague's 95: the first press was refused, and the second counted as the answer to a notice that had stood for a moment or, at 120 ms, was never on the screen. The dialogs guard against this by moving the focus to the notice. In a longer list Enter goes to the next box, and nothing is written over. | Take no Enter that repeats (`event.repeat`), and none for the first second or so after the refusal came; *Try again* stays as it is. A test of both. |
| 3 | Low, confirmed | `packages/domain/src/commands/projects/project-shared.ts:116` | "Nobody where more than one person changed it" is this slice's own decision and has no test: with one of the two named, all 66 tests of the projects and the subsidy pass. | One case: two people change the details, a third is refused and told nobody's name. |
| 4 | Low, confirmed | `set-price.tsx`, `answer-form.tsx`, `use-typed-prices.ts` | Four rules of the pages that no test holds: what was told of one list is not said of another; the page is read again once Set a price closes after a refusal; the approval is of the sending the form was opened on, not of the page's newer one; a lost typed price goes again with what it first read. | A case each beside those that are there. |
| 5 | Low, confirmed | `apps/web/src/components/projects/answer-form.tsx`, "Papers sent" | Papers returned and sent again within one minute read "What you read 25-12-2026 20:12, Now 25-12-2026 20:12": the notice says that something changed and shows the same twice. Rare, and the approval is still held back. | A follow-up: say "Sent again" where both read alike. |
| 6 | Low, plausible | `projects.subsidy.gate.reject`, in `SAFE` | The state machine refuses a return of papers that were returned already, but papers returned and sent again are "submitted" once more, so a return can be recorded on a sending its page did not show. No money and no approval follows, and the papers can be sent again. It is part two's line, not this slice's. | A follow-up: give it `submittedAt`, as the approval has. |

### The commands, each by one script

Two people on two connections, the first change still open when the second presses.

| Command | Waits for the open change | Taken back | Committed | A name | Without `seen` |
|---|---|---|---|---|---|
| `pricing.price.set` (first and later price) | yes | saved | refused, told the price | yes | refused |
| `pricing.list.approve` | yes | saved | refused, told what is not priced and what others set | yes | refused |
| `pricing.list.archive` | yes | saved | refused, told the state | yes | refused |
| `sales.dealer_terms.set` (first and later terms) | yes | saved | refused, told both figures | yes | refused |
| `catalogue.item.update` | yes | saved | refused | yes | passes, for the import, which is so |
| `catalogue.kit.update` | yes | saved | refused | yes | refused |
| `catalogue.pump_curve.set` (first and later curve) | yes | saved | refused | yes | refused |
| `projects.project.assign` | yes | saved | refused | yes | refused |
| `projects.subsidy.application.update` | yes | saved | refused | yes | refused |
| `projects.subsidy.gate.approve` | yes | refused: the papers are back with the sender | refused, told the sending | yes | refused |
| `documents.request.create` | no, as the slice says | sent | sent as its page showed; refused for the next press | none, as decided | passes, for an assistant's draft, which is so |
| `crm.commission_rule.set` | yes | saved | refused, told the open rule | yes | refused |

- Each: an older reading is refused with nobody about; a refused press leaves every table of the schema as it was (counted and hashed; the audit trail alone has its line); the record stays as the colleague left it; what is told is what the page then shows; the press with what was told goes through; the same press with its key again gives the same answer and no row. The ask for papers has one a day, so its repeat is refused as already asked.
- Each as the eleven roles, the assistant, the workers, another company, one of several, and an Executive without the reads or without the prices': whoever may not press is told nothing. A price, a dealer's terms and a commission are told only to who may press and read them; no answer holds a cost or a supplier's rate; the kit and the item tell none. Somebody who may set prices and not read them is refused before anything is compared; no role is so today. An outsider's name is hidden by the command and by the row policy both.
- 40 first prices of one item at once: one saved, 39 told, no deadlock. 75 prices, approvals, withdrawals and new lists crossed on two lists: no deadlock. The order is the same everywhere, the list first, then the item's turn, then the row. A price takes 11 ms here, 200 on one list in turn.

### What the lead asked

- **The builder's decisions.** The turn by name is needed (without it two first prices both save, and a test fails) and safe with an approval, a withdrawal and another list. Nobody still sends `draftOnly` or `shown`; an older page or an open tab that does gets "This page was open since before the system was updated. Load it again, then do this once more", and nothing is saved. Nobody named where two people changed it is right, but see 3. The audit trail of a project's people holds ids alone, and a test holds it so. A paper two steps ask for is named by both asks and stands once on the page. The question before a WhatsApp message names the papers that will be asked for, after the refusal too.
- **Money first.** Leaving the box, coming back and leaving again, *Try again*, typing on while one saves, a slow answer, a second tab of one's own ("You changed it … on another page") and no signal: none writes over a colleague's price on the typed list, but for finding 2. A dealer's limit with no signal at the press and a colleague's terms meanwhile is refused with the notice, and so are a project's details. An approval of papers sent again is refused, keeps the day and the load typed, shows the new load and asks for it. Set a price is finding 1.
- **Callers that are no page.** `/api/v1`, the field app, the voice agent, the Tally connector and the workers use none of the twelve. The import of items and the assistant's ask for papers leave `seen` out and are listed so. The demonstration data, the load seed and the journeys' set-up send what stands.
- **`LOAD_PATHS`: the proposed line is right.** It names `price-sheet.ts` and keeps what the old one named. Until it is there `ci-journeys.test.ts` fails, so CI is red; the change needs `checks-ok`.
- **Meeting `fix/fu-seen-buying`.** Conflicts in six files: `as-read-list.test.ts` (keep both lists of `ASKS`, and drop from `WAITS` the approval and the ask for papers, which this slice brings, and what that branch brings), `answer-form.tsx` and `details-form.tsx` (keep this slice's `seen` and that branch's `loadFromTyped()`: `sanctionedLoadKw: allowed` with `seen`), `subsidy.test.ts` (a press goes through both helpers), `document-collection.test.ts` (this slice's reading, from the page's own `missingOf`) and `subsidy.spec.ts` (the imports). `en.json` merges by itself. The tests' helpers `as-shown.ts` here and `shown-now.ts` with `schedule-shown.ts` there do one thing for other commands: whoever comes second can hang this one's entries in theirs and keep one. No conflict shows, so to be looked at by hand: `use-as-read.ts` and `use-command.ts` are newer there, and new callers of the twelve commands in that branch's tests need `seen` (typecheck finds them).

### The tests' strength

41 rules broken one at a time, in eleven of the commands and seven pages: 33 fail a test. Of the eight that do not, two change nothing (the row's own lock under the turn by name; the company filter the row policy repeats), five are findings 3 and 4, and one is a name shown where a list only came to be in use by its day (`set-price.ts`), too small for a line of its own.

### The screens

Each form as a refused press leaves it, two people at once: a typed price, Set a price, an item, a kit, a curve, a commission rule, a dealer's terms, a project's details and people, the answer, the ask for papers. At 1280, 400 and 320 px, light and dark: axe finds nothing, nothing overlaps or is cut off, the notice takes the focus (the typed list says it beside its box), Enter on it saves nothing, what was typed stays, an untouched box follows the colleague, and the next press goes through. With the text doubled at 320 px the page is up to 29 px too wide: that is the shared top bar and the shared dialog, not this slice.

### Run and not run

- `pnpm test:security`, whole, once, on a new database: db 4,044, domain 4,648, web 1,067 passed, 3 skipped, none failed.
- Journeys on the production build of this branch: `price-master` and `subsidy`, all three projects, 61 of 61, pictures not compared.
- Unit tests of the pages of prices, projects, pipelines, catalogue and sales lists: 300 passed, and `ci-journeys.test.ts` fails as said.
- `js-budget` fails on `/procurement/orders/[id]/edit` alone (188.1 of 188 kB), which is not this slice's.
- Documents: DATABASE, SECURITY and the data dictionary say what the code does.
- Only read, not run: the journeys of the catalogue, dealer credit, pipelines and the ask for papers; the Linux pictures; the whole unit suite, lint and typecheck, which the builder ran.
- The slot's database `postgres` holds the suite's rows, two runs of journeys and this review's archived trial items and lists, and `e2e:seed` now stops there at the sizing agent's suggestion (it passes on a new database): make it again before the next journeys.
