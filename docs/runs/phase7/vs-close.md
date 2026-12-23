# The last slice of the visual build (vs-close)

| | |
|---|---|
| Branch | `feat/vs-close` on GitHub, opened by the lead from `main` once every slice below has merged; this file was drafted on a branch of its own, from `main` `5500b49a2` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): it moves figures with margins to another page and takes parts out from under every screen; no new read and no new write (the lead confirms it) |
| Usage | brief drafted by seat 3 (lane 596), Opus 5.6 at high, 23-12-2026 |
| State | briefed; every choice confirmed by the lead, 23-12-2026 |
| Next step | the build lane, once every other visual slice is on `main` |

**Contents:** [Brief](#brief) · [What it needs](#what-it-needs) · [What the briefs leave](#what-the-briefs-leave) · [The points](#the-points) · [The script](#the-script) · [Early check](#early-check) · [Files owned](#files-owned) · [Do not touch](#do-not-touch) · [Review checklist](#review-checklist) · [How this slice runs](#how-this-slice-runs) · [Built beside you](#built-beside-you) · [Report](#report) · [Review](#review)

## Brief
Each slice of the visual build left something that could only be done when the others had merged. This one does it: it moves the last figures off Home, takes out the parts and words nothing uses any more, makes one name stand for one screen everywhere, puts the guides right, and then looks once over the whole. After it the visual build is finished. It is border 3 of [the borders page](visual-borders.md#three-small-slices-that-settle-many-borders), confirmed by the lead on 23-12-2026.

**What changes for a person:** little. Two roles find their figures in Reports instead of on Home, one list leaves the settings, and the printed guides name the buttons that are there. Nobody gains or loses a figure, a button or a right.

**Read first:** [the visual build's rules](visual-build.md), [the borders](visual-borders.md), [the design system](../../08-design-system.md) §3, §5, §6 and §11 as the others leave them, and the **Report** of every slice's run file: what a slice left out stands there, and it is newer than this page.

**Skills:** `vercel-react-best-practices`, `web-design-guidelines`, `writing-guidelines` for the guides. Neither `add-table` nor `add-command`: there is no table and no command.

**A choice marked "(the lead confirms it)" is this draft's own.** Every `file:line` is of `main` at `5500b49a2` unless a branch is named; `main` has since taken only the merge guard (#447).

### What it needs
**Everything before it on `main`:** `vs-kit`, `vs-shared`, `vs-shell` and `vs-shell-panels`, `vs-home` and `vs-home-work`, `vs-leads` and `vs-customers`, `vs-sales` and `vs-prices`, `vs-stock`, `vs-returns` and `vs-buying`, `vs-projects` and `vs-visits`, `vs-money` and `vs-people`, `vs-insight` and `vs-assistants`, `vs-settings`, `vs-settings-work` and `vs-settings-systems`, `vs-settings-people`, `vs-public`, `vs-print` and `vs-labels-mail`, `vs-field` and `vs-field-2`. With them the fix slices that touch the same parts: fu-money-confirm, fu-settings-safety, fu-stock-truth, fu-inbox-knowledge, fu-page-weight, fu-files-guides and fu-papers. The names of the second parts are the lead's.

**None had merged when this was drafted.** If one is still open when the build should start, stop and report. If the lead starts you all the same, each point says whose merge it needs: build the others and leave that one out by name (the lead confirms it). `vs-field-2` alone may stay open, since it shares no file with this slice.

### What the briefs leave
Read whole or by search on 23-12-2026, each at the commit named. A line number is the line in the brief at that commit; several briefs still change, so find the sentence and not the number.

| What is left | Left by (brief, commit, line) | Point |
|---|---|---|
| Home's tab Figures: "until `vs-insight` takes them into Reports"; `vs-insight` says Home and its blocks are not its own | `vs-home` f66ed9fca :45; `vs-insight` 2cb78807c :104; borders, the rows home 7 and border 3 | 2 |
| `/home?list=`, Home's own lists, "until" Leads, Quotes, Projects and Payments due can filter; "the lead changes that one address in `home-waiting.ts`" | `vs-home` f66ed9fca :39, :190, :193, :194, :195, :197; `vs-sales` f69bbbaca :53; `vs-projects` 876736b51 :38 | 3 |
| The cards "Where to go" and their `home.hint.*` sentences, which go "once Part B has merged" | `vs-home` f66ed9fca :31 | 3, 9 |
| The list of folders that still use Tailwind's text sizes, taken off "area by area later" | `vs-kit` f462795e5 :19 (the list is in `style-rules.test.ts`, c5810ce64); `vs-public` 4033ccae8 :117 | 4 |
| The old question, "`close` removes the old part, not this slice"; two files of one name | `vs-settings-people` 3157f4b87 :176, :220; borders, border 29 | 5 |
| The page header's old `actions`, kept "for now" with a list that may only get shorter; each area's own way back | `vs-shell` 75da6a8cb :129, :130 | 6 |
| Leads without an owner "stay on the details page" until Leads shows them | `vs-settings` 37086d256 :159; `vs-leads` dfe64c1a2 :223; borders, the row settings 14 | 7 |
| The menu says "Staff" and the page "People": new words under `shell.menu.*`, while `nav.*` keeps the old ones for the help, the notices, search and the landing page | `vs-shell` 75da6a8cb :153 | 8 |
| Six role guides that are printed and nobody corrects: "Their words do not change". `vs-projects` has the seventh; `vs-sales` changes the lines that name its buttons | `vs-print` e9e0c2f18 :78; `vs-projects` 876736b51 :140; `vs-sales` f69bbbaca :122; borders, border 27 | 10 |
| The acceptance scripts of [uat](../../13-client-packs/uat/executive.md): only the Targets step of two of the seven has an owner | `vs-insight` 2cb78807c :102; no other brief names them | 10 |
| Dead message keys: one slice takes its own out, the rest say nothing of theirs | `vs-settings-people` 3157f4b87 :220; borders, border 3 | 9 |
| Old addresses that send a person on: our own links should stop using them | `vs-insight` 2cb78807c :33; `vs-sales` f69bbbaca :164; `vs-stock` e929e3ff9 :129, :233; `vs-projects` 876736b51 :178; `vs-leads` dfe64c1a2 :167; `vs-settings` 37086d256 :180 | 11 |
| The colour `rose`, which "stays for the fourth company's dot until `vs-shell` takes the dots away" | `vs-kit` f462795e5 :132; `vs-shell` 75da6a8cb :109 | 12 |
| Home's `ProgressMeter`, which goes for the kit's bar; `vs-home` keeps it for Targets | borders, §5, "Bar against a limit"; `vs-home` f66ed9fca :51 | 12 |
| "Pictures and journeys once over the whole" | borders, §4, step 4 | 13 |

`vs-shared` (5e6bd6744), `vs-money` (e35c2f62a) and `vs-field` (051639b61) leave this slice nothing of their own: what they do not build is in point 14.

### The points

**1. The list comes first.** Run [the script](#the-script) on `main` before you change anything, and put its counts beside the table there. Then read the reports. Only then decide, one line each, what goes and what stays with its reason. The rest of this slice follows that list.

**2. Home's tab Figures moves into Reports.** The Executive and the General Manager find the same figures on a page of the library, and Home keeps Today and Stock.
- **A new page, `/reports/companies`, "The companies side by side"** (the lead confirms the address and the name): the reports' header and way back, and tabs in the address. Each tab reads only its own figures.

  | Block today | Who sees it | On the new page |
  |---|---|---|
  | Quotes and orders by company with the group's total (`components/home/sections.tsx:405`), sales by business line (`report-sections.tsx:28`) | Executive, `crm.lead.read` for the company | tab Sales |
  | Money still to come in, and received this month (`report-sections.tsx:90`) | Executive, `finance.read` | tab Sales, under it, with its link to Payments due |
  | Open leads by stage and company (`sections.tsx:278`) | Executive and General Manager | tab Open leads |
  | What waits past its limit, by company (`report-sections.tsx:260`) | General Manager | tab Waiting |
  | Margin on jobs, by company, by business line and against the budget (`margins.tsx:125`) | who holds `finance.cost.read` and `finance.read` for the company, people only | tab Margins |
  | The assistants' runs, spending and share approved (`report-sections.tsx:134`) | Executive with an assistants' control | tab Assistants |

- **A block is dropped only when the same figure, for the same days and the same readers, already stands elsewhere** after the other slices (the lead confirms it). Candidates: the assistants' figures on the record page of `vs-settings-systems`, margin by business line on Job costs against budget (`vs-insight`'s point 7), the money on Payments due. Show the pair in the early check. Where one is dropped, a link takes its place.
- **Who may open it does not change.** The page asks the same actions (`apps/web/src/actions/home.ts`), which read each company in the person's role there, so a figure is shown to exactly the people who see it on Home today. The library lists the page for them alone, and the page answers "not found" to anyone else who types the address. A block whose right the person lacks is left out, never refused in sight. The reports' own right (`reports.read`) is not asked for as well, since a customised Executive without it would lose figures they have (the lead confirms it).
- **No new read, no download.** The queries stay in `queries/home` and keep their names, which the logs and the spikes use. A download would be a new export: not built.
- **The files move:** `components/home/{report-sections,margins}.tsx` and the blocks of `sections.tsx` that only this page draws go to `components/reports`. They take the reports' look as `vs-insight` leaves it: a sentence, figures with a comparison or an action, the plain table with its phone form, one chart where it helps.
- **`/home?view=figures` sends a person on,** with the chosen company. The tab leaves `components/inventory/home-tabs.tsx`; with one view left beside Today, the tabs stay as `vs-home` draws them.

**3. Home's lines open the areas' own lists.** `vs-home` made `/home?list=<kind>` because the lists had no such filter. For each kind left in `home-waiting.ts`:
- Take the area's address when it shows the same records. The test of `vs-home` (the count and the listed ids agree) then runs against the area's query, for one company and for all.
- **Two that count differently are not joined:** keep Home's list for that kind and report both rules. Which is right is the lead's.
- A kind whose list has moved loses its branch of `/home?list=`; the address then sends to the area's list. When no kind is left, the way of showing them goes too.
- The six roles of `vs-home-work` had the old cards last. If "Where to go" or `home.hint.*` still stands, it goes, and the landing page's words (`nav.*`) stay.

**4. The type roles everywhere.** `TYPE_ROLES_TO_COME` in `apps/web/src/style-rules.test.ts` becomes empty and goes, with its last test, so the rule holds for every file. What is left when you start is shared ground no area owns: `components/form.tsx`, `components/screens`, `components/theme.tsx`, `components/files` and pages without a slice. Take the role that means the same thing, not the one of the same size: at 15 px on a phone a line may break anew, so look at each at 320 px. The rule stands in a test and not in `eslint.config.mjs`, so no owner's label is needed for it.

**5. One question and one guard.** Four files ask before a serious action, and three hold a page with unsaved work. The kit has the one question; the shell has the header that counts what is not saved.

| File | Made on | Goes to |
|---|---|---|
| `components/screens/confirm-dialog.tsx`, `ConfirmDialog` | `fix/fu-money-confirm` 01979d6ca | the kit's `Question` |
| the same path, `ConfirmCommand` and `LeaveQuestion` | `fix/fu-settings-safety` 7894b077f | `Question`, with `useCommand` in the caller |
| `components/screens/decision-dialog.tsx` | `fix/fu-inbox-knowledge` 0d68186f1 | `Question`; its rule stays: a single key only opens it, and the way out has the focus |
| `components/procurement/confirm-dialog.tsx`, `order-form-asks.tsx` | `fix/fu-stock-truth` c6bfbcc52 | `Question` |
| `components/screens/leave-guard.ts` | `fix/fu-money-confirm` | the one guard |
| `components/screens/{use-leave-guard,leaving}.ts` | `fix/fu-settings-safety` | **the one guard** (the lead confirms it), if the shell has not chosen another: it leaves the browser's history as it is, where the one of fu-money-confirm adds an entry to it |
| `components/procurement/leave-guard.ts` | `fix/fu-stock-truth` | the one guard |

- **What the three guards promise is not the same:** two hold the browser's Back (one of them only in a browser that allows it), the third says it cannot. The one that stays must hold a link, Back, closing and reloading, as each screen had it. Keep all three files' tests, pointed at it.
- **Each question keeps its rules:** what it names, what it says will happen, one press one action, its own key for each opening, a refusal said inside it, the focus back where it came from.
- **A dialog that asks for more than a reason is a form,** not an old question: the script lists 35 files on today's `main` that hold a dialog and a red button. Those the areas rewrote are gone; of the rest, move the ones that only ask, and leave the forms.
- A source rule in `style-rules.test.ts` then holds it: outside `packages/ui` no file but the guard listens for `beforeunload`, and none makes an `alertdialog` of its own.

**6. The old half of the page header.** `actions` of `components/shell/page.tsx` goes once nothing passes it, with the shell's test that lists its users; so does each link back drawn by hand where the header has `back`. On `main` the script finds 41 files with the first and 37 with the second; sign-in's own links (`components/auth`) are not a page header's and stay. A page that no slice owned is moved here by the 10/10 rules: one main action, one beside it, the rest under More.

**7. Leads without an owner leave the settings.** Once Leads shows Nobody has them, for a company and for all, the details page of the connections drops its list: `components/integrations/unowned-leads.tsx`, `unownedIngestLeads()` in `actions/lead-sources.ts:180`, `listUnownedIngestLeads()` with its two contracts, its line in `reader-parity.test.ts`, and `integrations.unowned.*`.
- **First show that nothing is lost.** Today's list holds only leads that came in by themselves, with how they came and when; the view of Leads holds every lead with nobody. The same records must be in it, and the way they came must be readable on the row or on the lead. If it is not, report it and keep the list.
- The step of `lead-sources.spec.ts:141` moves to the leads' journey, and `lead-ingest.test.ts:422` asks the leads' query for the same leads. No check is lost.
- The connections' page keeps one line with the count and a link only if it has one already; do not add it.

**8. One name for one screen.** For each entry of `nav.ts`, four names must be one: the menu's, the page's title, the help page's title, and the name in search and notices. Today the menu's new words stand beside `nav.*`.
- **`nav.*` takes the menu's word and `shell.menu.*` keeps only names of areas and groups** (the lead confirms it). So the test that ties each help title to `nav.*` (`help/registry.test.ts`) ties the menu too, and the landing page says the same words as the app.
- A new test goes over the list: menu, title, help and search agree for every entry. An entry that holds several screens is named by the area; its tabs carry the screens' names. Old names stay as search words (`screens/palette.ts`).
- `vs-shell`'s report lists the pages whose title differed. A button or heading that says a screen's old name is found by searching `en.json` and `apps/web/help` for each old word.
- The role "Tele-Caller (Lead Calling)" is `vs-settings`' (border 32): only check that it was done, everywhere.

**9. What nothing uses goes.** From the script's lists, and by these rules:

| Kind | Goes when | Stays when |
|---|---|---|
| A message key | nothing can read it, [as below](#before-a-key-or-a-part-goes) | the database can still hold the value it names, a record of the past shows it, or it is under `errors`, `roles` or `imports.rowErrors` |
| A file, a part, a function of a screen | nobody imports it, and its test tested only it | a test uses it to reach something else: 53 such names are on `main` today and are no leftovers |
| A server action | no screen and no route calls it: it is an open door nobody needs | the command behind it always stays |
| A read of the domain | nobody calls it but its own test and its line in `reader-parity.test.ts` | an assistant, a worker, the API or the voice agent reads it |
| A command | never here | `vs-settings` 37086d256 :124 keeps the five of the pipelines for the API and the tests |
| A picture | no journey makes it | |
| A line of `js-budget.json` | its page is gone | the page only sends on, but is still built |
| A group in `client-namespaces.ts` | its test says that no script of the page reads it | |

- Take one kind at a time and commit each, so that one mistake is one commit to undo.
- **`unused-keys.test.ts` learns the script's rule** (the lead confirms it). It passes today because it asks only whether the last word of a key appears anywhere, so `quotes.page.status` counts as used by any `status`. With the script's reading of groups it holds what this slice cleans, and takes about 8 seconds.
- The phone app's words (`apps/field/messages/en.json`) are typed by key and are not read by the script: search each group by hand, unless `vs-field-2` did.

**10. The guides and the acceptance scripts tell the truth.** Six guides are yours: `accounts`, `executive`, `general-manager`, `sales`, `store` and `tele-caller` in `apps/web/help/guides`. `project.md` is `vs-projects`'; read it too. Walk through each as its role on the finished app, line by line: the screen opens, the button has that name, the thing happens. What is already known to change:

| Guide | Lines to check first, by what the briefs plan |
|---|---|
| tele-caller | Home shows "your calls due today and your targets"; the keys (one key for a call, by `vs-leads` :71, and a way to turn them off); "add a short note and save", now with ten seconds to undo |
| sales | the lead on one screen; quotes that end soon are in Follow up; where the leaderboard now stands |
| store | Procurement is Purchase orders; "Walk-in customer" is a way into New lead; Returns and leftovers is one place |
| accounts | Home; Price lists and Tax rates by their new places; Tally checks are Tally work |
| executive | Agents are assistants; Integration health, Procurement and Price lists by their new names; the settings are one list; "quotes, orders and their value for each company" are in Reports, not on Home |
| general-manager | "first-call limit" and stages on Home; Ask the Business is Ask; the word on what they do not see stays true |

- **Limits that exist:** the help's own subset, links only to screens of the menu, 420 words, one printed page (`help/registry.test.ts`, and the page count of `vs-print`). Name what is on the screen, not where it stands. Each guide changed is printed anew by itself, because its words make its edition (fu-files-guides). `print-guide-tele-caller` is remade.
- **The seven acceptance scripts** in `docs/13-client-packs/uat/` name the same screens (the lead confirms that they are corrected here). Each step keeps what it proves; only the way there and the names change. `uat.spec.ts` walks some of them: keep the two alike.
- No guide for HR is written: its words wait for the owner (`vs-print` e9e0c2f18 :147).

**11. Our own links go straight there.** Every address that only sends a person on stays, for saved links, sent messages and stored notices. What we write ourselves (screens, help, guides, notices, search, emails, the assistants' answers aside) uses the new one. The script lists both sides. An address kept in the database, such as a notice's, is made from its record when it is read: check that one and change nothing stored. A test opens each old address once and lands on the right page with its choices kept, if the owning slice has none.

**12. The kit and the tokens hold nothing unused.** A part only `/design` shows, after every area has merged, was not needed: list each with its cost to a page (none, if it is imported alone) and take out the ones the lead names (the lead confirms the advice: to keep a part the design system's §6 names as a rule, and drop the rest). `rose` goes from the tokens if no company's dot is left. `ProgressMeter` goes if Targets and Home draw the kit's bar.

**13. The last look over the whole.** Once, at the end, when points 2 to 12 are reviewed and fixed.
- **Who does what** (the lead confirms it): the builder runs the journeys their points touch. The prep lane runs all journeys and makes all pictures, one project at a time, each on its own fresh database, in the Linux image. The reviewer looks. So nothing is run three times over.
- **Every picture is opened,** in light, dark and on a phone, beside its neighbours of the same kind: lists beside lists, records beside records, forms, queues, boards, reports, settings. The question is no longer whether a page is right alone, but whether the pages are one product. Differences between areas are the finding: a header, an empty state, a table on a phone, a word.
- **One table of every screen** with its owner's 10/10 list and critique score, from the slices' reports, and what kept each from 10. A screen without a score gets one now. A screen under 9 is reported with what it needs, and small things are mended here.
- **As each of the eleven roles, once by hand:** sign in, read Home, open every entry of the menu and every tab, one record of each kind, Back, sign out; for a person of two companies, change company on a list and on a record. At 320 px, and with text at twice its size, for three roles: a tele-caller, the Store Manager, the Executive.
- **By keyboard alone:** the menu, search, one list, one form with an error, one question, one tab row.
- **The numbers:** the weight of every page against its limit, with the ten nearest named; Lighthouse as CI runs it; the axe check inside every journey; the menu's own size; the time of Home for the Executive with four companies.
- **The public pages, one of each paper, one of each label and one of each email** are looked at beside the app. The phone app's screens are looked at in the pictures of its own slices; what needs a real phone or a real printer is named as not checked.

**14. What stays undone, on one page for the lead.** This list closes the visual build; build none of it. Bring it up to date from the reports: strike what was built, add what was found, and say whose each is.

| Left | From |
|---|---|
| A search of staff for a General Manager, a Team Lead and HR | `vs-shell` 75da6a8cb :161 |
| A notice when a month is paid, or a claim or leave is decided | `vs-money` e35c2f62a :129 |
| Leave that was approved and then cancelled | `vs-money` e35c2f62a :132; [the push plan](push-plan.md) §4, question 1 |
| A list of pairs answered No, and a way back from it | `vs-leads` dfe64c1a2 :172, :196 |
| New backup codes made by the person | `vs-public` 4033ccae8 :69 |
| Send again for a quote | `vs-sales` f69bbbaca :89 |
| Undoing one picked item; a claim settled with a new one in its place; the form's running total; a stored choice for a twin row of an import | `vs-stock` e929e3ff9 :89, :115, :139, :162 |
| What is left over at a site; a customer who cannot draw a signature; the pump's size on the phone | `vs-field` 051639b61 :70, :71, :61 |
| A guide for HR; the challan printed a second time; an email for a cancelled order | `vs-print` e9e0c2f18 :147, :142, :145 |
| Privacy cases of all companies at once; whether a Project Manager reads the project settings | `vs-settings` 37086d256 :191, :220 |
| Salary sheets of all companies on one page | `vs-money` e35c2f62a :96 |
| The date of the privacy notice | `vs-public` 4033ccae8 :45, the client's |

**15. The documents.** The design system's §3 to §6 and §11 say what is there: the one question, the one guard, the header, the names. `docs/03-roadmap-appendix/phase1.md` §9 and `phase6.md` §5 name the figures on Home: one line each says where they are now. [TESTING](../../09-testing.md) where it names a journey or test that moved. Single lines, no history.

### The script
It lists what nothing uses. **It only reads and prints.** It is not committed as a file: take it out of this page into your scratch folder, and run it from the worktree (about 25 seconds; one part alone, such as `words`, is faster). It needs the installed `typescript` and nothing else.

```bash
cd "<worktree>"
sed -n '/^```js leftovers.mjs$/,/^```$/p' docs/runs/phase7/vs-close.md | sed '1d;$d' > "<scratch>/leftovers.mjs"
node "<scratch>/leftovers.mjs" . > "<scratch>/leftovers.txt"
```

**What it finds on `main` at `5500b49a2`,** so that you know a working result:

| List | On `main` | What it is |
|---|---|---|
| Message keys | 11,901, of which 6,288 are read by their own name | the others are reached by a built name |
| Keys no translator reads | **22** | listed below; they are dead today, before any area is rebuilt |
| Keys a built name could reach, but whose value no code writes | 1 | `print.states.97`, the state code "Other Territory" of the GST list: it stays |
| Files nothing reaches | 2 | `integrations/test-fetch.ts`, `webhooks/signed-deliveries.ts`: helpers of tests, they stay |
| Functions and values nobody uses | 9 | `resetFileStore`, `MAX_VOUCHERS_PER_BATCH`, `MAX_SNAPSHOT_GUIDS`, `CONNECTOR_SKEW_SECONDS`, `METRIC_ORDER`, `dayLabel` (`screens/schedule.ts`), `unwiredIngest`, the kit's `SheetClose`, `teamsOfRequest` (`queries/sales/targets.ts`). Only those a visual slice left are this slice's; the limits of Tally's payloads are reported, not removed |
| The same, but for a test | 53 | hooks and values that tests use; most stay |
| Types nobody uses | 1 | `StockDialogKind` |
| Parts only `/design` shows | 4 | `sortRows`, `DialogTrigger`, `DialogClose`, `SheetTrigger`. On `feat/vs-kit` at c5810ce64 it is 28, as it must be before the areas use them |
| Pictures no journey makes | 0 of 714 | |
| Folders with Tailwind's text sizes | 57, in 237 files | `vs-kit` lists 56, since it mends `components/design` itself |
| Files that pass the header its old `actions` | 41 | |
| Files with a way back of their own | 37 | two of them are sign-in's |
| Files with a dialog and a red button | 35 | questions and forms together: read each |
| Old addresses, lines of `js-budget.json` without a page, links of the help that lead nowhere | 0 each | the first appear with the areas |

The 22 keys: `common.allCompanies`; `priceMaster.open`, `.ended`, `.startsOn`; `imports.fileSize.kb`, `.mb`; `taxSettings.rateDialog.item`; `pipelineSettings.loading`; `calling.outcomes.keyed`; `quotes.page.status`, `.customer`; `agents.copilotReport.proposalLine`; `notifications.companyLine`; `converting.lead.summary`, `.order`, `.orderHeld`, `.loading`; `converting.quote.cannot`; `inventory.counts.start.items`; `inventory.counts.sheet.foundCount`; `projects.page.segment`; `finance.jobCosts.showJobs`.

**How far to trust it.** I took all 22 out of the catalogue in the compiler's memory, with no file changed, and ran the web app's compile over its 1,675 files: no error. I also planted, in a copy of `feat/vs-kit`, a dead key, a state no code names, a file nobody imports, a page that only sends on with two links to it, a picture without a journey, a budget line without a page and a broken help link: it found each. It leans to the safe side: a name it cannot follow counts as used. It does not see a class name in a string, a file read by its path (help, fonts, `next.config.ts`), or the phone app.

#### Before a key or a part goes
A key is often read by a name put together while the app runs, `` t(`states.${order.state}`) ``. The script calls such a key used, and names the file only when no code writes the value. Before you remove any key:
1. **Find who builds it.** Search the group's name (`useTranslations('orders`, `getTranslations('orders`) and the head of the key (`` `states. ``). Read what stands in `${ }`.
2. **List what can stand there,** from its type and from where the value comes: the enum in `packages/contracts`, the check constraint in `packages/db`, the seeds, a table's rows. A state that no code makes any more may still be in old rows, and the Activity log, a timeline and a paper show old rows. Then the key stays.
3. **Let the compiler try.** Take the key out and run `pnpm --filter web typecheck` through the lock, with the memory `CLAUDE.md` gives. The catalogue's keys are types (`apps/web/src/i18n/types.ts`), so a plain name and a built one over a known list both fail if the key was needed.
4. **Then look where the compiler is told to be quiet:** a built name with a cast (`` git grep -nE '` as '"'" -- apps/web/src ``, 15 lines on `main` outside tests), and `as ErrorKey`, `RoleNameKey`, `PermissionNameKey` or `ModuleNameKey` (19 lines). There a missing key shows its raw name to a person. Compare the values by hand.
5. **Last, the tests:** `unused-keys`, `errors-catalogue`, `client-namespaces`, `registry`, and the journeys of the screens that lost a key.

For a part or a function: `git grep -w <name>` over `apps`, `packages`, `tools` and `docs`, for `dynamic(() => import(…))` and a name in a string too; then remove it with the test that tested only it, and run the workspace's typecheck, lint and unit tests. A part that another part of the same file uses is not on the list.

#### The text

```js leftovers.mjs
// What nothing uses any more. It reads and prints; it changes no file.
// Run: node leftovers.mjs <the repository> [words|parts|pictures|old]
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? '.');
const only = process.argv[3];
const ts = createRequire(join(root, 'package.json'))('typescript');
const web = join(root, 'apps/web');
const K = ts.SyntaxKind;
const show = (path) => relative(root, path).replaceAll('\\', '/');
const walk = (dir) =>
  !existsSync(dir)
    ? []
    : readdirSync(dir).flatMap((name) => {
        if (['node_modules', '.next', 'dist'].includes(name)) return [];
        const path = join(dir, name);
        return statSync(path).isDirectory() ? walk(path) : [path];
      });
const isCode = (path) => /\.(m?tsx?|mjs)$/.test(path) && !path.endsWith('.d.ts');
const isTest = (path) => /\.(test|spec)\.tsx?$|\/(tests|e2e|testing)\//.test(show(path));
const parse = (path) =>
  ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true,
    path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
const files = ['apps/web/next.config.ts', 'apps/web/src', 'apps/web/scripts', 'apps/web/e2e', 'apps/web/tests',
  'packages/ui/src', 'packages/contracts/src', 'packages/domain/src', 'packages/domain/tests', 'packages/db/src',
  'packages/db/seeds', 'packages/voice/src', 'apps/voice-agent/src']
  .flatMap((at) => (at.endsWith('.ts') ? [join(root, at)] : walk(join(root, at)))).filter(isCode)
  .map((path) => ({ path, test: isTest(path), ast: parse(path) }));
const each = (node, visit) => { visit(node); ts.forEachChild(node, (child) => each(child, visit)); };
const text = (node) => (node && ts.isStringLiteralLike(node) ? node.text : undefined);
const list = (title, rows) => {
  console.log(`\n## ${title}: ${rows.length}`);
  for (const row of rows) console.log(`- ${row}`);
};

// ---- Words: which keys of en.json a translator can read ------------------------------------
function words() {
  const en = JSON.parse(readFileSync(join(web, 'messages/en.json'), 'utf8'));
  const keys = [];
  (function leaves(node, at) {
    if (typeof node === 'object' && node !== null) {
      for (const [name, child] of Object.entries(node)) leaves(child, at === '' ? name : `${at}.${name}`);
    } else keys.push(at);
  })(en, '');
  const reads = []; // { file, test, re, built }: re matches the full keys the call can read
  const named = new Set(); // every word some code writes, as a string or as a property's name
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // The keys an argument can stand for, as patterns; null when only the running code knows.
  const patterns = (node) => {
    if (node === undefined) return [];
    if (text(node) !== undefined) return [{ re: esc(node.text), built: false }];
    if (ts.isTemplateExpression(node)) {
      return [{ re: esc(node.head.text) + node.templateSpans.map((s) => `(.+)${esc(s.literal.text)}`).join(''), built: true }];
    }
    if (ts.isConditionalExpression(node)) return [...patterns(node.whenTrue), ...patterns(node.whenFalse)];
    if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isNonNullExpression(node)) return patterns(node.expression);
    if (ts.isBinaryExpression(node)) return [...patterns(node.left), ...patterns(node.right)];
    return [{ re: '(.+)', built: true }];
  };
  const everywhere = new Set(); // every name some file gives a translator
  const calls = [];
  for (const { path, test, ast } of files) {
    const inWeb = path.startsWith(web);
    const spaces = new Map(); // a translator's name in this file -> the functions that hold it, and its group
    const holder = (node) => { while (node && !ts.isFunctionLike(node) && !ts.isSourceFile(node)) node = node.parent; return node; };
    const bind = (name, group, node) => {
      spaces.set(name, [...(spaces.get(name) ?? []), { in: holder(node), group }]);
      everywhere.add(name);
    };
    const strip = (node) => {
      while (node && (ts.isAwaitExpression(node) || ts.isParenthesizedExpression(node) || ts.isAsExpression(node))) node = node.expression;
      return node;
    };
    // The group of useTranslations('x'), getTranslations({ namespace }) or createTranslator({ namespace }).
    const groupOf = (raw) => {
      const node = strip(raw);
      if (!node || !ts.isCallExpression(node) || !/^(use|get)Translations$|^createTranslator$/.test(node.expression.getText())) return undefined;
      let arg = node.arguments[0];
      if (arg && ts.isObjectLiteralExpression(arg)) {
        arg = arg.properties.find((p) => p.name?.getText() === 'namespace')?.initializer;
      }
      return arg === undefined ? [{ re: '', built: false }] : patterns(arg);
    };
    const typed = (type) => [...(type?.getText() ?? '').matchAll(/(?:use|get)Translations<\s*'([^']+)'/g)].map((m) => ({ re: esc(m[1]), built: false }));
    const aliases = new Map();
    if (inWeb) each(ast, (n) => {
      if (ts.isTypeAliasDeclaration(n) && typed(n.type).length > 0) aliases.set(n.name.text, typed(n.type));
    });
    each(ast, (n) => {
      if (ts.isStringLiteralLike(n)) for (const w of [...n.text.split('.'), n.text.replaceAll('.', '_')]) named.add(w);
      if ((ts.isPropertyAssignment(n) || ts.isPropertySignature(n) || ts.isShorthandPropertyAssignment(n) || ts.isPropertyAccessExpression(n)) && n.name) named.add(n.name.getText().replace(/['"]/g, ''));
      if (!inWeb) return;
      if (ts.isVariableDeclaration(n) && n.initializer) {
        const group = groupOf(n.initializer);
        if (group && ts.isIdentifier(n.name)) bind(n.name.text, group, n);
        if (ts.isArrayBindingPattern(n.name)) {
          const all = strip(n.initializer);
          const parts = all && ts.isCallExpression(all) && all.arguments[0] && ts.isArrayLiteralExpression(all.arguments[0]) ? all.arguments[0].elements : [];
          n.name.elements.forEach((e, i) => {
            const one = groupOf(parts[i]);
            if (one && ts.isBindingElement(e) && ts.isIdentifier(e.name)) bind(e.name.text, one, n);
          });
        }
      }
      if ((ts.isParameter(n) || ts.isPropertySignature(n)) && n.type && ts.isIdentifier(n.name)) {
        const group = [...typed(n.type), ...(aliases.get(n.type.getText()) ?? [])];
        if (group.length > 0 && !ts.isTypeLiteralNode(n.type)) bind(n.name.text, group, n);
      }
    });
    if (!inWeb) continue;
    const usesEn = /messages\/en\.json/.test(ast.text);
    each(ast, (n) => {
      if (usesEn && ts.isPropertyAccessExpression(n) && !ts.isPropertyAccessExpression(n.parent) && /^(en|messages)\??\.\w/.test(n.getText())) {
        const chain = n.getText().replace(/[?!\s]/g, '').split('.').slice(1);
        while (chain.length > 0 && !keys.some((k) => `${k}.`.startsWith(`${chain.join('.')}.`))) chain.pop();
        if (chain.length > 0) reads.push({ path, test, built: true, re: new RegExp(`^${esc(chain.join('.'))}(\\..+)?$`) });
      }
      if (!ts.isCallExpression(n) || n.arguments.length === 0) return;
      let callee = n.expression;
      let below = '';
      if (ts.isPropertyAccessExpression(callee) && ['rich', 'markup', 'raw', 'has'].includes(callee.name.text)) {
        if (callee.name.text === 'raw') below = '(\\..+)?';
        callee = callee.expression;
      }
      // The translator of that name in the nearest function round the call; else all of the file.
      const near = (name) => {
        const all = spaces.get(name);
        for (let at = holder(n); all && at; at = holder(at.parent)) {
          const own = all.filter((s) => s.in === at);
          if (own.length > 0) return own.flatMap((s) => s.group);
        }
        return all?.flatMap((s) => s.group);
      };
      const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : '';
      calls.push({ path, test, name, below, args: patterns(n.arguments[0]), group: groupOf(callee) ?? near(name) });
    });
  }
  for (const { path, test, name, below, args, group } of calls) {
    for (const g of group ?? []) for (const a of args) {
      reads.push({ path, test, built: g.built || a.built, re: new RegExp(`^${g.re === '' ? '' : `${g.re}\\.`}${a.re}${below}$`) });
    }
    // A translator handed in from elsewhere: any group's key that ends so.
    if (group === undefined && (everywhere.has(name) || /^(t|translate)$/i.test(name))) {
      for (const a of args) if (a.re !== '(.+)') reads.push({ path, test, built: true, re: new RegExp(`^(?:.+\\.)?${a.re}${below}$`) });
    }
  }
  // Exact keys first: most reads name one, and a pattern is tried only on what is left.
  const live = reads.filter((r) => !r.test);
  const exact = new Set(live.filter((r) => !r.built).map((r) => r.re.source.slice(1, -1).replaceAll('\\.', '.')));
  const rest = keys.filter((key) => !exact.has(key));
  const builtBy = [...new Map(live.filter((r) => r.built || r.re.source.includes('(')).map((r) => [r.re.source, r])).values()];
  const fullKeys = new Set(files.filter((f) => !f.test && f.path.startsWith(web)).flatMap((f) => {
    const found = [];
    each(f.ast, (n) => { if (ts.isStringLiteralLike(n) && n.text.includes('.')) found.push(n.text); });
    return found;
  }));
  const dead = [];
  const doubtful = [];
  for (const key of rest) {
    const parts = key.split('.');
    if (/^(errors|roles)\.|^imports\.rowErrors\./.test(key)) continue; // unused-keys.test.ts: read at run time
    if (parts.some((_, i) => i < parts.length - 1 && fullKeys.has(parts.slice(i).join('.')))) continue;
    const by = builtBy.filter((r) => r.re.test(key));
    if (by.length === 0) dead.push(key);
    // Some code writes the part the pattern leaves open: a state, a kind, a reason.
    else if (!by.some((r) => (r.re.exec(key)?.slice(1) ?? []).every((part) => part === undefined || part.split('.').every((w) => w === '' || named.has(w))))) doubtful.push(`${key} (built in ${show(by[0].path)})`);
  }
  console.log(`\nWords: ${keys.length} keys, ${keys.length - rest.length} read by their own name`);
  list('Keys no translator reads', dead);
  list('Keys a built name could reach, but whose last part no code writes', doubtful);
}

// ---- Parts: files nobody imports, and exports nobody names ----------------------------------
function parts() {
  const byPath = new Map(files.map((f) => [f.path, f]));
  const find = (from, spec) => {
    const base = resolve(dirname(from), spec);
    return [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')].find((p) => byPath.has(p));
  };
  for (const f of files) {
    f.imports = [];
    f.names = new Map();
    each(f.ast, (n) => {
      const spec = (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) ? text(n.moduleSpecifier)
        : ts.isCallExpression(n) && n.expression.kind === K.ImportKeyword ? text(n.arguments[0])
        : ts.isImportTypeNode(n) ? text(n.argument?.literal) : undefined;
      if (spec?.startsWith('.')) f.imports.push(find(f.path, spec));
      if (ts.isIdentifier(n)) f.names.set(n.text, (f.names.get(n.text) ?? 0) + 1);
    });
  }
  const src = join(web, 'src');
  const starts = (f) => f.path.startsWith(join(src, 'app')) && /\/(page|layout|route|loading|error|not-found|global-error|template|default|icon|apple-icon|opengraph-image|manifest|robots|sitemap)\.tsx?$/.test(f.path)
    || /src\/(proxy|instrumentation|instrumentation-client|i18n\/request)\.ts$/.test(f.path) || f.path.startsWith(join(web, 'scripts'));
  const reach = (from) => {
    const seen = new Set();
    const queue = from.map((f) => f.path);
    while (queue.length > 0) {
      const path = queue.pop();
      if (path === undefined || seen.has(path)) continue;
      seen.add(path);
      queue.push(...byPath.get(path).imports);
    }
    return seen;
  };
  const live = reach(files.filter((f) => !f.test && starts(f)));
  const tested = reach(files.filter((f) => f.test));
  const mine = files.filter((f) => f.path.startsWith(src) && !f.test);
  list('Files of the web app no page, route, worker or script reaches',
    mine.filter((f) => !live.has(f.path)).map((f) => `${show(f.path)}${tested.has(f.path) ? ' (a test alone)' : ''}`));

  const nextOwn = /^(|metadata|proxy|generateMetadata|viewport|dynamic|runtime|maxDuration|revalidate|GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|config|generateStaticParams)$/;
  const rows = { gone: [], tested: [], types: [], design: [] };
  const designOnly = (f) => /\/\(bos\)\/design\/|\/components\/design\//.test(f.path);
  for (const f of files) {
    const area = f.path.startsWith(src) || f.path.startsWith(join(root, 'packages/ui/src')) || f.path.startsWith(join(root, 'packages/domain/src/queries'));
    if (!area || f.test || f.path.endsWith('/index.ts') || (f.path.startsWith(src) && !live.has(f.path))) continue;
    for (const s of f.ast.statements) {
      if (!s.modifiers?.some((m) => m.kind === K.ExportKeyword) || s.modifiers.some((m) => m.kind === K.DefaultKeyword)) continue;
      const names = ts.isVariableStatement(s) ? s.declarationList.declarations.filter((d) => ts.isIdentifier(d.name)).map((d) => d.name.text) : [s.name?.text ?? ''];
      for (const name of names) {
        if (nextOwn.test(name)) continue;
        const users = files.filter((o) => o !== f && !o.path.endsWith('/index.ts') && o.names.has(name));
        const inside = (f.names.get(name) ?? 0) > 1;
        const row = `${show(f.path)} ${name}`;
        const kind = ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s) ? 'types' : users.length > 0 ? 'tested' : 'gone';
        if (users.every((u) => u.test)) { if (!inside) rows[kind].push(row); }
        else if (f.path.includes('/packages/ui/') && !inside && users.every((u) => u.test || designOnly(u))) rows.design.push(row);
      }
    }
  }
  list('Functions, parts and values nobody uses', rows.gone);
  list('The same, but for a test', rows.tested);
  list('Types nobody uses', rows.types);
  list('Parts of the kit that only /design shows', rows.design);
}

// ---- Pictures no journey takes --------------------------------------------------------------
function pictures() {
  const shots = join(web, 'e2e/__screenshots__');
  const pictures = walk(shots).filter((p) => p.endsWith('.png')).map((p) => relative(shots, p).replaceAll('\\', '/').split('/'));
  const helpers = files.filter((f) => f.path.includes('/e2e/') && !f.path.endsWith('.spec.ts'));
  const lost = new Map();
  for (const [project, spec, ...name] of pictures) {
    const own = files.find((f) => f.path === join(web, 'e2e', spec));
    const wanted = name.join('/').replace(/\.png$/, '');
    let taken = false;
    for (const f of own ? [own, ...helpers] : []) each(f.ast, (n) => {
      if (text(n) === wanted) taken = true;
      if (ts.isTemplateExpression(n) && /[a-z]{3}/.test(n.head.text + n.templateSpans.map((s) => s.literal.text).join(' '))) {
        const re = n.head.text + n.templateSpans.map((s) => `\u0000${s.literal.text}`).join('');
        if (new RegExp(`^${re.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll('\u0000', '.+')}(\\.png)?$`).test(`${wanted}.png`)) taken = true;
      }
    });
    if (!taken) lost.set(`${spec}/${wanted}`, [...(lost.get(`${spec}/${wanted}`) ?? []), project]);
  }
  list(`Pictures no journey names, of ${pictures.length}`, [...lost].map(([name, projects]) => `${name} (${projects.join(', ')})`));
}

// ---- What the areas were to take off --------------------------------------------------------
function old() {
  const mine = files.filter((f) => f.path.startsWith(join(web, 'src')) && !f.test);
  const size = /(?<=^|[\s"'`:])text-(?:xs|sm|base|lg|xl|[2-9]xl)\b(?!-)/g;
  const sized = mine.map((f) => [f, f.ast.text.match(size)?.length ?? 0]).filter(([, n]) => n > 0);
  const folders = new Map();
  for (const [f, n] of sized) {
    const at = show(f.path).split('/').slice(3, 5).join('/');
    const was = folders.get(at) ?? [0, 0];
    folders.set(at, [was[0] + 1, was[1] + n]);
  }
  list(`Folders with Tailwind's text sizes (${sized.length} files)`, [...folders].map(([at, [n, all]]) => `${at}: ${n} files, ${all} classes`));
  const jsx = (f, tag, prop) => { let hit = false; each(f.ast, (n) => {
    if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && n.tagName.getText() === tag && n.attributes.properties.some((p) => p.name?.getText() === prop)) hit = true;
  }); return hit; };
  list('Files that hand the page header its old `actions`', mine.filter((f) => jsx(f, 'Page', 'actions')).map((f) => show(f.path)));
  const backs = mine.filter((f) => { let hit = false; each(f.ast, (n) => {
    if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && /^(ArrowLeft|ChevronLeft)$/.test(n.tagName.getText())) hit = true;
    if (ts.isJsxElement(n) && n.openingElement.tagName.getText() === 'Link' && /\bt?\w*\(['"](?:\w+\.)*back\w*['"]/i.test(n.getText())) hit = true;
  }); return hit; });
  list('Files that draw a way back of their own', backs.map((f) => show(f.path)));
  list('Questions and guards beside the kit\'s, with their users', mine
    .filter((f) => /\/(confirm-\w+|decision-\w+|leaving|leave-guard|use-leave-guard|\w+-asks)\.tsx?$/.test(f.path)
      || /<Dialog(Content)?\b/.test(f.ast.text) && /variant=(\{[^}]*)?["']danger["']/.test(f.ast.text))
    .map((f) => { const base = f.path.replace(/^.*\/|\.tsx?$/g, ''); const users = mine.filter((o) => o !== f && o.ast.text.includes(`/${base}'`)).length; return `${show(f.path)}: ${users}`; }));
  // Pages that only send a person on, and what still points at them.
  const pages = mine.filter((f) => f.path.endsWith('/page.tsx'));
  const address = (f) => `/${show(f.path).replace(/^apps\/web\/src\/app\//, '').replace(/\/?page\.tsx$/, '').split('/').filter((s) => !/^\(.*\)$/.test(s)).join('/')}`;
  const moved = pages.filter((f) => { let sends = false; let draws = false; each(f.ast, (n) => {
    if (ts.isCallExpression(n) && /^(permanentRedirect|redirect)$/.test(n.expression.getText())) sends = true;
    if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n)) draws = true;
  }); return sends && !draws; }).map(address);
  const texts = [...mine.map((f) => [show(f.path), f.ast.text]), ...walk(join(web, 'help')).map((p) => [show(p), readFileSync(p, 'utf8')])];
  const points = (to) => texts.filter(([path, body]) => !path.endsWith(`${to}/page.tsx`) && new RegExp(`["'\`(]${to.replace(/\[\w+\]/g, '[^/"\'`)]+').replaceAll('/', '\\/')}(?=["'\`)?#])`).test(body)).map(([path]) => path);
  list('Old addresses, and the files that still point there', moved.map((to) => `${to}: ${points(to).join(', ') || 'nobody'}`));
  const routes = new Set([...pages.map(address)]);
  const budget = Object.keys(JSON.parse(readFileSync(join(web, 'js-budget.json'), 'utf8')).routes);
  list('Lines of js-budget.json for a page that is not there', budget.filter((r) => !routes.has(r) && !r.startsWith('/_')));
  const shape = [...routes].map((r) => new RegExp(`^${r.replace(/\[\w+\]/g, '[^/]+')}$`));
  list('Links of the help that no page answers', walk(join(web, 'help')).flatMap((p) => [...readFileSync(p, 'utf8').matchAll(/\]\((\/[^)#?]*)/g)]
    .filter((m) => !shape.some((re) => re.test(m[1]))).map((m) => `${show(p)}: ${m[1]}`)));
}

for (const [name, run] of Object.entries({ words, parts, pictures, old })) if (only === undefined || only === name) run();
```

### Early check
Tier B: commit these first, write `report: vs-close early check`, and stop. The lead reads it and starts you again.

1. **The list of point 1,** in the Report: the script's counts on that day's `main`, and for each name "goes" or "stays, because". Also what each slice's report leaves that this page does not name.
2. **Where each figure of Home goes** (point 2): the block, the new place, who sees it today and after. For a block to be dropped, the two figures side by side from the same data.
3. **Tests that fail today and say what will be true,** or hold what is true now:
   - for each of the eleven roles, and for a customised Executive without `reports.read`: which tabs of `/reports/companies` they have, and "not found" for the others; margins absent without `finance.cost.read`, and never asked for by a service principal;
   - each figure of the new page equals the one Home gives today, for one company and for all, on the seed;
   - for each kind of Home's lines that moves: the count equals the area's list, record by record, for one company and for all (point 3);
   - every lead of `listUnownedIngestLeads()` is in Leads' Nobody has them, for each role that reads the first, and a lead of another company in neither (point 7);
   - one name for one screen, over all of `nav.ts` (point 8), with the entries that differ today listed in the report;
   - each old address lands on its new page (point 11).
4. **The one question and the one guard** (point 5): which files stay, with the three guards' tests pointed at the one, before any screen changes over.

**Journeys and pictures of the build.** Journeys to change: `margins`, `reports`, `lead-sources`, `leads`, `help`, `uat`, and those of the screens whose question or header changes. New pictures, in light, dark and phone, on seed rows only: each tab of the new page; the connections' details without its list; the printed guide of the tele-caller. Pictures of Home's Figures go with the tab. Every other baseline should not move: one that does is explained in the report, one line each.

### Files owned
Everything of the visual build has merged, so this slice may touch what its points name, and nothing for another reason:
- `apps/web/src/app/(bos)/reports/companies`, `components/home`, `components/reports`, `screens/{home,home-waiting,reports}.ts`, `actions/home.ts`, `app/(bos)/home`;
- `apps/web/src/style-rules.test.ts`, `apps/web/src/i18n/unused-keys.test.ts`, the shell's list of old headers, `components/shell/page.tsx` (its `actions` only);
- `components/screens`, `components/procurement/{confirm-dialog,leave-guard,order-form-asks}`, and in the screens that use them the call alone;
- `components/integrations/unowned-leads.tsx`, its page, action, query, contracts and tests;
- `apps/web/src/nav.ts`, `menu.ts`, `screens/palette.ts`: names and search words only;
- `apps/web/help`, `docs/13-client-packs/uat`, `apps/web/messages/en.json`, `i18n/client-namespaces.ts`;
- `packages/ui` and `packages/tokens`: what point 12 takes out, and nothing new;
- `apps/web/js-budget.json`: a line for the new page, and the lines of pages that are gone. It is a checks file, so the pull request then waits for the owner's `checks-ok`: say so at the top of the report. No limit is raised;
- the lines of the design system, the phase documents and TESTING that point 15 names.

### Do not touch
- Migrations, policies, grants, permissions, seeds, commands, state machines, events and workers. If a point needs one, stop and report it.
- An assistant's files: prompts, eval sets, `agent-defaults.ts`, `provider.ts`, `models.ts`, the live eval scripts. An old screen name inside one is reported.
- A caller script or voice prompt. Its words are the client's.
- `errors.*`, `roles.*` and `imports.rowErrors.*` in the catalogue, but to correct a screen's name.
- `apps/field`, except to report what is unused there. `apps/tally-connector`, `apps/voice-agent`.
- Anything stored: an address or a word kept in a row stays as it was written.
- `docs/10-status.md`, `docs/11-decisions.md`, `CHANGELOG.md`, `docs/00-start-here.md`, `.github`, `eslint.config.mjs`, and other slices' run files.
- A new idea for a screen. What the last look finds and is not small goes to the list of point 14.

### Review checklist
The 10/10 checklist of [the visual build's page](visual-build.md) over the whole product, and:
- **Nobody lost a figure, a right or a way in.** Compare Home and Reports before and after for each role, with one company and with all; a customised role; a person with different roles in two companies. Margins never reach a person without `finance.cost.read`, in the page's source as well.
- **Every name taken out was truly unused.** Take ten of the keys and all the parts, and look for a built name, a cast, a stored value, an email, a printed paper, a notice. Open an old record of each kind whose states lost a key: no raw key shows.
- **No test went with a leftover that tested something else.** Read each deleted test, and count the cases before and after.
- **One question, one guard.** On five screens: Escape, the way out, a double press, a refusal, a slow answer, the focus afterwards; then unsaved work left by a link, by Back, by closing and by reloading.
- **Names:** for each menu entry, the page, the help page, search and the guide say one name. Search still finds the old one.
- **Guides:** walk two of the six on the app as their role, line by line; each prints on one page.
- **The rules hold for the future:** put a Tailwind size, a header with the old button and a dead key into a scratch copy, and see each test fail.
- **The last look was done by looking.** Open twenty pictures at random beside their neighbours. The table of screens has no gap.
- Page weights fell or stayed; the new page has a line and no limit rose.

### Questions for the lead
1. Is `/reports/companies`, "The companies side by side", the right home for the figures, and may a block go when the same figure stands elsewhere (point 2)?
2. Do its figures follow Home's rule for who sees them, without `reports.read` as well (point 2)?
3. Which leave guard stays, if the shell has not settled it (point 5)?
4. Does `nav.*` take the menu's words, so the landing page and help change with it (point 8)?
5. Is the stricter test of unused words wanted (point 9), and may the acceptance scripts be corrected here (point 10)?
6. Parts of the kit that no screen came to use: keep those the design system names, drop the rest (point 12)?
7. Who runs all journeys and pictures: the prep lane, once (point 13)?
8. If this is too much for one builder, it divides cleanly: points 2, 3 and 7 move things, points 4 to 6, 9 and 12 take things out, points 8, 10, 11 and 15 are words. They share `en.json` and `components/home`, so they would run one after another.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-close <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-close blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Built beside you
Nothing should be: this slice runs when the others are on `main`. Where they stood on 23-12-2026, all of them queued or being built:

| Slice | Where it stands | What it means here |
|---|---|---|
| vs-kit (`feat/vs-kit`) | being built | first of all; the question, the header's parts and the rule of the type sizes come from it |
| vs-shared (`feat/vs-shared`) | brief confirmed | its shared tables and rules are what Home's lines and the lists count by |
| vs-shell (`feat/vs-shell`) | brief drafted, two parts | the header, the menu's names, the list of old headers |
| vs-home (`feat/vs-home`) | brief drafted, two parts | Home's tab Figures and its own lists |
| vs-leads, vs-sales, vs-stock, vs-projects, vs-money, vs-insight, vs-settings (`feat/vs-…`) | briefs drafted, two or three parts each | each reports its own leftovers; the lead sends one back whose report does not |
| vs-settings-people (`feat/vs-settings-people`) | brief confirmed | moves Holidays and Offices to the kit's question |
| vs-public, vs-print, vs-field (`feat/vs-…`) | briefs drafted; print and field in two parts | guides' layout and the phone's words |
| fu-money-confirm, fu-settings-safety, fu-stock-truth, fu-inbox-knowledge (`fix/…`) | built or being built | they make the questions and guards of point 5 |
| fu-files-guides, fu-papers, fu-page-weight (`fix/…`) | built or being built | a guide's edition by its words, the printed page, the menus' weight |

## Report

## Review
