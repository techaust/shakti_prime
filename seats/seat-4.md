seat: 4
max_agents: 2
updated: 23-12-2026 11:11 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 633
role: brief
branch: fix/fu-teams
run_file: docs/runs/phase7/fu-teams.md
wait_for: none
done_when: brief: fu-teams drafted
note: First in line: a gap the lead found today that production cannot open with. No screen and no command makes a team, and none puts a person in one: the forms of an invitation and of roles have no team choice (apps/web/src/screens/user-roles.ts:19), the commands take a teamId nobody sends, and teams come from the journeys' seed alone. So a Sales Team Lead in production has no team and sees only their own work, and a team's targets, queues, handover, leave and attendance scopes are empty. Prove or refuse that first, by the code and by a person invited through the screens, and list every place that reads team_id, a role at team scope or app.team_id(), with what an empty team does there. Then draft the brief, Tier A: commands to make, rename and archive a team of one company, and to put a person in a team of the company where they hold a role, by the invitation and by the roles' form; who may (fu-group-writes' rule: a team of a company in the request); what happens to a person's open leads, tasks, quotes and targets when their team changes or a team is archived (what the design says; else your advice, marked); a team lead with no team told to the Executive; the import of people if there is one; the first set-up in DEPLOY and the go-live pack (teams made before the first caller signs in); a Teams place in the settings with the parts of today, no new layout, since vs-settings redraws it: say what it must take over. Early check, tests by role and company, files owned, do not touch, review checklist; choices of your own marked (lead to confirm); the owner's apart. Change no other file.
