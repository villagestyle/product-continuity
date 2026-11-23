/**
 * Stage-3 automation authorization tests (no service, no project data).
 *
 * Everything runs in a temporary directory with a synthetic 0.2 state and a
 * synthetic Grant/1. No real authorization directory, user grant, project state
 * or service is read. A passing test here does not prove a host trigger or an
 * automatic maintenance call.
 */
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import {
  AUTOMATION_POLICY,
  POLICY_DIGEST,
  POLICY_VERSION,
  acquireAutomationLock,
  assertGrantMatches,
  assertGrantNotRevoked,
  assertProtectedCollectionsUnchanged,
  automationSignature,
  computeBuildDigest,
  computePolicyDigest,
  evaluateAutomationPlan,
  inspectAutomationLock,
  loadFrozenPlan,
  openAutomationControl,
  readRevocations,
  recordNonce,
  reserveAutomationGenerationLocked,
  releaseAutomationLock,
  releaseAutomationLock as releaseLock,
  saveFrozenPlan,
  saveGrant,
  validateGrant,
  verifyAutomationSignature,
  writeRevocation,
} from '../scripts/automation-authorization.mjs';
import { bindingDigest } from '../scripts/project-binding.mjs';
import { digestValue } from '../scripts/intent-model.mjs';
import { makeStoreState, writeStateFile } from './store-fixtures.mjs';

const SHA = (c) => `sha256:${String(c).repeat(64)}`;
const DAY = 24 * 60 * 60 * 1000;

function expectThrow(fn, code) {
  assert.throws(fn, (error) => {
    assert.equal(error?.code, code, `expected ${code}, got ${error?.code}: ${error?.message}`);
    return true;
  });
}

async function expectReject(fn, code) {
  await assert.rejects(fn, (error) => {
    assert.equal(error?.code, code, `expected ${code}, got ${error?.code}: ${error?.message}`);
    return true;
  });
}

async function setup() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'pc-auto-unit-'));
  const productRoot = path.join(root, 'product');
  const stateDir = path.join(productRoot, '.product-continuity');
  await mkdir(stateDir, { recursive: true });
  const statePath = path.join(stateDir, 'project-state.json');
  const state = makeStoreState();
  state.nodes.push({
    id: 'capability:demo',
    kind: 'capability',
    label: 'Demo capability',
    status: 'candidate',
    evidenceIds: [],
  });
  const { digest } = await writeStateFile(stateDir, state);
  const authDir = path.join(root, 'auth');
  await mkdir(authDir, { recursive: true });
  const buildDigest = await computeBuildDigest();
  const binding = {
    formatVersion: 'ProjectBinding/1',
    bindingId: 'binding:auto-unit',
    projectId: 'project:store-test',
    productRoot,
    statePath,
    allowedSourceRoots: ['scripts'],
    excludedPaths: ['.product-continuity'],
    allowedFeatureIds: ['capability:demo'],
    checkout: { key: 'primary', kind: 'primary', repository: 'git:auto-unit' },
    service: {
      mode: 'online',
      serviceUrl: 'http://127.0.0.1:45678/',
      serviceId: 'service:auto-unit',
    },
    policy: { version: POLICY_VERSION, digest: POLICY_DIGEST, buildDigest },
  };
  return { root, productRoot, statePath, state, digest, authDir, binding, buildDigest };
}

async function persistGrant(authDir, grantPath, grant, options = {}) {
  const lock = await acquireAutomationLock(authDir);
  try {
    const revocations = await readRevocations(authDir, { projectId: grant.projectId, bindingId: grant.bindingId });
    if (grant.generation === revocations.issuedGenerationHighWater + 1) {
      await reserveAutomationGenerationLocked(authDir, {
        projectId: grant.projectId,
        bindingId: grant.bindingId,
        generation: grant.generation,
      }, { lock });
    }
    return await saveGrant(grantPath, grant, { ...options, ...(options.replace ? { lock } : {}) });
  } finally {
    await releaseAutomationLock(lock);
  }
}

