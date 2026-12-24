# Labels and emails (vs-labels-mail), part B of the papers, labels and emails

| | |
|---|---|
| Branch | `feat/vs-labels-mail` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)), confirmed by the lead (`visual-borders.md` §2, *print*, 1 and 3) |
| Usage | the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted on seat 20 (lane 550), Opus 5.6 at high; the early check built on seat 5 (lane 700), Opus 5.6 at high; the rest on seat 5 (lane 752), Opus 5.6 at high; the review on seat 18 (lane 772) and its fixes on seat 19 (lane 796), Opus 5.6 at high |
| State | built, reviewed and fixed, its Linux pictures made and the three suites passed with #475 in; ready for the lead |
| Next step | the lead's integration; the migration is renumbered after `main`'s last. When `vs-public` is on `main` (it is), the journey of the wrong-password button asks for the box itself |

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

### 23-12-2026, seat 5 (lane 700): early check, the three labels and the invitation

**No paper was scanned.** Every reading below is `jsqr` on a picture drawn at 203 dpi and turned into black dots and nothing. The trial on the client's printer and stock stays row Q1 of the exit gate's actions. No email was sent: only the in-memory mailers ran.

**What was built**

| Point | What | Where |
|---|---|---|
| 11 | The three labels set by what their reader looks for: the serial number, the end of a bin's code, "2 of 5". Each kind has its own type and steps | `apps/web/src/print/label-fit.ts`, `label-template.ts` |
| 11 | The rule for a bin's large part, `binCodeParts()`: the last pieces, cut after the dashes, of up to five letters or figures; a piece is never cut | `label-fit.ts` |
| 11 | The code on the small labels at 18.5 mm: a module reads as 4.00 dots | `label-template.ts` |
| 12 | A letter written once and sent in two forms, `letterForms()`; `MailMessage.html`; SES sends both; the log mailers are unchanged | `apps/web/src/mail/letter.ts`, `ses-mailer.ts`, `packages/domain/src/ports/mailer.ts` |
| 12 | The greeting by first name, `firstName()` | `letter.ts` |
| 13 | The invitation, and the same letter without an inviter when the person asks again: who, companies, role, until when, signing in later, a link that stopped, an email not expected | `apps/web/src/auth/mail-copy.ts`, `create-auth.ts`, `mail.*` in `en.json` |
| 13 | The role in each company, one join more | `packages/domain/src/queries/admin/invitation.ts` |

Points 1 to 10 were taken out of this file in the first commit. Kept from them, because points 11 to 14 lean on it: the opening, the marks, the one read, three rows of "Beside the drawing", two open questions.

**The labels at 203 dpi**

| | Code read back | Dots to a module | Black dots in the outer half millimetre |
|---|---|---|---|
| Item: ordinary, longest, widest | yes, all | 4.00 | 0 |
| Bin: ordinary, longest, widest | yes, all | 4.00 | 0 |
| Package: ordinary, longest, widest | yes, all | 9.93 | 0 |

Seven more were drawn and looked at, near their real size and larger: the drawing's own item and bin, the audit's item, a bin "A1", a bin "QUARANTINE", a package with a long address and one the customer collects. All read back and nothing is cut. 500 labels print in 1.3 s (items), 1.2 s (bins) and 1.3 s (packages), warm, 500 pages each, inside the render route's 60 s.

The longest words are set very small: a serial of 100 letters at 4.5 to 5.4 pt, and a name of 120 with a place of 551 at 4.7 to 5.2 pt. An ordinary label has nothing under 6.5 pt. Whether the small ones can be read on thermal paper is for the trial.

**The pictures.** `labels.spec.ts` attaches each label's picture at 203 dpi to its run. To make them again, with no seed and no server, from `apps/web`: `E2E_EXTERNAL_APP=1 pnpm exec playwright test --project desktop-light --no-deps --ignore-snapshots labels.spec.ts -g "reads back"`; they are in the HTML report. `mail.spec.ts` opens the letter at 640, 400 and 320 px. No baseline was made or accepted.

**Pictures that change or are new** (for the prep, in the Linux image):
- Changed: `print-label-serial`, `print-label-bin`, `print-label-package`, and `design` (`admin.spec.ts`), in its three projects, which shows an item's label.
- New: `mail-invitation-640`, `mail-invitation-400`, `mail-invitation-four-companies-640`, `mail-invitation-four-companies-400`.

**The invitation, as text**

```
Subject: Vikram Shekhawat invited you to Shakti Prime

Shakti Prime

Neha, your sign-in is ready

Vikram Shekhawat invited you to Shakti Prime, the system used for the daily work of Shakti Supreme.

Your role is Tele-Caller (Lead Calling).

Choose your password:
https://shaktiprime.com/api/auth/reset-password/<the link>?callbackURL=%2Fset-password
This works once, for one day: until 24-12-2026 11:20 (India time).

When you sign in later
Open shaktiprime.com, press "Staff sign in", and use this email address and the password you chose.

If the link has stopped working
Open shaktiprime.com, press "Staff sign in", then "Forgot your password?", and type this email address. A new link comes to you.

If you did not expect this email
Ask Vikram Shekhawat. If you don't know them, you can ignore it.

Sent by Shakti Prime, the system of the Shakti group. Nobody reads replies to this address.
```

The letter says the same words in the same order, with the address behind one button of 48 px. It is about 4 KB and loads nothing. Looked at in light, in a dark mail program (it stays light), at 320 px with letters twice the size, and with a name of 47 letters and four companies with three roles: nothing passes the edge.

