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

### 01-12-2026, fix round (builder, cloud VM worktree `/home/user/shakti-wt/shell-menu-budget`)

All four review findings, as the lead's note for the round settled them.

**Finding 1 (high), fixed: the icons leave the HTML too.** The menu's icons are now one SVG sprite, served by the web app and kept by the browser; the page carries only a reference per entry.
- `apps/web/src/components/shell/menu-icons.ts` (new, server): `buildMenuSprite()` writes one `<symbol id="<entry id>" viewBox="0 0 24 24">` per `NAV_ITEMS` entry from the entry's lucide icon's own node data (read through the icon's render function, which returns lucide's `Icon` element with its data and draws nothing), wrapped in a `<g>` with lucide's own stroke (`fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`). `menuIconsHref()` gives `/menu-icons.svg?v=<first 12 hex of the sprite's SHA-256>`, so a new entry or a changed icon gives a new address; both are built once per server.
- `apps/web/src/app/menu-icons.svg/route.ts` (new): `GET` answers the sprite as `image/svg+xml; charset=utf-8` with `Cache-Control: public, max-age=31536000, immutable`. Icons only, no grant, no session needed. The proxy already lets it through signed in or not (`/menu-icons.svg` is not a `(bos)` prefix, so it only gets the page CSP, which suits an SVG); `proxy.ts` is unchanged.
- `apps/web/src/components/shell/menu-icon.tsx` (new, no imports): `MenuIcon` draws `<svg aria-hidden="true" width="24" height="24"><use href="<sprite>#<id>"/></svg>`; its size and colour come from where it is shown, as before (`[&_svg]:size-4`, the current item's accent, the palette's muted colour).
- `nav-entries.tsx` became `nav-entries.ts`: `shellNav()` hands only `{ id, href, group, label }`. `nav-entry.ts`: `ShellNavEntry` lost `icon`. `app-shell.tsx`, `sidebar-nav.tsx`, `shell-palette.tsx`: take `iconSprite` (the versioned address) and draw each entry with `MenuIcon`. `(bos)/layout.tsx`: passes `iconSprite={menuIconsHref()}`. `nav.ts`: its comment names the sprite; no entry changed.

**Finding 2 (low):** removed by finding 1's sprite: the HTML now shrinks for every role (measured below), so there is no trade left to record.

**Finding 3 (low), fixed:** `apps/web/src/screens/menu-access.ts`'s comment now says the layout builds what the shell draws (`shellNav()`).

**Finding 4 (low), fixed:** the source check in `nav-entries.test.ts` now refuses a `'use client'` module that value-imports `nav`, `menu-access`, `nav-entries` or `menu-icons`, by a relative path at any depth or the `@/` alias; a new case proves the pattern catches each of those and passes `nav-entry`, `menu-icon`, a look-alike name and a type-only import. The gallery stays the one exception.

**Tests** (`nav-entries.test.ts` now 20, was 15; `app/menu-icons.svg/route.test.ts` new, 2):
- The icon test now checks the sprite: a symbol for every entry, in menu order, named by its id, whose shapes are exactly the markup lucide draws inline for that icon, with the same `viewBox` and stroke attributes; the version follows the markup (a new entry or a changed icon gives a new address); `MenuIcon` renders the `<use>` reference hidden from screen readers; the entries carry only `group, href, id, label`.
- The route answers the sprite with its type and immutable caching, sits at the address the shell draws from, and the proxy lets it through with and without a session cookie.

**Checks** (all through `tools/integration/heavy.sh`):
- `pnpm typecheck`: Tasks: 12 successful, 12 total.
- Web unit tests: Test Files 186 passed (186); Tests 1399 passed, 1 skipped (1400).
- `pnpm exec eslint --max-warnings 0` on every folder and file changed: clean. Final `pnpm lint` (whole repository): clean, exit 0.
- `pnpm format:check`: All matched files use Prettier code style.
- `pnpm build` then `pnpm --filter web js-budget`: Every page is within its budget (94 pages). The build lists `ƒ /menu-icons.svg` (served on demand, so its own `Cache-Control` stands). No checks file, `package.json`, `js-budget.json` or `en.json` changed.

**JavaScript, gzip kB** (`main` `825793f6` measured again in this round; after = this round): the saving holds unchanged. `/home` 192.7 to 186.2, `/admin/integrations` 245.5 to 239.0, `/settings/profile` 195.7 to 189.3, `/leads` 248.5 to 242.1, `/inventory/stock` 243.6 to 237.1, `/orders` 232.5 to 226.1, `/customers` 236.7 to 230.3, `/design` 238.2 to 238.8. Client chunks: the icons unique to one entry (`landmark`, `book-check`, `hand-coins`) and the table (`group:"admin"`) sit in one chunk that only `(bos)/design`'s client manifest loads; the sprite's address is in no client chunk (it arrives as a prop).

**First-visit HTML, gzip kB** (`expectDocumentWithinBudget`'s measure, `documentBytes()` of the response body, fetched with each role's journey session; three builds served in turn on the same seeded database with no journey between: `main`, the branch before this round (`72da8a63`), and after this round):

| Role | Pages | Before the round, against `main` | After the round, against `main` |
|---|---|---|---|
| Executive (54 entries) | 55: every menu entry and `/settings/profile` | +1.5 to +6.2, mean +5.8 | -2.1 to -3.4, mean -2.4 |
| Tele-caller (`tele_caller_cc`, 15 entries) | 16: its entries and `/settings/profile` | +0.5 to +2.1, mean +1.9 | -0.7 to -1.0 on 15; `/home` +0.2 |

Tele-caller, page by page (`main` / before the round / after): `/home` 35.7 / 36.2 / 35.9; `/inbox` 58.7 / 60.8 / 58.0; `/leads` 41.9 / 43.8 / 40.9; `/calling` 66.0 / 68.0 / 65.0; `/messages` 35.9 / 37.9 / 34.9; `/customers` 54.1 / 56.0 / 53.1; `/quotes` 38.7 / 40.7 / 37.8; `/orders` 41.8 / 43.8 / 40.8; `/leads/new` 38.3 / 40.3 / 37.3; `/leads/walk-in` 37.4 / 39.4 / 36.5; `/knowledge` 37.1 / 39.1 / 36.2; `/price-master` 37.6 / 39.6 / 36.6; `/catalogue` 41.1 / 43.1 / 40.1; `/hr/leave` 37.4 / 39.4 / 36.4; `/design` 86.4 / 88.5 / 85.7; `/settings/profile` 60.6 / 62.5 / 59.7.
Executive, a sample: `/home` 52.1 / 53.7 / 49.9; `/leads` 54.6 / 60.4 / 52.2; `/inventory/stock` 51.6 / 57.4 / 49.3; `/admin/integrations` 99.9 / 106.0 / 97.5; `/settings/profile` 64.5 / 70.6 / 62.0; `/design` 90.4 / 96.6 / 88.0.
The HTML is now smaller than `main`'s for every page of both roles but the tele-caller's `/home`, because the inline drawings `main`'s server rendering put in the sidebar are gone and the labels and ids added to the payload weigh less. `/home`'s own figures moved between the runs (its rise against `main` before the round was +0.5 where every other page rose 2.0), so its +0.2 is that page's own content, not the menu. The finding's WEB-1 risk is gone: the tele-caller's `/leads` is 40.9 kB against its 47 kB document budget. The sprite itself is 20.5 kB raw, sent gzip, fetched once per version.

**Journeys** (the VM's Playwright Chromium, `next start` on 3031, after `e2e:seed`):
- `leads.spec.ts`, with `access`, `inventory`, `quotes`, `whatsapp-quotes` (matched by the filter) and `shadow-pack`, in all three projects: 82 passed, 33 failed. WEB-1 ("the leads list sends only the words its screen uses, within its weight") passed in desktop light, desktop dark and phone. The phone menu test (`inventory.spec.ts`, the menu does not offer Stock valuation) passed in all three. Every failure is a `toHaveScreenshot` comparison of a page body against the committed Linux baselines, and `main`'s build, run the same way on the same database, fails exactly the same 33 tests, so they are this VM's text rendering, not the slice; the lead's Linux image run is the one that counts.
- Menu look: a local spec (never committed) photographed, as the Executive and the tele-caller, the sidebar (desktop light and dark), the palette (all three projects) and the phone menu sheet, on `main` and after this round, after the page and the sprite had loaded: all 12 pictures byte-identical to `main`'s, so the icons draw from the sprite at the same size, stroke and colour, the current entry's accent included. The same spec fetched the sprite at the address the page used: 200, `image/svg+xml`, `public, max-age=31536000, immutable`, signed in and signed out.
- Not run: the rest of the journeys.

**Assumptions** (decisions the round did not settle):
- The version is a hash of the sprite's markup rather than the build id, so a deploy that leaves the menu alone keeps the browser's copy.
- The route answers any `v` with the current sprite (an old page still finds its icons during a deploy); it is not static (`force-static` would let Next.js set its own caching), and costs one string from memory per first fetch.
- Lucide's icon data is read through the icon component's render function, since lucide-react 1.81 exports no data for a named icon; the sprite test compares every symbol with lucide's own inline drawing, so a lucide change that breaks this fails the unit tests.
- The stroke sits on a `<g>` in each symbol, not on the `<symbol>` itself, where browsers differ on applying it.
- Skills loaded: none (the brief names none).


## Review

### 01-12-2026, reviewer (cloud VM worktree `/home/user/shakti-wt/shell-menu-budget`, branch at `72da8a63`)

**Verdict: one high finding blocks the merge until it is measured.** The JavaScript side does what the brief asks; the menu's weight has moved into the HTML of every staff page, and `/leads` has less room there than the move costs.

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | High | `apps/web/src/components/shell/nav-entries.tsx:16`, `apps/web/js-budget.json` `documents./leads` | Each entry's icon is drawn on the server through lucide's client `Icon`, so the server's payload, which rides inline in the first visit's HTML, now carries every visible entry's `id`, `href`, `group`, `label` and the icon's whole path data (`icon: { name, size, node: [[tag, { d, key }], …] }`) where it carried only `navIds`. The `/leads` document budget is 47 kB, measured 46.2 kB in CI on 30-11-2026 (0.8 kB of room). Estimated growth for the journeys' tele-caller (`tele_caller_cc`, 15 entries): 8.3 kB raw; 1.84 kB gzip on its own, 1.19 kB gzip even when the same icons' SVG markup sits just before it in the stream (the best case for gzip). The builder's journeys did not include `leads.spec.ts`. | `leads.spec.ts` "the leads list sends only the words its screen uses, within its weight (WEB-1)" fails in CI (about 47.4 to 48 kB against 47), in every project that runs it; the only quick fix is a `js-budget.json` edit, which needs `checks-ok`, the very thing this slice exists to avoid. | First measure: run that one test (`-g "WEB-1"`) on this branch in the Linux image, or fetch `/leads` as the tele-caller on `main` and on this branch. If it is over: either raise the `/leads` document budget once, with the measured size in its reason, under the owner's `checks-ok` (from then on a new entry adds only to the HTML of the roles that see it), or send the icons by name and draw them from a static SVG sprite (`<use href="…#house">`), which keeps the path data out of both the JavaScript and the HTML. | Plausible (computed with the slice's own `visibleNav()`, `grantsForRole()` and lucide's icon data; not measured on a served page, since this session cannot sign in) |
| 2 | Low | `apps/web/src/components/shell/nav-entries.tsx` | The trade is uneven across roles: the JavaScript saved (6.4 kB gzip) is cached by the browser across pages, the HTML added is not, and it grows with the entries a person sees. Estimated gzip added to each full page load (on its own): Executive 5.4 kB (54 entries), General Manager 3.8 kB, Accounts 3.0 kB, Store Manager 2.7 kB, tele-callers 1.8 to 2.2 kB, Field Engineer and HR 1.0 kB. | An Executive's repeat visits fetch about as many bytes as before or more; nothing fails, but the report's "6.4 kB less on every staff page" overstates the gain for the widest roles. | Record the trade in STATUS's follow-up when the slice merges; the sprite of finding 1 removes it. | Plausible (same computation) |
| 3 | Low | `apps/web/src/screens/menu-access.ts:5-7` | The module's comment still says the layout "hands the shell only the ids"; it now hands the drawn entries. | A later reader trusts the comment and sends the shell more than it needs, or less. | One line: "where the layout builds what the shell draws (`shellNav()`)". (The file is outside the slice's list, but its comment describes the slice's change.) | Confirmed |
| 4 | Low | `apps/web/src/components/shell/nav-entries.test.ts:72-86` | The source check catches only a direct relative import of `nav` in a file whose first line is `'use client';`. A client module importing `screens/menu-access` or `components/shell/nav-entries` pulls in the whole table and every icon and passes the test. | A later slice imports `visibleNav` or `shellNav` into a client component; the table returns to every staff page and only the budget (with `checks-ok`) notices. | Widen the pattern to `(?:nav|menu-access|nav-entries)'`. | Confirmed (read) |

