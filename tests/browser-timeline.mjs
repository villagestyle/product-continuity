#!/usr/bin/env node
// Synthetic temporary states only. Browser checks issue no review/write request.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile, readdir, rename } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { applyReview, previewReview } from '../scripts/review-actions.mjs';
import { startReviewService } from '../scripts/review-service.mjs';
import { applyMapMaintenance } from '../scripts/maintain-map.mjs';
import { sha256Bytes, validateFullState } from '../scripts/state-store.mjs';
import { makeAcceptanceState, ACCEPTANCE_NODE, ACCEPTANCE_TARGET } from './acceptance-fixtures.mjs';
import { launchBrowser } from './browser-harness.mjs';
import { compareSnapshots } from '../scripts/snapshot-diff.mjs';
import { buildGraphLayout } from '../scripts/graph-layout.mjs';

const executable = process.argv[2];
if (!executable) throw new Error('Usage: node tests/browser-timeline.mjs <chromium-executable> [report-directory] [--hold-open]');
// `--hold-open` is for geometry auditing: after the fixture is built and the
// checks ran, the process keeps serving that exact directory and prints one JSON
// line with its URL (a geometry runner measures the real page, then stops it).
const holdOpen = process.argv.includes('--hold-open');
const output = resolve(process.argv[3] || join(tmpdir(), 'continuity-timeline-checks'));
await mkdir(output,{recursive:true});
const directory = await mkdtemp(join(output,'timeline-browser-'));
const statePath = join(directory,'project-state.json');
const bytesOf = (state) => Buffer.from(JSON.stringify(state,null,2)+'\n');
let state = makeAcceptanceState(), index = 0, serial = 0;
// The fixture's version history, laid out so the browser assertions name exact
// version numbers and counts. Every step is a real review or one maintenance pass,
// and every step before current is backed up: v1 base, v2 the authored claim+branch,
// v3 confirm, v4 propose, v5 first deferral, v6 branch-retired maintenance, v7
// second deferral; current is v8, so the axis reads "现在 · v8". Seven backups, so
// the overview table lists eight samples (seven backups plus current).
const EXPECTED_STATE_VERSION = 8;
const EXPECTED_BACKUPS = 7;
const EXPECTED_TRUSTED_SAMPLES = 8; // 7 backups + current, all listed in the overview
const EXPECTED_TIMED_SAMPLES = 7;   // every saved sample has a review/maintenance time
const EXPECTED_CIRCLE_SAMPLES = 7;  // timed samples per series; 3 series -> 21 circles
let stateBytes = null;
// Backups hold the exact raw bytes of the version they snapshot, so a backup is
// the bytes the review commands really produced, never a re-encoded or spliced copy.
async function putBytes(bytes) {
  const buffer=Buffer.isBuffer(bytes)?bytes:Buffer.from(bytes);
  await writeFile(statePath,buffer);
  stateBytes = buffer;
  assert.equal(Buffer.compare(await readFile(statePath),buffer),0,'the saved file must be exactly the bytes just written');
}
function snapshotBackup() {
  if (!stateBytes) throw new Error('the base version must be saved before it can be snapshotted');
  return writeFile(`${statePath}.bak.${state.stateVersion}.${sha256Bytes(stateBytes).slice(7,15)}.${String(++index).padStart(8,'0')}`,stateBytes);
}
// One real review step, exactly as the product computes it. It snapshots the
// version on disk as a backup, previews the command, applies it and saves the
// result's exact bytes, so every backup is a complete saved version.
async function review({action, targetId=null, payload, backup=true}) {
  if (backup) await snapshotBackup();
  const digest = sha256Bytes(stateBytes);
  const request = {projectId:state.project.id,action,targetClaimId:targetId,payload,expectedStateVersion:state.stateVersion,expectedDigest:digest};
  const previewRequest = structuredClone(request);
  for (const key of ['confirmationAttested','coverageAttested','singleIntentAttested','changeScopeAttested','stopAttested']) delete previewRequest.payload[key];
  const plan = previewReview(state,previewRequest,{fileDigest:digest});
  if (plan.requiresPreview) request.payload.previewDigest = plan.previewDigest;
  const result = applyReview(state,{...request,idempotencyKey:randomUUID()},{fileDigest:digest,clock:`2026-11-11T0${index}:00:00.000Z`,idFactory:(kind)=>`${kind}:timeline-${++serial}`});
  state = result.state;
  // A review's output is never repaired by the fixture: a status or invariant the
  // schema rejects is a product finding, so it fails here by name.
  assert.deepEqual(validateFullState(state),[],`the review result of ${action} must be schema-valid`);
  await putBytes(bytesOf(state));
  return result;
}
// A synthetic map-maintenance receipt, the anchor the version-diff fixture uses.
// It is never a review and never fabricates review history; it records which node
// ids changed between two versions. `addedEdgeIds` stays empty because that field
// must reference edges still present in the current state, and relations are
// allowed to be absent from the current version.
function mapChange({label,changedNodeIds}) {
  const version = state.stateVersion, digest = sha256Bytes(stateBytes);
  assert.equal(JSON.parse(stateBytes.toString('utf8')).stateVersion,version,'the recorded base version is the bytes on disk');
  // The maintenance record time must never precede a review record: the timeline
  // flags any clock regression and then stops drawing the trend, so a synthetic
  // receipt is stamped after the newest review record on disk.
  const newest = Math.max(0,...(state.reviews??[]).map((item)=>Date.parse(item.createdAt)).filter(Number.isFinite));
  const at = new Date(Math.max(Date.parse('2026-11-11T00:00:00.000Z'),newest+3600e3)).toISOString();
  (state.mapUpdates ??= []).push({id:'map-update:'+label,operationId:'operation:'+label,projectId:state.project.id,
    source:'local_map_maintenance',createdAt:at,authorizationRef:'Synthetic fixture only',summary:`Synthetic ${label} maintenance`,
    observedStateVersion:version,observedDigest:digest,resultingStateVersion:version+1,payloadDigest:'sha256:'+'a'.repeat(64),
    changedNodeIds,addedEdgeIds:[],addedEvidenceIds:[],addedCheckIds:[]});
  state.stateVersion=version+1;
  assert.deepEqual(validateFullState(state),[],`the ${label} maintenance version must be schema-valid`);
  return putBytes(bytesOf(state));
}
// v1: the untouched base state is the first saved version. It is backed up by the
// v2 review below, which snapshots the version on disk before applying; so no
// standalone snapshot is taken here.
await putBytes(bytesOf(state));
// v2: the real review that authors the claim, backed up like every real review.
await review({action:'edit_candidate',targetId:ACCEPTANCE_TARGET,payload:{content:{statement:'合成意图：可以新增一条记录',scope:['Synthetic browser checks'],conditions:[],exceptions:[]},assessment:{disposition:'single',reviewedLegacyContext:false}}});
// The v2-only branch node must exist before any edge may reference it
// (validateFullState resolves edge.from/to against nodes). It is part of the saved
// v2 snapshot, so scrubbing to v2 shows the extra card and the three relations.
state.nodes.push({id:'verify:historical-branch',kind:'verification',label:'仅存在于 v2 的合成验证分支',status:'observed',evidenceIds:['evidence:acceptance-definition']});
state.edges.push({id:'edge:historical-only',from:'task:acceptance',to:'verify:historical-branch',kind:'contains'});
state.edges.push({id:'edge:historical-relation',from:'task:acceptance',to:'verify:historical-branch',kind:'enables'});
state.edges.push({id:'edge:historical-verify',from:'verify:historical-branch',to:'verify:acceptance',kind:'depends_on'});
state.nodes.find((node)=>node.id==='task:acceptance').label='v2 的任务名称（合成）';
// Rewrite v2's saved bytes so the on-disk v2 matches the in-memory branch tree. The
// next review's backup captures these exact bytes, so v2's single backup is this tree.
await putBytes(bytesOf(state));
// Capture the v2 tree itself: `state` is mutated by every later version, so the
// relation-motion comparator below reads this frozen copy of the saved v2 bytes.
const v2Tree = JSON.parse(stateBytes.toString('utf8'));
// v3: the real confirmation of that claim (its backup captures the v2 branch tree).
const preparedClaim = state.intentClaims.find((claim)=>claim.status==='candidate').id;
await review({action:'confirm_candidate',targetId:preparedClaim,payload:{confirmationAttested:true}});
// v4: the real proposal.
await review({action:'propose_edit',targetId:preparedClaim,payload:{replacement:{statement:'合成修改：新增记录展示来源',scope:['Synthetic browser checks'],conditions:[],exceptions:[]},rationale:'Synthetic timeline proposal'}});
// v5: a real deferral that weighs down the reviews list the timeline pages through.
await review({action:'defer',targetId:preparedClaim,payload:{reason:'needs_evidence'}});
// v6: retire the branch in a synthetic maintenance pass. The pass advances the
// version itself and takes no backup, so v5 is snapshotted here, before it, to keep
// the saved history gap-free. The version gap the timeline flags is created later,
// by the "deleted advertised snapshot" check: removing one already-advertised,
// anchored backup is the only way a real saved version can become a gap.
await snapshotBackup();
state.edges = state.edges.filter((edge)=>!['edge:historical-only','edge:historical-relation','edge:historical-verify'].includes(edge.id));
state.nodes = state.nodes.filter((node)=>node.id!=='verify:historical-branch');
state.nodes.find((node)=>node.id==='task:acceptance').label='当前任务名称（合成）';
await mapChange({label:'branch-retired',changedNodeIds:['task:acceptance']});
// v7: one more real deferral. Its own pre-apply snapshot captures v6, and this
// file becomes v7 (the last saved review version).
await review({action:'defer',targetId:preparedClaim,payload:{reason:'needs_decision'}});
// Current is one more synthetic maintenance step over the last review, so v7 — the
// last saved review version — is snapshotted here before the receipt advances it.
await snapshotBackup();
// Current: the materials that belong to the current version only. The checks below
// prove these reached the bytes the browser reads; current is a non-review read
// time, so it never qualifies for the trend.
for (let count=0;count<40;count++) state.evidence.push({id:`evidence:timeline-extra-${count}`,kind:'inference',claim:`Synthetic provenance ${count}`,validation:'not_applicable',observedAt:`2026-11-10T${String(count%24).padStart(2,'0')}:00:00.000Z`});
state.evidence.push({id:'evidence:unsafe-label',kind:'inference',claim:'<img src=x onerror="window.__timelineUnsafe=true">',validation:'not_applicable'});
// A synthetic capability gives the current-work form a real owner without
// inventing a work record: current-work is opened only as an unsaved draft here.
// `capability` is an intent node kind, so 0.2 allows only candidate/confirmed/
// retired for it; it stays `candidate` with no claim, which is the derived status
// the intent invariants require for a node with no active claims.
const WORK_CAPABILITY = 'capability:timeline-work';
state.nodes.push({id:WORK_CAPABILITY,kind:'capability',label:'合成工作记录能力',status:'candidate',evidenceIds:['evidence:acceptance-definition']});
state.edges.push({id:'edge:acceptance-work-capability',from:'task:acceptance',kind:'enables',to:WORK_CAPABILITY});
await mapChange({label:'current',changedNodeIds:['task:acceptance']});
// The synthetic current fixture must be valid before the browser connects, and the file the
// browser reads must be exactly these bytes (nothing appended or re-encoded after).
assert.deepEqual(validateFullState(state),[],'the synthetic current fixture is schema-valid before the browser connects');
// The current tree and its version, frozen: `state` is mutated by later checks and a
// return to Now must be compared against the tree the browser will really show.
const currentTree = JSON.parse(stateBytes.toString('utf8'));
const currentVersion = currentTree.stateVersion;
assert.equal(currentVersion,EXPECTED_STATE_VERSION,'the current tree is the version the browser opens on');
assert.equal(currentTree.nodes.some((node)=>node.id==='capability:timeline-work'),true,'Now really carries the card the last step adds');
assert.equal(currentTree.edges.some((edge)=>edge.id==='edge:acceptance-work-capability'),true,'Now really carries the relation the last step adds');
assert.equal(v2Tree.nodes.some((node)=>node.id==='capability:timeline-work'),false,'the historical neighbour of Now does not carry that card');
assert.equal(Buffer.compare(await readFile(statePath),Buffer.from(stateBytes)),0,'current state bytes must be exactly what the browser reads');
assert.equal(JSON.parse(stateBytes.toString('utf8')).evidence.some((item)=>item.id==='evidence:timeline-extra-39'),true,'the late-added materials are in the current saved version the browser reads');
assert.equal(JSON.parse(await readFile(statePath,'utf8')).evidence.some((item)=>item.id==='evidence:timeline-extra-39'),true,'the late-added materials are in the current file on disk');
// Tripwires for the exact numbers the browser assertions hard-code.
{
  const backupNames = (await readdir(directory)).filter((name)=>name.startsWith('project-state.json.bak.'));
  assert.equal(backupNames.length,EXPECTED_BACKUPS,`fixture must save exactly ${EXPECTED_BACKUPS} backups (${backupNames})`);
  assert.equal(state.stateVersion,EXPECTED_STATE_VERSION,`current state version must be v${EXPECTED_STATE_VERSION}`);
  for (let version=1;version<EXPECTED_STATE_VERSION;version++) assert.equal(backupNames.some((name)=>name.startsWith(`project-state.json.bak.${version}.`)),true,`v${version} must have a backup (the saved history is gap-free; a gap is created only by the deleted-backup check)`);
}
// Snapshot the exact bytes of every synthetic state/backup file BEFORE the
// browser runs. Read-only browsing must leave the file set and every byte
// identical — not just the current file.
async function snapshotFiles() {
  const names=(await readdir(directory)).filter((name)=>name==='project-state.json'||name.startsWith('project-state.json.bak.'));
  const map=new Map();
  for (const name of names.sort()) map.set(name,Buffer.from(await readFile(join(directory,name))));
  return map;
}
async function assertFilesUnchanged(baseline,phase) {
  const names=(await readdir(directory)).filter((name)=>name==='project-state.json'||name.startsWith('project-state.json.bak.'));
  assert.deepEqual([...names].sort(),[...baseline.keys()].sort(),`${phase}: the state+backup file set is unchanged (no file added or removed)`);
  for (const [name,bytes] of baseline) assert.deepEqual(await readFile(join(directory,name)),bytes,`${phase}: ${name} is byte-identical`);
}
const baselineFiles=await snapshotFiles();
// Pin the exact relation motion each scrub must show, derived straight from the
// saved versions (not from a guess), so the browser assertion can demand each
// stable edge id by name. v1 and v2 are both read from their own backups (the
// saved history is gap-free; the one gap this suite exercises is created later by
// deleting an already-advertised backup). Every saved version must also be a valid
// state: the fixture never relies on a version the schema rejects, so a browser
// failure is a product finding and never a pre-broken input.
const savedVersions={};
{
  for (let version=1;version<=EXPECTED_STATE_VERSION-1;version++) {
    const name=(await readdir(directory)).find((entry)=>entry.startsWith(`project-state.json.bak.${version}.`));
    assert.ok(name,`saved v${version} must exist`);
    const bytes=await readFile(join(directory,name)), saved=JSON.parse(bytes.toString('utf8'));
    assert.deepEqual(validateFullState(saved),[],`saved v${version} must be schema-valid, whatever a browser shows for it`);
    savedVersions[version]=saved;
  }
  // The v2 backup captured the v2 branch tree (rewritten before v3's backup); the
  // frozen `v2Tree` must be exactly those bytes, so the comparator is not guessing.
  assert.deepEqual(savedVersions[2],v2Tree,'the v2 backup holds the exact v2 branch tree used for the scrub');
  assert.deepEqual(JSON.parse(stateBytes.toString('utf8')),state,'the current file is the last saved version');
  // A relation is added/removed by stable edge id, and changed when its endpoints,
  // kind or label change (graph-view relationChanges; the label is the kind's
  // display label, so a kind change covers it here).
  const motion=(from,to)=>{
    const byId=(edges)=>new Map(edges.map((edge)=>[edge.id,edge]));
    const a=byId(from.edges), b=byId(to.edges);
    const added=[], changed=[], removed=[], unchanged=[];
    for (const [id,edge] of b) { const old=a.get(id); if(!old) added.push(id); else if(old.from!==edge.from||old.to!==edge.to||old.kind!==edge.kind) changed.push(id); else unchanged.push(id); }
    for (const id of a.keys()) if(!b.has(id)) removed.push(id);
    return {added,changed,removed,unchanged};
  };
  const forward=motion(savedVersions[1],v2Tree);
  const back=motion(v2Tree,savedVersions[1]);
  globalThis.__relationMotion={forward,back};
  // The exact CARD transition each step must show, derived from the saved trees.
  // What the reader sees on a card is its title, its kind word and its status word;
  // `graphDataForState` renders exactly those words from `label`/`kind`/`status`
  // (its `kindLabel`/`statusLabel` are derived from the same two fields). A
  // neighbour's projected search text is deliberately NOT part of that face: v2
  // adds three relations whose other endpoint titles (合成意图 …, ACCEPTANCE_NODE)
  // and kinds (contains/enables/depends_on) reach task:acceptance's projected
  // search text, so "only the cards the reader can SEE change are marked" is a real
  // assertion here, not a tautology.
  const face=(node)=>JSON.stringify([node?.label,node?.kind,node?.status]);
  const cardMotion=(from,to)=>{
    const before=new Map((from.nodes||[]).map((node)=>[node.id,node])), after=new Map((to.nodes||[]).map((node)=>[node.id,node]));
    const added=[], changed=[], removed=[];
    for (const [id,node] of after) { const old=before.get(id); if(!old) added.push(id); else if(face(old)!==face(node)) changed.push(id); }
    for (const id of before.keys()) if(!after.has(id)) removed.push(id);
    const unchanged=[...after.keys()].filter((id)=>before.has(id)&&!changed.includes(id));
    return {added:added.sort(),changed:changed.sort(),removed:removed.sort(),unchanged:unchanged.sort()};
  };
  globalThis.__cardMotion={forward:cardMotion(savedVersions[1],v2Tree),back:cardMotion(v2Tree,savedVersions[1])};
  console.log('TIMELINE_FIXTURE v1->v2 cards '+JSON.stringify(globalThis.__cardMotion.forward));
  console.log('TIMELINE_FIXTURE v1->v2 relations '+JSON.stringify(forward)+' and v2->v1 '+JSON.stringify(back));
  // The v2-only branch card is what a relation the reader never saw the other end
  // of is about; its title is what lands in the search text of every card it links.
  const branchCard=v2Tree.nodes.find((node)=>node.id==='verify:historical-branch');
  assert.equal(branchCard.label,'仅存在于 v2 的合成验证分支','the relation added by v2 carries a title the search projection can pick up');
  assert.equal(v2Tree.edges.filter((edge)=>edge.to==='verify:historical-branch'||edge.from==='verify:historical-branch').length,3,'v2 adds three relations, so the search projection of task:acceptance really changes');
  // The v1<->v2 scrub must show new relations (added forward, removed going back)
  // around a non-empty untouched set, so "an unchanged relation never animates" has
  // something to prove. This fixture's v2 change is purely additive at the relation
  // level (three new edges), so `changed` is expected empty: the same-id kind-change
  // path is covered by the version-diff fixture, and review commands may not touch
  // `edges` (TRACKED_TOP_LEVEL excludes it), so asserting a changed edge here would
  // require editing relation history the product never records.
  assert.ok(forward.added.length>=1,`v1->v2 must add a real relation (added=${forward.added})`);
  assert.deepEqual(back.removed,[...forward.added].sort(),'v2->v1 removes exactly the relations v1 never had');
  assert.ok(forward.unchanged.length>=1,`v1<->v2 must keep relations untouched (unchanged=${forward.unchanged})`);
  assert.deepEqual(back.unchanged,forward.unchanged,'scrubbing back leaves the untouched set identical');
  assert.deepEqual(forward.changed,[],'the additive v2 step changes no existing relation in place');
  assert.deepEqual(back.changed,[],'the reverse scrub changes no existing relation in place');
  assert.deepEqual(forward.removed,[],'v1 has no relation that v2 drops at this step');
  assert.deepEqual(back.added,[],'v2->v1 adds nothing');
  // Pin the card face of the same step, so the browser assertion names the exact
  // marked set instead of "some card was changed".
  {
    const cards=globalThis.__cardMotion;
    assert.deepEqual(cards.forward.added,['verify:historical-branch'],'v1->v2 adds exactly the v2-only branch card');
    assert.deepEqual(cards.forward.changed,['task:acceptance'],'v1->v2 changes exactly the relabelled card (no neighbour of the three new relations is marked)');
    assert.deepEqual(cards.forward.removed,[],'v1->v2 removes no card');
    assert.ok(cards.forward.unchanged.includes('impl:acceptance')&&cards.forward.unchanged.includes('verify:acceptance')&&cards.forward.unchanged.includes(ACCEPTANCE_NODE),`the cards the new relations point at stay unchanged (${cards.forward.unchanged})`);
    assert.deepEqual(cards.back.added,[],'v2->v1 adds no card');
    assert.deepEqual(cards.back.changed,['task:acceptance'],'v2->v1 changes exactly the relabelled card back');
    assert.deepEqual(cards.back.removed,['verify:historical-branch'],'v2->v1 removes exactly the v2-only branch card');
    assert.deepEqual(cards.back.unchanged,cards.forward.unchanged,'the untouched card set is identical in both directions');
  }
  // The comparison the page offers between v1 and v2 is the product's own comparator
  // output, PINNED here. It names four cards: the card v2 adds, the card whose
  // visible title relabels, and the two cards the three new relations attach to
  // (those carry a relation change, which is a real difference between the saved
  // trees even though the cards' own visible face is untouched). What the canvas may
  // MARK, though, is the smaller set the reader can see change: a card whose own
  // face changed. That set is `showsExactly` below and is what the browser check
  // asserts against.
  {
    const compared=compareSnapshots(savedVersions[1],v2Tree);
    const attributed=Object.keys(compared.nodeChanges).sort();
    assert.deepEqual(attributed,['commitment:acceptance-content','task:acceptance','verify:acceptance','verify:historical-branch'],`the v1 -> v2 comparison attributes the added card, the relabelled card and the two cards the new relations attach to (${attributed})`);
    assert.equal(compared.nodeChanges['verify:historical-branch'].kind,'added','the card v2 adds is an addition in the comparison');
    assert.equal(compared.nodeChanges['task:acceptance'].kind,'changed','the relabelled card is a change in the comparison');
    assert.deepEqual(globalThis.__cardMotion.forward.changed,['task:acceptance'],'the visible-face comparison and the scrub agree on which card changed');
    globalThis.__versionDiff={attributed,changed:['task:acceptance','verify:historical-branch']};
  }
  // The four sets are disjoint: an id may not be called both changed and unchanged.
  for (const [label,set] of Object.entries(forward)) for (const other of Object.keys(forward)) if (other!==label) assert.equal(set.some((id)=>forward[other].includes(id)),false,`${label} and ${other} must not share an id`);
  // An in-place change (same edge id, different kind/label/endpoint) cannot be
  // produced by a review command, so it is exercised once, here, on two frozen pure
  // copies of the saved versions — never on a real write path and never on disk.
  // It proves the comparator distinguishes "changed" from "added"/"unchanged".
  {
    const before=structuredClone(savedVersions[1]), after=structuredClone(savedVersions[1]);
    const target=after.edges.find((edge)=>edge.id==='edge:acceptance-definition');
    target.kind=target.kind==='contains'?'enables':'contains';
    const edited=motion(before,after);
    assert.deepEqual(edited.changed,['edge:acceptance-definition'],'a same-id kind change is reported as changed, not added/removed');
    assert.deepEqual(edited.added,[],'a same-id kind change adds no relation');
    assert.deepEqual(edited.removed,[],'a same-id kind change removes no relation');
    assert.equal(edited.unchanged.includes('edge:acceptance-definition'),false,'a changed relation is not also counted unchanged');
    assert.equal(edited.unchanged.length,forward.unchanged.length-1,'only the edited relation leaves the untouched set');
  }
  // The LAST step this fixture has — saved v7 onto the current v8 — derived from the
  // saved v7 backup and the frozen current tree, never from v1/v2. It is the only
  // step whose target is Now, so it is also the one that says what "back to the
  // present" must show: a card and a relation the last maintenance pass added.
  // Both directions are pinned, so the browser assertions name exact ids.
  {
    const v7=savedVersions[7], v8=currentTree;
    assert.equal(v7.stateVersion,EXPECTED_STATE_VERSION-1,'v7 is the last saved version before the current one');
    assert.equal(v8.stateVersion,EXPECTED_STATE_VERSION,'the frozen current tree is the target of the last step');
    // The only visible difference of the last step: one capability card and the
    // relation that enables it. Everything else is carried over byte for byte.
    const v7Ids=new Set(v7.nodes.map((node)=>node.id)), v8Ids=new Set(v8.nodes.map((node)=>node.id));
    assert.deepEqual([...v8Ids].filter((id)=>!v7Ids.has(id)).sort(),[WORK_CAPABILITY],'v7 -> v8 adds exactly the capability card');
    assert.deepEqual([...v7Ids].filter((id)=>!v8Ids.has(id)),[],'v7 -> v8 removes no card');
    const v7Edges=new Map(v7.edges.map((edge)=>[edge.id,edge])), v8Edges=new Map(v8.edges.map((edge)=>[edge.id,edge]));
    assert.deepEqual([...v8Edges.keys()].filter((id)=>!v7Edges.has(id)).sort(),['edge:acceptance-work-capability'],'v7 -> v8 adds exactly the relation that enables the card');
    assert.deepEqual([...v7Edges.keys()].filter((id)=>!v8Edges.has(id)),[],'v7 -> v8 removes no relation');
    assert.deepEqual([...v8Edges.keys()].filter((id)=>v7Edges.has(id)&&JSON.stringify(v7Edges.get(id))!==JSON.stringify(v8Edges.get(id))),[],'v7 -> v8 re-points or relabels no existing relation in place');
    const v7Face=new Map(v7.nodes.map((node)=>[node.id,face(node)]));
    assert.deepEqual(v8.nodes.filter((node)=>v7Face.has(node.id)&&v7Face.get(node.id)!==face(node)).map((node)=>node.id),[],'v7 -> v8 relabels no card, so the added capability is the ONLY card the step may mark');
    const forwardV8=motion(v7,v8), backV8=motion(v8,v7);
    globalThis.__lastStep={from:v7,to:v8,outgoing:v7,forward:forwardV8,back:backV8,
      cards:cardMotion(v7,v8),addedCard:WORK_CAPABILITY,addedEdge:'edge:acceptance-work-capability'};
    console.log('TIMELINE_FIXTURE v7->v8 cards '+JSON.stringify(globalThis.__lastStep.cards));
    console.log('TIMELINE_FIXTURE v7->v8 relations '+JSON.stringify(forwardV8));
    // The sets the browser must show are exact and small, which is what makes
    // "nothing else is marked" a real assertion rather than a tautology.
    assert.deepEqual(globalThis.__lastStep.cards.added,[WORK_CAPABILITY],'the last step adds exactly the capability card');
    assert.deepEqual(globalThis.__lastStep.cards.changed,[],'the last step changes no existing card');
    assert.deepEqual(globalThis.__lastStep.cards.removed,[],'the last step removes no card');
    assert.deepEqual(forwardV8.added,['edge:acceptance-work-capability'],'the last step adds exactly one relation');
    assert.deepEqual(forwardV8.changed,[],'the last step changes no existing relation');
    assert.deepEqual(forwardV8.removed,[],'the last step removes no relation');
    assert.deepEqual(backV8.removed,forwardV8.added,'the reverse of the last step removes exactly that relation');
    assert.deepEqual(backV8.added,[],'the reverse of the last step adds nothing');
    assert.deepEqual(backV8.changed,[],'the reverse of the last step changes nothing in place');
    assert.deepEqual(backV8.unchanged,forwardV8.unchanged,'the untouched relation set is identical in both directions');
    assert.ok(forwardV8.unchanged.length>=4,`the last step still has relations to leave alone (${forwardV8.unchanged})`);
    assert.ok(globalThis.__lastStep.cards.unchanged.includes(ACCEPTANCE_NODE),'the commitment card the reader will select is carried across the last step untouched');
    // The capability card is a real card of the current tree, not a placeholder: a
    // browser that shows Now must show its own title and status words.
    const capabilityCard=currentTree.nodes.find((node)=>node.id===WORK_CAPABILITY);
    assert.equal(capabilityCard.kind,'capability','the added card is the capability the current-work form needs an owner from');
    assert.equal(capabilityCard.status,'candidate','the added card keeps its derived status');
  }
}

