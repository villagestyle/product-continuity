#!/usr/bin/env node
/**
 * Out-of-band authorization CLI for the restricted automation maintenance slice.
 *
 * This is the only creator/renewer/revoker of a Grant/1 and a revocation entry.
 * It never runs the service, never touches project state, never starts a test
 * runner and never inspects a ledger. It reads one explicit binding file, prints
 * the scope and TTL it is about to write, and requires an explicit `--confirm`
 * before writing anything.
 *
 * The authorization directory and grant file must live outside the project
 * root. A grant copies the binding's allowed scope verbatim; it never widens it.
 */

import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  MAX_GRANT_TTL_MS,
  POLICY_DIGEST,
  POLICY_VERSION,
  assertAutomationPathScope,
  acquireAutomationLock,
  assertGrantMatches,
  automationPaths,
  computeBuildDigest,
  computePolicyDigest,
  loadGrant,
  publicGrant,
  reserveAutomationGenerationLocked,
  readRevocations,
  revokeAutomationGenerationLocked,
  releaseAutomationLock,
  saveGrant,
  writeRevocation,
} from './automation-authorization.mjs';
import {
  bindingDigest,
  isSafeAbsolutePath,
  loadProjectBinding,
} from './project-binding.mjs';
import { digestValue } from './intent-model.mjs';
import { readStateFile, validateFullState } from './state-store.mjs';

const DAY_MS = 24 * 60 * 60 * 1000;

const USAGE = `Usage:
  node scripts/authorize-automation.mjs create --binding <binding.json> --authorization-dir <dir> [options] --confirm <token>
  node scripts/authorize-automation.mjs renew  --binding <binding.json> --authorization-dir <dir> [options] --confirm <token>
  node scripts/authorize-automation.mjs revoke --binding <binding.json> --authorization-dir <dir> [--reason <text>] --confirm <token>

Options:
  --grant <file>            Grant file (default: <authorization-dir>/grant.json)
  --ttl-days <1..30>        Grant lifetime for create/renew (default: 30)
  --expect-project <id>     Refuse unless binding.projectId matches
  --expect-binding <id>     Refuse unless binding.bindingId matches
  --expect-checkout <key>   Refuse unless binding.checkout.key matches
  --expect-service <id>     Refuse unless binding.service.serviceId matches
  --expected-build <sha256> Refuse unless the loaded enforcement build digest matches
  --expected-policy <sha256> Refuse unless the server policy digest matches
  --reason <text>           Revocation reason (revoke only)
  --confirm <token>         Required: confirm the exact scope printed by the first invocation
  --help

This is a cooperative local boundary: the grant authenticates an adapter, not a
human approval of a product meaning. Nothing here is run by the service or tests.`;

class CliError extends Error {
  constructor(code, message, exitCode = 2) {
    super(message);
    this.name = 'CliError';
    this.code = code;
    this.exitCode = exitCode;
  }
}

function parseArgs(argv) {
  const args = { action: null, confirm: null, help: false };
  const flags = new Map([
    ['--confirm', 'confirm'],
    ['--binding', 'bindingPath'],
    ['--authorization-dir', 'authorizationDirectory'],
    ['--grant', 'grantPath'],
    ['--ttl-days', 'ttlDays'],
    ['--expect-project', 'expectProject'],
    ['--expect-binding', 'expectBinding'],
    ['--expect-checkout', 'expectCheckout'],
    ['--expect-service', 'expectService'],
    ['--expected-build', 'expectedBuild'],
    ['--expected-policy', 'expectedPolicy'],
    ['--reason', 'reason'],
  ]);
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--help' || argument === '-h') {
      args.help = true;
      continue;
    }
    if (argument.startsWith('--')) {
      const equals = argument.indexOf('=');
      const name = equals === -1 ? argument : argument.slice(0, equals);
      let value = equals === -1 ? undefined : argument.slice(equals + 1);
      if (!flags.has(name)) throw new CliError('unknown_option', `Unknown option: ${name}`);
      if (value === undefined) {
        value = argv[index + 1];
        if (value === undefined || value.startsWith('--')) {
          throw new CliError('missing_value', `Missing value for ${name}.`);
        }
        index += 1;
      }
      if (name === '--confirm' && args.confirm !== null) throw new CliError('duplicate_option', '--confirm may be provided only once.');
      args[flags.get(name)] = value;
      continue;
    }
    if (args.action === null) {
      args.action = argument;
      continue;
    }
    throw new CliError('unexpected_argument', `Unexpected argument: ${argument}`);
  }
  return args;
}

