# Closeout Reliability Contract: stage 1 recon and stage 2 freeze

Status: **static reconnaissance + frozen stage-2 component contract.** Nothing in
this document claims that the current host provides L2, that automation is
enabled, or that any graph was updated. It is not an authorization to modify
OpenCode, OpenChamber, a global configuration, a real project state, a service,
or a distribution package.

This file freezes the shapes that `scripts/project-binding.mjs`,
`scripts/closeout-model.mjs`, `scripts/closeout-journal.mjs`,
`scripts/closeout-coordinator.mjs` and `scripts/closeout-status.mjs` implement in
stage 2. Those components are testable in isolation; they have no real trigger,
no real writer and no real receipt publication.

## 1. Evidence classes used below

| Class | Meaning | May be cited as |
|---|---|---|
| **Static recon** | Read-only inspection of installed binaries/configuration, official V2 OpenAPI/plugin docs, and the existing integration source. Not re-run in this slice. | An observation about one inspected build only. |
| **Isolation-verified** | Reproduced in an isolated host/state with recorded commands, versions and output. | The capability for that exact host build. |
| **Unverified** | Documented or plausible, but not reproduced here. | An open item, never a delivered guarantee. |
| **Synthetic** | Exercised only through fake adapters and temporary directories in unit tests. | Component behavior only; not a real verification, sync or delivery. |

The actual host is OpenChamber embedding OpenCode. Static recon noted version and
configuration drift between the embedding and the upstream V2 documentation.
`session.text.delta` was observed streaming. No awaitable "before final
publish" hook was found. These are **static recon** observations about an
inspected build, not a frozen host version and not an isolation-verified L2
result. Exact build identifiers must be recorded before any later host test.

## 2. Host capability matrix (five proposed interfaces)

None of these names is an existing OpenCode API. They are proposed adapter
contracts. A row marked "needs new" describes work outside this repository.

| Interface | Proposed responsibility | Availability | Evidence | Known unknowns |
|---|---|---|---|---|
| `beginAuthorizedRun` | Register a durable active record before any covered edit/verify side effect. | **Needs new** | Static recon found no supported pre-work registration point that can reject an edit or shell write. Plugin tool registration alone does not cover those entry points. | Whether any host call-chain point can both register and deny before the first covered effect; whether registration failure can block the run. |
| `recordEffect` | Record tool identity, changed-file digests and real execution results around each controlled effect. | **Partial** | V2 documentation describes `execute.before` / `execute.after`; the existing plugin uses a tool-transform registration. | Whether the hook carries trustworthy session/message/execution identity; whether throwing from it blocks edit/shell; whether permission hooks cover all writes or only some operations; duplicate-delivery and retry semantics. |
| `closeoutBoundary` | Freeze the batch at completion/pause/cancel/failure and await a closeout result before the final state is published. | **Needs new** | No typed before-final hook was found. `session.idle`, text-ended, and HTTP request completion are after the fact. `execution.succeeded` marks an execution batch, not task acceptance. | The real call chain that publishes a final answer or final status, and whether it can await an external durable result. |
| `publishReceipt` | Let the host render the real receipt instead of the model restating it. | **Partial** | The client can render messages; the existing conversation integration proves plugin tools can be registered. | Whether a machine-readable receipt can be generated and displayed by the actual OpenChamber client; whether final text is streamed before any hook; whether hiding a model message is the only available control. |
| `recoverOpenRuns` | On host/plugin start and the next authorized work start, reconcile open runs for the binding. | **Partial** | Official V2 OpenAPI documents an experimental persistent session log with exclusive `after` and `follow`; `/api/event` is a volatile stream without replay. | Actual availability/retention/gaps, `after` exclusivity, duplicate delivery, `follow` interruption, sync watermark, and session-move semantics in the installed host. Not verified here. |

Consequences:

- L1 cannot be called L2. A tool hook or a durable file is not a pre-answer gate.
- The volatile event stream must never be described as replayable.
- The experimental session log and turn diff are documented options, not proven
  local capabilities. A gap must produce a concrete `event_gap` pending rather
  than an invented SDK method.

## 3. A/B/C decision record

