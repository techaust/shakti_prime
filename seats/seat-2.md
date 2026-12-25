seat: 2
max_agents: 2
updated: 25-12-2026 07:36 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1113
role: review
branch: feat/vs-sales
run_file: docs/runs/phase7/vs-sales.md
wait_for: none
done_when: review: vs-sales data check
note: Start now: the fixes are reported (5b0880c03). Findings 2 to 7 of seat 20's look at the data, by the ways it found them, on Postgres; then what the fixes brought to the two definers and the credit figures.

lane: 953
role: review
branch: feat/vs-home-work
run_file: docs/runs/phase7/vs-home-work.md
wait_for: report: vs-home-work done
done_when: review: vs-home-work done
note: Opens when the six homes are reported done. As a Store Manager at nine in the morning, an Inventory Manager, a Project Manager, a Field Engineer on a bad line, Accounts and HR, each on a busy, a quiet and a first day, of one company and two: is the first thing on the page the first thing to do; every number against its list, by a script of your own; what each may not see. Then screen by screen beside the approved drawing and the 10/10 checklist, computer, 400 and 320 px, light and dark, twice the text, by keyboard, with no signal, with your own scores.

lane: 1014
role: review
branch: fix/fu-phone-keeps
run_file: docs/runs/phase7/fu-phone-keeps.md
wait_for: report: fu-phone-keeps done
done_when: review: fu-phone-keeps done
note: The phone's saved work, on the real app and store: put it away, kill it, take its signal, fill its storage, change the person, update the app, at each step of a check-in, a claim, a photo and a report. Is anything ever lost, doubled, sent for another person or kept longer than said?

lane: 1136
role: review
branch: fix/fu-chat-readers
run_file: docs/runs/phase7/fu-chat-readers.md
wait_for: report: fu-chat-readers done
done_when: review: fu-chat-readers, the people
note: Tier A, the other: each person who loses a chat, on every page where they met it: is what they get in its place true, enough for their work, and does nothing of the words come through by another way (a notice, a search, a file's address, the inbox, an export, the activity log).
