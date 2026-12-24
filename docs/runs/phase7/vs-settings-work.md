# How sales and projects run: stages, call results, lead sources, steps, checklists, papers (vs-settings-work)

| | |
|---|---|
| Branch | `feat/vs-settings-work` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A (confirmed, mark 1): it adds a write, `crm.pipeline.save`. Two reviews |
| Usage | the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted on seat 13 (lane 548), Opus 5.6 at high, 23-12-2026; brought up to date on seat 2 (lane 687), Opus 5.6 at high, 23-12-2026; cut on seat 12 (lane 694), Opus 5.6 at high, 23-12-2026; the early check on seat 16 (lane 826), Opus 5.6 at high, 24-12-2026; the screens and the journeys on seat 12 (lane 864), Opus 5.6 at high, 24-12-2026 |
| State | done: the screens, their journeys and all checks |
| Next step | the first review; the prep makes the pictures; the owner's `checks-ok` for eleven lines of `js-budget.json` |

## Brief
The settings become pages that say what is missing, what waits for a person and what a choice does. Read first, on `main`: `visual-build.md` and `visual-borders.md` (this folder), its *Settled after this page was drafted* included, which **holds where this brief says otherwise**; then the drawing's `pages/setup.js`, `setup.css` and `settings.js` with the lane `setup`'s report (all on `origin/docs/design-proposal`, folder `docs/13-client-packs/design-proposal/`, the report in the phase's run file `design-proposal.md`), and the audit [settings](../../14-reviews/2026-12-ux-audit/settings.md) (findings S1 to S26; those of this slice are S1, S2, S3, S5, S7, S8, S9, S12, S22 and S25).

**How a choice is marked.** "(confirmed, mark 5)" is a choice the lead has confirmed, by its number in the rows *settings* of `visual-borders.md` §2; "border 5" is a row of its §1; "(ruled by the lead, 23-12-2026, answer 5)" is one of the lead's twelve answers to the brief of the whole area; another source is named in words. "(lead to confirm)" is still open, and all of those stand under *For the lead*.

**What this slice is.** Part B of the settings, how sales and projects run: stages, call results, lead sources, steps, checklists, papers. The components are about 3,700 lines, and six addresses are new. The other parts are `vs-settings` (A: company, people, teams and a person's own profile), `vs-settings-systems` (C: what runs by itself) and `vs-settings-people` (the settings of HR). They meet in no folder and can be built side by side; they merge in the order A, B, C (confirmed, mark 2; border 2).

**Needs, merged first.** On `main` at `dbef41625`: `fu-page-weight`, and `fu-sales-truth`, which `vs-shared` stands on. **Not on `main` on 23-12-2026, 15:45 UTC:**

| Slice | What it brings |
|---|---|
| `vs-kit-more` | the fold and a plain table's sorting sign; every other part named below came with `vs-kit`, on `main` since #465 |
| `vs-shell` | the page's header with the way back, badge, actions and More, the count of unsaved changes among them; tabs, the filter row; the settings list |
| `vs-shared` | `openLeadsByStage()` (`queries/crm/open-leads.ts`) |
| `fu-settings-safety` | the one guard, the questions, `useScopedList()` and `ListWait` (rules 4 and 6); it changes files of all three slices of the settings |

The early check needs neither the kit nor the shell (`visual-borders.md` §4, step 1): it starts once `vs-shared` and `fu-settings-safety` are on `main`. The screens wait for the whole table.

Line numbers below are `main`'s at `dbef41625`, under `apps/web/src/` unless the path says otherwise. The slices above move them: find the code again first.

### What vs-shell gives (this slice changes no shell file but for its two lines)
- **The settings list,** `/settings`, from each person's grants (`apps/web/src/menu.ts`, `SETTINGS_GROUPS`; built on `feat/vs-shell`): Company, Sales, Projects, People, Safety, Connections. From 1280 px the list stands at the left of each of these screens; below that the header's way back says **Settings**. Neither is drawn by a page. A page below a listed one gives its own way back.
- **Its lines are the names of the screens.** Each page takes its line's name as its title: Checklists, Papers to collect. The words are the group `settingsList` of `en.json`.
- **Two lines more** (confirmed, mark 3): **Call results and scores** (`/settings/call-results`) and **Referral partners** (`/settings/referrals`), both under `crm.config.write:all`. They have no page yet, so this slice adds them with their pages, and `vs-shell` adds none (border 18; `vs-shell`'s early check, 5.2; ruled by the lead, 23-12-2026, answer 9): the `nav.ts` ids `settings-call-results` and `settings-referrals`, their two lines in `menu.ts`, and a help file each, since every id has one (`help/registry.test.ts:28`). It changes nothing else there.
- **The header of a form:** it holds a record's badge, takes Save and Cancel, counts the unsaved changes, stays in sight on a long page and becomes the bar at the foot of a phone. A pipeline needs it (point 2). `vs-shell` builds it (border 30; ruled by the lead, 23-12-2026, answer 4, who gives it to that slice's next lane), beside its `back`, `badge`, `primary`, `secondary` and `more`.
- **No numbers on the list** (confirmed, mark 4).

### Rules for every screen of the area
The three slices of the settings keep the same ten rules under the same numbers.
1. **Kit parts only.** Each point names its parts; a part that is missing is reported, not built here.
2. **One company per page.** Where a page is one company's, its **page tabs** are the companies the person works in; one company shows no tabs. The page opens at the company chosen at the top, else the first, and the address carries it (`?company=<id>`, as `components/projects/steps-screen.tsx` and `screens/agent-runs.ts` do today) so that Back and a link keep it (S12). A company chosen at the top narrows the request to it, so the first company is that one already (`fu-settings-safety`'s report, point 9): keep its journeys.
3. **Reading and changing are two states.** A page shows its values; one button in the header changes them. No setting saves by itself except a switch that names itself.
4. **One guard, one question.**
   - Unsaved changes are counted in the badge, and leaving asks. The guard is `fu-settings-safety`'s `useLeaveGuard(unsaved)` (`components/screens/use-leave-guard.tsx`), which holds a link, Back, Forward and the closing of the tab; its `ask` is for a choice on the page that would drop the changes, such as another company's tab. What leaves by code calls `askBeforeLeaving()` (`components/screens/unsaved.ts`). No other guard is written or used: `fu-money-confirm`'s `leave-guard.ts` is not for these pages.
   - A question before a serious action is the kit's `Question`. The strong actions that `fu-settings-safety` made ask (its point 5) keep their words, one key for each opening, and Cancel, Escape and the corner button held while the action runs.
5. **Permissions, checks, audit rows and events stay as they are.** The new commands and reads are only those listed under *New in the domain*.
6. **Every state:** each `loading.tsx` uses the kit's shape of its page. The three addresses here without one (S25: pipelines, lead sources, document requirements) and each new page get one. **A list that is read in the browser waits as `fu-settings-safety` has it:** `useScopedList()` holds one company's list at a time, and `ListWait` stands in its place while it is read or after it failed, with Try again; Add and Save are off meanwhile, and nothing of the company before stays. A failed read keeps the page and offers Try again. An empty list has its one button.
7. **Words** go in `en.json` only, by §11. Business lines have one set of names in the whole area: Farmer pumps, Home rooftop solar, Commercial solar projects, Dealers (S22). They are the catalogue's labels; the pipelines' own names in the database are the client's to rename on the page. A page whose message group is not in its line of `i18n/client-namespaces.ts` shows no words; the first of the three slices to merge owns that file's lines and `layout.tsx` of `/settings` and `/admin`, the others add theirs (border 24).
8. **Weight.** `fu-page-weight` set each page's limit about 5 % over its measured size, some 9 kB. Dialogs, editors, charts and More load where they are used. No limit rises. **A new page needs a line of its own in `js-budget.json`** (a page with none fails), and that file is a check, so this slice's pull request needs the owner's `checks-ok`, which is asked for at the pull request (ruled by the lead, 23-12-2026, answer 12).
9. **Help:** the pages under `apps/web/help/` named after a screen of this slice say what the screen now is, and go with it (border 26); *Files owned* lists them.
10. **What cannot be done from here is not offered** (`fu-group-writes`; ADR 0016). The server's answer decides, never a role's name.
    - **A record of the whole group** is changed only while the person acts for every active company: the referral commission, a pipeline, call results or scores shared by all.
    - **A record of one company** is changed while that company is in the request: its steps, checklists, papers.
    - What is left out is said once on the page, in the words of `users.groupNote`: choose All companies at the top, and "If you do not work in every company, ask an Executive who does."

## The screens
The guard, the question, the waiting lists and what is offered from one company are rules 4, 6 and 10; each point's lists and editors take them.

1. **Pipelines and stages** (`/settings/pipelines`; five settings on one page of 5,800 px, S9).
   - Business lines as **page tabs with their open leads**; a table Stage, Needed before a lead moves on, Open leads; the Times as a label-and-value list; **Change this pipeline** in the header. When a company has a pipeline of its own it is a tab beside the shared ones, named with the company.
   - The page reads only its own setting; today it reads six at once (`app/(bos)/settings/pipelines/page.tsx:37`).
2. **Change a pipeline, new page** (`/settings/pipelines/[key]/edit`): names, order, needs and times, saved **once**. Rows with the name on its own line, move up and down as buttons, remove, Add a stage; Won and Lost close the list. The needs open in a small dialog of tick boxes over `RECORDED_STAGE_EXIT_FIELDS`. A stage that cannot be removed says why on the row, not after Save, for what the page can know (protected, first, closing, open leads).
   - **New command `crm.pipeline.save`** (`crm.config.write:all` as the five it joins, and people only). One transaction: it locks the pipeline and its stages as the five commands do, applies names, needs, times, new stages, removed stages and the order, and writes one audit row per changed thing. It **shares the five commands' own checks** by taking them out as functions (`packages/domain/src/commands/crm/pipeline-settings.ts:143`, `:158`, `:172` and `archiveStage`'s refusals), never copying them. It carries the pipeline as the person opened it and refuses with `conflict` when another Executive changed it meanwhile; the page keeps what was typed. A shared pipeline still needs a request for every company, and a company's own one that company (rule 10): where the save would be refused, **Change this pipeline** is not offered and the note says why. (Confirmed: `visual-borders.md` §2, the new commands.)
   - The five commands stay in the registry, since API callers and tests use them (confirmed, mark 11).
   - Save with nothing changed answers "Nothing has changed" (`components/pipelines/pipeline-card.tsx:89` is silent, S8).
