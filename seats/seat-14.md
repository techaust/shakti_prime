seat: 14
max_agents: 2
updated: 22-12-2026 22:50 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 495
role: prep
branch: feat/sr1-sessions-lockout
run_file: docs/runs/phase7/sr1-sessions-lockout.md
wait_for: none
done_when: report: sr1-sessions-lockout prepped
note: Runs while both reviewers check the fixes on branches of their own; if they find something, a fix lane follows on this branch after yours. main has moved: pnpm 12.10.1, documents and the audit's pictures. The migration stays 0414 unless main has one by then. Better Auth is 1.7.31 on main and was 1.7.30 here: run auth, mobile-auth and phase4-sweep first after the merge. listHubs' query is timed on a fresh database, as the run file asks. Never open the pull request.

lane: 510
role: build
branch: fix/fu-messaging-controls
run_file: docs/runs/phase7/fu-messaging-controls.md
wait_for: none
done_when: report: fu-messaging-controls done
note: continue. The early check is accepted with its assumptions. One addition to the restore's neighbour: org.channel.set also refuses a number another company has in use, with the same constraint's sentence, since the guard now knows how to look; do it only if it is the same few lines, else report it. Go on to the screens: the switch, the restore button, the caller's sentence, the hold's reason in the chat, playing a recording, the types' names, then point 4 and INCIDENTS' lines, with their journeys on a fresh seed. The visits.test.ts race is known and goes to a slice of its own: name it and go on. Your prep lane of SR1 comes first whenever both want the machine.
