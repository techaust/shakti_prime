seat: 14
max_agents: 2
updated: 23-12-2026 07:09 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 528
role: review
branch: fix/fu-hr-leave
run_file: docs/runs/phase7/fu-hr-leave.md
wait_for: none
done_when: review: fu-hr-leave done
note: Tier B, one review. Your time on: the definer and the guard from main's latest; the same leave delivered twice, late, after a change; IST days; the workers' principal holding nothing of a person's; asking for somebody with no sign-in, by role and company; the schedule's clashes.

lane: 560
role: fix
branch: fix/fu-messaging-controls
run_file: docs/runs/phase7/fu-messaging-controls.md
wait_for: none
done_when: report: fu-messaging-controls fixes
note: Fix H1, M1 to M5 and L1 to L8, each with its test, H1 first: only a rating Meta names as better than Low ends a hold; a limit lowered never does. M4: the rating belongs to the number, and goes with it when it is changed, taken out or brought back. M6 is the owner's and is being asked; until the answer, the cautious way: a customer's video is not kept, by one named setting that is off, and the chat says a video came and that staff can ask for a photo or a call; voice notes and stickers are kept as built, a voice note under the rules of a call recording. SECURITY says so. A change that would need a new table is reported, not built.

lane: 561
role: prep
branch: fix/fu-messaging-controls
run_file: docs/runs/phase7/fu-messaging-controls.md
wait_for: report: fu-messaging-controls fixes
done_when: report: fu-messaging-controls prepped
note: Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.
