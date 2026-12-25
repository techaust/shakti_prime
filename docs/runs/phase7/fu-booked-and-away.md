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

## Review
