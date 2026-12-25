# What runs by itself: connections, Tally, the assistants, privacy, the activity log (vs-settings-systems)

| | |
|---|---|
| Branch | `feat/vs-settings-systems` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A (confirmed, mark 1): it adds a write, `agents.settings.save`, and four reads. Two reviews |
| Usage | the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted on seat 13 (lane 548), Opus 5.6 at high, 23-12-2026; brought up to date on seat 2 (lane 687), Opus 5.6 at high, 23-12-2026; cut on seat 12 (lane 694), Opus 5.6 at high, 23-12-2026; the early check, the screens and the journeys built on seat 18, Opus 5.6 at high, 24-12-2026; the fix round on seat 19 (lane 997), Opus 5.6 at high, 24-12-2026 |
| State | the last fix round is done (seat 3, lane 1128), 25-12-2026: A to K mended, `origin/join/two` at `5e436eaa1` taken in, the three commands ask for what their page showed; the journeys and the whole `test:security` run on databases of their own, with four failures left that are the joined tree's |
| Next step | seat 16 looks once more at A to H; at the pull request the owner's `checks-ok` for `js-budget.json`; the baselines at integration |

## Brief
The settings become pages that say what is missing, what waits for a person and what a choice does. Read first, on `main`: `visual-build.md` and `visual-borders.md` (this folder), its *Settled after this page was drafted* included, which **holds where this brief says otherwise**; then the drawing's `pages/setup.js`, `setup.css` and `settings.js` with the lane `setup`'s report (all on `origin/docs/design-proposal`, folder `docs/13-client-packs/design-proposal/`, the report in the phase's run file `design-proposal.md`), and the audit [settings](../../14-reviews/2026-12-ux-audit/settings.md) (findings S1 to S26; those of this slice are S5, S7, S12, S15 to S19, S21, S22, S24 and S25).

**How a choice is marked.** "(confirmed, mark 5)" is a choice the lead has confirmed, by its number in the rows *settings* of `visual-borders.md` §2; "border 5" is a row of its §1; "(ruled by the lead, 23-12-2026, answer 5)" is one of the lead's twelve answers to the brief of the whole area; another source is named in words. "(lead to confirm)" is still open, and all of those stand under *For the lead*.

**What this slice is.** Part C of the settings, what runs by itself: connections, Tally, the assistants, privacy, the activity log. The components are about 6,600 lines, and 1,500 of the two reports in `screens/`; four addresses are new. The other parts are `vs-settings` (A: company, people, teams and a person's own profile), `vs-settings-work` (B: how sales and projects run) and `vs-settings-people` (the settings of HR). They meet in no folder and can be built side by side; they merge in the order A, B, C (confirmed, mark 2; border 2).

**Needs, merged first.** On `main` at `dbef41625`: SR1 sessions and lockout, `fu-page-weight`, `fu-sales-assistants`. **Not on `main` on 23-12-2026, 15:45 UTC:**

| Slice | What it brings |
|---|---|
| `vs-kit-more` | the fold and a plain table's sorting sign; every other part named below came with `vs-kit`, on `main` since #465 |
| `vs-shell` | the page's header with the way back, badge, actions and More, the count of unsaved changes among them; tabs, the filter row; the settings list |
| `fu-settings-safety` | the one guard, the questions, `useScopedList()` and `ListWait` (rules 4 and 6); it changes files of all three slices of the settings |
| `fu-group-writes` | what is offered from one company (rule 10): `canProcessAgain` |
| `fu-voice-fallbacks` | voice's spending and its stop |
| `fu-test-suites` | the Tally commands' group rule |
| `fu-money-confirm` | `queries/tally/connector.ts` and `confirm-check-dialog.tsx` |
| `fu-inbox-knowledge` | `webhooks-health.tsx` |
| `fu-joined-customers` | it changes a privacy case's page and dialogs |

The early check needs neither the kit nor the shell (`visual-borders.md` §4, step 1): it starts once the `fu-*` slices of the table are on `main`. The screens wait for the whole table. `fu-phone-empty` is not waited for: it adds an entry to the privacy register, and whichever of the two comes second takes in the other's parts (its run file, *Built beside you*).

Line numbers below are `main`'s at `dbef41625`, under `apps/web/src/` unless the path says otherwise. The slices above move them: find the code again first.

### What vs-shell gives (this slice changes no shell file)
- **The settings list,** `/settings`, from each person's grants (`apps/web/src/menu.ts`, `SETTINGS_GROUPS`; built on `feat/vs-shell`): Company, Sales, Projects, People, Safety, Connections. From 1280 px the list stands at the left of each of these screens; below that the header's way back says **Settings**. Neither is drawn by a page. A page below a listed one gives its own way back.
- **Its lines are the names of the screens.** Each page takes its line's name as its title: Privacy cases, Is everything working?, Tally, Assistants. The words are the group `settingsList` of `en.json`.
- **The header of a form:** it holds a record's badge, takes Save and Cancel, counts the unsaved changes, stays in sight on a long page and becomes the bar at the foot of a phone. An assistant needs it (point 5). `vs-shell` builds it (border 30; ruled by the lead, 23-12-2026, answer 4, who gives it to that slice's next lane), beside its `back`, `badge`, `primary`, `secondary` and `more`.
- **No numbers on the list** ("3 to fix"; confirmed, mark 4): each page says it when opened. This slice keeps its answers in functions the list could call later.

### Rules for every screen of the area
The three slices of the settings keep the same ten rules under the same numbers.
1. **Kit parts only.** Each point names its parts; a part that is missing is reported, not built here.
2. **One company per page.** Where a page is one company's, its **page tabs** are the companies the person works in; one company shows no tabs. The page opens at the company chosen at the top, else the first, and the address carries it (`?company=<id>`, as `components/projects/steps-screen.tsx` and `screens/agent-runs.ts` do today) so that Back and a link keep it (S12). A company chosen at the top narrows the request to it, so the first company is that one already (`fu-settings-safety`'s report, point 9): keep its journeys.
3. **Reading and changing are two states.** A page shows its values; one button in the header changes them. No setting saves by itself except a switch that names itself.
4. **One guard, one question.**
   - Unsaved changes are counted in the badge, and leaving asks. The guard is `fu-settings-safety`'s `useLeaveGuard(unsaved)` (`components/screens/use-leave-guard.tsx`), which holds a link, Back, Forward and the closing of the tab; its `ask` is for a choice on the page that would drop the changes, such as another company's tab. What leaves by code calls `askBeforeLeaving()` (`components/screens/unsaved.ts`). No other guard is written or used: `fu-money-confirm`'s `leave-guard.ts` is not for these pages.
   - A question before a serious action is the kit's `Question`. The strong actions that `fu-settings-safety` made ask (its point 5) keep their words, one key for each opening, and Cancel, Escape and the corner button held while the action runs.
5. **Permissions, checks, audit rows and events stay as they are.** The new commands and reads are only those listed under *New in the domain*.
6. **Every state:** each `loading.tsx` uses the kit's shape of its page. The one address here without one (S25: Tally) and each new page get one. **A list that is read in the browser waits as `fu-settings-safety` has it:** `useScopedList()` holds one company's list at a time, and `ListWait` stands in its place while it is read or after it failed, with Try again; Add and Save are off meanwhile, and nothing of the company before stays. A failed read keeps the page and offers Try again. An empty list has its one button.
7. **Words** go in `en.json` only, by §11. Business lines have one set of names in the whole area: Farmer pumps, Home rooftop solar, Commercial solar projects, Dealers (S22). They are the catalogue's labels. A page whose message group is not in its line of `i18n/client-namespaces.ts` shows no words; the first of the three slices to merge owns that file's lines and `layout.tsx` of `/settings` and `/admin`, the others add theirs (border 24).
8. **Weight.** `fu-page-weight` set each page's limit about 5 % over its measured size, some 9 kB. Dialogs, editors, charts and More load where they are used. No limit rises. **A new page needs a line of its own in `js-budget.json`** (a page with none fails), and that file is a check, so this slice's pull request needs the owner's `checks-ok`, which is asked for at the pull request (ruled by the lead, 23-12-2026, answer 12).
9. **Help:** the pages under `apps/web/help/` named after a screen of this slice say what the screen now is, and go with it (border 26); *Files owned* lists them.
10. **What cannot be done from here is not offered** (`fu-group-writes`; ADR 0016). The server's answer decides, never a role's name.
    - **A record of the whole group** is changed only while the person acts for every active company: the Tally computers with their keys and versions.
    - **A record of one company** is changed while that company is in the request; points 2 and 5 say which.
    - What is left out is said once on the page, in the words of `users.groupNote`: choose All companies at the top, and "If you do not work in every company, ask an Executive who does."

## The screens

### Connections
1. **Is everything working?** (`/admin/integrations`; ten sections and no line that says whether all is well, S15).
   - The page's first line answers: "Yes. All connections are working." or "No. 2 of 8 connections need a person.", with the time it was checked. A read that failed is never a Yes: "One connection could not be checked."
   - **What to do:** the **to-do list**, one button a row, each in words for the office: a silent Tally computer (See the computer), a source not finished (Connect it, to `/settings/lead-sources`, which `vs-settings-work` draws), deliveries that failed (Process again), messages that failed to go out (Send again), a nightly task that did not run.
   - **All connections:** a table Connection, Last 24 hours, Last, State. The figures are the last **24 hours** as counted, not the drawing's "Today" (`packages/contracts/src/api/admin-integrations.ts`, `received24h` and the rest).
   - **Check again** in the header; More holds Time one message, Check waiting files again and **See the details**.
   - A new page, `/admin/integrations/details`, holds what is there today for whoever repairs: failed deliveries, undelivered events, queues, the nightly tasks, WhatsApp's numbers. Every button of today keeps its place there.
   - **How:** a pure function over `readIntegrationHealth()`'s answer gives the verdict, the list and the states, with a unit test per state. No new read. Its limits are those the health check and its alerts use; none is invented.
   - **Process again** is offered only where the server says it can be done (`canProcessAgain`, `fu-group-writes`): from one company the note stands in its place.
   - Voice's spend and stop (`fu-voice-fallbacks`) stand on the assistants' page and as one row here (confirmed, mark 13).
   - **Leads without an owner** (`unowned-leads.tsx`): `vs-customers` shows them in Leads. Here they move to the details page as they are, and `vs-close` takes them off once Leads has them (confirmed, mark 14; border 3).
2. **Tally** (`/admin/integrations/tally`; S16). The **band** for a silent computer, with what to say to the office. A card per computer (last heard, what it reads, its version) with More: Make a new key, Stop this computer. A table of the companies read, with More: Read again from the start, Stop reading it. **Set up a computer** in the header; its More has Link a Tally company and Add a new version.
   - **Set up a computer, new page** (`…/tally/new`): numbered steps, the key with a **Copy** button, then "Waiting for the computer to answer", which asks the page's own read every 10 seconds for 10 minutes and then offers Check again. The key is shown once, kept only in the page, never logged and never in the address; leaving asks.
   - **Add a version, new page** (`…/tally/versions`): `tally-releases.tsx` moved out of the daily page.
   - **From one company** only the links of that company to its Tally company can be changed. A computer, its keys, its stop and its versions are the group's (`fu-settings-safety`, `fu-test-suites`): their buttons are left out and the note says to choose All companies, or whom to ask.
   - The questions keep `fu-settings-safety`'s words, and so does the key's hint in "Turn old key off", which its fix round is still settling: take it as it merges.
   - The Tally checks stay with `vs-money` (`tally-checks-screen.tsx`, and `confirm-check-dialog.tsx`, which `fu-money-confirm` adds).

### The assistants
3. **Plain names, in the catalogue only.** Lead sorting, WhatsApp replies, Call notes, Draft quotes, Project follow-up and Morning briefing for `agents.names`; Practises, Suggests, Asks first and On its own for `agents.autonomy`; "assistant" for "agent" in every sentence. A search finds 37 values in `en.json` with an old name, six of them error sentences (`errors.call_recording_pending` among them). The keys, roles, action types, permissions, `agent-defaults.ts`, prompts and eval sets are not touched. The Inbox, Home and Activity log read the same keys, so they change too. The six names and four levels are confirmed (mark 15); this slice writes them **with its early check**, before `vs-home`, `vs-insight` and `vs-assistants` build on them (border 20).
   - The assistants' own texts to staff may still say an old name, since those come from prompts. List any you find; change none.
4. **Assistants** (`/admin/agents`).
   - **Stop all assistants stands in sight** in the header, as a danger button, never under More. One question, with what stops and what does not: "They stop from their next step. What already waits in the Inbox stays there, and cannot be approved until they work again. Calls, messages by people and leads go on." **Stop all assistants** or **Let them work**. It is shown to whoever holds `agents.killswitch`, on a phone in the bar at the foot. When all are stopped the page says so in a band, with **Start them again**, which asks too.
   - Today it is one press (`components/agents/agents-screen.tsx:246`), and `fu-settings-safety` keeps it so. The question is confirmed (mark 16): two presses, nothing to type, and the button never leaves the sight. A stop that fails keeps the question open with the reason and Try again, and never looks like a success.
   - At a company, the button says **Stop all at** that company, since that is what the command does there. Viewing every company it stops the group.
   - A band when an action type has earned its sign-off (See its record). **Figures:** Spent today with the limits' sum, or "No limit set"; This month beside last month by the same day.
   - A table: the assistant with one sentence on its work, What it may do, Spent today, People agreed. "What the words mean" is folded below. An assistant with no limit is "Off, no daily limit".
