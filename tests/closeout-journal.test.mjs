import assert from 'node:assert/strict';
import test from 'node:test';
import { appendFile, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  JOURNAL_FILENAME,
  acquireJournalLock,
  appendJournalEntry,
  appendJournalEntryLocked,
  inspectJournalLock,
  journalPaths,
  readJournal,
  releaseJournalLock,
} from '../scripts/closeout-journal.mjs';
import { digestValue } from '../scripts/intent-model.mjs';
import { makeTempDir } from './closeout-fixtures.mjs';

async function withDir(fn) {
  const directory = await makeTempDir('pc-closeout-journal-');
  try {
    return await fn(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test('append creates a contiguous canonical hash chain and reads it back', async () => {
  await withDir(async (directory) => {
    const first = await appendJournalEntryLocked(directory, { kind: 'checkpoint', note: 'one' });
    const second = await appendJournalEntryLocked(directory, { kind: 'result', note: 'two' });
    assert.equal(first.seq, 1);
    assert.equal(second.seq, 2);
    assert.equal(second.prevDigest, first.digest);
    const read = await readJournal(directory);
    assert.equal(read.status, 'ok');
    assert.equal(read.count, 2);
    assert.equal(read.entries[1].prevDigest, read.entries[0].digest);
    assert.deepEqual(read.entries[1].entry, { kind: 'result', note: 'two' });
    assert.equal(read.lastDigest, second.digest);
    const lock = await inspectJournalLock(directory);
    assert.equal(lock.state, 'absent');
  });
});

test('a torn tail is reported and blocks appends without truncation', async () => {
  await withDir(async (directory) => {
    await appendJournalEntryLocked(directory, { kind: 'checkpoint', note: 'one' });
    await appendFile(path.join(directory, JOURNAL_FILENAME), '{"formatVersion":"CloseoutJournal/1","seq":2', 'utf8');
    const before = await readFile(path.join(directory, JOURNAL_FILENAME), 'utf8');
    const read = await readJournal(directory);
    assert.equal(read.status, 'torn_tail');
    assert.equal(read.count, 1);
    await assert.rejects(appendJournalEntryLocked(directory, { kind: 'result' }), { code: 'journal_torn_tail' });
    const after = await readFile(path.join(directory, JOURNAL_FILENAME), 'utf8');
    assert.equal(after, before);
  });
});

test('middle corruption and hash mismatch are reported as damaged and block appends', async () => {
  await withDir(async (directory) => {
    await appendJournalEntryLocked(directory, { kind: 'checkpoint', note: 'one' });
    await appendJournalEntryLocked(directory, { kind: 'checkpoint', note: 'two' });
    await appendJournalEntryLocked(directory, { kind: 'result', note: 'three' });
    const file = path.join(directory, JOURNAL_FILENAME);
    const lines = (await readFile(file, 'utf8')).trimEnd().split('\n');

    const broken = [...lines];
    broken[1] = '{"not":"an envelope"}';
    await writeFile(file, `${broken.join('\n')}\n`);
    const damaged = await readJournal(directory);
    assert.equal(damaged.status, 'damaged');
    assert.equal(damaged.count, 1);
    await assert.rejects(appendJournalEntryLocked(directory, { kind: 'result' }), { code: 'journal_damaged' });

    const tampered = lines.map((line) => JSON.parse(line));
    tampered[1].entry.note = 'tampered';
    await writeFile(file, `${tampered.map((line) => JSON.stringify(line)).join('\n')}\n`);
    const mismatch = await readJournal(directory);
    assert.equal(mismatch.status, 'damaged');
    assert.equal(mismatch.reason, 'hash_mismatch');
    assert.equal(mismatch.count, 1);
  });
});

test('duplicate or non-contiguous sequence numbers are rejected', async () => {
  await withDir(async (directory) => {
    await appendJournalEntryLocked(directory, { kind: 'checkpoint', note: 'one' });
    await appendJournalEntryLocked(directory, { kind: 'result', note: 'two' });
    const file = path.join(directory, JOURNAL_FILENAME);
    const lines = (await readFile(file, 'utf8')).trimEnd().split('\n').map((line) => JSON.parse(line));
    lines[1].seq = 1;
    lines[1].prevDigest = null;
    lines[1].digest = digestValue({ seq: 1, prevDigest: null, entry: lines[1].entry });
    await writeFile(file, `${lines.map((line) => JSON.stringify(line)).join('\n')}\n`);
    const read = await readJournal(directory);
    assert.equal(read.status, 'damaged');
    assert.equal(read.reason, 'sequence');
    assert.equal(read.count, 1);
  });
});

test('lock competition fails closed and never steals an unknown lock', async () => {
  await withDir(async (directory) => {
    const lock = await acquireJournalLock(directory, { owner: { pid: 1, host: 'test' } });
    await assert.rejects(acquireJournalLock(directory, { owner: { pid: 2, host: 'test' } }), { code: 'lock_held' });
    assert.equal(await releaseJournalLock(lock), true);
    const next = await acquireJournalLock(directory);
    assert.equal(await releaseJournalLock(next), true);
  });
  await withDir(async (directory) => {
    const { lockPath } = journalPaths(directory);
    await writeFile(lockPath, 'not-json', 'utf8');
    await assert.rejects(acquireJournalLock(directory), { code: 'lock_unknown' });
    assert.equal(await readFile(lockPath, 'utf8'), 'not-json');
    assert.equal((await inspectJournalLock(directory)).state, 'unknown');
  });
});

test('a second checkpoint for one binding/checkout/checkpoint/generation is refused under the lock', async () => {
  await withDir(async (directory) => {
    const record = {
      bindingId: 'binding:test',
      checkoutKey: 'primary',
      identity: { checkpointKey: 'checkpoint:1', freezeGeneration: 1 },
    };
    const guard = { bindingId: 'binding:test', checkoutKey: 'primary', checkpointKey: 'checkpoint:1', freezeGeneration: 1 };
    await appendJournalEntryLocked(directory, { kind: 'checkpoint', record }, { uniqueCheckpoint: guard });
    const before = await readFile(path.join(directory, JOURNAL_FILENAME), 'utf8');

    await assert.rejects(
      appendJournalEntryLocked(directory, { kind: 'checkpoint', record }, { uniqueCheckpoint: guard }),
      { code: 'checkpoint_conflict' },
    );
    assert.equal(await readFile(path.join(directory, JOURNAL_FILENAME), 'utf8'), before);
    assert.equal((await readJournal(directory)).count, 1);

    const otherGeneration = {
      ...record,
      identity: { checkpointKey: 'checkpoint:1', freezeGeneration: 2 },
    };
    await appendJournalEntryLocked(
      directory,
      { kind: 'checkpoint', record: otherGeneration },
      { uniqueCheckpoint: { ...guard, freezeGeneration: 2 } },
    );
    assert.equal((await readJournal(directory)).count, 2);
  });
});

test('append requires a verified lock and verifies the write by reading it back', async () => {
  await withDir(async (directory) => {
    await assert.rejects(appendJournalEntry(directory, { kind: 'result' }), { code: 'lock_required' });
    const lock = await acquireJournalLock(directory);
    await assert.rejects(appendJournalEntry(directory, { kind: 'result' }, { lock: { ...lock, token: 'other' } }), { code: 'lock_lost' });
    await releaseJournalLock(lock);
  });
  await withDir(async (directory) => {
    const io = {
      open: async () => ({ write: async () => {}, sync: async () => {}, close: async () => {} }),
    };
    await assert.rejects(appendJournalEntryLocked(directory, { kind: 'result' }, { io }), { code: 'journal_write_unverified' });
  });
});

test('the journal size cap stops new appends instead of truncating history', async () => {
  await withDir(async (directory) => {
    await assert.rejects(
      appendJournalEntryLocked(directory, { kind: 'result', note: 'x'.repeat(600) }, { maxBytes: 200 }),
      { code: 'journal_full' },
    );
    assert.equal((await readJournal(directory)).status, 'missing');
  });
});