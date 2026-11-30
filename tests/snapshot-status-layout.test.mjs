import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { graphStyles, renderGraphShell } from '../scripts/graph-view.mjs';
import { renderGraphTimeShell, timelineStyles } from '../scripts/timeline-ui.mjs';

// Contract for the snapshot-status surface. The strip used to carry the loading
// announcement as a normal block *above* the canvas; revealing it during a read
// pushed the viewport, the stage, the docked time axis and every verified card
// down by the strip's height (+52.73px at 1440px wide in the recorded audit).
// The reader already hears the same two facts through the axis note, so the
// surface is paint-only: it must never take part in layout.

const labels = {
  graph: {
    title: '产品关系图谱', timeline: '时间轴', readOnly: '只读导航', navigation: '可缩放图谱画布',
    zoomTools: '画布缩放', zoomIn: '放大', zoomOut: '缩小', zoomLevel: '缩放比例', fit: '适应全图',
    expandAll: '全部展开', fullscreen: '全屏', panTools: '画布平移',
    pan: ['向左查看', '向上查看', '向下查看', '向右查看'], minimap: '图谱缩略图',
    hierarchy: '层级关系', crossLinks: '显示交叉关系', help: '拖动空白或节点平移', search: '搜索',
    searchPlaceholder: '搜索节点', statusField: '状态', allStatuses: '全部状态', nodeType: '节点类型',
    allNodeTypes: '全部类型', resetFilters: '重置', arrangeHint: '整理提示',
    group: '分组', resetLayout: '重置布局', groupName: '分组名称', groupCreate: '创建', groupCancel: '取消',
    arrange: '整理', focus: '聚焦', details: '详情', selectHint: '选择节点', snapshotNote: '快照说明',
    closeDetails: '关闭', layoutWarning: '布局提示', statuses: {}, kinds: {},
  },
};

const shell = (options) => renderGraphShell(labels, options);
const indexOf = (html, needle) => html.indexOf(needle);
// Matched by class and id only: `hidden` is runtime state, and the contract is
// about where the element may sit, not whether a read is in flight.
const stripIndex = (html) => indexOf(html, '<p class="graph-snapshot-status" id="graph-snapshot-status"');
const ruleOf = (styles, selector) => {
  const start = styles.indexOf(selector + '{');
  return start < 0 ? null : styles.slice(start + selector.length, styles.indexOf('}', start) + 1);
};

const VIEWPORT_TAG = '<div class="graph-viewport" id="graph-viewport"';
const DOCK_TAG = '<details id="product-timeline"';
const LEGEND_TAG = '<footer class="graph-legend">';
const STAGE_TAG = '<div class="graph-stage">';

test('the status surface never takes part in document flow', () => {
  const rule = ruleOf(graphStyles, '.graph-snapshot-status');
  assert.ok(rule, 'the surface keeps a style rule of its own');
  // Out of flow: an absolutely positioned box reserves no space in its parent
  // block, so showing it cannot move the canvas, the axis or the legend.
  assert.match(rule, /position:\s*absolute/, 'the strip must be out of flow');
  // It stays in the box tree (absolutely positioned, not display:none), so the
  // fact can still be read by tooling while it announces nothing of its own.
  assert.doesNotMatch(rule, /display:\s*none/);
  // A clipped 1px box is the visual trick; a flow height would be the defect.
  assert.doesNotMatch(rule, /(?<!-)height:\s*(?:auto|\d*(?:\.\d+)?(?:rem|em|%|vh|dvh))/);
});

test('the status surface is paint-only, never a second announcement', () => {
  const html = shell({ timeline: true, timelineContent: '<details id="product-timeline"></details>' });
  const status = stripIndex(html);
  assert.notEqual(status, -1, 'the surface still exists for the timeline page');
  const tag = html.slice(status, html.indexOf('>', status) + 1);
  // The axis note (role=status) reads the facts; a second live region would
  // repeat them. The surface is therefore hidden from AT.
  assert.match(tag, /aria-hidden="true"/);
  assert.doesNotMatch(tag, /aria-live|role="status"|role=status/);
});

