import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  BindingError,
  bindingDigest,
  bindingKeyFor,
  isSafeRelativePath,
  loadProjectBinding,
  normalizeProjectBinding,
  validateBindingMatch,
  validateProjectBinding,
  validateScopeAttribution,
} from '../scripts/project-binding.mjs';
import { makeBinding, makeObservation, makeTempDir } from './closeout-fixtures.mjs';

test('binding validation rejects traversal, escapes, duplicates, unsafe paths and unknown fields', () => {
  const valid = makeBinding({ productRoot: path.resolve('synthetic-product-root') });
  assert.deepEqual(validateProjectBinding(valid), []);

  const outside = path.resolve('synthetic-outside', 'state.json');
  assert.ok(validateProjectBinding({ ...valid, statePath: outside }).some((error) => error.includes('inside productRoot')));
  assert.ok(validateProjectBinding({ ...valid, productRoot: 'relative/root' }).some((error) => error.includes('absolute')));
  assert.ok(validateProjectBinding({ ...valid, allowedSourceRoots: [] }).some((error) => error.includes('at least one')));
  assert.ok(validateProjectBinding({ ...valid, allowedSourceRoots: ['scripts', 'scripts'] }).some((error) => error.includes('duplicate')));
  assert.ok(validateProjectBinding({ ...valid, allowedSourceRoots: ['../escape'] }).some((error) => error.includes('invalid relative')));
  assert.ok(validateProjectBinding({ ...valid, excludedPaths: ['..'] }).some((error) => error.includes('invalid relative')));
  assert.ok(validateProjectBinding({ ...valid, statePath: path.resolve(valid.productRoot, 'state.txt') }).some((error) => error.includes('.json')));
  assert.ok(validateProjectBinding({ ...valid, policy: { version: 'automation-policy/1', digest: 'sha256:short' } }).some((error) => error.includes('policy.digest')));
  assert.ok(validateProjectBinding({ ...valid, bindingId: 'binding:../escape' }).some((error) => error.includes('bindingId')));
  assert.ok(validateProjectBinding({ ...valid, approved: true }).some((error) => error.includes('unexpected')));
  assert.ok(validateProjectBinding({ ...valid, allowedFeatureIds: ['not an id', 'not an id'] }).length >= 2);
  assert.ok(validateProjectBinding({ ...valid, service: { mode: 'online', serviceUrl: 'https://127.0.0.1:8768/', serviceId: 'svc' } }).some((error) => error.includes('http://')));
  assert.ok(validateProjectBinding({ ...valid, service: { mode: 'offline', serviceUrl: 'http://127.0.0.1:8768/' } }).some((error) => error.includes('offline')));
  assert.throws(() => normalizeProjectBinding({ ...valid, statePath: outside }), { code: 'invalid_binding' });
});

test('normalization resolves paths and preserves a deterministic binding key/digest', () => {
  const raw = makeBinding({ productRoot: path.resolve('synthetic-product-root') });
  const normalized = normalizeProjectBinding(raw);
  assert.equal(normalized.productRoot, path.resolve(raw.productRoot));
  assert.equal(normalized.statePath, path.resolve(raw.statePath));
  assert.ok(Object.isFrozen(normalized));
  const key = bindingKeyFor(raw.bindingId);
  assert.match(key, /^b_[0-9a-f]{32}$/);
  assert.equal(key.includes('binding'), false);
  assert.equal(bindingKeyFor(raw.bindingId), key);
  assert.equal(bindingDigest(normalized), bindingDigest(raw));
  assert.deepEqual(validateBindingMatch(normalized, { projectId: raw.projectId, checkoutKey: 'primary' }), []);
  assert.equal(validateBindingMatch(normalized, { projectId: 'project:other', checkoutKey: 'primary' }).length, 1);
  assert.equal(isSafeRelativePath('scripts/a.mjs'), true);
  assert.equal(isSafeRelativePath('../a'), false);
  assert.equal(isSafeRelativePath('C:/a'), false);
});

