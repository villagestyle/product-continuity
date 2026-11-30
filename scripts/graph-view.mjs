export const graphStyles = `
.shell{max-width:1600px}.top h1{font-family:Bahnschrift,"Segoe UI","Microsoft YaHei",sans-serif;font-size:1.65rem;font-weight:600;letter-spacing:-.035em}.view-controls{display:flex;gap:.3rem;margin-left:auto;padding:.2rem;background:#e5ebe8;border-radius:6px}.view-controls button{border:0;min-height:38px;background:transparent;font-size:.84rem}.view-controls button[aria-pressed=true]{background:var(--surface);box-shadow:0 1px 4px #1d292818}.view-controls[hidden],[hidden]{display:none!important}
.graph-workspace{display:grid;grid-template-columns:minmax(0,1fr) 304px;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:var(--surface)}.graph-workspace--single{grid-template-columns:minmax(0,1fr)}.graph-board{min-width:0}.graph-heading{display:flex;align-items:center;justify-content:space-between;gap:.8rem;padding:.75rem 1rem;background:#fff;border-bottom:1px solid var(--line)}.graph-heading h2{font-size:.93rem;margin:0}.graph-heading p{font-size:.75rem;color:var(--muted);margin:.12rem 0 0}.graph-live{font:.75rem/1.4 Consolas,"Cascadia Code",monospace;color:var(--muted);text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;max-width:min(100%,34ch);flex:1 1 0;min-height:1.4em;width:22ch}
/* Keep the heading's count text from sizing the row; the action cluster may shrink too. */
.graph-live{min-width:0}
.graph-viewport{position:relative;height:610px;overflow:hidden;background-color:#f1f5f9;background-image:radial-gradient(#bdcbd8 .85px,transparent .85px);background-size:20px 20px;touch-action:none;cursor:grab;isolation:isolate}.graph-viewport:focus-visible{outline:3px solid #2949a7;outline-offset:-3px}.graph-viewport.is-panning{cursor:grabbing}.graph-edges,.graph-world{position:absolute;left:0;top:0}.graph-edges{width:100%;height:100%;pointer-events:none}.graph-world{transform-origin:0 0;width:0;height:0}.graph-node{position:absolute;width:224px;height:128px;overflow:visible}.graph-node-select{position:relative;display:flex;flex-direction:column;align-items:stretch;justify-content:space-between;width:100%;height:100%;padding:13px 15px;border:1px solid #bfccd8;border-left:3px solid var(--node-color,#2949a7);border-radius:7px;text-align:left;box-shadow:0 2px 5px #263d5510;background:#fff;cursor:pointer;transition:box-shadow .16s,border-color .16s;overflow:hidden}.graph-node-select:hover{background:#fff;box-shadow:0 4px 14px #24395424;border-color:#8e9fb0}.graph-node-select[aria-pressed=true]{border-color:#2949a7;outline:2px solid #2949a7;outline-offset:3px;background:#fdfdff}.graph-node-select:focus-visible{outline:3px solid #2949a7;outline-offset:4px}.graph-node.is-dim{opacity:.22}.graph-node-progress{display:block;min-height:0;font-size:10px;line-height:1.2;color:#40566a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.graph-node-progress-next{color:#2f4f43}.graph-node-type{display:flex;align-items:center;gap:6px;min-width:0;font-size:11px;line-height:1.2;font-weight:600;letter-spacing:.035em;color:var(--node-color,#2949a7)}.graph-node-delivery{flex:0 1 auto;min-width:0;max-width:128px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border-radius:3px;border:1px solid transparent;padding:1px 5px;font-size:10px;font-weight:600;letter-spacing:0;line-height:1.3}.graph-node-delivery[data-delivery=not_started],.graph-node-delivery[data-delivery=paused],.graph-node-delivery[data-delivery=unknown]{background:#eef1f0;color:#445853;border-color:#c3cdc9}.graph-node-delivery[data-delivery=in_development],.graph-node-delivery[data-delivery=awaiting_release]{background:#e3edf7;color:#1d4d7a;border-color:#bcd2e4}.graph-node-delivery[data-delivery=awaiting_verification],.graph-node-delivery[data-delivery=awaiting_acceptance]{background:#fbf5e6;color:#6d4a10;border-color:#e3cfa4}.graph-node-delivery[data-delivery=completed]{background:#e2efe7;color:#1e5945;border-color:#9cc6b2}.graph-node-delivery[data-needs-review=true]{background:#fbf5e6;color:#6d4a10;border-color:#d9b96a;box-shadow:0 0 0 1px #d9b96a inset}.graph-node-label{font-size:14px;line-height:1.35;font-weight:600;color:#203344;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}.graph-node-meta{display:flex;align-items:center;gap:7px;font-size:11px;line-height:1.3;color:#5a6b7c;padding-right:27px}.graph-node-status{border-radius:3px;background:#edf2f6;padding:3px 5px;max-width:145px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.graph-node-roadmap{border-radius:3px;background:#e8f0f7;color:#315f86;padding:3px 5px;max-width:170px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.graph-node-status[data-status=candidate]{background:#faf1da;color:#805a10}.graph-node-status[data-status=confirmed]{background:#e0f0e8;color:#205c45}.graph-node-status[data-status=observed]{background:#e8eef9;color:#294981}.graph-node-status[data-status=unknown]{background:#fae9e6;color:#9a4038}.graph-branch-toggle{position:absolute;right:3px;bottom:2px;width:44px;height:44px;min-height:44px;padding:0;border:0;background:transparent;color:#486383;font:22px/1 Consolas,monospace;cursor:pointer}.graph-branch-toggle:hover{background:#eaf0f6;border-radius:5px}
.graph-toolbox{display:flex;gap:4px;position:absolute;left:14px;top:14px;z-index:2;padding:4px;background:#fffffff2;border:1px solid #c7d2dd;border-radius:7px;box-shadow:0 2px 7px #2d455512}.graph-toolbox button{min-width:44px;min-height:44px;padding:.35rem .55rem;border:0;font-size:.86rem;background:transparent}.graph-toolbox button:hover{background:#eaf0f6}.graph-toolbox output{min-width:48px;align-self:center;text-align:center;font:.75rem Consolas,monospace;color:#536578}.graph-pan{position:absolute;left:14px;bottom:14px;display:flex;gap:3px;z-index:2;padding:3px;background:#fffffff2;border:1px solid #c7d2dd;border-radius:7px}.graph-pan button{width:44px;min-height:44px;border:0;padding:0;background:transparent;font-size:1rem}.graph-pan button:hover{background:#eaf0f6}.graph-minimap{position:absolute;right:14px;bottom:14px;width:160px;height:94px;border:1px solid #c7d2dd;border-radius:5px;background:#fffffff2;z-index:2;cursor:crosshair}.graph-message{position:absolute;top:85px;left:20px;right:20px;text-align:center;padding:.7rem;background:#fffffff2;border-radius:6px;color:#536578;font-size:.85rem;pointer-events:none}.graph-legend{display:flex;flex-wrap:wrap;gap:.5rem 1.2rem;align-items:center;padding:.65rem 1rem;background:#fff;font-size:.75rem;color:var(--muted);border-top:1px solid var(--line)}.graph-legend label{display:flex;align-items:center;gap:.4rem;cursor:pointer}.graph-legend input{min-height:0;width:16px;height:16px;accent-color:#2949a7}.graph-line-key{display:inline-block;width:24px;vertical-align:middle;border-top:2px solid #607fa8;margin-right:.4rem}.graph-line-key.cross{border-top:2px dashed #8b91aa}.graph-help{flex:1 1 100%;margin:0;line-height:1.5}.graph-inspector{min-width:0;border-left:1px solid var(--line);background:#fff;display:flex;flex-direction:column;max-height:785px;overflow:auto}.graph-inspector>header{padding:.85rem 1rem;border-bottom:1px solid var(--line)}.graph-inspector h2{font-size:.9rem;margin:0}.graph-inspector>header p{font-size:.75rem;color:var(--muted);margin:.15rem 0 0}.graph-inspector-content{padding:1rem}.graph-inspector-content>.node{border:0;padding:0}.graph-inspector-content .node header{display:block}.graph-inspector-content .node header>.badge{margin-top:.5rem}.graph-inspector-content .node h3{font-size:1.06rem;line-height:1.4}.graph-inspector-content .node details{margin-top:1rem;padding-top:.6rem;border-top:1px solid #e1e7ec}.graph-inspector-content .node details summary{font-weight:600;color:#35557b}.graph-inspector-content .node details li{font-size:.8rem;overflow-wrap:anywhere}.graph-inspector-content .node .badge{max-width:100%}.graph-inspector-content .node-id{font:11px/1.5 Consolas,monospace}.graph-snapshot-note{font-size:.75rem;line-height:1.6;color:var(--muted);padding:.8rem 1rem;border-top:1px solid var(--line);margin-top:auto}.graph-supplement{margin-top:.8rem;padding:.75rem 1rem;border:1px solid var(--line);border-radius:6px;background:#fff}.graph-supplement>summary{font-size:.86rem;color:var(--ink)}.graph-observations{display:grid;grid-template-columns:1fr 1fr;gap:1.5rem;margin-top:.75rem;font-size:.82rem}.graph-observations h2{font-size:.9rem;margin:.4rem 0}.graph-observations ul{padding-left:1.1rem}.graph-observations p{margin:.4rem 0}.graph-layout-warning{color:var(--amber);font-size:.75rem;margin:0;padding:.4rem 1rem;background:var(--amber-soft)}
@media(max-width:1000px){.graph-workspace{grid-template-columns:minmax(0,1fr)}.graph-viewport{height:520px}.graph-inspector{border-left:0;border-top:1px solid var(--line);max-height:340px}.graph-minimap{width:134px;height:84px}.graph-toolbox{left:8px;top:8px;gap:0}.graph-toolbox button{padding:.3rem}}@media(max-width:760px){.graph-workspace{grid-template-columns:minmax(0,1fr)}.graph-inspector{border-left:0;border-top:1px solid var(--line);max-height:400px}.graph-inspector-content{display:block}.graph-viewport{height:440px}.view-controls{margin-left:0}.graph-inspector-content .node header{display:flex}.graph-observations{grid-template-columns:1fr;gap:.5rem}.graph-help{display:none}.graph-minimap{width:116px;height:78px}.graph-pan{gap:0;left:8px;bottom:8px}.graph-pan button{width:40px}.graph-heading{flex-wrap:wrap;padding:.65rem}.graph-heading>div:first-child{flex:1 1 100%}.graph-heading-actions{width:100%;justify-content:flex-start}.graph-live{flex:1 1 100%;text-align:left;font-size:.68rem}.graph-toolbox{max-width:calc(100% - 16px);flex-wrap:wrap}.graph-toolbox button{font-size:.78rem;min-width:40px}.graph-toolbox output{min-width:42px}}@media(prefers-reduced-motion:reduce){.graph-node-select{transition:none}}
/* Snapshot identity strip: the request reading and the displayed version fact.
   It is a status *surface*, not a layout: it never takes part in document flow
   (absolutely positioned, no box reserved for it), so revealing it cannot move
   the canvas, the axis or the legend. It is not a live region either — the
   announcement already lives in the axis note and the graph live count, both
   present before any read — so it is marked aria-hidden in the markup. */
.graph-snapshot-status{position:absolute;width:1px;height:1px;padding:0;margin:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}
.graph-snapshot-status[hidden]{display:none}
.graph-snapshot-status b{font-weight:600;color:#1d3448}.graph-snapshot-status .graph-snapshot-current{color:#1e5945}.graph-snapshot-status .graph-snapshot-history{color:#1d4d7a}.graph-snapshot-status .graph-snapshot-none{color:#85352c}.graph-snapshot-request{color:#6d4a10}
.graph-snapshot-loading{position:absolute;z-index:3;left:14px;right:14px;top:50%;transform:translateY(-50%);width:max-content;max-width:calc(100% - 28px);margin:0;padding:.5rem .7rem;border:1px solid #9db4c5;border-radius:6px;background:#fffffff2;color:#263f55;font-size:.8rem;line-height:1.5;pointer-events:none}
.graph-snapshot-loading[hidden]{display:none}
/* While verifying, the previous verified graph stays as a gently dimmed, inert
   backdrop. The time axis stays live. The dim is delayed a short beat so a fast
   read never flashes the whole canvas (and it is cancelled if the read settles
   first); it is a mild opacity only — never a full-layer filter, which would
   force a repaint of every card and edge. */
.graph-viewport.is-snapshot-loading{cursor:progress}
.graph-viewport.is-snapshot-loading-dim :is(#graph-world,.graph-edges,.graph-minimap){opacity:.72;transition:opacity 160ms ease-out}
@media(prefers-reduced-motion:reduce){.graph-viewport.is-snapshot-loading-dim :is(#graph-world,.graph-edges,.graph-minimap){transition:none}}
/* The central plate is drawn on the same short beat as the dim: a fast read
   settles before either is painted, so it never covers the graph. is-awaiting
   holds it invisible while the hidden attribute still reports the semantic
   loading state; is-fading lets it dissolve on exit instead of vanishing under
   a new tree. */
.graph-snapshot-loading.is-awaiting{opacity:0;visibility:hidden}
.graph-snapshot-loading.is-fading{opacity:0;transition:opacity 160ms ease-out}
@media(prefers-reduced-motion:reduce){.graph-snapshot-loading.is-fading{transition:none}}
.graph-viewport.is-snapshot-transitioning .graph-node:not([data-transition-kind]):not(.graph-node-exit) :is(.graph-node-select,.graph-diff-badge){transition:none}
.graph-world{z-index:1}
.graph-node[data-transition-kind=added]{animation:graph-card-enter var(--graph-scrub-duration,200ms) ease-out both}
.graph-node[data-transition-kind=changed] .graph-node-select{animation:graph-card-change var(--graph-scrub-duration,200ms) ease-out both}
.graph-node-exit{position:absolute;left:0;top:0;z-index:1;width:224px;height:128px;pointer-events:none;animation:graph-card-exit var(--graph-scrub-duration,200ms) ease-out both}
.graph-node-exit.is-dim{opacity:.22}
@keyframes graph-card-enter{from{opacity:0}}@keyframes graph-card-exit{to{opacity:0}}@keyframes graph-card-change{from{box-shadow:0 0 0 3px #b7832877}}
@media(prefers-reduced-motion:reduce){.graph-node[data-transition-kind],.graph-node[data-transition-kind] .graph-node-select{animation:none}.graph-node-exit{display:none}}
.graph-viewport,.graph-viewport *{-webkit-user-select:none;user-select:none;-webkit-user-drag:none}.graph-node-select{cursor:grab}.graph-viewport.is-panning,.graph-viewport.is-panning *{cursor:grabbing!important}
/* Selection is blocked outside the viewport only while a graph gesture owns it. */
html.continuity-graph-gesture,html.continuity-graph-gesture *{-webkit-user-select:none!important;user-select:none!important}
/* Fullscreen keeps the existing inspector/review region, without cloning DOM or drafts. */
.graph-heading-actions{display:flex;align-items:center;gap:.7rem;flex:1 1 0;min-width:0;flex-wrap:nowrap;justify-content:flex-end}.graph-fullscreen{display:inline-flex;align-items:center;justify-content:center;gap:.4rem;min-width:44px;min-height:44px;white-space:nowrap}.graph-fullscreen svg{width:1rem;height:1rem;flex-shrink:0}.graph-fullscreen-status{position:absolute;width:1px;height:1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.graph-fullscreen-status[data-mode=window]{position:static;width:auto;height:auto;clip-path:none;white-space:normal;flex-shrink:0;margin:0;padding:.35rem 1rem;background:var(--blue-soft,#e8f0f7);color:var(--blue,#315f86);font-size:.75rem}
html.continuity-graph-fullscreen,html.continuity-graph-fullscreen body{overflow:hidden}
.continuity-fullscreen-host{position:fixed!important;inset:0!important;z-index:1000;width:100%!important;height:100vh;height:100dvh;max-width:none!important;max-height:none!important;margin:0!important;padding:0 .7rem!important;box-sizing:border-box;overflow:auto;background:var(--paper,var(--surface,#fff));color:var(--ink,#1d2928)}.continuity-fullscreen-host .graph-legend{display:none}
.continuity-fullscreen-host::backdrop{background:var(--paper,var(--surface,#fff))}
.continuity-fullscreen-host#graph-view{display:flex;flex-direction:column}.continuity-fullscreen-host #graph-view{min-width:0;min-height:0;height:100%}
.continuity-fullscreen-host .graph-workspace{height:100%;min-height:0}.continuity-fullscreen-host .graph-board{display:flex;flex-direction:column;min-height:0}.continuity-fullscreen-host .graph-viewport{flex:1;min-height:160px;height:auto}.continuity-fullscreen-host .graph-heading,.continuity-fullscreen-host .graph-legend,.continuity-fullscreen-host .graph-layout-warning{flex-shrink:0}.continuity-fullscreen-host .graph-inspector{min-height:0;max-height:none}
.continuity-fullscreen-host.review-layout{align-items:stretch;grid-template-rows:minmax(0,1fr)}.continuity-fullscreen-host .review-main{display:block;min-height:0}.continuity-fullscreen-host .review-main>.directory{display:none}.continuity-fullscreen-host .review-panel{position:relative;top:auto;max-height:none;height:100%;min-height:0}
@media(max-width:1100px){.continuity-fullscreen-host.review-layout{grid-template-columns:minmax(0,1fr) minmax(300px,36%)}}
@media(max-width:1000px){.continuity-fullscreen-host .graph-workspace:not(.graph-workspace--single){grid-template-columns:minmax(0,1fr) 280px}.continuity-fullscreen-host .graph-inspector{border-top:0;border-left:1px solid var(--line)}}
@media(max-width:760px){.graph-heading-actions{gap:.4rem}.graph-fullscreen{font-size:.8rem}.continuity-fullscreen-host{padding:0 .4rem!important}.continuity-fullscreen-host.review-layout{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(260px,1fr) minmax(180px,.7fr)}.continuity-fullscreen-host .graph-workspace:not(.graph-workspace--single){grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(240px,1fr) minmax(140px,.5fr)}.continuity-fullscreen-host .graph-inspector{border-left:0;border-top:1px solid var(--line)}.continuity-fullscreen-host .graph-legend{padding:.4rem .6rem}}
.graph-filters{display:flex;flex-wrap:wrap;gap:.35rem .65rem;align-items:center;padding:.4rem .65rem;background:#fbfdfc;border-bottom:1px solid var(--line);font-size:.74rem;color:var(--muted)}.graph-filters label{display:flex;align-items:center;gap:.3rem}.graph-filters input,.graph-filters select{min-height:2rem;height:2rem;padding:.1rem .35rem;font-size:.74rem;border:1px solid #b8c6d0;border-radius:4px;background:#fff;color:var(--ink);max-width:12rem}.graph-filters input[type=search]{width:11rem}.graph-filters button{min-height:2rem;padding:.1rem .5rem;font-size:.74rem}
.graph-arrange-panel{display:flex;flex-wrap:wrap;align-items:center;gap:.35rem .6rem;padding:.35rem .65rem;background:#f4f8fb;border-bottom:1px solid var(--line);font-size:.72rem;color:#536578}.graph-arrange-panel p{margin:0}.graph-arrange-panel button{min-height:2rem;padding:.1rem .45rem;font-size:.72rem}.graph-arrange-actions{display:flex;gap:.3rem}.graph-arrange-panel .graph-group-form{display:flex;flex-wrap:wrap;align-items:center;gap:.3rem;flex-basis:100%}.graph-arrange-panel .graph-group-form label{display:flex;align-items:center;gap:.3rem}.graph-arrange-panel input{min-height:2rem;height:2rem;font-size:.72rem;padding:.1rem .35rem;width:10rem;max-width:45vw}
.graph-node{z-index:1}.graph-node.is-multi .graph-node-select{outline:2px dashed #2949a7;outline-offset:3px;box-shadow:0 0 0 5px #2949a71a}.graph-viewport.is-arranging .graph-node-select{cursor:move}
.graph-group{position:absolute;z-index:0;border:1px solid #aebfce;border-radius:12px;background:#e8f0f74d;box-shadow:inset 0 0 0 1px #ffffffb3;pointer-events:none}.graph-group.is-collapsed{overflow:hidden;background:#e8f0f799}.graph-group-head{position:absolute;left:-1px;top:-1px;display:flex;align-items:center;gap:.3rem;max-width:calc(100% + 2px);padding:.12rem .35rem;background:#fff;border:1px solid #aebfce;border-radius:11px 11px 3px 0;pointer-events:auto;cursor:grab;font-size:12px;color:#334a5e;user-select:none}.graph-group-head:active{cursor:grabbing}.graph-group-label{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:12rem}.graph-group-count{font-size:.68rem;color:#6b7c8b;background:#eef3f7;border-radius:3px;padding:0 .25rem}.graph-group-toggle,.graph-group-remove{min-height:1.4rem;min-width:1.4rem;height:1.4rem;padding:0;border:0;background:transparent;font-size:.8rem;line-height:1;color:#536578}.graph-group-toggle:hover,.graph-group-remove:hover{background:#eaf0f6;color:#1d2928}.graph-group-remove{font-size:1rem}
@media(max-width:760px){.graph-filters input[type=search]{width:8rem}.graph-filters{font-size:.7rem}.graph-arrange-panel p{display:none}}
.graph-node-type{padding-right:36px}
.graph-node-label{margin-right:36px}
.graph-node-details{position:absolute;z-index:2;right:6px;top:6px;display:grid;place-items:center;width:44px;height:44px;min-width:44px;min-height:44px;padding:0;border:1px solid #c7d2dd;border-radius:4px;background:var(--surface,#fff);color:#2949a7;font-size:.68rem;line-height:1.2;cursor:pointer}
.graph-node-details:hover{background:#eaf0f6}
.graph-node-details:focus-visible{outline:3px solid #2949a7;outline-offset:2px}
.graph-node-dialog{width:min(640px,calc(100vw - 32px));max-width:none;max-height:calc(100dvh - 32px);padding:0;border:1px solid var(--line,#aebcb6);border-radius:7px;background:var(--surface,#fff);color:var(--ink,#1d2928);box-shadow:0 18px 56px #14242c55;overflow:hidden}
.graph-node-dialog::backdrop{background:#13242b88}
.graph-node-dialog-inner{display:flex;flex-direction:column;max-height:calc(100dvh - 34px)}
.graph-node-dialog-head{display:flex;flex-shrink:0;align-items:flex-start;justify-content:space-between;gap:1rem;padding:1rem 1.1rem;border-bottom:1px solid var(--line,#d8e0dc)}
.graph-node-dialog-head h2{margin:0;font-size:1.15rem;overflow-wrap:anywhere}
.graph-node-dialog-head p{margin:.2rem 0 0;color:var(--muted,#5d6d69);font-size:.8rem}
.graph-node-dialog-close{flex:0 0 44px;width:44px;min-width:44px;min-height:44px;padding:0;font-size:1.2rem;line-height:1}
.graph-node-dialog-content{min-height:0;overflow:auto;padding:.9rem 1.1rem 1.1rem;overscroll-behavior:contain;touch-action:pan-y}
.graph-node-dialog-content section+section{margin-top:1rem;padding-top:.8rem;border-top:1px solid var(--line,#d8e0dc)}
.graph-node-dialog-content h3{margin:0 0 .4rem;font-size:.82rem;color:var(--muted,#536578)}
.graph-node-dialog-content p{margin:.25rem 0;white-space:pre-wrap;overflow-wrap:anywhere}
.graph-node-dialog-meta{display:flex;flex-wrap:wrap;gap:.35rem;margin-bottom:.8rem}
.graph-node-dialog-meta span{padding:.15rem .4rem;border:1px solid var(--line,#d8e0dc);border-radius:3px;font-size:.72rem}
.graph-node-dialog-relations{display:grid;gap:.4rem;margin:0;padding:0;list-style:none}
.graph-node-dialog-relations li{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:start;gap:.5rem;padding:.45rem 0;border-bottom:1px solid var(--line,#e6ebe8);font-size:.82rem}
.graph-node-dialog-relations li:last-child{border-bottom:0}
.graph-node-dialog-relations .relation-kind{color:var(--muted,#5d6d69)}
.graph-node-dialog-relations .relation-node{overflow-wrap:anywhere;font-weight:600}
@media(max-width:480px){.graph-node-dialog{width:calc(100vw - 16px);max-height:calc(100dvh - 16px)}.graph-node-dialog-inner{max-height:calc(100dvh - 18px)}.graph-node-dialog-head{padding:.8rem}.graph-node-dialog-content{padding:.75rem .8rem}.graph-node-dialog-relations li{grid-template-columns:1fr;gap:.1rem}}
.graph-node{content-visibility:auto;contain-intrinsic-size:224px 128px}
/* A compared card is always rendered: its badge, diff border and comparison-only
   controls are exactly the content the reader asked to see, so it never waits
   for a scroll cull. */
.graph-node[data-diff],.graph-diff-ghost,.graph-viewport[data-comparison] .graph-node{content-visibility:visible}
.graph-node-folded{position:absolute;left:14px;bottom:7px;max-width:155px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:11px;color:#536578;pointer-events:none}
.graph-node:has(.graph-node-folded) .graph-node-meta{padding-right:30px;margin-bottom:17px}
.graph-viewport[data-detail=compact] .graph-node-progress,.graph-viewport[data-detail=compact] .graph-node-delivery,.graph-viewport[data-detail=compact] .graph-node-roadmap,.graph-viewport[data-detail=compact] .graph-node-meta{display:none}
.graph-viewport[data-detail=compact] .graph-node-select{display:grid;grid-template-rows:18px 48px;align-content:space-between;padding:12px 14px 30px}
.graph-viewport[data-detail=compact] .graph-node-type{font-size:15px}
.graph-viewport[data-detail=compact] .graph-node-label{margin-right:0;font-size:20px;line-height:1.2;-webkit-line-clamp:2}
.graph-viewport[data-detail=compact] .graph-node-folded{font-size:16px;line-height:1.2;bottom:7px}
.graph-viewport[data-detail=overview] .graph-node-type,.graph-viewport[data-detail=overview] .graph-node-meta,.graph-viewport[data-detail=overview] .graph-node-progress{display:none}
.graph-viewport[data-detail=overview] .graph-node-select{justify-content:center;box-shadow:none}
.graph-viewport[data-detail=overview] .graph-node-label{margin-right:0;flex-shrink:0;font-size:26px;line-height:1.2;-webkit-line-clamp:2}
.graph-viewport[data-detail=overview] .graph-node-folded{font-size:18px;bottom:5px}
.graph-viewport[data-detail=overview] .graph-node:has(.graph-node-folded) .graph-node-select{padding-bottom:32px}
.graph-viewport[data-detail=overview] .graph-node-details{opacity:0}
.graph-viewport[data-detail=overview] .graph-node:hover .graph-node-details,.graph-viewport[data-detail=overview] .graph-node:focus-within .graph-node-details{opacity:1}
.graph-diff-ghost{position:absolute;width:224px;height:128px;z-index:1}.graph-diff-ghost .graph-node-select{border:2px dashed var(--red,#9a4038);background:var(--red-soft,#f7e9e6)}.graph-node[data-diff=added] .graph-node-select{border:2px solid var(--green,#246b54);background:#f5fbf7}.graph-node[data-diff=changed] .graph-node-select{border-left:5px solid var(--amber,#855c12)}.graph-node[data-diff=removed] .graph-node-select{border:2px dashed var(--red,#9a4038)}.graph-diff-badge{position:absolute;top:-15px;left:8px;z-index:3;max-width:208px;padding:2px 6px;border:1px solid var(--line);border-radius:4px;background:var(--amber-soft,#f7f0dc);color:var(--amber,#855c12);font-size:12px;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}.graph-diff-badge[data-kind=added]{background:var(--green-soft,#e5f1ea);color:var(--green,#246b54)}.graph-diff-badge[data-kind=removed]{background:var(--red-soft,#f7e9e6);color:var(--red,#9a4038)}.graph-viewport[data-comparison-only="1"] .graph-node.is-diff-context:not(.is-dim){opacity:.55}.graph-diff-ghost.is-dim{opacity:.22}.graph-viewport[data-detail=compact] .graph-diff-badge{font-size:16px;top:-20px}.graph-viewport[data-detail=overview] .graph-diff-badge{font-size:20px;top:-25px}.graph-diff-folded{color:var(--amber,#855c12);font-weight:600}.graph-node[data-diff] .graph-node-folded{font-size:11px}.graph-diff-key{position:absolute;right:12px;top:80px;max-width:220px;z-index:2;padding:.35rem .5rem;background:var(--surface,#fff);border:1px solid var(--line);border-radius:4px;font-size:.72rem;color:var(--muted);pointer-events:none}
`;

