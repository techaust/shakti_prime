seat: 20
max_agents: 2
updated: 24-12-2026 16:42 UTC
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

lane: 993
role: review
branch: fix/fu-early-press
run_file: docs/runs/phase7/fu-early-press.md
wait_for: none
done_when: review: fu-early-press done
note: Moved here from seat 12: start now. One small script stands in every staff page and holds presses: can it ever send something twice, send another form's press, send after the person went away or changed their mind, or hold a button for good; what does it do with a password, a code, a file, a search, two forms on a page, a form in a dialog; the page's policy and nonce; a slow phone, no signal, scripts blocked. Then the one way to open a question, and what every address and log holds afterwards.