**Checked and sound**
- Client bundle (my own `pnpm build` of `72da8a63`, through the lock): the lucide data of 23 icons used by one menu entry only (`house`, `landmark`, `book-check`, `hand-coins`, `warehouse`, `workflow`, …) and the table itself (`group:"admin"`) sit in one chunk, `2ha88box5y_-m.js`, which only `(bos)/design`'s client reference manifest loads. No staff page but `/design` carries the table or a per-entry icon. `pnpm --filter web js-budget`: every page within budget (94); `/home` 186.2, `/admin/integrations` 239.0, `/settings/profile` 189.2, `/leads` 242.1, `/orders` 226.0, `/customers` 230.3, `/design` 238.8, matching the report. I did not repeat the dummy-entry build (it needs an edit to `nav.ts`); the chunk layout above shows why it holds.
- The icon path: lucide-react 1.81's `Icon.mjs` is `'use client'` and `createLucideIcon` is not, so the server runs each entry's `forwardRef` and sends a reference to the one shared `Icon` with that icon's data; this is why no per-entry module reaches the browser, and also why the data lands in the HTML (finding 1).
- Same entries for every role: `shellNav()` maps `visibleNav()` with no second filter; the layout passes `principal.permissions` as before; the per-role test covers the 11 seeded staff roles, order included. Palette Go to: `paletteSections()` is only made generic, its entries, labels, keywords and hrefs are unchanged, and the icon element is the same `<Icon aria-hidden />`.
- Sidebar look: the built CSS holds `.[&_svg]:size-4 svg{width…;height…}`, `.[&_svg]:shrink-0 svg{flex-shrink:0}` and `…[aria-current=page] svg{color:var(--accent)}`, the same size and current colour the icon's own classes gave before; the menu is masked in every baseline (`e2e/support/snap.ts`), so no baseline can change. The builder's 24 byte-identical local pictures were not committed and I did not repeat them.
- Phone menu: `SidebarNav`'s `onNavigate` closes the sheet as before (code path unchanged); no journey asserts it, the builder's local spec did.
- `activeNavId()` has one copy, in an icon-free module, with a test comparing its answers over the shell entries and over `NAV_ITEMS`.
- No checks file, `package.json`, `js-budget.json`, `en.json`, schema, migration, command or query changed; no new string. `main` has moved only by documents since the branch point.
- Unit tests `src/components/shell`, `src/nav.test.ts`, `src/screens/palette*`: 4 files, 40 tests passed. ESLint on the changed files: clean. The build's TypeScript step: passed.