export function renderGraphShell(labels, options = {}) {
  const g = labels.graph;
  const showInspector = options.inspector !== false;
  const showArrange = options.arrange === true;
  const showFilters = options.filters === true;
  // Only trusted, already escaped renderer markup belongs in this optional dock.
  const timeline = options.timeline === true && typeof options.timelineContent === 'string' ? options.timelineContent : '';
  const filterBar = showFilters ? `<div class="graph-filters" role="search" aria-label="${g.search}">
    <label>${g.search}<input id="search" type="search" placeholder="${g.searchPlaceholder}" autocomplete="off"></label>
    <label>${g.statusField}<select id="status"><option value="">${g.allStatuses}</option>${Object.entries(g.statuses).map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></label>
    <label>${g.nodeType}<select id="kind"><option value="">${g.allNodeTypes}</option>${Object.entries(g.kinds).map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></label>
    <button type="button" id="reset">${g.resetFilters}</button>
  </div>` : '';
  const arrangePanel = showArrange ? `<div class="graph-arrange-panel" id="graph-arrange-panel" hidden>
      <p>${g.arrangeHint}</p>
      <div class="graph-arrange-actions"><button type="button" id="graph-group" disabled>${g.group}</button><button type="button" id="graph-reset-layout" hidden>${g.resetLayout}</button></div>
      <div class="graph-group-form" id="graph-group-form" hidden><label>${g.groupName}<input id="graph-group-name" maxlength="40" autocomplete="off"></label><button type="button" id="graph-group-create">${g.groupCreate}</button><button type="button" id="graph-group-cancel">${g.groupCancel}</button></div>
    </div>` : '';
  return `<section id="graph-view" hidden aria-label="${g.title}">
    <div class="graph-workspace${showInspector ? '' : ' graph-workspace--single'}">
      <div class="graph-board${timeline ? ' graph-board--timeline' : ''}">
        <header class="graph-heading"><div><h2>${g.title}</h2><p>${g.readOnly}</p></div><div class="graph-heading-actions"><output class="graph-live" id="graph-live" aria-live="polite"></output>${options.roadmap === true ? '<button type="button" id="graph-roadmap" class="graph-fullscreen" aria-controls="roadmap-panel">功能规划</button>' : ''}${options.timeline === true ? `<button type="button" id="graph-timeline" class="graph-fullscreen" aria-controls="product-timeline" aria-expanded="false" hidden>${g.timeline}</button>` : ''}<button type="button" id="graph-fullscreen" class="graph-fullscreen" aria-label="${g.fullscreen}" aria-pressed="false" title="${g.fullscreen}" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/></svg><span>${g.fullscreen}</span></button></div></header>
        <p id="graph-fullscreen-status" class="graph-fullscreen-status" role="status" aria-live="polite"></p>
        ${filterBar}
        ${timeline ? '<div class="graph-stage">' : ''}
        <p class="graph-snapshot-status" id="graph-snapshot-status" aria-hidden="true" hidden></p>
        ${arrangePanel}
        <div class="graph-viewport" id="graph-viewport" tabindex="0" role="region" aria-label="${g.navigation}" aria-describedby="graph-help">
          <canvas id="graph-edges" class="graph-edges" aria-hidden="true"></canvas><div id="graph-world" class="graph-world"></div>
          <div class="graph-toolbox" aria-label="${g.zoomTools}"><button type="button" id="graph-zoom-out" aria-label="${g.zoomOut}" title="${g.zoomOut}">−</button><output id="graph-zoom" aria-label="${g.zoomLevel}">100%</output><button type="button" id="graph-zoom-in" aria-label="${g.zoomIn}" title="${g.zoomIn}">+</button><button type="button" id="graph-fit">${g.fit}</button><button type="button" id="graph-actual">1:1</button><button type="button" id="graph-overview">${g.overview ?? '分层总览'}</button><button type="button" id="graph-expand">${g.expandAll}</button>${showArrange ? `<button type="button" id="graph-arrange" aria-pressed="false" title="${g.arrangeHint}">${g.arrange}</button><button type="button" id="graph-focus" aria-pressed="false" disabled>${g.focus}</button>` : ''}</div>
          <p class="graph-snapshot-loading" id="graph-snapshot-loading" role="status" aria-live="polite" hidden></p>
          <div class="graph-pan" aria-label="${g.panTools}">${['left', 'up', 'down', 'right'].map((direction, index) => `<button type="button" data-pan="${direction}" aria-label="${g.pan[index]}" title="${g.pan[index]}">${['←', '↑', '↓', '→'][index]}</button>`).join('')}</div>
          <canvas id="graph-minimap" class="graph-minimap" role="img" aria-label="${g.minimap}"></canvas><p class="graph-message" id="graph-message" hidden></p>
        </div>
        ${timeline ? `${timeline}</div>` : ''}
        <footer class="graph-legend"><span><i class="graph-line-key"></i>${g.hierarchy}</span><label><input type="checkbox" id="graph-cross" aria-label="${g.crossLinks}" checked><i class="graph-line-key cross"></i>${g.crossLinks}</label><p class="graph-help" id="graph-help">${g.help}</p></footer>
        <p id="graph-layout-warning" class="graph-layout-warning" hidden>${g.layoutWarning}</p>
      </div>
      ${showInspector ? `<aside class="graph-inspector" aria-label="${g.details}"><header><h2>${g.details}</h2><p>${g.selectHint}</p></header><div class="graph-inspector-content" id="graph-inspector-content"></div><p class="graph-snapshot-note">${g.snapshotNote}</p></aside>` : ''}
    </div>
    <dialog id="graph-node-dialog" class="graph-node-dialog" aria-labelledby="graph-node-dialog-title"><div class="graph-node-dialog-inner"><header class="graph-node-dialog-head"><div><h2 id="graph-node-dialog-title"></h2><p id="graph-node-dialog-subtitle"></p></div><button type="button" class="graph-node-dialog-close" id="graph-node-dialog-close" aria-label="${g.closeDetails}">×</button></header><div class="graph-node-dialog-content" id="graph-node-dialog-content" tabindex="0" role="region" aria-labelledby="graph-node-dialog-title"></div></div></dialog>
  </section>`;
}