function confirmationToken(scope, binding, config, directory, grantPath, reason = null) {
  return digestValue({
    purpose: 'automation-cli-confirmation/1',
    action: scope.action,
    projectId: binding.projectId,
    bindingId: binding.bindingId,
    bindingDigest: bindingDigest(binding),
    checkoutKey: binding.checkout.key,
    serviceId: binding.service.serviceId,
    serviceUrl: binding.service.serviceUrl,
    policyDigest: config.policyDigest,
    buildDigest: config.buildDigest,
    authorizationDirectory: path.resolve(directory),
    grantPath: path.resolve(grantPath),
    grantId: scope.grantId,
    generation: scope.generation,
    ttlDays: scope.ttlDays ?? null,
    reason,
    allowedFeatureIds: [...binding.allowedFeatureIds],
    allowedSourceRoots: [...binding.allowedSourceRoots],
    excludedPaths: [...binding.excludedPaths],
  });
}

function requireConfirmation(args, scope, binding, config, directory, grantPath, reason = null) {
  const expected = confirmationToken(scope, binding, config, directory, grantPath, reason);
  if (args.confirm !== expected) {
    if (args.confirm !== null) {
      throw new CliError('confirmation_mismatch', 'The confirmation token does not match the current binding, grant generation, scope and TTL. Re-run without --confirm to review the current scope.', 1);
    }
    return expected;
  }
  return expected;
}

function isoTimestamp(ms) {
  return new Date(ms).toISOString();
}

function requireAbsolute(value, label) {
  if (typeof value !== 'string' || !isSafeAbsolutePath(value)) {
    throw new CliError('invalid_path', `${label} must be an explicit absolute path.`);
  }
  return path.resolve(value);
}

async function loadBinding(args) {
  const bindingPath = requireAbsolute(args.bindingPath, '--binding');
  const binding = await loadProjectBinding(bindingPath);
  if (binding.service.mode !== 'online') {
    throw new CliError('binding_not_online', 'The binding must be online with a fixed service identity.');
  }
  if (binding.allowedFeatureIds.length === 0) {
    throw new CliError('binding_scope_empty', 'The binding declares no allowedFeatureIds; no grant can be issued.');
  }
  if (binding.policy.version !== POLICY_VERSION) {
    throw new CliError('policy_mismatch', `The binding policy version is "${binding.policy.version}", not "${POLICY_VERSION}".`);
  }
  const policyDigest = computePolicyDigest();
  if (binding.policy.digest !== policyDigest || binding.policy.digest !== POLICY_DIGEST) {
    throw new CliError('policy_mismatch', 'The binding policy digest does not match this installation.');
  }
  const buildDigest = await computeBuildDigest();
  if (binding.policy.buildDigest !== undefined && binding.policy.buildDigest !== buildDigest) {
    throw new CliError('build_mismatch', 'The binding pins a build digest that does not match this installation.');
  }
  if (args.expectedPolicy !== undefined && args.expectedPolicy !== policyDigest) {
    throw new CliError('policy_mismatch', '--expected-policy does not match this installation.');
  }
  if (args.expectedBuild !== undefined && args.expectedBuild !== buildDigest) {
    throw new CliError('build_mismatch', '--expected-build does not match this installation.');
  }
  const loadedState = await readStateFile(binding.statePath);
  let state;
  try {
    state = JSON.parse(loadedState.text);
  } catch {
    throw new CliError('state_mismatch', 'The bound state is not valid JSON.', 1);
  }
  if (validateFullState(state).length > 0 || state.project?.id !== binding.projectId) {
    throw new CliError('state_mismatch', 'The bound state is not fully valid or does not match the binding project.', 1);
  }
  const nodes = new Map((state.nodes ?? []).map((node) => [node.id, node]));
  for (const featureId of binding.allowedFeatureIds) {
    if (nodes.get(featureId)?.kind !== 'capability') {
      throw new CliError('feature_mismatch', `Allowed Feature ${featureId} must resolve to an existing capability node.`, 1);
    }
  }
  const expectations = [
    ['expectProject', binding.projectId, '--expect-project'],
    ['expectBinding', binding.bindingId, '--expect-binding'],
    ['expectCheckout', binding.checkout.key, '--expect-checkout'],
    ['expectService', binding.service.serviceId, '--expect-service'],
  ];
  for (const [key, actual, label] of expectations) {
    if (args[key] !== undefined && args[key] !== actual) {
      throw new CliError('identity_mismatch', `${label} does not match the binding (${actual}).`);
    }
  }
  return { binding, bindingPath, policyDigest, buildDigest };
}

