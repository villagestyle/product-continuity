/**
 * Independent read-only closeout status CLI/API.
 *
 * It reads only the fixed user-data binding registry and the journal under the
 * fixed user-data root. It never connects to a service, starts a host, scans
 * source, repairs anything or writes a file. Missing/empty journals report
 * `unknown`; torn or broken journals report `damaged`; neither case may render
 * "no pending".
 *
 * Stable exit codes:
 *   0 healthy snapshot       1 unexpected I/O
 *   2 usage error            3 pending state unknown
 *   4 journal damaged
 */

import { promises as fsp } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readJournal, inspectJournalLock } from './closeout-journal.mjs';
import { analyzeJournalEntries } from './closeout-model.mjs';
import {
  BINDING_MAX_BYTES,
  BindingError,
  CHECKOUT_KEY_PATTERN,
  bindingKeyFor,
  normalizeProjectBinding,
  validateProjectBinding,
} from './project-binding.mjs';

export const STATUS_FORMAT = 'CloseoutStatus/1';
export const STATUS_EXIT = Object.freeze({ ok: 0, error: 1, usage: 2, unknown: 3, damaged: 4 });
const MAX_PAGE = 100;
const DEFAULT_PAGE = 20;

const isSafeInt = (value, min = 0) => Number.isSafeInteger(value) && value >= min;

const defaultIo = {
  readFile: fsp.readFile,
  readdir: fsp.readdir,
  lstat: fsp.lstat,
};

/** Resolve the fixed per-user data root. No CLI argument or journal path. */
export function defaultDataRoot(options = {}) {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const homedir = options.homedir ?? os.homedir();
  if (platform === 'win32') {
    const base = env.LOCALAPPDATA ?? path.join(homedir, 'AppData', 'Local');
    return path.join(base, 'product-continuity', 'closeout');
  }
  const base = env.XDG_DATA_HOME ?? path.join(homedir, '.local', 'share');
  return path.join(base, 'product-continuity', 'closeout');
}

function assertDataRoot(dataRoot) {
  if (typeof dataRoot !== 'string' || !path.isAbsolute(dataRoot)) throw new BindingError('invalid_data_root', 'A fixed absolute user-data root is required.');
  return path.resolve(dataRoot);
}

export function bindingRegistryPath(dataRoot, bindingId) {
  const root = assertDataRoot(dataRoot);
  return path.join(root, 'bindings', `${bindingKeyFor(bindingId)}.json`);
}

export function journalDirectoryFor(dataRoot, bindingId, checkoutKey) {
  const root = assertDataRoot(dataRoot);
  if (!CHECKOUT_KEY_PATTERN.test(checkoutKey ?? '')) throw new BindingError('invalid_checkout_key', 'A valid checkout key is required.');
  return path.join(root, 'journal', bindingKeyFor(bindingId), checkoutKey);
}

async function readBindingFile(file, io) {
  let stat;
  try {
    stat = await io.lstat(file);
  } catch (error) {
    return error?.code === 'ENOENT' ? { status: 'unknown', reason: 'binding_missing' } : { status: 'damaged', reason: 'binding_unreadable' };
  }
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) return { status: 'damaged', reason: 'binding_unsafe' };
  if (stat.size > BINDING_MAX_BYTES) return { status: 'damaged', reason: 'binding_too_large' };
  let parsed;
  try {
    parsed = JSON.parse(await io.readFile(file, 'utf8'));
  } catch {
    return { status: 'damaged', reason: 'binding_invalid_json' };
  }
  const errors = validateProjectBinding(parsed);
  if (errors.length) return { status: 'damaged', reason: 'binding_invalid', errors };
  try {
    return { status: 'ok', binding: normalizeProjectBinding(parsed) };
  } catch (error) {
    return { status: 'damaged', reason: 'binding_invalid', errors: [error.message] };
  }
}