3. **Call results and scores, new address** (`/settings/call-results`; confirmed, mark 3). Tabs: Shared by all, then each company. The call results as a read table with the number key a caller presses; the score as a read list; **Change call results** and **Change the score** each open today's editor.
   - **The business line stays.** A list can belong to a company, a business line or both (`packages/domain/src/queries/crm/pipeline-settings.ts:234`); the drawing shows the company alone. Chips below the tabs keep the choice, and the page says which list applies where: "This company uses the shared list" (`dispositionPrecedence()`).
   - "A lead starts at 50" is true (`packages/db/src/schema/opportunities.ts:49`) and is said from that constant, not typed.
4. **Referral partners, new address** (`/settings/referrals`), with the commission rules as its second tab: `referrals-editor.tsx` moved, not changed in what it does. Commission figures nobody has set show as not set.
5. **Lead sources** (`/settings/lead-sources`): company tabs; a table Source, Where its leads go, Last lead, State (Connected, Not finished, Website key off); a row opens the source with its keys. **Add a source** in the header. A source whose questions are not matched is "Not finished", from `mapIsComplete()`.
6. **Steps** (`/settings/project-steps`): company tabs, then per business line a table Step, What it asks for; **Change these steps** opens a page of its own (`/settings/project-steps/edit?company=&line=`) with each name on its own line (the name box is unusable on a phone today, S1; `fu-settings-safety` point 3 mends the row). Publishing asks: "Projects already running keep the steps they have." **The number of them is left out:** counting them needs a new read, and the sentence is enough (confirmed, mark 12).
   - **What the step's line shows, new:** the number of checks in its checklist and of papers asked for. Checklists join by the step's key (`listChecklists` answers by step, `packages/domain/src/queries/projects/qc-queries.ts:100`). Papers belong to fixed steps per kind of installation (`DOCUMENT_STEP_KEYS`, `packages/contracts/src/documents/index.ts:62`), so a step of the client's own never has papers: it says nothing, never "none". Both are existing reads run side by side, one company at a time.
