# Phase 7 run files

One file per slice, `docs/runs/phase7/<slug>.md`, kept as [the Phase 3 run files](../phase3/readme.md) are: the brief, the builder's report, the review and the integration notes, on the slice's branch while it runs and on `main` once it merges. The design is [`docs/03-roadmap-appendix/phase7.md`](../../03-roadmap-appendix/phase7.md) (hardening and rollout).

## Slices in flight
Each run file is on its slice's branch until the slice merges.
- [The push from 23-12-2026](push-plan.md): its slices, the order of the merges and the follow-ups sorted; [the visual audit](ux-audit.md) and the `fu-*` slices are named there; [the visual build](visual-build.md): its rules, its slices and the 10/10 checklist.
- The push's slices merged or in the merge queue: [fu-dev-scripts](fu-dev-scripts.md) (the integration, drill, watcher, renumbering and load scripts, and the client's progress page), [fu-visits-race](fu-visits-race.md) (two picks of a visit at once).
- `sr1-sessions-lockout` (SR1 part three: 12-hour sessions and the account-wide sign-in cap) and `g7-go-live` (the go-live pack, once every other slice has merged); STATUS has each one's state.
- The push's slices merged or in the merge queue: [fu-dev-scripts](fu-dev-scripts.md) (the integration, drill, watcher, renumbering and load scripts, and the client's progress page).
- [sr1-sessions-lockout](sr1-sessions-lockout.md) (SR1 part three: 12-hour sessions and the account-wide sign-in cap) and `g7-go-live` (the go-live pack, once every other slice has merged); STATUS has each one's state.

## Merged
- [SR1 Internal security review, part one, and the pentest scope pack](sr1-security-review.md) (#328).
- [SR1 part two, the hardening fixes](sr1-hardening.md) (#348).
- [LT1 Load test harness](lt1-load-test.md) (#333).
- [DR1 The restore drill as a script, and its first run](dr1-restore-drill.md) (#338).
- [DP1 DPDP rights requests, incidents and the grievance contact](dp1-privacy-rights.md) (#375).
- [HP1 In-app help, feedback and the guides per role](hp1-help.md) (#376).
- [DP1b Privacy coverage](dp1b-privacy-coverage.md) (#384).
- [ND1 Tooling clean-up](nd1-tooling-cleanup.md) (#420), the new deployment on stack A ([design](../../03-roadmap-appendix/new-deployment.md)).
- [ND2 The Amplify runtime and the secrets loader](nd2-amplify-runtime.md) (#421).
- [ND3 The release and the infrastructure](nd3-release-and-infra.md) (#422); its review's M3 closed by #424.
- [ND4 The documents](nd4-documents.md) (#423).
