# The Agent Inbox, Ask, Talk to Shakti, Files and the Playbook (vs-assistants)

| | |
|---|---|
| Branch | `feat/vs-assistants` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): new reads under the caller's rights, no new write (confirmed) |
| Usage | the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted on seat 14, Opus 5.6 at high, 23-12-2026; cut out of vs-insight on seat 12 (lane 742); the early check on seat 14 (lane 767), the screens on seat 5 (lanes 950 and 1005), finished on seat 10 (lane 1077), all Opus 5.6 at high |
| State | built and reviewed: points 10 to 21 (lane 1077, seat 10; review lane 1114, seat 3, 25-12-2026): may merge after named fixes |
| Next step | the fixes the review names (1 to 4, 8 to 11), a re-check, then the prep with its pictures; one question stays with the owner (point 16) |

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

### 25-12-2026, the lead: seat 3's review, ruled

**All thirteen, before the merge,** 1 to 6 each with a test that fails without it; the journey of 1 begins on a fresh page.

- **2:** a held answer registers with `askBeforeLeaving()`: it is sent and its answer awaited before a sign-out or a change of company goes on. Without signal the person is asked, with what would be lost.
- **3:** `useLeaveGuard()`; and coming back to the item within the same tab finds the words again as long as the session lasts, under the person's own id.
- **5:** every part a press on these pages opens is loaded once the page stands. For the general cure name in the report what the shell would need.
- **6 is built here now:** `fix/fu-as-read-b` gave `knowledge.playbook.approve`, `.edit`, `.retire` and `knowledge.transcript.correct` their `seen`; the pages send it, it becomes required, and the four lines move from WAITS to ASKS in `as-read-list.test.ts`. Nobody puts words in force that they did not see.
- **7:** the line under the group that sets the filter.
- **12:** the key named in the notice's hint, read aloud with it.

**Then take in `origin/join/two`** by one merge commit: it holds `main` and everything that merges before this slice, part two of what a page showed with it. This slice's migration moves behind its last one (`node tools/integration/renumber-migrations.mjs`). What no conflict shows: a check of notice kinds written whole; `client-namespaces.ts`, `page-actions.test.ts`, `several-company-reads.ts` and `as-read-list.test.ts` each name everything of both sides.

Then `pnpm test:security` whole on a fresh database, the unit tests, the build with `js-budget`, this slice's journeys, and `report: vs-assistants ready`, with the screens scored again: none under 9. The lead reads the difference; no further review.

### 25-12-2026, the lead: from the walk through the joined product

