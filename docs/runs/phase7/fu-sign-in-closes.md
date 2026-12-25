# fu-sign-in-closes: the sign-in of a person who left closes by itself

**Branch:** `fix/fu-sign-in-closes`, from `join/two`. **Tier A, small** (who may sign in): one review by another seat, then the lead. **Model:** Opus 5.6 at high.

## Why
The owner decided on 25-12-2026: a leaver's sign-in closes by itself the day after the last day, an Executive's is closed by another Executive. It is built and tested ([fu-person-leaves](fu-person-leaves.md), point 1), and `WORKSHOP_DEFAULTS.hr.signInAfterLeaving` stands at `tell`.

## What to do
1. The setting is `close`. The comment above it says whose decision it is.
2. Every test, journey, seed and picture that stood on `tell` as the setting now sets `tell` for itself where that is what it tests, and none is taken out: `leaving.test.ts`, `workshop-defaults.test.ts`, `person-leaves.test.ts` (at least the cases at 891 and 1124), `left-sign-ins.test.ts`, the notices, Home, People and the person's page.
3. The words where a last day is set, in People, in the notice and in the help say what now happens; an Executive who leaves still asks for another Executive, and that notice still goes.
4. `docs/03-roadmap-appendix/phase5.md` §6.4, SECURITY's row of `hr.signins.close`, `docs/state-machines/` (generated) and [fu-person-leaves](fu-person-leaves.md) say `close`.

## Done when
- Somebody whose last day was yesterday is out of the web, the field app and every open session after the night's run; somebody whose last day is today is not; somebody on two companies' staff only once the last of them is over; an Executive never; one put back can be let in again.
- The suites of `hr`, `admin` and the workers on real Postgres, the journeys of People and staff. No page limit is raised.

## Report

### 25-12-2026, 16:20, the lead: to seat 9, with four small points of the settings' join

Seat 4 is silent, so seat 9 builds this. Its own findings of the join (`docs/runs/phase7/vs-settings.md`, lane 1155) belong here, since the setting makes the first one matter:

5. **J1:** whom the night closed is answered with whether the reader may change their access, and where they work in a company that is not viewed, "Choose All companies" stands in place of *Reactivate*, on Home and in People.
6. **J2:** an Executive who left has no *Suspend* on their own line: "Ask another Executive".
7. **J3, J4:** the page's *Suspend* sends what it showed, and the page reads what still stands in the name: a test each, seen red once.

### 25-12-2026, seat 9 (lane 1170), the build

**Usage:** built with Opus 5.6 at high, seat 9 (lane 1170), 25-12-2026. Everything the brief asks is built. No skill was loaded: no command, table or component library changed. No migration, package or limit changed.

**Red on this branch, with the cause of each.** The suites ran on a new database, and the same cases are red there as on the used one, so none of it is a row left behind or the hour of the day. None is of this branch: it is `join/two` as it stood when it was taken in (`cc3ed5d6d`). `join/two` has a commit since for each, read there and, but for one, not run here; this branch did not take it in again, and mended none.

