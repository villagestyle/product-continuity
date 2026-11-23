/**
 * Shared synthetic fixtures for closeout stage-2 tests. No real project state,
 * user data directory, service or authorization is read.
 */
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { digestValue } from '../scripts/intent-model.mjs';
import { appendJournalEntryLocked, readJournal } from '../scripts/closeout-journal.mjs';

export const NOW = '2026-01-01T00:00:00.000Z';
export const sha = (character) => `sha256:${String(character).repeat(64)}`;

export async function makeTempDir(prefix = 'pc-closeout-') {
  return mkdtemp(path.join(os.tmpdir(), prefix));
}

export function makeBinding(overrides = {}) {
  const productRoot = overrides.productRoot ?? path.resolve(os.tmpdir(), 'pc-closeout-product');
  return {
    formatVersion: 'ProjectBinding/1',
    bindingId: 'binding:closeout-test',
    projectId: 'project:closeout-test',
    productRoot,
    statePath: path.join(productRoot, '.product-continuity', 'project-state.json'),
    allowedSourceRoots: ['scripts', 'tests'],
    excludedPaths: ['.product-continuity'],
    allowedFeatureIds: ['capability:closeout-test'],
    checkout: { key: 'primary', kind: 'primary', repository: 'git:closeout-test', revision: '0123456789abcdef' },
    service: { mode: 'offline' },
    policy: { version: 'automation-policy/1', digest: sha('a') },
    ...overrides,
  };
}

export function makeIdentity(overrides = {}) {
  return {
    source: 'host',
    sessionId: 'ses_closeout_test',
    runKey: 'run:1',
    taskKey: null,
    checkpointKey: 'checkpoint:1',
    freezeGeneration: 1,
    ...overrides,
  };
}

export function makeObservation(overrides = {}) {
  return {
    formatVersion: 'CloseoutObservation/1',
    projectId: 'project:closeout-test',
    checkoutKey: 'primary',
    stateVersion: 20,
    stateDigest: sha('c'),
    scope: {
      fileCount: 2,
      sourceBytes: 1200,
      filesDigest: sha('b'),
      truncated: false,
      paths: ['scripts/a.mjs', 'tests/a.test.mjs'],
    },
    changes: [
      { kind: 'source', path: 'scripts/a.mjs', digest: sha('d') },
      { kind: 'test', path: 'tests/a.test.mjs', digest: sha('e') },
    ],
    gaps: [],
    frozenAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

export function makeAuthorization(overrides = {}) {
  return {
    formatVersion: 'CloseoutAuthorization/1',
    source: 'host',
    mode: 'evidence_auto',
    grantRef: 'grant:closeout-test',
    grantGeneration: 1,
    expiresAt: null,
    ...overrides,
  };
}

export function makeFreeze(overrides = {}) {
  return {
    observationDigest: digestValue(makeObservation()),
    stateVersion: 20,
    stateDigest: sha('c'),
    scopeDigest: sha('b'),
    fileCount: 2,
    sourceBytes: 1200,
    ...overrides,
  };
}

export function makeOperation(overrides = {}) {
  return { operationId: 'operation:test', payloadDigest: sha('f'), planBytes: 400, ...overrides };
}

export function makeReceipt(overrides = {}) {
  return {
    receiptId: 'receipt:test',
    kind: 'saved_verified',
    saved: ['evidence:1'],
    unsaved: [],
    stateVersion: 21,
    stateDigest: sha('d'),
    viewStatus: 'updated',
    ...overrides,
  };
}

export function makePending(overrides = {}) {
  return {
    code: 'not_committed',
    detail: 'The store reported no commit.',
    responsibility: 'agent',
    nextAction: 'Probe the original operation.',
    dangerous: false,
    ...overrides,
  };
}

export function sequentialIds() {
  const counters = new Map();
  return (prefix) => {
    const next = (counters.get(prefix) ?? 0) + 1;
    counters.set(prefix, next);
    return `${prefix}:${next}`;
  };
}

/** Journal adapter backed by a temporary directory. */
export function journalAdapter(directory) {
  return {
    read: () => readJournal(directory),
    append: (entry, options) => appendJournalEntryLocked(directory, entry, options),
  };
}

/** Spy writer that returns a scripted result. */
export function fakeWriter(result, overrides = {}) {
  const writer = {
    kind: 'fake',
    calls: 0,
    async apply(request) {
      writer.calls += 1;
      writer.lastRequest = request;
      return typeof result === 'function' ? result(request, writer.calls) : structuredClone(result);
    },
    ...overrides,
  };
  return writer;
}

export function coordinatorInput(overrides = {}) {
  return {
    binding: makeBinding(),
    identity: makeIdentity(),
    observation: makeObservation(),
    authorization: makeAuthorization(),
    guarantee: { level: 'L1', basis: 'synthetic' },
    ...overrides,
  };
}