test('the graph stage keeps a column flow: nothing is placed by a grid', () => {
  // The stage rows live in timeline-ui (flex column: canvas, dock), so the rule
  // that places them is checked where it is authored. Both the rejected first
  // attempt (a grid that collapsed the canvas width and auto-placed the axis into
  // a second column) and any future "dock the status into the stage" idea are
  // pinned out here.
  const stageRules = timelineStyles.match(/\.graph-stage[^{]*\{[^}]*\}/g) || [];
  assert.ok(stageRules.length, 'the stage rules are still in the shared styles');
  for (const rule of stageRules) {
    assert.doesNotMatch(rule, /\bgrid\b/, `the stage stays a column flow: ${rule}`);
    assert.doesNotMatch(rule, /graph-snapshot-status/, 'the surface owns no stage column or area');
  }
  assert.doesNotMatch(graphStyles, /\.graph-snapshot-status[^{]*\{[^}]*\bgrid-area/);
});

test('the surface is one node in the same place on every page', () => {
  // The solution is deliberately not per-page: a single surface, emitted at the
  // same point in document order (after the fullscreen status, before anything
  // that sizes the canvas), so no page needs its own copy or its own rule.
  for (const [name, html] of [
    ['static map', shell({})],
    ['timeline page', shell({ inspector: false, timeline: true, timelineContent: '<details id="product-timeline"></details>' })],
  ]) {
    assert.equal(html.match(/id="graph-snapshot-status"/g)?.length, 1, `${name}: exactly one surface`);
    const at = stripIndex(html);
    assert.ok(at > indexOf(html, 'class="graph-fullscreen-status"'), `${name}: after the fullscreen status`);
    assert.ok(at < indexOf(html, VIEWPORT_TAG), `${name}: before the canvas`);
    assert.ok(at < indexOf(html, LEGEND_TAG), `${name}: before the legend`);
  }
  const staticHtml = shell({});
  assert.equal(indexOf(staticHtml, STAGE_TAG), -1, 'no stage outside the timeline page');
  const timelineHtml = shell({ inspector: false, timeline: true, timelineContent: '<details id="product-timeline"></details>' });
  assert.ok(indexOf(timelineHtml, DOCK_TAG) < indexOf(timelineHtml, LEGEND_TAG), 'the dock stays inside the stage');
});

// --- The reading announcement lives in the axis note, not in the heading ----
// The heading's card summary used to take a long "kept tree / requested version"
// sentence while a read was in flight. It sits in flow above the stage, so that
// sentence re-wrapped the heading and moved the stage down +13.69px (measured on
// the recorded 1440x1000 audit), taking the viewport, the axis and every card
// with it. The axis note already says both facts, so the summary is count-only.

const summaryAssignment = (source) => {
  const at = source.indexOf('.textContent = summaryText(');
  return at < 0 ? null : source.slice(at, source.indexOf(';', at) + 1);
};

test('the card summary is the node count, never the reading announcement', async () => {
  const source = await readFile(new URL('../scripts/graph-view.mjs', import.meta.url), 'utf8');
  // The summary is one call to a count-only builder: no leftover concatenation
  // that could add a sentence back into the heading.
  assert.equal(summaryAssignment(source), '.textContent = summaryText(realMatches, visibleCount, ghostCount);');
  // The builder itself only joins count facts; the words the reader acts on
  // ("正在核验"/"画布暂留") belong to the axis note and must not reappear here.
  const builder = source.slice(source.indexOf('function summaryText('), source.indexOf('function updateMatches()'));
  assert.doesNotMatch(builder, /正在核验|画布暂留|requestedVersion\(\)|not-a-target|不是目标版本/, 'the heading carries counts, not the read announcement');
  // The axis note still speaks both facts, so removing the sentence loses
  // nothing the reader hears.
  assert.match(source, /正在核验 v/);
});

test('the axis note is the single reading channel, before any read starts', () => {
  // `role=status` on the axis note means the fact is announced whenever it
  // changes, with no second live region competing for it.
  const noteRule = ruleOf(timelineStyles, '.graph-time-note');
  assert.ok(noteRule, 'the axis note keeps its own rule');
  assert.doesNotMatch(noteRule, /display:\s*none/, 'the note is rendered, not hidden');
  // One axis note in the shell, and it is the status the reader hears.
  const shellHtml = renderGraphTimeShell();
  assert.equal(shellHtml.match(/id="graph-time-note"/g)?.length, 1, 'exactly one axis note');
  const noteTag = shellHtml.slice(shellHtml.indexOf('<p id="graph-time-note"'));
  assert.match(noteTag.slice(0, noteTag.indexOf('>')), /role="status"/, 'the note is the status region');
  // The shipped count summary is not a second live region for the same words:
  // the reading states move the axis note, not a stutter beside it as well.
  const staticHtml = shell({});
  const liveTag = staticHtml.slice(indexOf(staticHtml, 'class="graph-live"'));
  assert.doesNotMatch(liveTag.slice(0, liveTag.indexOf('>')), /role="status"/);
});

test('the heading summary keeps a stable line box while it changes', () => {
  // Even count-only text can arrive (filters/folds) and leave again; a heading
  // that grows a line when the summary is filled would move the stage just the
  // same. Reserving one line keeps the stage, the axis and every card still.
  const rule = ruleOf(graphStyles, '.graph-live');
  assert.ok(rule, 'the summary keeps its own rule');
  assert.match(rule, /min-height:\s*[\d.]+em/, 'the summary reserves its own line box');
  assert.match(rule, /white-space:\s*nowrap/, 'the summary never wraps onto a second line');
  assert.match(rule, /(overflow:\s*hidden|text-overflow:\s*ellipsis)/, 'long text is clipped, not re-flowed');
});

test('the heading summary is sized by the available width, not by its own text', () => {
  // The card summary used to take its intrinsic width, so a longer count pushed
  // the action cluster wider and wrapped the title onto a second line — the whole
  // heading grew and moved the stage by 13.6875px. The summary therefore has a
  // stable flex basis and may shrink (clipping) inside the available width, and
  // the action cluster itself is allowed to shrink, never to size the row.
  const liveRule = ruleOf(graphStyles, '.graph-live');
  assert.match(liveRule, /flex:\s*1\s+1\s+0\b/, 'the summary grows from a zero basis, so its text never sizes the row');
  assert.match(liveRule, /min-width:\s*0/, 'the summary may shrink below its text width');
  // The action cluster is authored once, so read it directly (the stylesheet also
  // has a narrow-breakpoint copy that must not be picked up).
  const actionsRule = graphStyles.match(/\.graph-heading-actions\{display:flex[^}]*\}/)?.[0] || '';
  assert.ok(actionsRule, 'the action cluster rule is found');
  assert.match(actionsRule, /min-width:\s*0/, 'the action cluster may shrink instead of widening the row');
  assert.match(actionsRule, /flex:\s*1\s+1\s+0/, 'the cluster grows from a zero basis, so its own text cannot size the row');
  // The narrow breakpoint still puts the actions on their own full row below a
  // wrapped title, so the controls stay reachable on a phone.
  const narrow = graphStyles.slice(graphStyles.indexOf('@media(max-width:760px)'));
  const actionsOnPhone = narrow.slice(narrow.indexOf('.graph-heading-actions{'));
  assert.match(actionsOnPhone.slice(0, actionsOnPhone.indexOf('}')), /width:\s*100%/, 'a phone gets the full row');
});