Seat 1 walked all areas as the people of the group will ([joined-walk](https://github.com/techaust/shakti_prime/blob/review/joined-walk/docs/runs/phase7/joined-walk.md) on `review/joined-walk`, and in `join/two` when you take it in). Three of its findings are this area’s, each with its test, before `ready`:
- **W18, high:** the inbox item of an enquiry handed to a Team Lead counts in the Inbox of the Inventory Manager, the Project Manager and Accounts too, without a name or a link, and one press on *Done* by any of them takes it away from who should act. An item is seen, counted and decided by whom it was handed to and by who may assign that lead, and by nobody else.
- **W2:** such an item says what is so: a new enquiry nobody has called, not "ready for a quote. Qualified lead with no Lead Converter free"; and the bell does not speak of "your customer" to somebody who never knew them.
- **W3:** it goes away with the assignment.

### 25-12-2026, seat 10 (lane 1126): fresh database needed

`origin/join/two` is taken in three times, since it moved and took this slice's numbers: a0fca11eb, 1c9389a03 with vs-visits, and 951e87ab5 with the HR pages and `main`. The two migrations stand behind its last: `0502_vs_assistants_decided_index` and `0503_vs_assistants_routed_work_rls`. The slot's database (54332) was migrated with 0501 and 0502 of this slice before the third merge, so it is no longer true.

Built and pushed: the review's thirteen points and the lead's three (W18, W2, W3), with their tests. Passed on this branch: types, copy lint, the unit tests of web, the domain's `src/command` and the kit. Not run yet: every test that reads a database, the lint, the build, the journeys. Next, on the new database: those, the screens scored, the report.

### 25-12-2026, 15:25, the lead: joined

Your third merge and mine are the same join; both are in `join/two` at `a3c1713ba`. The suites and the journeys run on GitHub on that commit, so no fresh database is needed for them.

What is left for this lane, on a new database of your slot (`fresh-db.sh`, your own slot alone):
1. Take in `origin/join/two` (a fast-forward).
2. Score every screen of the inbox, the vault, the playbook, Ask and the talks again on the joined build, light, dark and phone: 9 or more each, with the table in the report.
3. Mend what the run on GitHub shows of this slice; I sort it and write it here.
4. `report: vs-assistants joined`. No limit is raised.

### 25-12-2026, 16:20, the lead: what GitHub's run showed (51766556416, on `ca380416e`); this goes before the scoring

The db suite and web's passed. In the domain suites 33 of 4,863 cases fail, and one journey. All of it is where this slice meets `fu-as-read-b` and the teams:

1. **A real fault: giving away a lead that an assistant handed over is refused.** `closeRoutedWork()` (`commands/crm/opportunity-shared.ts:290`) fires `assign` on the inbox item, whose permission is now resolved from the input, and passes none: "inbox_item.assign needs its permission". Closing the item is a consequence of a gift that `crm.opportunity.assign` has already allowed, so it goes by that command's requirement and refuses nobody who may give the lead. Every caller of `closeRoutedWork()`, the platform's own hand-over included. Fails in `handover.test.ts` (2), `teams-work.test.ts` (2, one with chance, seed 704660), `teams.test.ts` (1).
2. **The Playbook's and the transcript's `seen` have a new shape,** and what sends the old one is told "sent facts of another form": `playbook.test.ts` (3), `playbook-check.test.ts`, `knowledge-audio.test.ts` (2), and `PEOPLE_ONLY_INPUTS` and `INPUTS` of `command-inputs.ts` (19 cases of `agent-refusals.test.ts`). One shape, one name for it in the contracts; look for any other sender in the code too.
3. `shared-write-commands.ts` holds `agents.inbox.complete`, and the source no longer writes that way, or the other way round: put it where it now belongs, with its reason.
4. `inbox-reads.test.ts:684`: a lead that was called reads "not_called". Find out which is wrong, the read or the test, before you change either.
5. `joined-retention.test.ts`, "when the join was undone and made again": an answer has one row's fact fewer or more than the test expects. The same: say why.
6. The journey `handover.spec.ts:144`: "Open the customer to deal with it, then mark it as done here." is not on the page. If the sentence is another now, the journey follows; if the way to finish the work is gone, mend the page.

Work on this branch, take in `origin/join/two` first (403475ef1 or later). Run those files on your own database, all of the domain's suites once at the end. `report: vs-assistants suites mended`, then I join it and the scoring goes on.

### 25-12-2026, seat 10 (lane 1126): point 1 of 16:20 is mended in 2e172a897

`closeRoutedWork()` closes the item under what the command that gives the lead has already asked of its caller, so it refuses nobody who may give the lead: `crm.lead.assign` from `crm.opportunity.assign` (a person, an assistant, a spoken request, and `crm.lead.reassign_all`, which runs that command), `crm.handover.run` from the platform's `crm.opportunity.hand_over`. These two are its only callers.

Held by, on this branch: `handover.test.ts`, `teams-work.test.ts` (its random changes too) and `teams.test.ts`, all passed. To take: the branch whole, best. By itself the mend is the four files under `commands/crm` and `queries/agents` of 2e172a897, which need no other commit; the rest of that commit is point 6's clash, and its tests need 15a9376e4, ff269ee87 and 0ddc9571e.

### 25-12-2026, seat 10 (lane 1126): the suites mended

**First: 2e172a897** mends the lead that could not be given away (point 1; its own entry is above). It and the commits below are on this branch and not yet in `join/two`; the branch holds `join/two` at 403475ef1, and nothing of its two migrations changed since they were joined.

| Commit | What it does |
|---|---|
| 2e172a897 | point 1; settling a clash sends the words of both rules, so `seen` is required for `knowledge.playbook.retire` too, as ruled; point 4's read |
| 9a3829cb8 | ca380416e of `join/two`, taken early for the types |
| 15a9376e4 | the tests of the closed item's trail and of a correction just read |
| ff269ee87 | `agents.inbox.complete` refuses by its own rule, beside the table's policy; point 3 |
| 6d67cda51 | point 6: the journey of a lead passed on, and the inbox's help |
| 0ddc9571e | two names left unused |
| 3c0d38f16 | the filters of the inbox, Files and the Playbook wrap on a phone, so none runs past the edge |
| cd8eef11d | point 5: rows compared before and after stand in one order |

**The six points of 16:20.** 1, 2, 3, 4 and 6 were mended by commits made after 5d0dad485 and before the entry; 5 since.
1. A real fault, mine: the item's own machine asked for a permission that the closing did not pass on. See the entry above.
2. One shape: `PlaybookWordsAsRead` (approve, edit), the same with the state (retire), `PlaybookPairAsRead` for the two rules of a clash (resolve), `TranscriptAsRead`. What sent the old one was tests: suites that pressed without it, and the inputs of `command-inputs.ts`. The only other sender in the code is the journeys' seed, which sends it. No assistant runs any of these commands.
3. The command had been given the check that also names the assistants' commands, so the scan of the source found it writing what they write. It writes its own item alone and has a check of its own now; the list stays as it was.
4. **The read was wrong, the test right.** The statement said `opportunity_id = id` without the tables' names inside its own `exists`, so Postgres compared a call's lead with that call's own id and every lead read "not called". With the names written out the test passes unchanged.
5. **The test was wrong, no fact is missing.** GitHub's difference shows the same two audit rows, whole, the other way round. `rowsOf()` (`erasure-support.ts`) read rows with no order, so two reads of the same rows could come in two orders. It orders them now; nothing of the erasure changed.
6. The sentence is another for a lead (what stands of it, and that it leaves the inbox once the lead is given); Done is where it was. The journey follows, and looks in as Accounts too, who find nothing.

**The domain's suites, whole,** on cd8eef11d with a database made new: 245 files, 4,898 of 4,900 passed.
- `attendance-expenses.test.ts`, "is never another person's": it also fails alone. Its person leaves in 2031, which since `fu-person-leaves` is a last day still to come. `join/two` has the mend (187def5d7e), so it is not repeated here.
- `reports-margins-export.test.ts`, "writes no event": it counts the events of the whole database since it began and found one of somebody else's. It passed twice alone: a chance failure, not of this slice.

The slot's own database was not used for this run, since the journeys' people were in it. The new one is a logical database beside it, with a stand-in for pg_cron, so what the jobs' schedule itself does was not tried there.

**W18 held to what was asked:** handed over before this change (the rule reads the item, not its age; the migration closed those whose lead had already gone on, tried by hand on three rows); given away while open (closed, and a second press is refused as decided); its person gone or without the role (their team lead and the company still find it); two roles in two companies under All companies; both pools; the count, the list, one item by its address, the groups, Decided, and the number in the top bar, which Home reads too; the decision refused in the command and by the table. The bell tells only the person it was handed to. Each seen to fail with the rule taken out, of the code, of the table, and of both. At 55,000 items the reads cost what they did: the count's groups 4 to 23 ms, the list 44 ms, Decided 10 to 24 ms (p50).

**On this code before the last two commits:** types, the build and `js-budget` with no limit raised (199 pages; `/inbox` 192.7 of 193 kB), the slice's twelve specs (light 87; dark and phone 85, 2 skipped) and twelve older ones (light 141, dark 137, phone 141 passed). Lint passed for `apps/web/src` and for this slice's files changed since 5d0dad485. Still to come, in the next lane: lint of the other folders, a build with the wrapped filters, and the scores.

### 25-12-2026, seat 10 (lane 1181): the screens on the joined build

`join/two` d49054674 is taken in by 3ab480f000. A production build on the slot's database, on rows made to look like a working day: 38 to 55 suggestions waiting, 17 decided by four people, ten files, eight rules, names of up to nine words, a day with nothing on it. Seen at 1280, 400 and 320 px, light and dark, with twice the text, without signal, as Executive, team lead, tele-caller, HR, Accounts and Inventory Manager. Beside the approved drawing.

**The scores** (light, dark, phone; the last ones are lane 1077's, then seat 3's for computer and phone)
| Screen | Now | Before | What keeps it from 10 |
|---|---|---|---|
| Agent Inbox, Waiting | 9, 9, 9 | 9, 9, 9; 7, 8 | dates where the drawing has ages ("40 min"): the kit has no part for it; a chosen row far down is not brought into sight by `ListBeside`; a customer's earlier messages stand in the chat, not here |
| Agent Inbox, Decided | 9, 9, 9 | 9, 9, 9; 9, 9 | says what was decided, not the words that were sent |
| Ask, a new question | 9, 9, 9 | 9, 9, 9; 9, 9 | two lines above the box that a person who knows the page does not need; at 320 px the box is reached by scrolling |
| Ask, an answer | 9, 9, 9 | 9, 9, 9; 9, 9 | a source opens its file at the head, not at the passage |
| Talk to Shakti, before a talk | 9, 9, 9 | 9, 9, 9; 7, 7 | the recording question before every talk, which is the owner's (point 16) |
| Talk to Shakti, live | 9, 9, 9 | 9, 9, 9; 7, 7 | seen with the stand-in room alone, so no voice was heard here |
| Files | 9, 9, 9 | 9, 9, 9; 9, 8 | on a phone each date has the word "Added" under it, which the list's form gives (kit) |
| A file | 9, 9, 9 | 9, 9, 9; 9, 9 | the text as it was read has no headings or tables |
| A recording | 9, 9, 9 | 9, 9, 9; 9, 9 | no speakers and no times beside the words |
| Playbook | 9, 9, 9 | 9, 9, 9; 7, 8 | the line to Files and Ask stands under the tabs, where the drawing has it at the head |
| A rule | 9, 9, 9 | 9, 9, 9; 7, 8 | a clash sets the two texts one under the other and does not mark the words that differ |

At twice the text on a phone every page can be read and used, but the company's name in the top bar is cut to one letter ("A"). That is the shell's, on every page of the product, and not counted above.

**Mended because the pictures showed it**
| What was seen | Now | Where, and its test |
|---|---|---|
| On a computer the inbox and the Playbook opened on an empty half, where the drawing has the first item open | The first stands open beside the list. The address names none, the focus stays, a phone shows the list alone, a key acts on it only where it is in sight, and one that arrives above it never changes what stands under the pointer | `components/assistants/first-open.tsx`, `inbox-screen.tsx`, `playbook-screen.tsx`, `knowledge/playbook/page.tsx`; `inbox-screen.test.tsx` "before one is chosen" (3), `playbook-screen.test.tsx` "with no rule chosen" (2) |
| A late step, a visit and papers were named by the project's number | The customer's name first, the number beside the company; the number alone to who may not read the project's customer | `queries/agents/orchestrator-cards.ts`, `inbox-decided.ts`, `inbox-words.ts`; `inbox-reads.test.ts` "names the customer of a project", `inbox-item.test.tsx` |
| A handed lead said "give the lead to someone" and not where | A link to the leads board of its company, for who may give a lead | `inbox-item.tsx`, `inbox/page.tsx`; `inbox-item.test.tsx` |
| A suggested quote's table was cut before the amount and the stock | Beside the list it leaves out the number, HSN, taxable value and GST, whose sums stand below | `quote-suggestion-panel.tsx`; its new test holds the order of the columns |
| Dates jumped about under long names; at twice the text they squeezed the name | One column of dates; at twice the text each goes under its name | `inbox-screen.tsx`, `playbook-screen.tsx` |
| Ask wrote ₹893114.98 | ₹8,93,114.98, in the words, the cards and what is read aloud | `screens/ask.ts`; `ask.test.ts` |
| On a phone Ask's box stood under six questions | Four questions, the files' two among them | `screens/ask-start.ts`; `ask-start.test.ts` |
| Talk on a phone: refused at once, the reason stood above what was in sight | The page goes to the reason | `voice-screen.tsx`; `voice-screen.test.tsx` (3) |
| Three kinds had names too long for the filter's box | "Customer details", "Possible duplicates", "Leads to give out" | `en.json` |

**What the join showed**
- GitHub's run 51782780710 on d49054674: of this slice only pictures fail. `agents.spec.ts:63` and `ask.spec.ts:193` run to their end here in all three projects. The unit case `model-text.test.ts` (a speed case) and `order-views.test.ts` (`vs-sales`) are not this slice's. A second try of a journey that has used up its rows fails at its start, which is why some of ours show another reason beside the picture's.
- My new link to the leads board was a colour alone inside a sentence; `handover.spec.ts` found it, and it is underlined (744a18af29).
- `agents.spec.ts` pressed R in the moment before the focus was back; it waits for the focus now.
- Words, counts and links agree with the areas that join here: the number in the top bar and the tab, the names of roles, a project's page, the board.

**What of `/inbox` could load later** (192.9 of 193 kB), for a slice of its own. The item, the notice, the questions, the keys, the filters and Add both load after the list already. What still comes first:
1. The six actions and what follows a press: `send()`, `readAgain()`, `onSent`, `onRefused` in `inbox-screen.tsx`, with the hold itself (`use-held.ts`). None is needed before the first press; a small part that takes the press and waits for the rest, as the keys do, would hold them.
2. The kept words (`kept-words.ts`) and the leave guard (`unsaved.ts`), needed from the first typed letter.
3. `inbox-words.ts` with the sentences of every kind: the list needs the name and one line, the notices need the rest.
4. `refreshList`, `addPage`, `changeItems` of `inbox-list.ts`: needed from the first change.
Most of the page's weight is the shell and the kit, which every page carries, so a page of this area cannot win much more than these; their sizes were not measured one by one.

**The pictures to make again** (all three projects): `agent-inbox`, `agent-inbox-undo` (new), `agent-inbox-decided` (new), `concierge-draft`, `concierge-report`, `orchestrator-visit-card`, `orchestrator-documents-card`, `orchestrator-late-card`, `sizing-suggestion-card`, `sizing-suggestion-builder`, `triage-proposals`, `ask`, `ask-new` (new), `knowledge`, `knowledge-file` (new), `knowledge-recording`, `playbook`, `voice-start`, `voice-live`, `voice-rules` (new), `voice-command-cards`, `voice-command-decided`, `voice-command-gm`.

#### Where it stands
**Commits `join/two` does not hold yet**, all on this branch after 3ab480f000: 3f87967a1f, f05792e3a0, dae5a122ad, ca6698b253, b00a888708, 16548b72fe, 2f9fd9e292, 744a18af29, and the wip on `voice-screen.tsx` and `ask-start.ts`. Every "chore" commit between them is empty. No migration, no dependency, no checks file.

**Run, and on which commit**
| Check | Commit | Result |
|---|---|---|
| Types: contracts, domain, web | 744a18af29 | passed |
| Unit tests of web: agents, knowledge, screens | 16548b72fe | 1,272 passed |
| Domain: `inbox-reads`, `inbox-rights`, `orchestrator`, `team-lead-across` | f05792e3a0 | 124 passed |
| Build and `js-budget`, no limit raised | 744a18af29 | 199 pages within; `/inbox` 192.9 of 193, `/voice` 189.4 of 191, `/knowledge/playbook` 189.0 of 191, `/ask` 188.9 of 190, a file 188.5 of 189, `/knowledge` 185.6 of 189 |
| The slice's twelve specs, no retry | 2f9fd9e292 | light 86 of 87, dark 84 of 85, phone 84 of 85 (2 skipped each in the last two); the failures are the two mended in 744a18af29 |
| `handover`, `agents`, `playbook` again | 744a18af29 | light 55, dark and phone 53 passed, 2 skipped |
| ESLint, every folder of web, contracts, ui, db, domain, copy-lint, one at a time, by its own exit code | 744a18af29 | passed |

**Last failure:** none open. **Not on GitHub:** nothing in the worktree. The slot's Postgres (54332) holds `look` (the working-day rows), `seeded` (what the journeys are copied from) and three `j_` copies; all can be thrown away and made again by the journeys' seed.

**Open, in this order**
1. The tests of the wip commit (`src/components/voice`, `src/screens/ask-start.test.ts`), with types.
2. Take in `origin/join/two` (082b53011) once, `pnpm db:migrate`, build, `js-budget`.
3. A look at Ask and Talk on a phone on that build: their phone scores above count on the two mends of the wip commit, which no picture has shown yet.
4. The twelve specs in the three projects on seeded copies.
5. `report: vs-assistants joined`.

## Review
### 25-12-2026, seat 3 (lane 1114)
**Verdict: may merge after named fixes: 1 to 4, and the four that are one line each (8 to 11).** No right is widened, nothing ran before its ten seconds, twice or after Undo, and nobody's words became page code. What stands in the way is what happens without signal in a talk, and what a person is told or loses when they leave the inbox. Reviewed at `ebad505b0`, on the slot's Postgres and a production build of it. "Tried" was done in the browser or on the database. Lines are of this branch, under `apps/web/src` unless said; "main" is whether `main` has it too.

**High**
1. **A talk that loses its signal takes the whole page away.** `components/voice/voice-screen.tsx:46`. `TypedQuestion` loads only when a talk has failed, so with the signal gone its load fails, and the page becomes "Something went wrong on our side". Tried three ways: Start talking with no signal; a talk broken off by a lost signal (what was asked is gone); a Teach talk broken off (the drafted rule, with the words typed into it, is gone unsaved). The sentence is untrue too: it is the person's line. The journey at `e2e/voice.spec.ts:338` passes only because its three cases before it have already loaded the box. **main:** no, it loads the box with the page. **Fix:** load it in the `Promise.all` of `start()` at line 281, and once after the page stands, with the failure caught, for a start with no signal; put the no-signal case first in the journey, and add one that cuts the signal before `lost`.

**Medium**
2. **An answer held when the person signs out, or changes company, does not go.** `components/shell/profile-menu.tsx:149`, `components/shell/use-company-switch.ts`, `components/screens/held-action.ts`. The brief says it goes at once when the page is left. Tried: Add task, then Sign out: the answer is sent after the sign-out, is refused, and the sign-in page says "Sign in again to carry on where you left off". Nothing ran, and nobody says so; a last reply of the day stays unsent. A change of company refuses it as well, but says so. **main:** the hold is there, no screen used it. **Fix:** both already pass `askBeforeLeaving()`: let a held press register there, be sent, and its answer be waited for before the step goes on.
3. **Words typed in the inbox are lost without a question.** `components/agents/inbox-screen.tsx:179`. Tried: a changed text, then "Open customer" of the same item and Back; Decided and Back; a reload: the assistant's own text stands there again each time. A session that ends does the same, and its way back forgets the item. The page's own rule (DESIGN SYSTEM, dialogs) is that unsaved changes ask first. **main:** the words stood in a dialog, over which no link could be pressed. **Fix:** `useLeaveGuard()` while a draft differs from the suggestion and is not held; or open the record in a new tab, as the chat is.
4. **The page says a suggestion still waits when it does not.** Two places. (a) `inbox-screen.tsx:226`: answered, then left by a link, while somebody else had decided it: "It is still in the Agent Inbox." It was not, and the typed words are gone without a word. (b) `inbox-screen.tsx:627`: Add all with one of them decided by a colleague meanwhile: "1 was refused and still waits" and "It is still in your inbox, with the words you typed", and it stays so. Both tried. **main:** no. **Fix:** (a) say only that it did not go through, with the reason; (b) read each refused one again, as a single answer does, and count it as gone.
5. **Without signal, opening a part for the first time takes the inbox away, with every typed word.** `inbox-screen.tsx:87` (Add both or all), `inbox-item.tsx:37` (a suggested quote). Tried. Add a file and Edit of a rule do the same, on a page with less to lose. **main:** dialogs loaded on a press do this elsewhere too. **Fix here:** load both with the other parts once the page stands. The general cure (a failed load answers with a sentence in place) belongs to the shell. May follow.
6. **An Executive can put words in force that they never saw.** `packages/domain/src/commands/knowledge/playbook.ts`, `knowledge.playbook.approve`. Tried: the page showed "a free panel cleaning visit", a General Manager changed the draft to "a free second pump", the check ran, Approve rule was pressed: the second pump is in force for customers, with no word on the page. An edit clears the check, so about a minute must pass with the page open, which is common enough. Edit over edit loses the first person's text; a retirement and a corrected recording do less harm and show in the record. **main:** yes, and the brief forbids the command. **It can wait for its own slice, but that slice must come before anybody uses the Playbook for real.**
7. **The oldest replies hide behind a count.** `screens/inbox.ts`, `groupsOf()`. The first page is the 50 newest of all kinds. Tried with 200 waiting: "Replies to send 10" stood over one row, and the nine customers who had waited longest were behind Load more at the foot. The filter by kind shows them. **main:** the list, not the count. **Fix:** a line under such a group, "9 more, show them", that sets the filter. May follow.

**Low**
8. **The open row is brought to a place nobody sees.** `components/assistants/row-in-sight.ts:14`. The list's box ends 154 px under the window's edge at 1280 by 800 and at 1440 by 900, and the row goes to the box's foot: seven kinds tried, six out of sight. The report says this was mended; its test uses made-up boxes. **Fix, one line:** the lesser of `box.bottom` and `window.innerHeight`.
9. **The keyboard's place is lost after a talk that did not start.** `voice-screen.tsx:166`. The button turns off under the focus, which falls to the page's top. The reason is read aloud. **Fix, one line:** `body.current?.focus()` in `notStarted()`.
10. **"A question is kept for 90 days after you last open it" is untrue.** `apps/web/messages/en.json:9823`, `apps/web/help/ask.md:16`. Only a new question in it moves the date (`commands/knowledge/ask.ts:130`), so an answer opened every week still goes. `main` says "use". **Fix:** "after you last ask in it".
11. **The Playbook's list and its rule disagree.** `components/knowledge/playbook-screen.tsx:263`: every open pair is "Clashes with an approved rule", also where the band says "An approved rule says the same". **Fix, one line of words:** "To settle with an approved rule".
12. Tried: **Undo is 13 presses of Tab away** from the item that opens after an answer. U does it in one, and the clock stops once the focus is there, but a screen reader in reading mode does not hand U to the page, and the notice does not name it. **Fix:** name the key in the notice's hint, or put the notice before the item in the page's order.
13. A file's name with a right-to-left mark turns the words after it round ("1 trap ,pdf" for "part 1") in the places found inside files; tried. **Fix:** `<bdi>` around names set inside a sentence.

**Who sees what.** Decided was compared, person by person, with what the same person would be offered if each item still waited (80 pairs of every kind, two companies, three teams): equal for everyone, but for what they decided themselves. Files: 21 files of three companies and the group, three levels, archived ones too, and 72 rules, asked for by id through the page's own actions by twelve signed-in people.
| Person | Waiting, one item by its address, Decided | Files, text, search | Rules, a file's rules |
|---|---|---|---|
| Executive | every kind of the companies chosen | every level | all, and approves |
| General Manager | every kind of the company | all staff, management | reads and drafts |
| Team lead | their own and their team's, company by company | all staff | refused |
| Tele-caller, converter | their own | all staff | refused |
| Project Manager | visits, papers, late steps of others' projects | all staff | refused |
| Accounts | nothing | all staff, management | refused |
| Store Manager; Inventory Manager (the inbox alone was tried) | nothing | all staff | refused |
| HR, Field Engineer | the inbox is refused | all staff | refused |
| Two companies, two roles | under All companies what both roles allow, in one company its own | the same | the same |
| Another company's person | nothing | only their own company's and the group's | nothing |

A foreign or a colleague's item sent straight to the five decisions, with the true company and with their own: refused for all, and no row changed. A colleague's conversation in Ask can be neither read nor deleted; a colleague's spoken request gives no link. Who added a file is named only to who may change the vault. No cost or margin word stood on any page looked at.

**Ten seconds and Undo, with the clock measured**
| Case | What ran | What the person was told |
|---|---|---|
| Wait | one send at 10,072 ms, one task, one audit row | "in 10 seconds", then "The task is added." |
| Undo at 9,781 ms | nothing | the item is open again, in focus |
| Double click; Enter held for two seconds | one | the next item takes no press for half a second |
| A second answer while one is held | the first at once, the second after its own ten | both |
| Forty in a row, one every 0.7 s | forty, each once | each |
| The same item in a second tab, or by a colleague | the first; the second is refused | "already been decided" |
| A link, Decided, Back, reload, closing the tab, the tab hidden | at once, once | by a link: added. After a reload or close: the browser's own question |
| The browser killed | nothing | it still waits |
| No signal when it goes | nothing; again with signal: one | why, and the typed words stand |
| The answer lost on its way back | one | that it did not arrive, then that it has left the inbox |
| The session ended; signed out; company changed | nothing | see 2 and 3 |
| Pointer or focus on the notice; a finger on it | the clock stands still; a finger does not hold it | |

**Also tried, and sound:** page code, links, Markdown, right-to-left marks, words of 200 letters and orders to an assistant, in a customer's name and message, a task, a reply, a file's name and text, a rule and a talk's captions, at 1280, 400 and 320 px: all text, nothing ran, no link but to the record itself, no page wider than the screen. A talk refused, with no microphone, with one in use, with an unknown fault or with no room: each says what to do, the room is left once, the recording question is asked again. A page left while the browser still asks leaves the room. Typed words that do not go come back to the box. Captions stand for who cannot hear, and the box to type in is always there. axe found nothing on 22 pages in light, dark, 400 and 320 px. The notice is read once, not each second.

**The tests:** taking out the wait, Undo, the guard against a second press, the one send, the right in Decided and the archived file's rule each fails its tests. Taking `inboxScope()` or the companies out of Decided's statement fails none, since row security answers the same; that is as it should be. Weak ones: the journey of 1, and `row-in-sight.test.tsx`.

**Beside the drawing:** the differences the report names are true and their reasons hold. Not named there: the line between Files, Ask and Playbook stands under the tabs on the Playbook, not at its head; the start of the inbox shows no item open, where the drawing opens the first; the drawing's line between list and item is not there.

**My scores** (computer, phone)
| Screen | Score | What keeps it from 10 |
|---|---|---|
| Agent Inbox, waiting | 7, 8 | 2 to 5, 7, 8; dates in place of ages |
| Decided | 9, 9 | not what was sent |
| Ask | 9, 9 | 10; a source opens at the file, not the place |
| Talk, before and after | 7, 7 | 1, 9 |
| Talk, live and the cards | 7, 7 | 1; the stand-in only |
| Files | 9, 8 | the filters run past the phone's edge |
| A file, a recording | 9, 9 | no speakers or times |
| Playbook | 7, 8 | 6, 11 |

With 1 to 4 and 8 to 11 mended I would give the inbox and Talk 9, and the Playbook 8 until 6 is built.

**Where `main` meets this branch** (a trial merge written to no branch): conflicts in `en.json`, `copy-lint.config.json`, the migrations' journal and snapshot (`main` has its own 0477 and 0478, so this index moves) and the generated `docs/data`. `client-namespaces.ts`, `page-actions.test.ts`, `style-rules.test.ts`, `several-company-reads.ts` and `reader-parity.test.ts` join by themselves and need a look. None of this slice's screens was changed on `main`. The compact phone rows and `use-as-read.ts` are not used here yet.

**Not checked:** the whole suites, the journeys, lint, types and the pictures (the builder's runs were not repeated); Lighthouse; a real microphone, room, voice or model, so a headset pulled out in a talk; a real screen reader; a phone's real lock (the page's own signal for it was sent instead); the figures of Ask's answers against a real model; a customer who writes again within the ten seconds; the plans at volume.
