# Stage card 04: private FinOps monitor for sweep calls

## Metadata

- **Authored:** 2026-12-17
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Verifier:** Claude Sonnet 5.5 <claude-sonnet-5-5@local>
- **Base branch:** dev
- **Run branch:** autometta/04-finops-monitor
- **Dispatch:** serial
- **Worker effort:** high
- **Verifier effort:** high
- **Worktree dependencies:** local-copy
- **Verifier panel:** false
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Operator chose Astra for cross-provider retry, privacy and persistent replay semantics and independent Sonnet CLI verification. Both seats use CLI subscriptions.
- **Open decisions:** none

## Surfacing concern

The SDK assigns a fresh event ID on append and skips unresolved batch envelopes.
Replay can double count spend and wrapping the retry loop can hide paid attempts.
The frozen mocks exercise both adapters and the sanitising launcher boundary.
Keep this pilot private. Current publish protection names only HANDOFF.md.
Do not publish or replay to the mirror. Parent must address that boundary separately.

## Objective

Let an operator export FINOPS_MONITOR_PATH to an absolute private JSONL file
and see one v1 event per observable sweep API attempt or collected terminal item.

## Inputs (read these in your own context)

- src/providers/openai.ts
- src/providers/claude.ts
- src/retry.ts
- src/__tests__/finops-monitor.test.ts
- run-secure-sweep.sh
- run-secure-command.sh

## Deliverables

1. `src/vendor/finops-monitor/index.ts` copied verbatim from
   `git -C ../fin-ops show d3cadc33ad:monitor/typescript/index.ts`.
   SHA256 `d5a8be25674e07f799327253c9c09663f6d2e684291e85f2413fd5e92a47e888`.
   Stop on unavailable source or mismatch. Use its observe function for every row.
2. `src/finops-monitor.ts` for opt-in, safe metadata and replay.
   `run-secure-command.sh` and `run-secure-sweep.sh` pass the variable via
   --pass on API-capable op-fetch branches including mixed collection.
   Leave credential selection and routes intact.
3. `src/providers/openai.ts` and `src/providers/claude.ts` instrument API-key
   lane and synthesis calls inside each retry callback (Responses create,
   Messages create including pause continuations, stream through finalMessage).
   Group retries by opaque operation_id with attempts starting at 1. Each
   continuation starts a new operation. Time only the attempt.
4. In both adapters observe lane and synthesis items already consumed by
   collectBatchResults and collectBatchSynthesisResult, before any fallback
   or throw. Use mode batch, attempt 1 and a stable digest of provider,
   batch ID and custom ID. Skip already recorded identities in that sink
   across sequential resumes including process restarts. Preserve prior rows.
   Time local item observation only. No extra remote reads.

## Constraints

- Unset, blank or relative path disables monitoring. Create private files
  (0600), skip symlinks, nonregular or group/world-accessible sinks.
  Swallow monitor faults only. Invoke once and preserve exact SDK value
  or thrown object, request, retry policy, parsing, stats, prices and output.
- Use repo research-sweeper, billing_route api, fixed feature and operation
  labels, actual safe model (unknown when unavailable or unsafe), provider
  openai or anthropic. No prompt, output, key, raw ID, URL, path or error
  text in telemetry or new logs. Never serialize request objects to disk.
- Supply native usage to the vendor. Missing counters stay null, observed
  zero stays zero. Standard for create, stream for finalMessage. SDK resolution
  is success, rejection error, AbortError cancelled. For batch pass success
  envelopes intact. Represent explicit item failures (including HTTP errors,
  expired or errored items) as rejected observations, canceled as AbortError,
  catching these synthetic failures locally. Keep original collection behaviour.
- Only the listed deliverables may change. No frozen edits, dependencies,
  credentials, real jobs, private inputs, network, live sweep CLI or paid tests.

## Checks

- red: npm test -- finops-monitor
- green: npm run typecheck
- green: npm test -- --exclude src/__tests__/finops-monitor.test.ts

## Acceptance criteria

Sonnet CLI independently runs all Checks on the candidate and reads
`git diff <dispatch_base_tip> HEAD` using the recorded dispatch SHA.

1. Check 1 passes all ten cases including vendor hash, both wrappers,
   retry grouping, continuation, cancellation, usage, privacy, sink failures,
   subscription exclusions and replay for both providers.
2. Checks 2 and 3 pass including all prior frozen contracts. No skipped cases.
3. Diff confirms the listed scope and constraints, actual vendor use,
   no extra SDK calls, direct return/rethrow, all API-capable wrapper branches,
   safe labels and sink guards, batch failure mapping and persistent replay.
   These and the frozen cases exhaust review. Put other findings with repro
   in additional_findings. Missing required evidence prevents PASS.

## Contract test

- **Test file:** src/__tests__/finops-monitor.test.ts
- **Assertions digest:** sha256:b76b88aef4cbebd032a0020adc061bb49d4374213cd4df899d3d01358d8f0c2d
- **Oracle proof:** On b9919143082c905264d7ce9efee03dc7d27def5a plus this test, author host Check 1 exited 1 (8 failed, 2 passed, 0 skipped). First failure expected two events after Responses 429 and success, got zero. Both real retry loops logged 0.001s waits. Lane text, identical abort, Claude continuation and final message, and repeated batch tokens and markdown passed before empty row assertions (2/4/5/5 expected). Both stubbed wrappers returned yes: without the path. Vendor absent. Disabled, unsafe and failed sinks and mocked subscriptions passed without events. Positive row assertions use separate enabled sinks. Copied history must suppress replay while a removed file permits it again.

December ordinary trial receipt. Checks 2 and 3 exited 0 locally (361 passed,
40 files, no skips including stages 01–03). Offline npm ci with scripts
disabled supplied the local-copy source. Negative cases reviewed. Parent owns
prep receipt, exact commit card-test on both seats, cold review and admission.
Optional claims closure and rehearsal omitted.

## Out of scope

Standalone auth probes, Codex and Claude OAuth telemetry, Gemini, SDK-internal
wire retries, submission, polling, separate error files never retrieved,
failure inventory, concurrent collectors and rotation. Fixtures cover serial
replay via new instances and copied history. Restart persistence, alternate
failure shapes, symlink safety and mixed routes also require diff review.
Importer compatibility is a parent cross-check.

## Budget

- **Worker wall-clock:** 90 minutes
- **Verifier wall-clock:** 45 minutes
- **Spend basis:** 7M tokens for implementation and independent verification across both adapters and wrapper paths.

## Dispatch envelope

Return commit, changed paths, vendor hash, Check exits and counts, replay and
privacy evidence and remaining gaps. No raw payloads. Park any amendment.

## Family-specific notes

Use the provisioned node_modules in both seats. No installs in the run tree.
