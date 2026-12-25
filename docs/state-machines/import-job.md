# Import state machine

<!-- Generated from packages/domain/src/state-machines by `pnpm --filter @shakti/domain machines:docs`. Do not edit by hand. -->

`import_jobs.state`. One uploaded file of one kind, read into `import_rows`, matched, checked and added to the lists.

Sources: docs/03-roadmap-appendix/backend-weeks-3-5.md §8; docs/03-roadmap-appendix/phase1.md §6.3; docs/runs/phase7/vs-buying.md.

Every state and transition comes from the governing documents.

## States

| State | Kind | Notes |
|---|---|---|
| `uploaded` | initial | The file is read and its rows are stored; its columns wait to be matched. |
| `mapped` | – | The columns are matched; the rows wait to be checked. |
| `previewed` | – | Every row is checked. Nothing is added yet, or the rows that went in are, and the others wait to be looked at. |
| `committing` | – | The worker adds the rows, a batch at a time. |
| `committed` | – | Every row that could be added is added. |
| `rolled_back` | terminal | What the import added was taken back. |
| `failed` | – | Adding stopped at a batch; the rows of the earlier batches stay. |
| `discarded` | terminal | Thrown away before anything was added: what the rows said is cleared, and the file is deleted with the next hourly import purge. |

## Transitions

| Event | From → To | Permitted actor | Guard | Effects | Emits |
|---|---|---|---|---|---|
| `create` | (new) → `uploaded` | `imports.write` at entity scope or wider | – | – | – |
| `map` | `uploaded`, `mapped`, `previewed` → `mapped` | `imports.write` at entity scope or wider | – | – | – |
| `preview` | `mapped`, `previewed` → `previewed` | `imports.write` at entity scope or wider | – | – | – |
| `commit` | `previewed` → `committing` | `imports.write` at entity scope or wider | – | – | – |
| `add_batch` | `committing` → `committing` | `imports.write` at entity scope or wider | – | – | – |
| `hold_back` | `committing` → `previewed` | `imports.write` at entity scope or wider | – | – | – |
| `finish` | `committing` → `committed` | `imports.write` at entity scope or wider | – | – | `imports.job.committed` |
| `stop` | `committing` → `failed` | `imports.write` at entity scope or wider | – | – | `imports.job.failed` |
| `roll_back` | `committed`, `failed` → `rolled_back` | `imports.write` at entity scope or wider | – | – | `imports.job.rolled_back` |
| `roll_back` | `previewed` → `rolled_back` | `imports.write` at entity scope or wider | – | – | `imports.job.rolled_back` |
| `discard` | `uploaded`, `mapped`, `previewed` → `discarded` | `imports.write` at entity scope or wider | – | `clear_rows`: what every row said and what it was read as are cleared in the same transaction (`app.discard_import_job()`), as the import purge clears them later, and the job is marked purged; `delete_file`: the uploaded file’s bytes are deleted by the next hourly import purge, which lists the files of ended jobs | `imports.job.discarded` |

Any other event, or an event from a state not listed for it, answers `conflict` with reason `import_job_transition_not_allowed`. A guard that refuses answers its own reason; the permission check answers `forbidden`. The command writes the new state to `import_jobs.state` when the state changes, applies the effects and calls `ctx.audit()`, and emits the event in the *Emits* column ([event catalogue](../data/events.md)).

## Notes

- `create`: Only the person’s own upload starts a job. The kind’s own rights are checked too: every company in scope for the PIN code master, `catalogue.write` and every company for items, `procurement.po.write` for vendors, `finance.cost.read` and `inventory.stock.adjust` for opening stock, `inventory.warranty.write` for the installed base.
- `commit`: At least one row is ready, and no other import of the same content is adding its rows or has added them in the company.
- `add_batch`: The import worker, as the person who started adding.
- `hold_back`: No ready row is left but those held back, because a customer or vendor they may be came onto the list after the check. The rows that went in stay.
- `finish`: The last batch: no row is left to add.
- `stop`: A row the batch cannot add, or the worker’s last retry (`imports.job.fail`).
- `roll_back`: Only once some rows went in and others were held back.
- `discard`: Refused once a row was added: what an import added is taken back by undoing it.

## Diagram

```mermaid
stateDiagram-v2
  [*] --> uploaded : create
  uploaded --> mapped : map
  mapped --> mapped : map
  previewed --> mapped : map
  mapped --> previewed : preview
  previewed --> previewed : preview
  previewed --> committing : commit
  committing --> committing : add_batch
  committing --> previewed : hold_back
  committing --> committed : finish
  committing --> failed : stop
  committed --> rolled_back : roll_back
  failed --> rolled_back : roll_back
  previewed --> rolled_back : roll_back
  uploaded --> discarded : discard
  mapped --> discarded : discard
  previewed --> discarded : discard
  rolled_back --> [*]
  discarded --> [*]
```