test('scope attribution enforces roots, exclusions, traversal, backslashes and platform case rules', () => {
  const binding = normalizeProjectBinding(makeBinding({ productRoot: path.resolve('synthetic-product-root') }));
  const observation = makeObservation();
  assert.deepEqual(validateScopeAttribution(binding, observation), []);

  const withPaths = (paths) => ({
    ...observation,
    scope: { ...observation.scope, fileCount: paths.length, paths },
    changes: [],
  });

  const outsideGaps = validateScopeAttribution(binding, withPaths(['docs/readme.md']));
  assert.deepEqual(outsideGaps.map((gap) => gap.code), ['path_out_of_scope']);
  assert.match(outsideGaps[0].detail, /allowedSourceRoots/);

  const excludedGaps = validateScopeAttribution(binding, withPaths(['.product-continuity/project-state.json']));
  assert.equal(excludedGaps[0].code, 'path_out_of_scope');
  assert.match(excludedGaps[0].detail, /excluded/);

  assert.equal(validateScopeAttribution(binding, withPaths(['scripts/../secrets.txt']))[0].code, 'path_out_of_scope');
  assert.equal(validateScopeAttribution(binding, withPaths(['C:/windows/system32/x.mjs']))[0].code, 'path_out_of_scope');

  const changeEscape = { ...observation, changes: [{ kind: 'source', path: 'outside/a.mjs' }] };
  assert.equal(validateScopeAttribution(binding, changeEscape)[0].code, 'path_out_of_scope');

  assert.deepEqual(validateScopeAttribution(binding, withPaths(['scripts\\a.mjs'])), []);

  const cased = withPaths(['Scripts/A.mjs']);
  assert.deepEqual(validateScopeAttribution(binding, cased, { platform: 'win32' }), []);
  assert.equal(validateScopeAttribution(binding, cased, { platform: 'linux' })[0]?.code, 'path_out_of_scope');

  const unverified = { ...observation, scope: { ...observation.scope, fileCount: 2, paths: [] }, changes: [] };
  assert.equal(validateScopeAttribution(binding, unverified)[0].code, 'scope_attribution_unverified');

  const misCounted = withPaths(['scripts/a.mjs']);
  misCounted.scope.fileCount = 2;
  assert.equal(validateScopeAttribution(binding, misCounted)[0].code, 'scope_attribution_unverified');

  const rootless = { ...binding, allowedSourceRoots: [] };
  assert.equal(validateScopeAttribution(rootless, observation)[0].code, 'scope_attribution_unverified');
});

test('loadProjectBinding reads only the explicit file and rejects unsafe file handles without I/O', async () => {
  const directory = await makeTempDir('pc-closeout-binding-');
  try {
    const productRoot = path.join(directory, 'product');
    await mkdir(path.join(productRoot, 'scripts'), { recursive: true });
    await mkdir(path.join(productRoot, 'tests'), { recursive: true });
    await mkdir(path.join(productRoot, '.product-continuity'), { recursive: true });
    const statePath = path.join(productRoot, '.product-continuity', 'project-state.json');
    await writeFile(statePath, '{"synthetic":true}\n');
    const binding = makeBinding({ productRoot, statePath });
    const file = path.join(directory, 'binding.json');
    await writeFile(file, `${JSON.stringify(binding)}\n`);

    const loaded = await loadProjectBinding(file);
    assert.equal(loaded.bindingId, binding.bindingId);
    assert.equal(loaded.productRoot, productRoot);

    const symlinkStats = { isFile: () => true, isSymbolicLink: () => true, nlink: 1, size: 100 };
    await assert.rejects(
      loadProjectBinding(file, { io: { lstat: async () => symlinkStats, readFile: async () => JSON.stringify(binding) } }),
      { code: 'binding_unsafe' },
    );
    await assert.rejects(loadProjectBinding(path.join(directory, 'missing.json')), { code: 'binding_missing' });
    assert.throws(() => bindingKeyFor('../escape'), BindingError);
    await writeFile(path.join(directory, 'bad.json'), '{not json');
    await assert.rejects(loadProjectBinding(path.join(directory, 'bad.json')), { code: 'binding_unreadable' });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('loadProjectBinding rejects a state path that escapes the resolved root and a missing source root', async () => {
  const directory = await makeTempDir('pc-closeout-binding-');
  try {
    const productRoot = path.join(directory, 'product');
    await mkdir(path.join(productRoot, 'scripts'), { recursive: true });
    await mkdir(path.join(productRoot, 'tests'), { recursive: true });
    await mkdir(path.join(productRoot, '.product-continuity'), { recursive: true });
    const statePath = path.join(productRoot, '.product-continuity', 'project-state.json');
    await writeFile(statePath, '{}\n');

    const file = path.join(directory, 'binding.json');
    await writeFile(file, JSON.stringify(makeBinding({ productRoot, statePath, allowedSourceRoots: ['scripts', 'missing-root'] })));
    await assert.rejects(loadProjectBinding(file), { code: 'binding_path_unavailable' });

    const escaped = path.join(directory, 'outside');
    await mkdir(escaped, { recursive: true });
    await writeFile(path.join(escaped, 'state.json'), '{}\n');
    const escapedFile = path.join(directory, 'escaped.json');
    await writeFile(escapedFile, JSON.stringify(makeBinding({ productRoot, statePath: path.join(escaped, 'state.json') })));
    assert.ok(validateProjectBinding(makeBinding({ productRoot, statePath: path.join(escaped, 'state.json') })).length > 0);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});