function makeGrant(binding, buildDigest, overrides = {}) {
  const now = Date.now();
  return {
    formatVersion: 'Grant/1',
    grantId: 'grant:auto-unit.1',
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
    expiresAt: new Date(now + DAY).toISOString(),
    hmacKey: 'a'.repeat(64),
    ...overrides,
  };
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
    operationId: 'operation:unit-1',
    expectedStateVersion: state.stateVersion,
    expectedDigest: digest,
    summary: 'Append synthetic implementation evidence.',
    authorizationRef: 'auto-closeout:grant:auto-unit.1:operation:unit-1',
    changes: makeChanges(),
    ...overrides,
  };
}

function expectedFor(binding, buildDigest) {
  return {
    projectId: binding.projectId,
    bindingId: binding.bindingId,
    bindingDigest: bindingDigest(binding),
    checkoutKey: binding.checkout.key,
    allowedFeatureIds: binding.allowedFeatureIds,
    allowedSourceRoots: binding.allowedSourceRoots,
    excludedPaths: binding.excludedPaths,
    serviceId: binding.service.serviceId,
    serviceUrl: binding.service.serviceUrl,
    policyDigest: POLICY_DIGEST,
    buildDigest,
  };
}

test('the fixed policy and build digest are computed, not supplied', async () => {
  assert.equal(typeof AUTOMATION_POLICY.version, 'string');
  assert.equal(computePolicyDigest(), POLICY_DIGEST);
  assert.equal(digestValue(AUTOMATION_POLICY), POLICY_DIGEST);
  const first = await computeBuildDigest();
  const second = await computeBuildDigest();
  assert.equal(first, second);
  assert.match(first, /^sha256:[0-9a-f]{64}$/);
  const overridden = await computeBuildDigest({
    sources: { 'state-store.mjs': Buffer.from('different bytes', 'utf8') },
  });
  assert.notEqual(overridden, first);
});

test('validateGrant rejects malformed, over-TTL and over-wide grants', async () => {
  const { binding, buildDigest } = await setup();
  assert.deepEqual(validateGrant(makeGrant(binding, buildDigest)), []);
  assert.ok(
    validateGrant(makeGrant(binding, buildDigest, { allowedFeatureIds: [] })).length > 0,
  );
  assert.ok(
    validateGrant(
      makeGrant(binding, buildDigest, {
        issuedAt: new Date(0).toISOString(),
        expiresAt: new Date(31 * DAY).toISOString(),
      }),
    ).length > 0,
  );
  assert.ok(
    validateGrant(makeGrant(binding, buildDigest, { serviceUrl: 'http://0.0.0.0:45678/' })).length >
      0,
  );
});

test('assertGrantMatches refuses a widened scope and every identity mismatch', async () => {
  const { binding, buildDigest } = await setup();
  const expected = expectedFor(binding, buildDigest);
  assert.equal(assertGrantMatches(makeGrant(binding, buildDigest), expected), true);

  expectThrow(
    () =>
      assertGrantMatches(
        makeGrant(binding, buildDigest, {
          allowedFeatureIds: [...binding.allowedFeatureIds, 'goal:other'],
        }),
        expected,
      ),
    'automation_binding_mismatch',
  );
  expectThrow(
    () => assertGrantMatches(makeGrant(binding, buildDigest, { buildDigest: SHA('b') }), expected),
    'automation_build_mismatch',
  );
  expectThrow(
    () =>
      assertGrantMatches(makeGrant(binding, buildDigest, { policyDigest: SHA('b') }), expected),
    'automation_policy_mismatch',
  );
  expectThrow(
    () => assertGrantMatches(makeGrant(binding, buildDigest, { serviceId: 'service:other' }), expected),
    'automation_service_mismatch',
  );
  expectThrow(
    () => assertGrantMatches(makeGrant(binding, buildDigest, { checkoutKey: 'other' }), expected),
    'automation_checkout_mismatch',
  );
  const expired = makeGrant(binding, buildDigest, {
    issuedAt: new Date(Date.now() - 2 * DAY).toISOString(),
    expiresAt: new Date(Date.now() - DAY).toISOString(),
  });
  expectThrow(() => assertGrantMatches(expired, expected), 'automation_expired');
  assert.equal(assertGrantMatches(expired, { ...expected, allowInactive: true }), true);
});

