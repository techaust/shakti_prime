seat: 14
max_agents: 2
updated: 25-12-2026 07:41 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1122
role: fix
branch: fix/fu-phone-empty
run_file: docs/runs/phase7/fu-phone-empty.md
wait_for: none
done_when: report: fu-phone-empty ready
note: Your own slice after seat 3's review: the lead's ruling of 25-12-2026 at the end of the report is the list, all eleven points.

lane: 1093
role: review
branch: fix/fu-two-tabs
run_file: docs/runs/phase7/fu-two-tabs.md
wait_for: report: fu-two-tabs fixes
done_when: review: fu-two-tabs check
note: Your findings by the ways you found them, and the four mends no test noticed.

lane: 1104
role: review
branch: feat/vs-settings
run_file: docs/runs/phase7/vs-settings.md
wait_for: report: vs-settings joined
done_when: review: vs-settings join
note: The join alone, against the lead's list: you know the leaving side. Every act of the old Team members on the new pages, by an Executive of one company and of all, and by HR.

lane: 1138
role: review
branch: feat/production-only
run_file: docs/runs/phase7/production-only.md
wait_for: report: production-only, the second round of mends
done_when: review: production-only, last look of seat 14
note: Your own findings by the ways you found them, on the mended code, and the whole way once more with the real tools and Windows' line ends.