7. **Checklists** (`/settings/checklists`): company tabs and business-line chips; a table Step, What is asked, Last changed; a row opens the checklist's page (`/settings/checklists/edit?company=&line=&step=`) with one row an item, and Save publishes a new version as today. Saving an empty list asks first, since it removes the checklist.
8. **Papers to collect** (`/settings/document-requirements`): company tabs, chips Standard installation and PM Surya Ghar; the papers under each step with Must have or Good to have; the switch "A person looks at every paper before it is filed" with its question (`trial-setting.tsx`).
   - **Add a paper, new page** (`/settings/document-requirements/new`): the step, the paper, must or good. Papers the step has are shown and cannot be chosen, with a link to change them (`requirementsToAdd()` and the command's `mode`, both `fu-settings-safety`'s).
   - **The order stays changeable:** a requirement has a position (`packages/domain/src/queries/documents/documents.ts:127`), which the drawing forgets. The row's More has Move up and Move down: two calls of `documents.requirement.set`, and one that fails leaves the order as the page then reads it again.

### New in the domain
**One write:** `crm.pipeline.save`, as point 2 says.

**No read of its own:** the open leads of each stage come from `openLeadsByStage()` of `vs-shared` (`packages/domain/src/queries/crm/open-leads.ts`), which the leads board uses too. For whether a stage can go, ask it with `states: ['open', 'nurture']`, since leads set aside hold a stage as well. The figure is of the companies the person views, while a removal is refused for any lead in any company (`app.stage_has_open_leads()`), so the refusal still needs its sentence.

