# The held changes to the AI agents' files

| | |
|---|---|
| Branch | `feat/ai-held` on GitHub, from `main`; its pull request carries `hold` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2), or the lead's session of the day once the key exists |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): it sets how the AI agent principals run and what they may spend (the lead confirms it) |
| Usage | brief drafted on seat 19 (lane 608), Opus 5.6 at high, 23-12-2026 |
| State | briefed; the choices of the draft confirmed by the lead, 23-12-2026; the build waits for the owner's `ANTHROPIC_API_KEY` |
| Next step | the owner answers O1 to O5 before the key is set |

## Brief
One branch gathers every change to the AI agents' files, because each needs the same three things to merge: the owner's key, the owner's `checks-ok` and a passed *Agent evals* run. The owner decided it on 20-12-2026 (`docs/11-decisions.md:33`), and the push plan names the branch (`docs/runs/phase7/push-plan.md:83-84`).

Unless a branch is named, every `file:line` is `main` at `fc61968fd`, read on 23-12-2026. "(the lead confirms it)" marks a choice of this draft. **Needs:** the key (a repository secret, set at production's set-up) and the answers of section 4.

**In short**
- Two changes are ordered: the model change with its daily caps (points 2 and 3) and `setup-node` (point 1a).
- The rest waits for an answer from the owner, or for what the first live run shows.
- `voice_speech_failed` is **not** behind this gate, so it need not wait here (section 5, row 1).
- The file that names the default model is not behind the gate either, and it should be (point 1c).

### 1. The gate
`EVAL_PATHS` in `.github/workflows/automerge.yml:409`, whole, as regular expressions. Each is tested on a file's name and on the name it had before a rename:

```
^packages/domain/src/ai/(.+/)?prompt\.ts$
^packages/domain/src/ai/agent-defaults\.ts$
^packages/domain/src/ai/provider\.ts$
^packages/domain/src/ai/models\.ts$
^packages/domain/tests/fixtures/[^/]*-sets\.ts$
^packages/domain/scripts/eval-[^/]*\.ts$
^apps/voice-agent/src/prompts\.ts$
^apps/voice-agent/src/command-sets\.ts$
^apps/voice-agent/scripts/eval-[^/]*\.ts$
^packages/voice/src/claude-stream\.ts$
^packages/contracts/src/agent-evals\.ts$
^packages/contracts/src/commands/voice/commands\.ts$
^apps/voice-agent/src/responders\.ts$
^\.github/workflows/agent-evals\.yml$
```

- `agent-evals.yml:26-46` holds the same list as globs, and `apps/web/src/merge-evals-gate.test.ts` keeps the two equal.
- Every file these match today is also in `CHECKS_PATH` (`automerge.yml:88-105`), so the owner's `checks-ok` is needed too.
- **Cost of a run:** at most ₹50 for each of seven scripts, ₹350 in all (`docs/runbooks/incidents.md:440`). Every push to the pull request starts one, and so does each time `main` is taken in. So the build is finished and reviewed on the branch first, and the pull request is opened once.
- **What a run does not cover:** Ask the Business, the document classifier and the Playbook's label and draft calls have no live script. For these a green run proves nothing, and the recorded sets in CI are the only check.

### 2. The changes, in the order they go in

**1. The workflow and the gate.**
- **a. `actions/setup-node` 7.1.0 to 7.2.0** in `agent-evals.yml:79` and `:149`. Exact change: `949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0` becomes `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0`, the pin every other workflow has. *Asked by:* Dependabot #402 (open, `48b469b27`); `docs/10-status.md:99` and `:187`. *Proof:* the run itself. #402 is then left for Dependabot to close.
- **b. The nightly schedule** (`agent-evals.yml:22-24`). *Asked by:* `docs/10-status.md:68`: "take the nightly schedule out first if the live checks are wanted only on change". Built only as the owner answers O1. *If out:* delete the three lines, and correct TESTING §6 (`docs/09-testing.md:195`), INCIDENTS §33, DEPLOY §1 and README's command table, where they say "nightly". The recommendation is once a week, so that a change at the vendor is still seen (the lead confirms it).
- **c. The default model's file joins the gate** (the lead gives it to fu-close-out-ci, which merges before the key). `packages/domain/src/ai/default-model.ts:6` names the model Triage, the document classifier and any call without a model run on. It matches neither `EVAL_PATHS` nor `CHECKS_PATH`, checked with the workflow's own jq rules. So a pull request that changes only that line merges itself on green, against G6's rule that no model change reaches an environment before its live eval passes (`docs/runs/phase6/g6-phase6-exit.md:52`). *Exact change:* the path in all three lists, and in the cases of `merge-evals-gate.test.ts`. *Half of it can merge now:* `automerge.yml` is not behind the live check, so the line in `CHECKS_PATH` alone needs only the owner's `checks-ok`, and from then on no one changes that model without the owner. The other two lists must stay equal and wait here.

**2. The models** (owner, 11-12-2026, `docs/11-decisions.md:47`; also `:120`, `docs/10-status.md:64`, `docs/runbooks/accounts.md:42`). "The busy agents (Triage, the Concierge and the Co-pilot's summaries) move from Haiku 4.5 to Haiku 5.5, the rest stay on Sonnet 5.5."

| Agent | On `main` today | Change |
|---|---|---|
| Co-pilot's summaries | Haiku 5.5 (`agent-defaults.ts:435`) | none, already done |
| Triage | Haiku 4.5, through the default (`run-triage.ts` and `triage/evaluate.ts` name no model) | point 2a |
| Concierge | **Sonnet 5.5** (`agent-defaults.ts:486`), not Haiku 4.5 as the decision says | point 2b, after O2 |
| All others | Sonnet 5.5 | none |

- **a. Triage.** In `AGENT_DEFAULTS.triage` (`:165`) add `model: 'claude-haiku-5-5'` and `effort: 'low'`, and raise `maxTokens` from 400 to 3,000, the values the Co-pilot's summaries use (the lead confirms it). Pass `model` and `effort` in both `complete()` calls (`run-triage.ts:118`, `triage/evaluate.ts:22`) and print the model from the defaults in `eval-triage.ts:109`.
  - *Why more than the name:* Haiku 5.5 thinks unless told otherwise, and its thinking counts towards the answer's length. At 400 an answer can be cut before its first word. At 3,000 the most an answer can cost is about 16 paise.
  - *Proof:* `eval:triage`, both the eval and the injection set (`triage-sets.ts`), as `docs/11-decisions.md:120` asks.
- **b. The Concierge.** `AGENT_DEFAULTS.concierge.model` becomes `'claude-haiku-5-5'`; `effort` (low) and `maxTokens` (1,500) stay unless the run shows cut answers (the lead confirms it). *Proof:* `eval:concierge`, the injection cases first: this agent reads what customers write.
- **c. The default constant stays Haiku 4.5** (the lead confirms it), although the decision names `default-model.ts`. The document classifier runs on the same constant (`agent-defaults.ts:372`; pinned by `documents/document-sets.test.ts:64`), nobody asked to move it, and it has no live script. Moving it would also make each picture reserve far more: a picture reserves the model's whole context window (`models.ts:18-22`, `provider.ts:460`), about ₹26 on Haiku 4.5 and about ₹65 on Haiku 5.5, which is the whole new daily total. The comments at `default-model.ts:1-5` and `agent-defaults.ts:355-367` then need one line each: the classifier no longer shares Triage's model.
- **d. Prices.** Check them again on the vendor's page and date them in `pricesCheckedOn` (`:64`; asked in `docs/03-roadmap-appendix/phase2.md:453`).
- **e. The documents that name the models:** ADR 0011, BLUEPRINT §1, §5, §9.3 and §13 (`docs/01-blueprint.md:31`, `:138`, `:468-483`, `:593`), `docs/13-client-packs/vendor-quotes.md:87`. Only the lines this change makes untrue.
- **`promptVersion` does not change:** it names the words of a prompt (`agent-defaults.ts:163`), and each eval run prints the model beside it (the lead confirms it).

**3. The daily caps** (same decision: "the daily caps add up to about ₹55 to ₹65"). The split was never given, so this waits for O3. Today's caps in `agent-defaults.ts`:

| Work | Cap a day | Line |
|---|---|---|
| Concierge | ₹500 a company | `:482` |
| Co-pilot | ₹100 a company | `:425` |
| Orchestrator | ₹100 a company | `:342` |
| Chief of Staff | ₹20 a company | `:518` |
| Ask the Business | ₹1,000 the group, ₹50 a person | `:254-255` |
| Playbook | ₹300 the group, ₹100 a person | `:226-227` |
| Knowledge index (transcription ₹300 of it) | ₹500 the group | `:189`, `:192` |
| Knowledge search | ₹100 the group, ₹20 a person | `:193-195` |
| Document classifier | ₹500 the group | `:373` |
| Talk to Shakti | ₹200 a person | `:283` |
| Triage, Sizing | none in code: only the limit an Executive sets on Admin › Agents | |

- **A cap must hold at least one call.** The most a call can cost is reserved before it is sent, so a cap below that stops the work for good, with no error anyone would connect to it. Worked out from the file, with its own estimates of a prompt's size: about ₹26 for one picture of the classifier, ₹9.40 for one Co-pilot brief, ₹5.70 for one Concierge reply today and ₹0.30 on Haiku 5.5, and ₹6.20 for the answer alone of one round of Ask. The classifier by itself takes almost half of ₹55 to ₹65. The test of the early check holds this for every cap.
- *Also change:* the comments beside each cap. The alerts read the same defaults (`apps/web/src/workers/phase2-alerts.ts:214-250`) and need nothing.
- *Proof:* the recorded suites. A cap is not a matter for the live run.

**4. A group cap on voice** (left out by fu-voice-fallbacks: "its amount is the owner's and it would sit in an agent's defaults", `fu-voice-fallbacks.md:17` on `origin/fix/fu-voice-fallbacks` at `334a876f4`; `docs/10-status.md:154`; push plan §4, question 4). Waits for O4 and for that slice to merge. *Exact change:* `AGENT_DEFAULTS.voice.groupDailyCapPaise`, held when a session starts, beside the check of the person's limit (`packages/domain/src/commands/voice/sessions.ts:34`) and of that slice's stop switch, under a lock, so two people starting at once cannot pass it together. Its refusal is a plain sentence in `en.json`, and the group's use shows where voice spend shows. *Proof:* the recorded suites; if the cap needs a migration, point 4 becomes an ungated slice of its own with only the default here (the lead confirms it).

**5. The Chief and a first name alone** (lead's decision "pending the owner", `docs/11-decisions.md:53`; `docs/runs/phase6/chief-filter-imperatives.md:95-99`). Only if the owner answers O5 with the strict rule: delete `firstNames()` and its one use (`chief/filter.ts:412`, `:483`), set the case "a first name alone" (`chief-sets.ts:278`) to `unknown_person`, and turn the first-name expectations in `chief/filter.test.ts:242`. *Proof:* `eval:chief`.

**6. What the first live run shows of the Chief** (only if it shows it):
- **Ordinary words with a capital refused** as an unknown name ("However", "Several", "Your"; `docs/runs/phase6/ag3-chief-of-staff.md:353`). The prompt now says to "write no other word with a capital letter inside a sentence" (`chief/prompt.ts:34-35`), which does not cover the first word of a sentence. First remedy: the words join `PLAIN_WORDS` in `filter.ts`, which is ungated. Only then the prompt.
- **Money slang** ("4 grand", "4 bucks"; same file, `:433`) and the instruction words contact, notify, remind, tell and dial (`chief-filter-imperatives.md:105`). Also the filter, ungated.

**Which sets cover them together**

| Files | Points | Live script |
|---|---|---|
| `agent-evals.yml`, `automerge.yml` | 1 | all seven run |
| `agent-defaults.ts` | 2, 3, 4 | `eval:triage`, `eval:concierge`; the other five must still pass, since they read the same file |
| `chief-sets.ts` (and `chief/prompt.ts`) | 5, 6 | `eval:chief` |

- **No two of these contradict each other.** Points 2, 3 and 4 edit one file, so they are built by one person in this order: a cap is worked out from the model it pays for.
- **No prompt's words change in points 1 to 5.** Nobody has asked for new words in a prompt that are still open.
- **If the live run fails,** the model or the length moves before a prompt or a case does, and a case is never changed to make a run pass. If Triage fails on Haiku 5.5, it stays on Haiku 4.5 (with no `effort`, which that model refuses), as `docs/11-decisions.md:120` foresees, and the rest merges.

### 3. Open, asked by nobody as a change
Named so they are not lost; none is built from this brief.
- **Live eval sets that do not exist:** Ask (`docs/runs/phase6/au1-autonomy.md:255`, `docs/runs/phase2/b1-ask.md:166`), the Playbook's label and draft calls (`docs/runs/phase2/k2-playbook.md:119`, "or a follow-up") and the document classifier (`docs/runs/phase4/j7-whatsapp-documents.md:200`: the owner's masked photos, in the final phase). Each would add a script to the run and ₹50 to its ceiling. For the lead: a slice of its own, or left.
- **Times of a visit for PM Surya Ghar projects** (`fu-projects-truth.md:107`, `:192` on `origin/fix/fu-projects-truth` at `89a8a3144`). Mostly database and tool work, ungated. The gated part would be the prompt's line `P1 (step ...)` (`concierge/prompt.ts:110`) and new cases in `concierge-sets.ts`.
- **A table in an answer of Ask** would need its prompt changed (`vs-insight.md:133` on `origin/feat/vs-insight`). That brief decides against it.
- **Screen words inside a prompt.** The visual briefs ask that an old name be reported (`vs-settings.md:167`, `vs-close.md:558` on their branches). Two are there: "tap Make drafts on the screen" (`apps/voice-agent/src/prompts.ts:22`; the button is `en.json:8678`) and "until they tap Confirm" (`packages/contracts/src/commands/voice/commands.ts:104-111`). Both are right today, and no visual brief renames either. Whoever builds this branch checks both again after the visual build.

### 4. Questions for the owner

| # | Question | Recommended | Blocks |
|---|---|---|---|
| O1 | Once the key is set, the live checks run each night and cost up to ₹350 a night, about ₹10,500 a month. That is more than the AI budget of ₹1,500 to ₹2,000. Nightly, weekly or only when an assistant changes? | weekly and on a change | 1b |
| O2 | The decision of 11-12-2026 moves the WhatsApp assistant "from Haiku 4.5". It runs on the larger Sonnet 5.5 today, so the change is a step down for the assistant that writes to customers. Is it still wanted, if its checks pass? | yes, if every injection case passes | 2b |
| O3 | How are the ₹55 to ₹65 a day shared? Does the total cover all four companies together? Does it include reading files, checking documents and Talk to Shakti, or only the assistants? | none: today's ₹500 for one company's WhatsApp assistant alone is far above it | 3 |
| O4 | Is there a limit a day for Talk to Shakti across the whole group, and how much? (push plan §4, question 4) | none | 4 |
| O5 | May the Chief of Staff's morning note use a person's first name alone ("Ramesh has 2 of them")? | yes, as now | 5 |

**Values already waiting for the owner's word.** An answer that differs from today's value would come here: the promotion, demotion and eval values (`docs/10-status.md:70`), the transcription cap (`:82`), the Playbook's caps (`:89`), Triage's defaults (`:102`), and the rupee cost of a dollar (`agent-defaults.ts:50`).

### 5. Asked for, but outside the gate
Checked with the workflow's jq rules: these match neither `EVAL_PATHS` nor `CHECKS_PATH`. They can merge without the key, so they do not belong here. For the lead to place.

| # | Change | Asked in | Files |
|---|---|---|---|
| 1 | **`voice_speech_failed`:** Shakti says aloud that the speech service failed. New template and entry, and one line in `fallBack()` (`session.ts:340`) for the cause `speech`. Proposed words, **not yet approved:** "Abhi aapki awaaz sun nahi pa rahi hoon. Dikkat hamari taraf hai. Screen par likh dijiye." ("I cannot hear you right now. The problem is on our side. Please type on the screen.") After fu-voice-fallbacks merges | `fu-voice-fallbacks.md:48-50` on its branch | `packages/contracts/src/templates/voice/voice-speech-failed.json`, `.../templates/voice-prompts.ts`, `apps/voice-agent/src/session.ts` |
| 2 | **A Command talk's cards never appear in a real room:** no case for `command` in `readMessage()`. Rated High by the review | `fu-voice-fallbacks.md:97`, `:165` on its branch | `apps/web/src/components/voice/livekit-room.ts` |
| 3 | **A refused pick keeps a "thank you" draft.** `toPeople()` returns the verdicts with the model's reply. Return no reply when `ask.kind` is `pick`; test on the draft | `fu-visits-race.md:88` | `packages/domain/src/ai/concierge/run-concierge.ts:245`, `:293` |
| 4 | The Orchestrator can propose a second visit | `fu-visits-race.md:89` | `schedule-slots.ts:88`, `ai/orchestrator/candidates.ts:189` |
| 5 | The knowledge search's floor, set again on the real embeddings (needs the Voyage key) | `fu-inbox-knowledge.md:130` on its branch | `KNOWLEDGE_FARTHEST_MATCH` |
| 6 | Ask reads each company apart; its lookups' names, words and inputs do not change | `fu-customers-across.md:92` on its branch | `packages/domain/src/ai/ask/tools.ts` |
| 7 | A signed route that fills `agent_evals`: a new secret, so the owner's go-ahead. Only its workflow step would be gated | `docs/runs/phase6/au1-autonomy.md:88` | a new route |

Row 1 corrects a belief: fu-voice-fallbacks left the line out because its brief says to touch no prompt, not because of the gate.

### 6. Already on `main`, so left out

| Asked | Where it is done |
|---|---|
| The Co-pilot's summaries on Haiku 5.5 | `agent-defaults.ts:435` |
| The Concierge's `visit_pick` form and its visit cases (J9) | `concierge/prompt.ts:40`, `:60`; `concierge-sets.ts:22`, `:150` on |
| The Co-pilot's prompt against "you should" (`docs/runs/phase2/a2-copilot.md:286`) | `copilot/prompt.ts:20`; `copilot-2`; `a2-copilot.md:217` |
| Staff's amounts masked before the Co-pilot reads them (`a2-copilot.md:285`) | `ai/copilot/amounts.ts`; `a2-copilot.md:216` |
| Voice Command and words of respect (`docs/runs/phase6/vc1-voice-command.md:364`) | `COMMAND_SYSTEM`, `apps/voice-agent/src/prompts.ts:37` on; `vc1-voice-command.md:325` |
| The live scripts of Sizing, the Orchestrator, the Chief and Voice Command, and the merge gate (G6) | `agent-evals.yml`; `automerge.yml:409` |
| The Chief's filter on instructions (#394); look-alike letters | `chief/filter.ts`; built on `origin/fix/fu-sales-assistants`, a filter, ungated |

### 7. The search, to repeat before the build
1. **Which branches change a gated file.** Take the rule from the workflow and run it over each branch's diff. A branch with no common base in a shallow clone is asked of GitHub (`gh api repos/techaust/shakti_prime/compare/main...<branch>`), because a local diff would name every file.

   ```bash
   EP=$(awk '/EVAL_PATHS: \|/{p=1;next} /^    steps:/{p=0} p' .github/workflows/automerge.yml | grep -v 'any(eval_path)')
   git ls-remote --heads origin | sed 's#.*refs/heads/##' | while read -r b; do
     git merge-base origin/main "origin/$b" > /dev/null 2>&1 || { echo "no base: $b"; continue; }
     git diff --name-only "origin/main...origin/$b" | jq -Rr "$EP select(eval_path)" | sed "s#^#$b: #"
   done
   ```
   *Result on 23-12-2026:* seventeen old branches have no base in the shallow clone; GitHub's comparison shows none of them changes a gated file. Of the rest, no `fix/`, `feat/`, `design/`, `docs/`, `claude/`, `early/`, `review/`, `prep/` or `chore/` branch changes one. Only Dependabot's #402 does.
2. **What was asked in words.** Case-insensitive, over `docs/10-status.md`, `docs/11-decisions.md`, `docs/runs/phase1` to `phase7`, `docs/03-roadmap*`, `docs/14-reviews`, `docs/13-client-packs` and `docs/runbooks` on `main`, then over the lines each open branch adds to `docs/`:

   ```
   agent-defaults|AGENT_DEFAULTS|EVAL_PATHS|eval path|eval set|evals? case|held branch|hold.*branch|`hold`|ANTHROPIC_API_KEY|voice_speech_failed|TALK_PROMPTS|voice-prompts|responders\.ts|command-sets|claude-stream|provider\.ts|models\.ts|prompt|ai-held|\bmodel\b|assistant
   ```
   Read whole or nearly so: the G6, AG1 and AG2 run files. The other run files were read at each match, not from end to end. The 2026-12 UX audit asks for no change of a gated file.
3. **The branches read, at these commits.** One that has moved since is read again.
   - `design/`: field `85a5bd7dd`, homes `20f0a341b`, insight `fa41b6ced`, money `386183805`, projects `6f3ca0546`, public `65d139686`, quotes `658d1278f`, rest `eba25ec31`, setup `e4640197c`, stock `05c90d690`, system `e7e69bdb8`, workspaces `9a612ce5e`
   - `docs/`: agent-facing-docs `9b51436cf`, audit-field-system `6bda4e761`, audit-finance-hr `99de8d27a`, audit-home `359d94fec`, audit-inventory `b14d5973a`, audit-leads `48ed9d11c`, audit-print-mail `b39012beb`, audit-procurement `db1c79ce9`, audit-projects `f18f472f8`, audit-public-knowledge `7eb9dfc3e`, audit-sales `f70f2a201`, audit-settings `463fc1672`, audit-shell `e89543826`, design-proposal `c6280ced3`, fu-late-finds `4fa0f2728`, hybrid-workflow `1d299dd06`, models-plan-12-10 `3ff148ba5`, models-plan-opus-sonnet-haiku `8928d92e9`, ops-runbooks `0a5544e53`, product-and-client `8f15c68a4`, product-client-2 `08e573a8c`, tech-reference-2 `2755ae9c1`, tooling-team-plan `900a66431`, visual-close `24be04e95`
   - `feat/`: a1-triage `116da707e`, a3-concierge `a3deba93c`, c3-pipelines-scoring `807e32b4a`, c4-sizing `c40400b5f`, g7-go-live `7cd26aab6`, p1-observability-workers `c360115eb`, p2-files-storage `1ff4dcf75`, p3-quality-harness `effefd36b`, vs-field `051639b61`, vs-home `f66ed9fca`, vs-insight `2cb78807c`, vs-kit `caeb4ab91`, vs-leads `dfe64c1a2`, vs-money `e35c2f62a`, vs-print `e9e0c2f18`, vs-projects `876736b51`, vs-public `4033ccae8`, vs-sales `f69bbbaca`, vs-settings `37086d256`, vs-settings-people `3157f4b87`, vs-shared `5e6bd6744`, vs-shell `75da6a8cb`, vs-stock `e929e3ff9`
   - `fix/`: followups-db `032d82acd`, fu-ci-journeys `adef413be`, fu-close-out-ci `db6e611ee`, fu-customers-across `420fc8a9e`, fu-files-guides `ab4afd32b`, fu-finance-speed `9a87bae79`, fu-group-writes `033c7a46e`, fu-hr-leave `bfa8964db`, fu-imports-truth `521cb3156`, fu-inbox-knowledge `e74b809ca`, fu-joined-customers `025086150`, fu-label-files `7fe65f06f`, fu-leave-cancel `8fa8d9bc5`, fu-messaging-controls `e5eb88f21`, fu-money-confirm `056e64895`, fu-orders-without-prices `99fcbe561`, fu-page-weight `012e96f5c`, fu-papers `51395fac3`, fu-phone-empty `edcc969c7`, fu-phone-signout `70199113f`, fu-projects-truth `89a8a3144`, fu-sales-assistants `24857d1c8`, fu-sales-truth `90e2b00dc`, fu-scope-null `bf206cc55`, fu-settings-safety `fafd5b05a`, fu-shell-search `5fbd3d8a7`, fu-stock-truth `c6bfbcc52`, fu-test-suites `62bdb4cce`, fu-voice-fallbacks `334a876f4`, sr1-last-points `97d2187c4`

**Early check (Tier A):** the tests below first, red against `main`, then points 1c, 2 and whatever of 3 the owner has answered. No model is called: every one of them runs on the fake transport. Then the report, and stop.
1. **Triage names its model.** In `packages/domain/tests/commands/triage.test.ts` and `src/ai/triage/triage-sets.test.ts`: the request sent carries `AGENT_DEFAULTS.triage.model`, its `effort` and its `maxTokens`, from the run and from `evaluateTriage()` alike.
2. **The classifier has not moved.** `documents/document-sets.test.ts:64` pins `'claude-haiku-4-5-20251001'` by name in place of the constant.
3. **The Concierge names its model** in the request sent (`packages/domain/tests/commands/concierge.test.ts:133` is a recorded run that holds the old name, and follows).
4. **Every cap holds one call.** A new `packages/domain/src/ai/agent-defaults.test.ts`: for each cap of point 3's table, `maxCostInPaise()` of that work's largest single call is at most the cap, the person's share included. Green on `main` as it stands, and red when a cap is set below one call: show both in the report.
5. **A cut answer files nothing.** `run-triage.ts` never reads how the model stopped (`stopped`, `provider.ts:166`), and keeps the text for an hour for a redelivery (`:127`). An answer stopped at its length (`too_long`) or refused must file no proposal. If the filter already ensures it, the test is enough.
6. **The gate names the default model's file.** `merge-evals-gate.test.ts`: `touchesEvals(['packages/domain/src/ai/default-model.ts'])` is true, and `checks-ok` is asked for it.
7. **The schedule,** once O1 is answered: `apps/web/src/agent-evals-workflow.test.ts` reads the `on:` block and expects exactly the answer.

**After the early check:** the review on the branch. Once the key is set, the lead opens one pull request with `hold`, which starts the *Agent evals* run; the owner reads it and adds `checks-ok`; the lead takes `hold` off when the run on the last commit has passed. The builder and the reviewer never start that run.

**Files owned:** `.github/workflows/agent-evals.yml`; in `.github/workflows/automerge.yml` only the two lists of point 1c; `apps/web/src/merge-evals-gate.test.ts`, `apps/web/src/agent-evals-workflow.test.ts`; `packages/domain/src/ai/agent-defaults.ts` and its new test, `default-model.ts` (its comment), `triage/run-triage.ts`, `triage/evaluate.ts`, `triage/triage-sets.test.ts`, `documents/document-sets.test.ts`; `packages/domain/scripts/eval-triage.ts`; the two command suites above; with O4, `packages/domain/src/commands/voice/sessions.ts` and its suite; with O5, `chief/filter.ts`, its test and `chief-sets.ts`; the document lines points 1 and 2 name.

**Do not touch:** every other prompt, eval set and live script; `AGENT_EVAL_RULE` (the pass share of 90 %, ₹50 a script); an expected answer of any case but point 5's; the merge rule itself; `provider.ts` and `models.ts`; the limits an Executive sets on Admin › Agents; the files of section 5; any price but those checked again under point 2d.

**Review checklist:**
- Only the files above differ from `main`, and each change has its point and, where one is named, its owner's answer.
- The three lists are equal, and a pull request that changes only `default-model.ts` now waits.
- No eval case, pass share or limit was loosened. A case that changed is point 5's.
- Triage and the Concierge send the model, effort and length the defaults name, in the run and in the eval alike; the eval prints the model it used.
- The document classifier's request is the same as on `main`, byte for byte.
- No cap is below its largest single call, and the caps add up to what the owner answered, in the way O3 says to count.
- No agent gained a permission, a tool or a figure it could not read before; no step to Automatic follows from this change.
- The *Agent evals* run is of the last commit of the branch, all seven scripts passed, and the log of Triage's and the Concierge's injection cases was read, not only its summary line.
- The rupees of that run are in the report, as the first real measure of the budget.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: ai-held <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script) that no point of this brief names (the lead confirms it), a call to a live model or an *Agent evals* run, or a point that turns out much larger than it reads. Then push `report: ai-held blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
