# The small faults found after 16:00 on 23-12-2026: two fix slices, what goes to the visual build, and what is left

| | |
|---|---|
| Branch | `fu-late-finds-2` under `docs/` for this draft. The two slices: `fix/fu-told-before` and `fix/fu-missing-papers` on GitHub, from `main` (names: lead to confirm) |
| Runs on | seats of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B and A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)), with the reason in each brief (lead to confirm) |
| Usage | drafted by seat 9 (lane 681), Opus 5.6 at high, 23-12-2026 |
| State | draft, for the lead to read, edit and commit |
| Next step | the lead confirms the split and the points marked "(lead to confirm)", and cuts a run file for each slice |

**How it was made.** This follows the first brief (`git show origin/docs/fu-late-finds:docs/runs/phase7/fu-late-finds.md`), which sorted everything up to 16:00 (10:30 UTC). Read: `seats/tools/proposal-questions.txt` on `ops/seats` from its line of 16:00 on; the lanes in `seats/tools/seats.json`, to see which findings were sent to a slice's own fix round; and, on each `fu-*`, `vs-*` and `ai-held` branch, every line its run file gained since the first brief read it. A fault stands in a slice below only after its code was read on the branch named beside it, and after every other run file was searched for it. Nothing was run: each fault is confirmed by reading, or by the review that first ran it. The files read, and what was not, are [listed at the end](#the-run-files-read).

## The split
| Order | Slice | Holds | Tier | Waits for, on `main` |
|---|---|---|---|---|
| 1 | `fu-told-before` | a reply to a customer who has written again; an order cancelled without a word of its visits; a claim refused without saying which spend; a conversation closed that was not deleted; advice a person cannot follow | B | fu-inbox-knowledge, fu-visits-end, fu-money-confirm, fu-teams, fu-voice-fallbacks, fu-settings-safety, fu-group-writes |
| 2 | `fu-missing-papers` | which papers a customer lacks, told to people who may not read that project; four checks that fail by chance | A | fu-test-suites, fu-messaging-controls, fu-calling-lead |

