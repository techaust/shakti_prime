# A button pressed before the page is ready sends nothing by its address

| | |
|---|---|
| Branch | `fix/fu-early-press` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): personal details in an address |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026, from `feat/vs-leads`' report; built on seat 8, Opus 5.6 at high, from 24-12-2026 |
| State | being built |
| Next step | try it in a browser first, then the build |

## Brief
**What was found, by reading:** a staff form built as `<form onSubmit>` has no `method`. When somebody presses Save before the page's scripts have arrived (a slow phone), the browser sends the form itself, as a plain page load, **with the name and the phone number in the address.** An address stands in the browser's history, in the server's log and in the referrer.

1. **Try it first,** in the built app with the scripts held back, on New lead, on a form in a dialog that the server draws, on the sign-in pages (they have their own way, `use-checked-form.ts`) and on a search box: what goes over the line, what the page then shows, what the log holds.
2. **No form ever sends what it holds by its address.** One rule for all, the smallest that holds it: every `<form>` of staff pages posts, or goes through one part of the kit that does. A search whose words belong in the address keeps them, and is named as such.
3. **The press is not lost without a word.** The page that was not ready either sends once it is, with what the boxes then hold (as the sign-in forms do), or stands as it was with everything typed, the button free. Decide by what the trial shows and say so; never a second record.
4. **What was typed and chosen before then counts,** as `feat/vs-leads` made it for its two forms: is that in one place that every form uses, or only there?
5. **A test over the source** that names a `<form>` which breaks the rule, so that a new one cannot come in, and one journey with the scripts held back: press, wait, one record, nothing personal in any address.

**Beside you:** every visual slice draws its forms anew on the frame's `FormPage` (`feat/vs-shell`). So the rule goes into the parts they share, and the source test lists what is still on the old pages with the branch that takes each away. Take `feat/vs-shell` in.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-early-press <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-early-press blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### The trial of point 1, 24-12-2026, seat 8

**It is so.** The production build of `main` with `feat/vs-shell`, Chromium, the script files held back by the test and let through later, made-up people. What the browser did:

