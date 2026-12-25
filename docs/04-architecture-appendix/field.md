# The field work: sync, the board, document masking and the alerts

The record of the G4 measures of the Phase 4 field work ([design §9.3](../03-roadmap-appendix/phase4.md#93-g4-phase-4-exit-pack)): the field app's pull at an engineer's working set and its push of 500 commands (F2, [§7.4](../03-roadmap-appendix/phase4.md#74-f2-sync-engine-and-conflict-review)), the scheduling board at 30 engineers (J5, [§7.2](../03-roadmap-appendix/phase4.md#72-j5-scheduling-board)), a customer document's masking and classification (J3 and J7, [§7.5](../03-roadmap-appendix/phase4.md#75-j7-document-collection-on-whatsapp)), and the counts the Phase 4 alerts read. It also holds the pilot's record, the Phase 4 exit gate's final-phase item ([exit-gate-actions §8](../13-client-packs/exit-gate-actions.md#8-phase-4-exit-gate)).

The commands are in `apps/web/tests/measures/` (`g4.ts`, run with `pnpm --filter web exec tsx tests/measures/g4.ts <pull|push|board|document|alerts|all>`, with `field-measures.ts` and `field-volumes.ts`); their arithmetic is `apps/web/scripts/measures/stats.ts`, unit tested. `pull`, `push` and `board` run against this machine's `pnpm build` served by `next start` (`board` also needs `pnpm --filter web e2e:seed` first, for the Project Manager it signs in as); `document` and `alerts` need no server. Each writes its made-up records on the local database and removes them. Nothing here runs in CI, and a base address off the machine is refused without `--hosted-run-approved`, which only the owner's go-ahead allows; `push`, which writes 500 commands, never runs against a hosted site.

## Measured (G4)

**Runs of 05-12-2026**, in a cloud VM (4 processors, Intel Xeon at 2.1 GHz, 16 GB), on branch `feat/g4-phase4-exit`, product code as at 09bc6ea1b (the later commits change only the measures and the documents), against the local Docker Postgres. Each run's `--out` report is in [results/g4-2026-12-05/](results/g4-2026-12-05/). The target for every read is NFR-01's: p95 within 300 ms. The documents set no target for the push, the board's visible time or the masking; those figures are recorded for the hosted runs to compare with.

### The company-sized set
F2's volumes (`packages/domain/tests/spike/sync-explain.ts`): 20,000 projects of company 1 and 5,000 of company 2 (20,069 projects of company 1 with the seed's and the fixtures'), each on an order of its own with one of 2,000 sites and five steps, 200 people on two projects each, a confirmed visit of each project's first step within a month either side of the day, and a survey each: 25,000 visits in all. Every value is synthetic.

### Pull: met on a smaller set than the brief's
An engineer's working set inside that company: 12 live projects and 3 finished two days ago (within `finishedProjectDays`, 7), each with five steps and a survey (12), two confirmed visits a day over 14 days (28), the company's checklist, and four deliveries on the road. The first full pull answered 179 records in one page (`syncPageLimit`, 500): reference data 29, projects 15, steps 75, sites 15, visits 28, the checklist 1, surveys 12, deliveries 4. Each figure is the time to the end of the answer's body, 20 rounds.

| Measure | n | p50 ms | p95 ms | p99 ms | Longest ms | Size | Target |
|---|---|---|---|---|---|---|---|
| Full pull, one page | 20 | 94 | 122 | 136 | 136 | 66 KB raw, 4.7 KB gzip | met |
| Full pull, every page (one here) | 20 | 96 | 123 | 137 | 137 | | none set |
| An hour's changes (9 records) | 20 | 82 | 94 | 96 | 96 | 3.9 KB raw, 0.7 KB gzip | met |

- The hour's changes are six visits moved, two steps done and a survey's answer changed at the office, pulled with the cursor of a round that started after the set was made. A round reads again what changed in the 10 minutes (`SYNC_OVERLAP_MS`) before the last round's start, so the measure waits that long after making the set; a first run that did not read 177 of the 179 records again, as the design intends for rows that new.
- **Met on a smaller set than the brief's.** The set holds no QC inspections, customer signatures, attendance sites or expense claims (the measure writes only through F2's test fixture, which makes none of them), so those four collections wait: for the pilot's pulls (a pilot phone's bearer on preview, below) or a later run of `pull` whose set holds them. The pilot's pull is heavier than the one measured here.

