seat: 9
max_agents: 2
updated: 22-12-2026 22:23 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 466
role: build
branch: fix/fu-imports-truth
run_file: docs/runs/phase7/fu-imports-truth.md
wait_for: none
done_when: report: fu-imports-truth early check
note: Stop at the early check; the lead answers with a new lane. The audits are on the docs/audit-* branches, read with git show as the brief says; do not merge them.

lane: 504
role: review
branch: fix/fu-field-jobs
run_file: docs/runs/phase7/fu-field-jobs.md
wait_for: none
done_when: review: fu-field-jobs done
note: Tier B, one review. Most of your time on what a field engineer could lose or save under the wrong job: src/capture/drafts.ts (two people on one phone, a full store, a crash between saving and clearing, a draft of a job that comes back), survey-ids.ts parting shared ids (sent twice, an office that already took one, photos and answers going with the right survey, an old app's unsent work), claims and their receipts, and the time and place of a photo. Then the server half: a check-in with no place (contract, command, constraint, Team attendance, the wrong company, an older app). Say whether sign-out by any path wipes the drafts. It merges after SR1, which changes apps/field/src/auth and sync-context.tsx: try the merge with feat/sr1-sessions-lockout in a scratch clone and run the field app's suites on the result.
