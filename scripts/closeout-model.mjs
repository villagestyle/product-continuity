/**
 * Pure closeout record and state model (CloseoutRecord/1).
 *
 * No I/O, no graph access, no writer and no host call. This module only freezes
 * shapes, transitions and budgets. A record never implies that a task, work
 * item, Feature, roadmap item or delivery is complete.
 */

import { randomUUID } from 'node:crypto';
import { canonicalStringify, digestValue } from './intent-model.mjs';
import {
  BINDING_ID_PATTERN,
  CHECKOUT_KEY_PATTERN,
  PROJECT_ID_PATTERN,
  isSafeRelativePath,
} from './project-binding.mjs';

export const CLOSEOUT_FORMAT = 'CloseoutRecord/1';
export const OBSERVATION_FORMAT = 'CloseoutObservation/1';
export const AUTHORIZATION_FORMAT = 'CloseoutAuthorization/1';

export const CLOSEOUT_BUDGET = Object.freeze({
  maxFiles: 200,
  maxSourceBytes: 10 * 1024 * 1024,
  maxPlanBytes: 48 * 1024,
  maxReceiptBytes: 512 * 1024,
  maxJournalEntryBytes: 64 * 1024,
  maxChangeRecords: Object.freeze({ nodes: 50, edges: 100, evidence: 100, checks: 50 }),
});

export const CLOSEOUT_PHASES = Object.freeze([
  'active', 'closing', 'inspecting', 'no_update', 'prepared',
  'applying', 'verifying', 'verified', 'pending', 'commit_unknown',
]);

export const TERMINAL_PHASES = Object.freeze(['no_update', 'verified']);

export const GUARANTEE_LEVELS = Object.freeze(['L0', 'L1', 'L2']);
export const GUARANTEE_BASES = Object.freeze(['synthetic', 'host_verified']);
export const AUTHORIZATION_MODES = Object.freeze(['disabled', 'check_only', 'evidence_auto']);
export const RESPONSIBILITIES = Object.freeze(['agent', 'system', 'user']);
export const RECEIPT_KINDS = Object.freeze(['saved_verified', 'no_update', 'pending']);
export const VIEW_STATUSES = Object.freeze(['updated', 'pending', 'not_applicable', 'unknown']);

const TRANSITIONS = Object.freeze({
  active: Object.freeze(['closing', 'pending']),
  closing: Object.freeze(['inspecting', 'pending']),
  inspecting: Object.freeze(['no_update', 'prepared', 'pending']),
  no_update: Object.freeze([]),
  prepared: Object.freeze(['applying', 'pending']),
  applying: Object.freeze(['verifying', 'pending', 'commit_unknown']),
  verifying: Object.freeze(['verified', 'pending', 'commit_unknown']),
  verified: Object.freeze([]),
  pending: Object.freeze(['inspecting', 'pending']),
  commit_unknown: Object.freeze(['verified', 'pending']),
});

const PHASE_ALIASES = Object.freeze({
  'no-update': 'no_update',
  'commit-unknown': 'commit_unknown',
  'checking': 'inspecting',
});

const ID_PATTERNS = Object.freeze({
  closeout: /^closeout:[A-Za-z0-9][A-Za-z0-9._-]{0,140}$/,
  operation: /^operation:[A-Za-z0-9][A-Za-z0-9._-]{0,140}$/,
  receipt: /^receipt:[A-Za-z0-9][A-Za-z0-9._-]{0,140}$/,
  checkpoint: /^checkpoint:[A-Za-z0-9][A-Za-z0-9._-]{0,140}$/,
  run: /^run:[A-Za-z0-9][A-Za-z0-9._-]{0,140}$/,
  task: /^task:[A-Za-z0-9][A-Za-z0-9._-]{0,140}$/,
});
const PENDING_CODE_PATTERN = /^[a-z][a-z0-9_]{1,60}$/;
const SHA256_PATTERN = /^sha256:[0-9a-f]{64}$/;
// Structural sanity caps only. Budget enforcement for a claimed coverage lives
// in checkBudget and in the phase rules below, so a scope_overflow pending can
// still record what it actually observed without claiming full coverage.
const STRUCTURAL_MAX_FILES = 10_000;
const STRUCTURAL_MAX_SOURCE_BYTES = 1024 * 1024 * 1024;

export class CloseoutError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'CloseoutError';
    this.code = code;
  }
}

const fail = (code, message) => { throw new CloseoutError(code, message); };
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value, max = 200) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const isSha256 = (value) => typeof value === 'string' && SHA256_PATTERN.test(value);
const isSafeInt = (value, min = 0) => Number.isSafeInteger(value) && value >= min;
const exact = (value, required, optional = []) => isRecord(value) &&
  required.every((key) => Object.hasOwn(value, key)) &&
  Object.keys(value).every((key) => required.includes(key) || optional.includes(key));

function isIsoTimestamp(value) {
  if (typeof value !== 'string' || value.length > 40) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value;
}

export function normalizePhase(value) {
  if (typeof value !== 'string') return null;
  const raw = value.trim().toLowerCase().replace(/[\s-]+/g, '_');
  const phase = PHASE_ALIASES[raw] ?? raw;
  return CLOSEOUT_PHASES.includes(phase) ? phase : null;
}