| Branch | Deliverable and prerequisite | Guarantee the user gets | Not allowed to claim |
|---|---|---|---|
| **A** — the actual host already has a usable L2 point | Verify the real API/call chain and client; freeze the adapter. | Pre-publish closeout check, automatic maintenance or explicit pending. | L2 until items E01–E05, E30 and E33 pass against the real host. Mocks do not count. |
| **B** — L2 needs host/client changes | Name the external repository, call chain, ownership, upgrade compatibility and a separate authorization. This product delivers only the testable coordinator/writer components first. | Only capabilities actually verified after the external change. No pre-answer guarantee before that. | That a fork/upstream request/client integration is approved, or that this repository can complete it alone. |
| **C** — explicitly accept L1 as the stage deliverable | Deliver the real trigger, log recovery, structured notification and read-only CLI. Safe maintenance still needs a separate grant. | Covered work is checked without a reminder; the result may arrive after the answer or on the next recovery. | L2, or a complete P0 closure. Record "stage delivery / L2 not achieved". |

**Recommendation from stage-1 static recon: B is the L2 target.** The missing
piece is a host-side await point before final publication; a plugin loaded after
the fact cannot provide it.

**B is not authorization to modify OpenCode/OpenChamber.** No external file,
fork, upstream request or client integration is touched by this plan. **C has
not been selected by the user** and is not implemented as if it were. Stage 2
below delivers components only, which is compatible with any later branch but
does not choose one.

## 4. Frozen stage-2 boundary

Stage 2 (`scripts/project-binding.mjs`, `closeout-model.mjs`,
`closeout-journal.mjs`, `closeout-coordinator.mjs`, `closeout-status.mjs`) must
not:

- connect to a state service, MCP server or a real project state/graph;
- read `.product-continuity/project-state.json`;
- call a real writer, HTTP route, CLI, test runner, authorization step or host
  lifecycle API;
- create, confirm, renew, revoke or consume any grant;
- start, stop or reconfigure a service;
- write to a real user data directory in tests;
- imply that a task, Feature, work context, delivery, roadmap item or product
  intent is complete.

The coordinator accepts only an injected fake/abstract host, analyzer and
journal callbacks. Its writer adapter must declare `kind: 'fake'`; a
`kind: 'service'`/`http` adapter is rejected before any call. Real branches are
stage 3+ work.

A host identity is trusted only through an injected `verifyIdentity` callback:
a missing verifier, a thrown error or any non-`true` result rejects the run
before any journal write or writer call. The host identity is never taken from
model text.

All "verified", "no_update", "pending" and "commit_unknown" results produced in
this slice are **synthetic component results**, not real verification, not a
graph synchronization and not a durable user-facing receipt.

## 5. ProjectBinding/1

Only an explicitly registered binding may select a project. Discovery from a
model-supplied path, a directory name, a parent folder, an MCP resource list or
an environment scan is forbidden. A binding file is a single-link regular file
of at most 16 KiB.

```json
{
  "formatVersion": "ProjectBinding/1",
  "bindingId": "binding:product-continuity-self",
  "projectId": "project:product-continuity-self",
  "productRoot": "F:\\self\\skills\\product-continuity",
  "statePath": "F:\\self\\skills\\product-continuity\\.product-continuity\\project-state.json",
  "allowedSourceRoots": ["scripts", "references", "tests"],
  "excludedPaths": [".product-continuity", "node_modules"],
  "allowedFeatureIds": ["capability:closeout-reliability"],
  "checkout": {
    "key": "primary",
    "kind": "primary",
    "repository": "git:product-continuity",
    "revision": "68343233dc2463824949a7a3cb49c601d4d05f1a"
  },
  "service": { "mode": "offline" },
  "policy": {
    "version": "automation-policy/1",
    "digest": "sha256:<64 hex>"
  }
}
```

Rules:

- `productRoot`, `statePath` are canonical absolute paths without `..` or NUL;
  a filesystem root/UNC/device path is rejected.
- `statePath` must be strictly inside `productRoot` and end in `.json`.
- `allowedSourceRoots` has 1–64 unique safe relative entries; empty, `.`, `..`,
  absolute, drive-qualified or duplicate entries are rejected. Excluded paths
  are relative and must not escape the product root.
- `bindingId`/`projectId` are stable IDs, not paths. `checkout.key` is a safe
  token. A worktree is a separate checkout and state domain; sharing a central
  state is not supported in stage 2.
- `service.mode` is `offline` or `online`. Online requires an exact
  `http://127.0.0.1:<port>/` origin plus a service identity; offline must not
  carry one.
- `policy.digest` identifies the declared automation policy; it is not proof
  that the implementation enforces it. Stage 3 must compare it with a
  server-owned policy/build.
