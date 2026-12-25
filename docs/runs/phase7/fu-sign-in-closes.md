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

## Review