export function allowedTransitions(phase) {
  return [...(TRANSITIONS[normalizePhase(phase)] ?? [])];
}

/**
 * @param {string} from
 * @param {string} to
 * @param {{freezeGenerationBefore?: number, freezeGenerationAfter?: number}} [context]
 */
export function assertTransition(from, to, context = {}) {
  const source = normalizePhase(from);
  const target = normalizePhase(to);
  if (!source || !target) fail('invalid_phase', `Unknown closeout phase: ${from} -> ${to}`);
  if (!TRANSITIONS[source].includes(target)) fail('invalid_transition', `Closeout cannot move from ${source} to ${target}.`);
  if (context.freezeGenerationBefore !== undefined) {
    const before = context.freezeGenerationBefore;
    const after = context.freezeGenerationAfter;
    if (!isSafeInt(after, 1) || !isSafeInt(before, 1) || after < before) {
      fail('invalid_generation', 'freezeGeneration must not decrease.');
    }
    if (source === 'pending' && target === 'inspecting' && after <= before) {
      fail('stale_generation', 'Re-inspecting a pending checkpoint requires a higher freezeGeneration.');
    }
  }
}

export function receiptBytes(receipt) {
  return Buffer.byteLength(canonicalStringify(receipt), 'utf8');
}

/**
 * @param {{fileCount?: number, sourceBytes?: number, planBytes?: number, receiptBytes?: number, truncated?: boolean}} usage
 * @returns {string[]}
 */
export function checkBudget(usage = {}) {
  const errors = [];
  if (usage.fileCount !== undefined && (!isSafeInt(usage.fileCount) || usage.fileCount > CLOSEOUT_BUDGET.maxFiles)) errors.push(`fileCount exceeds ${CLOSEOUT_BUDGET.maxFiles}`);
  if (usage.sourceBytes !== undefined && (!isSafeInt(usage.sourceBytes) || usage.sourceBytes > CLOSEOUT_BUDGET.maxSourceBytes)) errors.push(`sourceBytes exceeds ${CLOSEOUT_BUDGET.maxSourceBytes}`);
  if (usage.planBytes !== undefined && (!isSafeInt(usage.planBytes) || usage.planBytes > CLOSEOUT_BUDGET.maxPlanBytes)) errors.push(`planBytes exceeds ${CLOSEOUT_BUDGET.maxPlanBytes}`);
  if (usage.receiptBytes !== undefined && (!isSafeInt(usage.receiptBytes) || usage.receiptBytes > CLOSEOUT_BUDGET.maxReceiptBytes)) errors.push(`receiptBytes exceeds ${CLOSEOUT_BUDGET.maxReceiptBytes}`);
  if (usage.truncated === true) errors.push('scope is truncated; full coverage cannot be claimed');
  return errors;
}

function validateGuarantee(guarantee, errors) {
  if (!exact(guarantee, ['level', 'basis'])) { errors.push('guarantee: expected level and basis'); return; }
  if (!GUARANTEE_LEVELS.includes(guarantee.level)) errors.push('guarantee.level: invalid level');
  if (!GUARANTEE_BASES.includes(guarantee.basis)) errors.push('guarantee.basis: invalid basis');
  if (guarantee.level === 'L2' && guarantee.basis !== 'host_verified') errors.push('guarantee: L2 requires a host-verified basis');
  if (guarantee.basis === 'host_verified' && guarantee.level === 'L0') errors.push('guarantee: L0 cannot be host-verified');
}

function validateAuthorization(authorization, errors) {
  if (!exact(authorization, ['mode', 'grantRef', 'grantGeneration'])) {
    errors.push('authorization: expected mode, grantRef and grantGeneration');
    return;
  }
  if (!AUTHORIZATION_MODES.includes(authorization.mode)) errors.push('authorization.mode: invalid mode');
  const grantRefOk = authorization.grantRef === null || (typeof authorization.grantRef === 'string' && authorization.grantRef.length > 0 && authorization.grantRef.length <= 200);
  if (!grantRefOk) errors.push('authorization.grantRef: expected null or a bounded reference');
  const generationOk = authorization.grantGeneration === null || isSafeInt(authorization.grantGeneration, 1);
  if (!generationOk) errors.push('authorization.grantGeneration: expected null or a positive integer');
  if (authorization.mode === 'evidence_auto') {
    if (authorization.grantRef === null || authorization.grantGeneration === null) errors.push('authorization: evidence_auto requires an asserted grant reference and generation');
  } else if (authorization.grantRef !== null || authorization.grantGeneration !== null) {
    errors.push('authorization: non-writable modes must not carry a grant');
  }
}

