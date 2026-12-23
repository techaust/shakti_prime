# Phase 7 run files

One file per slice, `docs/runs/phase7/<slug>.md`, kept as [the Phase 3 run files](../phase3/readme.md) are: the brief, the builder's report, the review and the integration notes, on the slice's branch while it runs and on `main` once it merges. The design is [`docs/03-roadmap-appendix/phase7.md`](../../03-roadmap-appendix/phase7.md) (hardening and rollout).

## Slices in flight
Each run file is on its slice's branch until the slice merges.
- [The push from 23-12-2026](push-plan.md): its slices, the order of the merges and the follow-ups sorted; [the visual audit](ux-audit.md) and the `fu-*` slices are named there; [the visual build](visual-build.md): its rules, its slices and the 10/10 checklist.
- `g7-go-live` (the go-live pack, once every other slice has merged); STATUS has its state.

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
- [The owner's label guard and the merge workflow's gaps](fu-merge-guard.md) (#447).
- [The borders between the visual briefs](visual-borders.md) (#448).
- [Field app: work saved to the right job](fu-field-jobs.md) (#449).
- [Finance reads at volume, and the 00:30 lock order](fu-finance-speed.md) (#450).
- [Projects: visits for every project, and safe endings](fu-projects-truth.md) (#451).
- [Stored files, guides and tracing](fu-files-guides.md) (#452).
- [Lighter pages, before the visual build](fu-page-weight.md) (#453).
- [CI's journeys in two parts](fu-ci-journeys.md) (#454).
- [A quote's sent time, the filter's look-alikes and the review sheet](fu-sales-assistants.md) (#455).
- [Leads, quotes and orders: lists and buttons that tell the truth](fu-sales-truth.md) (#456).
- [Papers, labels and emails that say the right thing](fu-papers.md) (#463).
- [Whatever can switch a check off waits for the owner](fu-close-out-ci.md) (#458).
- [The shared parts of the visual build](vs-kit.md) (#465).
- [Imports: the right words, counts and warnings](fu-imports-truth.md) (#466).
- [WhatsApp and calling controls](fu-messaging-controls.md) (#466).
- [Leave for people with no sign-in, and leave on the schedule](fu-hr-leave.md) (#466).
- [Finance and HR: ask before it is done, and show what was sent](fu-money-confirm.md) (#466).
- [The stock audit rehearsal's test, and a count's review](fu-rehearsal-flake.md) (#466).
- [A right that cannot be decided is refused](fu-scope-null.md) (#466).
- [Talk to Shakti and call transcripts when a service is down](fu-voice-fallbacks.md) (#467).
- [The suites: refusals that prove a refusal, and tests that hold under load (follow-ups)](fu-test-suites.md) (#468).
- [Shared records are written only for the whole group (follow-up)](fu-group-writes.md) (#470).
- [Search finds people and records; the shell survives a failure](fu-shell-search.md) (#470).
- [Stock and purchase orders: nothing hidden, nothing on one press](fu-stock-truth.md) (#472).
- [A call is saved on the lead it was made to](fu-calling-lead.md) (#472).
- [Agent Inbox and Knowledge: only what you can decide, and the file itself](fu-inbox-knowledge.md) (#472).
- [The parts of the kit that several areas still ask for (visual build)](vs-kit-more.md) (#472).
- [Four things several visual slices need (vs-shared)](vs-shared.md) (#472).
- [A package label's file is deleted after 30 days](fu-label-files.md) (#474).
- [A joined customer keeps every paper and project](fu-joined-customers.md) (#474).
- [A visit ends with its project](fu-visits-end.md) (#475).
- [The Inventory Manager opens every order, without prices](fu-orders-without-prices.md) (#475).
- [fu-dev-scripts](fu-dev-scripts.md): the integration, drill, watcher, renumbering and load scripts, and the client's progress page.
- [fu-visits-race](fu-visits-race.md): two picks of a visit at once.
- [sr1-sessions-lockout](sr1-sessions-lockout.md): SR1 part three, 12-hour sessions and the account-wide sign-in cap.