async function listBindingFiles(dataRoot, io) {
  const directory = path.join(dataRoot, 'bindings');
  let entries;
  try {
    entries = await io.readdir(directory, { withFileTypes: true });
  } catch (error) {
    return error?.code === 'ENOENT' ? [] : null;
  }
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => path.join(directory, entry.name))
    .sort();
}

function summarizeJournal(journal, binding, bindingId) {
  const analysis = analyzeJournalEntries(journal.entries, {
    context: { bindingId, projectId: binding.projectId, checkoutKey: binding.checkout.key },
  });
  const errors = [...analysis.errors];
  const pending = [];
  const openAttempts = [];
  let lastResult = null;
  let lastReceipt = null;
  let status = journal.status;
  let reason = journal.reason ?? null;

  const checkpointIdentity = (record) => `${record.identity?.checkpointKey}:${record.identity?.freezeGeneration}`;

  if (analysis.ok) {
    const resultKeys = new Set(analysis.results.map((item) => checkpointIdentity(item.record)));
    const latestByKey = new Map();
    for (const item of analysis.results) {
      latestByKey.set(checkpointIdentity(item.record), item);
      lastResult = item.record;
      lastReceipt = item.record.receipt;
    }

    // Pending is projected only from the latest result of each
    // binding/checkout/checkpoint/generation. A resolved commit_unknown must
    // never leak as pending after a verified or pending resolution.
    for (const item of latestByKey.values()) {
      const record = item.record;
      if (record.phase !== 'pending' && record.phase !== 'commit_unknown') continue;
      pending.push({
        bindingId,
        projectId: binding.projectId,
        checkoutKey: binding.checkout.key,
        checkpointKey: record.identity?.checkpointKey ?? null,
        freezeGeneration: record.identity?.freezeGeneration ?? null,
        closeoutId: record.closeoutId ?? null,
        phase: record.phase,
        code: record.pending?.code ?? 'unknown',
        detail: record.pending?.detail ?? '',
        responsibility: record.pending?.responsibility ?? 'system',
        nextAction: record.pending?.nextAction ?? '',
        dangerous: record.pending?.dangerous === true,
        operationId: record.operation?.operationId ?? null,
        recordedAt: item.line?.recordedAt ?? record.updatedAt ?? null,
        seq: item.line?.seq ?? null,
      });
    }

    // An attempt that was journaled (prepared/applying) without any matching
    // result is an interrupted write. It must be visible as a dangerous pending
    // item, never hidden behind "no result recorded".
    for (const item of analysis.attempts) {
      const key = checkpointIdentity(item.record);
      if (resultKeys.has(key)) continue;
      const entry = { key, ...item };
      const existing = openAttempts.findIndex((open) => open.key === key);
      if (existing >= 0) openAttempts[existing] = entry;
      else openAttempts.push(entry);
    }
    for (const attempt of openAttempts) {
      const record = attempt.record;
      pending.push({
        bindingId,
        projectId: binding.projectId,
        checkoutKey: binding.checkout.key,
        checkpointKey: record.identity?.checkpointKey ?? null,
        freezeGeneration: record.identity?.freezeGeneration ?? null,
        closeoutId: record.closeoutId ?? null,
        phase: 'commit_unknown',
        code: 'commit_unknown',
        detail: `An ${record.phase} attempt was journaled with no result; a write may have landed and the commit state is unknown.`,
        responsibility: 'system',
        nextAction: 'Probe the recorded operation by operationId and payloadDigest; never resend under a new ID.',
        dangerous: true,
        operationId: record.operation?.operationId ?? null,
        recordedAt: attempt.line?.recordedAt ?? record.updatedAt ?? null,
        seq: attempt.line?.seq ?? null,
      });
    }
  }

  if (status === 'torn_tail' || status === 'damaged') {
    status = 'damaged';
    reason = journal.reason ?? journal.status;
  } else if (!analysis.ok) {
    status = 'damaged';
    reason = 'journal_semantics_invalid';
  } else if (journal.status === 'missing' || journal.status === 'empty') {
    status = 'unknown';
    reason = journal.status === 'missing' ? 'journal_missing' : 'no_checkpoints_recorded';
  } else if (!lastResult && openAttempts.length === 0) {
    status = 'unknown';
    reason = 'no_result_recorded';
  }

  const lastAttemptRecord = openAttempts.at(-1)?.record ?? null;
  const summaryRecord = lastResult ?? lastAttemptRecord;

  return {
    status,
    reason,
    errors,
    entryCount: journal.count ?? 0,
    journalStatus: journal.status,
    guarantee: summaryRecord?.guarantee ?? null,
    lastPhase: summaryRecord?.phase ?? null,
    lastReceipt,
    pending: analysis.ok ? pending : [],
  };
}

