# A button pressed before the page is ready sends nothing by its address

| | |
|---|---|
| Branch | `fix/fu-early-press` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): personal details in an address |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026, from `feat/vs-leads`' report; built on seat 8, the fix round on seats 4 and 6 (lanes 1008, 1084, 1124), Opus 5.6 at high, from 24-12-2026 |
| State | N1 to N5 built and `join/two` at 187def5d7 taken in, the new pages under the rule (seat 3, lane 1177); all checks pass but two that wait for a fresh database: web's suites, and the changed pages on the phone |
| Next step | those two (the commands are at the end of the report of lane 1177), then the lead reads the difference; the change of password's missing word in a slice of its own |

## Brief
**What was found, by reading:** a staff form built as `<form onSubmit>` has no `method`. When somebody presses Save before the page's scripts have arrived (a slow phone), the browser sends the form itself, as a plain page load, **with the name and the phone number in the address.** An address stands in the browser's history, in the server's log and in the referrer.

1. **Try it first,** in the built app with the scripts held back, on New lead, on a form in a dialog that the server draws, on the sign-in pages (they have their own way, `use-checked-form.ts`) and on a search box: what goes over the line, what the page then shows, what the log holds.
2. **No form ever sends what it holds by its address.** One rule for all, the smallest that holds it: every `<form>` of staff pages posts, or goes through one part of the kit that does. A search whose words belong in the address keeps them, and is named as such.
3. **The press is not lost without a word.** The page that was not ready either sends once it is, with what the boxes then hold (as the sign-in forms do), or stands as it was with everything typed, the button free. Decide by what the trial shows and say so; never a second record.
4. **What was typed and chosen before then counts,** as `feat/vs-leads` made it for its two forms: is that in one place that every form uses, or only there?
5. **A test over the source** that names a `<form>` which breaks the rule, so that a new one cannot come in, and one journey with the scripts held back: press, wait, one record, nothing personal in any address.

**Beside you:** every visual slice draws its forms anew on the frame's `FormPage` (`feat/vs-shell`). So the rule goes into the parts they share, and the source test lists what is still on the old pages with the branch that takes each away. Take `feat/vs-shell` in.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-early-press <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-early-press blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### The trial of point 1, 24-12-2026, seat 8

**It is so.** The production build of `main` with `feat/vs-shell`, Chromium, the script files held back by the test and let through later, made-up people. What the browser did:

