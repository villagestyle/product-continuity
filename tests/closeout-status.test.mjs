import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir, readFile, readdir, lstat, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { coordinateCloseout } from '../scripts/closeout-coordinator.mjs';
import { appendJournalEntryLocked } from '../scripts/closeout-journal.mjs';
import { createCloseoutRecord, transitionRecord } from '../scripts/closeout-model.mjs';
import { canonicalStringify, digestValue } from '../scripts/intent-model.mjs';
import { bindingRegistryPath, buildStatusSnapshot, exitCodeFor, formatStatusText, journalDirectoryFor, main } from '../scripts/closeout-status.mjs';
import {
  NOW,
  coordinatorInput,
  fakeWriter,
  journalAdapter,
  makeBinding,
  makeFreeze,
  makeIdentity,
  makePending,
  makeReceipt,
  makeTempDir,
  sequentialIds,
  sha,
} from './closeout-fixtures.mjs';

const clock = () => new Date(NOW);

async function withDataRoot(fn) {
  const root = await makeTempDir('pc-closeout-status-');
  try {
    const dataRoot = path.join(root, 'data');
    await mkdir(path.join(dataRoot, 'bindings'), { recursive: true });
    return await fn(dataRoot, root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function register(dataRoot, binding) {
  const file = bindingRegistryPath(dataRoot, binding.bindingId);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(binding)}\n`);
  return file;
}

async function runCheckpoint(dataRoot, binding, checkpointKey, writerStatus) {
  const directory = journalDirectoryFor(dataRoot, binding.bindingId, binding.checkout.key);
  const journal = journalAdapter(directory);
  return coordinateCloseout(coordinatorInput({
    binding,
    identity: makeIdentity({ checkpointKey }),
  }), {
    journal,
    now: clock,
    idFactory: sequentialIds(),
    verifyIdentity: async () => true,
    writer: fakeWriter(writerStatus === null ? { status: 'verified' } : { status: writerStatus }),
    analyze: writerStatus === null
      ? async () => ({ relevance: 'none' })
      : async () => ({ relevance: 'relevant', plan: { summary: 'update' } }),
  });
}

test('a missing journal is unknown, never an empty pending list', async () => {
  await withDataRoot(async (dataRoot) => {
    const binding = makeBinding({ productRoot: path.join(dataRoot, 'product') });
    await register(dataRoot, binding);
    const snapshot = await buildStatusSnapshot({ dataRoot });
    assert.equal(snapshot.status, 'unknown');
    assert.equal(snapshot.reason, 'journal_missing');
    assert.equal(snapshot.pending.total, 0);
    assert.equal(exitCodeFor(snapshot.status), 3);
    const text = formatStatusText(snapshot);
    assert.match(text, /unknown/i);
    assert.doesNotMatch(text, /No pending items found/);

    let out = '';
    let err = '';
    const code = await main([], { dataRoot, stdout: (value) => { out += value; }, stderr: (value) => { err += value; } });
    assert.equal(code, 3);
    assert.equal(err, '');
    assert.doesNotMatch(out, /No pending items found/);
  });
});

test('a torn or broken journal is damaged and never reported as no pending', async () => {
  await withDataRoot(async (dataRoot) => {
    const binding = makeBinding({ productRoot: path.join(dataRoot, 'product') });
    await register(dataRoot, binding);
    const directory = journalDirectoryFor(dataRoot, binding.bindingId, binding.checkout.key);
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, 'journal.jsonl'), '{"not":"an entry"}\n');
    const snapshot = await buildStatusSnapshot({ dataRoot });
    assert.equal(snapshot.status, 'damaged');
    assert.equal(exitCodeFor(snapshot.status), 4);
    const text = formatStatusText(snapshot);
    assert.match(text, /damaged/i);
    assert.doesNotMatch(text, /No pending items found/);
  });
});

test('recorded pending items are shown with paging and stable JSON output', async () => {
  await withDataRoot(async (dataRoot) => {
    const binding = makeBinding({ productRoot: path.join(dataRoot, 'product') });
    await register(dataRoot, binding);
    const first = await runCheckpoint(dataRoot, binding, 'checkpoint:1', 'not_committed');
    assert.equal(first.phase, 'pending');
    await runCheckpoint(dataRoot, binding, 'checkpoint:2', 'not_committed');

    const snapshot = await buildStatusSnapshot({ dataRoot });
    assert.equal(snapshot.status, 'ok');
    assert.equal(snapshot.pending.total, 2);
    assert.equal(snapshot.bindings[0].pendingCount, 2);
    assert.equal(snapshot.pending.items[0].code, 'not_committed');
    const text = formatStatusText(snapshot);
    assert.match(text, /Pending items 1-2 of 2/);

    const pageOne = await buildStatusSnapshot({ dataRoot, limit: 1, offset: 0 });
    assert.equal(pageOne.pending.items.length, 1);
    assert.equal(pageOne.pending.remaining, 1);
    const pageTwo = await buildStatusSnapshot({ dataRoot, limit: 1, offset: 1 });
    assert.equal(pageTwo.pending.items.length, 1);
    assert.notEqual(pageOne.pending.items[0].checkpointKey, pageTwo.pending.items[0].checkpointKey);

    let out = '';
    const readOnlyIo = {
      readFile,
      readdir,
      lstat,
      writeFile: async () => { throw new Error('status must not write'); },
      open: async () => { throw new Error('status must not open for write'); },
    };
    const code = await main(['--json', '--limit', '1'], { dataRoot, io: readOnlyIo, stdout: (value) => { out += value; }, stderr: () => {} });
    assert.equal(code, 0);
    const parsed = JSON.parse(out);
    assert.equal(parsed.status, 'ok');
    assert.equal(parsed.pending.total, 2);
  });
});

test('no_update checkpoints report healthy status with an explicit empty recorded set', async () => {
  await withDataRoot(async (dataRoot) => {
    const binding = makeBinding({ productRoot: path.join(dataRoot, 'product') });
    await register(dataRoot, binding);
    const result = await runCheckpoint(dataRoot, binding, 'checkpoint:1', null);
    assert.equal(result.phase, 'no_update');
    const snapshot = await buildStatusSnapshot({ dataRoot });
    assert.equal(snapshot.status, 'ok');
    assert.equal(snapshot.pending.total, 0);
    assert.equal(snapshot.bindings[0].lastPhase, 'no_update');
    const text = formatStatusText(snapshot);
    assert.match(text, /No pending items found in the recorded checkpoints/);
  });
});

test('usage, unknown binding and missing registry have stable exit codes without writes', async () => {
  await withDataRoot(async (dataRoot) => {
    await mkdir(path.join(dataRoot, 'bindings'), { recursive: true });
    let out = '';
    let err = '';
    const usage = await main(['--journal', 'some/path'], { dataRoot, stdout: (value) => { out += value; }, stderr: (value) => { err += value; } });
    assert.equal(usage, 2);
    assert.equal(out, '');
    assert.match(err, /Unknown argument/);

    out = '';
    const missing = await main(['--binding', 'binding:missing'], { dataRoot, stdout: (value) => { out += value; }, stderr: () => {} });
    assert.equal(missing, 3);
    assert.match(out, /unknown/i);
  });
  const emptyRoot = await makeTempDir('pc-closeout-status-empty-');
  try {
    const snapshot = await buildStatusSnapshot({ dataRoot: emptyRoot });
    assert.equal(snapshot.status, 'unknown');
    assert.equal(snapshot.reason, 'no_bindings');
    const text = formatStatusText(snapshot);
    assert.doesNotMatch(text, /No pending items found/);
  } finally {
    await rm(emptyRoot, { recursive: true, force: true });
  }
});

test('an invalid registered binding is damaged rather than silently skipped', async () => {
  await withDataRoot(async (dataRoot) => {
    const binding = makeBinding({ productRoot: path.join(dataRoot, 'product') });
    const file = bindingRegistryPath(dataRoot, binding.bindingId);
    await writeFile(file, JSON.stringify({ ...binding, statePath: path.resolve('outside', 'state.json') }));
    const snapshot = await buildStatusSnapshot({ dataRoot });
    assert.equal(snapshot.status, 'damaged');
    assert.equal(snapshot.bindings[0].reason, 'binding_invalid');
    assert.equal(exitCodeFor(snapshot.status), 4);
  });
});

test('an interrupted prepared/applying attempt is a visible dangerous pending item, not a bare no_result_recorded', async () => {
  await withDataRoot(async (dataRoot) => {
    const binding = makeBinding({ productRoot: path.join(dataRoot, 'product') });
    await register(dataRoot, binding);
    const directory = journalDirectoryFor(dataRoot, binding.bindingId, binding.checkout.key);
    const inner = journalAdapter(directory);
    let calls = 0;
    const journal = {
      read: () => inner.read(),
      append: async (entry) => {
        calls += 1;
        if (calls === 4) throw new Error('synthetic crash before the result was journaled');
        return inner.append(entry);
      },
    };
    const first = await coordinateCloseout(coordinatorInput({ binding }), {
      journal,
      now: clock,
      idFactory: sequentialIds(),
      verifyIdentity: async () => true,
      writer: fakeWriter({
        status: 'verified',
        readback: { matches: true, stateVersion: 21, stateDigest: sha('d') },
        receipt: { saved: ['evidence:1'] },
      }),
      analyze: async () => ({ relevance: 'relevant', plan: { summary: 'update' } }),
    });
    assert.equal(first.code, 'receipt_unpersisted');

    const snapshot = await buildStatusSnapshot({ dataRoot });
    assert.equal(snapshot.status, 'ok');
    assert.notEqual(snapshot.reason, 'no_result_recorded');
    assert.equal(snapshot.pending.total, 1);
    assert.equal(snapshot.pending.items[0].code, 'commit_unknown');
    assert.equal(snapshot.pending.items[0].dangerous, true);
    assert.equal(snapshot.bindings[0].lastPhase, 'applying');
    const text = formatStatusText(snapshot);
    assert.match(text, /DANGEROUS/);
  });
});

test('a registry file that declares another binding is damaged and never lends its journal', async () => {
  await withDataRoot(async (dataRoot) => {
    const requested = makeBinding({ productRoot: path.join(dataRoot, 'product') });
    await register(dataRoot, requested);
    await runCheckpoint(dataRoot, requested, 'checkpoint:1', 'not_committed');
    const file = bindingRegistryPath(dataRoot, requested.bindingId);
    await writeFile(file, `${JSON.stringify({ ...requested, bindingId: 'binding:other' })}\n`);

    const explicit = await buildStatusSnapshot({ dataRoot, bindingId: requested.bindingId });
    assert.equal(explicit.status, 'damaged');
    assert.equal(explicit.bindings[0].reason, 'binding_id_mismatch');
    assert.equal(explicit.pending.total, 0);
    assert.equal(explicit.bindings[0].pendingCount, 0);
    assert.equal(exitCodeFor(explicit.status), 4);

    const scanned = await buildStatusSnapshot({ dataRoot });
    assert.equal(scanned.status, 'damaged');
    assert.equal(scanned.bindings[0].reason, 'binding_id_mismatch');
    assert.equal(scanned.pending.total, 0);
  });
});

function operationFor(plan) {
  const payloadDigest = digestValue(plan);
  return { operationId: `operation:${payloadDigest.slice(7, 39)}`, payloadDigest, planBytes: Buffer.byteLength(canonicalStringify(plan), 'utf8') };
}

/** Records for one journal state key, built through the real state machine. */
function journalState(binding, overrides = {}) {
  const base = createCloseoutRecord({
    bindingId: overrides.bindingId ?? binding.bindingId,
    projectId: overrides.projectId ?? binding.projectId,
    checkoutKey: binding.checkout.key,
    identity: makeIdentity(overrides.identity),
    guarantee: { level: 'L1', basis: 'synthetic' },
    authorization: { mode: 'evidence_auto', grantRef: 'grant:test', grantGeneration: 1 },
    now: NOW,
    idFactory: sequentialIds(),
  });
  const inspecting = transitionRecord(transitionRecord(base, 'closing', { at: NOW }), 'inspecting', { at: NOW, patch: { freeze: makeFreeze() } });
  const plan = { summary: 'update' };
  const operation = operationFor(plan);
  const prepared = transitionRecord(inspecting, 'prepared', { at: NOW, patch: { operation } });
  const applying = transitionRecord(prepared, 'applying', { at: NOW });
  const commitUnknown = transitionRecord(applying, 'commit_unknown', {
    at: NOW,
    patch: { pending: makePending({ code: 'commit_unknown', dangerous: true, detail: 'synthetic readback unknown' }) },
  });
  return {
    inspecting,
    plan,
    operation,
    prepared,
    applying,
    commitUnknown,
    resolvedVerified: transitionRecord(commitUnknown, 'verified', { at: NOW, patch: { receipt: makeReceipt() } }),
    resolvedPending: transitionRecord(commitUnknown, 'pending', { at: NOW, patch: { pending: makePending() } }),
    noUpdate: transitionRecord(inspecting, 'no_update', {
      at: NOW,
      patch: { receipt: makeReceipt({ kind: 'no_update', saved: [], stateVersion: null, stateDigest: null, viewStatus: 'not_applicable' }) },
    }),
    pending: transitionRecord(inspecting, 'pending', {
      at: NOW,
      patch: { pending: makePending(), receipt: makeReceipt({ kind: 'pending', saved: [], stateVersion: null, stateDigest: null, viewStatus: 'unknown' }) },
    }),
  };
}

async function appendEntries(dataRoot, binding, entries) {
  const directory = journalDirectoryFor(dataRoot, binding.bindingId, binding.checkout.key);
  for (const entry of entries) await appendJournalEntryLocked(directory, entry);
}

test('a hash-valid journal with invalid semantics is damaged, never no pending', async () => {
  const cases = [
    {
      label: 'unknown entry kind',
      entries: (s) => [{ kind: 'mystery', record: s.inspecting }],
    },
    {
      label: 'checkpoint without a record',
      entries: () => [{ kind: 'checkpoint' }],
    },
    {
      label: 'checkpoint with an extra field',
      entries: (s) => [{ kind: 'checkpoint', record: s.inspecting, extra: true }],
    },
    {
      label: 'result without a checkpoint',
      entries: (s) => [{ kind: 'result', record: s.pending }],
    },
    {
      label: 'result record phase does not match its kind',
      entries: (s) => [{ kind: 'checkpoint', record: s.inspecting }, { kind: 'result', record: s.inspecting }],
    },
    {
      label: 'duplicate checkpoint for one state key',
      entries: (s) => [{ kind: 'checkpoint', record: s.inspecting }, { kind: 'checkpoint', record: s.inspecting }],
    },
    {
      label: 'attempt without a checkpoint',
      entries: (s) => [{ kind: 'attempt', phase: 'prepared', record: s.prepared, plan: s.plan }],
    },
    {
      label: 'prepared plan digest mismatch',
      entries: (s) => [
        { kind: 'checkpoint', record: s.inspecting },
        { kind: 'attempt', phase: 'prepared', record: s.prepared, plan: { summary: 'different' } },
      ],
    },
    {
      label: 'applying without its prepared attempt',
      entries: (s) => [{ kind: 'checkpoint', record: s.inspecting }, { kind: 'attempt', phase: 'applying', record: s.applying }],
    },
    {
      label: 'attempt phase does not match its record phase',
      entries: (s) => [{ kind: 'checkpoint', record: s.inspecting }, { kind: 'attempt', phase: 'applying', record: s.prepared }],
    },
    {
      label: 'attempt after a terminal result',
      entries: (s) => [
        { kind: 'checkpoint', record: s.inspecting },
        { kind: 'result', record: s.noUpdate },
        { kind: 'attempt', phase: 'prepared', record: s.prepared, plan: s.plan },
      ],
    },
    {
      label: 'two terminal results for one state key',
      entries: (s) => [
        { kind: 'checkpoint', record: s.inspecting },
        { kind: 'result', record: s.noUpdate },
        { kind: 'result', record: s.noUpdate },
      ],
    },
    {
      label: 'record belongs to another binding',
      entries: (s) => [{ kind: 'checkpoint', record: s.inspecting }],
      overrides: { bindingId: 'binding:other', projectId: 'project:other' },
    },
  ];

  for (const testCase of cases) {
    await withDataRoot(async (dataRoot) => {
      const binding = makeBinding({ productRoot: path.join(dataRoot, 'product') });
      await register(dataRoot, binding);
      const state = journalState(binding, testCase.overrides);
      await appendEntries(dataRoot, binding, testCase.entries(state));

      const snapshot = await buildStatusSnapshot({ dataRoot });
      assert.equal(snapshot.status, 'damaged', testCase.label);
      assert.equal(snapshot.bindings[0].status, 'damaged', testCase.label);
      assert.equal(snapshot.bindings[0].reason, 'journal_semantics_invalid', testCase.label);
      assert.ok(snapshot.bindings[0].errors.length > 0, testCase.label);
      assert.equal(snapshot.pending.total, 0, testCase.label);
      assert.equal(snapshot.bindings[0].pendingCount, 0, testCase.label);
      assert.equal(exitCodeFor(snapshot.status), 4, testCase.label);
      const text = formatStatusText(snapshot);
      assert.match(text, /damaged/i, testCase.label);
      assert.doesNotMatch(text, /No pending items found/, testCase.label);

      let out = '';
      const code = await main([], { dataRoot, stdout: (value) => { out += value; }, stderr: () => {} });
      assert.equal(code, 4, testCase.label);
      assert.doesNotMatch(out, /No pending items found/, testCase.label);
    });
  }
});

function attemptEntries(state, results) {
  return [
    { kind: 'checkpoint', record: state.inspecting },
    { kind: 'attempt', phase: 'prepared', record: state.prepared, plan: state.plan },
    { kind: 'attempt', phase: 'applying', record: state.applying },
    ...results.map((record) => ({ kind: 'result', record })),
  ];
}

test('status keeps only the newest result per checkpoint/generation, so a resolved commit_unknown never leaks', async () => {
  await withDataRoot(async (dataRoot) => {
    const binding = makeBinding({ productRoot: path.join(dataRoot, 'product') });
    await register(dataRoot, binding);
    const state = journalState(binding);
    await appendEntries(dataRoot, binding, attemptEntries(state, [state.commitUnknown, state.resolvedVerified]));

    const snapshot = await buildStatusSnapshot({ dataRoot });
    assert.equal(snapshot.status, 'ok');
    assert.equal(snapshot.pending.total, 0);
    assert.equal(snapshot.bindings[0].status, 'ok');
    assert.equal(snapshot.bindings[0].lastPhase, 'verified');
    assert.equal(snapshot.bindings[0].lastReceipt.kind, 'saved_verified');
    assert.deepEqual(snapshot.bindings[0].errors, []);
    const text = formatStatusText(snapshot);
    assert.doesNotMatch(text, /DANGEROUS/);
    assert.doesNotMatch(text, /commit_unknown/);
  });

  await withDataRoot(async (dataRoot) => {
    const binding = makeBinding({ productRoot: path.join(dataRoot, 'product') });
    await register(dataRoot, binding);
    const state = journalState(binding);
    await appendEntries(dataRoot, binding, attemptEntries(state, [state.commitUnknown, state.resolvedPending]));

    const snapshot = await buildStatusSnapshot({ dataRoot });
    assert.equal(snapshot.status, 'ok');
    assert.equal(snapshot.pending.total, 1);
    assert.equal(snapshot.pending.items[0].code, 'not_committed');
    assert.equal(snapshot.pending.items[0].dangerous, false);
    assert.equal(snapshot.pending.items[0].seq, 5);
  });

  await withDataRoot(async (dataRoot) => {
    const binding = makeBinding({ productRoot: path.join(dataRoot, 'product') });
    await register(dataRoot, binding);
    const state = journalState(binding);
    await appendEntries(dataRoot, binding, attemptEntries(state, [state.commitUnknown]));

    const snapshot = await buildStatusSnapshot({ dataRoot });
    assert.equal(snapshot.status, 'ok');
    assert.equal(snapshot.pending.total, 1);
    assert.equal(snapshot.pending.items[0].code, 'commit_unknown');
    assert.equal(snapshot.pending.items[0].dangerous, true);
    assert.match(formatStatusText(snapshot), /DANGEROUS/);
  });
});

test('a resolving result that rewrites the operation is damaged even with a valid hash chain', async () => {
  await withDataRoot(async (dataRoot) => {
    const binding = makeBinding({ productRoot: path.join(dataRoot, 'product') });
    await register(dataRoot, binding);
    const state = journalState(binding);
    const changed = transitionRecord(state.commitUnknown, 'verified', {
      at: NOW,
      patch: { receipt: makeReceipt(), operation: operationFor({ summary: 'other' }) },
    });
    await appendEntries(dataRoot, binding, attemptEntries(state, [state.commitUnknown, changed]));

    const snapshot = await buildStatusSnapshot({ dataRoot });
    assert.equal(snapshot.status, 'damaged');
    assert.equal(snapshot.bindings[0].reason, 'journal_semantics_invalid');
    assert.ok(snapshot.bindings[0].errors.some((error) => /original operation identity/.test(error)));
    assert.equal(snapshot.pending.total, 0);
    const text = formatStatusText(snapshot);
    assert.match(text, /damaged/i);
    assert.doesNotMatch(text, /No pending items found/);
  });
});