function validateFreeze(freeze, errors) {
  if (!exact(freeze, ['observationDigest', 'stateVersion', 'stateDigest', 'scopeDigest', 'fileCount', 'sourceBytes'])) {
    errors.push('freeze: unexpected or missing fields');
    return;
  }
  if (!isSha256(freeze.observationDigest)) errors.push('freeze.observationDigest: expected sha256');
  if (!isSafeInt(freeze.stateVersion, 1)) errors.push('freeze.stateVersion: expected a positive integer');
  if (!isSha256(freeze.stateDigest)) errors.push('freeze.stateDigest: expected sha256');
  if (!isSha256(freeze.scopeDigest)) errors.push('freeze.scopeDigest: expected sha256');
  if (!isSafeInt(freeze.fileCount) || freeze.fileCount > STRUCTURAL_MAX_FILES) errors.push(`freeze.fileCount: expected 0..${STRUCTURAL_MAX_FILES}`);
  if (!isSafeInt(freeze.sourceBytes) || freeze.sourceBytes > STRUCTURAL_MAX_SOURCE_BYTES) errors.push(`freeze.sourceBytes: expected 0..${STRUCTURAL_MAX_SOURCE_BYTES}`);
}

function validateOperation(operation, errors) {
  if (!exact(operation, ['operationId', 'payloadDigest', 'planBytes'])) {
    errors.push('operation: unexpected or missing fields');
    return;
  }
  if (!ID_PATTERNS.operation.test(operation.operationId ?? '')) errors.push('operation.operationId: invalid identifier');
  if (!isSha256(operation.payloadDigest)) errors.push('operation.payloadDigest: expected sha256');
  if (!isSafeInt(operation.planBytes, 1) || operation.planBytes > CLOSEOUT_BUDGET.maxPlanBytes) errors.push(`operation.planBytes: expected 1..${CLOSEOUT_BUDGET.maxPlanBytes}`);
}

function validatePending(pending, errors) {
  if (!exact(pending, ['code', 'detail', 'responsibility', 'nextAction', 'dangerous'])) {
    errors.push('pending: unexpected or missing fields');
    return;
  }
  if (!PENDING_CODE_PATTERN.test(pending.code ?? '')) errors.push('pending.code: invalid code');
  if (!isText(pending.detail, 4000)) errors.push('pending.detail: expected 1..4000 characters');
  if (!RESPONSIBILITIES.includes(pending.responsibility)) errors.push('pending.responsibility: invalid responsibility');
  if (!isText(pending.nextAction, 1000)) errors.push('pending.nextAction: expected 1..1000 characters');
  if (typeof pending.dangerous !== 'boolean') errors.push('pending.dangerous: expected boolean');
  if ((pending.code === 'commit_unknown') !== (pending.dangerous === true)) errors.push('pending: only commit_unknown is a dangerous pending subclass');
}

function validateReceipt(receipt, errors) {
  if (!exact(receipt, ['receiptId', 'kind', 'saved', 'unsaved', 'stateVersion', 'stateDigest', 'viewStatus'])) {
    errors.push('receipt: unexpected or missing fields');
    return;
  }
  if (!ID_PATTERNS.receipt.test(receipt.receiptId ?? '')) errors.push('receipt.receiptId: invalid identifier');
  if (!RECEIPT_KINDS.includes(receipt.kind)) errors.push('receipt.kind: invalid kind');
  for (const field of ['saved', 'unsaved']) {
    const value = receipt[field];
    if (!Array.isArray(value) || value.length > 100 || new Set(value).size !== value.length || !value.every((item) => isText(item, 200))) {
      errors.push(`receipt.${field}: expected at most 100 unique bounded IDs`);
    }
  }
  if (receipt.stateVersion !== null && !isSafeInt(receipt.stateVersion, 1)) errors.push('receipt.stateVersion: expected null or a positive integer');
  if (receipt.stateDigest !== null && !isSha256(receipt.stateDigest)) errors.push('receipt.stateDigest: expected null or sha256');
  if (!VIEW_STATUSES.includes(receipt.viewStatus)) errors.push('receipt.viewStatus: invalid view status');
  try {
    if (receiptBytes(receipt) > CLOSEOUT_BUDGET.maxReceiptBytes) errors.push(`receipt: exceeds ${CLOSEOUT_BUDGET.maxReceiptBytes} bytes`);
  } catch {
    errors.push('receipt: is not JSON-serializable');
  }
}

function validateIdentity(identity, errors) {
  if (!exact(identity, ['source', 'sessionId', 'runKey', 'taskKey', 'checkpointKey', 'freezeGeneration'], ['hostVersion'])) {
    errors.push('identity: unexpected or missing fields');
    return;
  }
  if (identity.source !== 'host') errors.push('identity.source: only a host identity is accepted');
  if (!isText(identity.sessionId, 200)) errors.push('identity.sessionId: invalid session ID');
  if (!ID_PATTERNS.run.test(identity.runKey ?? '')) errors.push('identity.runKey: invalid run key');
  if (identity.taskKey !== null && !ID_PATTERNS.task.test(identity.taskKey ?? '')) errors.push('identity.taskKey: invalid task key');
  if (!ID_PATTERNS.checkpoint.test(identity.checkpointKey ?? '')) errors.push('identity.checkpointKey: invalid checkpoint key');
  if (!isSafeInt(identity.freezeGeneration, 1)) errors.push('identity.freezeGeneration: expected a positive integer');
  if (identity.hostVersion !== undefined && !isText(identity.hostVersion, 200)) errors.push('identity.hostVersion: invalid host version');
}

