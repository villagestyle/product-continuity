import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CLOSEOUT_BUDGET,
  CloseoutError,
  allowedTransitions,
  analyzeJournalEntries,
  assertTransition,
  checkBudget,
  classifyStoreResult,
  createCloseoutRecord,
  normalizePhase,
  observationDigest,
  planBytes,
  recordPending,
  transitionRecord,
  validateCloseoutRecord,
} from '../scripts/closeout-model.mjs';
import {
  NOW,
  makeAuthorization,
  makeFreeze,
  makeIdentity,
  makeOperation,
  makePending,
  makeReceipt,
  sequentialIds,
  sha,
} from './closeout-fixtures.mjs';

const baseInput = (overrides = {}) => ({
  bindingId: 'binding:closeout-test',
  projectId: 'project:closeout-test',
  checkoutKey: 'primary',
  identity: makeIdentity(),
  guarantee: { level: 'L1', basis: 'synthetic' },
  authorization: { mode: 'evidence_auto', grantRef: 'grant:test', grantGeneration: 1 },
  now: NOW,
  idFactory: sequentialIds(),
  ...overrides,
});

const baseRecord = (overrides) => createCloseoutRecord(baseInput(overrides));

test('the state machine accepts the documented path and rejects shortcuts or terminal rewinds', () => {
  let record = baseRecord();
  record = transitionRecord(record, 'closing', { at: NOW });
  record = transitionRecord(record, 'inspecting', { at: NOW, patch: { freeze: makeFreeze() } });
  record = transitionRecord(record, 'no_update', { at: NOW, patch: { receipt: makeReceipt({ kind: 'no_update', saved: [], stateVersion: null, stateDigest: null, viewStatus: 'not_applicable' }) } });
  assert.deepEqual(validateCloseoutRecord(record), []);
  assert.equal(record.phase, 'no_update');
  assert.deepEqual(allowedTransitions('no_update'), []);

  assert.throws(() => transitionRecord(baseRecord(), 'verified', { at: NOW, patch: { operation: makeOperation(), receipt: makeReceipt() } }), { code: 'invalid_transition' });
  assert.throws(() => transitionRecord(record, 'pending', { at: NOW, patch: { pending: makePending() } }), { code: 'invalid_transition' });
  assert.equal(normalizePhase('NO-UPDATE'), 'no_update');
  assert.equal(normalizePhase('commit unknown'), 'commit_unknown');
  assert.equal(normalizePhase('unknown'), null);
});

test('verified requires an operation, evidence_auto and a matching receipt; commit_unknown is dangerous', () => {
  let record = baseRecord();
  record = transitionRecord(record, 'closing', { at: NOW });
  record = transitionRecord(record, 'inspecting', { at: NOW, patch: { freeze: makeFreeze() } });
  record = transitionRecord(record, 'prepared', { at: NOW, patch: { operation: makeOperation() } });
  record = transitionRecord(record, 'applying', { at: NOW });
  record = transitionRecord(record, 'verifying', { at: NOW });
  const verified = transitionRecord(record, 'verified', { at: NOW, patch: { receipt: makeReceipt() } });
  assert.deepEqual(validateCloseoutRecord(verified), []);

  const unknown = transitionRecord(record, 'commit_unknown', { at: NOW, patch: { pending: makePending({ code: 'commit_unknown', dangerous: true, detail: 'readback unknown' }) } });
  assert.deepEqual(validateCloseoutRecord(unknown), []);
  assert.equal(unknown.pending.dangerous, true);

  assert.throws(
    () => transitionRecord(record, 'commit_unknown', { at: NOW, patch: { pending: makePending({ code: 'commit_unknown', dangerous: false }) } }),
    { code: 'invalid_record' },
  );
  assert.throws(
    () => transitionRecord(record, 'verified', { at: NOW, patch: { receipt: makeReceipt(), operation: null } }),
    { code: 'invalid_record' },
  );

  const readonly = baseRecord({ authorization: { mode: 'check_only', grantRef: null, grantGeneration: null } });
  let readonlyRecord = transitionRecord(readonly, 'closing', { at: NOW });
  readonlyRecord = transitionRecord(readonlyRecord, 'inspecting', { at: NOW, patch: { freeze: makeFreeze() } });
  assert.throws(
    () => transitionRecord(readonlyRecord, 'prepared', { at: NOW, patch: { operation: makeOperation() } }),
    { code: 'invalid_record' },
  );
});

