seat: 2
max_agents: 3
updated: 01-12-2026 14:24 UTC
note: protocol v2.1 (seats/readme.md: the brief and ahead roles are new); the push of 01-12 to 07-12-2026. Start lanes in the order listed. Usage reading 01-12-2026 14:07 UTC. This account must last until Mon 07-12 15:00 UTC: lighter lanes.

lane: 273
role: prep
branch: feat/sr1-hardening
run_file: docs/runs/phase7/sr1-security-review.md
wait_for: none
done_when: report: sr1-security-review prepped
note: SR1 part two, its first prep (built, reviewed, fixes accepted). It changes no checks file: keep it that way (it merges without checks-ok). main is 825793f6 (H3 merged).

lane: 274
role: brief
branch: feat/h4-inventory-home
run_file: docs/runs/phase3/h4-inventory-home.md
wait_for: none
done_when: brief: h4-inventory-home drafted
note: Phase 3 design §3 and H4's section (Inventory home and stock reports; H2, U2, H3 and R3 have merged). Tier A (the valuation report reads costs).

lane: 275
role: brief
branch: feat/hr2-attendance-review
run_file: docs/runs/phase5/hr2-attendance-review.md
wait_for: none
done_when: brief: hr2-attendance-review drafted
note: Phase 5 design, HR2 (Attendance review and regularisation; needs HR1, merged, and F4, queued on feat/f4-attendance-expenses: read its run file docs/runs/phase4/f4-attendance-expenses.md there). Tier B.

lane: 291
role: brief
branch: feat/f5-uploads-push
run_file: docs/runs/phase4/f5-uploads-push.md
wait_for: none
done_when: brief: f5-uploads-push drafted
note: Phase 4 design, F5 (Uploads, push, navigation and the version gate; needs F3, being briefed on feat/f3-field-jobs). Tier B. The owner approved expo-file-system (DECISIONS 01-12-2026); @sentry/react-native still waits for the owner's yes, so leave it out. MOBILE_JWT_* required in productionConfigProblems() before F5's rollout (STATUS follow-up). Device builds cannot run in the cloud: say what CI's native build job covers and what goes to the owner's phone check.