let service = await startReviewService(statePath,{port:0,logger:()=>{},projectRoot:directory});
let browser, page;
const records = [];
const graphApi = 'window.__productContinuityGraph';
const q = JSON.stringify;
async function settle() {await page.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');}
async function open() {
  await page.navigate(service.url+'/?claim='+encodeURIComponent(preparedClaim));
  await page.waitFor(graphApi+' && document.querySelector("#timeline-event-list button")');
  if (state.intentClaims.some((claim)=>claim.id===preparedClaim)) await page.waitFor('document.querySelector("#review-close").hidden===false');
  await nativeClick('#graph-timeline');
  await page.waitFor('document.querySelector("#product-timeline").open');
  await settle();
}
async function selectEvent(collection, id) {
  await page.type('#timeline-search',id);
  const eventId = collection+':'+id+':'+(collection==='evidence'?'observedAt':collection==='decisions'?'confirmedAt':'createdAt');
  await page.click(`[data-timeline-event=${q(eventId)}]`);
}
async function check(name,run) {
  try {
    await open(); await run(); records.push({name,passed:true}); console.log('TIMELINE_PASS '+name);
  } catch(error) {
    records.push({name,passed:false,error:error.message,stack:error.stack});
    await page.screenshot(join(directory,'failure-'+records.length+'.png')).catch(()=>{});
    console.error('TIMELINE_FAIL '+name+': '+error.stack);
  }
}
async function nativeClick(selector) {
  await page.evaluate(`document.querySelector(${q(selector)}).scrollIntoView({block:'center'})`);
  const point=await page.evaluate(`(()=>{const r=document.querySelector(${q(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  for (const type of ['mousePressed','mouseReleased']) await page.send('Input.dispatchMouseEvent',{type,...point,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});
  await settle();
}
// Trigger a scrub to a version index WITHOUT waiting for it to finish. Use this
// before a release/abort point: an awaiting helper would deadlock against a held
// response. The axis reports an in-flight read via dataset.status='loading'.
async function scrubTo(version) {
  await page.evaluate(`(()=>{const slider=document.querySelector('#graph-time-range');slider.value=${q(String(version))};slider.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await page.waitFor('document.querySelector("#graph-time").dataset.status==="loading"');
}
async function goVersion(version) {
  await page.evaluate(`(()=>{const slider=document.querySelector('#graph-time-range');slider.value=${q(String(version))};slider.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await page.waitFor('document.querySelector("#graph-time").dataset.status!=="loading"');
}
// Wait until the axis shows the given version/mode idle AND the canvas is no
// longer in a scrub transition, confirmed stable across several frames. A
// timeout THROWS (fails the check); it never silently passes.
async function waitScrub(version, mode='history') {
  await page.waitFor('document.querySelector("#graph-time").dataset.version==='+q(String(version))+' && document.querySelector("#graph-time").dataset.status!=="loading" && document.querySelector("#graph-time").dataset.mode==='+q(mode));
  await page.waitFor('new Promise((resolve,reject)=>{let stable=0,frames=0;const step=()=>{frames++;if(document.querySelector("#graph-viewport").classList.contains("is-snapshot-transitioning"))stable=0;else stable++;if(stable>=6){resolve(true);return;}if(frames>400){reject(new Error("scrub to v'+String(version)+' never settled (transform still active after 400 frames)"));return;}requestAnimationFrame(step);};requestAnimationFrame(step);})',20000);
}
try {
  browser = await launchBrowser(executable,tmpdir());
  page = await browser.newPage(); await page.resize(1440,1000);
  await check('native slider dragging replaces the full historical tree and restores the exact current draft and view',async()=>{
    await page.evaluate('document.querySelector("#product-timeline").open=false');
    assert.equal(await page.evaluate('document.querySelector("#timeline-category option[value=checkpoint]").textContent'),'续接记录（非评审）');
    await page.click(`#intent-list [data-action="defer"][data-claim-id=${q(preparedClaim)}]`);
    await page.type('#review-panel-body textarea','Unsaved current draft across historical trees');
    await page.evaluate('window.__travelEditor=document.querySelector("#review-panel-body textarea")');
    await page.click('#graph-zoom-in');
    await page.click(`.graph-node[data-node-id=${q(ACCEPTANCE_NODE)}] .graph-branch-toggle`);
    const before = await page.evaluate(graphApi+'.getViewState()'), route = await page.evaluate('location.href');
    await page.evaluate('document.querySelector("#graph-time-range").scrollIntoView({block:"center"})');
    const r = await page.evaluate('(()=>{const r=document.querySelector("#graph-time-range").getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()');
    const y=r.y+r.h/2, right=r.x+r.w-8, left=r.x+8, target=left+(right-left)/5;
    await page.send('Input.dispatchMouseEvent',{type:'mousePressed',x:right,y,button:'left',buttons:1,clickCount:1});
    for(let step=1;step<=8;step++)await page.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:right+(target-right)*step/8,y,button:'left',buttons:1});
    await page.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:target,y,button:'left',buttons:0,clickCount:1});
    await page.waitFor('document.querySelector("#graph-time").dataset.version==="2"&&document.querySelector("#graph-time").dataset.status!=="loading"');
    await waitScrub(2);
    // The test folds the acceptance commitment branch on purpose (the node it
    // clicks), and a fold is remembered per version, so v2 is drawn with that
    // branch still folded. Count the SAVED v2 nodes, not the visible cards:
    // every v2 node but the folded children must be on the canvas.
    {
      const folded=[...(await page.evaluate(graphApi+'.getViewState()')).collapsed];
      assert.deepEqual(folded,[ACCEPTANCE_NODE],'only the branch the test folded is collapsed on v2');
      const saved=v2Tree.nodes.map((node)=>node.id);
      const foldRoot=ACCEPTANCE_NODE;
      // A fold hides EVERY child the folded node owns, whatever the relation kind
      // (contains, enables, implemented_by, verified_by ...): the observed v2 draw
      // keeps only goal, task, the fold root itself and the new branch card.
      const foldedIds=new Set(saved.filter((id)=>id!==foldRoot&&v2Tree.edges.some((edge)=>edge.from===foldRoot&&edge.to===id)));
      const visible=await page.evaluate('[...document.querySelectorAll(".graph-node:not(.graph-node-exit)")].map((el)=>el.dataset.nodeId)');
      assert.deepEqual([...visible].sort(),saved.filter((id)=>!foldedIds.has(id)).sort(),'the v2 tree is drawn in full, minus exactly the folded children');
    }
    assert.equal(await page.evaluate('Boolean(document.querySelector(\'.graph-node[data-node-id="verify:historical-branch"]\'))'),true);
    assert.match(await page.evaluate('document.querySelector("#graph-world").textContent'),/v2 的任务名称/);
    assert.match(await page.evaluate('document.querySelector("#graph-time-label").textContent'),/历史 · 只读 · v2/);
    await page.waitFor('document.querySelector("#version-diff-bar").dataset.status==="ready"');
    await page.click('#version-diff-enabled'); // Inspect snapshot facts independently of the new comparison surface.
    await page.click(`.graph-node[data-node-id=${q(ACCEPTANCE_NODE)}] .graph-node-select`);
    assert.match(await page.evaluate('document.querySelector("#history-panel").textContent'),/合成意图：可以新增一条记录/);
    assert.equal(await page.evaluate('document.querySelector("#review-current").hidden'),true);
    assert.equal(await page.evaluate('document.querySelector("#product-timeline").hidden'),true);
    assert.equal(await page.evaluate('document.querySelector("#review-workspace .directory").hidden'),true);
    assert.equal(await page.evaluate('document.querySelectorAll("#history-panel [data-action],#history-panel form,#history-panel [data-submit]").length'),0);
    assert.equal(await page.evaluate('document.querySelector("#review-writable").textContent'),'历史浏览 · 只读');
    await page.click('#graph-cross');
    await page.click(`#intent-list [data-action="defer"][data-claim-id=${q(preparedClaim)}]`);
    assert.equal(await page.evaluate('document.querySelector("#review-panel-body textarea")===window.__travelEditor'),true);
    assert.equal(await page.evaluate('location.href'),route);
    await page.screenshot(join(directory,'historical-tree-v2.png'));
    await page.click('#graph-time-next');await page.waitFor('document.querySelector("#graph-time").dataset.status!=="loading"');
    await waitScrub(3);
    // Next saved version after v2. Its saved tree is the source of truth: the cards
    // drawn must be exactly that version's nodes, minus whatever the test itself
    // left folded (a fold is kept per version).
    {
      const visible=await page.evaluate('[...document.querySelectorAll(".graph-node:not(.graph-node-exit)")].map((el)=>el.dataset.nodeId)');
      const folded=new Set(await page.evaluate(graphApi+'.getViewState()').then((view)=>view.collapsed));
      const saved=savedVersions[3].nodes.map((node)=>node.id);
      // A fold hides every child of each folded node (any relation kind), so the
      // expected visible set excludes those children, not only the fold roots.
      const hidden=new Set();
      for(const id of folded)for(const edge of savedVersions[3].edges)if(edge.from===id&&edge.to!==id)hidden.add(edge.to);
      assert.deepEqual([...visible].sort(),saved.filter((id)=>!hidden.has(id)).sort(),'v3 draws exactly its saved nodes, minus the version-folded ones');
      assert.equal(visible.includes('verify:historical-branch'),true,'v3 keeps the card v2 added (the saved history never deleted it)');
    }
    assert.match(await page.evaluate(`document.querySelector('.graph-node[data-node-id=${q(ACCEPTANCE_NODE)}] .graph-node-status').textContent`),/已确认/);
    await page.click('#history-panel .history-panel-head button');await settle();
    assert.deepEqual(await page.evaluate(graphApi+'.getViewState()'),before);
    assert.equal(await page.evaluate('document.querySelector("#review-panel-body textarea")===window.__travelEditor'),true);
    assert.equal(await page.evaluate('window.__travelEditor.value'),'Unsaved current draft across historical trees');
    assert.equal(await page.evaluate('location.href'),route);
    assert.equal(await page.evaluate('document.activeElement.id'),'graph-time-range');
    assert.equal(await page.evaluate('document.querySelector("#product-timeline").hidden'),false);
    assert.equal(await page.evaluate('document.querySelector("#review-workspace .directory").hidden'),false);
    assert.equal(await page.evaluate('document.querySelector("#graph-cross").checked'),true);
  });
  // Stable, node/relation-ID reconciliation across the scrub: the same saved
  // id keeps its card object (and its coordinates) instead of a full teardown,
  // only genuinely added cards animate in, and removed ones become a non-real,
  // non-counted exit overlay. Reduced motion forbids the scrub animation.
  const nodeSelector = (id) => `.graph-node[data-node-id="${id}"]`;
  // Hold references to the live card wrappers and their select controls; after a
  // scrub the SAME element objects must still be in the document under that id.
  async function captureCards() {
    return page.evaluate(`(()=>{window.__heldCards=new Map();for(const el of document.querySelectorAll('.graph-node')){window.__heldCards.set(el.dataset.nodeId,{wrapper:el,button:el.querySelector('.graph-node-select')});}return [...window.__heldCards.keys()];})()`);
  }
  async function sameObject(id) {
    return page.evaluate(`(()=>{const held=window.__heldCards.get(${q(id)});if(!held)return false;const now=document.querySelector('.graph-node[data-node-id="'+CSS.escape(${q(id)})+'"]');return held.wrapper===now&&Boolean(now&&now.isConnected)&&held.button===now.querySelector('.graph-node-select');})()`);
  }
  // What a reader can check about every card the canvas really shows: its painted box,
  // the opacity/background of its select control, whether it is an exit copy, and the
  // comparison surface it carries (a changed badge, or the "context" class the
  // comparison gives a card it does not own).
  const readCards = () => page.evaluate(`(()=>{const out={};for(const el of document.querySelectorAll('#graph-world .graph-node')){const id=el.dataset.nodeId;const button=el.querySelector('.graph-node-select');const style=button?getComputedStyle(button):null;const box=el.getBoundingClientRect();
    out[id]={ghost:el.classList.contains('graph-diff-ghost'),exit:el.classList.contains('graph-node-exit'),
      badge:el.querySelector('.graph-diff-badge')?.dataset.kind??null,context:el.classList.contains('is-diff-context'),
      opacity:style?style.opacity:null,background:style?style.backgroundColor:null,
      box:[Math.round(box.left),Math.round(box.top),Math.round(box.width),Math.round(box.height)].join(','),text:el.textContent};}return out;})()`);
  // Wait until the axis is idle on the version the click named AND the canvas has no
  // v<n> scrub transform for several frames — the same settle a scrub is judged by,
  // but without requiring a second read of the same version.
  const settledFor = async (version, mode) => {
    await page.waitFor('document.querySelector("#graph-time").dataset.status!=="loading" && document.querySelector("#graph-time").dataset.mode==='+q(mode));
    await waitScrub(version, mode);
  };
  // Timeline navigation is driven only while the page has focus and no state read is
  // in flight: a window `focus` event starts a background state read, and while it is
  // pending the axis refuses to leave Now (a deliberate guard). Focusing the page once
  // and waiting for that read to land keeps both out of the measurements.
  const focusedTimeline = async () => {
    await page.evaluate('window.dispatchEvent(new Event("focus"))');
    await settle();
    await page.waitFor(`new Promise((resolve)=>{const start=Date.now();const step=()=>{const busy=document.querySelector("#graph-time").dataset.status==="loading";if(!busy){requestAnimationFrame(()=>requestAnimationFrame(()=>{if(document.querySelector("#graph-time").dataset.status!=="loading"){resolve(true);return;}setTimeout(step,25);}));return;}if(Date.now()-start>4000){resolve(false);return;}setTimeout(step,25);};step();})`);
    await settle();
  };
  // Sample every animation frame alongside the transition state: which cards carry a
  // transition kind / exit class right now, which relations the draw path reports,
  // the dim state of the canvas, and the look of the cards the caller names. Every
  // frame is recorded, so "no card was marked" is a claim about every frame of the
  // step, not only about frames that happened to be busy.
  const startFrames = (ids=[]) => page.evaluate(`(()=>{window.__frameWatch=${q(ids)};window.__frames=[];
    const look=(id)=>{const el=document.querySelector('.graph-node[data-node-id="'+CSS.escape(id)+'"]');
      if(!el)return null;const button=el.querySelector('.graph-node-select');const style=button?getComputedStyle(button):null;const box=el.getBoundingClientRect();
      return {kind:el.dataset.transitionKind||null,exit:el.classList.contains('graph-node-exit'),
        animation:style?style.animationName:null,opacity:style?style.opacity:null,background:style?style.backgroundColor:null,
        box:[Math.round(box.left),Math.round(box.top),Math.round(box.width),Math.round(box.height)].join(',')};};
    const record=()=>{
      // Both the card wrapper and its select control carry the kind; a card counts
      // once, under its own node id (the card element's id wins over its control).
      const kinds={};
      for(const el of document.querySelectorAll('[data-transition-kind]')){const k=el.dataset.transitionKind;if(!k)continue;const list=(kinds[k]??=[]);if(el.dataset.nodeId&&!list.includes(el.dataset.nodeId))list.push(el.dataset.nodeId);}
      const exits=[...document.querySelectorAll('.graph-node-exit')];
      const transition=${graphApi}.getSnapshotTransition();
      const hips={};for(const id of window.__frameWatch)hips[id]=look(id);
      window.__frames.push({at:performance.now(),kinds,
        exited:exits.map((el)=>el.dataset.exitingId),
        edges:{added:[...(transition.edgeIds?.added||[])],changed:[...(transition.edgeIds?.changed||[])],removed:[...(transition.edgeIds?.removed||[])]},
        moving:transition.moving===true,
        dim:document.querySelector('#graph-viewport').classList.contains('is-snapshot-loading-dim'),hips});
      requestAnimationFrame(record);};requestAnimationFrame(record);})()`);
  const readFrames = () => page.evaluate('window.__frames');
  // Make sure a card is really on the canvas, so the comparison surface can be read
  // for it. A fold is kept per version and the fixture itself folds nothing, so a
  // card that is missing here is a survivor of the navigation just attempted — that
  // is a product finding for this check, and it fails by name rather than by guess.
  // The fold set is read from the frame the caller stands in (the queue is drained
  // before each toggle, so the `collapsed` read back is never a stale one).
  const unfoldAll = async () => {
    for (let attempt=0;attempt<14;attempt++) {
      await settle();
      const folded = (await page.evaluate(graphApi+'.getViewState()')).collapsed;
      if (!folded.length) return;
      for (const id of folded) {
        const node = `.graph-node[data-node-id=${q(id)}] .graph-branch-toggle`;
        if (await page.evaluate(`Boolean(document.querySelector(${q(node)}))`)) await page.click(node);
      }
    }
  };
  const cardCount = () => page.evaluate(`document.querySelectorAll('#graph-world .graph-node:not(.graph-node-exit)').length`);
  // A card's painted box is a screen box, so it only compares across two moments that
  // share the same camera: the camera is read beside every box.
  const cameraOf = (view) => JSON.stringify([view.scale,view.tx,view.ty]);
  const routeCard = async (version, id) => {
    const present = () => page.evaluate(`Boolean(document.querySelector('.graph-node[data-node-id="'+CSS.escape(${q(id)})+'"]'))`);
    // A fold remembered from an earlier check hides children (a first check folds the
    // acceptance branch on purpose), and a hidden child is not a missing object.
    if (!(await present())) await unfoldAll();
    if (await present()) return;
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.version'),String(version),'the axis is on the version whose cards are being read');
    assert.ok(false,`the card ${id} of v${version} is on the canvas (it is a saved node of that version, and no fold hides it)`);
  };

  await check('scrubbing the axis reconciles by stable node/relation ID: shared cards keep their object and coordinates',async()=>{
    await goVersion(0); // v1
    await waitScrub(1);
    await captureCards();
    const sharedBefore = await page.evaluate(`(()=>{const out={};for(const el of document.querySelectorAll('.graph-node'))out[el.dataset.nodeId]=[el.style.left,el.style.top];return out;})()`);
    // Relation motion, sampled from the graph API while the scrub runs. This is
    // the set the real draw path painted (graph-view only reports an edge id from
    // drawEdge), not a re-derivation in the test.
    await page.evaluate(`(()=>{window.__edgeMotion={};const record=()=>{
      const t=${graphApi}.getSnapshotTransition();const e=t.edgeIds;for(const kind of ['added','changed','removed'])for(const id of e[kind])(window.__edgeMotion[id]??={added:false,changed:false,removed:false})[kind]=true;
      requestAnimationFrame(record);};requestAnimationFrame(record);})()`);
    await goVersion(1); // v2 adds verify:historical-branch and renames task:acceptance
    await waitScrub(2);
    // A fold is kept per version, so a branch the previous check folded is still
    // folded here. Unfold it first: a hidden child is not a missing object.
    if ((await page.evaluate(graphApi+'.getViewState()')).collapsed.includes('task:acceptance')) {
      await page.click(`.graph-node[data-node-id=${q('task:acceptance')}] .graph-branch-toggle`);
      await settle();
    }
    assert.deepEqual(await page.evaluate(graphApi+'.getViewState()').then((view)=>view.collapsed),[],'no branch is collapsed before the reconciliation check');
    // Every card that existed in v1 and still exists in v2 is the SAME DOM object.
    for (const id of ['goal:acceptance','task:acceptance',ACCEPTANCE_NODE,'impl:acceptance','verify:acceptance']) {
      assert.equal(await sameObject(id),true,`shared card ${id} keeps its wrapper and select control across the scrub`);
    }
    const sharedAfter = await page.evaluate(`(()=>{const out={};for(const el of document.querySelectorAll('.graph-node'))out[el.dataset.nodeId]=[el.style.left,el.style.top];return out;})()`);
    for (const id of ['goal:acceptance',ACCEPTANCE_NODE,'impl:acceptance','verify:acceptance']) {
      assert.deepEqual(sharedAfter[id],sharedBefore[id],`unchanged node ${id} did not move`);
    }
    // Relation motion, asserted positively and negatively on exact stable ids.
    const forward=globalThis.__relationMotion.forward;
    const painted=await page.evaluate('window.__edgeMotion');
    const kindsOf=(id)=>Object.keys(painted[id]||{}).filter((kind)=>painted[id][kind]);
    // Positive: each relation new in v2 is painted as an "added" transition, once,
    // under its own saved edge id (no substitute or re-derived id).
    for (const id of forward.added) {
      assert.deepEqual(kindsOf(id),['added'],`added relation ${id} is reported exactly as getSnapshotTransition().edgeIds.added while drawn`);
    }
    // Negative: not one unchanged relation, nor the relation that exists only in
    // the current v3 (`edge:acceptance-work-capability` is added after the saved
    // v2), may appear under any transition kind. This is the half that would fail
    // if the draw path reported every stroke instead of only transitioning ones.
    for (const id of [...forward.unchanged,'edge:acceptance-work-capability']) {
      assert.equal(painted[id],undefined,`non-transitioning relation ${id} is never reported by getSnapshotTransition().edgeIds`);
    }
    assert.deepEqual(painted[forward.added[0]],{added:true,changed:false,removed:false},'the sample records an added relation as added only');
    // The v2-only relations must be exactly the added set: no extra id, and none
    // of the relation that exists only in the current v3, is invented by the draw
    // path (that id never belongs to a v1<->v2 transition).
    assert.deepEqual(Object.keys(painted).sort(),[...forward.added].sort(),'the drawn transition covers exactly the added relations (no unchanged, v3-only or removed id)');
    // After the scrub settles the transition's edgeId sets are empty.
    const settledT=await page.evaluate(graphApi+'.getSnapshotTransition()');
    assert.equal(settledT.moving,false,'the scrub motion has settled');
    assert.deepEqual(settledT.edgeIds,{added:[],changed:[],removed:[]},'settled transition edgeIds are cleared');
    // Reverse direction v2->v1: the added relations are now removed, and the stable
    // ids are still exact (edge motion is reversed, not re-guessed).
    await page.evaluate(`window.__edgeMotion={};const record=()=>{const t=${graphApi}.getSnapshotTransition();const e=t.edgeIds;for(const kind of ['added','changed','removed'])for(const id of e[kind])(window.__edgeMotion[id]??={added:false,changed:false,removed:false})[kind]=true;requestAnimationFrame(record);};requestAnimationFrame(record);`);
    await goVersion(0); // back to v1
    await waitScrub(1);
    const back=globalThis.__relationMotion.back;
    const backPainted=await page.evaluate('window.__edgeMotion');
    const backKindsOf=(id)=>Object.keys(backPainted[id]||{}).filter((kind)=>backPainted[id][kind]);
    // v2 -> v1 the same ids move the other way: each is exactly "removed", and
    // the unchanged relations stay out of it on the way back too.
    for (const id of back.removed) {
      assert.deepEqual(backKindsOf(id),['removed'],`reverse removed relation ${id} is reported exactly as getSnapshotTransition().edgeIds.removed while drawn`);
    }
    // The reverse transition must still be real: the sampled set is the whole
    // removed set, so an empty or "nothing animated" implementation fails here.
    assert.deepEqual(Object.keys(backPainted).sort(),[...back.removed].sort(),'the reverse transition covers exactly the relations that disappear');
    for (const id of [...back.unchanged,'edge:acceptance-work-capability']) {
      assert.equal(backPainted[id],undefined,`non-transitioning relation ${id} is never reported by getSnapshotTransition().edgeIds (reverse)`);
    }
    const backSettled=await page.evaluate(graphApi+'.getSnapshotTransition()');
    assert.equal(backSettled.moving,false);
    assert.deepEqual(backSettled.edgeIds,{added:[],changed:[],removed:[]},'settled transition edgeIds are cleared after the reverse scrub');
    // The v2-only node is a genuine added card and is counted; it is not a ghost.
    assert.equal(await page.evaluate(`Boolean(document.querySelector(${q(nodeSelector('verify:historical-branch'))}))`),false,'the v2-only card is gone after returning to v1');
    await page.click('#graph-time-next');await page.waitFor('document.querySelector("#graph-time").dataset.status!=="loading"');
    await waitScrub(2);
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.version'),'2','returning to the same step shows the version that step names');
    // v2-only branch card: it must be on screen for the reverse scrub to remove
    // it, and it is a real verification card (never a ghost, never an overlay).
    assert.equal(await page.evaluate(`Boolean(document.querySelector(${q(nodeSelector('verify:historical-branch'))}))`),true);
    assert.equal(await page.evaluate(`document.querySelector(${q(nodeSelector('verify:historical-branch'))}).classList.contains('graph-diff-ghost')`),false,'the v2-only branch is a real card, not a comparison ghost');
    assert.equal(await page.evaluate(`document.querySelector(${q(nodeSelector('goal:acceptance'))}).classList.contains('graph-diff-ghost')`),false,'a shared v2 card is never a comparison ghost');
    await page.screenshot(join(directory,'scrub-id-reconcile.png'));
  });
  await check('added/changed cards are observed by data-transition-kind and a removed card becomes a non-real inert exit overlay',async()=>{
    // Park the canvas on v1 itself first: this check measures the v1->v2 step, so the
    // tree it starts from must really be v1 (not a leftover of the previous check),
    // with no fold left by an earlier check hiding a card this step must leave put.
    await focusedTimeline();
    await goVersion(0);
    await waitScrub(1);
    // Every card of v1 the measurements name is really drawn: a folded card has no
    // box to be compared by, so a fold left by an earlier check is unfolded first.
    for (const id of globalThis.__cardMotion.forward.unchanged) await routeCard(1,id);
    // The card the v1 -> v2 step adds is not v1's: it must be absent before the step,
    // and it is the step that brings it in (asserted on the frames below).
    assert.equal(await page.evaluate(`Boolean(document.querySelector('.graph-node[data-node-id=${q('verify:historical-branch')}'))`),false,'the card only v2 has is not part of the v1 tree the step starts from');
    // This check is about the scrub TRANSITION (added/changed/exit), not the
    // version-comparison overlay. The comparison is on by default and marks a card
    // with its own `.graph-diff-badge`; switch it off so nothing counted here can be
    // that badge instead of the scrub's transition.
    await page.evaluate('(()=>{const d=document.querySelector("#version-diff-enabled");if(d&&d.checked){d.checked=false;d.dispatchEvent(new Event("change",{bubbles:true}))}})()');
    await settle();
    // v1 -> v2: verify:historical-branch is added, task:acceptance changes label, and
    // NOTHING else is marked. The three new relations put the new branch's title and
    // the relation kinds into the projected search text of task:acceptance,
    // impl:acceptance and verify:acceptance, so an implementation that marks
    // search-text neighbours (or every redrawn card) fails on the exact sets below,
    // not merely on a missing kind.
    await page.evaluate(`(()=>{window.__heldCards=new Map();for(const el of document.querySelectorAll('#graph-world .graph-node:not(.graph-node-exit)'))window.__heldCards.set(el.dataset.nodeId,{wrapper:el,select:el.querySelector('.graph-node-select')});})()`);
    const forwardCards = globalThis.__cardMotion.forward;
    const settledForward = await readCards();
    // A card's painted box is only comparable to another moment under the same camera:
    // the reader never moved it, and a step that re-fits the canvas would move every
    // card at once (which is why the shape of the step is asserted on the camera, and
    // the boxes of unchanged cards on frames that carry no scrub transform).
    const cameraBefore = cameraOf(await page.evaluate(graphApi+'.getViewState()'));
    // Two players are compared only while they draw the same set of cards: the
    // reverse scrub is a different picture, and its transitions are asserted on their
    // own below.
    const drawn = Object.keys(settledForward).filter((id)=>!settledForward[id].exit).sort();
    // The tree the scrub starts from IS v1 (parked above), so the samples below
    // describe a real v1->v2 step.
    assert.equal(await page.evaluate(graphApi+'.getSnapshotInfo().current'),false,'the canvas is on a historical tree before the forward scrub');
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.version'),'1','the canvas is on v1 before the forward scrub');
    assert.deepEqual(await page.evaluate(graphApi+'.getViewState()').then((view)=>view.collapsed),[],'nothing is folded, so every card of both versions is really drawn');
    await captureCards();
    await startFrames(forwardCards.unchanged);
    await goVersion(1);
    await waitScrub(2);
    const frames = await readFrames();
    assert.ok(frames.length>0,'the v1->v2 scrub was sampled on live frames');
    const markedForward = new Set(frames.flatMap((f)=>Object.entries(f.kinds).flatMap(([,ids])=>ids)));
    const addedForward = new Set(frames.flatMap((f)=>f.kinds.added||[]));
    const changedForward = new Set(frames.flatMap((f)=>f.kinds.changed||[]));
    assert.deepEqual([...markedForward].sort(),[...forwardCards.added,...forwardCards.changed].sort(),'v1->v2 marks exactly the added card and the relabelled card, and no neighbour of the new relations');
    assert.deepEqual([...addedForward].sort(),forwardCards.added,'only the v2-only branch is flagged data-transition-kind=added');
    assert.deepEqual([...changedForward].sort(),forwardCards.changed,'only the relabelled card is flagged data-transition-kind=changed');
    const added = addedForward.has('verify:historical-branch');
    const changed = changedForward.has('task:acceptance');
    assert.equal(added,true,'the added node is flagged data-transition-kind=added while the scrub runs');
    assert.equal(changed,true,'the relabelled node is flagged data-transition-kind=changed while the scrub runs');
    // A relation is only ever reported by the draw path when it is really in the
    // transition: exactly the three v2-only relations, nothing unchanged.
    const paintedEdges = new Set(frames.flatMap((f)=>[...f.edges.added,...f.edges.changed,...f.edges.removed]));
    assert.deepEqual([...paintedEdges].sort(),[...globalThis.__relationMotion.forward.added].sort(),'v1->v2 reports exactly the relations v2 adds as transitioning');
    // An unmarked card is never animated by this step: no transition kind, no exit
    // class, no card animation, and its background and opacity are the ones it has
    // before and after the step, on every sampled frame. Its box is judged on frames
    // that carry no scrub transform, by the same helper the conversation check uses.
    const scrubbed = (hips) => Object.values(hips||{}).some((look)=>look&&look.animation!=='none');
    // The v1 -> v2 step is sampled on frames where no scrub transform is running (the
    // motion is an in-place animation, not a camera or canvas transform), so a card
    // that does not change never moves.
    for (const id of forwardCards.unchanged) {
      for (const frame of frames) {
        const state=frame.hips[id];
        assert.ok(state,`the unchanged card ${id} stays on the canvas during the v1->v2 scrub`);
        assert.equal(state.kind,null,`the unchanged card ${id} never carries data-transition-kind during the v1->v2 scrub`);
        assert.equal(state.exit,false,`the unchanged card ${id} is never an exit overlay during the v1->v2 scrub`);
        assert.equal(state.animation,'none',`the unchanged card ${id} never runs a card animation during the v1->v2 scrub (animation=${state.animation})`);
        assert.equal(state.opacity,settledForward[id].opacity,`the unchanged card ${id} is never faded during the v1->v2 scrub (opacity=${state.opacity})`);
        assert.equal(state.background,settledForward[id].background,`the unchanged card ${id} keeps its own look during the v1->v2 scrub`);
      }
      // Same DOM object, same look, before and after: the step never rebuilds it. Its
      // box is compared only under the camera it was read with (`cameraBefore`), and
      // the camera after the step is asserted to be that same one below.
      const after = await readCards();
      assert.equal(await sameObject(id),true,`the unchanged card ${id} keeps its DOM object across the v1->v2 scrub`);
      assert.equal(after[id].opacity,settledForward[id].opacity,`the unchanged card ${id} keeps its opacity after the step`);
      assert.equal(after[id].background,settledForward[id].background,`the unchanged card ${id} keeps its own look after the step`);
    }
    // One camera for the whole step: if the canvas re-fitted, every card would move at
    // once, and the "unchanged cards never move" claim above would be a claim about a
    // canvas nobody is looking at.
    assert.equal(cameraOf(await page.evaluate(graphApi+'.getViewState()')),cameraBefore,'the v1 -> v2 step keeps the reader\'s camera, so unchanged cards are compared in one frame');
    {
      const after = await readCards();
      for (const id of forwardCards.unchanged) assert.equal(after[id].box,settledForward[id].box,`the unchanged card ${id} stands in exactly the same painted place after the step (box ${after[id].box} vs ${settledForward[id].box})`);
    }
    // Give the v2-only card its own viewport position before the reverse scrub: the
    // reverse removal animates the card the reader actually saw, so it must have a
    // real box (a card that has never been laid out cannot exit from anywhere).
    await page.evaluate(`(()=>{const el=document.querySelector(${q(nodeSelector('verify:historical-branch'))});el.scrollIntoView({block:'nearest'});})()`);
    // Now scrub the OTHER way (v2 -> v1): the v2-only card is removed and must
    // appear as an exit overlay that is inert + aria-hidden, while the removal is
    // observed on a live frame — not merely inferred from the settled tree.
    await startFrames(forwardCards.unchanged);
    await goVersion(0);
    let exitFrame=null, exitError=null;
    try {
      await page.waitFor(`document.querySelectorAll('.graph-node-exit').length>0`,20000);
      // The overlay identifies the removed card via data-exiting-id, never
      // data-node-id (it is not a real node element).
      exitFrame = await page.evaluate(`(()=>{const exited=[...document.querySelectorAll('.graph-node-exit')];
        const exit=exited.find((el)=>el.dataset.exitingId==='verify:historical-branch');
        return {nodeId:exit?.dataset.exitingId??null,inert:exit?exit.inert===true:null,ariaHidden:exit?exit.getAttribute('aria-hidden'):null,exited:exited.map((el)=>el.dataset.exitingId)};})()`);
    } catch (error) {
      // Record exactly which cards the draw path did exit, so a product finding and
      // a harness assumption are told apart in the report.
      const seen = await readFrames();
      const settledTree = await page.evaluate(`[...document.querySelectorAll('.graph-node')].map((el)=>({id:el.dataset.nodeId,exit:el.classList.contains('graph-node-exit')}))`);
      exitError=`no exit overlay took hold within 400 frames; frames=${JSON.stringify(seen.slice(-3))} tree=${JSON.stringify(settledTree)}`;
    }
    assert.equal(exitError,null,exitError);
    assert.equal(exitFrame.nodeId,'verify:historical-branch',`the removed v2-only card is the one that exits (exited=${exitFrame.exited})`);
    assert.equal(exitFrame.inert,true,'the exit overlay is inert, never a real target');
    assert.equal(exitFrame.ariaHidden,'true','the exit overlay is hidden from assistive tech');
    await waitScrub(1);
    // The reverse step marks the relabelled card in place; the only card that
    // leaves is the v2-only branch, and it leaves as a non-real exit overlay.
    const backFrames = await readFrames();
    const backCards = globalThis.__cardMotion.back;
    // Only the forward half is judged on "no card moved": the reverse half draws a
    // different set of cards, so its own transitions are what is asserted.
    const forwardFrames = backFrames.filter((frame)=>drawn.every((id)=>frame.hips[id]));
    // The reverse step marks the relabelled card and nobody else. The card that
    // leaves is a removal, and the contract for a leaving card is the exit overlay
    // asserted just below (an inert, aria-hidden copy carrying `data-exiting-id`), not
    // a transition kind: the draw path only ever kinds `added` and `changed` cards
    // (graph-view.mjs), so `removed` belongs to the relation transition above.
    assert.deepEqual([...new Set(backFrames.flatMap((f)=>Object.entries(f.kinds).flatMap(([,ids])=>ids)))].sort(),['task:acceptance'],'v2->v1 marks exactly the relabelled card; the leaving card is an exit overlay, never a kinded one');
    assert.deepEqual([...new Set(backFrames.flatMap((f)=>f.exited))].sort(),[...backCards.removed].sort(),'v2->v1 mounts exactly the v2-only branch as an exit overlay');
    assert.deepEqual([...new Set(backFrames.flatMap((f)=>[...f.edges.added,...f.edges.changed,...f.edges.removed]))].sort(),[...globalThis.__relationMotion.back.removed].sort(),'v2->v1 reports exactly the relations that disappear as transitioning');
    // After settling, no transition markers or exit overlays survive; real cards
    // (excluding exit overlays) match the verified v1 nodes exactly.
    const settled = await page.evaluate(`(()=>({transitioning:document.querySelector('#graph-viewport').classList.contains('is-snapshot-transitioning'),
      marked:document.querySelectorAll('[data-transition-kind]').length,exits:document.querySelectorAll('.graph-node-exit').length,
      real:document.querySelectorAll('.graph-node:not(.graph-node-exit)').length,ghosts:document.querySelectorAll('.graph-diff-ghost').length}))()`);
    assert.equal(settled.transitioning,false);
    assert.equal(settled.marked,0,'transition markers clear when the scrub completes');
    assert.equal(settled.exits,0,'exit overlays are removed when the scrub completes');
    assert.equal(settled.ghosts,0,'no comparison ghost is involved');
    assert.equal(settled.real,5,'v1 has the five original cards; the removed v2-only card is gone');
    assert.equal(await page.evaluate(`Boolean(document.querySelector(${q(nodeSelector('verify:historical-branch'))}))`),false);
  });
  await check('the last saved step onto Now (v7 to v8) animates only the card and relation it adds, and the explicit return restores Now at once and exactly',async()=>{
    const last=globalThis.__lastStep;
    assert.equal(last.from.stateVersion,EXPECTED_STATE_VERSION-1,'the step starts from the last saved historical version');
    assert.equal(last.to.stateVersion,currentVersion,'the step lands on the current version');
    await focusedTimeline();
    // Comparison on: a card then carries the comparison's own badge, so every
    // marker this check reads has to be told apart from it.
    await page.evaluate('(()=>{const d=document.querySelector("#version-diff-enabled");if(!d.checked){d.checked=true;d.dispatchEvent(new Event("change",{bubbles:true}))}})()');
    // --- Park the reader's own Now first -------------------------------------
    // The view a return must restore can only be configured ON Now: a fold is
    // remembered per version, and a historical tree hides the Timeline panel. So
    // the camera, the selection, the review editor's draft and caret, the panel's
    // own scroll and which Timeline event is open are all set here, on the real
    // current tree, and captured. The reader's fold is added AFTER the additive
    // step below: a folded branch hides its children, and the card the last step
    // adds is one of them — "the step marks the card it adds" can only be a real
    // assertion while that card is really on the canvas.
    await nativeClick('#graph-time-now');
    await settledFor(currentVersion,'current');
    await page.click('#graph-zoom-in');
    await settle();
    await page.click('.graph-node[data-node-id='+q('task:acceptance')+'] .graph-node-select');
    await settle();
    // A real draft with the caret parked mid-text, in the review editor on Now.
    const draft='Draft kept across the last saved step onto Now';
    await page.click('#intent-list [data-action="defer"][data-claim-id='+q(preparedClaim)+']');
    await page.type('#review-panel-body textarea',draft);
    const caretAt=6;
    await page.evaluate('(()=>{const t=document.querySelector("#review-panel-body textarea");t.focus();t.setSelectionRange('+caretAt+','+caretAt+');window.__lastEditor=t;})()');
    // The panel is scrolled where the reader left it. A real scroll position is
    // only reachable on a panel that really overflows; when it does not, the
    // captured value is the real 0 and is asserted as such.
    const panelScroll=await page.evaluate('(()=>{const p=document.querySelector("#review-panel");p.scrollTop=0;p.scrollTop=Math.min(160,Math.max(0,p.scrollHeight-p.clientHeight));return {scrollTop:p.scrollTop,scrollable:p.scrollHeight>p.clientHeight};})()');
    // A real Timeline event is opened on Now, and the exact text it shows is what
    // a return must still show.
    const eventButton='#timeline-event-list button';
    await page.waitFor('document.querySelectorAll('+q(eventButton)+').length>0');
    await page.click(eventButton);
    const eventTitle=await page.evaluate('document.querySelector('+q(eventButton)+').textContent');
    const eventDetail=await page.evaluate('document.querySelector("#timeline-detail").textContent');
    assert.ok(eventTitle&&eventTitle.length>0,'the Timeline event opened on Now names itself');
    assert.match(eventDetail,/来源：/,'the opened event really renders its record on Now');
    const route=await page.evaluate('location.href');
    const caretBefore=await page.evaluate('(()=>{const t=window.__lastEditor;return {start:t.selectionStart,end:t.selectionEnd};})()');
    assert.deepEqual(caretBefore,{start:caretAt,end:caretAt},'the caret is parked where the test left it');
    const nowView=await page.evaluate(graphApi+'.getViewState()');
    assert.deepEqual(nowView.collapsed,[],'nothing is folded on Now for the additive step, so the card the step adds is really drawn');
    // --- Step onto the saved v7 tree -----------------------------------------
    await goVersion(EXPECTED_STATE_VERSION-2);
    await waitScrub(EXPECTED_STATE_VERSION-1);
    const atV7=await page.evaluate(graphApi+'.getSnapshotInfo()');
    assert.equal(atV7.current,false,'the saved v7 tree is a historical one');
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.version'),String(EXPECTED_STATE_VERSION-1),'the axis is on the last saved version');
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.mode'),'history','the canvas left Now for the saved v7 tree');
    // A fold remembered from an earlier check is unfolded here, so the added card's
    // parent is on the canvas for the length of the step.
    if ((await page.evaluate(graphApi+'.getViewState()')).collapsed.includes('task:acceptance')) {
      await page.click('.graph-node[data-node-id='+q('task:acceptance')+'] .graph-branch-toggle');
      await settle();
    }
    assert.deepEqual(await page.evaluate(graphApi+'.getViewState()').then((view)=>view.collapsed),[],'nothing is folded on v7, so the shared cards the step must leave alone are really drawn');
    // Every shared card the step must leave alone is really on the canvas, and the
    // card the step adds is not: it belongs to Now.
    for (const id of last.cards.unchanged) await routeCard(EXPECTED_STATE_VERSION-1,id);
    assert.equal(await page.evaluate('Boolean(document.querySelector('+q(nodeSelector(last.addedCard))+'))'),false,'the card the last step adds is not part of v7');
    assert.deepEqual(await page.evaluate('[...document.querySelectorAll("#graph-world .graph-node:not(.graph-node-exit)")].map((el)=>el.dataset.nodeId)').then((ids)=>ids.sort()),last.from.nodes.map((node)=>node.id).sort(),'v7 is drawn as its own complete tree before the step');
    await captureCards();
    const v7Cards=await readCards();
    const cameraV7=cameraOf(await page.evaluate(graphApi+'.getViewState()'));
    // Every frame of the step is recorded together with the camera it was painted
    // under, so a shared card's painted SCREEN BOX is compared to the same camera
    // on every frame — and no frame is skipped. A real move is reported below.
    await page.evaluate(`(()=>{window.__frameWatch=${q([...last.cards.unchanged, last.addedCard])};window.__frames=[];
      const look=(id)=>{const el=document.querySelector('.graph-node[data-node-id="'+CSS.escape(id)+'"]');
        if(!el)return null;const button=el.querySelector('.graph-node-select');const style=button?getComputedStyle(button):null;const box=el.getBoundingClientRect();
        return {kind:el.dataset.transitionKind||null,exit:el.classList.contains('graph-node-exit'),
          animation:style?style.animationName:null,opacity:style?style.opacity:null,background:style?style.backgroundColor:null,
          box:[Math.round(box.left),Math.round(box.top),Math.round(box.width),Math.round(box.height)].join(',')};};
      const record=()=>{
        const kinds={};
        for(const el of document.querySelectorAll('[data-transition-kind]')){const k=el.dataset.transitionKind;if(!k)continue;const list=(kinds[k]??=[]);if(el.dataset.nodeId&&!list.includes(el.dataset.nodeId))list.push(el.dataset.nodeId);}
        const exits=[...document.querySelectorAll('.graph-node-exit')];
        const transition=${graphApi}.getSnapshotTransition();
        const view=${graphApi}.getViewState();
        const hips={};for(const id of window.__frameWatch)hips[id]=look(id);
        window.__frames.push({at:performance.now(),kinds,
          exited:exits.map((el)=>el.dataset.exitingId),
          edges:{added:[...(transition.edgeIds?.added||[])],changed:[...(transition.edgeIds?.changed||[])],removed:[...(transition.edgeIds?.removed||[])]},
          moving:transition.moving===true,
          dim:document.querySelector('#graph-viewport').classList.contains('is-snapshot-loading-dim'),
          camera:[view.scale,view.tx,view.ty],hips});
        requestAnimationFrame(record);};requestAnimationFrame(record);})()`);
    // --- Axis "next": a real version-to-version step onto Now ----------------
    await page.click('#graph-time-next');
    await settledFor(currentVersion,'current');
    await waitScrub(currentVersion,'current');
    const stepFrames=await readFrames();
    assert.ok(stepFrames.length>0,'the v7 -> v8 step was sampled on live frames');
    const stepInfo=await page.evaluate(graphApi+'.getSnapshotInfo()');
    assert.equal(stepInfo.current,true,'axis "next" from the last saved version lands on the current tree');
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.mode'),'current','the canvas is back on Now');
    // Exactly the added card and the added relation are marked, on every frame.
    const markedStep=new Set(stepFrames.flatMap((f)=>Object.entries(f.kinds).flatMap(([,ids])=>ids)));
    const addedStep=new Set(stepFrames.flatMap((f)=>f.kinds.added||[]));
    const changedStep=new Set(stepFrames.flatMap((f)=>f.kinds.changed||[]));
    const paintedStep=new Set(stepFrames.flatMap((f)=>[...f.edges.added,...f.edges.changed,...f.edges.removed]));
    // The motion was really observed, not merely absent: the sampled frames of the
    // step include a running snapshot motion and the added card carrying its kind
    // on at least one frame. Without this, "nothing else was marked" could be read
    // off a recording that never saw the step at all.
    const stepMotionFrames=stepFrames.filter((f)=>f.moving===true);
    assert.ok(stepMotionFrames.length>0,'the step really ran a snapshot motion on recorded frames ('+stepFrames.length+' frames, none moving)');
    const stepAddedMarkedFrames=stepFrames.filter((f)=>(f.kinds.added||[]).includes(last.addedCard));
    assert.ok(stepAddedMarkedFrames.length>0,'the added capability card carried data-transition-kind=added on at least one recorded frame');
    assert.deepEqual([...markedStep].sort(),[last.addedCard],'the step marks exactly the card it adds and no other card');
    assert.deepEqual([...addedStep].sort(),[last.addedCard],'the added capability card is the only card flagged data-transition-kind=added');
    assert.deepEqual([...changedStep],[],'no card is flagged changed by a purely additive step');
    assert.deepEqual([...paintedStep].sort(),[last.addedEdge],'the step reports exactly the relation it adds as transitioning');
    assert.deepEqual([...new Set(stepFrames.flatMap((f)=>f.exited))],[],'an additive step mounts no exit overlay');
    // The shared cards are the reader's own, on every frame: same DOM object, no
    // kind, no animation, same look, and the same SCREEN BOX from the first frame to
    // the last. No frame is excused: the step keeps the reader's camera (an added
    // card is placed, the camera is not moved), so a shared card that really moved
    // on any frame is reported here rather than filtered out.
    assert.equal(cameraOf(await page.evaluate(graphApi+'.getViewState()')),cameraV7,'the step keeps the reader\'s camera, so shared cards are compared in one frame');
    const cameras=new Set(stepFrames.map((f)=>JSON.stringify(f.camera)));
    assert.deepEqual([...cameras],[cameraV7],'every recorded frame of the step was drawn under the reader\'s own camera');
    // The settled tree is read BEFORE the reader's fold is put back below.
    const afterStep=await readCards();
    const movedFrames=[];
    for (const id of last.cards.unchanged) {
      assert.equal(await sameObject(id),true,'the shared card '+id+' keeps its DOM object across the last step');
      assert.equal(afterStep[id].box,v7Cards[id].box,'the shared card '+id+' stands in exactly the same painted place after the step');
      assert.equal(afterStep[id].opacity,v7Cards[id].opacity,'the shared card '+id+' keeps its opacity after the step');
      const boxes=new Set();
      for (const [index,frame] of stepFrames.entries()) {
        const state=frame.hips[id];
        assert.ok(state,'the shared card '+id+' stays on the canvas through the last step');
        assert.equal(state.kind,null,'the shared card '+id+' never carries a transition kind while the last step runs');
        assert.equal(state.exit,false,'the shared card '+id+' is never an exit overlay during the last step');
        assert.equal(state.animation,'none','the shared card '+id+' never runs a card animation during the last step (animation='+state.animation+')');
        assert.equal(state.opacity,v7Cards[id].opacity,'the shared card '+id+' is never faded during the last step');
        assert.equal(state.background,v7Cards[id].background,'the shared card '+id+' keeps its own look during the last step');
        boxes.add(state.box);
        if (state.box!==v7Cards[id].box) movedFrames.push({id,frame:index,box:state.box,v7:v7Cards[id].box,camera:frame.camera});
      }
      // One painted box for the whole step, and it is the one the card had on v7:
      // a real screen-box check under a single camera, with no frame skipped.
      assert.deepEqual([...boxes],[v7Cards[id].box],'the shared card '+id+' keeps one painted screen box on every frame of the last step');
    }
    assert.deepEqual(movedFrames.slice(0,3),[],'no shared card moved on any recorded frame of the last step (moved: '+movedFrames.length+')');
    // The added capability card really arrived, with the current tree's own words.
    await page.waitFor('Boolean(document.querySelector('+q(nodeSelector(last.addedCard))+'))',10000);
    const addedCard=await readCards();
    assert.ok(addedCard[last.addedCard],'the capability card is on the canvas after the step');
    assert.match(addedCard[last.addedCard].text,/合成工作记录能力/,'the added card shows its own title');
    assert.equal(await page.evaluate('document.querySelector("#graph-time-now").disabled'),true,'the axis is on Now, so its explicit return is not offered');
    // --- The reader's own fold, set on Now, then the explicit "回到现在" -------
    // A fold is the one view fact that hides the card the step adds, so it is
    // applied now, on the real current tree, and captured as the view a return
    // must bring back. The additive step above was measured with nothing folded.
    await page.click('.graph-node[data-node-id='+q('task:acceptance')+'] .graph-branch-toggle');
    await settle();
    const foldedNowView=await page.evaluate(graphApi+'.getViewState()');
    assert.deepEqual(foldedNowView.collapsed,['task:acceptance'],'the reader folded the branch the last step adds a card under');
    assert.equal(foldedNowView.selectedId,'task:acceptance','the reader selected a card on Now before leaving');
    // Back onto v7, with the branch unfolded there, so the return below starts from
    // the same historical point the step did.
    await goVersion(EXPECTED_STATE_VERSION-2);
    await waitScrub(EXPECTED_STATE_VERSION-1);
    if ((await page.evaluate(graphApi+'.getViewState()')).collapsed.includes('task:acceptance')) {
      await page.click('.graph-node[data-node-id='+q('task:acceptance')+'] .graph-branch-toggle');
      await settle();
    }
    assert.equal(await page.evaluate(graphApi+'.getSnapshotInfo()').then((info)=>info.current),false,'the explicit return starts from the same saved v7 tree');
    await startFrames(last.cards.unchanged);
    await page.click('#graph-time-now');
    // The moment the reader clicks, the axis already says Now: the return is not
    // a read that has to verify first.
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.mode'),'current','the explicit return lands on Now in the same step as the click');
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.status'),'idle','the explicit return starts no read to verify Now');
    await settledFor(currentVersion,'current');
    await waitScrub(currentVersion,'current');
    const returnFrames=await readFrames();
    // Every frame is recorded, so empty lists here prove the return never ran a
    // motion at all: no kind, no exit, no transitioning relation.
    assert.deepEqual(returnFrames.filter((f)=>f.kinds&&Object.keys(f.kinds).length>0),[],'the explicit return never marks a card as transitioning');
    assert.deepEqual(returnFrames.filter((f)=>f.exited.length>0),[],'the explicit return never mounts an exit overlay');
    assert.deepEqual(returnFrames.filter((f)=>f.edges.added.length||f.edges.changed.length||f.edges.removed.length),[],'the explicit return never reports a transitioning relation');
    assert.deepEqual(returnFrames.filter((f)=>f.moving===true),[],'the explicit return never runs a snapshot motion');
    const returned=await page.evaluate(graphApi+'.getSnapshotInfo()');
    assert.equal(returned.current,true,'the explicit return is back on the current snapshot identity');
    assert.equal(returned.inFlight,false,'the explicit return leaves no read in flight');
    const back=await page.evaluate(graphApi+'.getViewState()');
    assert.deepEqual([back.scale,back.tx,back.ty],[foldedNowView.scale,foldedNowView.tx,foldedNowView.ty],'the camera returns exactly where the reader left it on Now');
    assert.equal(back.selectedId,'task:acceptance','the reader\'s own selection is what comes back, exactly as it was');
    assert.deepEqual([...back.collapsed].sort(),[...foldedNowView.collapsed].sort(),'the reader\'s own fold comes back with the view');
    // Now is restored as its own complete tree, minus exactly the cards the
    // reader's fold hides. A fold hides the placed descendants of its root, so the
    // closure is taken from the product's own pure layout (`buildGraphLayout`), the
    // same placement `computeGroupHidden` walks — a one-level edge scan would miss
    // a grandchild such as the implementation card under the commitment.
    const nowCards=await readCards();
    const layoutNow=buildGraphLayout(currentTree.nodes,currentTree.edges);
    const parentOf=new Map(layoutNow.nodes.map((node)=>[node.id,node.parentId??null]));
    const foldedRoots=new Set(back.collapsed);
    const hiddenByFold=new Set();
    for (const node of currentTree.nodes) {
      const ancestors=new Set();
      for (let parent=parentOf.get(node.id);parent!=null&&!ancestors.has(parent);parent=parentOf.get(parent)??null) ancestors.add(parent);
      if ([...ancestors].some((id)=>foldedRoots.has(id))) hiddenByFold.add(node.id);
    }
    assert.deepEqual(Object.keys(nowCards).sort(),currentTree.nodes.map((node)=>node.id).filter((id)=>!hiddenByFold.has(id)).sort(),'Now is restored as its own complete tree, minus the cards its fold hides');
    assert.equal(hiddenByFold.has(last.addedCard),true,'the capability card the last step added is one of the cards the reader\'s fold hides');
    assert.equal(foldedRoots.has('task:acceptance'),true,'the folded root itself is still drawn (its own card is never hidden by its fold)');
    assert.equal(nowCards['task:acceptance']!==undefined,true,'the folded root stays on the canvas so the reader can unfold it');
    // ... and unfolding it shows the card the last step added, in the current
    // tree's own words (a card only v7 had can never come back this way).
    await page.click('.graph-node[data-node-id='+q('task:acceptance')+'] .graph-branch-toggle');
    await settle();
    await page.waitFor('Boolean(document.querySelector('+q(nodeSelector(last.addedCard))+'))',10000);
    const unfolded=await readCards();
    assert.match(unfolded[last.addedCard].text,/合成工作记录能力/,'unfolding on Now shows the capability card the last step added');
    assert.equal(await page.evaluate('Boolean(document.querySelector('+q(nodeSelector('verify:historical-branch'))+'))'),false,'a card only the saved history had never comes back with Now');
    // The review editor is the same DOM node with the same draft and caret, the
    // panel is scrolled where the reader left it, and the URL is untouched.
    assert.equal(await page.evaluate('document.querySelector("#review-panel-body textarea")===window.__lastEditor'),true,'the editor element is the same DOM node after the round trip');
    assert.equal(await page.evaluate('window.__lastEditor.value'),draft,'the draft text is unchanged');
    assert.deepEqual(await page.evaluate('(()=>{const t=window.__lastEditor;return {start:t.selectionStart,end:t.selectionEnd};})()'),caretBefore,'the caret is exactly where the reader left it');
    assert.equal(await page.evaluate('document.querySelector("#review-panel").scrollTop'),panelScroll.scrollTop,'the panel is scrolled where the reader left it ('+(panelScroll.scrollable?'a real overflow':'the panel did not overflow in this viewport')+')');
    // The Timeline event the reader opened on Now is still open, with its own text.
    assert.equal(await page.evaluate('document.querySelector('+q(eventButton)+').getAttribute("aria-pressed")'),'true','the Timeline event the reader opened is still the selected one');
    assert.equal(await page.evaluate('document.querySelector('+q(eventButton)+').textContent'),eventTitle,'the open Timeline event is the same record');
    assert.equal(await page.evaluate('document.querySelector("#timeline-detail").textContent'),eventDetail,'the open event still renders its own record after the round trip');
    assert.equal(await page.evaluate('location.href'),route,'the return never rewrites the URL');
    // The review write path is back: the historical session is over.
    assert.equal(await page.evaluate('document.querySelector("#review-writable").dataset.writable'),'true','the review surface is writable again on Now');
    assert.equal(await page.evaluate('document.querySelector("#review-writable").textContent.startsWith("历史浏览")'),false,'the header no longer says the canvas is a read-only history');
    assert.equal(await page.evaluate('document.querySelector("#product-timeline").hidden'),false,'the Timeline panel is usable again on Now');
    assert.equal(await page.evaluate('document.querySelector("#graph-timeline").disabled'),false,'its entry control is enabled again on Now');
  });
  await check('the comparison marks exactly the cards that really changed and never fades a card it does not own',async()=>{
    await focusedTimeline();
    // Park on v2 with a real editor draft open. An editor is only offered at Now, so
    // the draft is made there first; the comparison round trip below happens on the
    // historical tree and must never reach the preserved editor.
    await nativeClick('#graph-time-now');
    await settle();
    await page.click(`#intent-list [data-action="defer"][data-claim-id=${q(preparedClaim)}]`);
    await page.type('#review-panel-body textarea','Draft across a comparison round trip');
    await page.evaluate('window.__overlayEditor=document.querySelector("#review-panel-body textarea")');
    await goVersion(1);
    await waitScrub(2);
    await routeCard(2,'goal:acceptance');
    // The comparison needs both ends of the pair verified before it can mark a card;
    // its bar says so once the overlay of this pair is on hand. The exact set it
    // attributes to the change is PINNED in the fixture with the product's own
    // comparator, so the browser half and the fixture cannot drift.
    await page.waitFor('document.querySelector("#version-diff-bar").dataset.status!=="loading"');
    await settle();
    for (const id of ['task:acceptance','verify:historical-branch','goal:acceptance','impl:acceptance','verify:acceptance','commitment:acceptance-content']) await routeCard(2,id);
    const before = await readCards();
    assert.equal(await page.evaluate('document.querySelector("#version-diff-enabled").checked'),true,'the comparison is on by default');
    // The comparison bar on the canvas really is the v1 -> v2 pair, with the rows the
    // product's comparator produces (1 card added, 1 changed, 3 relations, plus the
    // editor draft's own rows): an empty comparison would prove nothing.
    const summary = await page.evaluate('document.querySelector("#version-diff-summary").textContent');
    assert.match(summary,/v1 .*v2/,'the comparison on the canvas is the v1 -> v2 pair');
    assert.equal(await page.evaluate('document.querySelector("#version-diff-bar").dataset.status'),'ready','the comparison of this pair is ready (both ends verified)');
    // The comparison marks the cards it attributes a change to, under the kind it
    // recorded for each. A card that only gained a relation is still attributed a
    // change by the comparator (its relation row names it), so it carries the
    // comparison's "changed" mark too — the honest statement is that the canvas marks
    // exactly the attributed set, with each card's own kind, and nothing outside it.
    const attributed = globalThis.__versionDiff.attributed;
    const badgesShown = () => page.evaluate(`(()=>{const found=[];for(const el of document.querySelectorAll('#graph-world .graph-node')){const b=el.querySelector('.graph-diff-badge');if(b)found.push([el.dataset.nodeId,b.dataset.kind]);}return found.sort();})()`);
    const expectedBadges = [['commitment:acceptance-content','changed'],['task:acceptance','changed'],['verify:acceptance','changed'],['verify:historical-branch','added']];
    assert.deepEqual(await badgesShown(),expectedBadges,'the comparison marks exactly the cards it attributes a change to, each with its own kind');
    assert.deepEqual(expectedBadges.map(([id])=>id).sort(),attributed,'the marked cards on the canvas are exactly the cards the comparison attributes');
    assert.deepEqual(globalThis.__versionDiff.changed,[...globalThis.__cardMotion.forward.added,...globalThis.__cardMotion.forward.changed].sort(),'the comparison marks the added card and the relabelled card, and none of the cards that only gained search text from the new relations');
    // The cards the comparison attributes nothing to are untouched by it, and are what
    // the round trip below must be free of any fade on.
    const untouched = Object.entries(before).filter(([id,value])=>!value.ghost&&!attributed.includes(id)&&value.badge===null).map(([id])=>id).sort();
    assert.deepEqual(untouched,['goal:acceptance','impl:acceptance'],`the cards the comparison owns nothing in are unmarked (${untouched})`);
    await captureCards();
    await startFrames(untouched);
    await page.click('#version-diff-enabled');
    await settle();
    await page.click('#version-diff-enabled');
    await settle();
    // The frames around the round trip must be free of any opacity change on a card
    // the comparison does not own: no fade out and back in, at any sampled frame.
    const frames = await readFrames();
    for (const id of untouched) {
      for (const frame of frames) {
        const state=frame.hips[id];
        if(!state) continue;
        assert.equal(state.opacity,before[id].opacity,`the unowned card ${id} is never faded by switching the comparison (opacity=${state.opacity})`);
      }
    }
    const after = await readCards();
    for (const id of Object.keys(before)) {
      if (id in after) assert.equal(await sameObject(id),true,`the card ${id} is the same DOM object after the comparison round trip`);
    }
    for (const id of untouched) {
      assert.deepEqual([after[id].box,after[id].opacity,after[id].background],[before[id].box,before[id].opacity,before[id].background],`the unowned card ${id} looks exactly the same after the round trip`);
    }
    // The comparison came back on and still marks exactly what it owns.
    assert.equal(await page.evaluate('document.querySelector("#version-diff-enabled").checked'),true);
    assert.deepEqual(await badgesShown(),expectedBadges,'the comparison marks the same cards again once it is back on');
    assert.equal(await page.evaluate('document.querySelector("#review-panel-body textarea")===window.__overlayEditor'),true,'the preserved editor element survives a comparison round trip');
    assert.equal(await page.evaluate('window.__overlayEditor.value'),'Draft across a comparison round trip');
    assert.equal(await page.evaluate('window.__overlayEditor.isConnected'),true,'the preserved editor is still in the document');
  });
  await check('a held historical read keeps the previous tree inert and labelled, dims it only after a short beat, and revisiting Now lands in full brightness',async()=>{
    await focusedTimeline();
    // Everything the check needs is done with real, unheld reads first — Now, then a
    // historical tree — and only then are the *same* real GETs gated below, so the page
    // always receives real bytes and a failure here is a product finding, never a
    // fabricated response.
    await nativeClick('#graph-time-now');
    await settledFor(currentVersion,'current');
    // The timeline disclosure is open on a fresh page and CLOSED by the time a
    // historical tree is on screen: entering history hides the whole panel and
    // disables its toggle, so "open it after the scrub" can never succeed. It is
    // opened here, while Now is on screen, which is also the only moment the axis
    // is on Now. The axis itself is never re-selected onto the index it already
    // shows: the product's `choose` returns without a read for the same index.
    await page.evaluate('(()=>{const panel=document.querySelector("#product-timeline");if(!panel.open)document.querySelector("#graph-timeline").click();})()');
    await page.waitFor('document.querySelector("#product-timeline").open');
    await goVersion(0);
    await waitScrub(1);
    assert.equal(await page.evaluate('document.querySelector("#graph-viewport").classList.contains("is-snapshot-loading-dim")'),false,'the v1 tree the read starts from is on screen at full brightness');
    // Both the hold, the beat and the release are measured INSIDE the page. The
    // product releases a read past its 80ms dim beat; a "short" read therefore has
    // to be released from the very same frame loop that observes the beat, otherwise
    // the CDP round trips of a test-driven release (each a separate task, on a loaded
    // machine easily tens of ms) race the beat and the run becomes flaky. Nothing is
    // fabricated: every GET below is a real one and every frame is a real frame.
    // Arms the recorder + the gate, then replays v2 and releases the FIRST attempt's
    // response on the given frame index (short) or only after the dim class landed
    // and the opacity transition settled (long). `beat` is measured from the moment
    // the product asked for the read (`loading`), not from the moment the test asked.
    // Released on the 4th real frame after the product entered loading, i.e. the
    // test never even attempts to release before the page has decided to hold.
    const armHeldRead = (mode, releaseFrame) => { const modeLiteral = q(mode), frameLiteral = String(Number(releaseFrame)), targetLiteral = q('1'); return page.evaluate(`(()=>{
      const viewport=document.querySelector('#graph-viewport');
      const world=document.querySelector('#graph-world');
      const plate=document.querySelector('.graph-snapshot-loading');
      const real=window.__dimFetch||window.fetch.bind(window);window.__dimFetch=real;
      const state={mode:${modeLiteral},releaseFrame:${frameLiteral},attempts:0,frames:[],readAt:null,dimAt:null,releasedAt:null,released:false,loadingFrames:0};
      const releaseGate=(index)=>{const g=state.gates[index];if(!g||g.done)return false;g.done=true;state.releasedAt=performance.now();state.released=true;g.resolve();return true;};
      state.gates=[];
      window.fetch=async(...args)=>{const url=String(args[0]);if(!url.startsWith('/api/snapshot?'))return real(...args);
        const response=await real(...args);
        const index=state.attempts++;
        await new Promise((resolve)=>{state.gates[index]={resolve,done:false};});
        return response;};
      const step=()=>{const loading=viewport.classList.contains('is-snapshot-loading');
        const dim=viewport.classList.contains('is-snapshot-loading-dim');
        if(state.readAt===null&&loading){state.readAt=performance.now();state.loadingFrames=0;}
        if(loading)state.loadingFrames=(state.loadingFrames||0)+1;
        if(state.dimAt===null&&dim)state.dimAt=performance.now();
        state.frames.push({at:performance.now(),dim,loading,opacity:getComputedStyle(world).opacity,
          targets:[...document.querySelectorAll('#graph-world .graph-node')].length,
          inert:[...document.querySelectorAll('#graph-world .graph-node')].every((el)=>Boolean(el.inert||el.closest('[inert]')||el.querySelector('.graph-node-select')?.disabled)),
          plate:plate?plate.textContent.replace(/\\s+/g,' ').trim():null,plateHidden:plate?plate.hidden:null});
        if(!state.released){
          // A short read is released a few real frames after the product itself
          // entered the loading state, so the beat it races is the product's, not
          // the test's. The frame BEFORE the release is the in-flight snapshot the
          // check reads (cards inert, plate naming both trees), so it is kept.
          if(state.readAt!==null){state.inFlight=state.frames[state.frames.length-1];
            // The per-card view is the same snapshot, taken here so it describes the
            // tree that was on screen while the read was in flight.
            state.inFlightCards=[...document.querySelectorAll('#graph-world .graph-node')].map((el)=>({id:el.dataset.nodeId,inert:Boolean(el.inert||el.closest('[inert]')),disabled:Boolean(el.querySelector('.graph-node-select')?.disabled)}));}
          if(state.mode==='short'&&(state.loadingFrames||0)>=state.releaseFrame)releaseGate(0);
          if(state.mode==='long'&&state.dimAt!==null&&getComputedStyle(world).opacity==='0.72'&&state.attempts>0)releaseGate(0);
        }
        if(state.frames.length<900)requestAnimationFrame(step);};
      requestAnimationFrame(step);
      window.__dimRead=state;
      // Replay v2 with the axis: the index really changes (Now -> v1 -> v2), so the
      // product starts a real read instead of a same-index no-op.
      const slider=document.querySelector('#graph-time-range');slider.value=${targetLiteral};slider.dispatchEvent(new Event('input',{bubbles:true}));
      return true;})()`); };
    const readHeld = () => page.evaluate(`(()=>{const s=window.__dimRead;return {mode:s.mode,attempts:s.attempts,readAt:s.readAt,dimAt:s.dimAt,releasedAt:s.releasedAt,released:s.released,loadingFrames:s.loadingFrames||0,dimFrames:s.frames.filter((f)=>f.dim).length,frames:s.frames.length};})()`);
    try {
      // --- Short read: released before the beat, from inside the page -------------
      await armHeldRead('short',4);
      await page.waitFor('window.__dimRead && window.__dimRead.released===true',10000);
      // The in-flight snapshot is the frame the page kept right before releasing:
      // the previous verified tree is still the one on screen, and it is inert, so
      // no card can be clicked into a detail view while its identity is unverified.
      const heldFrame = await page.evaluate('window.__dimRead.inFlight');
      const heldCards = await page.evaluate(`window.__dimRead.inFlightCards`);
      assert.ok(heldFrame,'the in-flight frame is recorded');
      assert.ok(heldCards&&heldCards.length>0,'the previous verified tree stays on screen while the read is in flight');
      assert.equal(heldFrame.inert,true,'every card of the held-back tree is inert, never a live target for the next version');
      assert.equal(heldCards.every((card)=>card.inert||card.disabled),true,'every card of the held-back tree is inert, never a live target for the next version');
      assert.match(heldFrame.plate,/正在核验 v2/,'the plate names the version being verified');
      assert.match(heldFrame.plate,/画布暂留/,'the plate names the tree it keeps on screen');
      assert.match(heldFrame.plate,/不是目标版本/,'the plate says the tree on screen is not the target');
      assert.match(heldFrame.plate,/v1/,'the retained tree is named by its own version, not only "the previous one"');
      const shortRead = await readHeld();
      assert.ok(shortRead.attempts>0,'the short read really issued a snapshot GET');
      // A short read is judged by the beat it actually raced: the release is issued
      // on the 4th real frame after the product entered `loading`, and the product's
      // own release timer starts on that same frame. On a loaded machine a single
      // frame can itself exceed 80ms — then the product legitimately dims, and the
      // "short read" premise does not hold — so that is reported by name, not folded
      // into a mysterious dim assertion.
      const shortElapsed = shortRead.releasedAt-shortRead.readAt;
      assert.ok(shortElapsed<80,`the short read was released within the 80ms beat (released after ${Math.round(shortElapsed)}ms across ${shortRead.loadingFrames} frames; a loaded machine where one frame alone exceeds the beat makes this check inapplicable)`);
      assert.equal(shortRead.dimAt,null,'a read released before the beat never dims (first dim at '+shortRead.dimAt+')');
      await waitScrub(2);
      const shortRun = await page.evaluate('window.__dimRead');
      assert.ok(shortRun.attempts>=1,'the short read is the same real GET, not a cached repaint');
      assert.equal(shortRun.frames.filter((frame)=>frame.dim).length,0,'a read that lands within the short beat never dims the canvas');
      assert.equal(await page.evaluate('getComputedStyle(document.querySelector("#graph-world")).opacity'),'1','the quick read leaves the canvas at full brightness');
      // --- Long read: the same real GET, released only once the beat has settled --
      // The short read just landed on v2, and re-selecting the version already on
      // screen starts no read (the product returns early on the same index), so the
      // canvas steps back to v1 first. The gate is lifted for that step only.
      await page.evaluate('window.fetch=window.__dimFetch;');
      await goVersion(0);
      await waitScrub(1);
      await armHeldRead('long',null);
      await page.waitFor('window.__dimRead && window.__dimRead.dimAt!==null',10000);
      const longRead = await readHeld();
      assert.ok(longRead.attempts>0,'the long read really issued a snapshot GET');
      assert.ok(longRead.dimAt-longRead.readAt>=60,`the dim is held back by a short beat, not applied instantly (after ${Math.round(longRead.dimAt-longRead.readAt)}ms)`);
      // Still in flight while dimmed: the plate names both versions, the canvas is a
      // mild opacity (never a filter) and the previous tree is still the inert one.
      // The judgement is about the moment the dim LANDED: the product releases the
      // read once the dim has settled (that is the whole point of the beat, so its
      // release can share the very frame that applies the class — comparing the two
      // timestamps of one frame would be a coin toss). The frame itself is recorded
      // with whether the response had already been let through when it was sampled.
      const firstDim = await page.evaluate('window.__dimRead.frames.find((f)=>f.dim)');
      assert.ok(firstDim,'a long read does dim the canvas');
      assert.equal(firstDim.inert,true,'the tree held behind the dim is still inert');
      assert.match(firstDim.plate,/v2/,'the plate still names the version being verified while dimmed');
      assert.match(firstDim.plate,/不是目标版本/,'the plate still says the tree on screen is not the target while dimmed');
      assert.ok(longRead.dimFrames>=1,`the dim is sampled on a real frame while the read was held (${longRead.dimFrames} dimmed frames)`);
      // The read was still gated at the beat: the response had not been handed to
      // the page before the dim went up, which is exactly what a held read means.
      assert.ok(longRead.releasedAt===null||longRead.releasedAt>=longRead.dimAt,'the response is not let through before the dim goes up');
      // The dim is a 160ms CSS transition, so the settled value is a later frame.
      await page.waitFor('window.__dimRead.frames.some((f)=>f.dim&&f.opacity==="0.72")',10000);
      const dimFrame = await page.evaluate('window.__dimRead.frames.filter((f)=>f.dim&&f.opacity==="0.72").pop()');
      assert.equal(dimFrame.opacity,'0.72','the dim is a gentle opacity, so the reader can still see what is on screen');
      assert.equal(dimFrame.inert,true,'the tree still held behind the dim is inert');
      assert.equal(dimFrame.loading,true,'the canvas is still verifying (the read is held) once the dim has settled');
      await page.waitFor('window.__dimRead.released===true',10000);
      await waitScrub(2);
      const afterRelease = await page.evaluate('window.__dimRead');
      assert.equal(afterRelease.frames[afterRelease.frames.length-1].dim,false,'the canvas is back at full brightness once the read lands');
      assert.equal(await page.evaluate('getComputedStyle(document.querySelector("#graph-world")).opacity'),'1','the restored tree is drawn at full brightness');
      // Revisiting Now from history leaves no dim behind either. The fetch wrapper
      // and the recording loop from the last held read are still in place, so this
      // return is observed by that same loop (a real return, no hold to release).
      await page.evaluate('(()=>{const s=window.__dimRead;s.frames=[];s.dimAt=null;s.readAt=null;s.released=true;})()');
      await page.click('#graph-time-now');
      await settledFor(currentVersion,'current');
      await waitScrub(currentVersion,'current');
      const nowRun = await page.evaluate('window.__dimRead');
      assert.equal(nowRun.frames.some((frame)=>frame.dim),false,'returning to Now never dims the canvas');
      assert.equal(await page.evaluate('getComputedStyle(document.querySelector("#graph-world")).opacity'),'1','Now is drawn at full brightness');
    } finally {
      // Every held response is released and the real fetch is restored, so a failure
      // above can never leave the page gated for the checks that follow.
      await page.evaluate('(()=>{if(window.__dimRead)window.__dimRead.released=true;(window.__dimRead?.gates||[]).forEach((gate)=>{if(!gate.done){gate.done=true;gate.resolve();}});window.fetch=window.__dimFetch||window.fetch;})()');
    }
  });
  await check('a late or superseded scrub response never overwrites the finally chosen version',async()=>{
    // Hold v2's response; then jump to v1; then release v2. The finally selected
    // v1 must remain, and v2 must never flash in. Trigger-only helpers avoid
    // awaiting the held response (which would deadlock); the hold is keyed to
    // version=2 so neighbouring v1 GETs are never captured or overwritten.
    // The scrub starts from v2, so its held GET is a real re-read of v2.
    await page.evaluate('window.__snapshotGets=[]');
    await page.evaluate(`window.__holdFetch=window.fetch;window.__heldV2=false;
      window.fetch=async(...args)=>{
        const url=String(args[0]);
        if(url.startsWith('/api/snapshot?'))window.__snapshotGets.push(new URL(url,location.href).searchParams.get('version'));
        if(url.startsWith('/api/snapshot?')&&new URL(url,location.href).searchParams.get('version')==='2'&&!window.__heldV2){
          const r=await window.__holdFetch(...args);window.__heldV2=true;await new Promise((resolve)=>{window.__releaseV2=resolve;});return r;}
        return window.__holdFetch(...args);}`);
    await scrubTo(1); // request v2 (held)
    await page.waitFor('window.__heldV2===true');
    // Supersede with v1 while v2 is still held: trigger-only, never await v2.
    await page.evaluate('document.querySelector("#graph-time-range").value="0";document.querySelector("#graph-time-range").dispatchEvent(new Event("input",{bubbles:true}))');
    await waitScrub(1);
    // Neighbouring reads pass through and are never captured by the held release.
    const gets=await page.evaluate('window.__snapshotGets');
    assert.ok(gets.includes('1'),'the superseding v1 GET passed through the hold untouched');
    assert.ok(await page.evaluate('window.__releaseV2!==undefined'),'a v2 release point exists and was not overwritten by the neighbouring v1 GET');
    // The v1 read must NOT be the held v2 body: releasing v2 now must not paint it.
    await page.evaluate('window.__releaseV2()');await settle();await settle();
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.version'),'1','superseded v2 response did not replace the chosen v1');
    assert.equal(await page.evaluate(`Boolean(document.querySelector(${q(nodeSelector('verify:historical-branch'))}))`),false,'the held v2-only node never appeared');
    await page.evaluate('window.fetch=window.__holdFetch;window.__heldV2=false;window.__snapshotGets=[]');
  });
  await check('revisiting the same version+digest re-reads it over the network and keeps that version\'s own controls',async()=>{
    // Every check re-opens the page, so the axis starts on Now. Select v2 by
    // index (slider value = version-1) instead of assuming a carried-over step.
    await goVersion(1);
    await waitScrub(2);
    // Give v2 its own filter control state (independent from now).
    await page.type('#search','v2-only-filter');
    const v2View=await page.evaluate(graphApi+'.getViewState()');
    // Leave to a different version, then revisit the exact same version+digest.
    await page.click('#graph-time-next');
    await waitScrub(3);
    const requestsBefore=browser.events.filter((e)=>e.method==='Network.requestWillBeSent'&&e.params.request.url.includes('/api/snapshot?')&&e.params.request.url.includes('version=2')).length;
    await goVersion(1); // revisit v2
    await waitScrub(2);
    const requestsAfter=browser.events.filter((e)=>e.method==='Network.requestWillBeSent'&&e.params.request.url.includes('/api/snapshot?')&&e.params.request.url.includes('version=2')).length;
    assert.ok(requestsAfter>requestsBefore,'revisiting v2 issues a fresh /api/snapshot GET rather than trusting cached data');
    // The v2 controls are its own and are restored, not inherited from the version
    // we left or from the current graph.
    assert.equal(await page.evaluate('document.querySelector("#search").value'),'v2-only-filter','v2 keeps its own search filter on revisit');
    assert.deepEqual(await page.evaluate(graphApi+'.getViewState()'),v2View,'v2 restores its own view/controls on revisit');
    // A history search matches only THAT version's projection: text that exists
    // only in the current tree (the synthetic current-work capability label) must
    // not match while viewing v2, and no current-only card may appear. A positive
    // control (a real v2 node label) must match, so the filter is proven live.
    // The product search matches node display text (label/kind/status), not raw
    // node ids, so the controls use labels, never `goal:acceptance`.
    await page.evaluate(`document.querySelector("#search").value="管理合成记录";document.querySelector("#search").dispatchEvent(new Event("input",{bubbles:true}))`);
    assert.equal(await page.evaluate('document.querySelector("#graph-message").hidden'),true,'a real v2 node label matches and does not show the no-match message');
    await page.evaluate(`document.querySelector("#search").value="合成工作记录能力";document.querySelector("#search").dispatchEvent(new Event("input",{bubbles:true}))`);
    assert.equal(await page.evaluate(`Boolean(document.querySelector(${q(nodeSelector('capability:timeline-work'))}))`),false,'a current-only node never appears in a historical tree');
    assert.equal(await page.evaluate('document.querySelector("#graph-message").hidden'),false,'filtering for a current-only label matches nothing in v2 and shows the no-match message');
    await page.evaluate(`document.querySelector("#search").value="";document.querySelector("#search").dispatchEvent(new Event("input",{bubbles:true}))`);
  });
  await check('prefers-reduced-motion emulation disables the scrub animation entirely',async()=>{
    await page.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    try {
      assert.equal(await page.evaluate('matchMedia("(prefers-reduced-motion: reduce)").matches'),true);
      // Start from a stable version, then instrument the DOM BEFORE the scrub so
      // the whole transition window is sampled — not just the settled tree.
      await goVersion(0);
      await waitScrub(1);
      await page.evaluate(`(()=>{window.__motionSeen=false;const record=()=>{
        if(document.querySelector('[data-transition-kind],.graph-node-exit')||document.querySelector('#graph-viewport').classList.contains('is-snapshot-transitioning'))window.__motionSeen=true;
        requestAnimationFrame(record);};requestAnimationFrame(record);})()`);
      // Two scrubs in either direction, sampling throughout.
      await goVersion(1);
      await waitScrub(2);
      await goVersion(0);
      await waitScrub(1);
      assert.equal(await page.evaluate('window.__motionSeen'),false,'under reduced motion no transition markers, exit overlays or transition state ever appear across the whole scrub');
    } finally {
      await page.send('Emulation.setEmulatedMedia',{features:[]});
    }
  });

  await check('keyboard version axis handles unknown times, contiguous saved history and endpoint bounds',async()=>{
    await page.evaluate('document.querySelector("#graph-time-range").focus()');await page.key('Home');
    await page.waitFor('document.querySelector("#graph-time").dataset.version==="1"&&document.querySelector("#graph-time").dataset.status!=="loading"');
    assert.match(await page.evaluate('document.querySelector("#graph-time-label").textContent'),/保存时间未知/);
    await page.key('ArrowRight');await page.waitFor('document.querySelector("#graph-time").dataset.version==="2"&&document.querySelector("#graph-time").dataset.status!=="loading"');
    assert.equal(await page.evaluate('document.activeElement.id'),'graph-time-range');
    await page.key('End');await settle();
    // The current sample carries its own saved basis (this fixture's current version
    // is a maintenance record, so the label says 维护记录，非评审). What the axis must
    // never do is call a read time a saved time; the exact basis is asserted from
    // the product's own text, not a hard-coded "本次读取".
    assert.match(await page.evaluate('document.querySelector("#graph-time-label").textContent'),/现在 · v8 · 2026-11-11 07:00:00\.000 UTC（维护记录，非评审）$/);
    // A contiguous saved history has no gap; the gap marker itself is asserted in
    // the deleted-advertised-backup check, which creates a real missing version.
    assert.equal(await page.evaluate('document.querySelector("#graph-time-note").textContent.includes("缺口")'),false,'a gap-free history never shows the gap note');
    assert.equal(await page.evaluate('document.querySelector("#graph-time-next").disabled'),true);
    assert.equal(await page.evaluate('document.querySelector("#graph-time-now").disabled'),true);
  });
  await check('out-of-order snapshot responses and returning now never replace a newer selection',async()=>{
    // This check starts on Now after re-open. Land on v2 first so the subsequent
    // scrub to v1 (index 0) is a real CHANGE that flips the axis to loading — a
    // scrub to the already-shown version would not fire an input and would hang.
    await goVersion(1);
    await waitScrub(2);
    await page.evaluate(`window.__travelFetch=window.fetch;window.fetch=async(...args)=>{if(String(args[0]).startsWith('/api/snapshot?')&&new URL(args[0],location.href).searchParams.get('version')==='1'){const r=await window.__travelFetch(args[0]);window.__travelDelayed=true;await new Promise(resolve=>window.__releaseTravel=resolve);return r;}return window.__travelFetch(...args)}`);
    // Trigger-only: the helper resolves after the in-flight status flips to
    // loading, never awaiting completion of a response we are deliberately holding.
    await scrubTo(0);
    await page.waitFor('window.__travelDelayed===true');
    // The plate and the axis note are the product's own loading text; wait for
    // them to be populated (both name the target and "not the target") before
    // sampling, so a one-frame paint gap is not mistaken for missing copy. The
    // card summary (#graph-live) is a node count only, so the retained-tree
    // wording is read from the axis note (#graph-time-note, role=status), which
    // is always on the page.
    await page.waitFor('(()=>{const p=document.querySelector("#graph-snapshot-loading");const n=document.querySelector("#graph-time-note");return Boolean(p&&!p.hidden&&/正在核验/.test(p.textContent)&&n&&/画布暂留/.test(n.textContent))})()');
    // While v1 is being verified the canvas keeps the last VERIFIED graph as an
    // explicitly labelled dim/inert transitional preview — never a blank that
    // pretends to be the target, and never the incoming tree before it verifies.
    // TWO distinct labels are required: the displayed (last verified) version and
    // the requested target version, so the reader cannot mistake one for the other.
    const transitioning = await page.evaluate(`(()=>{
      const nodes=[...document.querySelectorAll('.graph-node')];
      // The read for v1 is in flight; the last VERIFIED tree (v2, from which this
      // scrub started) must stay on screen as a labelled preview, so its v2-only
      // branch card is still present. A blank or a rendered v1 would be wrong.
      const loadingKeepsV2=nodes.some((n)=>n.dataset.nodeId==='verify:historical-branch');
      const veil=document.querySelector('.graph-snapshot-loading');
      const note=document.querySelector('#graph-time-note');
      const slider=document.querySelector('#graph-time-range');
      return {count:nodes.length,loadingKeepsV2,
        status:document.querySelector('#graph-time').dataset.status,
        veilHidden:veil?veil.hidden:null,veilText:veil?veil.textContent:'',
        veilVisible:Boolean(veil&&!veil.hidden),
        noteText:note?note.textContent:'',
        noteRole:note?note.getAttribute('role'):null,
        viewportInert:document.querySelector('#graph-viewport').inert===true,
        sliders:document.querySelectorAll('#graph-time-range').length,
        mode:document.querySelector('#graph-time').dataset.mode,
        sliderDisabled:slider.disabled,sliderInert:slider.inert===true};
    })()`);
    assert.equal(transitioning.status,'loading','the axis reports the read in flight without going disabled');
    assert.ok(transitioning.count>0,'a dim/inert last-verified graph stays visible, not a blank');
    assert.equal(transitioning.loadingKeepsV2,true,'the last verified v2 tree stays on screen while v1 verifies (never a blank, never the unverified v1)');
    assert.equal(transitioning.veilHidden,false,'the transitional veil is visible');
    assert.equal(transitioning.viewportInert,true,'graph controls are inert during the read');
    // The time axis stays operable (takes focus, not disabled) so the reader can
    // immediately choose a different point while a read is in flight.
    assert.equal(transitioning.sliderDisabled,false,'the time axis is not disabled during the read');
    assert.equal(transitioning.sliderInert,false,'the time axis is not inert during the read');
    assert.equal(transitioning.sliders,1,'there is exactly one operable time axis while a read is in flight');
    // Two source-backed labels: the plate (#graph-snapshot-loading, role=status,
    // aria-live) names the requested version and says the retained tree "不是目标
    // 版本，仅作过渡"; the axis note (#graph-time-note, role=status, always on the
    // page) names which tree the canvas retains and that it is "不是目标版本". The
    // card summary (#graph-live) is deliberately a count only — it must not carry
    // either version sentence, or the heading would re-wrap mid-read — so the
    // retained-tree wording is asserted from the axis note, never from it. Both
    // are read from the product's own loading text, never a fixture wording.
    assert.match(transitioning.veilText,/正在核验 v1/,'the plate names the requested target (v1) version');
    assert.match(transitioning.veilText,/不是目标版本/, 'the plate marks the shown graph as not the target');
    assert.match(transitioning.veilText,/仅作过渡/,'the plate marks the retained tree as transitional');
    assert.equal(transitioning.noteRole,'status','the axis note is the reader-facing live region, not the heading summary');
    assert.match(transitioning.noteText,/正在核验 v1/,'the axis note names the version being verified');
    assert.match(transitioning.noteText,/画布暂留/,'the axis note says a tree is retained on the canvas');
    assert.match(transitioning.noteText,/v2/,'the axis note names the retained tree by its own version');
    assert.match(transitioning.noteText,/不是目标版本/,'the axis note says the retained tree is not the target');
    assert.match(transitioning.noteText,/操作已停用/,'the axis note says the canvas controls are stopped for the read');
    assert.equal(transitioning.veilVisible,true,'the plate is not hidden while the read is in flight');
    // Release first, then await completion: awaiting before release would deadlock.
    await page.evaluate('window.__releaseTravel()');
    await waitScrub(1);
    // The released v1 read is the finally chosen version; it now shows the v1 tree
    // (the v2-only branch card must be gone).
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.version'),'1','the released v1 read is the version the canvas shows');
    assert.equal(await page.evaluate(`Boolean(document.querySelector(${q(nodeSelector('verify:historical-branch'))}))`),false,'v1 does not include the v2-only branch');
    // Returning to Now must show the current tree and never be replaced by a late
    // historical response; release any still-held read after the click.
    await page.click('#graph-time-now');
    await page.evaluate('window.__releaseTravel?window.__releaseTravel():undefined');
    await page.waitFor('document.querySelector("#graph-time").dataset.mode==="current"&&document.querySelector("#graph-time").dataset.status!=="loading"');
    await settle();
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.mode'),'current');
    assert.equal(await page.evaluate('document.querySelectorAll(".graph-node").length'),6);
    await page.evaluate('window.fetch=window.__travelFetch');
  });
  await check('deleted advertised snapshot blanks the tree rather than substituting another version',async()=>{
    // Only a FAILED verification blanks the canvas. During a normal read the
    // previous verified graph is retained dim+inert (covered above); here the
    // backup is missing, so the read fails and the tree is correctly emptied —
    // never substituted with another version.
    const name=(await readdir(directory)).find((name)=>name.startsWith('project-state.json.bak.3.'));
    const removedBytes=await readFile(join(directory,name));
    await rename(join(directory,name),join(directory,name+'.failed'));
    try {
      await page.evaluate('window.__snapshotGets=[]');
      await goVersion(2);
      assert.equal(await page.evaluate('document.querySelectorAll(".graph-node:not(.graph-node-exit)").length'),0,'verification failure blanks the canvas (only failure, never a normal read)');
      assert.match(await page.evaluate('document.querySelector("#graph-time-note").textContent'),/缺失或无法核验/);
      await page.evaluate('window.dispatchEvent(new Event("focus"))');await page.waitFor('document.querySelector("#graph-time-note").textContent.includes("不在可核验列表")');
      assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.mode'),'history');
      assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.version'),'3');
      assert.match(await page.evaluate('document.querySelector("#graph-time-note").textContent'),/不在可核验列表/);
      // A deleted advertised backup is a real version gap: the overview must flag it
      // and must not draw a line across the missing version (the path breaks there).
      await nativeClick('#timeline-progress-tab');
      assert.equal(await page.evaluate('document.querySelector("#timeline-overview").textContent.includes("前有缺口")'),true,'the deleted-backup version is shown as a gap');
      assert.equal(await page.evaluate('document.querySelectorAll("#timeline-overview tbody tr").length'),EXPECTED_TRUSTED_SAMPLES-1);
      // Each series path has at least two subpaths (an M after the first), which is
      // how the chart breaks the line at the gap instead of bridging it.
      assert.equal(await page.evaluate('document.querySelectorAll("#timeline-overview svg path[stroke-dasharray]").length'),3);
      // The chart breaks the trend line at the gap: each series path becomes two
      // subpaths (two M commands) instead of one connected line across the gap.
      assert.equal(await page.evaluate(`[...document.querySelectorAll("#timeline-overview svg path[stroke-dasharray]")].map((p)=>(p.getAttribute("d").match(/M/g)||[]).length).every((n)=>n>=2)`),true,'the trend line breaks at the gap instead of connecting across it');
      await nativeClick('#timeline-events-tab');
      await page.evaluate('document.querySelector("#product-timeline").open=false');
      await page.click('#graph-time-now');
      assert.equal(await page.evaluate('document.querySelectorAll(".graph-node").length'),6);
    } finally {
      await rename(join(directory,name+'.failed'),join(directory,name));
      // The restore must be exact: the file comes back with the bytes it had, so the
      // baseline byte check below proves the simulation touched nothing.
      assert.equal(Buffer.compare(await readFile(join(directory,name)),removedBytes),0,'the deleted backup was restored byte-identically');
    }
  });
  await assertFilesUnchanged(baselineFiles,'after a deleted-backup inspection');
  await check('current refresh stays isolated from the selected history and returns to the new current tree without losing its editor',async()=>{
    await page.click(`#intent-list [data-action="defer"][data-claim-id=${q(preparedClaim)}]`);
    await page.type('#review-panel-body textarea','Draft during current refresh');
    await page.evaluate('window.__travelEditor=document.querySelector("#review-panel-body textarea")');
    const before=await page.evaluate(graphApi+'.getViewState()');
    // The page re-opens on Now where `#graph-time-next` is disabled; select the v2
    // tree (index 1) directly so the check starts from a real historical version.
    await goVersion(1);
    await waitScrub(2);
    await page.evaluate(`window.__travelFetch=window.fetch;window.fetch=async(...args)=>{const response=await window.__travelFetch(...args);if(String(args[0])!=='/api/state')return response;const body=await response.json();body.state.stateVersion=10;body.currentStateVersion=10;body.currentDigest=body.fileDigest='sha256:'+'e'.repeat(64);body.state.nodes[1].label='刷新后的当前任务（合成响应）';const current=body.timelineHistory.samples.find(s=>s.source==='current');current.stateVersion=10;current.digest=body.fileDigest;return new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json'}})}`);
    await page.evaluate('window.dispatchEvent(new Event("focus"))');await page.waitFor('document.querySelector("#review-version").textContent==="10"&&document.querySelector("#graph-time").dataset.status!=="loading"');
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.mode'),'history','a new current does not silently return the canvas to now');
    // The selected v2 tree is still on screen and still the one this version names;
    // the axis may only follow the new current once the reader chooses Now.
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.version'),'2','a new current does not replace the selected historical tree');
    assert.match(await page.evaluate('document.querySelector("#graph-world").textContent'),/仅存在于 v2/);
    await page.click('#graph-time-now');
    await page.waitFor('document.querySelector("#graph-time").dataset.mode==="current"&&document.querySelector("#graph-time").dataset.status!=="loading"');
    await page.waitFor('document.querySelector("#graph-world").textContent.includes("刷新后的当前任务")');
    assert.match(await page.evaluate('document.querySelector("#graph-world").textContent'),/刷新后的当前任务/,'returning Now shows the newest current tree');
    // Now that the canvas is back on the new current, the axis says so (mode/version
    // are only checked when the canvas is not a historical read).
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.mode'),'current');
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.version'),'10');
    // Geometry/selection survive the round trip; the snapshot identity legitimately
    // follows the new current (v10), so compare the view WITHOUT the snapshot key
    // and check the snapshot identity separately against the new current.
    const after=await page.evaluate(graphApi+'.getViewState()');
    const stripSnapshot=(view)=>{const {snapshot,...rest}=view;return rest;};
    assert.deepEqual(stripSnapshot(after),stripSnapshot(before),'returning Now keeps the same view geometry and selection');
    assert.equal(after.snapshot.current,true,'the canvas is back on the current tree');
    assert.match(after.snapshot.label,/v10/,'the snapshot identity follows the new current version');
    assert.equal(await page.evaluate('document.querySelector("#review-panel-body textarea")===window.__travelEditor'),true);
    assert.equal(await page.evaluate('window.__travelEditor.value'),'Draft during current refresh');
    await page.evaluate('window.fetch=window.__travelFetch');
  });
  await check('snapshot session refusal preserves the current draft and keeps writes stopped after returning now',async()=>{
    await page.click(`#intent-list [data-action="defer"][data-claim-id=${q(preparedClaim)}]`);
    await page.type('#review-panel-body textarea','Draft on historical session refusal');
    await page.evaluate(`window.__travelEditor=document.querySelector('#review-panel-body textarea');window.__travelFetch=window.fetch;window.fetch=async(...args)=>String(args[0]).startsWith('/api/snapshot?')?new Response(JSON.stringify({ok:false,error:{code:'no_session',message:'Synthetic session refusal'}}),{status:403,headers:{'Content-Type':'application/json'}}):window.__travelFetch(...args)`);
    await goVersion(1);
    await waitScrub(2);
    await page.click('#graph-time-now');
    assert.equal(await page.evaluate('document.querySelector("#review-panel-body textarea")===window.__travelEditor'),true);
    assert.equal(await page.evaluate('document.querySelector("[data-submit]").disabled'),true);
    assert.match(await page.evaluate('document.querySelector("#review-alert").textContent'),/已停写/);
    await page.evaluate('window.fetch=window.__travelFetch');
  });
  for (const fallback of [false,true]) await check((fallback?'window-fill':'native fullscreen')+' supports historical tree inspection, pan, zoom, folding and keyboard return',async()=>{
    await page.resize(1280,720);
    await page.evaluate('document.querySelector("#product-timeline").open=false');
    if (fallback) await page.evaluate('document.querySelector("#review-workspace").requestFullscreen=undefined');
    const before=await page.evaluate(graphApi+'.getViewState()');
    await nativeClick('#graph-fullscreen');
    await page.waitFor('document.querySelector("#graph-fullscreen").getAttribute("aria-pressed")==="true"&&!document.querySelector("#graph-fullscreen").disabled');
    await goVersion(1);
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.version'),'2');
    await page.waitFor('document.querySelector("#version-diff-bar").dataset.status==="ready"');
    await page.click('#version-diff-enabled');
    const bounds=await page.evaluate('(()=>{const c=document.querySelector("#graph-viewport").getBoundingClientRect();const t=document.querySelector("#graph-time").getBoundingClientRect();return {canvas:c.height,axis:t.bottom<=innerHeight,noOverlap:c.bottom<=t.top+.5}})()');
    assert.ok(bounds.canvas>=300);assert.equal(bounds.axis,true);assert.equal(bounds.noOverlap,true);
    const view=await page.evaluate(graphApi+'.getViewState()');
    await nativeClick('#graph-zoom-in');await nativeClick('[data-pan="left"]');
    const panned=await page.evaluate(graphApi+'.getViewState()');assert.ok(panned.scale>view.scale);assert.notEqual(panned.tx,view.tx);
    await page.click('.graph-node[data-node-id="task:acceptance"] .graph-branch-toggle');
    assert.ok((await page.evaluate(graphApi+'.getViewState()')).collapsed.includes('task:acceptance'));
    await page.click('#graph-expand');
    await page.click('.graph-node[data-node-id="verify:historical-branch"] .graph-node-select');
    assert.match(await page.evaluate('document.querySelector("#history-panel").textContent'),/仅存在于 v2/);
    await page.screenshot(join(directory,fallback?'historical-tree-window.png':'historical-tree-fullscreen.png'));
    await page.key('Escape');await page.waitFor('!document.querySelector(".continuity-fullscreen-host")');
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.mode'),'history');
    await page.evaluate('document.querySelector("#graph-time-range").focus()');await page.key('End');await settle();
    assert.deepEqual(await page.evaluate(graphApi+'.getViewState()'),before);
    await page.resize(1440,1000);
  });
  await check('summary and history keep active denominators and non-review gaps honest',async()=>{
    await nativeClick('#timeline-progress-tab');
    assert.match(await page.evaluate('document.querySelector("#timeline-summary").textContent'),/意图 1\/1/);
    // The current sample's own basis is what the table names; no row may present a
    // read as a saved review time. The fixture's current version is a maintenance
    // record, so its row is labelled as such.
    assert.match(await page.evaluate('document.querySelector("#timeline-overview").textContent'),/维护记录，非评审/);
    assert.match(await page.evaluate('document.querySelector("#timeline-overview").textContent'),/整体进度/);
    // Contiguous saved history: no gap row, one row per saved sample (7 backups + current).
    assert.equal(await page.evaluate('document.querySelector("#timeline-overview").textContent.includes("前有缺口")'),false,'a gap-free history shows no gap marker');
    assert.equal(await page.evaluate('document.querySelectorAll("#timeline-overview tbody tr").length'),EXPECTED_TRUSTED_SAMPLES);
    assert.equal(await page.evaluate('document.querySelectorAll("#timeline-overview svg").length'),1,'Seven historical review/maintenance times qualify; the trend is drawn.');
    assert.equal(await page.evaluate('document.querySelectorAll("#timeline-overview svg circle").length'),EXPECTED_CIRCLE_SAMPLES*3);
    assert.equal(await page.evaluate('document.querySelector("#timeline-overview svg").getAttribute("role")'),'img');
    assert.equal(await page.evaluate('document.querySelectorAll("#timeline-overview svg path[stroke-dasharray]").length'),3);
    // Every timed sample is a circle in each series (7 per series), so the count is
    // a real per-sample draw, not a hard-coded decoration.
    assert.equal(await page.evaluate('document.querySelectorAll("#timeline-overview svg circle").length'),EXPECTED_TIMED_SAMPLES*3);
    await page.screenshot(join(directory,'timeline-desktop.png'));
  });
  await check('graph-header entry is visible, focuses the timeline and reflects disclosure changes',async()=>{
    assert.equal(await page.evaluate('document.querySelector("#graph-timeline").hidden'),false);
    assert.equal(await page.evaluate('document.querySelector("#graph-timeline").getAttribute("aria-expanded")'),'true');
    assert.equal(await page.evaluate('document.activeElement.id'),'timeline-toggle');
    assert.equal(await page.evaluate('(()=>{const r=document.querySelector("#timeline-toggle").getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight})()'),true);
    await nativeClick('#timeline-toggle'); await settle();
    assert.equal(await page.evaluate('document.querySelector("#graph-timeline").getAttribute("aria-expanded")'),'false');
    await nativeClick('#graph-timeline');
    assert.equal(await page.evaluate('document.querySelector("#graph-timeline").getAttribute("aria-expanded")'),'true');
    await nativeClick('#graph-timeline');
    assert.equal(await page.evaluate('document.querySelector("#product-timeline").open'),false);
  });
  await check('timeline stays within the bounded graph stage without page jump or view reset',async()=>{
    await page.navigate(service.url);
    await page.waitFor(graphApi+' && !document.querySelector("#graph-timeline").hidden');
    const before=await page.evaluate(`(()=>{const r=document.querySelector('.graph-stage').getBoundingClientRect();return {top:r.top,height:r.height,scrollY,view:${graphApi}.getViewState()}})()`);
    await nativeClick('#graph-timeline');
    const after=await page.evaluate(`(()=>{const stage=document.querySelector('.graph-stage').getBoundingClientRect();const canvas=document.querySelector('#graph-viewport').getBoundingClientRect();const dock=document.querySelector('#product-timeline').getBoundingClientRect();return {top:stage.top,height:stage.height,scrollY,view:${graphApi}.getViewState(),inside:document.querySelector('.graph-stage').contains(document.querySelector('#product-timeline')),noOverlap:canvas.bottom<=dock.top+.5,bounded:dock.bottom<=stage.bottom+.5,canvasHeight:canvas.height,internalScroll:getComputedStyle(document.querySelector('#product-timeline')).overflowY}})()`);
    assert.equal(after.inside,true);assert.equal(after.noOverlap,true);assert.equal(after.bounded,true);
    assert.equal(after.height,before.height);assert.equal(after.top,before.top);assert.equal(after.scrollY,before.scrollY);
    assert.deepEqual(after.view,before.view);assert.ok(after.canvasHeight>=160);assert.equal(after.internalScroll,'auto');
    await nativeClick('#graph-timeline');
    assert.deepEqual(await page.evaluate(graphApi+'.getViewState()'),before.view);
    await nativeClick('#graph-timeline');
    await page.screenshot(join(directory,'timeline-in-graph.png'));
  });
  await check('tabs preserve filters, selection, exact editor and canvas view with keyboard navigation',async()=>{
    await selectEvent('intentClaims',ACCEPTANCE_TARGET);
    const before=await page.evaluate(graphApi+'.getViewState()');
    await page.evaluate('window.__dockEditor=document.querySelector("#review-panel-body");document.querySelector("#timeline-events-tab").focus()');
    await page.key('ArrowRight');
    assert.equal(await page.evaluate('document.activeElement.id'),'timeline-progress-tab');
    assert.equal(await page.evaluate('document.querySelector("#timeline-progress").hidden'),false);
    assert.equal(await page.evaluate('document.querySelector("#timeline-events").hidden'),true);
    await page.key('Home');
    assert.equal(await page.evaluate('document.activeElement.id'),'timeline-events-tab');
    assert.equal(await page.evaluate('document.querySelector("#timeline-search").value'),ACCEPTANCE_TARGET);
    assert.equal(await page.evaluate('document.querySelectorAll("#timeline-event-list button[aria-pressed=true]").length'),1);
    assert.equal(await page.evaluate('window.__dockEditor===document.querySelector("#review-panel-body")'),true);
    assert.deepEqual(await page.evaluate(graphApi+'.getViewState()'),before);
    await page.key('End');await page.key('ArrowLeft');
    assert.equal(await page.evaluate('document.activeElement.id'),'timeline-events-tab');
    assert.equal(await page.evaluate(`document.querySelectorAll('.timeline-tabs [tabindex="0"]').length`),1);
  });
  await check('native dock scrolling, text selection and filters never become canvas gestures',async()=>{
    const before=await page.evaluate(graphApi+'.getViewState()');
    await nativeClick('#timeline-search');
    await page.send('Input.insertText',{text:'review:timeline'});await settle();
    assert.equal(await page.evaluate('document.querySelector("#timeline-search").value'),'review:timeline');
    await nativeClick('#timeline-filter-toggle');
    assert.equal(await page.evaluate('document.querySelector("#timeline-filters").hidden'),false);
    assert.equal(await page.evaluate('document.querySelector("#timeline-filter-toggle").getAttribute("aria-expanded")'),'true');
    await page.click('#timeline-reset');await nativeClick('#timeline-filter-toggle');
    await nativeClick('#timeline-event-list button');
    assert.equal(await page.evaluate('document.querySelectorAll("#timeline-event-list button[aria-pressed=true]").length'),1);
    const point=await page.evaluate('(()=>{const r=document.querySelector("#product-timeline").getBoundingClientRect();return {x:r.right-40,y:r.bottom-35}})()');
    await page.send('Input.dispatchMouseEvent',{type:'mouseWheel',...point,deltaX:0,deltaY:300});
    await page.waitFor('document.querySelector("#product-timeline").scrollTop>0');
    assert.equal(await page.evaluate('document.querySelector(".graph-stage").contains(document.querySelector("#timeline-detail"))'),true);
    assert.deepEqual(await page.evaluate(graphApi+'.getViewState()'),before);
    await page.evaluate('(()=>{const range=document.createRange();range.selectNodeContents(document.querySelector("#timeline-detail"));const selection=getSelection();selection.removeAllRanges();selection.addRange(range)})()');
    assert.ok(await page.evaluate('getSelection().toString().length')>0);
    assert.equal(await page.evaluate('document.documentElement.classList.contains("continuity-graph-gesture")'),false);
    await page.evaluate('getSelection().removeAllRanges()');
  });
  await check('UTC date and category filters exclude undated evidence and validate reversed range',async()=>{
    await nativeClick('#timeline-filter-toggle');
    await page.type('#timeline-category','validation');
    assert.match(await page.evaluate('document.querySelector("#timeline-event-list").textContent'),/测试定义/);
    await page.type('#timeline-start','2026-11-11');
    assert.match(await page.evaluate('document.querySelector("#timeline-event-list").textContent'),/没有符合条件/);
    await page.type('#timeline-end','2026-11-10');
    assert.match(await page.evaluate('document.querySelector("#timeline-filter-status").textContent'),/开始日期不能晚于/);
    await page.click('#timeline-reset');
    assert.equal(await page.evaluate('document.querySelector("#timeline-category").value'),'');
  });
  await check('search, node scope, chronological ordering and pagination stay independent of progress',async()=>{
    await nativeClick('#timeline-filter-toggle');
    const overview=await page.evaluate('document.querySelector("#timeline-summary").textContent');
    await page.type('#timeline-node',ACCEPTANCE_NODE);
    assert.ok(await page.evaluate('document.querySelectorAll("#timeline-event-list button").length')>0);
    await page.type('#timeline-search','not-a-record');
    assert.match(await page.evaluate('document.querySelector("#timeline-event-list").textContent'),/没有符合条件/);
    await page.click('#timeline-reset');
    // The overview has more than one page of events but the exact count depends on
    // the fixture; read the denominator and walk to the last page instead of
    // hard-coding a page count that a fixture change would silently break.
    const pageText=await page.evaluate('document.querySelector("#timeline-page").textContent');
    const pages=Number(pageText.split('/')[1].trim());
    assert.ok(pages>=2,`the fixture must have at least two pages of events (page=${pageText})`);
    assert.equal(pageText,`1 / ${pages}`);
    for (let step=1;step<pages;step++) await page.click('#timeline-next');
    assert.equal(await page.evaluate('document.querySelector("#timeline-page").textContent'),`${pages} / ${pages}`);
    assert.match(await page.evaluate('document.querySelector("#timeline-event-list").textContent'),/时间未知/);
    await page.click('#timeline-previous'); await page.click('#timeline-order');
    assert.equal(await page.evaluate('document.querySelector("#timeline-order").getAttribute("aria-pressed")'),'true');
    assert.equal(await page.evaluate('document.querySelector("#timeline-summary").textContent'),overview);
  });
  await check('event detail is read-only and raw untrusted evidence is never inserted as markup',async()=>{
    await selectEvent('evidence','evidence:unsafe-label');
    await page.click('#timeline-detail summary');
    assert.equal(await page.evaluate('Boolean(document.querySelector("#product-timeline img"))'),false);
    assert.equal(await page.evaluate('Boolean(window.__timelineUnsafe)'),false);
    assert.match(await page.evaluate('document.querySelector("#timeline-detail pre").textContent'),/<img/);
    assert.match(await page.evaluate('document.querySelector("#timeline-detail").textContent'),/时间未记录/);
  });
  await check('selecting and refreshing timeline keeps exact editor DOM, draft, view and filters',async()=>{
    // A defer note is editable even when a proposal is already open. No submit.
    await page.click(`#intent-list [data-action="defer"][data-claim-id=${q(preparedClaim)}]`);
    await page.waitFor('document.querySelector("#review-panel-body textarea")');
    await page.type('#review-panel-body textarea','Synthetic unsaved timeline draft');
    await page.evaluate('window.__timelineEditor=document.querySelector("#review-panel-body textarea")');
    const before=await page.evaluate(graphApi+'.getViewState()');
    await selectEvent('intentClaims',ACCEPTANCE_TARGET);
    await page.click('#timeline-refresh');
    await page.waitFor('!document.querySelector("#timeline-refresh").disabled');
    assert.equal(await page.evaluate('document.querySelector("#review-panel-body textarea")===window.__timelineEditor'),true);
    assert.equal(await page.evaluate('window.__timelineEditor.value'),'Synthetic unsaved timeline draft');
    assert.equal(await page.evaluate('document.querySelector("#timeline-search").value'),ACCEPTANCE_TARGET);
    assert.deepEqual(await page.evaluate(graphApi+'.getViewState()'),before);
  });
  // The current-work form is the second editor beside the review form. Opening a
  // historical tree (and returning) must keep its exact DOM, typed input and
  // focus, and the If-Match basis (expected version + digest) is always sent on
  // the write's own device checks. No real write or confirmation is performed:
  // preview/save are answered by a synthetic mock in the page.
  await check('the current-work form keeps its draft across history and a new current, sends the If-Match basis and never writes from history',async()=>{
    await page.evaluate('document.querySelector("#product-timeline").open=false');
    // The current version is v8; the work capability exists only there, so re-read
    // the current tree first (the axis must be on Now/current, not on a history).
    if ((await page.evaluate('document.querySelector("#graph-time").dataset.mode'))!=='current') {
      await page.click('#graph-time-now');
      await page.waitFor('document.querySelector("#graph-time").dataset.mode==="current"&&document.querySelector("#graph-time").dataset.status!=="loading"');
      await settle();
    }
    // Selecting a node opens its detail panel only when the version comparison is
    // off: while comparison is on, a node select is consumed by the diff surface
    // and never opens the node detail (that is the "work form beside the review
    // form" this check is about). Turn comparison off so the node detail shows the
    // work section with its "new work record" control.
    await page.evaluate('(()=>{const d=document.querySelector("#version-diff-enabled");if(d&&d.checked){d.checked=false;d.dispatchEvent(new Event("change",{bubbles:true}))}})()');
    await settle();
    await page.click(`#intent-list [data-open-node=${q('capability:timeline-work')}]`);
    await page.waitFor("document.querySelector('[data-testid=\"node-panel\"] [data-work-action=\"new\"]')");
    await page.click('[data-testid="node-panel"] [data-work-action="new"]');
    await page.waitFor("document.querySelector('#current-work-panel-body form[data-form=\"current-work\"]')");
    // Type only (no preview yet): typing refreshes the in-memory draft without a
    // re-render, so the form element and inputs are still the same objects here.
    await page.evaluate(`(()=>{window.__workForm=document.querySelector('#current-work-panel-body form[data-form="current-work"]');
      window.__workTitle=document.querySelector('#current-work-panel-body [data-field="workTitle"]');
      window.__workTitle.value='合成工作草稿标题';window.__workTitle.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await page.type('#work-objective-input','跨历史保留的工作目标（合成）');
    // The product requires a stop point before a preview may be generated (title,
    // stop point, and a chosen authorization are mandatory). Authorization defaults
    // to "无需额外授权"; fill the remaining required field so the later preview is a
    // real, product-validated request instead of a client-side rejection.
    await page.type('#work-stop-point-input','跨历史保留的工作停点（合成）');
    // Resolve the review panel's opening editor for the deferred claim first, so the
    // history steps below go through a clean panel; it is re-read afterwards.
    await page.click(`#intent-list [data-action="defer"][data-claim-id=${q(preparedClaim)}]`);
    await settle();
    await page.click(`#intent-list [data-open-node=${q('capability:timeline-work')}]`);
    await page.waitFor("document.querySelector('#current-work-panel-body form[data-form=\"current-work\"]')");
    // Capture the URL only AFTER the panel-opening steps above (they legitimately
    // change the route); the guarantee under test is that the HISTORY switch does
    // not rewrite the URL while the work draft is open.
    const route=await page.evaluate('location.href');
    // Mock the work endpoints so any accidental preview/save is captured, never
    // reaching the network or writing state.
    await page.evaluate(`window.__workFetch=window.fetch;window.__workPosts=[];window.fetch=async(...args)=>{const url=String(args[0]);const init=args[1]||{};if(url.startsWith('/api/current-work/')){window.__workPosts.push({path:url.replace('/api/current-work/',''),headers:{...(init.headers||{})},body:init.body?JSON.parse(init.body):null});return new Response(JSON.stringify({ok:true,preview:{operation:'open',workId:'work:timeline-synthetic',previewId:'preview:00000000-0000-4000-8000-000000000001',previewContentDigest:'sha256:'+'a'.repeat(64),diff:[],sidecarPlan:[],notes:[]}}),{headers:{'Content-Type':'application/json'}});}return window.__workFetch(...args);}`);
    // (A) Pure history switch: the timeline choose path never re-renders the work
    // panel, so the SAME form/input objects survive — this is the history-switch
    // DOM guarantee, distinct from the self-rerender below.
    await goVersion(0);
    await waitScrub(1);
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.mode'),'history','the graph is showing a historical tree');
    assert.equal(await page.evaluate("document.querySelector('#current-work-panel-body form[data-form=\"current-work\"]')===window.__workForm"),true,'a pure history switch keeps the same work form element');
    assert.equal(await page.evaluate("window.__workTitle===document.querySelector('#current-work-panel-body [data-field=\"workTitle\"]')"),true,'a pure history switch keeps the same title input');
    assert.equal(await page.evaluate('document.querySelector("#work-objective-input").value'),'跨历史保留的工作目标（合成）');
    assert.equal(await page.evaluate('location.href'),route,'the URL never changes while inspecting history');
    // (B) While history is on screen, a /api/state re-read lands a NEW current
    // version. The canvas keeps the selected v1 (setCurrentSnapshot only refreshes
    // the Now kept underneath); the work panel keeps the SAME DOM object (a
    // historical read only repaints non-editor hosts in place).
    await page.evaluate(`window.__stateFetch=window.fetch;window.fetch=async(...args)=>{const response=await window.__stateFetch(...args);if(String(args[0])!=='/api/state')return response;const body=await response.json();body.state.stateVersion=10;body.currentStateVersion=10;body.currentDigest=body.fileDigest='sha256:'+'e'.repeat(64);body.state.nodes.find(n=>n.id==='task:acceptance').label='刷新后的当前任务（合成响应）';const current=body.timelineHistory.samples.find(s=>s.source==='current');current.stateVersion=10;current.digest=body.fileDigest;return new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json'}})}`);
    await page.evaluate('window.dispatchEvent(new Event("focus"))');await page.waitFor('document.querySelector("#review-version").textContent==="10"&&document.querySelector("#graph-time").dataset.status!=="loading"');
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.version'),'1','a new current does not replace the selected historical tree');
    // A historical state read must NOT rebuild the work editor: the same form and
    // input objects survive, and the typed draft is intact.
    assert.equal(await page.evaluate("document.querySelector('#current-work-panel-body form[data-form=\"current-work\"]')===window.__workForm"),true,'a state re-read during history keeps the same work form element');
    assert.equal(await page.evaluate('document.querySelector("#work-objective-input").value'),'跨历史保留的工作目标（合成）','the work draft survives a state re-read during history');
    assert.equal(await page.evaluate("document.querySelector('#current-work-panel-body [data-field=\"workTitle\"]').value"),'合成工作草稿标题','the typed title survives');
    assert.equal(await page.evaluate('location.href'),route,'the URL still does not change');
    // (C) Generating a preview is impossible while history is selected: the button
    // must not POST, so no write can originate from a historical view.
    const postsBefore=await page.evaluate('window.__workPosts.length');
    await page.click('#current-work-panel-body [data-work-action="preview"]').catch(()=>{});
    await settle();
    assert.equal(await page.evaluate('window.__workPosts.length'),postsBefore,'no work preview/save request may be made while a historical tree is shown');
    // (D) Return Now: the latest current graph appears and the work draft persists.
    await page.click('#graph-time-now');await settle();
    assert.match(await page.evaluate('document.querySelector("#graph-world").textContent'),/刷新后的当前任务/,'returning Now shows the newest current tree');
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.mode'),'current');
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.version'),'10');
    assert.equal(await page.evaluate('document.querySelector("#work-objective-input").value'),'跨历史保留的工作目标（合成）','the work draft survives returning Now');
    assert.equal(await page.evaluate('location.href'),route);
    await page.evaluate('window.fetch=window.__stateFetch');
    // The work form requires at least one authorization suggestion; the product
    // does not pre-check any (a fresh draft carries an empty list). Select "无需额外
    // 授权" so the preview is a genuine, product-validated request rather than a
    // client-side "请至少选择一项" rejection. This is recorded advice, not an action.
    await page.evaluate('(()=>{const c=document.querySelector(\'#current-work-panel-body [data-field="authorizationRequired"][value="none"]\');if(c&&!c.checked){c.checked=true;c.dispatchEvent(new Event("input",{bubbles:true}));}})()');
    // (E) In current mode a preview carries the If-Match basis, and editing after
    // a preview invalidates it in place (the form element is re-rendered here, so
    // only values/phase are asserted — this is normal self-rerender, not a bug).
    await page.click('#current-work-panel-body [data-work-action="preview"]');
    await page.waitFor('window.__workPosts.length>0');
    const post=await page.evaluate('window.__workPosts[0]');
    assert.equal(post.path,'preview');
    assert.equal(typeof post.body.expectedStateVersion,'number','the If-Match basis carries the expected state version');
    assert.match(post.body.expectedDigest,/^sha256:[0-9a-f]{64}$/,'the If-Match basis carries the expected file digest');
    await page.waitFor("document.querySelector('#current-work-panel-body [data-testid=\"current-work-diff\"]')");
    await page.type('#work-objective-input','跨历史保留的工作目标（合成，已修改）');
    assert.equal(await page.evaluate("Boolean(document.querySelector('#current-work-panel-body [data-testid=\"current-work-diff\"]'))"),false,'editing after a preview removes the stale diff in place');
    assert.notEqual(await page.evaluate("document.querySelector('#current-work-panel-body [data-testid=\"current-work-phase\"]').dataset.phase"),'previewReady','editing leaves the previewReady phase');
    await page.evaluate('window.fetch=window.__workFetch');
    await page.click('#current-work-panel-body [data-testid="current-work-back"]');await settle();
  });
  await check('a refused timeline refresh stops writes and preserves the exact editor draft',async()=>{
    await page.click(`#intent-list [data-action="defer"][data-claim-id=${q(preparedClaim)}]`);
    await page.type('#review-panel-body textarea','Synthetic draft before session refusal');
    await page.evaluate(`window.__timelineEditor=document.querySelector('#review-panel-body textarea');window.__timelineFetch=window.fetch;window.fetch=async(...args)=>String(args[0])==='/api/state'?new Response(JSON.stringify({ok:false,error:{code:'no_session',message:'Synthetic session refusal'}}),{status:403,headers:{'Content-Type':'application/json'}}):window.__timelineFetch(...args)`);
    await page.click('#timeline-refresh');
    await page.waitFor('!document.querySelector("#timeline-refresh").disabled');
    assert.equal(await page.evaluate('document.querySelector("#review-panel-body textarea")===window.__timelineEditor'),true);
    assert.equal(await page.evaluate('window.__timelineEditor.value'),'Synthetic draft before session refusal');
    assert.equal(await page.evaluate('document.querySelector("[data-submit]").disabled'),true);
    assert.match(await page.evaluate('document.querySelector("#timeline-filter-status").textContent'),/读取失败/);
    assert.match(await page.evaluate('document.querySelector("#review-alert").textContent'),/已停写/);
    await page.evaluate('window.fetch=window.__timelineFetch');
  });
  await check('record links center the graph and navigate existing history without writes',async()=>{
    await selectEvent('intentClaims',ACCEPTANCE_TARGET);
    await page.click('#timeline-detail [data-timeline-node-link]');
    await settle();
    assert.equal((await page.evaluate(graphApi+'.getViewState()')).selectedId,ACCEPTANCE_NODE);
    await page.click('#timeline-detail .action-row button');
    assert.match(await page.evaluate('document.querySelector("#review-panel-title").textContent'),/已被替代/);
    assert.equal(await page.evaluate('new URLSearchParams(location.search).get("claim")'),ACCEPTANCE_TARGET);
    assert.equal(await page.evaluate('document.activeElement.id'),'review-panel-title');
  });
  for (const fallback of [false,true]) await check((fallback?'window-fill':'native fullscreen')+' keeps timeline, graph and non-modal panel usable',async()=>{
    await page.evaluate('document.querySelector("#product-timeline").open=false');
    if(fallback) await page.evaluate('document.querySelector("#review-workspace").requestFullscreen=undefined');
    const before=await page.evaluate(graphApi+'.getViewState()');
    await nativeClick('#graph-fullscreen');
    await page.waitFor('document.querySelector("#graph-fullscreen").getAttribute("aria-pressed")==="true"&&!document.querySelector("#graph-fullscreen").disabled');
    assert.equal(await page.evaluate('Boolean(document.fullscreenElement)'),!fallback);
    await nativeClick('#graph-timeline'); await settle();
    assert.equal(await page.evaluate('document.querySelector("#graph-timeline").getAttribute("aria-expanded")'),'true');
    assert.equal(await page.evaluate('document.activeElement.id'),'timeline-toggle');
    assert.equal(await page.evaluate('document.querySelector("#review-workspace").contains(document.querySelector("#product-timeline"))'),true);
    assert.equal(await page.evaluate('document.querySelector(".graph-stage").contains(document.querySelector("#product-timeline"))'),true);
    assert.equal(await page.evaluate('document.querySelector("#review-panel").getAttribute("role")'),'region');
    assert.equal(await page.evaluate('(()=>{const r=document.querySelector("#timeline-toggle").getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight})()'),true);
    assert.ok(await page.evaluate('document.querySelector("#graph-viewport").getBoundingClientRect().height')>=160);
    assert.equal(await page.evaluate('(()=>{const r=document.querySelector("#product-timeline").getBoundingClientRect();const v=document.querySelector("#graph-viewport").getBoundingClientRect();return r.bottom<=innerHeight&&v.bottom<=r.top+.5})()'),true);
    await page.screenshot(join(directory,fallback?'timeline-docked-window.png':'timeline-docked-fullscreen.png'));
    await page.key('Escape');
    await page.waitFor('document.querySelector("#graph-fullscreen").getAttribute("aria-pressed")==="false"');
    assert.deepEqual(await page.evaluate(graphApi+'.getViewState()'),before);
    assert.equal(await page.evaluate('document.querySelector("#product-timeline").open'),true);
  });
  await check('keyboard disclosure, event selection and form controls remain keyboard-operable',async()=>{
    await page.evaluate('document.querySelector("#product-timeline").open=false;document.querySelector("#timeline-toggle").focus()');
    await page.key('Enter'); assert.equal(await page.evaluate('document.querySelector("#product-timeline").open'),true);
    await page.click('#timeline-filter-toggle');
    await page.evaluate('document.querySelector("#timeline-category").focus()');
    await page.key('v','KeyV');
    await page.type('#timeline-search','evidence:acceptance-definition');
    await page.evaluate('document.querySelector("#timeline-event-list button").focus()'); await page.key('Enter');
    assert.match(await page.evaluate('document.querySelector("#timeline-detail").textContent'),/observedAt/);
  });
  await check('compact desktop width keeps page width and wide tables scroll internally',async()=>{
    await page.resize(1100,850); await settle();
    assert.equal(await page.evaluate('document.documentElement.scrollWidth<=innerWidth'),true);
    assert.equal(await page.evaluate('getComputedStyle(document.querySelector(".timeline-table-wrap")).overflowX'),'auto');
    assert.equal(await page.evaluate('(()=>{const r=document.querySelector("#product-timeline").getBoundingClientRect();const stage=document.querySelector(".graph-stage").getBoundingClientRect();return r.bottom<=stage.bottom+.5&&r.left>=stage.left&&r.right<=stage.right})()'),true);
    await page.screenshot(join(directory,'timeline-compact-desktop.png'));
    await page.resize(1440,1000);
  });
  await check('720px-high desktop fullscreen retains visible canvas, dock and panel',async()=>{
    await page.resize(1280,720);await settle();
    await nativeClick('#graph-fullscreen');
    await page.waitFor('document.fullscreenElement?.id==="review-workspace"&&!document.querySelector("#graph-fullscreen").disabled');
    const bounds=await page.evaluate('(()=>{const stage=document.querySelector(".graph-stage").getBoundingClientRect();const dock=document.querySelector("#product-timeline").getBoundingClientRect();const canvas=document.querySelector("#graph-viewport").getBoundingClientRect();return {inside:dock.bottom<=stage.bottom+.5&&dock.bottom<=innerHeight,canvasHeight:canvas.height,noOverlap:canvas.bottom<=dock.top+.5,dockHeight:dock.height}})()');
    assert.equal(bounds.inside,true);assert.equal(bounds.noOverlap,true);assert.ok(bounds.canvasHeight>=160);assert.ok(bounds.dockHeight>=150);
    await nativeClick('#timeline-progress-tab');
    assert.equal(await page.evaluate('document.querySelector("#timeline-progress").hidden'),false);
    await page.screenshot(join(directory,'timeline-720-fullscreen.png'));
    await page.key('Escape');await page.waitFor('!document.querySelector(".continuity-fullscreen-host")');
    await page.resize(1440,1000);
  });
  // ---- Held first-history read vs a newer Now -------------------------
  // A reader enters the FIRST historical version and the delivery of its real
  // snapshot response is held; meanwhile a newer Now lands. Two landings are
  // covered: (1) the reader returns Now while the read is still in flight (the
  // read is cancelled), and (2) the held read FAILS verification (403) before the
  // reader returns. In both, the header/axis/canvas must be the NEW Now, the exact
  // camera/selection/fold/cross-links AND the editor DOM/draft/caret/URL set by
  // real gesture before entering history must survive, and an old snapshot
  // response must never overwrite the returned Now. These run against the main v8
  // fixture, before the suite swaps `service` to the empty/maintenance fixtures.
  const stripSnapshot=(view)=>{const {snapshot,...rest}=view;return rest;};
  // After returning Now, the exact pre-history reader state must be intact: the
  // gesture view (camera/fold/selection/cross-links) — compared without the
  // snapshot identity, which legitimately follows the new current — plus the same
  // editor DOM node, its draft text, the caret position and the unchanged URL.
  async function assertPreHistoryRestored({before,route,caretBefore,slot,draft}) {
    const after=await page.evaluate(graphApi+'.getViewState()');
    assert.deepEqual(stripSnapshot(after),stripSnapshot(before),'the pre-history gesture view (camera/selection/fold/cross-links) is restored exactly');
    assert.equal(after.snapshot.current,true,'the canvas is on the current tree');
    assert.match(after.snapshot.label,/v10/,'the snapshot identity follows the new current version');
    assert.equal(await page.evaluate(`document.querySelector("#review-panel-body textarea")===window.${slot}`),true,'the editor element is the same DOM node');
    assert.equal(await page.evaluate(`window.${slot}.value`),draft,'the draft text is unchanged');
    assert.deepEqual(await page.evaluate(`(()=>{const t=window.${slot};return {start:t.selectionStart,end:t.selectionEnd};})()`),caretBefore,'the caret is exactly where the reader left it');
    assert.equal(await page.evaluate('location.href'),route,'returning Now never rewrites the URL');
  }
  // Install ONE fetch gate over the page, capturing the BOUND original fetch so
  // there is no wrapper-recursion. Two endpoints are gated independently, and in
  // each case the real (synthetic-service) response is obtained FIRST and only its
  // DELIVERY is held — so aborting a pending read never fires an extra rejection on
  // an already-aborted request. `__stateGate` / `__snapshotGate` each hold a
  // queue of pending deliveries; `__releaseState(mode)` / `__releaseSnapshots(mode)`
  // resolve every pending delivery (`mode` `'ok'` passes the real response, `'403'`
  // substitutes a synthetic refusal). `version=1` snapshots are the held ones; any
  // history revalidate GET (a second snapshot read) is held too, so both landings
  // are explicit.
  function installGates() {
    return `(()=>{const real=window.fetch.bind(window);window.__stateGate=[];window.__snapshotGate=[];window.__stateSeen=0;window.__snapshotSeen=0;window.__snapshotSeq=0;window.__snapshotAborts=0;
      const higher=10,digest='sha256:'+'e'.repeat(64);
      const refusal=()=>new Response(JSON.stringify({ok:false,error:{code:'no_session',message:'Synthetic session refusal'}}),{status:403,headers:{'Content-Type':'application/json'}});
      // Release pending deliveries. mode 'ok' passes the real response and reaches
      // EVERY not-yet-delivered delivery (including one whose signal was aborted) so
      // a late real body can be exercised — the page's sequence guard must drop it.
      // Any other mode (e.g. '403') reaches only LIVE (non-aborted) deliveries: a
      // superseded read that was aborted can never land on the page, so substituting
      // a refusal for it would mistake a stale read for the live one.
      const release=(gate,mode)=>{gate.forEach(function(entry){if(entry.delivered)return;if(mode!=='ok'&&entry.aborted)return;entry.resolve(mode);});};
      window.__releaseState=(mode)=>{release(window.__stateGate,mode);};
      window.__releaseSnapshots=(mode)=>{release(window.__snapshotGate,mode);};
      // How many snapshot deliveries for a version are queued, live (not aborted) and
      // not yet delivered — lets the test wait for a real REVALIDATE response to
      // actually enqueue before releasing it, instead of releasing a stale aborted one.
      window.__snapshotPending=(version)=>{return window.__snapshotGate.filter(function(e){return !e.delivered&&!e.aborted&&(version==null||e.version===version);}).length;};
      window.fetch=async(...args)=>{const url=String(args[0]);
        if(url==='/api/state'){const realResponse=await real(...args);window.__stateSeen++;const entry={delivered:false,aborted:false,resolve:null};const deliver=await new Promise(function(resolve){entry.resolve=resolve;window.__stateGate.push(entry);}).then(function(m){entry.delivered=true;return m;});
          if(deliver==='403')return refusal();
          const body=await realResponse.json();body.state.stateVersion=higher;body.currentStateVersion=higher;body.currentDigest=body.fileDigest=digest;body.state.nodes[1].label='更高 Now 的任务（合成响应）';const current=body.timelineHistory.samples.find(function(s){return s.source==='current';});current.stateVersion=higher;current.digest=digest;return new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json'}});}
        if(url.startsWith('/api/snapshot?')){const signal=args[1]&&args[1].signal;const version=Number(new URL(url,location.href).searchParams.get('version'));const seq=++window.__snapshotSeq;
          const realResponse=await real(...args);window.__snapshotSeen++;
          const entry={version,seq,signal,delivered:false,aborted:false,resolve:null};
          if(signal){signal.addEventListener('abort',function(){entry.aborted=true;window.__snapshotAborts++;},{once:true});if(signal.aborted)entry.aborted=true;}
          const deliver=await new Promise(function(resolve){entry.resolve=resolve;window.__snapshotGate.push(entry);}).then(function(m){entry.delivered=true;return m;});
          if(deliver==='403')return refusal();return realResponse;}
        return real(...args);};
    })()`;
  }
  // A real gesture view (zoom, pan, a branch folded, a card selected, cross-links
  // off) plus a real editor draft with the caret parked mid-text. Returned so the
  // caller compares the exact pre-history state after returning Now. The editor is
  // opened LAST so no canvas gesture can steal its DOM, and the captured
  // `getViewState` is the final real pre-history view.
  async function capturePreHistoryState(draft, caretAt, editorSlot) {
    // Set the canvas view by real gesture FIRST (before opening the editor).
    await page.click('#graph-zoom-in');
    await page.click('[data-pan="left"]');
    await page.click('.graph-node[data-node-id="task:acceptance"] .graph-branch-toggle');
    await page.click('.graph-node[data-node-id="task:acceptance"] .graph-node-select');
    // Cross-links default to on; toggling off is a distinct reader choice a
    // restore cannot accidentally re-derive.
    await page.click('#graph-cross');
    // Open the editor and type a real draft with a parked caret LAST.
    const deferSelector=`#intent-list [data-action="defer"][data-claim-id=${q(preparedClaim)}]`;
    await page.waitFor(graphApi+' && document.querySelector('+q(deferSelector)+')');
    await page.click(deferSelector);
    await page.type('#review-panel-body textarea',draft);
    await page.evaluate(`(()=>{const t=document.querySelector('#review-panel-body textarea');t.focus();t.setSelectionRange(${caretAt},${caretAt});window.${editorSlot}=t;})()`);
    const before=await page.evaluate(graphApi+'.getViewState()');
    const route=await page.evaluate('location.href');
    const caret=await page.evaluate('(()=>{const t=document.querySelector("#review-panel-body textarea");return {start:t.selectionStart,end:t.selectionEnd};})()');
    return {before,route,caret};
  }
  await check('returning now cancels a held first-history read, shows the new Now and keeps the pre-history gesture view and editor exactly',async()=>{
    const {before,route,caret:caretBefore}=await capturePreHistoryState('Draft kept across a cancelled first history read',6,'__cancelEditor');
    assert.equal(before.crossLinks,false,'the reader turned cross-links off before entering history');
    assert.equal(before.collapsed.includes('task:acceptance'),true,'the reader folded a branch before entering history');
    assert.equal(before.selectedId,'task:acceptance','the reader selected a card before entering history');
    // Install the fetch gates BEFORE entering history, then enter the FIRST
    // historical version: its real snapshot response is obtained and only its
    // delivery is held (no aborted-request rejection is manufactured).
    await page.evaluate(installGates());
    await scrubTo(0);
    await page.waitFor('window.__snapshotSeen>=1');
    // While the snapshot delivery is held, a newer Now lands from /api/state: its
    // real response is also obtained and its delivery held, then released 'ok'.
    await page.evaluate('window.dispatchEvent(new Event("focus"))');
    await page.waitFor('window.__stateSeen>=1');
    await page.evaluate("window.__releaseState('ok')");
    // The header catches up to the NEW Now while the snapshot delivery is still
    // held (so the axis is still loading and still names the history point).
    await page.waitFor('document.querySelector("#review-version").textContent==="10"');
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.mode'),'history','a newer Now does not pull the axis off the in-flight history point');
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.status'),'loading','the held first-history read is still in flight');
    // The retained-tree sentence lives in the axis note (role=status), the one
    // label always on the page; the heading summary is a count only.
    assert.match(await page.evaluate('document.querySelector("#graph-time-note").textContent'),/正在核验 v1/,'the axis note names the first-history version being verified');
    assert.match(await page.evaluate('document.querySelector("#graph-time-note").textContent'),/画布暂留/,'the axis note says the last verified tree is retained on the canvas');
    assert.match(await page.evaluate('document.querySelector("#graph-time-note").textContent'),/不是目标版本/,'the axis note says the retained tree is not the requested version');
    // Return Now while the snapshot delivery is still held: the pending read is
    // cancelled. THEN release every held snapshot delivery ('ok') — a late body
    // must never replace the returned Now (the sequence guard drops it).
    await page.click('#graph-time-now');
    await page.evaluate("window.__releaseSnapshots('ok')");
    await page.waitFor('document.querySelector("#graph-time").dataset.mode==="current"&&document.querySelector("#graph-time").dataset.status!=="loading"');
    await page.waitFor('document.querySelector("#graph-world").textContent.includes("更高 Now 的任务")');
    assert.equal(await page.evaluate('document.querySelector("#review-version").textContent'),'10','the header shows the new current version');
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.mode'),'current','the axis is back on Now');
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.version'),'10','the axis names the new current version');
    assert.match(await page.evaluate('document.querySelector("#graph-world").textContent'),/更高 Now 的任务/,'the canvas draws the new current tree');
    assert.equal(await page.evaluate(`Boolean(document.querySelector(${q(nodeSelector('verify:historical-branch'))}))`),false,'the abandoned v1 tree never appears');
    await assertPreHistoryRestored({before,route,caretBefore,slot:'__cancelEditor',draft:'Draft kept across a cancelled first history read'});
  });
  await check('a held first-history read that fails verification while a newer Now lands keeps the pre-history view and editor, and returning Now shows the new Now',async()=>{
    const {before,route,caret:caretBefore}=await capturePreHistoryState('Draft kept across a failed first history read',4,'__failEditor');
    // Install the gates, enter the FIRST historical version and hold its delivery.
    await page.evaluate(installGates());
    await scrubTo(0);
    await page.waitFor('window.__snapshotSeen>=1');
    // A newer Now lands (real /api/state response, held delivery) and is released
    // 'ok' while the snapshot delivery stays held.
    await page.evaluate('window.dispatchEvent(new Event("focus"))');
    await page.waitFor('window.__stateSeen>=1');
    await page.evaluate("window.__releaseState('ok')");
    await page.waitFor('document.querySelector("#review-version").textContent==="10"');
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.mode'),'history','a newer Now does not pull the axis off the in-flight history point');
    // The in-flight axis note still names the held history point and the tree it
    // keeps: a landed newer Now never turns it into a Now sentence.
    assert.match(await page.evaluate('document.querySelector("#graph-time-note").textContent'),/正在核验 v1/,'the axis note still names the held history point after a newer Now lands');
    assert.match(await page.evaluate('document.querySelector("#graph-time-note").textContent'),/画布暂留/,'the axis note still says which tree is retained while the history read is held');
    // The landed /api/state forces a revalidate of the SAME v1: that aborts the
    // first snapshot read and issues a fresh GET whose delivery is not yet in the
    // gate. Wait until the fresh REVALIDATE response has actually enqueued (a live,
    // non-aborted v1 delivery distinct from the aborted first read), so the 403 we
    // send lands on the live read instead of the superseded one that can never
    // reach the page.
    await page.waitFor('window.__snapshotSeq>=2&&window.__snapshotAborts>=1&&window.__snapshotPending(1)>=1');
    const revalidatedSeq=await page.evaluate('window.__snapshotSeq');
    // The held snapshot delivery FAILS verification (403): the canvas blanks to
    // "缺失或无法核验" — never a stand-in version — while the editors stay hidden but
    // untouched and the axis still names the history point.
    await page.evaluate("window.__releaseSnapshots('403')");
    await page.waitFor('document.querySelector("#graph-time-note").textContent.includes("缺失或无法核验")');
    assert.ok(revalidatedSeq>=2,'the live delivery that returned 403 was the revalidate read, not the aborted first read');
    assert.equal(await page.evaluate('document.querySelectorAll(".graph-node:not(.graph-node-exit)").length'),0,'a failed read blanks the canvas, never substituting another tree');
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.mode'),'history','the axis still names the failed history point');
    assert.equal(await page.evaluate('document.querySelector("#review-panel-body textarea")===window.__failEditor'),true,'the editor element survives the failed read');
    // Returning Now after the failure: the NEW Now is shown (header/axis/canvas),
    // the exact pre-history gesture view returns, and the editor/caret/URL are
    // untouched. The failed v1 read cannot linger or overwrite the returned Now.
    await page.click('#graph-time-now');
    await page.evaluate("window.__releaseSnapshots('403')");
    await page.waitFor('document.querySelector("#graph-time").dataset.mode==="current"&&document.querySelector("#graph-time").dataset.status!=="loading"');
    await page.waitFor('document.querySelector("#graph-world").textContent.includes("更高 Now 的任务")');
    assert.equal(await page.evaluate('document.querySelector("#review-version").textContent'),'10','the header shows the new current version after a failed read');
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.version'),'10','the axis names the new current version after a failed read');
    assert.match(await page.evaluate('document.querySelector("#graph-world").textContent'),/更高 Now 的任务/,'the canvas draws the new current tree after a failed read');
    assert.equal(await page.evaluate(`Boolean(document.querySelector(${q(nodeSelector('verify:historical-branch'))}))`),false,'the failed v1 tree never appears');
    await assertPreHistoryRestored({before,route,caretBefore,slot:'__failEditor',draft:'Draft kept across a failed first history read'});
  });
  await assertFilesUnchanged(baselineFiles,'after all read-only history inspections');
  assert.deepEqual(await readFile(statePath),stateBytes);
  const errors=browser.events.filter((event)=>event.method==='Runtime.exceptionThrown');
  const writes=browser.events.filter((event)=>event.method==='Network.requestWillBeSent'&&event.params.request.method!=='GET');
  assert.deepEqual(errors,[]); assert.deepEqual(writes,[]);
  // Restart only our synthetic service with empty-history input, in its OWN
  // directory. Reusing `statePath` here would overwrite the main fixture and make
  // the final byte-integrity check compare against the wrong file.
  await service.close();
  const empty=makeAcceptanceState();
  state=empty;
  const emptyDirectory = await mkdtemp(join(directory,'empty-history-'));
  const emptyPath = join(emptyDirectory,'project-state.json');
  const emptyBytes = bytesOf(empty);
  await writeFile(emptyPath,emptyBytes,{flag:'wx'});
  service=await startReviewService(emptyPath,{port:0,logger:()=>{},projectRoot:emptyDirectory});
  await check('current-only input shows a true starting point and excludes unrelated old backups',async()=>{
    assert.match(await page.evaluate('document.querySelector("#timeline-overview").textContent'),/目前只有当前快照/);
    assert.equal(await page.evaluate('document.querySelectorAll("#timeline-overview tbody tr").length'),1);
    // With no saved review or maintenance version there is nothing to anchor, so the
    // table must say it is not倒推 from the current state instead of claiming an
    // unanchored backup was excluded (there is none).
    assert.match(await page.evaluate('document.querySelector("#timeline-overview").textContent'),/不从当前状态倒推历史/);
    assert.equal(await page.evaluate('document.querySelector("#graph-time-range").disabled'),true);
    assert.match(await page.evaluate('document.querySelector("#graph-time-note").textContent'),/暂无可回溯的历史树/);
  });
  await service.close();
  const maintenanceDirectory = await mkdtemp(join(directory,'maintenance-only-'));
  const maintenancePath = join(maintenanceDirectory,'project-state.json'), original = bytesOf(empty);
  await writeFile(maintenancePath,original,{flag:'wx'});
  await applyMapMaintenance(maintenancePath,{
    projectId:empty.project.id,operationId:'browser-maintenance-only',expectedStateVersion:1,expectedDigest:sha256Bytes(original),
    summary:'Synthetic implementation-only v2 branch',authorizationRef:'Synthetic browser test authorization',
    changes:{nodes:[{id:'impl:maintenance-only',kind:'implementation',label:'维护加入的 v2 分支（合成）',status:'observed',evidenceIds:[]}],edges:[{id:'edge:maintenance-only',from:'task:acceptance',kind:'implemented_by',to:'impl:maintenance-only'}],evidence:[],checks:[]},
  },{authorized:true,clock:'2026-11-12T02:00:00.000Z'});
  const maintenanceBytes=await readFile(maintenancePath);
  state=JSON.parse(maintenanceBytes);
  service=await startReviewService(maintenancePath,{port:0,logger:()=>{},projectRoot:maintenanceDirectory});
  await check('maintenance-only v1 to v2 switches real complete backups without manufacturing a review and restores drafts',async()=>{
    assert.equal(await page.evaluate('document.querySelectorAll(".graph-node").length'),6);
    assert.match(await page.evaluate('document.querySelector("#graph-time-label").textContent'),/维护记录，非评审/);
    await page.click(`#intent-list [data-action="defer"][data-claim-id=${q(ACCEPTANCE_TARGET)}]`);
    await page.type('#review-panel-body textarea','Synthetic unsaved maintenance draft');
    await page.evaluate('window.__maintenanceEditor=document.querySelector("#review-panel-body textarea")');
    const view=await page.evaluate(graphApi+'.getViewState()');
    await goVersion(0);
    assert.match(await page.evaluate('document.querySelector("#graph-time-label").textContent'),/历史 · 只读 · v1 · 保存时间未知/);
    assert.equal(await page.evaluate('document.querySelectorAll(".graph-node").length'),5);
    assert.equal(await page.evaluate('Boolean(document.querySelector(\'.graph-node[data-node-id="impl:maintenance-only"]\'))'),false);
    assert.equal(await page.evaluate('document.querySelector("#review-current").hidden'),true);
    await page.click('#graph-time-now'); await settle();
    assert.equal(await page.evaluate('document.querySelectorAll(".graph-node").length'),6);
    assert.equal(await page.evaluate('document.querySelector("#review-panel-body textarea")===window.__maintenanceEditor'),true);
    assert.equal(await page.evaluate('window.__maintenanceEditor.value'),'Synthetic unsaved maintenance draft');
    assert.deepEqual(await page.evaluate(graphApi+'.getViewState()'),view);
    await page.type('#timeline-search','browser-maintenance-only');
    await page.click('#timeline-event-list button');
    assert.match(await page.evaluate('document.querySelector("#timeline-detail").textContent'),/授权维护（非人工评审）产生状态版本 v2/);
    const saved=JSON.parse(await readFile(maintenancePath,'utf8'));
    assert.equal(saved.reviews.length,0);assert.equal(saved.decisions.length,0);assert.equal(saved.mapUpdates.length,1);
    assert.deepEqual(await readFile(maintenancePath),maintenanceBytes);
  });
  await check('returning now from a focused historical node preserves an off-centre view and the exact editor',async()=>{
    await page.click(`#intent-list [data-action="defer"][data-claim-id=${q(ACCEPTANCE_TARGET)}]`);
    await page.type('#review-panel-body textarea','Synthetic draft across focused historical nodes');
    await page.evaluate(`window.__focusEditor=document.querySelector('#review-panel-body textarea');${graphApi}.restoreView({...${graphApi}.getViewState(),scale:.8,tx:-1500,ty:-1200})`);
    const route=await page.evaluate('location.href');
    // This is the pre-history route. Selecting a card on a historical tree is an
    // inspection, not a navigation: the route must stay exactly this, both while
    // inspecting the history and after returning Now (the product freezes the
    // route whenever a non-current snapshot is displayed, comparison on or off).
    assert.match(route,/claim=/,'the page was opened with a claim route before this check');
    await goVersion(0);
    await waitScrub(1);
    // Close comparison so a card click opens its detail instead of being consumed
    // by the diff surface; the route-freeze contract is what this check exercises.
    await page.evaluate('(()=>{const d=document.querySelector("#version-diff-enabled");if(d&&d.checked){d.checked=false;d.dispatchEvent(new Event("change",{bubbles:true}))}})()');
    await page.click('.graph-node[data-node-id="impl:acceptance"] .graph-node-select');
    assert.equal(await page.evaluate('document.activeElement.closest(".graph-node")?.dataset.nodeId'),'impl:acceptance');
    // Selecting another historical card must not rewrite the pre-history route.
    assert.equal(await page.evaluate('location.href'),route,'selecting a historical card never rewrites the pre-history route');
    // Programmatic activation pans onto the clicked node. Returning Now restores
    // the camera captured on entry (the deliberate off-centre -1500/-1200/.8), not
    // the momentary panned view: the reader's chosen off-centre framing survives,
    // and the editor/URL are untouched.
    await page.click('#graph-time-now');
    await page.waitFor('document.querySelector("#graph-time").dataset.mode==="current"&&document.querySelector("#graph-time").dataset.status!=="loading"');
    await settle();
    const back=await page.evaluate(graphApi+'.getViewState()');
    assert.equal(back.scale,.8,'returning Now keeps the off-centre zoom captured on entry');
    assert.equal(back.tx,-1500,'returning Now keeps the off-centre pan x captured on entry');
    assert.equal(back.ty,-1200,'returning Now keeps the off-centre pan y captured on entry');
    assert.equal(back.snapshot.current,true,'the canvas is on the current tree after returning Now');
    assert.equal(await page.evaluate('document.activeElement.id'),'graph-time-range');
    assert.equal(await page.evaluate('document.querySelector("#review-panel-body textarea")===window.__focusEditor'),true);
    assert.equal(await page.evaluate('window.__focusEditor.value'),'Synthetic draft across focused historical nodes');
    assert.equal(await page.evaluate('location.href'),route,'returning Now never rewrites the pre-history route');
    assert.deepEqual(await readFile(maintenancePath),maintenanceBytes);
  });
  assert.deepEqual(browser.events.filter((event)=>event.method==='Runtime.exceptionThrown'),[]);
  assert.deepEqual(browser.events.filter((event)=>event.method==='Network.requestWillBeSent'&&event.params.request.method!=='GET'),[]);
} finally {
  if(page)await page.close().catch(()=>{});
  await service.close(); if(browser)await browser.close();
}
// Read-only browsing must have left the synthetic state AND every backup file
// byte-identical. Recorded explicitly so the report reflects a real check.
let stateAndBackupsUnchanged=false;
try {
  await assertFilesUnchanged(baselineFiles,'final state+backup integrity');
  assert.deepEqual(await readFile(statePath),stateBytes);
  stateAndBackupsUnchanged=true;
  records.push({name:'state and backup files are byte-identical after read-only browsing',passed:true});
  console.log('TIMELINE_PASS state and backup files are byte-identical after read-only browsing');
} catch(error) {
  records.push({name:'state and backup files are byte-identical after read-only browsing',passed:false,error:error.message,stack:error.stack});
  console.error('TIMELINE_FAIL state and backup files are byte-identical after read-only browsing: '+error.stack);
}
const report={checkedAt:new Date().toISOString(),executable,directory,syntheticOnly:true,browserWriteRequests:0,stateAndBackupsUnchanged,backupFileCount:baselineFiles.size,records,passed:records.filter((record)=>record.passed).length,failed:records.filter((record)=>!record.passed).length};
await writeFile(join(directory,'timeline-report.json'),JSON.stringify(report,null,2)+'\n');
if(holdOpen){
  // Geometry-audit mode: the fixture is fully built and closed, and read-only
  // browsing left every byte in place. Re-serve that same directory so a geometry
  // runner can measure the real page; one JSON line on stdout reports the URL.
  const served = await startReviewService(statePath,{port:0,logger:()=>{},projectRoot:directory});
  const stop = () => { Promise.resolve(served.close()).finally(() => process.exit(0)); };
  process.on('SIGTERM',stop); process.on('SIGINT',stop);
  process.stdout.write(JSON.stringify({url:served.url,directory,passed:report.passed,failed:report.failed})+'\n');
  await new Promise(()=>{});
}
console.log(JSON.stringify({report:join(directory,'timeline-report.json'),passed:report.passed,failed:report.failed},null,2));
if(report.failed)process.exitCode=1;