export function validateHostIdentity(identity) {
  const errors = [];
  validateIdentity(identity, errors);
  return errors;
}

function validateHistory(history, phase, errors) {
  if (!Array.isArray(history) || history.length < 1 || history.length > 64) {
    errors.push('history: expected 1..64 transition records');
    return;
  }
  let previous = null;
  for (const [index, event] of history.entries()) {
    if (!exact(event, ['at', 'from', 'to', 'reason'])) { errors.push(`history[${index}]: unexpected or missing fields`); continue; }
    if (!isIsoTimestamp(event.at)) errors.push(`history[${index}].at: invalid timestamp`);
    if (!isText(event.reason, 500)) errors.push(`history[${index}].reason: expected a short reason`);
    if (index === 0) {
      if (event.from !== null || event.to !== 'active') errors.push('history[0]: must start at active');
    } else {
      if (event.from !== previous) errors.push(`history[${index}]: from does not continue the chain`);
      try { assertTransition(event.from, event.to); } catch (error) { errors.push(`history[${index}]: ${error.message}`); }
    }
    previous = event.to;
  }
  if (previous !== phase) errors.push('history: last transition does not match phase');
}

/**
 * @param {unknown} record
 * @returns {string[]} errors (empty when valid)
 */
export function validateCloseoutRecord(record) {
  const errors = [];
  if (!exact(record, ['formatVersion', 'closeoutId', 'bindingId', 'projectId', 'checkoutKey', 'identity', 'guarantee', 'authorization', 'phase', 'createdAt', 'updatedAt', 'freeze', 'operation', 'receipt', 'pending', 'history'])) {
    return ['record: unexpected or missing fields'];
  }
  if (record.formatVersion !== CLOSEOUT_FORMAT) errors.push(`formatVersion: expected ${CLOSEOUT_FORMAT}`);
  if (!ID_PATTERNS.closeout.test(record.closeoutId ?? '')) errors.push('closeoutId: invalid identifier');
  if (!BINDING_ID_PATTERN.test(record.bindingId ?? '')) errors.push('bindingId: invalid identifier');
  if (!PROJECT_ID_PATTERN.test(record.projectId ?? '')) errors.push('projectId: invalid identifier');
  if (!CHECKOUT_KEY_PATTERN.test(record.checkoutKey ?? '')) errors.push('checkoutKey: invalid token');
  validateIdentity(record.identity, errors);
  validateGuarantee(record.guarantee, errors);
  validateAuthorization(record.authorization, errors);
  const phase = normalizePhase(record.phase);
  if (!phase) errors.push('phase: invalid phase');
  if (!isIsoTimestamp(record.createdAt)) errors.push('createdAt: invalid timestamp');
  if (!isIsoTimestamp(record.updatedAt)) errors.push('updatedAt: invalid timestamp');
  if (isIsoTimestamp(record.createdAt) && isIsoTimestamp(record.updatedAt) && Date.parse(record.updatedAt) < Date.parse(record.createdAt)) errors.push('updatedAt: precedes createdAt');
  if (record.freeze !== null) validateFreeze(record.freeze, errors);
  if (record.operation !== null) validateOperation(record.operation, errors);
  if (record.pending !== null) validatePending(record.pending, errors);
  if (record.receipt !== null) validateReceipt(record.receipt, errors);
  validateHistory(record.history, phase, errors);
  if (errors.length) return errors;

  const writable = ['prepared', 'applying', 'verifying', 'verified', 'commit_unknown'].includes(phase);
  if (writable && record.authorization.mode !== 'evidence_auto') errors.push('phase: this phase requires evidence_auto');
  if (['inspecting', 'no_update', 'prepared', 'applying', 'verifying', 'verified', 'commit_unknown'].includes(phase) && record.freeze === null) errors.push('freeze: required for this phase');
  if (['no_update', 'prepared', 'applying', 'verifying', 'verified'].includes(phase) && record.freeze !== null) {
    errors.push(...checkBudget({ fileCount: record.freeze.fileCount, sourceBytes: record.freeze.sourceBytes }).map((error) => `freeze: ${error}`));
  }
  if (['prepared', 'applying', 'verifying', 'verified', 'commit_unknown'].includes(phase) && record.operation === null) errors.push('operation: required for this phase');
  if (phase === 'no_update') {
    if (record.operation !== null) errors.push('no_update: must not carry an operation');
    if (record.pending !== null) errors.push('no_update: must not carry a pending');
    if (record.receipt?.kind !== 'no_update') errors.push('no_update: receipt kind must be no_update');
  }
  if (phase === 'verified') {
    if (record.pending !== null) errors.push('verified: must not carry a pending');
    if (record.receipt?.kind !== 'saved_verified') errors.push('verified: receipt kind must be saved_verified');
    if (record.receipt.saved.length === 0) errors.push('verified: receipt must list saved items');
  }
  if (phase === 'pending') {
    if (record.pending === null) errors.push('pending: pending detail is required');
    if (record.receipt !== null && record.receipt.kind !== 'pending') errors.push('pending: receipt kind must be pending');
  }
  if (phase === 'commit_unknown') {
    if (record.pending?.code !== 'commit_unknown' || record.pending?.dangerous !== true) errors.push('commit_unknown: dangerous pending detail is required');
    if (record.operation === null) errors.push('commit_unknown: the frozen operation must be retained');
    if (record.receipt !== null && record.receipt.kind !== 'pending') errors.push('commit_unknown: receipt kind must be pending');
  }
  if (['active', 'closing', 'inspecting', 'prepared', 'applying', 'verifying'].includes(phase) && record.pending !== null) errors.push('pending: not allowed in this phase');
  if (['active', 'closing', 'inspecting', 'prepared', 'applying', 'verifying'].includes(phase) && record.receipt !== null) errors.push('receipt: not allowed in this phase');
  if (['active', 'closing'].includes(phase) && record.operation !== null) errors.push('operation: not allowed before inspecting');
  if (['active', 'closing'].includes(phase) && record.freeze !== null) errors.push('freeze: not allowed before inspecting');
  if (phase === 'inspecting' && record.operation !== null) errors.push('inspecting: must not carry an operation');
  return errors;
}

