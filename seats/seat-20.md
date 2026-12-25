seat: 20
max_agents: 2
updated: 25-12-2026 02:24 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1099
role: build
branch: feat/vs-home-work
run_file: docs/runs/phase7/vs-home-work.md
wait_for: none
done_when: report: vs-home-work done
note: Start now. Moved here from seat 1, whose account waits for its limit; go on from what is pushed. Home is on main since 07:47: the lead's word of 25-12-2026 stands at the end of the report. The early check is approved; the screens of the six homes are open. The lead's answers stand at the end of the report.

lane: 1094
role: fix
branch: fix/fu-field-server
run_file: docs/runs/phase7/fu-field-server.md
wait_for: none
done_when: report: fu-field-server ready
note: Start now. Moved here from seat 12, whose account waits for its limit; go on from what is pushed (93b35cfd6). Your slice, its fix round: M1 to M4 and L1 to L3, then made ready for main. The review and the lead's word stand at the end of the run file.

lane: 1009
role: review
branch: fix/fu-early-press
run_file: docs/runs/phase7/fu-early-press.md
wait_for: report: fu-early-press fixes
done_when: review: fu-early-press check
note: Your findings by the ways you found them, then ten minutes of your own on a slow line with one thumb.

lane: 1015
role: review
branch: fix/fu-files-certain
run_file: docs/runs/phase7/fu-files-certain.md
wait_for: report: fu-files-certain done
done_when: review: fu-files-certain done
note: Can a paper still lie in the store with no row, or a row stand ready with no paper? Two runs beside each other in every order, a store that fails, answers late or lies, a sweep that reads half its rows. Above all: can the listing ever delete a paper somebody still needs?

lane: 1038
role: review
branch: fix/fu-told-whatsapp
run_file: docs/runs/phase7/fu-told-whatsapp.md
wait_for: report: fu-told-whatsapp fixes
done_when: review: fu-told-whatsapp check
note: The four ways of M1, M2, the notices once each, and your sixty lives again, compared first.