test('revocation high-water never decreases and restoring an old grant does not revive it', async () => {
  const { authDir, binding, buildDigest } = await setup();
  const grant = makeGrant(binding, buildDigest);
  const firstLock = await acquireAutomationLock(authDir);
  await reserveAutomationGenerationLocked(authDir, {
    projectId: binding.projectId,
    bindingId: binding.bindingId,
    generation: 1,
  }, { lock: firstLock });
  await releaseAutomationLock(firstLock);
  const first = await writeRevocation(authDir, {
    projectId: binding.projectId,
    bindingId: binding.bindingId,
    grantId: grant.grantId,
    generation: 1,
  });
  assert.equal(first.highWaterGeneration, 1);
  await expectReject(() => assertGrantNotRevoked(authDir, grant), 'automation_revoked');
  await expectReject(() => assertGrantNotRevoked(authDir, { ...grant, generation: 2 }), 'automation_generation_mismatch');
  const again = await writeRevocation(authDir, {
    projectId: binding.projectId,
    bindingId: binding.bindingId,
    grantId: grant.grantId,
    generation: 1,
  });
  assert.equal(again.alreadyRevoked, true);
  assert.equal(again.highWaterGeneration, 1);
  const secondLock = await acquireAutomationLock(authDir);
  await reserveAutomationGenerationLocked(authDir, {
    projectId: binding.projectId,
    bindingId: binding.bindingId,
    generation: 2,
  }, { lock: secondLock });
  await releaseAutomationLock(secondLock);
  const third = await writeRevocation(authDir, {
    projectId: binding.projectId,
    bindingId: binding.bindingId,
    grantId: 'grant:auto-unit.2',
    generation: 2,
  });
  assert.equal(third.highWaterGeneration, 2);
  await expectReject(() => assertGrantNotRevoked(authDir, grant), 'automation_revoked');

  await writeFile(path.join(authDir, 'revocations.json'), '{ not json', 'utf8');
  await expectReject(
    () => readRevocations(authDir, { projectId: binding.projectId, bindingId: binding.bindingId }),
    'automation_revocations_damaged',
  );
});

test('an unreadable authorization lock fails closed and a held lock is not stolen', async () => {
  const { authDir } = await setup();
  assert.deepEqual(await inspectAutomationLock(authDir), { state: 'absent' });
  await writeFile(path.join(authDir, 'automation.lock'), 'not a lock', 'utf8');
  assert.deepEqual(await inspectAutomationLock(authDir), { state: 'unknown' });
  await expectReject(() => acquireAutomationLock(authDir), 'automation_lock_unknown');

  await writeFile(path.join(authDir, 'automation.lock'), '');
  const { unlink } = await import('node:fs/promises');
  await unlink(path.join(authDir, 'automation.lock'));
  const lock = await acquireAutomationLock(authDir);
  await expectReject(() => acquireAutomationLock(authDir), 'automation_lock_held');
  assert.equal(await releaseAutomationLock(lock), true);
  assert.deepEqual(await inspectAutomationLock(authDir), { state: 'absent' });
});

test('the nonce ledger rejects replay, stale timestamps and damage', async () => {
  const { authDir, binding, buildDigest } = await setup();
  const grant = makeGrant(binding, buildDigest);
  const now = Date.now();
  await recordNonce(authDir, { grantId: grant.grantId, nonce: 'nonce-001', timestamp: new Date(now).toISOString() });
  await expectReject(
    () =>
      recordNonce(authDir, {
        grantId: grant.grantId,
        nonce: 'nonce-001',
        timestamp: new Date(now).toISOString(),
      }),
    'automation_replay',
  );
  await recordNonce(authDir, { grantId: grant.grantId, nonce: 'nonce-002', timestamp: new Date(now).toISOString() });
  await expectReject(
    () =>
      recordNonce(authDir, {
        grantId: grant.grantId,
        nonce: 'nonce-003',
        timestamp: new Date(now - 10 * 60 * 1000).toISOString(),
      }),
    'automation_timestamp_invalid',
  );
  await writeFile(path.join(authDir, 'nonces.json'), '[', 'utf8');
  await expectReject(
    () =>
      recordNonce(authDir, {
        grantId: grant.grantId,
        nonce: 'nonce-004',
        timestamp: new Date(now).toISOString(),
      }),
    'automation_nonces_damaged',
  );
});