function resolveTtlDays(args) {
  const raw = args.ttlDays ?? '30';
  if (!/^\d{1,3}$/.test(raw)) throw new CliError('invalid_ttl', '--ttl-days must be an integer.');
  const days = Number(raw);
  if (days < 1 || days * DAY_MS > MAX_GRANT_TTL_MS) {
    throw new CliError('invalid_ttl', `--ttl-days must be between 1 and ${MAX_GRANT_TTL_MS / DAY_MS}.`);
  }
  return days;
}

function describeScope({ binding, grant, ttlDays, action }) {
  return {
    action,
    projectId: binding.projectId,
    bindingId: binding.bindingId,
    checkoutKey: binding.checkout.key,
    serviceId: binding.service.serviceId,
    serviceUrl: binding.service.serviceUrl,
    grantId: grant.grantId,
    generation: grant.generation,
    issuedAt: grant.issuedAt,
    expiresAt: grant.expiresAt,
    ttlDays,
    allowedFeatureIds: [...binding.allowedFeatureIds],
    allowedSourceRoots: [...binding.allowedSourceRoots],
    excludedPaths: [...binding.excludedPaths],
  };
}

async function runCreate(config, args) {
  const { binding, policyDigest, buildDigest } = config;
  const directory = requireAbsolute(args.authorizationDirectory, '--authorization-dir');
  const grantPath = requireAbsolute(
    args.grantPath ?? path.join(directory, 'grant.json'),
    '--grant',
  );
  await assertAutomationPathScope(binding, directory, grantPath);
  automationPaths(directory);
  const ttlDays = resolveTtlDays(args);
  const now = Date.now();
  let grant;
  const lock = await acquireAutomationLock(directory);
  try {
    const existing = await loadGrant(grantPath).catch((error) => {
      if (error?.code === 'automation_not_configured') return null;
      throw error;
    });
    if (existing) {
      if (existing.projectId !== binding.projectId || existing.bindingId !== binding.bindingId) {
        throw new CliError('identity_mismatch', 'The existing grant belongs to another binding.', 1);
      }
      const currentRevocations = await readRevocations(directory, { projectId: binding.projectId, bindingId: binding.bindingId });
      if (existing.generation > currentRevocations.highWaterGeneration) {
        throw new CliError('grant_exists', 'An active grant already exists; use renew (or revoke) instead of create.', 1);
      }
    }
    const revocations = await readRevocations(directory, { projectId: binding.projectId, bindingId: binding.bindingId });
    const generation = revocations.issuedGenerationHighWater + 1;
    grant = {
      formatVersion: 'Grant/1',
      grantId: `grant:${binding.bindingId.slice('binding:'.length)}.${generation}`,
      generation,
      projectId: binding.projectId,
      bindingId: binding.bindingId,
      bindingDigest: bindingDigest(binding),
      checkoutKey: binding.checkout.key,
      serviceId: binding.service.serviceId,
      serviceUrl: binding.service.serviceUrl,
      policyVersion: POLICY_VERSION,
      policyDigest,
      buildDigest,
      allowedFeatureIds: [...binding.allowedFeatureIds],
      allowedSourceRoots: [...binding.allowedSourceRoots],
      excludedPaths: [...binding.excludedPaths],
      issuedAt: isoTimestamp(now),
      expiresAt: isoTimestamp(now + ttlDays * DAY_MS),
      hmacKey: randomBytes(32).toString('hex'),
    };
    const scope = describeScope({ binding, grant, ttlDays, action: 'create' });
    const publicView = publicGrant(grant);
    const token = requireConfirmation(args, scope, binding, config, directory, grantPath);
    if (args.confirm === null) return { confirmationRequired: true, confirmationToken: token, scope, grant: publicView };
    await reserveAutomationGenerationLocked(directory, {
      projectId: binding.projectId,
      bindingId: binding.bindingId,
      generation,
    }, { lock });
    const written = await saveGrant(grantPath, grant, { lock, replace: existing !== null });
    if (written.generation !== grant.generation) {
      throw new CliError('grant_write_unverified', 'The grant could not be read back as written.');
    }
    return { ok: true, action: 'create', confirmationToken: token, scope, grant: written, grantPath };
  } finally {
    await releaseAutomationLock(lock);
  }
}

