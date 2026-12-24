# The shared parts the areas are missing (vs-kit-rows)

| | |
|---|---|
| Branch | `feat/vs-kit-rows` on GitHub, from `feat/vs-shell` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): shared parts of the screen, no data |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026, from the reports of ten areas |
| State | briefed |
| Next step | the parts, in the order below |

## Brief
Ten areas are drawn by now, and nearly every report says the same: what keeps a screen from 10 is a part of the kit. **Mend each once, here,** in `packages/ui`, `components/screens` and the page header, so that every area gains without a change of its own. This merges right after the menu and before the areas: their pictures are then made once. So it is short, and speed matters: what takes long is named and left.

**First the approved drawing** ([visual-build](visual-build.md) says where it stands): each part as it stands there, at 1440, 820 and 400 px. Then, in this order:

1. **A table on a phone is compact rows with lines,** as drawn, not a card for each row with every label (`PlainTable`, `DataGrid`, `CardList`): the name, one line under it, the figure or the state at the right, the row's button at its right or under it at full width. A column says whether it stands on a phone, and may have a shorter name there. Every page that uses these parts must stay right without a change; where a column's choice matters, name the page for its area.
2. **The last column keeps room for its button,** in the page and in a picture (`plain-table.tsx`, `e2e/support/snap.ts`).
3. **Text at twice its size at 400 px:** a label and its value stand under each other when they do not fit, dates and amounts never run past their card, and `StatusBadge` wraps.
4. **A box with its unit in it** (hours, metres, ₹, %), for `Field` and `NumberStepper`; the unit is read out with the label.
5. **What is pressed is large enough** (44 px, `docs/08-design-system.md`, principle 5): a name in a phone's list and a link beside a record are 22 and 19 px high today.
6. **A switch of two or three parts** (drawn on Messages and on Returns), by the keyboard as a group of choices; chips stand in for it today.
7. **The page's header:** the main button stands before More, as drawn; on a phone the way back stands as near the title as drawn.
8. **`ListBeside` at the drawn 264 and 300 px;** a place for a note in the form page's bar; `PageMore` with a `buttonRef`; an icon for the assistant and one for a PIN code.
9. **A choice drawn as cards** (Returns: where an item goes), if it takes under an hour on the radio list; otherwise name it.

**Measure:** no limit of `js-budget.json` moves; a list page gets lighter or stays. `DataGrid` should draw the table or the rows, not both, if that is possible without a jump on loading.
**Show each part** on `/design`, in light and dark, with its states, and a unit test for each rule above.
**Beside you:** `feat/vs-buying`, `feat/vs-customers`, `feat/vs-home-work`, `feat/vs-leads`, `feat/vs-prices`, `feat/vs-returns`, `feat/vs-stock` and `feat/vs-shell-panels` each changed a few files of `packages/ui`: look at those differences first (`git diff origin/feat/vs-shell...origin/<branch> -- packages/ui`), take a change that already does what a point asks, word for word, and say which. `feat/vs-shell-panels` owns what opens over the page and the phone's bar.
**Not here:** a link pressed with no signal (`fix/fu-two-tabs`), a question fetched at the press (`fix/fu-early-press`), rows ordered by hand (`feat/vs-settings-work` has them for its three forms).

The report names, for each point, the areas that gain and whether a page has to choose something. Ends with `report: vs-kit-rows done`.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-kit-rows <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-kit-rows blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 24-12-2026, the lead: five more, from Projects

10. **`snap.ts` leaves out what a closed fold holds:** a masked value inside one leaves stray strips in the picture.
11. **A date never breaks at its hyphen** ("24-" and "12-2026" on a phone): one place that draws dates holds them together, in lists, facts and text.
12. **The form page:** the gap between its title and a short line under it on a desktop. At 320 px the header's "…" stays beside the title, not under a long description; and a phone's bar never holds "…" alone.
13. **`WaitBand` has a role and a name** a screen reader can find it by.
14. **The money area's Undo** has no icon in the kit's table.

## Review
