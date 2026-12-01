# The menu out of the shared pages' JavaScript (tooling)

| | |
|---|---|
| Branch | `fix/shell-menu-budget` on GitHub, from `main` `825793f6` |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (the push of 01-12 to 07-12-2026) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): which menu entries a person sees follows their permissions |
| Usage | briefed at lead 5h 0 %, wk 42 %, 01-12-2026 14:40 UTC |
| State | briefed |
| Next step | build (seat 4), review (seat 2) |

## Brief
Every menu entry a slice adds raises the first-load JavaScript of every staff page, because the client shell (`apps/web/src/components/shell/app-shell.tsx`, `'use client'`) imports `NAV_ITEMS` from `apps/web/src/nav.ts`: the whole table, every entry's `lucide-react` icon, its permissions and groups, ships to the browser on every page. So each merge changes `apps/web/js-budget.json` and waits for the owner's `checks-ok` (STATUS's open follow-up; DECISIONS 01-12-2026, D8). Take the table out of the client bundle, with the menu looking and behaving exactly as today.

1. **Server side:** the `(bos)` layout (server) already knows the person's permissions. Compute the visible entries there (the same filter the client applies today; reuse it, do not write a second one) and pass the client shell only what it renders: per entry its `id`, `href`, `group` and the label key, plus its icon as an element rendered on the server (`icon: ReactNode`, from the server's import of `nav.ts`). React serialises server-rendered elements across the boundary, so the icon's SVG arrives as markup and no `lucide-react` module per entry reaches the client.
2. **Client side:** `app-shell.tsx`, `sidebar-nav.tsx`, `phone-menu.tsx` and `shell-palette.tsx` take that list as props and never import `NAV_ITEMS` or a nav icon. `activeNavId()` needs only `id` and `href`; move it, or a copy without the icon type, into a module with no icon imports, and keep one source of truth (a unit test compares it with `nav.ts`). The shell's own top-bar icons (`Inbox`, `Menu`, `PanelLeft*`, `Search`) stay.
3. **Permissions unchanged:** a person sees exactly the entries they see today. Keep `nav.test.ts` passing and add a test that the props the layout builds for each seeded role equal today's client-side filter.
4. **Check that it worked:** `pnpm build`, then `pnpm --filter web js-budget`. Record in the report, for `/home`, `/admin/integrations`, `/settings/profile` and three other staff pages, the measured size before and after. Then add one dummy entry to `NAV_ITEMS` locally (never committed) and show that the shared size does not move by more than 0.1 kB. Do not change `apps/web/js-budget.json`: this slice must merge without `checks-ok`. If a page now measures far under its budget, list it in the report for a later slice to lower; do not lower it here.
5. **Pictures:** the menu must look identical in all three journey projects (desktop light, desktop dark, phone). Run the shell's journeys (the `e2e` specs that open the menu, the phone menu and the palette) up to the sign-in as a seat can; name in the report each one not run. No baseline changes are expected; if one changes, say which and why.

**No early check** (Tier B, but no schema, migration or command): build the whole slice, then report `done`.

Files owned: `apps/web/src/components/shell/*`, `apps/web/src/app/(bos)/layout.tsx` (only where it builds the shell's props), a new icon-free module for `activeNavId()` if needed, `apps/web/src/nav.ts` (only to export what the server needs; no entry changes), their tests.

Do not touch: `apps/web/js-budget.json`, any `package.json`, any checks file, any entry's label, permission or order, the component gallery beyond what the type change forces.

Review checklist: no module under `'use client'` imports `nav.ts`'s table or a per-entry icon (grep the build's client chunks for an icon unique to one entry); a person sees the same entries as before, in every role; the palette's navigation results are unchanged; no budget file edit; the phone menu still closes after a link.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the push (`seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit at least every 20 minutes and push after every commit (`git push origin HEAD`).
- **Your checks before the report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 apps/web`; the web unit tests; `pnpm copy-lint` if `en.json` changed; `pnpm format:check`; `pnpm build` and `pnpm --filter web js-budget`.
- **Reporting:** write the report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: shell-menu-budget done` (or `blocked`, `fixes`) and push.
- **Questions:** nobody answers in the session. Take the reasonable call for a minor gap and record it under "Assumptions"; push `report: shell-menu-budget blocked` with the question when there is none.
- **Never:** a `package.json` script change, a new package, a lockfile edit, a budget file edit, or an edit to a file another slice owns.

## Report

## Review