**Early check:** before any screen, `crm.pipeline.save` with denied, wrong-company, one-company-on-a-shared-pipeline and happy-path tests; every refusal of the five commands met through it; two Executives at once; a lead moved into a stage while it is removed; all or nothing (a refused removal leaves the new names unsaved); the audit rows; the command in the registry's lists. A property test that the save equals the five commands run in turn is worth its time.

**Journeys:** mend `pipelines` and `lead-sources`, and in the files of others only the steps on these pages: `projects`, `qc-costs` (`vs-projects`), `documents` (`vs-customers`), `settings-safety` (from `fu-settings-safety`). New `settings-pipeline-save.spec.ts` (change three things, save once, a second Executive is told). Pictures of points 1 to 8, each editor on a phone with a long name.

**Files owned:** `app/(bos)/settings/{pipelines,call-results,referrals,lead-sources,project-steps,checklists,document-requirements}/**`; `components/{pipelines,lead-sources}/**`; `components/projects/{steps-screen,checklists-screen}.tsx`; `components/documents/{requirements-screen,trial-setting}.tsx`; `screens/{pipeline-settings,lead-sources}.ts`; `actions/{crm-settings,lead-sources}.ts`; `commands/crm/pipeline-settings.ts`, `queries/crm/pipeline-settings.ts`; its two ids in `nav.ts` and two lines in `menu.ts`; their contracts, tests and `en.json` keys; the help files `settings-{pipelines,lead-sources,project-steps,checklists,document-requirements}.md` and the new `settings-{call-results,referrals}.md`; their lines of `js-budget.json` and `client-namespaces.ts`.

