# Design system — Shakti Prime BOS

Blueprint reference: §11. Foundation: Linear's default app design (precision, density, restraint, one indigo accent), with light and dark themes generated the way Linear generates its own, for a business system used on desktops, phones and in the field.

## Contents
1. [Principles](#1-principles)
2. [Colour tokens](#2-colour-tokens)
3. [Typography](#3-typography)
4. [Spacing, radius, elevation, motion](#4-spacing-radius-elevation-motion)
5. [Layout](#5-layout)
6. [Component patterns](#6-component-patterns)
7. [Theme behaviour](#7-theme-behaviour)
8. [Token delivery](#8-token-delivery)
9. [Accessibility and formats](#9-accessibility-and-formats)
10. [Quality checks](#10-quality-checks)
11. [Voice and copy](#11-voice-and-copy)

## 1. Principles
1. **Calm surface, dense where work happens.** Generous spacing on home pages and forms; tight, scannable rows in queues, grids and boards.
2. **One accent.** Indigo `#5E6AD2`, Linear's default accent, is the only accent colour. Everything else is neutral or a semantic status colour.
3. **Light and dark are equals.** Both themes are generated from the same three inputs (§2.1); nothing is designed in one and translated to the other.
4. **One language on screen.** Everything a person reads is plain English. Hinglish in Roman script is used only where staff or the voice agent speak to customers (§11.5).
5. **Touchable in the field.** Minimum 44 px targets and higher contrast on phone layouts.
6. **Printed outputs are always light** and carry the selling entity's letterhead.

## 2. Colour tokens
All colours are semantic CSS variables on `:root`. Components never use raw hex values.

### 2.1 Theme generation
As in Linear, each theme is generated from three inputs in the LCH colour space. LCH is perceptually uniform: two colours with the same lightness look equally light whatever their hue, so every generated step reads consistently in both themes.

| Input | Light | Dark | Effect |
|---|---|---|---|
| Base | `#FFFFFF` | `#08090A` | The page background. The neutral ladder (surfaces, borders, text) steps away from it in lightness, carrying a trace of the accent's hue. |
| Accent | `#5E6AD2` | `#5E6AD2` | Fills, focus and selection. Hover, text and soft tints are derived from it. |
| Contrast | 30 | 30 | The spread of the ladder, from 0 to 100. Higher values darken text and borders in light and lighten them in dark. The high-contrast variant for field phones uses 70, with 7:1 for text and 4.5:1 for outlines and icons; each person turns it on or off with "Higher contrast" on their profile. Until they have, a device set to more contrast (`prefers-contrast: more`) gets it; the choice in the app wins. |

`packages/tokens` runs the generator at build time. The `/design` page shows every generated value with its contrast ratio, and CI fails when a pair misses the ratios in §2.5.

### 2.2 Neutrals and accent
| Token | Derived from | Use |
|---|---|---|
| `--bg` | Base | Page background |
| `--ground` | A shade below the base in light (`#F4F4F7`, the same in the high-contrast variant); the base itself in dark | Behind the menu and the top bar, so that the work on `--surface` stands out. Text and the focus ring stand on it; a box to type in stands on it only with a `--surface` fill of its own |
| `--surface` | Base in light; one step above it in dark | Cards, panels, table body |
| `--surface-2` | One step from `--surface` toward the text | Table header, inset areas |
| `--surface-3` | Two steps from `--surface` toward the text | Hover rows, pressed states |
| `--text` | The high-contrast end of the ladder | Primary text |
| `--text-muted` | Ladder, AA on every surface, the hover grey (`--surface-3`) and `--accent-soft` included | Secondary text, labels |
| `--text-subtle` | Ladder, 4.5:1 on `--bg`, `--surface` and `--surface-2` (AA; not on the hover grey, where hints use `--text-muted`): less prominent than `--text-muted` in the standard themes, about the same as it in the high-contrast variants, where both reach 7:1 | Placeholders, helpers, metadata |
| `--border` | Ladder, one step from `--surface-2` | Default borders |
| `--border-strong` | Ladder, 3:1 against `--surface` and `--ground` | Inputs, focused containers, the line round the open page in the menu |
| `--accent` | Accent | Buttons, active states, links on surfaces |
| `--accent-hover` | Accent, one step darker in both themes, so the white label on it stays AA | Hover |
| `--accent-text` | Accent, adjusted to AA on `--surface`, `--surface-2` and `--accent-soft` (lighter in dark) | Accent-coloured text |
| `--accent-fg` | `#FFFFFF` in both themes (4.7:1 on `#5E6AD2`); in the dark high-contrast variant the lighter accent fill takes the page's near-black `#08090A`, because white on it would fall below the variant's 7:1 | Text on accent fills |
| `--accent-soft` | Accent at low chroma, near the base, deep enough in dark for `--text-muted` on it to reach AA | Accent tints, selected rows |
| `--focus` | Accent | Focus ring (2 px, offset 2 px) |
| `--brand` | Fixed: `#5E6AD2` (the accent) in light, `#8A91F6` in dark | The Spark S logo's upper half and "Prime" (`apps/web/src/components/brand/logo.tsx`, the files in `apps/web/public/brand`); nothing else |
| `--brand-deep` | Fixed: `#323C9C` in light, `#5E6AD2` in dark | The Spark S logo's lower half, so each theme's logo uses exactly two indigos; nothing else |

A QR label takes no theme's colours: its words and its code are pure black `#000000` on white `#FFFFFF` (`labelColors` in `packages/tokens/src/tokens.ts`), because a thermal printer prints black or nothing and its driver turns any other shade into loose dots.

### 2.3 Status
Status colours are fixed hues, not generated, and pass the same contrast check.

| Token | Light | Dark | Soft (light / dark) |
|---|---|---|---|
| `--success` | `#15803D` | `#4ADE80` | `#DCFCE7` / `#0F2E1A` |
| `--warning` | `#B45309` | `#FBBF24` | `#FEF3C7` / `#3A2A08` |
| `--danger` | `#B91C1C` | `#F87171` | `#FEE2E2` / `#3B1111` |
| `--info` | `#0369A1` | `#38BDF8` | `#E0F2FE` / `#0C2A3D` |

### 2.4 Domain status scales
| Scale | Tokens |
|---|---|
| Pipeline stages | `--stage-new` (`--text-subtle`), `--stage-contacted` (warning), `--stage-qualified` (accent), `--stage-quoted` (info), `--stage-won` (success), `--stage-lost` (danger) |
| SLA | `--sla-ok` (success), `--sla-warn` (warning), `--sla-breach` (danger) |
| Stock health | `--stock-healthy` (success), `--stock-low` (warning), `--stock-out` (danger), `--stock-reserved` (info) |
| Agent autonomy | `--auto-suggest` (info), `--auto-approve` (warning), `--auto-automatic` (success) |
| Entities | `--entity-1` … `--entity-4`: small identifying dots only; never as surfaces |

Charts use five colours of their own, `--chart-1` … `--chart-5`, always in this order, so that no chart borrows the colour of a status:

| Token | Light | Dark | Light, high contrast |
|---|---|---|---|
| `--chart-1` | `#5E6AD2` | `#7C86EA` | `#5E6AD2` |
| `--chart-2` | `#E07A1F` | `#D97B22` | `#B75C00` |
| `--chart-3` | `#0E9384` | `#1FA08F` | `#008476` |
| `--chart-4` | `#A67C00` | `#B98B14` | `#956F00` |
| `--chart-5` | `#C4407F` | `#D65A95` | `#C4407F` |

The dark values serve the dark high-contrast variant too. Neighbours look different to every reader, and so do any two of the first three; `--chart-3` and `--chart-5`, and `--chart-2` and `--chart-4`, look alike with red-green colour-blindness. So every line or part of a chart carries its name, a line chart has three lines at most, one measure has one colour whatever its size, and the period before is grey.

`--sun` (`#F2A61C` in both themes, `#A06A00` in light at high contrast) marks the present hour on Home's day line and nothing else; the source-rule tests refuse it anywhere but in the day line. It is faint on white, so the day line says the hour in words beside it.

### 2.5 Contrast rules
- Body text on `--surface`: ≥ 4.5:1 (AA). Large text and UI components: ≥ 3:1.
- `--accent` is for fills and icons; `--accent-text` for text. Status text uses the base status colour on a soft tint.
- Chart colours: ≥ 3:1 on `--surface`, and between neighbours a distance (OKLab, times 100) of at least 15 for full colour sight and 8 with red-green colour-blindness.
- CI runs a contrast check over the generated tokens for both themes, and the distance check over the chart colours, standard and high contrast.

## 3. Typography
| Role | Family | Size / line height | Weight |
|---|---|---|---|
| Hero | Inter, display optical size | 48 / 52 | 590 |
| Display | Inter, display optical size | 30 / 36 | 590 |
| Figure (a page's few numbers) | Inter, display optical size, `font-variant-numeric: tabular-nums` | 26 / 32 | 590 |
| H1 (the page title) | Inter, display optical size | 24 / 32; 22 / 28 on a phone | 590 |
| H2 | Inter, display optical size | 20 / 28 | 590 |
| Question (before a serious action) | Inter | 18 / 26 | 590 |
| H3 | Inter | 16 / 24 | 590 |
| Body | Inter | 14 / 20 | 400 |
| Body dense (grids, queues) | Inter | 13 / 18 | 400 |
| Caption / meta | Inter | 12 / 16 | 400–510 |
| Numeric | Inter, `font-variant-numeric: tabular-nums` | as body | 510 |

- Inter is self-hosted through `next/font` as a variable font with the optical-size axis, so headings get the display cut and the in-between weights 510 and 590 that Linear uses. `font-family: Inter, system-ui, sans-serif`.
- The three weights are tokens, `--weight-normal` 400, `--weight-medium` 510 and `--weight-semibold` 590, and no other weight is used.
- The root font size stays at the browser default, so a user's own text-size setting is respected; the body size is set on `body`.
- Letter spacing: 0 for body, `-0.01em` for headings ≥ 20 px.
- Never below 12 px. On phone layouts (below `md`), body and numbers are 15 / 22 and the page title 22 / 28: the tokens change there, so a class names the same role on every screen.
- A class names the role (`text-body`, `text-caption`, `text-figure`), never one of Tailwind's own sizes (`text-sm`, `text-xs`), which carry no phone size. The source-rule tests refuse those in `packages/ui`, and in `apps/web` outside the folders its `style-rules.test.ts` lists as still to come.

## 4. Spacing, radius, elevation, motion
- **Spacing scale** (4 px base): `--space-1` 4, `-2` 8, `-3` 12, `-4` 16, `-5` 20, `-6` 24, `-8` 32, `-10` 40, `-12` 48.
- **Radius:** `--radius-sm` 5 (chips, tags), `--radius-md` 7 (inputs, buttons), `--radius-lg` 12 (cards), `--radius-xl` 16 (dialogs).
- **Elevation:** borders first, shadows second. `--shadow-1` for popovers, `--shadow-2` for dialogs; both nearly invisible in dark mode where a `--border-strong` outline does the work.
- **Motion:** 120 ms for hover and toggles, 180 ms for panels, 240 ms for dialogs; `ease-out`. Respect `prefers-reduced-motion`.
- **Focus:** always visible: 2 px `--focus` ring with 2 px offset; inside a row that clips what leaves it, such as page tabs, the ring stands inside the link.

## 5. Layout
- **App shell:** the menu 232 px wide (folded to 56 px of icons, kept on the device), a top bar of 52 px and the page on `--surface` between them, all on `--ground`. The top bar holds the company, the ⌘K search, Talk to Shakti, the Agent Inbox, the notifications and help; a person of one company reads its name there and has nothing to choose. The widths stand in `packages/tokens` (`scale.shell`).
- **The menu:** the role's pins, then the areas under "All work", one open at a time, then Reports; Settings and the person stand at its foot and never scroll away. The line of the open page is marked (`--surface`, a `--border-strong` line round it, `aria-current`); where that page is a pin, its area is not marked as well. The menu opens at the marked line, and following a link moves nothing in it. Folded, each icon says its name beside it on hover and on focus, Escape takes the name away, and an area opens the menu again at that area.
- **What opens over the page:** search, the notification centre and Help come when they are first opened. The two panels stand at the right, 420 px wide, and on a phone over the whole screen. A notice says what happened, whose it is and its number, when and in which company, the new ones before the earlier ones; an empty centre names what will come to this person. The notification settings show only the kinds a person can be told of (`noticeTypesFor()`), in groups. Help tells a person of their own part of a screen: a line of a help file marked `{caller}` or `{finance.cost.read}` reaches no other reader.
- **The person's menu:** at the menu's foot. New leads on or off for each of the person's companies in view (only for who takes leads), My work, Notification settings, Password and devices, light or dark, stronger contrast, Sign out. A switch that could not be read says so and is read again on the next press.
- **The company changed in another tab** (`other-tab-company.tsx`): the tabs of a browser share the company in view. A tab with nothing in hand opens its page again in the company now chosen, with the filters that still make sense, so the top bar and the page never name two. A tab with work in hand (`workInHand()`: changes a screen guards, a field typed in, an open dialog, a file on its way or uploaded, a live talk) stays as it is and asks: "Go on here", which has the focus and which Escape means too, brings its company back for every tab; "Change this tab" goes along, after `askBeforeLeaving()`. A search or filter the page's address holds is no work in hand. Neither the question nor the new page comes while the person is pressing, typing or scrolling, and a key pressed as the question appears still goes to the page. A screen that holds something in no field says so with `keepTab()`. A page that comes for another company than the frame's, by a link pressed before the tab had caught up, is not shown: a waiting page stands in its place until the tab has opened it again. A list that reads on takes no rows of another company either, and says that the company changed. A person of one company sees nothing of this.
- **The phone:** a bar of 60 px at the foot with at most four places and Menu, which opens the whole menu over the screen, with Talk to Shakti, help and the person under it. The bar's names keep to 12 px on a small screen with large text, where their icons and the sheet carry the size, and the bar grows to 72 px there, so that no name is cut. Nothing a page fixes to its foot covers the bar (`bottom-phone-bar`), and a focused control is never left under a bar (`scroll-padding`).
- **A page's header:** `Page` (`apps/web/src/components/shell/page.tsx`): the way back, the title with its badge, one main action (`primary`), at most one beside it (`secondary`), and the rest under More (`PageMore`). An entry of several screens shows them as tabs under the title, and only on those screens. On a phone the two buttons stand in a bar of their own above the bar of screens, one under another where large text leaves them no room side by side; in a window lower than 480 px (a phone on its side, a page zoomed to 400 %) they stand in the page. A page still on `actions` is listed in `page-actions.test.ts`, whose list only gets shorter.
- **A page that is one form:** `FormPage` (`apps/web/src/components/shell/form-page.tsx`) in place of `Page`, for a form saved as a whole: the title with its badge, Save (`save`) and the button that undoes or leaves (`cancel`), how many changes are not saved (`changes`), a short line at the buttons where Save does more than it says (`note`), and why the last save did not go through (`failure`), at the buttons too, since the form may be scrolled away from its foot. From `md` the header stays in sight while the form scrolls; on a phone the count stands over the two buttons in the bar at the foot; in a low window both scroll with the page. The page keeps room for both, however tall their words make them, so the keyboard's place is never behind them. It asks before it is left with `useLeaveGuard()`. `/design?view=form` shows it; a screen that uses it lists the `formPage` and `unsaved` message groups for its route.
- **The settings' list:** on a setting's page it stands beside the page, 216 px wide, from `2xl`, so that a wide table keeps its room; below that the header has the way back to Settings.
- **Where a screen stands:** `apps/web/src/nav.ts` lists the screens with their grants, and `apps/web/src/menu.ts` gives each one place: Home, an entry of an area, Reports, the top bar, My work, a line of the settings, or an action. `staffMenu()` cuts it to a person's grants, on the server: at most nine entries make one list, the role's pins first; more stand in areas under the pins. `menu.test.ts` holds the menu each role gets.
- **Settings:** `/settings` lists what the person's grants open, grouped by what it is about, in one, two or three columns by the width, each line with what it is for; a person with none gets the not-found screen.
- **Content widths:** forms max 720 px; detail pages max 1200 px; grids and boards full width.
- **Breakpoints:** `sm` 640, `md` 768, `lg` 1024, `xl` 1280, `2xl` 1536. Below `md` the bar at the foot and its sheet take the menu's place, and the rows of a table become compact rows with lines between them.
- **Density modes:** `comfortable` (default) and `compact` (queues, grids). Row heights 40 / 32 px.
- **Phone gutters:** 16 px. No horizontal page scroll anywhere.

## 6. Component patterns
| Component | Rules |
|---|---|
| Button | Five variants: primary (accent fill), secondary (surface + border), ghost, danger, link (text style). Sizes default, sm and icon. Height 36 px desktop, 44 px phone. Icon buttons are square. Loading state keeps width. |
| Input / select / date | 36 px, `--border-strong`, label above, helper or error below. Errors in `--danger` with icon. DD-MM-YYYY date picker. |
| A box with its unit | `UnitInput` in `packages/ui/src/unit-input.tsx`: hours, metre, % after the number, ₹ before it (`unitFirst`). The unit is part of the box's name, so it is read out with the label and is not repeated there. The number stepper's unit stands in its box too. |
| Password box | `PasswordInput` in `packages/ui/src/password-input.tsx` on every password field: a Show password toggle inside the box on its right, centred on its line (`aria-pressed`, naming the box it controls); a new password carries a plain strength line under it, read out politely: the characters typed against the minimum, then that the breach check runs on save. Every word from the caller's catalogue (`fields.password.*`). |
| A field with its action | A button that acts on one field (Search, Clear, Save beside a limit) sits on the control's own line, centred on it: `Field`'s `actions` in `packages/ui/src/field.tsx`, never a row lined up with the bottom of the field or nudged by a fixed margin, since a helper or an error below the box changes the field's height. Every end-to-end accessibility check also checks this (`expectAligned`, `apps/web/e2e/support/alignment.ts`): a button beside a text box or select whose centre is more than 2 px off the box's fails the journey. Before that, lint rejects the pattern as it is written (`shakti/field-button-alignment` in `eslint.config.mjs`): a container with `items-end` or `items-baseline` holding a `Field` and a button (or a wrapper of buttons lined up that way beside a `Field`), or a button beside a `Field` with `self-end`, a top margin, top padding or a vertical nudge. Where the box is a name beside three buttons (a project step, a checklist item), a phone gives the box the whole line and the buttons go under it. |
| Data grid | Sticky header, tabular numerals, right-aligned amounts, keyset "Load more", column chooser, row selection, saved views. Sortable columns show a single chevron; on a phone, where the rows have no headings, `PhoneSort` offers the same orders by name, and a page whose list sorts puts it in the grid's toolbar. A row's tick box can be pressed 44 px each way there. Below `md` each row is a phone row (next line); once the page works only the table or the rows are drawn, and both after a phone was turned on its side, so that a question opened in a row stays. Where columns stand out of sight, that side of the table has a shade and an arrow that slides it for a pointer or a finger; the keyboard slides the table itself. The figure a person opens the table for stands beside the row's name. |
| Rows on a phone | `PhoneRow` in `packages/ui/src/phone-rows.tsx`, drawn alike by the data grid, the plain table and `CardList` (for a table that is neither, such as quote and order lines, team queues and the home page's tables): the name, a line under it with the other values, each with its column's name, the figure at the right with its name under it, and the row's button at the right, or under the row at full width where there is a figure or the button does not fit. The last `numeric` column is the figure unless a column says otherwise. A column says what it is there (`PhoneColumn`): `hideOnPhone`; `phonePlace` (`end` at the right, `line`, or `own` for a line of its own, as a state has); and `phoneLabel`, a shorter name, or `null` for a value that says what it is by itself, whose column's name a screen reader still hears. A page shows there what a person looks for, not every column. One link a row, its name; that link and every button is 44 px high. With text at twice its size what does not fit beside something stands under it, and an amount gets smaller before it breaks. A table wider than a phone without phone rows fails `style-rules.test.ts`. |
| Kanban board | Columns per stage using stage tokens on a 3 px top bar; cards show name, village, kW or HP, age, owner avatar, SLA dot. Each stage shows its newest 100 cards with the stage's total, and "Load more" at the foot of a column adds the next 100. |
| Status badge | Soft tint background + base status text, 12 px, radius-sm. Words too long for their place go on in a second line. |
| List filters | `ListFilters` in `apps/web/src/components/shell/list-filters.tsx`: the search box, the on-or-off filters and the choices of a list in one row above it. Each applies at once and stands in the page's address, so a kept or sent link opens with them; the search waits for the pause in the typing and says how many letters it needs. A press or a key elsewhere, and the way back, end that pause at once, so the search never takes a person back from the page they opened. The search box is as wide as its hint and a choice as what is chosen, so neither is cut. "Clear" shows only when something is chosen, and never alone on a line. A choice shows at once, before its address has arrived. With no signal the page stays with what was typed and pressed, the row says so, and the list changes by itself once the signal is back; where the page's own band says already that there is no signal (`SignalPlace`), the row leaves that out. On a phone the row slides sideways inside itself, and "Clear" with the number of what is chosen stands beside it and does not slide; with large text, when the row would keep less than half the width, it stands on a line under the row. With `wraps`, for a list of few filters, the search has a line of its own on a phone and the filters stand under it, with "Clear" among them. |
| Command palette (⌘K) | An empty box offers where the person works (their pins) and what they can start. Typing finds people and dealers, then orders, quotes and projects, then screens, then things to start; each has one line on what it is, the typed letters are stronger, and a number typed puts its record first. Nothing found offers *Add as a new lead* to whoever may add one. On a phone the box takes the whole screen; it has a Close button on every screen, and Tab reaches it. Finds customers (by name, village or phone), team members, staff, vendors, projects, serials and the numbers of quotes, orders, dispatches and purchase orders, each only for who may read it; tolerant of spelling variants of Indian names. A phone is found as people dial and write it, by its last four digits or its first five; a number with any signs or none, with the word before it ("order 1"). The words people use for a screen are in `screens/palette-words.ts`, and `e2e/support/search-words.ts` holds what each role typed and must find; a page's own everyday word comes before records that are only spelt like it. *Add as a new lead* takes the phone number typed with it, never in the address. What was typed for comes first: a page stands above the records only when its name, or a word of it, starts with the text, and Enter opens the first result. A result opens the thing itself. Everyday words find a screen (`apps/web/src/screens/palette-words.ts`). The box's words say what the person can search, and a search that fails says so on the screen, with Try again, above the screens that still match (built in [fu-shell-search](runs/phase7/fu-shell-search.md)). |
| Dialog / sheet | Dialogs for confirmations and short forms; side sheets for records opened from grids. An action that cannot be taken back, or that stops something, asks first and says what stops and whether it can be put back (`ConfirmCommand`, `apps/web/src/components/screens/confirm-dialog.tsx`); its Cancel, corner button and Escape wait while it runs. A lost answer is not a refusal: the page asks what became of the press by its own key before it says anything (`usePress()`), and offers *Look again* alone while nobody can say. Whoever finds the answer (the press, *Look again*, a page loaded anew) settles it for the button too, and a page opened for an earlier press says so. A page of one record reads it again after a refusal or a lost answer and says what it is now and who changed it (`RecordWatch` and `useRecordCommand()`, `apps/web/src/components/screens/record-watch.tsx`). Changes nobody has saved ask before they are lost: `useLeaveGuard(unsaved)` (`apps/web/src/components/screens`) asks for links, Back, Forward and the tab, and its `ask` for a choice on the page that would drop them; whatever else leaves the page (the company switcher, Sign out, the palette, voice) calls `askBeforeLeaving()` of `unsaved.ts` there. On closing, focus returns to what opened it ([returning focus](#returning-focus-from-a-dialog)). Back closes the search, the notices, Help and a phone's menu, and the page under them stays (`useBackCloses()`, `components/shell/back-closes.ts`). |
| Uploader | `Uploader` in `packages/ui/src/uploader.tsx`, one file at a time: a labelled "Choose a file" button (the hidden file input is not in the tab order) inside a dashed drop area that takes the accent tint while a file is dragged over it, the purpose's limits as a hint under it, and a progress bar while the bytes go. A file of the wrong type, empty or too large is refused before any byte is sent. The outcome is said in words in a polite live region: started, halfway, waiting for its checks, done (`--success`), refused or failed (`--danger`); Cancel while sending, Retry after a failure the caller marks retryable. Every word comes from the caller's catalogue. |
| Avatar | `Avatar` in `packages/ui/src/avatar.tsx`: a 24 px circle in `--accent-soft` with `--accent-text` initials (the first letters of the first and last words; "R. K. Sharma" is RS), whose accessible name and tooltip are the full name; nothing is drawn for a name with no letters. Used for the owner on board cards. |
| A customer's history | The History view of a customer's page, in one company, newest first: each row has its time on the left and, beside it, what happened, a detail when it has one (a note's text, a tag's name, a task's kind) and who did it in muted text. A search and a filter by kind stand over it, and 25 rows come at a time with "Show more". Open now shows its last three rows; "Write a note" is under More for people who work the customer's leads. |
| Role editor | One staff role's permissions as a form (`FormPage`) in three views with counts: what it can do, what it is not given, and what only other roles can have, with why. Each view is grouped by module under a heading, one line a permission: its name, and a select offering only the scopes it honours. Views follow the saved role, so a changed line stays where it is and says what it was. Find a permission filters every view by part of a name. The two cost permissions carry a note. Save lists the changes and names how many people are signed out; from one company of several the page is to read and says why. |
| Toast | Bottom-right desktop, under the top bar on a phone; 4 s; actions allowed ("Undo", "Open"). |
| Empty state | One sentence, one primary action, under a short title when the sentence needs one. With a title it stands on the page without a box; a screen that still passes only a sentence keeps its dashed box until it is rebuilt. |
| Failed state | `FailedState`: what happened, what to do, one button (Try again, or a link elsewhere when trying again cannot help), and the code to give when asking for help. Read out when it takes the place of what was loading. |
| Skeletons | On every list and detail while loading; never spinners for content. `ListSkeleton`, `RecordSkeleton`, `FormSkeleton` and `BoardSkeleton` have the shape of what is coming and say in words, for a screen reader, what it is. |
| Caller workspace | The queue on one side, folded to one line on a phone, and one lead on the other, on Calling and Converting; the open lead's name is the page's heading, with Call, Message and More. Keyboard-first: number keys for dispositions, `N` next lead, `D` dial, `/` search; a tick turns the letter and number keys off. A key that repeats while it is held does nothing after its first press. An outcome belongs to a customer somebody was called about: where nobody was called from the page since the lead opened, one question comes first. It then waits ten seconds with Undo while the next lead opens. A call left without its result is named until it has one. Phase 1 (built). |
| Scheduling board | Day/week columns per engineer; conflicts outlined in `--danger`; unassigned queue on the right; map toggle. Phase 4 (built, J5). |
| Print templates | Light theme only, A4 with 15 mm margins (18 mm at the foot), Inter embedded, nothing under 12 px (9 pt), and never the accent: a paper is the company's, not the product's. Every paper is made of the parts of `apps/web/src/print/paper.ts` (the head, one band of at most three answers, the lines, the totals, the box that says a paper is cancelled, the places to sign, the foot with "Page 1 of 2" and, on a cancelled paper, the day it was cancelled over it on every page), and no template holds a style that is there (`paper.test.ts`). What closes a paper is the last row of its lines' table, so it never stands on a page without the last line. A name is printed beside a signature only when a record holds it; a line to write on stands for whatever is not known. |
| Pages before signing in | One frame for the landing page, the privacy notice and the sign-in pages: a link past the top, the logo, which leads to the landing page, one main region, and a foot with the privacy notice and one line about the system. A page that asks something is one narrow column: a heading, one sentence, the boxes with their labels above, one full-width button, then the links; a page that only leads on has its buttons side by side at their own width from a tablet up. Boxes and buttons are 44 px on every screen, with 16 px text in a box. A refusal stands above the boxes on the notice band, first what happened and then what to do; a wrong value is said under its own box. When a page changes what it asks, its new heading takes the focus. The robot check is drawn when it needs the person (`ROBOT_CHECK_LOOK`), and a form waits up to 10 seconds for its answer, with a sentence after 3, while the page's links keep working. On paper the pages that are printed are light (`LightOnPaper`). |
| Public landing page | The root of the domain, for the group's staff, written to stay true without edits: a headline (Hero size from `md`, Display below) with one way in, "Staff sign in", beside it; one working day of the four kinds of staff on the day line, with kinds of work and no invented record, read out as one picture; what the system does in four short parts; the four companies, each with its grievance officer once the client has named one, with the line "For your personal details" until all four are named, when the heading says it for them; and the developer's credit, on this page alone, whose copyright year is always the current one (the landing journey masks it). "Staff sign in" goes to `/sign-in`, which forwards a signed-in user to `/home`. The page and the privacy notice are server text with no script of their own, so they read and lead on with scripts off; they read no session and follow the visitor's device in light and dark. |

### The shared parts
Each has an entry of its own in `packages/ui` (`@shakti/ui/day-line`), outside the kit's index, so a page loads only the parts it uses. Every word comes from the caller. Those marked *plain* are markup with no script, for a server component or a public page. `/design?view=parts` and `/design?view=more` show each in every state. A part with less room than a page (the line of steps, the day line, the plain table, a chart) takes its narrow form by its own width, not the screen's. The preview keeps a long place name, a long email and amounts in crores among its rows for good, so that every part meets them; a new part is shown with them too. Where a contrast theme of the system takes every fill away, a mark that is only a fill (a bar, a dot, a line's key) keeps its colour (`forced-color-adjust-none`), and one that shows a state by its place has a border.

| Part | Rules |
|---|---|
| Page tabs, `PageTabs` (*plain*) | The views of one page as links in one row, each with an address of its own and, where it helps, a count. A count that needs the person is on the danger tint and says so in words (`urgentText`). The row slides inside itself on a phone, and fades at the side where there is more of it. |
| Wait band, `WaitBand` (*plain*) | At the top of a record: what it waits for. `you` (accent tint) holds the page's one main action; `others` (amber tint) names who decides at the end of the line; `failed` (danger tint) is read out at once. |
| Notice band, `NoticeBand` (*plain*) | Inside a page: something went wrong, is done, or is good to know, each with its own icon. It stays, where a toast goes by itself. |
| Section, `Section` (*plain*) | A heading (H3 size, level 2 or 3), a short note and one link at the end of the line, 44 px high on a phone. |
| Facts, `Facts` (*plain*) | Labels with their values: on one line for figures and short words, stacked for addresses and sentences. A value that is not known is said in words. A long word such as an email breaks inside its column. |
| Figure, `Figure` in `Figures` (*plain*) | A name, a number, and either how it compares with the period before or what to do about it; the type asks for one of the two. An arrow and the words say it, the colour only repeats it. The number never breaks over two lines: a column is 13 rem at least, room for hundreds of crores, and where it has less, as with large text, the number is smaller. |
| Things to do, `TodoItem` in `TodoList` (*plain*) | One line each: icon, name, why or since when, and at most one button, which on a phone stands under the words at full width. A late one says so before anything else. |
| Line of steps, `StepLine` (*plain*) | The steps of a record: a tick when done, else the number, with a day under a step only where the record holds one. Where it is narrow, a bar in segments, "Step 4 of 10", what comes next, and the whole list behind one press. |
| Day line, `DayLine` (*plain*) | The one bold thing on a page: a lane for each kind of work along the hours, the sun at the present one with the hour in words, which a screen reader hears once. Two marks never cover each other; one with a page is a link; one with no hour stands above the hours. Where it is narrow it is one list down the hours, and the whole row of a mark is its link. |
| Plain table, `PlainTable` (*plain*) | A few columns that fit, with a line of totals and one button a row. Under 448 px of its own width each row is a phone row; a table that is still too wide for its place slides inside itself. A heading that sorts is the caller's own link or button (`sort`): it carries a sign right beside its words, on one line or two, and `aria-sort`, and the same choice stands above the phone's rows with the order in words. A list a person pages or ticks is a data grid. |
| Line chart, `LineChart` (*plain*) | One to three lines, or one line against the period before (grey, dashed). Each ends in a dot with its name beside it, over two lines when it is long, and where the line itself ends when it stops early; a name is never cut. Only a chart under 320 px has the names above it, because beside the lines they would take more room than the lines. A sentence says what it shows, and the table behind it holds every figure; with no figure at all one sentence stands in place of both. Its side always starts at nought. |
| Bar chart, `BarChart` (*plain*) | Figures against each other in one colour, each with its name and its words; the chart is itself the table. Nought has no bar, and with nothing to show one sentence stands in its place. |
| Tick box, `CheckField` (*plain*) | Something that is so or not, sent with its form. The whole of its words can be pressed, 44 px on a phone. A `Checkbox` alone is 16 px: whoever uses it puts a label of 44 px around it on a phone, as the data grid does. |
| Radio buttons, `RadioField` | One of a few: a list with details; `cards`, each a box of its own and side by side where there is room, for a choice that a page turns on, where one that cannot be chosen says why; `chips` in one row for two to four short words among a list's filters; or a `switch`, one bar of two or three parts, for what the page under it shows. The arrow keys move the choice. Views with an address of their own are page tabs. |
| Switch, `Switch` | A setting that takes effect at once; what waits for Save is a tick box. |
| Filter, `FilterToggle` | On or off, at once; a tick shows it is on, so it never looks like the main button. |
| Number, `NumberStepper` | A box with a minus and a plus, inside a `Field`; the arrow keys change it. The steps are for the buttons and the arrows, and they stop at the least and the most. What is typed stays as it is typed and is what the page is given; a number that cannot be (more than is left, a part of a piece, too many decimals) is refused in words at the field (`numberProblem()` in `@shakti/ui/number-value`), never made another. A comma counts only between thousands, `1,200` or `1,25,000`: any other stays in the box, which says how to write the number (`useCommaWords()`). No box has `type="number"`, since the browser drops the comma of "7,5" as it is typed. |
| More, `MoreMenu` | What a page offers beside its main button. Serious ones stand last under a line, in the danger colour, and open a question. One that cannot be done now stays within reach with its reason. The menu's code loads on first use, and the button shows the kit's wait until it is there. |
| Question, `Question` | Before a serious action: what happens and what does not come back, and the act in its own words on the button, never "Yes". The way out has the focus, and a question longer than its box still opens at its title. Where a record must keep a reason it asks for one, and it has room for one field of the caller's above it (a weight, a day, a month, one of a list): the question then opens on that field, unless the act is serious, and says all that is missing at once, aloud at each try. A press beside it does not close it; focus returns to what opened it. Its code loads once the page is idle; one asked before that darkens the page and says that it is coming. |
| Changed since, `ChangedFacts` | What another person changed between the page and the press, in a question (its `changed`) or above the buttons of a form: that it changed, who changed it last and when, and each fact as it was read and as it is now. A fact that it can only name brings a button that opens the page again, and until then the press stays refused. It takes the focus as it comes, so it is read out once and a hurried Enter agrees to nothing; what was written stays, the next press is of what it shows, and it stands until the page is read again or the press passes; a press that then fails for another reason says so beside it. |
| Search box with suggestions, `SuggestBox` | Inside a `Field`; the caller finds the first few. It shows only the answer to the last words typed, and says when it is looking, found nothing or failed; the caller's `find` rejects when the search did not work, or the box says that nothing was found. The arrow keys move through the list, Enter chooses, Escape closes the list and not the dialog around it; nothing is chosen by itself. The words under the list say how many there are and how to narrow them, so no list is cut in silence. |
| List beside the chosen item, `ListBeside` with `BesideRow` | Side by side where there is room (`lg`, with the menu open), the list 300 px wide, or 264 px for a queue of names (`listWidth="narrow"`); otherwise one at a time, with the way back above the item. The chosen item is the caller's, best kept in the address. The focus goes to the item as it opens and back to its row, and the list stands where it was left. |
| Something not sent yet, `HeldNotice` | A press that waits before it is sent (`useHeld`): what happens and in how many seconds, with Undo. The clock stands still while the pointer or the focus is on it, and goes on when both have left; each leaving is told to the hook, also after Undo, when it starts nothing. The hint that the clock waits is left out for a finger. It is read out once, not each second. It never says that something is done. |
| Bar against a limit or a goal, `LimitBar` (*plain*) | The figure and the limit in words, and a bar of one or two named parts. Over a limit the bar goes on past a mark, with a sign and by how much in words; a goal that is met says so. On the way to a goal, `due` marks where the figure should be by now, as in Targets: the page says once what the mark means, and the caller's words say who is behind. Where nobody has set a limit there is a sentence and no bar. |
| Fold, `Fold` (*plain*) | What few people need, behind its name and how many it holds ("Earlier rates"): the browser's own `details`, which the browser opens for a word found inside and for a plain `<a>` to something inside. |

### Icons
`@shakti/ui/icons` is the one table: a drawing for each screen, action and state, by the name of the thing (`StockIcon`), so one drawing means one thing everywhere; a test refuses a drawing used twice, but for an area and its main screen. They have two sizes: 18 px in the menu and the top row, 16 px in a button, a row or a sentence. An icon stands beside its word, except these eight, each named for a screen reader: Search, Agent Inbox, Notifications, Talk to Shakti, Help, More, Close and Calendar; and, in a list whose rows are ordered by hand, each row's Move up, Move down and Remove, named with the row they act on. Stock has the boxes and an item the package; of the visit schedule, leave and attendance only the schedule has a calendar. The menu (`apps/web/src/nav.ts`) and the logo in it are drawn from one file, `/menu-icons.svg`, made from this table, so that they weigh on no page's script.

### Returning focus from a dialog
For a dialog opened from a menu item, focus returns to the menu's button (a card's or a row's Actions button). Such a dialog names its places through `returnFocusTo` on `DialogContent` or `SheetContent` with `useFocusTargets` (`packages/ui/src/return-focus.ts`), with a fallback such as the column heading when the button has moved out of sight, so focus never falls to the page. A place that is hidden, disabled, inside an `inert` part of the page or not focusable is passed over (an `aria-disabled` control still counts); when no place takes focus, Radix returns it as it would anyway.

## 7. Theme behaviour
- Default **System**; override **Light / Dark** and **Stronger contrast** from the person's menu, stored on the user profile and mirrored in a cookie for server rendering. Until a contrast is chosen, its switch shows what the device asks for.
- `next-themes` with `attribute="data-theme"`, `defaultTheme="system"`, `enableSystem`, `disableTransitionOnChange`; inline pre-paint script prevents a flash.
- `color-scheme` is set on `:root` so native controls match. `<meta name="theme-color">` per scheme.
- Logos: one per company, its newest logo file on Settings › Companies, printed on every document (print is always light). Photos and maps get a 6% dim overlay in dark mode, applied when they first appear with projects and the field app in Phase 4.
- The Android app reads the phone setting via `useColorScheme` and honours the same override from the profile.
- The public website follows the visitor's system setting.

## 8. Token delivery
`packages/tokens` holds the three theme inputs (§2.1), the fixed status and chart hues, and the LCH generator. Its build writes:
- `tokens.css`: `:root` light values, dark values under `:root:not([data-theme="light"])` inside `@media (prefers-color-scheme: dark)`, and again under `:root[data-theme="dark"]`; `.theme-light` and `.theme-dark` classes carry each theme on one element, so the `/design` page shows both side by side; the high-contrast variant (§2.1) repeats the pattern under `:root[data-contrast="high"]`, with its system-dark and explicit-dark blocks, and in the `.theme-light-high` and `.theme-dark-high` classes; and once more under `:root:not([data-contrast])` inside `@media (prefers-contrast: more)`, for a person who has not chosen (`data-contrast` is `high` or `standard` once they have).
- `tailwind.css`: Tailwind v4 `@theme` mapping (`--color-bg: var(--bg)` …) and shadcn/ui variable aliases (`--background`, `--foreground`, `--primary`, `--primary-foreground`, `--muted`, `--border`, `--ring`, `--destructive`).
- a typed object of the generated values, exported from the package for the Android app (NativeWind) and for chart colours.

```css
:root {
  /* neutrals generated from base #FFFFFF, accent #5E6AD2, contrast 30 */
  --bg: …; --surface: …; --surface-2: …; --surface-3: …;
  --text: …; --text-muted: …; --text-subtle: …; --border: …; --border-strong: …;
  --accent: #5E6AD2; --accent-hover: …; --accent-text: …; --accent-fg: #FFFFFF; --accent-soft: …;
  --focus: #5E6AD2;
  --success: #15803D; --warning: #B45309; --danger: #B91C1C; --info: #0369A1;
  color-scheme: light;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    /* neutrals generated from base #08090A, accent #5E6AD2, contrast 30 */
    --bg: …; --surface: …; /* … */
    --accent: #5E6AD2; --accent-text: …; --accent-fg: #FFFFFF; --focus: #5E6AD2;
    --success: #4ADE80; --warning: #FBBF24; --danger: #F87171; --info: #38BDF8;
    color-scheme: dark;
  }
}
:root[data-theme="dark"] { /* identical to the dark block above */ }
```

## 9. Accessibility and formats
- WCAG AA: contrast, focus order, keyboard operability, labels on every control, `aria-live` for toasts and queue updates.
- English strings via `next-intl` from one catalogue; no concatenated sentences; plurals through ICU messages. `<html lang="en">` on every page.
- Numbers: ₹ with paise, lakh/crore grouping (`12,34,567.00`). Dates DD-MM-YYYY, times 24 h IST.
- Name search tolerates spelling variants of Indian names (trigram matching). Text a customer sends in Devanagari, such as a WhatsApp message, is shown as received with the device's own fonts.

## 10. Quality checks
- Contrast check over both themes in CI.
- Playwright journeys for every screen (`apps/web/e2e`) with axe over WCAG 2.1 A and AA and screenshots in desktop light, desktop dark and a 400 px phone, made and compared only in the Linux Playwright image (`pnpm --filter web e2e:snap`, and CI), with only times, the bot-check widget and generated codes masked (the lists are shown for a snapshot company only the seed writes, so their rows are real and the same every run); the caller workspace, quote builder and print templates have theirs (`calling.spec.ts`, `quotes.spec.ts`, `print.spec.ts`), and the scheduling board's joins when it is built.
- A preview page at `/design` in the BOS, open under its address and in no menu, renders every token, type size and component in light and dark side by side, with the contrast ratio of each generated colour; `/design?view=parts` and `/design?view=more` hold the shared parts of §6 in every state (two, because one page of them all is longer on a phone than a browser can picture), and `/design?view=form` the page of a form.
- Source-rule tests over `apps/web/src` (`style-rules.test.ts`) and `packages/ui/src` (`source-rules.test.ts`) fail on a class that steps around the tokens (a bracketed colour, type size, weight, line height, radius, blur or space, a weight outside the three of §3, or one of Tailwind's text sizes) and on a colour or type-size class no token makes, which Tailwind drops without a word; each file keeps a short list of exceptions, each with its reason.
- A screen that is not there and one that fails have one look, the kit's failed state with a heading (`components/screens/screen-message.tsx`): what happened, and at most two buttons, the useful one first. A record that is not there is named by its kind, from the address alone, with the way to its list, and has the same words whether it is gone or not the person's to read, but for one: a customer or a quote that a notice told the person of while its lead was theirs, and that they no longer read, "is now with a colleague" (`wentToColleague()`), which says nothing the notice did not; a screen the person may not open is only a screen that was not found. A BOS screen that fails keeps the app shell (`app/(bos)/error.tsx`), so the menu, company switcher and search stay; it names a reference only when there is one. A read that failed is never shown as nothing: a panel says what it could not show (`ReadFailed`), and a page's own read through `FailureMessage`, both with Try again where asking again can help. A part of the shell that fails to load (help, the phone's menu, the company switcher, search, notifications, the person's menu) says so by itself in a toast that stays, with Try again and Close, which can be pressed over an open sheet (`components/shell/shell-part.tsx`), and the page with a half-filled form stays.
- An address that opens nothing shows the not-found screen inside the shell (`app/(bos)/not-found.tsx`), in the shell's one main region. When the address is a record the person may read in another of their companies, it names that company and offers the list of the company shown, or the way back; it says nothing of a record they may not read. A change of company keeps a list's filters (a state, a date, a business line, typed text) and drops the ones that belong to the company left (a person, a record, the place in the list).
- First-load JavaScript per page is checked in CI against `apps/web/js-budget.json` (`pnpm --filter web js-budget`, gzip), which holds each page's limit, its measured size and the reason for it; a page it does not name fails (BLUEPRINT §11.4). The company switcher's and the person's menus, a grid's Columns and Views menus and its rows' Actions (`DeferredMenu`), the Views dialogs, the toasts and the search palette load after the page. While one of these menus or a Views dialog is on its way, the button that was pressed shows `Button`'s `pending` look (a spinner over its label); one that arrives after the person has pressed or focused something else stays shut until the next press; and one that cannot be fetched says so in a toast, and the next press tries again (built in [fu-page-weight](runs/phase7/fu-page-weight.md)). The catalogue's sentences are compiled in the build (`next.config.ts`), so the browser is sent no parser of their patterns, and the last-resort error page carries only its own sentences, not the catalogue.
- Copy lint over the message catalogue, which also holds the print strings, and the template JSON files under `packages/contracts/src/templates` (none yet; the first arrive in Phase 2); caller scripts and voice prompts join it when they exist (§11.4).

## 11. Voice and copy
The people who use Shakti Prime are tele-callers, store staff, engineers in the field, accountants, managers and farmers on WhatsApp. Copy is written for them. This rule covers every word a user can read or hear: screen labels, buttons, table headers, empty states, validation and error messages, success toasts, notifications, WhatsApp and email templates, PDFs and labels, help text, onboarding, caller scripts, and the voice assistant's replies. Screens, messages, emails and documents are in English; Hinglish is used only in the spoken channels of §11.5.

### 11.1 Rules
1. **Plain language.** Everyday words, short sentences, one idea per message, active voice. Say what happened, then what to do. English at a reading level a new tele-caller understands on day one.
2. **No technical words, ever.** The user never sees error codes, HTTP statuses, stack traces, table or column names, internal command names, vendor names, or developer vocabulary. Every domain error code maps to a plain sentence in the message catalogue. If the system cannot explain a failure simply, it says "Something went wrong on our side. Please try again in a minute." and shows a short reference number the support person can look up.
3. **Final, product-specific copy only.** No placeholder, sample, dummy or generic text anywhere a user can see it: no "Lorem ipsum", "TODO", "TBD", "Sample", "Test", "Placeholder", "Coming soon", "Foo", "Example", "Insert text here", and no invented names, phone numbers or amounts in templates, previews, seeds shown to users, screenshots or PDFs.

   Every string is the wording the product ships with. The one exception is the `/design` preview: to show formats it may use invented figures, places, product sizes, document numbers and serials, and it says on the page that they are not records; it never shows an invented person, phone number or company identifier.
4. **Consistent names.** One name per thing across the whole product: Lead, Customer, Site, Quote, Order, Dispatch, Project, Proforma, Payment, Engineer visit, Price list, Stock, Kit, Serial number, Warranty claim. Never mix "opportunity" and "lead", or "SO", "Sales Order" and "Order", on screen.
5. **Numbers and dates the Indian way.** ₹ with lakh and crore grouping, DD-MM-YYYY, 24-hour IST, kW and HP with a space ("5 HP", "3.3 kW").
6. **Respectful and direct.** Customers are addressed by name with "ji" ("Ramesh ji") and, in Hinglish, as "aap"; staff messages use first names. No exclamation marks, no jargon, no blame ("Please check the phone number" rather than "Invalid input").
7. **One language per surface.** Everything shown on a screen, sent as a message or email, or printed is English. Hinglish appears only in the spoken channels of §11.5. A catalogue, template or print file containing a Devanagari character fails the build.

### 11.2 Banned words on screen
`error code`, `exception`, `stack trace`, `null`, `undefined`, `NaN`, `payload`, `request`, `response`, `API`, `webhook`, `token`, `session expired` (say "Please sign in again"), `sync failed` (say "Some changes haven't reached the office yet"), `cache`, `timeout`, `server`, `database`, `RLS`, `entity_id`, `DTO`, `JSON`, `UUID`, `invalid`, `unauthorized`, `forbidden`, `403`, `404`, `500`, `Supabase`, `Vercel`, `Meta`, `Exotel`, `LiveKit`, `Claude`, `Lorem ipsum`, `TODO`, `TBD`, `placeholder`, `sample`, `dummy`, `foo`, `bar`, `test`, `coming soon`, `example`, `insert text here`.

### 11.3 Examples
| Situation | Copy |
|---|---|
| Save failed (network) | "We couldn't save this quote. Check your internet connection and try again." |
| Permission denied | "You don't have access to this. Ask your manager if you need it." |
| Stage move blocked | "Add the customer's village and pump depth before moving this lead to Qualified." |
| Credit block | "This order is on hold. Shree Traders has ₹1,20,000 overdue for more than 30 days. An Executive can release it." |
| Empty queue | "No calls due right now. New leads appear here as they come in." |
| Dispatch gate | "Enter the e-way bill number before this dispatch can leave the godown." |
| A link pressed with no signal, or a place chosen in the search box (the page stays, `NoSignalGuard`, `noSignal()`) | "You have no signal. This page stays as it is. Press the link again once you are back online." Where the page's band or its filters say already that there is no signal, only the last two sentences. |
| Company changed in another tab, with work in hand | "Another tab now shows Shakti Motor Pumps. This tab still shows Shakti Supreme, and something in it is not saved or not finished. Go on here, and your other tabs come back to Shakti Supreme too. If you change this tab, what is not saved is lost." |
| Field app offline | "You're offline. Your work is saved on this phone and will reach the office when you're back online." |
| WhatsApp visit confirmation | "Ramesh ji, engineer Suresh will visit on 14-10-2026 at 10 AM for your solar pump. Reply here if you need a different time." |
| Caller script opening (Hinglish) | "Namaste Ramesh ji, main Agro Solar Hub se Priya bol rahi hoon. Aapne solar pump ke baare mein poocha tha. Kya abhi do minute baat kar sakte hain?" |
| Unexpected failure | "Something went wrong on our side. Please try again in a minute. Reference: 8F3K2Q" |

### 11.4 Where copy lives and how it is checked
- All user-facing strings sit in the `next-intl` catalogue (`apps/web/messages/en.json`) and the field app catalogue, keyed by screen and purpose. Nothing is inlined in components.
- No page carries the error sentences (`errors.*`): they are one file under a name made from its content (`apps/web/src/i18n/error-words-file.ts`), which the browser asks for once after the page stands and keeps. A client component says one only through `FailureMessage`, `useFieldFailure()`, `ErrorFact` or `useSayError()`, and calls a server action through `useCommand()`, `useQuery()` or `settle()`, which wait up to four seconds for the file when a failure comes before it. When it cannot be had, the short set on every page speaks (`short-errors.ts`): the connection, the sign-in, too many tries, our own side with its reference, and for the rest that nothing was saved. An answer that got lost never claims that, since the change may have been saved. An error sentence has no values to fill in. A page that opens with a failure brings its sentence with it (`firstFailure()`), and one that shows a record's reason brings that (`PageErrorSentences`).
- WhatsApp and email templates live in `packages/contracts/src/templates` in English with their approved Meta template names. Caller scripts and voice prompts live beside them in two variants, `hinglish` and `en`.
- Print and PDF templates take every string from the catalogue.
- The copy lint (`tools/copy-lint`) runs in CI over the catalogue, which holds the print strings too, and the template JSON files under `packages/contracts/src/templates`, of which there are none yet (the first templates arrive in Phase 2); caller scripts and voice prompts join it when they exist. It fails on any banned word or placeholder pattern, an exclamation mark or a Devanagari character, and on a string over the length set for its key in `tools/copy-lint/copy-lint.config.json`: 24 characters for the button keys listed there, 60 for titles and 30 for the product name.
- Copy review is part of the UAT sign-off per role: a real user of that role reads every screen, and a tele-caller reads every Hinglish script aloud.

### 11.5 Hinglish for spoken channels
- **Where:** tele-caller scripts and the Caller Co-pilot's suggested lines; the voice agent's speech on customer calls and in Talk to Shakti; training videos and live sessions.
- **Script:** Roman letters only, the way callers and customers type Hinglish on their phones. The speech engine may convert a line to Devanagari internally so it is pronounced correctly; that text is never shown, stored or logged.
- **Which variant:** a customer's `preferred_language` (`hinglish` by default, or `en`) picks the voice agent's language on their calls and the script variant a caller sees for them. It never changes screens, WhatsApp, SMS, email or documents, which are always English.
- **Spelling:** one spelling per word, so scripts read the same everywhere: aap, ji, haan, nahin, theek hai, dhanyavaad, abhi, kal, paise, bijli, kisan, kheti, sarkari yojana. Product and document names stay in English as in rule 4 (solar pump, quotation, subsidy, installation, order).
- **Tone:** spoken, warm and short, as a good caller talks: one question at a time, the customer's name with "ji", no English jargon a farmer would not use.