async function runRenew(config, args) {
  const { binding, policyDigest, buildDigest, bindingPath } = config;
  const directory = requireAbsolute(args.authorizationDirectory, '--authorization-dir');
  const grantPath = requireAbsolute(
    args.grantPath ?? path.join(directory, 'grant.json'),
    '--grant',
  );
  await assertAutomationPathScope(binding, directory, grantPath);
  const ttlDays = resolveTtlDays(args);
  const lock = await acquireAutomationLock(directory);
  try {
    const current = await loadGrant(grantPath);
    assertGrantMatches(current, {
      projectId: binding.projectId,
      bindingId: binding.bindingId,
      bindingDigest: bindingDigest(binding),
      checkoutKey: binding.checkout.key,
      serviceId: binding.service.serviceId,
      serviceUrl: binding.service.serviceUrl,
      allowedFeatureIds: binding.allowedFeatureIds,
      allowedSourceRoots: binding.allowedSourceRoots,
      excludedPaths: binding.excludedPaths,
      policyDigest,
      buildDigest,
      allowInactive: true,
    });
    const revocations = await readRevocations(directory, { projectId: binding.projectId, bindingId: binding.bindingId });
    if (current.generation <= revocations.highWaterGeneration) {
      throw new CliError('revoked', 'This grant generation is revoked; create a new grant instead of renewing.', 1);
    }
    if (current.generation !== revocations.issuedGenerationHighWater) {
      throw new CliError('generation_conflict', 'The grant generation is inconsistent with the revocation high-water mark.', 1);
    }
    const now = Date.now();
    const grant = {
      ...current,
      generation: current.generation + 1,
      grantId: `grant:${binding.bindingId.slice('binding:'.length)}.${current.generation + 1}`,
      allowedFeatureIds: [...binding.allowedFeatureIds],
      allowedSourceRoots: [...binding.allowedSourceRoots],
      excludedPaths: [...binding.excludedPaths],
      policyVersion: POLICY_VERSION,
      policyDigest,
      buildDigest,
      issuedAt: isoTimestamp(now),
      expiresAt: isoTimestamp(now + ttlDays * DAY_MS),
      hmacKey: randomBytes(32).toString('hex'),
    };
    const scope = describeScope({ binding, grant, ttlDays, action: 'renew' });
    const publicView = publicGrant(grant);
    const token = requireConfirmation(args, scope, binding, config, directory, grantPath);
    if (args.confirm === null) return { confirmationRequired: true, confirmationToken: token, scope, grant: publicView, bindingPath };
    // Retire the previous generation durably before replacing it. If grant
    // replacement then fails, the result is fail-closed (no active grant) rather
    // than allowing a restored generation to survive a renewal race.
    await revokeAutomationGenerationLocked(
      directory,
      {
        projectId: binding.projectId,
        bindingId: binding.bindingId,
        grantId: current.grantId,
        generation: current.generation,
        reason: 'superseded by an explicitly confirmed renewal',
      },
      { lock },
    );
    await reserveAutomationGenerationLocked(directory, {
      projectId: binding.projectId,
      bindingId: binding.bindingId,
      generation: grant.generation,
    }, { lock });
    const written = await saveGrant(grantPath, grant, { lock, replace: true });
    if (written.generation !== grant.generation) {
      throw new CliError('grant_write_unverified', 'The renewed grant could not be read back as written.');
    }
    return { ok: true, action: 'renew', confirmationToken: token, scope, grant: written, grantPath };
  } finally {
    await releaseAutomationLock(lock);
  }
}

