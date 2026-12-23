# Labels and emails (vs-labels-mail), part B of the papers, labels and emails

| | |
|---|---|
| Branch | `feat/vs-labels-mail` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)), confirmed by the lead (`visual-borders.md` §2, *print*, 1 and 3) |
| Usage | the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted on seat 20 (lane 550), Opus 5.6 at high; the early check built on seat 5 (lane 700), Opus 5.6 at high |
| State | building, seat 5: the early check (the labels, the invitation) |
| Next step | the early check, then the lead reads it |

## Brief
**This slice is points 11 to 14 of the brief of `vs-print`,** which keep their numbers. Points 1 to 10 are part A's, on `feat/vs-print` (its run file is `vs-print.md`), and were taken out here with what only they lean on. The marks *(lead to confirm)* are confirmed by `visual-borders.md` §2, row *print*. What it needs is on `main`: `vs-kit` (#465), `fu-papers` (#463), `fu-field-jobs`, SR1. Point 14 reads the words of `vs-public`, so it comes last.

Every paper, label and email that leaves the system looks like one company's, says first what its reader came for, and can be signed, paid or answered. The owner approved the direction on 23-12-2026. Read `visual-build.md` first (`git show origin/docs/design-approved:docs/runs/phase7/visual-build.md` until it is on `main`), then [the audit of the papers and emails](../../14-reviews/2026-12-ux-audit/print-mail.md) whole (its findings are F1 to F43 below), [the design system](../../08-design-system.md) §6 and §11, [ADR 0009](../../adr/0009-chromium-html-pdf-and-print.md) and [the print notes](../../04-architecture-appendix/print.md). The drawing's part is `pages/public.js` and `pages/public.css` in `origin/docs/design-proposal:docs/13-client-packs/design-proposal/`: open `paper-quote`, `paper-proforma`, `paper-challan`, `paper-labels` and `mail-invite`, and read the lane `public` in its report (`git show origin/docs/design-proposal:docs/runs/phase7/design-proposal.md`).

**File lines** below are those of `fix/fu-papers` at `374b704da`, unless `main` is named.

**Marks:** *(new)* is a function the product does not have today. *(lead to confirm)* is a choice of this brief, not of the owner or the drawing.

### Labels
**11. Labels, tried at their size** (F3 to F5). The words tell people what they read last.
   - **Item** (50 × 25 mm): the item's name on two lines, its code, the serial number largest, the company last.
   - **Bin** (50 × 25 mm): the end of the code large enough to read across the aisle, what comes before it smaller above. The rule is one tested function: the last pieces of the code, cut at its dashes, up to five letters *(lead to confirm)*; a short code is large whole.
   - **Package** (100 × 50 mm): "2 of 5" largest, then who and where, the hub and the challan number. The drawing's "Dispatch D-0341" stays "Challan number", as `fu-papers` settled.
   - **Nothing that identifies is cut.** The drawing shows only the end of a very long serial and says the code holds the rest. The code holds the record's id, not the serial (`print/label-template.ts:3`), and `fu-papers`' tests hold that the longest codes print whole. Its steps (`print/label-fit.ts`) stay, worked out again for the new widths.
   - **The code on the small labels** goes from 23 to 18.5 mm with its white border, as drawn. That gives the words 4.5 mm more, and makes each module exactly 4 dots at 203 dpi (0.5 mm; today about 5). The package's stays 46 mm.
   - **Tried in the build:** each kind, ordinary, longest and widest, drawn at 203 dpi and read back with `jsqr` (`e2e/labels.spec.ts:229` does this now), no part outside the label, and each picture looked at in real size.
   - **Tried on paper:** not possible yet, because the client's printer and stock are not named ([client-actions](../../13-client-packs/client-actions.md), item 22). The trial stays row Q1 of [exit-gate-actions](../../13-client-packs/exit-gate-actions.md); nobody prints a real label before it. The report gives the lead a sheet of the nine labels to print, and says plainly that no paper was scanned.