### Push: no target set
500 commands, each a step marked done (`projects.milestone.complete`, as F2's FLD-02 case pushes them), on 20 projects of 25 steps, in batches of 100 through the real route, 3 rounds on fresh projects.

| Measure | n | p50 ms | p95 ms | Longest ms | Answers |
|---|---|---|---|---|---|
| One batch of 100 | 15 | 4,351 | 5,415 | 5,415 | 1,500 applied, none refused or lost |
| The whole push of 500 | 3 | 22,047 | 23,163 | 23,163 | |

- About 44 ms a command: each runs as its own command with its audit row and event, as every command does. A phone's push of a day's work (tens of commands) answers in a second or two; 500 is the case of a phone offline for days. Each batch answers well within a minute; the push route sets no time limit of its own.

### The board: met
`/projects/schedule`'s week (`BOARD_WEEK`, 2099-03-02, so no seeded visit falls in it) by engineer, at 30 engineers × 7 days × 6 visits (1,260 visits, J5's volumes), as the journeys' Project Manager in headless Chromium, 10 rounds.

| Measure | n | p50 ms | p95 ms | Longest ms | Target |
|---|---|---|---|---|---|
| Time to first byte | 10 | 31 | 80 | 80 | met |
| The board visible (the 30th engineer's row) | 10 | 972 | 1,054 | 1,054 | none set |

- The page loaded 24 script files, 798 KB raw and 248 KB gzip, the route's first load and the board's own parts together; `js-budget` measures the first load alone, and `/projects/schedule` was within its budget (226.4 of 227 KB) on the same build.

### A document's masking and classification: masking measured, the model's time waits
Through the real OCR step (`vaultMasker`, the English model at CI's pinned checksum in `OCR_LANG_PATH`), 5 rounds: a made-up picture of a page holding a made-up Aadhaar number, and a made-up three-page PDF (the number on its first page) drawn page by page as the file checks draw it.

| Measure | n | p50 ms | p95 ms | Longest ms | Outcome |
|---|---|---|---|---|---|
| A picture masked | 5 | 1,209 | 1,271 | 1,271 | masked |
| A PDF page drawn (each draw's mean per page) | 5 | 46 | 65 | 65 | |
| A PDF page masked | 15 | 1,213 | 1,378 | 1,378 | masked (the page with the number), clean (the others) |
| Classification on the stand-in model | 5 | 9.5 | 13 | 13 | the path alone |

- A three-page PDF takes about 3.8 seconds to mask, in the file checks' worker, after the upload has been answered.
- The classifier's own time needs the AI key, which only preview holds. It waits for a run of `document` on preview with the owner's go-ahead.

### The alerts' counts: met
`app.field_alert_counts()` as the hourly jobs check calls it (the workers principal), over the company-sized set, 10 rounds: p50 3.8 ms, p95 48 ms (the first call; the other nine at most 5 ms), longest 48 ms. The plan of its visits read, in `alerts.json`: an index scan of `schedule_slots_entity_starts_idx` on the next day's starts, 417 rows read and set aside by state and time, 0.60 ms.

### What waits for a hosted run
Each waits for the owner's go-ahead for a run against preview (`--base-url` with `--hosted-run-approved`):
- **pull**, as a pilot engineer's phone sees it: `G4_FIELD_BEARER` set to that phone's bearer; the working set is whatever the phone holds there.
- **board**, with preview's own week: `G4_BOARD_EMAIL` and `G4_BOARD_PASSWORD` of a Project Manager there.
- **document**'s classification on the model: preview's AI key.
- **push** does not run on a hosted site; the pilot's own pushes are its record.

## Pilot
The Phase 4 exit gate's final-phase item ([exit-gate-actions §9](../13-client-packs/exit-gate-actions.md#9-phase-4-final-phase-checklist), row G4; the owner's action 30): 2–3 engineers and their Project Manager on live jobs for two weeks, with the app built and installed as row F1–F5 says. **State: not run; it runs in the final phase.**

Each day the Project Manager records, from screens and alerts that exist:
- each pilot phone signed in, and when it last synced (Admin › People › the person › **Phones with the field app**);
- whether `field.sync_failing` or `field.uploads_pending` was raised, and for which phone;
- the changes in **Changes to check** on each phone, by reason, read from the phone;
- the longest time a phone worked offline;
- photos that arrived without their place.

The gate is met when every conflict was shown to its engineer and resolved with nothing lost. On the last day the owner reads the record with the developer and decides; the decision goes to [DECISIONS](../11-decisions.md), and the days below.

No day recorded yet.
