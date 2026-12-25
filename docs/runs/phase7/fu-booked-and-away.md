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

## Review
