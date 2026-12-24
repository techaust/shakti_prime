# What runs by itself: connections, Tally, the assistants, privacy, the activity log (vs-settings-systems)

| | |
|---|---|
| Branch | `feat/vs-settings-systems` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A (confirmed, mark 1): it adds a write, `agents.settings.save`, and four reads. Two reviews |
| Usage | the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted on seat 13 (lane 548), Opus 5.6 at high, 23-12-2026; brought up to date on seat 2 (lane 687), Opus 5.6 at high, 23-12-2026; cut on seat 12 (lane 694), Opus 5.6 at high, 23-12-2026; the early check, the screens and the journeys built on seat 18, Opus 5.6 at high, 24-12-2026 |
| State | done, 24-12-2026: the screens, the journeys in the three projects and the last checks; `feat/vs-shell` is in as of `c89dabd27`. The full `test:security` after that merge is GitHub's run |
| Next step | the two reviews; at the pull request the owner's `checks-ok` for `js-budget.json`; the baselines at integration |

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

**Plans at volume** (`packages/domain/tests/spike/assistants-explain.ts`, `EXPLAIN (ANALYZE, BUFFERS)` of the statements as sent, under the policies; 400,000 runs in four companies over a year, 100,000 of them company 2's with a trace, 3,000 leads, and in 92 days 9,000 practised proposals of Lead sorting, 9,000 of Call notes and 9,000 decisions)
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

## Review

### 24-12-2026, seat 16, lane 983: the first review (in progress)
Read so far, still to be tried on the running app:
1. A Tally that is closed or cannot be read on the office computer (`reachable` false, no problem named) shows "Up to date" on Tally and counts as working in "Yes. All connections are working." (`observability/connections.ts`, `components/tally/tally-overview.tsx` `Reading`).
2. Updates that wait and are never sent (the sender stopped) leave "Updates between screens" at Working: only held-back updates are asked (`tasksOf()`).
3. Records a computer set aside (`heldRows`), for which the owner has an alert, are not in the verdict.
4. A connection whose every message is turned away, or that has no key, reads Quiet and counts as working.

Tried live by 21:15 IST (states made on the test database, signed calls from a made-up office computer); to be ranked in the final review:
- "Yes. All connections are working." is said while: 40 updates have not been sent for 3 days; every WhatsApp, Facebook and Google message is turned away at its check; Tally is closed at the office (the computer says it cannot reach it) and the Tally page shows the company green, "Up to date"; 12 Tally records are set aside; the office computer is late.
- "Facebook turned the page key down" is told as "A lead form is not connected yet"; three failures 20 days old are told as "in the last 24 hours"; with 50 newer failures an older unconnected form vanishes and its row says "Working".
- The office computer's key: in one answer only (the act's own, not stored by the browser), never in a later page, a reload or the log; a replaced or retired key is refused at once on the same server.
- A lead form connected as "Connect it" asks: the leads that waited do not come in, the line and "Needs a person" stay for good, and a newer lead from the same form does come in. Tried with three made-up Google leads.
- Assistants, All companies: with Shakti Supreme stopped, WhatsApp replies still reads "Works in 1 company" in green (the only company with a limit is the stopped one). A day's limit used up, and an AI service failing 40 times, change nothing on either page.
- Server started with no key for WhatsApp, calls, lead forms or voice: each reads "Quiet" and is counted as working.
- Access: 13 acts replayed as five other roles and signed out, and 14 pages as 19 roles: all refused as they should be, nothing changed.