| Page | Typed, then pressed before the scripts | What went over the line | What the page then showed |
|---|---|---|---|
| New lead | the company, the name, the mobile number; Save | `GET /leads/new?entityId=2&pipelineKey=&name=Kamla+Devi+Meena&phone=9829012345&accountType=&language=hinglish&…`, referrer `/leads/new` | the same page with every box empty, nothing saved and no word of it. The address stays in the address bar and in the history after the scripts are in |
| Customers, the search | a name; Enter | `GET /customers?q=Kamla+Devi+Meena`, referrer `/customers` | the whole list, the box empty: the page does not read `q` |
| Orders, the search | a name; Enter | `GET /orders?q=Kamla+Devi+Meena`, referrer `/orders` | the same |
| Settings, my profile, change my password | three phrases; Save | `POST /settings/profile`, multipart: nothing in the address | the page with "That password is not right": the server action's own form, which answers without scripts |
| Sign-in, forgotten password | the email; the button | nothing: React keeps the form (its `action` is a `javascript:` address, which the page's policy refuses too) | it waits and is sent once the page is ready, as `use-checked-form.ts` says |

- **The referrer:** `Referrer-Policy` is `strict-origin-when-cross-origin`, so what the page asks of our own site after that carries the whole address: 20 script files, 19 reads, the style sheet and the font each had the number in their referrer. Another site would get only our domain. *Leads* and then Back brought the address with the name and the number up again.
- **The log:** `next start` writes no line for an address, so the app's own log held neither the name nor the number (searched). A hosting's access log writes every address, and the new deployment has one.
- **How many:** 43 of the 132 staff pages have a form in the HTML the server sends an Executive (seven pages of single records were not reached); on 39 of them it has no `method`, so it goes by its address. A dialog is never among them: the kit's dialogs are drawn in the browser only, so nothing in one can be pressed early.
- **A plain post is no way out.** The same form posted as text gives the page again with every box empty and no word; posted as multipart, as a file box needs, the framework answers 400 and a bare line, "Invalid Server Actions request", in place of the page (500 when the browser hides where it comes from). So a form is not given `method="post"`: the press itself has to be held.
- **What was typed is lost in more places than the press.** The company chosen on New lead before the scripts went back to "Choose one" as they arrived, with no press at all. On sign-in an email typed early stays until the page draws itself again (a press that waits for the robot check does that), and then the box is empty: the state behind it never heard the typing.

### Early check, 24-12-2026, seat 8

**The rule: the press is held in the page itself, and no form has to do anything for it.** The first script of every staff page (`packages/ui/src/early-press.ts`, 1.3 kB, written into the HTML by `app/(bos)/layout.tsx` with the page's nonce) holds the press of a form that does not say how it is sent, and dims its button. When the kit's submit `Button` is ready (`FormReady`; `FormPage` has one too), the page hears what was typed and chosen before, and the button is pressed again, once, by the form's own checks. Three kinds go as they are: a server action's own post, a search that says `method="get"`, and a form React keeps.

- **Why not a post:** the trial. It loses what was typed without a word, or answers 400 in place of the page.
- **Why in the page and not in each form:** about 25 branches draw the forms anew. Not one form was changed here, and the policy (`csp.ts`) and the cross-site checks are as they were.
- **Point 3:** the press is sent, with what the boxes hold when the page is ready. Three presses and Enter before, and one after, are one record. A form that lacks something says so then, with everything typed still there.
- **Point 4:** it was in vs-leads' two forms only; it is now in that one script. Sign-in and the forgotten password, where React keeps the press, keep the early email with `useTypedEmail`.
- **Size:** in the page's scripts first, the same rule put nine pages over their limit. As the inline script every page is within its unchanged limit, most of them 0.1 kB larger.

**The trial again on the new code:** New lead sends nothing while the scripts are held, then one `POST /leads/new` from the address `/leads/new`, with every box as typed; the searches of Customers and Orders the same. The email stays on sign-in.

**The source test,** `apps/web/src/form-rules.test.ts`, reads every `.tsx` of the app and the kit. It names a form sent to an address or by its address, a bare post, a submit button that is not the kit's, a form with no submit button, and a dialog that is still `dynamic()`. Its lists on `main` of today (f5185a817):

| List | What stands in it |
|---|---|
| In the address on purpose | `inventory/reports/[report]`, `inventory/surplus`, an assistant's shadow report |
| No submit button | `calling/calling-parts.tsx`; feat/vs-leads gives it one |
| Still `dynamic()` | 49 files, each with the branch that takes it away |

fu-leave-cancel and fu-team-day brought no form or dialog that breaks a rule.

### 24-12-2026, the lead: one more point, of the same kind

**6. A question whose code is fetched at the press.** Seen in `feat/vs-returns` (its review, finding 3): with no signal, pressing a button whose dialog is fetched only then turns the whole page into "Something went wrong on our side", and *Try again* fails again at the next press. One part of the kit or one hook opens every such question: the page stays, the button says "The question did not open. Check your signal and try again.", and the next press fetches again. The source test of point 5 names a dialog fetched in any other way, with the list of who still does it by branch. One journey: signal off, press, signal on, press.

### 24-12-2026, the lead: a part that stands already

For point 6: `feat/vs-settings` has `components/companies/on-demand` (a dialog that cannot be fetched leaves the page standing and says so, in place of `next/dynamic`). Start from it, in a shared folder, and let the settings use the shared one.

### 24-12-2026, the lead: the early check is approved

The press held in the page, once for all forms and without a change to one of them, is the right answer, and lighter than any other. **Go on to done:** point 6 with the shared part, the list of the 49 with their branches, the journeys (scripts held back; signal off, press, signal on, press), and what the held button says to a screen reader. Two things to prove in the report: the script adds nothing to a page for a visitor who is not signed in, and it holds nothing back when scripts are off or broken for good (the button is free again after a while, with a sentence). It merges soon and before the areas, which then only take their files off the lists.

### 24-12-2026, seat 8: done

**Point 6, one way for a question fetched at the press.** `asked()` in `apps/web/src/components/screens/asked.tsx` stands in for `dynamic()`, used as the dialog itself is. With no signal the page stays, the focus stays on the button, a message says "The question did not open. Check your signal and try again.", and the next press fetches again. While the dialog is on its way the page darkens and Escape calls it off.
- **feat/vs-settings' `on-demand`** was read and is the same idea. `asked()` adds the wait, Escape and the sentence of the brief, and needs no `giveUp`: it calls the dialog's own `onClose`, `onCancel` or `onOpenChange`, which covers all 15 uses there. That branch was not taken in. At its merge its nine files change `onDemand(load, giveUp)` to `asked(load)`, and `components/companies/on-demand.tsx` goes.
- The kit's `Question` and `asked()` share one hook, `useAskedPart` (`packages/ui/src/asked.tsx`).
- **Changed here:** the four files no open branch draws anew: the agents' inbox, Knowledge, the playbook and Leftover stock.

**The 49 files still on `dynamic()`,** under `apps/web/src/components`, by the branch that takes each off the list. The third column is what the source test will name at that branch's merge, from running it over each branch today; `feat/vs-home-work` carries the others' files too.

| Branch | On the list | New on the branch |
|---|---|---|
| `feat/vs-buying` | procurement/receive-screen, procurement/vendors-screen | procurement/add-vendor, procurement/vendor-tasks |
| `feat/vs-customers` | customers/account-screen, documents/customer-documents, duplicates/account-duplicates, duplicates/duplicates-screen, leads/lead-board-screen | calling/exit-checks, calling/outcomes, customers/customer-screen, leads/lead-actions, leads/leads-list |
| `feat/vs-home-work` | none | catalogue/record-more, dealer-credit/credit-button, dispatch/dispatch-tasks, inventory/counts/count-tasks, inventory/counts/counting-screen, inventory/counts/start-count, inventory/hub-tasks, inventory/item-tasks, inventory/serial-more, pricing/new-list, procurement/add-vendor, procurement/vendor-tasks, projects/papers-tab |
| `feat/vs-leads` | calling/calling-screen, converting/lead-workspace | calling/exit-checks, calling/outcomes, leads/lead-actions |
| `feat/vs-money` | finance/expense-claim-screen, finance/expense-reimbursements-screen, finance/reconciliation-screen, tally/tally-checks-screen | none |
| `feat/vs-people` | expenses/my-expenses-screen | none |
| `feat/vs-people-hr` | hr/people-screen, hr/person-screen, hr/salary-sheet-month-screen, hr/salary-sheets-screen | none |
| `feat/vs-prices` | catalogue/items-screen, catalogue/kits-screen, orders/dealer-credit-screen, pricing/price-master-screen | catalogue/record-more, dealer-credit/credit-button, pricing/new-list |
| `feat/vs-projects` | none | projects/papers-tab |
| `feat/vs-returns` | inventory/raise-claim-button, inventory/warranty-claim-screen | dispatch/dispatch-tasks, inventory/counts/count-tasks, inventory/counts/counting-screen, inventory/counts/start-count, inventory/hub-tasks, inventory/item-tasks, inventory/serial-more |
| `feat/vs-sales` | finance/order-payments-panel, loans/order-loan-panel, quotes/quote-screen | none |
| `feat/vs-settings` | companies/companies-screen, finance/payment-terms-screen, loans/lenders-screen, profile/sign-ins-panel, roles/role-editor, tax/tax-settings-screen, whatsapp-templates/templates-screen | none |
| `feat/vs-settings-people` | hr/holidays-screen, hr/offices-screen | none |
| `feat/vs-settings-systems` | activity/activity-screen, privacy/privacy-incidents-screen, privacy/privacy-register-screen, tally/read-again-button | tally/tally-asks |
| `feat/vs-settings-work` | lead-sources/lead-sources-screen, pipelines/pipeline-card | pipelines/commission-screen, pipelines/partners-screen, pipelines/pipeline-form |
| `feat/vs-shell-panels` | design/component-gallery | none |
| `feat/vs-stock` | dispatch/dispatch-actions, inventory/hubs-screen, inventory/serial-screen, inventory/stock-card-screen | dispatch/dispatch-tasks, inventory/counts/count-tasks, inventory/counts/counting-screen, inventory/counts/start-count, inventory/hub-tasks, inventory/item-tasks, inventory/serial-more |
| `feat/vs-visits` | schedule/schedule-screen | projects/papers-tab |
| `fix/fu-erase-own` | privacy/privacy-case-screen | none |

On `feat/vs-sales` (its three), `calling-screen`, `customer-documents`, `lead-board-screen` and `component-gallery` the branch still has `dynamic()` today.

**Forms the test will name at a merge:** `feat/vs-leads` New lead and Walk-in, and `feat/vs-customers` New lead: they say `method="post"`, which is held all the same; take the `method` out, and their `useTypedEarly`, which the page's script now does (`boxesAsSent` stays for their guard). `feat/vs-visits`, and `feat/vs-home-work` after it, `paper-form`, `away-form`, `crew-form` and `visit-form`: a bare hidden submit button; on a `FormPage` it can go. `feat/vs-settings-systems`' `assistant-record` is a search kept in the address and joins that list. `feat/vs-insight` takes the stock report off it.

**What a held press says, and when it ends.** The button is dimmed. After a second the page shows, and a screen reader reads out politely (an `output`): "The page is still loading. What you pressed is done as soon as it is ready." After 20 seconds the button is free and the page says: "The page did not load fully, so nothing was sent. Check your signal, then press the button again. If that does not help, refresh the page." Everything typed is still there. A second press is held in the same way: it does not go by the address, and both sentences come again. If the scripts come after the button was freed, nothing is sent by itself; the next press is a normal one. A unit test and a journey (every script refused, two presses) hold this.

**The two proofs asked for.**
1. **A visitor who is not signed in gets nothing of it.** The script stands in the staff layout only. The HTML of `/`, `/privacy`, `/sign-in`, `/forgot-password`, `/set-password` and an unknown page holds none of it, nor does `/leads` asked for without a session, which goes to sign-in; a journey checks five of them. Their scripts carry one new thing, the few lines that keep an early email on the two sign-in forms. Those two pages load 0.1 kB more script (163.1 of 170, 162.6 of 167); the other public pages load what they did.
2. **Scripts broken for good:** as above, free after 20 seconds, with a sentence.

**With scripts turned off altogether** the inline script does not run either, and the browser sends a form as it did before. Tried as an Executive on 79 pages, among them all 43 that the trial found with a form in their HTML:
- **Most pages show nothing without scripts.** On New lead the page's own part is empty, no box and no button; Walk-in, Customers and Orders are the same. Their content waits behind the loading picture, which only a script takes away. So a form with a person's details cannot be pressed.
- **A few pages have no loading picture and show in full,** and there a form can be pressed. **`/settings/pipelines` is the one that sends what was typed:** saving a pipeline goes to `/settings/pipelines?name=…&lockHours=48&…`, with the pipeline's name and its hours, no person's detail. Nothing is saved. Only somebody signed in who may change the settings, and then turns scripts off, gets there.
- `/knowledge` and `/settings/notifications` send only a bare `?`, since their boxes have no names. On `/ask` and `/voice` the buttons are off.
- The page of a single knowledge file shows one too; it was not pressed, but its one box has no name either (`knowledge-file-screen.tsx`).
- Sign-in does nothing without scripts, so nobody gets in that way.

**Left as it is.** It would matter if an area drew a form with a person's details on a page with no loading picture.

**Put-in faults that no test noticed.** In the run at 691ceb721, 17 faults were put in and two passed 11 of 11:
- *The marks stay after a second press.* The test's form guarded itself, so a second sending could not show. The test now uses a form with no guard, and the fault fails it.
- *What is typed on while the page takes over is told again.* The line changed nothing a person could see (the page only heard the same words twice), so the line went, not the test.

Six more faults went into the new part (never freed; no word while it waits; a press given up made later; the word stays; the marks stay; the words not escaped), and each fails a test.

**The journey that still failed at 12:25 UTC** was "a new lead on a slow line" on the phone, in both attempts: a fault of the test. It counted the customer by table row, and the phone shows cards. There was one record. It counts rows or cards now.

**On the code before,** all five journeys of `early-press.spec.ts` as it then was fail on `feat/vs-shell` at 31d8c7713 (two of them for what they show: `?q=Nobody+Of+This+Name` in the address, and the early email gone), and three of the unit tests.

**Pictures, before and after,** the build of `main`'s sources and this one on the same machine, once the pages are ready: sign-in, forgotten password, New lead, Walk-in and Customers in light, dark and on a phone. 14 of 15 are the same to the byte. Walk-in in light differs in a strip 7 pixels wide along the right edge of its boxes, the drawing of round corners; looked at, nothing is moved or dimmed.

| Check | On | Result |
|---|---|---|
| `form-rules.test.ts` with `main` at 63a819c69 taken in | 7a2d83627 | 6 passed: no new form or dialog breaks a rule |
| `pnpm typecheck` | 7a2d83627 | 12 of 12 |
| `pnpm format:check`, `pnpm copy-lint` | 7a2d83627 | clean |
| Unit tests | 7a2d83627 | `web` 3,496 passed, 1 skipped; `@shakti/ui` 265; `copy-lint` 20 |
| `pnpm lint`, whole | 7a2d83627 | clean |
| `pnpm build`, `js-budget` | 7a2d83627 | built; all 139 pages within their unchanged limits, at most 0.5 kB larger |
| `early-press.spec.ts`, three projects | 3df458d45 | 41 passed (21 journeys, 20 sign-ins of the set-up) |
| 18 neighbouring files, with pictures, seeded again on a used database | 3df458d45 | **84 failed**, 419 passed, 9 skipped, 21 did not run. Every first attempt failed on a picture alone, about 1 % of the pixels (this machine draws letters otherwise than the baselines' image). It proves nothing past each test's first picture |
| The same 18 files and `early-press.spec.ts`, three projects, `--ignore-snapshots --retries=0`, a new and empty database seeded once | 70cf5f9ae | **545 passed** (20 of them the set-up's sign-ins), 0 failed, 9 skipped, 0 did not run |

The 9 skipped are those files' own rules, cases that run in one project only: `agents` (two cases), `content-policy` and `notifications` in dark and on the phone, and `deferred-menus` on the phone.

**Not run:** `pnpm test:security` (no schema, command, query or suite touched); the pictures against their baselines, which need the Playwright image; `check-doc-links.py` names one line, in `fu-label-files.md`, which is `main`'s.

### 24-12-2026, the lead: the review, and the fix round

A press held for somebody must never do what they no longer want, nor save what they did not type. **H1, H2, M1, M2 and M3 now,** by the reviewer's fixes, each with the reviewer's own scenario as its test in a real browser, the scripts arriving in parts:

- **H1.** The boxes are read in the capture phase, before React can stop the event, and compared once more when the press is made; when they differ, the press is not made and the sentence says to look at the form and press again.
- **H2.** Leaving in any way ends it: a link, Cancel, Back, another address, Escape. The sentence names the way out ("Press Escape to stop"; on a phone a button *Do not send* in it).
- **M3.** Each of the 21 forms put in is a case of the test, named or held.
- **L1, L2, L5, L6 and L7** in the same round. **L4:** the sentence stands where it covers no box, and the second one goes at the next typing. **L3** goes with `feat/vs-leads`; write it at the end of that run file.
- "On `main` too": a dialog of Knowledge, the playbook and Lenders gives the focus back to the button that opened it: here, three lines. The password changed twice early: the second is answered as done and nobody is sent away with an error.

`report: fu-early-press fixes`; seat 20 looks again.

### 25-12-2026, the fix round: seat 4 (lane 1008), seat 6 (lane 1084), then seat 4 (lane 1124), Opus 5.6 at high

Seat 4 built the round in eight commits and stopped at its limit without a report. Seat 6 read its diff against the ruling, ran it, mended what did not hold and proved each test by taking its mend out again. Lane 1124 took `main` in, ran the journeys that waited, and found the change of password still broken. No finding was missing. Partly there: L5 (its journey could not fail), L7 (one of its two cases), the phone number of H1 (its journey failed on two of three projects, since two people cannot have one number).

| Finding | How it stands | Its test, and what it said with the mend taken out |
|---|---|---|
| **H1** | Typing is heard on the way down. At the press every box is noted as the person sees it; when the press is made they are read again, and a difference ends it: "The form changed while the page was loading, so nothing was sent. Look it over, then press the button again." | Journeys, the scripts in two parts (`holdScriptsInParts`: shell, then page): *saves the phone number typed as the page takes over*; *counts as it then stands: a village emptied, a choice set back*; *by the page itself stops the press*. The second fails when typing is heard on the way up, the third without the second look. The first holds by two mends, the ear and the reading at the press, and fails only with both out: the old number is then in the box |
| **H2** | A link, Cancel, any button but a form's own, Back, another address, a page that goes, Escape and *Do not send* all end it, with "Nothing was sent. Press the button again when you are ready." The waiting sentence says "Press Escape to stop."; where there is only a finger it leaves that out and has the button *Do not send* | Journeys: Cancel, the menu, another address, Back, Escape, *Do not send*, the next page slow and this one getting ready meanwhile; no customer. With nothing ending it: seven of seven fail |
| **M1** | Each held press has its own time; one clock looks at all of them | Journey on a page with the staff page's own script and two forms. Fails with the clock stopped by any submit |
| **M2** | "Check your signal and try again. If that does not help, refresh the page." | The journey with no signal reads it whole, and fails without it |
| **M3** | `form-rules.test.ts` reads `.ts` too and names each way the reviewer put in: `next/form`, `createElement` in either kind of file, a spread, a tag in a variable, `submit()`, HTML in a string, `<input type="submit">`, `asChild`, an `id` that no button names; among dialogs `dynamic` or `lazy` under another name, inside an object, or closed by a word of its own | 35 forms and 7 dialogs, each a case. `next/form` was also put in a file of its own, and named |
| **L1** | A form is read past its boxes' names (`Element.prototype`) | Journey in Chromium, a form with twelve such boxes. Fails when the form is asked by its own names |
| **L2** | The time is noted at the press and compared by the clock on the wall | Journey: no timer runs, an hour goes by, the scripts come; nothing sent. Fails without the look |
| **L3** | For `feat/vs-leads`, below | |
| **L4** | The sentence stands under the form, in room the page makes for it, and the last one goes at the next typing | Journeys on four pages at three widths and with letters twice the size: it covers no box, button or link, and axe finds nothing. Fails without the room, and with a sentence that stays |
| **L5** | One question at a time | A unit test, and the journey on a vault's page, whose two questions know nothing of each other. Seat 4's stood on the playbook, which has only one question at a time, and passed with the mend out. This one fails without it |
| **L6** | Both sentences corrected | read |
| **L7** | Cases for each of a set of choices, with and without a press, and for the words while another press waits | Both fail with their line out. Without a press the first had no case |
| **Focus** | `asked()` gives it back to what opened the dialog, for every dialog, so Knowledge, the playbook and Lenders have it without a line of their own; Lenders is `asked()` now and off the list | Journeys on the three, closed by Escape and by Cancel, fetched and already here. Fail without it |
| **Password** | Mended by lane 1124; it did not work before. The form is held like any other and goes once, by the page's own code. The second press is told nothing by itself: it stays in the page and joins the first, so the server sees one change, with every check of the old password and of the session as it was, and nothing about either is given away. **One half of the ruling is not met:** the person stays signed in and on their profile, but reads no "Your password is changed." See the question below | Journey: two presses, one post answered 200, back on the profile, then *Home*; the new password signs in from another browser. With the post let go it is answered 307, and the person stands on "Server Action unavailable."; with the form's former button no post goes |

**Mended by seat 6 in the script,** each with a unit test that fails without it:
- **A box the browser filled in by itself** (a password manager, a page brought back) told nobody, so the page saved it as empty while it showed it. What the boxes hold at the press now counts as typed. Also a journey on Walk-in.
- **A value the page only tidies** (spaces, capitals) no longer stops the press. No form does so today; `main`'s PIN code box cuts its spaces.
- **A button the page itself had dimmed** stays dimmed after a press that was dropped.
- **When React draws the whole page anew** the sentence comes back; it stood on the thrown-away page before.

**Found by lane 1124, when the journeys first ran: the change of password**
- Its form had the public pages' button (`components/form-button.tsx`), which never says that the page is ready. Since the post was held, an early press there was held for 20 seconds and then given up: no password was changed. The form has the kit's button now, of the same size and colours.
- `form-rules.test.ts` names a staff form with that button, and fails if a staff page takes one of the five public forms. It named this form before the mend, and no other.

**A question for the lead, on `main` too: nobody who changes their password reads that it is changed.** Seen on this build with the page ready and one press. The change ends the old sign-in and gives a new one, and Next draws the page again in the same answer. `resolveSession()` (`auth/current-principal.ts`) reads the cookie the browser had sent, finds that sign-in ended and leads to the sign-in page, which knows the new one and leads back. The person ends on their profile, signed in, with the boxes empty and no word; the email about the change does go. Likely mend, not tried: read the cookie through `cookies()`, which holds the new one within that answer. That is signing in, where I was to change nothing, so it is not built, and the journey does not ask for the sentence. Built here, or in a slice of its own?

**What was looked at besides**
- **Colours changed while a press waits:** pressing the menu ends the press, and says so; the sentence stands in the new colours. A journey. There is one language, so no change of it. The person's menu does not open before the page's part has come, with or without a held press: the shell's own way, not touched.
- **Escape in a search box** empties the box, ends the press and keeps its sentence. **Escape with nothing waiting** goes to the menu or dialog as before.
- **The policy:** the script is one text with the request's nonce, however the script files come. No style is written into the HTML.
- **The script's own weight,** in the served page with its sentences: 4.8 kB, 2.3 kB packed; it was 2.1 and 1.0. A key costs 0.04 ms on a processor slowed six times; it was 0.03.
- **The page's weight:** no limit raised, 153 pages within; the nearest is Calling, 198.8 of 199 kB. Lighthouse was not run.

**For `feat/vs-leads`, to stand at the end of its run file** (`main` does not hold that branch at f89d5d880, so its merge does this; the branch is not this lane's to push to):

> **From `fix/fu-early-press` (its finding L3), at the merge.** On Calling and Converting, Enter in the search before the page is ready was held and never sent on, since the old search has no button. `lead-search.tsx` has a submit `Button` of the kit, which mends it: take the line `components/calling/calling-parts.tsx` out of `NO_BUTTON` in `apps/web/src/form-rules.test.ts`. That test will also name:
> - four forms with `{...guard.boxes}` spread on them (`leads/new-lead-form`, `leads/qualification-card`, `leads/walk-in-form`, `sizing/sizing-panel`): write `onFocus={guard.boxes.onFocus} onInput={guard.boxes.onInput}` instead;
> - `method="post"` on New lead and Walk-in: take it out, with `useTypedEarly`, which the page's script now does;
> - three dialogs, `calling/exit-checks`, `calling/outcomes` and `leads/lead-actions`: `asked()` in place of `dynamic()`; and take `calling/calling-screen` and `converting/lead-workspace` off `STILL_DYNAMIC` once theirs are.

**`main` is taken in** at f89d5d880, by a merge commit; it had not moved when this was written. Six files clashed, and both sides stand in each:

| File | How |
|---|---|
| `en.json` | in `common`: `questionComing`, this branch's longer `questionNotOpened`, one `notNow`, then `main`'s `changed`, `openFailed`, `tryAgain`, `shown` and `firstShown` |
| `form-page.tsx` | this branch's fragment with `FormReady`, and `main`'s `note` |
| `docs/08-design-system.md` | two rows of one table, both kept |
| `question.tsx` | the imports; `main`'s `ChangedFactsProps` beside this branch's `asked` |
| `styles.css` | two blocks at one place, each closed by its own brace |
| `copy-lint.config.json` | `main`'s eleven new button keys and `doNotSend` |

The source test over the merged tree: `main`'s new forms and dialogs break no rule. Six lines of `STILL_DYNAMIC` are gone, since `main` drew those screens anew without `dynamic()`: the person's own claims, the claim, its repayments, reconciliation, the privacy case and Tally's checks. Nothing was added to a list to pass it.

| Check of the round, on the merged tree | Result |
|---|---|
| `pnpm typecheck`, `pnpm lint`, whole | clean |
| `pnpm format:check`, `pnpm copy-lint` | clean |
| Unit tests | `@shakti/ui` 308 passed; `web` 4,098 passed, 1 skipped |
| `pnpm build`, `js-budget` | built at 2133798d3, the last change of the app's code; all 153 pages within their unchanged limits |
| `early-press.spec.ts`, no pictures, no retries | 59 passed in each of the three projects |
| The pages touched: `knowledge`, `knowledge-audio`, `playbook`, `loans`, `leads`, `walk-in`, `public`, `sign-ins`, `session`, `profile`, `handover`, `click-to-dial`, `mail`, `deferred-menus`, `leave-guard`, `content-policy` | light 155 passed, 1 skipped; dark 127 passed, 29 skipped; phone 127 passed, 29 skipped (the skips are the files' own) |
| `main`'s newest pages, light only: `hr`, `home`, `expenses`, `expense-approval`, `finance`, `privacy`, `my-work` | 84 passed |
| `check-doc-links.py` | one line, in `fu-label-files.md`, which is `main`'s |

The database was new at the start; `e2e:seed` ran on it four times, since the journey of the password changes the password of a person whom the others of that file sign in as, and the seed sets it back. So a second local run of `early-press.spec.ts` needs the seed first.

**Not run:** `pnpm test:security` (no schema, command, query or suite touched), Lighthouse, a real phone, Safari and Firefox.

**Pictures to make:** none of this round's own, but look at *My profile*: the button *Change password* is the kit's now, of the same size and colours at rest, and I did not compare it with the baseline. The two sentences change no page at rest; only a dialog that did not open shows the longer message, in no picture.

### 25-12-2026, the lead: the fresh database

GitHub's queue is full until about eleven, so this one is made in the seat: the seat session runs `bash tools/integration/fresh-db.sh` for this slot's own database, as `seats/readme.md` allows it, and starts the lane again. Take `origin/main` (#493, Home) in first, then run what waited. The lead runs GitHub's whole check once `report: fu-early-press fixes` stands.

### 25-12-2026, 17:07, the lead: N1 to N5, and the join

Thank you, seat 3; trying each mend in the served page saved a round. You build them yourself, all five as you wrote them, each with its test seen red once; N1 also for a box one is typing in while another was pressed. I read the difference.

Then take `origin/join/two` in by one merge commit (`187def5d7` or later). Nine files clash:
- `packages/ui/src/asked.tsx`, `components/screens/asked.tsx` and its test were made on both sides: `join/two`'s stay, with what yours has beyond them.
- `knowledge-screen.tsx` is gone there; its forms stand on the new pages of the vault and the playbook. **Every page that is new on `join/two`** (the assistants, HR's people, visits, purchasing, Stock, all the settings) falls under this slice's test over the source: run it after the join and bring what it names under the rule. Do not list a page as an exception that can keep the rule.
- No limit is raised: say what the kit's part weighs on the ten fullest pages.

The whole checks, web's suites, the journeys of this slice and one with the scripts held back on a new page of each area. `report: fu-early-press joined`. The word that is missing at the change of password stays for a slice of its own.

### 25-12-2026, seat 3 (lane 1177): N1 to N5 and the join

**The five findings.** Each unit test was seen to fail with its mend out; each journey too, on the served page of one build with the mend taken out of it, light. The page's file was put back each time.

| | Mend, in `packages/ui/src/early-press.ts` | Its journey, which fails without it |
|---|---|---|
| **N1** | A press waits until 1.5 s have gone by since the last letter **in any box of the page**, within its 20 s. If somebody types until the end of them, "Nothing was sent. Press the button again when you are ready.", since the page did load | *waits for the end of the word that is typed as the form gets ready*; *waits while somebody types in the box of another form* |
| **N2** | The dashes and strokes of a date say nothing (`11012027`, `11/01/2027`). A minus before a number stays: a page that took it away would save 5 for -5 | *somebody joins the staff once, their day typed without dashes* |
| **N3** | The page stays when the person went to a box after the press, or typed since. After Enter in a box the sentence still comes into view | *never takes the page away from the box one types in* |
| **N4** | Enter on *Do not send* is left to the press of that button. Escape there, and the end of the time, lost the focus too: it goes back to the form's button now | *is never made after Enter on "Do not send"*, and after Escape from it |
| **N5** | `pressAtOnce()` in `support/held-scripts.ts` presses for real, and fails if ten seconds go by in between | The three journeys: with a script that takes a second press for a new one they fail, with two walk-ins or two posts |

**Found by the new journeys, and mended**
- **What was typed in a part of the form that is fetched later was put back** (High in kind, though nothing was saved wrongly: the press ended with "The form changed"). The lines of a purchase order are such a part: 12 was typed, 10 stood there. The script now waits for the parts of a form, for 20 s at most, also when React draws one anew, and a press in between is held.
- **A box the page itself ticks and shuts** no longer stops the press: the lead of a crew among its members.
- **What was typed early did not count as a change** on the item, kit, company and settings forms, so they could be left without the question. `formAsDrawn()` in `form-ready.tsx`, with a test.

**The join:** 5a710eea8, one merge commit of `origin/join/two` at **187def5d7**. The lockfile did not change; no migration.

| File | How |
|---|---|
| `inbox-screen.tsx`, `playbook-screen.tsx`, `lenders-screen.tsx` | `join/two`'s, whole |
| `knowledge-screen.tsx` | gone, as there |
| `packages/ui/src/asked.tsx`, `components/screens/asked.tsx`, its test | `join/two`'s text is contained in this branch's, which has the way back for the focus and one question at a time beyond it |
| `docs/07-security.md` §8 | this branch's sentence on forms and `join/two`'s on the camera, both |
| `copy-lint.config.json` | `join/two`'s names and `doNotSend` |
| `en.json` | git saw no clash, but had put two words in `common` in twice, the shorter sentence last; they are there once, with the longer one |

**The test over the source** named 13 files with forms and 20 with dialogs on the new pages.
- **Forms:** eight pages (a paper to approve, time away, a crew, a visit; the papers, the answer, the details and the people of a project) had a Save that was no button of the form, so an early press did nothing and said nothing. It is the form's own now. Five spread what a hook gives them; the two words stand on the form by name. Two have their button in another file, which the test now follows by the name of the id both share, with five cases.
- **The rule is stricter by one step:** a page that is one form also needs a button that sends it. No file broke that after the mends.
- **Dialogs:** 32 are `asked()` now, in 19 files. 25 lines of `STILL_DYNAMIC` are gone. One word is new among the parts of a page: `RolesForm`, a whole page drawn by the server, which `asked()` would leave empty.
- **What stays listed** stands on branches that are not in `join/two`: `vs-leads`, `vs-customers`, `vs-sales`, `vs-returns`, `vs-settings-systems`, `vs-shell-panels`. So the note for `feat/vs-leads` above still waits for its merge. The test read those branches' tips as well: beyond the note it will name `leads/lead-actions.tsx` (`vs-customers`) and `returns/leftover-stock.tsx`.

**Weights,** kB of first load. Before is `join/two` at 187def5d7, built here; after is 86f6da944. No limit was raised; all 199 pages are within theirs. The ten nearest to their limits:

| Page | Before | After | Limit |
|---|---|---|---|
| `/inbox` | 192.6 | 192.9 | 193 |
| `/knowledge/files/[knowledgeFileId]` | 188.5 | 188.9 | 189 |
| `/ask` | 189.0 | 189.5 | 190 |
| `/converting` | 201.2 | 201.3 | 202 |
| `/projects` | 191.0 | 191.2 | 192 |
| `/calling` | 197.8 | 198.0 | 199 |
| `/orders/[entityId]/[orderId]` | 210.7 | 210.9 | 212 |
| `/admin/teams` | 208.6 | 208.9 | 210 |
| `/procurement/orders/[id]/edit` | 186.7 | 186.9 | 188 |
| `/customers/[accountId]` | 191.6 | 191.7 | 193 |

- The kit's part is 0.1 to 0.3 kB; `asked()` adds about 0.5 where a page had none. The price master's pages are 1.2 kB lighter without `dynamic()`.
- The script in the page itself is 5.5 kB, 2.5 packed (it was 4.8 and 2.3), and counts in no limit.
- The first two would have been over by 0.3 and 0.1. The inbox now fetches what sends an answer with the rest it fetches once the list stands, and the question that archives a file is a part of its own, as Ask's is.
- **Take care at the next merge:** the build shares out the framework's own parts in one of two ways, and in the other every page weighs 0.5 kB more. A small change elsewhere can so push these two over.

#### Where it stands

The code is in `packages/ui/src/early-press.ts` (the page's first script), `form-ready.tsx` beside it and `apps/web/src/form-rules.test.ts` (the test over the source); the journeys in `apps/web/e2e/early-press.spec.ts`, `early-press-areas.spec.ts` (settings, visits, the assistants, people, purchasing) and one in `stock-counts.spec.ts` (Stock).

| Check | On | Result |
|---|---|---|
| `pnpm build`, `js-budget` | 86f6da944, the last change of the app's code | built; 199 of 199 within |
| `pnpm typecheck`, `format:check`, `copy-lint` | 08b0ea6cd | clean |
| `pnpm lint`, whole | 13738680d | clean |
| `pnpm test`, all packages | 08b0ea6cd | `web` 5,210 passed, 1 skipped; `domain` 4,863; `ui` 357; `contracts` 403; `db` 259; `tokens` 218; `tally-connector` 151, 1 skipped; `voice-agent` 72; `voice` 51; `copy-lint` 20; none failed |
| `early-press`, the areas, `stock-counts`; no pictures, no retries, a new seed before each | 86f6da944's build | light 79 passed; dark 79; phone 78 and 1 failed, *a limit of an assistant*, which took the table's hidden row; mended, and the areas' file passes there |
| 35 files of the pages whose dialogs and Save buttons changed, light | the same | 264 passed, 8 skipped (the files' own), 1 failed: see below |
| The same on the phone | | **not run: it wants a fresh database.** After the light run the seed stops at the sizing assistant's suggestion ("ended filtered, not proposed"), since those journeys change prices, and the sign-ins with a code then fail (18 passed, 10 failed, 245 did not run). That says nothing about the pages |
| `check-doc-links.py` | | two lines, in `fu-label-files.md` and `vs-assistants.md`, both as `join/two` has them |
| `pnpm exec turbo run test:security --concurrency=1 --filter=web` | | **not run: it wants a database of its own** |

**One journey fails that is `join/two`'s own:** `handover.spec.ts:144` looks for "Open the customer to deal with it, then mark it as done here."; the inbox says "Call the customer, or give the lead to someone. It leaves the inbox once the lead is given, or when you mark it as done." The sentence and the part that draws it are as at 187def5d7. I left the journey.

**The five that failed in the first run on the joined tree** (12c5bbfa2, light, 74 passed)

| Journey | Cause | Mended by |
|---|---|---|
| A purchase order is changed once | The script's fault with a part that comes later, above | 8058caa09 and ce1f3e0ad |
| A question with no signal | The vault fetches its question before it is asked since the join, so it opened | The journey stands on the price lists |
| The sentence stands clear, Customers | N3's first mend also kept the page still after Enter in a box | 8058caa09 |
| The focus goes back, Lenders | The button is called *Add a lender* since the join | The journey's name for it |
| Two questions, one at a time | The vault's list has no *Archive* since the join | The journey stands on the playbook |

**Pictures that change:** none that I know of; no baseline was compared or made. The page at rest is the same, and the hidden buttons that went were in no picture.

**Not run:** Lighthouse, a real phone, Safari and Firefox, the whole journeys in all projects.

**For the lead**
- **Two databases are wanted,** each new, or one after the other on this lane's port 54332. From the worktree, after `. tools/integration/lib.sh`, each through `bash tools/integration/heavy.sh`:
  1. Web's suites: `pnpm exec turbo run test:security --concurrency=1 --filter=web`.
  2. The phone: `pnpm db:migrate && pnpm db:seed && pnpm --filter web e2e:seed`, `NODE_OPTIONS=--max-old-space-size=4608 pnpm build` if `apps/web/.next` is gone, then in `apps/web` `pnpm exec playwright test --project=phone --ignore-snapshots --retries=0` with the 35 files: `ask`, `agents`, `autonomy`, `knowledge`, `knowledge-audio`, `playbook`, `catalogue`, `dealer-credit`, `dispatch`, `dispatch-gates`, `inventory`, `inventory-home`, `schedule`, `project-visits`, `projects`, `subsidy`, `triage`, `document-collection`, `lead-sources`, `pipelines`, `settings-pipeline-save`, `price-master`, `settings-company`, `settings-people`, `settings-safety`, `labels`, `leave-guard`, `procurement`, `purchase-orders`, `profile`, `handover`, `deferred-menus`, `loans`, `returns`, `content-policy`, each as `e2e/<name>.spec`.
  3. Then this table's two lines, State and Next step, and `report: fu-early-press joined`.
- **Early presses that still say nothing** are of buttons outside a form (the first check's note), and of a button the server draws switched off, as *Ask* is while its box is empty: what was typed counts, and the button comes on when the page is here.
- **`onDemand()`** (`components/companies/on-demand.tsx`) does what `asked()` does, without the word that the question is opening and without one at a time. The rule holds; the two could be one.
- **N6** is not built, as it was not in your word. No file on the joined tree has more forms than buttons, but for those that share one footer, and none has the public button under another name.
- **A second local run** of `early-press.spec.ts` needs `e2e:seed` first. Name the files with `e2e/` and `.spec`: `early-press` alone also fits this folder's name, and the whole suite runs.

## Review

### 24-12-2026, seat 20 (lane 993), Opus 5.6 at high

**Verdict: no, not to the prep yet. Two High findings block it, H1 and H2; both are in `packages/ui/src/early-press.ts` and small, and a trial of each fix in the browser worked.** The idea is right and the rest of it held. Reviewed at 87b771e81, on the built app in Chromium, the script files held back by the test, a new database of its own, records counted there; people invented. Nothing in the code was changed.

| | Where | What goes wrong, for whom | How confirmed; on `main`? | Smallest fix |
|---|---|---|---|---|
| **H1 High** | `early-press.ts:94`, the `input` listener | **What is typed or chosen in the last moment before the form is ready is not counted, and the old value is saved as if it were right.** The scripts arrive in parts: the shell first, the form a little later. In between React has the page and stops the `input` event of a part it cannot serve yet on its way up, so the script, which listens at the end of that way, never hears it. Seen: (a) *Your phone for calls*, a new number typed and Save pressed in that moment: the old number is sent, the message says "Your phone for calls is saved", and the box shows the old number; (b) Walk-in, the village typed early and then emptied: it is put back into the box and saved with the customer; (c) Walk-in, "Interested in" goes back to "Choose one" and the form asks for it. The same shows on seven more pages (Ask, job costs, team attendance, valuation, Knowledge, two reports). The gap exists in every form: on a line slowed to 50 kB a second with a processor slowed four times it was about 0.5 s of the 4.5 to 5.5 s in which the form stood there unready; it is longer when the form's own file is slow | Run, records and posts read. New: on `main` the early press saved nothing | Listen on the way down: `addEventListener('input', …, true)`. Tried on the served page: (a) sends the new number, (b) saves no village. With a journey that lets the scripts through one at a time |
| **H2 High** | `early-press.ts:78-91`, nothing ends a held press but the clock | **A press is sent after the person has left or cancelled.** New lead, Save, then *Cancel* (or any link of the menu) while the page still loads: the next page takes its time on the same slow line, the old one gets ready meanwhile, and the lead is saved. The person ends on the list with no word of it. Escape does not call it off either, and the sentence names no way out | Run three times (Cancel, menu, another address), one customer and one lead each time. New: on `main` nothing was saved | Drop the marks and the sentence on `beforeunload` or `pagehide`, on a press of a link and on `popstate`; best on Escape too. `beforeunload` alone, tried on the served page: no record. `use-checked-form.ts` has the same rule for the public pages (`leaves()`) |
| **M1 Medium** | `early-press.ts:67-68` | **Any other form's submit silences a press that waits, and then nothing ends it.** `quiet()` clears the one clock for all. Form A waits, form B, which is ready, is sent: A's sentence goes, its button is still dimmed after 22 s, and A is sent whenever its code comes, however late | Run with the page's own script on a page of two forms. New | `quiet()` there only when no mark is left, as line 148 does |
| **M2 Medium** | `en.json`, `common.questionNotOpened` | **After a new version is put out, every page that was open says "Check your signal and try again" at each press, for ever:** the dialog's file is gone (404), and the signal is fine | Run, three presses. `main` shows the error screen instead (the builder's report) | Add what `earlyPress.freed` has: "If that does not help, refresh the page." |
| **M3 Medium** | `form-rules.test.ts`, `formFaults()`, `sources()` | **The source test lets forms through that go by the address.** Of 21 put in, one was named, a variable `method` (and the control was). Not named, and each would send its boxes in the address: `<Form action="/customers">` of `next/form`, the likeliest; `createElement('form', …)`, in a `.tsx` or a `.ts`; a spread `{...{ method: 'get' }}` on the form; a tag held in a variable; `form.submit()` in code; a form in `dangerouslySetInnerHTML`. Not named, and held for good: a form whose only button is `<input type="submit">` or a `Button` with `asChild`; a form with an `id` and no button anywhere. Not named among dialogs: `dynamic` under another name or inside an object, one closed by a word of its own (`onDone`) | Run, files put in and taken out. New test | Refuse an import of `next/form`, `createElement('form'`, `.submit()`, a spread on a form or on a submit button, and `<input type="submit">` and `asChild` as its button |
| **L1 Low** | `early-press.ts:67`, `:69`; `early-press.test.tsx`, "however its boxes are named" | A box called `elements`, `getAttribute` or `removeAttribute` makes the script fail before it holds the press, and the form goes by the address with what was typed. The test names `elements` and passes, since jsdom does not do what a browser does. No form has such a box today; the names stand in the code, so nobody's text can do it | Run in Chromium | `event.preventDefault()` cannot come first for the three kinds let go, so read through `Element.prototype` and clear the marks with `document.querySelectorAll`; or let the source test refuse those names |
| **L2 Low** | `early-press.ts:87-90` | The 20 s are the browser's clock, which stands still while a phone sleeps: opened an hour later, the press is sent | With a put-on clock (an hour later, the timers not run): sent. Not tried on a phone | Note the time at the press and give it up when more than 20 s have gone by |
| **L3 Low** | `calling/calling-parts.tsx` (on the `NO_BUTTON` list) | On Calling and Converting, Enter in the search before the page is ready is never sent on; the page says that it is still loading long after it is ready, and then that it "did not load fully" | Run | Goes with `feat/vs-leads`; both pages, not one, wait for it |
| **L4 Low** | `styles.css`, `output[data-early-note]` | On a phone the sentence lies over a box of the form, and the second one ("did not load fully") never leaves until the next press | Seen, 400 px | Take it away after a while, or at the next typing |
| **L5 Low** | `asked.tsx`, `AskedComing` | While a question is on its way the keyboard still reaches the page behind the darkness: two were asked, and two dialogs opened, one over the other | Run. On `main` too by reading, without the darkness | Leave out a second one while one is coming |
| **L6 Low** | `form-rules.test.ts`, `IN_THE_ADDRESS`; `07-security.md` §8 | The reason for `inventory/surplus` says "a company and a category"; the form sends a company and a **dispatch number**. And "no form sends what was typed by its address" leaves out the stock list, whose search words the page itself puts in the address (`stock-screen.tsx:69`); item names, no person's | Run | Correct the two sentences |
| **L7 Low** | `early-press.test.tsx` | Of twelve faults put into the script, six passed 12 of 12. Two of them change nothing a person sees; the other four: each of a set of choices counts, not only the last; the words go while another press waits; a select with none chosen is not compared with its first choice; typing in a ready form is kept | Run, each put back | A case for the first two |

**On `main` too, for the record, not this slice's:** the focus is lost to the page's start when a dialog of Knowledge, the playbook or Lenders closes (these name no `returnFocusTo`; Lenders is still on `dynamic()`, so it is not `asked()`). The change of a password pressed twice before the scripts goes twice, as the browser's own post: the password is changed and the person is sent to sign in. A page whose own file is missing shows the error screen, and what was typed is gone.

**Tried, and sound**
- **Twice:** three presses and Enter, one record. The answer lost after the held press and Save pressed again: two posts, one record, so the key holds. Two buttons of one form: the last one pressed. Two forms on the profile pressed early: both go, once each.
- **A changed mind on the page:** a box emptied after the press (before any script): the form says so and saves nothing. Away, and Back: nothing waits and nothing is sent; staff pages are `no-store`, and Chromium did not keep the page.
- **Held for good:** no scripts, free after 20 s with its sentence, also in a tab that was hidden for 25 s; nothing is sent when the scripts come after. One file missing: the error screen, no record, no sentence left over.
- **Addresses:** every form in the server's HTML, 104 on 43 pages as an Executive and 19 on 17 pages as a Team Lead, filled and pressed before the scripts; as the Executive also with the scripts in parts. Five were stopped by the browser's own look at a date typed wrong. No name and no number in any address or referrer; four searches by `get` and the change of password go by themselves, as said. The one word of ours found in an address is the stock list's (L6). The app's log holds none of it. Sentry's rules cut every query from an address (read).
- **The policy:** `script-src` as before, no `unsafe-inline`; the script has the request's own nonce, new each time, and is refused without it; its text is the same for two people on two pages, so nothing of a record is in it. All 125 staff pages opened have it; the landing page and an unknown page have not.
- **Scripts off:** the pages that then show a form are those the report names, and one more, a stock report, which is a search by `get`.
- **Questions:** nothing in the address, closed after Back and after a reload, Escape calls it off, the focus stays on the button with no signal.
- **Cost:** 2.1 kB in the page, 1.0 kB packed. On a processor slowed six times: 1.7 ms to run, 0.03 ms a key, 1.2 ms for a page of 36 forms.
- **Fields:** quotes, `<b>`, `&`, an apostrophe, commas, `?`, `=` and `#` arrive as typed. Sign-in and the forgotten password, pressed twice before the scripts and with no answer from the robot check: nothing sent, nothing in an address, the email stays.
- **The slice's own journeys:** `early-press.spec.ts` in three projects, `--ignore-snapshots --retries=0`: 41 passed. In the run before it, with `knowledge` and `leads`, 74 passed and six of these failed: this review's own sweep had renamed a line of business that they choose by name, and with the name put back they pass.

**Not checked:** picking, the change of a purchase order, the review and the sheet of a count and a privacy incident were not reached with a form in them (receiving goods was opened by hand and holds its press). A file box: none was met in the server's HTML, so none was tried. The source test's lists by branch were not compared with the branches. A real phone, Safari and Firefox (which may keep a page that was left, or put back what was typed), a password manager and a real robot check; another person signing in while a press waits; the pictures against their baselines; `pnpm test:security` (no schema, command or query touched).

### 25-12-2026, the check of the fixes, seat 3 (lane 1152)

**Verdict: may merge after two named fixes, N1 and N2,** both in `packages/ui/src/early-press.ts`, both a line or two, both tried in the served page and working. The old findings are mended but for two corners (M3, and L3, which waits for its branch). I did not write the first review: its scenarios were my script.

Judged at b14597568, the production build, Chromium, the script files held back and let through in parts (the shell, then the form), records counted in a database of this lane's own; people invented. Nothing in the code was changed: faults were put in and taken out, and `git diff` was empty after each.

**The findings again**

| | Now | How it was tried |
|---|---|---|
| **H1** | Mended | (a) *Your phone for calls* typed in the gap between shell and form: the new number is sent and stands after a reload. (b), (c) Walk-in, the name put right, the village emptied and the choice set back in the gap: nothing saved, the form asks for the choice; then one record, no village, the right name. A finished correction counts; one that is still being typed does not, see N1 |
| **H2** | Mended | New lead filled in whole, pressed, the next page slow and this one ready meanwhile: Cancel, a menu link, another address, Back, Escape, *Do not send*, closing the tab. No post, no record in all seven; the eighth, nobody goes, is one record |
| **M1** | Mended | The page's own script on a page of two forms, the second sent while the first waits: the first keeps its sentence, is freed after 20 s, and is not sent when its code comes later |
| **M2** | Mended | The dialog's file answered 404 three times: the whole sentence, the page and the focus stay, no darkness left; with the file back it opens |
| **M3** | Mostly | 21 forms and 4 dialogs put into files, then 8 forms and 2 dialogs of my own. All named but those of N6 |
| **L1, L2** | Mended | Their journeys pass; L2 with its look taken out fails four unit tests |
| **L3** | Open, as agreed | Calling and Converting still say "still loading" when they are ready; the note for `feat/vs-leads` stands above |
| **L4** | Mended | On a phone the sentence lies in its own room over the bar of a `FormPage`; the last one goes at the first letter |
| **L5** | Mended | Its journey passes; with the mend out the test in `asked.test.tsx` fails |
| **L6** | Mended | Read |
| **L7** | Mended | Both lines taken out, one after the other: one and four tests fail |
| **Focus** | Mended | The journeys on Knowledge, the playbook and Lenders pass |
| **Password** | Sent once; the word is still missing | Two real touches 0.25 s apart before the scripts: one post, back on the profile, signed in, nothing in an address or the log. The answer to the question is below |

**New findings**

| | Where | What goes wrong, for whom | How confirmed; on `main`? | Smallest fix |
|---|---|---|---|---|
| **N1 High** | `early-press.ts:310`, `make()` | **A press is made in the middle of a word, and half of it is saved.** The person presses Save, sees that the name is wrong and types it again while the page still loads; the page gets ready between two letters. The customer is saved as "Trial put r" for "Trial put right 729021", the form is emptied for the next customer, and the rest, "ht 729021", stands in the *next* customer's name | Run. On a slow line with nothing held by hand (50 kB/s, 400 ms, processor slowed four times), starting 0.3, 0.9, 1.5 and 2.1 s after the press: four of four. New: `main` saves nothing | A press waits until 1.5 s have gone by since the last letter in its form, within its 20 s. Tried in the served page: the whole name, one record. With it a journey that types as the form comes |
| **N2 Medium** | `early-press.ts:117`, `asText()` | **A date typed without its dashes stops the press, with a sentence that is not true.** The page puts the dashes in while one types, so people type `11012027`; early, the box keeps that. When the page comes it writes 11-01-2027, and the press ends with "The form changed while the page was loading". Every form with a `DateInput` that the browser lets through | Run: Ask for leave, a new purchase order, the change of one, Activity and three assistants' reports; with dashes typed, leave is sent. On eight reports and the valuation the browser itself refuses such a date before the script is asked. New | `replace(/[\s-]/g, '')` there. Tried: the leave is asked for, one record |
| **N3 Low** | `early-press.ts:169`, `scrollIntoView` | **The sentence takes the page away from the box one types in.** Press Save on a phone, go back up to the name: after a second the page jumps 849 px down to the sentence, and back at the next letter | Run. New | Only when the focus is not in a box |
| **N4 Low** | `early-press.ts:202` | Enter on *Do not send* loses the focus to the start of the page; Space and a touch give it back to Save. The key ends the press first, so the button is gone when its click comes | Run. New | Leave out Enter on the sentence's own button |
| **N5 Low** | `early-press.spec.ts:93`, `:235`, `:847` | **Three journeys press twice in name only.** Playwright waits until a button is not `aria-disabled`, so the second `click()` comes 20.5 s later, when the first press has been given up. They pass whatever a real second press does, and take 20 to 44 s each. | Run: 57 ms and 20,540 ms. I pressed for real, three times in 40 ms on Walk-in and twice on the password: one post each | `click({ force: true })` there |
| **N6 Low** | `form-rules.test.ts` | Not named, and held for good: two forms in one file with one button between them; the public button imported under another name. Not named, sent by the address: `next/form` fetched with `dynamic()` or handed on with `export … from`; a tag kept in an object; `form.method = 'get'` in code. Among dialogs: `R.lazy` of a namespace, and a loader kept in a word, when they close with a word of their own | Files put in and taken out. None of it was met in the source: of the forms that nine roles reach only L3's two are held for good | The first two are worth a case; the others are unlikely |

**On `main` too, not this slice's**
- **Walk-in takes the focus as it gets ready** (`walk-in-form.tsx:66`). Whoever is typing goes on in another box: "Chomu ne" stayed in the village, and "ar the old well" went into the name. For a person of several companies the first box is the company, and the letters choose one: typing "Sohan Agro Farms" set *Agro Solar Hub*. Worth a slice soon: take the focus only when nothing has it.
- **The signal lost after the shell has come:** the error screen in place of the page, all that was typed gone. New is that the page had just promised "What you pressed is done as soon as it is ready", and the promise goes without a word (`early-press.ts:184`). Nothing is saved. A follow-up: "Nothing was sent" on that screen.
- **Two people on one computer:** the first presses, the second signs in in another tab, the page comes: one record, in the second person's name. The same happens on a page that is ready, so a press that waits adds only its 20 s.
- **Buttons outside a form say nothing when pressed early.** *Send for approval* on a claim is one: no mark, no word, though the amount typed is kept.

**What else was tried, and sound**
- **A press wrongly stopped:** 152 forms on the pages of nine roles filled, 133 of them held (the rest have no button, were off, or are L3's). With dashes in the dates four presses were stopped, each rightly, since a choice took boxes away (the change of a purchase order, the job cost report).
- **Addresses:** no name, number or password in any address or referrer, but the stock list's own search words (L6). A search by `get` goes as before. The app's log since 10:55, the ten minutes and the password in it, holds none of the names, numbers or passwords; the logs before went with each new start.
- **Said once:** a watcher on the sentence heard it once while ten letters were typed, once at Escape, and once empty at the next letter.
- **Back:** the browser did not keep the page; it came back empty, with nothing waiting and nothing sent.
- **The search by Ctrl+K** does not open before the form's part is here, with or without a press; Escape then ends the press.
- **Journeys:** all 31 of `early-press.spec.ts` on the phone. By a slip of mine the whole phone project ran, on a database I had already used: 674 passed, 6 failed. With the names of the lines of business put back, which my sweep had renamed, and a new seed, 4 of the 6 pass. Two of `home.spec.ts` still fail (a team lead, a General Manager), in light too, where the round saw them pass. So I take it for my database's rows; that is not proven, and the lead's whole check will show it.

**Mends taken out,** each put back at once: the hour of L2 (four tests fail), the second look of H1 (one), the one question of L5 (one), the two lines of L7, what the browser filled in (thirteen), and in the built page the ear of H1 turned round (its journey *a village emptied, a choice set back* fails, and passes again after).

**Ten minutes with one thumb.** A phone of 400 by 860, touch only, 50 kB/s, 400 ms, processor slowed six times, nothing stored from before. The form stands there after 3.6 s and is ready after 8.

| Who, what | Second by second | Records | Would they know? |
|---|---|---|---|
| Tele-caller, New lead, Save twice | 5.0 Save, the button goes pale; 5.4 again; 6.7 "The page is still loading. What you pressed is done as soon as it is ready."; 8.1 ready; then the list and "Lead saved for …" | 1 | Yes |
| Store person, Walk-in, a change of mind | 5.0 Save; 6.1 the sentence; 6.5 *Do not send*, "Nothing was sent. Press the button again when you are ready."; 10.0 Save; 10.9 "Walk-in saved" | 0, then 1 | Yes |
| Store person, the phone turned at 6 s | the sentence is under the edge of the turned page, 78 px below what one sees; 9.7 "Walk-in saved" | 1 | Not while it waits, then yes |
| Store person, the name put right after Save | N1 | 1, half a name | Only from the short message |
| Store person, the signal lost at once | 1.3 s after Save the sentence; 20.3 "The page did not load fully, so nothing was sent …", everything still typed | 0 | Yes |
| The same, lost 1.5 or 2.7 s after Save | about 2 s later "Something went wrong on our side"; the form and what was typed are gone, also with the signal back | 0 | No: it does not say that nothing was saved |
| Field engineer, search of customers, Enter | 4.4 Enter; 5.5 the sentence; 9.0 the answer | | Yes |
| Field engineer, a claim | "You are not on the staff list yet" for the seeded one, so I looked at a tele-caller's: the early press of *Send for approval* does nothing and says nothing | 0 | No |

No name or number in any address or referrer of these.

**The question of the password: the cause is right, and the mend is safe; in a slice of its own.** Seen, with the page ready and one press: `POST /settings/profile` 200, then `/sign-in?reason=session_ended&returnTo=/settings/profile`, then the profile with empty boxes and no word.
- **Cause.** After an action Next renews what `cookies()` answers and leaves `headers()` as the browser sent it: `synchronizeMutableCookies()` in its `request-store.js` asks in a comment whether the headers need it too. `resolveSession()` passes on `headers()`, so it reads the sign-in that the change has just ended.
- **Safe, because** the value in `cookies()` can only be the browser's own or one that this very answer sets, and Better Auth checks its signature and its row as before; a sign-in that was ended stays ended. A sign-out in the same answer is then seen at once, which is right.
- **How to build it:** copy the headers and put in only the sign-in cookie, and only when `cookies()` holds another value than the request, so that every other request stays as it is. Leave the calls that change something (`auth.api.changePassword`) with the browser's own headers.
- **Its tests:** the word is read after a change; the old cookie is refused elsewhere; signing out; the first set-up of the authenticator app, which also gives a new sign-in.
- It stands at the door of every staff page, so it wants the authentication suite and a review of its own, and this slice need not wait for it. I read this and watched the answers; I did not try the mend.

**Not checked:** a real phone, its keyboard and its own reader; Safari and Firefox, which may keep a page that was left; a password manager; a file box (none stands in a form the server draws); receiving goods, picking, counts and an engineer's job sheet pressed early; the pictures against their baselines; `pnpm test:security` (no schema, command or query touched); Lighthouse; the whole journeys in light and dark.
