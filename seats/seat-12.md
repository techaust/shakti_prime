seat: 12
max_agents: 2
updated: 23-12-2026 10:19 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 613
role: build
branch: fix/fu-close-out-ci
run_file: docs/runs/phase7/fu-close-out-ci.md
wait_for: none
done_when: report: fu-close-out-ci names
note: Very good. Take these in too, so that the owner is asked once; the same kind of line, the same tests. (1) jest.config.*: it decides which of the field app's tests run, as a vitest config does. (2) From your list of finds: (^|/)node_modules/, .gitattributes, vite.config.* and .node-version; and the names compared without regard to capitals if that is one flag of the pattern and an ordinary pull request is still not stopped. (3) packages/domain/src/ai/default-model.ts, which names the model several agents run on: into CHECKS_PATH, EVAL_PATHS and the globs of agent-evals.yml, with merge-evals-gate.test.ts (docs/runs/phase7/ai-held.md on feat/ai-held, 1c). Not packageManager, devEngines and engines: record them. The lockfile stays ordinary. Take main in, link the run file from TESTING section 6, push once and stop.

lane: 617
role: review
branch: review/fu-scope-null-2
run_file: docs/runs/phase7/fu-scope-null.md
wait_for: none
done_when: review: fu-scope-null done
note: Tier A, the second of two; do not read the other's. After your lane 613. Yours is the catalogue's test and the table of point 3: does the test see a new function of the kind, each way it could be written (plpgsql, a set, text, an operator)? Break five of the functions it lists, one fault each, and see it fail. Check ten rows of the table by data, not by reading. Then the plans at volume, and the seven refusals' sentences a person reads.
