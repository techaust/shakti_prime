# The Agent Inbox, Ask, Talk to Shakti, Files and the Playbook (vs-assistants)

| | |
|---|---|
| Branch | `feat/vs-assistants` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): new reads under the caller's rights, no new write (confirmed) |
| Usage | the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted on seat 14, Opus 5.6 at high, 23-12-2026; cut out of vs-insight on seat 12 (lane 742); the early check on seat 14 (lane 767), the screens on seat 5 (lanes 950 and 1005), finished on seat 10 (lane 1077), all Opus 5.6 at high |
| State | built: points 10 to 21, looked at, tested and reported (lane 1077, seat 10, 25-12-2026) |
| Next step | the review by another seat, then the prep with its pictures; one question stays with the owner (point 16) |

## Brief
The owner approved the design on 23-12-2026. This slice brings the Agent Inbox, Ask, Talk to Shakti, Files and the Playbook to it. Read [visual-build.md](visual-build.md) first: its rules of the language, its 10/10 checklist and what a visual slice may change bind every point here and are not repeated. [visual-borders.md](visual-borders.md) says who owns which file, who builds what is needed twice, and the order; where it differs from this page, it holds. Then the drawing's `pages/insight.js`, `pages/insight.css` and `pages/rest.js` (its Talk, recording and Add a file pages) with the reports of the lanes `insight` and `rest`, and the audit's `home` and `public-knowledge` in `docs/14-reviews/2026-12-ux-audit/`; the codes in brackets are its findings (`home` F, `public-knowledge` PK). A choice marked "(confirmed)" was the drafter's; the lead confirmed it on 23-12-2026 in [visual-borders §2](visual-borders.md#2-the-marked-choices), the rows `insight`, which hold for both files.

**It is the second of two slices** (confirmed, its name too). [vs-insight](vs-insight.md) holds the figures, points 1 to 9; this one the helpers, points 10 to 21, and the numbers are kept, since other briefs name them. They share no file and may be built at the same time, by two seats. This one is the longer. If it must be cut once more, the line is between points 17 and 18: Files and the Playbook own `components/knowledge` and nothing else of it.

**Needs:** `vs-kit` and `vs-shell` on `main`, then fu-page-weight (it lowers the limits of every page here and moves shared values into `screens/contract-values-by-area/`); `vs-shared`, which builds the hold of point 12; fu-inbox-knowledge whole (on 23-12-2026 only its points 1 and 2 were built, and points 11, 15 and 18 here stand on its points 3 to 6), fu-voice-fallbacks (its screens too), fu-files-guides, and fu-projects-truth for the journeys of the Project Orchestrator's cards.

**What stays as it is:** who may see, decide or download what; what each figure means; every command, its grants and its audit row; every prompt, tool, eval set and model choice of an agent. Where the drawing would need one of these changed, the point says what to do instead.

10. **Names** (PK F9, F30, F45). A person reads "Shakti" for the one they talk to, "assistant" for each of the others with its plain name, "Files" for Knowledge and "Playbook" for the rules. "Agent Inbox" keeps its name. The plain names are vs-settings' in the catalogue; use its keys, and add none. Files, Playbook and Ask link to each other in one line at the head of each. The five areas share one page width and each gets a loading shape (PK F25: Ask, Knowledge and Talk have none).

11. **The Agent Inbox is a list beside the chosen item** (PK F11, F16, F17, F31 to F33, F35). Tabs: Waiting with its count, Decided. Waiting is grouped by kind, with a filter by kind and, for those of several companies, by company. The chosen item shows whom it is about, why it is suggested, and what will happen, the words open to change in place. On a phone the list comes first, then the item, with its two buttons at the thumb. The chosen item is in the address, so Back returns to the list.
    - **The button names what happens:** Send reply or Do not send; Send message; Propose visit; Make draft quote; Save details; Add task; and so on for each kind.
    - **Kinds the drawing leaves out, which stay:** a lead to give to a person, two customers that may be the same, a template to send, and an enquiry passed on (its button is Done). A suggestion that an assistant may only suggest has the link that opens the record first, and Not needed as the quieter button: the one button is never the one that throws the work away (PK F17).
    - **Only what can be changed is a box:** a task's name and time, a reply's words, a visit's times, a quote's lines. A customer's details, a request for papers and a late step have no editable text today, and an edit would change what the assistant proposes, so they are shown as read. For a late step the drawing's note to a colleague does not exist: show the step, its days and the person told.
    - **A reply** stands under the customer's messages it answers, from fu-inbox-knowledge, shown as plain text.
    - **The page holds more than its first 50** by Load more. The tab's count comes from the count query, never from the rows on the page.

12. **Undo for ten seconds** (new; PK F18). A decision waits before it runs, and nothing is done until it does.
    - **It waits in the page, not on the server** (confirmed, with the safe way to fail). The hold itself is `vs-shared`'s `components/screens/use-held.ts`, which vs-leads uses too (border 1): use it, and build no second one. The person presses; the item leaves the list, the next one opens, and a notice says "The reply goes in 10 seconds" with Undo. After ten seconds the page sends the command that exists, once, with its own key. The notice says "Sent" only after the server has answered.
    - **It goes at once** when the person decides another item, leaves the page by a link of the app, or hides the tab. **If the browser is closed or loses its line first, nothing has run** and the item still waits: the safe way to fail. The words never claim more than this.
    - **The ten seconds stop** while the pointer or the keyboard is on the notice, and Undo can be reached by keyboard and is read aloud. On a phone it stands above the two buttons.
    - **A refusal puts the item back** in its place with its reason and the words the person had typed. Another person may decide the same item in those seconds; the command refuses the second, as today.
    - **It covers** every decision made in the inbox, Do not send included. The keys of fu-inbox-knowledge still open a question first; a decision confirmed in a question also has its ten seconds.
    - **What the other way would cost:** a held state on the server needs a migration, a worker that runs a decision later as the person who took it, their rights asked again at that moment, and a stop when an assistant is switched off meanwhile. That is a Tier A slice, not needed for this.

