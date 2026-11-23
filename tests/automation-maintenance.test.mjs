/**
 * Stage-3 automation maintenance tests: the restricted store transaction and
 * the opt-in service routes.
 *
 * Every fixture lives in a temporary directory with a synthetic 0.2 state, a
 * synthetic Grant/1 and a loopback service on an ephemeral port the test picked.
 * No real project state, authorization directory, service at 8786/8768 or user
 * grant is read. A passing test does not prove a host trigger, an automatic
 * write or a human product approval.
 */
import assert from 'node:assert/strict';
import { promises as fsp } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

import {
  AUTOMATION_ROUTES,
  AUTOMATION_SIGNATURE_HEADER,
  POLICY_DIGEST,
  POLICY_VERSION,
  acquireAutomationLock,
  automationSignature,
  computeBuildDigest,
  loadGrant,
  openAutomationControl,
  previewPayloadDigest,
  readRevocations,
  releaseAutomationLock,
  reserveAutomationGenerationLocked,
  revokeAutomationGenerationLocked,
  saveGrant,
  statusPayloadDigest,
  writeRevocation,
} from '../scripts/automation-authorization.mjs';
import { digestValue } from '../scripts/intent-model.mjs';
import { bindingDigest } from '../scripts/project-binding.mjs';
import { openStateStore } from '../scripts/state-store.mjs';
import { startReviewService } from '../scripts/review-service.mjs';
import { makeStoreState, writeStateFile } from './store-fixtures.mjs';
import { getPageSession, httpJson, readState } from './http-test-helpers.mjs';

const SHA = (character) => `sha256:${String(character).repeat(64)}`;
const HOUR = 60 * 60 * 1000;
const silentLogger = () => {};

function expectReject(fn, code) {
  return assert.rejects(fn, (error) => {
    assert.equal(error?.code, code, `expected ${code}, got ${error?.code}: ${error?.message}`);
    return true;
  });
}

async function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function makeFixture({ servicePort = 43117 } = {}) {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'pc-auto-maint-'));
  const productRoot = path.join(root, 'product');
  const stateDir = path.join(productRoot, '.product-continuity');
  await fsp.mkdir(stateDir, { recursive: true });
  const state = makeStoreState();
  state.nodes.push({
    id: 'capability:demo',
    kind: 'capability',
    label: 'Demo capability',
    description: 'Synthetic capability for storage tests.',
    status: 'candidate',
    evidenceIds: [],
  });
  const written = await writeStateFile(stateDir, state);
  const authDir = path.join(root, 'auth');
  await fsp.mkdir(authDir, { recursive: true });
  const canonicalRoot = await fsp.realpath(productRoot);
  const statePath = await fsp.realpath(written.statePath);
  const authorizationDirectory = await fsp.realpath(authDir);
  const grantPath = path.join(authorizationDirectory, 'grant.json');
  const buildDigest = await computeBuildDigest();
  const binding = {
    formatVersion: 'ProjectBinding/1',
    bindingId: 'binding:auto-maint',
    projectId: state.project.id,
    productRoot: canonicalRoot,
    statePath,
    allowedSourceRoots: ['scripts'],
    excludedPaths: ['.product-continuity'],
    allowedFeatureIds: ['capability:demo'],
    checkout: { key: 'primary', kind: 'primary', repository: 'git:auto-maint' },
    service: {
      mode: 'online',
      serviceUrl: `http://127.0.0.1:${servicePort}/`,
      serviceId: 'service:auto-maint',
    },
    policy: { version: POLICY_VERSION, digest: POLICY_DIGEST, buildDigest },
  };
  return {
    root,
    productRoot: canonicalRoot,
    statePath,
    state,
    digest: written.digest,
    authDir: authorizationDirectory,
    grantPath,
    binding,
    buildDigest,
  };
}

function makeGrant(binding, buildDigest, overrides = {}) {
  const now = Date.now();
  return {
    formatVersion: 'Grant/1',
    grantId: 'grant:auto-maint.1',
    generation: 1,
    projectId: binding.projectId,
    bindingId: binding.bindingId,
    bindingDigest: bindingDigest(binding),
    checkoutKey: binding.checkout.key,
    serviceId: binding.service.serviceId,
    serviceUrl: binding.service.serviceUrl,
    policyVersion: POLICY_VERSION,
    policyDigest: POLICY_DIGEST,
    buildDigest,
    allowedFeatureIds: [...binding.allowedFeatureIds],
    allowedSourceRoots: [...binding.allowedSourceRoots],
    excludedPaths: [...binding.excludedPaths],
    issuedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + HOUR).toISOString(),
    hmacKey: 'a'.repeat(64),
    ...overrides,
  };
}

async function persistGrant(fixture, grant, options = {}) {
  const lock = await acquireAutomationLock(fixture.authDir);
  try {
    const previous = await loadGrant(fixture.grantPath).catch((error) => {
      if (error?.code === 'automation_not_configured') return null;
      throw error;
    });
    const revocations = await readRevocations(fixture.authDir, {
      projectId: grant.projectId,
      bindingId: grant.bindingId,
    });
    if (previous && grant.generation > previous.generation && previous.generation > revocations.highWaterGeneration) {
      await revokeAutomationGenerationLocked(fixture.authDir, {
        projectId: previous.projectId,
        bindingId: previous.bindingId,
        grantId: previous.grantId,
        generation: previous.generation,
        reason: 'synthetic test renewal',
      }, { lock });
    }
    const updated = await readRevocations(fixture.authDir, {
      projectId: grant.projectId,
      bindingId: grant.bindingId,
    });
    if (grant.generation === updated.issuedGenerationHighWater + 1) {
      await reserveAutomationGenerationLocked(fixture.authDir, {
        projectId: grant.projectId,
        bindingId: grant.bindingId,
        generation: grant.generation,
      }, { lock });
    }
    return await saveGrant(fixture.grantPath, grant, { ...options, lock });
  } finally {
    await releaseAutomationLock(lock);
  }
}

function makeChanges(overrides = {}) {
  return {
    nodes: [
      {
        id: 'capability:demo',
        kind: 'capability',
        label: 'Demo capability',
        description: 'Synthetic capability for storage tests.',
        status: 'candidate',
        evidenceIds: ['evidence:auto-1'],
      },
      {
        id: 'impl:auto-1',
        kind: 'implementation',
        label: 'Synthetic implementation note',
        status: 'candidate',
        evidenceIds: ['evidence:auto-1'],
      },
    ],
    edges: [{ id: 'edge:auto-1', from: 'capability:demo', kind: 'implemented_by', to: 'impl:auto-1' }],
    evidence: [
      {
        id: 'evidence:auto-1',
        kind: 'implementation',
        claim: 'Synthetic implementation evidence.',
        validation: 'not_run',
        path: 'scripts/a.mjs',
        locator: 'scripts/a.mjs:1',
      },
    ],
    checks: [],
    ...overrides,
  };
}