test('the review page itself ships the paint-only surface', async () => {
  // End-to-end of the real renderer: the page the reader opens is the one that
  // must carry the surface, not a second copy in another template.
  const { renderReview } = await import('../scripts/render-review.mjs');
  const demo = JSON.parse(await readFile(new URL('../examples/demo-project-state-0.2.json', import.meta.url), 'utf8'));
  const html = renderReview({
    state: demo,
    fileDigest: 'sha256:' + 'a'.repeat(64),
    writable: false,
    readOnlyReason: '只读',
    viewStatus: { status: 'current', message: '静态地图已更新' },
  }, { nonce: 'test-nonce-status', stateIdentity: 'state:demo' });
  const body = html.slice(0, html.indexOf('<script nonce='));
  const status = stripIndex(body);
  assert.notEqual(status, -1, 'the rendered page ships the surface');
  assert.equal(body.match(/id="graph-snapshot-status"/g)?.length, 1);
  const tag = body.slice(status, body.indexOf('>', status) + 1);
  assert.match(tag, /aria-hidden="true"/);
});

test('an axis read keeps the camera and never clips the reading channel', async () => {
  const source = await readFile(new URL('../scripts/graph-view.mjs', import.meta.url), 'utf8');
  // The note is the single reading channel, and its copy differs between idle and
  // in flight. It reserves two lines so an ordinary read does not move the dock,
  // but it is never capped or clipped: a gap, an unverifiable version or a warning
  // may need a third line and must stay fully readable.
  const noteRule = ruleOf(timelineStyles, '.graph-time-note');
  assert.ok(noteRule, 'the axis note has its own rule');
  assert.match(noteRule, /min-height:\s*[\d.]+em/, 'the note reserves its lines in both states');
  assert.doesNotMatch(noteRule, /max-height|overflow:\s*hidden|text-overflow/, 'the note is never clipped');
  // Only a real window resize (or the first display) may re-fit an untouched
  // automatic view; a dock swap or a fullscreen box change keeps the camera
  // exactly as it was and never turns the reader's automatic view into a manual.
  const resize = source.slice(source.indexOf('function resize()'), source.indexOf('const pointers = new Map()'));
  assert.match(resize, /window\.innerWidth/, 'a resize is classified by the real window width');
  assert.match(resize, /window\.innerHeight/, 'a real window height change counts too');
  assert.match(resize, /if\s*\(!manualView && \(firstPaint \|\| windowResized\)\) fit\(\); else requestDraw\(\);/, 'only a window resize or the first display re-fits');
  assert.doesNotMatch(resize, /manualView = true/, 'resizing never converts the reader\'s automatic view into a manual one');
});
