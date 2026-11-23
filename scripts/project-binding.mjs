/**
 * Explicit, fixed project binding for closeout automation (ProjectBinding/1).
 *
 * This module never discovers a binding. A caller must pass an exact file path
 * (or an already parsed object); directory names, model arguments, parent
 * folders, MCP resource lists and environment scans are not binding sources.
 * It reads no project state and follows no arbitrary path arguments beyond the
 * one explicitly supplied binding file.
 *
 * The binding is a cooperative local configuration record. It is not a grant
 * and does not authorize a write.
 */

import { createHash } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { digestValue } from './intent-model.mjs';

export const PROJECT_BINDING_FORMAT = 'ProjectBinding/1';
export const BINDING_MAX_BYTES = 16 * 1024;
export const MAX_SOURCE_ROOTS = 64;
export const BINDING_ID_PATTERN = /^binding:[A-Za-z0-9][A-Za-z0-9._-]{0,150}$/;
export const PROJECT_ID_PATTERN = /^project:[A-Za-z0-9][A-Za-z0-9._-]{0,150}$/;
export const CHECKOUT_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const FEATURE_ID_PATTERN = /^[a-z][a-z0-9_]*:[A-Za-z0-9][A-Za-z0-9._:-]{0,158}$/;
const SHA256_PATTERN = /^sha256:[0-9a-f]{64}$/;
const CHECKOUT_KINDS = ['primary', 'worktree', 'detached', 'no_git'];

export class BindingError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'BindingError';
    this.code = code;
  }
}

const fail = (code, message) => { throw new BindingError(code, message); };
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value, max = 200) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const isSha256 = (value) => typeof value === 'string' && SHA256_PATTERN.test(value);
const exact = (value, required, optional = []) => isRecord(value) &&
  required.every((key) => Object.hasOwn(value, key)) &&
  Object.keys(value).every((key) => required.includes(key) || optional.includes(key));
const hasTraversal = (value) => value.split(/[\\/]+/).some((segment) => segment === '..');

/** Reject filesystem roots, UNC/device paths and lexical traversal. */
export function isSafeAbsolutePath(value, options = {}) {
  const platform = options.platform ?? process.platform;
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048 || value.includes('\0')) return false;
  if (!path.isAbsolute(value)) return false;
  if (/^[\\/]{2}/.test(value)) return false;
  if (hasTraversal(value)) return false;
  const resolved = path.resolve(value);
  if (platform === 'win32') return resolved !== path.parse(resolved).root;
  return resolved !== path.sep;
}

/** A relative path must stay relative and may not contain `..` segments. */
export function isSafeRelativePath(value, options = {}) {
  const platform = options.platform ?? process.platform;
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 512 || value.includes('\0')) return false;
  if (value === '.' || value === '..') return false;
  if (path.isAbsolute(value) || path.win32.isAbsolute(value)) return false;
  if (platform === 'win32' && /^[a-zA-Z]:/.test(value)) return false;
  if (hasTraversal(value)) return false;
  return true;
}

export function samePath(left, right, platform = process.platform) {
  const a = path.resolve(left);
  const b = path.resolve(right);
  return platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}

function inside(parent, child, platform) {
  const relative = path.relative(parent, child);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

function checkAbsolute(value, label, platform, errors) {
  if (!isSafeAbsolutePath(value, { platform })) {
    errors.push(`${label}: expected a canonical absolute path without traversal, NUL, UNC or a filesystem root`);
  }
}

function checkRelativeList(value, label, errors, options = {}) {
  const platform = options.platform ?? process.platform;
  const max = options.max ?? 256;
  if (!Array.isArray(value) || value.length > max) {
    errors.push(`${label}: expected an array of at most ${max} entries`);
    return;
  }
  const seen = new Set();
  for (const [index, entry] of value.entries()) {
    if (!isSafeRelativePath(entry, { platform })) {
      errors.push(`${label}[${index}]: invalid relative path`);
      continue;
    }
    const key = platform === 'win32' ? entry.toLowerCase() : entry;
    if (seen.has(key)) errors.push(`${label}[${index}]: duplicate path`);
    seen.add(key);
  }
}

function validateService(service, platform, errors) {
  if (!exact(service, ['mode'], ['serviceUrl', 'serviceId'])) {
    errors.push('service: expected mode plus optional serviceUrl/serviceId');
    return;
  }
  if (!['offline', 'online'].includes(service.mode)) {
    errors.push('service.mode: expected offline or online');
    return;
  }
  if (service.mode === 'offline') {
    if (Object.hasOwn(service, 'serviceUrl') || Object.hasOwn(service, 'serviceId')) {
      errors.push('service: offline mode must not carry a service URL or identity');
    }
    return;
  }
  if (!isText(service.serviceUrl, 300) || !isText(service.serviceId, 200)) {
    errors.push('service: online mode requires serviceUrl and serviceId');
    return;
  }
  let url;
  try { url = new URL(service.serviceUrl); } catch { errors.push('service.serviceUrl: invalid URL'); return; }
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port || url.href !== `${url.origin}/`) {
    errors.push('service.serviceUrl: expected an exact http://127.0.0.1:<port>/ origin');
  }
}