function makePlan(state, digest, overrides = {}) {
  return {
    projectId: state.project.id,
    operationId: 'operation:maint-1',
    expectedStateVersion: state.stateVersion,
    expectedDigest: digest,
    summary: 'Append synthetic implementation evidence.',
    authorizationRef: 'auto-closeout:grant:auto-maint.1:operation:maint-1',
    changes: makeChanges(),
    ...overrides,
  };
}

function openControl(fixture, overrides = {}) {
  return openAutomationControl({
    binding: fixture.binding,
    authorizationDirectory: fixture.authDir,
    grantPath: fixture.grantPath,
    serviceUrl: fixture.binding.service.serviceUrl,
    statePath: fixture.statePath,
    ...overrides,
  });
}

function frozen(plan) {
  return { plan, payloadDigest: digestValue(plan) };
}

async function cleanup(t, root) {
  t.after(async () => {
    await fsp.rm(root, { recursive: true, force: true });
  });
}

// ---------------------------------------------------------------------------
// Store transaction
// ---------------------------------------------------------------------------

test('one frozen plan commits exactly once and records a receipt', async (t) => {
  const fixture = await makeFixture();
  await cleanup(t, fixture.root);
  const control = await openControl(fixture);
  await persistGrant(fixture, makeGrant(fixture.binding, fixture.buildDigest));
  const store = await openStateStore(fixture.statePath);
  t.after(() => store.close());

  const plan = makePlan(fixture.state, fixture.digest);
  const result = await store.applyAutomationMaintenance(frozen(plan), control.verifiedContext());
  assert.equal(result.ok, true);
  assert.equal(result.replayed, false);
  assert.equal(result.outcome, 'saved');
  assert.equal(result.stateVersion, 2);
  assert.deepEqual([...result.changedNodeIds].sort(), ['capability:demo', 'impl:auto-1']);
  assert.deepEqual(result.addedEdgeIds, ['edge:auto-1']);
  assert.deepEqual(result.addedEvidenceIds, ['evidence:auto-1']);
  assert.equal(result.receipt.operationId, plan.operationId);
  assert.equal(result.receipt.payloadDigest, digestValue(plan));
  assert.equal(result.receipt.authorizationRef, plan.authorizationRef);

  const after = await readState(fixture.statePath);
  assert.equal(after.state.stateVersion, 2);
  assert.equal(after.state.mapUpdates.length, 1);
  assert.equal(after.state.mapUpdates[0].operationId, plan.operationId);
  assert.equal(after.state.mapUpdates[0].payloadDigest, digestValue(plan));

  const ledger = await control.readOperationLedger(plan.operationId);
  assert.deepEqual(
    ledger.map((entry) => entry.kind),
    ['allowed_attempt', 'receipt'],
  );
  assert.equal(ledger[1].commitStatus, result.commitStatus);

  const described = await store.describeAutomationOperation(plan.operationId);
  assert.equal(described.committed, true);
  assert.equal(described.mapUpdateId, result.mapUpdateId);
});

test('an exact retry returns the original receipt without a new version', async (t) => {
  const fixture = await makeFixture();
  await cleanup(t, fixture.root);
  const control = await openControl(fixture);
  await persistGrant(fixture, makeGrant(fixture.binding, fixture.buildDigest));
  const store = await openStateStore(fixture.statePath);
  t.after(() => store.close());

  const plan = makePlan(fixture.state, fixture.digest);
  const first = await store.applyAutomationMaintenance(frozen(plan), control.verifiedContext());
  const bytesAfterFirst = (await readState(fixture.statePath)).bytes;

  // No live grant is needed for a replay: the committed record is the proof.
  await fsp.rm(fixture.grantPath);
  const second = await store.applyAutomationMaintenance(frozen(plan), control.verifiedContext());
  assert.equal(second.replayed, true);
  assert.equal(second.commitStatus, 'verified_existing_record');
  assert.equal(second.mapUpdateId, first.mapUpdateId);
  assert.equal(second.stateVersion, first.stateVersion);
  assert.deepEqual(second.receipt, first.receipt);

  const after = await readState(fixture.statePath);
  assert.equal(after.state.stateVersion, 2);
  assert.equal(after.state.mapUpdates.length, 1);
  assert.deepEqual(after.bytes, bytesAfterFirst);
});

test('reusing an operationId with different content is a conflict, not a second write', async (t) => {
  const fixture = await makeFixture();
  await cleanup(t, fixture.root);
  const control = await openControl(fixture);
  await persistGrant(fixture, makeGrant(fixture.binding, fixture.buildDigest));
  const store = await openStateStore(fixture.statePath);
  t.after(() => store.close());

  const plan = makePlan(fixture.state, fixture.digest);
  await store.applyAutomationMaintenance(frozen(plan), control.verifiedContext());

  const different = makePlan(fixture.state, fixture.digest, { summary: 'Different content.' });
  await expectReject(
    () => store.applyAutomationMaintenance(frozen(different), control.verifiedContext()),
    'automation_plan_conflict',
  );
  const after = await readState(fixture.statePath);
  assert.equal(after.state.stateVersion, 2);
  assert.equal(after.state.mapUpdates.length, 1);
});

test('a stale expected version is refused by the CAS check', async (t) => {
  const fixture = await makeFixture();
  await cleanup(t, fixture.root);
  const control = await openControl(fixture);
  await persistGrant(fixture, makeGrant(fixture.binding, fixture.buildDigest));
  const store = await openStateStore(fixture.statePath);
  t.after(() => store.close());

  // A stale plan must still be structurally valid: commit one plan to reach
  // version 2, then submit a second plan that still expects version 1 with the
  // original digest. The CAS check refuses it before anything is written.
  const first = makePlan(fixture.state, fixture.digest, { operationId: 'operation:maint-pre' });
  const committed = await store.applyAutomationMaintenance(frozen(first), control.verifiedContext());
  assert.equal(committed.stateVersion, 2);

  const stale = makePlan(fixture.state, fixture.digest, {
    operationId: 'operation:maint-stale',
    expectedStateVersion: fixture.state.stateVersion,
  });
  await expectReject(
    () => store.applyAutomationMaintenance(frozen(stale), control.verifiedContext()),
    'automation_stale_plan',
  );
  const after = await readState(fixture.statePath);
  assert.equal(after.state.stateVersion, 2);
});

