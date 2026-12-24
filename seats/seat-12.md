seat: 12
max_agents: 2
updated: 24-12-2026 14:25 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 945
role: review
branch: feat/vs-settings
run_file: docs/runs/phase7/vs-settings.md
wait_for: report: vs-settings fixes
done_when: review: vs-settings check
note: Your findings by the ways you found them, H1 through the engine on the day itself, then what the fixes brought with them, and your scores. An excellent review.

lane: 955
role: review
branch: fix/fu-early-press
run_file: docs/runs/phase7/fu-early-press.md
wait_for: report: fu-early-press done
done_when: review: fu-early-press done
note: Opens when it is reported done. One small script stands in every staff page and holds presses: can it ever send something twice, send another form's press, send after the person went away or changed their mind, or hold a button for good; what does it do with a password, a code, a file, a search, two forms on a page, a form in a dialog; the page's policy and nonce; a slow phone, no signal, scripts blocked. Then the one way to open a question, and what every address and log holds afterwards.

lane: 962
role: build
branch: feat/production-only
run_file: docs/runs/phase7/production-only.md
wait_for: none
done_when: report: production-only early check
note: The shared parts are a gift to ten areas, thank you. Now the one tool that may empty the group's database, and everything that must stop it: start with the refusals and their tests. The lead's last word stands at the end of the report section; the owner's decisions of 24-12-2026 above it.

lane: 969
role: build
branch: fix/fu-field-server
run_file: docs/runs/phase7/fu-field-server.md
wait_for: none
done_when: report: fu-field-server done
note: Beside the clean start. Four times the phone sends the truth and the office refuses it. Small, exact, tests first.
