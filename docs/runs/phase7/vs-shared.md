# Four things several visual slices need (vs-shared)

| | |
|---|---|
| Branch | `feat/vs-shared` on GitHub, from `main` once `fix/fu-sales-truth` has merged. It adds no migration |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)), as the lead confirmed: it loosens a security header, and two of its reads cross companies |
| Usage | the outline by the lead on the PC; the brief drafted by seat 3 (lane 578) in the cloud; both Opus 5.6 at high, 23-12-2026; built by seat 6 (lanes 648 and 672) and its one fix round (lane 725), Opus 5.6 at high |
| State | built whole, reviewed twice and every finding mended; in the merge queue |
| Next step | none; `vs-leads`, `vs-projects`, `vs-money` and the settings stand on it |

## Brief
Four small things that several area slices would otherwise each build: pictures from the file store drawn on a page, the rule for a lead that is ready to quote, an action that waits ten seconds before it is sent, and the count of open leads. **No screen, menu, word on a screen or right changes here.** Each user takes its part by the names below.

**Read first:** [the visual build's rules](visual-build.md); border 1 of `visual-borders.md` on the branch docs/visual-borders (`git show origin/docs/visual-borders:docs/runs/phase7/visual-borders.md`), which the lead has confirmed; BLUEPRINT [§6.1](../../01-blueprint.md#61-tenancy), [§7.10](../../01-blueprint.md#710-application-security) and [§8.3](../../01-blueprint.md#83-price-master-quotes--sales-orders); PRD [TEL-03 and SAL-04](../../02-prd.md); [SECURITY §8](../../07-security.md#8-application-security); [ARCHITECTURE §9](../../04-architecture.md#9-files-masking-and-print); the run file of fu-sales-truth, point 2. Read at: `main` 56f66893a, `fix/fu-sales-truth` 82822c2ba, docs/visual-borders be08f623a, and the briefs named under "Built beside you".

A choice marked "(the lead confirms it)" is this brief's own.

**It waits for** fu-sales-truth alone: `list-board-leads.ts`, `across-companies.ts` and `list-leads.ts` are read and changed as that branch leaves them. It waits neither for the kit nor for the shell. `leads`, `sales`, `projects`, `money`, `settings`, `settings-work` and `assistants` wait for it (`customers`, `visits` and `people` through the first part of their area).

### (a) Pictures from the file store
1. **The policy.** `contentSecurityPolicy()` (`apps/web/src/csp.ts:49`) says `img-src 'self' data:` today. It becomes `img-src 'self' data:` and then `fileOrigins`, the list the function already receives and already gives to `connect-src` and `media-src`. `proxy.ts` passes that list today and does not change.

   | Origin allowed for pictures | Since | What it is for |
   |---|---|---|
   | `'self'` | today | the app's own pictures; on a developer's machine and in CI also the files, which come from `/api/v1/files/local/<token>` |
   | `data:` | today | the QR code of the second factor (`components/auth/two-factor-forms.tsx:212`) |
   | `https://<FILES_BUCKET>.s3.<AWS_REGION>.amazonaws.com` | **new** | one bucket, the environment's own, for example `https://shakti-prime-dev-files.s3.ap-south-1.amazonaws.com`. Only when `FILES_BUCKET` and `FILES_KMS_KEY_ID` are both set (`fileUploadOrigins()`); otherwise the line stays as it is |

2. **Why nothing wider is needed.**
   - Every signed address names that one host: `presignGet()` signs for the bucket in its region, and `s3-store.test.ts:62` holds the host. Our bucket names have no dot (`infra/aws/files.yaml:134`), so the address never takes the form `s3.<region>.amazonaws.com/<bucket>`.
   - **Never `https:`, `*.amazonaws.com` or `s3.ap-south-1.amazonaws.com`:** with those, markup that slipped into a page could send what it reads, in a picture's address, to a bucket of anybody's.
   - **No `blob:`:** the only addresses made with `createObjectURL` are CSV downloads. **No map origin:** the schedule's tiles are fetched, under `connect-src`.
   - **`frame-src` and `object-src` stay:** a PDF opens in its own tab, as today.
   - The page can already send to and play from the same host, so the change opens no new place for data to go. The bucket blocks public access: an address with no valid signature answers nothing.
   - Every page gets the one policy, the public ones too, as `connect-src` and `media-src` do today. A policy per page would be a second rule to keep.
   - The picture needs no `crossorigin`. Do not set it: a picture that is only drawn asks for no CORS answer.
3. **SECURITY §8, its first line,** gains: "a page draws pictures from its own address and from the environment's file bucket alone (`apps/web/src/csp.ts`)". The comment above the function says the same.
4. **One picture viewer,** `apps/web/src/components/files/picture-viewer.tsx`, built of parts that are on `main` (`Dialog`, `Button`, `Skeleton`). The kit's new parts can take their place later without a change for its users.
   - `Picture` draws one file: its loading shape, then the picture, or a sentence with Try again. `PictureViewer` adds "Picture 2 of 6", Previous, Next, and See it larger, which opens a dialog that is loaded when pressed.
   - **It is told how to open a file** and never decides: the prop `sign` is `openFile` unless the user names another action. A customer's paper opens by `openDocument` alone, which records the opening of an identity or bank paper. So nothing is signed before it is shown: the next picture is never fetched ahead.
   - **Never kept:** the address lives in the component's memory while the picture stands there. It goes into no URL bar, log, storage or error report, and `referrerPolicy="no-referrer"` is set.
   - **The address ends after 15 minutes** (`PRESIGN_SECONDS`). A picture opened again after 10 minutes is signed again. A picture that fails is signed again once, as the vault's player does (`knowledge-file-screen.tsx`); a second failure shows the sentence.
   - **A file that is no picture** (a receipt may be a PDF) shows Open the file, by the `useOpenFile()` that exists. The viewer has to know the kind, and `ExpenseLineDto` holds a file's id alone (`contracts/src/finance/expenses.ts:90`), so **`openFile` also answers `contentType`**, one field more from the row it has read (the lead confirms it). Where an action gives no kind, the viewer tries it as a picture, and a failure offers Open the file.
   - **Look:** the design system's 6 % dim on photos in the dark theme (§7), which no code holds yet; the picture fits its frame uncut; no animation. Buttons of 44 px; Left and Right work in the dialog; the text for a screen reader comes from the user of the part, who knows what the picture is.
   - Words go under a new group `pictureViewer` in `en.json`. **A page that draws the viewer adds that group to its line of `i18n/client-namespaces.ts`.**
   - Not built: zooming by hand, turning, a caption (`projects` has it) and signing thirty files in one call (`projects` has that too, and hands `sign` a function that gathers them). The kept picture may be 4,096 px wide and no small copy exists, so a tab of thirty is heavy: `loading="lazy"`, and `projects` measures it.
5. **No page of this slice draws it,** so nobody sees it on a screen before `projects` or `money` does. Its proof here is its rendering tests and point 6 (the lead confirms it; the other way is a line on `/design`, which is the kit's until it merges).
6. **A browser proof of the policy** (the lead confirms it). Locally a file comes from the app itself, so no journey can show a fault here. A new `apps/web/e2e/content-policy.spec.ts`, in one project, answers a made-up page through Playwright's `page.route()` with the header `contentSecurityPolicy()` writes for a made-up bucket. A picture from that bucket is drawn; one from another bucket, one from `s3.ap-south-1.amazonaws.com` and one from any other site are refused, each with its `securitypolicyviolation`. Nothing leaves the browser.

### (b) Ready to quote, the rule whole
The two briefs say it differently. `leads`: at Qualified or past it, sized by today's engine, no live quote. `sales`: sized where the work needs a size, a price list in use, no live quote. Neither has the size's bounds or the chosen pump, on which `sales.quote.create` refuses. **One rule for both, which agrees with that command's guards** (the lead confirms it):

| Asked in this order | Else | From |
|---|---|---|
| The lead is open and not archived | `closed`, or `later` for one set to follow up later | `opportunities.state`, `archived_at` |
| No quote stands: none accepted, and none in draft or sent that has not run out | `quoted` | `shownQuoteState()`, so a quote past its day no longer counts, even before the daily job has marked it |
| It is at its pipeline's Qualified stage or past it | `too_early` | `needsQuote` of the converters' board, taken out as a function they share. A pipeline with no live Qualified stage is always `too_early`, as today |
| Farmer pumps and home rooftop only: the newest size of the kind that work needs, recorded by a person, is from today's engine and within bounds; for a pump, a pump was chosen | `missing`: `size_missing`, `size_old`, `size_out_of_bounds` or `pump_not_chosen` | `SIZED_KIND` (`sizing/quote-facts.ts:32`), `SIZING_ENGINE_VERSION`, `sizings.in_bounds`, `item_id` |
| Farmer pumps only, once the size holds: the sized pump is on sale, priced on the list below and has a tax rate today | `missing`: `pump_unavailable` | `items`, `price_list_items`, `tax_rates`, as `loadQuoteSources()` and `resolveRate()` ask (the lead's word on the first review) |
| The customer has a price tier, and an approved list of that tier is in use today for the company, else for the group | `missing`: `price_tier_missing` or `price_list_missing` | `quoteTier()`, `livePriceList()`, the day in India |
| Everything holds | `ready` | |

7. **`packages/domain/src/sales/ready-to-quote.ts`** holds the rule as a pure function, `quoteReadiness(facts, now)`. A lead with two gaps names both, size first, so `sales` can offer the first step.
8. **`packages/domain/src/queries/sales/quote-readiness.ts`** (new; the lead confirms the second file) reads the facts of at most 200 leads at once, `CONVERTING_BOARD_LIMIT`, and calls the rule: `quoteReadinessOf(ctx, { leadIds }, now)`. Without it both users would write the same four reads. It is for people, not assistants, as the converters' board is, and asks for `crm.lead.read` and `sales.quote.create` at `own` and for `pricing.read`; without them it refuses, because a person who may not read price lists would be told there are none. A lead the person may not quote (`app.scope_ok('sales.quote.create', …)`, the insert policy's own test; `reader-parity` proves that the reader's pool may call it) is absent from the answer, never "missing".
9. **What it does not promise.** The pump on the quote being the sized one, the panels' origin and the sanctioned load depend on the lines, and are judged when the quote is made. The comment and the words of both users must not claim more than "ready".
10. **Said for the lead, not changed here:**
    - `sizing_missing` of the converters' list asks a size of every kind of work but dealers (`next-best-action.ts:41`), while a quote needs one for pumps and home rooftop alone. Once `leads` adds `quote_ready`, a commercial lead without a size would show both "ready" and "size it". `leads` should take the size's part of this rule for both.
    - No tier follows from a customer's kind (`tierByAccountType` is empty, PRICE-1), so a customer whose list nobody has chosen is never ready.
    - A lead whose quote ran out is ready again here, and stands in `sales`' Follow up at the same time. Both are true; its words should send the person to quote again.
    - `leadHasLiveQuote()` still counts a quote that ran out until the daily job. An assistant reads it, so it stays.

### (c) The hold of an action
11. **`apps/web/src/components/screens/use-held.ts`:** the press is kept on the page for ten seconds and then sent once, by the action that exists. **Nothing is ever taken back:** Undo means it was never sent. The logic stands apart from React in `held-action.ts`, with its clock and its page handed in, because the web tests run without a browser (`apps/web/vitest.config.ts`).
12. **The rules, for both users:**
    - The idempotency key and the time of the press are made at the press. A key is sent once by the hold; the action of a second press gets its own. The same details pressed again while they are held are one press.
    - It is sent when the ten seconds end, when something else is held, when the page is left by a link, and when the tab is hidden, even while the clock stands still. Never twice.
    - The clock stops while the pointer or the keyboard is on the notice and goes on with what was left, also when a second press takes the place of the first on the same notice. Undo works until the send begins, and answers `null` after that.
    - **Two held one after the other:** the first is sent at once and the second waits its own ten seconds.
    - **Closing the tab: the two briefs differ.** `leads` sends at once, `insight` says nothing has run. Here (the lead confirms it) it is sent at once, and the browser asks its own question while something is held or on its way. A browser on a phone may ask nothing and a closing page may lose the request, so the words never say more than "goes in 10 seconds", and "sent" only after the answer.
    - **A refusal gives the press back** with its input and its key, also when the page that held it is gone (`gone: true`, for a toast). **An answer that never came may have been saved:** sending the same input again uses the same key, so a call is not recorded twice. A changed input gets a new key.
    - An ended sign-in goes to sign-in as `useCommand` does (`signInAfter()`), after the user of the hook has been told.
    - The listener for closing is on the page only while something is held or on its way: it would otherwise keep the page out of the browser's back cache.
13. **The hook draws nothing and re-renders its page only when something changes,** not each second: it gives `endsAt`, and the notice counts by itself. The notice with a button and a clock is the kit's. What may be held is each user's: `leads` holds only an outcome saved on one press, `assistants` every decision of the inbox.
14. **Check in the installed Next.js** (16.5) that an action called while the page is being left is still sent. By reading `next/dist/client/components/app-router-instance.js`, actions wait in one queue and a navigation goes past them, dropping the state of the one that runs but not its request. An action behind a slow one is lost if the tab closes: one more reason for the words above.

### (d) Open leads by stage and by person
15. **`packages/domain/src/queries/crm/open-leads.ts`,** two functions and no more. Open means `state = 'open'` and not archived. Both ask for `crm.lead.read` at `own` or wider, refuse a company outside the request, and answer rows that name their company; a stage or a person with none has no row.

    | | `openLeadsByStage` | `openLeadsByPerson` |
    |---|---|---|
    | Table | `opportunities` alone | `opportunities` alone |
    | Policy | `opportunities_read`: the companies of the request, then the whole company, the person's team there, or their own leads | the same |
    | Filter | pipelines and companies named by the caller, with `scopeFilter()` (`list-leads.ts`) for the owner and team indexes | people and companies named by the caller |
    | Index, by reading | `opportunities_pipeline_stage_idx` (pipeline, stage) or `opportunities_open_created_idx` (company; open leads only); `_entity_owner_idx` or `_entity_team_idx` for a narrower reader. The planner decides: name what the plan shows | `opportunities_entity_owner_idx` (company, owner). It holds no state, so a person's closed leads are read too |
    | Cost | **Measured, for the nearest read there is** (`pipelineByStageSql`, two joins more): 9.2 ms for a General Manager and 5.7 ms for an Executive at about 6,400 leads (the run file r1-targets of Phase 1). **Estimate** at 50,000 leads in four companies: 15 to 25 ms for one company, 40 to 80 ms for all four | **Measured, for its first step:** 2,000 leads of one person come off that index in 1.3 ms ([calling](../../04-architecture-appendix/calling.md)). **Estimate** for 50 people with 20,000 leads: 15 to 40 ms |

    No migration, index or definer. If a plan passes 100 ms, report it; do not add an index.
16. **`listBoardLeads()` takes its count from here** (`list-board-leads.ts`, the first statement), so the board and the settings cannot disagree. That is why `openLeadsByStage` takes `states`, open alone unless told otherwise; the board hands over its own filter. `lead-board.test.ts` stays as it is and passes.
17. **Traps for the users, written in the comments:**
    - A stage cannot be removed while it holds open leads **or leads set to follow up later**, in any company (`app.stage_has_open_leads()`). `settings-work` therefore asks for `['open', 'nurture']` where it says whether a stage can go, and still needs the refusal's sentence.
    - A team belongs to one company, so a team lead with All companies chosen would be counted their own leads alone. A page that counts for them calls it through `readAcrossCompanies()`; the rows name their company, so the parts are put one after the other.
    - **"Holds 12 of 40":** the limit is per company and is judged by `app.handover_candidates()`, which counts every lead of the person there. A team lead's policy shows the leads of the team, so a lead still marked with an earlier team is not in the figure. `leads` should not say a person is full from this count (the lead confirms it; the other way is a definer, with its migration).
18. **Left as they are:** `homePipeline()` and `pipelineByStageSql()`, which Home and an assistant's tool read (`ai/ask/tools.ts:227`); `teamQueueCountsSql`, which ranks and does not only count; the definers of the handover.

### What each later slice takes
Import from `@shakti/domain` for (b) and (d). The names are fixed at the early check.

```ts
// packages/domain/src/sales/ready-to-quote.ts
export type QuoteGap =
  | 'size_missing' | 'size_old' | 'size_out_of_bounds' | 'pump_not_chosen' | 'pump_unavailable'
  | 'price_tier_missing' | 'price_list_missing';
export type QuoteReadiness =
  | { state: 'ready' }
  | { state: 'missing'; gaps: readonly QuoteGap[] }
  | { state: 'too_early' | 'quoted' | 'later' | 'closed' };
export function quoteReadiness(facts: QuoteReadinessFacts, now: Date): QuoteReadiness;

// packages/domain/src/queries/sales/quote-readiness.ts
export function quoteReadinessOf(
  ctx: ReadContext, input: { leadIds: readonly string[] }, now?: Date,
): Promise<ReadonlyMap<string, QuoteReadiness>>;

// packages/domain/src/queries/crm/open-leads.ts
export interface StageLeads { entityId: number; pipelineId: string; stageId: string; leads: number }
export interface PersonLeads { entityId: number; ownerId: string; leads: number }
export function openLeadsByStage(ctx: ReadContext, input: {
  pipelineIds: readonly string[]; entityIds?: readonly number[]; states?: readonly OpportunityState[];
}): Promise<StageLeads[]>;
export function openLeadsByPerson(ctx: ReadContext, input: {
  ownerIds: readonly string[]; entityIds?: readonly number[];
}): Promise<PersonLeads[]>;

// apps/web/src/components/files/picture-viewer.tsx
export type SignFile = (id: string) => Promise<ActionResult<{ url: string; contentType?: string }>>;
export interface ViewedFile { id: string; alt: string }
export function Picture(props: { file: ViewedFile; sign?: SignFile }): ReactNode;
export function PictureViewer(props: {
  files: readonly ViewedFile[]; shown: number; onShow: (index: number) => void; sign?: SignFile;
}): ReactNode;

// apps/web/src/components/screens/use-held.ts
export const HOLD_MS = 10_000;
export interface HeldAction<I> { input: I; key: string; pressedAt: Date }
export function useHeld<I, T>(options: {
  send: (press: HeldAction<I>) => Promise<ActionResult<T>>; // the time is in `pressedAt`, never in `input`
  onSent: (action: HeldAction<I>, data: T) => void;
  onRefused: (action: HeldAction<I>, failure: CommandFailure, page: { gone: boolean }) => void;
}): {
  held: HeldAction<I> | null;
  sending: readonly HeldAction<I>[];
  endsAt: number | null; // null while the clock stands still
  hold: (input: I, again?: HeldAction<I>) => void; // `again`: a refused press, whose key it keeps
  undo: () => HeldAction<I> | null;
  pauseProps: Pick<HTMLAttributes<HTMLElement>, 'onPointerEnter' | 'onPointerLeave' | 'onFocus' | 'onBlur'>;
};
```
`ReadContext` stands for `Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>`.

| Slice | Takes | What its own brief then drops |
|---|---|---|
| `leads` | `useHeld` for a call's outcome; `quoteReadinessOf` for its rule `quote_ready` (its place in the list, the word and the PRD's line stay its own); `openLeadsByPerson` for Give to someone else (its R7) | `use-held.ts` from its files; its own wording of the rule |
| `customers` | `openLeadsByStage` for the board and the kinds of work (part of its R9); `openLeadsByPerson` for Lead converters | nothing |
| `sales` | `quoteReadinessOf` and `QuoteGap` for Who a new quote is for (its R3). The page of leads, the search and, over 100 ms, the cut at 90 days stay its own | `ready-to-quote.ts` from its files |
| `projects`, `visits` | the policy; `Picture`, `PictureViewer`, `SignFile` for the photos of Survey and Checks | `csp.ts` from its files, and check 8 of its review list. Caption and signing many at once stay |
| `money`, `people` | the policy; `PictureViewer` for a receipt and a check-in's photo, both by `openFile`, as today. `money` speaks of "the audit it has today" for that photo; it opens through `openFile` (`team-attendance-screen.tsx:190`), which writes no audit row, so one would be new work for `people` | `csp.ts` and `receipt-viewer.tsx`, or that file as a thin caller |
| `assistants` | `useHeld` for a decision of the inbox | the hold as a piece of its own in its early check |
| `settings` | `openLeadsByPerson` for the list of people and Needs you: an Executive alone reads them, so the count is whole in the companies viewed | its own grouped read |
| `settings-work` | `openLeadsByStage` | the count to take out of `list-board-leads.ts` |

## Early check
Commit these with their tests, tests first, then stop with `report: vs-shared early check`. `leads` and `sales` write their own reads on these names.
1. **(a)** the policy with its cases in `csp.test.ts`, SECURITY's line, and `contentType` in `openFile` with its case in `apps/web/tests/files.test.ts`.
2. **(b)** the rule and its read. **(d)** both functions, and the board on the first.
3. The types of the viewer and of the hook as they stand above, with no more behind them than the lead needs to read them.
4. The plans of point 8's read and of (d).

After it: the hold, the viewer, the browser proof, and the last whole run.

## Tests
- **The policy,** each on the whole `img-src` line and not on a part of it: with no store it is exactly `img-src 'self' data:`; with one it gains that origin and nothing else; one of the two variables alone, a bucket name that carries a directive and a wrong region add nothing; the Sentry, socket and tile origins never reach `img-src`; `connect-src`, `media-src`, `frame-src` and `object-src` are as before. One case signs a `GET` with `s3FileStore` and finds its origin in the policy, so the two can never part.
- **The rule:** a case for each row of its table and for two gaps at once; the last instant of a quote's last day and the one after it; each of the four kinds of work. **A check against the command itself:** for every mix of size, tier and list, with lines that fit the size, `ready` and a `create` that its guards accept agree, and each gap goes with that guard's reason (`sizing_incomplete`, `pump_curve_out_of_bounds`, `quote_tier_missing`, `quote_price_list_missing`).
- **Its read,** on Postgres: a company's own list over the group's; a list ended, not begun, not approved, archived; an inactive tier; a newer size of an old engine over a good one; a size of the wrong kind; a size an assistant proposed. The Executive, a General Manager, a team lead, a Lead Converter and a Store Manager each see only their leads; a Cold Caller, Accounts, an assistant and a person without `pricing.read` are refused; another company's lead is absent; 201 leads are refused. The tier and the list equal those of `loadQuoteBuilder()` for the same lead.
- **The counts:** each role against a count by hand in the same request; a wrong company refused; Inventory, Field and HR refused; a closed, an archived and a follow-up lead left out, and the last let in by `states`; a person with leads in two companies while one is in the request; a team lead of two companies through `readAcrossCompanies()` equal to the sum of both; the board's counts equal to those of before.
- All three reads join `reader-parity.test.ts`, so both pools answer alike.
- **The hold,** on a clock of the test's own: Undo sends nothing; ten seconds send once with the key of the press; each way out sends once, also two at the same moment (the time ends as the tab hides); hidden while the clock stands still; pause and going on; a second press; Undo after the send began; a refusal with its input and key; an answer lost and sent again with the same key; the page gone before the answer; React's double mount in development sends nothing.
- **The viewer:** `sign` is called for the picture shown and no other; a PDF offers Open the file; one new signing after a failure, then the sentence; the address is gone from the markup after closing; the text for a screen reader is there. Logic that needs no browser stands in functions of its own, as `use-command.test.ts` has it.

**Plans:** `EXPLAIN (ANALYZE, BUFFERS)` under the policies, at 50,000 leads in four companies, a tenth of them closed, as the Executive, a General Manager, a team lead and a Lead Converter: both counts, and each statement of the readiness read for 200 leads. `tests/spike/converting-explain.ts` gains the readiness and a new `open-leads-explain.ts` the counts. The two nearest reads took 4.4 ms (sizes) and 6.5 ms (quotes) for 150 leads (the run file l1-converting of Phase 1). The four reads together are **an estimate** of 15 to 30 ms, not measured.

**Journeys and pictures:** `content-policy.spec.ts` alone is new and takes no picture. Run `leads` and `converting` as they are, for the board's count. No baseline changes, no page grows, and `js-budget.json` stays, so no `checks-ok` is needed.

**Skills:** `vercel-react-best-practices`, `web-design-guidelines`. Not `add-table` or `add-command`: there is neither.

## Files owned
- `apps/web/src/csp.ts`, `csp.test.ts`; the first line of SECURITY §8; `apps/web/e2e/content-policy.spec.ts` (new)
- `apps/web/src/components/files/picture-viewer.tsx`, its dialog and its tests (new); the group `pictureViewer` in `en.json`; of `actions/files.ts` the answer of `openFile` alone, with its case in `apps/web/tests/files.test.ts`
- `packages/domain/src/sales/ready-to-quote.ts` with its test (new); `packages/domain/src/queries/sales/quote-readiness.ts` (new)
- `apps/web/src/components/screens/{held-action,use-held}.ts` with their tests (new)
- `packages/domain/src/queries/crm/open-leads.ts` (new); of `list-board-leads.ts` the count alone
- `packages/domain/tests/queries/{quote-readiness,open-leads}.test.ts`, `packages/domain/tests/spike/open-leads-explain.ts` (new)
- **One line or word each:** the exports in `packages/domain/src/index.ts`; `SIZED_KIND` exported from `sizing/quote-facts.ts`; `needsQuote` in `converting-board.ts` through the shared function; the lines of `reader-parity.test.ts`; `converting-explain.ts`

After the merge, `list-board-leads.ts` is `customers`', the four older files of `components/files` are `projects`', and `converting-board.ts` is `leads`'. A later change to a file that is new here goes to the lead.

## Do not touch
- **Any other line of the policy,** `proxy.ts`, `next.config.ts`, the bucket's CORS rule and `infra/`.
- `packages/ui`, `packages/tokens`, `/design` (the kit); the shell; every screen. No page is changed to use a new part.
- **Any rule of a price, a size, a quote or a stage:** `workshop-defaults.ts`, `sizing/` but for the one word, `quote-facts.ts`, `quote-builder.ts`, the quote machine, `next-best-action.ts` (`leads` adds the row), `use-command.ts`.
- Policies, definers, grants, migrations, seeds. If a read cannot do without one, stop and report.
- `home.ts`; `packages/domain/src/ai` and every assistant's file; `leadHasLiveQuote()`.
- `use-open-file.ts`, `send-file.ts`, `wait-for-file.ts`, `photo-place.tsx`; `actions/documents.ts`.
- `docs/10-status.md`, `docs/11-decisions.md`, `CHANGELOG.md`, the PRD.

**Expect a small conflict:** `openFile` is also changed by fu-inbox-knowledge (it signs through `signUpload()`) and by fu-messaging-controls (voice notes refused). Their refusals stay and this slice adds its field to the answer. fu-settings-safety exports `leaveIfSignedOut()`: use it if it has merged.

## Review checklist
- **The header, line by line against `main`:** only `img-src` differs, by one origin, which a request, an address or a person can never influence. No wildcard, no `https:`, no `blob:`. With the variables unset the header is the same to the letter.
- **A signed address** is in no log, error report, storage, history or later markup, and nothing is signed that the person did not open. A customer's paper cannot be reached through `openFile`, as before; a check-in's photo still opens for its own person, HR and an Executive alone.
- **`ready` never lies:** take a lead of each kind of work it calls ready and make its quote; take one of each gap and see the command refuse for that reason.
- **Nobody learns of a lead, a price list or a count they could not read before.** No answer holds a price, a phone number or a name. The three reads run under the caller's policies, with no definer, and refuse before they read.
- **The counts** equal the board's, for one company, for four, and for a team lead of two.
- **The hold:** find a way to send twice, or to send after Undo, or to lose a press without a word: two events at once, a slow answer, a second press, the page left, sign-in ended. The key of a lost answer is used again; that of a changed input is not.
- **By keyboard and screen reader:** Undo's clock stops on focus; the dialog gives the focus back; the viewer's buttons have names and 44 px.
- No agent file, migration, policy, limit or baseline changed; the names and types are those of this brief, or the report says which changed and why.

## Questions for the lead
1. **Closing the tab while something is held:** sent at once, as here, or nothing sent, as `insight` has it?
2. **A price list as part of "ready" for the converters too?** Without it their list says ready where the quote is refused. Until the owner answers PRICE-1 that leaves out every customer with no list chosen.
3. **`openFile` answers the file's kind:** yes, or should each DTO that names a file carry it?
4. **The limit beside a person's count for a team lead** (point 17): the count they can see, as here, or a definer of its own in `leads`?
5. **Where the viewer is first seen:** on `projects`' or `money`'s pages, as here, or on `/design` once the kit has merged?

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-shared <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-shared blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Built beside you
| Slice | Where it stands | What it means here |
|---|---|---|
| fu-sales-truth (`fix/fu-sales-truth`) | built, waits for its review and prep | **merges first**: the board's query, `lead-sold.ts`, `readAcrossCompanies()` |
| vs-kit (`feat/vs-kit`), with `feat/vs-kit-looks` | being built | shares no file but `en.json`. It builds the notice with a clock, which `useHeld` feeds |
| vs-shell (`feat/vs-shell`) | brief drafted | may be built side by side; no file is shared but `en.json` |
| vs-home (`feat/vs-home`) | brief drafted | reads `homePipeline()`, which stays |
| vs-leads, vs-sales (`feat/vs-leads`, `feat/vs-sales`) | briefs drafted | start once this has merged; each brief still says "whichever merges first" or "import theirs": it is this slice |
| vs-projects, vs-money (`feat/vs-projects`, `feat/vs-money`) | briefs drafted | both list `csp.ts` as theirs; it is changed here, once |
| vs-insight (`feat/vs-insight`), its second part | brief drafted | takes the hold |
| vs-settings (`feat/vs-settings`), parts A and B | brief drafted | take the counts |
| fu-inbox-knowledge, fu-messaging-controls, fu-files-guides, fu-settings-safety, fu-papers | built or in review | the first two change `openFile`; the first and third change `use-open-file.ts`, which is only used here; fu-papers adds another file to `components/files` |

## Report
### 23-12-2026 (UTC), seat 6, lane 648: early check
In a cloud VM, in the worktree `vs-shared`, Postgres on 54331. Skills loaded: `vercel-react-best-practices`; `web-design-guidelines` too, but the guidelines it fetches from the web were not read, since no site beyond the registries may be reached.

**Taken in,** each by a merge commit, no migration moved:

| Branch | Commit | Conflicts |
|---|---|---|
| `fix/fu-ci-journeys` d3f2efb0a (`main`, #451 to #453) | `02f417521` | none |
| `fix/fu-sales-truth` | `95bb74490` | two, both with the queue's page-weight work: `lead-board-screen.tsx` (the late-loaded menu parts stay, and the actions are asked of the whole lead) and `list-dialogs.tsx` (both sides' imports; `istToday` comes from `screens/ist`) |

`main` is still to be taken in once both have merged.

**Built**

| Part | Files | Proof |
|---|---|---|
| (a) the policy, `contentType` in `openFile`, SECURITY §8 | `apps/web/src/csp.ts`, `actions/files.ts`, `docs/07-security.md` | `csp.test.ts`, 11 new cases (18 in all): the whole header to the letter with no store; an address signed by `s3FileStore` has its origin in the policy; one line more in an existing case of `tests/files.test.ts` |
| (b) the rule | `packages/domain/src/sales/ready-to-quote.ts`; `needsQuote` of the converters' board through `atQualified()` | 87 unit cases, 75 of them the rule against `quoteMachine`'s `create` guards |
| (b) its read | `packages/domain/src/queries/sales/quote-readiness.ts` | 19 cases on Postgres; a lead of each kind of work it calls ready is quoted by `sales.quote.create`, one of each gap is refused for that reason; tier and list equal `loadQuoteBuilder()`'s |
| (d) the counts, and the board on the first | `packages/domain/src/queries/crm/open-leads.ts`, `list-board-leads.ts` | 17 cases on Postgres; `lead-board.test.ts` unchanged and green |
| The types of the viewer and the hook | `components/files/picture-viewer.tsx`, `components/screens/use-held.ts` | types and `HOLD_MS` alone, no component or hook yet |

The denied, wrong-company and happy-path tests were run first against reads that answered nothing, and failed (19 of 19, and 16 of 17: the board's own count passed, as it should). The three reads and `readAcrossCompanies()` are in `reader-parity.test.ts`.

**Checks**

| Check | Result |
|---|---|
| `pnpm test:security`, whole, on a fresh database | db 3,588, domain 2,831, web 798 (3 skipped); 4 of 4 tasks, 30 min 53 s |
| `pnpm typecheck` | 12 of 12 |
| Unit tests | domain 4,366; web 1,968 (1 skipped) |
| ESLint on each folder touched; `pnpm format:check`; `pnpm copy-lint` | clean |
| `pnpm build`; `js-budget` | passed; 137 pages within budget |
| `pnpm db:docs`, `machines:docs` | no file changed |
| `check-doc-links.py` | two findings: no page links to this run file or to fu-sales-truth's |

A first whole run failed one db test (`fail-closed.test.ts`: 9 assistants for 6). The fault was in this slice's test, not in the product: the readiness suite made an assistant of its own and left it behind, once in each of three single runs. It would have failed any second suite run on one database. It names the seeded assistant now. The run above came after that fix; the lead had made the database fresh for it. The unfinished first run counts for nothing.

**Not run:** the journeys (`leads`, `converting`, `content-policy`) and the whole-repository lint, which belong to the last stage.

**Plans,** `tests/spike/open-leads-explain.ts`: 50,000 leads in four companies, a tenth closed, 80 people, a size of each kind per lead, a quote for two leads in three, 100 price lists. "Plan" is `EXPLAIN (ANALYZE, BUFFERS)`'s execution time; "read" is the middle of 20 runs without it, and the longest.

| Count | Executive, 4 companies | General Manager | Team lead | Lead Converter |
|---|---|---|---|---|
| By stage, plan | 28.7 ms | 4.6 ms | 3.2 ms | 0.6 ms |
| By stage, read | 21.8 (64.8) ms | 5.7 (14.1) ms | 4.2 (10.5) ms | 2.1 (4.4) ms |
| By person, plan | 16.4 ms (50 people) | 4.1 ms (20) | 3.6 ms (10) | 0.3 ms (1) |
| By person, read | 17.1 (21.2) ms | 5.4 (11.2) ms | 5.5 (38.8) ms | 2.1 (4.1) ms |

The board's one pipeline, as the Executive: 8.6 ms by plan, 9.4 (33.1) ms by read. By stage, the Executive's plan reads the table through, a General Manager's uses `opportunities_open_created_idx`, a team lead's `opportunities_entity_team_idx` with `_entity_owner_idx`; a converter's count by person uses `opportunities_entity_owner_idx`.

| Readiness of 200 leads | Executive | General Manager | Team lead | Lead Converter |
|---|---|---|---|---|
| Place and tier | 9.2 ms | 7.9 ms | 5.2 ms | 5.2 ms |
| Quotes | 25.2 ms | 29.4 ms | 11.3 ms | 11.6 ms |
| Sizes | 27.3 ms | 13.5 ms | 10.1 ms | 7.7 ms |
| Lists | 0.1 ms | 0.1 ms | 0.1 ms | 0.1 ms |
| All four, read | 65.6 (91.8) ms | 46.2 (76.2) ms | 44.0 (63.3) ms | 38.1 (53.3) ms |

**Every read is under 100 ms, but the readiness takes two to four times the brief's estimate of 15 to 30 ms.** Quotes and sizes come off their own indexes (`quotes_opportunity_idx`, `sizings_opportunity_kind_latest_idx`). The time goes to their read policies, for which the planner reads `opportunities` through once per statement, so it grows with the leads table and not with the 200 asked. No index or policy was changed.

**Names, for `leads` and `sales`:** as "What each later slice takes" has them. `QuoteReadinessFacts` is written out, and `Hold`, `HoldOptions`, `PictureProps` and `PictureViewerProps` name the shapes given inline there.

**Different from the brief**
- **`converting-explain.ts` is not changed;** the plans of the readiness are in `open-leads-explain.ts`. The brief's volume (four companies) is not that script's (20,000 leads in one).
- **`open-leads-explain.ts` leaves its rows behind.** The session's safety check refused the command that wrote and ran a first version, whose clean-up deleted rows; the version here deletes nothing, says so at its top, and stops when it finds its own rows.
- **The database on 54331 now holds those 50,000 leads: make it fresh before any suite or journey.**

**Assumptions**
- A lead's size has one gap at a time, in the order of the table: sizing it again answers whichever it is. "Two gaps" are one of the size and one of the price.
- A lead set to follow up later is `closed`: the rule asks for `state = 'open'`.
- `readAcrossCompanies()` is exported from the domain, one word in `index.ts`: a page cannot count for a team lead of two companies without it.
- The counts answer in order of company, then stage or person, so two calls compare.
- An id that is no id is refused as `validation_failed`, like a 201st lead; a lead named twice is answered once.
- Beyond point 9, the rule does not promise that the sized pump is still on sale or has a price and a tax rate; the comment says so.

**Next lane:** the hold, the viewer with its words, `content-policy.spec.ts`, point 14's check in the installed Next.js, and the last whole run.

### 23-12-2026 (UTC), seat 6, lane 672: built; the journeys wait for a fresh database
In a cloud VM, in the worktree `vs-shared`, Postgres on 54331. Skills as in lane 648: `vercel-react-best-practices`, and `web-design-guidelines` without the page it fetches.

**Taken in,** no conflict and no migration to move:

| What | Commit |
|---|---|
| `fix/fu-sales-truth` 1519a9934, with `main` 04af8a9dd (#454) and fu-sales-assistants | `87c1b4226` |
| `main` dbef41625 (#463), which holds `fix/fu-sales-truth` 94164a7a4: that branch need not be taken in again | `9174fae06` |

`main` moved again after the checks below, to a5540043c (#465, vs-kit). It is not taken in here.

**Built**

| Part | Files | Tests |
|---|---|---|
| The hold: the rules apart from React, and `useHeld()` | `apps/web/src/components/screens/held-action.ts`, `use-held.ts` | 46 and 5 |
| The viewer: the rules of one picture's place, its frame and steps, the dialog fetched on See it larger, `Picture` and `PictureViewer` | `apps/web/src/components/files/picture.ts`, `picture-frame.tsx`, `picture-dialog.tsx`, `picture-viewer.tsx`; the group `pictureViewer` in `en.json`; three button keys in `copy-lint.config.json` | 25 and 14 |
| The browser proof of the policy | `apps/web/e2e/content-policy.spec.ts`: part 1 by its name, on desktop light | 1 journey |

**Checks,** all on `9174fae06`

| Check | Result |
|---|---|
| `pnpm test:security`, whole, on the empty database | db 3,594, domain 2,846, web 799 (3 skipped); 4 of 4 tasks, 29 min 52 s |
| `pnpm typecheck` | 12 of 12 |
| `pnpm lint`, whole repository | clean |
| Unit tests | web 2,104 (1 skipped), domain 4,379 |
| `pnpm copy-lint`; `pnpm format:check` | clean |
| `pnpm build`; `js-budget` | passed; 137 pages within budget |
| `db:generate`, `db:docs`, `machines:docs` | no change |
| `check-doc-links.py` | one finding: no page links to this run file |

A first run of the web unit tests failed one (`style-rules.test.ts`: the dialog's height was a bracketed value). The dialog now takes its size from the kit's classes; no exception was added.

**The proof of the policy,** run alone, without the app or the database (`--no-deps`): passed. It was run three more times with `img-src` changed by hand and failed each time, as it should: today's line on `main` (its own bucket refused), `https:` and `https://*.s3.ap-south-1.amazonaws.com` (another bucket drawn).

**The two parts in a real browser.** No page draws them, so a page of my own, never committed, drew them in the development server, at 1,100 px in both themes and at 400 px in the light one:
- See it larger opens the dialog; Left and Right turn the pictures; Escape gives the focus back to the button, or to the frame when the dialog closed on a document.
- Only the picture shown was signed. A broken picture was signed once more and then said so. The picture is 6% darker in the dark theme alone. The viewer's buttons are 44 px.
- The hold drew its page no more often in three seconds of waiting. The clock stood still under the pointer and the keyboard. Undo sent nothing.
- **Leaving by a link sent the press and told of the refusal with `gone: true`. Closing the tab sent it, and the browser asked its question once.** The action there was a stand-in on the page, not a server action.
- React's double mount signs a picture twice in development, never in production. For a customer's paper that would record two openings on a developer's machine.

**Point 14, by reading Next.js 16.5.3** (`app-router-instance.js`, `sequential-call-server.js`, `server-action-reducer.js`), not by a test:
- An action called when the page is left is still sent. It joins the router's queue, and a navigation overtakes the queue without emptying it.
- A navigation past a running action drops only the router state it brings. Its request goes on and its answer still arrives, so `onRefused` is told.
- Actions go one after the other. A press behind a slow action has not left the browser yet, and closing the tab loses it. The words must therefore not say "sent" before the answer.

**Different from the brief**
- **Open the file does not use `useOpenFile()`.** That hook opens by `openFile` alone, so a customer's paper would be refused with "We could not find this file". `openInTab()` in `picture.ts` does the same by the viewer's own `sign`. fu-inbox-knowledge gives the hook a `sign` of its own; once it has merged, `openInTab()` can go.
- **A file whose kind nobody gave is not signed a second time while its address is young.** It is offered at once, with Try again and Open the file. A second signing would record a second opening of a customer's paper.
- **An ended sign-in waits for the other presses.** One still held is sent and given back too, and only then does the page go to sign-in, so none is lost without a word.
- `picture.ts` and `picture-frame.tsx` are two files more than the brief names. The names and types of "What each later slice takes" are unchanged.

**For the users of these parts**
- Two presses of one button are two presses with two keys, as the brief has it. A screen must take the button away while its press is held or in `sending`; otherwise a double press saves twice.
- `hold(input, again)` with the same input keeps the key and the time of the first press. Pressed twice, it is ignored the second time.
- `Picture` signs its file when it is put on the page, also below the fold. For a customer's paper, put it there only when the person asked to see it.
- A page that draws the viewer adds `pictureViewer` to its line of `client-namespaces.ts`, and needs `common`.

**Not run:** the journeys `leads`, `converting` and `content-policy` with the app's own set-up.

**Next:** the database on 54331 holds the suite's rows. **Make it fresh**, then take `main` in, build, and run the three journeys on a fresh seed.

### 23-12-2026 (UTC), seat 6, lane 672: done
On 54331, made fresh by the seat's lead before this part.

**`main` a5540043c (#458, #465 vs-kit)** was taken in by `573133567`: no conflict, no migration, nothing under `packages/db`, `packages/domain` or `packages/contracts`. It changed the kit's `Button`, `Dialog` and size rules, which the viewer uses. Previous and Next now use the kit's own mark for the end of a range, and the viewer's text its size roles (`0c78f0fef`).

| Check | Ran on | Result |
|---|---|---|
| `pnpm test:security`, whole; domain unit tests; whole-repository lint | `9174fae06` | as in the report above; not run again, since the merge touches none of the suites' packages |
| `pnpm typecheck` | `0c78f0fef` | 12 of 12 |
| ESLint on each folder touched, with `apps/web/e2e` and `packages/domain/src` | `0c78f0fef` | clean |
| Unit tests of web | `0c78f0fef` | 2,334 (1 skipped) |
| `copy-lint`, `format:check`, `build`, `js-budget`, `db:generate` | `0c78f0fef` | passed; 137 pages within budget; no schema change |

**Journeys, on the build of `0c78f0fef`: every one passed at least once, but no single run was clean.** All the runs were on one database, seeded again before runs 2 and 4.

| Run | Result | What failed, and why |
|---|---|---|
| 1, on the fresh seed, pictures compared | 53 passed, 15 failed, 2 skipped | Every failure is a picture comparison (list, board, new lead, converting board). The two I looked at differ only in the shape of the letters, as this VM draws fonts otherwise than the Linux image. They prove nothing about the baselines |
| 2, `--ignore-snapshots` | 67 passed, 1 flaky, 2 skipped | `converting.spec.ts:298` on the phone: "Your last call is still being placed." The same person's call in the dark project had just begun. CI runs one project at a time. It passed on its second try, and at once in runs 1, 3 and 4 |
| 3, `converting` on the phone alone | one failed | My mistake: not seeded again, and that journey uses its lead up |
| 4, all three on the phone alone, `--ignore-snapshots` | 34 passed, 1 failed, 1 skipped | `leads.spec.ts:66`: `/leads` sends 55.1 kB, its budget is 55 kB. The page lists the leads that each earlier run added. It passed in all three projects in runs 1 and 2 |

- `content-policy` passed on desktop light in runs 1 and 2; the other projects skip it, as the brief asks for one.
- The files of the two last faults are `main`'s, and this slice changes none of them. I did not run `main` itself beside it.
- **`/leads` is close to its limit of 55 kB.** I did not measure it on a fresh seed. The next slice that adds words or columns there should.
- No baseline was made or changed, and no limit.

**For the prep**
- `main` moved again while the journeys ran, to 0bbcc1b48 (#466, with ten migrations, 0429 to 0438). It is not taken in. A trial merge finds **one conflict**: the list of button keys in `tools/copy-lint/copy-lint.config.json`. Keep both sides' keys.
- `openFile` merges by itself: `main`'s refusal of a voice note stays, and so does this slice's `contentType`.
- The baselines of `leads` and `converting` are to be compared in the Linux image. The slice should change none.

**The review checklist, as I went through it**
- **The header:** only `img-src` differs from `main`, by the one bucket; the browser proof fails for each wider source tried.
- **A signed address** stays in the component's memory and the picture's `src`. Nothing is signed ahead.
- **The hold:** no way found to send a key twice by itself, or after Undo. A press is lost without a word only when the tab closes before its call has left, which point 14 explains.
- No agent file, migration, policy, limit or baseline changed.

### 23-12-2026 (UTC), seat 6, lane 725: the fix round
Every finding of both reviews is mended, as the lead's note answers them. The second review was copied in word for word below. Each change of code has a test that failed before it or with the change taken out again. No migration, right, policy, limit, baseline or content policy changed, and no page that exists.

| Finding | What it is now | Its test, and how it was seen to fail |
|---|---|---|
| Seat 16's 1 | A farmer's lead is `ready` only when its sized pump is on sale, has a price on the list the customer gets and a tax rate today (its own, else its HSN code's). Else `missing` with `pump_unavailable`, asked once the size itself holds, and named beside a missing tier or list | `ready-to-quote.test.ts` (one new case), before the code. `quote-readiness.test.ts` (four new): six ways a pump cannot be sold, each refused by `sales.quote.create` for its reason, and five that are quoted. Seen to fail after the whole suite with each condition of the read taken out in turn |
| Seat 16's 2 | The same details pressed again while they are held are one press, with one key, and its clock runs on. Other details send the first at once and wait their own ten seconds, as before | `held-action.test.ts`, before the code. The old case "has a key of its own for the same details" went, as the lead decided |
| Seat 16's 3 | Done as the review proposes, in words alone: the hook's comment says that a `tel:` or `mailto:` link counts as closing the page, so a page that holds a press has none or opens it in a new window | none, a comment |
| Seat 16's 4 and seat 7's 4 | The pointer **and the keyboard** stay counted when one press takes the place of another; Undo, the end and leaving forget them. The comment at `pauseProps` says that one notice stays from press to press **and takes no key of the press**, see below | two cases and one against a stale stop, before the code; and in Chromium |
| Seat 16's 5 | `notDrawn`: "This picture did not open. It may be damaged or removed. Try again, or tell your manager." No answer from the server: the sentence about the connection, now `noAnswer`. A refusal and a fault of our side say their own sentence, as before | `picture.test.ts` and `picture-viewer.test.tsx`, before the code; and in Chromium at 1,100 and 400 px |
| Seat 16's 6 | `openDocument` answers `contentType`, so a customer's PDF is signed, and recorded, once | `files.test.ts`; failed to compile before, and failed with an empty kind |
| Seat 16's 7 | `mount-hook.ts`, a small stand-in for the browser's page, lets the tests mount a hook with its effects and React's double mount, with no new package. Three cases for `useHeld`, three for `usePicture` | each effect taken out in turn: leaving, `follow`, `enter`, the picture's clean-up, `signWith`. One to three cases failed each time |
| Seat 16's 8 and seat 7's 6 | The comment names `open-leads-explain.ts`; SECURITY §8 names `data:` too | none |
| Seat 7's 1 | `send` gets the whole press: `input`, `key`, `pressedAt`. The key goes with `input` alone, whatever the order of its fields; the comments say that no time belongs in `input`, and that Send again holds `press.input` | `held-action.test.ts`, before the code |
| Seat 7's 2 | One case: a ready customer's paper its reader may see gets no address from `openFile`, and no record; through `openDocument` it opens with one | `files.test.ts`; failed with that condition of `openFile` taken out |
| Seat 7's 3 | What is left is never more than there was | a case with the device's time put back an hour, before the code |
| Seat 7's 5 | The type says what `closed` is, and a lead set to follow up later is `later` (one line) | a case of the rule, before the code |
| Seat 7's 7 | A picture of unknown kind that was drawn and then fails says `notDrawn`, and is not signed again | `picture.test.ts`, before the code |

**One point to look at: the key on the notice.** Seat 7 proposed that the notice may take `key={held.key}`; seat 16, and the lead, that the pointer stays counted. The two do not go together: a notice drawn anew under the pointer may never tell that the pointer left, and the clock would then stand still until the page is left. So the comment asks for one notice without a key.

**What changes for who builds on this, first `vs-leads`** (read on `525a8918f`, not touched)

| Name | Change | What `vs-leads` does |
|---|---|---|
| `QuoteGap` | one more: `pump_unavailable` | Adds it to `QuoteGapSchema` (`packages/contracts/src/dto/converting.ts`), where it moved the type, with its words. **Without it the lead's page fails when it checks its own answer** |
| `QuoteReadiness` | one more state: `later` | Adds it to `LeadQuoteReadinessDto.state` (`dto/lead-page.ts`), for the same reason, and its words if it has any |
| `quoteReadiness()` | reads `[sizeGap(facts) ?? pumpGap(facts), priceGap(facts)]` | Keeps this line when it takes the branch in, with its own export of `sizeGap`. **`sizeGap` and `size` are as they were**, so `converting-board.ts` and `converting-team.ts` need nothing |
| `QuoteReadinessFacts` | one more: `pumpAvailable: boolean` | Adds it to facts written by hand in a test |
| a sized pump lead whose pump cannot be sold | was `ready`, is `missing` | Its `sizeGap` is null, so the converters' list says neither "ready" nor "size it": decide what it says. Its own test leads need a pump with a price and a tax rate to be `ready` |
| `useHeld`'s `send` | `send(press)`, was `send(input, key)` | Takes `startedAt` from `press.pressedAt`, not from `input` as its brief has it |
| `hold()` | the same details twice, one press | Still takes the button away while the press is `sending`: pressed again then, it is a second press with its own key |
| `pauseProps` | one notice from press to press, with no key of the press | Draws it so |
| `openDocument` | `{ url, contentType }`, was `{ url }` | Nothing: `useOpenDocument()` reads the address alone |
| `pictureViewer` | one more sentence, `noAnswer`; `notDrawn` has new words | Nothing |

**Readiness of 200 leads at 50,000 leads, measured again,** with 300 pumps on each of 100 price lists: five reads now, the fifth of the sized pumps. Middle (longest) of 20 runs, as `app_user`; the reads by `EXPLAIN (ANALYZE, BUFFERS)`.

| | Executive | General Manager | Team lead | Lead Converter |
|---|---|---|---|---|
| Place and tier | 9.2 ms | 6.3 ms | 6.6 ms | 4.3 ms |
| Quotes | 23.7 ms | 12.1 ms | 9.5 ms | 6.3 ms |
| Sizes | 23.7 ms | 12.7 ms | 11.3 ms | 7.2 ms |
| Lists | 0.1 ms | 0.1 ms | 0.1 ms | 0.1 ms |
| **Pumps, new** (135 to 151 of them) | 6.1 ms | 4.0 ms | 3.9 ms | 3.7 ms |
| **All, now** | **74.9 (85.9) ms** | 54.5 (73.6) ms | 47.7 (64.9) ms | 46.7 (92.2) ms |
| All, before | 65.6 (91.8) ms | 46.2 (76.2) ms | 44.0 (63.3) ms | 38.1 (53.3) ms |

Still under the brief's 100 ms. The pumps come by `items_pkey`, their prices by `price_list_items_list_item_unique`; `tax_rates` is read whole, a dozen rows here.

**Checks.** `main` was not taken in: no fix needed it.

| Check | Ran on | Result |
|---|---|---|
| `pnpm test:security`, whole, on the empty database, before any single file | `5272a293e` | db 3,594, domain 2,850, web 800 (3 skipped), all passed |
| `quote-readiness` (23) and `files` (35) again, with a condition taken out each time | `464388bd4` | each of the nine failed as it should |
| `pnpm typecheck`; whole `pnpm lint`; unit tests of web 2,349 (1 skipped) and domain 4,380; `copy-lint`; `db:generate`; `build`; `js-budget` | `c007ea569` | 12 of 12; clean; passed; clean; no schema change; passed; 137 pages within budget |
| `pnpm format:check` | the commit of this report | passed. On `c007ea569` it named one test file, since formatted (`00c56b701`) |
| The hold and the viewer in Chromium, on a page of my own in the development server, removed again | `00c56b701` | The same key twice sent nothing twice. A second press with the pointer on the notice stood still for 11 seconds, and went ten seconds after the pointer had gone. The same with the focus on Undo. Both sentences read, nothing cut off |

After `5272a293e` only documents, the measuring script and the layout of one test file changed, so the suites were not run again.

**Not run: the journeys** `content-policy`, `leads` and `converting`. No page draws the viewer or the hold, the content policy is untouched, and the one action a screen calls that changed gives a field more, which that screen does not read.

**For the prep:** the database on 54331 holds the 50,000 made-up leads: make it fresh before any suite or journey. A trial merge with `main` 809114a64 (#470) still finds the one conflict, in `tools/copy-lint/copy-lint.config.json`; keep both sides' keys.

## Review
### 23-12-2026 (UTC), seat 16, lane 702: the review
Of `9f2228e1a`, against `origin/main` 0bbcc1b48. Opus 5.6 at high.

**No critical or high finding: nothing here blocks the merge.** Two medium findings and six low ones. The two medium ones are best settled before `leads`, `sales` and `insight` build on these parts, since each changes what those screens may rely on.

**The tier:** the lead's note for this lane says Tier B, the header above says Tier A. It was reviewed to Tier A's depth, for the reason the header gives. For the lead: say which one holds, as it decides the prep's checks. Seat 7 has a second review of the same commit under way on `review/vs-shared-2` (lane 707); I have not read it.

#### Findings
| # | Severity | Where | What is wrong | What happens to a person | Fix |
|---|---|---|---|---|---|
| 1 | medium, confirmed | `packages/domain/src/sales/ready-to-quote.ts:80` (`sizeGap`); `queries/sales/quote-readiness.ts`, `newestSizesQuery` | **A farmer's lead is called `ready` when its sized pump is off sale, has no price on the list, or has no tax rate.** For a pump lead this is a matter of the lead and not of the lines: `sales.quote.create` accepts only the pump that was sized, so no other pump helps. The comment says so honestly and point 9 of the brief leaves the lines out, but the checklist asks that `ready` never lies | A converter opens a "ready" lead, builds the quote and is refused (`quote_item_missing`, `quote_price_missing` or `tax_rate_missing`). With the pump off sale the lead must be sized again, and nothing on the list says so | Read with the size whether its pump is still on sale, and answer `pump_not_chosen` when it is not. The missing price can be read from the list already found. Or the lead accepts it, and both users' briefs say it. A pump inside a kit may still be sold (by reading, not run) |
| 2 | medium, confirmed | `apps/web/src/components/screens/held-action.ts`, `hold()` | **A double press on one button sends the action twice, with two keys, and the first goes at once.** The brief has it so, and the hook's comment tells the screen to take the button away. `useCommand` does the opposite: the same details twice act once (`runKeyFor`) | In Chromium a double click sent the first press at 0.2 s and the second at 10.2 s. Where a screen forgets the rule, or takes the press from a number key, a customer's history holds two calls, and Undo takes back only the second | One line: a press with the same input as the one held is the same press, ignored (`if (view.held !== null && sameInput(view.held.input, input)) return;`). The case "has a key of its own for the same details" then changes, so it needs the lead's word |
| 3 | low, confirmed | `held-action.ts`, `closing`; `use-held.ts`, `beforeunload` | A press on a `tel:` or `mailto:` link counts as closing the page. A download does not | "Leave site?" appears, the held press is sent at once and Undo is gone. Such links stand on the leads list, a customer's page and the visit form (`leads-screen.tsx:126`, `account-screen.tsx:368`, `slot-dialog.tsx:190`) | Say it in the hook's comment; a page that holds a press has no `tel:` link, or opens it in a new window |
| 4 | low, confirmed | `held-action.ts`, `paused.clear()` in `sendHeld()` | With the pointer resting on the notice, a second press by the keyboard starts a clock that runs: the browser tells of no new entry. The brief says the clock stops while the pointer is on the notice | The second press goes after ten seconds although the person is pointing at Undo. The number keys of `leads` make this likely | Keep `pointer` in `paused` when one press takes the place of another in the same notice, or give each notice a React `key` of its press and say so |
| 5 | low, confirmed | `picture-frame.tsx`, `en.json` `pictureViewer.notDrawn` | The two sentences are the wrong way round. A file gone from the store, or damaged, says "Check your connection, then try again." No signal says "Something went wrong on our side." (the catalogue's `internal`, as everywhere) | A person with a missing photo checks their network and tries again without end | "This picture did not open. It may be damaged or removed. Try again, or tell your manager." |
| 6 | low, confirmed | `actions/documents.ts:131` (not this slice's file); `picture.ts`, `broken()` | `openDocument` gives no kind, so a customer's PDF is first tried as a picture and then opened: two signings | The history of an identity paper shows two openings where the person saw it once | `projects` lets `openDocument` answer `contentType` too, as `openFile` does here |
| 7 | low, confirmed | `use-held.test.tsx`, `picture-viewer.test.tsx` | No committed test mounts either hook: both are drawn on the server only. Take away the effect that sends on leaving, `follow`, or the picture's clean-up, and every test still passes. The rules themselves are well tested | None today: I ran the real parts in a browser and they are right. A later change could break them unseen | The first journey of `leads` and of `projects` proves leaving, Undo and Escape |
| 8 | low, confirmed | `quote-readiness.ts:121`; SECURITY §8, first line | The comment points to `tests/spike/converting-explain.ts`; the plans are in `open-leads-explain.ts`. SECURITY says "from its own address and from the environment's file bucket alone"; `data:` is allowed too, for the second factor's code | None | A word in each |

#### Ready to quote, by data
576 leads, made by the real commands on my own database: 36 cases (two of them asked twice), each in the four companies and the four kinds of work. For each one the rule was asked, then `sales.quote.create` was run on the same lead. The four companies answered alike in every case. A Lead Converter, their team lead, a General Manager and an Executive got the same answer wherever they may quote the lead.

| The rule says | The command | Cases | Verdict |
|---|---|---|---|
| `ready` | makes the quote | sized and priced; the group's list alone; a good size with a newer one of the other kind; a quote that ran out or was withdrawn; no site; a site in another state; a customer put away; commercial and dealer work with any size or none | agree |
| `ready` | **refuses** | farmer pumps alone: the sized pump off sale, with no price, or with no tax rate | **finding 1** |
| `missing` | refuses, for the reason of that gap | no size; an old engine; out of bounds; no pump chosen; a pump without a curve; a roof too small; only the other kind of size; no tier; a tier out of use; a tier without a list | agree |
| `too_early` | makes it | before Qualified | the rule is stricter, as the brief's table has it |
| `closed` | makes it | follow up later, won, lost | the same. `closed` with an archived lead: refused (`lead_missing`) |
| `quoted` | makes a second one | a draft, a sent or an accepted quote stands | the same |
| absent | refuses the person asked | a lead of another team | agree. A colleague's lead, or one with no owner, is absent for the converter, and `ready` and quoted for the team lead |

So the rule never says "missing" where a quote could be made. **For the lead:** the command itself quotes a lead that is won, lost or already has an accepted quote. That is `main`'s, and not changed here.

#### The open leads, by data
680 leads in the database, 526 of them open, some without an owner. For each person I read the leads list to its last page and compared it with both counts, stage by stage and person by person, and with the boards of the four kinds of work.

- **Equal in all 67 comparisons for people:** Executive, General Manager, Project Manager, Accounts, team lead, both kinds of caller and Store Manager, in each company alone, in 1 and 2, in 3 and 4, and in all four. For example an Executive in all four companies: list 526, by stage 526, boards 526; by person 514, and the 12 others have no owner.
- **A team lead of two companies under All companies:** list 40, by stage 40, boards one by one 40, through `readAcrossCompanies()`. One read of the whole request gives 8, their own alone, as the comment warns.
- Inventory, Field and HR are refused, in every company.
- The converters' board of each converter holds as many leads as `openLeadsByPerson` counts.
- Two assistants (Triage, Copilot) count leads whose customers they may not read, so their list is empty and their count is not. The board counted the same for them before this slice, and no assistant's tool calls these functions.

#### The policy, in the browser
The built app on 3032, with a made-up bucket named, in the installed Chromium. I signed in nowhere.

- **As sent:** `/`, `/privacy`, `/sign-in`, `/forgot-password`, `/set-password`, `/two-factor`, an unknown page, and a signed-in address asked for with a cookie of no session all carry `img-src 'self' data: https://shakti-prime-review-files.s3.ap-south-1.amazonaws.com`. JSON routes keep their own policy.
- **On `/`, `/sign-in` and `/privacy`:** drawn are the allowed bucket, `data:` and the app's own picture. **Refused by the policy, and never asked for:** another bucket, our own bucket of another environment, the same name in another region, the global S3 name, the path form, another account's access point, the allowed host on another port, with a longer end, with a longer start and with a near name, the bucket's name before an `@`, any other site, and `blob:`.
- **With no bucket named** the header is `main`'s to the letter; with one, `img-src` is the only line that differs from what `main` writes.
- `content-policy.spec.ts` passed (`--no-deps`).
- **What a signed-in page still needs:** its own header seen on a live session (the proxy writes one policy for every page, so I expect the same), and a real signed address from a real bucket, which waits for the new deployment.

#### The picture viewer and the hold
The real components, in Chromium with the policy's own header, a clock the test moves, and the actions stood in for. Not the app's own server actions.

| The viewer | Result |
|---|---|
| A file gone from the store; a damaged one | signed again once, then the sentence and Try again (finding 5) |
| Not the person's | the refusal's sentence, one signing, no address in the page |
| A PDF | never tried as a picture; opens in a tab with no way back to this page |
| A kind nobody gave | tried once, then both ways offered, with one signing |
| No signal | the sentence; Try again works once the signal is back, and the focus stays in the frame |
| Past its time | larger at 9 minutes signs nothing; at 16 minutes signs once more and draws the new address in both places |
| Leaving, closing | no address left in the markup, storage or address bar; Escape gives the focus back; Left stops at the first picture |

| The hold | Result |
|---|---|
| Ten seconds, also under React's double mount; a minute more | sent once |
| Undo; Undo, then a minute | nothing sent |
| The tab closed | sent once, and the browser asks its question |
| Hidden, put away and the clock together; left by a link | sent once; a refusal after leaving is told with `gone: true` |
| Two holds | the first at once, the second after its own ten seconds, each answer with its own press |
| A press twice | finding 2 |
| A lost answer | the same input goes with the same key, a changed one with its own |
| Sign-in ended, a second one held | both given back, then sign-in |

By reading Next.js 16.5.3 I agree with the builder on point 14: a navigation overtakes an action that runs and does not stop its request.

**Layout:** drawn with the built app's own styles at 1,100 and 360 px, light and dark. Nothing is cut off or overlaps, the viewer's own buttons are 44 px high, and the dark theme dims the picture by 6 %. A page has to give the viewer its width: at 1,100 px the picture is 800 px tall and its buttons stand below the fold.

#### "No screen, word or right changes here"
**True for every screen that exists.** The diff touches no page, screen component, menu, right, seed, table, policy, migration, definer, kit part, token, picture baseline, limit, assistant's file or check of CI. Three things to know:
- `en.json` gains one group, `pictureViewer`, of ten sentences. No sentence on a screen changes, and no page loads the group.
- `openFile` answers one field more, the file's kind, after the same refusals as before.
- The one screen whose code changed is the board, through its count: equal to the list's above, and `lead-board.test.ts` passes unchanged.

#### Checked and sound
- **Rights:** the three reads ask for their rights before they read, run under the caller's policies with no definer, and write nothing. The readiness answers a state and gaps, with no price, name or number; its facts, with the ids of the tier and list, are not exported to the web app.
- **`main`:** a trial merge gives the one conflict the builder names. In the merged `openFile` both refusals of `main` stand before the new field.
- **Tests I ran, all passed:** `quote-readiness`, `open-leads` and `lead-board` (53), `reader-parity` (8), the unit cases of `ready-to-quote.test.ts` (87), and the web tests of the policy, the files parts and `components/screens` (138). `pnpm build` and `pnpm copy-lint` passed.

#### Resting on the builder's report
- The whole of `test:security`, typecheck, lint, `js-budget`, and the plans at 50,000 leads. The readiness takes 38 to 66 ms for 200 leads against an estimate of 15 to 30, and grows with the table: fair to watch, no finding under the brief's limit of 100 ms.
- **Not run: the journeys `leads` and `converting`** (they sign in). By their text, the only step near this slice is `leads.spec.ts:109`, which looks for the leads on the board and compares its picture. The builder had no clean run of all three journeys in one go, so **the prep has to have one**, with the baselines compared in the Linux image.

### 23-12-2026 (UTC), seat 7, lane 707: the second review
Of `9f2228e1a`, on the branch `review/vs-shared-2`, in the worktree `vs-shared-2`, Postgres on 54332. The first review was not read. **No critical or high finding: nothing here blocks the merge.** Findings 1 to 3 are best mended before `leads` and `projects` build on these names.

| # | Severity | Where | What is wrong, and what a person would see | Fix | Evidence |
|---|---|---|---|---|---|
| 1 | medium | `apps/web/src/components/screens/held-action.ts:17`, `:61`, `:189`; `use-held.ts:18` | The time of the press reaches the callbacks and never `send(input, key)`, so a screen has to put its own time into `input`, as the brief of `leads` does with `startedAt`. Built again after a lost answer, that input differs by its time alone and gets a new key. A caller presses No answer, the line drops after the call was saved, they press No answer again: the call is recorded twice and one more attempt is used up | Hand `send` the whole press, or its `pressedAt`; and say at `again` that the input given back is the one to send | Confirmed: ran `createHold()` with a second time in the input, keys `k1` and `k2` for one outcome. The same with the fields in another order. No screen uses it yet |
| 2 | medium, one test | `apps/web/src/actions/files.ts:125`; `picture-viewer.tsx:61`, `:79` | The viewer opens by `openFile` unless told otherwise, and what keeps an identity paper from opening there without its record is one line of `openFile`. No test asks for a ready customer's document through it: with that line lost in a merge (`main` has just changed the same condition) every suite stays green, and a screen that forgets `sign` shows an Aadhaar copy with no record | One case in `apps/web/tests/files.test.ts`: a ready `customer_document` its reader may see answers `file_missing` | Confirmed by reading: no test names both. The line itself is right today |
| 3 | low, one line | `held-action.ts:214` | What is left is worked out from the device's clock with no upper bound. If that clock is set back an hour while a press is held and the pointer crosses the notice, the timer is set to 3,608 seconds: the notice counts an hour, and nothing is sent until the page is left | `left = Math.min(left, Math.max(0, view.endsAt - clock.now()))`, with a case | Confirmed: ran. A clock that is wrong but steady does no harm |
| 4 | low | `use-held.ts`, `pauseProps`; `held-action.ts` `sendHeld()` | A new press forgets that the pointer or the keyboard is on the notice, and only a new entry tells of it. If a screen keeps one notice for press after press, a person who decides by a key with the pointer resting on the notice has a clock that runs under it | Say at `pauseProps` that the notice is drawn anew for each press (`key={held.key}`) | Confirmed in Chromium with the pointer there before the press: the clock ran. Whether a screen meets it depends on its notice |
| 5 | low | `packages/domain/src/sales/ready-to-quote.ts:18`, `:65` | `closed` also stands for a lead set to Follow up later, and nothing at the type says so. A screen that words it "This lead is closed" would be wrong about a lead that waits for its next call | Say it at the type | Confirmed by reading, and the slice's own test has it so |
| 6 | low, one line | `packages/domain/src/queries/sales/quote-readiness.ts:121` | The comment names `converting-explain.ts` for the plans; they are in `open-leads-explain.ts` | Name that file | Confirmed by reading |
| 7 | low | `apps/web/src/components/files/picture.ts:144` | A picture whose kind nobody gave, already drawn, that then fails in the dialog is called "It may be a document" | Remember that it was drawn, and say `notDrawn` | Plausible: ran on the logic alone. In Chromium the dialog drew it from memory with the store cut off, so it should be rare |

**The content policy, in Chromium.** `content-policy.spec.ts` passed (run alone, with no app). My own probe, with a made-up bucket answered inside the browser:
- With the bucket set, drawn: the bucket, the page's own address, `http:` to the bucket (sent as `https:`). Refused: another bucket, a name below the bucket's, another port, the shared and the dual-stack address, the bucket's name put before an `@`, a redirect from the bucket to elsewhere, `blob:`, and a picture asked for through CSS, `srcset`, `poster`, SVG, an image button, an icon, a preload or a prefetch. A frame, an object and an embed of the bucket stay refused.
- With none set, only the page's own address is drawn, and nothing was asked of the bucket.
- `fetch` and `sendBeacon` to elsewhere are refused in both. The app itself, started with the made-up bucket and without it, sent the same two `img-src` lines.

**The viewer, on a page of my own in the development server** (removed again), light, dark and 400 px, each picture looked at: nothing cut off, out of line or overflowing.
- Only the file shown was signed; See it larger signed nothing more, each Right one more, and Right at the end none. Escape gave the focus back.
- After the viewer went, the signed address was in no markup, address bar, history state, cookie, storage or console line, and no `Referer` left. The browser's own list of loaded resources keeps it until the page is loaded again, and nothing in the app reads that list. Error reports lose every query string (`sentry-scrub.ts`), and an action logs a failure alone, never its answer (`actions/result.ts`); both read, not run, since the addresses here were made up on the page.
- **As today with `useOpenFile()`, and not a finding:** Open the file puts the address in the new tab's address bar and the browser's history, and in this page's own when the browser blocks the tab. It lapses after 15 minutes.
- **An identity paper:** `openDocument` records the opening before it signs (`apps/web/src/actions/documents.ts:137`, `packages/domain/src/commands/documents/documents.ts:322`), so no address exists without its record. A second look within ten minutes at the picture already on the page adds none, which is right.

**The hold, with a real server action in Chromium**
| Way | What the server got |
|---|---|
| Left by a link | once, and the page was told |
| Undo | nothing, also after 11 seconds |
| Tab closed, Stay and Leave | one question, once each |
| Hidden, and put away at the same moment | once |
| The network gone for the whole hold | nothing; the press came back as `internal`, whose sentence blames our side and not the connection, as everywhere in the app |
| A second press behind a slow first one, tab closed at once | **the first alone.** The builder says so in point 14; the words of each screen must not say "sent" |
| The same press in two tabs side by side | twice, with two keys. The hold cannot know. `leads` and `assistants` need the server's own refusal, or must accept it |

**The readiness of 200 leads, measured here:** 51,515 leads, 33,453 quotes and 100,214 sizes in the tables, under row security, `EXPLAIN (ANALYZE, BUFFERS)`, the middle of 5 runs; "all four" is the middle (longest) of 20 runs of `quoteReadinessOf()` without it.

| Role and pool | Place and tier | Quotes | Sizes | Lists | All four |
|---|---|---|---|---|---|
| Executive, `app_user` | 6.0 ms, 2,269 buffers | 23.1 ms, 1,627 | 23.5 ms, 2,262 | 0.1 ms, 3 | 54.3 (62.3) ms |
| Executive, `app_reader` | 5.6 ms, 2,269 | 18.0 ms, 1,627 | 18.9 ms, 2,262 | 0.1 ms, 3 | 55.0 (60.5) ms |
| General Manager, `app_user` | 4.4 ms, 2,006 | 9.6 ms, 1,459 | 9.9 ms, 2,023 | 0.1 ms, 3 | 34.2 (35.7) ms |
| General Manager, `app_reader` | 4.3 ms, 2,006 | 9.9 ms, 1,459 | 10.5 ms, 2,023 | 0.1 ms, 3 | 34.0 (36.6) ms |
| Team lead, `app_user` | 3.7 ms, 1,859 | 7.1 ms, 1,411 | 7.8 ms, 1,869 | 0.1 ms, 3 | 29.1 (31.0) ms |
| Team lead, `app_reader` | 3.7 ms, 1,859 | 7.3 ms, 1,411 | 7.9 ms, 1,869 | 0.1 ms, 3 | 29.2 (32.0) ms |
| Lead Converter, `app_user` | 3.7 ms, 1,669 | 5.6 ms, 1,314 | 6.1 ms, 1,546 | 0.1 ms, 3 | 26.1 (27.9) ms |
| Lead Converter, `app_reader` | 3.6 ms, 1,669 | 5.6 ms, 1,314 | 5.6 ms, 1,546 | 0.1 ms, 3 | 27.1 (28.8) ms |

The quotes and the sizes each read the whole of `opportunities` once (about 1,300 buffers) for their read policy, for a converter too, so the cost follows the leads table and not the 200 asked. Under the brief's 100 ms today.

**Sentences:** each of the ten in `pictureViewer` read as the staff would: plain, true, with what to do next, and within their limits.

**Found sound:** the header differs from `main` in `img-src` alone; `openFile` gains one field from a row it had read; the counts and the readiness ask their permissions before they read, refuse a company outside the request and an assistant (the readiness), and use no definer; the rule agrees with the guards of `sales.quote.create`, and picks the size, the tier and the list as that command does; the board counts under the same filter as before. No migration, policy, limit, agent file or baseline changed. The tests assert what they name; I found none that cannot fail.

**Checks run**
| Check | Result |
|---|---|
| `pnpm test:security`, whole, on the empty database, before the 50,000 leads | db 3,594, domain 2,846, web 799 (3 skipped); 32 min 35 s |
| Web unit tests of `csp`, `components/files`, `components/screens`, `i18n`; `ready-to-quote.test.ts` | 195 and 87 passed |
| `pnpm typecheck`; `pnpm copy-lint`; ESLint on the folders touched | 12 of 12; clean; clean |

**Not run:** the journeys `leads` and `converting`, which need signing in (their specs are unchanged, and neither draws a part of this slice); the baselines in the Linux image; `pnpm build` and `js-budget`; axe on the viewer, which no page draws yet: the first slice that does should run it. `main` has moved to `1d9eade01`; against `0bbcc1b48` a trial merge finds the one conflict the builder names, in `copy-lint.config.json`.

**The database on 54332 now holds the 50,000 made-up leads: make it fresh before any suite or journey.**