test('expired, revoked or mismatched grants block the commit before any write', async (t) => {
  const fixture = await makeFixture();
  await cleanup(t, fixture.root);
  const control = await openControl(fixture);
  const store = await openStateStore(fixture.statePath);
  t.after(() => store.close());
  const plan = makePlan(fixture.state, fixture.digest);

  const valid = makeGrant(fixture.binding, fixture.buildDigest);
  const variants = [
    [
      'automation_binding_mismatch',
      { ...valid, allowedFeatureIds: [...valid.allowedFeatureIds, 'goal:other'] },
    ],
    ['automation_binding_mismatch', { ...valid, projectId: 'project:other' }],
    ['automation_checkout_mismatch', { ...valid, checkoutKey: 'other' }],
    ['automation_service_mismatch', { ...valid, serviceId: 'service:other' }],
    ['automation_policy_mismatch', { ...valid, policyDigest: SHA('b') }],
    ['automation_build_mismatch', { ...valid, buildDigest: SHA('b') }],
    [
      'automation_expired',
      {
        ...valid,
        issuedAt: new Date(Date.now() - 2 * HOUR).toISOString(),
        expiresAt: new Date(Date.now() - HOUR).toISOString(),
      },
    ],
  ];
  for (const [code, grant] of variants) {
    await saveGrant(fixture.grantPath, grant, { replace: true });
    await expectReject(
      () => store.applyAutomationMaintenance(frozen(plan), control.verifiedContext()),
      code,
    );
  }
  await persistGrant(fixture, valid, { replace: true });
  await writeRevocation(fixture.authDir, {
    projectId: fixture.binding.projectId,
    bindingId: fixture.binding.bindingId,
    grantId: valid.grantId,
    generation: valid.generation,
  });
  await expectReject(
    () => store.applyAutomationMaintenance(frozen(plan), control.verifiedContext()),
    'automation_revoked',
  );

  const after = await readState(fixture.statePath);
  assert.equal(after.state.stateVersion, 1);
  assert.equal(after.state.mapUpdates, undefined);
});

test('a ledger write failure during the allowed attempt stops the commit', async (t) => {
  const fixture = await makeFixture();
  await cleanup(t, fixture.root);
  await persistGrant(fixture, makeGrant(fixture.binding, fixture.buildDigest));
  const control = await openControl(fixture, {
    io: {
      async open(filename, ...args) {
        if (path.basename(filename) === 'operations.jsonl') {
          const error = new Error('ledger unavailable');
          error.code = 'EACCES';
          throw error;
        }
        return fsp.open(filename, ...args);
      },
    },
  });
  const store = await openStateStore(fixture.statePath);
  t.after(() => store.close());

  const plan = makePlan(fixture.state, fixture.digest);
  await expectReject(
    () => store.applyAutomationMaintenance(frozen(plan), control.verifiedContext()),
    'automation_ledger_write_failed',
  );
  const after = await readState(fixture.statePath);
  assert.equal(after.state.stateVersion, 1);
  assert.equal(after.state.mapUpdates, undefined);
});

test('a receipt ledger failure after commit is reported without claiming a recorded receipt', async (t) => {
  const fixture = await makeFixture();
  await cleanup(t, fixture.root);
  await persistGrant(fixture, makeGrant(fixture.binding, fixture.buildDigest));
  let ledgerOpens = 0;
  const control = await openControl(fixture, {
    io: {
      async open(filename, ...args) {
        if (path.basename(filename) === 'operations.jsonl' && ++ledgerOpens === 2) {
          const error = new Error('receipt ledger unavailable');
          error.code = 'EACCES';
          throw error;
        }
        return fsp.open(filename, ...args);
      },
    },
  });
  const store = await openStateStore(fixture.statePath);
  t.after(() => store.close());

  const plan = makePlan(fixture.state, fixture.digest);
  const result = await store.applyAutomationMaintenance(frozen(plan), control.verifiedContext());
  assert.equal(result.ok, true);
  assert.equal(result.outcome, 'saved');
  assert.equal(result.receiptRecorded, false);
  assert.equal(result.receiptError.code, 'automation_ledger_write_failed');
  assert.equal(result.authorizationLockReleased, true);
  assert.equal((await readState(fixture.statePath)).state.stateVersion, 2);
  assert.deepEqual(
    (await control.readOperationLedger(plan.operationId)).map((entry) => entry.kind),
    ['allowed_attempt'],
  );
  const status = await control.describe(plan.operationId, store);
  assert.equal(status.committed, true);
  assert.equal(status.ledger.some((entry) => entry.kind === 'receipt'), false);
});

test('a failed authorization-lock release is explicit even when commit and receipt are verified', async (t) => {
  const fixture = await makeFixture();
  await cleanup(t, fixture.root);
  await persistGrant(fixture, makeGrant(fixture.binding, fixture.buildDigest));
  const control = await openControl(fixture, {
    io: {
      async unlink(filename) {
        if (path.basename(filename) === 'automation.lock') {
          const error = new Error('simulated authorization lock release failure');
          error.code = 'EACCES';
          throw error;
        }
        return fsp.unlink(filename);
      },
    },
  });
  const store = await openStateStore(fixture.statePath);
  t.after(() => store.close());

  const plan = makePlan(fixture.state, fixture.digest);
  const result = await store.applyAutomationMaintenance(frozen(plan), control.verifiedContext());
  assert.equal(result.ok, true);
  assert.equal(result.receiptRecorded, true);
  assert.equal(result.authorizationLockReleased, false);
  assert.equal((await readState(fixture.statePath)).state.stateVersion, 2);
  const lock = JSON.parse(await fsp.readFile(path.join(fixture.authDir, 'automation.lock'), 'utf8'));
  assert.equal(typeof lock.token, 'string');
});

test('a held authorization lock refuses the write without committing', async (t) => {
  const fixture = await makeFixture();
  await cleanup(t, fixture.root);
  const control = await openControl(fixture);
  await persistGrant(fixture, makeGrant(fixture.binding, fixture.buildDigest));
  const store = await openStateStore(fixture.statePath);
  t.after(() => store.close());

  const held = await acquireAutomationLock(fixture.authDir);
  t.after(() => releaseAutomationLock(held));
  const plan = makePlan(fixture.state, fixture.digest);
  await expectReject(
    () => store.applyAutomationMaintenance(frozen(plan), control.verifiedContext()),
    'automation_lock_held',
  );
  const after = await readState(fixture.statePath);
  assert.equal(after.state.stateVersion, 1);
});