export function assertValidRecord(record) {
  const errors = validateCloseoutRecord(record);
  if (errors.length) fail('invalid_record', errors.join('; '));
  return record;
}

/**
 * Create the initial `active` record. The caller supplies host identity.
 */
export function createCloseoutRecord(input) {
  const at = input.now ?? new Date().toISOString();
  const idFactory = input.idFactory ?? ((prefix) => `${prefix}:${randomUUID()}`);
  const record = {
    formatVersion: CLOSEOUT_FORMAT,
    closeoutId: input.closeoutId ?? idFactory('closeout'),
    bindingId: input.bindingId,
    projectId: input.projectId,
    checkoutKey: input.checkoutKey,
    identity: structuredClone(input.identity),
    guarantee: structuredClone(input.guarantee),
    authorization: structuredClone(input.authorization),
    phase: 'active',
    createdAt: at,
    updatedAt: at,
    freeze: null,
    operation: null,
    receipt: null,
    pending: null,
    history: [{ at, from: null, to: 'active', reason: 'authorized run registered' }],
  };
  return assertValidRecord(record);
}

/**
 * Apply one transition to a copied record. `patch` may replace freeze,
 * operation, receipt, pending, guarantee, authorization or identity, but never
 * phase/timestamps/history.
 *
 * Phase-local fields that the target phase forbids are dropped unless the
 * patch sets them explicitly: a pending detail is cleared when the record
 * leaves `pending`/`commit_unknown`, and a previous attempt's operation and
 * receipt are cleared on a fresh `inspecting` (re-inspection starts a new
 * attempt). Any explicit value is still validated against the target phase.
 */
export function transitionRecord(record, to, options = {}) {
  const target = normalizePhase(to);
  if (!target) fail('invalid_phase', `Unknown closeout phase: ${to}`);
  const at = options.at ?? new Date().toISOString();
  const patch = options.patch ?? {};
  for (const forbidden of ['phase', 'updatedAt', 'createdAt', 'history', 'formatVersion', 'closeoutId']) {
    if (Object.hasOwn(patch, forbidden)) fail('invalid_patch', `A transition cannot replace ${forbidden}.`);
  }
  const next = { ...structuredClone(record), ...structuredClone(patch), phase: target, updatedAt: at };
  if (!Object.hasOwn(patch, 'pending') && target !== 'pending' && target !== 'commit_unknown') next.pending = null;
  if (!Object.hasOwn(patch, 'receipt') && ['active', 'closing', 'inspecting', 'prepared', 'applying', 'verifying'].includes(target)) next.receipt = null;
  if (!Object.hasOwn(patch, 'operation') && target === 'inspecting') next.operation = null;
  assertTransition(record.phase, target, {
    freezeGenerationBefore: record.identity?.freezeGeneration,
    freezeGenerationAfter: next.identity?.freezeGeneration,
  });
  next.history = [...record.history, { at, from: record.phase, to: target, reason: options.reason ?? target }];
  return assertValidRecord(next);
}

export function recordPending(record, pending, options = {}) {
  const to = pending.code === 'commit_unknown' ? 'commit_unknown' : 'pending';
  return transitionRecord(record, to, { ...options, patch: { ...(options.patch ?? {}), pending } });
}

/**
 * Map a store/transport result to a phase and pending code. Unknown statuses
 * fail closed as commit_unknown because a write may have landed.
 */
