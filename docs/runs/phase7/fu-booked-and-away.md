# fu-booked-and-away: nobody is booked who cannot come, and nobody goes with a customer waiting

**Branch:** `fix/fu-booked-and-away`, from `join/two` (visits, HR people, a person who leaves and the settings of People stand there). **Tier A** (leave, visits, roles, and what one area may say of another's reasons), two reviews. **Model:** Opus 5.6 at high.

## Why
Seat 1 walked a person's month ([joined-walk](joined-walk.md), story 5): W36, W40, W41, with W47 beside them. An engineer asks for leave and is booked to a customer on that day, and nothing says so. The leave is approved, and "Nobody" is away. An engineer becomes a Store Manager, or leaves, and the visit of the 28th stays "Booked" in his name while he can open it no more. Each area is right by itself.

## What to do
1. **Asked-for leave is seen by whoever books:** in *Who goes*, on the board and in the clash check, "asked to be away, not decided yet", with no kind of leave and no reason; it warns and does not refuse. Approved leave refuses as today.
2. **Whoever decides leave sees what stands in those days:** the visits booked and offered for the person, each with its customer's village and hour as far as that person may read them ("2 visits are booked on these days"), and the way to give them to somebody else. An approval with visits in it asks once, naming them; it never moves one by itself.
3. **A role changed, a person taken off a project's work, a last day set:** the question before it names what stands in their name after that day (projects, visits, leads, chats, claims to decide: `readPersonStanding()` has most of it), and afterwards the visits stand under *Somebody else has to go* on the schedule until they are given to somebody, with the reason kept to "The person on this visit cannot come". What a person may no longer open is not told to them as theirs.
4. **One read answers "can this person come at this hour"** for the booking, the board, the crew, the question before leave and the question before a role: away, asked to be away, no role here, not signed in yet, left, elsewhere at that time. `app.people_not_going()` and the clash check are where it begins; nothing is worked out twice.
5. **W47:** people with not one check-in in a whole month are named under *To look at first* before the salary sheet is made.
6. W38, who decides leave when the named manager may not, waits for the owner's answer: leave the rights as they are.

Who is *told* (the bell, Home) is `fix/fu-next-person`'s, which stands on your one read: agree the name and the shape in the early check.

## Done when
- `report: fu-booked-and-away early check` with the table of every state of a person against every place that asks, before the build; go on without waiting.
- Two at once, both orders, for: booking and asking for leave, booking and approving it, booking and changing the role, booking and the last day. Nobody ends booked who cannot come without somebody having been told in the question.
- Story 5 walked again; no reason of an absence reaches anybody who may not have it (the whole answer searched).
- No page limit is raised.

## Report

### 25-12-2026, seat 6 (lane 1157): early check, every state of a person against every place that asks

Written from the code on `76fa109ad`, before anything was built. "Today" is what stands there now; the rest is what this slice builds.

#### 1. The states
The states are of one person, one company and one stretch of time. What "today" says nothing of is marked **(new)**.

| State | When it is so | Warns or refuses |
|---|---|---|
| **Free** | none of the others | books |
| **No role here** | no role in the company, or **(new)** one whose role opens no project there (no `projects.read` of any reach, as a Store Manager) | refuses |
| **Left** | closed as left; **(new)** or the last day is over at that hour, by the staff lists: that company's own record, or, where it keeps none, every record they have | refuses |
| **Cannot sign in yet** | invited and not in yet, or suspended | refuses |
| **Away** | approved leave, or training and other time away that was recorded | a clash: saved only with a reason, as today |
| **Asked to be away (new)** | leave asked for and not answered, touching that time | warns: named before the save, no reason asked |
| **Elsewhere** | another visit then, or too little time on the road | a clash, as today |
| **Off the project (new)** | a booked visit of somebody who opens only their own projects and is no longer on this one | of the visit, not of the hour: it needs somebody else |

**Two companies.** Leave of one company keeps the person from a visit of the other: it is said without its kind, as today, and leave asked for likewise. A role and a last day count for the company they are of: whoever left the first and still works in the second goes on the second's visits only. Whoever is on one staff list and has a role in four companies leaves all four with that one last day.

#### 2. The places
| Place | Who reads it | No role, left, not signed in | Away | Asked to be away | Elsewhere |
|---|---|---|---|---|---|
| **Who goes** (book, move, crew) | `projects.schedule.write` of the company | not offered; one who has the visit is marked "cannot go on visits here"; a last day still to come: refused for a day after it, and that day is not among the free times | not among the free times; beside the form "On leave" | not among the free times; beside the form **"Asked to be away, not decided yet"** | as today |
| **Clash check** before a save | the same | refused with "Choose somebody else" | named, a reason asked | **named, "asked to be away on this day, not decided yet"; a second press saves** | named, a reason asked |
| **The save itself** (propose, confirm, move, book) | the same | refused | a clash not shown before is named and refused once, as today | **one not shown before is named and refused once** | as today |
| **The assistants** | none reads why | never offered | never offered | **never offered; a customer's pick of it is answered with new times** | as today |
| **The board and one visit** | the same | **"… cannot go on this visit"**, and *Somebody else has to go* | "Clash: away then" | **shaded lighter with its words; the visit is not called a clash** | as today |
| **Crew**, joining | the same | refused | a clash with each visit | **named, no reason asked** | as today |
| **Leave to decide**: the request's page, and the question before *Approve* | whoever decides it (HR, the Executive, the General Manager, their manager) | – | **"2 visits are booked on these days"**: each with its customer's village and hour where the decider reads that visit, else the count | – | – |
| **Change roles** | `admin.users.write` | **a question names what the new role cannot open: projects, visits, leads, chats, what waits for their decision** | – | – | – |
| **Off a project** | `projects.write` of the company | **a question names their visits to come on it** | – | – | – |
| **Last day set or changed** | `hr.employee.write` | **the question counts the visits after that day, and names those the reader may read; projects and chats join what it names today** | – | – | – |
| **Put back, last day taken back** | the same | the visits still in their name leave *Somebody else has to go* by themselves; one given to somebody else stays there | – | – | – |
| ***Somebody else has to go*** (new, on the schedule) | `projects.schedule.write` | every visit to come, kept or booked, whose person cannot come at its hour, each with "The person on this visit cannot come" and the way to give it on | the same words | not there | not there |
| **A project's visits** | whoever reads the project's company | the same words in place of the name | the same words | – | – |
| **Whose visit it was** | themselves | nothing tells them it is theirs: no notice of a visit goes to who can no longer open it | – | – | – |

**What is never said:** the kind of leave, its reason and its days, to anybody but who reads the leave itself; and why a person cannot come, in *Somebody else has to go* and on the project. A last day still to come is told to nobody on the schedule: only that the person cannot go on that day.

**Offered** in the brief is read as *kept*: a time booked by nobody yet (`proposed`). A time an assistant has only offered in a chat holds nobody; it lapses at the customer's pick, and leave asked for now makes it lapse too.

#### 3. The one read
**In the database** (both held by the owner and granted to nobody; a definer with its own caller check stands before each):

```sql
app.who_cannot_come(p_entity smallint, p_people uuid[], p_from timestamptz, p_to timestamptz)
  returns table (person_id uuid, why text, starts_at timestamptz, ends_at timestamptz)
-- why: 'no_role' | 'left' | 'no_sign_in' | 'away' | 'asked'
-- One row for each stretch in the way between the two times, cut to them. No row: they can come.

app.visits_without_their_person(p_entity smallint, p_person uuid)
  returns table (slot_id uuid, project_id uuid, person_id uuid, starts_at timestamptz,
                 ends_at timestamptz, state text)
-- The visits to come, kept or booked, whose person cannot come at their hour (any of the first four,
-- or off the project). Of one person, or of everybody where p_person is null.
```

**In TypeScript:** `packages/domain/src/projects/can-come.ts` puts it beside the other visits (`app.schedule_busy()`), and `findScheduleConflicts()` alone still names what stands in a visit's way. The board, the clash check, the booking and the crew ask through it. `app.people_not_going()` and `app.leave_meeting_visit()` answer from it, so the rule stands once.

**For `fu-next-person`:**
- Both functions stay as they are written here. Your own definer (behind `app.require_notice_sender()`) calls them: they need no permission, and are granted to no login role.
- *Is this person at work now?* No row of `app.who_cannot_come(company, array[person], now(), now() + interval '1 minute')` with a `why` other than `asked`.
- *Which visits need somebody (H72, H73)?* `app.visits_without_their_person(company, person)`; the project's `owner_id` is whose turn it is. Never give `why` on.
- *When?* `projects.visit_people.changed` (`payload.personId`) in each company concerned: raised today by a changed role, and from this slice on also by a last day set, changed or taken back and by a person taken off a project, whenever visits to come stand in their name. Approved leave keeps `projects.visit.person_away`.
- *The words:* "The person on this visit cannot come."

#### 4. Two at once: one lock order
`people's access` (`admin.executives`) → `the leave request's row` → `the staff record's row` → `the project's picks` → `the project's row` → `the visit's row` → `the crew` → **`the person's schedule`** (`schedule:<person>`, several in order of id), always last.

- **Booking** (propose, confirm, move, the crew) takes the project, the visit, the crew and then each person's schedule, as today, and reads the person after it.
- **New:** asking for leave, approving it, changing a role and setting a last day take the person's schedule too, after their own rows, and read the visits after it. Whoever comes second waits, and then sees what the first left.
- Asking for leave and approving it hold the staff record first (`for key share`), because the row they write points at it and a last day locks it: without that the two could wait for each other.
- Taking somebody off a project needs nothing new: a booking holds the project's row already.

**What a question showed goes back** as `seen`: `{ visits: [{ id, startsAt }], others: n }`, the visits by name and the number of those the reader may not read. The command reads them again under the lock and refuses when they differ, with the visits as they are now, so the question names the new one before anything is saved. Not sent, it counts as "no visit was shown", so no way in passes over a visit in silence.

| Two at once | The booking is first | The other is first |
|---|---|---|
| booking, asking for leave | the request is saved; the visit stands in the question before it is approved | the booking is told once: "asked to be away" |
| booking, approving leave | the approval is refused once and names the visit | the booking is told: "on leave", and asks a reason |
| booking, changing the role | the change is refused once and names the visit | the booking is refused: choose somebody else |
| booking, the last day | the last day is refused once and names the visit | the booking is refused for a day after it |

Each has its test on two connections in both orders, for a new visit; a move has them for the approval and the last day.

#### 5. Weights
`/projects/schedule`, `/hr/people/[id]`, `/hr/leave` and `/admin/users/[id]` are measured before and after. *Somebody else has to go* is drawn on the server; the visits of a question are read when it is opened.

### 25-12-2026, 15:20, the lead: the early check is approved

The states, the places and the one read stand, and so does what is never said. "Asked to be away" warns and names itself; a second press saves: right. An answer to one thing you leave open: whoever left one company and still works in another goes on the other's visits only, as you have it.

`fix/fu-next-person` (seat 20) takes `app.who_cannot_come()` and `app.visits_without_their_person()` by these names and shapes: change them only with a word to the lead. `main` holds #496 since 15:15, and `join/two` holds `main`: take it in once more at the end.

### 25-12-2026, 15:50, the lead: the owner has answered W38 (point 6)

Leave and expense claims are decided by the person's **named manager, where their role may decide and they are at work**; otherwise by the **General Manager** of the company. HR sees all of it, and an **Executive decides HR's own**. Build it here:

1. One function answers "who decides this person's request now", from the named manager, their role, `app.on_staff()`, their own absence (your one read) and the General Manager; never the person themselves. The notice, *Leave to decide*, the right to decide and the words "Goes to …" on the asker's page all use it.
2. When HR chooses a manager whose role may not decide, the page says beside the choice who will decide then. No role gets a new right to decide.
3. Who may decide today by role alone (a General Manager, an Executive, a Team Lead for their own team) keeps it: nobody waits because a manager is away. If the manager leaves or goes away with requests waiting, those move with the answer.
4. It joins your table: manager at work, away, left, without the right, none named, the asker is the General Manager, the asker is HR, two companies.

### 25-12-2026, seat 6 (lane 1157): who decides now, the table of W38

Built after the owner's answer. The rule is `app.who_decides(company, person, manager's record, permission)` (`hr.leave.approve` or `finance.expense.approve`); it answers who, and by what: `manager`, `general_manager` or `executive`. *At work* is `app.not_at_work()`, the part of the one read that knows no projects: nobody away, left or without a sign-in.

| State | Leave goes to | A claim goes to |
|---|---|---|
| Manager at work, whose role may decide (Team Lead, General Manager, Executive) | the manager | the manager |
| Manager whose role may decide claims only (Project Manager, Accounts) | the General Manager | the manager |
| Manager whose role may decide neither (Field Engineer, Store Manager …) | the General Manager | the General Manager |
| Manager on approved leave or otherwise away now | the General Manager; the manager again once back | the same |
| Manager who only asked for leave | the manager | the manager |
| Manager who left, was stopped, or has not signed in yet | the General Manager | the same |
| No manager named | the General Manager | the same |
| No General Manager, or none at work | the Executives at work; with none at work, every Executive who has not left | the same |
| The asker is the General Manager | their own manager where one may decide, another General Manager, else the Executives; never themselves | the same |
| The asker is HR | the Executives, whoever is their manager | the same |
| Two companies | company by company: the staff record and the roles of the company asked | the same |
| Nobody at all | nobody: "Nobody can answer it yet. Ask HR." | the same |

Several General Managers or Executives are named together ("Asha or Vikram"): any one of them answers.

**Where it is said:** *Leave to decide* (what goes to the reader first, the rest with "Goes to …"), the request's page, *My leave* and the form that asks, *My claims*, one claim and the form that sends it, the claim's page in Finance, and beside "Works under" on HR's form of a person. The person who asked is told who, never why it is not their manager.

**The right to decide** stays with the role, as the answer asks: whoever the rule names always holds the right, which a test holds it to. For the notice, `fix/fu-next-person` calls `app.who_decides()` from its own definer.

### 25-12-2026, seat 6 (lane 1157): what is built

Points 1 to 6 are built on the approved table, at the tips `join/two` `d0cdab2de` (taken in twice today; the slice's one migration stands last, and redefines no function another branch's migration does).

**What a person now meets**
- **Booking** (form, crew, drop on the board, one visit): leave only asked for is named, "asked to be away on this day, not decided yet", and the next press saves with no reason asked. Approved leave, a role that opens no project, a last day gone by and no sign-in stand as the table says.
- ***Somebody else has to go*** on the schedule: every visit to come whose person cannot come, "The person on this visit cannot come", and *Choose who goes*. Three stand open and the later ones behind their number, so the board stays in sight. A project's page says it in place of the name, in *Next visit* and at its step.
- **The questions**: *Approve* (with the days on the request's page), *Mark as left* and a changed last day, *Change roles*, and people taken off a project. Each names the visits the reader may read and counts the rest. A visit booked while a question stands open is named before anything is saved. A role or a project's people are asked about only where something stands.
- **Who decides** (W38) and **not one check-in** (W47), as written above.

**Where it is**
- Database: one migration (13 functions new, 4 redefined), `packages/db/tests/security/booked-and-away.test.ts`.
- Domain: `projects/{can-come,visits-in-the-way,visit-people}.ts`, `hr/who-decides.ts`, `queries/projects/visits-in-the-way.ts`, `queries/admin/role-change.ts`, and the commands of leave, staff, roles, a project's people, visits and crews.
- Web: `components/leaving/{use-facts-asked,visits-asked}`, `components/schedule/needs-somebody.tsx`, `components/users/role-question.tsx`, `components/projects/leavers-question.tsx`, the schedule's parts, and the pages of leave, staff, roles, a project and the salary sheet.
- Documents: DATABASE §4, SECURITY, `phase4.md` §7.2, `phase5.md` §6.4 and §9.1.

**Tests added:** `commands/booked-and-away.test.ts` 19, `commands/who-decides.test.ts` 13, `security/booked-and-away.test.ts` 14, `visits-asked.test.tsx` 9, `apps/web/tests/who-reads-an-absence.test.ts` 13, and cases in the schedule's, project's, claim's and staff form's own tests. The journey `e2e/booked-and-away.spec.ts` walks story 5: asked, booked over it, approved with the visit named, given on, taken off the project, a last day, taken back, another role.

**No reason of an absence reaches anybody who may not have it.** `who-reads-an-absence.test.ts` searches every answer of the schedule and of the questions, for each of the eleven roles, in the company and outside it, for the kind of the leave and its reason; the same search finds both where leave is decided. The journey searches every page, page part and action answer the Project Manager was sent.

**Plans** (`tests/spike/schedule-explain.ts`, 32,760 visits to come of 30 engineers, 600 leave requests): `app.who_cannot_come()` for 30 people and a week 7 ms; `app.visits_without_their_person()` over every visit 108 ms (553 ms before its times away were paired by person); `app.visits_to_come_of()` 5 ms. Whole reads: *Somebody else has to go* 91 ms, the visits in a leave 6 ms, after a last day 25 ms, of a role 25 ms.

**Weights** (kB used of the limit; none raised): schedule 194.7 of 213, a new visit 205.0 of 210, a move 201.2 of 206, one visit 188.7 of 196, a crew 193.6 of 198, a person's roles 212.7 of 220, a person 187.5 of 194, leave to decide 188.2 of 193, one request 186.5 of 191, a project's people 191.1 of 196.

**For fu-next-person**
- `app.who_cannot_come()` is as the early check gives it.
- `app.visits_without_their_person()` keeps its name and shape. One thing is finer: a visit saved over the leave with a reason, after the leave stood, is its planner's own choice and is not in it.
- `app.who_decides(company, person, manager's record, permission)` answers who is to be told of a request.

**Decisions the brief did not settle**
1. A crew's visit with one member who cannot go is still saved with a reason, since the others may go; a single person who cannot go is refused.
2. `projects.project.assign` takes both `seen` (the people, from `fix/fu-seen-areas`) and `visits` (what the question named). When a colleague changed the people meanwhile, the question closes and the form says it.
3. `admin.user.role.set` sends the visits only. The roles its page showed are `fix/fu-two-tabs`'s (`rolesRead`), which will meet this input at its join.
4. A visit's link in a question opens in a new tab, so the decision is not lost.
5. *Somebody else has to go* and each question name at most 50 visits and count the rest.

**Not built, for the lead**
- The customer's reminder may still name a person who since cannot come.
- Suspending somebody, and the Executive's own way of closing a sign-in, ask nothing of the visits; the visits do then stand under *Somebody else has to go*.
- Finance's list of claims does not say "Goes to"; a claim's page does.
- HR keeps the right to approve all leave that it had, though the owner's answer says it "sees" all of it: no right was taken away either.

**Seeds and older tests changed, and why.** A seeded visit now puts its engineer on the project, as booking does, and the rooftop crews' one member is a Project Manager in place of a Store Manager, who by the new rule can go on no visit. `answersOf()` moved from the orders journey to `e2e/support/answers.ts`, for both.

**Skills loaded:** `add-command`, `vercel-react-best-practices`, `web-design-guidelines`, `writing-guidelines`. The last two fetch their rules from a site this session may not reach, so the screens and words were held to `docs/08-design-system.md` alone.

**Pictures that change, for the prep:** the schedule's day and week, the clash form and one visit; leave to decide, one request, my leave and its form; my claims, a claim, its editor and Finance's claim; the staff form, a salary sheet's month, *Change roles*, *Mark as left*, and a project with its people. The journey takes none.

**Where it stands**

*Done:* points 1 to 6 with W38 and W47, their tests, documents and seeds; everything is pushed. The slice stands on `join/two` `d0cdab2de`.

*Checks, each with the commit it ran on:*

| Check | Commit | Result |
|---|---|---|
| Unit tests of web, domain, contracts, whole | `5c61c420d` | 5264 passed and 1 skipped; 4879; 403. The folders changed since (project, schedule, copy) were run again: 151 passed |
| `test:security`, whole, on an empty database | `83b271ff6` | db 4080 passed (131 files); domain 5040 passed, 1 failed; web 1126 passed, 3 skipped, 3 failed |
| `commands/leave-withdrawal.test.ts`, the domain failure | `445fb307d` | 37 passed. The slice's: the test put a Store Manager in a crew, who by the approved table goes on no visit; it now takes a Project Manager |
| `apps/web/tests/typed-commas.test.ts`, the 3 web failures ("a price") | `83b271ff6` | Not the slice's: the tree's at `d0cdab2de`, where a price must be sent with what its page showed and this test did not. Mended on `join/two` by `bed1f27f3`; it passes here once that is taken in |
| Build, and `js-budget` | `445fb307d` | built; all 199 pages within their budget, no limit raised |
| Whole `pnpm lint` | `445fb307d` | 1 error, `commands/subsidy.test.ts`, the tree's; mended with the very lines `join/two` has at `bed1f27f3` |
| `copy-lint` | `445fb307d` | clean |
| Prettier over the slice's files | `445fb307d` | 5 files to format, since formatted |
| Journey `booked-and-away` in light, dark, phone, on a used database | before the last join of `join/two` | passed |
| Fourteen journeys in light, on a used database | `5c61c420d` | 91 passed, 4 failed: `project-visits` 2 (the seeds; passes since), `salary-sheet` 1 (put down to rows the suites leave), `schedule` 1 (its drag, under eighteen leftover visits; the list now folds after three) |
| `db:migrate`, `db:seed`, `e2e:seed` on an empty database | `c428c4cb8` | done |
| Fifteen journeys in light on that database, with the build of `445fb307d` (only formatting changed since) | `c428c4cb8` | 110 passed, 4 skipped, none failed; `schedule` with its drag and `salary-sheet` are among them |
| The same fifteen in dark, seeded again | `c428c4cb8` | 108 passed, 6 skipped, none failed |
| The same fifteen on the phone, seeded a third time | `c428c4cb8` | 111 passed, 2 skipped, 1 failed: `my-work`, a tele-caller's month at twice the text, whose page was 18 px too wide |
| That case alone, after her 36 unread notices were marked read in the local test database | `c428c4cb8` | 3 of 3 passed. The bell's two-digit count in the shell's top bar was what stood out. The notices ("possible duplicate") come from seeding one database three times: 12 at the second seeding, 24 at the third, none at the first, and CI seeds once for each project |

The skipped cases are those the specs keep for another screen.

*After the journeys, at `484abc76c`:* the whole `pnpm lint` passed; Prettier over the slice's files and `copy-lint` clean; the web folders `my-work`, `schedule` and `projects` 148 passed; `leave-withdrawal`, `subsidy`, `booked-and-away`, `who-decides` and `schedule` of the commands' suites 213 passed (5 files). Only this run file changed after it. An earlier folder lint of today ended in a crash of node for want of memory and yet said 0, so the whole lint above is the one that counts.

*Pictures:* those the journeys took on the schedule, and of leave, claims, roles, a project and the salary sheet, were looked at on the phone, and part of them in light or dark; and *Somebody else has to go* with five visits, folded and open, on the phone and in dark. For that picture an engineer was taken off his projects in the local test database, which is therefore used.

*Open:* nothing of the brief. `typed-commas.test.ts` fails on this branch until `bed1f27f3` is taken in. The security suite was not run whole again after `83b271ff6`, since only one test, formatting and the types of one test changed.

*Next step, for somebody new to the slice:* the review, on the base `join/two` `d0cdab2de`; then `join/two` is taken in as said below, and the security suite and the journeys run once on what comes out.

*For the lead, seen beside the slice and not mended here:*
- The shell's top bar is 18 px wider than a phone's screen at twice the text once the bell's count has two digits.
- `pnpm exec <tool>` from the repository's root answers 0 when the tool crashes (tried with a process that aborts). A lint of one folder run that way can look clean and be none; `pnpm lint`, the type checks, the suites and `pnpm --filter … exec` answer rightly.

*For the lead, the join to come:* `join/two` is at `bed1f27f3`, with `feat/vs-leads` in it, and is not taken in. It takes migration number 0511, so the slice's one migration moves to the next number after it. It conflicts in `en.json`, `as-read-list.test.ts`, the migrations' journal and snapshot, and the two generated documents in `docs/data`.

## Review