test('pending is allowed from any phase and re-inspection needs a higher freezeGeneration', () => {
  const pending = recordPending(baseRecord(), makePending(), { at: NOW });
  assert.equal(pending.phase, 'pending');
  assert.deepEqual(validateCloseoutRecord(pending), []);
  assert.throws(
    () => transitionRecord(pending, 'inspecting', { at: NOW, patch: { freeze: makeFreeze() } }),
    { code: 'stale_generation' },
  );
  const next = transitionRecord(pending, 'inspecting', {
    at: NOW,
    patch: { freeze: makeFreeze(), identity: makeIdentity({ freezeGeneration: 2 }) },
  });
  assert.equal(next.phase, 'inspecting');
  assert.throws(() => assertTransition('pending', 'inspecting', { freezeGenerationBefore: 1, freezeGenerationAfter: 1 }), { code: 'stale_generation' });
});

test('budgets and exact fields reject overflow and completion claims', () => {
  assert.deepEqual(checkBudget({ fileCount: 200, sourceBytes: 10 * 1024 * 1024 }), []);
  assert.ok(checkBudget({ fileCount: 201 }).length > 0);
  assert.ok(checkBudget({ sourceBytes: 10 * 1024 * 1024 + 1 }).length > 0);
  assert.ok(checkBudget({ planBytes: CLOSEOUT_BUDGET.maxPlanBytes + 1 }).length > 0);
  assert.ok(checkBudget({ receiptBytes: CLOSEOUT_BUDGET.maxReceiptBytes + 1 }).length > 0);
  assert.ok(checkBudget({ truncated: true }).length > 0);

  let record = baseRecord();
  record = transitionRecord(record, 'closing', { at: NOW });
  record = transitionRecord(record, 'inspecting', { at: NOW, patch: { freeze: makeFreeze({ fileCount: 201 }) } });
  assert.throws(
    () => transitionRecord(record, 'no_update', { at: NOW, patch: { receipt: makeReceipt({ kind: 'no_update', saved: [] }) } }),
    { code: 'invalid_record' },
  );
  assert.throws(
    () => transitionRecord(record, 'prepared', { at: NOW, patch: { operation: makeOperation({ planBytes: CLOSEOUT_BUDGET.maxPlanBytes + 1 }) } }),
    { code: 'invalid_record' },
  );

  const valid = transitionRecord(baseRecord(), 'closing', { at: NOW });
  assert.ok(validateCloseoutRecord({ ...valid, taskComplete: true }).some((error) => error.includes('unexpected')));
  assert.ok(validateCloseoutRecord({ ...valid, receipt: { ...makeReceipt(), featureDelivered: true } }).some((error) => error.includes('unexpected')));
  assert.equal(planBytes({ a: 1 }) > 0, true);
  assert.match(observationDigest({ a: 1 }), /^sha256:[0-9a-f]{64}$/);
  assert.match(sha('a'), /^sha256:/);
  assert.throws(() => createCloseoutRecord(baseInput({ identity: makeIdentity({ source: 'model' }) })), CloseoutError);
});

test('store result mapping treats unknown/possible-commit statuses as commit_unknown', () => {
  assert.deepEqual(classifyStoreResult('verified'), { phase: 'verified', code: null, dangerous: false });
  assert.deepEqual(classifyStoreResult('view_pending'), { phase: 'verified', code: null, dangerous: false });
  assert.equal(classifyStoreResult('not_committed').code, 'not_committed');
  assert.equal(classifyStoreResult('replace_failed_preserved').code, 'not_committed');
  assert.equal(classifyStoreResult('stale').code, 'stale');
  assert.equal(classifyStoreResult('key_conflict').code, 'key_conflict');
  assert.equal(classifyStoreResult('authorization_denied').code, 'authorization_denied');
  assert.equal(classifyStoreResult('receipt_unpersisted').phase, 'pending');
  for (const status of ['write_unverified', 'replaced_unverified', 'commit_unknown', 'unknown', 'something_new']) {
    const mapped = classifyStoreResult(status);
    assert.equal(mapped.phase, 'commit_unknown');
    assert.equal(mapped.dangerous, true);
  }
  assert.throws(() => classifyStoreResult(''), { code: 'invalid_store_result' });
});

function resolutionChain() {
  let record = baseRecord();
  record = transitionRecord(record, 'closing', { at: NOW });
  const inspecting = transitionRecord(record, 'inspecting', { at: NOW, patch: { freeze: makeFreeze() } });
  const operation = makeOperation();
  const prepared = transitionRecord(inspecting, 'prepared', { at: NOW, patch: { operation } });
  const applying = transitionRecord(prepared, 'applying', { at: NOW });
  const commitUnknown = transitionRecord(applying, 'commit_unknown', {
    at: NOW,
    patch: { pending: makePending({ code: 'commit_unknown', dangerous: true, detail: 'synthetic readback unknown' }) },
  });
  return {
    inspecting,
    operation,
    prepared,
    applying,
    commitUnknown,
    resolvedVerified: transitionRecord(commitUnknown, 'verified', { at: NOW, patch: { receipt: makeReceipt() } }),
    resolvedPending: transitionRecord(commitUnknown, 'pending', { at: NOW, patch: { pending: makePending() } }),
  };
}

