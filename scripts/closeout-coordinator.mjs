/**
 * Closeout coordinator: pure orchestration over injected callbacks.
 *
 * This module has no filesystem, network, service, CLI, test-runner, grant or
 * host-lifecycle access. It accepts a validated fixed binding, a host-generated
 * identity, a frozen observation, a host-asserted authorization view, an
 * analyzer callback and a journal callback. The only writer it accepts in this
 * slice is a fake adapter (`kind: "fake"`); a real service/HTTP adapter is
 * rejected before anything is called.
 *
 * Results are synthetic component results. They are not a real verification, a
 * graph synchronization, a delivery or a human decision.
 */

import { randomUUID } from 'node:crypto';
import {
  AUTHORIZATION_FORMAT,
  CLOSEOUT_BUDGET,
  CloseoutError,
  checkBudget,
  classifyStoreResult,
  createCloseoutRecord,
  observationDigest as digestObservation,
  planBytes as measurePlan,
  planDigest as digestPlan,
  recordPending,
  transitionRecord,
  validateAuthorizationRecord,
  validateHostIdentity,
  validateObservation,
  analyzeJournalEntries,
} from './closeout-model.mjs';
import { normalizeProjectBinding, validateBindingMatch, validateScopeAttribution } from './project-binding.mjs';
import { digestValue } from './intent-model.mjs';

export const FAKE_WRITER_KIND = 'fake';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value, max = 500) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const exact = (value, required) => isRecord(value) &&
  required.every((key) => Object.hasOwn(value, key)) &&
  Object.keys(value).every((key) => required.includes(key));

function failure(code, errors, extra = {}) {
  return {
    ok: false,
    replayed: false,
    phase: 'pending',
    code,
    record: null,
    pending: null,
    receipt: null,
    journal: null,
    writerCalled: false,
    errors: [...errors],
    ...extra,
  };
}

function normalizeGuarantee(guarantee) {
  if (guarantee === undefined) return { level: 'L1', basis: 'synthetic' };
  if (!exact(guarantee, ['level', 'basis'])) return { error: ['guarantee: expected level and basis'] };
  if (!['L0', 'L1', 'L2'].includes(guarantee.level)) return { error: ['guarantee.level: invalid level'] };
  if (!['synthetic', 'host_verified'].includes(guarantee.basis)) return { error: ['guarantee.basis: invalid basis'] };
  if (guarantee.basis !== 'synthetic') return { error: ['guarantee: this stage only accepts a synthetic guarantee; a host-verified level must be established by a later host test'] };
  if (guarantee.level === 'L2') return { error: ['guarantee: L2 cannot be claimed from a synthetic basis'] };
  return { level: guarantee.level, basis: guarantee.basis };
}

const PENDING_ACTIONS = Object.freeze({
  commit_unknown: 'Probe the frozen operation by operationId and payloadDigest; never resend under a new ID.',
  not_committed: 'Probe the original operation, then retry only after current authorization and basis checks.',
  stale: 'Recompute with the current basis and a higher freezeGeneration.',
  key_conflict: 'Inspect history; never rewrite the operation key automatically.',
  receipt_unpersisted: 'Stop automatic writes and preserve the original bytes for inspection.',
  authorization_denied: 'Do not broaden the grant automatically; a human decision is required.',
  policy_mismatch: 'Do not broaden the policy automatically; re-authorize after a compatibility review.',
  binding_rejected: 'Stop; the binding/project/checkout does not authorize this write.',
});

function pendingFor(code, detail, responsibility = 'agent', nextAction) {
  return {
    code,
    detail,
    responsibility,
    nextAction: nextAction ?? PENDING_ACTIONS[code] ?? 'Report the gap and keep the closeout pending.',
    dangerous: code === 'commit_unknown',
  };
}

function buildReceipt(kind, data, idFactory) {
  return {
    receiptId: idFactory('receipt'),
    kind,
    saved: [...(data.saved ?? [])],
    unsaved: [...(data.unsaved ?? [])],
    stateVersion: data.stateVersion ?? null,
    stateDigest: data.stateDigest ?? null,
    viewStatus: data.viewStatus ?? 'not_applicable',
  };
}