| Page | Typed, then pressed before the scripts | What went over the line | What the page then showed |
|---|---|---|---|
| New lead | the company, the name, the mobile number; Save | `GET /leads/new?entityId=2&pipelineKey=&name=Kamla+Devi+Meena&phone=9829012345&accountType=&language=hinglish&…`, referrer `/leads/new` | the same page with every box empty, nothing saved and no word of it. The address stays in the address bar and in the history after the scripts are in |
| Customers, the search | a name; Enter | `GET /customers?q=Kamla+Devi+Meena`, referrer `/customers` | the whole list, the box empty: the page does not read `q` |
| Orders, the search | a name; Enter | `GET /orders?q=Kamla+Devi+Meena`, referrer `/orders` | the same |
| Settings, my profile, change my password | three phrases; Save | `POST /settings/profile`, multipart: nothing in the address | the page with "That password is not right": the server action's own form, which answers without scripts |
| Sign-in, forgotten password | the email; the button | nothing: React keeps the form (its `action` is a `javascript:` address, which the page's policy refuses too) | it waits and is sent once the page is ready, as `use-checked-form.ts` says |

- **The referrer:** `Referrer-Policy` is `strict-origin-when-cross-origin`, so what the page asks of our own site after that carries the whole address: 20 script files, 19 reads, the style sheet and the font each had the number in their referrer. Another site would get only our domain. *Leads* and then Back brought the address with the name and the number up again.
- **The log:** `next start` writes no line for an address, so the app's own log held neither the name nor the number (searched). A hosting's access log writes every address, and the new deployment has one.
- **How many:** 43 of the 132 staff pages have a form in the HTML the server sends an Executive (seven pages of single records were not reached); on 39 of them it has no `method`, so it goes by its address. A dialog is never among them: the kit's dialogs are drawn in the browser only, so nothing in one can be pressed early.
- **A plain post is no way out.** The same form posted as text gives the page again with every box empty and no word; posted as multipart, as a file box needs, the framework answers 400 and a bare line, "Invalid Server Actions request", in place of the page (500 when the browser hides where it comes from). So a form is not given `method="post"`: the press itself has to be held.
- **What was typed is lost in more places than the press.** The company chosen on New lead before the scripts went back to "Choose one" as they arrived, with no press at all. On sign-in an email typed early stays until the page draws itself again (a press that waits for the robot check does that), and then the box is empty: the state behind it never heard the typing.

### Early check, 24-12-2026, seat 8

**The rule: the press is held in the page itself, and no form has to do anything for it.** The first script of every staff page (`packages/ui/src/early-press.ts`, 1.3 kB, written into the HTML by `app/(bos)/layout.tsx` with the page's nonce) holds the press of a form that does not say how it is sent, and dims its button. When the kit's submit `Button` is ready (`FormReady`; `FormPage` has one too), the page hears what was typed and chosen before, and the button is pressed again, once, by the form's own checks. Three kinds go as they are: a server action's own post, a search that says `method="get"`, and a form React keeps.

- **Why not a post:** the trial. It loses what was typed without a word, or answers 400 in place of the page.
- **Why in the page and not in each form:** about 25 branches draw the forms anew. Not one form was changed here, and the policy (`csp.ts`) and the cross-site checks are as they were.
- **Point 3:** the press is sent, with what the boxes hold when the page is ready. Three presses and Enter before, and one after, are one record. A form that lacks something says so then, with everything typed still there.
- **Point 4:** it was in vs-leads' two forms only; it is now in that one script. Sign-in and the forgotten password, where React keeps the press, keep the early email with `useTypedEmail`.
- **Size:** in the page's scripts first, the same rule put nine pages over their limit. As the inline script every page is within its unchanged limit, most of them 0.1 kB larger.

**The trial again on the new code:** New lead sends nothing while the scripts are held, then one `POST /leads/new` from the address `/leads/new`, with every box as typed; the searches of Customers and Orders the same. The email stays on sign-in.

**The source test,** `apps/web/src/form-rules.test.ts`, reads every `.tsx` of the app and the kit. It names a form sent to an address or by its address, a bare post, a submit button that is not the kit's, a form with no submit button, and a dialog that is still `dynamic()`. Its lists on `main` of today (f5185a817):

| List | What stands in it |
|---|---|
| In the address on purpose | `inventory/reports/[report]`, `inventory/surplus`, an assistant's shadow report |
| No submit button | `calling/calling-parts.tsx`; feat/vs-leads gives it one |
| Still `dynamic()` | 49 files, each with the branch that takes it away |

fu-leave-cancel and fu-team-day brought no form or dialog that breaks a rule.

### 24-12-2026, the lead: one more point, of the same kind

**6. A question whose code is fetched at the press.** Seen in `feat/vs-returns` (its review, finding 3): with no signal, pressing a button whose dialog is fetched only then turns the whole page into "Something went wrong on our side", and *Try again* fails again at the next press. One part of the kit or one hook opens every such question: the page stays, the button says "The question did not open. Check your signal and try again.", and the next press fetches again. The source test of point 5 names a dialog fetched in any other way, with the list of who still does it by branch. One journey: signal off, press, signal on, press.

### 24-12-2026, the lead: a part that stands already

For point 6: `feat/vs-settings` has `components/companies/on-demand` (a dialog that cannot be fetched leaves the page standing and says so, in place of `next/dynamic`). Start from it, in a shared folder, and let the settings use the shared one.

### 24-12-2026, the lead: the early check is approved

The press held in the page, once for all forms and without a change to one of them, is the right answer, and lighter than any other. **Go on to done:** point 6 with the shared part, the list of the 49 with their branches, the journeys (scripts held back; signal off, press, signal on, press), and what the held button says to a screen reader. Two things to prove in the report: the script adds nothing to a page for a visitor who is not signed in, and it holds nothing back when scripts are off or broken for good (the button is free again after a while, with a sentence). It merges soon and before the areas, which then only take their files off the lists.

## Review
