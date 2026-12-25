# fu-hr-mends: what the first whole run of the joined branch showed of People and pay

**Branch:** `fix/fu-hr-mends`, from `join/two`. **Tier B**, small; the lead reads it. **Model:** Opus 5.6 at high.

From the run 51766556416 on `ca380416e` ([its journeys](https://github.com/techaust/shakti_prime/actions/runs/51766556416)):

1. `incentives.spec.ts:31` (dark desktop): the page had **no title** when it was checked ("Document does not have a non-empty title element"). A page without a title for a moment is read out as nothing by a screen reader: find out whether the statement's page sets it late or never, and mend the page before the wait.
2. `margins.spec.ts:207` (phone): "Download file" of a month's statements is not to be seen on the new Incentives page. If it moved under More, the journey follows; it must be there for HR on a phone. The file's header is "Left on" in the journey and "Last day" in the new words: say which is so, in file, page and help alike.
3. `settings-people.spec.ts:233` (light desktop; also in the run before): after *All companies* the person's page does not come back to one company within 30 seconds: `Showing RCREF. Choose a company` is not there. Repeat it ten times; find what it waits for. Not a longer wait unless you can say what for.

Done: the three journeys ten times each in all three widths on your slot, green; `report: fu-hr-mends done`. No limit is raised.

## Report

### 25-12-2026, seat 6 (lane 1169), in a worktree of the cloud VM

**1. The page with no name: it is given in time, and taken off again. Mended for every page.** (`apps/web/src/components/page-name.tsx`, drawn once in `app/providers.tsx`)

- The page was never without its name for long, and never at its opening: the failure is at the journey's first look, on the month's page, just after *Kishan Verma* is typed. The search changes the address, and Next.js 16.5 then draws the whole head of the page afresh: it takes the old name off with the new list, and puts the new one in as a second step. Whatever the page runs between the two finds no name. The wait in `support/axe.ts` had passed on the old name.
- Measured with a watcher on `document.title`, on the production build with the browser slowed six times: empty for 29 ms after a search on Incentives (1 of 4) and 69 ms on Staff (1 of 4), 10 to 19 ms after a filter on Staff (3 of 4). The menu, the tabs, a statement and the way back: none in 4. At a normal speed it is 2 to 4 ms.
- It is not Incentives' own. 195 pages have a `generateMetadata`, and any of them whose address changes in place (a search, a filter) can have it; Staff has it too. So the mend is not in the page.
- Tried and left out: Next.js's own switch for names that come late (`htmlLimitedBots: /.*/`). It gives the name before the page on opening, but the gap after a search stayed (58 ms, 2 of 4).
- Now the last name stands until the new one is there; on another page it is that page's heading, so that Next.js's announcer still reads a new page out.
- Tests: `page-name.test.tsx` (3), and a journey in `incentives.spec.ts`, *the name of the page in the tab*, which brings the answer line by line. Without the mend that journey fails 10 of 10 (light and phone); with it, it is green in all runs below.

**2. Download file is under More on a phone, as the page was meant to be** (`vs-people-hr`, finding 9)

- While a month waits for its confirmation, the bar at a phone's foot is *Confirm the month*'s, and the file is under *More about incentives*; a confirmed month has the button in the bar. On wider screens the button stands beside *Confirm the month*. HR reaches it on a phone: the journey now goes that way, downloads the file, and holds both More and the line of the menu to 44 px at least.
- The journey also names its month, one of the seed that waits, in place of whichever is the newest.
- **"Last day" is so.** The person's page says it, and the day may still be to come, which "Left on" denies (the join in `vs-people-hr`). The month and the statement said it already; the file did not. Now the file's column, and a line in the help of Incentives, say it too. One test in `hr/incentives/page.test.tsx` ties all of them to the word of the person's page.
- The salary sheet had the same two words, "Last day" on the page and "Left on" in its Excel file, so its column is changed with it. Sheets already stored keep their file.

**3. The company that did not come back: the form asked to be saved after it was saved. Mended.** (`users/roles-form.tsx`, `users/invite-form.tsx`)

- As it stands I could not make it fail: 10 of 10 green in light on the production build. With the person's page held for 2 seconds after *Save roles*, it failed the first time and in just the way of the run: *All companies* for good.
- What it waits for never comes. After the answer to Save, the form stands until the person's page has arrived, and still counted its changes as not saved. The journey's look for the person's name is met by the form's own title, "Change roles for …". RCREF chosen then opens *Leave without saving?*; the page arrives, the form goes and takes the question with it, and the choice of company is lost with no word. A person on a slow line meets the same.
- Now what is saved is no longer asked about, the count goes, and a second press on Save sends nothing. *Invite a person* had the same fault and has the same mend. Both forms start afresh when another company is chosen, so that one saved form does not block the next (tried: a second save in All companies is sent).
- The run's traces could not be read: the store they are in is not open to this session. So that the run failed by this is a conclusion from the same line, the same end and the held page, not from its trace.
- Tests: 2 in `roles-form.test.tsx`, both failing without the mend; the journey now holds the person's page for 1.5 seconds after Save every time, so it no longer needs luck to meet it (this form of the journey was not run on the old code; the held page was, by a spec of my own).

| Check, on the last code | Result |
|---|---|
| The three journeys and the new one, ten times each, `--retries=0`, no pictures compared, one lock each: light, dark, phone | 98, 98 and 98 passed (28 of each are the sign-ins; `settings-people:233` goes on from the three before it, so the four ran ten times together, each time with people of its own) |
| `incentives`, `margins`, `settings-people` whole: dark, phone | 42 passed and 4 skipped (for a phone); 46 passed |
| The same with `shell`, `salary-sheet` and `help`: light | 104 passed, 14 skipped, 1 failed (below) |
| Unit tests of `web`, whole; then the touched folders again after two lint mends in tests | 4,954 passed, 1 skipped, 7 failed (below); 213 passed |
| Typecheck of `web`; the whole repository's lint; `format:check`; `copy-lint` | green |
| Build; `js-budget` | green; 199 pages within, no limit raised |

No database, command or list is touched, so there is no new plan of a query and the security suites were not run.

**Not of this lane, for the lead:**
- `procurement/receive-screen.test.tsx`: 7 tests fail, on the start of this branch too. `packages/ui/src/changed-facts.tsx:56` calls `scrollIntoView`, which came with `fix/fu-field-server`, and this test's page has none.
- `shell.spec.ts:1164` (text at twice its size, light) failed once in the whole run and passed 10 of 10 alone. It measures the button once and its icons after, while the bar may still be settling.
- The same form fault as in 3 is, by reading alone, in other forms that open a page after they save: `companies/company-details-form`, `catalogue/item-form` and `kit-form`, `finance/terms-editor` and `month-stock-form`, `hr/employee-form`, `my-work/ask-leave-form`, `expenses/claim-editor`, `projects/use-project-form`, `schedule/use-page-form`, `settings-work/use-setting-form`, `whatsapp-templates/message-form`. `procurement/order-form` and `receive-screen` do it right.
- The copy of a person's own data (`privacyExport`) still heads the staff record's day "Left on".

**Decisions taken:** the name is kept for all pages and not for Incentives alone; the salary sheet's column; *Invite a person*.

**Pictures:** none is committed, and none changes by this lane: no picture shows the file, the help of Incentives, or a form after its save. The month's row and the statement, which the run asked for, are `vs-people-hr`'s.

**Skills:** none loaded; the brief names none.

## Review
