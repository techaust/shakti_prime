seat: 2
max_agents: 2
updated: 25-12-2026 09:01 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1150
role: fix
branch: fix/fu-phone-keeps
run_file: docs/runs/phase7/fu-phone-keeps.md
wait_for: none
done_when: report: fu-phone-keeps ready
note: You found them with a phone's real store on your desk: now mend them, by the lead's ruling of 25-12-2026 at the end of the report. H2 first.

lane: 1136
role: review
branch: fix/fu-chat-readers
run_file: docs/runs/phase7/fu-chat-readers.md
wait_for: report: fu-chat-readers done
done_when: review: fu-chat-readers, the people
note: Tier A, the other: each person who loses a chat, on every page where they met it: is what they get in its place true, enough for their work, and does nothing of the words come through by another way (a notice, a search, a file's address, the inbox, an export, the activity log).