test('a renewal does not rewrite the frozen plan or its authorization reference', async (t) => {
  const fixture = await makeFixture();
  await cleanup(t, fixture.root);
  const control = await openControl(fixture);
  const store = await openStateStore(fixture.statePath);
  t.after(() => store.close());

  const first = makeGrant(fixture.binding, fixture.buildDigest);
  await persistGrant(fixture, first);
  const plan = makePlan(fixture.state, fixture.digest);
  const payloadDigest = digestValue(plan);

  await persistGrant(fixture, { ...first, generation: 2, hmacKey: 'c'.repeat(64) }, { replace: true });
  const result = await store.applyAutomationMaintenance(
    { plan, payloadDigest },
    control.verifiedContext(),
  );
  assert.equal(result.replayed, false);
  assert.equal(result.payloadDigest, payloadDigest);

  const after = await readState(fixture.statePath);
  assert.equal(after.state.mapUpdates[0].authorizationRef, plan.authorizationRef);
  assert.equal(after.state.mapUpdates[0].payloadDigest, payloadDigest);
  assert.equal(after.state.mapUpdates[0].summary, plan.summary);
});

test('a post-rename readback failure leaves the store read-only', async (t) => {
  const fixture = await makeFixture();
  await cleanup(t, fixture.root);
  const control = await openControl(fixture);
  await persistGrant(fixture, makeGrant(fixture.binding, fixture.buildDigest));
  const store = await openStateStore(fixture.statePath, {
    hooks: {
      async afterRename({ statePath }) {
        await fsp.writeFile(statePath, '{"rewritten":true}\n', 'utf8');
      },
    },
  });
  t.after(() => store.close());

  const plan = makePlan(fixture.state, fixture.digest);
  await expectReject(
    () => store.applyAutomationMaintenance(frozen(plan), control.verifiedContext()),
    'write_unverified',
  );
  const snapshot = store.getSnapshot();
  assert.equal(snapshot.writable, false);
  assert.equal(snapshot.readOnlyReason, 'write_unverified');
});

test('an undeterminable rename is commit_unknown and the store stops writing', async (t) => {
  const fixture = await makeFixture();
  await cleanup(t, fixture.root);
  const control = await openControl(fixture);
  await persistGrant(fixture, makeGrant(fixture.binding, fixture.buildDigest));
  const store = await openStateStore(fixture.statePath, {
    fs: {
      async rename(from, to) {
        if (to === fixture.statePath) {
          await fsp.writeFile(to, '{"corrupt":true}\n', 'utf8');
          const error = new Error('simulated rename failure');
          error.code = 'EIO';
          throw error;
        }
        return fsp.rename(from, to);
      },
    },
  });
  t.after(() => store.close());

  const plan = makePlan(fixture.state, fixture.digest);
  await expectReject(
    () => store.applyAutomationMaintenance(frozen(plan), control.verifiedContext()),
    'commit_unknown',
  );
  const snapshot = store.getSnapshot();
  assert.equal(snapshot.writable, false);
  assert.equal(snapshot.readOnlyReason, 'commit_unknown');
});

test('a failing renderer keeps the commit and reports saved_view_pending', async (t) => {
  const fixture = await makeFixture();
  await cleanup(t, fixture.root);
  const control = await openControl(fixture);
  await persistGrant(fixture, makeGrant(fixture.binding, fixture.buildDigest));
  const store = await openStateStore(fixture.statePath, {
    renderViews: () => {
      const error = new Error('render boom');
      error.code = 'render_boom';
      throw error;
    },
  });
  t.after(() => store.close());

  const plan = makePlan(fixture.state, fixture.digest);
  const result = await store.applyAutomationMaintenance(frozen(plan), control.verifiedContext());
  assert.equal(result.outcome, 'saved_view_pending');
  assert.equal(result.viewStatus.status, 'pending');
  assert.equal(result.receiptRecorded, true);
  const after = await readState(fixture.statePath);
  assert.equal(after.state.stateVersion, 2);
});

test('describeAutomationOperation never writes or requires a grant', async (t) => {
  const fixture = await makeFixture();
  await cleanup(t, fixture.root);
  const store = await openStateStore(fixture.statePath);
  t.after(() => store.close());
  const before = await readState(fixture.statePath);

  const missing = await store.describeAutomationOperation('operation:never-ran');
  assert.equal(missing.committed, false);
  assert.equal(missing.mapUpdateId, null);
  await expectReject(
    () => store.describeAutomationOperation('not-an-operation'),
    'invalid_request',
  );
  const after = await readState(fixture.statePath);
  assert.deepEqual(after.bytes, before.bytes);
});

test('describeAutomationOperation fails unavailable rather than guessing when disk state is unreadable', async (t) => {
  const fixture = await makeFixture();
  await cleanup(t, fixture.root);
  const store = await openStateStore(fixture.statePath);
  t.after(() => store.close());
  await fsp.writeFile(fixture.statePath, '{broken', 'utf8');
  await expectReject(() => store.describeAutomationOperation('operation:unknown'), 'automation_status_unavailable');
});

// ---------------------------------------------------------------------------
// HTTP routes
// ---------------------------------------------------------------------------

async function startAutomationService(t, run) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const port = await findFreePort();
    const fixture = await makeFixture({ servicePort: port });
    await cleanup(t, fixture.root);
    const grant = makeGrant(fixture.binding, fixture.buildDigest);
    await persistGrant(fixture, grant);
    let service;
    try {
      service = await startReviewService(fixture.statePath, {
        port,
        logger: silentLogger,
        automationAuthorization: {
          binding: fixture.binding,
          authorizationDirectory: fixture.authDir,
          grantPath: fixture.grantPath,
        },
      });
    } catch (error) {
      if (error?.code === 'port_unavailable') continue;
      throw error;
    }
    t.after(() => service.close());
    return run({ fixture, grant, service, port });
  }
  throw new Error('could not bind a free loopback port for the automation service');
}

function sign(grant, fields) {
  return automationSignature(grant, {
    method: fields.method,
    route: fields.route,
    projectId: grant.projectId,
    checkoutKey: grant.checkoutKey,
    operationId: fields.operationId,
    payloadDigest: fields.payloadDigest,
    timestamp: fields.timestamp,
    nonce: fields.nonce,
  });
}

function previewRequest(fixture, overrides = {}) {
  const body = {
    projectId: fixture.state.project.id,
    operationId: 'operation:http-1',
    expectedStateVersion: fixture.state.stateVersion,
    expectedDigest: fixture.digest,
    summary: 'Append synthetic implementation evidence.',
    changes: makeChanges(),
    ...overrides,
  };
  body.payloadDigest = previewPayloadDigest(body);
  return body;
}

