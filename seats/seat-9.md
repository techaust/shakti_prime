seat: 9
max_agents: 2
updated: 23-12-2026 08:38 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 586
role: fix
branch: fix/fu-merge-guard
run_file: docs/runs/phase7/fu-merge-guard.md
wait_for: none
done_when: report: fu-merge-guard timeouts
note: Short: the owner waits on it. On pull request 447 (CI run 51284010679) the unit tests failed: three cases of merge-workflows.test.ts passed the 5,000 ms a test has, because each runs many looks, one after another, on GitHub's slower machine: 'goes on to the next when one cannot be read, whichever read fails', 'judges a file the pull request adds or deletes as absent, not empty', 'is left to the next look when hold, the label or the base changed meanwhile'. Split each into a case per look with it.each, with every assertion kept. Then time every case of the two test files on your VM (vitest --reporter=json) and split the same way each that takes over 1,200 ms, so that a machine three times slower still passes. No time limit is raised, no assertion dropped: say in the report how many looks ran before and after. Take main in first. automerge.yml stays byte for byte as it is: both reviewers read that file. Touch only the two test files and the run file's Report. Run the two files, web's unit tests, ESLint and Prettier, then push once and stop.
