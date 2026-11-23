import assert from 'node:assert/strict';
import test from 'node:test';
import { appendFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { coordinateCloseout } from '../scripts/closeout-coordinator.mjs';
import { readJournal } from '../scripts/closeout-journal.mjs';
import { createCloseoutRecord, transitionRecord, validateCloseoutRecord } from '../scripts/closeout-model.mjs';
import { canonicalStringify, digestValue } from '../scripts/intent-model.mjs';
import {
  NOW,
  coordinatorInput,
  fakeWriter,
  journalAdapter,
  makeAuthorization,
  makeBinding,
  makeFreeze,
  makeIdentity,
  makeObservation,
  makePending,
  makeReceipt,
  makeTempDir,
  sequentialIds,
  sha,
} from './closeout-fixtures.mjs';

const clock = () => new Date(NOW);
const depsFor = (journal, overrides = {}) => ({
  journal,
  now: clock,
  idFactory: sequentialIds(),
  verifyIdentity: async () => true,
  analyze: async () => ({ relevance: 'none', reason: 'no relevant change' }),
  ...overrides,
});

async function withJournal(fn) {
  const directory = await makeTempDir('pc-closeout-coordinator-');
  try {
    return await fn(directory, journalAdapter(directory));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

/** Delegate reads/appends to the real journal, but fail the Nth append. */
function flakyJournal(inner, failAt) {
  let calls = 0;
  return {
    read: () => inner.read(),
    append: async (entry) => {
      calls += 1;
      if (calls === failAt) throw new Error(`synthetic append failure at call ${calls}`);
      return inner.append(entry);
    },
  };
}

test('no_update is journaled, idempotent and never calls the writer', async () => {
  await withJournal(async (directory, journal) => {
    const writer = fakeWriter({ status: 'verified' });
    const input = coordinatorInput();
    const first = await coordinateCloseout(input, depsFor(journal, { writer }));
    assert.equal(first.ok, true);
    assert.equal(first.phase, 'no_update');
    assert.equal(first.replayed, false);
    assert.equal(writer.calls, 0);
    assert.deepEqual(validateCloseoutRecord(first.record), []);
    assert.equal((await readJournal(directory)).count, 2);

    const second = await coordinateCloseout(input, depsFor(journal, { writer }));
    assert.equal(second.replayed, true);
    assert.equal(second.phase, 'no_update');
    assert.equal(writer.calls, 0);
    assert.equal((await readJournal(directory)).count, 2);
  });
});

test('a verified fake writer produces a verified synthetic record with a matching receipt', async () => {
  await withJournal(async (directory, journal) => {
    const writer = fakeWriter({
      status: 'verified',
      readback: { matches: true, stateVersion: 21, stateDigest: sha('d') },
      receipt: { saved: ['evidence:1'], unsaved: [] },
      viewStatus: 'updated',
    });
    const result = await coordinateCloseout(coordinatorInput(), depsFor(journal, {
      writer,
      analyze: async () => ({ relevance: 'relevant', plan: { summary: 'add evidence', evidence: [{ id: 'evidence:1' }] } }),
    }));
    assert.equal(result.ok, true);
    assert.equal(result.phase, 'verified');
    assert.equal(result.receipt.kind, 'saved_verified');
    assert.deepEqual(result.receipt.saved, ['evidence:1']);
    assert.match(result.record.operation.operationId, /^operation:[A-Za-z0-9][A-Za-z0-9._-]{0,140}$/);
    assert.deepEqual(validateCloseoutRecord(result.record), []);
    assert.equal(writer.calls, 1);
    assert.equal(result.record.pending, null);
    assert.equal('taskComplete' in result.record, false);
    assert.equal((await readJournal(directory)).count, 4);
  });
});

test('write_unverified maps to a dangerous commit_unknown and never claims a saved receipt', async () => {
  await withJournal(async (_directory, journal) => {
    const writer = fakeWriter({ status: 'write_unverified', message: 'rename happened, readback failed' });
    const result = await coordinateCloseout(coordinatorInput(), depsFor(journal, {
      writer,
      analyze: async () => ({ relevance: 'relevant', plan: { summary: 'update' } }),
    }));
    assert.equal(result.ok, false);
    assert.equal(result.phase, 'commit_unknown');
    assert.equal(result.pending.code, 'commit_unknown');
    assert.equal(result.pending.dangerous, true);
    assert.match(result.pending.nextAction, /never resend/i);
    assert.equal(result.record.operation.operationId !== null, true);
    assert.deepEqual(validateCloseoutRecord(result.record), []);
  });
});

test('not_committed maps to a normal pending; a verified status without readback fails closed', async () => {
  await withJournal(async (_directory, journal) => {
    const notCommitted = await coordinateCloseout(coordinatorInput(), depsFor(journal, {
      writer: fakeWriter({ status: 'not_committed' }),
      analyze: async () => ({ relevance: 'relevant', plan: { summary: 'update' } }),
    }));
    assert.equal(notCommitted.phase, 'pending');
    assert.equal(notCommitted.pending.code, 'not_committed');
    assert.equal(notCommitted.pending.dangerous, false);

    const noReadback = await coordinateCloseout(coordinatorInput({ identity: makeIdentity({ checkpointKey: 'checkpoint:2' }) }), depsFor(journal, {
      writer: fakeWriter({ status: 'verified', receipt: { saved: ['evidence:1'] } }),
      analyze: async () => ({ relevance: 'relevant', plan: { summary: 'update' } }),
    }));
    assert.equal(noReadback.phase, 'commit_unknown');
    assert.equal(noReadback.pending.dangerous, true);
  });
});

test('binding, scope, source gaps and check-only produce pending without a writer call', async () => {
  await withJournal(async (_directory, journal) => {
    const analyze = async () => ({ relevance: 'relevant', plan: { summary: 'update' } });
    const writer = fakeWriter({ status: 'verified' });

    const overflow = await coordinateCloseout(coordinatorInput({
      observation: makeObservation({ scope: { fileCount: 201, sourceBytes: 1200, filesDigest: sha('b'), truncated: false, paths: ['scripts/a.mjs'] } }),
    }), depsFor(journal, { writer, analyze }));
    assert.equal(overflow.phase, 'pending');
    assert.equal(overflow.pending.code, 'scope_overflow');

    const gap = await coordinateCloseout(coordinatorInput({
      identity: makeIdentity({ checkpointKey: 'checkpoint:2' }),
      observation: makeObservation({ gaps: [{ code: 'event_gap', detail: 'log watermark unavailable' }] }),
    }), depsFor(journal, { writer, analyze }));
    assert.equal(gap.pending.code, 'source_gap');
    assert.equal(gap.pending.responsibility, 'system');

    const checkOnly = await coordinateCloseout(coordinatorInput({
      identity: makeIdentity({ checkpointKey: 'checkpoint:3' }),
      authorization: makeAuthorization({ mode: 'check_only', grantRef: null, grantGeneration: null }),
    }), depsFor(journal, { writer, analyze }));
    assert.equal(checkOnly.pending.code, 'write_not_authorized');
    assert.equal(checkOnly.pending.responsibility, 'user');
    assert.equal(writer.calls, 0);
  });
});

test('untrusted identity and invalid binding are rejected before any journal write', async () => {
  await withJournal(async (directory, journal) => {
    const modelIdentity = await coordinateCloseout(coordinatorInput({ identity: makeIdentity({ source: 'model' }) }), depsFor(journal, { writer: fakeWriter({ status: 'verified' }) }));
    assert.equal(modelIdentity.ok, false);
    assert.equal(modelIdentity.code, 'identity_untrusted');
    assert.equal((await readJournal(directory)).status, 'missing');

    const outsideState = path.resolve('synthetic-outside', 'state.json');
    const invalidBinding = await coordinateCloseout(coordinatorInput({ binding: makeBinding({ statePath: outsideState }) }), depsFor(journal, { writer: fakeWriter({ status: 'verified' }) }));
    assert.equal(invalidBinding.code, 'binding_invalid');
    assert.equal((await readJournal(directory)).status, 'missing');

    const rejected = await coordinateCloseout(coordinatorInput(), depsFor(journal, {
      writer: fakeWriter({ status: 'verified' }),
      verifyIdentity: async () => false,
    }));
    assert.equal(rejected.code, 'identity_untrusted');
    assert.equal((await readJournal(directory)).status, 'missing');
  });

  await withJournal(async (directory, journal) => {
    const writer = fakeWriter({ status: 'verified' });
    const analyze = async () => ({ relevance: 'relevant', plan: { summary: 'update' } });

    const noVerifier = await coordinateCloseout(coordinatorInput(), {
      journal,
      now: clock,
      idFactory: sequentialIds(),
      writer,
      analyze,
    });
    assert.equal(noVerifier.code, 'identity_untrusted');
    assert.match(noVerifier.errors[0], /verifier/i);
    assert.equal(writer.calls, 0);
    assert.equal((await readJournal(directory)).status, 'missing');

    const thrown = await coordinateCloseout(coordinatorInput(), {
      journal,
      now: clock,
      idFactory: sequentialIds(),
      writer,
      analyze,
      verifyIdentity: async () => { throw new Error('verifier offline'); },
    });
    assert.equal(thrown.code, 'identity_untrusted');
    assert.match(thrown.errors[0], /verifier offline/);
    assert.equal(writer.calls, 0);
    assert.equal((await readJournal(directory)).status, 'missing');
  });
});

test('freeze conflicts, stale generations and a non-fake writer are refused', async () => {
  await withJournal(async (directory, journal) => {
    await coordinateCloseout(coordinatorInput(), depsFor(journal, { writer: fakeWriter({ status: 'verified' }) }));
    const count = (await readJournal(directory)).count;

    const conflict = await coordinateCloseout(coordinatorInput({ observation: makeObservation({ stateVersion: 21 }) }), depsFor(journal, { writer: fakeWriter({ status: 'verified' }) }));
    assert.equal(conflict.code, 'freeze_conflict');
    assert.equal((await readJournal(directory)).count, count);

    let serviceCalls = 0;
    const service = { kind: 'service', apply: async () => { serviceCalls += 1; return { status: 'verified' }; } };
    const refused = await coordinateCloseout(coordinatorInput({ identity: makeIdentity({ checkpointKey: 'checkpoint:service' }) }), depsFor(journal, {
      writer: service,
      analyze: async () => ({ relevance: 'relevant', plan: { summary: 'update' } }),
    }));
    assert.equal(refused.phase, 'pending');
    assert.equal(refused.pending.code, 'writer_not_supported');
    assert.equal(serviceCalls, 0);
  });

  await withJournal(async (_directory, journal) => {
    const newer = await coordinateCloseout(coordinatorInput({ identity: makeIdentity({ freezeGeneration: 2 }) }), depsFor(journal, { writer: fakeWriter({ status: 'verified' }) }));
    assert.equal(newer.phase, 'no_update');
    const stale = await coordinateCloseout(coordinatorInput({ observation: makeObservation({ stateDigest: sha('9') }) }), depsFor(journal, { writer: fakeWriter({ status: 'verified' }) }));
    assert.equal(stale.code, 'stale_generation');
  });
});

test('analyzer failures become pending and journal damage stops before analysis', async () => {
  await withJournal(async (directory, journal) => {
    let analyzed = 0;
    const failed = await coordinateCloseout(coordinatorInput(), depsFor(journal, {
      writer: fakeWriter({ status: 'verified' }),
      analyze: async () => { analyzed += 1; throw new Error('model unavailable'); },
    }));
    assert.equal(failed.phase, 'pending');
    assert.equal(failed.pending.code, 'analysis_failed');
    assert.equal(analyzed, 1);

    await appendFile(path.join(directory, 'journal.jsonl'), '{"broken":', 'utf8');
    const analyzedBefore = analyzed;
    const damaged = await coordinateCloseout(coordinatorInput({ identity: makeIdentity({ checkpointKey: 'checkpoint:2' }) }), depsFor(journal, {
      writer: fakeWriter({ status: 'verified' }),
      analyze: async () => { analyzed += 1; return { relevance: 'none' }; },
    }));
    assert.equal(damaged.code, 'journal_torn_tail');
    assert.equal(analyzed, analyzedBefore);
  });
});

test('observation paths must be attributed to the binding before analysis or writing', async () => {
  await withJournal(async (_directory, journal) => {
    let analyzed = 0;
    const writer = fakeWriter({ status: 'verified' });
    const analyze = async () => { analyzed += 1; return { relevance: 'none' }; };

    const allowed = await coordinateCloseout(coordinatorInput(), depsFor(journal, { writer, analyze }));
    assert.equal(allowed.phase, 'no_update');
    assert.equal(allowed.ok, true);
    assert.equal(analyzed, 1);

    const excluded = await coordinateCloseout(coordinatorInput({
      identity: makeIdentity({ checkpointKey: 'checkpoint:excluded' }),
      observation: makeObservation({
        scope: { fileCount: 1, sourceBytes: 10, filesDigest: sha('b'), truncated: false, paths: ['.product-continuity/project-state.json'] },
        changes: [],
      }),
    }), depsFor(journal, { writer, analyze }));
    assert.equal(excluded.phase, 'pending');
    assert.equal(excluded.pending.code, 'path_out_of_scope');
    assert.match(excluded.pending.detail, /excluded/);

    const outside = await coordinateCloseout(coordinatorInput({
      identity: makeIdentity({ checkpointKey: 'checkpoint:outside' }),
      observation: makeObservation({
        scope: { fileCount: 1, sourceBytes: 10, filesDigest: sha('b'), truncated: false, paths: ['docs/notes.md'] },
        changes: [],
      }),
    }), depsFor(journal, { writer, analyze }));
    assert.equal(outside.pending.code, 'path_out_of_scope');
    assert.match(outside.pending.detail, /allowedSourceRoots/);

    const unverified = await coordinateCloseout(coordinatorInput({
      identity: makeIdentity({ checkpointKey: 'checkpoint:unverified' }),
      observation: makeObservation({
        scope: { fileCount: 2, sourceBytes: 10, filesDigest: sha('b'), truncated: false, paths: [] },
        changes: [],
      }),
    }), depsFor(journal, { writer, analyze }));
    assert.equal(unverified.pending.code, 'scope_attribution_unverified');

    assert.equal(writer.calls, 0);
    assert.equal(analyzed, 1);
  });
});

test('the frozen operation and applying attempt are journaled before the writer, and append failures never reach it', async () => {
  for (const failAt of [1, 2, 3]) {
    await withJournal(async (_directory, journal) => {
      const writer = fakeWriter({ status: 'verified' });
      const result = await coordinateCloseout(coordinatorInput(), depsFor(flakyJournal(journal, failAt), {
        writer,
        analyze: async () => ({ relevance: 'relevant', plan: { summary: 'update' } }),
      }));
      assert.equal(writer.calls, 0);
      assert.equal(result.ok, false);
      assert.match(result.code, /^(journal_unavailable|receipt_unpersisted)$/);
    });
  }

  await withJournal(async (directory, journal) => {
    const writer = fakeWriter({ status: 'verified', readback: { matches: true, stateVersion: 21, stateDigest: sha('d') }, receipt: { saved: ['evidence:1'] } });
    const plan = { summary: 'update', evidence: [{ id: 'evidence:1' }] };
    const result = await coordinateCloseout(coordinatorInput(), depsFor(journal, {
      writer,
      analyze: async () => ({ relevance: 'relevant', plan }),
    }));
    assert.equal(result.ok, true);
    assert.equal(result.record.guarantee.basis, 'synthetic');
    const read = await readJournal(directory);
    assert.deepEqual(read.entries.map((line) => `${line.entry.kind}:${line.entry.phase ?? line.entry.record.phase}`), [
      'checkpoint:inspecting',
      'attempt:prepared',
      'attempt:applying',
      'result:verified',
    ]);
    const prepared = read.entries[1].entry;
    assert.deepEqual(prepared.plan, plan);
    assert.equal(prepared.record.phase, 'prepared');
    assert.equal(prepared.record.operation.payloadDigest, digestValue(plan));
    assert.equal(prepared.record.operation.planBytes, Buffer.byteLength(canonicalStringify(plan), 'utf8'));
    assert.equal(read.entries[2].entry.record.phase, 'applying');
    assert.equal(result.journal.preparedSeq, read.entries[1].seq);
    assert.equal(result.journal.applyingSeq, read.entries[2].seq);
    assert.equal(result.journal.resultSeq, read.entries[3].seq);
  });
});

test('an interrupted prepared/applying attempt fails closed as commit_unknown without re-running analyzer or writer', async () => {
  await withJournal(async (directory, journal) => {
    let analyzed = 0;
    const writer = fakeWriter({ status: 'verified', readback: { matches: true, stateVersion: 21, stateDigest: sha('d') }, receipt: { saved: ['evidence:1'] } });
    const analyze = async () => { analyzed += 1; return { relevance: 'relevant', plan: { summary: 'update' } }; };

    const first = await coordinateCloseout(coordinatorInput(), depsFor(flakyJournal(journal, 4), { writer, analyze }));
    assert.equal(first.code, 'receipt_unpersisted');
    assert.equal(writer.calls, 1);
    assert.equal(analyzed, 1);
    const frozenOperation = first.record.operation;
    const before = (await readJournal(directory)).count;
    assert.equal(before, 3);

    const retried = await coordinateCloseout(coordinatorInput(), depsFor(journal, { writer, analyze }));
    assert.equal(retried.ok, false);
    assert.equal(retried.phase, 'commit_unknown');
    assert.equal(retried.code, 'commit_unknown');
    assert.equal(retried.pending.code, 'commit_unknown');
    assert.equal(retried.pending.dangerous, true);
    assert.equal(retried.writerCalled, false);
    assert.equal(retried.phase === 'commit_unknown' && retried.probe.checkpointKey, 'checkpoint:1');
    assert.equal(retried.probe.operationId, frozenOperation.operationId);
    assert.equal(retried.probe.payloadDigest, frozenOperation.payloadDigest);
    assert.deepEqual(retried.probe.plan, { summary: 'update' });
    assert.equal(retried.probe.preparedSeq, 2);
    assert.equal(retried.probe.applyingSeq, 3);
    assert.equal(analyzed, 1);
    assert.equal(writer.calls, 1);
    assert.equal((await readJournal(directory)).count, before);
  });
});

/** A journal reader whose entries are supplied verbatim; it must never be appended to. */
function semanticJournal(entries) {
  const journal = {
    appends: 0,
    read: async () => ({ status: 'ok', entries: entries.map((entry, index) => ({ seq: index + 1, recordedAt: NOW, entry })) }),
    append: async () => { journal.appends += 1; throw new Error('an invalid journal must never be appended to'); },
  };
  return journal;
}

function operationFor(plan) {
  const payloadDigest = digestValue(plan);
  return { operationId: `operation:${payloadDigest.slice(7, 39)}`, payloadDigest, planBytes: Buffer.byteLength(canonicalStringify(plan), 'utf8') };
}

function attemptRecords() {
  const base = createCloseoutRecord({
    bindingId: 'binding:closeout-test',
    projectId: 'project:closeout-test',
    checkoutKey: 'primary',
    identity: makeIdentity(),
    guarantee: { level: 'L1', basis: 'synthetic' },
    authorization: { mode: 'evidence_auto', grantRef: 'grant:test', grantGeneration: 1 },
    now: NOW,
    idFactory: sequentialIds(),
  });
  const inspecting = transitionRecord(transitionRecord(base, 'closing', { at: NOW }), 'inspecting', { at: NOW, patch: { freeze: makeFreeze() } });
  return {
    inspecting,
    prepared: (operation) => transitionRecord(inspecting, 'prepared', { at: NOW, patch: { operation } }),
    applying: (preparedRecord) => transitionRecord(preparedRecord, 'applying', { at: NOW }),
  };
}

test('semantically invalid journal entries fail closed before analysis or writing', async () => {
  const { inspecting, prepared, applying } = attemptRecords();
  const planA = { summary: 'update' };
  const planB = { summary: 'other' };
  const preparedA = prepared(operationFor(planA));
  const preparedB = prepared(operationFor(planB));
  const noUpdate = transitionRecord(inspecting, 'no_update', {
    at: NOW,
    patch: { receipt: makeReceipt({ kind: 'no_update', saved: [], stateVersion: null, stateDigest: null, viewStatus: 'not_applicable' }) },
  });
  const pending = transitionRecord(inspecting, 'pending', {
    at: NOW,
    patch: { pending: makePending(), receipt: makeReceipt({ kind: 'pending', saved: [], stateVersion: null, stateDigest: null, viewStatus: 'unknown' }) },
  });
  const cases = [
    [{ kind: 'mystery', record: inspecting }],
    [{ kind: 'checkpoint' }],
    [{ kind: 'checkpoint', record: inspecting, extra: true }],
    [{ kind: 'attempt', phase: 'prepared', record: preparedA }],
    [{ kind: 'attempt', phase: 'prepared', record: preparedA, plan: planB }],
    [{ kind: 'attempt', phase: 'applying', record: applying(preparedA) }],
    [{ kind: 'attempt', phase: 'prepared', record: preparedA, plan: planA }],
    [{ kind: 'result', record: pending }],
    [{ kind: 'checkpoint', record: inspecting }, { kind: 'checkpoint', record: inspecting }],
    [{ kind: 'checkpoint', record: inspecting }, { kind: 'result', record: noUpdate }, { kind: 'attempt', phase: 'prepared', record: preparedA, plan: planA }],
    [{ kind: 'checkpoint', record: inspecting }, { kind: 'result', record: noUpdate }, { kind: 'result', record: noUpdate }],
    [
      { kind: 'checkpoint', record: inspecting },
      { kind: 'attempt', phase: 'prepared', record: preparedB, plan: planB },
      { kind: 'attempt', phase: 'applying', record: applying(preparedA) },
    ],
  ];

  let analyzed = 0;
  const writer = fakeWriter({ status: 'verified' });
  for (const entries of cases) {
    const journal = semanticJournal(entries);
    const result = await coordinateCloseout(coordinatorInput(), {
      journal,
      now: clock,
      idFactory: sequentialIds(),
      verifyIdentity: async () => true,
      writer,
      analyze: async () => { analyzed += 1; return { relevance: 'relevant', plan: planA }; },
    });
    assert.equal(result.code, 'journal_record_invalid', JSON.stringify(entries));
    assert.equal(result.writerCalled, false);
    assert.equal(journal.appends, 0);
  }
  assert.equal(analyzed, 0);
  assert.equal(writer.calls, 0);
});

test('a valid prepared/applying chain is accepted and still resolves as an interrupted attempt', async () => {
  const { inspecting, prepared, applying } = attemptRecords();
  const plan = { summary: 'update' };
  const operation = operationFor(plan);
  const journal = semanticJournal([
    { kind: 'checkpoint', record: inspecting },
    { kind: 'attempt', phase: 'prepared', record: prepared(operation), plan },
    { kind: 'attempt', phase: 'applying', record: applying(prepared(operation)) },
  ]);
  let analyzed = 0;
  const writer = fakeWriter({ status: 'verified' });
  const result = await coordinateCloseout(coordinatorInput(), {
    journal,
    now: clock,
    idFactory: sequentialIds(),
    verifyIdentity: async () => true,
    writer,
    analyze: async () => { analyzed += 1; return { relevance: 'relevant', plan }; },
  });
  assert.equal(result.code, 'commit_unknown');
  assert.equal(result.pending.dangerous, true);
  assert.equal(result.probe.operationId, operation.operationId);
  assert.deepEqual(result.probe.plan, plan);
  assert.equal(analyzed, 0);
  assert.equal(writer.calls, 0);
});

test('concurrent coordinators for one checkpoint never double-run the analyzer or writer', async () => {
  await withJournal(async (directory, journal) => {
    let analyzed = 0;
    const writer = fakeWriter({ status: 'verified', readback: { matches: true, stateVersion: 21, stateDigest: sha('d') }, receipt: { saved: ['evidence:1'] } });
    const deps = {
      journal,
      now: clock,
      idFactory: sequentialIds(),
      verifyIdentity: async () => true,
      writer,
      analyze: async () => { analyzed += 1; return { relevance: 'relevant', plan: { summary: 'update' } }; },
    };

    const [first, second] = await Promise.all([
      coordinateCloseout(coordinatorInput(), deps),
      coordinateCloseout(coordinatorInput(), deps),
    ]);

    assert.equal(analyzed, 1);
    assert.equal(writer.calls, 1);
    const read = await readJournal(directory);
    assert.equal(read.status, 'ok');
    const checkpoints = read.entries.filter((line) => line.entry.kind === 'checkpoint');
    assert.equal(checkpoints.length, 1);

    const executed = [first, second].filter((result) => result.ok === true && result.replayed === false);
    assert.equal(executed.length, 1);
    const rejected = [first, second].find((result) => result.ok !== true);
    if (rejected) {
      assert.ok(
        ['checkpoint_conflict', 'incomplete_checkpoint', 'freeze_conflict', 'journal_unavailable', 'commit_unknown'].includes(rejected.code),
        `unexpected rejection code: ${rejected.code}`,
      );
    }
  });
});

test('a scope whose fileCount does not equal its frozen path count is unattributable', async () => {
  await withJournal(async (_directory, journal) => {
    let analyzed = 0;
    const writer = fakeWriter({ status: 'verified' });
    const analyze = async () => { analyzed += 1; return { relevance: 'none' }; };

    const overReported = await coordinateCloseout(coordinatorInput({
      observation: makeObservation({
        scope: { fileCount: 3, sourceBytes: 1200, filesDigest: sha('b'), truncated: false, paths: ['scripts/a.mjs', 'tests/a.test.mjs'] },
        changes: [],
      }),
    }), depsFor(journal, { writer, analyze }));
    assert.equal(overReported.pending.code, 'scope_attribution_unverified');

    const underReported = await coordinateCloseout(coordinatorInput({
      identity: makeIdentity({ checkpointKey: 'checkpoint:under' }),
      observation: makeObservation({
        scope: { fileCount: 1, sourceBytes: 1200, filesDigest: sha('b'), truncated: false, paths: ['scripts/a.mjs', 'tests/a.test.mjs'] },
        changes: [],
      }),
    }), depsFor(journal, { writer, analyze }));
    assert.equal(underReported.pending.code, 'scope_attribution_unverified');

    assert.equal(analyzed, 0);
    assert.equal(writer.calls, 0);
  });
});

test('operation ids derive from the full freeze identity, not only the plan', async () => {
  await withJournal(async (_directory, journal) => {
    const writer = fakeWriter({
      status: 'verified',
      readback: { matches: true, stateVersion: 21, stateDigest: sha('d') },
      receipt: { saved: ['evidence:1'] },
    });
    const plan = { summary: 'identical plan for every checkpoint' };
    const analyze = async () => ({ relevance: 'relevant', plan });

    const first = await coordinateCloseout(coordinatorInput(), depsFor(journal, { writer, analyze }));
    const second = await coordinateCloseout(
      coordinatorInput({ identity: makeIdentity({ checkpointKey: 'checkpoint:2' }) }),
      depsFor(journal, { writer, analyze }),
    );
    const otherGeneration = await coordinateCloseout(
      coordinatorInput({ identity: makeIdentity({ freezeGeneration: 2 }) }),
      depsFor(journal, { writer, analyze }),
    );

    assert.equal(first.ok, true);
    assert.equal(second.ok, true);
    assert.equal(otherGeneration.ok, true);
    assert.equal(first.record.operation.payloadDigest, second.record.operation.payloadDigest);
    assert.notEqual(first.record.operation.operationId, second.record.operation.operationId);
    assert.notEqual(first.record.operation.operationId, otherGeneration.record.operation.operationId);
    assert.match(first.record.operation.operationId, /^operation:[A-Za-z0-9][A-Za-z0-9._-]{0,140}$/);
    assert.equal(writer.calls, 3);

    const replay = await coordinateCloseout(coordinatorInput(), depsFor(journal, { writer, analyze }));
    assert.equal(replay.replayed, true);
    assert.equal(replay.phase, 'verified');
    assert.equal(replay.record.operation.operationId, first.record.operation.operationId);
    assert.equal(writer.calls, 3);
  });
});

/** commit_unknown and its single resolving results for the default checkpoint. */
function resolutionRecords() {
  const { inspecting, prepared, applying } = attemptRecords();
  const plan = { summary: 'update' };
  const operation = operationFor(plan);
  const preparedRecord = prepared(operation);
  const applyingRecord = applying(preparedRecord);
  const commitUnknown = transitionRecord(applyingRecord, 'commit_unknown', {
    at: NOW,
    patch: { pending: makePending({ code: 'commit_unknown', dangerous: true, detail: 'synthetic readback unknown' }) },
  });
  return {
    inspecting,
    plan,
    operation,
    prepared: preparedRecord,
    applying: applyingRecord,
    commitUnknown,
    resolvedVerified: transitionRecord(commitUnknown, 'verified', { at: NOW, patch: { receipt: makeReceipt() } }),
    resolvedPending: transitionRecord(commitUnknown, 'pending', { at: NOW, patch: { pending: makePending() } }),
  };
}

async function seedAttemptJournal(journal, state, results) {
  await journal.append({ kind: 'checkpoint', record: state.inspecting });
  await journal.append({ kind: 'attempt', phase: 'prepared', record: state.prepared, plan: state.plan });
  await journal.append({ kind: 'attempt', phase: 'applying', record: state.applying });
  for (const record of results) await journal.append({ kind: 'result', record });
}

function guardedJournal(journal) {
  const guarded = {
    appends: 0,
    read: () => journal.read(),
    append: async () => {
      guarded.appends += 1;
      throw new Error('a replay or probe must not append');
    },
  };
  return guarded;
}

test('a resolved commit_unknown replays the newest verified result without re-running analyzer or writer', async () => {
  await withJournal(async (_directory, journal) => {
    const state = resolutionRecords();
    await seedAttemptJournal(journal, state, [state.commitUnknown, state.resolvedVerified]);
    const guarded = guardedJournal(journal);
    let analyzed = 0;
    const writer = fakeWriter({ status: 'verified' });

    const result = await coordinateCloseout(coordinatorInput(), depsFor(guarded, {
      writer,
      analyze: async () => { analyzed += 1; return { relevance: 'relevant', plan: state.plan }; },
    }));

    assert.equal(result.replayed, true);
    assert.equal(result.phase, 'verified');
    assert.equal(result.ok, true);
    assert.equal(result.record.phase, 'verified');
    assert.equal(result.record.closeoutId, state.resolvedVerified.closeoutId);
    assert.equal(result.record.operation.operationId, state.operation.operationId);
    assert.equal(result.pending, null);
    assert.equal(result.writerCalled, false);
    assert.equal(analyzed, 0);
    assert.equal(writer.calls, 0);
    assert.equal(guarded.appends, 0);
  });
});

test('a resolved commit_unknown replays a pending resolution as a normal pending', async () => {
  await withJournal(async (_directory, journal) => {
    const state = resolutionRecords();
    await seedAttemptJournal(journal, state, [state.commitUnknown, state.resolvedPending]);
    const guarded = guardedJournal(journal);
    let analyzed = 0;
    const writer = fakeWriter({ status: 'verified' });

    const result = await coordinateCloseout(coordinatorInput(), depsFor(guarded, {
      writer,
      analyze: async () => { analyzed += 1; return { relevance: 'relevant', plan: state.plan }; },
    }));

    assert.equal(result.replayed, true);
    assert.equal(result.phase, 'pending');
    assert.equal(result.code, 'not_committed');
    assert.equal(result.pending.code, 'not_committed');
    assert.equal(result.record.closeoutId, state.resolvedPending.closeoutId);
    assert.equal(result.writerCalled, false);
    assert.equal(analyzed, 0);
    assert.equal(writer.calls, 0);
    assert.equal(guarded.appends, 0);
  });
});

test('an unresolved commit_unknown stays probe-only and never reruns analysis or writing', async () => {
  await withJournal(async (_directory, journal) => {
    const state = resolutionRecords();
    await seedAttemptJournal(journal, state, [state.commitUnknown]);
    const guarded = guardedJournal(journal);
    let analyzed = 0;
    const writer = fakeWriter({ status: 'verified' });

    const result = await coordinateCloseout(coordinatorInput(), depsFor(guarded, {
      writer,
      analyze: async () => { analyzed += 1; return { relevance: 'relevant', plan: state.plan }; },
    }));

    assert.equal(result.code, 'commit_unknown');
    assert.equal(result.phase, 'commit_unknown');
    assert.equal(result.replayed, false);
    assert.equal(result.pending.dangerous, true);
    assert.equal(result.probe.operationId, state.operation.operationId);
    assert.deepEqual(result.probe.plan, state.plan);
    assert.equal(result.probe.preparedSeq, 2);
    assert.equal(result.probe.applyingSeq, 3);
    assert.equal(result.probe.resultSeq, 4);
    assert.equal(result.writerCalled, false);
    assert.equal(analyzed, 0);
    assert.equal(writer.calls, 0);
    assert.equal(guarded.appends, 0);
  });
});

test('a resolving result that rewrites the operation is journal_record_invalid', async () => {
  await withJournal(async (_directory, journal) => {
    const state = resolutionRecords();
    const changed = transitionRecord(state.commitUnknown, 'verified', {
      at: NOW,
      patch: { receipt: makeReceipt(), operation: operationFor({ summary: 'other' }) },
    });
    await seedAttemptJournal(journal, state, [state.commitUnknown, changed]);
    const guarded = guardedJournal(journal);
    let analyzed = 0;
    const writer = fakeWriter({ status: 'verified' });

    const result = await coordinateCloseout(coordinatorInput(), depsFor(guarded, {
      writer,
      analyze: async () => { analyzed += 1; return { relevance: 'relevant', plan: state.plan }; },
    }));

    assert.equal(result.code, 'journal_record_invalid');
    assert.match(result.errors.join('\n'), /original operation identity/);
    assert.equal(result.writerCalled, false);
    assert.equal(analyzed, 0);
    assert.equal(writer.calls, 0);
    assert.equal(guarded.appends, 0);
  });
});