export function classifyStoreResult(status) {
  if (typeof status !== 'string' || status.length === 0) fail('invalid_store_result', 'A store result status is required.');
  const table = {
    verified: { phase: 'verified', code: null },
    view_pending: { phase: 'verified', code: null },
    not_committed: { phase: 'pending', code: 'not_committed' },
    replace_failed_preserved: { phase: 'pending', code: 'not_committed' },
    stale: { phase: 'pending', code: 'stale' },
    key_conflict: { phase: 'pending', code: 'key_conflict' },
    authorization_denied: { phase: 'pending', code: 'authorization_denied' },
    policy_mismatch: { phase: 'pending', code: 'policy_mismatch' },
    binding_rejected: { phase: 'pending', code: 'binding_rejected' },
    receipt_unpersisted: { phase: 'pending', code: 'receipt_unpersisted' },
    write_unverified: { phase: 'commit_unknown', code: 'commit_unknown' },
    replaced_unverified: { phase: 'commit_unknown', code: 'commit_unknown' },
    commit_unknown: { phase: 'commit_unknown', code: 'commit_unknown' },
    unknown: { phase: 'commit_unknown', code: 'commit_unknown' },
  };
  const mapped = table[status] ?? { phase: 'commit_unknown', code: 'commit_unknown' };
  return { ...mapped, dangerous: mapped.phase === 'commit_unknown' };
}

/**
 * Validate a CloseoutObservation/1 shape. No content is read.
 */
export function validateObservation(observation) {
  const errors = [];
  if (!exact(observation, ['formatVersion', 'projectId', 'checkoutKey', 'stateVersion', 'stateDigest', 'scope', 'changes', 'gaps', 'frozenAt'])) {
    return ['observation: unexpected or missing fields'];
  }
  if (observation.formatVersion !== OBSERVATION_FORMAT) errors.push(`observation.formatVersion: expected ${OBSERVATION_FORMAT}`);
  if (!PROJECT_ID_PATTERN.test(observation.projectId ?? '')) errors.push('observation.projectId: invalid identifier');
  if (!CHECKOUT_KEY_PATTERN.test(observation.checkoutKey ?? '')) errors.push('observation.checkoutKey: invalid token');
  if (!isSafeInt(observation.stateVersion, 1)) errors.push('observation.stateVersion: expected a positive integer');
  if (!isSha256(observation.stateDigest)) errors.push('observation.stateDigest: expected sha256');
  if (!isIsoTimestamp(observation.frozenAt)) errors.push('observation.frozenAt: invalid timestamp');
  if (!exact(observation.scope, ['fileCount', 'sourceBytes', 'filesDigest', 'truncated', 'paths'])) {
    errors.push('observation.scope: unexpected or missing fields');
  } else {
    if (!isSafeInt(observation.scope.fileCount) || observation.scope.fileCount > STRUCTURAL_MAX_FILES) errors.push(`observation.scope.fileCount: expected 0..${STRUCTURAL_MAX_FILES}`);
    if (!isSafeInt(observation.scope.sourceBytes) || observation.scope.sourceBytes > STRUCTURAL_MAX_SOURCE_BYTES) errors.push(`observation.scope.sourceBytes: expected 0..${STRUCTURAL_MAX_SOURCE_BYTES}`);
    if (!isSha256(observation.scope.filesDigest)) errors.push('observation.scope.filesDigest: expected sha256');
    if (typeof observation.scope.truncated !== 'boolean') errors.push('observation.scope.truncated: expected boolean');
    if (!Array.isArray(observation.scope.paths) || observation.scope.paths.length > STRUCTURAL_MAX_FILES) {
      errors.push(`observation.scope.paths: expected at most ${STRUCTURAL_MAX_FILES} entries`);
    } else {
      const seen = new Set();
      for (const [index, entry] of observation.scope.paths.entries()) {
        if (!isSafeRelativePath(entry)) errors.push(`observation.scope.paths[${index}]: invalid relative path`);
        if (seen.has(entry)) errors.push(`observation.scope.paths[${index}]: duplicate path`);
        seen.add(entry);
      }
    }
  }
  if (!Array.isArray(observation.changes) || observation.changes.length > STRUCTURAL_MAX_FILES) {
    errors.push('observation.changes: expected a bounded array');
  } else {
    for (const [index, change] of observation.changes.entries()) {
      if (!exact(change, ['kind'], ['path', 'digest'])) { errors.push(`observation.changes[${index}]: unexpected or missing fields`); continue; }
      if (!['source', 'test', 'config', 'documentation', 'execution', 'none'].includes(change.kind)) errors.push(`observation.changes[${index}].kind: invalid kind`);
      if (change.path !== undefined && !isSafeRelativePath(change.path)) errors.push(`observation.changes[${index}].path: invalid relative path`);
      if (change.digest !== undefined && !isSha256(change.digest)) errors.push(`observation.changes[${index}].digest: expected sha256`);
    }
  }
  if (!Array.isArray(observation.gaps) || observation.gaps.length > 20) {
    errors.push('observation.gaps: expected at most 20 entries');
  } else {
    for (const [index, gap] of observation.gaps.entries()) {
      if (!exact(gap, ['code', 'detail'])) { errors.push(`observation.gaps[${index}]: unexpected or missing fields`); continue; }
      if (!PENDING_CODE_PATTERN.test(gap.code ?? '')) errors.push(`observation.gaps[${index}].code: invalid code`);
      if (!isText(gap.detail, 1000)) errors.push(`observation.gaps[${index}].detail: expected a bounded detail`);
    }
  }
  return errors;
}

