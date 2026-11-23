/**
 * Independent standing authorization and the restricted automation transaction
 * context (Grant/1, AutomationRevocations/1).
 *
 * This is a cooperative local boundary. Possession of a grant's HMAC key proves
 * that an adapter can read the authorization directory; it does not prove a
 * human approved a product meaning. The module never writes project state: it
 * computes an immutable plan, verifies the fixed policy, and hands the actual
 * commit to `state-store.mjs` through an explicit `verifiedContext`.
 *
 * Nothing here is a host hook, an automatic trigger, a test runner or a product
 * confirmation. A test-driven call is not automatic maintenance.
 */

import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { canonicalStringify, digestValue } from './intent-model.mjs';
import {
  BINDING_ID_PATTERN,
  CHECKOUT_KEY_PATTERN,
  PROJECT_ID_PATTERN,
  bindingDigest,
  isSafeAbsolutePath,
  isSafeRelativePath,
  loadProjectBinding,
  normalizeProjectBinding,
  samePath,
} from './project-binding.mjs';
import { validateMaintenancePlan, prepareMaintenanceTransition } from './maintain-map.mjs';
import { registerVerifiedAutomationContext } from './automation-context.mjs';
import { readStateFile, validateFullState } from './state-store.mjs';

export const GRANT_FORMAT = 'Grant/1';
export const REVOCATIONS_FORMAT = 'AutomationRevocations/1';
export const NONCES_FORMAT = 'AutomationNonces/1';
export const FROZEN_PLAN_FORMAT = 'AutomationFrozenPlan/1';
export const OPERATION_LEDGER_FORMAT = 'AutomationOperationLedger/1';
export const AUTOMATION_LOCK_FORMAT = 'AutomationLock/1';

export const AUTOMATION_ROUTES = Object.freeze({
  preview: '/api/automation/maintenance/preview',
  apply: '/api/automation/maintenance/apply',
  status: '/api/automation/maintenance/status',
});

export const AUTOMATION_SIGNATURE_HEADER = 'x-automation-signature';
export const AUTHENTICATION_PURPOSE = 'automation-authenticate/1';
export const PLAN_NAMESPACE = 'auto-closeout';

export const DEFAULT_GRANT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_GRANT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const NONCE_WINDOW_MS = 5 * 60 * 1000;
export const MAX_NONCES = 1000;
export const MAX_GRANT_BYTES = 32 * 1024;
export const MAX_REVOCATIONS_BYTES = 1024 * 1024;
export const MAX_NONCES_BYTES = 1024 * 1024;
export const MAX_LEDGER_BYTES = 4 * 1024 * 1024;
export const MAX_FROZEN_PLAN_BYTES = 64 * 1024;
export const MAX_LOCK_BYTES = 8 * 1024;

export const BUILD_MODULES = Object.freeze([
  'automation-authorization.mjs',
  'automation-context.mjs',
  'authorize-automation.mjs',
  'maintain-map.mjs',
  'state-store.mjs',
  'review-service.mjs',
  'project-binding.mjs',
  'intent-model.mjs',
  'validate-state.mjs',
  'validate-schema-runner.mjs',
  '../schemas/project-state-0.1.schema.json',
  '../schemas/project-state-0.2.schema.json',
  '../package.json',
  '../package-lock.json',
]);

/**
 * The single server-side policy. A grant never defines scope: the server always
 * evaluates this constant. This projection is narrower than the offline
 * `maintain-map.mjs` allowlist.
 */
export const AUTOMATION_POLICY = Object.freeze({
  version: 'automation-policy/1',
  maxPlanBytes: 48 * 1024,
  maxChanges: Object.freeze({ nodes: 50, edges: 100, evidence: 100, checks: 50 }),
  annotationKinds: Object.freeze(['implementation', 'verification', 'unknown']),
  allowedEdgeKinds: Object.freeze(['implemented_by', 'verified_by', 'depends_on']),
  forbiddenEvidenceKinds: Object.freeze(['decision_record']),
  protectedCollections: Object.freeze([
    'project',
    'baselines',
    'intentClaims',
    'decisions',
    'proposals',
    'reviews',
    'roadmapItems',
    'featureCheckpoints',
    'conversationCaptures',
    'migration',
  ]),
  allowedChangedKeys: Object.freeze([
    'stateVersion',
    'nodes',
    'edges',
    'evidence',
    'checks',
    'mapUpdates',
  ]),
  grantTtlMs: DEFAULT_GRANT_TTL_MS,
  maxGrantTtlMs: MAX_GRANT_TTL_MS,
  nonceWindowMs: NONCE_WINDOW_MS,
  maxNonces: MAX_NONCES,
});

export const POLICY_VERSION = AUTOMATION_POLICY.version;
export const POLICY_DIGEST = digestValue(AUTOMATION_POLICY);

const SHA256_PATTERN = /^sha256:[0-9a-f]{64}$/;
const HEX_64 = /^[0-9a-f]{64}$/;
const SERVICE_URL_PATTERN = /^http:\/\/127\.0\.0\.1:(\d{1,5})\/$/;
const FEATURE_ID_PATTERN = /^[a-z][a-z0-9_]*:[A-Za-z0-9][A-Za-z0-9._:-]{0,158}$/;
const GRANT_ID_PATTERN = /^grant:[A-Za-z0-9][A-Za-z0-9._-]{0,150}$/;
const OPERATION_ID_PATTERN = /^operation:[A-Za-z0-9][A-Za-z0-9._-]{0,150}$/;
const SERVICE_ID_PATTERN = /^service:[A-Za-z0-9][A-Za-z0-9._-]{0,150}$/;
const NONCE_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

export class AutomationError extends Error {
  constructor(code, message, status = 500, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = 'AutomationError';
    this.code = code;
    this.status = status;
    this.commitStatus = options.commitStatus ?? 'not_committed';
    this.details = options.details ?? {};
  }
}

const fail = (code, message, status = 500, options = {}) => {
  throw new AutomationError(code, message, status, options);
};

/**
 * The pure maintenance transition speaks the offline `maintain-map` codes. The
 * automation surface maps them onto its own stable codes so a client never has
 * to know the offline vocabulary. Nothing about the guard itself is relaxed.
 */
const TRANSITION_FAILURES = Object.freeze({
  stale_maintenance_plan: ['automation_stale_plan', 409],
  maintenance_key_conflict: ['automation_plan_conflict', 409],
  maintenance_intent_boundary: ['automation_plan_rejected', 400],
  maintenance_history_boundary: ['automation_plan_rejected', 400],
  empty_maintenance_plan: ['automation_plan_rejected', 400],
  state_validation_failed: ['automation_plan_rejected', 400],
  invalid_maintenance_plan: ['automation_plan_rejected', 400],
  project_mismatch: ['automation_binding_mismatch', 403],
  maintenance_read_only: ['automation_policy_mismatch', 409],
});
function transitionFailure(error) {
  if (error instanceof AutomationError) return error;
  const [code, status] = TRANSITION_FAILURES[error?.code] ?? ['automation_plan_rejected', 400];
  return new AutomationError(code, `The maintenance transition refused this plan (${error?.code ?? 'error'}).`, status);
}
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value, max = 200) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const isSha256 = (value) => typeof value === 'string' && SHA256_PATTERN.test(value);
const isSafeInt = (value, min = 0) => Number.isSafeInteger(value) && value >= min;
const exact = (value, required) => isRecord(value) &&
  required.every((key) => Object.hasOwn(value, key)) &&
  Object.keys(value).every((key) => required.includes(key));
const iso = (value) => {
  const date = value instanceof Date ? value : new Date(value ?? Date.now());
  return date.toISOString();
};
const nowMs = (clock) => {
  if (typeof clock === 'function') {
    const value = clock();
    if (value instanceof Date) return value.getTime();
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && Number.isFinite(Date.parse(value))) return Date.parse(value);
  }
  if (clock instanceof Date) return clock.getTime();
  if (typeof clock === 'string' && Number.isFinite(Date.parse(clock))) return Date.parse(clock);
  return Date.now();
};
const normaliseRelative = (value) => value.split('\\').join('/');
const withinPrefix = (relativePath, prefix, platform) => {
  const left = platform === 'win32' ? relativePath.toLowerCase() : relativePath;
  const right = platform === 'win32' ? prefix.toLowerCase() : prefix;
  return left === right || left.startsWith(`${right}/`);
};
const defaultIo = {
  open: fsp.open,
  readFile: fsp.readFile,
  writeFile: fsp.writeFile,
  rename: fsp.rename,
  unlink: fsp.unlink,
  lstat: fsp.lstat,
  stat: fsp.stat,
  realpath: fsp.realpath,
  mkdir: fsp.mkdir,
  readdir: fsp.readdir,
};

function ioFor(options = {}) {
  return { ...defaultIo, ...options.io };
}

async function assertSafeDirectoryComponents(directory, io) {
  const absolute = path.resolve(directory);
  const parsed = path.parse(absolute);
  let current = parsed.root;
  const segments = absolute.slice(parsed.root.length).split(path.sep).filter(Boolean);
  for (const segment of segments) {
    current = path.join(current, segment);
    let info;
    try {
      info = await io.lstat(current);
    } catch (error) {
      if (error?.code === 'ENOENT') return;
      fail('automation_path_unavailable', 'An authorization directory component cannot be inspected.', 503);
    }
    if (info.isSymbolicLink() || !info.isDirectory()) {
      fail('automation_path_unsafe', 'Authorization directory components must be real directories, not links.', 503);
    }
    try {
      if (!samePath(await io.realpath(current), current)) {
        fail('automation_path_unsafe', 'Authorization directory components must be canonical.', 503);
      }
    } catch (error) {
      if (error instanceof AutomationError) throw error;
      fail('automation_path_unavailable', 'An authorization directory component cannot be resolved.', 503);
    }
  }
}

/** Stable digest of the enforcement modules the server actually loaded. */
export async function computeBuildDigest(options = {}) {
  const sources = isRecord(options.sources) ? options.sources : {};
  const hash = createHash('sha256');
  for (const name of [...BUILD_MODULES].sort()) {
    let bytes;
    if (Object.hasOwn(sources, name)) {
      const value = sources[name];
      bytes = Buffer.isBuffer(value) ? value : Buffer.from(String(value), 'utf8');
    } else {
      const url = new URL(`./${name}`, import.meta.url);
      bytes = await fsp.readFile(url);
    }
    const moduleDigest = createHash('sha256').update(bytes).digest('hex');
    hash.update(`${name}\u0000${moduleDigest}\n`, 'utf8');
  }
  return `sha256:${hash.digest('hex')}`;
}