- The binding contains no secret and no model-usable credential.

`bindingKeyFor(bindingId)` is a deterministic SHA-256-derived directory token;
the raw `bindingId` is never used as a filesystem path. The registry reader
requires the file's declared `bindingId` to equal the requested ID and its
file key; a copy or mismatch is `damaged` (`binding_id_mismatch`) and never
lends another binding's journal.

## 6. Identity, observation and authorization

**Identity** must come from the host, never from the model:

```json
{
  "source": "host",
  "sessionId": "ses_...",
  "runKey": "run:...",
  "taskKey": null,
  "checkpointKey": "checkpoint:...",
  "freezeGeneration": 1,
  "hostVersion": "host build identifier or null"
}
```

`checkpointKey` is created once per frozen comparison opportunity and reused by
retries. `freezeGeneration` increases only when the comparison inputs change.
`runKey` is one execution batch, not a semantic task completion.

**CloseoutObservation/1** is a frozen, bounded comparison input:

```json
{
  "formatVersion": "CloseoutObservation/1",
  "projectId": "project:...",
  "checkoutKey": "primary",
  "stateVersion": 20,
  "stateDigest": "sha256:<64 hex>",
  "scope": {
    "fileCount": 3,
    "sourceBytes": 12000,
    "filesDigest": "sha256:<64 hex>",
    "truncated": false,
    "paths": ["scripts/example.mjs"]
  },
  "changes": [{ "kind": "source", "path": "scripts/example.mjs", "digest": "sha256:<64 hex>" }],
  "gaps": [{ "code": "event_gap", "detail": "persistent log watermark unavailable" }],
  "frozenAt": "2026-01-01T00:00:00.000Z"
}
```

Kinds are `source`, `test`, `config`, `documentation`, `execution`, `none`.
Zero matches in `evidence.path` do not prove irrelevance; the analyzer must use
the registered Feature/task scope and the actual diff. Source contents are not
persisted in the journal.

Before any analysis, every `scope.paths` entry and every `changes[].path` must
be attributed to the binding: inside some `allowedSourceRoots`, outside every
`excludedPaths`, and a safe project-relative path (Windows comparison is
case-insensitive). The frozen `scope.fileCount` must equal `scope.paths.length`
(every related file path is frozen; a scope is never allowed to under- or
over-report the path list). An unsafe, excluded or out-of-root path yields a
`path_out_of_scope` pending; a count mismatch, an empty path list with files
claimed, or no usable source roots yields `scope_attribution_unverified`. Such
an observation is never passed to the analyzer or writer.

**CloseoutAuthorization/1** is the host-asserted view of the grant:

```json
{
  "formatVersion": "CloseoutAuthorization/1",
  "source": "host",
  "mode": "check_only",
  "grantRef": null,
  "grantGeneration": null,
  "expiresAt": null
}
```

Modes are `disabled`, `check_only`, `evidence_auto`. Stage 2 only records this
assertion; it does not verify a signature, expiry, revocation watermark or
policy/build match. A missing or structurally invalid authorization produces a
pending, never a write.

## 7. CloseoutRecord/1 and the state machine

```
active → closing → inspecting → no_update
                              → prepared → applying → verifying → verified
any non-terminal phase → pending
any phase during an attempted commit → commit_unknown
commit_unknown → verified | pending        (only via readback/status)
pending → inspecting                        (only with a higher freezeGeneration)
```

Leaving `pending`/`commit_unknown` clears the pending detail; entering
`inspecting` from `pending` clears the previous attempt's `operation` and
`receipt` (a new attempt needs a new freeze and plan). Explicit patch values are
still validated against the target phase.

- `no_update` and `verified` are terminal. A verified record cannot silently
  fall back to pending; a later contradiction is a new record/generation.
- `commit_unknown` is a dangerous pending subclass. It must carry
  `pending.code = "commit_unknown"`, `pending.dangerous = true`, a frozen
  `operationId`, and an instruction to probe the existing operation. Re-sending
  under a new ID is forbidden.
- Pending is allowed from any non-terminal phase and keeps `checkpointKey`; it
  is not a task failure and does not end a work item, Feature or delivery.
- `prepared`, `applying`, `verifying`, `verified` and `commit_unknown` require
  an `operation` (frozen plan digest and byte size) and `evidence_auto`.