13. **Decided** (new; PK F18, F22). What the person's rights let them see of the last 30 days: what it was, whom it was about, what was done (Sent as written, Sent with your changes, Not sent, and so on by kind), by whom, when. A row opens the record. Nothing can be taken back from here, and no such button is shown.
    - A rejection has no reason: the drawing asks for none, and Undo and this list stand in for it. "Say why, so the agent learns" is untrue in the help page and goes.

14. **Add both** (new). When two or more calls to plan are for the same person to do, one button adds them after a question that lists them. It sends the command that exists once for each, with a key each, and says which was refused. It needs no Undo, because the question comes first. No other kind has it: a message to a customer is always decided alone (confirmed: for calls only).

15. **Ask** (PK F6, F7, F23, F24, F40 to F42). The question is the heading; the answer stands below it with "Where this comes from" and the follow-ups. Earlier questions are at the side, on a page of their own on a phone. New question is the page's button; Delete is under More with the shared question. While Ask works, its steps are shown and read aloud, and the question leaves the box; when the answer comes it is announced and focus stays.
    - **An answer is words and named figures.** The product's answers hold no table, and one would need the prompt changed. A figure with no name is not shown as a large card (PK F24): it stays in the sentence.
    - **A source opens what it names:** a file opens its page at the passage (point 18), a lead, order, quote or customer its own page. A source with no page is plain text with its kind.
    - **Questions to begin with** (new) are catalogue text by grant, and only ones that the present tools can answer: leads by stage, the newest leads, quotes and orders by state, this month's sales, progress against targets, a dealer's credit, an item, a rule, a file. The drawing's "compared with last month", "leads with no owner" and "orders waiting for payment" have no tool and are left out.
    - Conversations stay the person's own, kept as long as today.

16. **Talk to Shakti** (PK F21, F22, F43, F44). The first page names the three ways to talk: ask about the business, tell Shakti what to set up, teach a rule.
    - **The question about the recording stays before every talk,** until the owner says otherwise. The drawing asks it only for Teach, the one talk that is recorded. But asking each time is a safeguard of [the blueprint](../../01-blueprint.md) (§9.2, "per-session recording consent") and of [SECURITY](../../07-security.md), and a picture does not lift it: it is a question for the owner, and the lead's advice until then is no: it is asked before every talk, as the blueprint has it. Meanwhile it is asked in one line beside the choice of talk, with no answer filled in, and Start talking says beside it what it waits for (PK F21). If the owner agrees to Teach only, the page sends "not recorded" for the others, and the blueprint's and SECURITY's lines change first.
    - **In a talk** the state stands in words at the top; the person's words and Shakti's have sides and names. **The box to type in is always there:** the worker takes typed words at any time (`onPage` in `apps/voice-agent/src/session.ts`), and only the page hides it. On a weak line Hold to talk is at the thumb.
    - **What waits for a yes** stands above the talk, one at a time. Once confirmed it moves to Done with a link to the callback or lead it changed.
    - **After a talk** the page lists what was asked, with its links, from what the page already holds. Nothing more is stored, and the list is gone when the person leaves; say so.
    - Minutes left stay shown, as today. On a phone nothing opens Talk: its place in the phone's menu is vs-shell's.

17. **The weight and the sound:** the LiveKit room, the More menu and the questions load when used. The grants of Talk, its stop switch and its refusals stay as fu-voice-fallbacks leaves them.

