# fu-seen-buying: purchasing's and the imports' forms do what they showed

**Slice:** a follow-up of `fix/fu-read-then-done`. **Branch:** `fix/fu-seen-buying`, from `join/two`, which holds the areas joined so far and `feat/vs-buying`. **Tier:** B, one review by a seat that built none of it. **Model:** Opus 5.6 at high.

## Why
Part one gave each command `seen` and left it optional where the area's screens were still being drawn (`WAITS['feat/vs-buying']` in `packages/domain/src/command/as-read-list.test.ts`). Those screens stand now.

## What to do
1. Each command of that list: its form sends what it showed, `seen` is required (or optional with its line in `ALSO_WITHOUT_A_PAGE`, where it also runs with no page), and the line moves to `ASKS`.
2. **The preferred vendor:** marking one takes the mark from another. The form shows who has it now and sends it; `ItemVendorAsRead` holds it, so nobody takes a mark a colleague moved meanwhile without being told.
3. **Rates of a draft whose writer may not read them:** the command keeps the rate of a line whose item and vendor stay, and the trail says that rates were kept. A changed line has none, as now. The person is never told a rate.
4. *Add it* beside an item only a quote names: held to a code or a mark a colleague gave meanwhile.
5. `fix/fu-seen-areas` (seat 9) does the same for prices and projects: read its report for the way it is said on a page, and touch none of its files but the list, where each takes its own lines.

## Done when
- Each command has the test of two people on two connections, in both orders, seen to fail before; a refused press writes nothing.
- The form says what changed, by whom where the page may say so, keeps what was typed, and the next press goes through. One journey for purchasing and one for an import, in three projects.
- No page limit is raised: the order's forms stand 0.2 and 0.3 kB under theirs, so what is asked comes when it is asked for.
- `report: fu-seen-buying done`, with what did not run.

## Report

### 25-12-2026, the lead: the order's two forms need room first

On `join/two` with everything joined, `/procurement/orders/[id]/edit` weighs **188.1 kB over its limit of 188**; a new order stands just under. No limit is raised. So before anything else on this branch, one commit of its own (`perf(web): …`) that brings both forms at least 0.8 kB under, and then what this slice adds stays inside it. You know these pages: what is wrong in a line, what is sent and the reading of a typed number belong to the lines' own part, which is fetched anyway; what only a new order needs should not reach the draft's page. Push that commit as soon as it stands and passes its tests: the lead takes it into `join/two` at once.

## Review
