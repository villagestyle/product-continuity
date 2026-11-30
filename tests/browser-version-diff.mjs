#!/usr/bin/env node
// Synthetic saved versions only. Browser actions must issue zero write requests.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile, rename } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { startReviewService } from '../scripts/review-service.mjs';
import { sha256Bytes, validateFullState } from '../scripts/state-store.mjs';
import { makeAcceptanceState, ACCEPTANCE_NODE, ACCEPTANCE_TARGET } from './acceptance-fixtures.mjs';
import { launchBrowser } from './browser-harness.mjs';

const executable=process.argv[2];
if(!executable)throw new Error('Usage: node tests/browser-version-diff.mjs <chromium-executable> [report-directory]');
const output=resolve(process.argv[3] || join(tmpdir(),'continuity-version-diff-checks'));
await mkdir(output,{recursive:true});
const directory=await mkdtemp(join(output,'diff-browser-')), statePath=join(directory,'project-state.json');
const encode=state=>Buffer.from(JSON.stringify(state,null,2)+'\n'), q=JSON.stringify;
const added='unknown:diff-added', removed='unknown:diff-removed', untouched='unknown:diff-unrelated';
let state=makeAcceptanceState();
state.nodes.push({id:removed,kind:'unknown',label:'仅旧版卡片',status:'unknown',evidenceIds:[]},
  {id:untouched,kind:'unknown',label:'无变化且无关联',status:'unknown',evidenceIds:[]});
