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

### 01-12-2026, seat 4 (builder, cloud VM worktree `/home/user/shakti-wt/shell-menu-budget`)

**What was built.** The `(bos)` layout now builds the menu on the server and hands the shell only what it draws; no client module of the shell imports `nav.ts`'s table or a menu icon.
- `apps/web/src/components/shell/nav-entries.tsx` (new, server): `shellNav(grants)` maps `visibleNav()` (the one filter, reused) to `{ id, href, group, label, icon }`, the icon drawn as `<Icon aria-hidden />` on the server.
- `apps/web/src/components/shell/nav-entry.ts` (new, icon-free): the `ShellNavEntry` type and `activeNavId()`, moved out of `nav.ts` (one copy, typed over `{ id, href }`, so it still takes `NAV_ITEMS`).
- `apps/web/src/app/(bos)/layout.tsx`: `nav={shellNav(principal.permissions)}` in place of `navIds`.
- `apps/web/src/components/shell/app-shell.tsx`, `sidebar-nav.tsx`, `shell-palette.tsx`: take `ShellNavEntry[]`; no `NAV_ITEMS` import, no `useMemo` filter. The sidebar sets the icon's size and the current item's accent on the link (`[&_svg]:size-4 [&_svg]:shrink-0 aria-[current=page]:[&_svg]:text-accent`), since the icon now arrives drawn; `phone-menu.tsx` needed no change (it renders `SidebarNav` as children). The top bar's own icons stay.
- `apps/web/src/nav.ts`: `activeNavId()` removed (moved); its comment says the table is read on the server. No entry changed.
- `apps/web/src/screens/palette.ts`: `paletteSections()`, `PaletteEntry` and `PaletteSection` are generic over a `PaletteScreen` (`{ id, href }`), forced by the type change (it took `NavItem`); no behaviour change, and it no longer imports `nav.ts` at all.
- `apps/web/src/nav.test.ts`: imports `activeNavId` from its new module.

**Tests added** (`apps/web/src/components/shell/nav-entries.test.ts`, 15): for each of the 11 seeded staff roles (`grantsForRole`), `shellNav()` gives exactly the entries, order, hrefs, groups and labels of today's client filter (`NAV_ITEMS` filtered by `visibleNav()`'s ids); entries carry only `id, href, group, label, icon` (no grants); each icon is the entry's own lucide component and renders the same markup as before; `activeNavId()` gives the same answer over the shell entries as over `NAV_ITEMS` for every href, a child path, a look-alike path, `/settings/profile` and `/`; and a source check that no `'use client'` module value-imports `nav.ts` except the component gallery.

**Checks** (all through `tools/integration/heavy.sh`):
- `pnpm typecheck`: Tasks: 12 successful, 12 total.
- `pnpm exec eslint --max-warnings 0 apps/web`: clean. Final `pnpm lint` (whole repository): clean.
- Web unit tests: Test Files 185 passed (185); Tests 1394 passed, 1 skipped (1395).
- `pnpm format:check`: All matched files use Prettier code style.
- `pnpm build` then `pnpm --filter web js-budget`: Every page is within its budget (94 pages). `apps/web/js-budget.json` untouched; no checks file, `package.json` or `en.json` changed (copy-lint not needed).
- Security suite not run: the slice changes no schema, query or command.

**First-load JavaScript, gzip kB** (main `825793f6` before, this branch after):

| Page | Before | After | Budget |
|---|---|---|---|
| `/home` | 192.7 | 186.2 | 195 |
| `/admin/integrations` | 245.5 | 239.0 | 246 |
| `/settings/profile` | 195.7 | 189.2 | 200 |
| `/leads` | 248.5 | 242.1 | 252 |
| `/inventory/stock` | 243.6 | 237.1 | 250 |
| `/orders` | 232.5 | 226.1 | 241 |
| `/customers` | 236.7 | 230.3 | 240 |
| `/design` | 238.2 | 238.8 | 245 |

Every staff page but `/design` fell 6.4 to 6.5 kB (87 pages; one chunk fewer each); the public pages did not move. `/design` rose 0.6 kB because its component gallery (`'use client'`, outside this slice) still imports `NAV_ITEMS` for its palette sample, so the table and its icons now sit in that page's own chunk.

**Dummy entry** (an extra `NAV_ITEMS` entry with an icon no other file uses, `Rocket`, built locally and reverted, never committed): the chunks every staff page shares (15 chunks across 88 staff pages) measured 185.6 kB with and without it, and `/home` 186.2 kB both times; every staff page's size was unchanged, and the dummy icon's chunk is in `/design`'s first load only. Client-chunk grep: the icons unique to one menu entry (`landmark`, `book-check`, `hand-coins`) appear in one chunk, loaded by `/design` only.

**Pages now far under their budget**, for a later slice to lower (7 % or more of headroom): `/knowledge` 190.6 of 208, `/admin/agents/shadow` 227.1 of 248, `/finance/stock-valuation` 230.6 of 249, `/finance/ageing` 225.8 of 244, `/dealer-credit` 222.7 of 241, `/settings/payment-terms` 193.4 of 208, `/admin/integrations/tally` 190.5 of 205, `/procurement/orders/[id]/edit` 189.7 of 204, `/procurement/orders/new` 189.4 of 204, `/settings/notifications` 189.1 of 205, `/settings/lenders` 188.3 of 203, `/inventory/counts/[id]/sheet` 186.1 of 201. Every other staff page now also has about 6.4 kB more headroom than its reason states.

**Pictures and journeys** (the VM's Playwright 1.64 Chromium, local `next start` on 3031, after `e2e:seed`):
- Menu look: a local spec (never committed) photographed, as the Executive, a tele-caller and the Inventory Manager, the sidebar open and collapsed (desktop light and dark), the phone menu sheet, and the palette in all three projects, on this branch and on main's sources built the same way: all 24 pictures byte-identical. On the phone it also followed a menu link and saw the sheet close.
- `access`, `inventory`, `quotes`, `whatsapp-quotes` (matched by the filter) and `shadow-pack` specs in all three projects: 73 passed, 21 failed, every failure a `toHaveScreenshot` comparison of a page body against the committed Linux baselines (text anti-aliasing differs across the whole page in the VM's Chromium; the menu is masked in every baseline, `e2e/support/snap.ts`). The phone menu test (`inventory.spec.ts`, the menu does not offer Stock valuation) and the palette search (`quotes.spec.ts`) passed. These baselines are expected unchanged; the lead's Linux image run is the one that counts.
- Not run: the rest of the journeys.

**Assumptions** (decisions the brief did not settle):
- The icon arrives as lucide's own element: lucide-react 1.81's shared `Icon` is a `'use client'` module (already in every page for the top bar), so the server sends a reference to it with the entry's path data; no per-entry icon module reaches the client.
- `activeNavId()` moved rather than copied, so there is one source; the test compares its answers over the shell entries with those over `NAV_ITEMS`.
- `screens/palette.ts` was made generic, the smallest change the type forced; the component gallery was left as it is (it keeps `NAV_ITEMS` on `/design` only), listed in the source check as the one exception.
- The seeded-role test imports `grantsForRole` from `@shakti/db/testing` in a unit test (allowed for `*.test.ts`); it opens no connection.

## Review