/**
 * Structural validation. Performs no filesystem access; path existence and
 * realpath containment belong to `loadProjectBinding`.
 *
 * @param {unknown} raw
 * @param {{platform?: string}} [options]
 * @returns {string[]} errors (empty when valid)
 */
export function validateProjectBinding(raw, options = {}) {
  const platform = options.platform ?? process.platform;
  const errors = [];
  if (!exact(raw, ['formatVersion', 'bindingId', 'projectId', 'productRoot', 'statePath', 'allowedSourceRoots', 'checkout', 'service', 'policy'], ['excludedPaths', 'allowedFeatureIds'])) {
    return ['binding: unexpected or missing fields'];
  }
  if (raw.formatVersion !== PROJECT_BINDING_FORMAT) errors.push(`formatVersion: expected ${PROJECT_BINDING_FORMAT}`);
  if (!BINDING_ID_PATTERN.test(raw.bindingId ?? '')) errors.push('bindingId: invalid stable identifier');
  if (!PROJECT_ID_PATTERN.test(raw.projectId ?? '')) errors.push('projectId: invalid stable identifier');
  checkAbsolute(raw.productRoot, 'productRoot', platform, errors);
  checkAbsolute(raw.statePath, 'statePath', platform, errors);
  if (isSafeAbsolutePath(raw.productRoot, { platform }) && isSafeAbsolutePath(raw.statePath, { platform })) {
    const root = path.resolve(raw.productRoot);
    const state = path.resolve(raw.statePath);
    if (!inside(root, state, platform)) errors.push('statePath: must be strictly inside productRoot');
    if (!state.toLowerCase().endsWith('.json')) errors.push('statePath: expected a .json state file');
  }
  checkRelativeList(raw.allowedSourceRoots, 'allowedSourceRoots', errors, { platform, max: MAX_SOURCE_ROOTS });
  if (!Array.isArray(raw.allowedSourceRoots) || raw.allowedSourceRoots.length === 0) errors.push('allowedSourceRoots: at least one root is required');
  if (raw.excludedPaths !== undefined) checkRelativeList(raw.excludedPaths, 'excludedPaths', errors, { platform });
  if (raw.allowedFeatureIds !== undefined) {
    if (!Array.isArray(raw.allowedFeatureIds) || raw.allowedFeatureIds.length > 200) {
      errors.push('allowedFeatureIds: expected an array of at most 200 entries');
    } else {
      const seen = new Set();
      for (const [index, id] of raw.allowedFeatureIds.entries()) {
        if (!FEATURE_ID_PATTERN.test(id ?? '')) errors.push(`allowedFeatureIds[${index}]: invalid feature ID`);
        if (seen.has(id)) errors.push(`allowedFeatureIds[${index}]: duplicate feature ID`);
        seen.add(id);
      }
    }
  }
  if (!exact(raw.checkout, ['key', 'kind', 'repository'], ['revision'])) {
    errors.push('checkout: expected key, kind, repository and optional revision');
  } else {
    if (!CHECKOUT_KEY_PATTERN.test(raw.checkout.key ?? '')) errors.push('checkout.key: invalid token');
    if (!CHECKOUT_KINDS.includes(raw.checkout.kind)) errors.push('checkout.kind: invalid checkout kind');
    if (!isText(raw.checkout.repository, 300)) errors.push('checkout.repository: expected a repository identity');
    if (raw.checkout.revision !== undefined && !isText(raw.checkout.revision, 200)) errors.push('checkout.revision: invalid revision');
  }
  validateService(raw.service, platform, errors);
  if (!exact(raw.policy, ['version', 'digest'], ['buildDigest'])) {
    errors.push('policy: expected version, digest and optional buildDigest');
  } else {
    if (!isText(raw.policy.version, 120)) errors.push('policy.version: invalid policy version');
    if (!isSha256(raw.policy.digest)) errors.push('policy.digest: expected sha256:<64 hex>');
    if (raw.policy.buildDigest !== undefined && !isSha256(raw.policy.buildDigest)) errors.push('policy.buildDigest: expected sha256:<64 hex>');
  }
  return errors;
}

/**
 * Validate then return a frozen, path-normalized projection.
 *
 * @param {unknown} raw
 * @param {{platform?: string}} [options]
 * @returns {Readonly<object>}
 */
