seat: 14
max_agents: 2
updated: 25-12-2026 09:55 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1093
role: review
branch: fix/fu-two-tabs
run_file: docs/runs/phase7/fu-two-tabs.md
wait_for: report: fu-two-tabs fixes
done_when: review: fu-two-tabs check
note: Your findings by the ways you found them, and the four mends no test noticed.

lane: 1138
role: review
branch: feat/production-only
run_file: docs/runs/phase7/production-only.md
wait_for: report: production-only, the second round of mends
done_when: review: production-only, last look of seat 14
note: Your own findings by the ways you found them, on the mended code, and the whole way once more with the real tools and Windows' line ends.

lane: 1165
role: review
branch: fix/fu-sign-in-closes
run_file: docs/runs/phase7/fu-sign-in-closes.md
wait_for: report: fu-sign-in-closes done
done_when: review: fu-sign-in-closes done
note: The night's run on real Postgres and the field app: who is out, who is not, an Executive, two companies, put back.