const JOURNAL_ENTRY_FIELDS = Object.freeze({
  checkpoint: Object.freeze(['kind', 'record']),
  result: Object.freeze(['kind', 'record']),
  attempt: Object.freeze(['kind', 'phase', 'record']),
});
const JOURNAL_PREPARED_FIELDS = Object.freeze(['kind', 'phase', 'record', 'plan']);
const JOURNAL_RESULT_PHASES = Object.freeze(['no_update', 'verified', 'pending', 'commit_unknown']);
const JOURNAL_RESOLVING_PHASES = Object.freeze(['verified', 'pending']);

function journalStateKey(record) {
  return [record.bindingId, record.checkoutKey, record.identity?.checkpointKey, record.identity?.freezeGeneration].join('\u0000');
}

// A resolving result must describe the same operation attempt and the same
// frozen inputs as the commit_unknown it resolves. It may only come from an
// authoritative status/readback, never from re-running analysis.
function sameJournalOperation(left, right) {
  return isRecord(left) && isRecord(right) &&
    left.operationId === right.operationId &&
    left.payloadDigest === right.payloadDigest &&
    left.planBytes === right.planBytes;
}

function sameCanonicalValue(left, right) {
  try {
    return canonicalStringify(left) === canonicalStringify(right);
  } catch {
    return false;
  }
}

/**
 * Pure semantic validation of a parsed journal (the `entries` from
 * `readJournal`). Envelope/hash integrity belongs to `readJournal`; this checks
 * the meaning of each entry and its lifecycle. No I/O and no repair.
 *
 * Lifecycle per state key `(bindingId, checkoutKey, checkpointKey,
 * freezeGeneration)`: one checkpoint first, then at most one prepared, one
 * applying (after its prepared), then results. A `no_update`, `verified` or
 * `pending` result is terminal immediately. A `commit_unknown` result stays
 * unresolved: no attempt/checkpoint may follow, and exactly one resolving
 * `verified` or `pending` result may follow it, keeping the original operation,
 * identity and freeze; that resolving result terminates the key. Any unknown
 * kind, wrong field set, record/phase mismatch, missing/mismatched prepared
 * plan, out-of-order or duplicate entry is an error.
 *
 * @param {Array<{seq?: number, entry?: unknown}>} entries
 * @param {{context?: {bindingId: string, projectId: string, checkoutKey: string}}} [options]
 * @returns {{ok: boolean, errors: string[], checkpoints: object[], attempts: object[], results: object[]}}
 */