- Before any writer call the coordinator appends an `attempt` entry with
  `phase: "prepared"` carrying the exact frozen plan (≤ 48 KiB) and the
  operation, then an `attempt` entry with `phase: "applying"`. Only after both
  appends succeed may the (fake, stage-2) writer run. A prepared/applying
  attempt with no matching result means an interrupted write: the next call is
  fail-closed as `commit_unknown`/probe-only and must not re-run the analyzer or
  writer or mint a new `operationId`.
- `no_update` requires a receipt of kind `no_update`, no operation and no
  pending. It must not touch the graph.
- Any receipt or record field that claims `taskComplete`, `featureDelivered`,
  `workEnded`, `approved` or `shipped` is an unknown field and is rejected.

A record carries `guarantee.level` and `guarantee.basis`. `basis: "synthetic"`
is the only basis accepted by the stage-2 coordinator; `L2` additionally
requires `basis: "host_verified"`, which this slice never sets. No record can
upgrade itself.

## 8. Operation versus receipt

An **operation** is the immutable frozen unit of a write attempt:
`operationId`, full plan `payloadDigest`, plan byte size. `operationId` is a
global idempotency key derived deterministically from the full freeze identity,
not from the plan alone:
`operation:` + first 40 hex characters of
`sha256(canonical {purpose: "closeout-operation/1", bindingId, checkoutKey,
checkpointKey, freezeGeneration, payloadDigest})`. The same checkpoint and
generation retried with the same plan yields the same ID; a different binding,
checkout, checkpoint or generation yields a different ID even when the plan is
byte-identical. Retrying the same operation with the same payload reuses it. The
exact plan content is persisted only in the `prepared` attempt journal entry
(never appended to the record), so a crash can be probed by `operationId` and
`payloadDigest`; `payloadDigest` must equal the canonical digest of that
persisted plan and `planBytes` its canonical byte size.

A **receipt** is the explanatory result shown to the user:
`saved_verified`, `no_update` or `pending`, with saved/unsaved item IDs, a state
version/digest when verified, and view status. A receipt never replaces the
frozen operation and never claims human acceptance.

A journal entry is an operational record. It is not authorization and not proof
that the graph committed. Only the state readback and the graph's own version
identify a commit.

## 9. Budgets (frozen)

| Budget | Limit |
|---|---|
| Related files per closeout | 200 |
| Authorized source input | 10 MiB |
| Maintenance plan | 48 KiB |
| Single receipt | 512 KiB |
| Journal entry | 64 KiB |
| Journal file | 4 MiB |
| Change records per plan | nodes 50 / edges 100 / evidence 100 / checks 50 |

Overflow produces `scope_overflow` or `plan_overflow`; it never truncates and
then claims full coverage. A single closeout is not split into several automatic
submissions without an explicit sub-batch plan.

## 10. Journal format, hash chain and corruption policy

Location (fixed user data root, outside the product repository):
`<userDataRoot>/product-continuity/closeout/journal/<bindingKey>/<checkoutKey>/journal.jsonl`.
The binding registry is `<userDataRoot>/product-continuity/closeout/bindings/<bindingKey>.json`.

Each line is canonical JSON:

```json
{
  "formatVersion": "CloseoutJournal/1",
  "seq": 1,
  "prevDigest": null,
  "digest": "sha256:<64 hex>",
  "recordedAt": "2026-01-01T00:00:00.000Z",
  "entry": { "kind": "checkpoint", "record": { "...": "CloseoutRecord/1" } }
}
```

`digest = sha256(canonical JSON of {seq, prevDigest, entry})`. `prevDigest` is
the previous line's digest or `null` for sequence 1. `seq` starts at 1 and is
strictly contiguous.

Entry kinds are `checkpoint` (the frozen inspection), `attempt` (a durable
write attempt: `phase` is `prepared` or `applying`, and the `prepared` entry
carries the exact `plan`) and `result` (a `no_update`, `verified`, `pending` or
`commit_unknown` record). Data contracts are strict:

- `checkpoint` / `result`: exactly `{kind, record}`.
- `attempt` prepared: exactly `{kind, phase, record, plan}`; `plan` must be a
  canonical-JSON object whose digest equals `record.operation.payloadDigest`,
  whose canonical byte size equals `record.operation.planBytes`, and which is
  within the 48 KiB plan budget.
- `attempt` applying: exactly `{kind, phase, record}`, and it must follow an
  earlier prepared attempt with the same binding, checkout, checkpoint,
  generation and operation (digest, id and byte size equal).