| Red | Cause | Came with | Mended on `join/two` by |
|---|---|---|---|
| `packages/db` attendance-expenses, *answers a person's open check-in to them alone*; `packages/domain` attendance-expenses, *is never another person's, nor one with no check-in* | The tests take somebody off the job with a last day in 2031. Since a last day still to come leaves a person at work (`app.on_staff()`, fu-person-leaves), they are at work until then | the meeting of the visits' tests (`a284caed2`) with fu-person-leaves | `187def5d7` |
| handover, two (*when anybody who may gives the lead*, *when the platform hands the lead over later*); teams, one (*a lead given to them at the same moment*); teams-work, two (*when a lead is given to somebody of another team*, *seed 704660*) | **A fault of the product:** giving away a lead that was handed to somebody in the inbox is refused, "inbox_item.assign needs its permission": `closeRoutedWork()` fires the event and does not say what its command asked of the caller | `89a6e8ebb` (`feat/vs-assistants`) | `2e172a897`; handover's trail `15a9376e4` |
| inbox-reads, *says how far the lead has come* | **A fault of the product:** a lead that was called reads as not called, since the inner question compares a call with itself | `89a6e8ebb` | `2e172a897` |
| playbook, three (*is not approved in words nobody read*, *is not worded back by a form opened before*, *is not retired as a draft*); playbook-check, one (*sees an approval that commits*) | What a rule's page showed is asked in another form, and the tests send the old one | `89a6e8ebb` | `2e172a897` |
| knowledge-audio, two (*replaces the transcript*, *keeps the colleague's words*) | The same of a transcript | `89a6e8ebb` | `15a9376e4` |
| agent-refusals, 19 (the two that find the commands, each agent's two, the platform's four and the voice session's) | One cause: the list of valid inputs holds the old form of `knowledge.playbook.edit` | `89a6e8ebb` | `2e172a897` |
| shared-writes, *stand in the list, each once* | `agents.inbox.complete` asks `assertDecidable()`, through which the scan finds a record of several companies, and stands on no list | `89a6e8ebb` | `ff269ee87`; the file is green here with that commit's two sources put in for one run |
| `receive-screen.test.tsx`, seven of its 14, red when run alone too | The test's browser cannot scroll, and the notice of what changed scrolls to its first line since `f9f85f2e1`. With that one line out, 14 of 14 | `3c44be92c`, the merge of `fix/fu-field-server` | `187def5d7` |

One more was red once: reports-margins-export, *writes no event and no notification*, which counts every event written on the database since the file began. It was green in the whole run of the morning and twice alone on the same database afterwards; the event it counted is gone, so its cause is **not known**. No command that this branch changed runs in it.

**Checks, on the final code**
- `pnpm test:security` on 54334, new and empty: `packages/db` 4,059 passed, 1 red (above). That stopped the rest, so the other two ran after it on the same database: `packages/domain` 4,866 passed, 34 red (above); `web` 1,105 passed, 3 skipped, none red. The first minutes of a run of `web` were stopped, so that `domain` came first.
- Journeys on 54331, seeded once, retries off, pictures not compared, a project at a time: person-leaves, settings-people, hr, home, admin, roles, notifications, help, sign-ins, who-sees-pay. 79 passed on desktop light and on desktop dark with 4 skipped each, 75 on the phone with 8 skipped, none red. The 28 sign-in steps are in each count; every skip is a test of another project.
- Unit: contracts 403, db 259, domain 4,863, ui 308, tokens 218, copy-lint 20, voice 51, voice-agent 72, tally-connector 151 (1 skipped), web 4,956 (1 skipped) and the seven red above.
- Typecheck, the whole lint, `format:check`, copy-lint, `db:generate`, `db:docs`, `machines:docs` and the build passed and left nothing to commit. Page weights: 199 pages within their limits, none raised; `/home` 183.2 of 185, `/admin/teams` 208.6 of 210. After them only the journey's own file and this one changed; the journeys' lint and the web typecheck ran again.

**Pictures.** The lead draws `person-leaves.spec.ts/mark-as-left.png` again in the three projects: its words are new. `home-left-sign-in.png` is to be compared in the Linux image: on this machine it differs by 303 pixels where 300 pass, in the edges of the same letters. This machine wrote no picture.

**For the lead at the join.** `join/two` as it stands now (`d883ece27`) meets this branch in one conflict, in `en.json`, of places alone: no key was changed on both sides.

**The merge.** `origin/join/two` (`cc3ed5d6d`) was taken in once, at the start (`eb09d0195`), without a conflict; `feat/vs-settings` was in it already.

**Built, by point**
1. `WORKSHOP_DEFAULTS.hr.signInAfterLeaving` is `close`, with the owner's decision of 25-12-2026 in the comment, and which words change with it.
2. The tests: see *What the setting alone turned red*.
3. The words: HR's question at *Mark as left* (it closes by itself in the night after the last day, or tonight if that day is over; it stays open while another company has them; for an Executive, another Executive closes it), its line where nobody else is an Executive and where the sign-in could not be read; *Reactivate* of somebody who left (it closes again each night until HR has them back); the row of whom the night closed and somebody opened again; the notice and its push; the help of People and of Staff; INCIDENTS §41.
4. phase5 §6.4, SECURITY (the rule and the row of `hr.signins.close`), API's row of the night's run, `docs/state-machines/readme.md` (generated) and fu-person-leaves say `close`.
5. **J1:** `NightClosedDto.canChangeAccess`, from `app.user_roles_outside_request()`, which the command and the person's page ask too, and asked only for whoever holds `admin.users.write:all`; HR reads false and learns of no other company. Without it the line says to choose All companies and has no *Reactivate*, on Home and in People, which draw the same part.
6. **J2:** `leftStep()` answers `another_executive` on the reader's own line, on Home, in People and on their own page: no button, "You can't change your own access. Ask another Executive."
7. **J3, J4:** a test each (below).

The reads of who left and whom the night closed (`listLeftSignIns`, `listNightClosed`, `countUsers`, `readUser`, `listUsers`) take the journeys' moved clock, as the calling screens do, so a journey can stand on the day after. It is honoured only by a local run.

**What the setting alone turned red** (everything run once with nothing but the word changed)
- Unit, `packages/domain`: three. `workshop-defaults.test.ts` and `leaving.test.ts` now hold `close`, the second with both sides of midnight in India; the generated page was made again.
- `person-leaves.test.ts`: 27. *Set `tell` for themselves:* named from the last day on; every Executive told at once; a last day still to come told that morning; nothing closed where the Executives are only told; somebody suspended first reads Left (both settings, a case each). *Follow `close`:* the other 22, which now stand on the morning after the night had its turn. For the first three, two new tests say the same at `close`: named from the day after, and the other Executives asked that morning, once, never the person.
- `left-sign-ins.test.ts`: two, both of `tell`, which they set themselves. The three that set `close` for themselves no longer do: they prove what stands.
- The other 33 of `packages/domain` and seven of `web` were red with either setting: the table above.
- No test was taken out. Only the tests named here as of `tell` set the setting.

**Done when, and how it is proved, on real Postgres with the setting as it stands**
- *Yesterday out, today not, two companies, an Executive, put back:* `mobile-auth.test.ts`, "in the night after their last day and not before, until they are put back and let in": real sign-ins on the web and the field app, the night's own run, then the open browser, the phone's next call, its renewal, and new sign-ins on both. The person of two companies stays in until the last day of the second is over. The Executive keeps their sign-in and sessions. Put back by HR they still wait; opened by an Executive they sign in on both, and the next night leaves them, while the old browser stays out.
- *The edge of the day:* `person-leaves.test.ts`, "closes on the first moment of the day after in India and not on the last of the day itself": the closing function as it stands but for its clock, at 23:59:59.999 and at 00:00:00, with one of one company, one of two, one whose second last day is a day later, and an Executive.
- *Rights:* an Executive of one company, of all with one chosen and of all, HR, a General Manager and the platform's principal on the night's list; every person and agent refused the night's command; the Executives' own command refused to the platform's principal.

**Each guard taken out once, and what turned red:** what the page's *Suspend* sends (J3: one, `roles-form.test.tsx`); the read of what stands in the name (J4: one, `admin/users/[id]/page.test.tsx`), and that read asked of somebody at work (one); J1's button and its words (one each), its query (one) and its answer to HR (two); J2 (three); the setting at `tell` (four).

**Plan** of the night's list with the new answer, as `app_reader` over the four companies, 94 rows of the week: 29.7 ms, against 10.4 ms without it; the list holds one week alone.

## Review