**Tests added or changed**
- `labels.test.ts`: the bin rule (10 codes), the order of the words, the largest part larger than the rest in every step, one long word on one line; the longest and widest cases kept.
- `mail/letter.test.ts` (new), `mail-copy.test.ts`, `ses-mailer.test.ts`: the same words and the same one address in both forms, an address elsewhere refused, markup kept as text, the tokens' light colours alone, both forms sent.
- `packages/domain/src/ports/mailer.test.ts` (new): no log prints the letter. `packages/domain/tests/queries/invitation.test.ts` (new): the role in each company, and refused without `admin.users.write`.
- Journeys: `labels.spec.ts` reads 12 labels back where it read 6; `print.spec.ts` also measures the ordinary labels and the code's side; `mail.spec.ts` (new).
- Changed because the words changed: the captions "Item code" and "Package" (now gone) in `labels.test.ts`, and the invitation's sentence in `apps/web/tests/actions.test.ts`.

**Checks**
- On the branch with `main` at 454de48a4 (its #466 and #467 included): `pnpm typecheck` 12 of 12; unit tests web 2,382 passed and 1 skipped, domain 4,302 passed; `copy-lint`, `format:check` and `pnpm build` pass; `js-budget` 137 pages within budget.
- `pnpm test:security` in full: db 3,639 passed; domain 2,892 passed; web 815 passed and 3 skipped (none this slice's).
- ESLint with no warning on `apps/web/src/print`, `src/mail`, `src/auth`, `apps/web/tests`, `apps/web/e2e`, and in `packages/domain` on `src/ports`, `src/queries/admin` and `tests/queries`.
- Journeys, desktop light, pictures not compared: the label tests of `print.spec.ts`, the read-back and the 500 labels of `labels.spec.ts`, and `mail.spec.ts`: 19 passed. In `labels.spec.ts` a serial's first label and its reprint pass too, printed by the worker and opened.
- **Two journeys of `labels.spec.ts` did not pass here:** "prints the bin labels of a hub" and "prints one bin's label from its row's menu". They stop before any label: `/inventory/hubs` does not open within a minute, because they ran on the database the security suite had just filled, with 199,636 bins in it. This slice changes nothing on that page. They are to be run on a fresh database at the prep; I have not seen them pass with the new labels.
- `check-doc-links.py` names one thing, not of this slice: `vs-kit.md` is linked from nowhere.

**Where this meets `fu-label-files`:** no file it owns was touched. It owns `apps/web/tests/label-render.test.ts`, which reads the page this template writes; it passes unchanged. Two files are changed by both, in lines apart: `en.json` (its two entries are not under `print.label` or `mail`), and section 7.4 of phase 3's design, if its second lane writes there (this slice changed the line "The label template").

**Beside the drawing**
- An ordinary item label keeps the caption "Serial number" and may take a third line for the item's name when there is room, so that "7.5 HP" is not cut. A longer label drops the caption first and then holds the name to two lines.
- The hub's code stays on a bin's label ("Hub JPR"), and "Deliver to" on a package's while there is room.
- A long serial prints whole, where the drawing shows its end (the brief's own rule).
- Every word on a label is in the text's colour. A thermal printer has no grey, so the grey words of today would print as loose dots.
- The letter keeps a line at its head and foot, and no picture of the mark.

**Decisions taken, for the lead to read**
1. "The same one address" is read as: one link in the letter, the same one in the text. The site's own name is written as words ("Open shaktiprime.com"), as drawn.
2. The drawn heading greets by name ("Neha, your sign-in is ready"), so there is no "Hello" line in a colleague's letter.
3. The text form says "the link", not "the button", in both forms, because the words are the same.
4. "Nobody reads replies to this address" is the drawing's. It is true only while `SES_FROM` is an address nobody reads: a line for the new deployment's checklist.
5. The two keys `print.label.item` and `print.label.package` are removed, since nothing prints them.

**For the next lane**
- The emails are eleven, not ten: `authenticatorCodeReused` came with SR1. I take it with the other notices.
- The wrong password's button cannot land on the box as the brief says: `safeReturnPath()` (`apps/web/src/session-gate.ts:121`) drops everything after `#` at the sign-in, so the person arrives at `/settings/profile`. The file is not this slice's. Either the lead gives that one line to a slice, or the letter says "open Change password on the page that opens".
- The widest package in `spike-documents.ts` (part A's) has names in ordinary letters, so "widest" equals "longest" for a package. I drew that case apart: a name of 120 and a place of 551, both in capitals. The name ends in "…" after its second line, everything else is whole and inside the label. A real firm and address in capitals print whole at 8 to 9 pt.

**Unfinished:** the nine other emails (password asked for, wrong password, the authenticator reset, the five notices of a change, the purchase order), their pictures, and point 14, which waits for `vs-public`.

**Skills loaded:** none; the brief names none.

### 23-12-2026, seat 5 (lane 752): done, the eleven emails

**No paper was scanned and no email was sent:** only the in-memory and console mailers ran. The early check above stands as written; this is what came after it.

**The eleven emails,** each in both forms, from one `letterForms()`:

| # | Email | Subject | Heading | Button |
|---|---|---|---|---|
| 1 | Invitation (lane 700) | "{inviter} invited you to Shakti Prime" | "Neha, your sign-in is ready" | Choose your password |
| 2 | Sign-in link without an inviter (lane 700) | "Your Shakti Prime sign-in" | the same | Choose your password |
| 3 | New password asked for | "Choose a new Shakti Prime password" | "Neha, choose a new password" | Choose a new password |
| 4 | Wrong password | "Someone typed a wrong password for your Shakti Prime account" | "Neha, was this you?" | Change my password |
| 5 | Authenticator reset by an Executive | "Your Shakti Prime authenticator app was reset" | "Neha, your authenticator app was reset" | none |
| 6 | Password changed | "Your Shakti Prime password was changed" | "Neha, your password was changed" | none |
| 7 | New password chosen from a link | "A new Shakti Prime password was chosen from a link" | "Neha, a new password was chosen from a link" | none |
| 8 | Authenticator set up | "An authenticator app was set up for Shakti Prime" | "Neha, an authenticator app was set up" | none |
| 9 | New backup codes | "New Shakti Prime backup codes were made" | "Neha, new backup codes were made" | none |
| 10 | Authenticator code used twice | "A Shakti Prime authenticator code was used twice" | "Neha, an authenticator code was used twice" | none |
| 11 | Purchase order to a vendor | "Purchase order {number} from {company}" | "Purchase order {number}" | none |

- **3** says when it was asked for, until when the link works, that only the newest works, what to do when it has stopped, and that it can be ignored.
- **4** gives the time of the last try. The button is one address, `/sign-in?returnTo=%2Fsettings%2Fprofile%23change-password`. It goes by the sign-in because a browser never tells the site what follows a `#`; a person signed in already is passed on. It never says "Nobody got in".
- **5 to 10** give the time in India and what to do, with no link, code or secret ([SECURITY](../../07-security.md)). 6 says "by someone who was signed in to it", 7 "with a link sent to this email address". 5 had no time before.
- **11** is on the company's name, with no "Shakti Prime" in it, no total and no rate. It asks for a reply only when one reaches the sender: without the sender's address a reply would go to the address nobody reads.
- In the letter a date or a paper's number is never broken at a dash; in the text form a mail program breaks its own lines.

**Where:** `apps/web/src/auth/mail-copy.ts`, `src/auth/create-auth.ts` (the calls that send 3 and 4), `src/mail/letter.ts` (a signature, whole numbers), `src/mail/purchase-order-letter.ts` (new), `src/workers/procurement-mail.ts`, the group `mail` of `en.json`; and in [DEPLOY](../../runbooks/deploy.md#1-before-the-first-deploy-once-per-environment), beside `SES_FROM`, that the address is one nobody reads.

**Point 14, the words of the screens.** Read against `feat/vs-public` at 3c88bccac and `feat/vs-shell` at 4c5742eee:
- The emails take "Staff sign in" (`app.staffSignIn`), "Forgot your password?" (`auth.signIn.forgot`) and "Change password" (`shell.changePassword`) from the screens' own keys. All three are the same on `main` and on both branches, so no key and no test here depends on words that are only on a branch.
- `vs-public`'s page "Check your email" names the subjects of emails 2 and 3 by their keys, `mail.setPassword.subject` and `mail.resetPassword.subject`. Both keys stay and their words are unchanged.
- "Your account" is no longer named: `vs-shell` makes that key "Your account:" and moves the menu. The email says "open the menu of your account", true before and after.

**What waits for `vs-public` on `main`: one thing.** `safeReturnPath()` still drops what follows the `#` there, so today the button lands on the person's page and not on the box; the email's words ("The box to change it is on the page that opens") are true both ways. Its fix round hands on the path, query and fragment. Then the journey "leads through the sign-in to the page where the password is changed" (`e2e/mail.spec.ts`) gains `url.hash === '#change-password'` and that the box is in view, after both ways in. No unit test changes: that the email's address holds the fragment is tested now.

**Tests**
- `mail-copy.test.ts`: 3, 4 and 5 word for word; 6 to 10 each by subject, heading, time and what to do, told apart by subject and by heading; every email's two forms the same letter. `letter.test.ts`: a signature, whole numbers, a button without a site refused. `procurement-mail.test.ts`: 11 word for word, and no reply asked where none would arrive.
- Changed because the words changed: five assertions of `apps/web/tests/auth.test.ts` and one of `actions.test.ts`. None was loosened.
- Journeys: `mail.spec.ts` opens 13 letters (all but 2, which differs from 1 only in words) at 640, 400 and 320 px, with letters twice the size, with axe; and presses the wrong password's button for a person signed out, then signed in.

**Looked at:** every email at 640 and 400 px, in light and in a dark mail program, at 320 px, and as text only; a name of 47 letters in 1, 4 and 11; four companies in 1. Nothing passes the edge.

**Pictures for the prep** (no baseline was made or accepted). I read "their pictures" as the brief's: three emails at two widths, and not one for each of the eleven. New:
- `mail-invitation-640`, `-400`; `mail-invitation-four-companies-640`, `-400`;
- `mail-wrong-password-640`, `-400`; `mail-purchase-order-640`, `-400`.
- The label pictures are named in the report above.

**Checks,** with `main` at e5d2ea37d (#472, vs-shared, taken in by a merge commit; its migrations end at 0446):
- `pnpm typecheck` 12 of 12; unit tests web 2,795 passed and 1 skipped, domain 4,402 passed; `copy-lint`, `format:check` and `pnpm build` pass; `js-budget` 137 pages within budget; ESLint with no warning on `apps/web/src/print`, `src/mail`, `src/auth`, `src/workers`, `apps/web/tests`, `apps/web/e2e`, and in `packages/domain` on `src/ports`, `src/queries/admin` and `tests/queries`.
- **The two bin journeys that failed in the first lane pass** on the fresh database, before any suite filled it: the whole of `labels.spec.ts`, 24 passed. After `main` came in: `mail`, `labels`, `print` and `public.spec.ts`, desktop light, pictures not compared, 80 passed.
- `main` brought a rule that reads `src/` for classes no token makes; it took the token's name `accent-fg` in `letter.ts` for a class. The rule is as it was; the letter now asks for the colour by its ground. The picture of email 4 is the same to the byte at both widths; unit tests, typecheck, lint and `mail.spec.ts` (47 passed) were run again after it.
- **`pnpm test:security` did not come out clean: three tests failed, of which none reads anything of this slice.** db 3,846 passed and 1 failed; domain 3,080 passed and 2 failed; web 831 passed and 3 skipped. The run stopped at the db's failure, so I ran the domain and web suites by themselves after it. The cause is the order I was given: the journeys first and the suites after them on the same database, where CI gives each its own. Both rows were read in the database:
  - `alert-counts.test.ts` ("counts failed and waiting rows…") adds a setting of the Caller Co-pilot for company 3, and the journeys' seed had put one there (`e2e/setup/seed.ts`): `agent_configs_scope_unique`.
  - `attendance-review.test.ts` ("reads the caller's own month…", "a team lead reads their team…") expects 06-10-2026 to be a working day of company 2, and the journeys' seed had made it the "Salary sheet journeys holiday" (`e2e/setup/salary-sheet.ts`).
  - I have not seen these three pass on this branch as it is now: that takes a database without the journeys' seed. I removed no row and changed no test. The lines of db and domain that this slice changes are the mailer's port and the invitation's read, whose tests pass.
- `check-doc-links.py` names one thing, not of this slice: `vs-kit.md` is linked from nowhere.

**Decisions taken, for the lead to read**
1. Email 4's subject is the drawing's, "Someone typed a wrong password…", in place of "Someone tried to sign in…".
2. Emails 3 and 5 to 10 say "tell your manager", as today (the brief's own table).
3. `twoFactorResetMail()` takes the time by itself when none is given, so that `actions/admin.ts`, which is not this slice's, did not change.
4. A vendor's person is greeted by the whole recorded name ("Hello Sales desk,"); a first name would make "Sales" of it.

**Unfinished:** the two lines of the journey above; the three tests above on a database of their own (CI, or the prep); the paper trial (row Q1).

**Skills loaded:** none; the brief names none.

### 24-12-2026, seat 19 (lane 796): the fixes, ready for the pictures

**No paper was scanned and no email was sent.** All five findings are fixed as the lead answered them. Each has a unit test that was run before its fix and seen to fail. Two tests on the database were added with the fixes and never ran without them: `auth.test.ts` (M1) and `dispatch.test.ts` (L2).

| # | What changed | Where | Its test, and how it failed before |
|---|---|---|---|
| M1 | The letter says what happened, that it may have been the reader, and the one thing to do, change the password. The note under the button says what to press when the reader cannot sign in. "There is nothing to do" is gone from this letter alone | `mail.signInAttempts` in `en.json`, `src/auth/mail-copy.ts` | `mail-copy.test.ts`: the letter word for word; no wait is longer than the hour it names. Both failed ("to contain 'try again in an hour'"). `apps/web/tests/auth.test.ts`: a locked person still gets a link, and the new password works from another place |
| M2 | A label's words and code are pure black `#000000` on white, `labelColors` in `packages/tokens`. `qrSvg()` takes the colours to draw with; without them it draws as before, so **no other paper changes** | `packages/tokens/src/tokens.ts`, `src/print/qr.ts`, `label-template.ts` | `labels.test.ts` and `labels.spec.ts` read each code as a driver that turns shades into dots prints it. With the old ink 13 of 13 labels were not read; with the new one all are |
| M3 | Every message names its sender (`fromName`, required, so a new email cannot forget it): Shakti Prime for the ten, the company's own registered name for the order. `senderOf()` writes it before the address of `SES_FROM` | `packages/domain/src/ports/mailer.ts`, `src/mail/ses-mailer.ts`, `purchase-order-letter.ts`, `src/auth/mail-copy.ts`; DEPLOY §1 | `ses-mailer.test.ts`: the sender whole, eight names that try to add a line or an address, and encoded names; `mail-copy.test.ts` and `procurement-mail.test.ts`: whose name each has. All failed (`undefined`, or no `senderOf`) |
| L1 | A first word that ends in a full stop is no greeting: "Md. Irfan", "Dr. A K Meena", "Smt. Kavita Devi" are greeted whole | `firstName()` in `src/mail/letter.ts` | `letter.test.ts`: four new names failed. "Md Irfan" without the stop is still "Md" |
| L2 | On a package's label a hub's name that may be cut has the hub's code whole beside it, or under it where the code is long | `label-fit.ts`, `label-template.ts`, `PackageLabelDto`, and the migration `vs_labels_mail_hub_code_rls` | `labels.test.ts`: failed (no code on the label). `dispatch.test.ts` reads the code from the database |

**The wrong-password email now,** from the message on:

```
A wrong password was typed several times for your Shakti Prime account. The last time was on 30-11-2026 03:10 (India time). It may have been you.

Change my password:
<the same address as before>
Once you are signed in, this opens the page where you change it. If you cannot sign in, press "Forgot your password?" on the sign-in page and type this email address.

If it was you
If you know your password, you can keep it. If you are asked to wait when you sign in, try again in an hour.

If it was not you
Change your password now, and tell your manager today.
```

**The sender's name.** Quotes, backslashes, line breaks and control letters are taken out; letters outside ASCII are encoded in words of at most 75 letters, none cut in two; a name that looks like an encoded word is encoded itself; a name with nothing left gives the address alone. The role's `ses:FromAddress` condition (`infra/aws/app.yaml`) compares the address; the name has a key of its own, `ses:FromDisplayName`, which our policy does not name. So it still matches. This is by reading AWS's list of keys as I know it: only a real send proves it, and none was made. No file of `infra` was touched.

**The migration, which the lead may not expect.** The worker's read did not hold a package's hub code, so L2 needs it. `app.labels_for_print()` is written again from `main`'s latest version (0425) with one line more, `hubCode`; its permission, companies and grants are the same. There is no new list or search, so no `EXPLAIN`.

**`main` was taken in twice:** #474 first, as ordered; then #475, which merged meanwhile and had taken the same migration number. The slice's one migration is now 0455.

**Checks**

- **At 5f2c835a4, with #475 in:** `pnpm typecheck` 12 of 12; unit tests web 2,851 passed and 1 skipped, domain 4,426, contracts 382, tokens 209, db 240 passed; ESLint with no warning on each folder touched; `format:check` and `copy-lint` pass; `pnpm build` passes; `js-budget` within budget. The build in the worktree is this commit's; only this file changed after it.
- **At e4182963a, with #474 in, on the slot's fresh database:** the security suites whole: db 3,880 passed; domain 3,148 passed; web 851 passed, 3 skipped (none this slice's) and 1 failed (below). At 130e8aab4 that file, `auth` and `purchase-order-render` again: 74 passed.
- **At 5b718d31f, on a real build:** `mail.spec.ts` and `print.spec.ts` whole, desktop light, pictures not compared, 66 passed, none by a second try. The read-back and the 500 labels of `labels.spec.ts`: 2 passed. All 13 labels looked at: nothing is cut but a name.
- `check-doc-links.py` names one thing, not of this slice: a link in `fu-label-files.md`.

**Runs that failed, and why**
- `label-render.test.ts` (1 of the web suite): it looked for a label's code in the old ink. It now names the label's own; run again it passes.
- `data-docs.test.ts` (1 of the db's unit tests): `docs/data` was not made again after the migration. It is now.

**Assumptions, for the lead**
1. The button of the wrong-password email stays as the brief has it. Its page is the sign-in, where "Forgot your password?" stands too, so one button serves both readers.
2. A new password does not end the wait of the place the wrong ones came from; the email says so by "try again in an hour". Whether it should is a rule of the sign-in, not of this slice.
3. The order goes out under the company's registered name, the same as in its letter.
4. The brief would take the company beside the hub on a package's label "when that function next changes". It changed now, for the code alone; I did not add the company, since nobody asked for it.
5. `SES_FROM` must be an address alone. DEPLOY says so; nothing checks it at start.

**Pictures to be made** (none was made or accepted here): `print-label-serial`, `print-label-bin`, `print-label-package`; `design` in its three projects; new, `mail-invitation`, `mail-invitation-four-companies`, `mail-wrong-password` and `mail-purchase-order`, each at 640 and 400.

**Not run:** the db, domain and web suites on the tree with #475. The slot's database already holds this slice's migration, which is newer than #475's three, and the migrator skips older ones; it takes a fresh database. Also not run: the dark and phone projects, the bin journeys of `labels.spec.ts` (the suites had filled the database), a real printer, a real mail program, paper.

**Skills loaded:** none; the brief names none.

### 24-12-2026, seat 19 (lane 796): the pictures and the suites

Run by the seat's own session on the tree of `2497bd147`, which holds #475. After it only the pictures and this file changed.

**Pictures,** `labels`, `print`, `mail` and `admin.spec.ts` in the Linux image, each project on a fresh database of its own, first with `--update-snapshots=changed`, then compared again on another fresh one:

| Project | Made | Compared again |
|---|---|---|
| desktop-light | 77 passed | 77 passed |
| desktop-dark | 30 passed, 47 skipped | 30 passed, 47 skipped |
| phone | 30 passed, 47 skipped | 30 passed, 47 skipped |

- The skipped are the paper and letter specs, which are drawn in light alone.
- **11 files, each opened** (`6e88b3460`). Changed: `print-label-serial`, `print-label-bin` and `print-label-package`, the new layout in pure black. New: `mail-invitation`, `mail-invitation-four-companies`, `mail-wrong-password` and `mail-purchase-order`, each at 640 and 400. Nothing is cut in any of them.
- `design` of `admin.spec.ts` did not change, though the list above expected it to.
- On the package's label the customer's name breaks after its first word ("Ramesh", then "Kumar Meena"). It reads well.

**Security suites** on `6e88b3460`, each on a fresh database of its own, as CI has it: db 3,898 passed in 120 files; domain 3,304 passed in 202; web 859 passed and 3 skipped in 77. None failed.

**Not run:** the journeys of the other specs, any real printer, paper or mail program. No email was sent.

## Review

### 23-12-2026, seat 18 (lane 772): the review, Opus 5.6 at high

**Nothing critical or high: no finding here blocks the merge.** Three medium, two low. M1 and L1 are small and best taken in a fix round; M2 and M3 touch what this slice shares, so the lead says who takes them. Read at 5430622b9. The branch merges with `main` at e3b147768 (#474) without a conflict.

| # | Severity | Where | What is wrong, and how it fails | Evidence | Fix |
|---|---|---|---|---|---|
| M1 | Medium | `apps/web/messages/en.json`, `mail.signInAttempts.note` and `mail.ifYou.how`; `apps/web/src/auth/mail-copy.ts:226-243` | **Two sentences of the wrong-password letter are untrue when it arrives.** It goes out at every tenth wrong password since the last sign-in. A person who typed those ten from one address is then locked out there for 32 minutes and has most likely forgotten the password. They read "If it was you: There is nothing to do." The button does not help them: it says "Sign in first", the sign-in answers "Too many attempts", and the box it leads to asks for the current password. A colleague's or a stranger's tries from the same office address lock the owner in that office too. At the fiftieth in an hour the account is refused from every address until that hour ends. `main` and the drawing say "nothing to do" as well; the button and "Sign in first" are new here. | Confirmed: `createSignInGuard()` run through ten failures from one address gives the notice at the tenth, then "locked for 32 min" there, and lets another address through (`packages/domain/src/auth/lockout.ts:17-22`); `currentPassword` in `actions/auth.ts:252` | Words of its own in place of `ifYou.how`, for example: "If you have forgotten it, choose a new one with "{forgot}" on the sign-in page." And after "Sign in first.": "If the page asks you to wait, try again in an hour." (the longest wait is one hour) |
| M2 | Medium | `apps/web/src/print/label-template.ts:67-68`, the comment and `.label`; `print/qr.ts:29` | **A label's ink is not black.** The comment says that every word is in the text's own colour because a thermal printer has no grey. That colour is `#1D1D21`, and the code's modules have it too. A printer driver that turns shades into dots leaves white specks inside every letter and module. The tests cannot see it: they turn everything under half brightness black before they read the code. The same ink is on `main`; what this slice adds is the claim, and modules a third smaller by area. | The colour: confirmed, `rgb(29, 29, 33)` in every part. The effect: shown on a drawing, plausible on a printer, whose model is not named. With error diffusion at 203 dpi, 6 to 9 % of the ink's dots turn white and `jsqr` reads none of the three kinds. The same labels in pure black all read. With the dots blurred as a camera sees them, the item and the bin read and the package does not | Pure black for a label's words and its code, by a named print colour, and a case in `labels.spec.ts` that reads a dithered picture. `qr.ts` is shared with part A: the lead gives it to one slice. Until then, a line in row Q1 of the exit gate's actions: the driver set to black and white, not to shades |
| M3 | Medium | `apps/web/src/mail/ses-mailer.ts:23`; `docs/runbooks/deploy.md:126` | **The sender has an address and no name.** `FromEmailAddress` is `SES_FROM` as it stands, which the runbooks set to a bare `no-reply` address, so an inbox shows "no-reply" for all eleven. The drawing shows "Shakti Prime" there, and the difference is not named in the report. It matters most for the purchase order: its letter and subject are in the company's name (point 13, F28), but the line a vendor reads first names no company, on an address of Shakti Prime's. A vendor may take it for junk. | Confirmed by reading the mailer, its test, `auth/deps.ts:240` and `files-setup.md` §7. How each mail program shows it: plausible | An optional sender's name on `MailMessage`, "Shakti Prime" for the ten and the company for the order, written as a quoted name before the address (quotes, backslashes and line breaks taken out, other letters encoded). Check then that the role's `ses:FromAddress` condition (`infra/aws/app.yaml:233`) still matches. The address stays |
| L1 | Low | `apps/web/src/mail/letter.ts:33-37`, `firstName()` | **A short form before a name is taken for the name.** "Md. Irfan" gets "Md., your password was changed"; "Dr. A K Meena" gets "Dr.,"; "Smt. Kavita Devi" gets "Smt.,". The first is a common way to write a name here. | Confirmed, run | Greet by the whole name when the first word ends in a full stop: one alternative more in the pattern, `^\p{L}+\.$`, and its cases |
| L2 | Low | `apps/web/src/print/label-template.ts`, `.over`, on a package's label | **A long hub's name ends in "…", with no hub code beside it.** "Shakti Motor Pumps, second godown…" prints "Shakti Motor Pumps, second g…", so two hubs that begin alike look the same. The brief says nothing that identifies is cut. A bin's label has the hub's code; the challan number and the code still find a package. As on `main`. | Confirmed, drawn | Let the hub's name take two lines on the package's label, or shrink before it is cut. A follow-up will do |

**Known and waiting, not a finding:** the wrong-password button lands on the person's page, not on the box, until `vs-public` is on `main`. I read `safeReturnAddress()` on that branch (ec3f338bf): it hands the fragment on, and the letter's words are true both ways. The two lines the report promises for `mail.spec.ts` are still to be added.

**Labels, looked at.** I drew 29, each at 203 dpi in black and white, beside the drawing: the ordinary, longest and widest of each kind, and real shapes between them (a serial of 23, "RACK-12-SHELF-04-B", "QUARANTINE", "A1", codes with strokes, dots and spaces, a shop with a long address, a collection, "999 of 1000", capitals throughout).
- All 29 codes read back. The page is 400 × 201 and 799 × 400 dots, the paper's own size.
- No serial, item code, bin code, challan number or place is cut in any of them.
- One case leaves the paper: a package whose name and place are all the letter W, 671 of them, has its hub and challan number on the very edge. No real address is like that; the same length in ordinary capitals fits.
- At arm's length "S01", "04-B" and "2 of 5" read first, as drawn (30, 26 and 28 pt).
- An ordinary label has nothing under 6.5 pt. A shop with a full address prints its place at 8 pt. The longest the contracts allow are at 4 to 5 pt, which only the paper trial can judge.
- **Beside the drawing:** the differences are named in the report, with their reasons, and I agree with each.

**Letters, looked at.** All eleven, and four more (a name of 41 letters in one word with four companies, markup in every name, one role in four companies, an order with no reply address), at 640 px, as text alone, in a dark program's inverted colours, and at 320 px with letters twice the size.
- Nothing passes the edge, nothing is loaded, and no page asks the network for anything.
- One address in each of the four with a button, on our own site, the same in the text; none in the other seven.
- Markup in a name stays text in the letter, and there is still one link.
- The text form is complete alone.
- **Each sentence against the code:** true for the other ten. One day and one hour are the links' own limits; only the newest link works; a changed password signs out every other device, website and phones (`revokeOtherSessions: true`, `signOutEverywhere`); a reset ends all of them; the second use of a code is refused; "Staff sign in", "Forgot your password?" and "Change password" are the screens' own keys on `main`, `vs-public` and `vs-shell`.
- **No log keeps a link:** the hosted log mailer writes the person and the subject alone, a failed send logs its kind and the error, and `consoleMailer` prints the text on a developer's machine, as before.
- The order's letter has no rate, no total and no "Shakti Prime", and asks for a reply only when one reaches the sender. M3 is about the line above it.

**The ten points,** where they speak of paper and words

| Point | Labels | Letters |
|---|---|---|
| 1. Tokens and shared parts | 9: the papers' builder and tokens; the ink (M2) | 10: the tokens' light values, one builder for eleven |
| 2. One layout of its kind | 10 | 10 |
| 3. One main action, nothing serious on one press | does not apply | 10: one button or none |
| 4. The way there and back | does not apply | 9: the button stops at the page until `vs-public` |
| 5. Plain words | 10 | 8: M1, L1 |
| 6. Readable by everyone | 9: the longest at 4 to 5 pt, for the trial | 10: axe clean, 320 px, twice the size, a 48 px button |
| 7. Weight | 10 | 10: 2 to 5 KB |
| 8. A journey, and pictures looked at | 9: the pictures wait for the prep; no paper scanned, and the report says so | 9: the pictures wait for the prep |
| 9. Beside the drawing | 10 | 8: the sender's name is not named (M3) |
| 10. The critique | 9: M2 and the trial keep it from 10 | 8: M1 and M3 keep it from 9 |

Point 10 asks for 9 or more. The letters reach it with M1 mended and M3 mended or accepted by the lead.

**Also sound**
- The invitation's read runs with the caller's own rights and is refused without `admin.users.write`; one role for each company is a constraint of the table, so dropping `selectDistinct` repeats nothing.
- The assertions changed in `auth.test.ts` and `actions.test.ts` say the new words and ask no less. No test is skipped, no limit raised.
- `phase3.md`, `04-architecture.md` and `deploy.md` match the code. No file of another slice was touched.

**What I ran,** through the lock, on the slot's fresh database (54332), in this order
- Unit tests: web `src/print`, `src/mail`, `src/auth` and the order's mailer, 268 passed; domain `src/ports` and `src/auth`, 70 passed.
- **The three tests that failed for the builder pass on a fresh database:** `alert-counts` and `attendance-review` of the db suite (26 passed), and `invitation` with both `attendance-review` files of the domain suite (27 passed). The builder's reading of the cause holds.
- Web on Postgres: `auth`, `actions` and `label-render`, 104 passed.
- `pnpm build` passes. Then the journeys' seed, and `mail`, `labels` and `print.spec.ts` whole, desktop light, pictures not compared: 71 passed, none by a second try. They signed in: both bin journeys and the wrong-password button's among them.
- `copy-lint` and Prettier on the slice's folders pass. `check-doc-links.py` names `vs-kit.md` alone, not of this slice.

**What I did not run or could not check:** the security suite in full, typecheck, ESLint and `js-budget` (the builder's results stand, and CI runs them); the dark and phone projects (labels and letters are light only, drawn once); the pictures against baselines, which the prep makes; any real mail program, any real printer, any paper. No email was sent.

### 24-12-2026, seat 1 (lane 827): check of the fixes

**May it merge: yes, with or after `vs-public`.** All five findings are closed. Two new ones, both low, and neither blocks. Opus 5.6 at high.

Read at 5486c1e2f. Taken as the slice's own since the first review: 6d95c7b77 (the fixes), e4182963a, 5b718d31f, 130e8aab4, 6e88b3460 (the pictures), da1b107c0, and in the merge e8cc57343 the migration's new number and four lines of `mail.spec.ts`. The rest of the branch is `fu-customers-across` with what it carries (`vs-public`, `fu-teams`) and was not reviewed. Since dd7758486 the slice's code, its words and the migration's SQL are the same.

**No paper was scanned and no email was sent.** The journeys that sign in did not run here.

| # | State | Evidence |
|---|---|---|
| M1 | **Closed** | The false "There is nothing to do" is gone from this letter (`mail.signInAttempts`, `mail-copy.ts:227-252`). A locked person still gets a link by "Forgot your password?" and the new password signs in from another place: `apps/web/tests/auth.test.ts`, run on Postgres. No wait passes the hour the letter names: both the pair's wait and the account's hour end at 3,600 seconds (`lockout.ts:7`, `:144`). With the old words put back 1 test fails, without `ifYouHow` 2. What is left is N1 |
| M2 | **Closed** | Ink `#000000` on `#FFFFFF`, words and code (`tokens.ts:127`, `label-template.ts`). With the old ink put back, a driver that turns shades into dots gave no readable code on any of 19 labels; with the new one all 19 read. One unit test fails without it |
| M3 | **Closed** | `senderOf()` (`ses-mailer.ts:36-46`). 24 names, below. Without the name 2 tests fail, without the quotes' removal 4, with Shakti Prime's name on an order 2 |
| L1 | **Closed** | "Md. Asha Madeup" is greeted whole in all ten letters to staff. Without the fix 6 tests fail |
| L2 | **Closed** | The hub's code is whole on every package label whose hub's name may be cut, beside it or under it (`label-template.ts`, `label-fit.ts`). Two hubs that both print "Jaipur godown, secon…" now end in JPR-02 and JPR-03. Without the code 1 test fails; with `main`'s function put back in the database 2 tests of `dispatch.test.ts` fail |

Each undone fix was put back by `git checkout`, and the function from the slice's own file; its text in the database is again the same to the letter.

**New findings**

| # | Severity | Where | What is wrong, and how it fails | Fix |
|---|---|---|---|---|
| N1 | Low, confirmed | `en.json`, `mail.signInAttempts.ifYouHow`; the letter "a new password was chosen from a link" | **The wait is explained only under "If it was you", and only in this letter.** A stranger or a colleague types ten wrong passwords from the same office. The owner reads "If it was not you: Change your password now", does so by "Forgot your password?", and the sign-in in that office still answers "Too many attempts. Please wait a while" for up to an hour, with the right new password (`auth.test.ts` shows it). The email that came meanwhile says "If it was you: There is nothing to do". The same person who did type them is told of the wait, but not that a new password does not end it. Nobody is kept out for longer and the screen does say to wait, so it is a worry and not a wall | Move the sentence to the note under the button, which both readers read: "If you are asked to wait, try again in an hour, with a new password too." One key, and the test's words. The page "Your password is saved", with "You are ready to sign in", is `vs-public`'s and has the same gap |
| N2 | Low, confirmed | the header of this file, "Next step"; `apps/web/e2e/mail.spec.ts:193-201` | **`vs-public` is not on `main`**, though the header says "(it is)": `main` is at 740c52083 (#478), and its `safeReturnAddress()` still drops what follows the `#`. The journey now asks for `#change-password`. On this branch the code hands it on; put on `main` without `vs-public`, the journey waits for that address and fails | Correct the header, and merge this slice with `vs-public` or after it |

**The letters, read as a person who is locked out**
- All eleven were rendered with made-up names. In each the two forms hold the same words and the same address, nothing is loaded from outside, and there is one button or none.
- Letter 4 (wrong password) says what happened, one thing to do, and what to press when the sign-in does not let the person in. Its button opens the sign-in page, where "Forgot your password?" stands too. The text form is complete alone.
- The claims hold against the code: letter 4 goes out at each tenth wrong password since the last full sign-in within a day, never to a suspended account; the link for a new password works for an hour and an invited person's for a day, once, and only the newest; asking for a link does not go through the lockout, so it works while a person is locked out.
- Letters 1, 2, 3, 5, 6, 8, 9, 10 and 11: every sentence is true when it arrives. Letter 7 is N1.

**The labels, at 203 dpi, pure black and white with nothing between**
- 19 labels: item, bin and package, each ordinary, longest and widest, and ten more packages (long hub names with codes of 5 to 20 letters, a collection, "999 of 1000").
- All 19 codes read back, and 0 of the 841 modules is wrong in each. Nothing stands in the outer half millimetre.
- I looked at each. Every number, code, address and customer's name is whole. Only an item's name and a hub's name end in "…". The longest words are thin at that size but not broken; whether they can be read on thermal paper is for the trial, row Q1.

**The sender's name**
- Tried through `purchaseOrderLetter()` and `sesMailer()` with a client that sends nothing, then read by Python's mail parser: a line feed, a carriage return, both, quotes, a backslash, a comma, angle brackets, a second address with and without a quote, Hindi, accents, emoji, half a letter, control letters, a name written as an encoded word, 560 letters, 600 letters of Hindi, and nothing.
- Each gave one From with the address of `SES_FROM`, on one line of plain ASCII, with no defect and no header added. An encoded word is 72 letters at most.
- **Who can set it:** nobody in the app. It is `entities.legal_name`, which `org.entity.update` does not change (`update-entity.ts:18-30`); it comes from the seed or the database's owner. Not tried: how long a name SES takes.

**The worker's function** `app.labels_for_print()`
- Compared with `main` as fetched at the start (4ca005c5c) and again at the end (740c52083, #478): only 0242 and 0425 write it there, and 0425 is the latest. The slice's text differs from it by one line, `'hubCode', fw.code`.
- The permission, the check for a company in the request, `p.entity_id = any (app.entity_ids())`, the 500 limit and `search_path = ''` stand. In the database it is executable by `app_user` and `app_reader` alone.
- The new code is that of the hub the package leaves from, whose name the label already had, and the row is still one of the request's companies. The journal's times rise to 0459. The number and time must be checked again when it moves onto `main`.

**What I ran**
- Unit tests: mail, print, auth, the order's mailer and the journeys' mail reader, 293 passed; ten runs with a fix undone, each failed as it should.
- On Postgres: `auth` and `label-render`, 65 passed; `dispatch`, `labels` and `invitation`, 51 passed.
- In a browser, no server: the read-back of `labels.spec.ts` and all letters of `mail.spec.ts` at 640, 400 and 320 px with axe, passed with pictures not compared. The baselines of the four kept letters do not match in this VM, which has the Inter font where the Linux image has not; I opened the wrong-password one at 400 px and it is right.
- The web app's typecheck and `copy-lint` pass. `check-doc-links.py` names one link, in `fu-label-files.md`, not of this slice.

**Not run**
- `mail.spec.ts`, "leads through the sign-in to the page where the password is changed": it signs in. Read only; it asks for the page, the `#` and the heading, both ways.
- `labels.spec.ts`: the two bin journeys and the serial's; `print.spec.ts` whole (its pages come from the journeys' seed). Its label checks were made by my own script instead.
- The security suite whole, `pnpm build`, ESLint, the dark and phone projects, the pictures in the Linux image; a real printer, paper, mail program or send.