5. **One assistant, new page** (`/admin/agents/[agent]?company=&view=`), three tabs.
   - **What it may do:** each kind of work with its choice; a kind that only practises says so without a box; a kind that earned it has "Let it do this on its own", with the question, which is today's `agents.promotion.signoff`. Then the daily limit. One **Save changes**; More holds Stop this assistant.
   - The page works at the group or at a company, as today. The drawing puts a company's box above a limit "for all four companies": the limit saved is always the level's in the box, and the group's limit is named beneath it.
   - **New command `agents.settings.save`** (`agents.autonomy.write:all`, people only): one assistant at one level, its limit and its kinds of work together, each through `upsertAgentConfig()` and the checks of `agents.config.set` taken out as one function (`packages/domain/src/commands/agents/config.ts:83`, `:122`). On its own is refused as today: only the sign-off gives it. It carries the values the person saw and refuses with `conflict` when they changed, since the nightly check can take an assistant back in between. One audit row per changed setting. (Confirmed, mark 17: without it, one Save would be up to six separate writes that can fail half-way.)
   - The group's level is changed only while every company is viewed, a company's own from that company (rule 10): the box of levels offers only what can be saved.
   - A General Manager sees the same page to read, with Stop and without the boxes.
   - `/admin/agents?company=<id>` keeps working: a notice links to it (`app/(bos)/admin/agents/page.tsx:41`).
6. **Its record**, one page in place of five reports (S18; `agents/{shadow,copilot,concierge,sizing,orchestrator}`). The old addresses redirect to the tab with the company and dates they carried.
   - Company and period in the address (at most 92 days, `packages/contracts/src/triage.ts:63`). **Figures:** People agreed, Suggested, Cost of one lead; a verdict sentence from the promotion rule's own figures; **the weekly line** with the goal as a second line and the figures as a table (new); By kind of work; Where people did something else, with **Look at a few** in place of the five sample pages, which stay as they are; Print.
   - **Two measures are never mixed:** how far practice matched what people did (`shadow-pack.ts`, `shadow-report.ts`) and how often people approved without a change, which alone earns On its own (`packages/domain/src/ai/promotion.ts:46`). Each figure says which it is; the drawing's one "People agreed" does not.
   - What only one assistant has (WhatsApp replies' hand-offs and refused texts, Lead sorting's repeats) stays as a section of its tab. Morning briefing has no report: the tab says it writes a summary and suggests nothing.
   - Under 200 decisions the verdict says how many there are, and a week without decisions is a gap in the line, not 0 %.
7. **What it did** (`/admin/agents/runs`, and one run): the tab opens the same list with the assistant chosen, for people with `AGENT_TRACES_REQUIRE` only, which a General Manager does not hold. Company and ending filters, Show more.
   - A run's page: what it was for, how it ended and why, the lead's or project's name as a link, then "The full text", folded.
   - **Possible with a small read:** the name of what the run was about. `agent_run_traces` keeps its subject (`packages/db/src/schema/agents.ts:368`), so a page of runs is joined to the lead, customer or project under the reader's own policies; a run without a trace has no name and says "Not recorded".
   - **Not possible:** "What it read" and "Who was present" as facts, and the sentence why for every kind. Only a proposal's `note` and the filter's reason exist, so the page shows those, and otherwise how it ended. To record more is a change to the agents, which this build does not make.

### Safety
8. **Privacy cases** (`/admin/privacy`, a case, incidents), not drawn. Views with counts (Open, All) in place of links; a table with the customer first and the day it is due, in words when it is near; a case's page says what it waits for in the band. An incident's buttons keep `fu-settings-safety`'s words. The company stays a tab: cases of every company at once would be a new read and is **not built** (confirmed, mark 18).
   - **The register offers a lost phone as an entry** (the owner, 23-12-2026; `fu-phone-empty` builds it, `origin/docs/status-23-12` has the row). Its place in the register's new look is kept: whichever of the two merges second does it.
   - `grievance-contact-list.tsx` lies in `components/privacy` and is `vs-public`'s (border 17).
9. **Activity log** (`/admin/activity`), not drawn: the filter row applies at once with the dates and outcome in the address; the person's name first, then what they did; the details sheet unchanged. On a phone a row is two lines (S21).

### New in the domain
| Read or write | For | How, and its cost |
|---|---|---|
| `agents.settings.save`, a write | 5 | as point 5 says |
| Last month to the same day | 4 | `readAgentSpend()` (`queries/agents/spend.ts:29`) reads from the first of last month instead of this month, with one more filtered sum: about twice the rows of `agent_runs`, off `agent_runs_entity_created_idx`. A 31st compares with last month's last day. `fu-voice-fallbacks` owns the file until it merges |
| The agents' page may read spend | 4 | `loadAgentSettings()` already has today's spend per level; the month needs the read above under either agent control, as `app.voice_spend()` has it, not under `admin.integrations.write` |
| Share by week | 6 | two groupings by IST week over the scans the report makes already: the practised actions (`shadowedSql()`, `shadowActionsSql()`; `agent_actions_shadow_idx`) and the decisions (`agent_actions_record_idx`). At most 14 rows |
| Subject's name of a page of runs | 7 | one lookup per run by the trace's unique key, then three reads by id |

**What the drawing shows and the product cannot:** the names of customers a message did not reach (health holds a count; the names are in the chats, so the row says how many and opens Messages); "3 leads wait in a form nobody connected" (no read finds them; the row names the source that is not finished, without a number); a customer's name on a run with no trace; the two facts of point 7.

**Early check:** before any screen, the names and levels of point 3; `agents.settings.save` with denied (a General Manager, an agent), wrong company, group level from one company, On its own refused, an unknown kind, a change made meanwhile, a demotion between opening and saving, all or nothing, audit rows; the four reads with their denied and wrong-company tests and `EXPLAIN (ANALYZE)` at volume; the verdict function's table of states, a failed read included. State in the report that no path of `EVAL_PATHS` (`.github/workflows/automerge.yml:409`) changed.

**Journeys:** mend `integrations`, `webhooks`, `ocr-trace`, `tally-read-again`, `tally-releases`, `autonomy`, `agent-traces`, `shadow-pack` and `privacy`. In the files of others, only the steps on these pages and the old names: `tally` (`vs-money`), `triage` (`vs-customers`), `concierge`, `copilot`, `messages`, `click-to-dial`, `sizing-agent` (`vs-leads`), `agents`, `orchestrator` (`vs-assistants`), `phase6-reports` (`vs-insight`), `admin` for the activity log and `roles` (`vs-settings`). New: `assistants.spec.ts` (stop all by keyboard and on a phone, an approval refused meanwhile, start again; one Save for two choices and a limit) and `everything-working.spec.ts` (a Yes, a No with its button, a read that failed). A journey that stops all assistants stops them for every other journey on that database: it stops them at one company and in one project, and starts them again whatever happens, as `agents.spec.ts` does for one assistant today (its `KILL_SWITCH`). Pictures of points 1 to 9 in both states of the stop.

**Files owned:** `app/(bos)/admin/{integrations,agents,privacy,activity}/**`; `components/{integrations,activity}/**`, `components/privacy/**` but `grievance-contact-list.tsx`; `components/tally/{tally-connectors-screen,read-again-button,read-again-dialog,tally-releases}.tsx`; `components/agents/{agents-screen,agent-runs,agent-run-trace,agent-shadow-report-page,shadow-*,print-*}.tsx`; `screens/{agents,agent-runs,shadow-report,integrations,privacy,audit}.ts`, `screens/concierge/concierge-report.tsx`, `screens/copilot/copilot-report.tsx`; `actions/{agents,agent-runs,copilot,concierge,integrations,tally-releases,tally-read-again,privacy}.ts` where a screen above is the only caller (`actions/agents.ts` is shared: each slice changes its own functions and keeps every name, border 12); `queries/agents/{settings,spend,runs,shadow-report,shadow-pack,copilot}.ts`, `commands/agents/config.ts`; the `agents.*` names and levels of `en.json`; their contracts and tests; the help files `admin-{integrations,tally,agents,privacy,activity}.md`; their lines of `js-budget.json` and `client-namespaces.ts`.

**Do not touch:** `packages/domain/src/ai/**` (all of it, not the eval paths alone), `apps/voice-agent`, `packages/voice`; `components/agents/{inbox-screen,edit-suggestion-dialog,quote-suggestion-panel}.tsx` (`vs-assistants`, border 4); `screens/copilot/copilot-panel.tsx` and `screens/concierge/{draft-line,visit-offers,keys}` (`vs-leads`, border 11); `components/tally/{tally-checks-screen,confirm-check-dialog}.tsx` (`vs-money`); `observability/integration-health.ts` beyond what the verdict needs; the alerts' thresholds; retention and masking of traces.

## Not in this area
| Screen | Where | Why |
|---|---|---|
| The settings list itself, the menu, theme, Taking new leads and Sign out | `vs-shell` | |

## For the lead
**Settled.** The choices the draft had marked are answered by `visual-borders.md` §2, rows *settings*, which the lead confirmed on 23-12-2026: here 1, 2, 4 and 13 to 18, and the new command `agents.settings.save`. The entry for a lost phone is the owner's (23-12-2026). The lead's answers of 23-12-2026 that concern this slice stand in the text by their numbers: 4 and 12.

**Open (lead to confirm):** nothing.

## Review checklist
- **The 10/10 checklist** of `visual-build.md`, screen by screen, for each role that opens it: Executive all; General Manager the assistants, privacy, activity; Accounts activity. A person with one company sees no company tabs.
- **Nothing lost:** each action, box and sentence of today's page has its new place, listed in the report beside the drawing's differences. The note for one company is among them. `?company=` and the five old report addresses still work.
- **Access:** every new page has `screenAccess()`; an id in the address outside the person's companies is not found, with the same answer as one that does not exist; every new read and write is refused for the wrong role and company on the server, whatever the page hides. From one company, nothing is offered that the server would refuse, and the note says what to do.
- **Writes:** one press one transaction; the checks are shared, not copied; `conflict` keeps what was typed; one audit row per change, no secret in it; a double press acts once.
- **Serious actions:** each question names what happens; the stop is in sight, works by keyboard and at 320 px, and its failure cannot be missed; one guard holds every page with unsaved work, and no second question or guard is made; Tally's key is nowhere but on the page.
- **Truth:** a missing value says so; no figure, limit, name or date of the drawing is in the code, a test's expected copy or a picture; a failed read is never "all is well"; the two measures of agreement are named apart.
- **No assistant changed:** no file of `packages/domain/src/ai`, no prompt, default, eval set or action type.
- **Phone:** the header's actions in the bar at the foot, names on their own line in every editor, no table cut, 44 px targets, focus never under the bar.
- **Weight and speed:** no limit raised; a page reads only what it shows; `EXPLAIN (ANALYZE)` for each new read.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-settings-systems <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-settings-systems blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Built beside you
| Slice | Meets this one where |
|---|---|
| `vs-kit`, `vs-kit-more`, `vs-shell` | before it; their files are closed to it |
| `vs-settings`, `vs-settings-work` | parts A and B; shared lists only. The page of lead sources, to which point 1 links, is B's |
| `vs-settings-people` | the five settings pages of HR; it shares no file |
| `vs-home` | after `vs-shell`; reads the assistants' names |
| `vs-leads`, `vs-customers` | leads without an owner, the chat's drafts |
| `vs-money` | Tally checks |
| `vs-insight`, `vs-assistants` | reports; the Inbox with the quote's draft panel; the assistants' names |
| `vs-public` | the grievance contacts |
| `vs-close` | last: it takes the list of leads without an owner off the details page, and what is left of older questions and guards |
| `fu-phone-empty` (briefed, not built) | the privacy register: whichever comes second takes in the other's |
| `fu-told-before` | its point 5 changes the sentence this slice shows when the assistants' group level is changed from one company (`agents_need_all_companies`): keep it |
| The `fu-*` slices | those under **Needs**; the others meet this area in `screens/audit.ts` and the shared lists |

## Taken from the brief of the whole settings area
The brief stood in `vs-settings.md` on `feat/vs-settings` at `7129170f9`, with this slice as its part C.

