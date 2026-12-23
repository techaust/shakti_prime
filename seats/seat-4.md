seat: 4
max_agents: 2
updated: 23-12-2026 16:45 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 704
role: fix
branch: fix/fu-teams
run_file: docs/runs/phase7/fu-teams.md
wait_for: none
done_when: report: fu-teams fixes
note: 22:25: seat 9's review is done on origin/review/fu-teams-2, with the lead's answers at the end of its run file: copy both in and fix them too before your report. Two Tier A reviews. Seat 20's is on origin/review/fu-teams-1: copy its Review section in word for word and fix every finding, 1 first, each with a test seen to fail. The lead's answers: 1, work about a lead goes with the lead: tasks and items on the person's leads move with them whoever holds them, and those the person holds on somebody else's lead stay with that lead's team; an item no team lead can read must not exist after any change, and a test over random changes proves it. 2, both halves. 3, archiving is refused while an open lead is on the team, with the number and what to do (Move all leads). 4 and 5, the sentence says what goes: customers, orders, tasks and chats too. 6, take the shared lock in all three, here. 7, a leader is somebody active; an invited one is marked as invited, and DEPLOY's check says so. 8, peopleOnly in both. 9, stays as it is and the help says so in one sentence; counting by the day's team is a follow-up. Seat 9's review comes on origin/review/fu-teams-2 (commit review: fu-teams done): before your report look for it, copy it in too and fix it the same way. origin/main holds the line now, migrations to 0438; 0439 and 0440 are voice's: take main in and number after 0440. fix/fu-settings-safety's guard goes on your forms once it is on main, not before. Then the whole pnpm test:security on a fresh database (the seat session makes it) and your journeys. Commit the report of your last state first.