Any unknown kind, missing/extra field, mismatched attempt phase, missing
prepared attempt or plan/digest mismatch is `journal_record_invalid`; the
coordinator then runs no analyzer and no writer and appends nothing.

Lifecycle is validated per state key
`(bindingId, checkoutKey, checkpointKey, freezeGeneration)` by one shared, pure
validator (`analyzeJournalEntries` in `closeout-model.mjs`) that both the
coordinator and the status reader call. It enforces exactly one `checkpoint`
(phase `inspecting`) first, then at most one `prepared`, one `applying` after its
prepared, then results. `no_update`, `verified` and `pending` results are
terminal. A `commit_unknown` result stays unresolved: no checkpoint or attempt
may follow, and exactly one resolving `verified` or `pending` result may follow
it, keeping the original operation identity (`operationId`, `payloadDigest`,
`planBytes`), identity and freeze. That resolving result terminates the key;
nothing may follow it, and a second resolution is invalid. A missing checkpoint,
a duplicate checkpoint/prepared/applying, any attempt/result/checkpoint after a
terminal result, an attempt/checkpoint after an unresolved `commit_unknown`, a
result whose record phase is not a result phase, or a record whose
`bindingId`/`projectId`/`checkoutKey` does not match the registered binding is
an error. A coordinator therefore never returns an earlier `verified`/`no_update`
and hides a later out-of-order write attempt: the journal is rejected as
`journal_record_invalid` before any replay decision.

Only an authoritative status/readback may append the resolving result, and it
must report the real outcome of the same operation. Stage 2 implements no such
writer, service probe or readback, so its synthetic resolution tests only prove
the state-machine shape: no stage-2 result may claim that a real
`commit_unknown` was resolved.

The coordinator chooses the **latest** result for the requested
checkpoint/generation. If it is resolving, replay returns that result (a
resolved `verified`/`no_update` replays as success, a resolved `pending` replays
as its pending code) even when an earlier result for the same key was
`commit_unknown`. If the latest result is still `commit_unknown`, the coordinator
returns `commit_unknown` probe-only: same record, operation identity and pending
detail, no new analyzer run, no writer call and no append.

Read statuses:

| Status | Meaning | Allowed action |
|---|---|---|
| `ok` | Complete, contiguous chain. | Append may continue. |
| `empty` | File exists, zero entries. | Status reports unknown/no recorded checkpoints; append may start at seq 1. |
| `torn_tail` | Final bytes are incomplete (or a fully valid final line lost its newline). The complete prefix is returned. | Reads may report the prefix and `journal_damaged`; appends stop. Never truncate or repair automatically. |
| `damaged` | Middle-line parse failure, envelope violation, sequence gap, duplicate sequence, hash mismatch, unsafe file or oversized journal. | Stop new writes for the binding; preserve raw bytes; return damaged to status. Never rebuild an operation ID. |
| `missing` | No journal file. | Status must report unknown, never "no pending". |

The journal is a cooperative local mechanism, not a second graph and not proof
of authorization or commit. A lock file is created with exclusive creation. If
the lock exists but cannot be parsed or verified, writes fail closed
(`lock_unknown`); stale locks are never force-removed.

Checkpoint uniqueness is enforced inside the append lock: `appendJournalEntry`
re-reads the journal while holding the lock and, when `uniqueCheckpoint` is
supplied, refuses a second `checkpoint` with the same
`(bindingId, checkoutKey, checkpointKey, freezeGeneration)` as
`checkpoint_conflict`. The existing checkpoint is never deleted or overwritten,
and the losing coordinator returns before running an analyzer or writer. This is
a same-process/micro-slice fence; full cross-process waiting and replay remain
stage 3 work. The append lock is held only for the append itself, never across
analysis or a writer call.

## 11. Lock ordering (frozen, no reverse re-entry)

1. A host journal/checkpoint lock is held for one local append only and never
   across an HTTP request, analyzer call or writer call.
2. Online commit: service queue → authorization control lock → short writer-side
   operation-record lock.
3. Offline authorization/revocation CLI: authorization control lock only; it
   never takes the service queue or the state lock while holding it.
4. The state lock belongs to the live service and is never acquired by the
   closeout journal layer.
5. Unknown lock ownership stops the operation. No lock is deleted to "recover".

Stage 2 implements only rule 1: `appendJournalEntryLocked` acquires the
per-binding/per-checkout journal lock, appends, reads back and releases before
returning.

## 12. Store/transport result mapping (frozen)