export function computePolicyDigest(policy = AUTOMATION_POLICY) {
  return digestValue(policy);
}

// ---------------------------------------------------------------------------
// Grant/1
// ---------------------------------------------------------------------------

export function validateGrant(raw) {
  const errors = [];
  if (!exact(raw, [
    'formatVersion', 'grantId', 'generation', 'projectId', 'bindingId', 'bindingDigest',
    'checkoutKey', 'serviceId', 'serviceUrl', 'policyVersion', 'policyDigest', 'buildDigest',
    'allowedFeatureIds', 'allowedSourceRoots', 'excludedPaths', 'issuedAt', 'expiresAt', 'hmacKey',
  ])) {
    return ['grant: unexpected or missing fields'];
  }
  if (raw.formatVersion !== GRANT_FORMAT) errors.push(`formatVersion: expected ${GRANT_FORMAT}`);
  if (!GRANT_ID_PATTERN.test(raw.grantId ?? '')) errors.push('grantId: invalid stable identifier');
  if (!isSafeInt(raw.generation, 1)) errors.push('generation: expected a positive integer');
  if (!PROJECT_ID_PATTERN.test(raw.projectId ?? '')) errors.push('projectId: invalid stable identifier');
  if (!BINDING_ID_PATTERN.test(raw.bindingId ?? '')) errors.push('bindingId: invalid stable identifier');
  if (!isSha256(raw.bindingDigest)) errors.push('bindingDigest: expected sha256:<64 hex>');
  if (!CHECKOUT_KEY_PATTERN.test(raw.checkoutKey ?? '')) errors.push('checkoutKey: invalid token');
  if (!SERVICE_ID_PATTERN.test(raw.serviceId ?? '')) errors.push('serviceId: invalid stable identifier');
  if (typeof raw.serviceUrl !== 'string' || !SERVICE_URL_PATTERN.test(raw.serviceUrl)) {
    errors.push('serviceUrl: expected an exact http://127.0.0.1:<port>/ origin');
  } else {
    const port = Number(SERVICE_URL_PATTERN.exec(raw.serviceUrl)[1]);
    if (!Number.isInteger(port) || port < 1 || port > 65535) errors.push('serviceUrl: invalid port');
  }
  if (!isText(raw.policyVersion, 120)) errors.push('policyVersion: invalid policy version');
  if (!isSha256(raw.policyDigest)) errors.push('policyDigest: expected sha256:<64 hex>');
  if (!isSha256(raw.buildDigest)) errors.push('buildDigest: expected sha256:<64 hex>');
  if (!Array.isArray(raw.allowedFeatureIds) || raw.allowedFeatureIds.length === 0 || raw.allowedFeatureIds.length > 200) {
    errors.push('allowedFeatureIds: expected 1..200 feature identifiers');
  } else {
    const seen = new Set();
    for (const [index, id] of raw.allowedFeatureIds.entries()) {
      if (!FEATURE_ID_PATTERN.test(id ?? '')) errors.push(`allowedFeatureIds[${index}]: invalid feature identifier`);
      if (seen.has(id)) errors.push(`allowedFeatureIds[${index}]: duplicate identifier`);
      seen.add(id);
    }
  }
  if (!Array.isArray(raw.allowedSourceRoots) || raw.allowedSourceRoots.length === 0 || raw.allowedSourceRoots.length > 64) {
    errors.push('allowedSourceRoots: expected 1..64 relative roots');
  } else if (!raw.allowedSourceRoots.every((entry) => isSafeRelativePath(entry))) {
    errors.push('allowedSourceRoots: every root must be a safe relative path');
  }
  if (!Array.isArray(raw.excludedPaths) || raw.excludedPaths.length > 256) {
    errors.push('excludedPaths: expected at most 256 relative paths');
  } else if (!raw.excludedPaths.every((entry) => isSafeRelativePath(entry))) {
    errors.push('excludedPaths: every entry must be a safe relative path');
  }
  if (typeof raw.issuedAt !== 'string' || !Number.isFinite(Date.parse(raw.issuedAt))) errors.push('issuedAt: invalid timestamp');
  if (typeof raw.expiresAt !== 'string' || !Number.isFinite(Date.parse(raw.expiresAt))) {
    errors.push('expiresAt: invalid timestamp');
  } else if (Number.isFinite(Date.parse(raw.issuedAt))) {
    const ttl = Date.parse(raw.expiresAt) - Date.parse(raw.issuedAt);
    if (ttl <= 0) errors.push('expiresAt: must be after issuedAt');
    if (ttl > MAX_GRANT_TTL_MS) errors.push(`expiresAt: TTL exceeds ${MAX_GRANT_TTL_MS} ms`);
  }
  if (!HEX_64.test(raw.hmacKey ?? '')) errors.push('hmacKey: expected 64 lowercase hex characters');
  return errors;
}

export function normalizeGrant(raw) {
  const errors = validateGrant(raw);
  if (errors.length) fail('automation_grant_invalid', errors.join('; '), 500);
  return Object.freeze({
    formatVersion: GRANT_FORMAT,
    grantId: raw.grantId,
    generation: raw.generation,
    projectId: raw.projectId,
    bindingId: raw.bindingId,
    bindingDigest: raw.bindingDigest,
    checkoutKey: raw.checkoutKey,
    serviceId: raw.serviceId,
    serviceUrl: raw.serviceUrl,
    policyVersion: raw.policyVersion,
    policyDigest: raw.policyDigest,
    buildDigest: raw.buildDigest,
    allowedFeatureIds: Object.freeze([...raw.allowedFeatureIds]),
    allowedSourceRoots: Object.freeze([...raw.allowedSourceRoots]),
    excludedPaths: Object.freeze([...raw.excludedPaths]),
    issuedAt: raw.issuedAt,
    expiresAt: raw.expiresAt,
    hmacKey: raw.hmacKey,
  });
}

/** A grant view without the HMAC key, safe to print or log. */
export function publicGrant(grant) {
  const { hmacKey: _key, ...rest } = normalizeGrant(grant);
  return Object.freeze({
    ...rest,
    allowedFeatureIds: [...rest.allowedFeatureIds],
    allowedSourceRoots: [...rest.allowedSourceRoots],
    excludedPaths: [...rest.excludedPaths],
  });
}

/** The exact on-disk Grant/1 projection, including the HMAC key. */
function grantFileValue(grant) {
  const normalized = normalizeGrant(grant);
  return {
    formatVersion: normalized.formatVersion,
    grantId: normalized.grantId,
    generation: normalized.generation,
    projectId: normalized.projectId,
    bindingId: normalized.bindingId,
    bindingDigest: normalized.bindingDigest,
    checkoutKey: normalized.checkoutKey,
    serviceId: normalized.serviceId,
    serviceUrl: normalized.serviceUrl,
    policyVersion: normalized.policyVersion,
    policyDigest: normalized.policyDigest,
    buildDigest: normalized.buildDigest,
    allowedFeatureIds: [...normalized.allowedFeatureIds],
    allowedSourceRoots: [...normalized.allowedSourceRoots],
    excludedPaths: [...normalized.excludedPaths],
    issuedAt: normalized.issuedAt,
    expiresAt: normalized.expiresAt,
    hmacKey: normalized.hmacKey,
  };
}

/**
 * Write one Grant/1 file. Only the out-of-band CLI calls this; the service
 * never writes a grant. The file is staged, synced, renamed and read back.
 */
export async function saveGrant(filename, grant, options = {}) {
  const io = ioFor(options);
  if (!isSafeAbsolutePath(filename)) {
    fail('automation_grant_path_required', 'An explicit absolute grant path is required.', 500);
  }
  const value = grantFileValue(grant);
  if (options.lock !== undefined) await assertLockOwned(options.lock, io);
  const existing = await readBoundedJson(filename, { io, maxBytes: MAX_GRANT_BYTES, label: 'grant' });
  if (existing.exists && existing.unsafe) {
    fail('automation_grant_unreadable', 'The existing grant file is not verifiable; refusing to overwrite it.', 503);
  }
  if (existing.exists && options.replace !== true) {
    fail('automation_grant_exists', 'A grant already exists; use renew instead of create.', 409);
  }
  await writeJsonAtomic(filename, value, { io, maxBytes: MAX_GRANT_BYTES });
  return publicGrant(grant);
}

async function readBoundedJson(filename, { io, maxBytes, label }) {
  await assertSafeDirectoryComponents(path.dirname(filename), io);
  let stat;
  try {
    stat = await io.lstat(filename);
  } catch (error) {
    if (error?.code === 'ENOENT') return { exists: false, value: null };
    return { exists: true, unsafe: label };
  }
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > maxBytes) {
    return { exists: true, unsafe: label };
  }
  let text;
  try {
    text = await io.readFile(filename, 'utf8');
  } catch {
    return { exists: true, unsafe: label };
  }
  try {
    return { exists: true, value: JSON.parse(text), text };
  } catch {
    return { exists: true, unsafe: label };
  }
}

export async function loadGrant(filename, options = {}) {
  const io = ioFor(options);
  if (!isSafeAbsolutePath(filename)) fail('automation_grant_path_required', 'An explicit absolute grant path is required.', 500);
  const read = await readBoundedJson(filename, { io, maxBytes: MAX_GRANT_BYTES, label: 'grant' });
  if (read.unsafe) fail('automation_grant_unreadable', 'The grant file is not a single regular JSON file or is too large.', 500);
  if (!read.exists) fail('automation_not_configured', 'No automation grant exists in the configured authorization directory.', 503);
  return normalizeGrant(read.value);
}

