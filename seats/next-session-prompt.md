# The prompts that start the next day of the push

Two texts the owner pastes. The rules of the push are in [the push plan](push-plan.md), the state in [STATUS](../../10-status.md).

## 1. The lead, on the PC, in the Claude desktop app
Before it: start Docker Desktop only if the lead asks for it, and set the model to Opus 5.6 at high.

```text
Start the day. We continue the push of 23-12-2026 the same way, until everything planned is done, without lowering the quality bar anywhere. You are the lead on this PC (Opus 5.6 at high, light commands only: 8 GB); the 20 seats are cloud sessions on my four accounts and work through the branch ops/seats.

Begin so:
1. Run: bash D:/shakti-wt/ops-seats/seats/tools/restore.sh
2. Read docs/10-status.md, then the newest entry of seats/lead-handover.md in D:/shakti-wt/ops-seats: it holds the lanes, the next free lane and the order of what you do next. The lanes themselves are in seats/next-day-lanes.json.
3. Read the last full check of join/two, mend what it shows, and hand every open lane out again to the seats that are up. Each run file ends with "Where it stands".
4. Arm the watch over the seats and keep the PC awake.

The rules stay as they are:
- Every slice is reviewed by a seat that did not build it, Tier A by two. Every finding of medium or worse is mended before it merges. No check, limit or rule is weakened to make something pass.
- Only I add checks-ok, open accounts, set secrets, make the release tag and approve a release. You open every pull request, and nobody merges by hand.
- Production comes last, one database, all testing there on made-up data, then the clean start.
- A seat that is silent for an hour counts as stopped: tell me its number and give its work to another.

Tell me in plain words, on events only: what was finished, what you need from me, and whether the dates still hold. First tell me which seats are up, and the dates as they stand now.
```

## 2. Each seat, in its cloud session
In the session it had, once its account's weekly limit is over:

```text
The next day of the push begins. Run git pull on ops/seats, read seats/readme.md and your own seat file again, and go on with the loop of wait.sh. Your last close is over: take every lane that is NEW, first the one whose worktree you still have, from "Where it stands" at the end of its run file. Never end your turn while you wait.
```

In a new session, on the branch `ops/seats`, with Opus 5.6 at high, the first line names its number:

```text
You are seat <number>. Follow seats/readme.md on the branch ops/seats from the start, with your own file seats/seat-<number>.md. Take every lane that is NEW, from "Where it stands" at the end of its run file. Never end your turn while you wait.
```

Seats 1 to 5, 6 to 10, 11 to 15 and 16 to 20 are each on one account. The lead posts the lanes first; a seat that finds none runs `wait.sh` until they are there.