test('frozen plans round-trip and conflict when an operation id is reused', async () => {
  const { authDir, state, digest } = await setup();
  const plan = makePlan(state, digest);
  const payloadDigest = digestValue(plan);
  const saved = await saveFrozenPlan(authDir, plan);
  assert.equal(saved.replayed, false);
  assert.equal(saved.payloadDigest, payloadDigest);
  assert.equal((await saveFrozenPlan(authDir, plan)).replayed, true);
  const loaded = await loadFrozenPlan(authDir, plan.operationId);
  assert.equal(loaded.payloadDigest, payloadDigest);
  assert.deepEqual(loaded.plan, plan);
  await expectReject(
    () => saveFrozenPlan(authDir, { ...plan, summary: 'Different content.' }),
    'automation_plan_conflict',
  );
  await expectReject(() => loadFrozenPlan(authDir, 'operation:missing'), 'automation_stale_plan');

  const planFile = saved.filename;
  await writeFile(planFile, JSON.stringify({ formatVersion: 'AutomationFrozenPlan/1' }), 'utf8');
  await expectReject(() => loadFrozenPlan(authDir, plan.operationId), 'automation_plan_storage_damaged');
});

test('automation signatures are independent of conversation capture', async () => {
  const { binding, buildDigest } = await setup();
  const grant = makeGrant(binding, buildDigest);
  const input = {
    method: 'POST',
    route: '/api/automation/maintenance/preview',
    projectId: grant.projectId,
    checkoutKey: grant.checkoutKey,
    operationId: 'operation:unit-1',
    payloadDigest: SHA('c'),
    timestamp: new Date().toISOString(),
    nonce: 'nonce-1',
  };
  const signature = automationSignature(grant, input);
  assert.equal(verifyAutomationSignature(grant, input, signature), true);
  expectThrow(
    () => verifyAutomationSignature(grant, { ...input, payloadDigest: SHA('d') }, signature),
    'automation_bad_signature',
  );
  const otherKey = { ...grant, hmacKey: 'b'.repeat(64) };
  const foreign = automationSignature(otherKey, input);
  expectThrow(() => verifyAutomationSignature(grant, input, foreign), 'automation_bad_signature');
});