/** Identity and policy/build matching for one loaded grant. */
export function assertGrantMatches(grant, expected = {}) {
  const now = nowMs(expected.now ?? expected.clock);
  if (expected.projectId !== undefined && grant.projectId !== expected.projectId) {
    fail('automation_binding_mismatch', 'The grant project does not match the fixed binding.', 403);
  }
  if (expected.bindingId !== undefined && grant.bindingId !== expected.bindingId) {
    fail('automation_binding_mismatch', 'The grant binding does not match the fixed binding.', 403);
  }
  if (expected.bindingDigest !== undefined && grant.bindingDigest !== expected.bindingDigest) {
    fail('automation_binding_mismatch', 'The grant binding digest does not match the fixed binding.', 403);
  }
  if (expected.checkoutKey !== undefined && grant.checkoutKey !== expected.checkoutKey) {
    fail('automation_checkout_mismatch', 'The grant checkout does not match the fixed binding.', 403);
  }
  if (expected.allowedFeatureIds !== undefined &&
      canonicalStringify([...grant.allowedFeatureIds].sort()) !== canonicalStringify([...expected.allowedFeatureIds].sort())) {
    fail('automation_binding_mismatch', 'The grant allowedFeatureIds do not match the fixed binding.', 403);
  }
  if (expected.allowedSourceRoots !== undefined &&
      canonicalStringify([...grant.allowedSourceRoots].map(normaliseRelative).sort()) !==
        canonicalStringify([...expected.allowedSourceRoots].map(normaliseRelative).sort())) {
    fail('automation_binding_mismatch', 'The grant allowedSourceRoots do not match the fixed binding.', 403);
  }
  if (expected.excludedPaths !== undefined &&
      canonicalStringify([...grant.excludedPaths].map(normaliseRelative).sort()) !==
        canonicalStringify([...expected.excludedPaths].map(normaliseRelative).sort())) {
    fail('automation_binding_mismatch', 'The grant excludedPaths do not match the fixed binding.', 403);
  }
  if (expected.serviceId !== undefined && grant.serviceId !== expected.serviceId) {
    fail('automation_service_mismatch', 'The grant service identity does not match this service.', 403);
  }
  if (expected.serviceUrl !== undefined && grant.serviceUrl !== expected.serviceUrl) {
    fail('automation_service_mismatch', 'The grant service URL does not match this service origin.', 403);
  }
  if (grant.policyVersion !== POLICY_VERSION) {
    fail('automation_policy_mismatch', 'The grant policy version does not match the server policy.', 403);
  }
  if (grant.policyDigest !== POLICY_DIGEST) {
    fail('automation_policy_mismatch', 'The grant policy digest does not match the server policy.', 403);
  }
  if (expected.policyDigest !== undefined && grant.policyDigest !== expected.policyDigest) {
    fail('automation_policy_mismatch', 'The grant policy digest does not match the verified build policy.', 403);
  }
  if (expected.buildDigest !== undefined && grant.buildDigest !== expected.buildDigest) {
    fail('automation_build_mismatch', 'The grant build digest does not match the loaded enforcement modules.', 403);
  }
  if (expected.allowInactive !== true && Date.parse(grant.expiresAt) <= now) {
    fail('automation_expired', 'The automation grant expired.', 403);
  }
  return true;
}

// ---------------------------------------------------------------------------
// Revocation high-water ledger
// ---------------------------------------------------------------------------

export function automationPaths(directory) {
  if (!isSafeAbsolutePath(directory)) fail('automation_path_required', 'An explicit absolute authorization directory is required.', 500);
  const resolved = path.resolve(directory);
  return {
    directory: resolved,
    lockPath: path.join(resolved, 'automation.lock'),
    revocationsPath: path.join(resolved, 'revocations.json'),
    noncesPath: path.join(resolved, 'nonces.json'),
    operationsPath: path.join(resolved, 'operations.jsonl'),
    plansDirectory: path.join(resolved, 'plans'),
  };
}

function pathContains(parent, child) {
  const relative = path.relative(path.resolve(parent), path.resolve(child));
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

/**
 * Keep authorization material outside the bound product, including when an
 * existing path component is a symlink/junction. Missing leaf directories are
 * allowed for first-time setup; every existing component is inspected.
 */
export async function assertAutomationPathScope(binding, directory, grantPath, options = {}) {
  const io = ioFor(options);
  if (!isSafeAbsolutePath(directory) || !isSafeAbsolutePath(grantPath)) {
    fail('automation_path_required', 'Absolute authorization directory and grant paths are required.', 500);
  }
  const resolvedDirectory = path.resolve(directory);
  const resolvedGrant = path.resolve(grantPath);
  const productRoot = path.resolve(binding.productRoot);
  let canonicalProductRoot;
  try {
    canonicalProductRoot = await io.realpath(productRoot);
  } catch {
    fail('automation_not_configured', 'The bound product root cannot be resolved.', 503);
  }
  if (!samePath(canonicalProductRoot, productRoot)) {
    fail('automation_not_configured', 'The bound product root must be canonical and may not be an alias.', 503);
  }
  if (pathContains(productRoot, resolvedDirectory) || pathContains(productRoot, resolvedGrant)) {
    fail('automation_not_configured', 'The authorization directory and grant must be outside the project root.', 503);
  }
  if (!samePath(path.dirname(resolvedGrant), resolvedDirectory)) {
    fail('automation_not_configured', 'The grant must live directly inside the authorization directory.', 503);
  }

  async function inspectComponents(target, kind) {
    const absolute = path.resolve(target);
    const parsed = path.parse(absolute);
    let current = parsed.root;
    const segments = absolute.slice(parsed.root.length).split(path.sep).filter(Boolean);
    for (let index = 0; index < segments.length; index += 1) {
      current = path.join(current, segments[index]);
      let info;
      try {
        info = await io.lstat(current);
      } catch (error) {
        if (error?.code === 'ENOENT') break;
        fail('automation_not_configured', 'An authorization path component cannot be inspected.', 503);
      }
      if (info.isSymbolicLink()) {
        fail('automation_not_configured', 'Authorization paths may not traverse a symlink or junction.', 503);
      }
      const final = index === segments.length - 1;
      if (!final && !info.isDirectory()) {
        fail('automation_not_configured', 'An authorization path parent is not a directory.', 503);
      }
      if (final && kind === 'directory' && !info.isDirectory()) {
        fail('automation_not_configured', 'The authorization path is not a directory.', 503);
      }
      if (final && kind === 'file' && (!info.isFile() || info.nlink !== 1)) {
        fail('automation_not_configured', 'The grant path must be a single-link regular file.', 503);
      }
      try {
        const real = await io.realpath(current);
        if (!samePath(real, current)) {
          fail('automation_not_configured', 'Authorization path components must be canonical and non-aliased.', 503);
        }
      } catch (error) {
        if (error instanceof AutomationError) throw error;
        fail('automation_not_configured', 'An authorization path component cannot be resolved.', 503);
      }
    }
  }

  await inspectComponents(resolvedDirectory, 'directory');
  await inspectComponents(resolvedGrant, 'file');
  return { directory: resolvedDirectory, grantPath: resolvedGrant };
}

function validateRevocations(raw) {
  const allowedKeys = ['formatVersion', 'projectId', 'bindingId', 'highWaterGeneration', 'issuedGenerationHighWater', 'tombstones', 'updatedAt'];
  if (!isRecord(raw) ||
      !['formatVersion', 'projectId', 'bindingId', 'highWaterGeneration', 'tombstones', 'updatedAt'].every((key) => Object.hasOwn(raw, key)) ||
      Object.keys(raw).some((key) => !allowedKeys.includes(key))) {
    return ['revocations: unexpected or missing fields'];
  }
  const errors = [];
  if (raw.formatVersion !== REVOCATIONS_FORMAT) errors.push('formatVersion: unexpected');
  if (!PROJECT_ID_PATTERN.test(raw.projectId ?? '')) errors.push('projectId: invalid');
  if (!BINDING_ID_PATTERN.test(raw.bindingId ?? '')) errors.push('bindingId: invalid');
  if (!isSafeInt(raw.highWaterGeneration, 0)) errors.push('highWaterGeneration: expected a non-negative integer');
  const issuedHighWater = raw.issuedGenerationHighWater ?? raw.highWaterGeneration;
  if (!isSafeInt(issuedHighWater, 0)) errors.push('issuedGenerationHighWater: expected a non-negative integer');
  if (raw.highWaterGeneration > issuedHighWater) errors.push('highWaterGeneration: cannot exceed issuedGenerationHighWater');
  if (typeof raw.updatedAt !== 'string' || !Number.isFinite(Date.parse(raw.updatedAt))) errors.push('updatedAt: invalid timestamp');
  if (!Array.isArray(raw.tombstones) || raw.tombstones.length > 1000) {
    errors.push('tombstones: expected at most 1000 entries');
  } else {
    let previous = 0;
    for (const [index, tombstone] of raw.tombstones.entries()) {
      if (!exact(tombstone, ['generation', 'grantId', 'revokedAt', 'reason'])) {
        errors.push(`tombstones[${index}]: unexpected or missing fields`);
        continue;
      }
      if (!isSafeInt(tombstone.generation, 1)) errors.push(`tombstones[${index}].generation: invalid`);
      if (!GRANT_ID_PATTERN.test(tombstone.grantId ?? '')) errors.push(`tombstones[${index}].grantId: invalid`);
      if (typeof tombstone.revokedAt !== 'string' || !Number.isFinite(Date.parse(tombstone.revokedAt))) errors.push(`tombstones[${index}].revokedAt: invalid`);
      if (!isText(tombstone.reason, 500)) errors.push(`tombstones[${index}].reason: invalid`);
      if (tombstone.generation <= previous) errors.push(`tombstones[${index}]: generations must be strictly increasing`);
      previous = tombstone.generation;
      if (tombstone.generation > raw.highWaterGeneration) errors.push(`tombstones[${index}]: generation exceeds highWaterGeneration`);
    }
  }
  return errors;
}

export async function readRevocations(directory, options = {}) {
  const io = ioFor(options);
  const { revocationsPath } = automationPaths(directory);
  const read = await readBoundedJson(revocationsPath, { io, maxBytes: MAX_REVOCATIONS_BYTES, label: 'revocations' });
  if (read.exists && read.unsafe) {
    fail('automation_revocations_damaged', 'The revocation ledger is not a verifiable regular JSON file.', 503);
  }
  if (!read.exists) {
    return { present: false, projectId: options.projectId ?? null, bindingId: options.bindingId ?? null, highWaterGeneration: 0, issuedGenerationHighWater: 0, tombstones: [] };
  }
  const errors = validateRevocations(read.value);
  if (errors.length) fail('automation_revocations_damaged', errors.join('; '), 503);
  if (options.projectId !== undefined && read.value.projectId !== options.projectId) {
    fail('automation_revocations_damaged', 'The revocation ledger belongs to another project.', 503);
  }
  if (options.bindingId !== undefined && read.value.bindingId !== options.bindingId) {
    fail('automation_revocations_damaged', 'The revocation ledger belongs to another binding.', 503);
  }
  return {
    present: true,
    ...read.value,
    issuedGenerationHighWater: read.value.issuedGenerationHighWater ?? read.value.highWaterGeneration,
  };
}

export async function readOperationLedger(directory, operationId, options = {}) {
  const io = ioFor(options);
  const { operationsPath } = automationPaths(directory);
  await assertSafeDirectoryComponents(path.dirname(operationsPath), io);
  let stat;
  try {
    stat = await io.lstat(operationsPath);
  } catch (error) {
    if (error?.code === 'ENOENT') return [];
    fail('automation_ledger_damaged', 'The operation ledger cannot be inspected.', 503);
  }
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > MAX_LEDGER_BYTES) {
    fail('automation_ledger_damaged', 'The operation ledger is not a verifiable regular file.', 503);
  }
  let text;
  try {
    text = await io.readFile(operationsPath, 'utf8');
  } catch {
    fail('automation_ledger_damaged', 'The operation ledger cannot be read.', 503);
  }
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  const entries = [];
  for (const line of lines) {
    if (line.trim() === '') continue;
    let record;
    try {
      record = JSON.parse(line);
    } catch {
      fail('automation_ledger_damaged', 'The operation ledger contains an unreadable line.', 503);
    }
    if (!isRecord(record) || typeof record.kind !== 'string') {
      fail('automation_ledger_damaged', 'The operation ledger contains an invalid record.', 503);
    }
    if (operationId === undefined || record.operationId === operationId) entries.push(record);
  }
  return entries;
}

