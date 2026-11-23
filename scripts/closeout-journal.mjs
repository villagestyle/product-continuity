/**
 * Append-only closeout operations journal (CloseoutJournal/1).
 *
 * This module writes only its own JSONL file and lock file in a caller-supplied
 * directory. It never writes project state, never talks to a service and never
 * grants authorization. A journal entry is an operational record, not proof of
 * a graph commit or a human decision.
 *
 * Integrity policy:
 * - every line carries `seq`, `prevDigest` and a canonical `digest`;
 * - reads return only the contiguous, hash-linked prefix;
 * - a torn tail and middle corruption are reported, never truncated/repaired;
 * - a lock that exists but cannot be verified fails closed;
 * - appends are written and read back before returning.
 */

import { randomUUID } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { canonicalStringify, digestValue } from './intent-model.mjs';
import { CLOSEOUT_BUDGET } from './closeout-model.mjs';

export const CLOSEOUT_JOURNAL_FORMAT = 'CloseoutJournal/1';
export const CLOSEOUT_JOURNAL_LOCK_FORMAT = 'CloseoutJournalLock/1';
export const JOURNAL_FILENAME = 'journal.jsonl';
export const JOURNAL_LOCK_FILENAME = 'journal.lock';
export const JOURNAL_MAX_BYTES = 4 * 1024 * 1024;
export const JOURNAL_MAX_ENTRIES = 10_000;
export const JOURNAL_MAX_ENTRY_BYTES = CLOSEOUT_BUDGET.maxJournalEntryBytes;
const MAX_LOCK_BYTES = 8 * 1024;
const SHA256_PATTERN = /^sha256:[0-9a-f]{64}$/;

export class JournalError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'JournalError';
    this.code = code;
    this.details = details;
  }
}

const fail = (code, message, details) => { throw new JournalError(code, message, details); };
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isSafeInt = (value, min = 0) => Number.isSafeInteger(value) && value >= min;
const isSha256 = (value) => typeof value === 'string' && SHA256_PATTERN.test(value);
const exact = (value, required) => isRecord(value) &&
  required.every((key) => Object.hasOwn(value, key)) &&
  Object.keys(value).every((key) => required.includes(key));

const defaultIo = {
  open: fsp.open,
  readFile: fsp.readFile,
  writeFile: fsp.writeFile,
  unlink: fsp.unlink,
  lstat: fsp.lstat,
  mkdir: fsp.mkdir,
};

function iso(value) {
  const date = value instanceof Date ? value : new Date(value ?? Date.now());
  return date.toISOString();
}

export function journalPaths(directory) {
  if (typeof directory !== 'string' || !path.isAbsolute(directory)) {
    fail('journal_path_required', 'An absolute journal directory is required.');
  }
  const resolved = path.resolve(directory);
  return {
    directory: resolved,
    journalPath: path.join(resolved, JOURNAL_FILENAME),
    lockPath: path.join(resolved, JOURNAL_LOCK_FILENAME),
  };
}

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
  if (!handle || typeof handle.token !== 'string') fail('lock_required', 'A journal lock handle is required.');
  const record = await readLockRecord(io, handle.lockPath);
  if (!record || record.token !== handle.token) {
    fail('lock_lost', 'Journal lock ownership cannot be verified; no write was made.', { lockPath: handle.lockPath });
  }
}

function publicOwner(record) {
  if (!record) return null;
  return { pid: record.pid ?? null, host: record.host ?? null, startedAt: record.startedAt ?? null };
}

/**
 * Acquire the per-directory cooperative lock. Never steals a lock.
 *
 * @param {string} directory
 * @param {{io?: object, owner?: {pid?: number, host?: string}, clock?: Function|Date|string}} [options]
 */
