seat: 4
max_agents: 2
updated: 24-12-2026 16:42 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 925
role: review
branch: feat/vs-leads
run_file: docs/runs/phase7/vs-leads.md
wait_for: report: vs-leads fixes
done_when: review: vs-leads check
note: Your fourteen findings by the ways you found them, fifty calls in a row again by keyboard and by thumb, then what the fixes brought with them, and your scores. An excellent review.

lane: 959
role: fix
branch: fix/fu-joined-retention
run_file: docs/runs/phase7/fu-joined-retention.md
wait_for: none
done_when: report: fu-joined-retention fixes
note: Beside the review of Buying. R1 first: a paper that came today does not count as contact, and the clean-up now takes papers. The lead's rulings stand at the end of the report.

lane: 975
role: review
branch: feat/vs-buying
run_file: docs/runs/phase7/vs-buying.md
wait_for: report: vs-buying fixes
done_when: review: vs-buying screens check
note: Your findings by the ways you found them, then what the fixes brought with them, and your scores.

lane: 980
role: review
branch: fix/fu-lead-asker
run_file: docs/runs/phase7/fu-lead-asker.md
wait_for: none
done_when: review: fu-lead-asker people done
note: Beside the joined customers' fixes. The second review, as people: whom to ask for, on Calling, Converting, a lead's page, a visit, a message: a caller with a family of four behind one number, a farmer and his son, a dealer's staff, a person who left; is the name on the screen the one who asked, and what stands there when nobody knows; a customer who asks for their own data while a brother's lead stands beside it.

lane: 1003
role: review
branch: fix/fu-lead-asker
run_file: docs/runs/phase7/fu-lead-asker.md
wait_for: report: fu-lead-asker fixes
done_when: review: fu-lead-asker people check
note: Your own points by the ways you found them, then 'Who asked?' as a caller in the middle of a call would use it.
