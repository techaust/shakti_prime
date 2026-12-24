# The visual build: rules, slices and the 10/10 checklist (Phase 7, step 3)

The owner approved the direction of the design proposal on 23-12-2026 ([DECISIONS](../../11-decisions.md)). This page holds what every visual slice shares; each slice's own brief is `docs/runs/phase7/vs-<area>.md`. Who owns which file, what is built once for all, and the building order are in [the borders between the briefs](visual-borders.md), which holds where a brief says otherwise.

**The drawing** is on the proposal's own branch (its name is in the command below), in the folder `design-proposal` of the client packs, and stays there: it is a picture, never copied into the app. Read a file of it with `git show origin/docs/design-proposal:docs/13-client-packs/design-proposal/pages/<lane>.js`, or check the branch out in a second folder, serve it from the repository's root and open it. Each lane's report, in `design-proposal.md` of this folder on that branch, names the findings it answers and what is new.

## The language
1. **The day comes first.** The one bold thing is the day line on Home. No second decoration, no gradient, no shadow under a card.
2. **One short menu.** At most 14 entries for the largest role, flat for a small one. An action, a setting and a person's own matters are not menu entries.
3. **One place for actions:** the page's header at the right, a bar at the foot on a phone. One main action a page, one other beside it, the rest under More. A row has at most one button. A serious action is under More, and its question names what happens on the button. The one exception is the assistants' stop, which stands in sight.
4. **The way back** is a small link above the title.
5. **A record says what it waits for** and who moves it on, before its details.
6. **A list opens on what needs a person,** with views and their counts; search and filters are one row and apply at once; the name people use comes first, a document's number under it.
7. **A page is read, not boxed.** A box goes round something only when it is one thing to act on.
8. **A figure has a comparison or an action.** Charts use the five new colours in their order, at most three lines, each named at its end, with a table behind it.
9. **Plain words.** An empty state says what comes next with one button; a failed read keeps the page and offers Try again.
10. **A phone is drawn, not shrunk:** 44 px targets, no table cut at the edge, the main action in reach of the thumb.

## The slices and their order
| Order | Slice | Holds | Waits for |
|---|---|---|---|
| 1 | `vs-kit` | tokens (the ground, the chart colours, the sun), and the shared parts in `packages/ui`; the design system's text; `/design` out of the menu | nothing |
| 2 | `vs-shell` | the menu by role, the top bar, the phone's bar and menu, the person's menu, the page header, tabs and filters in the web app, the settings hub, search and notices as drawn | `vs-kit`, fu-shell-search, fu-page-weight |
| 3 | `vs-home` | Home of the eleven roles, the day line | `vs-shell` |
| 4 | `vs-leads`, `vs-sales`, `vs-stock`, `vs-projects`, `vs-money`, `vs-insight`, `vs-settings` | each area's screens | `vs-shell`, and the `fu-*` slices of the same screens |
| 4 | `vs-public`, `vs-print` | the public pages; papers, labels and emails | `vs-kit`; fu-papers for `vs-print` |
| 4 | `vs-field` | the field app | `vs-kit`'s tokens, fu-field-jobs, fu-phone-signout |

`vs-kit` and `vs-shell` merge alone. The areas are built side by side, each owning its own screens, and merge one after another. A slice changes no file of `packages/ui` or of the shell after those two have merged: what it misses is reported, and the lead gives it to one slice.

## What a visual slice may change
- **Looks, layout, words and where an action sits.** Who may do what, what a command checks and what a figure means stay as they are, unless the slice's brief names a new function of the drawing.
- **New reads** a drawing needs (a count, last month beside this month) are queries of the domain with the caller's own rights, an `EXPLAIN` at volume and their tests, like any other.
- **Nothing drawn is invented into the app:** the drawing's names, figures, limits and rates are not copied; a limit nobody has set shows as not set.

## The 10/10 checklist
A slice merges only when every screen it touches passes all of it, in light, dark and on a phone, for every role that opens it. The builder fills it in, the reviewer checks it.
1. Tokens and shared parts only: no value of its own, no part built twice.
2. The one layout of its kind of page (list, record, form, queue, board, dashboard, report, settings).
3. The one place for actions; at most one main action; nothing serious on one press.
4. Reached from where the menu's language says, with the way back.
5. Plain words by the design system's §11; empty, loading and failed states drawn and seen.
6. axe clean and WCAG 2.2 AA, with target size, focus order, focus not hidden and a way without dragging.
7. Inside its limit in `js-budget.json`, and Lighthouse as CI runs it.
8. A journey that does the screen's main work, with pictures in light, dark and phone, each opened and looked at.
9. Beside the drawing: every difference is named with its reason.
10. A design critique of the finished screen (the skill `design:design-critique` where the session has it, else the audit's nine questions), at 9 or more, with what keeps it from 10.

And the definition of done of [AGENTS §10](../../../AGENTS.md#10-definition-of-done), with a review by another seat; Tier B, or A where a slice adds a read across companies or a new write.