| Store/transport fact | Record phase | Pending code | Next step |
|---|---|---|---|
| `verified` + matching readback | `verified` | — | Report the real receipt; retry only a failed view. |
| `not_committed`, `replace_failed_preserved` | `pending` | `not_committed` | Probe the original plan; retry only after current authorization/basis checks. |
| `write_unverified`, `replaced_unverified`, `commit_unknown`, `unknown`, timeout, lost response | `commit_unknown` | `commit_unknown` | Status probe only; never resend under a new ID. |
| `stale` and the old operation is proven uncommitted | `pending` | `stale` | Recompute with current basis and a higher generation. |
| `key_conflict` | `pending` | `key_conflict` | Never auto-rewrite the key; read history if permitted. |
| Authorization/policy/binding denial | `pending` | `authorization_denied` / `policy_mismatch` / `binding_rejected` | Do not broaden the grant automatically. |
| `receipt_unpersisted`, journal damaged/lock unknown | fault | `receipt_unpersisted` / `journal_damaged` | Stop automatic writes; preserve bytes; report the gap. |

A timeout is not evidence of `not_committed`. A saved state with a failed view
is `verified` plus `viewStatus: "pending"`.

## 13. Read-only status surface

`scripts/closeout-status.mjs` reads only the fixed binding registry and journal
under the user data root. It:

- accepts no state path, journal path, project path or command;
- never connects to a service, starts a host, scans source or writes a file;
- validates the binding and each record structurally;
- fails closed on journal semantics: it calls the same pure
  `analyzeJournalEntries` validator as the coordinator, and any unknown or
  malformed entry, record/kind/phase mismatch, bad prepared plan, unmatched
  applying attempt, out-of-order/duplicate lifecycle, multiple terminal results
  for one state key, or record that does not belong to the registered binding
  makes the binding `damaged` with reason `journal_semantics_invalid` (pending
  count forced to zero);
- reports `unknown` for a missing/empty journal and `damaged` for a torn or
  broken journal — it never renders "no pending" in those cases;
- surfaces a prepared/applying attempt without a matching result as a
  `commit_unknown` **dangerous** pending item instead of only reporting
  "no result recorded";
- projects pending only from the **newest** result of each
  checkpoint/generation: a `commit_unknown` that has since been resolved by a
  `verified`/`pending` result is not shown, and the resolved receipt/phase is
  reported instead; an unresolved `commit_unknown` remains dangerous;
- paginates pending items across bindings (default 20) and keeps stable exit
  codes: `0` healthy, `1` unexpected I/O, `2` usage, `3` unknown, `4` damaged.

CLI output is diagnostic. Its existence is not a substitute for a real trigger
or proactive notification.

## 14. What stage 2 does not prove

- No host hook, permission block, log `after`/`follow`, turn diff or receipt
  display was exercised. All those remain unverified open items.
- No real grant, policy enforcement, revocation watermark or service queue
  exists for this layer yet.
- A fake writer returning `verified` proves only that the coordinator maps a
  synthetic result. It is not a real verification, not a saved state and not a
  graph synchronization.
- A passing unit test does not close the P0 or select branch A, B or C.

## 15. Frozen stage-3 contract: authorization and the restricted transaction

Stage 3 adds `scripts/automation-authorization.mjs` and
`scripts/authorize-automation.mjs`, a narrow store transaction
(`applyAutomationMaintenance`, `describeAutomationOperation` in
`state-store.mjs`) and opt-in service routes in `review-service.mjs`. The
offline `maintain-map.mjs` policy is not widened; the automation layer calls its
pure `prepareMaintenanceTransition` and adds a narrower allowlist on top.

**This is a cooperative local boundary.** Possession of the grant's HMAC key
proves an adapter is speaking; it does not prove a human approved a product
meaning. A process that can read the authorization directory is inside the
boundary. Stage 3 makes no host trigger, no automatic write and no human
acceptance claim.

### 15.1 Fixed policy and build digest

`AUTOMATION_POLICY` is a frozen constant in `automation-authorization.mjs`. A
grant never defines the allowed scope: the server always evaluates this
constant.

- Plan budget: 48 KiB canonical/raw plan bytes; at most 50 nodes, 100 edges,
  100 evidence records and 50 checks per plan. Over-budget plans are rejected,
  never truncated.