export function analyzeJournalEntries(entries, options = {}) {
  const errors = [];
  const checkpoints = [];
  const attempts = [];
  const results = [];
  if (!Array.isArray(entries)) {
    return { ok: false, errors: ['journal entries must be an array'], checkpoints, attempts, results };
  }
  const context = isRecord(options.context) ? options.context : null;
  const started = new Set();
  const terminated = new Set();
  const unresolved = new Map();
  const seenCheckpoints = new Set();
  const prepared = new Map();
  const applied = new Set();

  entries.forEach((line, index) => {
    const seq = line?.seq ?? index + 1;
    const push = (message) => errors.push(`journal seq ${seq}: ${message}`);
    const entry = line?.entry;
    if (!isRecord(entry)) { push('entry must be an object'); return; }
    if (entry.kind !== 'checkpoint' && entry.kind !== 'attempt' && entry.kind !== 'result') {
      push(`unknown entry kind ${JSON.stringify(entry.kind)}`);
      return;
    }
    const fields = entry.kind === 'attempt' && entry.phase === 'prepared' ? JOURNAL_PREPARED_FIELDS : JOURNAL_ENTRY_FIELDS[entry.kind];
    if (!exact(entry, fields)) { push(`unexpected or missing fields for a ${entry.kind} entry`); return; }
    if (!isRecord(entry.record)) { push('entry.record must be an object'); return; }
    const record = entry.record;
    const recordErrors = validateCloseoutRecord(record);
    if (recordErrors.length) { recordErrors.forEach(push); return; }
    if (context && (record.bindingId !== context.bindingId || record.projectId !== context.projectId || record.checkoutKey !== context.checkoutKey)) {
      push('entry record does not belong to the registered binding');
      return;
    }

    const key = journalStateKey(record);
    const item = { line, record, index };

    if (entry.kind === 'checkpoint') {
      if (terminated.has(key)) { push('a checkpoint cannot follow a resolved terminal result for the same state key'); return; }
      if (unresolved.has(key)) { push('a checkpoint cannot follow a commit_unknown result; it may only be resolved by one verified or pending result'); return; }
      if (started.has(key)) { push('a checkpoint must precede attempts and results for the same state key'); return; }
      if (seenCheckpoints.has(key)) { push('duplicate checkpoint for the same binding/checkout/checkpoint/generation'); return; }
      if (record.phase !== 'inspecting') { push(`a checkpoint record phase must be inspecting, found ${record.phase}`); return; }
      seenCheckpoints.add(key);
      started.add(key);
      checkpoints.push(item);
      return;
    }

    if (!seenCheckpoints.has(key)) {
      push(`a ${entry.kind} entry requires an earlier checkpoint for the same binding/checkout/checkpoint/generation`);
      return;
    }
    if (terminated.has(key)) {
      push(`a ${entry.kind} entry cannot follow a resolved terminal result for the same state key`);
      return;
    }
    if (unresolved.has(key) && entry.kind !== 'result') {
      push(`a ${entry.kind} entry cannot follow a commit_unknown result; only one resolving verified or pending result may follow`);
      return;
    }
    started.add(key);

    if (entry.kind === 'result') {
      if (!JOURNAL_RESULT_PHASES.includes(record.phase)) {
        push(`a result record phase must be one of ${JOURNAL_RESULT_PHASES.join(', ')}, found ${record.phase}`);
        return;
      }
      const original = unresolved.get(key);
      if (original) {
        if (!JOURNAL_RESOLVING_PHASES.includes(record.phase)) {
          push('only a verified or pending result may resolve a commit_unknown for the same state key');
          return;
        }
        if (!sameJournalOperation(original.operation, record.operation)) {
          push('a resolving result must keep the original operation identity (operationId, payloadDigest, planBytes)');
          return;
        }
        if (!sameCanonicalValue(original.identity, record.identity) || !sameCanonicalValue(original.freeze, record.freeze)) {
          push('a resolving result must keep the original identity and freeze');
          return;
        }
        unresolved.delete(key);
        terminated.add(key);
        results.push(item);
        return;
      }
      if (record.phase === 'commit_unknown') unresolved.set(key, record);
      else terminated.add(key);
      results.push(item);
      return;
    }

    if (entry.phase !== 'prepared' && entry.phase !== 'applying') { push('an attempt phase must be prepared or applying'); return; }
    if (entry.phase !== record.phase) { push('an attempt phase does not match its record phase'); return; }
    const operation = record.operation;
    if (!isRecord(operation)) { push('an attempt must carry a frozen operation'); return; }
    const operationKey = `${key}\u0000${operation.operationId}`;

    if (entry.phase === 'prepared') {
      if (!isRecord(entry.plan)) { push('a prepared attempt must persist the exact plan'); return; }
      const bytes = planBytes(entry.plan);
      if (planDigest(entry.plan) !== operation.payloadDigest) { push('a persisted plan digest does not match the operation'); return; }
      if (bytes !== operation.planBytes) { push('a persisted plan byte size does not match the operation'); return; }
      if (bytes > CLOSEOUT_BUDGET.maxPlanBytes) { push('a persisted plan exceeds the plan budget'); return; }
      if (prepared.has(operationKey)) { push('duplicate prepared attempt for the same operation'); return; }
      prepared.set(operationKey, operation);
      attempts.push({ ...item, plan: entry.plan });
      return;
    }

    const preparedOperation = prepared.get(operationKey);
    if (!preparedOperation) { push('an applying attempt requires an earlier prepared attempt for the same checkpoint, generation and operation'); return; }
    if (preparedOperation.payloadDigest !== operation.payloadDigest ||
        preparedOperation.operationId !== operation.operationId ||
        preparedOperation.planBytes !== operation.planBytes) {
      push('the applying operation differs from the prepared operation');
      return;
    }
    if (applied.has(operationKey)) { push('duplicate applying attempt for the same operation'); return; }
    applied.add(operationKey);
    attempts.push({ ...item, plan: null });
  });

  return { ok: errors.length === 0, errors, checkpoints, attempts, results };
}

export function validateAuthorizationRecord(authorization) {
  const errors = [];
  if (!exact(authorization, ['formatVersion', 'source', 'mode', 'grantRef', 'grantGeneration', 'expiresAt'])) {
    return ['authorization: unexpected or missing fields'];
  }
  if (authorization.formatVersion !== AUTHORIZATION_FORMAT) errors.push(`authorization.formatVersion: expected ${AUTHORIZATION_FORMAT}`);
  if (authorization.source !== 'host') errors.push('authorization.source: only a host assertion is accepted');
  if (!AUTHORIZATION_MODES.includes(authorization.mode)) errors.push('authorization.mode: invalid mode');
  const grantOk = authorization.grantRef === null || isText(authorization.grantRef, 200);
  if (!grantOk) errors.push('authorization.grantRef: expected null or a bounded reference');
  if (authorization.grantGeneration !== null && !isSafeInt(authorization.grantGeneration, 1)) errors.push('authorization.grantGeneration: expected null or a positive integer');
  if (authorization.expiresAt !== null && !isIsoTimestamp(authorization.expiresAt)) errors.push('authorization.expiresAt: expected null or an ISO timestamp');
  if (authorization.mode === 'evidence_auto' && (authorization.grantRef === null || authorization.grantGeneration === null)) errors.push('authorization: evidence_auto requires grantRef and grantGeneration');
  if (authorization.mode !== 'evidence_auto' && (authorization.grantRef !== null || authorization.grantGeneration !== null)) errors.push('authorization: non-writable modes must not carry a grant');
  return errors;
}

export function observationDigest(observation) {
  return digestValue(observation);
}

export function planBytes(plan) {
  return Buffer.byteLength(canonicalStringify(plan), 'utf8');
}

export function planDigest(plan) {
  return digestValue(plan);
}