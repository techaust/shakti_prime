seat: 10
max_agents: 2
updated: 23-12-2026 16:07 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 685
role: build
branch: fix/fu-lockfile-judged
run_file: docs/runs/phase7/fu-lockfile-judged.md
wait_for: none
done_when: report: fu-lockfile-judged done
note: Tier A but small: no early check. The brief is whole and confirmed, with its prototype. fu-close-out-ci (pull request 458) is labelled and in its last run: start from origin/fix/fu-close-out-ci, which holds main, and take main in once it is there. The voice slice's prep comes first when both want the machine. Its pull request needs the owner's label: finish, push once and stop.