**Do not touch:** `components/documents/flow-choice.tsx` beyond its use (the customer's papers use it, `customer-documents.tsx`); the rest of `components/projects` and `components/documents` (`vs-projects`, `vs-customers`); the leads board and `queries/crm/list-board-leads.ts` (`vs-customers`, border 14); `unownedIngestLeads()` in `actions/lead-sources.ts` (`vs-close` takes it out); any default of `workshop-defaults.ts`.

## Not in this area
| Screen | Where | Why |
|---|---|---|
| Who takes leads (`/converters`) | `vs-customers`, the second part of the leads' brief | no lane drew it; it shares the handover with the leads' screens (confirmed, mark 20) |
| The settings list itself, the menu, theme, Taking new leads and Sign out | `vs-shell` | |
| May a Project Manager read steps, checklists and papers | the owner | open; nothing changes until it is answered (`visual-borders.md` §2) |

## For the lead
**Settled.** The choices the draft had marked are answered by `visual-borders.md` §2, rows *settings*, which the lead confirmed on 23-12-2026: here 1 to 4, 11, 12 and 20, and the new command `crm.pipeline.save`. The lead's answers of 23-12-2026 that concern this slice stand in the text by their numbers: 4, 9 and 12.

**For the lead to know:**
1. **Answer 9 and the borders page.** `visual-borders.md` §2 says of mark 3 "put them in `shell`'s table now"; its border 18 and answer 9 have this slice add the two ids and lines. This file follows the answer.
2. **`fu-group-writes` is not under *Needs*,** as in the old brief: rule 10 quotes its words, and no point here uses its code.

## Review

24-12-2026, seat 2 (lane 913), Opus 5.6 at high. Branch at `e67ec7bfc`, read against `feat/vs-shell`. Nothing but this section was changed.

**Verdict: not yet. One finding blocks (1); it is a small fix.** The new write, `crm.pipeline.save`, is sound: no race, role, company or refusal broke it. What needs work is around it: a move that writes more than a place, and pages that do not say what a change does to the callers.

"Confirmed" means seen here, on the slot's Postgres through the real commands or in the browser on the production build. "Read" means read in the code from end to end.

### Blocks the merge

| # | Severity | Where | What is wrong, and the case | Fix |
|---|---|---|---|---|
| 1 | High, confirmed | `components/documents/paper-more.tsx:41-61`, `screens/papers.ts:37-50` | **Moving a paper puts back somebody else's rule.** A move sends each moved paper whole (must have, accepted kinds, asked for or not), as the page read them. Two tabs: in A, *Property papers* was changed to Good to have and saved. In B, opened before, it was moved up. B said "Property papers has its new place.", and the rule was Must have again. The same through the commands: a rule changed by one Executive was undone by another's move. The rule counts for every project of the company at once, and a paper no longer asked for would come back the same way. The page had no move before this slice. | A move writes places only: let `documents.requirement.set` take a change with `position` alone, or give the order of a step's papers in one command, which also makes a move one transaction. The form has the same fault the other way: `paper-form.tsx:128` sends the place as it was opened, so it should leave it out on a change. A test with a page read before the other's change. |

### Does not block: worth a fix in this round

| # | Severity | Where | What is wrong, and the case | Fix |
|---|---|---|---|---|
| 2 | Medium, confirmed | `components/pipelines/pipeline-form.tsx`, `commands/crm/save-pipeline.ts:190-205`; the rule is in `queries/calls/call-queue.ts:155-156` | **Qualified moved up empties the callers' queue, and the page says nothing.** A caller's queue holds the leads in stages before Qualified. With Qualified moved to the top, a lead in New left its caller's queue, and a lead made after it entered at Qualified and never came into the queue. The form took the two presses with "1 change not saved" and no word. The old page and its command allow it too. | Refuse an order where Qualified is the first open stage. Say beside it: "Callers get the leads in the stages above Qualified." |
| 3 | Medium, confirmed | `components/lead-sources/website-keys.tsx:68-79` | **A key whose answer is lost is on, and nobody has it.** The server made the key and the answer was dropped. The page said "The answer did not arrive. Check your connection and try again.", and showed no key. The next press answered "This form was already sent with different details. Refresh the page and try again." After a reload the key stood in the list, on. | After a failed answer read the list again, use a new form key for the next press, and say: "A key may have been made. If it is in the list, turn it off and make another." |
| 4 | Medium, confirmed | `components/lead-sources/website-keys.tsx:62`, the guard of `source-form.tsx` | **The key shown once goes without a question.** With the key on the page, a click on *Lead sources* left at once, and *Save source* saved and went to the list. Both times the key was gone and still on. | Count a shown key as unsaved work in the page's one guard until "I have copied it" is pressed, and hold the way to the list after Save. |
| 5 | Medium, confirmed | `components/pipelines/outcomes-form.tsx`, `help/settings-call-results.md` | **Changing the call results at noon does not say what callers meet.** A changed name, key or next step makes a new row. A caller who had the lead open pressed the old name and got "This outcome is no longer on the list. Refresh the page and choose again." Nothing wrong was saved, and results nobody touched still save. But neither form nor help says it happens at once, or that open screens must be refreshed. | One sentence in the form: "Callers get the new list at once. A caller with a lead open is asked to refresh the page first." The same in the help. |
| 6 | Medium, confirmed | `en.json:7385` | **Callers are sent to the wrong page.** With no results set up, Calling says "Ask an Executive to add them on the pipelines settings page." They are now under Call results and scores. | One line: "No call results are set up. Ask an Executive to add them in Settings, under Call results and scores." |
| 7 | Low, confirmed | `en.json:341-343, 358, 510`; `commands/crm/set-dispositions.ts:91-101` | The refusals and Calling still say "outcome", the pages "call result". One is untrue as well: *Interested* renamed *Call later* with a new *Interested* added is refused with "Two call outcomes have the same name." No two do: the renamed row keeps the hidden code of its old name. | Use "call result" in those sentences. Give a new row a free code when the one from its name is taken. |
| 8 | Low, confirmed | `components/projects/steps-form.tsx:179-180` | **Handover can be taken out of the steps with no word on it.** The question is the general one. A project without that step can still be finished, but the customer's signature is refused (`handover-sign.ts:52-64`, read). | When Handover goes, add to the question: "The customer cannot sign for the handover in these projects." |
| 9 | Low, read | `components/pipelines/pipeline-form.tsx`, `en.json:7010, 7012` | "From when" is missing for the two times. The hours count for a lead given to a caller from then on; the minutes count at once, for every new lead not yet called, old ones too. The score form does not say before the press that every open lead gets a new score. | One helper sentence each. |
| 10 | Low, confirmed by the slice's own test | `components/pipelines/pipeline-view.tsx` | Seen from one company, "Every company shares this pipeline." stands over the open leads of that company alone, in the tabs too, and nothing says so. | "Open leads of {company}" as the column's name when not every company is in view. |
| 11 | Low, confirmed | `documents.step` in `en.json:13027-13028`, shown by `papers-view.tsx` | The same step is "Site survey" and "Material dispatched" on Project steps and Checklists, and "Survey" and "Dispatch" on Papers to collect. The drawing has the first pair on all three. | Use the names of the other two pages. |
| 12 | Low, confirmed | `components/pipelines/outcomes-form.tsx:145` | At 400 px with the text twice as large, a result's name has 166 px: "Interested", "Not reachable" and the choice beside each are cut. | One column under a width measured in `rem`. |

### Other people's code, found on these pages

| # | Severity | Where | What is wrong, and the case | Fix |
|---|---|---|---|---|
| 13 | Medium, confirmed; stands on `main` | `commands/crm/score-rules.ts:133-146` (`crm.score_rule.set`) | **Two people who save the lead score at the same moment both succeed, and both sets of points stay.** 25 tries of 25: one saved +10, one +20, both were told it is saved, and a lead scored 80. Each waits for the rows the other archives, finds none left, and adds its own. | Lock the scope before reading it (an advisory lock on company and business line, for the transaction). |
| 14 | Medium, confirmed; stands on `main` | `crm.disposition.set`, `crm.score_rule.set`, `projects.template.publish`, `projects.checklist.publish`, `documents.requirement.set` | **Only the pipeline notices that somebody else saved first.** From one opening, A added a result and B renamed another: both were told "saved" and A's was gone. The same with a step and with a checklist. At the very same moment results and steps do refuse one of the two (25 of 25, 20 of 20). | A follow-up: send what was opened and refuse a difference, as `crm.pipeline.save` does. The form shows that refusal already. |

### The website's key
Through the real actions and the website's route, and in the browser. No key is written here or in a picture.

| Question | What came back |
|---|---|
| Where the key itself is after it is made | in no table (every row of every table searched), log line, audit row, stored answer, or list. In the browser: in no storage, address or page source, nor on the page after Back or a reload |
| What is stored | its SHA-256, in `ingest_keys` alone, and its last four characters. The app's two roles may not select the hash; the backup's role can |
| Who makes and turns off | the Executive of that company. General Manager, Accounts, tele-caller, Store Manager and another company's Executive are refused |
| Who reads the list | the page: Executives. The action behind it answers names, last four characters and last use to any role of the company, as on `main`; it holds no key |
| The business line changed | the same key's next lead went to the new line |
| The website disconnected | an enquiry that names no line: refused, 400. **One that names a line is still taken.** The question says so, and the key stands under *Keys without a website* with "For a website that is no longer connected" |
| The website connected again | the old key does not come back to it |
| Turned off | 401 at once, and for good. The website's second key went on working |

### Checked and right
- **`crm.pipeline.save`:** 30 races of two Executives on two connections: one saved, one was told that somebody changed the pipeline, no stage doubled, places 1 to 7. What was typed stays in the form.
- **Taken away:** a stage with leads cannot go. A result, a step or a checklist item that goes stays on what was recorded with it: old rows are archived or kept as versions, and a running project keeps its steps (read, and their tests).
- **Roles:** General Manager, Accounts and tele-caller get "We couldn't find this screen" on 13 addresses, the forms too. An Executive of one company gets their own, the note on what all share, and not found for another company's address. The commands refuse each of them as well.
- **No signal:** the five forms I cut off kept what was typed and said the answer did not arrive (Project steps only as far as its question). The pipeline saved once the signal was back.
- **Keyboard:** the order follows the page, nothing with the focus is hidden, the question opens on *Keep editing*, Escape returns to *Save changes*, and a removed stage hands the focus to the next name.
- **14 screens, seven ways each** (1440 and 400 px light and dark, 320 px, twice the text at 400 and 1280 px): the page never scrolls sideways, every target on a phone is at least 44 px, and axe with WCAG 2.2 AA finds nothing in the five ways at normal size.
- **Read:** `screenAccess()` on every page; reads and writes only through the two doors; no migration; the audit's fields; the documents changed, but for 5 and 6.
- **Tests of the slice:** waiting for the lock; the result follows.

### Beside the drawing
The differences are the ones the report names, and I found no other of weight. Two cost the most: the settings list is not beside the page below 1536 px, and a table is a stack of boxes on a phone. Project steps is 2,079 px long at 400 px; a paper's More has a line of its own. Both parts belong to the frame and the kit, as the report says.

### Scores, against the 10/10 checklist
| Screen | Score | What keeps it from 10 |
|---|---|---|
| Pipelines and stages | 8.5 | 10, the boxes on a phone |
| A pipeline's form | 8 | 2, 9 |
| Call results and scores | 9 | the boxes on a phone |
| Call results, the form | 7.5 | 5, 7, 12, 14 |
| Lead score, the form | 7.5 | 9, 13, 14 |
| Referral partners, commission rules | 9 | nothing of weight |
| Lead sources | 8.5 | a gone website's keys stand among the ones for no website |
| A source and its keys | 7 | 3, 4 |
| Project steps | 8.5 | its length on a phone |
| Its form | 8 | 8, 14 |
| Checklists and their form | 8.5 | 14 |
| Papers to collect | 6.5 | **1**, 11 |
| A paper's form | 8 | the second half of 1 |

The checklist asks for 9. With 1 to 6 done, I would expect every screen but the two long phone lists at 9.

### Not checked
- **The slice's own journeys were not run:** `pipelines`, `settings-pipeline-save`, `lead-sources`, `settings-safety`, `leave-guard`, `documents`, `document-collection`, `projects`, `qc-costs`, `shell`. I read the first four and the changes to the rest, and drove the app with scripts of my own.
- No Linux picture was compared, and none exists yet for the new pages. `js-budget`, Lighthouse, the whole security suite, lint and format were not run; the build passed.
- The plans of the reads at volume are the builder's; I did not repeat them.
- A person who is Executive in one company and General Manager in another was not tried in the browser. The rights on All companies are what all of them share, so such a person finds these pages under one company only (read).
- The field app's queue when a checklist changes while a check is being filled: the server refuses the old list with its own sentence (read), not tried on a phone.
- No screen reader was used.

**This slot's database is used up:** it holds my test leads, sources and turned-around papers, so it needs to be new before any journey runs on it.
