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

**Usage:** built with Opus 5.6 at high, seat 9 (lane 1170), 25-12-2026. No skill was loaded: no command, table or component library changed. No migration, package or limit changed.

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
- Red with either setting, so not of this change: 33 cases in ten files of `packages/domain` (attendance-expenses, handover, knowledge-audio, playbook, playbook-check, teams, teams-work, inbox-reads, agent-refusals, shared-writes) and seven of `receive-screen.test.tsx`. They came with `join/two`; this branch touches none of what they read.
- No test was taken out. Only the tests named here as of `tell` set the setting.

**Done when, and how it is proved, on real Postgres with the setting as it stands**
- *Yesterday out, today not, two companies, an Executive, put back:* `mobile-auth.test.ts`, "in the night after their last day and not before, until they are put back and let in": real sign-ins on the web and the field app, the night's own run, then the open browser, the phone's next call, its renewal, and new sign-ins on both. The person of two companies stays in until the last day of the second is over. The Executive keeps their sign-in and sessions. Put back by HR they still wait; opened by an Executive they sign in on both, and the next night leaves them, while the old browser stays out.
- *The edge of the day:* `person-leaves.test.ts`, "closes on the first moment of the day after in India and not on the last of the day itself": the closing function as it stands but for its clock, at 23:59:59.999 and at 00:00:00, with one of one company, one of two, one whose second last day is a day later, and an Executive.
- *Rights:* an Executive of one company, of all with one chosen and of all, HR, a General Manager and the platform's principal on the night's list; every person and agent refused the night's command; the Executives' own command refused to the platform's principal.

**Each guard taken out once, and what turned red:** what the page's *Suspend* sends (J3: one, `roles-form.test.tsx`); the read of what stands in the name (J4: one, `admin/users/[id]/page.test.tsx`), and that read asked of somebody at work (one); J1's button and its words (one each), its query (one) and its answer to HR (two); J2 (three); the setting at `tell` (four).

**Plan** of the night's list with the new answer, as `app_reader` over the four companies, 94 rows of the week: 29.7 ms, against 10.4 ms without it; the list holds one week alone.

## Review