export async function acquireJournalLock(directory, options = {}) {
  const io = { ...defaultIo, ...options.io };
  const { journalPath, lockPath } = journalPaths(directory);
  const token = randomUUID();
  const record = {
    formatVersion: CLOSEOUT_JOURNAL_LOCK_FORMAT,
    token,
    pid: options.owner?.pid ?? process.pid,
    host: options.owner?.host ?? os.hostname(),
    journalPath,
    startedAt: iso(options.clock?.() ?? options.clock),
  };
  const write = async () => io.writeFile(lockPath, `${JSON.stringify(record)}\n`, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  try {
    await write();
  } catch (error) {
    if (error?.code === 'ENOENT') {
      try {
        await io.mkdir(path.dirname(lockPath), { recursive: true });
        await write();
      } catch (retryError) {
        if (retryError?.code === 'EEXIST') {
          const existing = await readLockRecord(io, lockPath);
          if (!existing) fail('lock_unknown', 'A journal lock exists but cannot be verified; writes are stopped.', { lockPath });
          fail('lock_held', 'The closeout journal is already locked; inspect the owner instead of forcing.', { lockPath, owner: publicOwner(existing) });
        }
        fail('lock_unknown', 'The closeout journal lock could not be created; writes are stopped.', { lockPath });
      }
      return { lockPath, journalPath, token };
    }
    if (error?.code === 'EEXIST') {
      const existing = await readLockRecord(io, lockPath);
      if (!existing) fail('lock_unknown', 'A journal lock exists but cannot be verified; writes are stopped.', { lockPath });
      fail('lock_held', 'The closeout journal is already locked; inspect the owner instead of forcing.', { lockPath, owner: publicOwner(existing) });
    }
    // A partial write may have left this attempt's record. Remove only that.
    const partial = await readLockRecord(io, lockPath);
    if (partial && partial.token === token) {
      try { await io.unlink(lockPath); } catch { /* leave for inspection */ }
    }
    fail('lock_unknown', 'The closeout journal lock could not be created; writes are stopped.', { lockPath });
  }
  return { lockPath, journalPath, token };
}

/** Release only the lock whose recorded token is this handle's. */
export async function releaseJournalLock(handle, options = {}) {
  const io = { ...defaultIo, ...options.io };
  if (!handle?.lockPath || typeof handle.token !== 'string') return false;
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

/** Inspect without taking or modifying the lock. */
export async function inspectJournalLock(directory, options = {}) {
  const io = { ...defaultIo, ...options.io };
  const { lockPath } = journalPaths(directory);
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
  return { state: 'held', owner: publicOwner(record) };
}

function validateEnvelope(line, expectedSeq, previousDigest) {
  if (!exact(line, ['formatVersion', 'seq', 'prevDigest', 'digest', 'recordedAt', 'entry'])) return 'envelope';
  if (line.formatVersion !== CLOSEOUT_JOURNAL_FORMAT) return 'format';
  if (!isSafeInt(line.seq, 1) || line.seq !== expectedSeq) return 'sequence';
  if (line.prevDigest !== previousDigest) return 'prev_digest';
  if (!isSha256(line.digest)) return 'digest_shape';
  if (typeof line.recordedAt !== 'string' || Number.isNaN(Date.parse(line.recordedAt))) return 'recorded_at';
  if (!isRecord(line.entry)) return 'entry';
  if (digestValue({ seq: line.seq, prevDigest: line.prevDigest, entry: line.entry }) !== line.digest) return 'hash_mismatch';
  return null;
}

/**
 * Read the contiguous, hash-linked prefix. Read-only: never truncates,
 * repairs or deletes anything.
 *
 * @param {string} directory
 * @param {{io?: object, maxBytes?: number, maxEntries?: number, maxEntryBytes?: number}} [options]
 */
export async function readJournal(directory, options = {}) {
  const io = { ...defaultIo, ...options.io };
  const maxBytes = options.maxBytes ?? JOURNAL_MAX_BYTES;
  const maxEntries = options.maxEntries ?? JOURNAL_MAX_ENTRIES;
  const maxEntryBytes = options.maxEntryBytes ?? JOURNAL_MAX_ENTRY_BYTES;
  const { journalPath } = journalPaths(directory);
  const base = { journalPath, entries: [], count: 0, lastDigest: null, lastEntry: null, rawBytes: 0, prefixBytes: 0, reason: null, lock: null };

  let stat;
  try {
    stat = await io.lstat(journalPath);
  } catch (error) {
    if (error?.code === 'ENOENT') return { ...base, status: 'missing' };
    return { ...base, status: 'damaged', reason: 'unreadable' };
  }
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) return { ...base, status: 'damaged', reason: 'unsafe_file' };
  if (stat.size > maxBytes) return { ...base, status: 'damaged', reason: 'journal_too_large', rawBytes: stat.size };

  let text;
  try {
    text = await io.readFile(journalPath, 'utf8');
  } catch {
    return { ...base, status: 'damaged', reason: 'unreadable' };
  }
  if (typeof text !== 'string') return { ...base, status: 'damaged', reason: 'unreadable' };
  if (text.length === 0) return { ...base, status: 'empty' };

  const rawBytes = Buffer.byteLength(text, 'utf8');
  if (rawBytes > maxBytes) return { ...base, status: 'damaged', reason: 'journal_too_large', rawBytes };
  const endsWithNewline = text.endsWith('\n');
  const lines = text.split('\n');
  if (endsWithNewline) lines.pop();
  if (lines.length === 0) return { ...base, status: 'damaged', reason: 'empty_line', rawBytes };

  const entries = [];
  let prefixBytes = 0;
  let previousDigest = null;

  for (const [index, raw] of lines.entries()) {
    const isLast = index === lines.length - 1;
    const lineBytes = Buffer.byteLength(raw, 'utf8') + (isLast && !endsWithNewline ? 0 : 1);
    if (raw.length === 0) {
      return { ...base, status: 'damaged', reason: 'empty_line', entries, count: entries.length, lastDigest: previousDigest, lastEntry: entries.at(-1)?.entry ?? null, rawBytes, prefixBytes };
    }
    if (lineBytes > maxEntryBytes) {
      return { ...base, status: 'damaged', reason: 'entry_too_large', entries, count: entries.length, lastDigest: previousDigest, lastEntry: entries.at(-1)?.entry ?? null, rawBytes, prefixBytes };
    }
    let line;
    try {
      line = JSON.parse(raw);
    } catch {
      const status = isLast && !endsWithNewline ? 'torn_tail' : 'damaged';
      return { ...base, status, reason: status === 'torn_tail' ? 'incomplete_final_line' : 'invalid_json', entries, count: entries.length, lastDigest: previousDigest, lastEntry: entries.at(-1)?.entry ?? null, rawBytes, prefixBytes };
    }
    const envelopeError = validateEnvelope(line, index + 1, previousDigest);
    if (envelopeError) {
      const status = isLast && !endsWithNewline ? 'torn_tail' : 'damaged';
      return { ...base, status, reason: status === 'torn_tail' ? 'incomplete_final_line' : envelopeError, entries, count: entries.length, lastDigest: previousDigest, lastEntry: entries.at(-1)?.entry ?? null, rawBytes, prefixBytes };
    }
    if (entries.length >= maxEntries) {
      return { ...base, status: 'damaged', reason: 'too_many_entries', entries, count: entries.length, lastDigest: previousDigest, lastEntry: entries.at(-1)?.entry ?? null, rawBytes, prefixBytes };
    }
    entries.push(line);
    previousDigest = line.digest;
    prefixBytes += lineBytes;
  }

  if (!endsWithNewline) {
    // The final parsed line is complete and hash-valid but its newline is
    // missing. Report the prefix and require an explicit decision, never repair.
    return { ...base, status: 'torn_tail', reason: 'missing_final_newline', entries, count: entries.length, lastDigest: previousDigest, lastEntry: entries.at(-1)?.entry ?? null, rawBytes, prefixBytes };
  }
  return { ...base, status: 'ok', entries, count: entries.length, lastDigest: previousDigest, lastEntry: entries.at(-1)?.entry ?? null, rawBytes, prefixBytes };
}

/**
 * Append one entry. The caller must hold the lock (see
 * `appendJournalEntryLocked`). The write is synchronous and read back.
 *
 * @param {string} directory
 * @param {object} entry JSON object stored under `entry`
 * @param {{io?: object, lock?: object, clock?: Function|Date|string, maxBytes?: number, maxEntryBytes?: number, uniqueCheckpoint?: {bindingId: string, checkoutKey: string, checkpointKey: string, freezeGeneration: number}}} options
 */
export async function appendJournalEntry(directory, entry, options = {}) {
  const io = { ...defaultIo, ...options.io };
  const { journalPath, lockPath } = journalPaths(directory);
  const lock = options.lock;
  if (lock?.journalPath !== undefined && lock.journalPath !== journalPath) {
    fail('lock_required', 'The journal lock belongs to a different journal directory.');
  }
  await assertLockOwned({ ...lock, lockPath: lock?.lockPath ?? lockPath }, io);
  if (!isRecord(entry)) fail('invalid_entry', 'The journal entry must be a JSON object.');

  const maxBytes = options.maxBytes ?? JOURNAL_MAX_BYTES;
  const maxEntryBytes = options.maxEntryBytes ?? JOURNAL_MAX_ENTRY_BYTES;
  const current = await readJournal(directory, { io, maxBytes, maxEntryBytes });
  if (current.status === 'damaged') {
    fail('journal_damaged', 'The journal is damaged; appending is stopped and no repair is attempted.', { reason: current.reason, entries: current.count, journalPath });
  }
  if (current.status === 'torn_tail') {
    fail('journal_torn_tail', 'The journal has a torn tail; appending is stopped and no truncation is attempted.', { reason: current.reason, entries: current.count, journalPath });
  }
  // A missing (or empty) journal is the start of a new chain: seq 1,
  // prevDigest null. Anything else that is not a verified contiguous prefix
  // fails closed above.
  if (current.status !== 'ok' && current.status !== 'empty' && current.status !== 'missing') {
    fail('journal_unavailable', 'The journal cannot be read for append.', { status: current.status, journalPath });
  }
  const seq = current.count + 1;
  const prevDigest = current.lastDigest ?? null;
  const unique = options.uniqueCheckpoint;
  if (unique !== undefined) {
    if (!isRecord(unique) ||
        typeof unique.bindingId !== 'string' ||
        typeof unique.checkoutKey !== 'string' ||
        typeof unique.checkpointKey !== 'string' ||
        !isSafeInt(unique.freezeGeneration, 1)) {
      fail('invalid_guard', 'uniqueCheckpoint requires bindingId, checkoutKey, checkpointKey and freezeGeneration.');
    }
    const conflict = current.entries.find((line) => {
      const entry = line?.entry;
      const record = entry?.record;
      return entry?.kind === 'checkpoint' && isRecord(record) &&
        record.bindingId === unique.bindingId &&
        record.checkoutKey === unique.checkoutKey &&
        record.identity?.checkpointKey === unique.checkpointKey &&
        record.identity?.freezeGeneration === unique.freezeGeneration;
    });
    if (conflict) {
      fail('checkpoint_conflict', 'A checkpoint already exists for this binding, checkout, checkpoint and freezeGeneration; it is never overwritten.', { seq: conflict.seq });
    }
  }
  const digest = digestValue({ seq, prevDigest, entry });
  const line = { formatVersion: CLOSEOUT_JOURNAL_FORMAT, seq, prevDigest, digest, recordedAt: iso(options.clock?.() ?? options.clock), entry };
  const serialized = `${canonicalStringify(line)}\n`;
  const bytes = Buffer.byteLength(serialized, 'utf8');
  if (bytes > maxEntryBytes) fail('journal_entry_too_large', `The journal entry exceeds ${maxEntryBytes} bytes.`, { bytes });
  if (current.rawBytes + bytes > maxBytes) fail('journal_full', `The journal would exceed ${maxBytes} bytes; stop and archive explicitly.`, { bytes: current.rawBytes + bytes });

  let handle;
  try {
    handle = await io.open(journalPath, 'a', 0o600);
    await handle.write(serialized);
    await handle.sync();
  } catch {
    fail('journal_write_failed', 'The journal entry could not be written.', { journalPath });
  } finally {
    await handle?.close?.();
  }

  const after = await readJournal(directory, { io, maxBytes, maxEntryBytes });
  const last = after.entries.at(-1);
  if (after.status !== 'ok' || last?.seq !== seq || last?.digest !== digest || last?.prevDigest !== prevDigest) {
    fail('journal_write_unverified', 'The journal entry could not be verified after writing.', { seq, journalPath });
  }
  return { seq, digest, prevDigest, bytes, entryCount: after.count };
}

/** Convenience: acquire, append, release. Never hold the lock across work. */
export async function appendJournalEntryLocked(directory, entry, options = {}) {
  const lock = await acquireJournalLock(directory, options);
  try {
    return await appendJournalEntry(directory, entry, { ...options, lock });
  } finally {
    await releaseJournalLock(lock, options);
  }
}