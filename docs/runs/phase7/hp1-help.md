# HP1 In-app help, feedback and the guides per role (Phase 7)

| | |
|---|---|
| Branch | `feat/hp1-help` on GitHub, from `main` `4534c16e` (last migration 0291) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | C ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | briefed 30-11-2026 06:45 UTC; builder on Opus 5.5 at high effort (the seat's own account), started and stopped blocked 30-11-2026 |
| State | blocked: no Markdown package in the repository |
| Next step | the lead, to answer the question in the Report |

## Brief
Build [phase7 §4 HP1](../../03-roadmap-appendix/phase7.md#4-slices-in-detail) with question 5 as decided. Points settled here:

1. **Help content** is Markdown in the repository, one file per screen under `apps/web/help/` (English, the §11 copy rules). A registry maps each route of `nav.ts` to its file.
   - A test fails when a route in `nav.ts` has no help file.
   - `copy-lint` (or a small check beside it in its own package; no new package) runs the banned-words, placeholder and exclamation rules over the Markdown.
   - Write the help for the screens on `main` now. Screens added later get their help in their own slices: say so in the report for the run files' template.
2. **The panel:** a Help button in the top bar and the `?` key open a side panel with the current screen's help, rendered server-side from the Markdown (no new Markdown package if the repository has one; else stop and report). It works in both themes, with axe in a journey.
3. **Feedback:** a button in the panel files `feedback.submit` (any signed-in person: the route, the text up to a named length, the person). It goes to the Executive's inbox as a notification type of its own (the `notifications_type_check` gains it; carry `main`'s latest list). Audited; no screenshot or file.
4. **Guides per role:** a one-page guide for each role (tele-caller, sales, store, accounts, project, GM, Executive) as a print template (ADR 0009, always light), from the same Markdown, downloadable from the panel by people in that role.
5. The Hinglish training videos are the client's (question 5); nothing in Hinglish here.

Files owned: `apps/web/help/`, the help registry and panel, `feedback.submit` and its notification type, the role guides' template.

Do not touch: screens' own code beyond the top bar's button.

Review checklist: every `nav.ts` route has help; the copy rules hold in the Markdown; feedback is audited and reaches only the Executive; the guides render light.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 7 design](../../03-roadmap-appendix/phase7.md) (§1 to §6, and your slice's lines in §4) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the seven-day push (seats protocol v2, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - the unit tests of each package you touched;
  - `pnpm test:security` when you touched schema, policies, definers, commands or queries;
  - `pnpm copy-lint` when you touched `en.json`;
  - `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply;
  - `pnpm format:check` (Prettier);
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: <slug> <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: <slug> blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0291 on 30-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (from 30-11-2026):** Phase 6's AU1 and Phase 7's DP1, HP1, LT1 and SR1, each on its own seat; the integration queue of Phases 3 to 5 merges meanwhile (J3, H3, FN3, J6, FN4, F4, D2, TC3, J9, TC4), so `main` moves under you: touch no file those slices own, and keep to your own files and the shared registration points.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 30-11-2026, seat (cloud VM, worktree `hp1-help`): blocked
**Question.** Brief point 2 says the panel renders the help "server-side from the Markdown (no new Markdown package if the repository has one; else stop and report)". The repository has none:
- no workspace (`apps/web`, `apps/field`, `apps/tally-connector`, `apps/voice-agent`, `packages/*`, `tools/copy-lint`) lists a Markdown parser or renderer (`marked`, `markdown-it`, `remark`, `micromark`, `react-markdown`, `unified`, `showdown`, `snarkdown`, none);
- the store under `node_modules/.pnpm` holds none either, not even as a transitive dependency (`mammoth` converts Word files to HTML and does not parse Markdown);
- the code's own Markdown handling is limited to reading sections of the documents in tests and the `docs:` generators; nothing renders Markdown to HTML.

Which way should HP1 go?
1. **A small renderer of our own** in `apps/web/src/help/` for a fixed subset (headings `#` to `###`, paragraphs, `-` and `1.` lists, `**bold**`, inline links to app routes only), escaping every character it does not recognise, with unit tests; anything outside the subset fails a test, so the help files stay inside it. No package, no lockfile change. This is the builder's suggestion: the help files are ours, short and reviewed, so a full CommonMark parser is not needed.
2. **The owner approves a package** (for example `marked`), which changes `apps/web/package.json` and `pnpm-lock.yaml`; a lead or the owner adds it, since a builder may not.
3. **The help in a structured form** (a typed TypeScript or JSON file per screen) in place of Markdown, which departs from the design's "Markdown in the repository".

**Done so far.** Nothing beyond reading the brief, the design (phase7 §2 question 5 and §4), `AGENTS.md` and the code: `nav.ts` holds 51 routes, which the help registry will cover. No code is committed.

**Assumptions.** None taken; the brief names this case as a stop.


### 30-11-2026, the lead: answer to the blocked question
Option 1, with one change: the renderer turns the fixed subset into React elements, never an HTML string (no `dangerouslySetInnerHTML`), so nothing in a help file can reach the page as markup. The subset is headings `#` to `###`, paragraphs, `-` and `1.` lists, `**bold**`, and links whose target is an app route from `nav.ts` (any other target fails a test). Text outside the subset fails a unit test over every help file, and the renderer's own tests cover escaping by construction (a `<script>` line renders as text). No package, no lockfile change. The design's "Markdown in the repository" holds. Go on from here to `report: hp1-help done`.
