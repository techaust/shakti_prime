seat: 10
max_agents: 2
updated: 23-12-2026 16:08 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 685
role: build
branch: fix/fu-lockfile-judged
run_file: docs/runs/phase7/fu-lockfile-judged.md
wait_for: none
done_when: report: fu-lockfile-judged done
note: Tier A but small: no early check. The brief is whole and confirmed, with its prototype. fu-close-out-ci (pull request 458) is labelled and in its last run: start from origin/fix/fu-close-out-ci, which holds main, and take main in once it is there. The voice slice's prep comes first when both want the machine. Its pull request needs the owner's label: finish, push once and stop.

lane: 703
role: review
branch: review/fu-visits-end-2
run_file: docs/runs/phase7/fu-visits-end.md
wait_for: none
done_when: review: fu-visits-end done
note: Tier A, the second of two; do not read the other's. The assistants' half and what people read: a refused pick in every way, twice delivered, never leaves a promise in a draft; the Orchestrator's suggestion approved after a pick, before it, under Automatic; a person's own second visit still goes through; then the questions before a project ends: is the number of visits right at the press, is each sentence true for a standard project, a subsidy project and a cancelled order.