function validateWriter(writer) {
  if (writer === null || writer === undefined) return 'writer_unavailable';
  if (writer.kind !== FAKE_WRITER_KIND) return 'writer_not_supported';
  if (typeof writer.apply !== 'function') return 'writer_unavailable';
  return null;
}

function resultRecord(record, response) {
  return { ...response, phase: record.phase, record, pending: record.pending, receipt: record.receipt };
}

/**
 * @param {{
 *   binding: object,
 *   identity: object,
 *   observation: object,
 *   authorization: object,
 *   guarantee?: {level: string, basis: string}
 * }} input
 * @param {{
 *   journal: {read: Function, append: Function},
 *   analyze?: Function,
 *   writer?: {kind: string, apply: Function},
 *   verifyIdentity?: Function,
 *   now?: Function,
 *   idFactory?: Function
 * }} deps
 */
export async function coordinateCloseout(input, deps = {}) {
  const now = deps.now ?? (() => new Date());
  const at = (now() instanceof Date ? now() : new Date(now())).toISOString();
  const idFactory = deps.idFactory ?? ((prefix) => `${prefix}:${randomUUID()}`);

  let binding;
  try {
    binding = normalizeProjectBinding(input?.binding);
  } catch (error) {
    return failure('binding_invalid', [error.message]);
  }

  const identityErrors = validateHostIdentity(input?.identity);
  if (identityErrors.length) return failure('identity_untrusted', identityErrors);
  if (typeof deps.verifyIdentity !== 'function') {
    return failure('identity_untrusted', ['The coordinator requires an injected host identity verifier; an unverified identity is never trusted.']);
  }
  {
    let verified = false;
    try {
      verified = await deps.verifyIdentity(structuredClone(input.identity));
    } catch (error) {
      return failure('identity_untrusted', [`The injected host identity verifier failed: ${error?.message ?? 'unknown error'}`]);
    }
    if (verified !== true) return failure('identity_untrusted', ['The injected host identity verifier did not confirm the identity.']);
  }

  const observationErrors = validateObservation(input?.observation);
  if (observationErrors.length) return failure('invalid_observation', observationErrors);
  const authorizationErrors = validateAuthorizationRecord(input?.authorization);
  if (authorizationErrors.length) return failure('invalid_authorization', authorizationErrors);

  const guarantee = normalizeGuarantee(input?.guarantee);
  if (guarantee.error) return failure('guarantee_unverified', guarantee.error);

  if (typeof deps.journal?.read !== 'function' || typeof deps.journal?.append !== 'function') {
    return failure('journal_unavailable', ['The coordinator requires injected journal read/append callbacks.']);
  }

  let journal;
  try {
    journal = await deps.journal.read();
  } catch (error) {
    return failure('journal_unavailable', [`The journal could not be read: ${error.message}`]);
  }
  if (!isRecord(journal) || !Array.isArray(journal.entries)) {
    return failure('journal_unavailable', ['The journal reader returned an invalid projection.']);
  }
  if (journal.status === 'damaged' || journal.status === 'torn_tail') {
    return failure(journal.status === 'damaged' ? 'journal_damaged' : 'journal_torn_tail', [
      `The journal is ${journal.status} (${journal.reason ?? 'unknown reason'}); no write may proceed.`,
    ], { journal });
  }

  const journalAnalysis = analyzeJournalEntries(journal.entries, {
    context: { bindingId: binding.bindingId, projectId: binding.projectId, checkoutKey: binding.checkout.key },
  });
  if (!journalAnalysis.ok) {
    return failure('journal_record_invalid', journalAnalysis.errors, { journal });
  }

  const observationDigest = digestObservation(input.observation);
  const identity = structuredClone(input.identity);
  const resultItems = journalAnalysis.results;
  const results = resultItems.map((item) => item.record);
  const checkpoints = journalAnalysis.checkpoints.map((item) => item.record);
  const attempts = journalAnalysis.attempts;

  const sameCheckpoint = [...results, ...checkpoints].filter((record) => record.identity.checkpointKey === identity.checkpointKey);
  const sameGeneration = sameCheckpoint.filter((record) => record.identity.freezeGeneration === identity.freezeGeneration);
  const priorResultItems = resultItems.filter((item) =>
    item.record.identity.checkpointKey === identity.checkpointKey &&
    item.record.identity.freezeGeneration === identity.freezeGeneration);
  const priorResults = priorResultItems.map((item) => item.record);
  const maxGeneration = sameCheckpoint.reduce((max, record) => Math.max(max, record.identity.freezeGeneration), 0);

  const openAttempts = attempts.filter((attempt) =>
    attempt.record.identity.checkpointKey === identity.checkpointKey &&
    attempt.record.identity.freezeGeneration === identity.freezeGeneration);
  if (openAttempts.length > 0 && priorResults.length === 0) {
    const last = openAttempts.at(-1);
    const preparedAttempt = openAttempts.find((attempt) => attempt.record.phase === 'prepared');
    const applyingAttempt = openAttempts.find((attempt) => attempt.record.phase === 'applying');
    const operation = last.record.operation;
    const pending = pendingFor(
      'commit_unknown',
      `A ${last.record.phase} attempt for ${identity.checkpointKey} generation ${identity.freezeGeneration} was journaled with no result; a write may have landed. Probe operation ${operation?.operationId ?? 'unknown'} by operationId and payloadDigest; never resend under a new ID and never re-run the analyzer or writer here.`,
      'system',
    );
    return {
      ok: false,
      replayed: false,
      phase: 'commit_unknown',
      code: 'commit_unknown',
      record: last.record,
      pending,
      receipt: null,
      operation,
      probe: {
        checkpointKey: identity.checkpointKey,
        freezeGeneration: identity.freezeGeneration,
        operationId: operation?.operationId ?? null,
        payloadDigest: operation?.payloadDigest ?? null,
        planBytes: operation?.planBytes ?? null,
        plan: preparedAttempt?.plan ?? null,
        preparedSeq: preparedAttempt?.line.seq ?? null,
        applyingSeq: applyingAttempt?.line.seq ?? null,
        attemptSeq: last.line.seq,
      },
      journal: null,
      writerCalled: false,
      errors: [],
    };
  }

  const latestPriorItem = priorResultItems.at(-1) ?? null;
  if (latestPriorItem) {
    const latestPrior = latestPriorItem.record;
    if (latestPrior.phase === 'commit_unknown') {
      // An unresolved attempt may only be settled by an authoritative
      // status/readback result. This slice has neither, so it must probe and
      // must never re-run the analyzer or writer or mint a new operation ID.
      const last = openAttempts.at(-1) ?? null;
      const preparedAttempt = openAttempts.find((attempt) => attempt.record.phase === 'prepared') ?? null;
      const applyingAttempt = openAttempts.find((attempt) => attempt.record.phase === 'applying') ?? null;
      const operation = latestPrior.operation;
      const pending = pendingFor(
        'commit_unknown',
        `The latest result for ${identity.checkpointKey} generation ${identity.freezeGeneration} is commit_unknown and is not resolved; a write may have landed. Probe operation ${operation?.operationId ?? 'unknown'} by operationId and payloadDigest; never resend under a new ID and never re-run the analyzer or writer here. Only an authoritative status/readback may resolve it.`,
        'system',
      );
      return {
        ok: false,
        replayed: false,
        phase: 'commit_unknown',
        code: 'commit_unknown',
        record: latestPrior,
        pending,
        receipt: latestPrior.receipt,
        operation,
        probe: {
          checkpointKey: identity.checkpointKey,
          freezeGeneration: identity.freezeGeneration,
          operationId: operation?.operationId ?? null,
          payloadDigest: operation?.payloadDigest ?? null,
          planBytes: operation?.planBytes ?? null,
          plan: preparedAttempt?.plan ?? null,
          preparedSeq: preparedAttempt?.line.seq ?? null,
          applyingSeq: applyingAttempt?.line.seq ?? null,
          attemptSeq: last?.line.seq ?? null,
          resultSeq: latestPriorItem.line.seq,
        },
        journal: null,
        writerCalled: false,
        errors: [],
      };
    }
    if (latestPrior.freeze?.observationDigest !== observationDigest) {
      return failure('freeze_conflict', [
        'The same checkpoint and freezeGeneration were already recorded with a different observation digest; use a higher freezeGeneration.',
      ]);
    }
    // The latest result is resolving (verified, pending or no_update). Replay it
    // even when an earlier result for this key was commit_unknown.
    return {
      ok: latestPrior.phase === 'verified' || latestPrior.phase === 'no_update',
      replayed: true,
      phase: latestPrior.phase,
      code: latestPrior.pending?.code ?? null,
      record: latestPrior,
      pending: latestPrior.pending,
      receipt: latestPrior.receipt,
      journal: null,
      writerCalled: false,
      errors: [],
    };
  }
  if (maxGeneration > identity.freezeGeneration) {
    return failure('stale_generation', ['A newer freezeGeneration already exists for this checkpoint.']);
  }
  const priorCheckpoint = sameGeneration.find((record) => record.phase === 'inspecting' || record.phase === 'closing' || record.phase === 'active');
  if (priorCheckpoint) {
    if (priorCheckpoint.freeze && priorCheckpoint.freeze.observationDigest !== observationDigest) {
      return failure('freeze_conflict', ['A checkpoint for this generation was frozen with different inputs; use a higher freezeGeneration.']);
    }
    return failure('incomplete_checkpoint', [
      'A previous checkpoint has no durable result. Probe the recorded operation before retrying; this slice does not auto-repair.',
    ]);
  }

  const base = createCloseoutRecord({
    bindingId: binding.bindingId,
    projectId: binding.projectId,
    checkoutKey: binding.checkout.key,
    identity,
    guarantee,
    authorization: {
      mode: input.authorization.mode,
      grantRef: input.authorization.grantRef,
      grantGeneration: input.authorization.grantGeneration,
    },
    now: at,
    idFactory,
  });
  const freeze = {
    observationDigest,
    stateVersion: input.observation.stateVersion,
    stateDigest: input.observation.stateDigest,
    scopeDigest: input.observation.scope.filesDigest,
    fileCount: input.observation.scope.fileCount,
    sourceBytes: input.observation.scope.sourceBytes,
  };
  let record = transitionRecord(base, 'closing', { at, reason: 'host closeout boundary reached' });
  record = transitionRecord(record, 'inspecting', { at, patch: { freeze }, reason: 'observation frozen' });

  try {
    await deps.journal.append({ kind: 'checkpoint', record }, {
      uniqueCheckpoint: {
        bindingId: binding.bindingId,
        checkoutKey: binding.checkout.key,
        checkpointKey: identity.checkpointKey,
        freezeGeneration: identity.freezeGeneration,
      },
    });
  } catch (error) {
    if (error?.code === 'checkpoint_conflict') {
      const pending = pendingFor('checkpoint_conflict', 'Another coordinator already recorded this checkpoint and freezeGeneration; this call ran no analyzer or writer and must not overwrite the existing checkpoint.', 'agent');
      return { ...failure('checkpoint_conflict', [error.message], { journal }), phase: 'pending', pending };
    }
    return failure('journal_unavailable', [`The checkpoint could not be persisted: ${error.message}`]);
  }

  const persist = async (finalRecord) => {
    try {
      const appended = await deps.journal.append({ kind: 'result', record: finalRecord });
      return { appended };
    } catch (error) {
      return { error };
    }
  };

  const finishPending = async (pending) => {
    const pendingRecord = recordPending(record, pending, {
      at,
      patch: {
        receipt: buildReceipt('pending', { unsaved: [pending.code], viewStatus: 'unknown' }, idFactory),
      },
    });
    const persisted = await persist(pendingRecord);
    if (persisted.error) {
      return {
        ...failure('receipt_unpersisted', [
          `The pending result could not be persisted: ${persisted.error.message}`,
        ], { record: pendingRecord, code: pending.code }),
        phase: pendingRecord.phase,
      };
    }
    return { ok: false, replayed: false, phase: pendingRecord.phase, code: pending.code, record: pendingRecord, pending: pendingRecord.pending, receipt: pendingRecord.receipt, journal: { resultSeq: persisted.appended.seq }, writerCalled: false, errors: [] };
  };

  const bindingErrors = validateBindingMatch(binding, input.observation);
  if (bindingErrors.length) return finishPending(pendingFor('binding_mismatch', bindingErrors.join('; '), 'agent'));

  const budgetErrors = checkBudget({
    fileCount: input.observation.scope.fileCount,
    sourceBytes: input.observation.scope.sourceBytes,
    truncated: input.observation.scope.truncated,
  });
  if (budgetErrors.length) return finishPending(pendingFor('scope_overflow', budgetErrors.join('; '), 'agent'));

  if (input.observation.gaps.length > 0) {
    const detail = input.observation.gaps.map((gap) => `${gap.code}: ${gap.detail}`).join('; ');
    return finishPending(pendingFor('source_gap', detail, 'system'));
  }

  const attributionGaps = validateScopeAttribution(binding, input.observation);
  if (attributionGaps.length > 0) {
    return finishPending(pendingFor(
      attributionGaps[0].code,
      attributionGaps.map((gap) => gap.detail).join('; '),
      'agent',
      'Restore the observation from the registered binding scope; never attribute or analyze an out-of-scope path.',
    ));
  }

  if (input.authorization.mode === 'disabled') {
    return finishPending(pendingFor('automation_disabled', 'Closeout automation is disabled for this project.', 'user', 'Enable a mode explicitly if you want closeout checks.'));
  }
  if (typeof deps.analyze !== 'function') {
    return finishPending(pendingFor('analyzer_unavailable', 'No analyzer was injected; relevance is unknown.', 'system'));
  }

  const frozen = Object.freeze(structuredClone(input.observation));
  let analysis;
  try {
    analysis = await deps.analyze(frozen, Object.freeze({ binding, identity: structuredClone(identity) }));
  } catch (error) {
    return finishPending(pendingFor('analysis_failed', `The analyzer failed: ${error.message}`, 'agent'));
  }
  if (!isRecord(analysis) || !['none', 'relevant', 'uncertain'].includes(analysis.relevance)) {
    return finishPending(pendingFor('analysis_invalid', 'The analyzer returned an unsupported result.', 'agent'));
  }

  if (analysis.relevance === 'none') {
    const noUpdate = transitionRecord(record, 'no_update', {
      at,
      reason: isText(analysis.reason, 500) ? analysis.reason : 'no relevant change',
      patch: { receipt: buildReceipt('no_update', { viewStatus: 'not_applicable' }, idFactory) },
    });
    const persisted = await persist(noUpdate);
    if (persisted.error) {
      return { ...failure('receipt_unpersisted', [`The no_update result could not be persisted: ${persisted.error.message}`], { record: noUpdate }), phase: 'no_update' };
    }
    return { ok: true, replayed: false, phase: 'no_update', code: null, record: noUpdate, pending: null, receipt: noUpdate.receipt, journal: { resultSeq: persisted.appended.seq }, writerCalled: false, errors: [] };
  }

  if (analysis.relevance === 'uncertain') {
    const descriptor = analysis.pending;
    if (!isRecord(descriptor) || !isText(descriptor.code, 60) || !isText(descriptor.detail, 4000) || !['agent', 'system', 'user'].includes(descriptor.responsibility) || !isText(descriptor.nextAction, 1000)) {
      return finishPending(pendingFor('analysis_invalid', 'The analyzer returned an invalid pending descriptor.', 'agent'));
    }
    return finishPending(pendingFor(descriptor.code, descriptor.detail, descriptor.responsibility, descriptor.nextAction));
  }

  if (!isRecord(analysis.plan)) {
    return finishPending(pendingFor('analysis_invalid', 'A relevant result requires a frozen plan object.', 'agent'));
  }
  const planByteCount = measurePlan(analysis.plan);
  if (planByteCount > CLOSEOUT_BUDGET.maxPlanBytes) {
    return finishPending(pendingFor('plan_overflow', `The plan is ${planByteCount} bytes; the limit is ${CLOSEOUT_BUDGET.maxPlanBytes}.`, 'agent'));
  }
  if (input.authorization.mode !== 'evidence_auto') {
    return finishPending(pendingFor('write_not_authorized', 'A relevant change exists, but this mode has no maintenance write permission.', 'user', 'Review manually or explicitly enable evidence_auto.'));
  }
  const writerProblem = validateWriter(deps.writer);
  if (writerProblem) {
    return finishPending(pendingFor(writerProblem, 'This stage accepts only an injected fake writer; no real service branch exists.', 'system'));
  }

  const frozenPlan = structuredClone(analysis.plan);
  const payloadDigest = digestPlan(frozenPlan);
  // The operation ID is a global idempotency key: it must distinguish the same
  // plan generated under different bindings, checkouts, checkpoints or
  // generations, while staying stable for a retry of the exact same freeze.
  const operationId = `operation:${digestValue({
    purpose: 'closeout-operation/1',
    bindingId: binding.bindingId,
    checkoutKey: binding.checkout.key,
    checkpointKey: identity.checkpointKey,
    freezeGeneration: identity.freezeGeneration,
    payloadDigest,
  }).slice(7, 47)}`;
  const operation = { operationId, payloadDigest, planBytes: planByteCount };
  if (digestPlan(frozenPlan) !== operation.payloadDigest || measurePlan(frozenPlan) !== operation.planBytes || operation.planBytes > CLOSEOUT_BUDGET.maxPlanBytes) {
    return finishPending(pendingFor('plan_invalid', 'The frozen plan digest or byte size does not match the operation.', 'agent'));
  }

  const prepared = transitionRecord(record, 'prepared', { at, patch: { operation }, reason: 'plan frozen' });
  const applying = transitionRecord(prepared, 'applying', { at, reason: 'attempt persisted before the injected fake writer' });

  const appendAttempt = async (phase, attemptRecord, plan) => {
    try {
      const appended = await deps.journal.append({ kind: 'attempt', phase, record: attemptRecord, ...(plan === undefined ? {} : { plan }) });
      return { appended };
    } catch (error) {
      return { error };
    }
  };

  const preparedAttempt = await appendAttempt('prepared', prepared, frozenPlan);
  if (preparedAttempt.error) {
    return {
      ...failure('receipt_unpersisted', [`The frozen operation could not be journaled, so no writer was called: ${preparedAttempt.error.message}`], { record: prepared }),
      phase: 'prepared',
    };
  }
  const applyingAttempt = await appendAttempt('applying', applying);
  if (applyingAttempt.error) {
    return {
      ...failure('receipt_unpersisted', [`The applying attempt could not be journaled, so no writer was called: ${applyingAttempt.error.message}`], { record: applying }),
      phase: 'applying',
    };
  }
  const attemptSeqs = { preparedSeq: preparedAttempt.appended.seq, applyingSeq: applyingAttempt.appended.seq };
  const attemptJournal = (resultSeq) => ({ resultSeq, ...attemptSeqs });

  let applied;
  try {
    applied = await deps.writer.apply({
      plan: structuredClone(frozenPlan),
      payloadDigest,
      operationId,
      observation: frozen,
      binding,
      checkpoint: { checkpointKey: identity.checkpointKey, freezeGeneration: identity.freezeGeneration },
    });
  } catch (error) {
    const unknown = pendingFor('commit_unknown', `The fake writer threw after being invoked; commit state is unknown: ${error.message}`, 'system');
    const unknownRecord = transitionRecord(applying, 'commit_unknown', { at, patch: { pending: unknown } });
    const persisted = await persist(unknownRecord);
    if (persisted.error) return { ...failure('receipt_unpersisted', [persisted.error.message], { record: unknownRecord }), phase: 'commit_unknown' };
    return { ok: false, replayed: false, phase: 'commit_unknown', code: 'commit_unknown', record: unknownRecord, pending: unknown, receipt: null, journal: attemptJournal(persisted.appended.seq), writerCalled: true, errors: [] };
  }
  if (!isRecord(applied) || typeof applied.status !== 'string') {
    const unknown = pendingFor('commit_unknown', 'The fake writer returned no recognized status; a write may have landed.', 'system');
    const unknownRecord = transitionRecord(applying, 'commit_unknown', { at, patch: { pending: unknown } });
    const persisted = await persist(unknownRecord);
    if (persisted.error) return { ...failure('receipt_unpersisted', [persisted.error.message], { record: unknownRecord }), phase: 'commit_unknown' };
    return { ok: false, replayed: false, phase: 'commit_unknown', code: 'commit_unknown', record: unknownRecord, pending: unknown, receipt: null, journal: attemptJournal(persisted.appended.seq), writerCalled: true, errors: [] };
  }

  const mapped = classifyStoreResult(applied.status);
  let verifying = transitionRecord(applying, 'verifying', { at, reason: 'writer returned a status' });

  if (mapped.phase === 'verified') {
    const readback = applied.readback;
    const expectedVersion = input.observation.stateVersion + 1;
    const readbackOk = isRecord(readback) &&
      readback.matches === true &&
      readback.stateVersion === expectedVersion &&
      typeof readback.stateDigest === 'string' && /^sha256:[0-9a-f]{64}$/.test(readback.stateDigest);
    const saved = applied.receipt?.saved;
    const savedOk = Array.isArray(saved) && saved.length > 0 && saved.length <= 100 && new Set(saved).size === saved.length && saved.every((item) => isText(item, 200));
    if (!readbackOk || !savedOk) {
      const unknown = pendingFor('commit_unknown', 'The writer reported verified without a matching readback and saved items; the commit state cannot be confirmed.', 'system');
      const unknownRecord = transitionRecord(verifying, 'commit_unknown', { at, patch: { pending: unknown } });
      const persisted = await persist(unknownRecord);
      if (persisted.error) return { ...failure('receipt_unpersisted', [persisted.error.message], { record: unknownRecord }), phase: 'commit_unknown' };
      return { ok: false, replayed: false, phase: 'commit_unknown', code: 'commit_unknown', record: unknownRecord, pending: unknown, receipt: null, journal: attemptJournal(persisted.appended.seq), writerCalled: true, errors: [] };
    }
    const receipt = buildReceipt('saved_verified', {
      saved,
      unsaved: Array.isArray(applied.receipt?.unsaved) ? applied.receipt.unsaved : [],
      stateVersion: readback.stateVersion,
      stateDigest: readback.stateDigest,
      viewStatus: ['updated', 'pending', 'not_applicable', 'unknown'].includes(applied.viewStatus) ? applied.viewStatus : (applied.status === 'view_pending' ? 'pending' : 'unknown'),
    }, idFactory);
    if (Buffer.byteLength(JSON.stringify(receipt), 'utf8') > CLOSEOUT_BUDGET.maxReceiptBytes) {
      const overflow = pendingFor('receipt_overflow', 'The receipt exceeds the receipt budget.', 'agent');
      const overflowRecord = transitionRecord(verifying, 'pending', { at, patch: { pending: overflow } });
      const overflowPersisted = await persist(overflowRecord);
      if (overflowPersisted.error) {
        return { ...failure('receipt_unpersisted', [overflowPersisted.error.message], { record: overflowRecord }), phase: 'pending' };
      }
      return { ok: false, replayed: false, phase: 'pending', code: 'receipt_overflow', record: overflowRecord, pending: overflowRecord.pending, receipt: null, journal: attemptJournal(overflowPersisted.appended.seq), writerCalled: true, errors: [] };
    }
    const verified = transitionRecord(verifying, 'verified', { at, patch: { receipt }, reason: 'readback matched' });
    const persisted = await persist(verified);
    if (persisted.error) {
      return { ...failure('receipt_unpersisted', [`The verified result could not be persisted: ${persisted.error.message}`], { record: verified }), phase: 'verified' };
    }
    return { ok: true, replayed: false, phase: 'verified', code: null, record: verified, pending: null, receipt: verified.receipt, journal: attemptJournal(persisted.appended.seq), writerCalled: true, errors: [] };
  }

  const detail = isText(applied.message, 2000) ? applied.message : `The writer reported ${applied.status}.`;
  const pending = pendingFor(mapped.code, detail, mapped.code === 'commit_unknown' ? 'system' : 'agent');
  const partial = {
    saved: Array.isArray(applied.receipt?.saved) ? applied.receipt.saved : [],
    unsaved: Array.isArray(applied.receipt?.unsaved) ? applied.receipt.unsaved : [mapped.code],
  };
  const pendingRecord = transitionRecord(verifying, mapped.phase, {
    at,
    patch: { pending, receipt: buildReceipt('pending', { ...partial, viewStatus: ['updated', 'pending', 'not_applicable', 'unknown'].includes(applied.viewStatus) ? applied.viewStatus : 'unknown' }, idFactory) },
    reason: `store result: ${applied.status}`,
  });
  const persisted = await persist(pendingRecord);
  if (persisted.error) {
    return { ...failure('receipt_unpersisted', [persisted.error.message], { record: pendingRecord }), phase: pendingRecord.phase };
  }
  return { ok: false, replayed: false, phase: pendingRecord.phase, code: mapped.code, record: pendingRecord, pending: pendingRecord.pending, receipt: pendingRecord.receipt, journal: attemptJournal(persisted.appended.seq), writerCalled: true, errors: [] };
}

export { CloseoutError };