async function appendLedgerRecord(directory, record, options = {}) {
  const io = ioFor(options);
  const { operationsPath } = automationPaths(directory);
  const line = `${canonicalStringify({ formatVersion: OPERATION_LEDGER_FORMAT, ...record })}\n`;
  if (Buffer.byteLength(line, 'utf8') > 64 * 1024) fail('automation_ledger_record_too_large', 'The operation ledger record is too large.', 503);
  let existing = 0;
  try {
    existing = (await io.stat(operationsPath)).size;
  } catch (error) {
    if (error?.code !== 'ENOENT') fail('automation_ledger_unavailable', 'The operation ledger cannot be inspected.', 503);
  }
  if (existing + Buffer.byteLength(line, 'utf8') > MAX_LEDGER_BYTES) {
    fail('automation_ledger_full', 'The operation ledger is full; automatic writes stop.', 503);
  }
  let handle;
  try {
    await assertSafeDirectoryComponents(path.dirname(operationsPath), io);
    await io.mkdir(path.dirname(operationsPath), { recursive: true });
    await assertSafeDirectoryComponents(path.dirname(operationsPath), io);
    handle = await io.open(operationsPath, 'a', 0o600);
    await handle.write(line);
    await handle.sync();
  } catch (error) {
    fail('automation_ledger_write_failed', 'The operation ledger could not be written; no commit may proceed.', 503, { cause: error });
  } finally {
    await handle?.close?.();
  }
  const entries = await readOperationLedger(directory, record.operationId, { io });
  const last = entries.at(-1);
  if (!last || last.kind !== record.kind || last.recordedAt !== record.recordedAt || last.payloadDigest !== record.payloadDigest) {
    fail('automation_ledger_write_unverified', 'The operation ledger could not be read back.', 503);
  }
  return { entries: entries.length, record: last };
}

// ---------------------------------------------------------------------------
// Cooperative authorization lock (independent of the state and journal locks)
// ---------------------------------------------------------------------------