state.edges.push({id:'edge:diff-removed',from:'task:acceptance',to:removed,kind:'contains'});
// A relation that exists only in v1 (dropped by the v2 advance below): the v2
// comparison neighbour is v1, so it is an `edges` removal drawn to the v2 canvas
// as #9a4038 once the v2 scrub settles. It has no card nodes of its own, so the
// nodes-only diff summary counts are unchanged.
state.edges.push({id:'edge:diff-history-only',from:'task:acceptance',to:'impl:acceptance',kind:'depends_on'});
const versions=[], files=[];
async function advance(mutate) {
  assert.deepEqual(validateFullState(state),[]);
  const before=encode(state), digest=sha256Bytes(before), version=state.stateVersion;
  const path=`${statePath}.bak.${version}.${digest.slice(7,15)}.0000000${version}`;
  await writeFile(path,before);files.push({path,bytes:before});versions.push(structuredClone(state));
  mutate(state);state.stateVersion++;
  (state.mapUpdates ??=[]).push({id:'update:diff-'+version,operationId:'operation:diff-'+version,projectId:state.project.id,
    source:'local_map_maintenance',createdAt:`2026-11-18T0${version}:00:00.000Z`,authorizationRef:'Synthetic fixture only',summary:'Synthetic version comparison fixture',
    observedStateVersion:version,observedDigest:digest,resultingStateVersion:state.stateVersion,payloadDigest:'sha256:'+'a'.repeat(64),
    changedNodeIds:['task:acceptance'],addedEdgeIds:[],addedEvidenceIds:[],addedCheckIds:[]});
}
// A claim scope term that exists only in v2's projection: it is absent from every
// label/description, so a match on it proves the snapshot searchText is the joined
// candidate string (claims/scope/evidence), not merely the visible label. v3 below
// replaces this scope, so the term is v2-only.
await advance(s=>{s.nodes[1].description='v2 description';s.intentClaims[0].scope=['zonk legacy scope phrase'];s.edges=s.edges.filter(e=>e.id!=='edge:diff-history-only');});
await advance(s=>{
  s.nodes=s.nodes.filter(n=>n.id!==removed);s.edges=s.edges.filter(e=>e.id!=='edge:diff-removed');
  s.nodes.push({id:added,kind:'unknown',label:'新版新增卡片',status:'unknown',evidenceIds:[]});
  s.edges.push({id:'edge:diff-added',from:'task:acceptance',to:added,kind:'contains'});
  s.edges.find(e=>e.id==='edge:acceptance-implementation').kind='depends_on';
  s.nodes[1].description='v3 description <img src=x onerror="window.__unsafe=true">';
  s.nodes.find(n=>n.id==='impl:acceptance').status='retired';
  s.intentClaims[0].scope=['Scope changed, still candidate'];
  s.nodes.find(n=>n.id===ACCEPTANCE_NODE).evidenceIds.push('evidence:diff-link');
  for(let i=0;i<25;i++)s.evidence.push({id:i===0?'evidence:diff-link':'evidence:diff-'+i,kind:'inference',claim:'Synthetic evidence '+i,validation:'not_applicable'});
});
assert.deepEqual(validateFullState(state),[]);
const bytes=encode(state);await writeFile(statePath,bytes);files.push({path:statePath,bytes});
const service=await startReviewService(statePath,{port:0,logger:()=>{},projectRoot:directory});
let browser,page;
// Set by the mid-motion queue check: true when a real redraw actually ran on a
// still-moving frame, so the report proves that assertion was exercised.
let midMotionRedraw=false;
const records=[], api='window.__productContinuityGraph';
const card=id=>`#graph-world [data-node-id=${q(id)}]`;
const row=key=>`[data-diff-key=${q(key)}]`;
const settle=()=>page.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
// Poll from Node instead of holding one long in-page promise: a page-side
// Runtime.evaluate whose awaited promise spans a deliberately gated fetch can be
// dropped by Chrome's responsiveness heuristics, so between checks we poll.
async function pollNode(probe, ms){const end=Date.now()+ms;while(Date.now()<end){try{if(await page.evaluate(probe))return true;}catch{}await new Promise((r)=>setTimeout(r,25));}return false;}
async function ready(){await page.waitFor('document.querySelector("#version-diff-bar").dataset.status==="ready"');await settle();}
async function open(){await page.navigate(service.url+'/?claim='+encodeURIComponent(ACCEPTANCE_TARGET));await ready();}
async function version(index){await page.type('#graph-time-range',String(index));await page.waitFor('document.querySelector("#graph-time").dataset.status!=="loading"');await page.waitFor('new Promise((resolve,reject)=>{let stable=0,frames=0;const step=()=>{frames++;if(document.querySelector("#graph-viewport").classList.contains("is-snapshot-transitioning"))stable=0;else stable++;if(stable>=6){resolve(true);return;}if(frames>400){reject(new Error("scrub to index '+index+' never settled"));return;}requestAnimationFrame(step);};requestAnimationFrame(step);})',20000);await ready();}
async function check(name,run){
  try{await open();await run();records.push({name,passed:true});console.log('DIFF_PASS '+name);}
  catch(error){records.push({name,passed:false,error:error.message,stack:error.stack});await page.screenshot(join(directory,'failure-'+records.length+'.png')).catch(()=>{});console.error('DIFF_FAIL '+name+': '+error.stack);}
}
async function nativeClick(selector){
  await page.evaluate(`document.querySelector(${q(selector)}).scrollIntoView({block:'nearest'})`);
  const p=await page.evaluate(`(()=>{const r=document.querySelector(${q(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  for(const type of ['mousePressed','mouseReleased'])await page.send('Input.dispatchMouseEvent',{type,...p,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});
  await settle();
}
try {
  browser=await launchBrowser(executable,output);page=await browser.newPage();await page.resize(1440,1000);
  await check('chronological summary, true-node counts, graph badges and removed overlay are distinct',async()=>{
    assert.match(await page.evaluate('document.querySelector("#version-diff-summary").textContent'),/v2 → v3：＋1 ~3 −?/);
    assert.equal(await page.evaluate('document.querySelectorAll(".graph-node").length'),7);
    assert.equal(await page.evaluate('document.querySelectorAll(".graph-diff-ghost").length'),1);
    assert.equal(await page.evaluate(`document.querySelector(${q(card(removed))}).className`),'graph-diff-ghost');
    assert.match(await page.evaluate(`document.querySelector(${q(card(removed))}).textContent`),/移除.*仅旧版存在/);
    assert.match(await page.evaluate(`document.querySelector(${q(card(added))}).textContent`),/新增/);
    assert.equal(await page.evaluate(`getComputedStyle(document.querySelector(${q(card(added))})).contentVisibility`),'visible');
    assert.match(await page.evaluate(`document.querySelector(${q(card('impl:acceptance'))}).textContent`),/状态/);
    // The heading summary is a count only (the version sentences live in the axis
    // note, so a read never re-wraps the heading): seven visible cards plus the one
    // comparison ghost.
    assert.match(await page.evaluate('document.querySelector("#graph-live").textContent'),/7\s*个[^·]*·\s*1\s*个对比叠影/);
  });
  await check('comparison relations are diffed by stable edge id in the canvas and unchanged edges never alpha-animate',async()=>{
    // Hook the canvas 2D context (a public browser API, no production instrument)
    // to record every stroke's colour and alpha, keeping only the real relation
    // canvas `#graph-edges` (the minimap paints its own smaller preview). A
    // relationship is a canvas stroke keyed by its stable edge id; added/removed/
    // changed comparison edges use the documented diff colours (added #246b54,
    // removed #9a4038, changed #855c12), and unchanged edges keep alpha 1 or .2 —
    // never an interpolated value.
    await page.evaluate(`(()=>{const proto=CanvasRenderingContext2D.prototype;
      if(!window.__strokes)window.__strokes=[];window.__strokes.length=0;
      if(proto.__hooked)return;proto.__hooked=true;const original=proto.stroke;
      proto.stroke=function(...args){try{window.__strokes.push({main:this.canvas&&this.canvas.id==='graph-edges',minimap:this.canvas&&this.canvas.classList&&this.canvas.classList.contains('graph-minimap'),style:String(this.strokeStyle).toLowerCase(),alpha:this.globalAlpha});}catch{}return original.apply(this,args);};})()`);
    // Fit the whole comparison into the real viewport so the removed ghost's edge
    // (attached to a `.graph-diff-ghost` card) is not culled off-screen — locating
    // only `task:acceptance` and zooming clips the removed card, which is exactly
    // the off-screen cull that intermittently dropped #9a4038. The comparison
    // overlay is already mounted (ready()); a fit forces one overlay paint.
    await page.click('#graph-fit');await settle();await settle();
    // Each diff kind's colour must appear on the real relation canvas: a
    // relationship added in v3, one removed in v3 (drawn to its ghost card), and
    // one whose kind changed — all keyed by their stable relation id.
    const strokes=(await page.evaluate('window.__strokes')).filter((s)=>s.main);
    const colors=new Set(strokes.map((s)=>s.style));
    for (const [kind,color] of [['added','#246b54'],['removed','#9a4038'],['changed','#855c12']])
      assert.ok(colors.has(color),`the canvas draws the ${kind} comparison relation with its diff colour ${color}, i.e. edges are diffed by stable relation id`);
    // No stroke uses an intermediate global alpha: unchanged edges are painted at
    // full or context (filter/focus) alpha, never a transition fade.
    for(const s of strokes) assert.ok(Math.abs(s.alpha-1)<1e-6||Math.abs(s.alpha-0.2)<1e-6,`an edge stroke used globalAlpha ${s.alpha}, which would mean an unchanged edge is being alpha-animated`);
    // Independence from card motion: no card carries a transition marker and the
    // graph is not in a scrub transition, yet diff-coloured edges are present.
    assert.equal(await page.evaluate('document.querySelector("#graph-viewport").classList.contains("is-snapshot-transitioning")'),false,'the comparison edges are visible with no scrub transition running');
    assert.equal(await page.evaluate('document.querySelectorAll("[data-transition-kind],.graph-node-exit").length'),0,'no card transition markers are involved in showing compared edges');
    // Turning cross links OFF hides non-hierarchical relations only: `drawnEdges`
    // must drop yet stay positive, and the two unchanged hierarchical (contains)
    // lines must still be painted. Hook the real `#graph-edges` 2D context (no
    // production instrument) and read each committed paint frame: clearRect starts
    // a new frame, so the record always describes ONE OFF frame rather than an
    // accumulation across toggles/fits. Each stroke captures its own getLineDash()
    // and its path length (moveTo/lineTo/bezierCurveTo — arrowheads are `fill`, not
    // `stroke`, so they never count). An unchanged contains line is a SOLID
    // (dash empty) non-empty relation stroke: every cross link and every diff line
    // is dashed in this fixture, so "solid + non-empty" uniquely identifies them.
    await page.evaluate(`(()=>{const proto=CanvasRenderingContext2D.prototype;if(proto.__frameHook)return;proto.__frameHook=true;
      const begin=(p)=>p;const cr=proto.clearRect;proto.clearRect=function(...a){const isMain=this.canvas&&this.canvas.id==='graph-edges';if(isMain){window.__frame=[];window.__frames=(window.__frames||[]).concat([window.__frame]);}return cr.apply(this,a);};
      const b=proto.beginPath;proto.beginPath=function(...a){this.__p=a;return b.apply(this,a);};
      const mv=proto.moveTo;proto.moveTo=function(...a){this.__segs=(this.__segs||0)+1;return mv.apply(this,a);};
      const ln=proto.lineTo;proto.lineTo=function(...a){this.__segs=(this.__segs||0)+1;return ln.apply(this,a);};
      const cv=proto.bezierCurveTo;proto.bezierCurveTo=function(...a){this.__segs=(this.__segs||0)+1;return cv.apply(this,a);};
      const st=proto.stroke;proto.stroke=function(...a){const isMain=this.canvas&&this.canvas.id==='graph-edges';const segs=this.__segs||0;this.__segs=0;
        if(isMain&&window.__frame){const dash=this.getLineDash();const color=String(this.strokeStyle).toLowerCase();
          if(segs>0&&color!=='#f1f5f9')window.__frame.push({solid:dash.length===0,segs,color,alpha:this.globalAlpha});}
        return st.apply(this,a);};
      window.__frames=[];window.__frame=null;})()`);
    const drawn=async()=>page.evaluate(api+'.getRenderStats().drawnEdges');
    // The last committed OFF frame's solid, non-empty (hierarchical) lines.
    const lastSolidFrame=()=>page.evaluate(`(function(){const fs=(window.__frames||[]).filter((f)=>f&&f.length);if(!fs.length)return [];const f=fs[fs.length-1];const solid=f.filter((s)=>s.solid&&s.segs>0);return {solidCount:solid.length,frameLen:f.length,colors:[...new Set(f.map((s)=>s.color))],all:solid};})()`);
    const crossOn=await page.evaluate(api+'.getViewState().crossLinks');
    assert.equal(crossOn,true,'cross links start on so turning them off is a real change');
    await page.click('#graph-fit');await settle();await settle();
    const onCount=await drawn();
    // Toggle OFF (a full rebuild), let it settle, then read the LAST committed frame.
    await page.click('#graph-cross');await settle();await settle();
    const offCount=await drawn();
    const off=await lastSolidFrame();
    assert.ok(offCount<onCount,`turning cross links off draws fewer relations (${onCount} → ${offCount})`);
    assert.ok(offCount>0,'hierarchical relations are still drawn with cross links off, so drawnEdges is non-zero');
    // Two unchanged contains lines survive as SOLID, non-empty strokes in the same
    // actual OFF frame (deduped by identical path length is not needed: a solid,
    // non-empty stroke is unique to a hierarchical line here).
    assert.ok(off.solidCount>=2,`at least two solid (hierarchical contains) relation strokes are painted with cross off in one frame (found ${off.solidCount} of ${off.frameLen})`);
    // The same OFF frame still paints all three documented diff colours.
    for(const color of ['#246b54','#9a4038','#855c12'])assert.ok(off.colors.includes(color),`the diff colour ${color} is painted in the same cross-off frame, unaffected by the toggle`);
    await page.click('#graph-cross');await settle();await settle();
    await page.click('#graph-time-now');await ready();
  });
  await check('native card click opens field before/after and preserves exact editor and route',async()=>{
    await page.click(`#intent-list [data-action="defer"][data-claim-id=${q(ACCEPTANCE_TARGET)}]`);
    await page.type('#review-panel-body textarea','Exact unsaved diff draft');
    await page.evaluate('window.__editor=document.querySelector("#review-panel-body textarea")');
    const url=await page.evaluate('location.href');
    await page.evaluate(`${api}.locateNodes(['task:acceptance'])`);
    await nativeClick(card('task:acceptance')+' .graph-node-select');
    assert.equal(await page.evaluate('document.querySelector("#version-diff-panel").hidden'),false);
    assert.match(await page.evaluate('document.querySelector(".version-diff-detail").textContent'),/v2 description.*v3 description/s);
    assert.equal(await page.evaluate('document.activeElement.tagName'),'H2');
    assert.equal(await page.evaluate('document.querySelectorAll("#version-diff-panel img").length'),0);
    assert.equal(await page.evaluate('Boolean(window.__unsafe)'),false);
    await page.click('#version-diff-panel .history-panel-head button');
    assert.equal(await page.evaluate('window.__editor===document.querySelector("#review-panel-body textarea")'),true);
    assert.equal(await page.evaluate('window.__editor.value'),'Exact unsaved diff draft');
    assert.equal(await page.evaluate('document.querySelector("#review-current").hidden'),false);
    assert.equal(await page.evaluate('location.href'),url);
  });
  await check('list pagination, category filtering, search, previous/next selection and safe values',async()=>{
    await page.click('#version-diff-summary');
    assert.equal(await page.evaluate('document.querySelectorAll(".version-diff-item").length'),20);
    await page.click('.version-diff-list button:last-child');
    assert.match(await page.evaluate('document.querySelector(".version-diff-list p").textContent'),/2\/2 页/);
    await page.type('#version-diff-filter','evidence');await page.type('#version-diff-search','evidence:diff-24');
    assert.equal(await page.evaluate('document.querySelectorAll(".version-diff-item").length'),1);
    await page.click('#version-diff-next');
    assert.match(await page.evaluate('document.querySelector(".version-diff-detail").textContent'),/Synthetic evidence 24/);
    await page.click('#version-diff-previous');
    assert.equal(await page.evaluate('document.querySelectorAll(".version-diff-item[aria-pressed=true]").length'),1);
    await page.type('#version-diff-search','no-such-record');
    assert.match(await page.evaluate('document.querySelector(".version-diff-list").textContent'),/没有符合/);
  });
  await check('folded branches count changes and locating a removed item reveals its path without a state deletion',async()=>{
    await page.click(card('task:acceptance')+' .graph-branch-toggle');
    assert.match(await page.evaluate(`document.querySelector(${q(card('task:acceptance')+' .graph-node-folded')}).textContent`),/项变化/);
    await page.click('#version-diff-summary');await page.type('#version-diff-filter','removed');
    await page.click(row('nodes:'+removed));await settle();
    assert.equal(await page.evaluate(`${api}.getViewState().collapsed.includes('task:acceptance')`),false);
    assert.equal(await page.evaluate(`document.querySelector(${q(card(removed)+' .graph-node-select')}).getAttribute('aria-pressed')`),'true');
    assert.equal(await page.evaluate('document.querySelectorAll(".graph-node").length'),7);
    await page.screenshot(join(directory,'version-diff-desktop.png'));
  });
  await check('relationship changes locate both endpoints and dialog explicitly labels comparison-only relations',async()=>{
    await page.click('#version-diff-summary');await page.type('#version-diff-filter','edges');
    await page.click(row('edges:edge:diff-removed'));await settle();
    assert.match(await page.evaluate('document.querySelector(".version-diff-detail").textContent'),/关系起点.*关系终点/s);
    assert.equal(await page.evaluate(`Boolean(document.querySelector(${q(card(removed))}))`),true);
    await page.click(card('task:acceptance')+' .graph-node-details');
    assert.match(await page.evaluate('document.querySelector("#graph-node-dialog-content").textContent'),/移除.*对比叠影/s);
    await page.key('Escape');
    await page.click(card(ACCEPTANCE_NODE)+' .graph-node-details');
    assert.match(await page.evaluate('document.querySelector("#graph-node-dialog-content").textContent'),/修改.*对端关系/s);
    await page.key('Escape');
    const calls=browser.events.filter((e)=>e.method==='Network.requestWillBeSent'&&e.params.request.url.startsWith(service.url));
    assert.ok(calls.some((e)=>e.params.request.url.includes('/api/snapshot?')));
  });
  await check('closing a comparison detail restores the same history panel DOM and selected node for a historical card',async()=>{
    // Verified history (pair v1 -> v2), the diff annotation OFF so a card click is
    // a plain historical selection. Selecting task:acceptance shows its details in
    // `#history-panel`; opening the comparison detail then closing it must reveal
    // the SAME history panel element (same h3/details node) with the same node.
    await version(1);
    await page.click('#version-diff-enabled');
    await page.click(card('task:acceptance')+' .graph-node-select');await settle();
    assert.equal(await page.evaluate('document.querySelector("#history-panel").hidden'),false,'selecting a historical card shows its details in the history panel');
    assert.match(await page.evaluate('document.querySelector("#history-panel").querySelector("h3").textContent'),/新增合成记录/,'the history panel h3 names the selected task');
    assert.match(await page.evaluate('document.querySelector("#history-panel").textContent'),/v2 description/,'the history panel shows the v2 description of the selected task');
    // Open the details and remember the SAME h3/details nodes inside the panel.
    await page.click('#history-panel details summary');await settle();
    await page.evaluate('(()=>{const h=document.querySelector("#history-panel");window.__hp=h;window.__h3=h.querySelector("h3");window.__details=h.querySelector("details");window.__hpText=h.textContent;})()');
    const hpText=await page.evaluate('window.__hpText');
    assert.equal(await page.evaluate('window.__details.open'),true,'the raw-node details expand inside the history panel');
    assert.equal(await page.evaluate('document.querySelector("#history-panel").hidden'),false);
    // Re-enable annotation, then open the comparison detail for the same task: the
    // history panel hides (kept), the comparison shows the v2 change.
    await page.click('#version-diff-enabled');await settle();
    await page.click('#version-diff-summary');
    await page.click(row('nodes:task:acceptance'));await settle();
    assert.equal(await page.evaluate('document.querySelector("#version-diff-panel").hidden'),false,'the comparison detail is open');
    assert.match(await page.evaluate('document.querySelector(".version-diff-detail").textContent'),/v2 description/,'the comparison detail shows the v2 description change');
    assert.equal(await page.evaluate('document.querySelector("#history-panel").hidden'),true,'the comparison detail takes the column, hiding (not discarding) the history panel');
    // Close the comparison: the SAME history panel, h3 and details come back, still
    // connected and expanded, the same text, and the layout is single-column again.
    await page.click('#version-diff-panel .history-panel-head button');await settle();
    assert.equal(await page.evaluate('document.querySelector("#version-diff-panel").hidden'),true,'closing the comparison detail hides it');
    assert.equal(await page.evaluate('document.querySelector("#history-panel").hidden'),false,'closing the comparison detail reveals the history panel again');
    assert.equal(await page.evaluate('window.__hp===document.querySelector("#history-panel")&&window.__hp.isConnected'),true,'the restored history panel is the SAME DOM element, not a rebuild');
    assert.equal(await page.evaluate('window.__h3===document.querySelector("#history-panel h3")&&window.__h3.isConnected'),true,'the history panel keeps the SAME h3 node');
    assert.equal(await page.evaluate('window.__details===document.querySelector("#history-panel details")&&window.__details.isConnected'),true,'the history panel keeps the SAME details node');
    assert.equal(await page.evaluate('window.__details.open'),true,'the kept details node is still expanded');
    assert.equal(await page.evaluate('document.querySelector("#history-panel").textContent'),hpText,'the restored history panel still shows the same selected node details');
    assert.equal(await page.evaluate('document.querySelectorAll(".version-diff-panel,.history-panel:not([hidden])").length>=1&&document.querySelector("#history-panel").hidden===false'),true);
    await page.click('#graph-time-now');await ready();
  });
  await check('only-changes preserves related context; annotation toggle restores exact snapshot without overlay',async()=>{
    await page.click('#version-diff-only');
    assert.equal(await page.evaluate(`document.querySelector(${q(card(untouched))}).hidden`),true);
    assert.equal(await page.evaluate(`document.querySelector(${q(card('goal:acceptance'))}).hidden`),false);
    await page.click('#version-diff-enabled');
    assert.equal(await page.evaluate('document.querySelectorAll(".graph-diff-ghost,.graph-diff-badge").length'),0);
    assert.equal(await page.evaluate(`document.querySelector(${q(card(untouched))}).hidden`),false);
    await page.click(card('task:acceptance')+' .graph-node-select');
    assert.equal(await page.evaluate('document.querySelector("#version-diff-panel").hidden'),true);
  });
  await check('shared card coordinates remain stable and returning now restores exact current view, editor, URL and focus',async()=>{
    await page.click(`#intent-list [data-action="defer"][data-claim-id=${q(ACCEPTANCE_TARGET)}]`);
    await page.type('#review-panel-body textarea','Across endpoints');await page.evaluate('window.__editor=document.querySelector("#review-panel-body textarea")');
    await page.click('#graph-zoom-in');
    const before=await page.evaluate(api+'.getViewState()'),url=await page.evaluate('location.href');
    const coordinates=await page.evaluate(`[...document.querySelectorAll('.graph-node')].map(n=>[n.dataset.nodeId,n.style.left,n.style.top])`);
    await version(1); // v2 -> v1, not v2 -> v3.
    assert.match(await page.evaluate('document.querySelector("#version-diff-summary").textContent'),/v1 → v2/);
    const old=await page.evaluate(`[...document.querySelectorAll('.graph-node')].map(n=>[n.dataset.nodeId,n.style.left,n.style.top])`);
    for(const entry of coordinates)if(old.some(n=>n[0]===entry[0]))assert.deepEqual(old.find(n=>n[0]===entry[0]),entry);
    await version(0);
    assert.match(await page.evaluate('document.querySelector("#version-diff-summary").textContent'),/v1 → v2/);
    await page.click('#version-diff-next');
    await page.click('#graph-time-now');await ready();
    assert.deepEqual(await page.evaluate(api+'.getViewState()'),before);
    assert.equal(await page.evaluate('window.__editor===document.querySelector("#review-panel-body textarea")'),true);
    assert.equal(await page.evaluate('window.__editor.value'),'Across endpoints');
    assert.equal(await page.evaluate('location.href'),url);
    assert.equal(await page.evaluate('document.activeElement.id'),'graph-time-range');
  });
  await check('switching comparison pairs reconciles shared cards by stable node ID instead of rebuilding them',async()=>{
    // Compare v2->v3, tag the shared cards, then move the selected endpoint so the
    // pair becomes v1->v2; a card present in both pairs must keep its DOM object.
    await version(0);
    await stampShared();
    const ids=await page.evaluate('[...document.querySelectorAll(".graph-node")].map((n)=>n.dataset.nodeId)');
    await version(1);
    const kept=[];
    for(const id of ids) if(await page.evaluate(`Boolean(document.querySelector('.graph-node[data-node-id="'+CSS.escape(${q(id)})+'"]'))`)) kept.push(id);
    assert.ok(kept.length>0,'some cards are shared between the two compared versions');
    for(const id of kept) assert.equal(await page.evaluate(`(()=>{const e=window.__shared.get(${q(id)});const n=document.querySelector('.graph-node[data-node-id="'+CSS.escape(${q(id)})+'"]');return Boolean(e&&n&&e===n&&n.isConnected)})()`),true,`shared card ${id} keeps its DOM object across comparison pairs`);
    await page.click('#graph-time-now');await ready();
  });
  async function stampShared(){
    await page.evaluate(`(()=>{window.__shared=new Map();for(const el of document.querySelectorAll('.graph-node'))window.__shared.set(el.dataset.nodeId,el);})()`);
  }
  await check('late comparison response cannot overwrite the newer endpoint pair',async()=>{
    await page.evaluate(`window.__fetch=fetch;window.fetch=async(...args)=>{const r=await window.__fetch(...args);if(String(args[0]).includes('/api/snapshot?')&&new URL(args[0],location.href).searchParams.get('version')==='1'&&!window.__delayed){window.__delayed=true;await new Promise(resolve=>window.__release=resolve);}return r;}`);
    await page.type('#graph-time-range','1');await page.waitFor('window.__delayed===true');
    await page.click('#graph-time-now');await ready();await page.evaluate('window.__release()');await settle();
    assert.match(await page.evaluate('document.querySelector("#version-diff-summary").textContent'),/v2 → v3/);
    assert.equal(await page.evaluate('document.querySelector("#graph-time").dataset.mode'),'current');
  });
  await check('missing comparator never shows stale changes or a substitute; snapshot remains inspectable',async()=>{
    const backup=files[0].path;await rename(backup,backup+'.failed');
    try{
      await page.type('#graph-time-range','1');await page.waitFor('document.querySelector("#version-diff-bar").dataset.status==="unavailable"&&document.querySelector("#graph-time").dataset.status!=="loading"');
      assert.equal(await page.evaluate('document.querySelectorAll(".graph-diff-badge,.graph-diff-ghost").length'),0);
      assert.equal(await page.evaluate('document.querySelectorAll(".graph-node").length'),7);
      assert.equal(await page.evaluate('document.querySelector("#version-diff-summary").disabled'),true);
    }finally{await rename(backup+'.failed',backup);}
  });
  await check('changing the selected snapshot closes stale comparison before loading and keeps the last verified graph as a labelled dim/inert preview',async()=>{
    await page.click('#version-diff-next');
    await page.evaluate(`window.__fetch=fetch;window.fetch=async(...args)=>{const r=await window.__fetch(...args);if(String(args[0]).includes('/api/snapshot?')&&!window.__delayed){window.__delayed=true;await new Promise(resolve=>window.__release=resolve);}return r;}`);
    await page.type('#graph-time-range','1');await page.waitFor('window.__delayed===true');
    assert.equal(await page.evaluate('document.querySelector("#version-diff-panel").hidden'),true,'the stale comparison panel is closed before the new version loads');
    assert.equal(await page.evaluate('document.querySelector("#history-panel").hidden'),false);
    // While the newly selected version is read, the previous verified graph is
    // retained dim+inert with TWO labels (displayed + requested target), never a
    // blank. A blank is reserved for a FAILED verification only. The two version
    // sentences are the axis note's job (role=status, always on the page); the
    // heading summary (#graph-live) is a node count only, so it is not read here.
    const loading = await page.evaluate(`(()=>{
      const nodes=[...document.querySelectorAll('.graph-node:not(.graph-node-exit)')];
      const veil=document.querySelector('.graph-snapshot-loading');
      const note=document.querySelector('#graph-time-note');
      return {real:nodes.length,
        status:document.querySelector('#graph-time').dataset.status,
        veilHidden:veil?veil.hidden:null,veilText:veil?veil.textContent:'',
        note:note?note.textContent:'',noteRole:note?note.getAttribute('role'):null,
        viewportInert:document.querySelector('#graph-viewport').inert===true};
    })()`);
    assert.equal(loading.status,'loading','the axis reports the read in flight');
    assert.ok(loading.real>0,'the previous graph is retained during the read, not blanked');
    assert.equal(loading.veilHidden,false,'the transitional veil is shown');
    assert.equal(loading.viewportInert,true,'graph controls are inert during the read');
    assert.equal(loading.noteRole,'status','the label a reader (and a test) reads is the axis note');
    assert.match(loading.note,/不是目标版本/,'the status marks the retained graph as not the target');
    // Two labels: the retained (v3) and the requested target (v2) both named.
    assert.match(loading.note,/v3/,'the status names the retained (displayed) version');
    assert.match(loading.note,/v2/,'the status names the requested target version');
    await page.evaluate('window.__release()');await ready();
    await page.click('#version-diff-next');
    assert.equal(await page.evaluate('document.querySelector("#history-panel").hidden'),true);
    assert.equal(await page.evaluate('document.querySelector("#version-diff-panel").hidden'),false);
  });
  await check('a foreign comparator identity fails closed without hiding the selected snapshot',async()=>{
    await page.evaluate(`window.__fetch=fetch;window.fetch=async(...args)=>{const r=await window.__fetch(...args);if(!String(args[0]).includes('/api/snapshot?'))return r;const body=await r.json();if(body.state?.stateVersion===1)body.stateIdentity='foreign';return new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json'}})}`);
    await page.type('#graph-time-range','1');
    await page.waitFor('document.querySelector("#version-diff-bar").dataset.status==="unavailable"&&document.querySelector("#graph-time").dataset.status!=="loading"');
    assert.equal(await page.evaluate('document.querySelectorAll(".graph-node").length'),7);
    assert.equal(await page.evaluate('document.querySelectorAll(".graph-diff-ghost,.graph-diff-badge").length'),0);
  });
  await check('version gap is explicitly a net diff, not invented intermediate history',async()=>{
    await page.evaluate(`window.__fetch=fetch;window.fetch=async(...args)=>{const r=await window.__fetch(...args);if(String(args[0])!=='/api/state')return r;const body=await r.json();body.timelineHistory.samples=body.timelineHistory.samples.filter(s=>s.stateVersion!==2);return new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json'}})};window.dispatchEvent(new Event('focus'))`);
    await page.waitFor('document.querySelector("#version-diff-summary").textContent.includes("v1 → v3")');
    await page.click('#version-diff-summary');
    assert.match(await page.evaluate('document.querySelector("#version-diff-panel").textContent'),/两端净变化/);
  });
  for(const mode of ['native fullscreen','window fullscreen','narrow layout'])await check(mode+' keeps diff controls and panel usable with keyboard',async()=>{
    const narrow=mode==='narrow layout';
    if(narrow)await page.resize(390,844,true);
    else{await page.resize(1280,720);if(mode==='window fullscreen')await page.evaluate('document.querySelector("#review-workspace").requestFullscreen=undefined');await nativeClick('#graph-fullscreen');await page.waitFor('document.querySelector("#graph-fullscreen").getAttribute("aria-pressed")==="true"');}
    await page.evaluate('document.querySelector("#version-diff-summary").focus()');await page.key('Enter');
    assert.equal(await page.evaluate('document.querySelector("#version-diff-panel").hidden'),false);
    assert.equal(await page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),true);
    await page.type('#version-diff-filter','removed');await page.click(row('nodes:'+removed));
    if(narrow){
      await page.screenshot(join(directory,'version-diff-mobile-controls.png'));
      await page.evaluate('document.querySelector("#version-diff-panel").scrollIntoView({block:"start"})');await settle();
      assert.equal(await page.evaluate('(()=>{const r=document.querySelector("#version-diff-panel").getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1})()'),true);
      assert.equal(await page.evaluate('getComputedStyle(document.querySelector(".version-diff-values")).gridTemplateColumns.split(" ").length'),1);
    }
    await page.screenshot(join(directory,narrow?'version-diff-mobile.png':mode==='window fullscreen'?'version-diff-fullscreen.png':'version-diff-native-fullscreen.png'));
    if(!narrow){await page.key('Escape');await page.waitFor('!document.querySelector(".continuity-fullscreen-host")');}
    await page.resize(1440,1000,false);
  });
  // One canvas 2D hook (public browser API, no production instrument) that records
  // each real stroke's path size (segments + last drawn point) and globalAlpha, with
  // a monotonic timestamp. It is installed AFTER `open()` navigated, because a fresh
  // document drops the per-page hook. Nothing here reads colour to name a relation:
  // a relation is identified by its real painted geometry, never by stroke colour.
  async function installStrokeHook(){
    await page.evaluate(`(()=>{const proto=CanvasRenderingContext2D.prototype;
      if(window.__strokes)window.__strokes.length=0;window.__strokes=window.__strokes||[];
      if(proto.__strokeHook)return;proto.__strokeHook=true;
      let cur={segs:0,fx:null,ly:null};
      const wrap=(name,fn)=>{const orig=proto[name];proto[name]=function(...a){fn.call(this,a);return orig.apply(this,a);};};
      wrap('beginPath',function(){cur={segs:0,fx:null,ly:null};this.__cur=cur;});
      const pt=(c,x,y)=>{if(c){c.segs++;c.ly=y;if(c.fx==null)c.fx=x;}};
      wrap('moveTo',function(a){pt(this.__cur,a[0],a[1]);});
      wrap('lineTo',function(a){pt(this.__cur,a[0],a[1]);});
      wrap('bezierCurveTo',function(a){pt(this.__cur,a[4],a[5]);});
      wrap('stroke',function(){const mini=this.canvas&&this.canvas.classList&&this.canvas.classList.contains('graph-minimap');if(!mini)window.__strokes.push({t:performance.now(),alpha:this.globalAlpha,segs:this.__cur?this.__cur.segs:0,fx:this.__cur?this.__cur.fx:null,ly:this.__cur?this.__cur.ly:null});});
    })()`);
  }
  await check('a real v3→v2 transition reports the same relation ids it paints, and unchanged lines keep normal alpha even mid-motion',async()=>{
    await installStrokeHook();
    // Prep the camera on the Now (v3) tree so the added/removed/changed relations
    // are all inside the real viewport; an off-screen relation cannot be reported.
    await page.click('#graph-fit');await settle();
    // Sample every frame WHILE the transition moves. Each frame records the
    // transition state and the render stats with a timestamp; strokes are tagged
    // with the same clock and bound to a frame by time window, so the ids and the
    // strokes compared belong to the very same painted frame (no cross-frame race).
    const capture=await page.evaluate(`new Promise((resolve)=>{
      const r=document.querySelector('#graph-time-range');r.value='1';r.dispatchEvent(new Event('input',{bubbles:true}));
      const samples=[];let guard=0;
      const step=()=>{
        guard++;
        const t=window.__productContinuityGraph.getSnapshotTransition();
        const st=window.__productContinuityGraph.getRenderStats().edgeTransition;
        samples.push({t:performance.now(),ids:t.edgeIds,st,moving:t.moving,marked:t.marked,exits:t.exits});
        const settledFor=samples.filter((s)=>!s.moving).length;
        if(guard>500||(settledFor>5&&guard>20))resolve({samples,strokes:window.__strokes.slice()});
        else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    })`);
    const {samples,strokes}=capture;
    const moving=samples.filter((s)=>s.moving);
    assert.ok(moving.length>2,'at least a few frames of a real transition ran while entering v2 from v3 (Now→history)');
    // In EVERY moving frame the stats and the transition name the SAME ids — the ids
    // are not a separate count, and the two observables are the same facts.
    for(const s of moving) assert.deepEqual(s.st,s.ids,'in the same frame showSnapshot/transition and getRenderStats().edgeTransition name identical relation ids');
    // All three kinds of comparison relation are really painted, each by its stable
    // edge id: added (only in v2), removed (only in v3), changed (kind changed).
    const seen={added:new Set(),changed:new Set(),removed:new Set()};
    for(const s of moving){s.ids.added.forEach((id)=>seen.added.add(id));s.ids.changed.forEach((id)=>seen.changed.add(id));s.ids.removed.forEach((id)=>seen.removed.add(id));}
    assert.ok(seen.added.has('edge:diff-removed'),'the relation that exists only in v2 is painted and named as added by its edge id');
    assert.ok(seen.changed.has('edge:acceptance-implementation'),'the relation whose kind changed is painted and named as changed by its edge id');
    assert.ok(seen.removed.has('edge:diff-added'),'the relation that exists only in v3 is painted and named as removed by its edge id');
    assert.ok(moving.some((s)=>s.marked>0||s.exits>0),'the same motion carries card change markers / exits');
    // Bind strokes to the frame each moving sample opened: a stroke with timestamp
    // t in (previous sample, this sample] was painted for this frame.
    const pathKey=(s)=>`${s.fx==null?'n':Math.round(s.fx)},${s.ly==null?'n':Math.round(s.ly)},${s.segs}`;
    const windowOf=(s)=>{const i=samples.indexOf(s);const lo=i>0?samples[i-1].t:s.t;const byPath=new Map();for(const st2 of strokes){if(st2.t>lo&&st2.t<=s.t){const k=pathKey(st2);if(!byPath.has(k))byPath.set(k,[]);byPath.get(k).push(st2.alpha);}}return byPath;};
    const mid=samples.filter((s)=>s.moving);
    const wins=mid.map(windowOf);
    const allPaths=new Set();wins.forEach((w)=>[...w.keys()].forEach((k)=>allPaths.add(k)));
    const normal=(a)=>Math.abs(a-1)<1e-6||Math.abs(a-0.2)<1e-6;
    // Classify each path by the frames it was actually painted in. A path may be
    // missing from a given sampled frame (the sampler and the product's own draw
    // rAF interleave at different rates), so a path is judged by its OBSERVED
    // samples: an unchanged line is seen in >=2 frames with a constant normal
    // alpha; a fading line is seen in >=2 frames with a non-normal or changing
    // alpha. Ignoring the occasional missing frame removes the flake without
    // weakening what "unchanged" means (still real geometry, still alpha 1/.2).
    let unchangedPaths=0, fadingPaths=0;
    for(const p of allPaths){
      const observed=wins.map((w)=>w.has(p)?Math.min(...w.get(p)):null).filter((v)=>v!=null);
      if(observed.length<2)continue;
      const staysNormal=observed.every(normal);
      const changes=new Set(observed.map((v)=>v.toFixed(3))).size>1;
      if(staysNormal&&!changes)unchangedPaths+=1;
      else if(!staysNormal||changes)fadingPaths+=1;
    }
    // The added/removed/changed lines really fade MID-MOTION (a non-normal alpha is
    // present while moving), which is exactly what the old "settled only" check
    // could not show. Scan every moving-frame window for any non-normal stroke.
    let anyNonNormal=false;
    for(const w of wins) for(const arr of w.values()) for(const a of arr) if(!normal(a)) anyNonNormal=true;
    assert.ok(anyNonNormal,'some line is mid-fade (non-normal alpha) during the motion, not only once settled');
    // An unchanged line keeps a normal alpha across those same mid-motion frames and
    // its path does not move — proven by real painted geometry, not by colour.
    assert.ok(unchangedPaths>0,`an unchanged line keeps alpha 1/.2 across mid-motion frames (found ${unchangedPaths} stable paths)`);
    assert.ok(fadingPaths>0,`a changed/added/removed line fades across mid-motion frames (found ${fadingPaths} fading paths)`);
    // Settle, then prove the settled canvas puts every relation stroke back to a
    // normal alpha (nothing left mid-fade) along real >=2-point paths.
    await page.waitFor('document.querySelector("#graph-time").dataset.status!=="loading"');
    await page.waitFor('new Promise((resolve,reject)=>{let stable=0,frames=0;const step=()=>{frames++;if(document.querySelector("#graph-viewport").classList.contains("is-snapshot-transitioning"))stable=0;else stable++;if(stable>=6){resolve(true);return;}if(frames>400){reject(new Error("v2 never settled"));return;}requestAnimationFrame(step);};requestAnimationFrame(step);})',20000);await ready();
    await page.evaluate('window.__strokes.length=0');
    await page.click('#graph-zoom-in');await settle();
    const settled=(await page.evaluate('window.__strokes')).filter((s)=>s.segs>=2);
    assert.ok(settled.length>0,'the settled v2 canvas paints relation strokes');
    for(const s of settled) assert.ok(normal(s.alpha),`a settled relation stroke used globalAlpha ${s.alpha}, meaning an unchanged relation was left mid-fade`);
    await page.click('#graph-time-now');await ready();
  });
  await check('on the verified v2 the search matches only its own description',async()=>{
    // Verified v2 snapshot (pair v2 -> v3). Search is measured by the real painted
    // card state: a match is a node that is neither context-dimmed nor an overlay
    // ghost, so comparison labels and dimmed context never count as matches.
    await page.type('#graph-time-range','1');
    await page.waitFor('document.querySelector("#graph-time").dataset.status!=="loading"');await ready();
    const visibleMatches=()=>page.evaluate(`[...document.querySelectorAll("#graph-world .graph-node[data-node-id]")].filter((n)=>!n.classList.contains('is-dim')&&!n.classList.contains('graph-diff-ghost')).map((n)=>n.dataset.nodeId)`);
    const clearSearch=()=>page.evaluate('(()=>{const s=document.querySelector("#search");s.value="";s.dispatchEvent(new Event("input",{bubbles:true}))})()');
    await page.evaluate('document.querySelector("#search").focus()');
    await page.type('#search','v3 description');await settle();
    assert.deepEqual(await visibleMatches(),[],'searching the v3-only description finds nothing on the verified v2 tree');
    await clearSearch();await settle();
    await page.evaluate('document.querySelector("#search").focus()');
    await page.type('#search','v2 description');await settle();
    assert.ok((await visibleMatches()).includes('task:acceptance'),'searching the v2 description matches the task that carries it');
    await clearSearch();await settle();
    // A v3-only scope term is absent on the verified v2 tree.
    await page.evaluate('document.querySelector("#search").focus()');
    await page.type('#search','Scope changed');await settle();
    assert.deepEqual(await visibleMatches(),[],'searching the v3-only claim scope finds nothing on the verified v2 tree');
    await clearSearch();await settle();
    // While v2's own claim scope term matches the real card that owns that claim
    // (commitment:acceptance-content), a term neither its label nor description
    // contains: the historical searchText is the whole projected string, not labels.
    await page.evaluate('document.querySelector("#search").focus()');
    await page.type('#search','zonk legacy scope phrase');await settle();
    const scopeMatches=await visibleMatches();
    assert.deepEqual(scopeMatches,['commitment:acceptance-content'],'the v2 claim-scope phrase matches only the card that owns the claim, proving searchText is the projected string');
    assert.equal(await page.evaluate(`document.querySelector('.graph-node[data-node-id="'+CSS.escape(${q(ACCEPTANCE_NODE)})+'"]').textContent.includes('zonk')`),false,'the matched card does not show the scope term as its own label/description');
    await clearSearch();await settle();
    await page.click('#graph-time-now');await ready();
  });
  await check('a comparison response that arrives during the scrub motion queues its overlay and paints it only after the transition settles',async()=>{
    midMotionRedraw=false;
    // The canvas paints a comparison overlay (a ghost relation diff) only through the
    // graph's own `setComparison`. The neighbour of v2 is v1 — the only version that
    // carries `edge:diff-history-only`, an `edges` removal — so once v2 settles with
    // its comparison the canvas must paint that ghost in #9a4038, and only then.
    //
    // The app's own v3→v2 scrub starts a real snapshot motion; version-diff then
    // loads the v2 endpoint's neighbour (v1, a real GET) and calls `setComparison`
    // WHILE the motion is still running. The graph must QUEUE that overlay, not apply
    // it mid-motion. Nothing here spoofs the app's state: the v1 GET is a real
    // request whose RESPONSE is held (the browser gate, no fabricated body), the
    // overlay is read at the real `setComparison` call, the moving-frame absence of
    // #9a4038 is read from the real frames the app itself drew during the motion, and
    // the queued→settled ordering is read from the real `continuity:snapshot-settled`
    // event.
    await page.click('#graph-fit');await settle();
    // Real canvas hook, frame-based: clearRect starts a frame on the relation canvas;
    // each frame records the real strokes it painted (segments, colour AND alpha) so
    // a LATER read can never see an EARLIER frame's data. The product snapshot motion
    // fades relations by ALPHA, not by colour — a transitioning edge keeps its
    // ordinary hierarchy/cross colour and only its globalAlpha animates — so a frame
    // is never classified by a diff colour. Instead the ids the graph reports as
    // transitioning are stamped onto the frame's OWN completed draw by a follow-up
    // requestAnimationFrame sampler (see below). `arrived` flips only once the target
    // comparison edge reached `setComparison` AND that real call returned, so a frame
    // drawn before the overlay arrived can never claim it did.
    await page.evaluate(`(()=>{const proto=CanvasRenderingContext2D.prototype;if(proto.__qcHook)return;proto.__qcHook=true;
      window.__qc={arrived:false,realReturned:0};window.__qframes=[];window.__qLast=null;window.__qidx=0;
      const cr=proto.clearRect;proto.clearRect=function(...a){const isMain=this.canvas&&this.canvas.id==='graph-edges';
        if(isMain){const t=window.__productContinuityGraph&&window.__productContinuityGraph.getSnapshotTransition?window.__productContinuityGraph.getSnapshotTransition():{moving:false};
          const f={index:window.__qidx++,moving:!!(t&&t.moving),strokes:[],segs:0,arrived:window.__qc.arrived,realReturned:window.__qc.realReturned,paintedIds:[],targetMoving:false};
          window.__qframe=f;window.__qframes.push(f);window.__qLast=f;}
        return cr.apply(this,a);};
      const b=proto.beginPath;proto.beginPath=function(...a){this.__qs=0;return b.apply(this,a);};
      const mv=proto.moveTo;proto.moveTo=function(...a){this.__qs=(this.__qs||0)+1;return mv.apply(this,a);};
      const ln=proto.lineTo;proto.lineTo=function(...a){this.__qs=(this.__qs||0)+1;return ln.apply(this,a);};
      const cv=proto.bezierCurveTo;proto.bezierCurveTo=function(...a){this.__qs=(this.__qs||0)+1;return cv.apply(this,a);};
      const st=proto.stroke;proto.stroke=function(...a){const isMain=this.canvas&&this.canvas.id==='graph-edges';const segs=this.__qs||0;this.__qs=0;
        if(isMain&&window.__qframe&&segs>0){const color=String(this.strokeStyle).toLowerCase();
          if(color!=='#f1f5f9'){window.__qframe.strokes.push({segs,color,alpha:this.globalAlpha});window.__qframe.segs+=segs;}}
        return st.apply(this,a);};
    })()`);
    // Wrap `setComparison` to record, for THIS relation only, the overlay the graph
    // actually received together with the graph's motion/comparison state at that
    // instant: `moving:true` proves the transition was still running, and
    // `comparison:false` proves the viewport had not yet mounted it (queued, not
    // painted). `__qc.arrived` is flipped only AFTER the real call RETURNS, so any
    // frame stamped `arrived:true` was drawn by a draw that happened at or after the
    // overlay was accepted by the graph — never one from before it arrived.
    await page.evaluate(`(()=>{const api=window.__productContinuityGraph;const real=api.setComparison;window.__overlay=null;
      api.setComparison=function(source){let mine=false;try{const vp=document.querySelector('#graph-viewport');
          if(source&&Array.isArray(source.edges)){const medges=source.edges.filter((e)=>e&&(e.id==='edge:diff-history-only'||e.diffRecordId==='edge:diff-history-only')&&e.diffGhost);
            if(medges.length){mine=true;window.__overlay={ids:medges.map((e)=>e.id),diffs:medges.map((e)=>e.diff),moving:api.getSnapshotTransition().moving,comparison:vp.dataset.comparison==='1'};}}
        }catch{}
        const out=real.apply(this,arguments);
        if(mine&&window.__qc){window.__qc.realReturned++;window.__qc.arrived=true;}
        return out;};})()`);
    // Install ONE page-side watcher before the scrub. It arms the real v1 GET gate,
    // keeps the settle probe restricted to THIS v3→v2 transition, and settles the
    // Node-side promise the moment all observations are in — so Node never has to
    // chase the ~220ms motion frame by frame. The v1 read is a REAL request whose
    // RESPONSE is held (`release` resolves it unchanged): nothing is fabricated, the
    // real v2 target paints and the real v1 neighbour is its counterpart.
    await page.evaluate(`(()=>{
      const real=window.fetch;window.__gate={responseReady:false,held:false,released:false};
      window.fetch=async(...args)=>{const url=String(args[0]);
        if(!window.__gateDone&&url.startsWith('/api/snapshot?')&&new URL(url,location.href).searchParams.get('version')==='1'){
          window.__gateDone=true;
          // A REAL request; response is the genuine network result. responseReady
          // means the original response has really arrived, about to be withheld
          // from the app (the app has NOT seen it yet).
          const response=await real(...args);
          window.__gate.responseReady=true;
          // The overlay can only be produced AFTER this promise resolves, so the
          // hold must be released from Node (never after waiting for the overlay).
          window.__gate.held=true;
          await new Promise((resolve)=>{window.__gate.release=resolve;});
          window.__gate.held=false;window.__gate.released=true;return response;}
        return real(...args);};
      const view=document.querySelector('#graph-view');
      window.__settles=[];window.__settleAfter=null;
      view.addEventListener('continuity:snapshot-settled',()=>{
        const moving=!!window.__productContinuityGraph.getSnapshotTransition().moving;
        // Only the settle of THIS v3→v2 transition: still not mounted as comparison
        // and the axis already parked on v2 (not the initial Now paint, not Now).
        const atV2=document.querySelector('#graph-time').dataset.mode==='history'&&document.querySelector('#graph-time').dataset.version==='2';
        window.__settles.push({moving,comparison:document.querySelector('#graph-viewport').dataset.comparison==='1',atV2});
        if(!moving&&atV2&&window.__settleAfter===null)window.__settleAfter={comparison:document.querySelector('#graph-viewport').dataset.comparison==='1'};
      });
    })()`);
    // Scrub Now(v3) -> v2 without awaiting: awaiting the page-side settle promise
    // here would span the motion we must observe. Then poll from Node.
    await page.send('Runtime.evaluate',{expression:`(()=>{const r=document.querySelector('#graph-time-range');r.value='1';r.dispatchEvent(new Event('input',{bubbles:true}));})()`,returnByValue:true});
    // Step 1 — the real v1 GET has arrived from the network and its genuine response
    // is being withheld from the app (the app has NOT seen it yet). Poll this BEFORE
    // any overlay can exist, so the hold is proven to precede the comparison.
    const responseReady=await pollNode('window.__gate.responseReady===true',10000);
    assert.ok(responseReady,'the real v1 neighbour GET reached the page and its genuine response arrived (withheld from the app, not yet applied)');
    const gateAtResponse=await page.evaluate('window.__gate');
    assert.equal(gateAtResponse.responseReady,true,'the gated v1 GET resolved on the real network before it was held');
    assert.equal(gateAtResponse.held,true,'the genuine v1 response was really held on the page (received, not yet handed to the app)');
    assert.equal(gateAtResponse.released,false,'the v1 response was still withheld from the app at this point (held before release)');
    // Step 2 — the graph is genuinely mid-transition while that response is held, so
    // the comparison can only arrive into a running motion.
    const movingAtHold=await page.evaluate('window.__productContinuityGraph.getSnapshotTransition().moving');
    assert.equal(movingAtHold,true,'the scrub motion was still running when the real v1 response had arrived and was held');
    // Step 3 — release the hold now (nothing can be waiting on an overlay first).
    await page.evaluate('window.__gate.release()');
    const releasedOk=await pollNode('window.__gate.released===true',10000);
    assert.ok(releasedOk,'the held v1 response was released to the app');
    const gateAfter=await page.evaluate('window.__gate');
    assert.equal(gateAfter.released,true,'the gate reports the v1 response was released to the app');
    assert.equal(gateAfter.held,false,'the gate no longer holds the v1 response once released');
    // Step 4 — the released real v1 neighbour lets the app call the real
    // `setComparison` with the removed relation while the motion is still moving;
    // the graph queues it (not applied mid-motion).
    const arrived=await pollNode('window.__overlay!==null',10000);
    const overlay=await page.evaluate('window.__overlay');
    assert.ok(arrived&&overlay,'the v2 comparison overlay really reached the graph (setComparison was called for edge:diff-history-only)');
    assert.equal(overlay.moving,true,'the comparison response arrived WHILE the scrub motion was running — the overlay is queued, not applied immediately');
    assert.equal(overlay.comparison,false,'the viewport had NO comparison mounted at arrival, so the overlay could only be queued');
    assert.deepEqual(overlay.ids,['edge:diff-history-only'],'the queued overlay is the removed relation edge:diff-history-only');
    assert.deepEqual(overlay.diffs,['removed'],'the queued overlay is an `edges` removal (painted #9a4038 only once settled)');
    // While the motion is still running, a real redraw must not paint the removed
    // colour: the overlay is queued for after settle. A public zoom control triggers
    // the app's own requestDraw (a genuine production frame). One page-side call arms
    // the frame index, clicks, and then watches via requestAnimationFrame until a NEW
    // frame (index >= arm) is a REAL moving frame: moving, drawn after the overlay
    // arrived and its setComparison returned, with real segments AND the very ids the
    // graph reports as transitioning stamped on by the frame's own post-draw sampler.
    // It resolves itself (found, or a bounded frame budget) — Node never awaits a
    // long-hanging promise.
    const redrawn=await page.evaluate(`new Promise((resolve)=>{
      const api=window.__productContinuityGraph;
      const t0=api.getSnapshotTransition();
      if(!t0.moving){resolve({found:false,reason:'not-moving-at-arm'});return;}
      const armed=(window.__qframes||[]).length;
      const idsOf=(t)=>{const e=t&&t.edgeIds;return e?[...(e.added||[]),...(e.changed||[]),...(e.removed||[])]:[];};
      document.querySelector('#graph-zoom-in').click();
      const limit=90;let frames=0;
      const step=()=>{
        frames++;
        const t=api.getSnapshotTransition();
        const ids=idsOf(t);
        // Stamp the ids onto every frame drawn since the previous sampler tick; a
        // frame whose own draw completed under a moving transition that named edges
        // is a real transition frame (colour-independent: motion fades by alpha).
        for(const f of (window.__qframes||[])) if(!f.stamped&&f.index>=armed&&f.moving&&ids.length){f.paintedIds=ids;f.targetMoving=true;f.stamped=true;}
        const hit=(window.__qframes||[]).find((f)=>f.index>=armed&&f.moving&&f.arrived&&f.realReturned>0&&f.segs>0&&f.paintedIds.length>0);
        if(hit){resolve({found:true,index:hit.index,moving:hit.moving,segs:hit.segs,paintedIds:hit.paintedIds,colors:[...new Set(hit.strokes.map((s)=>s.color))],alphas:[...new Set(hit.strokes.map((s)=>s.alpha))]});return;}
        if(frames>limit||!t.moving){resolve({found:false,reason:frames>limit?'frame-budget':'motion-ended',armed,frames});return;}
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    })`);
    assert.ok(redrawn&&redrawn.found,`a real moving frame with the transition's own ids was drawn after the overlay arrived and setComparison returned (${JSON.stringify(redrawn)})`);
    assert.equal(redrawn.moving,true,'the mid-motion redraw is still a moving frame');
    assert.ok(redrawn.segs>0,'the mid-motion transition frame really paints relation segments');
    assert.ok(redrawn.paintedIds.length>0,'the mid-motion frame is bound to the edge ids the graph reports as transitioning in that frame');
    assert.ok(!redrawn.colors.includes('#9a4038'),'a real redraw during the queued window does NOT paint the removed comparison colour — the overlay is not applied mid-motion');
    midMotionRedraw=true;
    // No moving transition frame (any the app drew) painted the removed colour.
    const movingColors=await page.evaluate(`(()=>{const s=new Set();for(const f of (window.__qframes||[]))if(f&&f.moving)for(const s2 of (f.strokes||[]))s.add(s2.color);return [...s];})()`);
    assert.ok(!movingColors.includes('#9a4038'),'no moving transition frame paints the removed comparison colour');
    // The page-side watcher records the settle of THIS transition; read it before
    // the wait below so the ordering (settle fired while comparison still unmounted)
    // is proven by the page itself, not inferred from a later Node sample.
    const settledOk=await pollNode('window.__settleAfter!==null',20000);
    assert.ok(settledOk,'the transition delivered continuity:snapshot-settled after the queued comparison arrived');
    const settledNow=await page.evaluate('window.__settleAfter');
    assert.equal(settledNow.comparison,false,'when continuity:snapshot-settled fired the comparison was NOT yet repainted (queued → painted only after settle)');
    // Now the settled canvas mounts the comparison: a real draw paints #9a4038.
    await page.waitFor('document.querySelector("#graph-viewport").dataset.comparison==="1"');
    await page.click('#graph-zoom-in');await settle();
    const settledFrame=await page.evaluate(`(()=>{for(let i=(window.__qframes||[]).length-1;i>=0;i--){const f=window.__qframes[i];if(f&&!f.moving)return [...new Set((f.strokes||[]).map((s)=>s.color))];}return [];})()`);
    assert.ok(settledFrame.includes('#9a4038'),'after settling, a real settled canvas frame paints the removed relation in #9a4038');
    await page.click('#graph-time-now');await ready();
  });
  // The full-suite write tripwire, restored from HEAD: EVERY request the whole run
  // made to the service must be a read (GET or HEAD), no matter which check issued
  // it. This is what makes `readOnlyRequests:true` below a measured fact rather than
  // a hardcoded claim, so it must run over the complete event log, not one check.
  const writes=browser.events.filter(e=>e.method==='Network.requestWillBeSent'&&e.params.request.url.startsWith(service.url)&&!['GET','HEAD'].includes(e.params.request.method));
  assert.deepEqual(writes,[],'the whole run issued only GET/HEAD requests to the service; any write would appear here');
  const errors=browser.events.filter(e=>e.method==='Runtime.exceptionThrown');assert.deepEqual(errors,[]);
  for(const file of files)assert.deepEqual(await readFile(file.path),file.bytes);
  const report={syntheticOnly:true,executable,readOnlyRequests:true,stateAndBackupsUnchanged:true,midMotionRedraw,passed:records.filter(r=>r.passed).length,failed:records.filter(r=>!r.passed).length,records};
  await writeFile(join(directory,'version-diff-report.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({report:join(directory,'version-diff-report.json'),passed:report.passed,failed:report.failed},null,2));
  if(report.failed)process.exitCode=1;
} finally {await browser?.close();await service.close();}