/**
 * Load one registered binding and its journal by binding ID. No discovery.
 */
export async function loadBindingStatus(dataRoot, bindingId, options = {}) {
  const io = { ...defaultIo, ...options.io };
  const file = bindingRegistryPath(dataRoot, bindingId);
  const read = await readBindingFile(file, io);
  if (read.status !== 'ok') return { bindingId, status: read.status, reason: read.reason, errors: read.errors ?? [], pending: [] };
  const binding = read.binding;
  if (binding.bindingId !== bindingId) {
    // The requested ID names this path; a file that declares another binding
    // must never lend its journal or project identity to this request.
    return {
      bindingId,
      status: 'damaged',
      reason: 'binding_id_mismatch',
      errors: [`binding file declares ${binding.bindingId} but was requested as ${bindingId}`],
      pending: [],
    };
  }
  const directory = journalDirectoryFor(dataRoot, bindingId, binding.checkout.key);
  const journal = await readJournal(directory, { io });
  const lock = await inspectJournalLock(directory, { io });
  const summary = summarizeJournal(journal, binding, bindingId);
  if (lock.state === 'unknown' && summary.status === 'ok') {
    summary.status = 'unknown';
    summary.reason = 'lock_unknown';
  }
  return {
    bindingId,
    projectId: binding.projectId,
    checkoutKey: binding.checkout.key,
    binding,
    lock,
    ...summary,
  };
}

/**
 * Build a paginated snapshot. `dataRoot` must come from the fixed user-data
 * resolver in the CLI or from an injected test root.
 */
