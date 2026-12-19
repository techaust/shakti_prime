seat: 3
max_agents: 2
updated: 19-12-2026 13:24 UTC
note: the move to stack A (docs/03-roadmap-appendix/new-deployment.md on the slice branches). Every slice branch is cut from the design branch; the design PR (#418) merges separately. Nothing hosted in any lane. max_agents from the reading of 19-12-2026 (seat 1 weekly 63 %: one agent). Protocol v2.1.

lane: 424
role: build
branch: feat/nd3-release-and-infra
run_file: docs/runs/phase7/nd3-release-and-infra.md
wait_for: none
done_when: report: nd3-release-and-infra early check
note: Workflows and templates are written and tested offline only; never run aws, gh workflow or anything against GitHub's settings. Stop at the early check.