| Of the old brief | Here |
|---|---|
| Points of part C | 1 to 9, all, with their numbers |
| Rules for every screen | 1 to 10, with their numbers; in rules 6, 7 and 10 what belongs to these screens |
| What `vs-shell` gives | the settings list, its names, the header of a form, no numbers |
| Domain, what the product cannot, early check, journeys, files owned, do not touch | all those marked (C) |
| Marks | 1 (tier), 2 (the split), 4 (no numbers), 13 (voice's spending), 14 (leads without an owner), 15 (the names), 16 (the stop asks), 17 (`agents.settings.save`), 18 (one company's privacy cases) |
| Borders | 2, 3, 4, 11, 12, 17, 20, 24, 26, 30 |
| Findings | S5 (the header's one place, every point), S7 (2 and 4, with rule 4), S12 (rule 2, and points 7 and 8), S15 (1), S16 (2), S17 (3 to 5), S18 (6), S19 (6 and 7), S21 (7 and 9), S22 (rule 7, and point 9), S24 (8), S25 (rule 6) |
| The lead's answers | 4 (the header of a form), 12 (the branch, this file, `checks-ok` in rule 8) |

## Report

### 24-12-2026, seat 18: the early check
**No path of `EVAL_PATHS` (`.github/workflows/automerge.yml`) changed**, nothing under `packages/domain/src/ai`, `apps/voice-agent` or `packages/voice`, and no file that needs `checks-ok`. No migration, no package, no screen. `origin/main` was taken in first by a merge commit (#475); its last migration is still 0454. Skill loaded: `add-command`.

**The names and levels (point 3).** `en.json` only: the six names, the four levels, "assistant" for "agent" in every sentence, the refusals among them. "Agent Inbox" keeps its name (`vs-assistants`, its point 10). The help pages `inbox`, `admin-agents` and the Executive's guide say the same words, and the steps and texts of the journeys and unit tests that name an old one are changed. The prompts still say the old names and were not touched: `ai/triage/prompt.ts:10` ("the Intake and Triage assistant"), `ai/copilot/prompt.ts:44` and `:55` ("the Caller Co-pilot"), `ai/orchestrator/prompt.ts:25` ("the Project Orchestrator"), `ai/chief/prompt.ts:13` ("the Chief of Staff").

**The write, `agents.settings.save`** (`packages/domain/src/commands/agents/config.ts`, contract `SaveAgentSettingsInput` in `packages/contracts/src/agents.ts`, action `saveAgentSettings`). The checks of `agents.config.set` are one function now, `assertAgentSettings()`, which both commands call, and both write through `writeAgentSetting()`. People only, `agents.autonomy.write:all`, `auditFields` as `agents.config.set`. Each setting carries `seen` and `value`; under the assistant's settings lock every `seen` must be what is stored, or nothing is saved (`agent_settings_changed`). A setting left as it was is held to the same and not written, so On its own stays when only the limit changes. One audit row for each setting changed.

**The four reads**
| Read | Where | Who |
|---|---|---|
| Spent today beside the daily limits, this month beside last month to the same day | `loadAgentSpendSummary()` (`queries/agents/spend.ts`), action `agentSpendSummary` | either agent control for every company (`assertAgentControl()`, taken out of `loadAgentSettings()`) |
| Share by week, two measures kept apart | `loadAgentWeeks()` (`queries/agents/record-weeks.ts`), action `agentWeeks` | as the shadow reports (`checkShadowReader()`) |
| What a page of runs was about | `listAgentRuns()`, `readAgentRunTrace()`: `subject` on each row | as today: `AGENT_TRACES_REQUIRE`; the name under the reader's own policies |
| The month's spend for the assistants' page | the first read | as the first |

**The verdict** (`apps/web/src/observability/connections.ts`, `connectionsVerdict()`), pure, over `readIntegrationHealth()`'s answer or none. The answer names what the store did not give in a new field `unread`, so a failed read of the store is never a Yes.

**Tests added** (all pass)
| File | Tests | What |
|---|---|---|
| `packages/domain/tests/commands/agent-settings-save.test.ts` | 14 | every case of the early check's list; also a double press, two saves at once, On its own kept, taken back by hand, never given back after a demotion |
| `packages/domain/tests/queries/agent-record.test.ts` | 13 | weeks in India, gaps, equal to `promotionDecisions()`, 92 days at most, refusals and wrong company; spend by company and group, the 31st, limits, refusals |
| `agent-runs`, `phase6-shadow`, `shadow-report` (`tests/queries`) | 5 more | the three kinds of subject and one the reader may not see; the weeks add up to each report's own figures |
| `packages/domain/src/queries/agents/spend.test.ts` | 5 | the sum of the limits |
| `apps/web/src/observability/connections.test.ts` | 37 | one for each state that needs a person, seven that do not, each part unread, the whole read failed |
| `integration-health.test.ts` and its contract's | 2 more | the store down; the field is always there |

The command stands in the shared lists too (`command-inputs`, `shared-write-commands`), the reads in `reader-parity`.

**Seen to fail without what they test** (the guard taken out, the file run, the guard put back): people only; the permission (a General Manager's own in its place); the level check (wrong company, the group from one company); the unknown kind; the kind that only practises; On its own; the comparison with what was seen (four tests, the demotion's among them); the settings lock (two saves at once); a setting left alone written anyway; the weeks' guard, overtaken suggestions, other levels, weeks of UTC for India's; the spend's guard, last month whole, no clamp to its last day; `unread` left empty. With the permission swapped, the table's own policy still refused the General Manager, so that test now holds the refusal to the command's own check. All or nothing has no guard of its own to take out: it is the request's one transaction, and the tests find nothing written after each refusal.

**Plans at volume** (`packages/domain/tests/spike/assistant-settings-explain.ts`, `EXPLAIN (ANALYZE, BUFFERS)` of the statements as sent, under the policies; 400,000 runs in four companies over a year, 100,000 of them company 2's with a trace, 3,000 leads, and in 92 days 9,000 practised proposals of Lead sorting, 9,000 of Call notes and 9,000 decisions)
| Read | Index | Rows read | Time |
|---|---|---|---|
| Spend, every company, Executive | `agent_runs_entity_created_idx` | 58,770 | 51 ms |
| Spend, one company, General Manager | `agent_runs_entity_created_idx` | 14,737 | 20 ms |
| The daily limits | `agent_configs_scope_unique` | 2 | under 0.1 ms |
| Weeks, Lead sorting, practice | `agent_actions_shadow_idx` | 8,938 | 38 ms |
| Weeks, Call notes, practice | `agent_actions_type_created_idx`, then each lookup by key | 8,946 | 182 ms; General Manager 179 ms |
| Weeks, Call notes, decisions | `agent_actions_record_idx` | 8,921 | 16 ms; General Manager 16 ms |
| Runs, first page of 50 | `agent_runs_entity_created_idx`, `agent_run_traces_run_unique` | 52 and 52 | 0.6 ms |
| Their names | `opportunities_pkey`, `accounts_pkey` | 50 and 50 | 0.6 ms |

No plan asks for an index, so there is no migration.

**Checks**
| Check | Result |
|---|---|
| `pnpm typecheck`, the whole repository | 12 of 12 tasks pass |
| eslint, the folders touched | clean |
| `pnpm format:check`, `pnpm copy-lint` | clean |
| Unit tests | contracts 383, domain 4,428, web 2,826 (1 skipped), ui 253, copy-lint 20: all pass |
| `pnpm build`, `js-budget` | built; every page within its budget (137 pages) |
| **`pnpm test:security --continue`, in full, on a fresh database** (04:00 to 04:26 UTC, 24-12-2026) | **all pass: db 3,898, domain 3,334, web 860 (3 skipped); 4 of 4 tasks** |
| `pnpm test:security`, in full, an earlier run | db 3,898 pass; domain 3,333 pass, 1 fails; web did not start, since the run stops at a failure |
| The same again on that database | db 3,897 pass, 1 fails; domain and web did not start |
| The web suite alone (`pnpm --filter web test:security`) | 860 pass, 3 skipped |

No code changed between these runs, only this file. The earlier run's failure is `dealer-orders-without-prices.test.ts` ("the form without prices..."), a file of `main` this slice does not change. It looks for the digits `8642` anywhere in the answer, ids included, and found them; run alone it passed (30 of 30), and it passed in the full run above. It can fail by chance on any branch until it looks for the amount in a way an id cannot match.

The repeat's failure is `fail-closed.test.ts`, which counts the agent principals: it found 52 for 6. The other 46 are named `test agent:...` and were made in the hour of the run before by suites of `main`; this slice's tests make none. So the suite passes once on a database, and a run in full needs a fresh one.

**Not run:** the journeys and the pictures. This lane has no screen, but the new names change the words in journeys and pictures of others, whose baselines need making again at integration.

**Decided here, for the lead to read**
1. The spend is a read of its own, not a longer `readAgentSpend()`: Integration health and Home show no last month and would read about twice the rows for nothing.
2. The daily limits' sum: an assistant with a limit in each company is held to the smaller of their sum and the group's; one with a limit in some companies only may reach the group's; none anywhere is "No limit set".
3. "Same day" counts that day whole last month against today so far.
4. A week belongs to when the assistant proposed (practice) and to when a person decided (approvals). A suggestion a person dismissed counts as practice, as the reports have it.
5. A part of the store that does not answer is named in `unread`; a part of the database that cannot be read still fails the whole answer, as today, and the verdict then says nothing could be checked. To say it for one connection alone, the page must first show an unread part as unread: today's page would show it as empty. This belongs with the screen.
6. The verdict's limits are the health check's states and the alerts' (`PHASE2_ALERT_THRESHOLDS`, `PHASE5_ALERT_THRESHOLDS`). It runs on the server, where those stand. A day with no message is "quiet", not a problem, since no alert calls it one; what is not set up is left out of "of 8". A computer never heard from needs a person.

**Not available, so the page cannot show it yet:** health keeps no time of the last message from another system (the column Last is empty for WhatsApp, the forms, calls and voice); it says nothing of files waiting for their checks; Lead sorting has no cost of one lead (its report never had that figure).

**Unfinished:** nothing of the early check. The screens wait for the lead's word.

### 24-12-2026, the lead's answers to the early check

Approved: the six decisions stand, the last login of a message and the files waiting come when a read of them exists (a follow-up, not here). The screens follow, on `feat/vs-shell` as it stands on the line (its run file, lane 834).

### 24-12-2026, seat 18, lane 862 (cloud worktree): the screens and the journeys

**No path of `EVAL_PATHS` changed**, nothing under `packages/domain/src/ai`, `apps/voice-agent` or `packages/voice`, no migration, no package, nothing under `components/shell` but one line that leaves its test's list, and nothing in `packages/ui`. `feat/vs-shell` is in as of `c89dabd27`, with it migrations 0461 to 0471 of others. **`js-budget.json` changed, so the pull request needs the owner's `checks-ok`:** four new pages have a line, `/admin/agents` and `/admin/integrations` are lower, the five lines of the reports that are tabs now are gone, none is higher. Skills loaded: `add-command` (first lane), `vercel-react-best-practices`.

**What each address is now** (`apps/web/src/app/(bos)/admin/...`)
| Point | Address | Built from |
|---|---|---|
| 1 | `/admin/integrations`, **`/admin/integrations/details`** | `components/integrations/{connections-overview,connection-acts,connection-details}.tsx`, over `observability/connections.ts` |
| 2 | `/admin/integrations/tally`, **`.../tally/new`** (a first key, or a new one with `?computer=`), **`.../tally/versions`** | `components/tally/{tally-overview,tally-asks,computer-setup,copy-box,link-company-dialog,release-list,tally-releases}.tsx` |
| 4 | `/admin/agents` | `components/agents/{assistants-overview,assistant-asks,voice-spend-section}.tsx` |
| 5 | **`/admin/agents/[agent]`**, first tab | `assistant-form`, `assistant-work`, `assistant-notes`, `sign-off`; rules in `screens/assistants.ts` |
| 6 | the same, `?view=record` | `assistant-record`, `record-lists`, `handoff-counts` |
| 7 | the same, `?view=runs`; `/admin/agents/runs` and one run | `agent-runs`, `runs-table`, `agent-run-trace` |
| 8 | `/admin/privacy`, a case, incidents, an incident | `privacy-cases`, `privacy-tabs`, `grievance-officer`, `due-words`, `told-when`, `privacy-incident-screen`, `use-privacy-dialogs` |
| 9 | `/admin/activity` | `components/activity/{activity-filters,activity-list}.tsx`, `observability/activity-names.ts` |

Shared by them: `components/integrations/{ask,company-box,failed-read,page-loading}.tsx`. `ask.tsx` (a button or a More whose act asks first, runs one command and says what became of it) could move to the kit or the frame. New for the browser only: `actions/tally-computers.ts`. One field more in the answer of the assistants' settings, `companiesWithCap`: how many companies have a limit of their own, so the page for every company says "Works in 3 companies" and not "Off".

**Nothing lost.** Where each thing of the old pages went:
| Before | Now |
|---|---|
| Integration health's ten sections, and every button in them | the details page, in the same order; the check of delivery speed is also under More as Time one message |
| Tally: set up, link, new key, turn the old key off, stop, stop reading, read again, versions | set up and new key on `tally/new`; versions on `tally/versions`; the rest under More of the card, the row or the page |
| The key and the computer's number with their copy buttons | the steps of `tally/new` |
| Assistants: the stop of all and of one, the levels, the limit, the sign-off, the figures of 90 days, the day an assistant was taken back, runs and spending | the stop of all in the header; the rest on the assistant's own page, one Save for its level and limit; runs and spending in the table and the limit's note |
| Talk to Shakti's spending and stop | under the table of the assistants, and a row of Is everything working? |
| Five reports and their five addresses | the tab Its record; the addresses lead there with their company and dates (`next.config.ts`); the five sample pages stay |
| Runs, their filters, one run with its texts | as before; pages by links, Show earlier and Back to the newest |
| Privacy: officer, open and all, incidents, each act of a case and an incident | officer as a band while none is named, else a line under the list; the rest in place, the acts that are not next under More |
| Activity: dates, person, action, result, details | the same; the choices act at once, so Show has gone |
| The notes for who views one company | said once on each page |

**Beside the drawing, and why it differs**
| Page | Difference | Reason |
|---|---|---|
| All | no list of settings at the left | the frame draws it (brief, *What vs-shell gives*); on this branch the way back says Settings |
| Is everything working? | "Last 24 hours", not "Today"; the column Last says "Not recorded" for the message connections; no count of leads in a form nobody connected, no names of customers a message missed | what is counted and kept today; the lead's answers |
| Tally | more than two computers with one trouble share a band; a card also says how its key ends; a computer that never answered has its own state | a page with twelve bands says nothing; the key's end is how an office tells two keys apart |
| Set up a computer | the leave question's words are the shared ones | one question for all pages |
| Assistants | "What you see here is for ..." in the sentence under the title; more than two that earned it are folded; "Works in N companies"; Talk to Shakti under the table; more spending than last month in the plain colour | the page works at a company or at all; mark 13; spending more is not wrong in itself |
| | the figure is "Approved as they were, 90 days", with its count | the drawing's "People agreed" mixes two measures (brief, point 6) |
| One assistant | each kind of work has its own box under one for all its work | that is how the levels are kept |
| Its record | two dates with Show in place of "Last 90 days"; four figures, not three; two lines a kind of work where the drawing has one count | any period up to 92 days, as before; the two measures apart |
| | Lead sorting shows no cost of one lead | its report never had it (the lead's answer) |
| A run | no "What it read" and "Who was present"; why, only where a reason is kept | brief, point 7 |
| Print, Stop all | Stop all is a plain button with red words | as drawn; the kit has no such variant, so the page gives it its colour by a token |
| Privacy, Activity log | not drawn: made after the pages above | |

**Tests added**
| File | Tests | What |
|---|---|---|
| `apps/web/src/app/(bos)/admin/integrations/page.test.tsx` | 4 | the page's Yes, a part not read, the whole read failed, a row with its button |
| `apps/web/src/screens/assistants.test.ts` | 10 | an assistant's name and page, and the old reports' addresses; its state from its levels, limit and stop; the companies with a limit of their own; the kinds that never act alone, and the rule of the sign-off |
| `apps/web/src/screens/privacy.test.ts` | 5 | the days left; what each kind of case waits for, and a closed one for nothing; the copy from asked for to sent, and gone; an erasure |
| `apps/web/src/screens/audit.test.ts`, `observability/activity-names.test.ts` | 3 and 2 | the last seven days, and dates or a result and an action that are none; the names of assistants and of the system |
| `packages/domain/tests/queries/agent-inbox.test.ts`, `agent-runs`, `commands/agent-autonomy` | 1 each | the companies with a limit of their own; what a run was for; what waits for the sign-off |
| `apps/web/e2e/assistants.spec.ts` (new) | 5 | one and all stopped and started, by keyboard and on a phone; one Save of two choices and a limit, and leaving asks; a person of several companies turns each view to another; the picture |
| `apps/web/e2e/everything-working.spec.ts` (new) | 3 | No with what needs a person and its button; a computer that never answered is a line until it is stopped; one message timed, and the details |

The stop of one assistant moved from `agents.spec.ts` to `assistants.spec.ts`. The journeys of the other areas that named an old word or an old place are mended; no step was dropped.

**Seen to fail without what they test** (taken out, the file run, put back; 13 in this lane): an unread part taken for working; the silent computer first; the companies of a silent computer; the companies with a limit of their own (screen and domain); a stop said after the limit; the kinds that never act alone; an expired copy; a closed case that waits; an unknown action; an unknown result; the names of programs; what waits for the sign-off, once without the rule and once without the look at whether it was given. The early check's 17 stand above.

**Checks**
| Check | Result |
|---|---|
| Journeys on the fresh database, **`desktop-light`** | three groups: 67 pass and 1 fails (`agent-traces`), 124 pass, and 117 pass with `shell`, `leave-guard`, `error-words`, `settings-page`, `teams`, `roles`, `help` and `agent-traces` again after its step was mended. After the last changes and a new build, `privacy`, `integrations`, `everything-working`, `lead-sources` (38) and `concierge`, `shadow-pack`, `phase6-reports` (29) again: all pass |
| The same, **`desktop-dark`** | 63 and 118 pass, 0 fail, exit 0 both; the ten journeys fewer are those their files run in one project only |
| The same, **`phone`** | 63 and 118 pass, 0 fail, exit 0 both |
| `pnpm build`, `js-budget`, on the code of this report | exit 0; "Every page is within its budget (138 pages)" |
| `pnpm typecheck`, the whole repository | 12 of 12, exit 0, on the last code |
| `pnpm lint`, the whole repository | exit 0, on the last code |
| Unit tests | web 3,526 pass, 1 skipped (348 files), on the last code; domain 4,460, contracts 383, ui 253, db 249, tokens 218, tally-connector 151 (1 skipped), voice-agent 72, voice 51, copy-lint 20: all pass |
| `pnpm format:check`, `pnpm copy-lint` | exit 0 both |
| `check-doc-links.py` | 1 bad link, in `fu-label-files.md`, which this slice does not touch |
| **`pnpm test:security --continue`, in full, on a fresh database, before the second merge** (migrations 0461 to 0471 not in) | db 3,906 pass; domain 3,489 pass; web 915 pass, 3 skipped, 2 fail: both `phase5-isolation`, an entry of this slice in its list, mended and the file run again, 38 of 38 |
| **After that merge**, on the database the journeys had used: this area's files and every list of tables, reads and commands | **domain 1,117 pass** (75 files: `tests/security`, `tests/queries` whole, the agents', privacy, Tally and webhooks' commands); **db 372 pass** (`phase3-isolation`, `phase4-sweep`, `phase5-isolation`, `agents`); **web 205 pass, 1 skipped** (17 files: the three inventories, `settings-page`, `integration-health`, `notifications`, `tally`, `webhooks`, `outbox`, `privacy-export`, `agent-demotion`, `record-place`, `triage`). At first db did not start and two of `tally-connector` failed, on the journeys' own rows (a quote series and a published Tally version); with those rows taken out of this slot's database, all pass, and no code changed |

**Fresh database needed** for the full suite after the merge: it is GitHub's run at integration. This lane's plans are the early check's, since no read changed after it but one field worked out from the same rows.

**What the journeys found.** `admin`, `triage`, `agent-traces` and `copilot` failed on the aged database. On the fresh one three pass as they were: the suites' rows had crowded out the seed's. `agent-traces` had a fault of its own behind that, a step that looked for the run page's old name; the page is right (the drawing names it by what was done) and the step is mended. A picture of the privacy case showed the day it is due, which changes each day; it is masked. The pictures also showed three small faults on the connections pages, mended: a sentence out of line with its row, a heading larger than its neighbours, an empty "Waiting since" that now says "Nothing waits".

**Pictures looked at,** beside the drawing where it has the page: computer and phone, light and dark, with the seed's rows, with much (50 runs a page, 14 stopped computers), little and nothing (a company with no case, incident, run or record; dates with no activity; no office computer). No page moves sideways. With no signal (earlier in this lane), ten acts were tried on a page already open: each keeps the page and says why (new key, stop, link, save, stop all, log a case, the details sheet, Check again, Time one message, Send again). A link or a filter pressed with no signal still goes to the browser's own page (the frame's known M8).

**The 10/10 checklist**
| Point | |
|---|---|
| 1 Tokens and parts | the kit's and the frame's only; no size, colour or space of its own |
| 2 Layout | list pages, a detail page and two forms, each on the frame's page of its kind |
| 3 Actions | in the header, one main; the phone's bar at the foot; what is serious asks first and names what happens |
| 4 Menu | from Settings, each with its way back; every old address still leads to its page |
| 5 Words and states | copy-lint clean; loading, empty, failed and no signal seen or tested |
| 6 Accessibility | axe clean on each page the journeys open, in three projects; the stop by keyboard and at 320 px |
| 7 Weight | no limit raised; four new lines |
| 8 Pictures | the journeys' in light, dark and phone, looked at; no baseline committed |
| 9 Differences | the table above |
| 10 Critique | by the audit's nine questions, by the builder's own eyes (the skill is not in this session): the table below |

| Screen | Score | What keeps it from 10 |
|---|---|---|
| Is everything working? | 9 | "Last" says Not recorded for five of eight rows until a read of it exists; files waiting are not in the verdict; a computer with no linked company is on the Tally page only |
| Connections in detail | 8 | ten sections and wide tables in the old boxed grid, long on a phone; it is for whoever repairs, so its form was kept |
| Tally | 9 | More opens on each card, row and page, three places for one kind of act; stopped computers are listed in full, with no fold |
| Set up a computer | 9 | the leave question does not say the key is lost |
| Versions | 9 | plain, but the form stands over the list, which is what most come to read |
| Assistants | 9 | six lines say "Off, no daily limit" until the client sets limits; no way to give one from the list |
| One assistant, what it may do | 9 | each kind has its own box, long for WhatsApp replies on a phone |
| Its record | 9 | two measures of agreement need their sentence read once |
| What it did, and one run | 9 | "Not recorded" for what older runs were for; the why is one sentence of the checks, not the model's reasons |
| Privacy cases and incidents | 9 | not drawn; two rows of tabs where a person works in several companies |
| Activity log | 9 | not drawn; the filters take two rows on a computer |

**Decided here, for the lead to read**
1. An assistant's address is its plain name (`draft-quotes`). It opens at All companies only for a person who covers the group.
2. The record opens on the 90 days of the sign-off's rule; the sample pages stay at 30.
3. Once a company is chosen at the top there is no Company box; another is reached at the top. With several viewed, each view has the box.
4. Process again and Send again on one row act on each item of that row by the command each had, one after the other, and say how many were done.
5. A new key for a computer already set up ends with the step that turns the old key off.
6. The runs page by links and are drawn on the server.
7. Activity log: the choices act at once; dates it cannot read fall back to the last seven days; a person who did nothing in those dates is left out.
8. An incident closed with nobody told says "Not told".
9. The runbooks, the glossary and the help pages say the new places, since their steps had become untrue.

**For the lead, or another slice**
- The health check has no line for a computer with no linked company, so "Is everything working?" does not name it; the Tally page does.
- `apps/tally-connector/README.md` (about line 49) and `src/messages.ts:10` name the old place, and the assistants' prompts the old names. Several `errors.*` sentences and `tallyChecks.intro` (vs-money) still say "connector".
- The kit has no plain button with red words; `components/integrations/ask.tsx` could move to the kit or the frame.
- The lost-phone entry of `fu-phone-empty` is not on this branch: whoever merges second adds it.
- A Yes on the first page and a failed read cannot be made in the journeys' database; `page.test.tsx` holds them.
- **At integration, baselines:** gone are `sizing-report-spend`, `concierge-spend`, `copilot-spend`, `tally-connector-card`, `tally-connector-key`; new are `assistant-settings`, `everything-working`, `agent-runs`, `agent-run-trace`, `tally-computer-key`, `tally-computer-card`; the others of these specs change.

**Unfinished:** nothing of the brief but what the lead's answers left for a follow-up (the last message of a connection, the files waiting, the cost of one lead).

### 24-12-2026, the lead: the first review, and the fix round

A page that says Yes over five broken systems is worse than no page, so the rule is turned round: **Yes is earned, never what is left when nothing was found wrong.** Each system has one of four answers: it works, shown by something that went through or a check that passed, with when; something needs a person; quiet, with since when, where no message is no news either way; or it cannot be told. The one sentence says Yes only when every system that is set up works or is rightly quiet, and otherwise names what is not. One table in the code holds, per system, what proves each answer, and one test walks every state of the review (1 to 10) through that table, so a new state with no line in it fails.

- **1 to 13 are mended now**, by the reviewer's fixes; 2, 3, 4 and 10 through that table. For 1 the leads that waited are read when the form is connected, in the same act, and the page says how many came in.
- **4:** many messages turned away in a row is a wrong secret until shown otherwise: it needs a person. A server with no key is "Not set up", and is not counted among those that work.
- **5 and 8:** an assistant's line says what is so for each company: works, stopped by whom, spent for today, its service does not answer, no limit set.
- **14** with the shared rows of a phone. **15:** the ending of a key stays in the trail; that is how an office tells two keys apart.
- The heading after a list on Integration health (finding 7 of the shared rows' review) is mended here too.

Then `feat/vs-kit-rows` or `main` with it is taken in, the suites run once, and the list of pictures given. `report: vs-settings-systems fixes`; seat 16 looks again.

### 24-12-2026, seat 19, lane 997: the fix round's table, before the code

One table in the code (`apps/web/src/observability/connections.ts`) says per system what proves each answer. What needs a person is asked first, set up or not; then whether it is set up, and the other columns in their order; a system that proves none of them **cannot be told**, so Yes is only ever earned. What stands under "Not set up" is left out of the count. Every limit below, and every "rightly quiet", is **an assumption, lead to confirm**.

| System | Not set up | Needs a person | Cannot be told | Works, shown by | Rightly quiet, since |
|---|---|---|---|---|---|
| WhatsApp | no number, or the server has no key | 3 or more messages turned away since the last one let in; messages that failed, whatever their age; messages waiting 30 minutes; a number rated Low; the day's chats nearly used up; messages that did not reach a customer | the store did not answer; messages wait and none was handled today; nothing for longer than the next column allows, or nothing ever | a message handled in the last 24 hours, with its time | the last message, up to 3 days ago |
| Facebook and Instagram forms, Google forms | the server has no key, or no form is connected and nothing ever came in | the same for messages; leads (counted, not the messages that hold them) waiting because their form is not connected, its questions are not matched, or Facebook turned the page's access down, each with its own sentence | the same | the same | the last lead, up to 14 days ago |
| Calls | the server has no key for either address | the same for messages | the same, for calls made and calls received each, so that one never heard is not hidden by the other | the same | the last call, up to 3 days ago |
| Talk to Shakti | the server has no key | the same for messages | the same; also: talks were started today and nothing was heard of them | the same | stopped by a person, or the last talk up to 14 days ago |
| Tally | no computer | silent; never answered, linked to a company or not; answers but reads no company; a company with a trouble; Tally closed there for 24 hours; records set aside; 100 records waiting; a new version that failed | the computer is late with its sign; it has not said yet whether Tally is open | the computer's last sign, with Tally open for every company | Tally closed there for less than 24 hours (a shop closes it at night), since it closed |
| Updates between screens | never | held back; any that has waited an hour | the store did not answer; no sending round in the last 15 minutes | the last sending round, at most 15 minutes ago, with nothing late | never: a round runs every minute, so silence is news |
| Nightly upkeep | never | a task missing, switched off, failed, stuck or late | no task has a result and none is due | the last task that finished | every task waits for its first turn |

- **The sentence.** Yes: "Yes. Every connection that is set up works", or, with some quiet, how many work and how many are quiet, which can be right. Otherwise it names the systems that need a person and those nobody can tell of. With nothing set up it says that, never Yes.
- **Mail and files** (assumption, lead to confirm): no read of them exists and the lead left it for a follow-up, so the page says beside its answer that email and uploaded files are not part of it.
- **Many messages turned away** (assumption): three since the last one let in, the owner's own "three in a row"; one stray message from a stranger is a figure, not an alarm. One let in afterwards shows otherwise.
- **The waiting leads** (finding 1; assumption on the form of it): `crm.source.set` puts the messages of that form back to be read in the transaction that connects it, through a definer that takes only the form's own messages and only for a company of the request. The leads themselves are made by the platform right after, by its own command and rules (one customer per number, consent from the form's question, the caller's turn), since a person's request may not make them and Facebook must be asked for each lead. The page waits for that and says how many came in, how many still wait, and why. A second press, or the same press repeated, reads nothing twice.
- **The assistants** (findings 5 and 8): the server says for each company one of: works, stopped (which switch, by whom, when), spent for today, its service does not answer, no limit set. "Does not answer" is the last five runs there all without the service, the owner's alert's own number (assumption).

### 24-12-2026, seat 19, lane 997 (cloud worktree): the fix round

Findings 1 to 14 are mended; 15 stays as it is, as the lead said. The table above is the code (`PROOFS` in `observability/connections.ts`), and its test has a line for every rule of it and refuses a rule without one. `main` with the shared rows (#490) is in by one merge commit, `722a82576`; this slice's two migrations moved to 0477 and 0478 and redefine nothing that `main`'s 0472 to 0476 touch. No path of `EVAL_PATHS` changed, no package, no limit of `js-budget.json` raised.

**Seen before the change:** the old verdict, run through the new table's 119 lines, gave the wrong answer on 63. Every line of 2, 3, 4, 6, 9 and 10 below is among the lines of that table.

| # | What changed, and where | Test |
|---|---|---|
| 1 | Connecting a form, or saving what it lacked, puts the messages that waited for it back in the same transaction (`crm.source.set`, `app.ingest_source_release`); the platform reads them at once (`webhooks/read-waiting.ts`), and the page says how many came in, how many wait and why (`app.ingest_source_outcomes`, `lead-sources-screen.tsx`). Only that form's messages, only for a company of the act; a second press reads nothing twice | domain `lead-ingest.test.ts` (5 new), db `lead-ingest.test.ts` (3), web `tests/lead-ingest.test.ts`, `read-waiting.test.ts` (3); the journey "the leads that waited for a form come in as it is connected". The definers are new, so none could pass before |
| 2 | Updates that waited an hour need a person; no round for 15 minutes, or a round that sent nothing, cannot be told | the lines of `updates` |
| 3 | Tally closed is said on both pages, with since when (`tally_connector_companies.unreachable_since`, kept by a trigger): quiet for a day, then a task; never green, never "Up to date" | the lines of `tally`; `tally-standing.test.ts` (3); domain `tally.test.ts` |
| 4 | Three turned away with none let in since need a person; a server without the setting is "Not set up", in words, and left out of the count | the lines of each system; `page.test.tsx` |
| 5 | The settings read says for each company how the assistant stands there (`companies`, in place of `companiesWithCap`). Who stopped it and when is written by the database (`agent_configs.stopped_at`, `stopped_by`), which no writer can set. A limit of ₹0 is no limit to work in | `agent-inbox.test.ts` (5 new), `screens/assistants.test.ts`, db `agents.test.ts` |
| 6 | Failures are counted by cause in the database, whatever their age and however many are newer (`app.webhook_health`); leads are counted, not messages | db `webhooks.test.ts`, `lead-ingest.test.ts` |
| 7 | A sentence each for a form not connected, its questions, and Facebook's access; "in the last 24 hours" stands only where it is so | `page.test.tsx` and the lines of the forms |
| 8 | "Stopped for today", "The AI service does not answer" (the last five runs all without it) and no green while the service has no key, on both pages | `agent-inbox.test.ts`, `screens/assistants.test.ts` |
| 9 | "Stopped by a person", since when, with the day's spend, on the row of Talk to Shakti; not a task | `page.test.tsx`, a line of `voice` |
| 10 | Records set aside, a computer that never answered (linked or not) and one that reads no company are tasks; a late one cannot be told | the lines of `tally`; `tally.test.ts` |
| 11 | The trail names the office computer in every act on one, and says "Stopped at" for a stop | `tally.test.ts` |
| 12 | Since when stands on every line whose read has it, and says of what it is the time | `page.test.tsx` |
| 13 | At 200 % text no page of the area moves sideways, at 1280 and 400: the state wraps, and hidden words in a table's cells slide with it (`datagrid-box` is `relative`; they were what widened the details page) | measured in Chromium on 7 pages: 190 px, 24 px and 56 px before, 0 after |
| 14 | At 320 px the filters of the Activity log and of What the assistants did wrap (`wraps` of `ListFilters`), the companies of the privacy pages go on in a second line, and the three tabs of an assistant are in sight. On a phone a thing to do has its button under its words at full width, always (`TodoItem`) | `expectAllInSight()` (`e2e/support/in-sight.ts`) over each of these rows, on a phone at 320 px too: `agent-traces`, `admin`, `assistants`, `privacy` |

The heading after a list on the details page stands further from the list than from what it heads (`connection-details`, `whatsapp-health`, `webhooks-health`).

**Checks**
- After the merge: typecheck of `contracts`, `db`, `ui`, `domain`, `web` clean; lint of their folders clean (no FATAL); unit tests `contracts` 383, `db` 249, `ui` 272, `domain` 4,490, `tokens` 218, `copy-lint` 20, `web` 3,815 passed and 1 skipped; copy lint and `format:check` clean; `pnpm build` and `js-budget` pass (138 pages; `/settings/lead-sources` 189.1 of 190); `db:generate` finds nothing to write; `db:docs` run. The link check names one bad link, in `fu-label-files.md`, which is `main`'s.
- **Before the merge only**, since my database holds the old numbers of the migrations: the Postgres files touched (web 15; domain `lead-ingest` 32 and nine others; db seven security files and `phase5-isolation`), each passing after its lists were completed. They have not run on the merged branch.
- Journeys, pictures neither compared nor written. Before the merge, on a fresh seed, `lead-sources`, `integrations`, `agents`, `tally` and `assistants` in desktop light and phone: 69 passed, 7 skipped, 2 failed (one journey, in both projects, waiting in vain for leads of earlier runs to go; mended since). After it, on the build of the merged code and the same used database **without a new seed**, those less `agents` and with `everything-working`, `tally-releases` and `tally-read-again` in all three projects: 82 passed, 16 skipped, 1 not run, 5 failed. The five are three journeys that each use up a seeded row (Send again, the held Tally check, an assistant stopped and started), which an earlier run had taken; the same three passed on the fresh seed before the merge. **They have to be seen green on a fresh database.** Changed or new: `lead-sources`, `everything-working`, `integrations`
- `EXPLAIN (ANALYZE)` on 400,000 runs and 200,000 messages: the assistants' settings with how each stands 69.8 ms (its own statement 3.2 ms, on `agent_runs_agent_day_idx`); messages by cause 57.0 ms; 1,000 waiting messages put back 65.5 ms and counted 9.4 ms.

**Pictures that hold.** The seat's runs in the Linux image found two pictures that would change on unchanged code, both mended. `triage-proposals` had the weeks up to today at its chart's foot; the whole line is masked now. `everything-working` followed what other journeys had sent; each value that follows the database now gives its place to a cover of one size, and of What to do only the seed's two lines are drawn (`e2e/support/connections-picture.ts`). The real page with three sets of values, one of them with nothing heard at all, gives the same picture to the pixel, on the computer and the phone.

**Pictures**, made in the Linux image. New: `everything-working`, `assistant-settings`, `tally-computer-key`, `tally-computer-card`. Changed: `admin-agents`, `agent-runs`, `agent-run-trace`, `agent-inbox`, `integration-health`, `lead-sources`, `tally-checks-empty`, `tally-check-confirm`, `tally-release-form`, `tally-read-again-row`, `tally-read-again-dialog`, `activity-log`, and `design-parts` on the phone (the button of a thing to do). Gone: `sizing-report-spend`, `concierge-spend`, `copilot-spend`, `tally-connector-card`, `tally-connector-key`, deleted.

**Assumed, lead to confirm:** the limits in `LIMITS` (three turned away; quiet for 3 days, or 14 for forms and talks; Tally closed for a day; a round in 15 minutes; an update an hour old); five runs without the service count as down; mail and files are named as outside the answer; the page waits at most 8 seconds for the leads that waited, and the rest come in by themselves.

**For the lead**
- `js-budget.json` still needs the owner's `checks-ok`.
- Outside the brief's files: `components/shell/list-filters.tsx` (`wraps`), and in the kit `todo-list.tsx` and `datagrid-box`; `components/lead-sources` for finding 1, which `vs-settings-work` also holds.
- **Not done:** a phone or a screen reader in the hand; Facebook's own answers, which only a real Page gives.

### 25-12-2026, seat 19, lane 1097 (was 997): the seat's own runs on the merged branch

Each suite and each project on a fresh, seeded database of its own, in the Linux image for the journeys. They replace what the entry above says was not seen since the merge.

| Check | On | Result |
|---|---|---|
| `@shakti/db` on Postgres | `39276221d` | 3,975 passed (122 files) |
| `@shakti/domain` on Postgres | `d8322d498` | 3,708 passed (217 files) |
| `web` on Postgres | `1a536a014` | 985 passed, 3 skipped (83 files) |
| Every journey, desktop light, once | `207ea0ca4` | 706 passed, 13 skipped, 12 failed on pictures: 11 follow the new words, and `everything-working` followed other journeys (mended, above) |
| The 30 specs whose pictures changed, compared | `6ce58f769`, the phone's picture beside it | light 233 passed, 1 skipped; dark 222 and 12; phone 222 and 12; none on a second try |

After the domain suite ran nothing under `packages/` changed; the db suite is one round older, with the same `packages/`. The three journeys that had failed on a used database pass.

**More pictures changed** than the entry above names, all by the new words, looked at against the old ones: `calling`, `converting-board`, `notification-settings`, the three `orchestrator-*-card`, all eight of `targets` (Home), `design`, `inventory-home-gm-view`, the assistants' reports and reviews, `sizing-suggestion-card`, `sizing-suggestion-builder` and `privacy-case-copy-ready`. In dark, the last run's were compared by where they differ, not opened one by one.

**For the lead**
- `main` has the new Home (#493) since this branch took it in, and the branch is more than a hundred commits behind: Home's pictures are drawn again at the join, and the two migrations here (0477, 0478) move behind `main`'s last.
- `TodoItem` puts a thing to do's button under its words at full width on **every** phone page that has the list, Home's among them.
- The page is still called *Agent Inbox* while its own words now say assistants. Nothing was renamed: it is not this area's.

### 25-12-2026, the lead: the check of the fixes, ruled

**All eleven, A to K, before the merge,** each of A to H with a test that fails without it. The rule behind them: the page says Yes only over what it knows to be well, and names what was lost although it works again.

- **A, B, C** as proposed. B's line goes to whoever reads the page, the developer named; the messages dropped stay to be seen in the details. C: with three or more refused in the day and one let in since, the connection says it works and the line says what is to be fetched and where.
- **D:** 24 hours, in one place with the other times of this page.
- **E:** a post without a signature is counted and alarms nobody; a wrong signature does.
- **G:** the database answers whether the group's limit is spent, yes or no, and nobody is told another company's amount.
- **H:** disconnected means nobody's again: the messages wait under no company, and no company sees another's.
- **J:** no green beside records set aside.
- **I, the join:** take in `origin/join/two` by one merge commit: `main`, prices, projects, a person who leaves, the settings of work and people, purchasing and both parts of what a page showed. This slice's migrations move behind its last one. `agents.config.set`, `tally.connector.rotate` and `privacy.contact.set` have their `seen` there: the pages send it, it becomes required, and the three lines move from WAITS to ASKS in `as-read-list.test.ts`.

Then `pnpm test:security` whole on a fresh database, the unit tests, the build with `js-budget`, this slice's journeys, and `report: vs-settings-systems ready`. Seat 16 looks once more at A to H, by the ways it found them.

### 25-12-2026, seat 3, lane 1128 (cloud worktree): A to K, the join, and what the page showed

**A to K.** Each test was run once against the code without its mend and failed; the number is how many did.

| | The mend | Test, and how it was seen to fail |
|---|---|---|
| A | A system that was heard once and has no settings needs a person: "one of its settings is missing", with when the last came in. "Not set up" only when nothing ever came | `connections.test.ts` (two lines for each system that sends), `page.test.tsx` with the reviewer's own case; rule off: 11 fail |
| B | Messages to a number no company has are a cause of their own (`number_unknown`), counted for a day by the messages and not the deliveries, and it needs a person, the developer named. The details list them for 30 days. A delivery that reached a company too keeps the code for the messages that did not | db `webhooks.test.ts`, web `whatsapp.test.ts`, `connections.test.ts`, `page.test.tsx`; count off: 1 fails, rule off: 2 |
| C | Three or more turned away in the day with one let in since: the system works, the answer adds "Some messages were turned away in the last 24 hours. See What to do.", and the line says what to fetch and where | `connections.test.ts` for each system, `page.test.tsx`; limit off: 6 fail |
| D | `LIMITS` in `screens/connection-limits.ts` holds every time of the page and of the Tally page. Changes to come and no record for 24 hours, or never one, cannot be told, on both pages | `connections.test.ts`, `tally-standing.test.ts`; off: 5 fail |
| E | A post with no secret is counted and its time not kept; a wrong secret is counted on its own (`refusedWrong24h`) with its time | `receive.test.ts` at every provider; off: 1 fails |
| F | The database keeps when a limit was last raised (`agent_configs.limit_raised_at`); a refusal older than that no longer counts. Another change of the setting, or a lower limit, does not make it count less | `agent-inbox.test.ts`, db `agents.test.ts`; off: 1 fails |
| G | `app.agent_group_limits_spent()` answers the assistants' names alone; the day and the limit are not the caller's to choose. The page says "group limit spent", since a company's own higher limit would not help | `agent-inbox.test.ts`, db `agents.test.ts`; the old sum: 1 fails |
| H | `crm.source.archive` files the form's waiting messages under nobody (`app.ingest_source_let_go()`). A message set aside, a form connected and a form let go take one lock on the form, and `app.webhook_mark()` looks at the form once more under it | db `lead-ingest.test.ts` (5 new, three with two connections at once), web `lead-ingest.test.ts` with the reviewer's own case; without the letting go 2 and 1 fail, without a lock 3 or 2, without the reading again 2 |
| J | No green beside records set aside, on the card, the row and in the details; the first page names the company Tally is closed for | `tally-standing.test.ts`, `page.test.tsx`; each of the three taken out: 1 fails each time |
| K | No number of late updates; "No office computer reads this company yet"; how many of an assistant's last pieces of work the AI service left unanswered, and no green beside it | `connections.test.ts`, `page.test.tsx`, `assistants.test.ts`, `agent-inbox.test.ts`; the number back, the old sentence back, the page's share out, the server's count out: 1 fails each time |

**The database changes** are in this slice's own two migrations, which no database but the seats' disposable ones had. My own database took the edited functions by hand, with their recorded hash, as earlier slices did; a fresh one applies them as written.

**The join** (I): `origin/join/two` at `5e436eaa1`, one merge commit, `2f08bb7c3`.
- The migrations are 0495 and 0496 now, behind 0494. They redefine `app.webhook_health`, `app.webhook_inbox_guard` and `app.webhook_mark`; nothing from 0443 to 0494 touches these, their tables' triggers or checks. `db:generate` finds nothing.
- The privacy case: this slice's page with the joined tree's erasure in it. The band of what a case waits for stands back where the erasure says it itself, and a case that waits for an order is never called late. The list of cases took the badge.
- Lead sources: the new form stays. Where leads had waited, saving leads to the form's own page, which says how many came in beside the questions those leads brought.
- The words: 'Co-pilot' stays 'the assistant'. Two sides' lists of button names were joined; `systems.record.else.look` became `lookAt`.
- 51 pictures took the joined tree's version (below).

**What the page showed.** `privacy.contact.set`, `tally.connector.rotate` and `agents.config.set` require `seen` and stand on ASKS. The assistant's page does not press `agents.config.set` but `agents.settings.save`, so that one sends its whole page as `seen` too and stands beside them; no screen starts `agents.config.set` any more. Each form names what changed and by whom, keeps what was typed, and a second press agrees. Two people, both orders and at the same moment: `agent-settings-save.test.ts` (new for both commands), `privacy.test.ts`, `tally.test.ts`.

**Checks**
| Check | On | Result |
|---|---|---|
| Lint | whole repository on `6da56756f`; the files changed since on `8b58eb179` | clean |
| Typecheck, all workspaces | the tree of `8b58eb179` | 12 of 12 |
| Unit tests | `web` and `field` on `8b58eb179`; the others on `6da56756f` | `web` 4,779 passed, 1 skipped; `field` 702; `domain` 4,845; `contracts` 399; `db` 259; `ui` 307; `tokens` 218; `copy-lint` 20; `voice` 51; `voice-agent` 72; `tally-connector` 151, 1 skipped |
| The `web` files on Postgres this round touched, six of them, on a used database | `8b58eb179` | 144 passed |
| Build and `js-budget` | `efc06f8d5` | 185 pages within their limits, none raised here |
| Format, copy lint, `db:generate`, `db:docs` | the tree of `8b58eb179` | clean |
| Links of the documents | `efc06f8d5` | 3 bad ones, all the joined tree's |

**The journeys**, on a database that was empty before: `db:migrate` applied all 497 migrations, 0495 and 0496 among them as they are written, and `db:verify` finds each applied as on disk. Then the seeds, and a build of the final code. Pictures neither compared nor written. 32 spec files: this slice's own, those of the pages whose conflicts were settled, the shell and the help.

| Project | On | Result |
|---|---|---|
| Desktop light | `7c454fc99` | 299 passed, 13 skipped, 2 failed, none flaky |
| Desktop dark | `02dba5686`, the same build | 284 passed, 28 skipped, the same 2 failed, none flaky |
| Phone | `335ae98e9`, the same build | 289 passed, 23 skipped, the same 2 failed, none flaky |

The two that fail in each are `design.spec.ts:104` and `:187`, on both tries, and they are the joined tree's: they expect a number past its range to jump back into it, and `33a8feed9` (vs-buying) made the number box keep what is typed. Picture and trace say the same: 50 is typed, the box is left, and 50 stands there over "From 1 to 20". No file of that box or of the design page is touched here.

**The whole security suite**, on a second database that was empty before, one part after the other with nothing else writing to it.

| Part | On | Result |
|---|---|---|
| `@shakti/db` | `322e2f046` | 4,058 passed (128 files) |
| `@shakti/domain` | `850337d3f` | 4,687 passed, 2 failed (242 files) |
| `web` | `4fd4777f5` | 1,073 passed, 3 skipped (88 files) |

The two of the domain part are the joined tree's; the tests and the code under them are byte for byte those of `5e436eaa1`. Both explained from the rows they left:
- **`document-collection.test.ts:419`**, "asks for the papers the page showed": it fails every time, alone too. The test writes its project straight into the table, with no steps (0 rows in `project_milestones` for it). It is of `53525fbe5`. Since vs-projects (`82fc9b72a`) a project's page names the papers of the step it stands at, so one with no step needs none, and the page answers an empty list. The test's project needs its steps.
- **`joined-retention.test.ts:329`**, "one alone after an undo": it compares a customer's rows before and after, and `rowsOf()` (`erasure-support.ts:300`) reads them in no order. The three rows of `audit_logs` are the same three. Read by the table they come oldest first, as received; read by `audit_logs_aggregate_created_idx` newest first, as expected; both tried on these rows. The database went from the one plan to the other between the two reads. Alone, on the same database, the file passes. It needs an `order by`.

`EXPLAIN` on 400,000 runs and 203,000 messages: the assistants' settings with the group's limits 67.1 ms; messages by cause with those to an unknown number 65.4 ms; 1,000 put back 62.5 ms; a form let go 145.0 ms.

**Pictures** to make anew at integration, each in the three layouts:
- Took the joined tree's version, and this slice's words change them again: `calling`, `converting-board`, `copilot-panel`, `copilot-report`, the nine of Home (`home-accounts`, `home-caller-no-target`, `home-caller-progress`, `home-caller-with-target`, `home-executive`, `home-general-manager`, `home-team-changed`, `home-team-lead`, `inventory-home-gm-view`), `lead-sources`, `notification-settings`, `orchestrator-documents-card`, `privacy-case-copy-ready`.
- The joined tree's, on a page this slice draws differently: `privacy-choices`, `privacy-before-erasing`, `privacy-waits-for-order`, `privacy-can-finish`.
- This slice's, whose page changed in this round: `everything-working`, `integration-health`, `tally-computer-card`.
- This slice's as they were, to be compared on the joined tree: `assistant-settings`, `tally-computer-key`, `activity-log`, `design`, `agent-run-trace`, `agent-runs`, `admin-agents`, `agent-inbox`, `concierge-report`, `concierge-handoffs`, `concierge-kinds`, `concierge-review`, `concierge-review-print`, `copilot-kinds`, `orchestrator-late-card`, `orchestrator-visit-card`, `orchestrator-report-kinds`, `orchestrator-review`, `sizing-report-kinds`, `sizing-review`, `sizing-suggestion-builder`, `sizing-suggestion-card`, `tally-read-again-row`, `tally-read-again-dialog`, `tally-release-form`, `triage-proposals`, and `design-parts` on the phone.
- Gone: `sizing-report-spend`, `concierge-spend`, `copilot-spend`, `tally-connector-card`, `tally-connector-key`.

**For the lead**
- **`origin/join/two` holds a line that keeps the web typecheck from ending.** In `apps/web/src/components/agents/shadow-review-sheet.tsx`, line 285, `const shadow: Translate = await getTranslations('agents.shadow');` compares a translator of a few words with one over all 18,000 messages (`Translate`, line 57). On the merged tree the check had not ended after 9 minutes with 9 GB. The change: drop `: Translate` there and the type on line 57, which nothing else uses. The check then takes under two minutes. It is made on this branch.
- Tests of the joined tree that fail there too, none of this slice, left as they are: `design.spec.ts:104` and `:187` (vs-buying's), `document-collection.test.ts:419` (the join of vs-projects and what a page showed), and `joined-retention.test.ts:329` whenever the plan changes between two reads.
- No screen starts `agents.config.set` any more: it can go, or stay for a later one.
- "Not set up" rests on what is stored, and a message is kept for 90 days: a system whose setting has been gone for longer than that reads as never set up.
- A message to an unknown number asks for a person for a day; after that it stands in the details alone, for 30 days.
- Where a form is connected while a message of it is being read, the message is read again by the sweep, within a minute or so, and the page of the form does not count it.
- `js-budget.json` still needs the owner's `checks-ok`; this round raised no limit.

### 25-12-2026, 18:24, the lead: read; onto today's branch

Thank you, seat 3. Since `5e436eaa1` the collecting branch took in visits, HR's people, the assistants, Stock, the field server, the commas, what the areas showed and more. One last take of `origin/join/two` (`29be460d4` or later); I tried it, 25 files clash:
1. `agents-screen.tsx` is gone here: what `join/two` changed in it (the comma's words of an assistant's daily limit, `fix/fu-commas`) goes onto your page of one assistant.
2. `contracts/src/agents.ts`, the inbox's help and the journeys of the assistants: `feat/vs-assistants`' words and names win for the inbox, yours for the settings.
3. Your lines of WAITS (`agents.config.set`, `tally.connector.rotate`, `privacy.contact.set`) stand in ASKS after it, in both files.
4. The migrations 0495 and 0496 move behind the last one; each function and check they write anew is compared with the latest there (the webhook's function among them).
5. `incidents.md` and `cutover.md`: both sides' steps. No limit is raised.
6. `feat/vs-shell-panels` comes at about the same time and gives every form on `FormPage` its `failure`: if it is in `join/two` when you take it, your forms follow; if not, seat 16 or I add the lines.
7. Typecheck, lint, unit tests, build, your journeys; the suites run on GitHub after the join. `report: vs-settings-systems joined`. Seat 16's last look runs beside you: small findings go into the same commit.

## Review

### 24-12-2026, seat 16, lane 983: the first review

**Verdict: not yet.** Access, keys and what the browser gets are sound. The page this slice exists for is not: it says "Yes. All connections are working." over five kinds of broken system, and one of its own instructions leaves leads unread. Findings 1 to 5 are mended before the merge; 6 to 9 are small and belong in the same fix round; the rest can follow.

Reviewed at `db65f1376`. "Tried" means on a production build with the journeys' seed; the states were made by the app's own acts, by signed calls from a made-up office computer, by real webhook posts, or by rows on the test database. For the Yes, the seed's failures were cleared first.

**Findings**
| # | Severity | Where | What happens, and to whom | Tried; on `main` | Smallest fix |
|---|---|---|---|---|---|
| 1 | High | `apps/web/src/observability/connections.ts:142` (`deliveryTasks`), `:36`; sentence `systems.connections.detail.source_unfinished` | **The page's own advice leaves leads unread.** Three Google leads came from a form nobody had connected. The page said "New leads wait there until someone chooses the company", with Connect it. The form was connected. The three did not come in, "A lead form is not connected yet" and "Needs a person" stayed, and Connect it led back to a form already connected. A fourth lead from the same form came in at once. The three open only one by one, under More › See the details › Process again; the first page's Process again leaves them out (`connections-overview.tsx:188`). Three customers are never called. | Tried. `main` replays nothing either, but its page had the button beside each message and did not say this | Split the count by whether the form is connected now, and for a connected one offer "Bring them in" (the same Process again). Or start the replay when the source is saved. At the least, include these messages in Process again and change the sentence |
| 2 | High | `connections.ts:227` (`tasksOf`) | **Updates that never leave read as Working.** 40 updates, due for three days and tried six times, none sent: "Yes. All connections are working.", "Updates between screens: Working". The details page showed the same 40 as ready to go since 21-12 and "No sending round in the last day". No handover, notice or WhatsApp message goes out meanwhile, and nobody is told here. | Tried. `main` has no answer line, so it never said Yes | `outbox.byType` (due, oldest) is already in the answer: a task `updates_stuck` when the oldest due one is older than a limit the lead names |
| 3 | High | `connections.ts:216`; `apps/web/src/components/tally/tally-overview.tsx:254` (`Reading`) | **Tally closed at the office reads "Up to date" in green.** The computer reported that it cannot reach Tally (`reachable` false, no `problem`, which is what `apps/tally-connector/src/sync.ts` sends). The Tally page: "Working" and "Up to date"; the first page: Yes. Accounts work from old payments and believe them current. | Tried. `main` does not show it either, but has no "Up to date" and no Yes. The field is in the answer already | In `Reading`, `reachable === false` says "Tally is not open there", never green. In the verdict it is a task, or at least not "working"; since a shop closes Tally at night, the lead chooses after how long |
| 4 | High | `connections.ts:281` (`state`); `PROVIDERS_OF` rows | **Everything turned away, or never set up, reads Quiet or Working, and the answer is Yes.** (a) 30 WhatsApp, 30 Facebook and 30 Google messages refused at their check (a wrong secret after a change): Quiet, Working, Quiet, and Yes. The only sign is "30 turned away" in plain text. (b) A server started with no key at all for WhatsApp, calls, lead forms and voice: all Quiet and counted in "of 8", never "Not set up". The early check's rule "a day with no message is quiet" does not cover either: here messages came, or cannot come. | Both tried. `main` shows the refused count but claims nothing | (a) Refused messages with none received in the day is a task: "Messages are turned away. The developer checks the connection." With some received, not green. (b) The server says per connection whether its settings exist (yes or no, no names); without them "Not set up" |
| 5 | High | `packages/domain/src/queries/agents/settings.ts:180` (`companiesWithCap`, new here); `apps/web/src/screens/assistants.ts:82` (`standingOf`) | **"Works in 1 company", in green, for an assistant that works in none.** All companies is what an Executive of the group opens on. WhatsApp replies has a limit at Shakti Supreme only; all assistants were stopped at Shakti Supreme; the row still said "Works in 1 company", with no word of the stop anywhere on the page. The same for a company whose limit is ₹0 (Draft quotes), where it makes no call. Someone who stopped the assistants after a bad reply reads that they still write; someone else does not learn that they are stopped. | Tried, by the page's own stop. The field and the sentence are new | Count only companies where the assistant is enabled (its own row, and the row for all) and the limit is above 0; name the companies where it is stopped |
| 6 | Medium | `connections.ts:146` | **An older unconnected form disappears behind newer failures.** The answer lists the newest 50 failed messages of all systems. With 55 WhatsApp failures, an unconnected Google form of three days before had no line, its row said Quiet, and the count said 50 for 55. | Tried. The list's limit is `main`'s; judging by the list is new | Take the count of unfinished sources from the database, by error code, not from the list |
| 7 | Medium | `connections.ts:36`; `systems.connections.detail.*` | **Two sentences that are not true.** "Facebook turned the page's access down" (`page_token_refused`, also `page_token_missing`) is told as "A lead form is not connected yet ... chooses the company and matches the questions". Three calls that failed 20 days ago are told as "in the last 24 hours", beside "Nothing came in" on their row. | Tried. New | A sentence of its own for the page's access; leave out "in the last 24 hours" where the count is of any age |
| 8 | Medium | `apps/web/src/components/agents/assistants-overview.tsx:231`; `assistant-notes.tsx:86` | **An assistant that has stopped for the day, or whose service fails, looks well.** With ₹105.72 spent of ₹100.00, WhatsApp replies said "Works in 1 company", and its own page "It stops for the day when it has spent ₹100", not that it has. Forty runs in a row with "AI service not available" changed nothing on either page; they stand only under What it did. With no AI key the band says "no assistant works" above rows in green that say "Works in 3 companies". The details page already shows "Reached". | Tried. `main` shows no state word either | "Stopped for today, limit reached" from the spend the page has; no green when the service is not connected; a note when the latest runs all ended unavailable |
| 9 | Medium | `connections.ts` (`voice` row) | **Talk to Shakti stopped by a person reads "Quiet".** The brief (mark 13) wants its spend and stop as one row here, and the report says it is so; the row shows neither. | Tried; new. The report's claim is not true | "Stopped by a person" on the row, from `voice.stopped`, not a task |
| 10 | Medium | `connections.ts:195` (`tallyTasks`) | **Three more Tally states are left out of the answer.** 12 records set aside (`heldRows`; the owner has an alert for it, and the drawing shows it as a warning on the company's row): Yes. A computer late by 14 minutes: "Late" on Tally, Working and Yes here. Three computers that never answered, with no company linked: Tally says "3 office computers have not answered yet", this page "Not set up", or "Working" once another is linked. The report names only the last. | Tried | `heldRows` above 0 is a task with See the computer; the unlinked computers come from the Tally page's read |
| 11 | Medium | `apps/web/messages/en.json` label `revokedAt`; the record of `tally.connector.revoke` | **The trail does not say which computer was stopped.** Activity log › View shows who and when, and "Signed out at: Not set, then 24-12-2026 21:26"; no computer's name. Nor is there a reason. | Tried. The label is the same on `main` | Record the computer's name; "Stopped at" for this act |
| 12 | Low | `connections-overview.tsx` | "Since when" stands on a silent computer only: not on held updates, failed or stuck messages, a company Tally does not read, or a failed version. The times are in the answer for the first three | Tried. New | Add "since" where the read has it |
| 13 | Low | `connection-details.tsx`; `assistants-overview.tsx` | With text at 200 % the details page moves sideways (160 px at 1280, 24 px at 400), and Assistants at 400 (56 px) | Tried by doubling the root text size | Let the tables scroll in their own box and the header wrap |
| 14 | Low | `components/activity/activity-filters.tsx`; `/admin/agents/[agent]` tabs; to-do list | At 320 px the second filter and the third tab run off the edge with no sign that more follows. At 400 px one to-do button stands beside its text and the next below it | Seen | Let the filters wrap; one place for the button on a phone |
| 15 | Low | `packages/domain/src/commands/tally/connectors.ts` | The trail keeps the last four characters of the office computer's key. This is `main`'s, and is how an office tells two keys apart, but "no part of the key" is not strictly met. On another running server a replaced key can verify from memory for up to a minute; the database's own check then refuses a stopped computer (read, not tried with two servers) | Read and tried. The same on `main` | The lead's word whether the ending stays |

**Tried and found sound**
- **The office computer's key.** It came back in one answer only, that of the act which made it, marked not to be stored; not in a reload, back and forward, any later page, the address, the browser's storage or the browser's console. While a new key waits both work. After "Turn old key off" the old one was refused 0.1 s later; a stopped computer's was refused at once. Making a third key ends the second. An old page that turns off a pair since changed is refused. Each question names what stops. With no sealing key on the server, making a key fails with a plain sentence.
- **Access.** 14 addresses as 19 signed-in people and signed out: only those with the right opened. 11 acts sent directly as five other people and signed out (make, replace and stop a computer; link; stop all, stop one, stop talks; save settings; Process again; time a message; check files): all refused that should be, and the counts of computers, links and settings were unchanged by them. The General Manager may stop one assistant, as the permission says. An Executive of one company cannot open another company's privacy case or assistant.
- **What the browser gets.** 160 answers, some with the store failing or refusing: no secret, setting name, database or provider error, stack, host or program name. The one address found is the viewer's own network address in the Activity log. `/api/v1/admin/integrations` answers 401, 403 and 400 with plain sentences.
- **States that are right.** A store that is down or answers after 1.5 s: "6 connections could not be checked", never Yes. A failed whole read; a silent computer, with since when and whose records; a queue on the computer; a company that went back; a version not installed; messages waiting six hours; well again after each.
- **Accessibility and form.** axe (WCAG 2.2 AA) clean on 14 pages in four settings: 1280 light and dark, 400 light, 320 dark. No sideways scroll at ordinary text size, 640 px (200 % zoom) included. On the first page the keyboard's order follows the page and every stop has its ring (the other pages' order was not walked). With no signal, Check again, Make its key and Stop all keep the page and say why.
- **`js-budget.json`:** no limit raised; the five lines taken out are pages that became redirects. **Tests:** no skip added but "one project works it"; none weakened that I found. **Outside "Files owned":** contracts, the domain's reads and the lists of tests that go with the brief; nothing under `packages/domain/src/ai`. The documents changed match the code read.

**Scores**
| Screen | Builder | Mine | What keeps it from 10 |
|---|---|---|---|
| Is everything working? | 9 | 4 | findings 1 to 4, 6, 7, 9, 10: well drawn, but its one sentence cannot be relied on |
| Connections in detail | 8 | 7 | long; 13; "On time" for a computer that cannot reach Tally |
| Tally | 9 | 6 | 3, 10 |
| Set up a computer | 9 | 9 | leaving does not say that the key is lost |
| Versions | 9 | 9 | the form stands over the list |
| Assistants | 9 | 5 | 5, 8, 13 |
| One assistant | 9 | 7 | 8; the third tab at 320 px |
| Its record; what it did; one run | 9 | 9 | dense; 40 equal failures are 40 lines |
| Privacy cases and incidents | 9 | 9 | two rows of tabs |
| Activity log | 9 | 8 | 11, 14 |

**The 10/10 checklist:** 1 tokens and parts, met. 2 layout, met. 3 actions, met but for 14. 4 menu and way back, met. 5 words and states, **not met** (1 to 10). 6 accessibility, met but for text at 200 % (13). 7 weight, met by the file; not measured again. 8 pictures, looked at mine; no baseline made. 9 differences named, met but for the voice row (9). 10 every screen at 9 or more, **not met**.

**Not checked**
- Not run: the full security suite, lint, typecheck, the unit tests, and every journey. I ran only `pnpm build` (exit 0), the seed and the sign-in set-up (20 passed). Read only: `everything-working.spec.ts` and `assistants.spec.ts`; the other journeys changed here were read in the difference for skips alone.
- Read, not tried: a scheduled task that failed or was paused, a WhatsApp number rated Low, the day's WhatsApp limit, a privacy copy whose making fails, sign-off of an assistant, adding a version.
- Mail and files: the answer speaks of neither. The lead's answer left files waiting for a follow-up; "Yes" still covers less than it seems to.
- Two servers at once; a real phone or screen reader; the plans of the reads.

### Check of the fixes (seat 16, lane 998)

**Verdict: not yet, one short round.** All fourteen findings that were to be mended are, and the rule was truly turned round: a store that is down, a round that never ran, a system never heard from are no longer a Yes. Of the broken states I chose, two still give a green Yes over customers' messages that are lost: a setting that goes missing after the system worked (A), and messages to a WhatsApp number no company has (B). Both are small. C to H belong in the same round if it is open; I to K can follow.

Checked at `ef87bf89b`, 25-12-2026, on a production build and a fresh seeded database, in the browser, with real webhook posts, signed calls of a made-up office computer, the app's own acts, and rows where no act makes the state.

**The findings of lane 983 again, by the way each was found**
| # | Now | What I did, and what I saw |
|---|---|---|
| 1 | Mended | Four leads and a trial lead from two unconnected Google forms: "5 leads wait for a form nobody connected". Form one was saved by two people at the same moment for two companies: one was told "3 leads that waited for Review form one came in.", the other "This form is already connected to a company". Three leads, once each, all in the first company; the other form's lead still waits, with its line. Saved again with a double press: nothing twice. Disconnected, a lead sent, connected again: it came in, as the question promises. One way is left open: H |
| 2 | Mended | 40 updates unsent for three days: No, "40 updates have waited over an hour", since when, both with old rounds and with rounds that run. No round for 24 minutes: not known. The count can be too high: K |
| 3 | Mended | Tally closed: "Quiet, the office computer answers, and Tally is closed on it", grey on both pages, "Tally is not open there, since ...". After 26 hours: a task, naming the company. Well again: green |
| 4 | Mended | 30 messages refused at each of three systems: No, each named, with since when. No keys at all: "Not set up", not counted. But see A |
| 5 | Mended | All stopped at Shakti Supreme, seen from All companies: "Stopped", by whom, when, and where no limit is set; Call notes "Works in 2 companies". Limit ₹0: "Off, no daily limit", on both pages |
| 6 | Mended | 55 newer WhatsApp failures: the older Google form keeps its line, and the count says 55 |
| 7 | Mended | "Facebook did not give 2 leads", with the Page access key; three calls 20 days old: "The first came in 05-12-2026", no "last 24 hours" |
| 8 | Mended | ₹105.72 of ₹100: "Off for today, limit spent" on both pages. Five runs without the service: "AI service does not answer". No key: "Off, no AI service" on every row, no green. But see F and G |
| 9 | Mended | Talks stopped: "Quiet. Stopped by a person.", since when, "6 of 7 connections work" |
| 10 | Mended on the first page | 12 records set aside, a computer never heard, one that reads no company: tasks. 14 minutes late: not known. The Tally page still shows green over the first: J |
| 11 | Mended | The log's View names the office computer and says "Stopped at" |
| 12 | Mended | Since when stands on each line I made that has it |
| 13 | Mended | Text at 200 %: nothing moves sideways at 1280 and 400, on eleven pages. (At 320 px three still do, by 32 to 65 px; that is beyond what the standard asks) |
| 14 | Mended | At 320 px the filters and the three tabs are in sight; every thing to do has its button under it |
| 15 | Stays, the lead's word | |

**Broken states nobody named**
| State | What is so | What the pages say | What a person does, and is it right |
|---|---|---|---|
| One company of four: 12 customers write to a WhatsApp number no company has here; another company's messages go through | Twelve messages are dropped, no chat, no lead, no caller told | First page: WhatsApp "Working. The last message went through.", "14 messages in". Details: handled | Nothing. **Wrong** (B) |
| Comes and goes: two of three WhatsApp messages refused, every third let in | 30 lost and 15 in, in a run | "Working", "100 turned away" in plain text; with the rest well, **"Yes. All 7 connections that are set up work."** | Nothing. **Wrong** (C) |
| Over, but not seen: Google's key was wrong, 30 leads turned away, then put right | 30 leads never stored; they are only in Google's own list | "Working. The last message went through." and Yes | Nothing; nobody fetches the 30. **Wrong** (C) |
| Two faults at once on Calls: the address for calls received has the wrong secret, and the messages of calls made are stuck | Both | No; both lines, each with since when | Calls the developer for both. **Right**, though "nothing it sends comes in" is true of calls received only |
| Tally signs every five minutes, 90,000 changes to come, and none comes | Accounts work from old records | "Working. Every office computer answers, with Tally open."; the Tally page "Working" in green, "90,000 changes to come" in blue | Waits. Right in the first hours, **wrong** after a day (D) |
| Also: every setting of the five systems goes missing on a server that heard 39 WhatsApp messages today | Every customer message is refused | "Not set up. The developer has not set it up yet." beside "39 messages in", and **"Yes. All 3 connections that are set up work."** | Nothing. **Wrong** (A) |
| Also: the opposite, a limit raised after it was spent | It works again | "Off for today, limit spent ... no more calls until tomorrow" | Raises it again. **Wrong** (F) |

**New findings**
| | Severity | Where | The case | Smallest mend |
|---|---|---|---|---|
| A | High | `connections.ts:311` (`noSettings`) | A system that worked and lost its setting (a release with a value left out; a hosted server starts without it, `auth/deps.ts`) counts as never set up, so its silence makes the answer Yes. `noForm` has the guard "nothing ever came in"; this rule has none. Tried | "Not set up" only when nothing was ever received; otherwise it needs a person: "Its setting is missing on the server. Tell the developer." |
| B | High | `connections.ts` (WhatsApp's rules); `app.webhook_health`, 0478 | A message to a number of no company is marked handled with `whatsapp_number_unknown`. The function leaves it out of "last handled", so with no other company it would be not known; any other company's message hides it. Tried with 12 signed messages. `main` drops them too, without calling it working | One more cause in `failures` for such messages of the last day, and a line: "12 messages came to a number no company has here", to the developer |
| C | Medium | `connections.ts:240` (`turnedAway`) | One message let in wipes out every refusal before it, so a fault that comes and goes, or one that is over with leads lost, is Working. Tried | A second line when the day's refusals are three or more and one was let in since: "30 were turned away today and are not here. Look for them in Google Ads." It need not be a No |
| D | Medium | `connections.ts:534` (`computer_answers`) | Changes to come, with no record received for days, is Working. Tried by a sign and rows; I did not make a real computer do it | With changes to come and no record for 24 hours: not known |
| E | Medium | `connections.ts:240`; `webhooks/refusals.ts` | **An alarm over something fine.** Three posts by a stranger with no signature at all, to a public address, turn the answer to No and tell the developer that the secrets differ. For Google's forms it would stand until the next lead, up to 30 days. Tried on WhatsApp | Keep the times of wrong signatures only; one without a signature is counted, not alarmed |
| F | Medium | `packages/domain/src/queries/agents/settings.ts:155` | After the limit is raised, the last run is still `cap_reached`, so both pages go on saying it is off until tomorrow, beside "A higher limit lets it go on today". It goes right with its next run. Tried | Count the refusal only when it is newer than the setting's last change |
| G | Medium | `settings.ts:148` (`everywhere`) | The group's limit is summed over the companies viewed. With ₹0.54 spent of ₹0.50, All companies says "Off for today, limit spent" and the same assistant opened for Agro Solar Hub says "Asks first", for its own Executive too. Tried | Ask the database whether the group's limit is spent, yes or no, with no other company's amount |
| H | Medium | 0478, `ingest_source_release` (line 208); `systems.connections.detail.form_not_matched` | Two leads came while a form was connected to Shakti Supreme with nothing matched; it was disconnected and connected, matched, to RCREF. The two stay behind, "Match the questions ... as soon as the form is saved" stays, and saving again does nothing. Only Process again in the details brings them in, to RCREF. Tried. Not taking another company's messages is right in itself | When a form is disconnected, its waiting messages go back to "nobody connected", filed under no company |
| I | Medium | the merge | `main` has 0477 and 0478 of its own now, and `git merge-tree` names conflicts in `en.json`, the privacy pages, `tally.spec.ts`, `incidents.md` and the journal. `main`'s two touch none of this slice's functions | Move both behind `main`'s last with later times, as the report says; build the data documents again |
| J | Low | `screens/tally-standing.ts`; `systems.connections.reason.tally_closed` | With 12 records set aside the Tally page has "Working" and "Up to date" in green, where the first page's button leads. With one of two companies closed, "Tally is closed on it", though the other comes in | No green with records set aside; name the company that is closed |
| K | Low | `connections.ts:565`; `reason.no_computer`; `settings.ts` | One update two hours old and 25 made this minute, of one kind: "33 updates have waited over an hour" (every waiting one of that kind is counted). An Executive of one company reads "No office computer is added yet" with one on the Tally page. An AI service that fails four times in five is "Works" | Leave the number out, or count the late ones; "No office computer reads this company yet"; say the share of failures |

**What the fixes brought, found sound**
- **The new functions.** The two for lead forms run with their owner's rights, both and the changed health function with an empty `search_path`; each checks its permission itself. Called by hand as the app's own database user: refused without the permission, with a narrower one, and as nobody; from another company what came in counts as nought. With four messages laid down for one form (filed under nobody, under its own company, under another company, and failed for another cause) its own company takes back the first two and no more, and another company takes none. No right for `public` or the reporter; the one that writes is closed to the reader.
- **Who stopped it, and when.** The app's user may not change `stopped_at`, `stopped_by` or `unreachable_since`; the trigger writes them. It does hold the right to insert the first two, against the migration's own note; the trigger overwrites what is given: a stop inserted with a time of 2020 came back with the moment it was made.
- **The sentences.** All 104 new or changed ones read: plain, no codes or inner names. Not true in every case: `turned_away` (E), `form_not_matched` (H), `limitSpentDetail` (F), `no_settings` (A), `no_computer` (K).
- **Form.** axe clean on 14 pages in six settings (1280, 400 and 320 px, light and dark); no sideways scroll, 200 % zoom included. By keyboard six pages were walked: the order follows the page and every stop has its ring. With no signal three acts keep the page and say why.

**Scores, by the ten points**
| Screen | Last time | Now | What keeps it from 10 |
|---|---|---|---|
| Is everything working? | 4 | 7 | A to E; without A and B, 9 |
| Connections in detail | 7 | 8 | long; does not name the messages to an unknown number |
| Tally | 6 | 8 | D, J |
| Set up a computer | 9 | 9 | leaving does not say the key is lost |
| Versions | 9 | 9 | the form stands over the list |
| Assistants | 5 | 8 | F, G |
| One assistant | 7 | 8 | F, G |
| Its record; what it did; one run | 9 | 9 | equal failures fill the page |
| Privacy cases and incidents | 9 | 9 | two rows of tabs |
| Activity log | 8 | 9 | filters take four lines on a phone |

The ten points: 1 to 4 and 6 to 9 met (7 and 8 by the report; I did not measure weight or compare pictures); **5, words and states, not met** (A, B); **10, every screen at 9, not met.**

**Not checked**
- Not run: the security suites, lint, typecheck and every journey. Run: the build, the seed, the sign-in set-up (20 passed) and the unit tests of the verdict, the webhooks, the assistants and Tally (248 passed (248)).
- Facebook's leads read from a real Page; a list of Facebook's with forms of two companies in one message; more than 1,000 waiting leads; leads not read within the 8 seconds.
- A failed or paused scheduled task, a number rated Low and the day's WhatsApp limit: only their rules were read.
- The branch joined with today's `main`; two servers at once; a real phone or screen reader.

### Last look (seat 16, lane 1129)

**Verdict: not yet, for one thing.** A to H are mended, and J and K, each tried again the way it was found. WhatsApp messages can no longer be lost under a Yes on the day they are lost. **Customers' calls still can (L):** nine calls to a number no company has here were dropped, the page said "Calls: Working. The last message went through." and "Yes. All 6 connections that are set up work.", and the details do not name them either. It is B once more, on Calls. M and N are smaller and belong in the same commit if it is open.

Judged: `e8e7e7786`, 25-12-2026, a production build on a fresh seeded database. `origin/join/two` was in it up to `29be460d4`; `main` whole. While I looked, `join/two` took this branch in (`73d882774`), so the mends go there as a commit of their own.

**Not checked:** the security suites, lint, typecheck, unit tests, every journey, pictures compared, `js-budget`; `join/two` after `29be460d4`; a real Facebook, Google, WhatsApp, calling service or Tally; two people pressing at once, but for the lead form. States that no act makes at a desk (a time long ago, an old update, a run of an assistant) were written as rows.

| | What I did | What the page says now | True? |
|---|---|---|---|
| A | Started the server without the settings of all five message systems, then without WhatsApp's alone, then without that of calls received alone; each had been heard | No. Each by name: "one of its settings is missing", with when the last came in. Calls too, though calls made still report | Yes, mended |
| B | 12 signed messages to a WhatsApp number no company has, another company's going through | No. "12 WhatsApp messages came to a number no company has here"; the details list them | Yes, mended for the day; then see M |
| C | Two of three refused with the last let in; and 30 leads refused, then one let in | The connection works, "Yes ... Some messages were turned away in the last 24 hours. See What to do.", with how many and where to fetch them | Yes, mended for the day; then see M |
| D | 90,000 changes to come: no record ever, the last 30 hours ago, the last 2 hours ago | Not known, "no record came in for a day", on both pages; with 2 hours, Working | Yes, mended |
| E | Five posts with nothing on them at each of four addresses; then three wrong secrets under 60 such posts; then the two mixed | The answer stays Yes and they are counted; the real fault stays a No behind the 60, and when mixed | Yes, mended. Three posts with a made-up signature still make it No, as ruled |
| F | ₹105.72 of ₹100 spent, the limit raised to ₹500 | "Off for today, limit spent" before, "Works in 1 company" at once after | Yes, mended |
| G | ₹0.63 spent of the group's ₹0.50, seen from All companies, from Agro Solar Hub, and by its own Executive | "Off for today, group limit spent" in all three, no other company's amount, and who can raise it | Yes, mended |
| H | Two leads at a form of Shakti Supreme with nothing matched; disconnected; connected, matched, to RCREF. And two people connecting one form for two companies at once | "2 leads wait for a form nobody connected", then "2 leads that waited for Right company form came in.", both in RCREF. The second person is told it is connected already; three leads, once each | Yes, mended |
| I | The two migrations are 0511 and 0512, last and with later times; 513 applied to an empty database; `db:generate` finds nothing. The three functions they write anew were last written in 0161 and 0442, older than the join. Every sentence `join/two` added, changed or took out is so here. The settled conflicts read one by one, but for the data documents, the inbox journeys and the page that is gone | In `join/two` now they are 0512 and 0513, behind the leads' 0511, byte for byte the same | Nothing lost |
| J | 12 records set aside; one of two companies closed | "Records set aside", no green; "Tally is closed there for RCREF" | Yes, mended |
| K | One update two hours old and 25 new; an Executive of a company no computer reads; four of five runs without the service | "Updates have waited over an hour", no number; "No office computer reads this company yet."; "did not answer 4 of its last 5 pieces of work" | Yes, mended |
| **State 1** | Nine customers call a number no company has here (a new line not set up, or one switched off). Each is noted `call_number_unknown` and dropped: no call in the list, no lead, no callback | "Calls: Working. The last message went through." and **Yes**, also when no other call ever came in. The details: "Incoming calls", all handled, "Nothing waits" | **No (L).** Nobody does anything |
| **State 2** | The fault was on Saturday, and the office opens on Monday: 12 messages to an unknown number, and refusals at Google, WhatsApp and Calls, all 40 hours old; all well since | **Yes. All 6 connections that are set up work.** Nothing under What to do. The details still list the 12; the refused leads stand nowhere any more | **No (M).** Nobody fetches Saturday's leads |
| **State 3** | WhatsApp hears but cannot send: its sending key is missing. I answered a customer in a chat | The chat: "Waiting to send". The page: Yes for the first hour; then No, but for "Updates between screens", with WhatsApp "Working"; after five hours "1 update was held back". The details under WhatsApp: "Every message was sent." | **Half (N).** The developer is called, but not told that customers get no answers |

**New findings**
| | Severity | Where | Smallest mend |
|---|---|---|---|
| L | High | `app.webhook_health` (0512), `lastProcessedAt` and `failures`; `workers/webhooks/exotel-incoming.ts:90-101`; `PROOFS.calls` | As for B: `call_number_unknown`, `call_number_shared` and `call_unreadable` show nothing as handled, and are a cause of the last day at `exotel_incoming`, with their line ("9 calls came to a number no company has here") and their list in the details |
| M | Medium | `v_since` of the unknown numbers in 0512; `KEEP_SECONDS` and `refusedLastDay` in `webhooks/refusals.ts` | What was lost stays on the first page for three days instead of one, the hourly counts kept as long, and the sentence says so |
| N | Medium | `PROOFS.whatsapp`; `noneHeld` in `en.json` | An update of the kind `messaging.message.requested` that waits an hour or is held back is WhatsApp's own line: "Answers to customers are not being sent"; "Every message was sent." only when none waits |
| O | Low | the Assistants page, the notes "may now do this on its own" | Two companies' notes have one name for a screen reader (axe `landmark-unique`, at every width): put the company in the name |

axe and the width, five pages at 1280 and 320 light and 400 dark: clean but for O, and nothing moves sideways.