async function readLockRecord(io, lockPath) {
  let text;
  try {
    text = await io.readFile(lockPath, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return undefined;
    return null;
  }
  if (typeof text !== 'string' || text.length > MAX_LOCK_BYTES) return null;
  try {
    const record = JSON.parse(text);
    return isRecord(record) ? record : null;
  } catch {
    return null;
  }
}

async function assertLockOwned(handle, io) {
  if (!handle || typeof handle.token !== 'string') fail('automation_lock_required', 'An authorization lock handle is required.', 500);
  const record = await readLockRecord(io, handle.lockPath);
  if (!record || record.token !== handle.token) {
    fail('automation_lock_unknown', 'The authorization lock ownership cannot be verified; no write was made.', 503, { details: { lockPath: handle.lockPath } });
  }
}

function publicLockOwner(record) {
  if (!record) return null;
  return { pid: record.pid ?? null, host: record.host ?? null, startedAt: record.startedAt ?? null };
}

export async function acquireAutomationLock(directory, options = {}) {
  const io = ioFor(options);
  const { lockPath } = automationPaths(directory);
  const token = randomUUID();
  const record = {
    formatVersion: AUTOMATION_LOCK_FORMAT,
    token,
    pid: options.owner?.pid ?? process.pid,
    host: options.owner?.host ?? os.hostname(),
    authorizationDirectory: path.dirname(lockPath),
    startedAt: iso(options.clock?.() ?? options.clock),
  };
  const write = async () => io.writeFile(lockPath, `${JSON.stringify(record)}\n`, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  await assertSafeDirectoryComponents(path.dirname(lockPath), io);
  try {
    await write();
  } catch (error) {
    if (error?.code === 'ENOENT') {
      try {
        await io.mkdir(path.dirname(lockPath), { recursive: true });
        await assertSafeDirectoryComponents(path.dirname(lockPath), io);
        await write();
      } catch (retryError) {
        if (retryError?.code === 'EEXIST') {
          const existing = await readLockRecord(io, lockPath);
          if (!existing) fail('automation_lock_unknown', 'An authorization lock exists but cannot be verified; writes are stopped.', 503, { details: { lockPath } });
          fail('automation_lock_held', 'The automation authorization directory is already locked.', 503, { details: { lockPath, owner: publicLockOwner(existing) } });
        }
        fail('automation_lock_unknown', 'The authorization lock could not be created; writes are stopped.', 503, { details: { lockPath } });
      }
      return { lockPath, token };
    }
    if (error?.code === 'EEXIST') {
      const existing = await readLockRecord(io, lockPath);
      if (!existing) fail('automation_lock_unknown', 'An authorization lock exists but cannot be verified; writes are stopped.', 503, { details: { lockPath } });
      fail('automation_lock_held', 'The automation authorization directory is already locked.', 503, { details: { lockPath, owner: publicLockOwner(existing) } });
    }
    const partial = await readLockRecord(io, lockPath);
    if (partial && partial.token === token) {
      try { await io.unlink(lockPath); } catch { /* leave for inspection */ }
    }
    fail('automation_lock_unknown', 'The authorization lock could not be created; writes are stopped.', 503, { details: { lockPath } });
  }
  return { lockPath, token };
}

export async function releaseAutomationLock(handle, options = {}) {
  const io = ioFor(options);
  if (!handle?.lockPath || typeof handle.token !== 'string') return false;
  await assertSafeDirectoryComponents(path.dirname(handle.lockPath), io);
  const first = await readLockRecord(io, handle.lockPath);
  if (!first || first.token !== handle.token) return false;
  const second = await readLockRecord(io, handle.lockPath);
  if (!second || second.token !== handle.token) return false;
  try {
    await io.unlink(handle.lockPath);
    return true;
  } catch {
    return false;
  }
}

export async function inspectAutomationLock(directory, options = {}) {
  const io = ioFor(options);
  const { lockPath } = automationPaths(directory);
  await assertSafeDirectoryComponents(path.dirname(lockPath), io);
  let stat;
  try {
    stat = await io.lstat(lockPath);
  } catch (error) {
    return error?.code === 'ENOENT' ? { state: 'absent' } : { state: 'unknown' };
  }
  if (!stat.isFile() || stat.isSymbolicLink()) return { state: 'unknown' };
  const record = await readLockRecord(io, lockPath);
  if (record === undefined) return { state: 'absent' };
  if (!record) return { state: 'unknown' };
  return { state: 'held', owner: publicLockOwner(record) };
}

// ---------------------------------------------------------------------------
// Nonces
// ---------------------------------------------------------------------------

function validateNonceLedger(raw) {
  if (!exact(raw, ['formatVersion', 'entries', 'updatedAt'])) return ['nonces: unexpected or missing fields'];
  const errors = [];
  if (raw.formatVersion !== NONCES_FORMAT) errors.push('formatVersion: unexpected');
  if (typeof raw.updatedAt !== 'string' || !Number.isFinite(Date.parse(raw.updatedAt))) errors.push('updatedAt: invalid timestamp');
  if (!Array.isArray(raw.entries) || raw.entries.length > MAX_NONCES) {
    errors.push(`entries: expected at most ${MAX_NONCES} entries`);
  } else {
    for (const [index, entry] of raw.entries.entries()) {
      if (!exact(entry, ['grantId', 'nonce', 'timestamp', 'recordedAt'])) {
        errors.push(`entries[${index}]: unexpected or missing fields`);
        continue;
      }
      if (!GRANT_ID_PATTERN.test(entry.grantId ?? '')) errors.push(`entries[${index}].grantId: invalid`);
      if (!NONCE_PATTERN.test(entry.nonce ?? '')) errors.push(`entries[${index}].nonce: invalid`);
      if (typeof entry.timestamp !== 'string' || !Number.isFinite(Date.parse(entry.timestamp))) errors.push(`entries[${index}].timestamp: invalid`);
      if (typeof entry.recordedAt !== 'string' || !Number.isFinite(Date.parse(entry.recordedAt))) errors.push(`entries[${index}].recordedAt: invalid`);
    }
  }
  return errors;
}

async function readNonceLedger(directory, options = {}) {
  const io = ioFor(options);
  const { noncesPath } = automationPaths(directory);
  const read = await readBoundedJson(noncesPath, { io, maxBytes: MAX_NONCES_BYTES, label: 'nonces' });
  if (read.exists && read.unsafe) fail('automation_nonces_damaged', 'The nonce ledger is not a verifiable regular JSON file.', 503);
  if (!read.exists) return { present: false, entries: [] };
  const errors = validateNonceLedger(read.value);
  if (errors.length) fail('automation_nonces_damaged', errors.join('; '), 503);
  return { present: true, entries: read.value.entries, updatedAt: read.value.updatedAt };
}

async function writeJsonAtomic(filename, value, { io, maxBytes }) {
  const body = Buffer.from(`${JSON.stringify(value, null, 2)}\n`, 'utf8');
  if (body.byteLength > maxBytes) fail('automation_record_too_large', 'The authorization record exceeds its size limit.', 503);
  const temporary = `${filename}.${process.pid}.${randomBytes(4).toString('hex')}.pending`;
  let handle;
  try {
    await assertSafeDirectoryComponents(path.dirname(filename), io);
    await io.mkdir(path.dirname(filename), { recursive: true });
    await assertSafeDirectoryComponents(path.dirname(filename), io);
    handle = await io.open(temporary, 'wx', 0o600);
    await handle.write(body);
    await handle.sync();
  } catch (error) {
    await handle?.close?.();
    try { await io.unlink(temporary); } catch { /* ignore */ }
    fail('automation_record_write_failed', 'The authorization record could not be staged.', 503, { cause: error });
  }
  await handle?.close?.();
  let renameError = null;
  try {
    await io.rename(temporary, filename);
  } catch (error) {
    renameError = error;
  }
  if (renameError) {
    try { await io.unlink(temporary); } catch { /* ignore */ }
    fail('automation_record_write_failed', 'The authorization record could not be replaced.', 503, { cause: renameError });
  }
  const read = await readBoundedJson(filename, { io, maxBytes, label: 'record' });
  if (read.unsafe || !read.exists || canonicalStringify(read.value) !== canonicalStringify(value)) {
    fail('automation_record_write_unverified', 'The authorization record could not be verified after writing.', 503);
  }
  return true;
}

export async function recordNonceLocked(directory, input, options = {}) {
  const io = ioFor(options);
  if (options.lock !== undefined) await assertLockOwned(options.lock, io);
  else fail('automation_lock_required', 'Recording a nonce requires the authorization control lock.', 500);
  const now = nowMs(options.now ?? options.clock);
  const windowMs = options.windowMs ?? AUTOMATION_POLICY.nonceWindowMs;
  const maxNonces = options.maxNonces ?? AUTOMATION_POLICY.maxNonces;
  if (!GRANT_ID_PATTERN.test(input?.grantId ?? '')) fail('automation_grant_invalid', 'A valid grant ID is required for a nonce.', 500);
  if (!NONCE_PATTERN.test(input?.nonce ?? '')) fail('automation_invalid_nonce', 'The nonce does not match the bounded token format.', 400);
  const timestamp = typeof input?.timestamp === 'string' ? input.timestamp : iso(input?.timestamp);
  const timestampMs = Date.parse(timestamp);
  if (!Number.isFinite(timestampMs)) fail('automation_timestamp_invalid', 'The request timestamp is invalid.', 401);
  if (Math.abs(now - timestampMs) > windowMs) {
    fail('automation_timestamp_invalid', 'The request timestamp is outside the accepted clock window.', 401);
  }
  const ledger = await readNonceLedger(directory, { io });
  const entries = ledger.entries.filter((entry) => {
    const seen = Date.parse(entry.timestamp);
    return Number.isFinite(seen) && now - seen <= windowMs;
  });
  if (entries.some((entry) => entry.grantId === input.grantId && entry.nonce === input.nonce)) {
    fail('automation_replay', 'This signed request nonce was already used.', 409);
  }
  if (entries.length >= maxNonces) {
    fail('automation_nonce_ledger_full', 'The nonce ledger is full; the request is refused rather than silently pruned.', 503);
  }
  entries.push({ grantId: input.grantId, nonce: input.nonce, timestamp, recordedAt: iso(now) });
  const value = { formatVersion: NONCES_FORMAT, entries, updatedAt: iso(now) };
  await writeJsonAtomic(path.join(path.resolve(directory), 'nonces.json'), value, { io, maxBytes: MAX_NONCES_BYTES });
  return { entries: entries.length, timestamp };
}

export async function recordNonce(directory, input, options = {}) {
  const io = ioFor(options);
  const lock = options.lock ?? await acquireAutomationLock(directory, { io, clock: options.clock });
  try {
    return await recordNonceLocked(directory, input, { ...options, io, lock });
  } finally {
    if (options.lock === undefined) await releaseAutomationLock(lock, { io });
  }
}

// ---------------------------------------------------------------------------
// Revocation writes
// ---------------------------------------------------------------------------

export async function writeRevocationLocked(directory, input, options = {}) {
  const io = ioFor(options);
  if (options.lock !== undefined) await assertLockOwned(options.lock, io);
  else fail('automation_lock_required', 'Writing a revocation requires the authorization control lock.', 500);
  if (!PROJECT_ID_PATTERN.test(input?.projectId ?? '')) fail('automation_revocation_invalid', 'A valid project ID is required.', 500);
  if (!BINDING_ID_PATTERN.test(input?.bindingId ?? '')) fail('automation_revocation_invalid', 'A valid binding ID is required.', 500);
  if (!isSafeInt(input?.generation, 1)) fail('automation_revocation_invalid', 'A positive generation is required.', 500);
  if (!GRANT_ID_PATTERN.test(input?.grantId ?? '')) fail('automation_revocation_invalid', 'A valid grant ID is required.', 500);
  const now = iso(options.now ?? options.clock);
  const current = await readRevocations(directory, { io, projectId: input.projectId, bindingId: input.bindingId });
  const tombstones = [...current.tombstones];
  const highWater = current.highWaterGeneration;
  if (input.generation > current.issuedGenerationHighWater) {
    fail('automation_generation_conflict', 'Cannot revoke a grant generation that was not issued.', 409);
  }
  if (input.generation <= highWater) {
    return { changed: false, highWaterGeneration: highWater, tombstones, alreadyRevoked: true };
  }
  tombstones.push({
    generation: input.generation,
    grantId: input.grantId,
    revokedAt: now,
    reason: isText(input.reason, 500) ? input.reason : 'revoked by explicit local authorization command',
  });
  const value = {
    formatVersion: REVOCATIONS_FORMAT,
    projectId: input.projectId,
    bindingId: input.bindingId,
    highWaterGeneration: input.generation,
    issuedGenerationHighWater: current.issuedGenerationHighWater,
    tombstones,
    updatedAt: now,
  };
  await writeJsonAtomic(path.join(path.resolve(directory), 'revocations.json'), value, { io, maxBytes: MAX_REVOCATIONS_BYTES });
  return { changed: true, highWaterGeneration: input.generation, tombstones, alreadyRevoked: false };
}

export async function writeRevocation(directory, input, options = {}) {
  const io = ioFor(options);
  const lock = options.lock ?? await acquireAutomationLock(directory, { io, clock: options.clock });
  try {
    return await writeRevocationLocked(directory, input, { ...options, io, lock });
  } finally {
    if (options.lock === undefined) await releaseAutomationLock(lock, { io });
  }
}

export async function assertGrantNotRevoked(directory, grant, options = {}) {
  const revocations = await readRevocations(directory, { ...options, projectId: grant.projectId, bindingId: grant.bindingId });
  if (grant.generation <= revocations.highWaterGeneration) {
    fail('automation_revoked', 'The grant generation is at or below the persisted revocation high-water mark.', 403);
  }
  if (grant.generation !== revocations.issuedGenerationHighWater) {
    fail('automation_generation_mismatch', 'The grant generation is not the current reserved generation for this binding.', 403);
  }
  return { revoked: false, highWaterGeneration: revocations.highWaterGeneration };
}

export async function reserveAutomationGenerationLocked(directory, input, options = {}) {
  const io = ioFor(options);
  if (options.lock !== undefined) await assertLockOwned(options.lock, io);
  else fail('automation_lock_required', 'Reserving a grant generation requires the authorization control lock.', 500);
  if (!PROJECT_ID_PATTERN.test(input?.projectId ?? '') || !BINDING_ID_PATTERN.test(input?.bindingId ?? '') || !isSafeInt(input?.generation, 1)) {
    fail('automation_generation_invalid', 'A project, binding and positive generation are required.', 500);
  }
  const current = await readRevocations(directory, { io, projectId: input.projectId, bindingId: input.bindingId });
  if (input.generation !== current.issuedGenerationHighWater + 1) {
    fail('automation_generation_conflict', 'The requested grant generation is not the next unused generation.', 409);
  }
  const value = {
    formatVersion: REVOCATIONS_FORMAT,
    projectId: input.projectId,
    bindingId: input.bindingId,
    highWaterGeneration: current.highWaterGeneration,
    issuedGenerationHighWater: input.generation,
    tombstones: current.tombstones,
    updatedAt: iso(options.now ?? options.clock),
  };
  await writeJsonAtomic(path.join(path.resolve(directory), 'revocations.json'), value, { io, maxBytes: MAX_REVOCATIONS_BYTES });
  return { issuedGenerationHighWater: input.generation, highWaterGeneration: current.highWaterGeneration };
}

export async function revokeAutomationGenerationLocked(directory, input, options = {}) {
  const io = ioFor(options);
  if (options.lock !== undefined) await assertLockOwned(options.lock, io);
  else fail('automation_lock_required', 'Revoking a grant generation requires the authorization control lock.', 500);
  if (!PROJECT_ID_PATTERN.test(input?.projectId ?? '') || !BINDING_ID_PATTERN.test(input?.bindingId ?? '') || !isSafeInt(input?.generation, 1)) {
    fail('automation_generation_invalid', 'A project, binding and positive generation are required.', 500);
  }
  const current = await readRevocations(directory, { io, projectId: input.projectId, bindingId: input.bindingId });
  if (input.generation > current.issuedGenerationHighWater) {
    fail('automation_generation_conflict', 'Cannot revoke a grant generation that was not issued.', 409);
  }
  const tombstones = [...current.tombstones];
  if (!tombstones.some((item) => item.generation === input.generation)) {
    tombstones.push({
      generation: input.generation,
      grantId: input.grantId,
      revokedAt: iso(options.now ?? options.clock),
      reason: isText(input.reason, 500) ? input.reason : 'revoked by explicit local authorization command',
    });
    tombstones.sort((left, right) => left.generation - right.generation);
  }
  const value = {
    formatVersion: REVOCATIONS_FORMAT,
    projectId: input.projectId,
    bindingId: input.bindingId,
    highWaterGeneration: Math.max(current.highWaterGeneration, input.generation),
    issuedGenerationHighWater: current.issuedGenerationHighWater,
    tombstones,
    updatedAt: iso(options.now ?? options.clock),
  };
  await writeJsonAtomic(path.join(path.resolve(directory), 'revocations.json'), value, { io, maxBytes: MAX_REVOCATIONS_BYTES });
  return { changed: true, highWaterGeneration: value.highWaterGeneration, issuedGenerationHighWater: value.issuedGenerationHighWater };
}

// ---------------------------------------------------------------------------
// Frozen plans
// ---------------------------------------------------------------------------

function planPathFor(directory, operationId) {
  if (!OPERATION_ID_PATTERN.test(operationId ?? '')) fail('automation_invalid_operation', 'A valid operation ID is required.', 400);
  const token = createHash('sha256').update(operationId, 'utf8').digest('hex').slice(0, 40);
  return path.join(automationPaths(directory).plansDirectory, `${token}.json`);
}

export async function saveFrozenPlan(directory, plan, options = {}) {
  const io = ioFor(options);
  validateMaintenancePlan(plan);
  const payloadDigest = digestValue(plan);
  const bytes = Buffer.byteLength(canonicalStringify(plan), 'utf8');
  if (bytes > AUTOMATION_POLICY.maxPlanBytes) fail('automation_plan_too_large', 'The plan exceeds the fixed byte budget.', 400);
  const filename = planPathFor(directory, plan.operationId);
  const value = { formatVersion: FROZEN_PLAN_FORMAT, operationId: plan.operationId, payloadDigest, plan };
  if (options.lock !== undefined) await assertLockOwned(options.lock, io);
  const existing = await readBoundedJson(filename, { io, maxBytes: MAX_FROZEN_PLAN_BYTES, label: 'plan' });
  if (existing.exists) {
    if (existing.unsafe) fail('automation_plan_storage_damaged', 'The frozen plan record is not verifiable.', 503);
    if (canonicalStringify(existing.value?.plan) === canonicalStringify(plan) && existing.value?.payloadDigest === payloadDigest) {
      return { filename, payloadDigest, bytes, replayed: true };
    }
    fail('automation_plan_conflict', 'A different frozen plan already exists for this operationId.', 409);
  }
  await writeJsonAtomic(filename, value, { io, maxBytes: MAX_FROZEN_PLAN_BYTES });
  return { filename, payloadDigest, bytes, replayed: false };
}

export async function loadFrozenPlan(directory, operationId, options = {}) {
  const io = ioFor(options);
  const filename = planPathFor(directory, operationId);
  const read = await readBoundedJson(filename, { io, maxBytes: MAX_FROZEN_PLAN_BYTES, label: 'plan' });
  if (!read.exists) fail('automation_stale_plan', 'No frozen plan exists for this operation; preview again.', 409);
  if (read.unsafe) fail('automation_plan_storage_damaged', 'The frozen plan record is not verifiable.', 503);
  const value = read.value;
  if (!exact(value, ['formatVersion', 'operationId', 'payloadDigest', 'plan']) ||
      value.formatVersion !== FROZEN_PLAN_FORMAT ||
      value.operationId !== operationId ||
      !isSha256(value.payloadDigest) ||
      !isRecord(value.plan)) {
    fail('automation_plan_storage_damaged', 'The frozen plan record is invalid.', 503);
  }
  let planDigest;
  try {
    validateMaintenancePlan(value.plan);
    planDigest = digestValue(value.plan);
  } catch (error) {
    fail('automation_plan_storage_damaged', `The frozen plan is invalid: ${error.message}`, 503);
  }
  if (planDigest !== value.payloadDigest) fail('automation_plan_storage_damaged', 'The frozen plan digest does not match its bytes.', 503);
  return { plan: value.plan, payloadDigest: value.payloadDigest, bytes: Buffer.byteLength(canonicalStringify(value.plan), 'utf8') };
}

// ---------------------------------------------------------------------------
// Request authentication
// ---------------------------------------------------------------------------

export function authenticationPayload(input) {
  return {
    purpose: AUTHENTICATION_PURPOSE,
    method: input.method,
    route: input.route,
    projectId: input.projectId,
    checkoutKey: input.checkoutKey,
    operationId: input.operationId,
    payloadDigest: input.payloadDigest,
    timestamp: input.timestamp,
    nonce: input.nonce,
  };
}

export function automationSignature(grant, input) {
  return createHmac('sha256', Buffer.from(grant.hmacKey, 'hex'))
    .update(canonicalStringify(authenticationPayload(input)))
    .digest('hex');
}

export function verifyAutomationSignature(grant, input, signature) {
  if (typeof signature !== 'string' || !HEX_64.test(signature)) {
    fail('automation_bad_signature', 'The automation signature is missing or malformed.', 401);
  }
  const expected = Buffer.from(automationSignature(grant, input), 'hex');
  const supplied = Buffer.from(signature, 'hex');
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    fail('automation_bad_signature', 'The automation signature does not match this request.', 401);
  }
  return true;
}

export function statusPayloadDigest(operationId) {
  return digestValue({ purpose: 'automation-status/1', operationId });
}

export function previewPayloadDigest(input) {
  return digestValue({
    purpose: 'automation-preview/1',
    projectId: input.projectId,
    operationId: input.operationId,
    expectedStateVersion: input.expectedStateVersion,
    expectedDigest: input.expectedDigest,
    summary: input.summary,
    changes: input.changes,
  });
}

// ---------------------------------------------------------------------------
// Fixed policy evaluation
// ---------------------------------------------------------------------------

function assertIso(value, label) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value)) || new Date(Date.parse(value)).toISOString() !== value) {
    fail('automation_plan_rejected', `${label}: expected an ISO timestamp.`, 400);
  }
}

