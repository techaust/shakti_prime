# A button pressed before the page is ready sends nothing by its address

| | |
|---|---|
| Branch | `fix/fu-early-press` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): personal details in an address |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026, from `feat/vs-leads`' report; built on seat 8, Opus 5.6 at high, from 24-12-2026 |
| State | built; `main` at 63a819c69 taken in |
| Next step | the lead's review, then the merge before the areas |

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

## Review