export async function buildStatusSnapshot(options = {}) {
  const io = { ...defaultIo, ...options.io };
  const dataRoot = assertDataRoot(options.dataRoot ?? defaultDataRoot());
  const limit = options.limit ?? DEFAULT_PAGE;
  const offset = options.offset ?? 0;
  if (!isSafeInt(limit, 1) || limit > MAX_PAGE) throw new BindingError('invalid_limit', `limit must be 1..${MAX_PAGE}`);
  if (!isSafeInt(offset, 0)) throw new BindingError('invalid_offset', 'offset must be a non-negative integer');
  if (options.bindingId !== undefined && typeof options.bindingId !== 'string') throw new BindingError('invalid_binding_id', 'bindingId must be a string');
  if (options.checkoutKey !== undefined && !CHECKOUT_KEY_PATTERN.test(options.checkoutKey)) throw new BindingError('invalid_checkout_key', 'Invalid checkout key.');

  let files;
  if (options.bindingId) {
    files = [bindingRegistryPath(dataRoot, options.bindingId)];
  } else {
    files = await listBindingFiles(dataRoot, io);
    if (files === null) {
      return {
        formatVersion: STATUS_FORMAT,
        status: 'unknown',
        reason: 'binding_registry_unreadable',
        bindings: [],
        pending: { total: 0, offset, limit, items: [], remaining: 0 },
        warnings: [],
      };
    }
  }

  const bindings = [];
  for (const file of files) {
    const bindingId = options.bindingId ?? null;
    let status;
    if (bindingId) {
      status = await loadBindingStatus(dataRoot, bindingId, { io });
    } else {
      const read = await readBindingFile(file, io);
      if (read.status !== 'ok') {
        bindings.push({ bindingId: null, status: read.status, reason: read.reason, errors: read.errors ?? [], pending: [] });
        continue;
      }
      if (path.basename(file) !== `${bindingKeyFor(read.binding.bindingId)}.json`) {
        bindings.push({
          bindingId: read.binding.bindingId,
          status: 'damaged',
          reason: 'binding_id_mismatch',
          errors: [`${path.basename(file)} declares ${read.binding.bindingId} but its file key does not match`],
          pending: [],
        });
        continue;
      }
      status = await loadBindingStatus(dataRoot, read.binding.bindingId, { io });
    }
    if (options.checkoutKey && status.checkoutKey && status.checkoutKey !== options.checkoutKey) continue;
    bindings.push(status);
  }

  const pendingItems = bindings.flatMap((binding) => binding.pending ?? []);
  pendingItems.sort((left, right) => {
    const byTime = String(right.recordedAt ?? '').localeCompare(String(left.recordedAt ?? ''));
    if (byTime !== 0) return byTime;
    const bySeq = (right.seq ?? 0) - (left.seq ?? 0);
    if (bySeq !== 0) return bySeq;
    return String(left.bindingId ?? '').localeCompare(String(right.bindingId ?? ''));
  });
  const page = pendingItems.slice(offset, offset + limit);
  const rank = { damaged: 3, unknown: 2, ok: 1 };
  let status = bindings.length === 0 ? 'unknown' : 'ok';
  let reason = bindings.length === 0 ? 'no_bindings' : null;
  for (const binding of bindings) {
    if ((rank[binding.status] ?? 2) > (rank[status] ?? 0)) {
      status = binding.status;
      reason = binding.reason ?? binding.status;
    }
  }

  return {
    formatVersion: STATUS_FORMAT,
    status,
    reason,
    bindings: bindings.map((binding) => ({
      bindingId: binding.bindingId,
      projectId: binding.projectId ?? null,
      checkoutKey: binding.checkoutKey ?? null,
      status: binding.status,
      reason: binding.reason ?? null,
      guarantee: binding.guarantee ?? null,
      lastPhase: binding.lastPhase ?? null,
      journalStatus: binding.journalStatus ?? null,
      entryCount: binding.entryCount ?? 0,
      lock: binding.lock ?? null,
      pendingCount: binding.pending?.length ?? 0,
      lastReceipt: binding.lastReceipt ?? null,
      errors: binding.errors ?? [],
    })),
    pending: {
      total: pendingItems.length,
      offset,
      limit,
      items: page,
      remaining: Math.max(0, pendingItems.length - offset - page.length),
    },
    warnings: bindings.flatMap((binding) => (binding.errors ?? []).map((error) => `${binding.bindingId ?? 'unregistered'}: ${error}`)),
  };
}

export function exitCodeFor(status) {
  if (status === 'damaged') return STATUS_EXIT.damaged;
  if (status === 'unknown') return STATUS_EXIT.unknown;
  return STATUS_EXIT.ok;
}