// Inlined into the standalone page. Only already-escaped server-rendered cards
// are cloned; graph data is assigned with textContent, never innerHTML.
export function initializeGraph(data, buildLayout, hooks = {}) {
  const ui = data.labels;
  const viewport = document.querySelector('#graph-viewport');
  const world = document.querySelector('#graph-world');
  const canvas = document.querySelector('#graph-edges');
  const minimap = document.querySelector('#graph-minimap');
  const context = canvas?.getContext('2d');
  const miniContext = minimap?.getContext('2d');
  if (!context || !miniContext) return;
  const nodeDialog = document.querySelector('#graph-node-dialog');
  const nodeDialogTitle = document.querySelector('#graph-node-dialog-title');
  const nodeDialogSubtitle = document.querySelector('#graph-node-dialog-subtitle');
  const nodeDialogContent = document.querySelector('#graph-node-dialog-content');
  const nodeDialogClose = document.querySelector('#graph-node-dialog-close');
  let nodeDialogOpener = null;
  let sourceById = new Map(data.nodes.map((node) => [node.id, node]));
  let sourceByAnchor = new Map(data.nodes.filter((node) => node.anchor).map((node) => [node.anchor, node.id]));
  const nodeElements = new Map();
  const cardContents = new WeakMap();
  const collapsed = new Set();
  const hasInspector = Boolean(document.querySelector('#graph-inspector-content'));
  const search = document.querySelector('#search');
  const status = document.querySelector('#status');
  const kind = document.querySelector('#kind');
  const hasFilters = Boolean(search && status && kind);
  const live = document.querySelector('#graph-live');
  const diffKey = document.querySelector('#graph-diff-key');
  const crossLinks = document.querySelector('#graph-cross');
  const defaultCrossLinks = crossLinks ? crossLinks.checked : true;
  let hierarchy;
  let descendants;
  let filterCollapsed = null;
  // Index a *layout* (buildLayout output), never a raw graph: callers hand over
  // `buildLayout(graph.nodes, graph.edges)` or `indexLayout(graph).full`.
  function indexHierarchy(full) {
    // A raw graph is not a layout: index it from its own nodes/edges instead of
    // reading `parentId` off records that never had one.
    const source = full && Array.isArray(full.nodes) ? full : buildLayout([], []);
    hierarchy = new Map(source.nodes.map((node) => [node.id, node]));
    descendants = new Map(source.nodes.map((node) => [node.id, 0]));
    for (const node of [...source.nodes].reverse()) {
      if (node.parentId != null) descendants.set(node.parentId, (descendants.get(node.parentId) || 0) + 1 + (descendants.get(node.id) || 0));
    }
  }
  // Hierarchy of one graph, from its own nodes/edges. Never reads `data`: an
  // exact snapshot's hierarchy must not depend on whatever overlay is on screen.
  function indexLayout(graph) {
    const full = buildLayout(graph.nodes, graph.edges);
    const nextHierarchy = new Map(full.nodes.map((node) => [node.id, node]));
    const nextDescendants = new Map(full.nodes.map((node) => [node.id, 0]));
    for (const node of [...full.nodes].reverse()) {
      if (node.parentId !== null) nextDescendants.set(node.parentId, (nextDescendants.get(node.parentId) || 0) + 1 + (nextDescendants.get(node.id) || 0));
    }
    return { full, hierarchy:nextHierarchy, descendants:nextDescendants };
  }
  // The exact snapshot: its real cards keep their own diff annotations, so a
  // badge or relation colour reads from the real record and never from a
  // stripped overlay copy. Ghosts are never part of an exact snapshot; the
  // comparison's relation annotations are applied by `displayGraph`, not here.
  function cleanSnapshotData(graph) {
    const nodes = Array.isArray(graph?.nodes) ? graph.nodes : [];
    const edges = Array.isArray(graph?.edges) ? graph.edges : [];
    return {
      labels: graph?.labels || data?.labels || {},
      nodes: nodes.filter((node) => !node?.diffGhost).map((node) => ({ ...node, diffGhost: false })),
      edges: edges.filter((edge) => !edge?.diffGhost).map((edge) => ({ ...edge, diffGhost: false })),
    };
  }
  function canonical(value) {
    return JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]])) : item);
  }
  function samePoint(a, b) {
    return Boolean(a && b) && Math.abs(a.x - b.x) < .01 && Math.abs(a.y - b.y) < .01;
  }
  // The visible face of one card: the fields `rebuild` actually paints into the
  // card (`signature` below mirrors this list). A change is judged on this face
  // only — never on search text, description, source, relations or layout-derived
  // metadata. That is why editing one card's title cannot re-mark every neighbour
  // whose projected `searchText` merely gained a relation label.
  function cardFace(node) {
    return [
      node?.label, node?.kind, node?.kindLabel, node?.status, node?.statusLabel,
      node?.roadmapLabel, node?.progressLine, node?.progressNext, node?.progressDetail,
      node?.delivery, node?.diff?.kind, node?.diff?.label, node?.diffGhostLabel,
    ];
  }
  // A card keeps its identity when its own painted face did not change; the
  // layout may move it, which is reconciled separately by position. Fold counts
  // and child counts are re-derived every rebuild and are not a face change.
  function sameCard(left, right) {
    return canonical(cardFace(left)) === canonical(cardFace(right));
  }
  function sameView(left, right) {
    return Boolean(left && right) && canonical(left) === canonical(right);
  }
  function collapseOverview() {
    collapsed.clear();
    for (const node of hierarchy.values()) {
      if (node.childCount && (sourceById.get(node.id)?.kind === 'user_task' || node.depth >= 2)) collapsed.add(node.id);
    }
  }
  let fullBaseLayout = buildLayout(data.nodes, data.edges);
  indexHierarchy(fullBaseLayout);
  if (data.nodes.length > 18) collapseOverview();
  const listView = document.querySelector('#list-view');
  const graphView = document.querySelector('#graph-view');
  const fullscreenButton = document.querySelector('#graph-fullscreen');
  // The live host contains both graph and the existing non-modal review panel.
  const fullscreenHost = graphView.closest('[data-graph-fullscreen-host]') || graphView;
  const fullscreenStatus = document.querySelector('#graph-fullscreen-status');
  // The review page docks the timeline under the canvas; size that dock to the
  // first screen after the review header, filters and arrange bar, so the pan
  // controls and minimap never sit below the fold on common laptop heights.
  // The dock's own strip stays inside the stage: only the canvas needs to fit
  // the first screen, otherwise the dock strip would steal height from it.
  const graphStage = document.querySelector('.graph-stage');
  const stageChrome = [document.querySelector('#review-header'), document.querySelector('.graph-heading'), document.querySelector('.graph-filters')].filter(Boolean);
  const stageTime = document.querySelector('#graph-time');
  const stageTimeline = document.querySelector('#product-timeline');
  let closedTimelineHeight = 0;
  function stageDockHeight() {
    if (stageTimeline) {
      if (!stageTimeline.open) closedTimelineHeight = stageTimeline.offsetHeight;
      if (!closedTimelineHeight) {
        const summary = stageTimeline.querySelector('summary');
        closedTimelineHeight = (summary?.offsetHeight || 0) + 1;
      }
    }
    // The dock strip below the canvas. The axis is always shown; the event review
    // keeps only its closed header while a historical tree is on screen, so the
    // strip is the axis plus that header. The axis keeps a fixed line box of its
    // own (see timeline-ui), so a read cannot change this height either.
    return (stageTime?.offsetHeight || 0) + closedTimelineHeight;
  }
  function fitStageHeight() {
    if (!graphStage || !graphStage.isConnected || graphView.hidden) return;
    if (fullscreenHost.classList.contains('continuity-fullscreen-host')) return;
    const top = graphStage.getBoundingClientRect().top + window.scrollY;
    const available = Math.min(1360, Math.max(220, Math.round(window.innerHeight - top - 12)));
    const height = Math.min(1360, Math.max(320, available + stageDockHeight()));
    const next = height + 'px';
    const host = document.documentElement;
    if (host.style.getPropertyValue('--graph-stage-h') !== next) {
      host.style.setProperty('--graph-stage-h', next);
    }
  }
  if (graphStage) {
    fitStageHeight();
    window.addEventListener('resize', fitStageHeight);
    if (typeof ResizeObserver !== 'undefined') {
      // The page above and below the stage is what a dock swap moves, and the dock
      // panels themselves change height when one is shown and the other hidden.
      // Re-measure on all of them so the strip is re-reserved before the page can
      // settle into a differently sized document.
      const chromeObserver = new ResizeObserver(() => fitStageHeight());
      for (const element of stageChrome) chromeObserver.observe(element);
      if (stageTime) chromeObserver.observe(stageTime);
      if (stageTimeline) chromeObserver.observe(stageTimeline);
    }
  }
  let fullscreenActive = false;
  let fullscreenPending = false;
  let fullscreenSession = 0;
  let fullscreenOrigin;
  let fullscreenInert = [];
  const palette = {
    product_goal: '#2949a7', user_group: '#796047', user_task: '#266b88',
    behavior_commitment: '#6a5295', capability: '#28796c', business_object: '#527264',
    implementation: '#52677e', verification: '#8a6527', unknown: '#a04b45',
  };
  let layout;
  let baseLayout = null;
  let positions;
  // `baseGraph` is the exact, selected snapshot without any comparison marks;
  // `data` is only the display copy (base + overlay). The canvas always shows
  // exactly one verified graph: the current one, one exact historical snapshot
  // (`version` + `digest`), or — after a failed read — nothing at all.
  // `nowSnapshot` keeps the latest verified Now and everything the reader
  // configured on it while a historical snapshot is on screen; `snapshotViews`
  // keeps exactly that record per exact historical key. Neither is a page mode.
  let baseGraph = data;
  const snapshotViews = new Map();
  // The bootstrap graph *is* the first verified Now: its identity comes from
  // the host, so a plain data refresh keeps it instead of forgetting it.
  let displayedSnapshot = hooks.snapshot ? { info: { key: hooks.snapshot.key ?? null, label: hooks.snapshot.label ?? null, current: hooks.snapshot.current === true }, graph: data } : null;
  let nowSnapshot = displayedSnapshot && displayedSnapshot.info.current
    ? { info: { ...displayedSnapshot.info }, graph: data, view: null } : null;
  let pendingComparison = null;
  let diffChangedNodeIds = new Set();
  let selectedId = data.nodes[0]?.id;
  // The real card selection behind a comparison ghost: a diff ghost may be
  // selected on screen, but it never replaces the saved selection.
  let baseSelectedId = selectedId;
  // The Now identity the background record must keep: a historical tree never
  // rolls it back to a retired version. `previousNowKey` is the one last shown.
  let expectedNowKey = displayedSnapshot?.info?.key ?? null;
  let previousNowKey = nowSnapshot?.info?.key ?? null;
  let missingSnapshotToastTimer = 0;
  // The gentle loading dim is delayed and cancellable so a fast read never
  // flashes the whole canvas; `snapshotDimTimer` holds the pending delay and
  // `snapshotFadeTimer` the short exit fade that lets the plate dissolve.
  let snapshotDimTimer = 0;
  let snapshotFadeTimer = 0;
  let matches = new Set(data.nodes.map((node) => node.id));
  let filtering = false;
  let width = 0;
  let height = 0;
  let scale = 1;
  let tx = 0;
  let ty = 0;
  let frame;
  let manualView = false;
  // A dock disclosure/fullscreen box change must not silently re-fit the reader's
  // camera. Only a real window resize (or the first visible paint) re-fits an
  // untouched automatic view.
  let lastWindowWidth = window.innerWidth;
  let lastWindowHeight = window.innerHeight;
  let updateUrl = true;
  let miniProjection;
  const miniCache = document.createElement('canvas');
  const miniCacheContext = miniCache.getContext('2d');
  let miniDirty = true;
  let minimapPaints = 0;
  let drawnEdges = 0;
  let culledEdges = 0;
  let stablePositions = null;
  let snapshotLoading = false;
  let loadingSample = null;
  let missingSnapshot = false;
  const snapshotMotionDuration = 220;
  let snapshotMotion = null;
  // Cards that leave a graph during a switch are collected here before `rebuild`
  // drops them, so the motion can clone the card the reader really saw.
  let snapshotExitIds = null;
  const snapshotExits = [];
  // Which relations the last snapshot change touched, by stable edge id. Filled
  // while the motion runs and read by the real draw path.
  let activeEdgeTransition = null;
  // The comparison overlay the reader asked for while a scrub motion was still
  // running; it is applied on the final frame, so it can never cut the motion.
  let queuedComparison = null;
  let branchChangeCounts = new Map();
  function changeCount(id) { return branchChangeCounts.get(id) || 0; }
  // How many compared cards sit inside each collapsed branch. Derived from the
  // comparison itself (changed ids plus ghost cards), so a fold can say what it
  // is hiding without inventing a count.
  function recountBranchChanges() {
    branchChangeCounts = new Map();
    if (!data.comparison) return;
    const marked = new Set(diffChangedNodeIds);
    for (const node of data.nodes) if (node.diffGhost) marked.add(node.id);
    for (const id of marked) {
      for (let parent = hierarchy.get(id)?.parentId; parent != null; parent = hierarchy.get(parent)?.parentId) {
        branchChangeCounts.set(parent, (branchChangeCounts.get(parent) || 0) + 1);
      }
    }
  }

  const arrangeEnabled = hooks.arrange === true;
  const storageKey = typeof hooks.storageKey === 'string' ? hooks.storageKey : '';
  const arrangeButton = document.querySelector('#graph-arrange');
  const focusButton = document.querySelector('#graph-focus');
  const arrangePanel = document.querySelector('#graph-arrange-panel');
  const groupButton = document.querySelector('#graph-group');
  const groupForm = document.querySelector('#graph-group-form');
  const groupName = document.querySelector('#graph-group-name');
  const groupCreate = document.querySelector('#graph-group-create');
  const groupCancel = document.querySelector('#graph-group-cancel');
  const resetLayoutButton = document.querySelector('#graph-reset-layout');
  let arrangeMode = false;
  let multiSelected = new Set();
  let groups = [];
  let customPositions = new Map();
  let groupElements = new Map();
  let groupHiddenIds = new Set();
  let nodeDrag = null;
  let groupDrag = null;
  let focusRoot = null;
  let focusSet = null;
  let adjacency = new Map();
  const GRID = 16;

  function loadOrganizeState() {
    if (!storageKey) return;
    try {
      const parsed = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
      if (!parsed || parsed.version !== 1) return;
      for (const [id, point] of Object.entries(parsed.positions || {}).slice(0, 500)) {
        if (typeof id === 'string' && Number.isFinite(point?.x) && Number.isFinite(point?.y)) {
          customPositions.set(id, { x: point.x, y: point.y });
        }
      }
      if (Array.isArray(parsed.groups)) {
        groups = parsed.groups.filter((group) => group && typeof group.id === 'string'
          && typeof group.label === 'string' && Array.isArray(group.nodeIds)).slice(0, 20).map((group) => ({
          id: group.id,
          label: String(group.label).slice(0, 40),
          nodeIds: group.nodeIds.filter((id) => typeof id === 'string').slice(0, 200),
          collapsed: Boolean(group.collapsed),
        })).filter((group) => group.label && group.nodeIds.length);
      }
    } catch { /* Private mode or a stale local layout must not break the map. */ }
  }

  function persistOrganizeState() {
    // A historical snapshot keeps its own view in memory: the sessionStorage
    // Now key must never learn a historical layout.
    if (!storageKey || !updateUrl || snapshotLoading) return;
    if (displayedSnapshot && !displayedSnapshot.info.current) return;
    try {
      const positions = Object.fromEntries([...customPositions].map(([id, point]) => [id, { x: Math.round(point.x), y: Math.round(point.y) }]));
      sessionStorage.setItem(storageKey, JSON.stringify({
        version: 1,
        positions,
        groups: groups.map((group) => ({ id: group.id, label: group.label, nodeIds: [...group.nodeIds], collapsed: Boolean(group.collapsed) })),
      }));
    } catch { /* A view-only arrangement is best effort. */ }
  }

  loadOrganizeState();

  // A historical snapshot can legitimately omit nodes that still exist in the
  // current tree. Keep its view-only positions and groups untouched until the
  // current state returns, then drop only records that no longer exist.
  function pruneOrganize() {
    for (const id of [...customPositions.keys()]) if (!sourceById.has(id)) customPositions.delete(id);
    for (const group of groups) group.nodeIds = group.nodeIds.filter((id) => sourceById.has(id));
    groups = groups.filter((group) => group.nodeIds.length);
  }

  function groupBounds(group) {
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
    for (const id of group.nodeIds) {
      const point = positions?.get(id);
      if (!point) continue;
      minX = Math.min(minX, point.x); minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x + point.width); maxY = Math.max(maxY, point.y + point.height);
    }
    if (!Number.isFinite(minX)) return null;
    return {
      x: Math.max(0, minX - 16), y: Math.max(0, minY - 44),
      width: maxX - minX + 32, height: group.collapsed ? 44 : maxY - minY + 60,
    };
  }

  function setAttribute(element, name, value) {
    if (value == null) { if (element.hasAttribute(name)) element.removeAttribute(name); }
    else if (element.getAttribute(name) !== value) element.setAttribute(name, value);
  }

  function positionCard(element, point) {
    const left = point.x + 'px', top = point.y + 'px';
    if (element.style.left !== left) element.style.left = left;
    if (element.style.top !== top) element.style.top = top;
  }

  function updateElementAttributes(target, source, excluded = []) {
    for (const name of target.getAttributeNames()) if (!excluded.includes(name) && !source.hasAttribute(name)) target.removeAttribute(name);
    for (const {name, value} of source.attributes) if (!excluded.includes(name)) setAttribute(target, name, value);
  }

  function reconcileControl(current, next) {
    updateElementAttributes(current, next, ['data-transition-kind']);
    if (current.childNodes.length !== next.childNodes.length
      || [...current.childNodes].some((child, index) => !child.isEqualNode(next.childNodes[index]))) {
      current.replaceChildren(...next.childNodes);
    }
  }

  function setText(element, value) {
    if (element.textContent !== value) element.textContent = value;
  }

  function reconcileCard(current, next) {
    // The controls retain their listeners and focus even as their label, badge
    // or branch contents change. A newly introduced control keeps its own handler.
    const existing = new Map([...current.children].map((child) => [child.classList[0], child]));
    let cursor = current.firstElementChild;
    for (const wanted of [...next.children]) {
      const role = wanted.classList[0];
      const child = existing.get(role) || wanted;
      if (child !== wanted) reconcileControl(child, wanted);
      existing.delete(role);
      if (child !== cursor) current.insertBefore(child, cursor);
      cursor = child.nextElementSibling;
    }
    for (const child of existing.values()) child.remove();
    return current;
  }

  function renderGroups() {
    const previousGroups = groupElements;
    groupElements = new Map();
    for (const group of groups) {
      const bounds = groupBounds(group);
      if (!bounds) continue;
      let element = previousGroups.get(group.id);
      if (!element) {
        element = document.createElement('div');
        element.className = 'graph-group';
        element.dataset.groupId = group.id;
        element.setAttribute('role', 'group');
        const head = document.createElement('div');
        head.className = 'graph-group-head';
        head.dataset.groupId = group.id;
        const toggle = button('', 'graph-group-toggle');
        toggle.addEventListener('click', (event) => {
          event.preventDefault(); event.stopPropagation();
          const active = groups.find((item) => item.id === head.dataset.groupId);
          if (!active) return;
          active.collapsed = !active.collapsed;
          persistOrganizeState(); rebuild();
        });
        const label = document.createElement('span');
        label.className = 'graph-group-label';
        const count = document.createElement('span');
        count.className = 'graph-group-count';
        const remove = button('×', 'graph-group-remove');
        remove.addEventListener('click', (event) => {
          event.preventDefault(); event.stopPropagation();
          groups = groups.filter((item) => item.id !== head.dataset.groupId);
          persistOrganizeState(); rebuild(); updateArrangeUI();
        });
        head.append(toggle, label, count, remove);
        element.append(head);
        world.prepend(element);
      }
      element.classList.toggle('is-collapsed', group.collapsed);
      setAttribute(element, 'aria-label', group.label);
      element.style.left = bounds.x + 'px'; element.style.top = bounds.y + 'px';
      element.style.width = bounds.width + 'px'; element.style.height = bounds.height + 'px';
      const toggle = element.querySelector('.graph-group-toggle');
      setText(toggle, group.collapsed ? '+' : '−');
      setAttribute(toggle, 'aria-label', (group.collapsed ? ui.groupExpand : ui.groupToggle) + ': ' + group.label);
      setAttribute(toggle, 'aria-expanded', String(!group.collapsed));
      setText(element.querySelector('.graph-group-label'), group.label);
      setAttribute(element.querySelector('.graph-group-remove'), 'aria-label', ui.groupRemove + ': ' + group.label);
      const changed = data.comparison && group.collapsed ? group.nodeIds.filter((id) => sourceById.get(id)?.diff || changeCount(id)).length : 0;
      setText(element.querySelector('.graph-group-count'), String(group.nodeIds.filter((id) => positions.has(id)).length) + (changed ? ' · 含变化 ' + changed : ''));
      groupElements.set(group.id, element);
    }
    for (const [id, element] of previousGroups) if (!groupElements.has(id)) element.remove();
  }

  function positionGroupElements() {
    for (const group of groups) {
      const element = groupElements.get(group.id);
      const bounds = groupBounds(group);
      if (!element || !bounds) continue;
      element.style.left = bounds.x + 'px'; element.style.top = bounds.y + 'px';
      element.style.width = bounds.width + 'px'; element.style.height = bounds.height + 'px';
      element.classList.toggle('is-collapsed', group.collapsed);
    }
  }

  function computeGroupHidden() {
    const hidden = new Set();
    if (!groups.length) return hidden;
    const children = new Map();
    for (const node of layout.nodes) {
      if (!children.has(node.parentId)) children.set(node.parentId, []);
      children.get(node.parentId).push(node.id);
    }
    for (const group of groups) {
      if (!group.collapsed) continue;
      for (const id of group.nodeIds) {
        const stack = [id];
        while (stack.length) {
          const current = stack.pop();
          if (hidden.has(current)) continue;
          hidden.add(current);
          for (const child of children.get(current) || []) stack.push(child);
        }
      }
    }
    return hidden;
  }

  function updateBounds() {
    miniDirty = true;
    let maxX = 0; let maxY = 0;
    for (const point of positions?.values() || []) {
      maxX = Math.max(maxX, point.x + point.width);
      maxY = Math.max(maxY, point.y + point.height);
    }
    layout.width = maxX ? maxX + 40 : 0;
    layout.height = maxY ? maxY + 40 : 0;
  }

  function buildAdjacency() {
    adjacency = new Map(baseGraph.nodes.map((node) => [node.id, []]));
    for (const edge of baseGraph.edges) {
      if (!adjacency.has(edge.from) || !adjacency.has(edge.to)) continue;
      adjacency.get(edge.from).push(edge.to);
      adjacency.get(edge.to).push(edge.from);
    }
  }

  function updateFocusButton() {
    if (!focusButton) return;
    focusButton.disabled = !selectedId || !sourceById.has(selectedId);
    focusButton.setAttribute('aria-pressed', String(Boolean(focusRoot)));
    focusButton.textContent = focusRoot ? ui.focusOff : ui.focus;
  }

  function updateFocusSet() {
    if (!focusRoot || !sourceById.has(focusRoot)) {
      focusRoot = null; focusSet = null;
    } else {
      const next = new Set([focusRoot]);
      let frontier = [focusRoot];
      for (let hop = 0; hop < 2; hop += 1) {
        const following = [];
        for (const id of frontier) {
          for (const other of adjacency.get(id) || []) {
            if (next.has(other)) continue;
            next.add(other); following.push(other);
          }
        }
        frontier = following;
      }
      focusSet = next;
    }
    updateFocusButton();
    updateMatches();
  }

  function updateMultiUI() {
    for (const [id, element] of nodeElements) element.classList.toggle('is-multi', multiSelected.has(id));
    if (groupButton) groupButton.disabled = !arrangeMode || multiSelected.size < 2;
  }

  function updateArrangeUI() {
    if (arrangeButton) {
      arrangeButton.setAttribute('aria-pressed', String(arrangeMode));
      arrangeButton.textContent = arrangeMode ? ui.arrangeDone : ui.arrange;
    }
    if (arrangePanel) arrangePanel.hidden = !arrangeMode;
    if (resetLayoutButton) resetLayoutButton.hidden = !(customPositions.size || groups.length);
    if (groupForm && !arrangeMode) groupForm.hidden = true;
  }

  function setArrangeMode(next) {
    arrangeMode = Boolean(next);
    viewport.classList.toggle('is-arranging', arrangeMode);
    if (!arrangeMode) {
      multiSelected.clear();
      if (groupForm) groupForm.hidden = true;
    }
    updateArrangeUI();
    updateMultiUI();
  }

  function toggleMulti(id) {
    if (multiSelected.has(id)) multiSelected.delete(id); else multiSelected.add(id);
    updateMultiUI();
  }

  function createGroup() {
    if (!groupName || multiSelected.size < 2) return;
    const label = groupName.value.trim();
    if (!label) return;
    const id = 'group-' + (globalThis.crypto?.randomUUID?.() || (Date.now() + '-' + Math.random().toString(36).slice(2, 8)));
    groups.push({ id, label: label.slice(0, 40), nodeIds: [...multiSelected], collapsed: false });
    multiSelected.clear();
    groupName.value = ''; groupForm.hidden = true;
    persistOrganizeState(); rebuild(); updateArrangeUI(); updateMultiUI();
  }

  function updateMembership(ids) {
    const moving = new Set(ids);
    const targets = new Map();
    // Compute each group from its remaining cards only; otherwise a card dragged
    // out of a group enlarges that group's own bounds and never leaves it.
    for (const group of groups) {
      if (group.collapsed) continue;
      const resting = group.nodeIds.filter((id) => !moving.has(id));
      if (!resting.length) continue;
      const bounds = groupBounds({ ...group, nodeIds: resting });
      if (bounds) targets.set(group.id, bounds);
    }
    const inside = (point, bounds) => point.x + point.width / 2 >= bounds.x
      && point.x + point.width / 2 <= bounds.x + bounds.width
      && point.y + point.height / 2 >= bounds.y
      && point.y + point.height / 2 <= bounds.y + bounds.height;
    const targetFor = (id) => {
      const point = positions.get(id);
      if (!point) return null;
      for (const [groupId, bounds] of targets) if (inside(point, bounds)) return groupId;
      return null;
    };
    let changed = false;
    for (const id of ids) {
      const current = groups.find((group) => group.nodeIds.includes(id))?.id ?? null;
      if (current !== targetFor(id)) { changed = true; break; }
    }
    if (!changed) return false;
    for (const group of groups) group.nodeIds = group.nodeIds.filter((id) => !moving.has(id));
    for (const id of ids) {
      const target = targetFor(id);
      if (target) groups.find((group) => group.id === target).nodeIds.push(id);
    }
    groups = groups.filter((group) => group.nodeIds.length);
    return true;
  }

  function button(text, className) {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = className;
    element.textContent = text;
    return element;
  }

  function openNodeDetails(id, opener) {
    const source = sourceById.get(id);
    if (snapshotLoading || !source || !nodeDialog || !nodeDialogTitle || !nodeDialogContent) return;
    nodeDialogOpener = opener;
    nodeDialogTitle.textContent = source.label;
    if (nodeDialogSubtitle) nodeDialogSubtitle.textContent = source.kindLabel ?? source.kind;
    nodeDialogContent.replaceChildren();
    const meta = document.createElement('div');
    meta.className = 'graph-node-dialog-meta';
    for (const value of [source.statusLabel, source.roadmapLabel]) {
      if (!value) continue;
      const chip = document.createElement('span');
      chip.textContent = value;
      meta.append(chip);
    }
    if (meta.childElementCount) nodeDialogContent.append(meta);

    const appendSection = (heading, values) => {
      const content = values.filter((value) => typeof value === 'string' && value.trim());
      if (!content.length) return;
      const section = document.createElement('section');
      const title = document.createElement('h3');
      title.textContent = heading;
      section.append(title);
      for (const value of content) {
        const paragraph = document.createElement('p');
        paragraph.textContent = value;
        section.append(paragraph);
      }
      nodeDialogContent.append(section);
    };
    // One shared projection: the node's own (original) text is quoted, the
    // missing independent purpose is stated, and evidence nodes also list the
    // saved owners of this material. Nothing is inferred from the title. It is
    // rendered as text so this read-only dialog injects no markup.
    if (typeof source.displayText === 'string' && source.displayText) {
      const display = document.createElement('section');
      display.className = 'graph-node-dialog-display';
      for (const line of source.displayText.split('\r\n')) {
        if (!line.trim()) continue;
        const paragraph = document.createElement('p');
        paragraph.textContent = line;
        display.append(paragraph);
      }
      nodeDialogContent.append(display);
    } else {
      appendSection(data.labels.detailsDescription ?? '说明', [source.description]);
    }
    appendSection('版本对比', [source.diff?.label, source.diffGhost ? source.diffGhostLabel+' · 对比叠影，不是所选版本的节点。' : null]);
    const progressText = source.progressDetail || [source.progressLine, source.progressNext].filter(Boolean).join('\r\n');
    appendSection(data.labels.detailsProgress ?? '进度详情', [progressText,
      progressText?.includes(source.delivery?.title) ? null : source.delivery?.title]);

    const relations = data.edges.filter((edge) => edge.from === id || edge.to === id);
    // Both sides of a changed relation are listed: the exact record keeps its own
    // stable id and reads the change from its own `diff`, and the copy that only
    // exists in the other version is listed beside it with the overlay's label
    // (its id is not its record id), so a reader can see what changed to what.
    for (const edge of pendingComparison?.edges || []) {
      if (!edge.diffRecordId || edge.diffRecordId === edge.id) continue;
      if (edge.from !== id && edge.to !== id) continue;
      if (relations.some((item) => item.id === edge.id)) continue;
      relations.push(edge);
    }
    const relationSection = document.createElement('section');
    const relationHeading = document.createElement('h3');
    relationHeading.textContent = data.labels.detailsRelationships ?? '关联关系';
    relationSection.append(relationHeading);
    if (relations.length) {
      const list = document.createElement('ul');
      list.className = 'graph-node-dialog-relations';
      for (const edge of relations) {
        const from = sourceById.get(edge.from);
        const to = sourceById.get(edge.to);
        const item = document.createElement('li');
        const fromLabel = document.createElement('span');
        fromLabel.className = 'relation-node';
        fromLabel.textContent = from?.label ?? edge.from;
        const relation = document.createElement('span');
        relation.className = 'relation-kind';
        relation.textContent = (edge.diff ? {added:'＋ 新增 · ',removed:'− 移除 · ',changed:'~ 修改 · '}[edge.diff] : '')+(edge.label ?? edge.kind)+(edge.diffGhost?' · 对比叠影':'');
        const toLabel = document.createElement('span');
        toLabel.className = 'relation-node';
        toLabel.textContent = to?.label ?? edge.to;
        item.append(fromLabel, relation, toLabel);
        list.append(item);
      }
      relationSection.append(list);
    } else {
      const empty = document.createElement('p');
      empty.textContent = data.labels.detailsNoRelationships ?? '暂无关联关系';
      relationSection.append(empty);
    }
    nodeDialogContent.append(relationSection);
    nodeDialogContent.scrollTop = 0;
    if (typeof nodeDialog.showModal === 'function') nodeDialog.showModal();
    else nodeDialog.setAttribute('open', '');
    nodeDialogClose?.focus({ preventScroll: true });
  }

  function closeNodeDetails() {
    if (!nodeDialog) return;
    if (typeof nodeDialog.close === 'function' && nodeDialog.open) nodeDialog.close();
    else nodeDialog.removeAttribute('open');
    restoreNodeDialogFocus();
  }

  function restoreNodeDialogFocus() {
    if (nodeDialog?.open) return;
    if (nodeDialogOpener?.isConnected) nodeDialogOpener.focus({ preventScroll: true });
    nodeDialogOpener = null;
  }

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !nodeDialog?.open) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    closeNodeDetails();
  }, true);
  nodeDialog?.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const controls = [...nodeDialog.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]')]
      .filter((element) => element.getClientRects().length && !element.closest('[hidden],[inert]'));
    const first = controls[0];
    const last = controls.at(-1);
    if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus({ preventScroll: true });
    }
  });
  nodeDialogClose?.addEventListener('click', closeNodeDetails);
  nodeDialog?.addEventListener('click', (event) => {
    if (event.target === nodeDialog) closeNodeDetails();
  });
  nodeDialog?.addEventListener('close', restoreNodeDialogFocus);

  function notifySelection(id) {
    try { hooks.onSelect?.(id); } catch { /* A review host must not break read-only navigation. */ }
    try { graphView.dispatchEvent(new CustomEvent('continuity:graph-select', { detail: { nodeId: id } })); } catch { /* CustomEvent can be unavailable in minimal viewers. */ }
  }

  function cloneInspectorCard(original) {
    const copy = original.cloneNode(true);
    copy.removeAttribute('id');
    copy.hidden = false;
    const idMap = new Map();
    for (const element of copy.querySelectorAll('[id]')) {
      const oldId = element.id;
      if (idMap.has(oldId)) {
        element.id = idMap.get(oldId);
        continue;
      }
      let nextId = 'inspector-' + oldId;
      let suffix = 1;
      while (document.getElementById(nextId)) nextId = 'inspector-' + oldId + '--' + (suffix++);
      idMap.set(oldId, nextId);
      element.id = nextId;
    }
    const remapTokens = (value) => value.split(/\s+/).map((token) => idMap.get(token) ?? token).join(' ');
    for (const element of [copy, ...copy.querySelectorAll('*')]) {
      for (const attribute of ['for', 'aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns', 'aria-activedescendant', 'headers']) {
        if (element.hasAttribute(attribute)) element.setAttribute(attribute, remapTokens(element.getAttribute(attribute)));
      }
      for (const attribute of ['href', 'xlink:href']) {
        if (!element.hasAttribute(attribute)) continue;
        const value = element.getAttribute(attribute);
        if (!value.startsWith('#')) continue;
        const target = idMap.get(value.slice(1));
        if (target) element.setAttribute(attribute, '#' + target);
      }
    }
    for (const detail of copy.querySelectorAll('details')) detail.open = true;
    return copy;
  }

  function selectTransient(id, center = false) {
    // Selecting a comparison ghost is a look-only action: it never becomes the
    // saved selection, never lands in the URL and never changes a stored view.
    if (!sourceById.has(id) || !sourceById.get(id)?.diffGhost) return;
    select(id, center, false, { url: false, keepBase: true });
  }

  // `options.url` is an explicit decision for this one selection, unrelated to
  // the screenshot-mode `updateUrl` policy; `keepBase` leaves the saved (real)
  // selection alone, which only a comparison ghost ever needs.
  // While a comparison is on screen the canvas shows one exact snapshot plus its
  // overlay; a card opened there is an inspection, not a navigation, so the route
  // is left exactly as it was. A *historical* verified snapshot is the same kind
  // of thing even without a comparison: which card the reader opens inside an
  // archived version is not a saved navigation, so the route is neither rewritten
  // nor re-set to the value it already has.
  function compareRouteFrozen() {
    return Boolean(data?.comparison) || displayedSnapshot?.info?.current === false;
  }

  // Is this card inside the canvas the reader can see right now? Used before a
  // selection moves the camera: a card already in view is a selection, an
  // off-screen one is what `center`/`locateNodes` were asked to bring in.
  function isOnCanvas(id) {
    const node = positions?.get(id);
    if (!node || !width || !height) return false;
    const left = node.x * scale + tx, top = node.y * scale + ty;
    return left >= 8 && top >= 76 && left + node.width * scale <= width - 8 && top + node.height * scale <= height - 62;
  }

  function select(id, center = false, focusInspector = false, options = {}) {
    if (snapshotLoading || frozenForRead() || !sourceById.has(id)) return;
    const writeUrl = options.url !== false;
    miniDirty = true;
    // Opening a card that is *already on the canvas* is a selection, not a
    // navigation: it must not move the reader's camera. `center` exists to bring
    // an off-screen card into view (a jump, a cross-reference), so the camera is
    // only touched when the target is not visible in the current view.
    const centering = center && !isOnCanvas(id);
    selectedId = id;
    if (!options.keepBase && !sourceById.get(id)?.diffGhost) {
      baseSelectedId = id;
      if (focusRoot && focusRoot !== id) { focusRoot = id; updateFocusSet(); }
    }
    updateFocusButton();
    for (const [nodeId, element] of nodeElements) {
      element.querySelector('.graph-node-select').setAttribute('aria-pressed', String(nodeId === id));
    }
    const anchor = sourceById.get(id).anchor;
    const original = anchor ? document.getElementById(anchor) : null;
    const inspector = document.querySelector('#graph-inspector-content');
    if (hasInspector && inspector && original) {
      const copy = cloneInspectorCard(original);
      inspector.replaceChildren(copy);
      if (focusInspector) {
        copy.tabIndex = -1;
        copy.focus({ preventScroll: true });
      }
    }
    if (centering) {
      if (revealPaths([id])) rebuild();
      // View-only groups may also contain a navigation target.
      if (groupHiddenIds.has(id)) {
        for (const group of groups) if (group.collapsed) group.collapsed = false;
        rebuild();
      }
      const node = positions.get(id);
      scale = Math.max(scale, .8);
      // Wide gutters can make a centred root push its whole branch column off
      // screen. Only move the canvas when the target is not already visible;
      // a visible node keeps the current overview and the user's pan.
      const left = node?.x * scale + tx;
      const top = node?.y * scale + ty;
      if (node && !(left >= 8 && top >= 76 && left + node.width * scale <= width - 8 && top + node.height * scale <= height - 62)) {
        tx = width / 2 - (node.x + node.width / 2) * scale;
        ty = height / 2 - (node.y + node.height / 2) * scale;
        manualView = true;
      }
    }
    // Review mode uses ?claim=... while the graph keeps #node-...; never drop
    // the query when the graph updates its hash.
    try {
      // An inspection (a comparison overlay, or any historical verified
      // snapshot — by mouse, keyboard or folding alike) writes nothing at all:
      // replacing the entry with the very same URL is still a history write.
      if (!writeUrl || sourceById.get(id)?.diffGhost || compareRouteFrozen()) { /* route untouched */ }
      else {
        const nextUrl = location.pathname + location.search + (anchor ? '#' + anchor : '');
        history.replaceState(null, '', nextUrl);
      }
    } catch { /* Embedded/file viewers can restrict history. */ }
    notifySelection(id);
    requestDraw();
  }

  function revealPaths(ids) {
    let changed = false;
    for (const id of ids) {
      for (let parent = hierarchy.get(id)?.parentId; parent != null; parent = hierarchy.get(parent)?.parentId) {
        if (collapsed.delete(parent)) changed = true;
      }
    }
    return changed;
  }

  function rebuild() {
    buildAdjacency();
    baseLayout = buildLayout(baseGraph.nodes, baseGraph.edges, [...collapsed]);
    for (const node of baseLayout.nodes) {
      const custom = customPositions.get(node.id) || stablePositions?.get(node.id);
      if (custom && (node.x !== custom.x || node.y !== custom.y)) {
        node.x = Math.max(0, custom.x); node.y = Math.max(0, custom.y);
        // A shelf route only fits its original row/column. Custom geometry
        // uses the same curved routes as a dragged card.
        delete node.shelf;
      }
    }
    layout = baseLayout;
    if (data.comparison) {
      // The overlay only ever *adds* inert ghost copies of cards that left the
      // displayed snapshot. Real cards keep the exact layout above, so an
      // overlay cannot move or resize what the reader is looking at.
      const basePoints = new Map(baseLayout.nodes.map((node) => [node.id, node]));
      const ghosts = buildLayout(data.nodes, data.edges, [...collapsed]).nodes
        .filter((node) => sourceById.get(node.id)?.diffGhost);
      // Ghosts are laid out beside the real cards; they never move a real one.
      const ghostPoints = placeSnapshotCards({ nodes: ghosts, edges: [] }, [...basePoints]);
      layout = {
        ...baseLayout,
        nodes: [...baseLayout.nodes, ...[...ghostPoints.points.values()].map((point) => ({ ...point }))],
        // Ghost cards widen the canvas bounds, so a fit or a listener camera has
        // to know about them; otherwise a card beside a real one ends up off
        // screen and its own diff relation is culled with it.
        width: Math.max(baseLayout.width, ...[...ghostPoints.points.values()].map((point) => point.x + point.width)),
      };
      const visible = new Set(layout.nodes.map((node) => node.id));
      // Keep the overlay's own topology and colours, but restore the layout flag
      // the filter would otherwise drop: `baseLayout.edges` carries
      // `hierarchical` from the shared layout predicate, so an untouched
      // contains/part_of line stays a hierarchy line (drawn even with cross-links
      // off) instead of being misread as a cross link. A ghost-only edge has no
      // base record; it gets the same predicate the layout uses.
      const baseEdgeById = new Map(baseLayout.edges.map((edge) => [edge.id, edge]));
      const isHierarchyKind = (edge) => edge.kind === 'contains' || edge.kind === 'part_of';
      layout.edges = data.edges
        .filter((edge) => visible.has(edge.from) && visible.has(edge.to))
        .map((edge) => ({
          ...edge,
          hierarchical: baseEdgeById.get(edge.id)?.hierarchical ?? isHierarchyKind(edge),
        }));
    }
    const currentLayout = indexLayout(data);
    hierarchy = currentLayout.hierarchy;
    descendants = currentLayout.descendants;
    recountBranchChanges();
    positions = new Map(layout.nodes.map((node) => [node.id, node]));
    updateBounds();
    groupHiddenIds = computeGroupHidden();
    const focusedElement = document.activeElement;
    const focusedNodeId = focusedElement?.closest?.('#graph-world [data-node-id]')?.dataset.nodeId;
    const focusedControl = focusedNodeId && focusedElement.closest('.graph-node-details') ? '.graph-node-details'
      : focusedNodeId && focusedElement.closest('.graph-branch-toggle') ? '.graph-branch-toggle' : '.graph-node-select';
    const previousElements = new Map(nodeElements);
    nodeElements.clear();
    renderGroups();
    for (const node of layout.nodes) {
      if (groupHiddenIds.has(node.id)) continue;
      const source = sourceById.get(node.id);
      // This DOM signature is `cardFace` (the visible face `sameCard` judges by)
      // plus the fold-derived counts, so a fold/badge refresh still repaints the
      // card even when its own face — and thus its "changed" status — did not move.
      const signature = JSON.stringify([source.label, source.kind, source.kindLabel, source.status, source.statusLabel,
        source.roadmapLabel, source.progressLine, source.progressNext, source.progressDetail, source.delivery,
        source.diff?.kind, source.diff?.label, source.diffGhostLabel, node.collapsed, node.childCount,
        descendants.get(node.id), changeCount(node.id), ui.detailsButton]);
      const previous = previousElements.get(node.id);
      if (previous && cardContents.get(previous) === signature
        && previous.classList.contains(source.diffGhost ? 'graph-diff-ghost' : 'graph-node')) {
        previousElements.delete(node.id);
        positionCard(previous, node);
        setAttribute(previous.querySelector('.graph-node-select'), 'aria-pressed', String(selectedId === node.id));
        nodeElements.set(node.id, previous);
        continue;
      }
      let wrapper = document.createElement('div');
      wrapper.className = source.diffGhost ? 'graph-diff-ghost' : 'graph-node';
      if(source.diff) wrapper.dataset.diff=source.diff.kind;
      wrapper.dataset.nodeId = node.id;
      wrapper.style.left = node.x + 'px';
      wrapper.style.top = node.y + 'px';
      wrapper.style.setProperty('--node-color', palette[source.kind] || palette.unknown);
      const selectButton = button('', 'graph-node-select');
      selectButton.setAttribute('aria-pressed', String(selectedId === node.id));
      selectButton.setAttribute('aria-label', source.label + ' · ' + source.kindLabel + ' · ' + source.statusLabel
        + (source.roadmapLabel ? ' · ' + source.roadmapLabel : '')
        + (source.progressLine ? ' · ' + source.progressLine : '')
        + (source.progressNext ? ' · ' + source.progressNext : '')
        + (source.progressDetail ? ' · ' + source.progressDetail : '')
        + (source.diff ? ' · '+source.diff.label : '') + (source.diffGhost?' · 对比叠影，非所选版本节点':''));
      const type = document.createElement('span');
      type.className = 'graph-node-type';
      type.textContent = source.kindLabel;
      if (source.delivery) {
        // Saved delivery-stage chip on the type row: no extra line, the card
        // stays 224x128. The full name and basis are in the detail dialog.
        const delivery = document.createElement('span');
        delivery.className = 'graph-node-delivery';
        delivery.dataset.delivery = source.delivery.status;
        delivery.dataset.needsReview = String(source.delivery.needsReview === true);
        delivery.setAttribute('data-testid', 'graph-node-delivery');
        delivery.textContent = source.delivery.badgeText ?? source.delivery.text;
        type.append(delivery);
      }
      const label = document.createElement('span');
      label.className = 'graph-node-label';
      label.textContent = source.label;
      const meta = document.createElement('span');
      meta.className = 'graph-node-meta';
      const badge = document.createElement('span');
      badge.className = 'graph-node-status';
      badge.dataset.status = source.status;
      badge.textContent = source.statusLabel;
      const statusWord = document.createElement('span');
      statusWord.className = 'graph-node-status-word';
      statusWord.setAttribute('aria-hidden', 'true');
      statusWord.textContent = data.labels?.statusWord ?? '状态 ';
      meta.append(statusWord, badge);
      if (source.roadmapLabel) {
        const roadmap = document.createElement('span');
        roadmap.className = 'graph-node-roadmap';
        roadmap.textContent = source.roadmapLabel;
        meta.append(roadmap);
      }
      selectButton.append(type, label, meta);
      if (source.progressLine || source.progressNext) {
        // One saved summary line plus one next-action/status line. Long text is
        // shown in the accessible detail dialog without expanding the card.
        if (source.progressLine) {
          const progress = document.createElement('span');
          progress.className = 'graph-node-progress';
          progress.textContent = source.progressLine;
          selectButton.append(progress);
        }
        if (source.progressNext) {
          const next = document.createElement('span');
          next.className = 'graph-node-progress graph-node-progress-next';
          next.textContent = source.progressNext;
          selectButton.append(next);
        }
      }
      selectButton.addEventListener('click', (event) => {
        // In arrange mode Shift+click toggles group membership; a plain click
        // still selects and clears any previous multi-selection.
        if (arrangeMode) {
          if (event.shiftKey) { event.preventDefault(); return; }
          multiSelected.clear(); updateMultiUI();
        }
        // Pointer gestures prevent the browser's focus/selection defaults. A real
        // click still focuses this node; a drag's trailing click is intercepted.
        selectButton.focus({ preventScroll: true });
        select(node.id);
      });
      selectButton.addEventListener('focus', () => {
        const currentNode = positions.get(node.id);
        if (!currentNode) return;
        const left = currentNode.x * scale + tx;
        const top = currentNode.y * scale + ty;
        if (left < 8 || top < 76 || left + currentNode.width * scale > width - 8 || top + currentNode.height * scale > height - 62) {
          tx = width / 2 - (currentNode.x + currentNode.width / 2) * scale;
          ty = height / 2 - (currentNode.y + currentNode.height / 2) * scale;
          manualView = true;
          draw();
        }
      });
      selectButton.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && event.altKey) { event.preventDefault(); openNodeDetails(node.id, selectButton); }
      });
      const detailsButton = button(data.labels.detailsButton ?? '详情', 'graph-node-details');
      detailsButton.setAttribute('aria-label', `${data.labels.detailsButton ?? '详情'}：${source.label}`);
      detailsButton.setAttribute('aria-haspopup', 'dialog');
      detailsButton.setAttribute('aria-controls', 'graph-node-dialog');
      detailsButton.setAttribute('data-testid', 'graph-node-details');
      detailsButton.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        openNodeDetails(node.id, detailsButton);
      });
      wrapper.append(selectButton, detailsButton);
      if(source.diff) {
        const marker=document.createElement('span');marker.className='graph-diff-badge';marker.dataset.kind=source.diff.kind;
        marker.textContent=source.diff.label+(source.diffGhost?' · '+source.diffGhostLabel:'');marker.title=marker.textContent;wrapper.append(marker);
      }
      if (node.collapsed && descendants.get(node.id)) {
        const folded = document.createElement('span');
        folded.className = 'graph-node-folded';
        folded.textContent = descendants.get(node.id) + ' ' + (ui.folded ?? '个节点已收起');
        const changed=changeCount(node.id);
        if(changed){folded.textContent=changed+'项变化 · '+folded.textContent;folded.title=folded.textContent;folded.classList.add('graph-diff-folded');selectButton.setAttribute('aria-label',selectButton.getAttribute('aria-label')+' · 分支内含'+changed+'张变化卡片');}
        wrapper.append(folded);
      }
      if (node.childCount) {
        const toggle = button(node.collapsed ? '+' : '−', 'graph-branch-toggle');
        toggle.setAttribute('aria-label', (node.collapsed ? ui.expand : ui.collapse) + ': ' + source.label);
        toggle.setAttribute('aria-expanded', String(!node.collapsed));
        toggle.addEventListener('click', () => {
          if (collapsed.has(node.id)) collapsed.delete(node.id); else collapsed.add(node.id);
          rebuild();
          if (!positions.has(selectedId)) select(node.id);
          if(!data.comparison) fit();
          nodeElements.get(node.id)?.querySelector('.graph-branch-toggle')?.focus({ preventScroll: true });
        });
        wrapper.append(toggle);
      }
      if (previous) {
        previousElements.delete(node.id);
        previous.className = wrapper.className;
        previous.dataset.nodeId = wrapper.dataset.nodeId;
        if (wrapper.dataset.diff) previous.dataset.diff = wrapper.dataset.diff;
        else delete previous.dataset.diff;
        previous.style.cssText = wrapper.style.cssText;
        wrapper = reconcileCard(previous, wrapper);
      }
      cardContents.set(wrapper, signature);
      if (wrapper.parentNode !== world) world.append(wrapper);
      nodeElements.set(node.id, wrapper);
    }
    // A card that left this graph is recorded *before* it is dropped: its last
    // on-screen look is the only record of where it stood. Its live element is
    // removed here, so a switch never leaves a reachable stale card behind.
    for (const [id, element] of previousElements) {
      if (snapshotExitIds?.has(id)) {
        // Record what the reader could actually see *now*, before the element is
        // detached: a folded/filtered card (`hidden`) or a comparison ghost was
        // never a real visible removal, so it must not become an animated exit
        // copy. It still leaves the DOM here either way.
        snapshotExits.push({
          element,
          parent: element.parentNode,
          next: element.nextSibling,
          visible: !element.hidden && !element.classList.contains('graph-diff-ghost'),
        });
        element.remove();
        continue;
      }
      element.remove();
    }
    const exits = snapshotExits.slice();
    snapshotExits.length = 0;
    snapshotExitIds = null;
    updateArrangeUI();
    updateMultiUI();
    updateFocusButton();
    if (focusRoot) updateFocusSet(); else updateMatches();
    const graphHoldsFocus = !document.activeElement || document.activeElement === document.body
      || Boolean(document.activeElement.closest?.('#graph-world'));
    if (focusedNodeId && graphHoldsFocus && (!focusedElement.isConnected || focusedElement.closest('[hidden]')) && !snapshotLoading) {
      const card = nodeElements.get(focusedNodeId);
      const target = card && !card.hidden ? card.querySelector(focusedControl) || card.querySelector('.graph-node-select') : viewport;
      target.focus({ preventScroll: true });
    }
    return exits;
  }

  // The card summary is only the node count (and the filters/folds it belongs
  // to). Naming *which* tree the canvas holds and which version is being read is
  // the axis note's single job (role=status, already on the page before any read);
  // this line sits in the heading, so a longer sentence here re-wraps the heading
  // and pushes the stage, the docked axis and every card down mid-read.
  function summaryText(realMatches, visibleCount, ghostCount) {
    return (filtering ? realMatches + ' ' + ui.matches : visibleCount + ' ' + ui.nodes)
      + (layout.hiddenCount ? ' · ' + layout.hiddenCount + ' ' + ui.folded : '')
      + (groupHiddenIds.size ? ' · ' + groupHiddenIds.size + ' ' + ui.groupHidden : '')
      + (focusSet ? ' · ' + ui.focus + ' ' + focusSet.size + ' ' + ui.focusCount : '')
      + (ghostCount ? ' · ' + ghostCount + ' 个对比叠影' : '')
      + (data.comparison?.only ? ' · 仅看变化（保留关联上下文）' : '');
  }

  function updateMatches() {
    miniDirty = true;
    let visibleMatches = 0;
    const changed = diffChangedNodeIds;
    const contextIds = new Set(changed);
    if(data.comparison) {
      for(const id of changed)for(let parent=hierarchy.get(id)?.parentId;parent!=null;parent=hierarchy.get(parent)?.parentId)contextIds.add(parent);
      for(const edge of data.edges)if(changed.has(edge.from)||changed.has(edge.to)){contextIds.add(edge.from);contextIds.add(edge.to);}
    }
    for (const [id, element] of nodeElements) {
      const inFilter = !filtering || matches.has(id);
      const inFocus = !focusSet || focusSet.has(id);
      const ghost = Boolean(sourceById.get(id)?.diffGhost);
      element.classList.toggle('is-dim', !inFilter || !inFocus);
      element.classList.toggle('is-diff-context', Boolean(data.comparison && !ghost && !changed.has(id)));
      // "Only changed" hides real context cards; an overlay ghost is never a
      // context card of the snapshot, so it stays locatable on its own.
      element.hidden = Boolean(data.comparison?.only && !contextIds.has(id) && !ghost);
      if (matches.has(id) && !element.hidden && !ghost) visibleMatches++;
    }
    const ghostCount=layout.nodes.filter(node=>sourceById.get(node.id)?.diffGhost && !groupHiddenIds.has(node.id)).length;
    const visibleCount = layout.nodes.length - groupHiddenIds.size - ghostCount;
    if (diffKey) diffKey.hidden = !data.comparison;
    viewport.dataset.comparison = data.comparison ? '1' : '';
    if (!data.comparison) delete viewport.dataset.comparison;
    // The global "dim every unchanged card" tint belongs to the *only-changed*
    // reading, not to a plain comparison: a default overview only marks the
    // differences (badges/relation strokes), so entering or clearing it never
    // pulses every other card between .55 and 1.
    viewport.dataset.comparisonOnly = data.comparison?.only ? '1' : '';
    if (!data.comparison?.only) delete viewport.dataset.comparisonOnly;
    if (live) {
      const realMatches=[...matches].filter(id=>!sourceById.get(id)?.diffGhost && matches.has(id)).length;
      live.textContent = summaryText(realMatches, visibleCount, ghostCount);
      // A read in flight must still repaint the status record even when the canvas
      // did not move with it (the retained backdrop is never rebuilt by the read).
      refreshSnapshotStatus();
    }
    const message = document.querySelector('#graph-message');
    message.hidden = Boolean((visibleCount || groupHiddenIds.size) && (!filtering || visibleMatches || matches.size));
    message.textContent = !displayedSnapshot && hooks.snapshot ? '所选快照不可核验，未显示图谱。' : data.nodes.length ? ui.noMatches : ui.noNodes;
    requestDraw();
  }

  function requestDraw() {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = undefined; draw(); });
  }

  // ---- Motion ------------------------------------------------------------
  // A short, observable acknowledgement of what changed. It never replaces the
  // canvas: shared cards keep their object and position, unchanged cards are
  // not dimmed, and a card that left the snapshot stays only as an inert,
  // aria-hidden visual copy (never a `.graph-node`, never focusable).

  function stopSnapshotMotion({ commit = false } = {}) {
    const motion = snapshotMotion;
    if (!motion) return;
    snapshotMotion = null;
    if (motion.raf) cancelAnimationFrame(motion.raf);
    if (motion.timer) clearTimeout(motion.timer);
    if (motion.finishTimer) clearTimeout(motion.finishTimer);
    for (const [id, points] of motion.positions) {
      const point = positions?.get(id), element = nodeElements.get(id);
      const target = commit ? points.to : points.from;
      if (point) { point.x = target.x; point.y = target.y; }
      if (element) positionCard(element, target);
    }
    activeEdgeTransition = null;
    viewport.classList.remove('is-snapshot-transitioning');
    for (const element of world.querySelectorAll('[data-transition-kind]')) delete element.dataset.transitionKind;
    // A card removed by the new version survives only as an inert exit copy.
    // It leaves for good here; the live card is already gone.
    for (const element of world.querySelectorAll('.graph-node-exit')) element.remove();
    updateBounds();
    positionGroupElements();
    requestDraw();
    // A finished motion leaves the status line describing what is on screen,
    // never the "transition" wording a running one uses.
    if (!missingSnapshot && !loadingSample) refreshSnapshotStatus();
    try { graphView.dispatchEvent(new CustomEvent('continuity:snapshot-settled')); } catch { /* Optional host hook. */ }
    // The final frame is where a comparison requested during the scrub lands.
    const queued = queuedComparison;
    queuedComparison = null;
    if (queued !== null) {
      pendingComparison = queued.next;
      repaintComparison();
    }
    settleSnapshotNotice();
  }

  function finishSnapshotMotion() { stopSnapshotMotion({ commit: true }); }

  function settleSnapshotNotice() {
    if (missingSnapshot || loadingSample) return;
    refreshSnapshotStatus();
  }

  function closeNodeDetailsForSnapshot() {
    if (!nodeDialog) return;
    nodeDialogOpener = null;
    if (nodeDialog.open && typeof nodeDialog.close === 'function') nodeDialog.close();
    else nodeDialog.removeAttribute('open');
  }

  function elementsFor(nodeId) {
    const card = nodeElements.get(nodeId);
    if (!card) return [];
    const inner = card.querySelector('.graph-node-select');
    return inner ? [card, inner] : [card];
  }

  // Which cards changed, by stable id. A card compares by its own content, not
  // by where the layout happened to put it.
  function cardChanges(previousGraph, nextGraph, supplied) {
    const kinds = new Map();
    const before = new Map((previousGraph?.nodes || []).map((node) => [node.id, node]));
    const after = new Map((nextGraph?.nodes || []).map((node) => [node.id, node]));
    for (const [id, node] of after) {
      const old = before.get(id);
      if (!old) kinds.set(id, 'added');
      else if (!sameCard(old, node)) kinds.set(id, 'changed');
    }
    for (const id of before.keys()) if (!after.has(id)) kinds.set(id, 'removed');
    // A supplied record only *adds* removals it knows about; it never invents a
    // card change of its own.
    for (const [id, change] of Object.entries(supplied?.nodeChanges || {})) {
      if (kinds.has(id) || after.has(id)) continue;
      if (change?.kind === 'removed' && before.has(id)) kinds.set(id, 'removed');
    }
    return kinds;
  }

  // Which relations changed, by stable edge id: a relation counts as changed
  // when it appears, disappears or reconnects.
  function relationChanges(previousGraph, nextGraph) {
    const kinds = new Map();
    const before = new Map((previousGraph?.edges || []).map((edge) => [edge.id, edge]));
    const after = new Map((nextGraph?.edges || []).map((edge) => [edge.id, edge]));
    for (const [id, edge] of after) {
      const old = before.get(id);
      if (!old) kinds.set(id, 'added');
      else if (old.from !== edge.from || old.to !== edge.to || old.kind !== edge.kind || old.label !== edge.label) kinds.set(id, 'changed');
    }
    for (const id of before.keys()) if (!after.has(id)) kinds.set(id, 'removed');
    return kinds;
  }

  function countKinds(map) {
    const total = { added: 0, changed: 0, removed: 0 };
    for (const kind of (map || new Map()).values()) if (kind in total) total[kind] += 1;
    return total;
  }

  // Observable transition state. Edge ids come from the same sets the draw path
  // consumes, so a reported id is one that was really painted as a transition.
  function snapshotMotionStats() {
    const motion = snapshotMotion;
    const live = {
      marked: world.querySelectorAll('[data-transition-kind]').length,
      exits: world.querySelectorAll('.graph-node-exit').length,
      transitioning: viewport.classList.contains('is-snapshot-transitioning'),
    };
    const edges = activeEdgeTransition || { added: new Set(), changed: new Set(), removed: new Set() };
    const edgeIds = {
      added: [...edges.added],
      changed: [...edges.changed],
      removed: [...edges.removed],
    };
    if (!motion) return { moving: false, cards: { added: 0, changed: 0, removed: 0 }, relations: countKinds(), edgeIds, slides: 0, ...live };
    return { moving: true, cards: countKinds(motion.cards), relations: countKinds(motion.relations), edgeIds, slides: motion.positions.size, ...live };
  }

  // `previousPoints`, the previous exact graph and its layout describe what the
  // reader saw a moment ago: the motion only ever reads them (removed cards keep
  // their old spot, removed relations keep their old route), it never re-lays.
  const prefersReducedMotion = () => reducedMotion?.matches === true;

  // One frame loop paints every moving card *and* every fading relation of this
  // change. Cards the reader already saw do not slide; relations it did not
  // touch keep their exact alpha.
  // `outgoingLayer` is *the tree that is leaving*, read before the switch writes
  // the incoming one into `positions`/`groupHiddenIds`/`nodeElements`: only its
  // author can say which of its cards were really on screen.
  function beginSnapshotMotion({
    previousPoints, previousGraph, previousLayout, cardKinds, relationKinds, entering, exits, outgoingLayer,
  }) {
    settleSnapshotNotice();
    if (prefersReducedMotion()) { stopSnapshotMotion({ commit: true }); return; }
    // The outgoing tree's own layer: which of its cards were really on screen and
    // whether its cross-links were on. Captured by the caller before the switch
    // rewrote this canvas.
    const oldShowCross = outgoingLayer ? outgoingLayer.showCross : true;
    const oldWasVisible = (id) => outgoingLayer ? outgoingLayer.visibleNodes.has(id) : !groupHiddenIds.has(id);
    const slides = new Map();
    for (const [id, point] of positions || []) {
      const from = previousPoints.get(id);
      if (!from || (Math.abs(from.x - point.x) < .5 && Math.abs(from.y - point.y) < .5)) continue;
      if (!nodeElements.has(id)) continue;
      slides.set(id, { from: { x: from.x, y: from.y }, to: { x: point.x, y: point.y } });
    }
    // The relations that may fade are the ones this change touched *and* that
    // could really be on screen in one of the two trees; the draw path is what
    // actually paints and reports. The two sides are judged separately, and each
    // by a record from *its own* graph: a stable id may be re-pointed at new
    // endpoints, and the outgoing endpoints need not even exist in the incoming
    // tree (a fold can drop them from its layout). Reading the incoming edge
    // first and bailing out on unknown endpoints is exactly what used to lose a
    // really-painted fade-out.
    const incomingEdgeById = new Map(layout.edges.map((edge) => [edge.id, edge]));
    const outgoingEdgeById = new Map((previousLayout?.edges || []).map((edge) => [edge.id, edge]));
    // Whether cross-links are on *here* (this canvas, after the switch).
    const liveShowCross = Boolean(document.querySelector('#graph-cross')?.checked);
    const hasLivePoint = (id) => Boolean(positions.get(id));
    const liveSideShown = (edge) => Boolean(edge) && (edge.hierarchical || liveShowCross || edge.diff)
      && hasLivePoint(edge.from) && hasLivePoint(edge.to)
      && !groupHiddenIds.has(edge.from) && !groupHiddenIds.has(edge.to)
      && Boolean(nodeElements.get(edge.from)) && Boolean(nodeElements.get(edge.to))
      && !nodeElements.get(edge.from)?.hidden && !nodeElements.get(edge.to)?.hidden;
    const hasOldPoint = (id) => Boolean(previousPoints.get(id));
    const oldSideShown = (edge) => Boolean(edge) && (edge.hierarchical || oldShowCross || edge.diff)
      && hasOldPoint(edge.from) && hasOldPoint(edge.to) && oldWasVisible(edge.from) && oldWasVisible(edge.to);
    const active = new Map();
    for (const [edgeId, kind] of relationKinds) {
      // 'removed' has no incoming edge at all; 'added' has no outgoing one.
      const live = kind === 'removed' ? null : incomingEdgeById.get(edgeId);
      const old = kind === 'added' ? null : outgoingEdgeById.get(edgeId);
      if (liveSideShown(live) || oldSideShown(old)) active.set(edgeId, kind);
    }
    // Removed relations are not in the new graph at all: they are painted from
    // the previous layout and its old routing, at their last known place, and
    // they fade *out* — they never briefly brighten back to full.
    const ghosts = [];
    // Relations that changed keep whichever halves really exist: the old drawing
    // (from its own route) when the outgoing graph has that record on screen, and
    // the new drawing when this graph has it on screen. A half that has no
    // record at all — a re-pointed id whose old endpoint is gone from the *old*
    // layout — simply has nothing to paint and is dropped.
    const oldEdges = new Map();
    if (previousLayout) {
      const oldPoints = new Map(previousLayout.nodes.map((node) => [node.id, node]));
      for (const edge of previousLayout.edges) {
        const kind = relationKinds.get(edge.id);
        if (kind === 'removed') {
          if (oldPoints.has(edge.from) && oldPoints.has(edge.to)) ghosts.push({ edge, points: oldPoints });
        } else if (kind === 'changed') {
          oldEdges.set(edge.id, { edge, points: oldPoints });
        }
      }
    }
    const changedCards = new Map([...cardKinds]);
    // A really visible card that left this version is an animation of its own,
    // even with no relation touching it: `changedCards` only carries non-removed
    // kinds, so a lone removed card would otherwise be dropped by the guard and
    // its exit copy never mounted. A hidden or comparison-ghost removal is not a
    // visible exit and must not keep the motion alive.
    const visibleExits = (exits || []).some((record) => record.visible);
    if (!active.size && !slides.size && !ghosts.length && !visibleExits
      && ![...changedCards.values()].some((kind) => kind !== 'removed')) {
      settleSnapshotNotice();
      return;
    }
    // A changed relation keeps each half that this change really painted: a
    // stable id may be re-pointed at new endpoints, or an old endpoint may no
    // longer reach a layout at all. The old record fades out from its own route
    // and the live record fades in from this graph's route independently; either
    // may be missing, and each is skipped on its own layer policy. Both report
    // under the same stable id (see `drawEdge`), so a semi-faded line is never
    // mistaken for absent just because one half had no record.
    activeEdgeTransition = { added: new Set(), changed: new Set(), removed: new Set(), applied: false };
    snapshotMotion = {
      cards: changedCards,
      entering: new Set(entering),
      relations: active,
      removedEdges: ghosts,
      oldEdges,
      // The outgoing tree's own layer facts, as captured before the switch
      // rewrote this canvas: the fading-out halves are painted under the
      // visibility they had, never under the incoming graph's.
      layer: outgoingLayer ? {
        visibleNodes: new Set(outgoingLayer.visibleNodes),
        showCross: outgoingLayer.showCross,
      } : null,
      positions: slides,
      progress: 0,
      painted: false,
      startedAt: performance.now(),
      duration: snapshotMotionDuration,
      raf: 0,
      timer: 0,
    };
    viewport.classList.add('is-snapshot-transitioning');
    // A card removed by this switch survived `rebuild` only as a recorded copy of
    // the card that was really on screen; its live element is gone.
    for (const record of exits || []) markSnapshotExit(record);
    for (const [id, kind] of changedCards) {
      if (kind !== 'added' && kind !== 'changed') continue;
      for (const element of elementsFor(id)) setAttribute(element, 'data-transition-kind', kind);
    }
    const animate = (now) => {
      const motion = snapshotMotion;
      if (!motion) return;
      const progress = Math.min(1, Math.max(0, (now - motion.startedAt) / motion.duration));
      motion.progress = progress;
      const eased = 1 - Math.pow(1 - progress, 3);
      for (const [id, step] of motion.positions) {
        const point = positions.get(id), element = nodeElements.get(id);
        if (!point || !element) continue;
        point.x = step.from.x + (step.to.x - step.from.x) * eased;
        point.y = step.from.y + (step.to.y - step.from.y) * eased;
        positionCard(element, point);
      }
      if (motion.positions.size) { updateBounds(); positionGroupElements(); }
      requestDraw();
      if (progress < 1) motion.raf = requestAnimationFrame(animate);
      else stopSnapshotMotion({ commit: true });
    };
    snapshotMotion.raf = requestAnimationFrame(animate);
    // Duration is the only timer: a frame loop that was throttled still settles.
    snapshotMotion.timer = window.setTimeout(() => { if (snapshotMotion) stopSnapshotMotion({ commit: true }); }, snapshotMotionDuration + 160);
  }

  // The exit overlay is a clone of the card that was really on screen: the live
  // element (and its focusable controls) leave the world immediately, so a
  // removed card can never be reached by keyboard or assistive tech. The clone
  // is already detached from the world when it arrives here, so its recorded
  // old parent is what it is mounted back into.
  function markSnapshotExit(record) {
    const card = record?.element;
    if (!card) return;
    // A hidden (folded/filtered) or comparison-ghost removal was never a visible
    // exit: it already left the DOM in `rebuild` and gets no animated copy.
    if (record.visible === false) return;
    const clone = card.cloneNode(true);
    // A clone is not a card: it must never be found as `.graph-node`, and its old
    // inline style keeps it exactly where the reader last saw it.
    clone.classList.remove('graph-node', 'graph-diff-ghost');
    clone.classList.add('graph-node-exit');
    clone.removeAttribute('data-node-id');
    clone.removeAttribute('data-diff');
    clone.removeAttribute('data-transition-kind');
    clone.dataset.exitingId = record.element.dataset.nodeId || record.id || '';
    clone.setAttribute('aria-hidden', 'true');
    clone.inert = true;
    for (const control of clone.querySelectorAll?.('button,a,input,select,textarea,[tabindex]') || []) {
      control.tabIndex = -1;
      control.inert = true;
      control.setAttribute('aria-hidden', 'true');
    }
    const parent = record.parent?.isConnected ? record.parent : world;
    const next = record.next?.parentNode === parent ? record.next : null;
    parent.insertBefore(clone, next);
  }

  // How visible a touched relation is right now: an added one fades in (t), a
  // removed one fades out (1-t). A changed one is a pair, and the draw path
  // passes its two halves explicitly (old 1-t, live t), so this rule is shared,
  // not duplicated. Unchanged relations never reach this function.
  function relationFade(kind, progress) {
    const t = Math.min(1, Math.max(0, progress));
    if (kind === 'added' || kind === 'changed') return t;
    return 1 - t;
  }

  function edgePath(edge, points) {
    const from = points.get(edge.from), to = points.get(edge.to);
    if (!from || !to) return null;
    const forward = to.x > from.x;
    const x1 = from.x + (forward ? (from.width || 224) : 0);
    const x2 = to.x + (forward ? 0 : (to.width || 224));
    const y1 = from.y + (from.height || 128) / 2;
    const y2 = to.y + (to.height || 128) / 2;
    const child = to.parentId === from.id ? to : from.parentId === to.id ? from : null;
    const customIds=points.customIds || new Set();
    const shelf = child?.shelf && !customIds.has(from.id) && !customIds.has(to.id) ? child.shelf : null;
    const parent = child === to ? from : to;
    let route = shelf ? [[parent.x + parent.width,parent.y + parent.height/2],
      [shelf.laneX,parent.y + parent.height/2],[shelf.laneX,shelf.laneY],
      [child.x + child.width/2,shelf.laneY],[child.x + child.width/2,child.y]] : null;
    if (route && child === from) route.reverse();
    if (route) {
      const d=`M${route[0][0]} ${route[0][1]} `+route.slice(1).map((point)=>`L${point[0]} ${point[1]}`).join(' ');
      return {d,x:(route[2][0]+route[3][0])/2,y:(route[2][1]+route[3][1])/2};
    }
    const bend = Math.max(35, Math.abs(x2 - x1) / 2);
    const c1 = x1 + (forward ? bend : -bend), c2 = x2 + (forward ? -bend : bend);
    return {d:`M${x1} ${y1} C${c1} ${y1},${c2} ${y2},${x2} ${y2}`,x:.125*x1+.375*c1+.375*c2+.125*x2,y:(y1+y2)/2};
  }

  function clearSnapshotTransition() { stopSnapshotMotion({ commit: true }); }

  // Small maps keep the host's preferred scale. Dense outlines fit the actual
  // workspace, including the toolbar, instead of inheriting a clipped 1:1 view.
  const fitFloor = Number.isFinite(hooks.fitFloor) ? Math.min(1, Math.max(.05, hooks.fitFloor)) : .56;

  // ---- Snapshot identity --------------------------------------------------
  // Two facts are never one substitute for the other: which version is
  // requested, and which version is actually on screen. The reader hears them
  // from the time axis note (role=status, already on the page before any read),
  // while the clipped strip and the card summary carry them for tooling only —
  // the summary sits in the heading, so a longer sentence there would reflow
  // the page and move the canvas mid-read.

  const snapChannel = typeof hooks.snapshot === 'object' && hooks.snapshot !== null;
  const doc = document;
  const snapshotStatus = doc.querySelector('#graph-snapshot-status');
  const snapshotLoadingPlate = doc.querySelector('#graph-snapshot-loading');
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)') || null;
  // A reader who switches reduced motion on mid-scrub is settled at once: a
  // running animation is not left to end on its own schedule. Registered here,
  // after `reducedMotion` exists — a listener above it would hit its TDZ.
  reducedMotion?.addEventListener?.('change', () => {
    if (prefersReducedMotion() && snapshotMotion) stopSnapshotMotion({ commit: true });
  });
  // While a read is verified, the previous verified graph stays as a dimmed
  // backdrop and every *graph* interaction goes with it: the canvas, the zoom and
  // pan tools, the filters, the arrange panel, the cross-link switch, the view
  // switch, the list and the inspector. The time axis and the transitional veil
  // are descendants of `#graph-view` but must stay usable, so `#graph-view` is
  // never the inert root; the interactive subtrees are named one by one and the
  // axis/veil are removed if a chosen root would contain them.
  const snapshotTimeAxisHost = doc.querySelector('#graph-time');
  const snapshotInertRoots = [
    viewport,
    doc.querySelector('#list-view'),
    doc.querySelector('#view-controls'),
    doc.querySelector('.graph-heading-actions'),
    doc.querySelector('.graph-filters'),
    doc.querySelector('#graph-arrange-panel'),
    doc.querySelector('.graph-legend'),
  ].filter((element) => element && !(snapshotTimeAxisHost && element.contains(snapshotTimeAxisHost)));
  const snapshotTimeAxis = doc.querySelector('#graph-time-range');
  const snapshotTimeNote = doc.querySelector('#graph-time-note');
  let pendingSnapshotSample = null;
  let snapshotInertState = [];

  function snapshotIdentity(snapshot) {
    if (!snapshot) return null;
    return { key: snapshot.key ?? null, label: snapshot.label ?? null, current: snapshot.current === true };
  }

  // The version number an identity describes, when its key carries one. Used
  // only to *name* what is on screen: it never selects or substitutes a graph.
  function infoVersion(info) {
    if (!info) return null;
    if (info.version != null) return String(info.version);
    // A snapshot key is exact JSON (`{"version":2,"digest":"sha256:..."}`); read
    // the version out of it rather than guessing from the trailing digits of a
    // hash. Anything that does not parse falls back to an explicit label.
    const raw = info.key;
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.version != null) return String(parsed.version);
      } catch { /* not a JSON key: fall through to the text form */ }
      const explicit = /(?:^|[^0-9])v(?:ersion)?[^0-9]{0,3}(\d+)/i.exec(raw);
      if (explicit) return explicit[1];
    }
    if (info.stateVersion != null) return String(info.stateVersion);
    return null;
  }

  function snapshotInfo() {
    return displayedSnapshot ? { ...displayedSnapshot.info } : null;
  }

  // The axis note is the reader's channel for these two facts; the summary and
  // the clipped strip below only repeat them for tooling when it exists.
  function axisNoteSpeaks() {
    return Boolean(snapshotTimeNote && snapshotTimeNote.textContent.trim());
  }

  // The requested version (a number) of the read in flight, if any.
  function requestedVersion() {
    const sample = pendingSnapshotSample;
    if (!sample) return null;
    const value = sample.stateVersion ?? sample.version ?? null;
    return value == null ? null : String(value);
  }

  // Which tree is on screen, in one line. It is read by tooling and kept in the
  // DOM as the surface's own record, never as a block that pushes the canvas:
  // the card summary and the axis note already say this to the reader.
  function displayedText() {
    const shown = displayedSnapshot;
    if (!shown) return axisNoteSpeaks() ? '画面：无已核验的树（时间轴已说明）' : '画面：无已核验快照';
    const label = shown.info.label || (shown.info.current ? '当前' : '历史快照');
    return '画面：' + label + (shown.info.current ? '（当前）' : '（历史 · 只读）');
  }

  function requestText() {
    if (axisNoteSpeaks()) return `正在核验 v${requestedVersion() ?? '?'}（时间轴已说明）`;
    return `正在请求 v${requestedVersion() ?? '?'}；该版本核验成功前不替换画面。`
      + (displayedSnapshot
        ? '当前画面是上一幅已核验图谱，不是目标版本，仅作过渡；'
        : '画面暂无可显示内容；')
      + '读取期间图谱操作暂停，时间轴仍可用';
  }

  function setSnapshotStatus(kind, text) {
    if (!snapshotStatus) return;
    // The signature is the text that will actually be shown, not a constant
    // kind: two scrubs in a row (v2 then v1) must repaint the note even though
    // both are "a read in flight".
    const parts = text ? snapshotStatusNodes(kind) : [];
    const shownText = parts.join('');
    const signature = kind + '\u0000' + shownText;
    if (signature === snapshotStatusSignature) return;
    snapshotStatusSignature = signature;
    // One leaf-only text node, and the box is a clipped 1px surface (CSS), so
    // even the paint is near-zero work and nothing can reflow the canvas, the
    // axis, the legend or the heading when a read announces itself. The reader
    // hears those same two facts from the axis note (role=status); this surface
    // is aria-hidden and exists for tooling and tests.
    snapshotStatus.hidden = kind !== 'loading';
    snapshotStatus.dataset.kind = kind;
    for (const element of [graphView, viewport]) {
      if (text) element.dataset.snapshot = kind;
      else delete element.dataset.snapshot;
    }
    snapshotStatus.textContent = snapshotStatus.hidden ? '' : shownText;
  }
  let snapshotStatusSignature = '';

  // The one-line record a read in flight leaves for tooling. It names the tree
  // that is still on screen and, separately, the version it is NOT; the axis
  // note says the same thing to the reader.
  function snapshotStatusNodes(kind) {
    const parts = [displayedText()];
    if (kind === 'loading') parts.push(requestText());
    return parts;
  }

  function refreshSnapshotStatus() {
    if (!snapChannel) { setSnapshotStatus('static', ''); return; }
    if (pendingSnapshotSample) { setSnapshotStatus('loading', 'loading'); return; }
    if (!displayedSnapshot) { setSnapshotStatus('none', 'none'); return; }
    setSnapshotStatus(displayedSnapshot.info.current ? 'current' : 'history', 'shown');
  }

  // ---- One view per exact snapshot ---------------------------------------
  // A view is everything the reader configured on ONE exact snapshot: camera,
  // disclosure, selection, filters, the cross-link toggle, arrange/groups/drags
  // and the world coordinates of its cards. It is plain data, so an equal view
  // compares equal after a round trip through this module.

  const storedPosition = (point) => ({
    x: Number.isFinite(point?.x) ? point.x : 0,
    y: Number.isFinite(point?.y) ? point.y : 0,
    width: Number.isFinite(point?.width) ? point.width : 224,
    height: Number.isFinite(point?.height) ? point.height : 128,
    ...(point?.shelf ? { shelf: { laneX: point.shelf.laneX, laneY: point.shelf.laneY } } : {}),
  });

  function viewModeNow() {
    return document.querySelector('[data-view="list"][aria-pressed="true"]') ? 'list' : 'graph';
  }

  function captureSnapshotView() {
    const filteringNow = Boolean(filtering);
    const filters = filteringNow && hasFilters ? { search: search.value, status: status.value, kind: kind.value } : null;
    const hidden = new Set(groupHiddenIds);
    // A card's world coordinates are the ones the reader sees; group-hidden
    // cards have none on screen, so their coordinates are not recorded.
    const points = [...(positions || [])]
      .filter(([id]) => !hidden.has(id) && !sourceById.get(id)?.diffGhost)
      .map(([id, point]) => [id, storedPosition(point)]);
    return {
      selectedId,
      scale, tx, ty, manualView,
      collapsed: [...collapsed],
      arrangeMode,
      focusRoot,
      focusSet: focusSet ? [...focusSet] : null,
      multiSelected: [...multiSelected],
      groups: groups.map((group) => ({ ...group, nodeIds: [...group.nodeIds] })),
      customPositions: [...customPositions].map(([id, point]) => [id, storedPosition(point)]),
      filtering: filteringNow,
      filters,
      filterCollapsed: filteringNow && filterCollapsed ? [...filterCollapsed] : null,
      matches: filteringNow ? [...matches] : null,
      crossLinks: crossLinks ? crossLinks.checked !== false : defaultCrossLinks,
      viewMode: viewModeNow(),
      positions: points,
    };
  }

  function copyView(view) {
    if (!view) return null;
    return {
      ...view,
      collapsed: [...(view.collapsed || [])],
      focusSet: view.focusSet ? [...view.focusSet] : null,
      multiSelected: [...(view.multiSelected || [])],
      groups: (view.groups || []).map((group) => ({ ...group, nodeIds: [...group.nodeIds] })),
      customPositions: (view.customPositions || []).map(([id, point]) => [id, storedPosition(point)]),
      filters: view.filters ? { ...view.filters } : null,
      filterCollapsed: view.filterCollapsed ? [...view.filterCollapsed] : null,
      matches: view.matches ? [...view.matches] : null,
      positions: (view.positions || []).map(([id, point]) => [id, storedPosition(point)]),
    };
  }

  // A stored view is replayed as data: ids that no longer exist in this exact
  // snapshot are dropped, everything else is kept verbatim. Cards the view never
  // had a selection for stay unselected — no card is invented as "selected".
  function alignView(view, graph) {
    const ids = new Set((graph?.nodes || []).map((node) => node.id));
    const kept = (list) => (list || []).filter((id) => ids.has(id));
    return {
      ...view,
      selectedId: ids.has(view.selectedId) ? view.selectedId : null,
      collapsed: kept(view.collapsed),
      focusRoot: ids.has(view.focusRoot) ? view.focusRoot : null,
      focusSet: view.focusSet ? kept(view.focusSet) : null,
      multiSelected: kept(view.multiSelected),
      groups: (view.groups || []).map((group) => ({ ...group, nodeIds: kept(group.nodeIds) })).filter((group) => group.nodeIds.length),
      customPositions: (view.customPositions || []).filter(([id]) => ids.has(id)),
      filterCollapsed: view.filterCollapsed ? kept(view.filterCollapsed) : null,
      matches: view.matches ? kept(view.matches) : null,
      positions: (view.positions || []).filter(([id]) => ids.has(id)),
    };
  }

  // Cards of one snapshot: shared ids keep the outgoing world coordinates (and
  // never move), every other card takes this snapshot's own deterministic slot,
  // and a slot that would land on a card already on the canvas is pushed to the
  // first free lane below it.
  function placeSnapshotCards(graph, inherited) {
    const saved = new Map(inherited || []);
    const laidOut = buildLayout(graph.nodes, graph.edges);
    const planned = new Map();
    for (const node of laidOut.nodes) {
      const previous = saved.get(node.id);
      // A card the reader already saw keeps its exact world coordinates; the
      // card's own id is carried so the lane test below can skip it.
      const shelf = previous?.shelf || node.shelf;
      planned.set(node.id, {
        id: node.id,
        x: previous ? previous.x : node.x,
        y: previous ? previous.y : node.y,
        width: node.width,
        height: node.height,
        ...(shelf ? { shelf: { ...shelf } } : {}),
      });
    }
    // Cards already on the canvas that this snapshot does not place itself.
    const boxes = [...(positions?.values() || [])].filter((point) => !planned.has(point.id));
    for (const node of laidOut.nodes) {
      if (saved.has(node.id)) { boxes.push(planned.get(node.id)); continue; }
      const point = planned.get(node.id);
      if (boxes.some((box) => Math.abs(box.x - point.x) < 236 && Math.abs(box.y - point.y) < 140)) {
        const lane = boxes.filter((box) => Math.abs(box.x - point.x) < 236).reduce((lowest, box) => Math.max(lowest, box.y + box.height), 24);
        planned.set(node.id, { ...point, y: lane + 24, shelf: undefined });
      }
      boxes.push(planned.get(node.id));
    }
    return { points: planned, laidOut };
  }

  // The coordinates a view may hand over: only ids the target snapshot has, and
  // only those the reader actually saw.
  function sharedPositions(view, graph) {
    const ids = new Set((graph?.nodes || []).map((node) => node.id));
    const kept = new Map();
    for (const [id, point] of view?.positions || []) if (ids.has(id)) kept.set(id, { ...point });
    return kept;
  }

  // Replays one view over the canvas state it belongs to.
  function applyView(view) {
    const ids = new Set(sourceById.keys());
    const kept = (list) => [...new Set((list || []).filter((id) => ids.has(id)))];
    collapsed.clear();
    for (const id of kept(view.collapsed)) collapsed.add(id);
    customPositions = new Map((view.customPositions || []).filter(([id]) => ids.has(id))
      .map(([id, point]) => [id, { x: storedPosition(point).x, y: storedPosition(point).y }]));
    groups = (view.groups || []).map((group) => ({ ...group, nodeIds: kept(group.nodeIds) })).filter((group) => group.nodeIds.length);
    multiSelected = new Set(kept(view.multiSelected));
    // A captured view is replayed exactly: "nothing selected" stays nothing
    // selected, it is not silently replaced by the first card.
    selectedId = Object.prototype.hasOwnProperty.call(view, 'selectedId')
      ? (ids.has(view.selectedId) ? view.selectedId : null)
      : data.nodes[0]?.id;
    baseSelectedId = selectedId;
    focusRoot = ids.has(view.focusRoot) ? view.focusRoot : null;
    focusSet = focusRoot && view.focusSet ? new Set(kept(view.focusSet)) : null;
    filtering = Boolean(view.filtering && view.filters && hasFilters);
    matches = filtering ? new Set(kept(view.matches)) : new Set(ids);
    filterCollapsed = filtering && Array.isArray(view.filterCollapsed) ? new Set(kept(view.filterCollapsed)) : null;
    if (hasFilters) {
      const values = filtering ? view.filters : { search: '', status: '', kind: '' };
      search.value = String(values?.search ?? '');
      status.value = String(values?.status ?? '');
      kind.value = String(values?.kind ?? '');
    }
    if (crossLinks && typeof view.crossLinks === 'boolean') crossLinks.checked = view.crossLinks;
    if (Number.isFinite(view.scale) && view.scale > 0 && Number.isFinite(view.tx) && Number.isFinite(view.ty)) {
      scale = view.scale; tx = view.tx; ty = view.ty; manualView = view.manualView === true;
    }
    arrangeMode = view.arrangeMode === true;
    viewport.classList.toggle('is-arranging', arrangeMode);
    if (!arrangeMode) { multiSelected.clear(); if (groupForm) groupForm.hidden = true; }
    if (view.viewMode) setView(view.viewMode);
    updateFocusButton();
    updateArrangeUI();
    updateMultiUI();
  }

  // The cards of the exact snapshot that match the filters, by stable id. Its
  // text is the snapshot's own recorded text; only a static graph (no snapshot
  // channel) may read the list DOM, which mirrors that same single version.
  function matchingSnapshotNodes() {
    if (!hasFilters) return new Set(baseGraph.nodes.map((node) => node.id));
    const query = search.value.trim().toLocaleLowerCase(), found = new Set();
    for (const node of baseGraph.nodes) {
      const text = nodeSearchText(node);
      if ((!query || text.includes(query)) && (!status.value || node.status === status.value) && (!kind.value || node.kind === kind.value)) found.add(node.id);
    }
    return found;
  }

  function fit({ overview = false } = {}) {
    if (!width || !height) return;
    const topSpace = (document.querySelector('.graph-toolbox')?.offsetHeight || 52) + 30;
    const bottomSpace = 112;
    const availableHeight = Math.max(100, height - topSpace - bottomSpace);
    const fittedScale = () => layout.width ? Math.min(1, (width - 32) / layout.width, availableHeight / layout.height) : 1;
    // A thousand miniature cards are not a readable overview. Fold display
    // branches only on this explicit command; zoom/pan never changes disclosure.
    if (overview && !filtering && layout.nodes.length > 18 && fittedScale() < .48) {
      collapseOverview();
      rebuild();
    }
    const floor = data.nodes.length > 18 ? (overview || collapsed.size ? .48 : fitFloor) : overview ? .05 : fitFloor;
    const fitted = fittedScale();
    scale = Math.max(floor, fitted);
    const contentWidth = layout.width * scale;
    tx = contentWidth <= width - 16 ? (width - contentWidth) / 2 : 16;
    ty = topSpace + Math.max(0, (availableHeight - layout.height * scale) / 2);
    // When the readable floor makes the graph larger than the viewport, a
    // top-left fit would leave the selected root below the fold. Center on the
    // selected node instead; panning and the minimap cover the rest.
    let focus = positions?.get(selectedId);
    for (let id = hierarchy.get(selectedId)?.parentId; !focus && id != null; id = hierarchy.get(id)?.parentId) focus = positions.get(id);
    if (fitted < floor && focus) {
      // Put the focus near the left edge so its outgoing branches, which run
      // left-to-right, get the remaining width.
      tx = 64 - focus.x * scale;
      ty = height / 2 - (focus.y + focus.height / 2) * scale;
    }
    manualView = false;
    viewport.dataset.manualView = 'false';
    // Background tabs may suspend animation frames. Keep their first fit valid.
    draw();
    requestDraw();
  }

  function zoom(next, x = width / 2, y = height / 2) {
    const previous = scale;
    scale = Math.max(.05, Math.min(2.5, next));
    tx = x - (x - tx) * scale / previous;
    ty = y - (y - ty) * scale / previous;
    manualView = true;
    requestDraw();
  }

  function draw() {
    if (!width || !height || graphView.hidden) return;
    const dpr = window.devicePixelRatio || 1;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);
    context.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * tx, dpr * ty);
    const showCross = document.querySelector('#graph-cross').checked;
    const detail = scale < .48 ? 'overview' : scale < .9 ? 'compact' : 'full';
    if (viewport.dataset.detail !== detail) viewport.dataset.detail = detail;
    const visible = { left: -tx / scale, top: -ty / scale, right: (width - tx) / scale, bottom: (height - ty) / scale };
    drawnEdges = 0;
    culledEdges = 0;
    if (snapshotMotion) {
      // Each frame re-reports only what this frame really strokes; the sets are
      // seeded (so they exist) and filled by `drawEdge` after its own stroke.
      snapshotMotion.painted = true;
      activeEdgeTransition = { added: new Set(), changed: new Set(), removed: new Set(), applied: true };
    }
    const labelledKinds = new Set();
    const paintedRouteSegments = new Set();
    const routeGroups = new Map();
    for (const child of layout.nodes) {
      if (!child.shelf || child.parentId == null) continue;
      const group = routeGroups.get(child.parentId) || { children: [] };
      group.children.push(child);
      routeGroups.set(child.parentId, group);
    }
    // One stroke of one relation. `mode` is explicit, never a reused boolean:
    //   kind  — 'plain' | 'added' | 'removed' | 'changed' (this relation's own
    //           transition kind, so its colour/dash and its receipt are decided
    //           by the same fact);
    //   alpha — the multiplier this stroke applies on top of the ordinary
    //           filter/focus base (an old drawing, or one half of a cross-fade);
    //   side  — 'live' paints the real relation (arrow, label, receipt), 'old'
    //           paints only the fading-out old route of a changed relation.
    const drawEdge = (edge, emphasize = true, points = positions, mode = null) => {
      const kind = mode?.kind || 'plain';
      const side = mode?.side || 'live';
      const multiply = Number.isFinite(mode?.alpha) ? Math.min(1, Math.max(0, mode.alpha)) : 1;
      if (!(multiply > 0)) return;
      const from = points.get(edge.from);
      const to = points.get(edge.to);
      if (!from || !to) return;
      const forward = to.x > from.x;
      const x1 = from.x + (forward ? from.width : 0);
      const x2 = to.x + (forward ? 0 : to.width);
      const y1 = from.y + from.height / 2;
      const y2 = to.y + to.height / 2;
      const bend = Math.max(35, Math.abs(x2 - x1) / 2);
      const c1 = x1 + (forward ? bend : -bend);
      const c2 = x2 + (forward ? -bend : bend);
      const child = to.parentId === from.id ? to : from.parentId === to.id ? from : null;
      const shelf = child?.shelf && !customPositions.has(from.id) && !customPositions.has(to.id) ? child.shelf : null;
      const parent = child === to ? from : to;
      const route = shelf ? [[parent.x + parent.width, parent.y + parent.height / 2],
        [shelf.laneX, parent.y + parent.height / 2], [shelf.laneX, shelf.laneY],
        [child.x + child.width / 2, shelf.laneY], [child.x + child.width / 2, child.y]] : null;
      if (route && child === from) route.reverse();
      const routeGroup = shelf ? routeGroups.get(parent.id) : null;
      const xs = route ? route.map((point) => point[0]) : [x1, c1, c2, x2];
      const ys = route ? route.map((point) => point[1]) : [y1, y2];
      const margin = 24 / scale;
      const offscreen = Math.max(...xs) < visible.left - margin || Math.min(...xs) > visible.right + margin
        || Math.max(...ys) < visible.top - margin || Math.min(...ys) > visible.bottom + margin;
      // The layer policy (layer visibility, LOD, off-screen culling) is the same
      // for both ends of a cross-fade; it never depends on which side is painted.
      if (offscreen) {
        culledEdges++;
        return;
      }
      drawnEdges++;
      const connected = emphasize && (edge.from === selectedId || edge.to === selectedId);
      const strokeWidth = edge.diff ? 2.8 : connected ? (data.nodes.length > 40 ? 1.6 : 3.1) : 1.4;
      const outOfFocus = Boolean(focusSet && (!focusSet.has(edge.from) || !focusSet.has(edge.to)));
      const baseAlpha = (filtering && (!matches.has(edge.from) || !matches.has(edge.to))) || outOfFocus ? .2 : 1;
      // The ordinary filter/focus dim is always kept, whichever side or half of a
      // transition this stroke is: a dim relation is never brightened back.
      context.globalAlpha = multiply * baseAlpha;
      // A relation that fades is a real relation: it is reported only when this
      // stroke really traced segments, is visible and at least partially opaque.
      // Each `trace` call returns the number of segments *it* actually appended,
      // so a zero-segment front path (a shelf lane every part of which an earlier
      // stroke already painted) is never stroked from a stale path and is never
      // reported — the casing's segment count can no longer stand in for the
      // foreground one.
      const trace = (layer) => {
        context.beginPath();
        let segments = route ? 0 : 1;
        if (route) {
          for (let index = 1; index < route.length; index++) {
            const start = route[index - 1], end = route[index];
            const horizontal = start[1] === end[1];
            const axis = horizontal ? 0 : 1;
            const low = Math.min(start[axis], end[axis]), high = Math.max(start[axis], end[axis]);
            const candidates = [start[axis], end[axis], ...(routeGroup?.children || []).flatMap((item) => horizontal
              ? [item.x + item.width / 2, item.shelf.laneX]
              : [item.y, item.shelf.laneY, parent.y + parent.height / 2])];
            const stops = [...new Set(candidates.filter((value) => value >= low && value <= high))]
              .sort((a, b) => start[axis] <= end[axis] ? a - b : b - a);
            for (let part = 1; part < stops.length; part++) {
              const a = [...start], b = [...start];
              a[axis] = stops[part - 1];
              b[axis] = stops[part];
              // An old route is painted on purpose side by side with the live
              // one: neither may swallow the other along a shared segment.
              if (side === 'old') {
                segments++;
                context.moveTo(...a);
                context.lineTo(...b);
                continue;
              }
              const key = layer + ':' + (horizontal ? 'h:' + a[1] : 'v:' + a[0]) + ':'
                + Math.min(a[axis], b[axis]) + ':' + Math.max(a[axis], b[axis]);
              if (paintedRouteSegments.has(key)) continue;
              paintedRouteSegments.add(key);
              segments++;
              context.moveTo(...a);
              context.lineTo(...b);
            }
          }
        } else {
          context.moveTo(x1, y1);
          context.bezierCurveTo(c1, y1, c2, y2, x2, y2);
        }
        return segments;
      };
      context.setLineDash(edge.hierarchical ? [] : [5 / scale, 5 / scale]);
      if(edge.diff)context.setLineDash((edge.diff==='removed'?[3,4]:edge.diff==='added'?[9,3]:[9,3,2,3]).map(n=>n/scale));
      if (connected) {
        // A narrow background-tone casing keeps the highlighted relationship
        // legible where unrelated lines cross it. Same dash pattern, no glow.
        context.strokeStyle = '#f1f5f9';
        context.lineWidth = (strokeWidth + (data.nodes.length > 40 ? .8 : 1.6)) / scale;
        if (trace(connected ? 'selected-casing' : 'casing') > 0) context.stroke();
      }
      // The selected relationships reuse the selection blue so the highlight
      // reads as part of the same selection, not a separate decoration.
      context.strokeStyle = connected ? (data.nodes.length > 40 ? '#58728d' : '#2949a7') : edge.hierarchical ? '#8ca2bc' : '#a2a3b5';
      if(edge.diff)context.strokeStyle={added:'#246b54',removed:'#9a4038',changed:'#855c12'}[edge.diff];
      context.fillStyle = context.strokeStyle;
      context.lineWidth = strokeWidth / scale;
      // The foreground always traces its own path; only a non-empty path gets a
      // stroke, a receipt and an arrow/label. A zero-segment shelf line is a
      // relation an earlier stroke already drew in full: it is not visible here.
      const foreground = trace(connected ? 'selected' : edge.hierarchical ? 'hierarchy' : 'cross');
      const completed = foreground > 0;
      if (completed) context.stroke();
      // A transition is reported from the real stroke, after it was painted:
      // only a stroke that traced something, is on screen and is at least partly
      // opaque counts, whichever side of the cross-fade it is. A half the layer
      // policy keeps off screen is neither painted nor reported.
      if (kind !== 'plain' && completed && multiply > 0 && activeEdgeTransition) {
        activeEdgeTransition[kind]?.add(edge.id);
      }
      context.setLineDash([]);
      // An old drawing (the old route of a changed relation) is a fade-out only:
      // no arrow, no label, no receipt.
      if (side === 'old') return;
      const arrowLength = (connected ? 9 : 6) / scale;
      const arrowHalf = (connected ? 4.5 : 3) / scale;
      const tip = route?.at(-1) ?? [x2, y2];
      const previous = route?.at(-2) ?? [c2, y2];
      const angle = Math.atan2(tip[1] - previous[1], tip[0] - previous[0]);
      context.beginPath();
      context.moveTo(...tip);
      context.lineTo(tip[0] - Math.cos(angle) * arrowLength - Math.sin(angle) * arrowHalf, tip[1] - Math.sin(angle) * arrowLength + Math.cos(angle) * arrowHalf);
      context.lineTo(tip[0] - Math.cos(angle) * arrowLength + Math.sin(angle) * arrowHalf, tip[1] - Math.sin(angle) * arrowLength - Math.cos(angle) * arrowHalf);
      context.fill();
      const label = (edge.diff?{added:'＋ ',removed:'− ',changed:'~ '}[edge.diff]:'')+(edge.label ?? edge.kind);
      const labelX = route ? (route[2][0] + route[3][0]) / 2 : .125 * x1 + .375 * c1 + .375 * c2 + .125 * x2;
      const labelY = route ? (route[2][1] + route[3][1]) / 2 : (y1 + y2) / 2;
      // Labels would collide in a dense overview. Keep them for the selected
      // relationships, and show every label once the reader zooms in.
      if (scale < .48 || (!edge.diff && !connected && (data.nodes.length > 40 || scale < .72))) return;
      if (labelX < visible.left || labelX > visible.right || labelY < visible.top || labelY > visible.bottom) return;
      if (!edge.diff && data.nodes.length > 40 && labelledKinds.has(edge.kind)) return;
      labelledKinds.add(edge.kind);
      context.font = '11px "Segoe UI", "Microsoft YaHei", sans-serif';
      const labelWidth = context.measureText(label).width;
      context.fillStyle = '#f1f5f9';
      context.fillRect(labelX - labelWidth / 2 - 4, labelY - 9, labelWidth + 8, 18);
      context.fillStyle = connected ? '#365282' : '#5b6c80';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(label, labelX, labelY);
    };
    // Unrelated lines first; the selected node's relationships are painted last
    // so their stronger stroke, arrows and labels stay above unrelated lines.
    const connectedEdges = [];
    const selectedDegree = layout.edges.reduce((count, edge) => count + (edge.from === selectedId || edge.to === selectedId ? 1 : 0), 0);
    const relations = snapshotMotion?.relations;
    const fade = (kind, progress) => relationFade(kind, progress);
    // A changed relation keeps whichever halves really exist: the live record is
    // looked up through this frame's index (never a per-pair scan of every edge),
    // the old record through the outgoing layout it was captured from. Either may
    // be absent — a stable id re-pointed at new endpoints, or an old endpoint that
    // no longer resolves in this layout — and the present half is still painted.
    const changedIds = [];
    if (relations) for (const [edgeId, kind] of relations) if (kind === 'changed') changedIds.push(edgeId);
    // The live-record index is only ever read while painting changed halves, so
    // it is built only for a motion that actually has changed relations.
    const liveEdgeById = changedIds.length
      ? new Map(layout.edges.map((edge) => [edge.id, edge]))
      : null;
    // Relations whose id is in the motion set are painted only by their own
    // halves; the ordinary pass and the connected pass must not also paint them.
    const pairIds = new Set(changedIds);
    const liveShown = (id) => nodeElements.has(id) && !groupHiddenIds.has(id) && !nodeElements.get(id)?.hidden;
    const drawable = (edge) => (edge.hierarchical || showCross || edge.diff)
      && liveShown(edge.from) && liveShown(edge.to);
    // The old side of a cross-fade belongs to the graph that is fading out, so
    // its layer facts are that tree's — captured before the switch rewrote this
    // canvas, never read from the incoming controls. The layer check and the
    // per-side cross-links decision are separate: with cross-links off here, a
    // hierarchy → cross change fades only the old hierarchy half out, and a
    // cross → hierarchy change fades only the new hierarchy half in.
    const outgoing = snapshotMotion?.layer || null;
    const previousShowCross = outgoing ? outgoing.showCross : true;
    const wasVisible = (id) => outgoing ? outgoing.visibleNodes.has(id) : !groupHiddenIds.has(id);
    const oldDrawable = (edge) => (edge.hierarchical || previousShowCross || edge.diff)
      && wasVisible(edge.from) && wasVisible(edge.to);
    // 1. Ordinary relations: exactly one stroke, at their usual alpha, every
    //    frame. An unchanged line is never faded by a neighbour's motion. A
    //    relation the snapshot itself annotates as a diff is a finished fact of
    //    *this* version, so it is drawn full-strength even when its id also
    //    appears in the motion (the motion's fade belongs to ids that really left
    //    or joined the graph — see step 2).
    for (const edge of layout.edges) {
      if (!drawable(edge) || pairIds.has(edge.id)) continue;
      if (edge.from === selectedId || edge.to === selectedId) { connectedEdges.push(edge); continue; }
      const kind = edge.diff ? 'plain' : relations?.get(edge.id) || 'plain';
      drawEdge(edge, true, positions, kind === 'plain' ? null : { kind, alpha: fade(kind, snapshotMotion.progress) });
    }
    const emphasizeConnections = data.nodes.length <= 40 || selectedDegree <= 4;
    for (const edge of connectedEdges) {
      if (pairIds.has(edge.id)) continue;
      const kind = edge.diff ? 'plain' : relations?.get(edge.id) || 'plain';
      drawEdge(edge, emphasizeConnections, positions, kind === 'plain' ? null : { kind, alpha: fade(kind, snapshotMotion.progress) });
    }
    // 2. Relations the new version no longer has: painted from their last real
    //    route and fading out (1 → 0). A removal left the snapshot, so it is
    //    drawn even when the reader has cross-links switched off *here*; whether
    //    the old tree could show it is still the old tree's own decision.
    for (const { edge, points } of snapshotMotion?.removedEdges || []) {
      if (!oldDrawable(edge)) continue;
      drawEdge(edge, false, points, { kind: 'removed', alpha: fade('removed', snapshotMotion.progress) });
    }
    // 3. Changed relations: old route out (1-t), live route in (t). Each half is
    //    judged by its own tree — the old record by the outgoing layer and its own
    //    captured points, the live record by what this graph may show now — and
    //    each is drawn when it really exists and its own policy allows. A half that
    //    cannot be painted is dropped, not drawn from a hidden layer; the other
    //    half is unaffected, and `drawEdge` reports the stable id from whichever
    //    half actually strokes (one side suffices — no pair required).
    if (changedIds.length) {
      const t = Math.min(1, Math.max(0, snapshotMotion.progress));
      for (const edgeId of changedIds) {
        const old = snapshotMotion.oldEdges?.get(edgeId);
        if (old && oldDrawable(old.edge)) {
          drawEdge({ ...old.edge }, false, old.points, { kind: 'changed', side: 'old', alpha: 1 - t });
        }
        const live = liveEdgeById.get(edgeId);
        if (live && drawable(live)) {
          drawEdge(live, emphasizeConnections, positions, { kind: 'changed', side: 'live', alpha: t });
        }
      }
    }
    context.globalAlpha = 1;
    world.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')';
    viewport.style.backgroundPosition = tx + 'px ' + ty + 'px';
    const gridSize = Math.max(12, 20 * scale);
    viewport.style.backgroundSize = gridSize + 'px ' + gridSize + 'px';
    document.querySelector('#graph-zoom').textContent = Math.round(scale * 100) + '%';
    drawMinimap(dpr);
  }

  function drawMinimap(dpr) {
    const w = minimap.clientWidth;
    const h = minimap.clientHeight;
    const pixelWidth = Math.round(w * dpr), pixelHeight = Math.round(h * dpr);
    if (minimap.width !== pixelWidth || minimap.height !== pixelHeight) {
      minimap.width = miniCache.width = pixelWidth;
      minimap.height = miniCache.height = pixelHeight;
      miniDirty = true;
    }
    miniContext.setTransform(dpr, 0, 0, dpr, 0, 0);
    miniContext.clearRect(0, 0, w, h);
    miniProjection = null;
    if (!layout.width) return;
    const ratio = Math.min((w - 16) / layout.width, (h - 16) / layout.height);
    const ox = (w - layout.width * ratio) / 2;
    const oy = (h - layout.height * ratio) / 2;
    miniProjection = { ratio, ox, oy };
    if (miniDirty && miniCacheContext) {
      miniCacheContext.setTransform(dpr, 0, 0, dpr, 0, 0);
      miniCacheContext.clearRect(0, 0, w, h);
      for (const node of positions.values()) {
        if (groupHiddenIds.has(node.id) || nodeElements.get(node.id)?.hidden) continue;
        const source = sourceById.get(node.id);
        if (!source) continue;
        miniCacheContext.fillStyle = palette[source.kind] || palette.unknown;
        miniCacheContext.globalAlpha = node.id === selectedId ? 1 : .4;
        miniCacheContext.fillRect(ox + node.x * ratio, oy + node.y * ratio, node.width * ratio, node.height * ratio);
      }
      miniDirty = false;
      minimapPaints++;
    }
    if (miniCacheContext) miniContext.drawImage(miniCache, 0, 0, w, h);
    miniContext.globalAlpha = 1;
    miniContext.strokeStyle = '#2949a7';
    miniContext.lineWidth = 1.5;
    miniContext.strokeRect(ox - tx / scale * ratio, oy - ty / scale * ratio, width / scale * ratio, height / scale * ratio);
  }

  function resize() {
    if (graphView.hidden) return;
    fitStageHeight();
    const nextWidth = viewport.clientWidth, nextHeight = viewport.clientHeight;
    const firstPaint = width === 0 || height === 0;
    const windowResized = lastWindowWidth !== window.innerWidth || lastWindowHeight !== window.innerHeight;
    lastWindowWidth = window.innerWidth;
    lastWindowHeight = window.innerHeight;
    width = nextWidth;
    height = nextHeight;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    if (!manualView && (firstPaint || windowResized)) fit(); else requestDraw();
  }

  const pointers = new Map();
  const dragThreshold = 5; // CSS pixels, independent of graph zoom.
  const gestureClass = 'continuity-graph-gesture';
  let dragging = false;
  let suppressedClick = null;

  function clearSelection() {
    const selection = window.getSelection?.();
    if (selection && !selection.isCollapsed) selection.removeAllRanges();
  }

  function beginDrag() {
    if (dragging) return;
    dragging = true;
    viewport.classList.add('is-panning');
    viewport.focus({ preventScroll: true });
    clearSelection();
    // Capture only after the threshold. Capturing the viewport on a node's
    // pointerdown would retarget an ordinary node click away from its button.
    for (const id of pointers.keys()) {
      try { viewport.setPointerCapture(id); } catch { /* A cancelled pointer is already gone. */ }
    }
  }

  function endPointer(event, cancelled = false) {
    if (!pointers.has(event.pointerId)) return;
    if (dragging || cancelled) {
      suppressedClick = { pointerId: event.pointerId, until: performance.now() + 800 };
    }
    pointers.delete(event.pointerId);
    if (!pointers.size) {
      dragging = false;
      viewport.classList.remove('is-panning');
      document.documentElement.classList.remove(gestureClass);
    }
    try {
      if (viewport.hasPointerCapture(event.pointerId)) viewport.releasePointerCapture(event.pointerId);
    } catch { /* Pointer cancellation may already have released capture. */ }
  }

  function snapToGrid(value) {
    return Math.max(0, Math.round(value / GRID) * GRID);
  }

  function finishNodeDrag(event, cancelled = false) {
    if (!nodeDrag || event.pointerId !== nodeDrag.pointerId) return;
    const drag = nodeDrag;
    nodeDrag = null;
    if (drag.moved && !cancelled) {
      suppressedClick = { pointerId: event.pointerId, until: performance.now() + 800 };
      for (const id of drag.ids) {
        const point = positions.get(id);
        if (point) customPositions.set(id, { x: point.x, y: point.y });
      }
      const membershipChanged = updateMembership(drag.ids);
      persistOrganizeState();
      if (membershipChanged) rebuild(); else { updateBounds(); positionGroupElements(); }
      manualView = true;
      requestDraw();
      updateArrangeUI();
    } else if (drag.moved) {
      for (const id of drag.ids) {
        const origin = drag.origins.get(id), point = positions.get(id);
        if (origin && point) {
          point.x=origin.x;point.y=origin.y;
          const element=nodeElements.get(id);
          if(element){element.style.left=origin.x+'px';element.style.top=origin.y+'px';}
        }
      }
      updateBounds();positionGroupElements();requestDraw();
    }
    try {
      if (viewport.hasPointerCapture(event.pointerId)) viewport.releasePointerCapture(event.pointerId);
    } catch { /* A cancelled pointer is already gone. */ }
    if (!pointers.size && !groupDrag) document.documentElement.classList.remove(gestureClass);
  }

  function finishGroupDrag(event, cancelled = false) {
    if (!groupDrag || event.pointerId !== groupDrag.pointerId) return;
    const drag = groupDrag;
    groupDrag = null;
    if (drag.moved && !cancelled) {
      suppressedClick = { pointerId: event.pointerId, until: performance.now() + 800 };
      for (const id of drag.ids) {
        const point = positions.get(id);
        if (point) customPositions.set(id, { x: point.x, y: point.y });
      }
      persistOrganizeState();
      updateBounds();
      positionGroupElements();
      manualView = true;
      requestDraw();
    } else if (drag.moved) {
      for (const id of drag.ids) {
        const origin = drag.origins.get(id), point = positions.get(id);
        if (origin && point) {
          point.x=origin.x;point.y=origin.y;
          const element=nodeElements.get(id);
          if(element){element.style.left=origin.x+'px';element.style.top=origin.y+'px';}
        }
      }
      updateBounds();positionGroupElements();requestDraw();
    }
    try {
      if (viewport.hasPointerCapture(event.pointerId)) viewport.releasePointerCapture(event.pointerId);
    } catch { /* A cancelled pointer is already gone. */ }
    if (!pointers.size && !nodeDrag) document.documentElement.classList.remove(gestureClass);
  }

  function endGraphDrag(event, cancelled = false) {
    if (nodeDrag && event.pointerId === nodeDrag.pointerId) { finishNodeDrag(event, cancelled); return true; }
    if (groupDrag && event.pointerId === groupDrag.pointerId) { finishGroupDrag(event, cancelled); return true; }
    return false;
  }

  function startNodeDrag(event, id) {
    if (event.shiftKey) { event.preventDefault(); toggleMulti(id); return true; }
    const ids = multiSelected.has(id) && multiSelected.size > 1 ? [...multiSelected] : [id];
    const origins = new Map();
    for (const nodeId of ids) {
      const point = positions.get(nodeId);
      if (point) origins.set(nodeId, { x: point.x, y: point.y });
    }
    if (!origins.size) return true;
    event.preventDefault();
    if (!multiSelected.has(id)) { multiSelected.clear(); updateMultiUI(); }
    nodeDrag = {
      pointerId: event.pointerId, ids: [...origins.keys()], origins,
      startX: event.clientX, startY: event.clientY, moved: false,
    };
    document.documentElement.classList.add(gestureClass);
    viewport.focus({ preventScroll: true });
    return true;
  }

  function startGroupDrag(event, groupId) {
    const group = groups.find((item) => item.id === groupId);
    if (!group || group.collapsed) return true;
    const origins = new Map();
    for (const id of group.nodeIds) {
      const point = positions.get(id);
      if (point) origins.set(id, { x: point.x, y: point.y });
    }
    if (!origins.size) return true;
    event.preventDefault();
    groupDrag = {
      pointerId: event.pointerId, groupId, ids: [...origins.keys()], origins,
      startX: event.clientX, startY: event.clientY, moved: false,
    };
    document.documentElement.classList.add(gestureClass);
    viewport.focus({ preventScroll: true });
    return true;
  }

  function moveNodeDrag(event) {
    if (event.pointerType === 'mouse' && !(event.buttons & 1)) { finishNodeDrag(event, true); return; }
    event.preventDefault();
    if (!nodeDrag.moved) {
      if (Math.hypot(event.clientX - nodeDrag.startX, event.clientY - nodeDrag.startY) < dragThreshold) return;
      nodeDrag.moved = true;
      try { viewport.setPointerCapture(event.pointerId); } catch { /* A cancelled pointer is already gone. */ }
    }
    const dx = (event.clientX - nodeDrag.startX) / scale;
    const dy = (event.clientY - nodeDrag.startY) / scale;
    for (const id of nodeDrag.ids) {
      const point = positions.get(id);
      const origin = nodeDrag.origins.get(id);
      if (!point || !origin) continue;
      point.x = snapToGrid(origin.x + dx);
      point.y = snapToGrid(origin.y + dy);
      const element = nodeElements.get(id);
      if (element) { element.style.left = point.x + 'px'; element.style.top = point.y + 'px'; }
    }
    updateBounds();
    positionGroupElements();
    requestDraw();
  }

  function moveGroupDrag(event) {
    if (event.pointerType === 'mouse' && !(event.buttons & 1)) { finishGroupDrag(event, true); return; }
    event.preventDefault();
    if (!groupDrag.moved) {
      if (Math.hypot(event.clientX - groupDrag.startX, event.clientY - groupDrag.startY) < dragThreshold) return;
      groupDrag.moved = true;
      try { viewport.setPointerCapture(event.pointerId); } catch { /* A cancelled pointer is already gone. */ }
    }
    const dx = (event.clientX - groupDrag.startX) / scale;
    const dy = (event.clientY - groupDrag.startY) / scale;
    for (const id of groupDrag.ids) {
      const point = positions.get(id);
      const origin = groupDrag.origins.get(id);
      if (!point || !origin) continue;
      point.x = Math.max(0, origin.x + dx);
      point.y = Math.max(0, origin.y + dy);
      const element = nodeElements.get(id);
      if (element) { element.style.left = point.x + 'px'; element.style.top = point.y + 'px'; }
    }
    updateBounds();
    positionGroupElements();
    requestDraw();
  }

  function cancelGesture() {
    for (const id of [...pointers.keys()]) endPointer({ pointerId: id }, true);
    if (nodeDrag) finishNodeDrag({ pointerId: nodeDrag.pointerId }, true);
    if (groupDrag) finishGroupDrag({ pointerId: groupDrag.pointerId }, true);
  }

  function updateFullscreenButton() {
    const label = fullscreenActive ? ui.exitFullscreen : ui.fullscreen;
    fullscreenButton.setAttribute('aria-pressed', String(fullscreenActive));
    fullscreenButton.setAttribute('aria-label', label);
    fullscreenButton.title = label;
    fullscreenButton.querySelector('span').textContent = label;
  }

  async function waitForFullscreen(request) {
    // Some embedded browsers expose the API but never settle its promise.
    // The window-fill fallback and exit button must still become available.
    let timeout;
    try {
      await Promise.race([request, new Promise((resolve) => { timeout = setTimeout(resolve, 1200); })]);
    } finally { clearTimeout(timeout); }
  }

  function leaveFullscreen() {
    if (!fullscreenActive) return;
    fullscreenActive = false;
    fullscreenPending = false;
    fullscreenButton.disabled = false;
    fullscreenSession++;
    cancelGesture();
    fullscreenHost.classList.remove('continuity-fullscreen-host');
    document.documentElement.classList.remove('continuity-graph-fullscreen');
    for (const [element, inert] of fullscreenInert) element.inert = inert;
    fullscreenInert = [];
    updateFullscreenButton();
    fullscreenStatus.removeAttribute('data-mode');
    fullscreenStatus.textContent = ui.fullscreenLeft;
    // Keep the latest pan/zoom, not a stale entry snapshot. Resizing must not fit.
    manualView = true;
    resize();
    const origin = fullscreenOrigin;
    fullscreenOrigin = undefined;
    if (origin?.focus?.isConnected) origin.focus.focus({ preventScroll: true });
    if (origin) window.scrollTo(origin.x, origin.y);
  }

  async function toggleFullscreen() {
    if (fullscreenActive) {
      if (fullscreenPending) return;
      fullscreenPending = true;
      fullscreenButton.disabled = true;
      if (document.fullscreenElement === fullscreenHost) {
        try { await waitForFullscreen(document.exitFullscreen()); } catch { /* Restore a retryable exit below. */ }
        if (document.fullscreenElement === fullscreenHost) {
          fullscreenPending = false;
          fullscreenButton.disabled = false;
          fullscreenStatus.textContent = ui.fullscreenExitFailed;
          return;
        }
      }
      leaveFullscreen();
      return;
    }
    // Do not take over an unrelated fullscreen element owned by another tool.
    if (document.fullscreenElement) return;
    cancelGesture();
    fullscreenOrigin = { focus: document.activeElement, x: window.scrollX, y: window.scrollY };
    fullscreenActive = true;
    fullscreenPending = true;
    fullscreenButton.disabled = true;
    const session = ++fullscreenSession;
    manualView = true;
    fullscreenHost.classList.add('continuity-fullscreen-host');
    document.documentElement.classList.add('continuity-graph-fullscreen');
    // Hidden page content must not receive Tab focus in window-fill fallback.
    fullscreenInert = [];
    for (let element = fullscreenHost; element.parentElement && element !== document.body; element = element.parentElement) {
      for (const sibling of element.parentElement.children) {
        if (sibling === element || !(sibling instanceof HTMLElement) || /^(SCRIPT|STYLE|LINK)$/.test(sibling.tagName)) continue;
        fullscreenInert.push([sibling, sibling.inert]);
        sibling.inert = true;
      }
    }
    updateFullscreenButton();
    resize();
    fullscreenButton.focus({ preventScroll: true });
    try {
      if (typeof fullscreenHost.requestFullscreen === 'function' && document.fullscreenEnabled !== false) {
        const request = fullscreenHost.requestFullscreen();
        // If a timed-out request succeeds after the user already left, close
        // that stale native fullscreen rather than surprising them later.
        Promise.resolve(request).then(() => {
          if (session !== fullscreenSession && !fullscreenActive && document.fullscreenElement === fullscreenHost) {
            try { document.exitFullscreen().catch(() => {}); } catch { /* Browser exit control remains. */ }
          }
        }, () => {});
        // An automatic-fit view must follow the real fullscreen resize, not only
        // whatever size it had on the first `resize()` above: the request changes
        // the element's box, and a reader who never panned expects the whole
        // graph to stay fitted and in view.
        const refit = !manualView;
        await waitForFullscreen(request);
        if (refit && session === fullscreenSession && !manualView) resize();
      }
    } catch { /* Permissions/embedded viewers still get a reversible window-fill view. */ }
    if (session !== fullscreenSession) {
      if (!fullscreenActive && document.fullscreenElement === fullscreenHost) {
        try { await document.exitFullscreen(); } catch { /* Browser exit controls remain available. */ }
      }
      return;
    }
    fullscreenPending = false;
    fullscreenButton.disabled = false;
    if (document.fullscreenElement !== fullscreenHost) fullscreenStatus.dataset.mode = 'window';
    fullscreenStatus.textContent = document.fullscreenElement === fullscreenHost ? ui.fullscreenEntered : ui.fullscreenFallback;
    resize();
  }

  if (fullscreenButton) {
    fullscreenButton.hidden = false;
    fullscreenButton.setAttribute('aria-controls', fullscreenHost.id);
    fullscreenButton.addEventListener('click', toggleFullscreen);
    document.addEventListener('fullscreenchange', () => {
      if (!fullscreenActive) return;
      if (document.fullscreenElement === fullscreenHost) {
        fullscreenStatus.removeAttribute('data-mode');
        fullscreenStatus.textContent = ui.fullscreenEntered;
        resize();
      }
      else if (!fullscreenPending) leaveFullscreen();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !fullscreenActive) return;
      // Escape exits the canvas, not the review editor or its draft underneath.
      event.preventDefault();
      event.stopImmediatePropagation();
      void toggleFullscreen();
    }, true);
    window.addEventListener('pagehide', () => {
      const native = document.fullscreenElement === fullscreenHost;
      leaveFullscreen();
      if (native) { try { document.exitFullscreen().catch(() => {}); } catch { /* Leaving document. */ } }
    });
  }

  document.addEventListener('pointerdown', () => { suppressedClick = null; }, true);
  document.addEventListener('click', (event) => {
    // Block only the click produced by the completed drag, even if its release
    // landed on a control outside the canvas. Keyboard and later clicks work.
    if (!suppressedClick || event.detail === 0) return;
    const pending = suppressedClick;
    suppressedClick = null;
    if (performance.now() > pending.until) return;
    if (event.pointerId !== undefined && event.pointerId !== pending.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  document.addEventListener('selectstart', (event) => {
    if (pointers.size || viewport.contains(event.target)) event.preventDefault();
  });
  viewport.addEventListener('dragstart', (event) => event.preventDefault());
  viewport.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    if (arrangeMode) {
      const groupHead = event.target.closest('.graph-group-head');
      if (groupHead && !event.target.closest('button')) { startGroupDrag(event, groupHead.dataset.groupId); return; }
      const card = event.target.closest('.graph-node-select');
      if (card) {
        const wrapper = card.closest('.graph-node');
        if (wrapper) { startNodeDrag(event, wrapper.dataset.nodeId); return; }
      }
    }
    // Node cards support both click and pan. Dedicated controls never start pan.
    if (event.target.closest('.graph-toolbox, .graph-pan, .graph-minimap, .graph-branch-toggle, input, select, textarea, a, [contenteditable]')) return;
    if (event.target.closest('button') && !event.target.closest('.graph-node-select')) return;
    event.preventDefault();
    pointers.set(event.pointerId, {
      x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY,
    });
    document.documentElement.classList.add(gestureClass);
    clearSelection();
    if (pointers.size > 1) beginDrag();
  });
  document.addEventListener('pointermove', (event) => {
    if (nodeDrag && event.pointerId === nodeDrag.pointerId) { moveNodeDrag(event); return; }
    if (groupDrag && event.pointerId === groupDrag.pointerId) { moveGroupDrag(event); return; }
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    if (event.pointerType === 'mouse' && !(event.buttons & 1)) {
      endPointer(event, true);
      return;
    }
    event.preventDefault();
    const before = [...pointers.values()];
    const oldDistance = before.length > 1 ? Math.hypot(before[0].x - before[1].x, before[0].y - before[1].y) : 0;
    pointers.set(event.pointerId, { ...previous, x: event.clientX, y: event.clientY });
    const wasDragging = dragging;
    if (!dragging) {
      if (Math.hypot(event.clientX - previous.startX, event.clientY - previous.startY) < dragThreshold) return;
      beginDrag();
    }
    if (pointers.size === 1) {
      tx += event.clientX - (wasDragging ? previous.x : previous.startX);
      ty += event.clientY - (wasDragging ? previous.y : previous.startY);
    } else {
      const after = [...pointers.values()];
      const distance = Math.hypot(after[0].x - after[1].x, after[0].y - after[1].y);
      const rect = viewport.getBoundingClientRect();
      if (oldDistance) zoom(scale * distance / oldDistance, (after[0].x + after[1].x) / 2 - rect.left, (after[0].y + after[1].y) / 2 - rect.top);
    }
    clearSelection();
    manualView = true;
    requestDraw();
  }, { passive: false });
  document.addEventListener('pointerup', (event) => {
    if (endGraphDrag(event)) return;
    endPointer(event);
  });
  document.addEventListener('pointercancel', (event) => {
    if (endGraphDrag(event, true)) return;
    endPointer(event, true);
  });
  viewport.addEventListener('lostpointercapture', (event) => {
    if (endGraphDrag(event, true)) return;
    endPointer(event, true);
  });
  window.addEventListener('blur', cancelGesture);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancelGesture(); });
  viewport.addEventListener('wheel', (event) => {
    // Keep the browser's own accessibility zoom shortcuts available.
    if (event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const rect = viewport.getBoundingClientRect();
    zoom(scale * Math.exp(-Math.max(-100, Math.min(100, event.deltaY)) * .002), event.clientX - rect.left, event.clientY - rect.top);
  }, { passive: false });
  viewport.addEventListener('keydown', (event) => {
    if (event.target !== viewport) return;
    const moves = { ArrowLeft: [80, 0], ArrowRight: [-80, 0], ArrowUp: [0, 80], ArrowDown: [0, -80] };
    if (moves[event.key]) {
      event.preventDefault();
      tx += moves[event.key][0]; ty += moves[event.key][1]; manualView = true; requestDraw();
    } else if (event.key === '+' || event.key === '=') { event.preventDefault(); zoom(scale * 1.2); }
    else if (event.key === '-') { event.preventDefault(); zoom(scale / 1.2); }
    else if (event.key === '0') { event.preventDefault(); fit({ overview: true }); }
    else if (event.key === 'Escape' && focusRoot) { event.preventDefault(); focusRoot = null; focusSet = null; updateFocusSet(); }
  });
  document.querySelector('#graph-zoom-in').addEventListener('click', () => zoom(scale * 1.2));
  document.querySelector('#graph-zoom-out').addEventListener('click', () => zoom(scale / 1.2));
  document.querySelector('#graph-fit').addEventListener('click', () => fit({ overview: true }));
  document.querySelector('#graph-actual').addEventListener('click', () => zoom(1));
  document.querySelector('#graph-expand').addEventListener('click', () => { collapsed.clear(); rebuild(); fit(); });
  document.querySelector('#graph-overview')?.addEventListener('click', () => {
    collapseOverview();
    if (filtering) {
      filterCollapsed = new Set(collapsed);
      revealPaths(matches);
    }
    rebuild();
    // Use a visible ancestor as the overview anchor without changing selection
    // or the review editor. The fit command still exposes the full extent.
    fit({ overview: true });
  });
  document.querySelector('#graph-cross').addEventListener('change', requestDraw);
  if (arrangeEnabled) {
    arrangeButton?.addEventListener('click', () => setArrangeMode(!arrangeMode));
    focusButton?.addEventListener('click', () => {
      if (focusRoot) { focusRoot = null; focusSet = null; }
      else if (selectedId) focusRoot = selectedId;
      updateFocusSet();
    });
    groupButton?.addEventListener('click', () => {
      if (!groupForm || multiSelected.size < 2) return;
      groupForm.hidden = false;
      groupName.value = '';
      groupName.focus();
    });
    groupCancel?.addEventListener('click', () => {
      if (!groupForm) return;
      groupForm.hidden = true;
      groupName.value = '';
    });
    groupCreate?.addEventListener('click', createGroup);
    groupName?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault(); createGroup(); return; }
      if (event.key !== 'Escape') return;
      event.preventDefault();
      groupForm.hidden = true;
      groupName.value = '';
    });
    resetLayoutButton?.addEventListener('click', () => {
      // Reset means the computed layout again: the saved drags and the stable
      // anchor they were written into both go, otherwise the old coordinates
      // would be re-applied by `rebuild` and the reset would do nothing.
      customPositions.clear();
      stablePositions = null;
      groups = [];
      multiSelected.clear();
      persistOrganizeState();
      rebuild();
      fit({ overview: true });
      updateArrangeUI();
    });
  }
  for (const control of document.querySelectorAll('[data-pan]')) {
    control.addEventListener('click', () => {
      const offset = { left: [100, 0], right: [-100, 0], up: [0, 100], down: [0, -100] }[control.dataset.pan];
      tx += offset[0]; ty += offset[1]; manualView = true; requestDraw();
    });
  }
  minimap.addEventListener('click', (event) => {
    if (!miniProjection) return;
    const { ratio, ox, oy } = miniProjection;
    const rect = minimap.getBoundingClientRect();
    tx = width / 2 - (event.clientX - rect.left - ox) / ratio * scale;
    ty = height / 2 - (event.clientY - rect.top - oy) / ratio * scale;
    manualView = true;
    requestDraw();
  });

  // Search text of one node. A verified snapshot reads only its own recorded
  // text (`searchText` from the projection): the current list DOM describes a
  // different version and must never be read for a historical tree. A static
  // graph (no snapshot channel) keeps the HEAD behaviour and reads its card.
  // The host projects `searchText` as one lowercased string (render-review joins
  // claims, relation labels, evidence and scope into it), so the snapshot channel
  // must read a string as well as the legacy array form — otherwise searching a
  // claim's scope/evidence/relation words silently misses the node whose own
  // visible fields (e.g. description) happen to differ.
  function recordSearchText(value) {
    if (typeof value === 'string') return value;
    return Array.isArray(value) ? value.filter((item) => typeof item === 'string' && item).join(' ') : '';
  }
  function nodeSearchText(node) {
    const own = [node.label, node.kindLabel, node.statusLabel, node.roadmapLabel, node.description,
      node.progressLine, node.progressNext, recordSearchText(node.searchText)]
      .filter((value) => typeof value === 'string' && value)
      .join(' ').toLocaleLowerCase();
    if (snapChannel) return own;
    const card = node.anchor ? document.getElementById(node.anchor) : null;
    return (own + ' ' + String(card?.dataset?.search || '').toLocaleLowerCase()).trim();
  }

  // `replay` is the "this is a stored view, not a fresh search" case: the filter
  // results are recomputed against the exact graph on screen so visible/dimmed
  // cards are right, but the view's own folds and camera are left alone (no
  // auto-collapsing, no recentring). A reader typing in the box still gets the
  // ordinary search behaviour.
  function applyFilters({ replay = false } = {}) {
    // A read in flight keeps the canvas as a still backdrop: it neither collapses
    // branches nor moves the camera under the reader's pointer.
    if (!hasFilters || snapshotLoading) return;
    const q = search.value.trim().toLocaleLowerCase();
    const wasFiltering = filtering;
    filtering = Boolean(q || status.value || kind.value);
    if (filtering && !wasFiltering) filterCollapsed = new Set(collapsed);
    let changed = false;
    // Restoring the pre-search folds applies to a *fresh* search only. A replayed
    // stored view already verbatim holds the folds the reader left behind — some
    // produced or adjusted by an earlier single-hit search — and rewriting them
    // from `filterCollapsed` would silently discard those. The capture is kept
    // untouched so the next real search (or clearing the box) can still undo to it.
    if (filterCollapsed && !replay) {
      changed = [...collapsed].some((id) => !filterCollapsed.has(id))
        || [...filterCollapsed].some((id) => !collapsed.has(id));
      collapsed.clear();
      for (const id of filterCollapsed) if (sourceById.has(id)) collapsed.add(id);
    }
    matches = new Set();
    const directMatches = [];
    // The snapshot channel matches only the exact graph it shows: `data.nodes`
    // here can carry comparison ghosts (the overlay), and a comparison card is
    // never a search target — matching, hit-counting and recentring all read the
    // clean base graph, for a fresh search and a replayed view alike. A static
    // graph (no snapshot channel) keeps the HEAD behaviour of reading its cards.
    const sources = snapChannel ? baseGraph.nodes : data.nodes;
    for (const node of sources) {
      const match = (!q || nodeSearchText(node).includes(q))
        && (!status.value || node.status === status.value)
        && (!kind.value || node.kind === kind.value);
      if (match) matches.add(node.id);
      if (match && q && String(node.label || '').toLocaleLowerCase().includes(q)) directMatches.push(node.id);
      // Only a static graph mirrors the list cards; a snapshot graph never
      // touches the list DOM, which belongs to another version.
      if (!snapChannel) {
        const card = node.anchor ? document.getElementById(node.anchor) : null;
        if (card) card.hidden = !match;
      }
    }
    if (!snapChannel) for (const group of document.querySelectorAll('.group')) group.hidden = !group.querySelector('.node:not([hidden])');
    if (filtering && !replay) {
      changed = revealPaths(directMatches.length ? directMatches : matches) || changed;
      if (matches.size) {
        const targets = directMatches.length ? directMatches : [...matches];
        const paths = new Set();
        for (const target of targets) {
          for (let id = target; id != null; id = hierarchy.get(id)?.parentId) paths.add(id);
        }
        const pathParents = new Set([...paths].map((id) => hierarchy.get(id)?.parentId).filter((id) => id != null));
        for (const [id, node] of hierarchy) {
          if (node.childCount && !pathParents.has(id) && !collapsed.has(id)) { collapsed.add(id); changed = true; }
        }
      }
    }
    if (!filtering) filterCollapsed = null;
    if (changed) rebuild(); else updateMatches();
    // Re-centring belongs to a search the reader just made; replaying their own
    // stored pan/zoom must never pull the camera back to a lone hit.
    if (filtering && !replay && (matches.size === 1 || directMatches.length === 1)) {
      const targetId = directMatches.length === 1 ? directMatches[0] : [...matches][0];
      let node = positions.get(targetId);
      for (let parent = hierarchy.get(targetId)?.parentId; !node && parent != null; parent = hierarchy.get(parent)?.parentId) node = positions.get(parent);
      if (node && !groupHiddenIds.has(node.id)) {
        scale = Math.max(.8, scale);
        tx = width / 2 - (node.x + node.width / 2) * scale;
        ty = height / 2 - (node.y + node.height / 2) * scale;
        manualView = true;
        requestDraw();
      }
    }
  }
  if (search) search.addEventListener('input', applyFilters);
  if (status) status.addEventListener('change', applyFilters);
  if (kind) kind.addEventListener('change', applyFilters);
  document.querySelector('#reset')?.addEventListener('click', () => {
    search.value = ''; status.value = ''; kind.value = ''; applyFilters(); search.focus();
  });

  function setView(view) {
    cancelGesture();
    const graph = view === 'graph';
    if (!graph && fullscreenActive) void toggleFullscreen();
    graphView.hidden = !graph;
    if (listView) listView.hidden = graph;
    const observations = document.querySelector('#graph-observations');
    if (observations) observations.hidden = !graph;
    for (const control of document.querySelectorAll('[data-view]')) control.setAttribute('aria-pressed', String(control.dataset.view === view));
    if (graph) resize();
  }
  for (const control of document.querySelectorAll('[data-view]')) control.addEventListener('click', () => setView(control.dataset.view));
  document.addEventListener('click', (event) => {
    const anchor = event.target.closest('a[href^="#node-"]');
    if (!anchor || graphView.hidden) return;
    const id = sourceByAnchor.get(anchor.getAttribute('href').slice(1));
    if (!id) return;
    event.preventDefault();
    select(id, true, true);
  });
  const viewControls = document.querySelector('#view-controls');
  if (viewControls) viewControls.hidden = false;
  pruneOrganize();
  rebuild();
  setView('graph');
  const initialId = sourceByAnchor.get(location.hash.slice(1));
  if (data.nodes.length) select(initialId || selectedId, Boolean(initialId));
  // ---- Snapshot switches -------------------------------------------------
  // One entry point, `refresh`, receives every verified graph. It adopts the
  // identity of what was actually read, reconciles the cards by stable id and
  // only then acknowledges the change with a short motion.

  function adoptSnapshot(snapshot) {
    const info = snapshot ? snapshot.info || snapshotIdentity(snapshot) : null;
    const graph = cleanSnapshotData('graph' in (snapshot || {}) ? snapshot.graph : snapshot?.data ?? data);
    baseGraph = graph;
    data = graph;
    sourceById = new Map(data.nodes.map((node) => [node.id, node]));
    sourceByAnchor = new Map(data.nodes.filter((node) => node.anchor).map((node) => [node.anchor, node.id]));
    const indexed = indexLayout(graph);
    hierarchy = indexed.hierarchy;
    descendants = indexed.descendants;
    // A remembered view belongs to the snapshot identity, not to a particular
    // read: re-reading the same version must not forget the reader's settings.
    displayedSnapshot = info ? { info, graph } : null;
    if (!displayedSnapshot) {
      // An empty exact snapshot has no cards to describe at all.
      pendingComparison = null;
      diffChangedNodeIds = new Set();
      return null;
    }
    // "Only changed" always reads the exact annotations of this snapshot; a
    // remembered overlay of the same version is re-applied to the display copy.
    diffChangedNodeIds = pendingComparison
      ? new Set(pendingComparison.changedNodeIds)
      : comparisonChangedIds(graph);
    return displayedSnapshot;
  }

  // The latest verified Now is kept in the background while a historical
  // snapshot is on screen: it must not disturb the canvas or the URL.
  function rememberNow(graph, view) {
    nowSnapshot = {
      info: { key: nowSnapshot?.info?.key ?? null, label: nowSnapshot?.info?.label ?? null, current: true },
      graph,
      view: view ? copyView(view) : null,
    };
  }

  function rememberDisplayedView() {
    const shown = displayedSnapshot;
    if (!shown) return;
    const view = captureSnapshotView();
    if (shown.info.current) nowSnapshot = { info: { ...shown.info }, graph: shown.graph, view: copyView(view) };
    else if (shown.info.key) {
      snapshotViews.set(shown.info.key, copyView(view));
      while (snapshotViews.size > 32) snapshotViews.delete(snapshotViews.keys().next().value);
    }
  }

  function pruneSnapshotViews() {
    while (snapshotViews.size > 32) snapshotViews.delete(snapshotViews.keys().next().value);
  }

  function baselineView() {
    return {
      selectedId: baseSelectedId ?? data.nodes[0]?.id ?? null,
      scale: 1, tx: 0, ty: 0, manualView: false,
      collapsed: [],
      arrangeMode: false,
      focusRoot: null,
      focusSet: null,
      multiSelected: [],
      groups: [],
      customPositions: [],
      filtering: false,
      filters: null,
      filterCollapsed: null,
      matches: null,
      crossLinks: defaultCrossLinks,
      viewMode: viewModeNow(),
      positions: [],
    };
  }

  // The whole canvas state for one verified target: positions, camera,
  // disclosure, selection, groups, filters and the cross-link toggle.
  // `keepView` is the HEAD contract of a plain data refresh: the reader's
  // organize state (groups, drags, disclosure, selection, camera, filters) is
  // the canvas, not a snapshot view, so a data update never erases it.
  function presentSnapshot({ graph, view, outgoing, fresh, keepView = false }) {
    if (keepView && !view) {
      // Shared ids keep their world coordinates; every other card takes this
      // graph's own slot, so nothing lands on top of an existing card.
      const inherited = new Map([...(positions || [])].map(([nodeId, point]) => [nodeId, { x: point.x, y: point.y, width: point.width, height: point.height, ...(point.shelf ? { shelf: point.shelf } : {}) }]));
      const { points } = placeSnapshotCards(graph, inherited);
      stablePositions = new Map([...points].map(([nodeId, point]) => [nodeId, { ...point }]));
      if (hasFilters) {
        search.value = filtering ? search.value : '';
        status.value = filtering ? status.value : '';
        kind.value = filtering ? kind.value : '';
      }
      return;
    }
    const inherited = sharedPositions(view || outgoing, graph);
    const { points } = placeSnapshotCards(graph, inherited);
    const positioned = () => new Map([...points].map(([nodeId, point]) => [nodeId, { ...point }]));
    if (view) {
      stablePositions = positioned();
      applyView(view);
      return;
    }
    // A first historical visit keeps the reader's camera and disclosed layout
    // but none of its filter text, groups or drags.
    const carried = outgoing && !fresh
      ? {
        ...copyView(outgoing),
        selectedId: sourceById.has(outgoing.selectedId) ? outgoing.selectedId : graph.nodes[0]?.id ?? null,
        groups: [],
        customPositions: [],
        multiSelected: [],
        filtering: false,
        filters: null,
        filterCollapsed: null,
        matches: null,
      }
      : null;
    stablePositions = positioned();
    if (!graph.nodes.length) {
      collapsed.clear();
      customPositions = new Map();
      groups = [];
      multiSelected.clear();
      selectedId = null;
      baseSelectedId = null;
      focusRoot = null;
      focusSet = null;
      filtering = false;
      matches = new Set();
      filterCollapsed = null;
      if (hasFilters) { search.value = ''; status.value = ''; kind.value = ''; }
      if (crossLinks) crossLinks.checked = defaultCrossLinks;
      arrangeMode = false;
      viewport.classList.toggle('is-arranging', false);
      return;
    }
    applyView(carried || baselineView());
    if (carried) return;
    if (crossLinks) crossLinks.checked = defaultCrossLinks;
    if (graph.nodes.length > 18) collapseOverview(graph);
  }

  function restoreGraphFocus(focusedNodeId) {
    // Focus is restored only while the graph still holds it: a state re-read
    // may land while the human is typing in the review panel.
    const holdsFocus = !document.activeElement || document.activeElement === document.body
      || Boolean(document.activeElement.closest?.('#graph-world'));
    if (!focusedNodeId || !holdsFocus || pendingSnapshotSample) return;
    const card = nodeElements.get(focusedNodeId) || nodeElements.get(selectedId);
    card?.querySelector('.graph-node-select')?.focus({ preventScroll: true });
  }

  // File the view the reader is looking at right now with the exact snapshot it
  // belongs to: its own Now record, or a historical tree's cached view. Only an
  // identified tree has a view to file; a first paint has none. This is the one
  // capture a cancelled or failed read keeps, so it never depends on the read
  // landing (`refreshSnapshot` captures again for its own switch motion).
  function settleDisplayedView() {
    const info = displayedSnapshot?.info;
    if (!info) return;
    const view = copyView(captureSnapshotView());
    if (!view) return;
    if (info.current) {
      // A retained, older Now painted behind a newer one: this reader's view
      // still belongs to *this* Now; the background record's identity and graph
      // are never rolled back here.
      if (info.key == null || nowSnapshot?.info?.key == null || info.key === nowSnapshot.info.key
        || info.key === expectedNowKey || expectedNowKey == null) {
        nowSnapshot = { ...(nowSnapshot || {}), info: { ...info }, graph: displayedSnapshot.graph, view };
      }
      return;
    }
    if (info.key) snapshotViews.set(info.key, view);
  }

  // `previousGraph` and its captured view describe what the reader saw a moment
  // ago; the motion is the only thing that ever looks at them.
  function refreshSnapshot(nextData, options = {}) {
    // A read in flight owns the canvas: a host refresh cannot slip a tree in
    // behind it (and must not claim it was verified).
    if (frozenForRead()) return false;
    cancelGesture();
    // The identity travels either nested ("snapshot") or flat ("key"), so both
    // a scrub and a Now land in the same single entry point.
    const identity = options.snapshot || options;
    const incomingInfo = identity && (identity.key != null || identity.label != null || identity.current === true)
      ? snapshotIdentity({ key: identity.key ?? null, label: identity.label ?? null, current: identity.current === true })
      : null;
    const previousGraph = displayedSnapshot ? displayedSnapshot.graph : cleanSnapshotData(baseGraph);
    const previousInfo = displayedSnapshot?.info || null;
    const previousPoints = new Map([...(positions || [])].map(([nodeId, point]) => [nodeId, { x: point.x, y: point.y }]));
    // The layout the reader is looking at right now. The motion draws removed
    // relations from these same points and routes, so it never re-lays anything.
    const previousLayout = layout ? { ...layout, nodes: [...layout.nodes], edges: [...layout.edges] } : null;
    // The layer the reader is looking at right now, captured for the same reason
    // the layout is: after `presentSnapshot`/`rebuild` these facts describe the
    // incoming tree, and a fading-out half must be judged by the tree it left.
    // A rendered card is one that exists in the world *and* is not hidden:
    // a group-hidden card has no element, and "only changed" / a filter marks a
    // context card `element.hidden` without removing it from the layout. Either
    // way it was not on screen, so its relations were not either.
    const outgoingLayer = previousLayout && previousInfo ? {
      visibleNodes: new Set([...positions.keys()].filter((id) => !groupHiddenIds.has(id)
        && nodeElements.get(id) && !nodeElements.get(id).hidden)),
      showCross: crossLinks ? crossLinks.checked : defaultCrossLinks,
    } : null;
    // Capture only views that belong to an identified snapshot: the very first
    // paint has no identity of its own to store.
    const outgoing = previousInfo ? captureSnapshotView() : null;
    if (outgoing && previousInfo.current && previousInfo.key != null && expectedNowKey != null
      && previousInfo.key !== expectedNowKey && nowSnapshot?.info?.key !== previousInfo.key) {
      // A retained, older Now is painted on the canvas while the newest Now is
      // already known: this capture is not a setting the newest Now inherits.
      // Only its view is filed under its own identity below, never onto the
      // latest record (whose identity, graph and view are settled elsewhere).
    } else if (outgoing) {
      // Capture the reader's own view of what is on screen. A *historical* tree is
      // filed under its own key. This canvas is Now only if it really is the
      // latest Now: a retained Now shown behind a newer one (setCurrentSnapshot
      // advanced the background while this tree was on screen, or a read is being
      // cancelled) may hand over its view and nothing else — it must never rewrite
      // the latest background Now's identity or graph back to the retired version.
      if (previousInfo.current) {
        if (previousInfo.key == null || expectedNowKey == null || previousInfo.key === expectedNowKey) {
          nowSnapshot = { ...(nowSnapshot || {}), info: { ...previousInfo }, graph: previousGraph, view: copyView(outgoing) };
        } else {
          // Only the view survives, and only onto the background record this
          // reader actually configured; the newer Now's identity/graph stay.
          const latest = nowSnapshot;
          if (latest) latest.view = copyView(outgoing);
          if (latest?.info?.key) expectedNowKey = latest.info.key;
        }
      } else if (previousInfo.key) snapshotViews.set(previousInfo.key, copyView(outgoing));
    }
    // `updateUrl` is a per-call decision, never a permanent switch.
    const previousUpdateUrl = updateUrl;
    const urlForCall = typeof options.updateUrl === 'boolean' ? options.updateUrl : previousUpdateUrl;
    const focusedNodeId = document.activeElement?.closest?.('#graph-world [data-node-id]')?.dataset.nodeId;
    const graph = cleanSnapshotData(nextData);
    // A plain data refresh (no snapshot identity) is the HEAD contract used by
    // hosts that just hand over new nodes: it keeps the current identity, and it
    // never erases the reader's organize state.
    const plainRefresh = !incomingInfo && Boolean(previousInfo);
    adoptSnapshot({ info: incomingInfo || (plainRefresh ? previousInfo : null), graph });
    // A different exact version starts its comparison relation from scratch;
    // a re-read of the same version keeps the remembered overlay.
    if (incomingInfo && incomingInfo.key !== previousInfo?.key && (pendingComparison || queuedComparison)) {
      pendingComparison = null;
      queuedComparison = null;
    }
    // The background Now is a separate record from the canvas: a state read that
    // landed while a historical tree was shown stays the *newest* Now even when
    // that tree is the one being committed back to the canvas. Only a view the
    // reader configured on the old Now is carried forward; the identity and the
    // graph are never rolled back to the retired version.
    if (incomingInfo && !incomingInfo.current && nowSnapshot
      && incomingInfo.key != null && nowSnapshot.info?.key != null && nowSnapshot.info.key !== incomingInfo.key) {
      const latest = nowSnapshot;
      expectedNowKey = latest.info.key;
    }
    // The diff is read from the exact graphs as they land, not from whatever
    // overlay happened to be on screen a moment ago.
    const cardKinds = cardChanges(previousGraph, graph, options.snapshotChanges);
    const relationKinds = relationChanges(previousGraph, graph);
    const entering = new Set([...cardKinds].filter(([, kind]) => kind !== 'removed').map(([id]) => id));
    // A snapshot switch must clone each leaving card *before* `rebuild` drops it;
    // only a switch with a real motion needs those copies.
    const movingSnapshot = options.snapshotTransition === true
      && Boolean(previousInfo && incomingInfo && incomingInfo.key !== previousInfo.key);
    if (movingSnapshot) snapshotExitIds = new Set([...cardKinds].filter(([, kind]) => kind === 'removed').map(([id]) => id));
    if (plainRefresh) {
      updateUrl = urlForCall;
      try {
        presentSnapshot({ graph, view: null, outgoing, fresh: false, keepView: true });
        if (urlForCall) pruneOrganize();
        rebuild();
      } finally {
        updateUrl = previousUpdateUrl;
      }
      if (hasFilters && filtering) applyFilters();
      rememberDisplayedView();
      refreshSnapshotStatus();
      restoreGraphFocus(focusedNodeId);
      requestDraw();
      return;
    }
    // A view the host hands over travels at the top level of the call
    // (`refresh(data,{updateUrl:false,snapshot:{...},view})`), so it is read from
    // `options.view`, not from the identity object.
    const supplied = options.view ? copyView(options.view) : null;
    const storedView = incomingInfo?.current
      ? (supplied || nowSnapshot?.view || null)
      : incomingInfo?.key ? (supplied || snapshotViews.get(incomingInfo.key) || null) : null;
    const motion = movingSnapshot;
    updateUrl = urlForCall;
    let exits = [];
    try {
      presentSnapshot({ graph, view: storedView ? alignView(storedView, graph) : null, outgoing, fresh: !previousInfo });
      if (urlForCall) pruneOrganize();
      if (options.expand) collapsed.clear();
      exits = rebuild();
    } finally {
      snapshotExitIds = null;
      // The reader's URL policy is never changed by a snapshot switch.
      updateUrl = previousUpdateUrl;
    }
    // A stored view was just replayed: its folds and camera are the reader's and
    // must survive the refresh. The matches are still recomputed against this
    // exact graph, so nothing on screen is mis-dimmed, but no auto-collapse or
    // recentring may run on top of the restored pan.
    if (hasFilters && filtering) applyFilters({ replay: Boolean(storedView) });
    if (motion) {
      beginSnapshotMotion({
        previousPoints, previousGraph, previousLayout, cardKinds, relationKinds, entering, exits, outgoingLayer,
      });
    } else if (exits.length) {
      // A leaving card without a motion is still a record kept for nothing: it
      // was only collected because a switch asked for one, so nothing is mounted.
    }
    rememberDisplayedView();
    refreshSnapshotStatus();
    if (options.fit) { collapsed.clear(); rebuild(); fit(); }
    restoreGraphFocus(focusedNodeId);
    requestDraw();
  }

  // ---- Loading, failure and the graph API --------------------------------
  // Verification is announced before the read starts. The last verified graph
  // stays on screen as a dimmed, inert backdrop, the canvas tools are inert and
  // the time axis stays usable. A failed read shows nothing, never a stand-in.

  function setSnapshotLoading(sample) {
    if (!snapChannel) return;
    const loading = Boolean(sample);
    // A read starts from a clean slate: the previous read's marks, an overlay
    // still queued for a motion's final frame, and the motion itself are all
    // settled *before* the canvas is dimmed or made inert.
    clearSnapshotTransition();
    if (pendingComparison) { pendingComparison = null; repaintComparison(); }
    queuedComparison = null;
    const wasLoading = pendingSnapshotSample != null;
    // Before a new read owns the canvas, settle what the reader is *actually*
    // looking at. `refresh` captures a view again when the tree lands, but a
    // read that is cancelled (End, a failure, a newer sample) never reaches that
    // point, and by then a background Now may already be newer. Capturing once
    // here — on the first frame of a read only — keeps start, cancel and failure
    // on the reader's real camera, filter, disclosure and selection; a re-sample
    // of the same read reuses this capture instead of a dimmed backdrop.
    if (loading && !wasLoading && displayedSnapshot?.info) settleDisplayedView();
    pendingSnapshotSample = loading ? sample : null;
    // One judgment for the whole API: while a read is verified, nothing may
    // move the canvas, rewrite the saved view or touch the URL.
    loadingSample = loading ? sample : null;
    if (loading && !wasLoading) {
      snapshotInertState = snapshotInertRoots.map((element) => [element, element.inert]);
      const active = document.activeElement;
      const trapped = active && active !== document.body && snapshotInertRoots.some((root) => root.contains(active));
      if (trapped) snapshotTimeAxis?.focus({ preventScroll: true });
      for (const [root] of snapshotInertState) root.inert = true;
      closeNodeDetailsForSnapshot();
      cancelGesture();
    } else if (!loading && wasLoading) {
      for (const [root, wasInert] of snapshotInertState) root.inert = wasInert;
      snapshotInertState = [];
    }
    snapshotLoading = loading;
    // Move a lingering exit fade aside before this frame writes its own state.
    if (snapshotFadeTimer) { clearTimeout(snapshotFadeTimer); snapshotFadeTimer = 0; }
    // The dim and the central plate are a *visual* easing, separate from the
    // loading fact: the status strip, aria-busy, inert, the axis and the plate's
    // text stay immediate, but the canvas darkening and the plate's first paint
    // wait a short beat — a fast read settles before either is drawn, so it never
    // flashes the whole graph. With no verified tree there is nothing to dim and
    // nothing to cover, so the plate is shown at once (it is the only cue that
    // the canvas is empty).
    if (loading) {
      const hasTree = Boolean(displayedSnapshot?.info);
      // `revealed` is the single truth for "the dim/plate beat has already
      // passed": a re-sample inside the same read keeps whatever was on screen
      // instead of re-brightening then re-dimming an already settled canvas.
      const revealed = !hasTree || viewport.classList.contains('is-snapshot-loading-dim');
      if (snapshotLoadingPlate) {
        snapshotLoadingPlate.hidden = false;
        snapshotLoadingPlate.textContent = loadingText();
        snapshotLoadingPlate.classList.remove('is-fading');
        // Held back until the beat, unless there is no tree (immediate) or the
        // beat already passed (stay shown, do not blink).
        snapshotLoadingPlate.classList.toggle('is-awaiting', !revealed);
      }
      if (hasTree) scheduleSnapshotDim(); else cancelSnapshotDim();
    } else {
      // Read the held-back fact *before* `cancelSnapshotDim` clears it: a plate
      // still below the delay never painted, so it must go at once; one already
      // revealed dissolves on the short exit fade.
      const wasAwaiting = Boolean(snapshotLoadingPlate?.classList.contains('is-awaiting'));
      cancelSnapshotDim();
      if (snapshotLoadingPlate) {
        snapshotLoadingPlate.textContent = '';
        snapshotLoadingPlate.classList.remove('is-awaiting');
        if (!wasAwaiting && !snapshotLoadingPlate.hidden) {
          snapshotLoadingPlate.classList.add('is-fading');
          snapshotFadeTimer = window.setTimeout(() => {
            snapshotFadeTimer = 0;
            snapshotLoadingPlate.classList.remove('is-fading');
            snapshotLoadingPlate.hidden = true;
          }, 160);
        } else {
          snapshotLoadingPlate.classList.remove('is-fading');
          snapshotLoadingPlate.hidden = true;
        }
      }
    }
    // `is-snapshot-loading` now only drives the progress cursor; the dim is its
    // own delayed, cancellable class so a quick read leaves the canvas untouched.
    if (graphView) graphView.classList.toggle('is-snapshot-loading', loading);
    viewport.classList.toggle('is-snapshot-loading', loading);
    viewport.setAttribute('aria-busy', String(loading));
    refreshSnapshotStatus();
    // The read did not move the canvas, so the card summary must be refreshed by
    // hand: the live region is where it says what is retained and in flight.
    updateMatches();
    if (!loading) requestDraw();
  }

  // Arm the gentle backdrop dim (and reveal the held-back plate) after a short
  // beat. A read that lands within the window cancels it (see `cancelSnapshotDim`),
  // so the canvas never flickers. A re-sample inside the *same* read — the target
  // changed before anything settled — must not re-brighten an already dimmed
  // canvas: if it is already dim or already armed, this is a no-op.
  function scheduleSnapshotDim() {
    if (viewport.classList.contains('is-snapshot-loading-dim') || snapshotDimTimer) return;
    snapshotDimTimer = window.setTimeout(() => {
      snapshotDimTimer = 0;
      // Only dim if the read is still in flight — a late timer must never darken
      // a canvas that a fast read already settled.
      if (!snapshotLoading) return;
      viewport.classList.add('is-snapshot-loading-dim');
      if (snapshotLoadingPlate) {
        snapshotLoadingPlate.classList.remove('is-awaiting');
        snapshotLoadingPlate.hidden = false;
      }
    }, 80);
  }

  function cancelSnapshotDim() {
    if (snapshotDimTimer) { clearTimeout(snapshotDimTimer); snapshotDimTimer = 0; }
    viewport.classList.remove('is-snapshot-loading-dim');
    if (snapshotLoadingPlate) snapshotLoadingPlate.classList.remove('is-awaiting');
  }

  // The plate names both facts: which tree is still on screen, and that it is
  // not the requested version. With no verified tree there is no "previous".
  function loadingText() {
    const requested = '正在核验 v' + (requestedVersion() ?? '?');
    if (!displayedSnapshot) return requested + '；画布暂无已核验图谱，读取成功前不显示任何树（不会用其它版本代替）。';
    const shown = displayedSnapshot.info.label || (displayedSnapshot.info.current ? '当前' : '历史快照');
    return requested + '；画布暂留' + shown + '，不是目标版本，仅作过渡；读取期间图谱操作暂停，时间轴仍可用。';
  }

  function clearSnapshot() {
    closeNodeDetailsForSnapshot();
    cancelGesture();
    clearSnapshotTransition();
    pendingComparison = null;
    queuedComparison = null;
    diffChangedNodeIds = new Set();
    if (missingSnapshotToastTimer) { clearTimeout(missingSnapshotToastTimer); missingSnapshotToastTimer = 0; }
    missingSnapshot = true;
    // An unverifiable read empties the *canvas* only: the exact snapshot, the
    // reconciled world, the edges and every card go; the saved Now and each
    // cached exact historical view stay exactly as they were.
    adoptSnapshot(null);
    data = { labels: baseGraph?.labels || data?.labels || {}, nodes: [], edges: [], comparison: null };
    baseGraph = data;
    sourceById = new Map();
    sourceByAnchor = new Map();
    hierarchy = new Map();
    descendants = new Map();
    branchChangeCounts = new Map();
    for (const [, card] of nodeElements) card.remove();
    nodeElements.clear();
    stablePositions = null;
    customPositions = new Map();
    groups = [];
    multiSelected.clear();
    selectedId = null;
    baseSelectedId = null;
    focusRoot = null;
    focusSet = null;
    filtering = false;
    matches = new Set();
    filterCollapsed = null;
    if (hasFilters) { search.value = ''; status.value = ''; kind.value = ''; }
    setSnapshotLoading(null);
    snapshotLoading = false;
    rebuild();
    settleSnapshotNotice();
    requestDraw();
  }

  // The current truth. While a historical snapshot is on screen it is only
  // kept in the background: the canvas, the camera and the URL stay where they
  // are. Always known before the reads are.
  //
  // The view this record holds is the reader's own view of that Now. Two
  // situations keep it truthful:
  //   - a Now already on the card is captured right here, from the live camera,
  //     filter, disclosure and selection (this call settles any read in flight),
  //     so its own stale/none at entry cannot outrank them;
  //   - every *other* Now identity keeps only the view carried over (or the
  //     entry's own), never a neighbour's.
  function setCurrentSnapshot(nextData, snapshot) {
    const graph = cleanSnapshotData(nextData);
    const info = { ...snapshotIdentity({ ...snapshot, current: true }), current: true };
    // Is the canvas really showing Now? A historical tree, an in-flight read and
    // an empty canvas all keep the new Now in the background.
    const showsNow = Boolean(displayedSnapshot && displayedSnapshot.info.current)
      && !pendingSnapshotSample && !snapshotLoading;
    const liveNow = showsNow && displayedSnapshot?.info?.key === info.key;
    let view;
    if (liveNow) {
      // The canvas *is* this Now: the reader's live view is the authority, and a
      // view handed in with the call only fills in what the canvas has none of.
      const live = captureSnapshotView();
      const supplied = snapshot?.view ? copyView(snapshot.view) : null;
      view = supplied ? (alignView(supplied, graph) || supplied) : live;
    } else {
      // A new Now keeps the reader's own Now view even when its key changed: the
      // view is replayed onto the new ids (valid ids win), never dropped because
      // the version moved. Only a view the read itself carried outranks it.
      const savedView = snapshot?.view ? copyView(snapshot.view) : nowSnapshot?.view ? copyView(nowSnapshot.view) : null;
      view = savedView ? alignView(savedView, graph) || savedView : null;
    }
    expectedNowKey = info.key;
    if (!showsNow) {
      // The background record is the latest Now, whatever is on canvas: a
      // historical tree can land on top of it later, but it can never roll this
      // identity or graph back to the retired version.
      nowSnapshot = { info, graph, view };
      previousNowKey = info.key;
      if (pendingSnapshotSample || snapshotLoading) missingSnapshot = false;
      return false;
    }
    const sameCards = displayedSnapshot
      && canonical(displayedSnapshot.graph.nodes) === canonical(graph.nodes)
      && canonical(displayedSnapshot.graph.edges) === canonical(graph.edges);
    if (sameCards && displayedSnapshot.info.key === info.key) {
      nowSnapshot = { info, graph, view: view || nowSnapshot?.view || null };
      previousNowKey = info.key;
      return false;
    }
    // Same cards, new version: nothing moves, but the identity on screen and in
    // the strip is the new one, and the remembered Now stays in step with it.
    if (sameCards) {
      adoptSnapshot({ info, graph });
      if (hasFilters && filtering) applyFilters();
      rememberDisplayedView();
      refreshSnapshotStatus();
      requestDraw();
      nowSnapshot = { info, graph, view };
      previousNowKey = info.key;
      return false;
    }
    refreshSnapshot(graph, {
      updateUrl: false,
      snapshot: { key: info.key, label: info.label, current: true },
      view,
    });
    previousNowKey = info.key;
    return true;
  }

  // Leave a historical snapshot: the latest verified Now returns exactly as the
  // reader left it, with no new URL entry and no editor focus change.
  function showCurrentSnapshot(options = {}) {
    if (!nowSnapshot) { clearSnapshot(); return; }
    missingSnapshot = false;
    // A Now already on the canvas is the reader's live view: it wins over the
    // remembered copy (which may predate a camera/filter change). Leaving a read
    // in flight first settles what the canvas really shows — the backdrop of a
    // cancelled or failed read is exactly that, the last verified tree.
    const onNow = Boolean(displayedSnapshot && displayedSnapshot.info.current);
    if (onNow) settleDisplayedView();
    const live = onNow && displayedSnapshot ? captureSnapshotView() : null;
    // The host may ask for the same local scrub motion that a historical step
    // uses when leaving a history toward the latest verified Now; called with no
    // argument it stays the exact, immediate restore (no transition, no fake
    // tree): the URL and any editor draft are never touched either way.
    refreshSnapshot(nowSnapshot.graph, {
      updateUrl: false,
      snapshot: { key: nowSnapshot.info.key, label: nowSnapshot.info.label, current: true },
      view: live || copyView(nowSnapshot.view),
      ...(options.snapshotTransition === true ? { snapshotTransition: true } : {}),
    });
    previousNowKey = nowSnapshot.info.key;
  }

  // A comparison only tints the displayed snapshot. It never changes the
  // snapshot identity, the stored view, the saved selection or the card geometry,
  // and a scrub motion is never interrupted: an overlay that arrives mid-motion
  // is applied on the final frame, and the next scrub starts by dropping it.
  // The host hands over a whole graph (exact cards + diff annotations + ghosts).
  // The ghost copies, the per-card change annotation and the "only changed" fact
  // belong to the overlay; the cards' own records and geometry stay the exact
  // snapshot's. `displayGraph` reads every real card from the exact snapshot and
  // only *appends* the overlay's annotation, so a badge, an id colour or a fold
  // count always describes a real card of the version on screen.
  function setComparison(source) {
    const sourceEdges = Array.isArray(source?.edges) ? source.edges : [];
    const next = !source || typeof source !== 'object' ? null : {
      only: source.comparison?.only === true,
      changedNodeIds: [...(source.comparison?.changedNodeIds || [])],
      nodes: (source.nodes || []).filter((node) => node?.diffGhost).map((node) => ({ ...node, diffGhost: true })),
      // The per-card annotation, exactly like the relation one below: stable node
      // id → kind of change. Without it a real card could never be marked; the
      // overlay only names the change, the exact snapshot owns the card.
      nodeDiff: (source.nodes || []).reduce((map, node) => {
        if (typeof node?.id === 'string' && node?.diff && !node.diffGhost) map.set(node.id, node.diff);
        return map;
      }, new Map()),
      // A ghost relation is either a copy that exists in one version only, or
      // the *other side* of a relation both versions have (its `diffRecordId`
      // points to the real one). The exact relation keeps its fixed topology in
      // `displayGraph`; the other side is only ever read as an annotation and by
      // the detail dialog, never mounted as a second card-to-card line.
      edges: sourceEdges.filter((edge) => edge?.diffGhost).map((edge) => ({ ...edge, diffGhost: true })),
      // The annotation map, exactly like a card's own `diff`: stable relation id
      // → kind of change. It is a Map so any id is matched by identity, never by
      // an object property that a prototype name could shadow. The overlay names
      // the change, never the relation.
      edgeDiff: sourceEdges.reduce((map, edge) => {
        const id = typeof edge?.diffRecordId === 'string' ? edge.diffRecordId : edge?.id;
        if (typeof id === 'string' && edge?.diff) map.set(id, edge.diff);
        return map;
      }, new Map()),
    };
    const empty = !next || (!next.changedNodeIds.length && !next.nodes.length && !next.edges.length && !next.nodeDiff.size && next.only === false);
    if (empty) {
      // Turning the overlay off mid-motion still has to end cleanly: the final
      // frame applies "no overlay", never a stale one (a fast on→off toggle).
      if (!pendingComparison && !queuedComparison) return;
      if (snapshotMotion) { queuedComparison = { next: null }; return; }
      pendingComparison = null;
      queuedComparison = null;
      repaintComparison();
      return;
    }
    if (!displayedSnapshot) return;
    if (pendingComparison && JSON.stringify(next) === JSON.stringify(pendingComparison)) return;
    if (snapshotMotion) { queuedComparison = { next }; return; }
    queuedComparison = null;
    pendingComparison = next;
    repaintComparison();
  }

  // The display copy (`data`) is rebuilt from two sources, never mixed: the
  // exact snapshot supplies every real card and relation verbatim, the overlay
  // only *appends* inert ghost copies and *annotates* what changed. `baseGraph`
  // stays exact.
  function displayGraph() {
    const exact = displayedSnapshot ? displayedSnapshot.graph : cleanSnapshotData(baseGraph);
    const overlay = pendingComparison;
    if (!overlay) return { ...exact, comparison: null };
    const real = new Set(exact.nodes.map((node) => node.id));
    const nodeDiff = overlay.nodeDiff || new Map();
    // An exact card carries the overlay's change annotation; its own record (label,
    // kind, status, geometry) is never replaced by a copy, so the badge always
    // describes the card of the version really on screen. A card the exact
    // snapshot itself already annotated keeps its own annotation.
    const exactNodes = nodeDiff.size
      ? exact.nodes.map((node) => nodeDiff.has(node.id) && !node.diff ? { ...node, diff: nodeDiff.get(node.id) } : node)
      : exact.nodes;
    const edgeDiff = overlay.edgeDiff || new Map();
    // An exact relation carries the overlay's change annotation; its own record
    // (points, kind, label) is never replaced by an overlay copy. The map is a
    // Map keyed by the stable relation id, so any id (even one that looks like a
    // prototype key) is looked up by identity, never by object property.
    const exactEdges = exact.edges.map((edge) => edgeDiff.has(edge.id) && !edge.diff
      ? { ...edge, diff: edgeDiff.get(edge.id) }
      : edge);
    const realEdges = new Set(exact.edges.map((edge) => edge.id));
    // A copy that exists in one version only (a card or relation added/removed
    // between the two versions) is a real extra relation and keeps its own
    // stable id. The *other side* of a relation both versions have keeps the
    // comparison's one synthetic id (`comparison:<id>`), which never collides
    // with an exact id: it is a legitimate read-only overlay and stays. Only a
    // copy whose own id is an exact relation's id is refused, exactly like a
    // ghost card that reuses a real node id.
    const extraEdges = overlay.edges.filter((edge) => !edge.diffRecordId || edge.diffRecordId === edge.id
      || !realEdges.has(edge.diffRecordId));
    return {
      ...exact,
      comparison: { only: overlay.only === true, changedNodeIds: [...overlay.changedNodeIds] },
      // A stable id is one card: a ghost never reuses or shadows a real one.
      nodes: [...exactNodes, ...overlay.nodes.filter((node) => !real.has(node.id))],
      edges: [...exactEdges, ...extraEdges.filter((edge) => !realEdges.has(edge.id))],
    };
  }

  // Which real ids the comparison touched, read from the exact annotations.
  function comparisonChangedIds(graph) {
    const ids = new Set();
    for (const node of graph?.nodes || []) if (node.diff) ids.add(node.id);
    return ids;
  }

  // Only the display copy carries the overlay. The exact snapshot, its stored
  // view and its identity are untouched.
  function repaintComparison() {
    const graph = displayGraph();
    diffChangedNodeIds = pendingComparison
      ? new Set(pendingComparison.changedNodeIds)
      : comparisonChangedIds(graph);
    baseGraph = displayedSnapshot ? displayedSnapshot.graph : cleanSnapshotData(data);
    data = graph;
    sourceById = new Map(data.nodes.map((node) => [node.id, node]));
    sourceByAnchor = new Map(data.nodes.filter((node) => node.anchor).map((node) => [node.anchor, node.id]));
    rebuild();
    refreshSnapshotStatus();
    requestDraw();
  }
  function clearComparison() { setComparison(null); }

  // Every host action that would move, select, filter or save the canvas asks
  // this first: while a read is verified the picture is a read-only backdrop.
  // Showing/clearing a snapshot is not canvas movement — the host drives it.
  // A function declaration, not a const: the first paint calls `select`.
  function frozenForRead() { return Boolean(loadingSample); }

  const api = {
    // `locateNodes` is a look-only host action (e.g. jump to a compared record):
    // it never rewrites the URL, even for a real card.
    locateNodes(ids) {
      if (frozenForRead()) return;
      const targets=ids.filter(id=>sourceById.has(id));if(!targets.length)return;
      if (targets.every((id) => sourceById.get(id)?.diffGhost)) { selectTransient(targets[0], true); return; }
      const real = targets.filter((id) => !sourceById.get(id)?.diffGhost);
      revealPaths(real);
      for(const group of groups)if(group.nodeIds.some(id=>real.includes(id)))group.collapsed=false;
      rebuild();
      if(real.length>1){
        // Fit every located card first, then paint the selection, so a later
        // selection step cannot silently pan the freshly fitted view away.
        const points=real.map(id=>positions.get(id)).filter(Boolean);
        const left=Math.min(...points.map(p=>p.x)),right=Math.max(...points.map(p=>p.x+p.width));
        const top=Math.min(...points.map(p=>p.y)),bottom=Math.max(...points.map(p=>p.y+p.height));
        scale=Math.min(1,Math.max(.1,Math.min((width-40)/(right-left),(height-170)/(bottom-top))));
        tx=width/2-(left+right)/2*scale;ty=(height+30)/2-(top+bottom)/2*scale;
        // A fitted view is an automatic camera, not a pan the reader made: it
        // follows the reader's screen, but a dock swap on the same screen keeps
        // it exactly where it is (see `resize`).
        manualView = false;
        viewport.dataset.manualView = 'false';
      }
      select(real[0],false,false,{url:false});
      requestDraw();
    },
    selectNode(id, center = false, focusInspector = false) { if (frozenForRead()) return; select(id, center, focusInspector); },
    // A plain data refresh still lands (the host owns the data), but a read in
    // flight keeps the URL and the saved view exactly where they are.
    refresh(nextData, options) {
      const next = options && typeof options === 'object' ? { ...options } : options;
      if (frozenForRead() && next && typeof next === 'object') next.updateUrl = false;
      return refreshSnapshot(nextData, next || {});
    },
    setCurrentSnapshot,
    showCurrentSnapshot,
    setSnapshotLoading,
    clearSnapshot,
    setComparison,
    clearComparison,
    // Named for the record, not for speech: the retained tree and the version
    // being read stay available to tooling, they just no longer reflow the
    // heading while a read is in flight.
    getSnapshotInfo() {
      return { ...(snapshotInfo() || {}), inFlight: Boolean(pendingSnapshotSample), inFlightVersion: requestedVersion() };
    },
    clearSnapshotTransition,
    isSnapshotLoading() { return Boolean(pendingSnapshotSample); },
    restoreView(view) {
      // HEAD contract: replay a captured view (camera, disclosure, selection,
      // positions) without touching snapshot identity or the URL.
      if (!view || frozenForRead()) return;
      cancelGesture();
      clearSnapshotTransition();
      const points = (view.snapshotPositions || view.positions || [])
        .filter((entry) => Array.isArray(entry) && Number.isFinite(entry[1]?.x) && Number.isFinite(entry[1]?.y));
      stablePositions = points.length ? new Map(points.map(([id, point]) => [id, { ...storedPosition(point), id }])) : stablePositions;
      applyView(view);
      if ([view.scale, view.tx, view.ty].every(Number.isFinite) && view.scale > 0) {
        scale = view.scale; tx = view.tx; ty = view.ty; manualView = true;
      }
      rebuild();
      requestDraw();
    },
    getViewState() {
      // A comparison ghost may be the *displayed* selection, but the saved
      // selection is always a real card of the snapshot.
      const savedSelected = sourceById.get(selectedId)?.diffGhost ? baseSelectedId : selectedId;
      // `manualView` is an internal camera-policy flag (it flips on a resize or a
      // fullscreen change on purpose); it is not part of the public view state,
      // so it stays in `captureSnapshotView()` for restoring a reader's view and
      // out of this stable, deeply-comparable shape.
      return {
        selectedId: savedSelected,
        scale, tx, ty,
        collapsed: [...collapsed],
        arrangeMode,
        focusRoot,
        groupCount: groups.length,
        customPositions: customPositions.size,
        multiSelected: [...multiSelected],
        filtering,
        filters: filtering && hasFilters ? { search: search.value, status: status.value, kind: kind.value } : null,
        crossLinks: crossLinks ? crossLinks.checked : defaultCrossLinks,
        viewMode: viewModeNow(),
        snapshot: snapshotInfo(),
      };
    },
    // One observable point for the scrubbing acknowledgement: card kinds and
    // the stable edge ids the draw path painted as a transition right now.
    // Both are empty once the motion settles.
    getSnapshotTransition() { return snapshotMotionStats(); },
    getRenderStats() {
      return {
        nodes: layout.nodes.length,
        edges: layout.edges.length,
        drawnEdges, culledEdges, minimapPaints,
        detail: viewport.dataset.detail,
        width: layout.width, height: layout.height,
        // Same ids and shape as getSnapshotTransition().edgeIds.
        edgeTransition: {
          added: [...(activeEdgeTransition?.added || [])],
          changed: [...(activeEdgeTransition?.changed || [])],
          removed: [...(activeEdgeTransition?.removed || [])],
        },
      };
    },
  };

  try { graphView.__continuityGraph = api; } catch { /* Frozen DOM hosts are harmless. */ }
  try { graphView.dispatchEvent(new CustomEvent('continuity:graph-ready', { detail: api })); } catch { /* Optional host hook. */ }
  new ResizeObserver(resize).observe(viewport);
  return api;
}
