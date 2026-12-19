seat: 4
max_agents: 2
updated: 19-12-2026 13:41 UTC
note: the move to stack A (docs/03-roadmap-appendix/new-deployment.md on the slice branches). Every slice branch is cut from the design branch; the design PR (#418) merges separately. Nothing hosted in any lane. max_agents from the reading of 19-12-2026 (seat 1 weekly 63 %: one agent). Protocol v2.1.

lane: 425
role: brief
branch: feat/nd4-documents
run_file: docs/runs/phase7/nd4-documents.md
wait_for: none
done_when: brief: nd4-documents drafted
note: The brief is written; your task is its point 5 alone: fill the Inventory section (every line in scope, grouped by document, with its line number and what it should say). Keep the rest of the run file as it is.

lane: 427
role: review
branch: feat/nd1-tooling-cleanup
run_file: docs/runs/phase7/nd1-tooling-cleanup.md
wait_for: report: nd1-tooling-cleanup done
done_when: review: nd1-tooling-cleanup done
note: Lane 425 (ND4's inventory) is accepted as written. Review ND1 against its brief and the design's §6 (Tier B). ND4's own build is posted later, once ND2 and ND3 merge.

lane: 429
role: review
branch: feat/nd3-release-and-infra
run_file: docs/runs/phase7/nd3-release-and-infra.md
wait_for: report: nd3-release-and-infra done
done_when: review: nd3-release-and-infra done
note: Tier A. Review against the brief, the design's §3.7, §3.9 and §4: the two roles' trust and policies, no long-lived key, no secret on a command line or in an output, the release's order and its single concurrency. Read the templates and workflows only; run nothing against AWS or GitHub.
