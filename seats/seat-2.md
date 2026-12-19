seat: 2
max_agents: 2
updated: 19-12-2026 13:24 UTC
note: the move to stack A (docs/03-roadmap-appendix/new-deployment.md on the slice branches). Every slice branch is cut from the design branch; the design PR (#418) merges separately. Nothing hosted in any lane. max_agents from the reading of 19-12-2026 (seat 1 weekly 63 %: one agent). Protocol v2.1.

lane: 423
role: build
branch: feat/nd2-amplify-runtime
run_file: docs/runs/phase7/nd2-amplify-runtime.md
wait_for: none
done_when: report: nd2-amplify-runtime early check
note: The owner gave the package; the lead added @aws-sdk/client-secrets-manager ^3.1191.0 to apps/web on this branch (9d45bef17, package.json and lockfile only). Use it for the real read in point 5; leave package.json and the lockfile otherwise alone. If your push is refused, git pull --no-rebase origin feat/nd2-amplify-runtime and push again. Stop at the early check.
