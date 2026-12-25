# fu-hold-stops: a legal hold stops every automatic clean-up

**Branch:** `fix/fu-hold-stops`, from `join/two`. **Tier A** (retention and an erasure's reach), two reviews. **Model:** Opus 5.6 at high.

## Why
`fix/fu-files-certain` brings a legal hold for a company or the whole group (the flag `files.legal_hold`, read by `app.files_held()`), and it stops only that branch's own round. The clean-up at 24 months and every other sweep go on under it.

## The owner's decision, 25-12-2026
A legal hold stops **every automatic clean-up** of the company or the group it is set for, and **never an erasure a customer asked for**.

## What to do
1. **The list first:** every job, definer and sweep that deletes, clears or empties anything by itself, with what it takes, after how long and for which company (customers and chats at 24 months, recordings, selfies, exports, traces, asked questions, refused and abandoned uploads, webhook deliveries, outbox partitions, sign-in records, import files and what else is there). For each: stops under a hold, or not, and why. What only lives for minutes or holds a secret (a session, a one-time code, an idempotency key) is not evidence and goes on; say each.
2. **One question, asked in one place** by all of them, in the same transaction as the deletion, so that a hold set while a run goes on counts at once. Nothing under a hold is lost, and once it is lifted the next run takes what is due.
3. An erasure that a customer asked for runs under a hold as it does today, and the case's page says that a hold is on, so that whoever decides knows it.
4. **Who sets it:** an Executive, with a reason, in the activity log. If it has no place on a screen today, say in the report where it would stand; the smallest one is enough.
5. A new sweep that does not ask the question fails a test.

## Done when
- `report: fu-hold-stops early check` with the list, before the build. The lead answers it: **wait for that answer.** `fix/fu-files-certain` and `fix/fu-erase-assistants` come to `join/two` first.
- For each sweep: held, not held, held for the other company, held for the group, set and lifted in the middle of a run.

## Report

## Review