function assertEvidencePath(item, binding) {
  if (item.path === undefined) return;
  if (!isSafeRelativePath(item.path)) {
    fail('automation_plan_rejected', `evidence ${item.id}: path must be a safe project-relative path.`, 400);
  }
  const relative = normaliseRelative(item.path);
  const excluded = binding.excludedPaths.map(normaliseRelative);
  if (excluded.some((entry) => withinPrefix(relative, entry))) {
    fail('automation_plan_rejected', `evidence ${item.id}: path is inside an excluded path.`, 400);
  }
  if (!binding.allowedSourceRoots.some((root) => withinPrefix(relative, normaliseRelative(root)))) {
    fail('automation_plan_rejected', `evidence ${item.id}: path is outside every allowedSourceRoots entry.`, 400);
  }
}

function assertEvidencePolicy(item, binding) {
  if (!isRecord(item) || typeof item.id !== 'string' || !item.id.trim()) {
    fail('automation_plan_rejected', 'evidence: every record needs a non-empty id.', 400);
  }
  if (AUTOMATION_POLICY.forbiddenEvidenceKinds.includes(item.kind)) {
    fail('automation_plan_rejected', `evidence ${item.id}: maintenance cannot fabricate ${item.kind} evidence.`, 400);
  }
  if (['test_definition', 'implementation'].includes(item.kind) && ['passed', 'failed'].includes(item.validation)) {
    fail('automation_plan_rejected', `evidence ${item.id}: a ${item.kind} record cannot claim passed or failed execution.`, 400);
  }
  if (item.kind === 'inference' && item.validation === 'passed') {
    fail('automation_plan_rejected', `evidence ${item.id}: an inference cannot claim passed validation.`, 400);
  }
  if (['test_execution', 'runtime_observation'].includes(item.kind) && item.validation === 'passed') {
    if (!isText(item.locator, 500) || typeof item.observedAt !== 'string' || !Number.isFinite(Date.parse(item.observedAt))) {
      fail('automation_plan_rejected', `evidence ${item.id}: a passed ${item.kind} requires observedAt and locator.`, 400);
    }
  }
  if (item.observedAt !== undefined) assertIso(item.observedAt, `evidence ${item.id}.observedAt`);
  assertEvidencePath(item, binding);
}

export function assertProtectedCollectionsUnchanged(before, after) {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const key of keys) {
    if (AUTOMATION_POLICY.allowedChangedKeys.includes(key)) continue;
    if (canonicalStringify(before[key]) !== canonicalStringify(after[key])) {
      fail('automation_plan_rejected', `Protected collection ${key} must not change.`, 400);
    }
  }
}

function assertAppendOnly(before, after, key) {
  const left = Array.isArray(before[key]) ? before[key] : [];
  const right = Array.isArray(after[key]) ? after[key] : [];
  if (right.length < left.length) fail('automation_plan_rejected', `${key} may not lose records.`, 400);
  if (canonicalStringify(left) !== canonicalStringify(right.slice(0, left.length))) {
    fail('automation_plan_rejected', `${key} may not be reordered or rewritten.`, 400);
  }
}

/**
 * Evaluate one plan against the fixed policy and the current state. This is a
 * pure function: it reads nothing and writes nothing. It computes the next
 * state with the same pure transition the store will use, then rejects any
 * change outside the narrow automation allowlist.
 */