export function normalizeProjectBinding(raw, options = {}) {
  const platform = options.platform ?? process.platform;
  const errors = validateProjectBinding(raw, { platform });
  if (errors.length) fail('invalid_binding', errors.join('; '));
  const root = path.resolve(raw.productRoot);
  const statePath = path.resolve(raw.statePath);
  const checkout = {
    key: raw.checkout.key,
    kind: raw.checkout.kind,
    repository: raw.checkout.repository,
    ...(raw.checkout.revision === undefined ? {} : { revision: raw.checkout.revision }),
  };
  const service = { mode: raw.service.mode, ...(raw.service.mode === 'online' ? { serviceUrl: raw.service.serviceUrl, serviceId: raw.service.serviceId } : {}) };
  const policy = { version: raw.policy.version, digest: raw.policy.digest, ...(raw.policy.buildDigest === undefined ? {} : { buildDigest: raw.policy.buildDigest }) };
  return Object.freeze({
    formatVersion: PROJECT_BINDING_FORMAT,
    bindingId: raw.bindingId,
    projectId: raw.projectId,
    productRoot: root,
    statePath,
    allowedSourceRoots: Object.freeze([...raw.allowedSourceRoots]),
    excludedPaths: Object.freeze([...(raw.excludedPaths ?? [])]),
    allowedFeatureIds: Object.freeze([...(raw.allowedFeatureIds ?? [])]),
    checkout: Object.freeze(checkout),
    service: Object.freeze(service),
    policy: Object.freeze(policy),
  });
}

/** Deterministic directory token; the raw binding ID never becomes a path. */
export function bindingKeyFor(bindingId) {
  if (!BINDING_ID_PATTERN.test(bindingId ?? '')) fail('invalid_binding_id', 'A valid binding ID is required.');
  return `b_${createHash('sha256').update(`${PROJECT_BINDING_FORMAT}\n${bindingId}`, 'utf8').digest('hex').slice(0, 32)}`;
}

/** Stable digest of a normalized binding, for registration comparison. */
export function bindingDigest(binding) {
  return digestValue(normalizeProjectBinding(binding));
}

/**
 * Check that an observation belongs to this binding and checkout.
 *
 * @param {object} binding normalized binding
 * @param {{projectId?: unknown, checkoutKey?: unknown}} observation
 * @returns {string[]}
 */
export function validateBindingMatch(binding, observation) {
  const errors = [];
  if (!isRecord(observation)) return ['observation: expected an object'];
  if (observation.projectId !== binding.projectId) errors.push('observation.projectId does not match the binding');
  if (observation.checkoutKey !== binding.checkout.key) errors.push('observation.checkoutKey does not match the binding');
  return errors;
}

const normalizeRelative = (value) => value.split('\\').join('/');

function withinPrefix(relativePath, prefix, platform) {
  const pathValue = platform === 'win32' ? relativePath.toLowerCase() : relativePath;
  const prefixValue = platform === 'win32' ? prefix.toLowerCase() : prefix;
  return pathValue === prefixValue || pathValue.startsWith(`${prefixValue}/`);
}

/**
 * Attribute every observed path to the binding's declared scope. No I/O, no
 * session or model input: only binding.allowedSourceRoots / excludedPaths and
 * the frozen observation are compared.
 *
 * Codes:
 * - `path_out_of_scope`: unsafe/traversal path, outside every allowed source
 *   root, or inside an excluded path.
 * - `scope_attribution_unverified`: the binding has no usable source roots, the
 *   frozen `fileCount` does not equal the number of frozen `paths`, or the scope
 *   claims files but lists no attributable path.
 *
 * @param {object} binding normalized binding
 * @param {object} observation CloseoutObservation/1
 * @param {{platform?: string}} [options]
 * @returns {{code: string, detail: string}[]}
 */
