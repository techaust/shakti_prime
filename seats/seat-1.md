seat: 1
max_agents: 2
updated: 19-12-2026 13:19 UTC
note: the move to stack A (docs/03-roadmap-appendix/new-deployment.md on the slice branches). Every slice branch is cut from the design branch; the design PR (#418) merges separately. Nothing hosted in any lane. max_agents 2 until the owner posts a usage reading. Protocol v2.1.

lane: 422
role: build
branch: feat/nd1-tooling-cleanup
run_file: docs/runs/phase7/nd1-tooling-cleanup.md
wait_for: none
done_when: report: nd1-tooling-cleanup early check
note: Stop at the early check; the lead answers with a continue lane.
