# J7 Document collection on WhatsApp (Phase 4, wave 2)

| | |
|---|---|
| Branch | `feat/j7-whatsapp-documents` on GitHub, from `main` `1f35b227` (J3 merged; last migration 0294) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): identity documents from customers, a model reading them, untrusted input |
| Usage | briefed 30-11-2026; builder on Opus 5.5 at high effort (the seat's own account) |
| State | briefed |
| Next step | the builder, to its early check |

## Brief
Build [phase4 §7.5](../../03-roadmap-appendix/phase4.md#75-j7-document-collection-on-whatsapp) as written, with question 9 (a): 0.85 as a named default, and every file waiting for a person during the first two weeks of live use behind one setting. J3's tables, purpose and masking path are on `main` (`documents`, `identity_documents`, `document_requirements`, `customer_document` in `MASKED_PURPOSES`, `documents.file`, `app.project_missing_documents()`). W1's WhatsApp media path and W2's retention are on `main`. Points settled here:

1. **`documents.request`** (people-only, `projects.write` at the project's scope): sends the customer the list of mandatory documents missing for a step (`app.project_missing_documents()`), in plain words, through the existing WhatsApp template path and its rules (an approved template `documents_requested`, opt-out, the window, the company's own number). It is sent at most once per step per day, and recorded with its list. It also opens a document request on the project and step, which incoming media then match. The Orchestrator triggers it in Phase 6; here a person does, from the Documents tab or Account 360.
2. **Incoming media:**
   - A photo or PDF arrives on a chat whose customer has an open request. It passes W1's scan and J3's masking (`document-filing`: `receive`, `scan`, `mask`), using J3's path and adding no new one.
   - It is then classified by Claude vision through the provider wrapper (`packages/domain/src/ai/provider.ts`), on the masked copy only, never the original. The prompt labels the image untrusted and asks for one of the requirement kinds and a confidence.
   - The answer is parsed against a closed enum and a number from 0 to 1 (zod). Anything else counts as "not sure": no free text is ever acted on.
   - The model is the Triage-tier named default in `AGENT_DEFAULTS` (a small vision model). The spend counts against a cap of its own.
3. **`documents.classify`** (platform-only, ADR 0020: held by `system:workers` through a narrow definer that checks it):
   - It files the document (J3's `documents.file` rules: the customer of the file is the project's customer, the file is clean and masked) when the confidence is at or above `WORKSHOP_DEFAULTS.documents.classifyThreshold` (0.85), the sender's number belongs to the project's customer, and the company's trial setting is off.
   - Otherwise it queues the document for a person, with the suggested kind and the confidence.
   - A file is never filed against another customer. A sender who is not the customer queues it with the reason.
4. **The trial setting:** per company, `documents.trial` (every file waits), on by default, switched off by an Executive in Settings › Document requirements, with an audited command. Write in the report that the workshop's two weeks start at go-live.
5. **The queue:** "Documents waiting for a person" (`projects.write`), showing the masked image, the suggested kind and its confidence in plain words, the requirement, and File (choose or confirm the kind) or Reject (with a reason; the file is marked for deletion through the files path). Both actions are commands, audited.
6. **The machine** `document-filing` comes into use (`MACHINES_IN_USE`), one command per event.
7. **The eval set:** the classifier gets a recorded eval set and an injection set beside the other agents' (a document carrying instructions, a document of another kind, an unreadable image), run in CI with recorded answers like the others. No live model call happens in CI.

**Early check (Tier A):** once `documents.request`, the incoming match, `documents.classify` with its threshold, sender and trial rules, and their tests (above and below the threshold; another customer's file; a sender who is not the customer; the trial on) are committed, write a short report and push `report: j7-whatsapp-documents early check`, then stop.

Files owned: `documents.request`, `documents.classify` and the queue's commands and queries; the classifier prompt, its parser and eval sets; the trial setting; the queue screen.

Do not touch: J3's tables beyond the columns the classifier needs (add them in your own migration); W1's webhook; the agents' prompts (AU1, on its branch).

Review checklist: the model sees only the masked copy; its output is a closed enum and a number, validated; never filed against another customer or from a stranger's number; below the threshold or during the trial it waits for a person; one request a step a day; the spend capped; the injection set passes.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 4 design](../../03-roadmap-appendix/phase4.md) (§1, §3, §4, §5, §10, §13, §14 and your slice's section) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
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
- **Migrations:** number yours after `main`'s last (0294 on 30-11-2026; FN3's 0295 and 0296 may land first). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (from 30-11-2026):** J4 and J7 on their own seats; the integration queue (FN3, FN4, H3, F4, J6, TC3, D2, TC4, J9, HP1, AU1, DP1) merges meanwhile, so `main` moves under you: touch no file those slices own, and keep to your own files and the shared registration points.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.