export function validateScopeAttribution(binding, observation, options = {}) {
  const platform = options.platform ?? process.platform;
  const gaps = [];
  const roots = Array.isArray(binding?.allowedSourceRoots) ? binding.allowedSourceRoots : [];
  const usableRoots = roots.filter((root) => typeof root === 'string' && isSafeRelativePath(root, { platform }));
  if (usableRoots.length === 0) {
    gaps.push({
      code: 'scope_attribution_unverified',
      detail: 'The binding declares no usable allowedSourceRoots, so no observed path can be attributed to this project.',
    });
    return gaps;
  }
  const excluded = (Array.isArray(binding?.excludedPaths) ? binding.excludedPaths : [])
    .filter((entry) => typeof entry === 'string')
    .map(normalizeRelative);

  const scope = observation?.scope;
  const paths = Array.isArray(scope?.paths) ? scope.paths : [];
  if (Number.isSafeInteger(scope?.fileCount) && scope.fileCount !== paths.length) {
    gaps.push({
      code: 'scope_attribution_unverified',
      detail: `The scope declares ${scope.fileCount} file(s) but freezes ${paths.length} path(s); every related file path must be frozen before analysis.`,
    });
    return gaps;
  }
  const changes = Array.isArray(observation?.changes) ? observation.changes : [];
  const candidates = [
    ...paths.map((entry) => ({ source: 'scope.paths', path: entry })),
    ...changes
      .map((change, index) => ({ source: `changes[${index}].path`, path: change?.path, index }))
      .filter((candidate) => candidate.path !== undefined),
  ];

  if (candidates.length === 0 && Number.isSafeInteger(scope?.fileCount) && scope.fileCount > 0) {
    gaps.push({
      code: 'scope_attribution_unverified',
      detail: `The scope claims ${scope.fileCount} file(s) but lists no path that can be attributed to the binding.`,
    });
    return gaps;
  }

  for (const { source, path: value } of candidates) {
    if (!isSafeRelativePath(value, { platform })) {
      gaps.push({ code: 'path_out_of_scope', detail: `${source}: ${JSON.stringify(value)} is not a safe project-relative path.` });
      continue;
    }
    const relative = normalizeRelative(value);
    const hit = excluded.find((entry) => withinPrefix(relative, entry, platform));
    if (hit !== undefined) {
      gaps.push({ code: 'path_out_of_scope', detail: `${source}: ${relative} is inside excluded path ${hit}.` });
      continue;
    }
    if (!usableRoots.some((root) => withinPrefix(relative, normalizeRelative(root), platform))) {
      gaps.push({ code: 'path_out_of_scope', detail: `${source}: ${relative} is outside every allowedSourceRoots entry.` });
    }
  }
  return gaps;
}

const defaultIo = {
  lstat: fsp.lstat,
  readFile: fsp.readFile,
  realpath: fsp.realpath,
  stat: fsp.stat,
};

async function realpathOrFail(io, target, label) {
  try {
    return await io.realpath(target);
  } catch {
    fail('binding_path_unavailable', `${label} cannot be resolved on this machine.`);
  }
}

/**
 * Read one explicitly named binding file. No discovery, no glob, no directory
 * scan. With `requireExisting: true` (default) the product root, state file and
 * source roots are realpath-checked for containment; bindings must not follow
 * an escaping symlink/reparse point.
 *
 * @param {string} filename
 * @param {{io?: object, platform?: string, requireExisting?: boolean}} [options]
 * @returns {Promise<Readonly<object>>}
 */
export async function loadProjectBinding(filename, options = {}) {
  const io = { ...defaultIo, ...options.io };
  const platform = options.platform ?? process.platform;
  if (!isSafeAbsolutePath(filename, { platform })) fail('binding_path_required', 'An explicit absolute binding file path is required.');
  let stat;
  try {
    stat = await io.lstat(filename);
  } catch (error) {
    fail(error?.code === 'ENOENT' ? 'binding_missing' : 'binding_unreadable', 'The binding file cannot be inspected.');
  }
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) fail('binding_unsafe', 'The binding must be a single-link regular file.');
  if (stat.size > BINDING_MAX_BYTES) fail('binding_too_large', `The binding exceeds ${BINDING_MAX_BYTES} bytes.`);
  let parsed;
  try {
    parsed = JSON.parse(await io.readFile(filename, 'utf8'));
  } catch (error) {
    if (error instanceof BindingError) throw error;
    fail('binding_unreadable', 'The binding is not valid JSON.');
  }
  const binding = normalizeProjectBinding(parsed, { platform });
  if (options.requireExisting === false) return binding;

  const root = await realpathOrFail(io, binding.productRoot, 'productRoot');
  if (!samePath(root, binding.productRoot, platform)) fail('binding_root_mismatch', 'productRoot resolves to a different path.');
  const state = await realpathOrFail(io, binding.statePath, 'statePath');
  if (!samePath(state, binding.statePath, platform)) fail('binding_state_mismatch', 'statePath resolves to a different path (symlink, reparse point or case alias).');
  if (!inside(root, state, platform)) fail('binding_state_escape', 'statePath escapes the resolved product root.');

  for (const relative of binding.allowedSourceRoots) {
    const target = path.resolve(root, relative);
    const resolved = await realpathOrFail(io, target, `allowedSourceRoots (${relative})`);
    if (!inside(root, resolved, platform)) fail('source_root_escape', `Source root escapes the product root: ${relative}`);
    let targetStat;
    try { targetStat = await io.stat(resolved); } catch { fail('source_root_unavailable', `Source root cannot be inspected: ${relative}`); }
    if (!targetStat.isDirectory()) fail('source_root_not_directory', `Source root is not a directory: ${relative}`);
  }
  return binding;
}