- A binding without a non-empty `allowedFeatureIds` cannot receive a grant.
- Allowed changes only:
  - append evidence IDs to an existing node whose id is in
    `binding.allowedFeatureIds`, or to an existing annotation node
    (`implementation`/`verification`/`unknown`); every other node field must
    stay byte-identical;
  - add new `implementation`/`verification`/`unknown` annotation nodes;
  - add `implemented_by`, `verified_by` or `depends_on` edges whose endpoints
    resolve to existing nodes or to nodes added by the same plan, and that
    touch at least one allowed Feature;
  - add evidence and checks as append-only records.
- Forbidden: any change to `intentClaims`, `decisions`, `reviews`, `proposals`,
  `roadmapItems`, `featureCheckpoints`/work/delivery, `baselines`, `project`,
  `migration`, or `mapUpdates` other than the single appended
  `local_map_maintenance` record. The next state is compared with the current
  state for every protected collection and any difference refuses the write.
- Evidence cannot fabricate intent or execution: `decision_record` is always
  rejected; `test_definition`/`implementation` cannot carry `passed` or
  `failed`; `inference` cannot carry `passed`; `test_execution` and
  `runtime_observation` with `passed` require an `observedAt` timestamp and a
  `locator`. This is a structural check, not proof that a command ran.
- A source evidence `path` must be a safe relative path inside
  `allowedSourceRoots` and must not hit an `excludedPaths` entry.
- No command, test runner or shell is executed by the policy.

`buildDigest` is computed by the server from the bytes of the enforcement
modules it actually loaded: `automation-authorization.mjs`,
`maintain-map.mjs`, `state-store.mjs`, `review-service.mjs`. It is never taken
from a grant or a binding as authority. A grant declares the build it was
issued against and must match the computed value; a binding may pin
`policy.buildDigest`, which must also match. `policy.digest` is
`sha256(canonical(AUTOMATION_POLICY))`; a binding whose declared policy digest
differs fails startup/write.

### 15.2 Grant/1, TTL, renewal and revocation high-water

An independent `Grant/1` file lives in a caller-supplied authorization directory
outside the project and outside `productRoot`. It is never written by the
service, never logged and never placed in the distribution.

```json
{
  "formatVersion": "Grant/1",
  "grantId": "grant:...",
  "generation": 1,
  "projectId": "project:...",
  "bindingId": "binding:...",
  "bindingDigest": "sha256:...",
  "checkoutKey": "primary",
  "serviceId": "service:...",
  "serviceUrl": "http://127.0.0.1:<port>/",
  "policyVersion": "automation-policy/1",
  "policyDigest": "sha256:...",
  "buildDigest": "sha256:...",
  "allowedFeatureIds": ["capability:..."],
  "allowedSourceRoots": ["scripts"],
  "excludedPaths": [".product-continuity"],
  "issuedAt": "2026-...Z",
  "expiresAt": "2026-...Z",
  "hmacKey": "<64 hex>"
}
```

- Startup has no grant by default. A missing grant denies writes; it does not
  mount a permissive route.
- TTL is at most 30 days and defaults to 30 days. Renewal increments
  `generation` monotonically (never decreases, never reuses a generation) and
  may extend `expiresAt` while staying within the cap.
- Revocation is an append-only ledger (`AutomationRevocations/1`) with a
  monotonic `highWaterGeneration` and per-generation tombstones, written to a
  temporary file, synced, renamed and read back before success. Restoring an old
  grant file does not revive it: a grant whose generation is at or below the
  high-water mark is revoked. Deleting the grant file is not revocation.
- A damaged/unreadable grant, revocation ledger or unknown lock fails closed.
- The CLI (`authorize-automation.mjs`) is the only creator/renewer/revoker. It
  requires an explicit project, binding, checkout, service, policy and build
  match, prints the scope and TTL and requires human confirmation. It is not run
  by the service or by tests.

### 15.3 Request authentication (independent of conversation capture)

- HMAC-SHA256 over `canonical({purpose, method, route, projectId, checkoutKey,
  operationId, payloadDigest, timestamp, nonce})`, keyed by the grant's
  `hmacKey`. The key and derivation are separate from the conversation-capture
  authorization; neither credential can produce the other's signature.
- `timestamp` must fall inside a fixed clock window; comparison is
  constant-time. `nonce` is persisted with its timestamp in a bounded file so a
  replayed request is rejected. Recording a nonce takes the authorization
  control lock and is read back; a failed nonce write refuses the request.
- A read credential is not a write grant. `status` authenticates with the same
  key but does not require the grant to be active; an expired or revoked grant
  can still query committed history. `preview`/`apply` require an active,
  unexpired, unrevoked, matching grant.
