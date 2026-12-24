# Agent Inbox and Knowledge: only what you can decide, and the file itself

| | |
|---|---|
| Branch | `fix/fu-inbox-knowledge` on GitHub, from `main` `05b5fee86` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): who decides an agent's suggestion, and reading a knowledge file |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane |

## Brief
The inbox offers work a role may not do, and a knowledge file cannot be read. The points come from the visual audit of 23-12-2026; the codes in brackets are its findings. Read them first: `git show origin/docs/audit-public-knowledge:docs/14-reviews/2026-12-ux-audit/public-knowledge.md`, `git show origin/docs/audit-field-system:docs/14-reviews/2026-12-ux-audit/field-system.md`. **Needs:** nothing unmerged.

**Looks are not this slice's.** The owner approves the design proposal before any of it is built, so change what a screen does, says or offers, with the parts it already uses. Move nothing, restyle nothing, and add no new kind of component. A point that cannot be fixed without a new layout is reported and left to the visual build.

1. **The inbox holds only what the person may decide** (F1, high), and so does the count in the top bar: the right to act on a suggestion and the right to do its work are both asked, by the server, with the same rule the approval uses. A suggestion nobody in the company could decide is counted for an Executive. No permission of any role changes.
2. **A knowledge file can be opened** (F2, high): its page opens or downloads the file through the signed links and checks the other files use, for those who may read it, with the download audited as others are.
3. **One key never approves a rule** (F3, high): A opens the question, which a second, deliberate press answers. The other single keys of the Playbook and the inbox that decide something do the same (WCAG 2.2, 2.1.4).
4. **A drafted reply shows the message it answers** (F4), for those who may read the chat, and **is edited in a box of its size with help about a reply** (F5).
5. **Ask keeps the open conversation** in the address, so Back returns to it (F6).
6. **Search in Knowledge can answer that nothing matches** (F15): set a floor for how near a passage must be, from measured distances of real and nonsense questions with the harness that exists; if the stand-in model cannot show it, build the floor as a named constant and say it must be set with the real model.
7. **No class name without a token** (field-system S9): repair `bg-surface-muted`, `bg-surface-sunken` and `text-h4` where they are used, `voice-screen.tsx`'s one line included, and add a check to the style rules that fails on a colour or type class no token makes, in `apps/web` and `packages/ui`.

**Tests:** each point gets a test that fails before the fix.

**Early check:** points 1 and 2 with their tests.

**Files owned:** `apps/web/src/components/agents/inbox-screen.tsx`, `edit-suggestion-dialog.tsx`, `components/knowledge`, `components/ask`, the inbox's and the vault's queries, `style-rules.test.ts` and `packages/ui`'s source rules, `packages/ui/src/uploader.tsx`, the class names of `order-payments-panel.tsx` and `webhooks-health.tsx`; their tests.

**Do not touch:** every prompt, tool, eval set and `agent-defaults.ts`; what an agent may propose; `agents-screen.tsx` and the rest of `voice-screen.tsx` (fu-voice-fallbacks).

**Review checklist:** a hidden suggestion is not lost, and somebody always sees it; a file for management is never opened by staff, by its address either; an untrusted message is shown as text.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-inbox-knowledge <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-inbox-knowledge blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