async function postJson(port, route, body, headers = {}) {
  return httpJson(port, route, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

test('no automation route is mounted without the explicit startup option', async (t) => {
  const fixture = await makeFixture();
  await cleanup(t, fixture.root);
  const service = await startReviewService(fixture.statePath, {
    port: 0,
    logger: silentLogger,
  });
  t.after(() => service.close());

  assert.equal((await httpJson(service.port, '/api/health')).status, 200);
  const preview = await postJson(service.port, AUTOMATION_ROUTES.preview, {});
  assert.equal(preview.status, 404);
  assert.equal(preview.json.code, 'not_found');
  const status = await httpJson(
    service.port,
    `${AUTOMATION_ROUTES.status}?operationId=operation%3Anope&timestamp=x&nonce=nonce-0001`,
  );
  assert.equal(status.status, 404);
});

test('preview, apply, exact retry and status over HTTP', async (t) => {
  await startAutomationService(t, async ({ fixture, grant, service, port }) => {
    const before = await readState(fixture.statePath);
    const body = previewRequest(fixture);
    const previewTimestamp = new Date().toISOString();
    const previewNonce = 'nonce-http-preview-1';
    const previewSignature = sign(grant, {
      method: 'POST',
      route: AUTOMATION_ROUTES.preview,
      operationId: body.operationId,
      payloadDigest: body.payloadDigest,
      timestamp: previewTimestamp,
      nonce: previewNonce,
    });
    const preview = await postJson(
      port,
      AUTOMATION_ROUTES.preview,
      { ...body, timestamp: previewTimestamp, nonce: previewNonce },
      { [AUTOMATION_SIGNATURE_HEADER]: previewSignature },
    );
    assert.equal(preview.status, 200, preview.text);
    assert.equal(preview.json.ok, true);
    assert.equal(preview.json.operationId, body.operationId);
    // The signed digest covers the request content; the response returns the
    // frozen plan digest (§15), which is what apply must send back.
    assert.equal(body.payloadDigest, previewPayloadDigest(body));
    assert.equal(preview.json.payloadDigest, digestValue(preview.json.plan));
    assert.equal(
      preview.json.plan.authorizationRef,
      `auto-closeout:${grant.grantId}:${body.operationId}`,
    );
    assert.equal(preview.json.currentStateVersion, 1);

    // Preview must not touch the main state.
    const afterPreview = await readState(fixture.statePath);
    assert.deepEqual(afterPreview.bytes, before.bytes);

    const applyBody = {
      projectId: fixture.state.project.id,
      operationId: body.operationId,
      payloadDigest: preview.json.payloadDigest,
      timestamp: new Date().toISOString(),
      nonce: 'nonce-http-apply-01',
    };
    const applySignature = sign(grant, {
      method: 'POST',
      route: AUTOMATION_ROUTES.apply,
      operationId: applyBody.operationId,
      payloadDigest: applyBody.payloadDigest,
      timestamp: applyBody.timestamp,
      nonce: applyBody.nonce,
    });
    const applied = await postJson(port, AUTOMATION_ROUTES.apply, applyBody, {
      [AUTOMATION_SIGNATURE_HEADER]: applySignature,
    });
    assert.equal(applied.status, 200, applied.text);
    assert.equal(applied.json.ok, true);
    assert.equal(applied.json.replayed, false);
    assert.equal(applied.json.stateVersion, 2);
    assert.equal(applied.json.receipt.operationId, body.operationId);

    const retryBody = { ...applyBody, timestamp: new Date().toISOString(), nonce: 'nonce-http-apply-02' };
    const retrySignature = sign(grant, {
      method: 'POST',
      route: AUTOMATION_ROUTES.apply,
      operationId: retryBody.operationId,
      payloadDigest: retryBody.payloadDigest,
      timestamp: retryBody.timestamp,
      nonce: retryBody.nonce,
    });
    const retried = await postJson(port, AUTOMATION_ROUTES.apply, retryBody, {
      [AUTOMATION_SIGNATURE_HEADER]: retrySignature,
    });
    assert.equal(retried.status, 200, retried.text);
    assert.equal(retried.json.replayed, true);
    assert.equal(retried.json.mapUpdateId, applied.json.mapUpdateId);
    assert.equal(retried.json.stateVersion, 2);

    const expiredGrant = {
      ...grant,
      issuedAt: new Date(Date.now() - 2 * HOUR).toISOString(),
      expiresAt: new Date(Date.now() - HOUR).toISOString(),
    };
    await persistGrant(fixture, expiredGrant, { replace: true });
    const retryAfterExpiry = {
      ...retryBody,
      timestamp: new Date().toISOString(),
      nonce: 'nonce-http-apply-expired-replay',
    };
    const retryAfterExpirySignature = sign(expiredGrant, {
      method: 'POST',
      route: AUTOMATION_ROUTES.apply,
      operationId: retryAfterExpiry.operationId,
      payloadDigest: retryAfterExpiry.payloadDigest,
      timestamp: retryAfterExpiry.timestamp,
      nonce: retryAfterExpiry.nonce,
    });
    const replayAfterExpiry = await postJson(port, AUTOMATION_ROUTES.apply, retryAfterExpiry, {
      [AUTOMATION_SIGNATURE_HEADER]: retryAfterExpirySignature,
    });
    assert.equal(replayAfterExpiry.status, 200, replayAfterExpiry.text);
    assert.equal(replayAfterExpiry.json.replayed, true);
    assert.equal(replayAfterExpiry.json.mapUpdateId, applied.json.mapUpdateId);

    await writeRevocation(fixture.authDir, {
      projectId: grant.projectId,
      bindingId: grant.bindingId,
      grantId: grant.grantId,
      generation: grant.generation,
      reason: 'synthetic retry-after-revocation test',
    });
    const retryAfterRevocation = {
      ...retryBody,
      timestamp: new Date().toISOString(),
      nonce: 'nonce-http-apply-revoked-replay',
    };
    const retryAfterRevocationSignature = sign(expiredGrant, {
      method: 'POST',
      route: AUTOMATION_ROUTES.apply,
      operationId: retryAfterRevocation.operationId,
      payloadDigest: retryAfterRevocation.payloadDigest,
      timestamp: retryAfterRevocation.timestamp,
      nonce: retryAfterRevocation.nonce,
    });
    const replayAfterRevocation = await postJson(port, AUTOMATION_ROUTES.apply, retryAfterRevocation, {
      [AUTOMATION_SIGNATURE_HEADER]: retryAfterRevocationSignature,
    });
    assert.equal(replayAfterRevocation.status, 200, replayAfterRevocation.text);
    assert.equal(replayAfterRevocation.json.replayed, true);
    assert.equal(replayAfterRevocation.json.mapUpdateId, applied.json.mapUpdateId);

    const statusTimestamp = new Date().toISOString();
    const statusNonce = 'nonce-http-status-1';
    const statusDigest = statusPayloadDigest(body.operationId);
    const statusSignature = sign(grant, {
      method: 'GET',
      route: AUTOMATION_ROUTES.status,
      operationId: body.operationId,
      payloadDigest: statusDigest,
      timestamp: statusTimestamp,
      nonce: statusNonce,
    });
    const query = new URLSearchParams({
      operationId: body.operationId,
      timestamp: statusTimestamp,
      nonce: statusNonce,
    });
    const status = await httpJson(port, `${AUTOMATION_ROUTES.status}?${query}`, {
      headers: { [AUTOMATION_SIGNATURE_HEADER]: statusSignature },
    });
    assert.equal(status.status, 200, status.text);
    assert.equal(status.json.committed, true);
    assert.equal(status.json.mapUpdateId, applied.json.mapUpdateId);
    assert.ok(Array.isArray(status.json.ledger));
    assert.equal(
      status.json.ledger.some((entry) => entry.kind === 'receipt'),
      true,
    );

    await fsp.rm(fixture.grantPath);
    const missingGrantRetry = {
      ...retryBody,
      timestamp: new Date().toISOString(),
      nonce: 'nonce-http-apply-missing-grant',
    };
    const missingGrantSignature = sign(expiredGrant, {
      method: 'POST',
      route: AUTOMATION_ROUTES.apply,
      operationId: missingGrantRetry.operationId,
      payloadDigest: missingGrantRetry.payloadDigest,
      timestamp: missingGrantRetry.timestamp,
      nonce: missingGrantRetry.nonce,
    });
    const missingGrantReplay = await postJson(port, AUTOMATION_ROUTES.apply, missingGrantRetry, {
      [AUTOMATION_SIGNATURE_HEADER]: missingGrantSignature,
    });
    assert.equal(missingGrantReplay.status, 503, missingGrantReplay.text);
    assert.equal(missingGrantReplay.json.code, 'automation_not_configured');

    const after = await readState(fixture.statePath);
    assert.equal(after.state.stateVersion, 2);
  });
});

test('a bad signature, a stale timestamp and a replayed nonce are rejected', async (t) => {
  await startAutomationService(t, async ({ fixture, grant, service, port }) => {
    const body = previewRequest(fixture);
    const timestamp = new Date().toISOString();
    const nonce = 'nonce-http-bad-001';
    const validSignature = sign(grant, {
      method: 'POST',
      route: AUTOMATION_ROUTES.preview,
      operationId: body.operationId,
      payloadDigest: body.payloadDigest,
      timestamp,
      nonce,
    });
    const foreignKey = 'b'.repeat(64);
    const badSignature = sign({ ...grant, hmacKey: foreignKey }, {
      method: 'POST',
      route: AUTOMATION_ROUTES.preview,
      operationId: body.operationId,
      payloadDigest: body.payloadDigest,
      timestamp,
      nonce,
    });
    const bad = await postJson(
      port,
      AUTOMATION_ROUTES.preview,
      { ...body, timestamp, nonce },
      { [AUTOMATION_SIGNATURE_HEADER]: badSignature },
    );
    assert.equal(bad.status, 401);
    assert.equal(bad.json.code, 'automation_bad_signature');

    const staleTimestamp = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const staleSignature = sign(grant, {
      method: 'POST',
      route: AUTOMATION_ROUTES.preview,
      operationId: body.operationId,
      payloadDigest: body.payloadDigest,
      timestamp: staleTimestamp,
      nonce: 'nonce-http-stale-1',
    });
    const stale = await postJson(
      port,
      AUTOMATION_ROUTES.preview,
      { ...body, timestamp: staleTimestamp, nonce: 'nonce-http-stale-1' },
      { [AUTOMATION_SIGNATURE_HEADER]: staleSignature },
    );
    assert.equal(stale.status, 401);
    assert.equal(stale.json.code, 'automation_timestamp_invalid');

    const accepted = await postJson(
      port,
      AUTOMATION_ROUTES.preview,
      { ...body, timestamp, nonce },
      { [AUTOMATION_SIGNATURE_HEADER]: validSignature },
    );
    assert.equal(accepted.status, 200, accepted.text);
    const replay = await postJson(
      port,
      AUTOMATION_ROUTES.preview,
      { ...body, timestamp, nonce },
      { [AUTOMATION_SIGNATURE_HEADER]: validSignature },
    );
    assert.equal(replay.status, 409);
    assert.equal(replay.json.code, 'automation_replay');

    // The nonce ledger is shared with apply, so a preview nonce cannot be
    // reused on the apply route either.
    const applyBody = {
      projectId: fixture.state.project.id,
      operationId: body.operationId,
      payloadDigest: accepted.json.payloadDigest,
      timestamp,
      nonce,
    };
    const applySignature = sign(grant, {
      method: 'POST',
      route: AUTOMATION_ROUTES.apply,
      operationId: applyBody.operationId,
      payloadDigest: applyBody.payloadDigest,
      timestamp,
      nonce,
    });
    const reused = await postJson(port, AUTOMATION_ROUTES.apply, applyBody, {
      [AUTOMATION_SIGNATURE_HEADER]: applySignature,
    });
    assert.equal(reused.status, 409);
    assert.equal(reused.json.code, 'automation_replay');
  });
});

test('concurrent previews with one nonce allow at most one write of the nonce', async (t) => {
  await startAutomationService(t, async ({ fixture, grant, service, port }) => {
    const body = previewRequest(fixture);
    const timestamp = new Date().toISOString();
    const nonce = 'nonce-http-race-01';
    const signature = sign(grant, {
      method: 'POST',
      route: AUTOMATION_ROUTES.preview,
      operationId: body.operationId,
      payloadDigest: body.payloadDigest,
      timestamp,
      nonce,
    });
    const request = () =>
      postJson(
        port,
        AUTOMATION_ROUTES.preview,
        { ...body, timestamp, nonce },
        { [AUTOMATION_SIGNATURE_HEADER]: signature },
      );
    const results = await Promise.all([request(), request()]);
    const ok = results.filter((result) => result.status === 200).length;
    assert.ok(ok <= 1, `expected at most one accepted request, got ${ok}`);
    for (const result of results) {
      assert.ok(
        [200, 409, 503].includes(result.status),
        `unexpected status ${result.status}: ${result.text}`,
      );
    }
    const after = await readState(fixture.statePath);
    assert.equal(after.state.stateVersion, 1);
  });
});

test('a revoked grant denies the write but status history stays readable', async (t) => {
  await startAutomationService(t, async ({ fixture, grant, service, port }) => {
    const body = previewRequest(fixture);
    const timestamp = new Date().toISOString();
    const nonce = 'nonce-http-revoke-p';
    const signature = sign(grant, {
      method: 'POST',
      route: AUTOMATION_ROUTES.preview,
      operationId: body.operationId,
      payloadDigest: body.payloadDigest,
      timestamp,
      nonce,
    });
    const preview = await postJson(
      port,
      AUTOMATION_ROUTES.preview,
      { ...body, timestamp, nonce },
      { [AUTOMATION_SIGNATURE_HEADER]: signature },
    );
    assert.equal(preview.status, 200, preview.text);

    await writeRevocation(fixture.authDir, {
      projectId: grant.projectId,
      bindingId: grant.bindingId,
      grantId: grant.grantId,
      generation: grant.generation,
    });

    const applyBody = {
      projectId: grant.projectId,
      operationId: body.operationId,
      payloadDigest: preview.json.payloadDigest,
      timestamp: new Date().toISOString(),
      nonce: 'nonce-http-revoke-a',
    };
    const applySignature = sign(grant, {
      method: 'POST',
      route: AUTOMATION_ROUTES.apply,
      operationId: applyBody.operationId,
      payloadDigest: applyBody.payloadDigest,
      timestamp: applyBody.timestamp,
      nonce: applyBody.nonce,
    });
    const denied = await postJson(port, AUTOMATION_ROUTES.apply, applyBody, {
      [AUTOMATION_SIGNATURE_HEADER]: applySignature,
    });
    assert.equal(denied.status, 403, denied.text);
    assert.equal(denied.json.code, 'automation_revoked');

    const statusTimestamp = new Date().toISOString();
    const statusNonce = 'nonce-http-revoke-s';
    const statusSignature = sign(grant, {
      method: 'GET',
      route: AUTOMATION_ROUTES.status,
      operationId: body.operationId,
      payloadDigest: statusPayloadDigest(body.operationId),
      timestamp: statusTimestamp,
      nonce: statusNonce,
    });
    const query = new URLSearchParams({
      operationId: body.operationId,
      timestamp: statusTimestamp,
      nonce: statusNonce,
    });
    const status = await httpJson(port, `${AUTOMATION_ROUTES.status}?${query}`, {
      headers: { [AUTOMATION_SIGNATURE_HEADER]: statusSignature },
    });
    assert.equal(status.status, 200, status.text);
    assert.equal(status.json.committed, false);

    const after = await readState(fixture.statePath);
    assert.equal(after.state.stateVersion, 1);
  });
});

test('an expired grant denies the write but status history stays readable', async (t) => {
  await startAutomationService(t, async ({ fixture, grant, service, port }) => {
    const body = previewRequest(fixture);
    const timestamp = new Date().toISOString();
    const nonce = 'nonce-http-expire-p';
    const signature = sign(grant, {
      method: 'POST',
      route: AUTOMATION_ROUTES.preview,
      operationId: body.operationId,
      payloadDigest: body.payloadDigest,
      timestamp,
      nonce,
    });
    const preview = await postJson(
      port,
      AUTOMATION_ROUTES.preview,
      { ...body, timestamp, nonce },
      { [AUTOMATION_SIGNATURE_HEADER]: signature },
    );
    assert.equal(preview.status, 200, preview.text);

    const expired = {
      ...grant,
      issuedAt: new Date(Date.now() - 2 * HOUR).toISOString(),
      expiresAt: new Date(Date.now() - HOUR).toISOString(),
    };
    await persistGrant(fixture, expired, { replace: true });

    const applyBody = {
      projectId: grant.projectId,
      operationId: body.operationId,
      payloadDigest: preview.json.payloadDigest,
      timestamp: new Date().toISOString(),
      nonce: 'nonce-http-expire-a',
    };
    const applySignature = sign(expired, {
      method: 'POST',
      route: AUTOMATION_ROUTES.apply,
      operationId: applyBody.operationId,
      payloadDigest: applyBody.payloadDigest,
      timestamp: applyBody.timestamp,
      nonce: applyBody.nonce,
    });
    const denied = await postJson(port, AUTOMATION_ROUTES.apply, applyBody, {
      [AUTOMATION_SIGNATURE_HEADER]: applySignature,
    });
    assert.equal(denied.status, 403, denied.text);
    assert.equal(denied.json.code, 'automation_expired');

    const statusTimestamp = new Date().toISOString();
    const statusNonce = 'nonce-http-expire-s';
    const statusSignature = sign(expired, {
      method: 'GET',
      route: AUTOMATION_ROUTES.status,
      operationId: body.operationId,
      payloadDigest: statusPayloadDigest(body.operationId),
      timestamp: statusTimestamp,
      nonce: statusNonce,
    });
    const query = new URLSearchParams({
      operationId: body.operationId,
      timestamp: statusTimestamp,
      nonce: statusNonce,
    });
    const status = await httpJson(port, `${AUTOMATION_ROUTES.status}?${query}`, {
      headers: { [AUTOMATION_SIGNATURE_HEADER]: statusSignature },
    });
    assert.equal(status.status, 200, status.text);
    assert.equal(status.json.committed, false);

    const after = await readState(fixture.statePath);
    assert.equal(after.state.stateVersion, 1);
  });
});

test('status requires its own signature and never accepts the human session', async (t) => {
  await startAutomationService(t, async ({ fixture, grant, service, port }) => {
    const session = await getPageSession(service);
    assert.equal(session.status, 200);

    const timestamp = new Date().toISOString();
    const nonce = 'nonce-http-sep-001';
    const query = new URLSearchParams({
      operationId: 'operation:http-1',
      timestamp,
      nonce,
    });
    const missing = await httpJson(port, `${AUTOMATION_ROUTES.status}?${query}`, {
      headers: { cookie: session.cookieHeader },
    });
    assert.equal(missing.status, 401);
    assert.equal(missing.json.code, 'automation_bad_signature');

    const wrongKey = 'd'.repeat(64);
    const wrongSignature = sign({ ...grant, hmacKey: wrongKey }, {
      method: 'GET',
      route: AUTOMATION_ROUTES.status,
      operationId: 'operation:http-1',
      payloadDigest: statusPayloadDigest('operation:http-1'),
      timestamp,
      nonce,
    });
    const wrong = await httpJson(port, `${AUTOMATION_ROUTES.status}?${query}`, {
      headers: { cookie: session.cookieHeader, [AUTOMATION_SIGNATURE_HEADER]: wrongSignature },
    });
    assert.equal(wrong.status, 401);
    assert.equal(wrong.json.code, 'automation_bad_signature');

    const humanWithoutCookie = await httpJson(port, '/api/state');
    assert.equal(humanWithoutCookie.status, 403);
    assert.equal(humanWithoutCookie.json.code, 'no_session');
    const humanWithCookie = await httpJson(port, '/api/state', {
      headers: { cookie: session.cookieHeader },
    });
    assert.equal(humanWithCookie.status, 200);
    assert.equal(humanWithCookie.json.currentStateVersion, 1);
  });
});

test('the automation routes ignore the human cookie and action header', async (t) => {
  await startAutomationService(t, async ({ fixture, grant, service, port }) => {
    const session = await getPageSession(service);
    const body = previewRequest(fixture);
    const timestamp = new Date().toISOString();
    const nonce = 'nonce-http-human1';
    const unsigned = await postJson(
      port,
      AUTOMATION_ROUTES.preview,
      { ...body, timestamp, nonce },
      { cookie: session.cookieHeader, 'x-review-action': '1' },
    );
    assert.equal(unsigned.status, 401);
    assert.equal(unsigned.json.code, 'automation_bad_signature');
  });
});

test('an automation binding that does not match the actual origin fails startup and frees the port', async (t) => {
  const port = await findFreePort();
  const fixture = await makeFixture({ servicePort: port + 1 });
  await cleanup(t, fixture.root);
  const grant = makeGrant(fixture.binding, fixture.buildDigest);
  await persistGrant(fixture, grant);

  await expectReject(
    () =>
      startReviewService(fixture.statePath, {
        port,
        logger: silentLogger,
        automationAuthorization: {
          binding: fixture.binding,
          authorizationDirectory: fixture.authDir,
          grantPath: fixture.grantPath,
        },
      }),
    'automation_service_mismatch',
  );

  await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => server.close(resolve));
  });
});

