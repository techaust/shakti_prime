seat: 4
max_agents: 2
updated: 23-12-2026 20:05 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 756
role: fix
branch: fix/fu-teams
run_file: docs/runs/phase7/fu-teams.md
wait_for: none
done_when: report: fu-teams ready for the label
note: Short, before your other lanes. Seat 20's check stands in the run file. Finding 1 is mended by the lead (the join lost count in useCommand): add the test that runs a counted refusal through the hook (components/screens or files/mount-hook.ts of vs-shared mounts one) and see it fail without the line. 2 and 3: the sentences as proposed, 2 without the list of customers. 4: holdPersonsTeam() for the owner before lockOpportunity() in both, if it is the two lines it looks like, with the forced case as its test; else a follow-up. 5 a follow-up. Then, with e2e:snap in the Linux image, on a fresh database, only teams.spec.ts, targets.spec.ts, admin.spec.ts and field-phones.spec.ts in the three projects, --update-snapshots=changed: the new picture teams is missing, and GitHub cannot make a new one; the lead has put in the ones it could. Open each. The branch holds the line without the phone's sign-out (it waits for its own label): do not take that branch in.

lane: 751
role: build
branch: fix/fu-team-day
run_file: docs/runs/phase7/fu-team-day.md
wait_for: none
done_when: report: fu-team-day early check
note: Your fu-teams is on the merge line, joined by the lead, and its journeys run on GitHub: push nothing more there; excellent work, twice reviewed. You know teams best, so the owner's next wish is yours: a team's figures count the work done while a person was in it. The brief is seat 12's, the lead's answers stand at its end. Start from origin/fix/fu-teams (the line: migrations to 0450); number after 0450. The early check as the brief has it, then stop.

lane: 753
role: review
branch: fix/fu-lockfile-judged
run_file: docs/runs/phase7/fu-lockfile-judged.md
wait_for: none
done_when: review: fu-lockfile-judged done
note: First in line, light on the machine. Taken over from seat 14, whose notes stand on the branch: check them and go on from there. Seat 3's nine findings are on origin/review/fu-lockfile-judged-2: do not read them before your own are written. Push within the hour: a fix round and the owner's label wait for it. Tier A, the first of two; do not read the other's. Try to get past it: a lockfile that makes the real pnpm 12.10.1 fetch or run something else than main's (another registry, a file, a link, an alias, a patched package, a script, an engine), and yet waits for no label; by the look before the merge and by the look after the label; files over 1 MiB, moved, renamed, twice in one document, odd bytes. Your own trials in a network namespace with loopback only, as the builder's. Light on the machine: beside your prep.