export function evaluateAutomationPlan({ binding, state, digest, plan, payloadDigest, policy = AUTOMATION_POLICY }) {
  if (!isRecord(binding) || !Array.isArray(binding.allowedFeatureIds) || binding.allowedFeatureIds.length === 0) {
    fail('automation_policy_mismatch', 'The binding has no allowedFeatureIds; automation cannot be authorized.', 403);
  }
  if (!isRecord(state) || state.schemaVersion !== '0.2') {
    fail('automation_policy_mismatch', 'Automation maintenance requires a 0.2 state.', 409);
  }
  if (state.project?.id !== binding.projectId) {
    fail('automation_binding_mismatch', 'The state project does not match the binding.', 403);
  }
  if (plan.projectId !== binding.projectId) {
    fail('automation_binding_mismatch', 'The plan project does not match the binding.', 403);
  }
  validateMaintenancePlan(plan);
  const planBytes = Buffer.byteLength(canonicalStringify(plan), 'utf8');
  if (planBytes > policy.maxPlanBytes) {
    fail('automation_plan_rejected', `The plan is ${planBytes} bytes; the limit is ${policy.maxPlanBytes}.`, 400);
  }
  for (const [key, limit] of Object.entries(policy.maxChanges)) {
    if (plan.changes[key].length > limit) {
      fail('automation_plan_rejected', `changes.${key} exceeds the fixed budget of ${limit}.`, 400);
    }
  }
  const computed = digestValue(plan);
  if (payloadDigest !== undefined && payloadDigest !== computed) {
    fail('automation_plan_rejected', 'payloadDigest does not match the full plan.', 400);
  }

  let transition;
  try {
    transition = prepareMaintenanceTransition(state, digest, plan);
  } catch (error) {
    throw transitionFailure(error);
  }
  if (transition.payloadDigest !== computed) {
    fail('automation_plan_rejected', 'The transition payload digest does not match the plan.', 400);
  }
  const next = transition.state;

  assertProtectedCollectionsUnchanged(state, next);
  // Edges, evidence, checks and the single appended map update are strictly
  // append-only. Nodes are append-only by identity, but an existing allowed
  // Feature/annotation node may gain evidenceIds in place (contract §15.1), so
  // the per-node loop below enforces that evidenceIds is the only field that may
  // change. Guard deletions and reordering here.
  for (const key of ['edges', 'evidence', 'checks', 'mapUpdates']) assertAppendOnly(state, next, key);
  const beforeNodeIds = (state.nodes ?? []).map((node) => node.id);
  const afterNodeIds = (next.nodes ?? []).map((node) => node.id);
  if (
    afterNodeIds.length < beforeNodeIds.length ||
    canonicalStringify(beforeNodeIds) !== canonicalStringify(afterNodeIds.slice(0, beforeNodeIds.length))
  ) {
    fail('automation_plan_rejected', 'nodes may not be removed, reordered or replaced by id.', 400);
  }

  const beforeNodes = new Map((state.nodes ?? []).map((node) => [node.id, node]));
  const afterNodes = new Map((next.nodes ?? []).map((node) => [node.id, node]));
  const allowed = new Set(binding.allowedFeatureIds);
  for (const featureId of allowed) {
    if (beforeNodes.get(featureId)?.kind !== 'capability') {
      fail('automation_policy_mismatch', `Allowed Feature ${featureId} must resolve to an existing capability node.`, 403);
    }
  }

  for (const node of plan.changes.nodes) {
    const before = beforeNodes.get(node.id);
    const after = afterNodes.get(node.id);
    if (!after) fail('automation_plan_rejected', `node ${node.id}: missing from the next state.`, 400);
    if (!before) {
      if (!policy.annotationKinds.includes(after.kind)) {
        fail('automation_plan_rejected', `node ${node.id}: new nodes must be implementation, verification or unknown annotations.`, 400);
      }
      if (after.legacy) fail('automation_plan_rejected', `node ${node.id}: new annotations must not carry legacy fields.`, 400);
      continue;
    }
    if (before.kind !== after.kind) {
      fail('automation_plan_rejected', `node ${node.id}: automation cannot change a node kind.`, 400);
    }
    if (!allowed.has(node.id) && !policy.annotationKinds.includes(before.kind)) {
      fail('automation_plan_rejected', `node ${node.id}: only allowed Feature nodes and annotation nodes may receive evidence.`, 400);
    }
    const strip = (value) => Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'evidenceIds'));
    if (canonicalStringify(strip(before)) !== canonicalStringify(strip(after))) {
      fail('automation_plan_rejected', `node ${node.id}: automation may only append evidenceIds.`, 400);
    }
    if (!Array.isArray(after.evidenceIds) || !before.evidenceIds.every((id) => after.evidenceIds.includes(id))) {
      fail('automation_plan_rejected', `node ${node.id}: existing evidenceIds must be retained.`, 400);
    }
    for (const id of after.evidenceIds) {
      if (!before.evidenceIds.includes(id) &&
          !(state.evidence ?? []).some((item) => item.id === id) &&
          !plan.changes.evidence.some((item) => item.id === id)) {
        fail('automation_plan_rejected', `node ${node.id}: appended evidenceId ${id} does not resolve.`, 400);
      }
    }
  }

  for (const edge of plan.changes.edges) {
    if ((state.edges ?? []).some((item) => item.id === edge.id)) {
      fail('automation_plan_rejected', `edge ${edge.id}: edges are append-only.`, 400);
    }
    if (!policy.allowedEdgeKinds.includes(edge.kind)) {
      fail('automation_plan_rejected', `edge ${edge.id}: ${edge.kind} is outside the automation allowlist.`, 400);
    }
    if (!afterNodes.has(edge.from) || !afterNodes.has(edge.to)) {
      fail('automation_plan_rejected', `edge ${edge.id}: both endpoints must resolve in the next state.`, 400);
    }
    if (!allowed.has(edge.from) && !allowed.has(edge.to)) {
      fail('automation_plan_rejected', `edge ${edge.id}: at least one endpoint must be an allowed Feature.`, 400);
    }
  }

  for (const evidence of plan.changes.evidence) {
    if ((state.evidence ?? []).some((item) => item.id === evidence.id)) {
      fail('automation_plan_rejected', `evidence ${evidence.id}: evidence is append-only.`, 400);
    }
    assertEvidencePolicy(evidence, binding);
  }

  for (const check of plan.changes.checks) {
    if ((state.checks ?? []).some((item) => item.id === check.id)) {
      fail('automation_plan_rejected', `check ${check.id}: checks are append-only.`, 400);
    }
  }

  const beforeUpdates = state.mapUpdates ?? [];
  const afterUpdates = next.mapUpdates ?? [];
  if (!transition.replayed) {
    if (afterUpdates.length !== beforeUpdates.length + 1) {
      fail('automation_plan_rejected', 'Exactly one map update must be appended.', 400);
    }
  } else if (afterUpdates.length !== beforeUpdates.length) {
    fail('automation_plan_rejected', 'A replayed plan must not append another map update.', 400);
  }
  return { next, record: transition.record, replayed: transition.replayed, payloadDigest: computed, planBytes };
}

// ---------------------------------------------------------------------------
// The control object used by the service
// ---------------------------------------------------------------------------