- The frozen plan, its `payloadDigest` and its `authorizationRef` never change
  on renewal. Each successful write records the actual grant/generation/policy
  used in the operational ledger; the frozen `authorizationRef` remains the
  preparation reference only.

### 15.4 Lock ordering

1. Online apply: service queue → authorization control lock → existing store
   state lock / commit.
2. The authorization control lock is held across the final authorization
   decision, the persisted allowed-attempt record, the state commit, result
   classification and the operation-ledger receipt, then released.
3. The offline CLI takes only the authorization control lock; it never takes the
   service queue or the state lock while holding it.
4. Unknown lock ownership or a failed revocation/operation-ledger write stops
   the write before commit. No lock is deleted to "recover".
5. An exact retry is detected from committed state (`mapUpdates` by
   `operationId` + full `payloadDigest`) before any new authorization check and
   returns the original receipt without a new version.

### 15.5 Store methods

`state-store.mjs` adds two methods inside `createStore`; both use the existing
serial `enqueue`, `ensureLock`, `loadDisk({forWrite:true})`,
`prepareMaintenanceTransition`, `commitStateBytes`, `applyCommitFailure`,
cached state/`currentDigest`/`lastAck` and `renderView`.

- `applyAutomationMaintenance(frozenPlan, verifiedContext)`:
  - runs the pure transition first (which enforces the strict plan shape,
    replay detection and CAS);
  - on replay, returns the original `mapUpdate` record, the current version and
    digest, without bumping the version, writing a backup or requiring a live
    grant;
  - otherwise takes the authorization control lock, re-reads grant/policy/
    build/revocation high-water through `verifiedContext.reauthorize`, persists
    the allowed attempt through `verifiedContext.recordAttempt`, and only then
    builds bytes, validates the whole next state and commits with the frozen
    `expectedStateVersion`/`expectedDigest` as CAS;
  - verifies the readback contains the exact record and that every protected
    collection is unchanged;
  - adopts the committed bytes into the store cache and renders the view; a
    failed view is `saved_view_pending`, never a rollback;
  - returns the real `commitStatus`, backup path, version, digest and view
    status. `unknown`/`write_unverified` is classified as `commit_unknown` and
    stops further automatic writing for that store.
- `describeAutomationOperation(operationId)` is read-only. It reports the
  committed `mapUpdate` (payload digest, resulting version/digest, changed/
  added ids) or `not_committed`, plus the operational ledger entries if the
  caller supplies the ledger. It takes no write lock and does not require a
  valid grant.

### 15.6 Service routes

Routes are mounted only when `startReviewService` receives an explicit
`automationAuthorization` startup option (binding path/object, trusted
authorization directory, optional service id). Without it, no automation route
exists and the service has no automation write capability.

Fixed routes:
`POST /api/automation/maintenance/preview`,
`POST /api/automation/maintenance/apply`,
`GET /api/automation/maintenance/status?operationId=...`.

- Independent HMAC header (`x-automation-signature`) plus body/query
  `timestamp`/`nonce`. No session cookie, `x-review-action`, Origin/CSRF
  relaxation or conversation authorization is accepted.
- Strict `Content-Type`, body size and exact field sets; no arbitrary path or
  command. Loopback only; safe errors do not reveal nodes, paths or whether an
  unauthenticated operation exists.
- `preview` reads the current state, validates the plan against the fixed policy
  and the active grant, builds the complete immutable plan with a server-minted
  `authorizationRef`, persists it with readback in the authorization directory
  and returns the plan plus `payloadDigest`. It never writes main state.
- `apply` accepts only the frozen plan, identity and signature. It requires the
  persisted plan to match exactly, then calls
  `store.applyAutomationMaintenance` inside the shared service queue. It accepts
  no permission booleans.
- `status` probes the commit history by `operationId` with an independent read
  authentication and does not depend on a currently valid write grant.
- A startup binding/policy/build/state mismatch fails closed; the routes are not
  mounted.

### 15.7 What stage 3 still does not prove

- No host hook, automatic trigger, log recovery or client receipt is exercised.
  A test-driven call to a real loopback service is not "automatic maintenance".
- The execution-evidence rule is structural; no test runner is invoked and no
  `passed` result is manufactured.
- No real grant is created, renewed or revoked; all authorization in tests is
  synthetic and temporary.
- Cross-process lock waits and full crash injection remain open.