const journalLines = (entries) => entries.map((entry, index) => ({ seq: index + 1, entry }));
const checkpointEntry = (record) => ({ kind: 'checkpoint', record });
const resultEntry = (record) => ({ kind: 'result', record });

test('a commit_unknown is resolved by exactly one verified or pending result that keeps its identity', () => {
  const chain = resolutionChain();

  const verified = analyzeJournalEntries(journalLines([
    checkpointEntry(chain.inspecting),
    resultEntry(chain.commitUnknown),
    resultEntry(chain.resolvedVerified),
  ]));
  assert.equal(verified.ok, true);
  assert.equal(verified.results.length, 2);
  assert.equal(verified.results.at(-1).record.phase, 'verified');

  const pending = analyzeJournalEntries(journalLines([
    checkpointEntry(chain.inspecting),
    resultEntry(chain.commitUnknown),
    resultEntry(chain.resolvedPending),
  ]));
  assert.equal(pending.ok, true);
  assert.equal(pending.results.at(-1).record.phase, 'pending');

  const commitUnknownThenUnknown = analyzeJournalEntries(journalLines([
    checkpointEntry(chain.inspecting),
    resultEntry(chain.commitUnknown),
    resultEntry(chain.commitUnknown),
  ]));
  assert.equal(commitUnknownThenUnknown.ok, false);
  assert.match(commitUnknownThenUnknown.errors.join('\n'), /only a verified or pending result may resolve a commit_unknown/);

  const afterResolution = analyzeJournalEntries(journalLines([
    checkpointEntry(chain.inspecting),
    resultEntry(chain.commitUnknown),
    resultEntry(chain.resolvedVerified),
    resultEntry(chain.commitUnknown),
  ]));
  assert.equal(afterResolution.ok, false);
  assert.match(afterResolution.errors.join('\n'), /cannot follow a resolved terminal result/);

  const doubleResolve = analyzeJournalEntries(journalLines([
    checkpointEntry(chain.inspecting),
    resultEntry(chain.commitUnknown),
    resultEntry(chain.resolvedVerified),
    resultEntry(chain.resolvedPending),
  ]));
  assert.equal(doubleResolve.ok, false);
  assert.match(doubleResolve.errors.join('\n'), /cannot follow a resolved terminal result/);

  const attemptAfterUnknown = analyzeJournalEntries(journalLines([
    checkpointEntry(chain.inspecting),
    resultEntry(chain.commitUnknown),
    { kind: 'attempt', phase: 'prepared', record: chain.prepared, plan: { summary: 'update' } },
  ]));
  assert.equal(attemptAfterUnknown.ok, false);
  assert.match(attemptAfterUnknown.errors.join('\n'), /cannot follow a commit_unknown result/);
});

test('a resolving result may not rewrite the operation, identity or freeze of the commit_unknown', () => {
  const chain = resolutionChain();

  const changedOperation = transitionRecord(chain.commitUnknown, 'verified', {
    at: NOW,
    patch: { receipt: makeReceipt(), operation: makeOperation({ operationId: 'operation:other' }) },
  });
  const operationResult = analyzeJournalEntries(journalLines([
    checkpointEntry(chain.inspecting),
    resultEntry(chain.commitUnknown),
    resultEntry(changedOperation),
  ]));
  assert.equal(operationResult.ok, false);
  assert.match(operationResult.errors.join('\n'), /original operation identity/);

  const changedIdentity = transitionRecord(chain.commitUnknown, 'verified', {
    at: NOW,
    patch: { receipt: makeReceipt(), identity: makeIdentity({ sessionId: 'ses_other' }) },
  });
  const identityResult = analyzeJournalEntries(journalLines([
    checkpointEntry(chain.inspecting),
    resultEntry(chain.commitUnknown),
    resultEntry(changedIdentity),
  ]));
  assert.equal(identityResult.ok, false);
  assert.match(identityResult.errors.join('\n'), /original identity and freeze/);

  const changedFreeze = transitionRecord(chain.commitUnknown, 'verified', {
    at: NOW,
    patch: { receipt: makeReceipt(), freeze: makeFreeze({ stateVersion: 22 }) },
  });
  const freezeResult = analyzeJournalEntries(journalLines([
    checkpointEntry(chain.inspecting),
    resultEntry(chain.commitUnknown),
    resultEntry(changedFreeze),
  ]));
  assert.equal(freezeResult.ok, false);
  assert.match(freezeResult.errors.join('\n'), /original identity and freeze/);
});