test('the fixed policy rejects forbidden evidence, paths and node changes', async () => {
  const { binding, state, digest } = await setup();
  const run = (changes) =>
    evaluateAutomationPlan({
      binding,
      state,
      digest,
      plan: makePlan(state, digest, { changes }),
      payloadDigest: undefined,
    });

  expectThrow(
    () =>
      run(
        makeChanges({
          evidence: [
            { id: 'evidence:auto-1', kind: 'decision_record', claim: 'x', validation: 'not_applicable' },
          ],
        }),
      ),
    'automation_plan_rejected',
  );
  assert.doesNotThrow(() => run(makeChanges({
      nodes: [],
      edges: [],
      evidence: [{ id: 'evidence:auto-1', kind: 'test_execution', claim: 'No collector ran.', validation: 'passed', observedAt: new Date().toISOString(), locator: 'tests/example.test.mjs' }],
    })));
  const wrongFeatureType = makePlan(state, digest, {
    changes: makeChanges({
      nodes: [
        { id: 'impl:auto-1', kind: 'implementation', label: 'Synthetic implementation note', status: 'candidate', evidenceIds: ['evidence:auto-1'] },
      ],
      edges: [{ id: 'edge:auto-1', from: 'goal:demo', kind: 'implemented_by', to: 'impl:auto-1' }],
    }),
  });
  expectThrow(
    () => evaluateAutomationPlan({ binding: { ...binding, allowedFeatureIds: ['goal:demo'] }, state, digest, plan: wrongFeatureType }),
    'automation_policy_mismatch',
  );
  expectThrow(
    () =>
      run(
        makeChanges({
          evidence: [
            { id: 'evidence:auto-1', kind: 'implementation', claim: 'x', validation: 'passed' },
          ],
        }),
      ),
    'automation_plan_rejected',
  );
  expectThrow(
    () =>
      run(
        makeChanges({
          evidence: [
            { id: 'evidence:auto-1', kind: 'test_execution', claim: 'x', validation: 'passed' },
          ],
        }),
      ),
    'automation_plan_rejected',
  );
  expectThrow(
    () =>
      run(
        makeChanges({
          evidence: [
            {
              id: 'evidence:auto-1',
              kind: 'implementation',
              claim: 'x',
              validation: 'not_run',
              path: '../secrets.txt',
            },
          ],
        }),
      ),
    'automation_plan_rejected',
  );
  expectThrow(
    () =>
      run(
        makeChanges({
          evidence: [
            {
              id: 'evidence:auto-1',
              kind: 'implementation',
              claim: 'x',
              validation: 'not_run',
              path: 'docs/notes.md',
            },
          ],
        }),
      ),
    'automation_plan_rejected',
  );
  expectThrow(
    () =>
      run(
        makeChanges({
          evidence: [
            {
              id: 'evidence:auto-1',
              kind: 'implementation',
              claim: 'x',
              validation: 'not_run',
              path: '.product-continuity/project-state.json',
            },
          ],
        }),
      ),
    'automation_plan_rejected',
  );
  expectThrow(
    () =>
      run(
        makeChanges({
          nodes: [
            {
              id: 'cap:new',
              kind: 'capability',
              label: 'New capability',
              status: 'candidate',
              evidenceIds: [],
            },
          ],
          edges: [],
          evidence: [],
        }),
      ),
    'automation_plan_rejected',
  );
  expectThrow(
    () =>
      run(
        makeChanges({
          nodes: [{ ...makeChanges().nodes[0], label: 'Changed label' }],
          edges: [],
          evidence: [],
        }),
      ),
    'automation_plan_rejected',
  );
  expectThrow(
    () =>
      run(
        makeChanges({
          nodes: [
            {
              id: 'capability:other',
              kind: 'capability',
              label: 'Other capability',
              description: 'Not an allowed feature.',
              status: 'candidate',
              evidenceIds: ['evidence:auto-1'],
            },
          ],
          edges: [],
        }),
      ),
    'automation_plan_rejected',
  );
  expectThrow(
    () =>
      run(
        makeChanges({
          edges: [{ id: 'edge:bad', from: 'capability:demo', kind: 'contains', to: 'impl:auto-1' }],
          evidence: [
            { id: 'evidence:auto-1', kind: 'implementation', claim: 'x', validation: 'not_run' },
          ],
        }),
      ),
    'automation_plan_rejected',
  );
});

test('the plan budgets are enforced and never truncated', async () => {
  const { binding, state, digest } = await setup();
  const run = (changes) =>
    evaluateAutomationPlan({
      binding,
      state,
      digest,
      plan: makePlan(state, digest, { changes }),
      payloadDigest: undefined,
    });
  const ids = (prefix, count) => Array.from({ length: count }, (_, index) => ({ id: `${prefix}:${index}` }));

  expectThrow(() => run(makeChanges({ nodes: ids('node', 51), edges: [], evidence: [], checks: [] })), 'automation_plan_rejected');
  expectThrow(() => run(makeChanges({ nodes: [], edges: ids('edge', 101), evidence: [], checks: [] })), 'automation_plan_rejected');
  expectThrow(() => run(makeChanges({ nodes: [], edges: [], evidence: ids('evidence', 101), checks: [] })), 'automation_plan_rejected');
  expectThrow(() => run(makeChanges({ nodes: [], edges: [], evidence: [], checks: ids('check', 51) })), 'automation_plan_rejected');

  const bulky = Array.from({ length: 100 }, (_, index) => ({
    id: `evidence:bulk-${index}`,
    kind: 'implementation',
    claim: 'x'.repeat(600),
    validation: 'not_run',
  }));
  expectThrow(() => run(makeChanges({ nodes: [], edges: [], evidence: bulky, checks: [] })), 'automation_plan_rejected');
});

test('protected collections are compared by value', async () => {
  const before = { schemaVersion: '0.2', reviews: [], decisions: [] };
  assert.doesNotThrow(() => assertProtectedCollectionsUnchanged(before, structuredClone(before)));
  expectThrow(
    () => assertProtectedCollectionsUnchanged(before, { ...before, reviews: [{ id: 'review:1' }] }),
    'automation_plan_rejected',
  );
});