- **The order is by harm to a person** (lead to confirm): a customer who gets an answer to a question they have moved on from comes first, then what one person can see of another's customer. Slice 2 waits for less, so it may well be built first; nothing in it needs slice 1.
- **They share no file.** Only slice 1 adds to `en.json`. Slice 2 alone has a migration.
- **Paths:** in the briefs, `components/`, `screens/`, `actions/` and `workers/` are under `apps/web/src/`; `commands/` and `queries/` are under `packages/domain/src/`.
- **Built before the visual slice of its screens:** slice 1 before `vs-insight` part 2 (the inbox and Ask), `vs-money` (claims) and `vs-sales` (the order's page). If one of them starts first, that point goes to it (lead to confirm).

---

## Slice 1: `fu-told-before`, a person is told before they send, cancel or lose something

| | |
|---|---|
| Branch | `fix/fu-told-before` on GitHub, from `main` once what it waits for is there |
| Tier | B: one new fact in an assistant's inbox query and one detail on a refusal; no migration, no new right (lead to confirm) |
| State | draft |

### Brief
Found by the fix rounds of fu-inbox-knowledge, fu-visits-end, fu-money-confirm and fu-group-writes. Each point names the branch its lines are of.

1. **A drafted reply says when the customer has written again.** (`fix/fu-inbox-knowledge` at `eefe602f3`.)
   - *Today:* a card in the Agent Inbox shows the message the draft answers, which is the newest one from before the draft was filed (`answeredMessagesSql()`, `queries/agents/inbox.ts:219`, `m.created_at <= i.created_at`). A later message is shown nowhere on the card (`components/agents/inbox-screen.tsx:601`), nor in the Edit dialog (`edit-suggestion-dialog.tsx:101`). `messaging.reply.send` checks the thread, the customer and that the draft is undecided, not whether the customer wrote since (`commands/messaging/reply.ts:29` on). An older draft stays open beside a newer one, since nothing closes it. So a person approves an answer to a question the customer has withdrawn or changed, and the customer gets it.
   - *After:* `InboxAnsweredMessageDto` (`packages/contracts/src/agents.ts:397`) also carries when the customer last wrote after the draft was filed, or null. The card, its question and the Edit dialog then say "The customer has written again since, {when}. Read the chat before you send this.", with a link to the chat.
   - The time only, not the newer message's words (lead to confirm): the chat is where a person reads on. The same `(thread_id, created_at)` index answers it, and a chat the reader may not read gives nothing, as today.
   - **Approving is not refused** (lead to confirm). The words may still be right, and the person now knows. In the chat itself the newer message stands right above the draft, so `screens/concierge/draft-line.tsx` stays as it is.
2. **Cancelling an order says what happens to its project and its visits.** (`fix/fu-visits-end` at `9f95b9d8c`.)
   - *Today:* the question says that the referral commission is cancelled and the lead stays won (`en.json:7915`, `orders.cancel.intro`, shown by `components/orders/order-screen.tsx`). It says nothing of the project. The worker then cancels a standard project with no step done, with its visits still to come, and tells the engineers; any other project is kept and its Project Manager is told to close it (`commands/projects/cancel-for-order.ts:58` on). A person who cancels an order to make it again learns of the lost visits from an engineer.
   - *After:* the question adds two sentences: a project with no step done is cancelled too, with its visits still to come, and its engineers are told; a project with work recorded, or one with a subsidy, stays open for its Project Manager to close.
   - One text for every order, with no new read, and no number of visits (lead to confirm). The number would need the order's page to read the project's visits, which a person who cancels orders need not be able to read.
3. **A claim that cannot be saved names the spend.** (`fix/fu-money-confirm` at `ed6eb4ab1`, its review's finding 10.)
   - *Today:* `checkLineRefs()` stops at the first receipt it cannot use and throws `expense_receipt_missing` without saying which line (`commands/finance/expenses.ts:114`). `actionFailure()` passes on a field for input problems only (`actions/result.ts:55`). The form shows "We couldn't find this receipt photo. Add the photo again." under all the spends (`components/expenses/claim-editor.tsx`, its last `FailureMessage`; `en.json:815`). It happens to the copy of a claim turned down whose photo the file checks refused: every spend says "A receipt is already saved for this spend", and none is named. With ten spends the person photographs ten bills, or gives up on the money.
   - *After:* the refusal carries the line it is about, in the shape an input problem has (`lines.2.receiptFileId`). `actionFailure()` passes on a field a domain error names itself, whatever its code. The form shows the sentence at that spend, moves the focus there, and no longer says that this spend has a receipt. `useFieldFailure()` (`components/screens/failure.tsx:50`) already does this for other forms. A spend whose job the person no longer reads (`expense_project_missing`) is named the same way.
   - The error's code and reason stay the same, since the field app reads them (`apps/field/src/sync/describe.ts:89`), and the new detail holds a position only, never an id.
4. **Deleting one conversation in Ask does not close another.** (`fix/fu-inbox-knowledge` at `eefe602f3`; `main` has the same.)
   - *Today:* `deleteOpen()` (`components/ask/ask-screen.tsx:252`) puts an empty conversation on the screen when the answer arrives, whatever is open by then. A person who deletes one, chooses another and starts to type sees it vanish, and the address changes with it.
   - *After:* the deleted one leaves the list, and the screen changes only when it is still the one shown. The file's own count of views (`view`) tells, as it does for a late answer.
5. **"Choose All companies" also says whom to ask.** (`fix/fu-settings-safety` at `7e5cb33e5`; the same on `fix/fu-group-writes`.)
   - *Today:* an Executive of three of the four companies who already has All companies chosen still reads these sentences, and cannot follow them: `catalogue_needs_all_companies` (`en.json:317`), `knowledge_needs_all_companies` (`:79`), `playbook_needs_all_companies` (`:225`), `agents_need_all_companies` (`:399`), and the catalogue's `groupNote` (`:5843`).
   - *After:* each ends as those of the hubs and Tax rates do: "If you do not work in every company, ask an Executive who does." A help page of these screens that gives the same advice says it too.
   - The Price lists' note (`priceMaster.groupListNote`, `:2055`) is `vs-sales`'s, whose brief keeps it.

**Not here:** the keys S and D in a chat and A and R in the Co-pilot, which decide on one press ([to `vs-leads`](#goes-to-a-visual-slice)); a claim kept on the device ([left over](#left-over-no-slice)); telling the customer that a visit is cancelled ([for the owner](#for-the-owner)); any prompt.

**Early check:** points 1 and 3 without their screens: the DTO, the query with its plan, the command's detail and `actionFailure()`, with their tests. Then `report: fu-told-before early check`, and stop.

### Tests, each seen to fail on the old code first
Commit the first three first, for the early check.
- The inbox query on real Postgres: a customer who wrote only before the draft, after it, twice after it, and in another chat; a chat the reader may not read; two drafts on one chat, the older one with the time and the newer one without; a message of ours after the draft, which does not count. `EXPLAIN (ANALYZE)` with the script that exists (`packages/domain/tests/spike/inbox-explain.ts`).
- `finance.expense.claim.create` and `.update`: the first, a middle and the last receipt refused; a stranger's file, a refused one, a deleted one; a job no longer read. The code and the reason are the old ones, and the detail names the line. The field app's `describe.test.ts` passes unchanged.
- `actionFailure()`: a domain error that names a field, one that does not, an input problem, and an internal error, which never passes one on.
- The card, its question and the Edit dialog with and without the new time; the claim form with the refusal at spend 2 of 3, the focus there, and "already saved" gone for that spend only.
- `ask-screen.test.tsx`: a deletion answered after another conversation was chosen, after a new one was begun, and with nothing else done; the address each time.
- Journeys: `agents` or `concierge` (a second message arrives, the card says so); `expenses` (a copy with one refused receipt); `orders` (the question's words, and what then happens to the project).

### Files owned
`queries/agents/inbox.ts`, `InboxAnsweredMessageDto` in `packages/contracts/src/agents.ts`, `components/agents/inbox-screen.tsx` and `edit-suggestion-dialog.tsx` for the new line only; `commands/finance/expenses.ts` (`checkLineRefs()`), `actions/result.ts`, `components/expenses/claim-editor.tsx`; `components/ask/ask-screen.tsx` (`deleteOpen()`); the named keys of `en.json` and any help page of point 5; their tests, and the journeys `agents` or `concierge`, `expenses` and `orders`.

### Do not touch
Any prompt, `agent-defaults.ts`, an eval set or script; `commands/messaging/reply.ts`; `screens/concierge`, `screens/messaging` and `screens/copilot` (fu-calling-lead, fu-calls-lists, then `vs-leads`); `cancel-for-order.ts` and what cancelling does (fu-visits-end); `commands/imports` and `components/catalogue` (fu-calls-lists); `components/expenses/claim-view.tsx`; `apps/field`; the look of any page.

### Review checklist
- A person who may not read a chat learns neither the newer message nor its time. The new fact names a time and nothing else.
- The older of two drafts on one chat is marked, the newer is not, and a message of ours never marks one.
- The order's question is true for each case the worker knows: no project; a standard one with no step done, in progress and on hold; one with a step done; one that is finished; one with a subsidy.
- `actionFailure()` hands a screen no detail but the field: no id, no text of the error. Look at every command that already sets a detail with that name.
- The refused spend is named by position in the order the form shows, also after a spend was taken off.
- A deletion that fails leaves everything as it was.
- Every new sentence is plain, and says what to do next.

---

## Slice 2: `fu-missing-papers`, only a project's own people learn which papers it lacks

| | |
|---|---|
| Branch | `fix/fu-missing-papers` on GitHub, from `main` once fu-test-suites, fu-messaging-controls and fu-calling-lead are on it (the last two change `channels.spec.ts`) |
| Tier | A: a definer decides who reads what (lead to confirm). Point 1 is small and may go alone if the lead wants the checks elsewhere |
| State | draft |

### Brief
Point 1 was found by fu-test-suites (`fix/fu-test-suites` at `23084d5c5`, "For the lead", 2). Its lines are those of `main` `04af8a9dd` unless another branch is named.

1. **`app.documents_missing()` checks the project it is given.**
   - *Today:* the function (last written in `0365_f3_field_jobs_rls.sql:609`) answers when the company is in the request and the caller reads the customer's documents. It also answers when any project id is given and the caller holds `projects.read` or `projects.write` at any scope (`:623` to `:624`). It does not check that the project is the caller's, is the customer's, or exists. So someone who reads only their own projects can learn which kinds of paper a colleague's customer has not given. They get kinds only, never a file or a number, and no screen asks this way: the only page that calls it passes no project (`actions/documents.ts:62`).
   - *After:* when a project is given, it must be of the company and of the customer named, for every caller. Without `documents.read` over the customer, the caller must also read it: `projects.read:entity`, or `projects.read:own` and `app.project_is_mine()`. This is the rule `app.project_missing_documents()` already asks before it calls this one (`0293_j3_documents_rls.sql:335`), so a step's guard answers as before. `projects.write` alone no longer opens it.
   - A project that is not the caller's, one of another customer and one that does not exist are refused with the same words, so the refusal tells nothing either.
   - One custom migration, written from the function's latest text on `main`, with the same signature, owner, `search_path` and grants. `packages/db/migrations` on every branch was searched: no open slice writes this function again. Look again at the merge.
2. **The sweep holds it.** `packages/db/tests/security/phase4-sweep.test.ts:630` on `fix/fu-test-suites` lets this function answer an engineer about a project that is not theirs (its `engineers` line). Take the exception out, so the sweep fails if the rule is ever loosened. `docs/05-database.md:187` gives the wide rule and is corrected.
3. **Four checks that fail by chance.** Each cost a lane a run on 23-12-2026, and none is held by `fix/fu-aged-suites` (lead to confirm; they may go there instead, but its brief bars `apps/web/e2e`).
   - **`channels.spec.ts:48` and `:124`** (`fix/fu-messaging-controls` at `f85e01a8f`) both change RCREF's one sales calls number, and CI runs two workers with `fullyParallel`. fu-calling-lead saw one fail. Give their group `test.describe.configure({ mode: 'default' })`, as `click-to-dial.spec.ts:105` has.
   - **`apps/voice-agent/src/turn-timing.test.ts`** asks that the median of three totals is not less than the sum of three medians. That need not hold, and fu-shell-search's lane 622 saw 96 against 97. Compare each turn with its own steps. If `turnStats` does not give the turns one by one, test the sum with steps timed by a clock the test sets. Do not widen the 3 ms.
   - **`first-load.test.ts:168` and `i18n/precompile.test.ts:155`** (lines of `fix/fu-hr-leave`) read the whole app and the whole catalogue in one case, and ran past vitest's 5 seconds on a busy VM (5.3 and 6.3 s, against 0.6 to 0.9 s alone). Give these two cases a time limit of their own, 30 seconds. This is a limit on a machine, not on the product, and no assertion changes (lead to confirm, since a slice may raise a limit only when its brief names it). `feat/vs-shell` changes `first-load.test.ts` too: if it is still open, leave that file and say so.
   - **An event a worker writes waits for the next save, on a developer's machine and in CI.** `nudgeOutbox()` (`workers/outbox.ts:267`) runs one pass, which ends at the first claim that is not full, so a notice written by that pass is not sent. Hosted, the minute schedule sends it. `handover.spec.ts` needed another journey beside it (fu-inbox-knowledge, fu-settings-safety). With no queue and not hosted, run again while the pass delivered something, within the same `LOCAL_NUDGE_BUDGET_MS`. The hosted way does not change.

**Early check:** points 1 and 2 with the migration and the tests. Then `report: fu-missing-papers early check`, and stop.

### Tests, each seen to fail on the old code first
Commit the first two first, for the early check.
- `packages/db/tests/security/documents.test.ts`, each asked with a project: an engineer on their own project, assigned to it, on a colleague's, on one that does not exist, on their own project with another customer's id; a person with `projects.write` alone; the project's Project Manager; the General Manager; a reader of the documents with a project of another customer; another company; an agent; `app_reader`; no context. The four refusals read the same.
- The sweep without its exception; `app.project_missing_documents()` for the same people, unchanged; `projects.test.ts` and `subsidy.test.ts` in the domain suite, where a step and a subsidy stage wait for their papers.
- The outbox: a pass whose worker writes an event delivers that one too; a worker that always fails, or always writes another, stops within the budget; with a queue set, or hosted, one call as before.
- `channels.spec.ts` in all three projects with two workers, five times. The other three checks ten times each, beside a running build or suite.

### Files owned
One migration; `packages/db/tests/security/documents.test.ts`; the one entry of `app.documents_missing()` in `phase4-sweep.test.ts`; `apps/web/e2e/channels.spec.ts` (its set-up line only); `apps/voice-agent/src/turn-timing.test.ts`; the two cases of `first-load.test.ts` and `precompile.test.ts`; `nudgeOutbox()` in `workers/outbox.ts` and its test; the function's line in `docs/05-database.md`.

### Do not touch
`app.project_missing_documents()` and `app.project_is_mine()`; the other entries of the sweep (fu-aged-suites and several open slices change some); `packages/domain/tests/commands/documents.test.ts` (fu-settings-safety); `packages/domain/src/outbox/publisher.ts`; `playwright.config.ts` and the vitest configs, which need the owner's label; `handover.spec.ts` (fu-settings-safety).

### Review checklist
- Take each condition out of the function alone: a named test fails each time.
- No refusal tells a project that exists from one that does not.
- Everyone who can finish a step or a subsidy stage today still can, the field app's engineer too.
- The migration starts from `main`'s latest text and drops nothing it holds: the survey photo clause of 0365 stands.
- No assertion was loosened; only the two named cases have a new time limit.
- The outbox change cannot run on a hosted site, and cannot go on without end.

---

## Goes to a visual slice
Not held by the brief named, unless said. One line each for the lead to add. The branch is where it was seen.

| Slice | What | Found by |
|---|---|---|
| `vs-leads` | In a chat, S sends the assistant's draft and D discards it on one press (`screens/concierge/draft-line.tsx:78`, `keys.ts:16`), and in the Co-pilot A and R decide on one press (`screens/copilot/copilot-panel.tsx`), while the inbox and the Playbook ask first. S reaches the customer. The chat's keys work only while the focus is in the draft; the Co-pilot's work anywhere on the page. `vs-leads` draws one reply box and says nothing of the keys: ask first, as the inbox does (lead to confirm) | fu-inbox-knowledge |
| `vs-leads` | Converting, with calling turned off for the company, says above the tabs to press **Show number**, which is only in the Calls tab: on the Sizing tab the button is not there (`components/converting/lead-workspace.tsx` on `fix/fu-messaging-controls`) | fu-messaging-controls |
| `vs-stock`, part of returns and dispatch | While a dispatch is held, its only strongly coloured button is Cancel dispatch. The brief already has the hold said once; it should also say that the first button is the one that clears the hold, with Cancel under More | fu-stock-truth |
| `vs-sales` | On a phone, the order's Dispatch section squeezes "1 line held for this order" beside its two buttons | fu-orders-without-prices |
| `vs-money` | "over the limit of ₹1,000.00" runs under Open receipt on a desktop and out of its card on a phone, on `main` too. The brief puts it on a line of its own (point 6), which mends it: a picture at 412 px should hold it. The state and "Your turn" touch the lines of their row in the claims list | fu-money-confirm |
| `vs-settings` | On a phone, the template form's "Sent by the system as" cuts off its first choice. In the numbers dialog, the 160-series row drops its buttons to a line below while the others keep theirs beside | fu-messaging-controls |
| `vs-settings` | The brief says nothing of the Teams page: its place in the settings, the Team field in Invite and Change roles, the team on a person's own page. `vs-shell` holds the menu's line, and the lead ruled that "Team members" becomes "People" | fu-teams |
| `vs-shell` | On a desktop, a notice such as "leads moved" can cover a row's menu | fu-settings-safety |
| `vs-close` | With text at twice its size on a 320 px phone, the app's list cards break an amount between its digits (`packages/ui/src/card-list.tsx`). It came before the visual build, and its pictures are shared by many slices, so it belongs to the closing pass, which looks at 320 px and at double text | vs-kit, vs-kit-more |

## For the owner
None stops a slice above. The questions already asked today (the team names and leaders, the five on the assistants' cost, the handover's tick) are not repeated.

| # | Question | Advice |
|---|---|---|
| 1 | When a visit the customer agreed to is cancelled, by a person or because the project ended, should the customer get a WhatsApp message? Today only the engineers are told, and the customer may wait at home | Yes, for a visit that was confirmed. It is new work: a message template that WhatsApp must approve, and a short brief of its own |
| 2 | The privacy clean-up removes the leads and customers of enquiries that came to nothing after 24 months. A customer who was joined into another is passed over for good. Should they go too? | Yes: the public notice makes no exception. It goes with question 3 |
| 3 | For the CA: how long must the name and GSTIN of a customer who has asked to be erased be kept for the orders that carry them, the orders of a joined customer too? No date is set today, so they stay | Ask for one period, counted from the last invoice, and build questions 2 and 3 together |

**Told, unless they object:** a joined customer's old site address may still hold a name inside its text, which no rule can find by itself; HR and the General Manager take it out by hand when a person asks (fu-joined-customers).

## Left over, no slice
| What | Why, and my advice |
|---|---|
| A claim not saved is lost when an iPhone closes or reloads the page: Safari does not ask, where other browsers do. Seen by reading, not tried on a phone (fu-money-confirm, finding 9; the help page says so) | The lead's to decide. Advice: leave it. Keeping a draft on the device stores a person's spends and receipts there, and `vs-shell` already brings one question before unsaved work is lost |
| With All companies chosen, the orders and quotes lists can show an order whose lead is archived and whose page then says it is not found (fu-shell-search, finding 11) | One case in 33,176 records, and the reviewer asked for nothing now. It touches the order's read (`getSalesOrder()`, `queries/sales/list-orders.ts:186`), which `vs-sales` works on: name it there |
| After a sign-in from an ended session, Ask opens without the conversation, since the page asks to come back to its path only (`ask-screen.tsx`, `fail()`) | The conversation is one press away in the list. `vs-insight` part 2 can add it when it draws Ask |
| The Concierge offers a customer a single time when more than 50 engineers are free at the same start (`visit-offer.ts`; read, not measured) | No company of the group has 50 field engineers. Leave it, and write it beside the 50 in the code when the file is next open |
| Work a person adds while a role's change is on its way, and enquiries or missed calls that arrive then, keep the old team until the roles are saved again | fu-teams is still being built, and its own report holds it |
| The local suites and journeys that depend on an aged database or on their order | fu-aged-suites holds those of the suites; the journeys start from a fresh one |

## Left out, with the evidence
| Fault | Where it is mended or held |
|---|---|
| A package label's file is stored and never recorded (fu-label-files, question 5) | `fix/fu-phone-keeps`, its point 7: files the office keeps that no record names |
| Sign out, the company switch and the search palette drop an unsaved claim without asking (fu-money-confirm, finding 6) | `vs-shell`, "The one question before unsaved work is lost" (`vs-shell.md:213`) |
| Two pages back leaves unasked; a first Back that does nothing after a reload (fu-money-confirm, findings 7 and 8) | Ruled: one leave guard, fu-settings-safety's; the row is `vs-close`'s |
| fu-phone-signout's second review, its findings on `main` too | Its own fix round, lane 669, which has both reviews |
| The findings of the reviews of fu-stock-truth, fu-settings-safety, fu-joined-customers, `vs-kit-more` and `vs-shared` | Their own fix rounds: lanes 663, 658, 630, 674 and 672 |
| fu-calling-lead's review: a refused save that nobody sees, the call bar that asks without a pause, one key for two suggestions | Its fix round, lane 677. What that report leaves is for the next sorting |
| The notes of the hubs and of Integration health that say only "choose All companies" | `fix/fu-group-writes`, its fix report of 23-12-2026. Slice 1's point 5 holds the others |
| The Tax rates note tells an Executive to ask an Executive | fu-settings-safety's finding 12, lane 658 |
| The dispatch sheet says a loan or panel hold twice | `vs-stock` (`vs-stock.md:82`), "said once: in the band" |
| The spoken line `voice_speech_failed`; a Command talk's cards | fu-voice-fallbacks |
| `default-model.ts` is on no checks path and no eval path | fu-close-out-ci takes it |
| A lockfile alone can bring a package from elsewhere | `fix/fu-lockfile-judged`, whose run file also holds the owner's two questions |
| The functions that decide a right, asked about a real record | `fix/fu-scope-null`: `right-deciders.test.ts` asks all 78, and names the nine that only refuse a record they do not know |
| `orchestrator-scan`, `promotion-path` and `agent-autonomy` drawing the same day, `sync.test.ts`, last month's paid claims | `fix/fu-aged-suites` |
| The top bar runs 48 px past the edge at 320 px | `vs-kit` handed it to `vs-shell`, which draws the bar again |

## The run files read
The commit is the branch's head when it was read, on 23-12-2026 between 14:18 and 14:25 UTC. "New lines" means every line added since the first brief read the file.

| Read | Run files, with the branch's head |
|---|---|
| New lines, whole | fu-calling-lead `cc4f38ef7`, fu-close-out-ci `c4cbd0177`, fu-files-guides `d25d3e710`, fu-group-writes `3f1767136`, fu-hr-leave `003255eef`, fu-imports-truth `de20136b0`, fu-inbox-knowledge `eefe602f3`, fu-joined-customers `9a136db82`, fu-leave-cancel `acc1bf8eb`, fu-messaging-controls `f85e01a8f`, fu-money-confirm `ed6eb4ab1`, fu-orders-without-prices `b51f660f4`, fu-page-weight `bf0f08f61`, fu-papers `615b70ae6`, fu-phone-signout `a34fa66ee`, fu-sales-assistants `a0e9763ed`, fu-sales-truth `94164a7a4`, fu-scope-null `bce5fd824`, fu-settings-safety `7e5cb33e5`, fu-shell-search `57a5ca7bc`, fu-stock-truth `a632b72d1`, fu-teams `23b7d7c97`, fu-test-suites `23084d5c5`, fu-visits-end `9f95b9d8c`, fu-voice-fallbacks `008b0491f`, vs-kit `790a1b6c2`, vs-kit-more `0502d072a`, vs-shared `f1fcfead6` |
| Merged, new lines | fu-ci-journeys `40371372c`, fu-dev-scripts `fdc168453`, fu-finance-speed `57d18d9b9`, fu-merge-guard `33aabacb5` |
| No new line | fu-customers-across `420fc8a9e`, fu-field-jobs `0c880cd2c`, fu-label-files `fb8c98d16`, fu-projects-truth `6b4bf4b93`, fu-visits-race `44b0c2965` |
| Brief only, no report yet | fu-calls-lists `00e345fa2`, fu-phone-keeps `747b66796`, fu-phone-empty `27757b086`, fu-aged-suites `7af8c4ab3` |
| Searched for each fault, not read whole | vs-shell `6c4769579`, vs-home `f66ed9fca`, vs-leads `dfe64c1a2`, vs-sales `f69bbbaca`, vs-stock `e929e3ff9`, vs-projects `876736b51`, vs-money `e35c2f62a`, vs-settings `37086d256`, vs-settings-people `3157f4b87`, vs-insight `2cb78807c`, vs-print `e9e0c2f18`, vs-field `051639b61`, vs-public `4033ccae8`, vs-close `24be04e95`, visual-borders `be08f623a`, ai-held `fc76972cd`, fu-lockfile-judged `a4572f07d` |

- **Not read:** entries older than the first brief's reading, for which it stands, with its own note that some blocks were skimmed; the `review/sr1-*` branches; the second half of `vs-close`.
- **The `review/fu-*` branches** were compared with the fix branches. Every review on them is in the fix branch's own run file too.
- **Branches moved while this was written.** The last look for new Report and Review entries is noted at the end of the assumptions.

## Assumptions
- Two slices are the limit, so slice 1 holds faults of five screens. They have one thing in common: a person decides without a fact the server has, or the screen acts on something else than what they pressed (lead to confirm).
- "Goes to a visual slice" holds what changes how a page looks or moves, as in the first brief. The one-press keys went there because the box they act in is drawn again.
- The checks that fail by chance stand with slice 2 because its builder works in the suites anyway. They harm no person.
- **Last look:** 23-12-2026, 14:26 UTC. No new Report or Review entry since the commits above; `fix/fu-close-out-ci` had only taken `main` in (`596dd7e55`). The fix reports of lanes 677, 663, 658, 669, 630, 674 and 672 were still to come: what they leave is not sorted here.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: <slug> <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: <slug> blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