export async function openAutomationControl(options = {}) {
  const io = ioFor(options);
  const buildDigest = options.buildDigest ?? await computeBuildDigest();
  const policyDigest = computePolicyDigest();
  let binding;
  if (options.binding !== undefined) binding = normalizeProjectBinding(options.binding);
  else if (typeof options.bindingPath === 'string') binding = await loadProjectBinding(options.bindingPath, { io });
  else fail('automation_not_configured', 'An explicit binding path or binding object is required.', 503);

  if (binding.service.mode !== 'online') {
    fail('automation_binding_not_online', 'Automation routes require an online binding with a fixed service identity.', 503);
  }
  if (!Array.isArray(binding.allowedFeatureIds) || binding.allowedFeatureIds.length === 0) {
    fail('automation_policy_mismatch', 'The binding must declare non-empty allowedFeatureIds before a grant can exist.', 403);
  }
  if (binding.policy.version !== POLICY_VERSION) {
    fail('automation_policy_mismatch', 'The binding policy version does not match the server policy.', 403);
  }
  if (binding.policy.digest !== policyDigest) {
    fail('automation_policy_mismatch', 'The binding policy digest does not match the server policy.', 403);
  }
  if (binding.policy.buildDigest !== undefined && binding.policy.buildDigest !== buildDigest) {
    fail('automation_build_mismatch', 'The binding build digest does not match the loaded enforcement modules.', 403);
  }
  if (typeof options.authorizationDirectory !== 'string' || !isSafeAbsolutePath(options.authorizationDirectory)) {
    fail('automation_not_configured', 'An explicit absolute authorizationDirectory is required.', 503);
  }
  if (typeof options.grantPath !== 'string' || !isSafeAbsolutePath(options.grantPath)) {
    fail('automation_not_configured', 'An explicit absolute grantPath is required.', 503);
  }
  const directory = path.resolve(options.authorizationDirectory);
  await assertAutomationPathScope(binding, directory, options.grantPath, { io });
  if (typeof options.serviceUrl !== 'string' || !SERVICE_URL_PATTERN.test(options.serviceUrl)) {
    fail('automation_not_configured', 'An exact loopback serviceUrl is required.', 503);
  }
  if (options.serviceUrl !== binding.service.serviceUrl) {
    fail('automation_service_mismatch', 'The actual service origin does not match the binding serviceUrl.', 403);
  }
  const serviceId = options.serviceId ?? binding.service.serviceId;
  if (typeof serviceId !== 'string' || serviceId !== binding.service.serviceId) {
    fail('automation_service_mismatch', 'The fixed serviceId does not match the binding service identity.', 403);
  }
  if (typeof options.statePath !== 'string' || !samePath(options.statePath, binding.statePath)) {
    fail('automation_binding_mismatch', 'The open state path does not match the binding statePath.', 403);
  }
  let boundState;
  try {
    const loaded = await readStateFile(options.statePath, { io });
    boundState = JSON.parse(loaded.text);
  } catch {
    fail('automation_binding_mismatch', 'The bound state could not be read as valid JSON.', 403);
  }
  const stateErrors = validateFullState(boundState);
  if (stateErrors.length) {
    fail('automation_binding_mismatch', 'The bound state failed full schema and reference validation.', 403);
  }
  if (boundState.project?.id !== binding.projectId) {
    fail('automation_binding_mismatch', 'The bound state project does not match the ProjectBinding.', 403);
  }
  const stateNodes = new Map((boundState.nodes ?? []).map((node) => [node.id, node]));
  for (const featureId of binding.allowedFeatureIds) {
    if (stateNodes.get(featureId)?.kind !== 'capability') {
      fail('automation_policy_mismatch', `Allowed Feature ${featureId} must resolve to an existing capability node.`, 403);
    }
  }
  const bindingDigestValue = bindingDigest(binding);
  const expected = {
    projectId: binding.projectId,
    bindingId: binding.bindingId,
    bindingDigest: bindingDigestValue,
    checkoutKey: binding.checkout.key,
    allowedFeatureIds: binding.allowedFeatureIds,
    allowedSourceRoots: binding.allowedSourceRoots,
    excludedPaths: binding.excludedPaths,
    serviceId,
    serviceUrl: options.serviceUrl,
    policyDigest,
    buildDigest,
  };

  async function loadGrantFile() {
    return loadGrant(options.grantPath, { io });
  }

  async function requireActiveGrant() {
    const grant = await loadGrantFile();
    assertGrantMatches(grant, { ...expected, allowInactive: false, now: options.now ?? options.clock });
    await assertGrantNotRevoked(directory, grant, { io });
    return grant;
  }

  function authenticate(input) {
    if (!isRecord(input)) fail('automation_not_authorized', 'Request authentication is required.', 403);
    if (typeof input.operationId !== 'string' || !OPERATION_ID_PATTERN.test(input.operationId)) {
      fail('automation_invalid_operation', 'A valid operationId is required.', 400);
    }
    if (!isSha256(input.payloadDigest)) fail('automation_invalid_operation', 'A full payloadDigest is required.', 400);
    if (typeof input.route !== 'string' || !Object.values(AUTOMATION_ROUTES).includes(input.route)) {
      fail('automation_not_authorized', 'The fixed automation route is required.', 403);
    }
    if (!['GET', 'POST'].includes(input.method)) fail('automation_not_authorized', 'The method is not supported.', 405);
    if (typeof input.timestamp !== 'string' || !Number.isFinite(Date.parse(input.timestamp))) {
      fail('automation_timestamp_invalid', 'The request timestamp is invalid.', 401);
    }
    const skew = Math.abs(nowMs(options.now ?? options.clock) - Date.parse(input.timestamp));
    if (skew > AUTOMATION_POLICY.nonceWindowMs) {
      fail('automation_timestamp_invalid', 'The request timestamp is outside the accepted clock window.', 401);
    }
    if (!NONCE_PATTERN.test(input.nonce ?? '')) fail('automation_bad_signature', 'The request nonce is invalid.', 401);
    return loadGrantFile().then((grant) => {
      assertGrantMatches(grant, { ...expected, allowInactive: input.allowInactive === true, now: options.now ?? options.clock });
      verifyAutomationSignature(grant, {
        method: input.method,
        route: input.route,
        projectId: grant.projectId,
        checkoutKey: grant.checkoutKey,
        operationId: input.operationId,
        payloadDigest: input.payloadDigest,
        timestamp: input.timestamp,
        nonce: input.nonce,
      }, input.signature);
      return grant;
    });
  }

  async function withControlLock(fn) {
    const lock = await acquireAutomationLock(directory, { io, clock: options.clock });
    try {
      return await fn(lock);
    } finally {
      await releaseAutomationLock(lock, { io });
    }
  }

  async function readStateReadOnly() {
    const loaded = await readStateFile(options.statePath, { io });
    let state;
    try {
      state = JSON.parse(loaded.text);
    } catch {
      fail('automation_state_unreadable', 'The current state is not valid JSON.', 503);
    }
    return { state, digest: loaded.digest, bytes: loaded.bytes };
  }

  async function preview(input, { grant, timestamp, nonce }) {
    if (!isRecord(input)) fail('automation_invalid_operation', 'A preview request is required.', 400);
    if (input.projectId !== binding.projectId) fail('automation_binding_mismatch', 'The preview project does not match the binding.', 403);
    if (!OPERATION_ID_PATTERN.test(input.operationId ?? '')) fail('automation_invalid_operation', 'A valid operationId is required.', 400);
    const computedRequestDigest = previewPayloadDigest(input);
    if (input.payloadDigest !== computedRequestDigest) {
      fail('automation_invalid_operation', 'The preview payloadDigest does not match the request content.', 400);
    }
    return withControlLock(async (lock) => {
      const active = await loadGrantFile();
      assertGrantMatches(active, { ...expected, allowInactive: false, now: options.now ?? options.clock });
      assertGrantMatches(grant ?? active, { ...expected, allowInactive: true, now: options.now ?? options.clock });
      if ((grant ?? active).grantId !== active.grantId) {
        fail('automation_not_authorized', 'The request grant does not match the active grant.', 403);
      }
      await assertGrantNotRevoked(directory, active, { io });
      await recordNonceLocked(directory, { grantId: active.grantId, nonce, timestamp }, { io, lock, now: options.now ?? options.clock });
      const { state, digest } = await readStateReadOnly();
      if (state.project?.id !== binding.projectId) fail('automation_binding_mismatch', 'The current state project does not match the binding.', 403);
      if (state.stateVersion !== input.expectedStateVersion || digest !== input.expectedDigest) {
        fail('automation_stale_plan', 'The current state version or digest changed; preview again.', 409);
      }
      const plan = {
        projectId: input.projectId,
        operationId: input.operationId,
        expectedStateVersion: input.expectedStateVersion,
        expectedDigest: input.expectedDigest,
        summary: input.summary,
        authorizationRef: `${PLAN_NAMESPACE}:${active.grantId}:${input.operationId}`,
        changes: structuredClone(input.changes),
      };
      validateMaintenancePlan(plan);
      const payloadDigest = digestValue(plan);
      const evaluation = evaluateAutomationPlan({ binding, state, digest, plan, payloadDigest });
      const saved = await saveFrozenPlan(directory, plan, { io, lock });
      return {
        ok: true,
        plan,
        payloadDigest,
        planBytes: saved.bytes,
        operationId: plan.operationId,
        replayed: evaluation.replayed,
        currentStateVersion: state.stateVersion,
        currentDigest: digest,
        grantId: active.grantId,
        generation: active.generation,
        policyVersion: POLICY_VERSION,
        policyDigest,
        buildDigest,
      };
    });
  }

  async function recordRequestNonce(grant, { nonce, timestamp }) {
    return recordNonce(directory, { grantId: grant.grantId, nonce, timestamp }, { io, now: options.now ?? options.clock });
  }

  function verifiedContext() {
    let handle = null;
    let attempt = null;
    let actualAuthorization = null;
    let committed = false;
    const context = {
      async acquireControlLock() {
        if (!handle) handle = await acquireAutomationLock(directory, { io, clock: options.clock });
        return handle;
      },
      async assertControlLock() {
        await assertLockOwned(handle, io);
        return true;
      },
      async releaseControlLock() {
        if (!handle) return false;
        const released = await releaseAutomationLock(handle, { io });
        handle = null;
        return released;
      },
      async reauthorize({ state, digest, plan: currentPlan, payloadDigest: currentDigest }) {
        await assertLockOwned(handle, io);
        const active = await requireActiveGrant();
        const evaluation = evaluateAutomationPlan({ binding, state, digest, plan: currentPlan, payloadDigest: currentDigest });
        actualAuthorization = {
          grantId: active.grantId,
          generation: active.generation,
          policyVersion: POLICY_VERSION,
          policyDigest,
          buildDigest,
          decidedAt: iso(options.now ?? options.clock),
          decision: 'authorized',
          replayed: evaluation.replayed,
        };
        return { actualAuthorization, grantId: active.grantId, generation: active.generation };
      },
      async recordAttempt({ plan: currentPlan, payloadDigest: currentDigest, state, digest }) {
        await assertLockOwned(handle, io);
        attempt = {
          kind: 'allowed_attempt',
          operationId: currentPlan.operationId,
          projectId: binding.projectId,
          bindingId: binding.bindingId,
          checkoutKey: binding.checkout.key,
          payloadDigest: currentDigest,
          expectedStateVersion: currentPlan.expectedStateVersion,
          expectedDigest: currentPlan.expectedDigest,
          observedStateVersion: state.stateVersion,
          observedDigest: digest,
          actualAuthorization,
          recordedAt: iso(options.now ?? options.clock),
        };
        await appendLedgerRecord(directory, attempt, { io });
        return attempt;
      },
      async completeAttempt({ result }) {
        if (!attempt) return null;
        await assertLockOwned(handle, io);
        committed = true;
        const record = {
          kind: 'receipt',
          operationId: attempt.operationId,
          payloadDigest: attempt.payloadDigest,
          commitStatus: result.commitStatus,
          outcome: result.outcome,
          mapUpdateId: result.mapUpdateId ?? null,
          stateVersion: result.stateVersion ?? null,
          digest: result.digest ?? null,
          changedNodeIds: result.changedNodeIds ?? [],
          addedEdgeIds: result.addedEdgeIds ?? [],
          addedEvidenceIds: result.addedEvidenceIds ?? [],
          addedCheckIds: result.addedCheckIds ?? [],
          actualAuthorization,
          recordedAt: iso(options.now ?? options.clock),
        };
        await appendLedgerRecord(directory, record, { io });
        return record;
      },
      async failAttempt({ error }) {
        if (!attempt || committed) return null;
        await assertLockOwned(handle, io);
        const record = {
          kind: 'failure',
          operationId: attempt.operationId,
          payloadDigest: attempt.payloadDigest,
          code: typeof error?.code === 'string' ? error.code : 'automation_failed',
          commitStatus: typeof error?.commitStatus === 'string' ? error.commitStatus : 'not_committed',
          actualAuthorization,
          recordedAt: iso(options.now ?? options.clock),
        };
        try {
          await appendLedgerRecord(directory, record, { io });
        } catch {
          // The original failure is more important; the ledger gap is reported
          // by the caller's error details, not masked here.
        }
        return record;
      },
    };
    return registerVerifiedAutomationContext(context);
  }

  async function describe(operationId, store) {
    if (store && typeof store.describeAutomationOperation === 'function') {
      const described = await store.describeAutomationOperation(operationId);
      return { ...described, ledger: await readOperationLedger(directory, operationId, { io }) };
    }
    return { operationId, committed: false, outcome: 'not_committed', ledger: await readOperationLedger(directory, operationId, { io }) };
  }

  return Object.freeze({
    binding,
    bindingDigest: bindingDigestValue,
    authorizationDirectory: directory,
    grantPath: options.grantPath,
    serviceId,
    serviceUrl: options.serviceUrl,
    statePath: options.statePath,
    policy: AUTOMATION_POLICY,
    policyDigest,
    buildDigest,
    expected: Object.freeze({ ...expected }),
    loadGrant: loadGrantFile,
    requireActiveGrant,
    authenticate,
    recordRequestNonce,
    preview,
    verifiedContext,
    describe,
    readOperationLedger: (operationId) => readOperationLedger(directory, operationId, { io }),
  });
}