### Emails
**12. One plain letter for the ten emails** (F26, F42). They are the invitation, the sign-in link without an inviter, the new password, the wrong password, the authenticator reset, the password changed, the new password chosen, the authenticator set up, the new backup codes, and the purchase order to a vendor. Today each is text only (`mail/ses-mailer.ts:29`), and a link is a three-line address.
   - **Each goes out in two forms** *(new)*: the text, as `fu-papers` leaves it, and the same words set as a letter. `MailMessage` (`packages/domain/src/ports/mailer.ts`) gets an optional `html`; SES sends both; the console and the recipient-only mailers print what they print now, so no link reaches a log.
   - **The letter:** the words "Shakti Prime" (the drawing's mark is an inline drawing many mail programs drop), a heading, the message, one button where there is something to do, then short questions with their answers. Always light. It is built with the escaping builder of the papers (`print/html.ts`), with the tokens' light values written in. It loads nothing: no picture, no font, no script, no tracking. It reads at 320 px and with a mail program's own larger text.
   - **The button's address** is only ever the site's own, and the text form shows it in full.
   - **A greeting** uses the first name, by §11's rule for staff: the first word of the name as recorded, or the whole name when that word is one letter or an initial.

**13. What the emails say.**
   - **Invitation** (F26, F27): who invites, for which companies, the role the person gets in each *(new read)*, until when the button works, how to sign in later, and what to do when it has stopped working.
   - **New password:** when it was asked for, and until when it works.
   - **Wrong password** (F7, F41): the time of the last try; the button "Change my password" opens `/settings/profile#change-password`, where the person signs in first; if it was them, nothing to do. It never says "Nobody got in", as drawn: the system does not check that when it writes.
   - **The other five notices** (F41): what changed stands in the subject and the heading, so that "changed" and "chosen from a link" are told apart, with the time and what to do.
   - **Purchase order** (F28): on the company's name, not Shakti Prime's: the order's number, that it is attached, and the sender's name. A reply goes to the sender, as today. No total and no rate in the text.

**14. The words match the screens.** An email that names a button or a place takes the name from the catalogue key the screen uses, as `fu-papers`' test does (`auth/mail-copy.test.ts:93`). `vs-shell` moves the person's menu and `vs-public` the sign-in pages: take `main` in after each and read the ten emails again.

### The read that is missing

| For | What is missing | How | Cost |
|---|---|---|---|
| 13 | the role in the invitation | one more join in `invitationFacts()` (`queries/admin/invitation.ts:14`), with the Executive's own rights | one indexed join for one person |

There is no new list or search and no migration, so no new `EXPLAIN` at volume.

### Beside the drawing: what it shows that the product cannot do, or must not

| The drawing shows | What we build | Why |
|---|---|---|
| "Kavita Rathore, sales", "Gopal Sharma, store" | the name alone | the papers' reads hold no job title; who handed over a collection is not recorded, so a line |
| The company beside the hub on a package label | the hub alone, as today | it would redefine `app.labels_for_print()` for one word; take it when that function next changes |
| "tell your team lead, Kavita Rathore" in an email | "tell your manager", as today | the sign-in service reads no teams, and should not |

### Open questions, not settled here
**The owner's or the client's** (the numbers are the brief of `vs-print`'s)
6. The label printer and its stock (point 11).
7. Should a vendor get an email when an order sent to them is cancelled (F28)? Not drawn, not built.

**The lead's, confirmed by `visual-borders.md` §2:** the rule for a bin's large part; emails in two forms, where `fu-papers` was told to keep them plain text for its own slice.

### Tests, journeys and pictures
- **Unit:** the bin rule at its limits; every label read back; each email's two forms say the same words and hold the same one address; a name with markup in it stays text; the log mailers never print the letter.
- **On Postgres:** the invitation's role.
- **Journeys:** `print.spec.ts` (its label tests), `labels.spec.ts`; a new `mail.spec.ts` for the letters.
- **Pictures, labels:** the three of `print.spec.ts`.
- **Pictures, emails:** invitation, wrong password and purchase order at 640 and 400 px, light.
- The builder names each picture that changes; the baselines are made in the Linux image by the prep.

### Files owned
- `apps/web/src/print/label-template.ts`, `label-fit.ts`, `labels.test.ts`; `e2e/labels.spec.ts` and the label tests of `print.spec.ts`.
- `apps/web/src/mail/`; `src/auth/mail-copy.ts` with its test; the two calls that send a link in `src/auth/create-auth.ts`; the words in `src/workers/procurement-mail.ts`; `packages/domain/src/ports/mailer.ts`; `queries/admin/invitation.ts`; the new `e2e/mail.spec.ts`.
- In `en.json`: `print.label.*` and `mail.*` alone (`print.*` beside them is part A's). In the documents, single lines: `print.md`, and the lines of the phase designs and TESTING the change makes untrue; the row "Print templates" of the design system §6 is shared with part A.

### Do not touch
- **Shared:** `packages/ui`, `packages/tokens` and `/design` (`vs-kit`); the shell (`vs-shell`); `print/styles.ts`, `html.ts` and `qr.ts`, which both parts read: a part that needs a change there reports it.
- **What the labels open from:** `labels-dialog.tsx` and the hubs', serials' and dispatch's pages (`vs-stock`); sign-in and password pages (`vs-public`). **The papers** and their files (`vs-print`). **The files `fu-label-files` owns,** `apps/web/tests/label-render.test.ts` among them.
- Any stored PDF: nothing printed before is made again.

### Weight
An email loads no page script. 500 labels stay inside the render route's budget; give the time.

### Early check
The three labels at 203 dpi with their read-back, and the invitation in both forms. Then stop.

### Review checklist
- Labels: nothing that identifies is cut; the report does not claim a scan from paper.
- Emails: one address, the site's own; no remote content; markup in a name stays text; the text form is complete alone; no link in a log.
- No customer's phone number on a label or in an email; nothing from another company.
- Every word by §11, one name for one thing; points 1, 5, 9 and 10 of the 10/10 checklist of `visual-build.md` for each label and email.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-labels-mail <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-labels-mail blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