18. **Files** (`/knowledge`; PK F12 to F15, F33, F36, F37). One box finds a file by its name or by the words inside. Filters: kind, company. The table says File, For, Who can find it (only for those who may change it) and Added.
    - **With words in the box** two groups answer: files whose name has the words, then places inside files, with the words marked; each opens the file at that place. When nothing is near enough it says "No other file is close" and offers Ask with the same question.
    - **A file's page shows what the assistants read, not the paper itself.** The drawing shows the paper page by page; the product keeps a file's text in passages, with no page numbers and no picture of a page. So the page shows the text that was read, in order, opened and marked at the place found, and Open file or Download file for the paper itself (fu-inbox-knowledge's, audited). It says "Part 3 of 12", never "page 3" or a number of pages (confirmed; the pages of the paper would be a slice of their own). Identity numbers are masked in it, as they are stored.
    - **More** holds Read the file again, and Archive with its question. **Rules that come from it** lists the Playbook's rules made from the file, for those who may draft rules.

19. **A recording's page** (PK F39) has the player and the text of the recording. **Lines by speaker and time, "press a time to play from there" and a box for each line cannot be built:** the text is stored whole, with no speaker or time, and would need the reading of recordings changed. The text is shown as read, and Correct the words, under More, opens it in one box of its own size. Report it as a slice for later.

20. **Add a file** (PK F38): the file comes first and gives its name; then whom it is for and who can find it, as choices with their meaning; the kinds allowed in one short line. The buttons stay in sight on a phone. A file that cannot be used says why, beside the file.

21. **The Playbook** (PK F3, F10, F19, F20, F34, F35). Tabs with counts: To approve, In force, Retired. The list stands beside the chosen rule; on a phone the rule opens as its own view. Approve rule asks once. A rule that clashes says so in the band at its top, with the two ways out, in place of a grey button with no reason; the approved rules on the subject stand beside it. With no rules at all, the page offers Write a rule. A person who cannot approve sees who can. The chosen rule is in the address. The checks, the clashes and who approves stay as they are.

**Reads this slice is missing.** None is measured yet: the early check brings each one's `EXPLAIN (ANALYZE)` at 50,000 decided items, 2,000 files and 400 passages in a file.

| Read | How | Cost expected |
|---|---|---|
| Decided, 30 days (point 13) | keyset by `done_at desc, id desc`, joined to its action; the read policies that exist | no index serves `done_at`: a partial index `(entity_id, done_at desc, id desc) where state = 'done'`, in this slice's one migration; then a page is a few ms |
| Waiting by kind with counts (point 11) | the inbox list's rule, grouped; the filter in the list's statement | one statement beside the count that exists, over open items only |
| Files by name, kind and company (point 18) | filters on `listKnowledgeFiles`, as `listPlaybookSources` finds by title; its cursor kept | some thousands of files at most: no index |
| The passages of one file in order (point 18) | by file and position, a page at a time, the 200 letters that overlap taken off | through the unique index of file and position; 400 rows at most |
| Rules made from a file (point 18) | the Playbook's rules by `source_file_id`, under the Playbook's grants | tens of rows |
| The Playbook's counts by state (point 21) | one grouped count | tens to hundreds of rows |

`searchKnowledge`, `queries/knowledge/ask.ts` and the Playbook's readers also feed the assistants: a new need gets a new query, and what these return does not change.

**Early check (Tier B):** the reads, the migration and their tests, and the ten-second hold with its unit tests (the hold is `vs-shared`'s: test here what this inbox asks of it, and add nothing it already has); no screen. Then the report, and stop. The tests to commit first:
- **Decided:** each role reads exactly the items they could have decided, never another company's, nor another team's; 30 days in Indian time; the cursor with two decided in the same moment;
- **the hold:** Undo sends nothing; after ten seconds one command, one key; a second decision, leaving and hiding the tab send at once and only once; focus stops the clock; a refusal brings back the item and the typed words; closing sends nothing twice;
- **a file's text:** staff never read the passages of a file for management, nor by its address; an archived file gives none; the overlap is neither doubled nor lost;
- the search of files answers with nothing for words that match nothing; rules from a file only for those who read the Playbook;
- a test that Ask's tools return what they returned before.

**Journeys and pictures:** `agents` (its inbox steps: decide, Undo, find it in Decided; a phone), `concierge`, `orchestrator`, `sizing-agent`, `handover` and `triage` (their inbox steps only: the names of the buttons, and the ten seconds), `ask` (a source and Back; a question to begin with), `knowledge` (find by name, by words, nothing found; open at the place), `knowledge-audio`, `playbook`, `voice` and `voice-command`. A journey never waits ten seconds in real time to pass: it uses Playwright's clock, or leaves by a link. Pictures in the three projects: `agent-inbox`, the Orchestrator's cards, `sizing-suggestion-card`, `ask`, `knowledge`, `knowledge-recording`, `playbook`, `voice-start`, `voice-live`, the voice cards; new: Decided, the notice with Undo, a file opened at a place, a new Ask.

**Files owned:** `apps/web/src/app/(bos)/{inbox,ask,voice,knowledge}`; `components/{ask,knowledge,voice}` and, of `components/agents`, `inbox-screen.tsx`, `edit-suggestion-dialog.tsx`, `quote-suggestion-panel.tsx`, `refused-card.test.tsx` and `routed-card.test.tsx`; `screens/ask.ts` and the screen helpers of these pages; `actions/{ask,knowledge,playbook,voice}.ts` and the inbox's part of `actions/agents.ts`; `packages/domain/src/queries/agents/inbox.ts` and `queries/knowledge` (new queries in files of their own; `inbox-rights.ts` is used as fu-inbox-knowledge leaves it); one migration (the index); their contracts, tests and the journeys above; their keys in `en.json`; the help pages `inbox.md`, `ask.md`, `knowledge.md`, `knowledge-playbook.md`, `voice.md`, and the lines of the role guides that name a changed button.

**Do not touch:** every path of `EVAL_PATHS` in `automerge.yml` (prompts, `agent-defaults.ts`, `provider.ts`, `models.ts`, the eval sets and scripts, the voice worker's `prompts.ts` and `command-sets.ts`, the voice commands' contract), and every tool of an agent; `apps/voice-agent` and `packages/voice`; the commands of the inbox, the vault and the Playbook; `agents-screen.tsx` and the rest of `components/agents` (vs-settings); the badge and the microphone of the top bar and the phone's menu (vs-shell); the quote form a draft opens (vs-sales); the callers' and converters' own cards from the assistants (vs-leads).

**Review checklist:** nothing runs before its ten seconds, or twice, or after Undo, and no words say it ran before it did; nobody sees in Decided or in a file's text what they could not see before; no message to a customer goes with others in one press; a customer's words and a file's words are shown as text, never as page code; no agent's prompt, tool or eval set differs from `main`; nothing on the page promises what the product does not keep; the recording question is asked as point 16 says; every state of a talk can be followed with no sound and with no sight.

**The kit and the shell**
- **A part the kit lacks is reported, never built here.** What this slice asks for was answered in the borders (§5; confirmed): the list beside the chosen item with its phone form, and the notice with a button and a clock that stops, come from `vs-kit`.
- **Weight:** the limits fu-page-weight sets stand. The questions, More and the tabs that are not open load when used. A page that passes its limit is reported with its measure, and no limit is raised here.
- **Reasons for the tier:** B, because it adds reads under the caller's rights, and no read across companies, no table and no new write. Point 12's other way would be Tier A.
- **After `vs-kit` and `vs-shell` merge,** check the names of their parts and props before the first screen, and list in the early check each part this brief counts on that is not there.
- **Skills:** `vercel-react-best-practices`, `vercel-composition-patterns`, `web-design-guidelines`, `writing-guidelines`; `add-table` for the index's migration only.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-assistants <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-assistants blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

**Built beside you:** after `vs-kit`, `vs-shell` and `vs-home`, the areas are built side by side and merge one after another. What each owns next to this one:
- `vs-leads`: the Leads list, calling, converting and the assistants' cards there;
- `vs-sales`: quotes and orders, the quote form too;
- `vs-settings`: the assistants' plain names, switches and limits (its part `vs-settings-systems` writes the names with its early check, and owns its own functions of `actions/agents.ts`, whose names stay: borders 12 and 20);
- `vs-public`, `vs-print`, `vs-field`: nothing shared but `en.json`.

## The reads this area needs (worked out before building, 23-12-2026, seat 14)
Each point from 10 to 21 was checked against the code at 10fe7acdd. Every read runs under the caller's own sign-in and the read policies that exist; none is a definer, and none joins one company's rows to another's, so the slice stays Tier B. "Today" is what the code has.

| # | Read | Serves | Today | Who may see | Cost |
|---|---|---|---|---|---|
| 1 | `listInbox` with a kind (`group`: an action type, or `routed_work`), a company (`entityId`) and one item (`itemId`) | 11: the filters; the item the address names, when it is past the first 50 | filters by subject and by agent only | unchanged: the item's scope and `decidable()` | three conditions in the same statement |
| 2 | `listInbox`: what a suggestion would do (`details`) for the two kinds whose card says nothing of it today: the customer details to be saved, and the two leads that may be one | 11: "what will happen", shown as read | `action-types.ts` gives both kinds an empty `summary` | who is offered the item **and** reads the lead; each lead under its own policy | the details from the row already read; the leads by primary key, one statement a page and none without that kind |
| 3 | `countInboxWaiting`: the open items by company and kind | 11: the groups, the filters and the tab's count | only `countInbox`, which stops at 100 | as the list | one grouped statement over open items |
| 4 | `listInboxDecided`: the last 30 days | 13 | nothing | the inbox's own scope, and of it what the caller may decide or decided themselves; never another company's or team's | keyset by `done_at`; an index only if the measure asks for one |
| 5 | `listKnowledgeFiles` by name, kind and company | 18: the filters, and the first of the two groups of the search | the cursor only | unchanged: `knowledge_files_read` | conditions in the same statement |
| 6 | `readKnowledgeFileText`: a file's passages in order, from a place, without the words each repeats | 18: a file's page, opened at the place found; 15: where a source opens | nothing for a screen; `playbookSourcePassages` is the drafting's | who reads the file, by its company and sensitivity; an archived file gives nothing to anybody | the unique index of file and position |
| 7 | `getKnowledgeFile` with who added it | 18: the page's facts | the name is not read | a name only to who may change the vault, as the drawing has it; null to everyone else | one more join, by primary key |
| 8 | `listRulesFromFile`: the Playbook's rules made from a file | 18: "Rules that come from it" | nothing | who may draft rules, of a file they read; each rule under its own policy | the index of the source file |
| 9 | `countPlaybook`: the rules by state, with the list's type and company | 21: the tabs' counts; how many rules are in force of a kind | nothing | who may draft rules; each rule under its own policy | one grouped count |
| 10 | `loadPlaybookPeople`: who wrote and who approved one rule | 21: the chosen rule | the screen has ids only | as 9 | two names by primary key |
| 11 | `listVoiceCommandLinks`: the lead, the customer and the task of the caller's own confirmed requests | 16: Done, with a link to what changed | the card has the lead's id and no customer, and a lead opens on its customer's page; the card's contract is a path of `EVAL_PATHS`, so this is a read of its own | the speaker alone (`voice_commands`' policy); the customer only while they read the lead | by primary key, 20 at most |

**Needs no read:** 10 (names in the catalogue), 12 (`use-held.ts`), 14 (a call's `summary` holds the person it is for, and its item the company), 17, 19 (`getKnowledgeFile` has the text), 20.

**Cannot be read, so the screens must do without:**
- **Why it is suggested** (11): no agent keeps a reason. What exists is the message a reply answers, the days a step is late, the papers missing and the refusal of an automatic try, all on the card today.
- **The words of a template to send** (11): `whatsapp_templates` keeps its name, label and blanks, never its text. The card says the template's label.
- **An Ask source opened at its passage** (15): a stored source is a kind and an id. The position is known only to the tool, and a tool of an agent is not this slice's. The file opens at its start.
- **A page for an item, a rule or a stage** (15): a source of these opens the list that exists; a rule opens for those who read the Playbook.
- **Who can approve a rule** (21): the product's words name the Executive already (`knowledge.playbook.intro`), and the seeded grant is theirs. No list of people is read for it.
- **Read the files again, only those of a filter** (18): `recheckKnowledgeFiles` is an action of the present screen; it takes no filter and is left to the screens stage.

**fix/fu-told-before** adds `visitEnded` to an inbox item and `threadId` and `wroteAgainAt` to the message it answers (read at 70165e936, not finished). Read 1 and 2 keep to other fields and other lines.

## Report
### Early check, 23-12-2026, seat 14 (lane 767), Opus 5.6 at high
**State:** the reads, their tests and one index are built; no screen, no server action, no command, no message text, and no path of `EVAL_PATHS`. The slice stays Tier B: no definer, no policy, and no read that takes one company's rows to another's. Skill loaded: `add-table`, for the index.

**Built** (the numbers are the table's above; all in `packages/domain/src/queries`, contracts in `packages/contracts/src`):
- 1, 2: `agents/inbox.ts` (`group`, `entityId`, `itemId`) and `agents/inbox-details.ts` (`details`, left out where the card says it all). The filter by kind is called `group`, since `kind` already means a suggestion or work passed on.
- 3: `agents/inbox-waiting.ts`. 4: `agents/inbox-decided.ts`.
- 5, 7: `knowledge/vault.ts`. 6: `knowledge/file-text.ts`, with `ownTexts()` in `src/knowledge/chunk.ts`, which takes off what a passage repeats.
- 8, 9, 10: `knowledge/playbook-rules.ts`. 11: `voice/command-links.ts` and the contract `commands/voice/links.ts`.
- One migration, `vs_assistants_decided_index`: `inbox_items (done_at, id) where state = 'done'`. `docs/05-database.md` has its two lines, and `pnpm db:docs` was run.

**Tests, committed before the reads and seen to fail** (4 unit and 41 suite tests, commit 1d794696b; the reads were stubs that throw): `tests/queries/inbox-reads.test.ts` (27), `tests/queries/knowledge-reads.test.ts` (21), two in `voice-commands.test.ts`, four in `chunk.test.ts`; then ten entries in `reader-parity.test.ts`. They cover, for the Agent Inbox, five roles kind by kind with another company's rows beside, a caller, a team lead and another team, a person with a role of their own in each of two companies, and the refusal of a role without the inbox and of an agent. The 30 days are tested on both sides of midnight in India, and the cursor with three decided in one microsecond. For files: staff, Accounts, General Manager and Executive by sensitivity and company, by the file's address too, an archived file, every word once wherever the reading starts, and the search still giving passages as stored. Nine tests of the two new files passed before the reads were built, since the old code met them: the files each of six readers finds, the refusal without the vault, the search's passages as stored, and a card that needs no details.

**Checks**
| Check | Result |
|---|---|
| `pnpm test:security`, in full, once, at commit 28eeb89d2 | passed: db 3,847 tests in 117 files; domain 3,130 in 196; web 831 in 75, 3 skipped as before |
| After it, one block of `inbox.ts` was moved up a few lines, so that fu-told-before merges into it cleanly: the four suites of the inbox and the reader | 60 passed; the full suite was **not** run again |
| Unit tests | contracts 382, db 240, domain 4,403, web 2,756 passed, 1 skipped as before |
| `pnpm typecheck` | 12 of 12 |
| ESLint, no warning | the folders touched, one at a time; all of `packages/domain` in one run ran out of memory at 4.6 GB, and its parts I did not touch were not linted |
| `pnpm format:check` | passed |
| `check-doc-links.py` | two findings, both there before this lane: this file's link to `vs-insight.md`, whose brief is not on this branch, and `vs-kit.md`, which no page links |
| `pnpm build` and `js-budget` (the contracts reach the pages) | passed; every page within its budget |
| Journeys, copy-lint, `machines:docs`, the whole-repository lint | not run: no screen, text or machine changed |

**Plans at volume** (`tests/spike/assistants-explain.ts`; local Postgres on the VM, 4 processors). Made-up rows, removed at the end: 50,000 decided and 5,000 open items of every kind over the four companies (60, 20, 10 and 10 of every 100), decided evenly over 120 days, so 12,500 in the 30, each about a lead, customer or project of its own; 40 callers in 5 teams; 2,000 files, 20,390 passages, one file with 400; 500 rules, 40 from that file; 5,000 confirmed requests. `EXPLAIN (ANALYZE)` under row security, one run each:

| Decided, first page of 50 | No index | With the index | The whole read, median and slowest twentieth |
|---|---|---|---|
| Executive, all companies | 171 ms | 3.0 ms | 21 and 30 ms |
| General Manager, all companies | 608 ms | 28 ms | 23 and 28 ms |
| General Manager, the largest company | 358 ms | 6.2 ms | 20 and 24 ms |
| General Manager, the smallest | 16 ms | 3.4 ms | 17 and 32 ms |
| Project Manager | 143 ms | 3.6 ms | 15 and 19 ms |
| Accounts, one company | 24 ms | 3.5 ms | 15 and 17 ms |
| A caller | 5.8 ms | 6.6 ms | 18 and 22 ms |
| A team lead | 31 ms | 34 ms | 32 and 37 ms |
| Executive without `crm.lead.write` | 153 ms | 2.1 ms | 20 and 26 ms |

With all 50,000 decided within the 30 days no reader's slowest twentieth passed 44 ms. **The index is not the one the brief proposed.** With `entity_id` first, a request for all companies stayed at 134 to 136 ms (median), since it cannot be read in order over several companies; by time alone it serves both, and costs one large company 7 ms.

| Other reads | Plan | The whole read, median and slowest twentieth |
|---|---|---|
| Waiting by kind | 1 to 25 ms; 46 ms for the Executive without the grant | 6 to 26 ms; 43 and 46 |
| The list of one kind, with both leads | 12 ms | 27 and 31 ms (the list as before: 52 and 65) |
| One item by its address | 0.8 ms | not timed |
| Files by name | 1.1 to 2.5 ms | 4 to 7 ms, 9 at the slowest, none found included |
| A file's text, from the start, the middle, the end | 0.1 to 0.2 ms | 7 to 8 ms, 10 at the slowest |
| Rules from a file; the Playbook's counts | 0.2; 0.3 ms | 4 and 5; 3 and 4 ms |
| A file's facts; a rule's people; twenty voice links | not explained | 4 and 5; 4 and 5; 13 and 23 ms |

None of these needs an index.

**Already there:** the ten-second hold. `held-action.test.ts` and `use-held.test.tsx` of `vs-shared` cover Undo, one send with one key, a second decision, leaving and hiding the tab, the clock that stops, and a refusal that gives back the input; nothing was added. Two things for the screens: the hold also sends when the page is put away, so a closed tab normally sends rather than leaves the item waiting; and putting the item back in its place in the list is the inbox's own work to test. `onPage` in `apps/voice-agent/src/session.ts` takes typed words at any time, as point 16 says. The kit has the list beside its item, the held notice, the tabs, More, the question and the loading shapes.

**Assumptions**
- Decided holds what the person may decide by today's rights, and what they decided themselves: giving a lead away takes it out of the giver's reach, and it would vanish from their own list. Both stay within the inbox's scope and policy, so nobody reads a row they could not read before.
- "30 days" is today in India and the 29 days before it.
- Who added a file is named only to who may change the vault, as the drawing has it.
- A passage that does not start as expected is shown whole: a word may stand twice, never go missing.

**Found, and left as it is**
- A team lead of several companies has no team under All companies, so there the inbox, the counts and Decided show only their own items, as the inbox does today. `readAcrossCompanies()` would read company by company; the page can also ask one company at a time.
- What cannot be read is listed above the report (the reason of a suggestion, a template's words, an Ask source's passage).
- The assistants' plain names are not in the catalogue yet (`agents.names` has the old ones); `vs-settings-systems` writes them.
- A heavy command that crashes on memory can end with exit code 0 (ESLint did): read its log.

**fix/fu-told-before** was read at 9a9b664fc. It has no report of its present round, so it is not merged here. A trial merge joins `inbox.ts`, `agents.ts` and `index.ts` cleanly; only the generated files clash (the migration's snapshot, the journal, `docs/data`), as they do with `main`, which reached e3b147768 during the build. The lead's renumbering settles these.

**Left for the screens:** the server actions of the new reads; every point's screens, words and journeys; the choice of company for `recheckKnowledgeFiles`; the owner's question of point 16.

### 24-12-2026, the lead's answers to the early check

Read, and excellent; the index as you made it stands, with its reason. Nothing is open; the screens wait for `vs-shell`. `fix/fu-told-before` brings its field into the inbox's query: take it in then.

### 24-12-2026, the lead: the screens are open

`feat/vs-shell`, `fix/fu-told-before` and `vs-shared` are on `main`: take `main` in, then build every point's screens on the frame, with the words and the journeys. The shared phone rows come with `feat/vs-kit-rows` within hours: take them in when they are reported. The recording question of point 16 stands as the brief has it, with its sentence, until the owner answers. The browser may use the microphone since `fix/fu-camera-microphone` (pull request 488): before it, no talk could start in a browser at all, so the page says plainly when the browser or the person refuses it, and what to do.

### 24-12-2026, seat 5, 17:16 UTC: alive (lane 1005)
The account's 5-hour limit stopped both lanes at about 15:45 UTC, and the VM started again at 17:14; nothing was lost, both branches are pushed. **Lane 950 (this slice):** every screen of points 10 to 21 is built with its words and tests; what runs now is the build with its page sizes, then the look in a browser and the journeys; it waits for its turn at the heavy lock. **Lane 914 (`fix/fu-chance-tests`):** every mend is in; the journeys under load passed on desktop-light (669, none failed) and desktop-dark (626, one passed at its second try and is looked into); the phone runs now, then the suites' three rounds on a fresh database.

### 25-12-2026, seat 10 (lane 1077): done
**State:** points 10 to 21 are built, looked at and tested. Taken over from seat 5 at e07f26323; its screens were read, not taken on trust, and what was off is mended below. `main` was not taken in again. Tier B stands: one index, no definer, no policy, no command, no path of `EVAL_PATHS`, nothing under `apps/voice-agent`, `packages/voice` or the kit, and `js-budget.json` as `main` has it. Skills: the four the brief names were opened late, after the changes: the two on React in their summaries only, checked against the six pages (no read waits for another without need); the two on guidelines fetch their rules from a site this lane may not reach, so they were not applied.

**Point by point** (`W` is `apps/web/src`; every line stands on this branch)
| Point | Built in | Shown by |
|---|---|---|
| 10 names, the line between the pages, loading shapes | `W/components/assistants/related-pages.tsx`; `loading.tsx` of the six pages; the names through `agents.names`, which `vs-settings-systems` rewrites | `ask-screen.test.tsx`, `files-screen.test.tsx`, `playbook-screen.test.tsx` |
| 11 the list beside the item | `W/components/agents/inbox-screen.tsx`, `inbox-item.tsx`; the address in `W/screens/inbox.ts` (`inboxAddress`) | `inbox-screen.test.tsx` (23), `inbox-item.test.tsx` (11), `inbox.test.ts`; `agents`, `concierge`, `orchestrator`, `sizing-agent`, `handover`, `triage` |
| 12 ten seconds with Undo | `useHeld` in `inbox-screen.tsx:213`, `decide()` | the first block of `inbox-screen.test.tsx`; `agents.spec.ts` |
| 13 Decided | `inbox-decided.tsx`; `listInboxDecidedAcross()` | `inbox-reads.test.ts`; `agents.spec.ts` |
| 14 Add both, for calls only | `add-together.tsx`; `callsToAddTogether()` in `inbox.ts:203` | `inbox-screen.test.tsx`, "calls for the same person" |
| 15 Ask | `W/components/ask`; `W/screens/ask-start.ts` (questions by grant); `sourceHref()` in `ask.ts:67` | `ask-screen.test.tsx` (18), `ask-start.test.ts`, `ask.test.ts`, `ask-route.test.ts`; `ask.spec.ts` |
| 16 Talk | `W/components/voice`; `microphoneProblem()` in `talk.ts:61`; `listVoiceCommandLinks` | `voice-screen.test.tsx` (25), `talk.test.ts`; `voice.spec.ts`, `voice-command.spec.ts` |
| 17 the weight | the room, More, the questions, notes and forms load when used | `js-budget` below |
| 18 Files and a file's page | `W/components/knowledge/files-list.tsx`, `words-inside.tsx`, `knowledge-file-screen.tsx`, `file-text.tsx`, `rules-of-file.tsx` | `files-screen.test.tsx` (11), `knowledge-file-screen.test.tsx` (19), `knowledge-reads.test.ts`; `knowledge.spec.ts` |
| 19 a recording | `recording-player.tsx`, `correct-words.tsx` | the same file page's tests; `knowledge-audio.spec.ts` |
| 20 Add a file | `add-file-dialog.tsx` | `add-file-dialog.test.tsx` (6); `knowledge.spec.ts` |
| 21 the Playbook | `playbook-screen.tsx`, `rule-pane.tsx`, `rule-question.tsx`, `new-rule.tsx` | `playbook-screen.test.tsx` (15), `playbook.test.ts`; `playbook.spec.ts` |

**Mended in this lane** (the lost signal, the failed reads, the list of reads and the unknown kind each with a test seen failing on the code before it)
- **With no signal an inbox answer took the page away, and the typed words with it:** a refusal asked for the page again, and offline the browser left it for its own "no internet" page. Now the page is asked for only once the server answers again, for one answer and for Add both alike. The journey "changes the words where they stand, also with no signal" does it with the signal cut.
- **A read that failed was told as something else:** a file's text as "no text yet", a rule or an item as gone, the rules of a file as none, a rule's writer as unknown. Each now says that it could not be read, and why.
- **The list of reads over several companies** lacked this slice's reads, so its test failed. Seven are in `several-company-reads.ts`, each judged: the two of the inbox go company by company for a team reader (`companyRead`) and otherwise by the grants held in every company; the four of Files and the Playbook need whole companies' grants, with no team rule; the links of a talk are the speaker's own rows. No leak was found.
- An item opened from a link, or next after an answer, could stand out of sight in the list: the list now moves to it (`row-in-sight.ts`).
- A suggested quote's item names were pressed into four lines beside the list; the table scrolls as before and the names are read in one.
- "Add both for" with a long name pushed a phone's page sideways at twice the text; a time broke between its date and hour.
- An address with an unknown kind showed a filter that did not filter; one with a broken id said "some details are missing" in place of "no longer in your inbox".
- Two tests that passed or failed by chance: the first of `wrote-again.test.tsx` (the item's code had to load in time), and the caller's journey in `agents.spec.ts`, which could meet the row another of her journeys had just decided.
- A new journey in `voice.spec.ts`: the microphone refused, none there, in use, and no signal; each says what to do, the room is left, the recording question is asked again and the typed question stands below. The help page of the inbox names its buttons by what they look like.

**The assistants' rules, checked again:** everything goes through the commands that exist, at their level; what may only be suggested has no button that runs it. One press, one key, one send. A customer's, a file's and an assistant's words are text only (a test types `<img onerror>`). No cost figure is read here: a quote shows price list prices. No action of this slice logs a word, a number or a name. Only the stand-in transports were used.

**What a person read is what happens** (`fu-read-then-done`): no command of these screens takes `seen` yet, and the brief keeps this slice out of them. They are `knowledge.playbook.approve`, `knowledge.playbook.edit`, `knowledge.playbook.retire` and `knowledge.transcript.correct`: two people who change one rule or one recording's words still overwrite each other silently. The inbox is safe today: the second answer to an item is refused, the item says it has left the inbox and the typed words stay. What is missing is a slice in the domain, then `useAsRead()` in `directive-form-dialog.tsx`, `rule-question.tsx` and `correct-words.tsx`.

**Different from the drawing, and why**
- The inbox shows the date and time, not "40 min": the product writes moments one way, and the kit has no age that keeps itself true. It shows the message a reply answers, not the whole conversation, with the way to the chat.
- Why an item is suggested, a template's words, who can approve a rule by name, and an Ask source opened at its passage: nothing keeps these (the early check). A person who cannot approve reads that an Executive does.
- Ask's answers hold no table; its three examples with no tool are left out. A file is read by parts, not pages, and named as such. A recording's text is whole, with no speakers or times.
- The recording question is asked before every talk, in the brief's words.
- The box to find a file stands in the row of filters, as on every list, not alone and wide.
- The colour marked in a file is the accent's, from the tokens, not yellow.

**Missing in the kit or the shell**
- `ListBeside` does not bring the chosen row into sight when the address changes; `row-in-sight.ts` does it here, and belongs in it.
- `ListFilters` clips its second box at the edge of a phone with no sign that there is more to the right; it stands in the shell.
- `QuoteLinesTable` (of `vs-sales`) turns into cards by the window's width, not by its own: beside a list it stays a wide table that scrolls. The same for the top bar on a phone at twice the text: the company's name is one letter.
- No part says how long ago something was and keeps it true.

**Decisions and assumptions**
- `components/form-error.tsx` was split out of `components/form.tsx` by seat 5 for the page weight; `client-namespaces.ts` and one line of `page-actions.test.ts` follow the pages that changed.
- A person who leaves the page with an answer held sends it, as `useHeld` does everywhere.
- The four old test files of the inbox's cards went with the cards; their cases stand in `inbox-item.test.tsx`, `inbox-screen.test.tsx` and `wrote-again.test.tsx`.

**The ten points of the checklist**, as built on this branch. Light, dark and phone gave the same result unless said; the pictures of the journeys are compared only after the prep, and Lighthouse runs in CI, so points 7 and 8 are open to that extent on every row. Point 10 was judged with the audit's nine questions by the builder; the reviewer's own mark is still to come.
| Screen | 1 to 9 | Light, dark | Phone | What keeps it from 10 |
|---|---|---|---|---|
| Agent Inbox, waiting | all | 9, 9 | 9 | no age beside a row, no reason for a suggestion; a quote's table scrolls sideways |
| Agent Inbox, Decided | all | 9, 9 | 9 | who and when, but not what was sent: nothing keeps it for this list |
| Ask | all | 9, 9 | 9 | a source opens at its file, not at its passage |
| Talk, before and after | all | 9, 9 | 9 | the recording question comes before every talk until the owner answers |
| Talk, live and the cards | all | 9, 9 | 9 | seen with the stand-in room only, never with a real voice |
| Files | all | 9, 9 | 9 | on a phone the filters run past the edge with no sign (the shell's) |
| A file and a recording | all | 9, 9 | 9 | no speakers or times in a recording; two people can overwrite each other's correction |
| Playbook | all | 9, 9 | 9 | who can approve is not named; two people can overwrite each other's change |

**The look:** a production build with the journeys' own set-up, at 1280, 400 and 320 px, light and dark, twice the text, by keyboard, with no signal; as an Executive, team lead, tele-caller, store manager, HR, Accounts and field engineer; with 48 items waiting, with a few and with none; with an unknown item, file and conversation and another company's file. It found what is mended above.

**The pictures the prep makes** (all three projects): `agent-inbox`, `agent-inbox-undo`, `agent-inbox-decided`, `concierge-draft`, `concierge-report`, `orchestrator-visit-card`, `orchestrator-documents-card`, `orchestrator-late-card`, `sizing-suggestion-card`, `sizing-suggestion-builder`, `triage-proposals`, `ask`, `ask-new`, `knowledge`, `knowledge-file`, `knowledge-recording`, `playbook`, `voice-start`, `voice-live`, `voice-rules`, `voice-command-cards`, `voice-command-decided`, `voice-command-gm`. New ones among them: `agent-inbox-undo`, `agent-inbox-decided`, `ask-new`, `knowledge-file`, `voice-rules`. `admin-agents` and `orchestrator-late-notice` should not change. The help pages of the five areas changed too.

**Checks.** All on the sources of 0545e9f7f; every later commit before this report is empty.
| Check | Result |
|---|---|
| `pnpm typecheck` | passed |
| ESLint, one folder a command: `apps/web/src/components`, `screens`, `app`, `actions`, `testing`, `i18n`, `style-rules.test.ts`, `apps/web/tests`, `apps/web/e2e`; `packages/contracts`; `packages/db`; `packages/domain/src/queries`, `src/knowledge`, `src/index.ts`, `tests`; `tools/copy-lint` | passed, no warning. The whole-repository lint was not run in one go |
| `pnpm format:check`, `pnpm copy-lint` | passed |
| `pnpm db:docs`, `machines:docs`, `pnpm db:generate` | nothing changed; "No schema changes" |
| Unit tests | web 3,779 passed and 1 skipped, domain 4,550, contracts 392, db 249, copy-lint 20 |
| The security suite and `db:verify`, through `integrate.sh` on its own database | both rc=0, INTEGRATION PARTIAL: db 3,970, domain 3,733, web 1,004 passed and 3 skipped. The known chance failure of `actions.test.ts` did not come |
| Build and `js-budget` | "Every page is within its budget (139 pages)", no limit raised: `/inbox` 192.6 of 193 kB, `/knowledge/playbook` 190.3 of 191, `/ask` 189.4 of 190, `/voice` 189.3 of 191, a file 188.8 of 189, `/knowledge` 187.0 of 189 |
| The slice's twelve specs, no retry | desktop-light 76 passed; desktop-dark and phone 74 passed and 2 skipped each (the two that one project alone works) |
| `shell`, `help`, `error-words`, `messages`, `copilot`, `autonomy`, `access`, `content-policy`, `project-handover`, `leave-guard`, no retry | desktop-light 122 passed, 11 skipped; phone 123 passed, 10 skipped |
| `check-doc-links.py` | two findings, neither from this lane: this file's link to `vs-insight.md`, whose brief is not on this branch, and `fu-label-files.md`, which names a folder that is not there |

No test was skipped or weakened by this slice.

**Plans** (`tests/spike/assistants-explain.ts` again, since the read of what was decided gained a condition after the early check; the same volume, the slot's Postgres). Decided still goes back along `inbox_items_done_idx` for the wide roles and by assignee and team for a caller and a lead. The whole read through `executeQuery`, p50 and p95 of 30 runs: decided 12 to 28 ms and 14 to 34 ms over ten kinds of reader; the counts 4 to 29 and 6 to 35; the list for a General Manager of all companies 55 and 67, of one kind 24 and 30; files by name or kind 3 to 6 and 4 to 13; a part of a file's text 5 and 8; a file's rules, the Playbook's counts and a rule's people 2 to 3 and 3 to 6; the links of twenty requests 11 and 16. The script reads each with one request context; a team lead of several companies pays for one read a company.

**Not run:** the comparison of pictures, Lighthouse, the secret scan, the audit, the whole-repository lint, the older specs in desktop-dark, and any real microphone, voice or model.

**Open**
- The owner's: whether the recording question must come before every talk (point 16).
- The lead's: a slice that gives the four commands above `seen`; the four things named for the kit and the shell; the plain names from `vs-settings-systems`; and room on `/inbox`, which has 0.4 kB left.

## Review
### 25-12-2026, seat 3 (lane 1114): under way
Notes while the review runs; the verdict and the full list replace them.
- **High, tried:** `/voice`: with the signal really gone, a talk that breaks off (or a start) ends in "Something went wrong on our side" in place of the page: `TypedQuestion` is loaded only then (`voice-screen.tsx`), and its load fails. What was asked, and a drafted rule with the words typed in it, are gone. `main` loads it with the page.
- **Medium, tried:** an answer held at Sign out never goes and nothing says so; at a change of company it is refused.
- **Medium, tried:** words typed in the inbox are lost without a question by "Open customer" of the same item, Decided, Back or a reload.
- **Medium, tried:** an answer refused after the page was left says "It is still in the Agent Inbox" also when somebody else has decided it.
- **Low, tried:** the chosen row is brought to the foot of the list, 154 px under the window's edge.
- Held so far: Decided and the counts for eleven roles and people of two companies; 21 files and 72 rules by twelve people; foreign ids sent straight to the actions; the ten seconds, Undo, one press one send, forty in a row; page code as text on six screens.
