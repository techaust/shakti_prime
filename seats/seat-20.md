seat: 20
max_agents: 2
updated: 24-12-2026 17:00 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 949
role: review
branch: fix/fu-erase-own
run_file: docs/runs/phase7/fu-erase-own.md
wait_for: report: fu-erase-own fixes
done_when: review: fu-erase-own check
note: Your findings by the ways you found them, the whole database before and after once more, and what was written while an order was waited for. Then the words of the case and of the answer against what the database holds. A review one can build on.

lane: 982
role: review
branch: feat/vs-field-2
run_file: docs/runs/phase7/vs-field-2.md
wait_for: report: vs-field-2 last mends
done_when: review: vs-field-2 last look
note: N1, N2 and what else you listed as new, by the ways you found them, and nothing else; then it merges.

lane: 1009
role: review
branch: fix/fu-early-press
run_file: docs/runs/phase7/fu-early-press.md
wait_for: report: fu-early-press fixes
done_when: review: fu-early-press check
note: Your findings by the ways you found them, then ten minutes of your own on a slow line with one thumb.

lane: 1010
role: review
branch: fix/fu-told-whatsapp
run_file: docs/runs/phase7/fu-told-whatsapp.md
wait_for: none
done_when: review: fu-told-whatsapp done
note: Start now: all six points are built and every suite passed on GitHub; only docs/data is still being written. As the customer who gets the messages: is one ever told twice, too late, of a day they never heard of, about somebody else's visit, or not at all while the office believes they were? Then as the office: two people cancelling, a message that fails an hour later, a number changed meanwhile, WhatsApp down for a day. Findings ranked, under Review.

lane: 1015
role: review
branch: fix/fu-files-certain
run_file: docs/runs/phase7/fu-files-certain.md
wait_for: report: fu-files-certain done
done_when: review: fu-files-certain done
note: Can a paper still lie in the store with no row, or a row stand ready with no paper? Two runs beside each other in every order, a store that fails, answers late or lies, a sweep that reads half its rows. Above all: can the listing ever delete a paper somebody still needs?

lane: 1016
role: fix
branch: feat/vs-insight
run_file: docs/runs/phase7/vs-insight.md
wait_for: none
done_when: report: vs-insight fixes
note: Start now, beside your review. The figures are right to the last one; twelve points of the screens are left, F1 first. The review and the lead's word stand at the end of the run file.