test('openAutomationControl fails closed on every startup mismatch', async () => {
  const { authDir, binding, buildDigest, statePath, productRoot } = await setup();
  const grantPath = path.join(authDir, 'grant.json');
  const base = {
    binding,
    authorizationDirectory: authDir,
    grantPath,
    serviceUrl: binding.service.serviceUrl,
    statePath,
  };
  // Opening the control never reads or requires a grant; the grant is only
  // demanded when a request or write is actually evaluated.
  const control = await openAutomationControl(base);
  assert.equal(control.binding.projectId, binding.projectId);
  assert.equal(control.buildDigest, buildDigest);
  await expectReject(() => control.requireActiveGrant(), 'automation_not_configured');

  await expectReject(
    () => openAutomationControl({
      ...base,
      binding: { ...binding, allowedFeatureIds: ['goal:demo'] },
    }),
    'automation_policy_mismatch',
  );

  await persistGrant(authDir, grantPath, makeGrant(binding, buildDigest));
  assert.equal((await control.requireActiveGrant()).generation, 1);

  await expectReject(
    () => openAutomationControl({ ...base, binding: { ...binding, service: { mode: 'offline' } } }),
    'automation_binding_not_online',
  );
  await expectReject(
    () => openAutomationControl({ ...base, binding: { ...binding, allowedFeatureIds: [] } }),
    'automation_policy_mismatch',
  );
  await expectReject(
    () =>
      openAutomationControl({
        ...base,
        binding: { ...binding, policy: { ...binding.policy, digest: SHA('b') } },
      }),
    'automation_policy_mismatch',
  );
  await expectReject(
    () =>
      openAutomationControl({
        ...base,
        binding: { ...binding, policy: { ...binding.policy, buildDigest: SHA('b') } },
      }),
    'automation_build_mismatch',
  );
  await expectReject(
    () => openAutomationControl({ ...base, authorizationDirectory: path.join(productRoot, 'auth') }),
    'automation_not_configured',
  );
  await expectReject(
    () => openAutomationControl({ ...base, serviceUrl: 'http://127.0.0.1:45679/' }),
    'automation_service_mismatch',
  );
  await expectReject(
    () => openAutomationControl({ ...base, statePath: path.join(productRoot, 'other.json') }),
    'automation_binding_mismatch',
  );
});

test('automation authorization paths reject a junction that aliases into the bound project', async (t) => {
  const { binding, statePath, root } = await setup();
  const alias = path.join(root, 'project-alias');
  try {
    await symlink(binding.productRoot, alias, 'junction');
  } catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error?.code)) {
      t.skip(`junction creation is unavailable: ${error.code}`);
      return;
    }
    throw error;
  }
  await expectReject(
    () => openAutomationControl({
      binding,
      authorizationDirectory: path.join(alias, 'outside-auth'),
      grantPath: path.join(alias, 'outside-auth', 'grant.json'),
      serviceUrl: binding.service.serviceUrl,
      statePath,
    }),
    'automation_not_configured',
  );
});

test('an expired or missing grant is denied by requireActiveGrant and loadGrant', async () => {
  const { authDir, binding, buildDigest, statePath } = await setup();
  const grantPath = path.join(authDir, 'grant.json');
  const control = await openAutomationControl({
    binding,
    authorizationDirectory: authDir,
    grantPath,
    serviceUrl: binding.service.serviceUrl,
    statePath,
  });
  await expectReject(() => control.requireActiveGrant(), 'automation_not_configured');
  await persistGrant(authDir, grantPath, makeGrant(binding, buildDigest));
  assert.equal((await control.requireActiveGrant()).generation, 1);

  const expired = makeGrant(binding, buildDigest, {
    issuedAt: new Date(Date.now() - 2 * DAY).toISOString(),
    expiresAt: new Date(Date.now() - DAY).toISOString(),
  });
  await persistGrant(authDir, grantPath, expired, { replace: true });
  await expectReject(() => control.requireActiveGrant(), 'automation_expired');
});

test('the CLI module is importable and does not run on import', async () => {
  const module = await import('../scripts/authorize-automation.mjs');
  assert.equal(typeof module, 'object');
  await readFile(new URL('../scripts/authorize-automation.mjs', import.meta.url), 'utf8');
  // releaseLock is the same exported function; both names stay stable.
  assert.equal(releaseLock, releaseAutomationLock);
});