**Not checked**
- No journey was run (this session cannot sign in). Specs that touch this slice and were not run by me: `leads.spec.ts` (the WEB-1 document weight, finding 1; not run by the builder either), `access.spec.ts`, `inventory.spec.ts` (phone menu), `quotes.spec.ts` (palette search), `shadow-pack.spec.ts` (main menu hidden). The builder ran all but `leads.spec.ts`.
- The served `/leads` HTML weight itself, on `main` and on this branch.

### 01-12-2026, re-check (reviewer, cloud VM worktree `/home/user/shakti-wt/shell-menu-budget`, fix round `b5fec3ba2`, report `beea2b9fa`)

**Verdict: no critical or high finding is left; the slice may merge.** Findings 1, 3 and 4 are fixed, finding 2 went with finding 1, and the fix brings one new low finding.

| # | Severity | Status | Evidence |
|---|---|---|---|
| 1 | High | Fixed (confirmed by build, chunk grep, served route and a computed HTML delta; the served `/leads` page itself not fetched) | The menu's icons are `<svg aria-hidden="true" width="24" height="24"><use href="/menu-icons.svg?v=…#<id>"/></svg>`; `shellNav()` hands only `id, href, group, label`. Rendering the slice's own modules (`visibleNav()`, `shellNav()`, `MenuIcon`, `grantsForRole()`) and lucide's icons, the sidebar's HTML plus the shell's props in the inline payload (JSON escaped as Next.js streams it, with `/leads` current) weigh, against `main`'s sidebar and `navIds`: journeys' tele-caller (`tele_caller_cc`, 15 entries) 1,881 to 860 bytes gzip (-1.0 kB), Executive (54 entries) 4,885 to 2,262 (-2.6 kB). The builder's served measurements (-1.0 kB on the tele-caller's `/leads`, mean -2.4 kB for the Executive) agree. The menu part of the HTML carries no icon shape (`<path`, `<circle`, `d="`) for either role. |
| 2 | Low | Resolved by 1 | The HTML now shrinks for every role, and the sprite (20,537 bytes, 3,436 gzip as served) is fetched once per version. |
| 3 | Low | Fixed (confirmed) | `apps/web/src/screens/menu-access.ts:6-7` names `shellNav()`. |
| 4 | Low | Fixed (confirmed) | `nav-entries.test.ts`'s pattern takes `nav`, `menu-access`, `nav-entries` and `menu-icons` by any relative depth or `@/`, and a new case proves it catches each and passes `nav-entry`, `menu-icon` and a type-only import. A client module reaching the table through a helper that is not `'use client'` still passes it; the JavaScript budget catches that case. |
| 5 | Low, new | Confirmed (served) | `apps/web/src/app/menu-icons.svg/route.ts:8-14` answers any `v` with today's sprite and `public, max-age=31536000, immutable` (`?v=junk` gave the same 20,537 bytes and the same header). A page from another deployment (a tab open across a deploy, or an instant rollback) that asks for its own `v` gets this deployment's sprite, and the browser keeps it under that address for a year: an entry id the two menus do not share (renamed or removed) draws a blank icon for that person until the cache goes. Fix: send `immutable` only when `v` equals `menuIconsHref()`'s version, and `Cache-Control: no-cache` otherwise. |

**Checked and sound**
- JavaScript (my `pnpm build` of `beea2b9fa`, then `pnpm --filter web js-budget`, through the lock): every page within its budget (94); `/home` 186.2, `/admin/integrations` 239.0, `/settings/profile` 189.3, `/leads` 242.1, `/inventory/stock` 237.1, `/orders` 226.1, `/customers` 230.3, `/design` 238.8 kB, the report's figures. The icons unique to one entry (`"landmark"`, `book-check`, `hand-coins`) and the table (`group:"admin"`) sit only in `2ha88box5y_-m.js`, which only `(bos)/design`'s client reference manifest loads; `menu-icons` appears in no client chunk.
- The sprite route (`next start` of that build on 3031, signed out and with a dummy session cookie): 200, `image/svg+xml; charset=utf-8`, `public, max-age=31536000, immutable`, gzip on the wire, no `Set-Cookie`, the page CSP and the fixed security headers; signed-out `/leads` still answers 307 to sign-in. Its body holds only `svg`, `symbol`, `g` and lucide's shapes, one symbol per menu entry named by the entry's id: no person, grant, company or session data (the ids name screens whose addresses already answer a signed-out visitor with a sign-in redirect). The version is the first 12 hex of the sprite's SHA-256, so a new entry or icon changes the address (unit-tested).
- Look: in Chromium 156 (the VM's Playwright), each of the 54 icons drawn inline by lucide and drawn from the served sprite through `MenuIcon`, at 16 px, in two colours, at 1x and 2x: 96 of 108 pairs byte-identical; 6 icons with circles or arcs (`targets`, `catalogue`, `inventory-stock`, `admin-users`, `hr-shifts`, `design`) differ by anti-aliasing only, at most 20 pixels by at most 8 of 255 per channel, the same picture to the eye. The menu is masked in every baseline (`e2e/support/snap.ts`), so no baseline can move. Size, colour and the current entry's accent come from the link's and the palette item's `[&_svg]` classes, as the report says.
- The phone menu still closes after a link (`SidebarNav`'s `onNavigate`, unchanged); the palette's Go to entries keep their labels, keywords and hrefs, now with `MenuIcon`.
- Unit tests `src/components/shell`, `src/app/menu-icons.svg`, `src/nav.test.ts`, `src/screens/palette`: 5 files, 45 tests passed. ESLint on every changed file: clean. The sprite test compares each symbol with lucide's own inline markup, so a lucide change that breaks the render-function read fails it.
- No checks file, `package.json`, `js-budget.json`, `en.json`, schema, migration, command or query changed.

**Not checked**
- The served `/leads` HTML with a session: this session cannot sign in, so the delta above is computed from the menu's own markup and props, not fetched.
- Journeys not run by me: `leads.spec.ts` (WEB-1), `access.spec.ts`, `inventory.spec.ts` (phone menu), `quotes.spec.ts` (palette search), `shadow-pack.spec.ts`, and the Linux baselines; the builder ran the first five in the VM's Chromium.

## Integration prep
### 01-12-2026, prep agent in the lead's cloud VM (worktree `/home/user/shakti-wt/shell-menu-budget`, the integration database on 54340, the slot's on 54331)
- **`main`:** `c17dedb51` (Merge pull request #347 from techaust/feat/d2-dispatch), taken in by the merge commit `803f2a80b` with no conflict (`apps/web/src/nav.ts` merged on its own: D2's Inventory › Dispatch entry, with the `Boxes` icon, sits in `NAV_ITEMS`, so the sprite, built from `NAV_ITEMS`, draws it like every other entry). Then `origin/fix/minimatch-advisory` (`ead0efb7f`, the head #350 merged) by the merge commit `03203e2d1`, because `pnpm audit` failed on GHSA-cf2h-pxjq-68xw (high) and GHSA-c859-jr93-m5j4 (and GHSA-hqmv-qgp3-jx75, moderate, minimatch 11.0.3 to 11.0.7), as the lead's note says. Its `pnpm-lock.yaml` and `pnpm-workspace.yaml` are now byte-identical to `main`'s (`7e0c3bd86`, which merged #350 and #349 while this lane ran), so the branch's diff against `main` holds no checks file; the lockfile resolves minimatch 11.0.10, which closes all three. `main`'s later #349 (F4) is not in the branch.
- **Install:** `pnpm install --offline --frozen-lockfile` was clean after the first merge; after the second it stopped on the supply-chain check (`ERR_PNPM_NO_OFFLINE_META`, metadata missing from the offline mirror), so `pnpm install --frozen-lockfile` installed the merged lockfile from the registry, as `integrate.sh`'s own install step falls back to.
- **Migrations:** none. `renumber-migrations.mjs origin/main <pre-merge sha>` printed "no branch-only migrations"; `pnpm db:generate` printed "No schema changes, nothing to migrate"; `pnpm db:docs` left the tree clean. No document of the slice cites a migration number.
- **Redefinitions checked:** none to check. The slice has no migration, so it redefines no function, check constraint or foreign key. Its one shared list is `NAV_ITEMS`: 53 ids, none twice, no label key twice; `en.json`, `copy-lint.config.json` and `js-budget.json` parse with no key twice (the slice changes none of them).
- **Typecheck right after the merge:** `pnpm --filter web typecheck` clean, through the lock. The slice removed `activeNavId` from `nav.ts`; nothing `main` added uses it.
- **`integrate.sh`, in parts, through the lock, without e2e:**
  - `install lint format copylint generated typecheck`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0 (after `803f2a80b`); run again after `03203e2d1` with `unit`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck unit)`, every step rc=0.
  - `unit`: `=== INTEGRATION PARTIAL (unit)`, rc=0, 0 of 12 tasks cached; the same counts on both runs: copy-lint 17, tokens 146, ui 107, voice 49, voice-agent 23, contracts 349, db 190, domain 3352 passed; tally-connector 68 passed and 1 skipped; web 1402 passed and 1 skipped (187 files).
  - `security dbverify`: `=== INTEGRATION PARTIAL (security dbverify)`, both rc=0 (after `803f2a80b`; the second merge changes only minimatch, a build and lint tool). db 2492 tests passed (80 files), domain 1910 (134 files), web 569 passed and 2 skipped (49 files); `db:verify`: "every migration is applied as it is on disk".
  - `audit build jsbudget gitleaks`: first `=== INTEGRATION FAILED`, the audit alone (rc=1: 3 vulnerabilities, 1 high and 2 moderate, all minimatch, named above; build, jsbudget and gitleaks rc=0). After `03203e2d1`, with `install` first: `=== INTEGRATION PARTIAL (install audit build jsbudget gitleaks)`, every step rc=0. The audit: "All found vulnerabilities were already reviewed and decided to be ignored", 5 ignored, 5 moderate. The build ran its 2 tasks with 0 cached. Every page is within its budget (97 pages). gitleaks scanned 7 commits and found no leaks.
- **Fixed:** nothing in the slice's code; the merge broke nothing. **Not run:** the e2e step, as instructed.
- **Journeys and Linux baselines** (`e2e:snap` in the pinned Playwright image, through the lock, against the production build of `03203e2d1` made by the `build` step; each run on a fresh slot database from `fresh-db.sh shakti-pg-shell-menu-budget 54331`):

  | Project | `--update-snapshots=changed` | Verify, without it |
  |---|---|---|
  | desktop-light | 290 passed, 1 skipped; no picture written | 289 passed, 1 flaky, 1 skipped; nothing changed |
  | desktop-dark | 275 passed, 16 skipped; no picture written | 275 passed, 16 skipped; nothing changed |
  | phone | 275 passed, 16 skipped; no picture written | 275 passed, 16 skipped; nothing changed |

  - **Pictures:** none new and none changed in any project, as expected: the menu is masked in every baseline (`e2e/support/snap.ts`) and the slice changes nothing else on a screen. So there is no baselines commit.
  - **The flaky journey:** `click-to-dial.spec.ts:140` (desktop-light verify only) once saw one "Outcome: Not reachable" in a lead's Recent activity where it waits for two (line 211, 15 s), and passed on its retry; it passed first time in the other five runs. It reads the activity timeline, not the menu, and neither the slice nor the merge touches it.

### 01-12-2026, the lead's re-take after F4 (#349)
`main` `7e0c3bd8` (#350 and F4 merged) taken in by `4c885640` with no conflict (F4's My expenses entry joins the sprite through `NAV_ITEMS`). `integrate.sh` in four parts through the lock, each `INTEGRATION PARTIAL`: unit domain 3363, web 1404 (1 skipped), field 68, contracts 349, db 191 and the rest; security domain 1937, web 583 (2 skipped), db passed, `db:verify`; audit (the five reviewed advisories), build, the JavaScript budget, gitleaks. Journeys on fresh databases, without updating: desktop-light 291 passed, desktop-dark 276, phone 276; no picture changed. The review's finding 5 (the sprite route answers any version) is a follow-up in STATUS.

### 02-12-2026, Integration ahead-prep on RP1a's head (prep agent in the lead's cloud VM, scratch branch `prep/shell-menu-budget`, the integration database on 54340, the slot's on 54348, app 3048)
- **Merged:** `origin/main` `30060024c` (AU1, TC3, J9, FN5, J6, J4, #358, #342, #360, J7) by `d6a62a7ee`, then RP1a's head `origin/feat/rp1a-reports` `c7b6357e7` (#361) by `4044d5bc3`, then, once #361 merged, `origin/main` `e8073244f` by `080e2742d`, which left the tree unchanged (`main`'s tree is RP1a's head's). No conflict in any of them: `apps/web/src/nav.ts` merged on its own (J7's Documents to check and RP1a's Reports entries sit in `NAV_ITEMS`, so the sprite draws them like every other entry, and `activeNavId()` stays in `nav-entry.ts`; nothing new uses it from `nav.ts`); `en.json`, the copy-lint config and the lists took the other side's lines with no hunk. No migrations: `renumber-migrations.mjs` printed "no branch-only migrations"; the `generated` step's `db:generate` changed nothing.
- **Budgets (D8), `2174591a3`:** after the build every page was within its budget (107 pages), and every staff page measured as before this slice's saving was taken in (`/home` 186.2; `/catalogue` 245.1 where RP1a measured 252.1, 7.0 kB less). Each staff page whose measure plus 5 % (rounded up) is under its budget now has that budget, its reason ending "Measured <kB> on 02-12-2026, with the menu drawn on the server (shell-menu-budget), plus 5 %." in place of its earlier measure and raises; none raised. 70 lowered (old → new, measure): `/admin/integrations/tally` 205 → 201 (190.5); `/admin/roles` 234 → 232 (220.4); `/ask` 204 → 201 (191.4); `/finance/reconciliation` 244 → 238 (226.1); `/projects` 251 → 239 (226.7); `/projects/[entityId]/[projectId]` 242 → 235 (222.9); `/projects/subsidy` 202 → 195 (185.6); `/projects/schedule` 241 → 227 (216.0); `/projects/documents` 222 → 216 (205.0); `/settings/project-steps` 217 → 204 (193.7); `/settings/checklists` 219 → 205 (194.4); `/voice` 204 → 201 (191.1); `/leads/walk-in` 200 → 199 (189.5); `/settings/companies` 235 → 233 (221.0); `/settings/lead-sources` 207 → 206 (195.6); `/settings/lenders` 203 → 198 (188.2); `/settings/document-requirements` 219 → 215 (204.1); `/settings/whatsapp-templates` 205 → 203 (192.6); `/settings/notifications` 205 → 199 (189.0); `/settings/profile` 200 → 199 (189.2); `/settings/tax` 234 → 233 (221.0); `/quotes/[entityId]/[quoteId]` 220 → 218 (206.8); `/admin/agents/concierge` 242 → 241 (229.0); `/admin/agents/concierge/sample` 199 → 196 (185.9); `/admin/agents/copilot` 242 → 241 (229.2); `/admin/agents/copilot/sample` 199 → 196 (185.9); `/admin/agents/shadow` 248 → 239 (227.4); `/converters` 246 → 243 (231.3); `/dealer-credit` 241 → 234 (222.8); `/inventory/counts` 256 → 244 (231.5); `/inventory/counts/[id]/review` 256 → 244 (231.5); `/inventory/counts/[id]/sheet` 201 → 196 (186.1); `/inventory/hubs` 250 → 243 (230.7); `/inventory/serials/[id]` 246 → 239 (226.9); `/finance/ageing` 244 → 238 (226.1); `/finance/expenses` 245 → 238 (226.2); `/finance/expenses/[id]` 241 → 234 (222.6); `/finance/expenses/reimbursements` 242 → 235 (223.0); `/finance/stock-valuation` 249 → 243 (231.0); `/reports` 202 → 195 (185.6); `/reports/[report]` 258 → 254 (241.1); `/inventory/warranty` 250 → 237 (225.4); `/inventory/warranty/[id]` 216 → 204 (193.6); `/orders` 241 → 238 (226.4); `/orders/new` 208 → 206 (195.3); `/tally-checks` 237 → 233 (221.3); `/targets` 208 → 205 (194.5); `/knowledge` 208 → 201 (190.5); `/knowledge/files/[knowledgeFileId]` 202 → 200 (190.1); `/knowledge/playbook` 208 → 207 (196.9); `/procurement` 239 → 235 (222.9); `/procurement/compare` 208 → 205 (194.5); `/procurement/orders` 241 → 237 (225.2); `/procurement/orders/[id]` 243 → 239 (227.5); `/procurement/orders/[id]/edit` 204 → 200 (189.7); `/procurement/orders/[id]/receive` 222 → 220 (209.2); `/procurement/orders/new` 204 → 199 (189.4); `/procurement/receipts` 242 → 237 (225.1); `/procurement/vendors` 239 → 235 (222.9); `/hr/people` 243 → 238 (226.4); `/hr/people/[id]` 248 → 243 (231.1); `/hr/leave` 248 → 243 (231.1); `/hr/shifts` 246 → 241 (229.4); `/hr/holidays` 247 → 242 (230.2); `/hr/leave-types` 246 → 241 (229.1); `/settings/payment-terms` 208 → 204 (193.7); `/inventory/dispatch` 202 → 196 (186.2); `/inventory/dispatch/[id]` 228 → 222 (211.1); `/inventory/dispatch/[id]/pick` 222 → 215 (204.7); `/expenses` 248 → 243 (231.0).
  - **The menu raises:** of the eleven pages whose reasons carry raises (ten for menu entries, and `/admin/agents`), `/inventory/hubs` and `/inventory/serials/[id]` came down above. The other nine keep their number and reason, because their measure plus 5 % is above it: `/admin/activity` 243 (236.0), `/admin/agents` 239 (231.5), `/admin/integrations` 248 (240.9), `/calling` 210 (202.8), `/converting` 214 (206.1), `/catalogue` 253 (245.1), `/imports/new` 206 (198.7), `/price-master` 254 (246.6), `/inventory/stock/[entityId]/[itemId]` 254 (246.2). With every raise taken off, seven of them pass (`/admin/activity` 240, `/admin/agents` 238, `/calling` 206, `/converting` 213, `/imports/new` 205, `/price-master` 247, the stock card 251) and two do not: `/catalogue` 245 against 245.1, `/admin/integrations` 240 against 240.9. Taking the raises off those seven would leave them 0.4 to 6.9 kB of room, under the 5 % every budget names, so they are the lead's call.
  - Public pages and `/design` unchanged (this slice does not move them). The shared reasons still say the shell is "about 20 kB: the menu, …"; not reworded here.
- **`integrate.sh`, in parts, through the lock, without e2e** (code tree `78ddac274`, head `2174591a3`):
  - `install lint format copylint generated typecheck`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0; typecheck 12 of 12 tasks.
  - `unit`: `=== INTEGRATION PARTIAL (unit)`, rc=0, 12 of 12 tasks: copy-lint 17, tokens 146, ui 107, voice 49, voice-agent 23, contracts 349, db 199, domain 3560 passed; tally-connector 68 passed and 1 skipped; web 1448 passed and 1 skipped (197 files).
  - `security dbverify`: `=== INTEGRATION PARTIAL (security dbverify)`, both rc=0: db 2786 (88 files), domain 2162 (145 files), web 595 passed and 2 skipped (52 files); `db:verify`: "every migration is applied as it is on disk".
  - `audit build jsbudget gitleaks`: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`, every step rc=0, run first on `4044d5bc3` (to measure) and again on `2174591a3` with the lowered budgets: the five reviewed moderate advisories, ignored; the build 2 tasks, 0 cached; "Every page is within its budget (107 pages)", each page's size the same in both builds; gitleaks "no leaks found".
- **Fixed:** nothing; the merges broke nothing.
- **Journeys and Linux baselines** (`e2e:snap` in the pinned Playwright image, through the lock, on the build of `2174591a3`; each run on a fresh slot database from `fresh-db.sh shakti-pg-shell-menu-budget 54348`, then `db:migrate` and `db:seed`):

  | Project | `--update-snapshots=changed` | Verify, without it |
  |---|---|---|
  | desktop-light | 323 passed, 1 skipped; no picture written | 323 passed, 1 skipped; nothing changed |
  | desktop-dark | 307 passed, 17 skipped; no picture written | 307 passed, 17 skipped; nothing changed |
  | phone | 307 passed, 17 skipped; no picture written | 307 passed, 17 skipped; nothing changed |

  - **Pictures:** none new and none changed, so no baselines commit: the menu, where RP1a's Reports and J7's Documents to check appear, is masked in every baseline (`e2e/support/snap.ts`), and the slice changes nothing else on a screen. No journey was flaky.
- **Tree:** the checks above ran on tree `78ddac274` (head `2174591a3`); this entry's commit changes only this file. Once #352 is to be integrated, the lead merges `main` into `fix/shell-menu-budget`, takes `git checkout prep/shell-menu-budget -- .` and compares the trees (§5, Ahead-prep). `js-budget.json` is a checks file, so #352 needs the owner's `checks-ok`.
