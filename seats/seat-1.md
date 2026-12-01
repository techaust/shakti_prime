seat: 1
max_agents: 1
updated: 01-12-2026 14:07 UTC
note: protocol v2.1 (seats/readme.md: the brief and ahead roles are new); the push of 01-12 to 07-12-2026. Start lanes in the order listed. Usage reading 01-12-2026 14:07 UTC. This account is above its weekly line until its reset (Thu 03-12 10:00 UTC): one agent only.

lane: 272
role: brief
branch: feat/ag1-sizing-agent
run_file: docs/runs/phase6/ag1-sizing-agent.md
wait_for: none
done_when: brief: ag1-sizing-agent drafted
note: Phase 6 design §3 and AG1's section (Sizing & Quote agent; needs AU1, queued on feat/au1-autonomy: read its run file docs/runs/phase6/au1-autonomy.md there). Tier A. The agent proposes quotes only after a person's sizing (decision 2 of phase6 §2).

lane: 284
role: brief
branch: feat/vc1-voice-command
run_file: docs/runs/phase6/vc1-voice-command.md
wait_for: none
done_when: brief: vc1-voice-command drafted
note: Phase 6 design, VC1 (Voice Command mode; needs AU1, queued on feat/au1-autonomy). Tier A. Command for Executives and General Managers, confirmed by a tap; the speaker's permissions only. (Replaces lane 282 of seat 4, never started.)