export function formatStatusText(snapshot) {
  const lines = [`Product continuity closeout status: ${snapshot.status.toUpperCase()}`];
  if (snapshot.reason) lines.push(`Reason: ${snapshot.reason}`);
  lines.push(`Registered bindings: ${snapshot.bindings.length}`);
  for (const binding of snapshot.bindings) {
    const guarantee = binding.guarantee ? `${binding.guarantee.level}/${binding.guarantee.basis}` : 'unknown';
    lines.push(`- ${binding.bindingId ?? '(unidentified)'} · ${binding.projectId ?? 'unknown project'} · checkout ${binding.checkoutKey ?? 'unknown'} · guarantee ${guarantee} · phase ${binding.lastPhase ?? 'unknown'} · journal ${binding.journalStatus ?? 'unknown'} · pending ${binding.pendingCount}`);
  }
  const { total, offset, items, remaining } = snapshot.pending;
  if (items.length > 0) {
    lines.push(`Pending items ${offset + 1}-${offset + items.length} of ${total}:`);
    for (const item of items) {
      lines.push(`  [${item.phase}] ${item.code} · ${item.bindingId ?? 'unknown binding'} · ${item.responsibility}${item.dangerous ? ' · DANGEROUS' : ''}`);
      lines.push(`    ${item.detail}`);
      lines.push(`    Next: ${item.nextAction}`);
    }
    if (remaining > 0) lines.push(`... ${remaining} more pending item(s); use --offset to page.`);
  } else if (snapshot.status === 'ok' && total === 0) {
    lines.push('No pending items found in the recorded checkpoints.');
  }
  if (snapshot.status === 'unknown') lines.push('Pending state is unknown; do not read this as "no pending".');
  if (snapshot.status === 'damaged') lines.push('Journal or record damage was found; do not read this as "no pending". Inspect the raw bytes manually; status never repairs them.');
  if (snapshot.warnings.length > 0) {
    lines.push('Warnings:');
    for (const warning of snapshot.warnings) lines.push(`  - ${warning}`);
  }
  return `${lines.join('\n')}\n`;
}

const USAGE = 'Usage: node scripts/closeout-status.mjs [--binding <id>] [--checkout <key>] [--limit 1..100] [--offset N] [--json]\nReads only the fixed user-data binding registry and journals. Never connects to a service, starts a host, scans source or writes a file. Exit 0 ok, 3 unknown, 4 damaged, 2 usage, 1 I/O.';

export function parseStatusArguments(args) {
  const options = {};
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === '--json') options.json = true;
    else if (argument === '--help' || argument === '-h') options.help = true;
    else if (['--binding', '--checkout', '--limit', '--offset'].includes(argument)) {
      const value = args[index + 1];
      if (value === undefined || value.startsWith('--')) return { error: `${argument} requires a value.` };
      index += 1;
      if (argument === '--binding') options.bindingId = value;
      if (argument === '--checkout') options.checkoutKey = value;
      if (argument === '--limit') options.limit = Number(value);
      if (argument === '--offset') options.offset = Number(value);
    } else {
      return { error: `Unknown argument: ${argument}` };
    }
  }
  if (options.limit !== undefined && (!Number.isSafeInteger(options.limit) || options.limit < 1 || options.limit > MAX_PAGE)) return { error: `--limit must be 1..${MAX_PAGE}.` };
  if (options.offset !== undefined && (!Number.isSafeInteger(options.offset) || options.offset < 0)) return { error: '--offset must be a non-negative integer.' };
  return options;
}

/**
 * CLI entry. `dataRoot` is injectable for tests; the real CLI uses the fixed
 * default and accepts no path argument.
 */
export async function main(argv = [], options = {}) {
  const stdout = options.stdout ?? ((text) => process.stdout.write(text));
  const stderr = options.stderr ?? ((text) => process.stderr.write(text));
  const parsed = parseStatusArguments(argv);
  if (parsed.error) {
    stderr(`${parsed.error}\n${USAGE}\n`);
    return STATUS_EXIT.usage;
  }
  if (parsed.help) {
    stdout(`${USAGE}\n`);
    return STATUS_EXIT.ok;
  }
  try {
    const snapshot = await buildStatusSnapshot({
      dataRoot: options.dataRoot ?? defaultDataRoot(),
      bindingId: parsed.bindingId,
      checkoutKey: parsed.checkoutKey,
      limit: parsed.limit,
      offset: parsed.offset,
      io: options.io,
    });
    stdout(parsed.json ? `${JSON.stringify(snapshot, null, 2)}\n` : formatStatusText(snapshot));
    return exitCodeFor(snapshot.status);
  } catch (error) {
    stderr(`${error.message}\n`);
    return error?.code === 'invalid_limit' || error?.code === 'invalid_offset' || error?.code === 'invalid_binding_id' || error?.code === 'invalid_checkout_key'
      ? STATUS_EXIT.usage
      : STATUS_EXIT.error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; });
}