test('a binding without allowedFeatureIds fails startup', async (t) => {
  const port = await findFreePort();
  const fixture = await makeFixture({ servicePort: port });
  await cleanup(t, fixture.root);
  const binding = { ...fixture.binding, allowedFeatureIds: [] };
  // A grant cannot even be created for a binding with an empty allowlist, so no
  // grant file is written: startup must fail on the binding itself and never
  // mount a write route.

  await expectReject(
    () =>
      startReviewService(fixture.statePath, {
        port,
        logger: silentLogger,
        automationAuthorization: {
          binding,
          authorizationDirectory: fixture.authDir,
          grantPath: fixture.grantPath,
        },
      }),
    'automation_policy_mismatch',
  );
});

test('authorization CLI requires a scope-bound confirmation and validates renew/revoke generations', async (t) => {
  const fixture = await makeFixture();
  await cleanup(t, fixture.root);
  const originalStateBytes = await fsp.readFile(fixture.statePath);
  const sourceRoot = path.join(fixture.productRoot, 'scripts');
  await fsp.mkdir(sourceRoot, { recursive: true });
  await fsp.writeFile(path.join(sourceRoot, 'evidence.mjs'), 'export const fixture = true;\n');
  const bindingPath = path.join(fixture.productRoot, '.product-continuity', 'automation-binding.json');
  await fsp.writeFile(bindingPath, `${JSON.stringify(fixture.binding, null, 2)}\n`);
  const cli = fileURLToPath(new URL('../scripts/authorize-automation.mjs', import.meta.url));
  const invoke = (args) => spawnSync(process.execPath, [cli, ...args], {
    encoding: 'utf8',
    timeout: 30_000,
  });
  const common = [
    '--binding', bindingPath,
    '--authorization-dir', fixture.authDir,
    '--grant', fixture.grantPath,
  ];

  const previewCreate = invoke(['create', ...common, '--ttl-days', '1']);
  assert.equal(previewCreate.status, 2, previewCreate.stderr);
  const createConfirmation = JSON.parse(previewCreate.stdout);
  assert.equal(createConfirmation.confirmationRequired, true);
  assert.equal(typeof createConfirmation.confirmationToken, 'string');
  assert.equal(createConfirmation.scope.generation, 1);
  await assert.rejects(fsp.stat(fixture.grantPath), { code: 'ENOENT' });

  const wrongScope = invoke(['create', ...common, '--ttl-days', '2', '--confirm', createConfirmation.confirmationToken]);
  assert.equal(wrongScope.status, 1, wrongScope.stderr);
  assert.match(wrongScope.stderr, /confirmation_mismatch/);
  await assert.rejects(fsp.stat(fixture.grantPath), { code: 'ENOENT' });

  const created = invoke(['create', ...common, '--ttl-days', '1', '--confirm', createConfirmation.confirmationToken]);
  assert.equal(created.status, 0, created.stderr);
  const createdGrant = JSON.parse(await fsp.readFile(fixture.grantPath, 'utf8'));
  assert.equal(createdGrant.generation, 1);

  const previewRenew = invoke(['renew', ...common, '--ttl-days', '2']);
  assert.equal(previewRenew.status, 2, previewRenew.stderr);
  const renewConfirmation = JSON.parse(previewRenew.stdout);
  assert.equal(renewConfirmation.scope.generation, 2);
  const renewed = invoke(['renew', ...common, '--ttl-days', '2', '--confirm', renewConfirmation.confirmationToken]);
  assert.equal(renewed.status, 0, renewed.stderr);
  const renewedGrant = JSON.parse(await fsp.readFile(fixture.grantPath, 'utf8'));
  assert.equal(renewedGrant.generation, 2);
  let generations = await readRevocations(fixture.authDir, {
    projectId: fixture.binding.projectId,
    bindingId: fixture.binding.bindingId,
  });
  assert.equal(generations.highWaterGeneration, 1);
  assert.equal(generations.issuedGenerationHighWater, 2);

  const previewRevoke = invoke(['revoke', ...common]);
  assert.equal(previewRevoke.status, 2, previewRevoke.stderr);
  const revokeConfirmation = JSON.parse(previewRevoke.stdout);
  assert.equal(revokeConfirmation.scope.generation, 2);
  const revoked = invoke(['revoke', ...common, '--confirm', revokeConfirmation.confirmationToken]);
  assert.equal(revoked.status, 0, revoked.stderr);
  generations = await readRevocations(fixture.authDir, {
    projectId: fixture.binding.projectId,
    bindingId: fixture.binding.bindingId,
  });
  assert.equal(generations.highWaterGeneration, 2);
  assert.equal(generations.issuedGenerationHighWater, 2);
  assert.deepEqual(await fsp.readFile(fixture.statePath), originalStateBytes);
});