async function runRevoke(config, args) {
  const { binding } = config;
  const directory = requireAbsolute(args.authorizationDirectory, '--authorization-dir');
  const grantPath = requireAbsolute(
    args.grantPath ?? path.join(directory, 'grant.json'),
    '--grant',
  );
  await assertAutomationPathScope(binding, directory, grantPath);
  const lock = await acquireAutomationLock(directory);
  try {
    const grant = await loadGrant(grantPath);
    if (grant.projectId !== binding.projectId || grant.bindingId !== binding.bindingId) {
      throw new CliError('identity_mismatch', 'The grant does not belong to this binding.', 1);
    }
    const scope = {
      action: 'revoke',
      projectId: grant.projectId,
      bindingId: grant.bindingId,
      grantId: grant.grantId,
      generation: grant.generation,
    };
    const reason = typeof args.reason === 'string' && args.reason.trim() ? args.reason.trim().slice(0, 500) : 'revoked by explicit local authorization command';
    const token = requireConfirmation(args, scope, binding, config, directory, grantPath, reason);
    if (args.confirm === null) return { confirmationRequired: true, confirmationToken: token, scope };
    const result = await writeRevocation(
      directory,
      { projectId: grant.projectId, bindingId: grant.bindingId, grantId: grant.grantId, generation: grant.generation, reason },
      { lock },
    );
    const ledger = await readRevocations(directory, { projectId: grant.projectId, bindingId: grant.bindingId });
    if (!ledger.present || ledger.highWaterGeneration < grant.generation) {
      throw new CliError('revocation_unverified', 'The revocation ledger could not be read back at the expected high-water mark.', 1);
    }
    return {
      ok: true,
      action: 'revoke',
      confirmationToken: token,
      scope,
      highWaterGeneration: ledger.highWaterGeneration,
      alreadyRevoked: result.alreadyRevoked === true,
      ledgerPath: automationPaths(directory).revocationsPath,
      grantPath,
    };
  } finally {
    await releaseAutomationLock(lock);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(USAGE);
    return;
  }
  const action = args.action ?? 'create';
  if (!['create', 'renew', 'revoke'].includes(action)) {
    throw new CliError('unknown_action', `Unknown action: ${action}`);
  }
  if (args.bindingPath === undefined) throw new CliError('missing_binding', '--binding is required.');
  if (args.authorizationDirectory === undefined) {
    throw new CliError('missing_authorization_dir', '--authorization-dir is required.');
  }
  const config = await loadBinding(args);
  const result =
    action === 'create'
      ? await runCreate(config, args)
      : action === 'renew'
        ? await runRenew(config, args)
        : await runRevoke(config, args);
  const { grantPath, ledgerPath, ...printable } = result;
  console.log(JSON.stringify(printable, null, 2));
  if (result.confirmationRequired) {
    console.error('Refusing to write. Review the printed scope and TTL, then re-run with --confirm <confirmationToken>.');
    process.exitCode = 2;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    await main();
  } catch (error) {
    const code = typeof error?.code === 'string' ? error.code : 'authorization_cli_failed';
    console.error(
      JSON.stringify(
        { ok: false, code, message: error instanceof CliError ? error.message : 'The authorization command failed.' },
        null,
        2,
      ),
    );
    process.exitCode = error instanceof CliError ? error.exitCode : 1;
  }
}
