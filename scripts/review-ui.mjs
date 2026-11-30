// Client-side rendering and interaction helpers for the live review page.
// Every exported function is stringified into the page, so each one must stay
// self-contained: no imports and no references to module-scope values.

export function renderDirectory(state, options = {}) {
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
  const asArray = (value) => (Array.isArray(value) ? value : []);
  const kindLabels = {
    product_goal: '产品目标', user_group: '用户群体', user_task: '用户任务', capability: '产品能力',
    behavior_commitment: '行为承诺', business_object: '业务对象', implementation: '实现证据',
    verification: '验证证据', unknown: '待确认事项',
  };
  const claimStatusLabels = { candidate: '候选', confirmed: '已确认', superseded: '已被替代', retired: '已停止', dismissed: '已撤回' };
  const proposalStatusLabels = { open: '待处理', accepted: '已接受', rejected: '已拒绝', expired: '已过期' };
  const dispositionLabels = { unreviewed: '未审阅', single: '可独立决定', needs_split: '需要拆分' };
  const originLabels = { onboarding: '首次建图', migration: '迁移', review: '评审', conversation: '会话采集' };
  const conversationSource = (claim) => {
    const capture = asArray(state?.conversationCaptures).find((c) => c.id === claim.conversationSource?.captureId);
    const item = capture?.items?.[claim.conversationSource?.itemIndex];
    if (!item) return '';
    const label = { user_statement: '用户原话', assistant_suggestion: '助手建议', assistant_report: '助手报告（未经执行验证）' }[item.basis];
    return `<details class="conversation-source"><summary>会话来源 · ${esc(label)}</summary><blockquote>${esc(item.source.quote)}</blockquote><p class="muted">提取内容仍为候选；来源核验不等于用户确认。${item.conflictsWithClaimIds.length ? ` 与已确认意图有冲突：${item.conflictsWithClaimIds.map(esc).join('、')}` : ''}</p><code>${esc(item.source.sessionId)} / ${esc(item.source.messageId)}</code></details>`;
  };
  const actionLabels = {
    edit_candidate: '整理候选', split_candidate: '拆分候选', discard_candidate: '撤回候选',
    confirm_candidate: '确认这一条', propose_edit: '提出修改', accept_proposal: '接受修改',
    reject_proposal: '拒绝提案', retire_claim: '停止意图', defer: '暂缓',
  };
  const intentKinds = new Set(['product_goal', 'user_group', 'user_task', 'capability', 'behavior_commitment', 'business_object']);
  const writable = options.writable !== false;
  const readOnlyReason = options.readOnlyReason || '当前状态只读';
  // Shared card-lines projection (nodeId -> featureProgressCardLines output),
  // passed explicitly so this stringified helper keeps no module dependency.
  const progressByNode = options.progress && typeof options.progress === 'object' ? options.progress : null;
  // nodeId -> {nodeId, entries, counts} of every saved work of that node. A
  // single legacy entry is still accepted, but the runtime always passes the
  // full grouping: one work is never picked over the others.
  const workByNode = options.currentWork && typeof options.currentWork === 'object' ? options.currentWork : null;
  const workGroupFor = (nodeId) => {
    const value = nodeId && workByNode ? workByNode[nodeId] : null;
    if (!value || typeof value !== 'object') return null;
    if (typeof value.workId === 'string') {
      return { entries: [{ workId: value.workId, workTitle: value.workTitle ?? '', lifecycle: value.lifecycle ?? 'ended' }], counts: { active: value.lifecycle === 'active' ? 1 : 0, paused: value.lifecycle === 'paused' ? 1 : 0, ended: value.lifecycle === 'active' || value.lifecycle === 'paused' ? 0 : 1, total: 1 } };
    }
    const entries = asArray(value.entries).filter((entry) => entry && typeof entry.workId === 'string' && entry.workId);
    if (!entries.length) return null;
    const counts = { active: 0, paused: 0, ended: 0, total: 0 };
    for (const entry of entries) {
      const lifecycle = entry.lifecycle === 'active' || entry.lifecycle === 'paused' ? entry.lifecycle : 'ended';
      counts[lifecycle] += 1;
      counts.total += 1;
    }
    return { entries, counts };
  };

  const renderContent = (content, emptyNote = true) => {
    const statement = String(content?.statement ?? '');
    const scope = asArray(content?.scope);
    const conditions = asArray(content?.conditions);
    const exceptions = asArray(content?.exceptions);
    const list = (items, empty) => (items.length
      ? `<ul class="intent-list">${items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>`
      : `<p class="muted">${esc(empty)}</p>`);
    return `<dl class="intent-fields">
      <dt>声明</dt><dd><p class="intent-statement">${statement ? esc(statement) : '<span class="muted">未记录声明</span>'}</p></dd>
      <dt>适用范围</dt><dd>${list(scope, '未记录适用范围')}</dd>
      <dt>条件</dt><dd>${list(conditions, '未记录条件')}${conditions.length === 0 && emptyNote ? '<p class="muted">未记录不等于无条件适用。</p>' : ''}</dd>
      <dt>例外</dt><dd>${list(exceptions, '未记录例外')}</dd>
    </dl>`;
  };
  const actionButton = (action, claimId, proposalId) => {
    const disabled = writable ? '' : ` disabled aria-disabled="true" title="${esc(readOnlyReason)}"`;
    const proposal = proposalId ? ` data-proposal-id="${esc(proposalId)}"` : '';
    return `<button type="button" class="btn btn-action" data-action="${esc(action)}" data-claim-id="${esc(claimId)}"${proposal} data-testid="action-${esc(action)}"${disabled}>${esc(actionLabels[action] ?? action)}</button>`;
  };
  const renderProposal = (proposal, claim) => `<article class="proposal-item" data-proposal-id="${esc(proposal.id)}" data-testid="proposal-item">
    <header class="intent-item-head"><span class="badge" data-status="${esc(proposal.status)}">修改提案 · ${esc(proposalStatusLabels[proposal.status] ?? proposal.status)}</span><span class="muted">目标意图</span></header>
    <p class="intent-statement">${esc(proposal.replacement?.statement ?? '')}</p>
    <dl class="intent-fields">
      <dt>理由</dt><dd>${esc(proposal.rationale ?? '')}</dd>
      <dt>拟议适用范围</dt><dd>${asArray(proposal.replacement?.scope).map((item) => `<div>${esc(item)}</div>`).join('') || '<span class="muted">未记录适用范围</span>'}</dd>
      <dt>拟议条件</dt><dd>${asArray(proposal.replacement?.conditions).map((item) => `<div>${esc(item)}</div>`).join('') || '<span class="muted">未记录条件</span>'}</dd>
      <dt>拟议例外</dt><dd>${asArray(proposal.replacement?.exceptions).map((item) => `<div>${esc(item)}</div>`).join('') || '<span class="muted">未记录例外</span>'}</dd>
    </dl>
    <details class="internal-ids"><summary>内部 ID</summary><code>${esc(proposal.id)}</code></details>
    <div class="intent-actions">
      <button type="button" class="btn btn-secondary" data-open-proposal="${esc(proposal.id)}" data-claim-id="${esc(claim.id)}" data-proposal-id="${esc(proposal.id)}" data-testid="open-proposal">查看提案</button>
      ${actionButton('accept_proposal', claim.id, proposal.id)}
      ${actionButton('reject_proposal', claim.id, proposal.id)}
      ${actionButton('defer', claim.id, proposal.id)}
    </div>
  </article>`;
  const renderClaim = (claim, openProposal) => {
    const isActive = claim.status === 'candidate' || claim.status === 'confirmed';
    const actions = [`<button type="button" class="btn btn-secondary" data-open-claim="${esc(claim.id)}" data-claim-id="${esc(claim.id)}" data-testid="open-claim">查看完整内容</button>`];
    if (isActive) {
      if (claim.status === 'candidate') {
        for (const action of ['edit_candidate', 'confirm_candidate', 'split_candidate', 'discard_candidate', 'defer']) actions.push(actionButton(action, claim.id, null));
      } else {
        if (!openProposal) actions.push(actionButton('propose_edit', claim.id, null));
        actions.push(actionButton('retire_claim', claim.id, null));
        actions.push(actionButton('defer', claim.id, null));
      }
    }
    return `<article class="intent-item" data-claim-id="${esc(claim.id)}" data-status="${esc(claim.status)}" data-testid="claim-item">
      <header class="intent-item-head">
        <span class="badge" data-status="${esc(claim.status)}">${esc(claimStatusLabels[claim.status] ?? claim.status)}</span>
        <span class="badge">准备：${esc(dispositionLabels[claim.assessment?.disposition] ?? claim.assessment?.disposition ?? '未审阅')}</span>
        <span class="muted">来源：${esc(originLabels[claim.origin] ?? claim.origin ?? '未记录')}</span>
      </header>
      ${renderContent(claim)}
      ${conversationSource(claim)}
      <p class="muted">${esc(claim.createdAt ?? '')}${claim.assessment?.reviewedLegacyContext ? ' · 已核对节点旧材料' : ''}</p>
      <details class="internal-ids"><summary>内部 ID 与准备记录</summary><code>${esc(claim.id)}</code><p>内容摘要：${esc(claim.assessment?.contentDigest ?? '未记录')}</p><p>准备 review：${esc(claim.assessment?.reviewId ?? '未记录')}</p><p>现行决定：${esc(claim.governingDecisionId ?? '无')}</p><p>停止决定：${esc(claim.retiredByDecisionId ?? '无')}</p></details>
      ${openProposal ? renderProposal(openProposal, claim) : ''}
      <div class="intent-actions">${actions.join('')}</div>
    </article>`;
  };
  const renderNode = (node) => {
    const nodeClaims = claims.filter((claim) => claim.nodeId === node.id);
    const active = nodeClaims.filter((claim) => claim.status === 'candidate' || claim.status === 'confirmed');
    const historical = nodeClaims.filter((claim) => claim.status === 'superseded' || claim.status === 'retired' || claim.status === 'dismissed');
    const confirmed = active.filter((claim) => claim.status === 'confirmed').length;
    const total = active.length;
    let text;
    if (total > 0) {
      if (confirmed === total) text = `本节点已记录的现行意图 ${confirmed}/${total} 已确认；不包括标题、其它节点或未提取内容。`;
      else if (confirmed > 0) text = `部分已确认 ${confirmed}/${total}。`;
      else text = `候选 ${confirmed}/${total}。`;
    } else if (historical.some((claim) => claim.status === 'retired') || node.status === 'retired') {
      text = node.legacy?.snapshot?.status === 'retired' && !historical.length
        ? '历史已退出（0.1），未生成新的停止决定。'
        : '无现行意图；已记录停止决定，仍展示历史。';
    } else {
      text = '暂无现行意图 / 尚未建立意图。';
    }
    const history = `历史已替代 ${historical.filter((claim) => claim.status === 'superseded').length} · 已停止 ${historical.filter((claim) => claim.status === 'retired').length} · 已撤回 ${historical.filter((claim) => claim.status === 'dismissed').length}`;
    const openByTarget = new Map(proposals.filter((proposal) => proposal.status === 'open').map((proposal) => [proposal.targetClaimId, proposal]));
    const lines = node.kind === 'capability' && progressByNode ? progressByNode[node.id] : null;
    const workGroup = node.kind === 'capability' ? workGroupFor(node.id) : null;
    // Every saved work is named here by its workId, with all three counts; the
    // badge never claims one work is "the" work of this Feature.
    const workHtml = workGroup ? `<p class="node-current-work" data-testid="node-current-work" data-work-total="${workGroup.counts.total}" data-work-active="${workGroup.counts.active}" data-work-paused="${workGroup.counts.paused}" data-work-ended="${workGroup.counts.ended}" data-work-ids="${esc(workGroup.entries.map((entry) => entry.workId).join(' '))}"><span class="current-work-badge" data-testid="current-work-badge" data-lifecycle="${workGroup.counts.active ? 'active' : workGroup.counts.paused ? 'paused' : 'ended'}" title="${esc(`${workGroup.entries.map((entry) => entry.workTitle || entry.workId).join('、')}（共 ${workGroup.counts.total} 条）`)}">${esc(`${workGroup.counts.active + workGroup.counts.paused ? '工作记录' : '历史工作'} · ${[
      workGroup.counts.active ? `${workGroup.counts.active} 项进行中` : '',
      workGroup.counts.paused ? `${workGroup.counts.paused} 项已暂停` : '',
      workGroup.counts.ended ? `${workGroup.counts.ended} 项已结束` : '',
    ].filter(Boolean).join('、')}`)}</span>${workGroup.counts.total > 1 ? ` <span class="current-work-ids">${esc(workGroup.entries.map((entry) => entry.workId).join(' · '))}</span>` : ''}</p>` : '';
    const progressHtml = lines ? `<p class="node-progress" data-testid="node-feature-progress" aria-label="${esc(lines.aria)}">${lines.delivery ? `<span class="delivery-badge" data-testid="node-feature-delivery" data-delivery="${esc(lines.delivery.status)}" data-needs-review="${lines.delivery.needsReview ? 'true' : 'false'}" title="${esc(lines.delivery.title)}">${esc(lines.delivery.text)}</span>` : ''}<span>${esc(lines.line1)}</span><span class="node-progress-next">${esc(lines.line2)}</span></p>` : '';
    const notes = asArray(state?.conversationCaptures).flatMap((capture) => asArray(capture.items))
      .filter((item) => item.nodeId === node.id && item.kind === 'note')
      .map((item) => `<details class="conversation-source"><summary>${esc(({user_statement:'用户备注', assistant_suggestion:'助手建议备注', assistant_report:'助手报告（未经执行验证）'})[item.basis])}</summary><p>${esc(item.statement)}</p><blockquote>${esc(item.source.quote)}</blockquote><p class="muted">来源核验不等于用户确认或执行验证。${item.conflictsWithClaimIds.length ? ` 冲突意图：${item.conflictsWithClaimIds.map(esc).join('、')}` : ''}</p><code>${esc(item.source.role)} · ${esc(item.source.sessionId)} / ${esc(item.source.messageId)}</code></details>`).join('');
    return `<section class="intent-node" data-node-id="${esc(node.id)}" data-testid="intent-node">
      <header class="intent-node-head">
        <button type="button" class="node-open" data-open-node="${esc(node.id)}" data-testid="open-node">${esc(node.label ?? node.id)}</button>
        <span class="badge">${esc(kindLabels[node.kind] ?? node.kind)}</span>
      </header>
      <p class="intent-summary">${esc(text)}</p>
      <p class="muted">${esc(history)}</p>
      ${workHtml}
      ${progressHtml}
      ${notes}
      ${active.length
        ? `<div class="claim-list">${active.map((claim) => renderClaim(claim, openByTarget.get(claim.id))).join('')}</div>`
        : '<p class="muted">尚未建立意图。没有标题自动成为已确认意图。</p>'}
      ${historical.length
        ? `<details class="claim-history"><summary>历史意图 (${historical.length})</summary><div class="claim-list">${historical.map((claim) => renderClaim(claim, undefined)).join('')}</div></details>`
        : ''}
    </section>`;
  };

  const nodes = asArray(state?.nodes);
  const claims = asArray(state?.intentClaims);
  const proposals = asArray(state?.proposals);
  const nodeFilter = options.nodeId || null;
  const intentNodes = nodes.filter((node) => intentKinds.has(node.kind) || claims.some((claim) => claim.nodeId === node.id));
  const filtered = nodeFilter ? intentNodes.filter((node) => node.id === nodeFilter) : intentNodes;
  if (!filtered.length) {
    return `<p class="empty">${nodeFilter ? '该节点没有意图记录。' : '当前状态没有可承载意图的节点。'}</p>`;
  }
  return filtered.map((node) => renderNode(node)).join('');
}

export function renderDeferQueue(state, options = {}) {
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
  const asArray = (value) => (Array.isArray(value) ? value : []);
  const reasons = { needs_split: '需要拆分', needs_evidence: '需要证据', needs_decision: '需要产品决定', other: '其它' };
  const claims = new Map(asArray(state?.intentClaims).map((claim) => [claim.id, claim]));
  const proposals = new Map(asArray(state?.proposals).map((proposal) => [proposal.id, proposal]));
  const reviews = [...asArray(state?.reviews)].sort((left, right) => (right.resultingStateVersion ?? 0) - (left.resultingStateVersion ?? 0));
  const latest = new Map();
  for (const review of reviews) {
    const proposalId = review.command?.targetProposalId;
    const claimId = review.command?.targetClaimId;
    const key = proposalId ? `proposal:${proposalId}` : claimId ? `claim:${claimId}` : null;
    if (!key || latest.has(key)) continue;
    latest.set(key, review);
  }
  const items = [];
  for (const [key, review] of latest) {
    if (review.command?.action !== 'defer') continue;
    if (key.startsWith('claim:')) {
      const claim = claims.get(key.slice(6));
      if (!claim || (claim.status !== 'candidate' && claim.status !== 'confirmed')) continue;
      items.push({ key, review, claim, label: claim.statement });
    } else {
      const proposal = proposals.get(key.slice(9));
      if (!proposal || proposal.status !== 'open') continue;
      const claim = claims.get(proposal.targetClaimId);
      items.push({ key, review, proposal, claim, label: proposal.replacement?.statement ?? proposal.id });
    }
  }
  if (!items.length) return '<p class="empty">暂无暂缓项。</p>';
  return `<ul class="defer-list">${items.map((item) => {
    const payload = item.review.command?.payload ?? {};
    const claimId = item.claim?.id ?? '';
    const proposalId = item.proposal?.id;
    const openAttribute = proposalId
      ? `data-open-proposal="${esc(proposalId)}" data-proposal-id="${esc(proposalId)}"`
      : `data-open-claim="${esc(claimId)}"`;
    return `<li class="defer-item" data-testid="defer-item" data-defer-subject="${esc(item.key)}">
      <div><span class="badge" data-status="candidate">暂缓</span> <strong>${esc(item.label ?? '')}</strong></div>
      <p class="muted">原因：${esc(reasons[payload.reason] ?? payload.reason ?? '未记录')}${payload.note ? ` · ${esc(payload.note)}` : ''}</p>
      <div class="intent-actions"><button type="button" class="btn btn-secondary" ${openAttribute} data-claim-id="${esc(claimId)}" data-testid="open-defer-target">打开处理</button><details class="internal-ids"><summary>记录</summary><code>${esc(item.review.id)}</code></details></div>
    </li>`;
  }).join('')}</ul>`;
}

export function initializeReview(bootstrap, helpers) {
  const doc = document;
  const panel = doc.querySelector('#review-panel');
  const panelTitle = doc.querySelector('#review-panel-title');
  const panelBody = doc.querySelector('#review-panel-body');
  const panelClose = doc.querySelector('#review-close');
  const alertBox = doc.querySelector('#review-alert');
  const statusBox = doc.querySelector('#review-status');
  const pendingBanner = doc.querySelector('#pending-banner');
  const directoryHost = doc.querySelector('#intent-list');
  const deferHost = doc.querySelector('#defer-queue-host');
  const roadmapHost = doc.querySelector('#roadmap-list');
  const roadmapPanel = doc.querySelector('#roadmap-panel');
  const roadmapPanelTitle = doc.querySelector('#roadmap-panel-title');
  const roadmapPanelBody = doc.querySelector('#roadmap-panel-body');
  const roadmapClose = doc.querySelector('#roadmap-close');
  const renderViewButton = doc.querySelector('#review-render-view');
  if (!panel || !panelTitle || !panelBody) return;

  const labels = {
    claimStatus: { candidate: '候选', confirmed: '已确认', superseded: '已被替代', retired: '已停止', dismissed: '已撤回' },
    proposalStatus: { open: '待处理', accepted: '已接受', rejected: '已拒绝', expired: '已过期' },
    disposition: { unreviewed: '未审阅', single: '可独立决定', needs_split: '需要拆分' },
    origin: { onboarding: '首次建图', migration: '迁移', review: '评审', conversation: '会话采集' },
    kind: {
      product_goal: '产品目标', user_group: '用户群体', user_task: '用户任务', capability: '产品能力',
      behavior_commitment: '行为承诺', business_object: '业务对象', implementation: '实现证据',
      verification: '验证证据', unknown: '待确认事项',
    },
    action: {
      edit_candidate: '整理候选', split_candidate: '拆分候选', discard_candidate: '撤回候选',
      confirm_candidate: '确认这一条', propose_edit: '提出修改', accept_proposal: '接受修改',
      reject_proposal: '拒绝提案', retire_claim: '停止意图', defer: '暂缓',
    },
  };
  const projectId = bootstrap.projectId || bootstrap.state?.project?.id || 'project';
  let stateIdentity = bootstrap.stateIdentity || 'local';
  let stateLocation = bootstrap.stateLocation || '';
  let current = {
    state: bootstrap.state,
    stateVersion: bootstrap.stateVersion ?? bootstrap.state?.stateVersion ?? 0,
    fileDigest: bootstrap.currentDigest || bootstrap.fileDigest || '',
    writable: bootstrap.writable === true,
    readOnlyReason: bootstrap.readOnlyReason || '',
    viewStatus: bootstrap.viewStatus ?? null,
    timelineHistory: bootstrap.timelineHistory ?? null,
  };
  const initialParams = new URLSearchParams(location.search);
  const initialRoute = {
    claimId: initialParams.get('claim'),
    proposalId: initialParams.get('proposal'),
    hash: location.hash,
  };
  let panelTarget = null;
  let previewState = null;
  let staleReviewBasis = false;
  // A capture of the review target's real baseline (identity + version + digest)
  // taken when the target was opened, so a stale-DOM write can be refused.
  let reviewBasis = null;
  // Monotonic count of history enter/leave transitions. Each state read captures
  // it at request start (`historyVisitGeneration`) and compares at landing: if
  // history was entered or left while the request was in flight — even a read that
  // began at Now — the landing must not rebuild either editor, because the human
  // protected that DOM by visiting history. The comparison is derived per request
  // from local captures (never a shared "current read" variable), so two reads in
  // flight cannot overwrite each other's state.
  let historyVisitGeneration = 0;
  let activeDraftCapture = null;
  let formRevision = 0;
  let busy = false;
  let writeBlocked = false;
  let pending = null;
  let graphReady = false;
  let suppressGraphHook = false;
  let historySelection = null;
  let graphTimeApi = null;
  let currentPanelScroll = 0;
  let panelSeq = 0;
  let roadmapFilter = 'all';
  let roadmapIndexOpen = false;
  let currentRoadmapSelection = null;
  let currentRoadmapTrigger = null;
  let historyRoadmapItemId = null;
  let versionDiffApi = null;
  // 本轮在做 (§13): its own panel, its own draft, its own phase. None of these
  // touch the review editor's identity, values or `formRevision`.
  const workPanel = doc.querySelector('#current-work-panel');
  const workPanelTitle = doc.querySelector('#current-work-panel-title');
  const workPanelBody = doc.querySelector('#current-work-panel-body');
  const workClose = doc.querySelector('#current-work-close');
  let workView = null; // {workId, mode, phase, preview, form, operation, trigger, error}
  let workFilterNodeId = null;
  let workHistoryOpen = false;
  const previewActions = new Set(['split_candidate', 'discard_candidate', 'confirm_candidate', 'accept_proposal', 'retire_claim']);

  function make(tag, attributes, ...children) {
    const element = doc.createElement(tag);
    for (const [key, value] of Object.entries(attributes || {})) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class') element.className = value;
      else if (key === 'text') element.textContent = String(value);
      else if (key === 'dataset') Object.assign(element.dataset, value);
      else if (key === 'checked') element.checked = Boolean(value);
      else if (key === 'disabled') element.disabled = Boolean(value);
      else if (key === 'value') element.value = value;
      else if (key === 'selected') element.selected = Boolean(value);
      else element.setAttribute(key, value === true ? '' : String(value));
    }
    for (const child of children.flat()) {
      if (child === null || child === undefined) continue;
      element.append(child);
    }
    return element;
  }

  function button(label, attributes, onClick) {
    const element = make('button', { type: 'button', ...(attributes || {}) }, label);
    if (onClick) element.addEventListener('click', onClick);
    return element;
  }

  function badge(label, status) {
    return make('span', { class: 'badge', 'data-status': status || null, text: label });
  }

  function paragraph(className, text) {
    return make('p', { class: className, text });
  }

  function asArray(value) {
    return Array.isArray(value) ? value : [];
  }

  function claimById(id) {
    return asArray(current.state?.intentClaims).find((claim) => claim.id === id);
  }

  function proposalById(id) {
    return asArray(current.state?.proposals).find((proposal) => proposal.id === id);
  }

  function nodeById(id) {
    return asArray(current.state?.nodes).find((node) => node.id === id);
  }

  function decisionById(id) {
    return asArray(current.state?.decisions).find((decision) => decision.id === id);
  }

  function nodeForClaim(claim) {
    return claim ? nodeById(claim.nodeId) : undefined;
  }

  function openProposalForClaim(claimId) {
    return asArray(current.state?.proposals).find((proposal) => proposal.status === 'open' && proposal.targetClaimId === claimId);
  }

  function claimSummary(claim) {
    const claims = asArray(current.state?.intentClaims);
    const active = claims.filter((item) => item.nodeId === claim.nodeId && (item.status === 'candidate' || item.status === 'confirmed'));
    return { x: active.filter((item) => item.status === 'confirmed').length, y: active.length };
  }

  function nodeAnchor(id) {
    return 'node-' + Array.from(new TextEncoder().encode(typeof id === 'string' ? id : ''), (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  // Precomputed fingerprints are only valid for the exact state they were
  // calculated from. After any refresh the page says "fingerprint not
  // recalculated" rather than inventing a digest in the browser.
  function featureFingerprintsFor(state) {
    const boot = bootstrap.featureFingerprints;
    if (!boot || !state || state !== current.state) return undefined;
    if (Number(boot.stateVersion) !== Number(current.stateVersion)) return undefined;
    if (boot.digest && current.fileDigest && boot.digest !== current.fileDigest) return undefined;
    return boot.values && typeof boot.values === 'object' ? boot.values : undefined;
  }

  function featureProgressViewFor(state) {
    const api = helpers.featureProgressApi;
    if (!api || !state) return null;
    try {
      return api.deriveFeatureProgress(state, { includeRetired: true, fingerprints: featureFingerprintsFor(state) });
    } catch { return null; }
  }

  function featureProgressSummaryFor(state) {
    const view = featureProgressViewFor(state);
    if (!view || typeof helpers.featureProgressSummaryMap !== 'function') return undefined;
    try { return helpers.featureProgressSummaryMap(view); } catch { return undefined; }
  }

  // nodeId -> shared card-lines projection for the live text directory. The
  // map is plain JSON so renderDirectory stays free of module dependencies.
  function featureProgressCardLinesFor(state) {
    const view = featureProgressViewFor(state);
    if (!view || typeof helpers.featureProgressCardLines !== 'function') return null;
    const map = {};
    try {
      for (const feature of Array.isArray(view.features) ? view.features : []) {
        if (feature && typeof feature.nodeId === 'string') map[feature.nodeId] = helpers.featureProgressCardLines(feature);
      }
    } catch { return null; }
    return map;
  }

  // -------------------------------------------------------------------------
  // 本轮在做 (§13): one panel, its own draft, its own phase machine.
  // -------------------------------------------------------------------------
  //
  // Invariants kept by every function below:
  //  * review DOM is never destroyed or pre-filled by a work action, and
  //    `formRevision` is never bumped here;
  //  * the review URL (`?claim=`, `?proposal=`, hash) is never rewritten by a
  //    work action; only `?work=` is added/removed, and the review params are
  //    left exactly as they were;
  //  * `saved` is only entered after a readback, never after sending a request;
  //  * the client echoes the server's `previewContentDigest` verbatim and never
  //    computes, compares or re-derives a digest of its own;
  //  * one `operationId` per click intent, reused across retries of that click;
  //  * an async work request belongs to the work view that started it: a late
  //    response is dropped instead of being attached to another work, and a save
  //    in flight blocks closing/opening so its `operationId` is never lost.

  function clientOperationId() {
    const cryptoApi = typeof crypto !== 'undefined' ? crypto : null;
    if (cryptoApi && typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID();
    const bytes = new Array(16);
    for (let index = 0; index < 16; index += 1) bytes[index] = Math.floor(Math.random() * 256);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = bytes.map((value) => value.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  // Every work request captures the view object and a per-view sequence number.
  // A response is only applied when the same view is still on screen and no newer
  // request of that view has been started; otherwise it is dropped (a preview of
  // work A must never be attached to work B, or to a closed panel).
  function workRequestToken(view) {
    if (!view) return null;
    view.requestSeq = (Number(view.requestSeq) || 0) + 1;
    return { view, seq: view.requestSeq };
  }

  function workRequestCurrent(token) {
    return Boolean(token && workView === token.view && Number(workView.requestSeq) === token.seq);
  }

  // A save (or an independent status read) may be the only copy of its
  // `operationId`; closing the panel or opening another work would drop it, so
  // those actions are refused until the outcome is known.
  function workOutcomePending() {
    const phase = workView?.phase;
    return phase === 'saving' || phase === 'status';
  }

  function refuseWhileSaving() {
    if (!workOutcomePending()) return false;
    setStatus('保存结果还没确认：请等这次保存回读或状态读取完成，再关闭或切换工作记录（操作号不能丢）。', { error: true, focus: true });
    return true;
  }

  function workIndexFor(state) {
    const api = helpers.featureProgressApi;
    if (!api || !state || typeof api.deriveCurrentWorkIndex !== 'function') return null;
    try { return api.deriveCurrentWorkIndex(state, { fingerprints: featureFingerprintsFor(state) }); } catch { return null; }
  }

  // nodeId -> {nodeId, entries, counts} for the card badge. Only the live state
  // is used: a historical snapshot never shows "what we are doing now". The
  // grouping is the same pure helper the first paint uses, so every saved work is
  // listed by its workId instead of one "best" work being picked.
  function currentWorkByNode(state) {
    if (typeof helpers.nodeWorkIndexByNode !== 'function') return null;
    return helpers.nodeWorkIndexByNode(workIndexFor(state));
  }

  function workProjectionFor(state, workId) {
    const api = helpers.featureProgressApi;
    if (!api || !state || typeof api.currentWork !== 'function') return null;
    let view;
    try { view = api.currentWork(state, workId, { fingerprints: featureFingerprintsFor(state) }); } catch { return null; }
    if (!view || view.found !== true) return null;
    let changes = null;
    if (typeof api.deriveWorkChanges === 'function') {
      try { changes = api.deriveWorkChanges(state, workId, { fingerprints: featureFingerprintsFor(state) }); } catch { changes = null; }
    }
    const node = asArray(state.nodes).find((item) => item.id === view.nodeId);
    const record = view.currentRecord && typeof view.currentRecord === 'object' ? view.currentRecord : {};
    return {
      workId: view.workId,
      nodeId: view.nodeId,
      featureLabel: node && typeof node.label === 'string' ? node.label : '',
      workTitle: view.workTitle ?? '',
      operation: view.operation,
      lifecycle: view.lifecycle ?? { status: 'ended', endedReason: null, endedNote: null },
      objective: view.content?.objective ?? null,
      scope: view.content?.scope ?? [],
      exclusions: view.content?.exclusions ?? [],
      acceptanceCriteria: view.content?.acceptanceCriteria ?? [],
      selection: view.content?.selection ?? null,
      upper: view.content?.upper ?? null,
      upperResolved: changes ? changes.upper : null,
      resume: view.content?.resume ?? null,
      sourceRefs: asArray(record.sourceRefs),
      contextStatus: view.contextStatus,
      contentComparable: Boolean(changes && changes.contentComparable),
      supportContentComparable: Boolean(changes && changes.supportContentComparable),
      supportDigestSource: changes?.supportDigestSource ?? null,
      supportDigestMissing: asArray(changes?.supportDigestMissing),
      changes: changes ? changes.changes : [],
      changesTruncated: Boolean(changes && changes.changesTruncated),
      adopted: changes ? changes.adopted : [],
      currentRecordId: view.currentRecordId,
      revisionCount: view.revisionCount,
      updatedAt: typeof record.createdAt === 'string' ? record.createdAt : '',
      source: typeof record.source === 'string' ? record.source : null,
    };
  }

  // A saved layer observation is `{state:'found', ref, observed:{...}}`. The write
  // content carries `{state, ref, origin}`; the origin comes from the read model,
  // which echoes the saved origin rather than re-deriving a "plausible" one.
  function originFromSpec(source) {
    if (!source || typeof source !== 'object') return undefined;
    if (source.origin && typeof source.origin === 'object') return source.origin;
    if (source.observed && typeof source.observed === 'object') return source.observed.origin ?? undefined;
    return undefined;
  }

  function submissionLayer(readLayer, savedLayer) {
    const read = readLayer && typeof readLayer === 'object' ? readLayer : null;
    const saved = savedLayer && typeof savedLayer === 'object' ? savedLayer : null;
    const state = saved?.state ?? read?.state ?? null;
    if (state === 'gap') return saved?.reason ? { state: 'gap', reason: saved.reason } : { state: 'gap' };
    if (state === 'unavailable') return { state: 'unavailable', ref: read?.ref ?? saved?.ref ?? null };
    if (state !== 'found') return null;
    const origin = originFromSpec(read) ?? originFromSpec(saved);
    const layer = { state: 'found', ref: read?.ref ?? saved?.ref ?? null };
    if (origin) layer.origin = origin;
    return layer;
  }

  function workHistoryRecords(state, workId) {
    const records = [];
    const seen = new Set();
    for (const record of asArray(state?.featureCheckpoints)) {
      if (!record || !record.workContext || record.workContext.workId !== workId) continue;
      const workTitle = typeof record.workContext.workTitle === 'string' ? record.workContext.workTitle : '';
      records.push({
        id: record.id, operation: record.workContext.operation ?? null,
        createdAt: record.createdAt ?? '', workTitle,
        nodeId: record.nodeId ?? null,
      });
      seen.add(record.id);
    }
    return records.sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)));
  }

  function workWriteBlockedReason() {
    if (!current.writable) return current.readOnlyReason || '当前状态只读';
    if (writeBlocked) return '保存结果待核对，已停写';
    return null;
  }

  function workEntriesForNode(nodeId) {
    const index = workIndexFor(current.state);
    if (!index) return { supported: false, entries: [], truncated: false, omitted: 0 };
    return {
      supported: true,
      entries: asArray(index.entries).filter((entry) => entry && entry.nodeId === nodeId),
      truncated: index.truncated === true,
      omitted: Number(index.omitted ?? 0),
    };
  }

  function newWorkButton(nodeId) {
    const reason = workWriteBlockedReason();
    return make('button', {
      type: 'button', 'data-work-action': 'new', 'data-work-node-id': nodeId, 'data-testid': 'current-work-new',
      ...(reason ? { disabled: true, 'aria-disabled': 'true', title: reason } : {}),
    }, '新建工作记录');
  }

  // Implementation/verification nodes own no work themselves: navigation comes
  // only from saved edges pointing at this node, and every owning capability is
  // listed (never one picked by name or recency).
  function relatedWorkSection(nodeId) {
    if (typeof helpers.nodeDisplayProjection !== 'function') return null;
    const node = nodeById(nodeId);
    if (!node) return null;
    const projection = helpers.nodeDisplayProjection(node, current.state);
    if (!projection || !projection.relationKind) return null;
    const container = make('section', { class: 'current-work-panel', 'data-testid': 'current-work-related-panel' });
    container.append(make('p', { class: 'eyebrow', text: '关联功能的工作记录' }));
    const targets = asArray(projection.relatedCapabilities);
    if (!targets.length) {
      container.append(paragraph('current-work-empty', `${projection.missingRelatedText || '未记录关联功能。'}这里不新建工作记录。`));
      if (asArray(projection.otherOwners).length) {
        container.append(paragraph('current-work-muted', `另有 ${projection.otherOwners.length} 个非产品能力节点引用这份材料；它们不计入功能工作记录。`));
      }
      return container;
    }
    container.append(paragraph('current-work-muted', '归属只按已保存的 implemented_by／verified_by 关系；多个所属功能全部列出，不按名称或时间挑一个。'));
    const renderEntry = typeof helpers.renderCurrentWorkEntry === 'function' ? helpers.renderCurrentWorkEntry : null;
    for (const target of targets) {
      const block = make('div', { class: 'current-work-related', 'data-testid': 'current-work-related-feature', 'data-feature-id': target.id });
      block.append(make('h4', {}, make('strong', { text: target.label ?? target.id }), make('code', { text: target.id })));
      const result = workEntriesForNode(target.id);
      if (!result.supported) {
        block.append(paragraph('current-work-muted', '本页未能派生工作索引；这是读取能力缺口，不表示没有保存过工作。'));
      } else {
        const counts = typeof helpers.nodeWorkCounts === 'function' ? helpers.nodeWorkCounts(result.entries) : { active: 0, paused: 0, ended: 0, total: result.entries.length };
        // A truncated index cannot prove an empty list: the gap is named instead
        // of showing the empty state.
        const coverage = typeof helpers.nodeWorkCoverage === 'function'
          ? helpers.nodeWorkCoverage(counts, { truncated: result.truncated === true, omitted: result.omitted })
          : { state: counts.total ? 'saved' : 'empty', text: counts.total ? `已保存 ${counts.total} 条` : '本功能尚无已保存的工作记录' };
        block.append(paragraph('current-work-muted', coverage.text));
        if (counts.total && renderEntry) {
          const list = make('ul', { class: 'current-work-list' });
          for (const entry of result.entries) list.insertAdjacentHTML('beforeend', renderEntry(entry, { selected: workView?.workId === entry.workId }));
          block.append(list);
        }
      }
      block.append(make('button', { type: 'button', 'data-work-open-feature': target.id, 'data-testid': 'current-work-open-feature' }, '查看该功能的工作记录'));
      container.append(block);
    }
    return container;
  }

  function workSection() {
    const nodeId = panelTarget?.type === 'node' ? panelTarget.nodeId : null;
    const node = nodeId ? nodeById(nodeId) : null;
    if (!node) return null;
    if (node.kind !== 'capability') return relatedWorkSection(nodeId);
    const index = workIndexFor(current.state);
    const container = make('section', { class: 'current-work-panel', 'data-testid': 'current-work-panel-directory' });
    container.append(make('p', { class: 'eyebrow', text: '工作记录 · 保存记录（非评审、非交付、非授权）' }));
    if (!index) {
      container.append(paragraph('current-work-muted', '本页未能派生工作索引；这是读取能力缺口，不表示没有保存过工作。'));
      container.append(newWorkButton(nodeId));
      return container;
    }
    const entries = asArray(index.entries).filter((entry) => entry && entry.nodeId === nodeId);
    const counts = typeof helpers.nodeWorkCounts === 'function'
      ? helpers.nodeWorkCounts(entries)
      : { active: 0, paused: 0, ended: 0, total: entries.length };
    const emptyText = typeof helpers.nodeWorkEmptyText === 'function' ? helpers.nodeWorkEmptyText() : '本功能尚无已保存的工作记录';
    const truncated = index.truncated === true;
    const omitted = Number(index.omitted ?? 0);
    const listLabel = counts.total && typeof helpers.nodeWorkListLabel === 'function' ? helpers.nodeWorkListLabel(counts) : '工作记录';
    // A truncated or unreadable index names the gap instead of the empty state.
    const coverage = typeof helpers.nodeWorkCoverage === 'function'
      ? helpers.nodeWorkCoverage(counts, { truncated, omitted })
      : { state: counts.total ? 'saved' : 'empty', text: counts.total ? `已保存 ${counts.total} 条` : emptyText };
    const head = make('div', { class: 'current-work-panel-head' });
    const summary = make('div');
    summary.append(make('h3', { text: listLabel }));
    summary.append(paragraph('current-work-muted', coverage.text));
    head.append(summary, newWorkButton(nodeId));
    container.append(head);
    if (!entries.length) {
      if (coverage.state === 'empty') container.append(paragraph('current-work-empty', emptyText));
      container.append(paragraph('current-work-muted', '「新建工作记录」只打开未保存草稿，不会自动开工，也不会写入状态。'));
      return container;
    }
    const renderEntry = typeof helpers.renderCurrentWorkEntry === 'function' ? helpers.renderCurrentWorkEntry : null;
    const running = entries.filter((entry) => entry.lifecycle !== 'ended');
    const ended = entries.filter((entry) => entry.lifecycle === 'ended');
    for (const group of [
      { key: 'running', label: '工作记录', rows: running },
      { key: 'ended', label: '历史工作', rows: ended },
    ]) {
      if (!group.rows.length) continue;
      if (running.length && ended.length) container.append(make('p', { class: 'current-work-subgroup', text: group.label }));
      if (!renderEntry) {
        container.append(paragraph('current-work-muted', `本页缺少工作条目渲染器：该组 ${group.rows.length} 条。`));
        continue;
      }
      const list = make('ul', { class: 'current-work-list' });
      for (const entry of group.rows) {
        list.insertAdjacentHTML('beforeend', renderEntry(entry, {
          selected: workView?.workId === entry.workId && workView?.mode !== 'panel',
        }));
      }
      container.append(list);
    }
    if (truncated) container.append(paragraph('current-work-muted', `索引已截断：还有 ${omitted} 条未显示。`));
    container.append(paragraph('current-work-muted', '工作记录是保存的工作说明：不是评审、交付阶段或执行授权；结束的工作只作为历史读取。'));
    return container;
  }

  function workPhaseText() {
    const phase = workView?.phase ?? 'idle';
    return {
      idle: '就绪：尚未生成预览。', previewing: '正在生成预览（不写任何文件）…',
      previewReady: '预览已生成：核对差异后再保存。', saving: '正在保存…',
      saved: '已保存并回读。', conflict: '保存冲突：请重新读取后重试。',
      failed: '操作失败：草稿仍保留。', unknown: '结果未知：正在独立读取状态。',
      status: '正在读取保存状态…', notCommitted: '未写入：可以带着同一操作重新保存。',
    }[phase] ?? '就绪。';
  }

  // The panel region is a single column: at most one of the review form, the
  // roadmap panel, the work panel, the comparison panel and the history panel is
  // visible. This is the only place that decides between them after the first
  // render, so entering and leaving history cannot accidentally reveal the
  // review form underneath an open work editor (or vice versa). It only toggles
  // `hidden`; it never rebuilds a panel, so the same DOM, inputs, selection and
  // scroll are preserved across a historical visit and its return to Now.
  function syncPanelRegion() {
    const current = doc.querySelector('#review-current');
    const history = doc.querySelector('#history-panel');
    if (!current) return;
    const comparisonOpen = versionDiffApi?.isOpen?.() === true;
    const roadmapOpen = Boolean(roadmapPanel && !roadmapPanel.hidden);
    const workOpen = Boolean(workView);
    if (historySelection) {
      // History is exclusive: both editors step aside but keep their DOM and
      // every in-progress form value. A verified historical snapshot may also
      // open the read-only comparison detail; when it does, the comparison panel
      // takes the single column and the history panel is hidden (its DOM and the
      // selected node are preserved). Closing the comparison re-runs this sync,
      // revealing the still-present history panel in place.
      current.hidden = true;
      if (workPanel) workPanel.hidden = true;
      if (roadmapPanel) roadmapPanel.hidden = true;
      if (history) history.hidden = comparisonOpen;
      return;
    }
    // Not in history: at most one of roadmap / comparison / work editor / review
    // form is visible. The roadmap and comparison panels take the single column
    // when present; otherwise an open work editor; otherwise the review form.
    // Hiding a panel here only toggles `hidden` — the work editor keeps its DOM,
    // inputs, selection and scroll, so closing the comparison restores it intact.
    if (history) history.hidden = true;
    const takeover = roadmapOpen || comparisonOpen;
    if (takeover) {
      current.hidden = true;
      if (workPanel) workPanel.hidden = true;
      return;
    }
    if (workOpen) {
      current.hidden = true;
      if (workPanel) workPanel.hidden = false;
      return;
    }
    if (workPanel) workPanel.hidden = true;
    current.hidden = false;
  }

  function renderWorkPanel() {
    if (!workPanel || !workPanelBody) return;
    if (!workView) { workPanel.hidden = true; workPanelBody.replaceChildren(); workCloseState(true); syncPanelRegion(); return; }
    workPanel.hidden = false;
    const historical = workView.mode === 'history' || historySelection !== null;
    const work = workView.work ?? null;
    const draft = workView.draft ?? null;
    // A draft is not a work: it has no id, no record and no saved state.
    const isDraft = workView.workId === null;
    if (workPanelTitle) {
      workPanelTitle.textContent = isDraft
        ? `新建工作记录${work?.featureLabel ? ` · ${work.featureLabel}` : ''}（未保存草稿）`
        : work ? `工作记录 · ${work.workTitle || '（未命名）'}` : '工作记录';
    }
    const parts = [];
    parts.push(`<div class="current-work-actions"><button type="button" data-work-action="back" data-testid="current-work-back">${isDraft ? '取消草稿' : '回到工作概览'}</button></div>`);
    if (!work) {
      parts.push('<p class="current-work-muted" data-readonly="true">当前状态里没有这条工作记录（可能已被更高版本替换，或从未保存）。这里不推测它的内容，也不写入任何东西。</p>');
    } else if (workView.mode === 'editor') {
      parts.push(helpers.renderCurrentWorkEditor(work, {
        operation: workView.operation ?? (isDraft ? 'open' : 'adjust'),
        phase: workView.phase,
        draft,
      }));
      if (workView.preview) parts.push(helpers.renderCurrentWorkPreview(workView.preview));
    } else if (workView.mode === 'history' || workHistoryOpen) {
      parts.push(helpers.renderCurrentWorkHistory({ historyRecords: workView.records ?? [] }));
      parts.push(helpers.renderCurrentWorkDetail(work, { historical: true }));
    } else {
      parts.push(helpers.renderCurrentWorkDetail(work, { historical }));
    }
    parts.push(`<p class="current-work-meta" data-testid="current-work-phase" data-phase="${String(workView.phase ?? 'idle')}">${workPhaseText()}</p>`);
    if (workView.message) parts.push(`<p class="current-work-warning" data-testid="current-work-message">${String(workView.message)}</p>`);
    workPanelBody.innerHTML = parts.join('');
    workCloseState(historical);
    panel.setAttribute('aria-labelledby', 'current-work-panel-title');
    syncPanelRegion();
  }

  function workCloseState(hidden) {
    if (workClose) workClose.hidden = hidden !== false;
  }

  function setWorkQuery(workId) {
    try {
      const url = new URL(location.href);
      if (workId) url.searchParams.set('work', workId); else url.searchParams.delete('work');
      const next = url.pathname + url.search + url.hash;
      if (next === location.pathname + location.search + location.hash) return;
      history.pushState(null, '', next);
    } catch { /* Embedded viewers can restrict history. */ }
  }

  function openWorkUri(workId, mode = 'detail', options = {}) {
    if (historySelection) return;
    if (refuseWhileSaving()) return;
    versionDiffApi?.close();
    if (currentRoadmapSelection || roadmapIndexOpen) closeRoadmapPanel({ focus: false });
    const work = workProjectionFor(current.state, workId);
    workHistoryOpen = false;
    workView = {
      workId, mode, phase: 'idle', preview: null, operation: null,
      work, records: workHistoryRecords(current.state, workId),
      trigger: options.trigger ?? null, message: null,
      // A draft holds only what the human typed; it is dropped whenever another
      // work is opened here, so a half-typed note can never land in the wrong work.
      draft: options.draft ?? null,
    };
    renderWorkPanel();
    if (options.url !== false) setWorkQuery(workId);
    if (options.focus !== false) workPanelTitle?.focus({ preventScroll: true });
  }

  // A new work is opened as an unsaved draft: no URL, no write, no automatic
  // start. Nothing exists until a preview is generated, saved and read back.
  function openNewWorkDraft(nodeId, options = {}) {
    const node = nodeById(nodeId);
    if (!node || node.kind !== 'capability') return;
    if (refuseWhileSaving()) return;
    versionDiffApi?.close();
    if (currentRoadmapSelection || roadmapIndexOpen) closeRoadmapPanel({ focus: false });
    workHistoryOpen = false;
    // Nothing about the previous work of this Feature is copied into a new
    // draft: no upper layer, no selection, no resume. Those are re-resolved by
    // the server from the current state, and a gap stays a visible gap instead of
    // being filled from the most recent record.
    workView = {
      workId: null,
      mode: 'editor',
      operation: 'open',
      phase: 'idle',
      preview: null,
      message: null,
      records: [],
      draft: { workTitle: '', objective: '', scope: [], exclusions: [], acceptanceCriteria: [], sourceRefs: [], stopPoint: '', nextStep: '', responsibility: 'agent', authorizationRequired: [], selectionKind: '', selectionSourceRefs: [] },
      trigger: options.trigger ?? null,
      work: {
        workId: null,
        nodeId,
        featureLabel: typeof node.label === 'string' ? node.label : '',
        workTitle: '',
        lifecycle: { status: 'active', endedReason: null, endedNote: null },
        objective: null,
        scope: [],
        exclusions: [],
        acceptanceCriteria: [],
        selection: null,
        upper: null,
        upperResolved: null,
        resume: null,
        sourceRefs: [],
        contextStatus: 'unknown',
        contentComparable: false,
        supportContentComparable: false,
        supportDigestSource: null,
        supportDigestMissing: [],
        changes: [],
        changesTruncated: false,
        adopted: [],
        currentRecordId: null,
        revisionCount: 0,
        updatedAt: '',
        source: null,
      },
    };
    renderWorkPanel();
    workPanelBody?.querySelector('form[data-form="current-work"] [data-field="workTitle"]')?.focus({ preventScroll: true });
    setStatus('已打开未保存的工作草稿：还没有写入状态，也不会自动开工。', { focus: false });
  }

  function closeWorkPanel(options = {}) {
    if (!workView) return;
    // While a save or its independent status read is in flight, the view holds
    // the only copy of the operationId: closing it would lose the write receipt.
    if (options.force !== true && refuseWhileSaving()) return;
    const trigger = workView.trigger;
    const workId = workView.workId;
    workView = null;
    workHistoryOpen = false;
    if (workPanel) workPanel.hidden = true;
    if (workPanelBody) workPanelBody.replaceChildren();
    panel.setAttribute('aria-labelledby', 'review-panel-title');
    setWorkQuery(null);
    renderDirectoryHosts();
    if (options.focus === false) return;
    const entryButton = workId
      ? doc.querySelector(`[data-work-id="${cssEscape(workId)}"][data-testid="current-work-entry"]`)
      : null;
    const target = (trigger && trigger.isConnected ? trigger : null)
      || (entryButton && entryButton.isConnected ? entryButton : null)
      || doc.querySelector('#review-panel-title');
    target?.focus({ preventScroll: true });
  }

  function readWorkForm() {
    const form = workPanelBody?.querySelector('form[data-form="current-work"]');
    if (!form) return null;
    const field = (name) => form.querySelector(`[data-field="${name}"]`);
    const text = (name) => String(field(name)?.value ?? '');
    const lines = (name) => text(name).split('\n').map((line) => line.trim()).filter(Boolean);
    const authorization = [...form.querySelectorAll('[data-field="authorizationRequired"]')]
      .filter((box) => box.checked).map((box) => box.value);
    const selection = field('selectionKind')?.value ?? null;
    const selectionRefs = lines('selectionSourceRefs');
    return {
      workTitle: text('workTitle').trim(),
      objective: text('objective').trim(),
      scope: lines('scope'),
      exclusions: lines('exclusions'),
      acceptanceCriteria: lines('acceptanceCriteria'),
      sourceRefs: lines('sourceRefs'),
      stopPoint: text('stopPoint').trim(),
      nextStep: text('nextStep').trim(),
      responsibility: field('responsibility')?.value || workView.work?.resume?.responsibility || 'agent',
      authorizationRequired: authorization,
      endedReason: field('endedReason')?.value ?? null,
      endedNote: text('endedNote').trim(),
      selectionKind: selection,
      selectionSourceRefs: selectionRefs,
    };
  }

  // Builds the COMPLETE write content (§9) from the editor + the saved projection.
  // Nothing is merged server-side: `upper`/`selection`/`adoptedBasis` are echoed so
  // the human is not silently re-deciding anything, but they are NOT the write
  // authority — the server re-resolves them against the freshly read state (§10.4).
  function buildWorkContent(operation) {
    const work = workView.work;
    const form = readWorkForm();
    if (!form) throw new Error('表单不存在，请重新打开编辑工作记录。');
    const businessReadOnly = operation === 'pause' || operation === 'resume' || operation === 'end';
    const isOpen = work.workId === null || work.workId === undefined;
    const base = {
      version: 1,
      nodeId: work.nodeId,
      operation,
      workId: work.workId ?? null,
      predecessorRecordId: isOpen ? null : (work.currentRecordId ?? null),
    };
    const saved = {
      workTitle: work.workTitle ?? '',
      objective: work.objective ?? '',
      scope: asArray(work.scope).map((item) => `${item && typeof item === 'object' ? item.statement ?? '' : item}`).filter(Boolean),
      exclusions: asArray(work.exclusions).map((item) => `${item && typeof item === 'object' ? item.statement ?? '' : item}`).filter(Boolean),
      acceptanceCriteria: asArray(work.acceptanceCriteria).map((item) => `${item && typeof item === 'object' ? item.statement ?? '' : item}`).filter(Boolean),
      resume: work.resume ?? null,
      selection: work.selection ?? null,
      sourceRefs: asArray(work.sourceRefs),
    };
    const used = businessReadOnly ? saved : form;
    // Pause/resume/end repeat the saved business snapshot; when the record has
    // no resume block, that is repeated as null rather than invented.
    const resume = businessReadOnly
      ? (saved.resume ?? null)
      : {
        stopPoint: used.stopPoint, nextStep: used.nextStep || null,
        responsibility: used.responsibility, authorizationRequired: used.authorizationRequired,
      };
    if (!businessReadOnly) {
      // The fields the server will reject are named here, so a human sees which
      // one to fill instead of a generic refusal.
      const missing = [];
      if (!used.workTitle) missing.push('请填写标题。');
      if (!resume.stopPoint) missing.push('请填写本轮停点。');
      if (!asArray(resume.authorizationRequired).length) missing.push('请至少选择一项「所需授权」（不需要额外授权时选「无需额外授权」）。');
      if (missing.length) throw new Error(missing.join(' '));
    }
    // The working scope is a human choice, so it comes from the form: an empty
    // select stays "agent proposed, unselected" and only an actual selection in
    // the form is recorded as one (§9). Nothing here upgrades a prefill.
    const draftSelection = form.selectionKind && form.selectionKind !== 'agent_proposed_unselected'
      ? { kind: form.selectionKind, sourceRefs: asArray(form.selectionSourceRefs) }
      : { kind: 'agent_proposed_unselected', sourceRefs: [] };
    const selection = businessReadOnly ? (saved.selection ?? draftSelection) : draftSelection;
    const lifecycle = { endedReason: null, endedNote: null };
    if (operation === 'end') {
      lifecycle.endedReason = form.endedReason || 'other';
      lifecycle.endedNote = form.endedNote || null;
    }
    return {
      ...base,
      workTitle: used.workTitle,
      objective: used.objective || null,
      scope: used.scope.map((statement) => ({ statement })),
      exclusions: used.exclusions.map((statement) => ({ statement })),
      acceptanceCriteria: used.acceptanceCriteria.map((statement) => ({ statement })),
      selection,
      upper: {
        productGoal: submissionLayer(work.upperResolved?.productGoal, work.upper?.productGoal),
        stage: submissionLayer(work.upperResolved?.stage, work.upper?.stage),
        openUserPaths: asArray(work.upperResolved?.openUserPaths ?? work.upper?.openUserPaths)
          .map((layer, index) => submissionLayer(layer, asArray(work.upper?.openUserPaths)[index]))
          .filter(Boolean),
      },
      lifecycle,
      resume,
      // Only the two sources the server accepts (§5); the UI never reports a
      // user selection that was not made in the form.
      source: work.source === 'agent_organized' || work.source === 'user_note'
        ? work.source
        : (asArray(used.sourceRefs).length ? 'user_note' : 'agent_organized'),
      sourceRefs: used.sourceRefs ?? saved.sourceRefs,
      basisRefs: [],
      adoptedBasis: asArray(work.adopted).map((entry) => ({ claimId: entry.claimId, writeSnapshot: true })),
    };
  }

  function setWorkPhase(phase, message) {
    if (!workView) return;
    // A re-render would drop what the human typed, so the draft is read back from
    // the live form before the panel is rebuilt.
    captureWorkDraft();
    workView.phase = phase;
    if (message !== undefined) workView.message = message;
    renderWorkPanel();
  }

  // Reads the editor form into `workView.draft` (never into state). Inputs that
  // are not in the form (business fields while pausing/ending) keep their draft
  // value. Returns the typed values so a re-render can put the caret back.
  function captureWorkDraft() {
    if (!workView) return null;
    const form = workPanelBody?.querySelector('form[data-form="current-work"]');
    if (!form) return null;
    const typed = readWorkForm();
    if (!typed) return null;
    workView.draft = {
      workTitle: typed.workTitle,
      objective: typed.objective,
      scope: typed.scope,
      exclusions: typed.exclusions,
      acceptanceCriteria: typed.acceptanceCriteria,
      sourceRefs: typed.sourceRefs,
      stopPoint: typed.stopPoint,
      nextStep: typed.nextStep,
      responsibility: typed.responsibility,
      authorizationRequired: typed.authorizationRequired,
      selectionKind: typed.selectionKind ?? '',
      selectionSourceRefs: typed.selectionSourceRefs,
      // The end reason is typed in the same form: without it a re-render would
      // show the saved reason while the submit used the typed one.
      endedReason: typed.endedReason ?? 'scope_completed',
      endedNote: typed.endedNote ?? '',
    };
    return typed;
  }

  // Any edit invalidates a preview that was made from the previous values: a
  // stale preview must never be saved as if it described what is on screen.
  function invalidateWorkPreview(reason) {
    if (!workView || !workView.preview) return;
    workView.preview = null;
    workView.operationId = null;
    if (workView.phase === 'previewReady' || workView.phase === 'saving') workView.phase = 'idle';
    workView.message = reason;
    renderWorkPanel();
    restoreWorkFocus();
  }

  // In-place invalidation for a stale work preview after the state digest/version
  // changed underneath it (item: a preview bound to the old version must never be
  // saved against the new one). This never rebuilds the panel — the review form
  // and the work editor keep their DOM, inputs, selection and caret. It only
  // bumps the request sequence for a *preview* that could still be in flight, so
  // a late preview response is discarded; a running save is left completely alone.
  function invalidateWorkPreviewInPlace(reason) {
    if (!workView) return;
    const phase = workView.phase;
    // A running save, its status read, or an unconfirmed ("unknown") receipt owns
    // the operationId and the only copy of the write outcome. This function MUST
    // NOT touch requestSeq, preview, operationId or the receipt in any of these
    // phases: the in-flight save's `workRequestToken` uses the same requestSeq and
    // its response is gated by `workRequestCurrent(token)`, so bumping the
    // sequence here (a state refresh on window focus can run concurrently with a
    // save) would make the real receipt fail that check — dropping the outcome and
    // leaving the UI stuck on "saving". These phases cannot also have a preview
    // request in flight, so there is nothing to invalidate: return untouched.
    if (phase === 'saving' || phase === 'status' || phase === 'unknown') return;
    const hadPreview = Boolean(workView.preview) || phase === 'previewReady';
    const wasPreviewing = phase === 'previewing';
    if (!hadPreview && !wasPreviewing) return;
    // Safe to bump: only a preview is in flight here, and a stale preview must not
    // attach to the new state.
    workView.requestSeq = (Number(workView.requestSeq) || 0) + 1;
    workView.preview = null;
    workView.operationId = null;
    if (phase === 'previewReady' || phase === 'previewing') workView.phase = 'idle';
    workView.message = reason;
    // Patch the existing DOM rather than re-rendering the form.
    const preview = workPanelBody?.querySelector('[data-testid="current-work-diff"]');
    if (preview) preview.remove();
    const saveButton = workPanelBody?.querySelector('form[data-form="current-work"] [data-work-action="save"]');
    if (saveButton) saveButton.hidden = true;
    const previewButton = workPanelBody?.querySelector('form[data-form="current-work"] [data-work-action="preview"]');
    if (previewButton) previewButton.disabled = false;
    const phaseNode = workPanelBody?.querySelector('[data-testid="current-work-phase"], [data-work-testid="work-phase"]');
    if (phaseNode) { phaseNode.textContent = workPhaseText(); phaseNode.dataset.phase = String(workView.phase ?? 'idle'); }
    const messageNode = workPanelBody?.querySelector('[data-testid="current-work-message"]');
    if (messageNode) messageNode.textContent = String(workView.message ?? '');
    else if (workView.message) {
      const meta = workPanelBody?.querySelector('form[data-form="current-work"]');
      if (meta) meta.insertAdjacentHTML('afterend', `<p class="current-work-warning" data-testid="current-work-message">${String(workView.message).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])}</p>`);
    }
  }

  function restoreWorkFocus() {
    const form = workPanelBody?.querySelector('form[data-form="current-work"]');
    if (!form) return;
    const key = workView?.focusKey ?? 'workTitle';
    const target = form.querySelector(`[data-field="${cssEscape(key)}"]`)
      || form.querySelector('button[data-work-action="preview"]');
    if (!target) return;
    target.focus({ preventScroll: true });
    // A re-render replaces the input element, so the caret and the selection are
    // put back explicitly instead of only re-focusing the field.
    const range = workView?.focusRange ?? null;
    if (range && typeof target.setSelectionRange === 'function') {
      try { target.setSelectionRange(range.start, range.end, range.direction ?? 'none'); } catch { /* number inputs have no selection */ }
    }
  }

  function openWorkDetail(workId, options = {}) {
    openWorkUri(workId, 'detail', options);
  }

  function openWorkEditor(workId, operation, options = {}) {
    openWorkUri(workId, 'editor', options);
    if (!workView) return;
    workView.operation = operation;
    workView.phase = 'idle';
    workView.preview = null;
    workView.message = null;
    renderWorkPanel();
    workPanelBody?.querySelector('form[data-form="current-work"] button[data-work-action="preview"]')?.focus({ preventScroll: true });
  }

  async function previewWorkSave() {
    if (historySelection) return;
    if (!workView || workView.phase === 'previewing' || workView.phase === 'saving') return;
    const view = workView;
    let content;
    try { content = buildWorkContent(workView.operation ?? 'adjust'); } catch (error) {
      setWorkPhase('failed', `无法收集表单：${error.message}`);
      return;
    }
    if (!current.writable || writeBlocked) {
      setWorkPhase('failed', '当前只读或已停写，不能生成预览。');
      return;
    }
    // An existing saved work opened against an older projection: if the current
    // state's work record differs (its currentRecordId changed), this panel
    // describes an outdated predecessor and a preview/save would write against the
    // wrong basis. A brand-new unsaved draft (workId === null) is not affected.
    if (workView.workId !== null && workView.work) {
      const latest = workProjectionFor(current.state, workView.workId);
      if ((workView.work.currentRecordId ?? null) !== (latest?.currentRecordId ?? null)) {
        setWorkPhase('failed', '这条已保存工作的记录已被其它写入更新：请关闭后重新打开该工作再预览／保存。');
        return;
      }
    }
    // The preview is generated against this exact baseline. It is recorded so
    // both the async response check below and `saveWork` can verify the preview
    // is still bound to the current version+digest — not just that the response
    // itself echoes some version.
    const basis = {stateVersion: current.stateVersion, digest: current.fileDigest};
    const token = workRequestToken(view);
    setWorkPhase('previewing');
    try {
      const data = await postJson('/api/current-work/preview', {
        projectId,
        expectedStateVersion: basis.stateVersion,
        expectedDigest: basis.digest,
        content,
      });
      // The panel may have been closed, or another work opened, while the
      // request was in flight: a preview of work A is never attached to B.
      if (!workRequestCurrent(token)) return;
      // The baseline may also have moved while the request was in flight (a
      // state refresh on focus). A preview built for the old baseline must not be
      // shown as ready against the new one: treat it as stale and require a fresh
      // preview. This checks the *request's own* basis, not merely whatever
      // version the response happens to carry.
      if (current.stateVersion !== basis.stateVersion || current.fileDigest !== basis.digest) {
        setWorkPhase('idle', '状态已在预览生成期间变化：这份预览基于旧的保存状态，已作废；请重新生成预览。');
        return;
      }
      const preview = data.preview ?? data;
      view.preview = {
        operation: preview.operation ?? view.operation ?? 'adjust',
        workId: preview.workId ?? view.workId,
        previewId: preview.previewId ?? null,
        previewContentDigest: preview.previewContentDigest ?? null,
        expiresAt: preview.expiresAt ?? null,
        diff: preview.diff ?? [],
        sidecarPlan: preview.sidecarPlan ?? [],
        notes: preview.notes ?? [],
        basis,
      };
      view.operationId = view.operationId ?? null;
      setWorkPhase('previewReady', null);
    } catch (error) {
      if (!workRequestCurrent(token)) return;
      setWorkPhase('failed', `预览失败：${error.message}`);
      handleError(error, { quiet: true });
    }
  }

  async function saveWork() {
    if (historySelection) return;
    if (!workView || !workView.preview) return;
    if (workView.phase === 'saving') return;
    // Never start a new write while writes are stopped (an unverified prior save
    // or a read-only session): a status read/receipt is not lost, but a *new*
    // save must not be sent.
    if (writeBlocked || !current.writable) {
      setWorkPhase('failed', '当前只读或已停写：不发送新的保存；请处理后重新生成预览。');
      return;
    }
    const view = workView;
    const preview = view.preview;
    // An existing saved work whose current record moved since it was opened would
    // save against an outdated predecessor; require re-open. A new draft is exempt.
    if (view.workId !== null && view.work) {
      const latest = workProjectionFor(current.state, view.workId);
      if ((view.work.currentRecordId ?? null) !== (latest?.currentRecordId ?? null)) {
        setWorkPhase('failed', '这条已保存工作的记录已被其它写入更新：请关闭后重新打开该工作再保存。');
        return;
      }
    }
    if (!preview.previewId || !preview.previewContentDigest) {
      setWorkPhase('failed', '预览句柄或预览摘要缺失：请重新生成预览。');
      return;
    }
    // A preview is bound to the baseline it was generated against. If the state
    // has moved on since, the preview no longer reflects the current state:
    // refuse to save it against the new baseline and require a fresh preview.
    // (`invalidateWorkPreviewInPlace` already clears it on change; this closes a
    // race where a refresh lands between that check and the click.)
    if (preview.basis && (preview.basis.stateVersion !== current.stateVersion || preview.basis.digest !== current.fileDigest)) {
      invalidateWorkPreviewInPlace('状态版本/摘要已在预览后变化：预览基于旧的保存状态，已停用；请重新生成预览后再保存。');
      setWorkPhase('failed', '状态已在预览后变化：这份预览基于旧的保存状态，未保存。请重新生成预览。');
      return;
    }
    // One operationId per click intent: the same save (including a retry after an
    // unknown outcome) reuses it so the server can answer with the same receipt.
    view.operationId = view.operationId ?? clientOperationId();
    const token = workRequestToken(view);
    setWorkPhase('saving');
    let data = null;
    try {
      data = await postJson('/api/current-work/save', {
        projectId,
        previewId: preview.previewId,
        previewContentDigest: preview.previewContentDigest,
        operationId: view.operationId,
        authorizationRef: 'live_review_human',
        expectedStateVersion: current.stateVersion,
        expectedDigest: current.fileDigest,
      });
    } catch (error) {
      if (!workRequestCurrent(token)) return;
      const code = error.code || '';
      // These refusals are certain: the server says the preview or the state no
      // longer matches, so nothing was written.
      if (code === 'state_conflict' || code === 'preview_expired' || code === 'preview_consumed' || code === 'preview_mismatch') {
        setWorkPhase('conflict', `保存未写入：${error.message}（草稿与预览已失效，请刷新后重新预览）`);
        return;
      }
      const outcome = error.body?.commitStatus ?? error.body?.outcome ?? null;
      if (outcome === 'unknown' || outcome === 'unverified' || code === 'commit_unknown') {
        setWorkPhase('unknown', `保存结果未知：${error.message}`);
        await readWorkStatus();
        return;
      }
      // A network error without a response body (or a 5xx) does not prove the
      // commit was skipped: the status route is read before saying anything.
      setWorkPhase('unknown', `保存请求没有拿到可核对的结果：${error.message}（不宣称已保存，正在独立读取状态）`);
      await readWorkStatus();
      return;
    }
    if (!workRequestCurrent(token)) return;
    if (!data || data.ok !== true || data.commitStatus !== 'committed' || !data.receiptId) {
      setWorkPhase('unknown', '保存响应没有给出可核对的回执：不宣称已保存，正在独立读取状态。');
      await readWorkStatus();
      return;
    }
    applySavedReceipt(data);
  }

  function applySavedReceipt(data) {
    const resultVersion = data.resultingStateVersion;
    const resultDigest = data.resultingDigest ?? null;
    const readback = data.readback && typeof data.readback === 'object' ? data.readback : null;
    const verified = readback?.verified === true;
    // A save is only reported as persisted after the response's own readback:
    // a receipt without a readback, or one whose readback does not hold the new
    // record, is "unknown" and goes to the independent status read (§11/§13.3).
    if (resultVersion === undefined || resultVersion === null || !readback) {
      setWorkPhase('unknown', '回执缺少写入后的状态版本或回读结果：不宣称已保存，正在独立读取状态。');
      void readWorkStatus();
      return;
    }
    if (verified !== true && readback.recordPresent !== true) {
      setWorkPhase('unknown', '回执已提交，但回读未确认记录存在：正在独立读取状态。');
      void readWorkStatus();
      return;
    }
    current.stateVersion = resultVersion;
    if (resultDigest) current.fileDigest = resultDigest;
    if (typeof data.observedStateVersion === 'number' && data.observedStateVersion > (current.stateVersion ?? 0)) {
      current.stateVersion = data.observedStateVersion;
    }
    workView.operationId = null;
    workView.preview = null;
    // An open mints its workId server-side; the receipt is the first place the
    // page learns it, so the saved work is adopted instead of guessing one.
    if (!workView.workId && typeof data.workId === 'string' && data.workId) {
      workView.workId = data.workId;
    }
    workView.draft = null;
    // A commit is only reported once the receipt and the readback agree it was
    // written; a contradictory readback is not silently upgraded to "saved".
    setWorkPhase('saved', verified
      ? `已保存并回读（记录 ${data.recordId ?? '未记录'}，状态版本 ${resultVersion}）。`
      : `已保存，回读未给出验证标记（记录 ${data.recordId ?? '未记录'}，状态版本 ${resultVersion}）。`);
    void afterWorkWrite();
  }

  async function afterWorkWrite() {
    const message = workView?.phase === 'saved' ? (workView.message || '工作记录已保存并回读。') : null;
    // The view this save belongs to, captured before any await. The state re-read
    // below is this save's own read-back; when the panel has meanwhile closed, or
    // another work's draft (with no workId yet) took its place, that read-back
    // must not touch it.
    const savedView = workView;
    // The saved record is this work's new revision. Stay on the work panel and
    // re-read it, so "历次修订" and the saved state are reachable without a reload;
    // the announcement goes to the existing review status region below.
    if (workView) {
      workView.mode = 'detail';
      workView.phase = 'idle';
      workView.preview = null;
      workView.operation = null;
      workView.operationId = null;
      workView.message = null;
      workView.draft = null;
      workView.records = workHistoryRecords(current.state, workView.workId);
      workView.work = workProjectionFor(current.state, workView.workId);
      renderWorkPanel();
    }
    // The URL follows what is on screen: a draft only becomes linkable once it
    // has a saved workId.
    setWorkQuery(workView?.workId ?? null);
    renderDirectoryHosts();
    // The result is announced in the existing status region: a save is never a
    // silent change.
    setStatus(`${message ? `${message} ` : ''}评审草稿与目标未改动。`, { focus: true });
    const shown = Boolean(workView);
    // A work save changes the state version, so the page re-reads it — but the
    // review panel is NOT rebuilt: that would replace the review form element and
    // throw away the review draft the human is writing while checking work. The
    // work panel is not repainted either: this view already shows the saved
    // record, and a later view (a draft opened while this read was in flight)
    // must keep its own form element, focus and caret. Only the work block inside
    // an open node panel is refreshed in place.
    await refreshState({ quiet: true, restore: false, workPanel: false });
    // Only the same view is updated, and only when it is still the one on screen:
    // attaching this read-back to a later view (a draft whose workId is still
    // null, so its work projection is empty) would blank that draft's editor.
    if (shown && workView && workView === savedView) {
      workView.records = workHistoryRecords(current.state, workView.workId);
      workView.work = workProjectionFor(current.state, workView.workId);
      renderWorkPanel();
    }
    refreshNodeWorkSection();
  }

  // Updates only the work block inside an open node panel (it lists this
  // Feature's saved works), so the panel's review form, its values and its URL
  // stay exactly as they were.
  function refreshNodeWorkSection() {
    if (panelTarget?.type !== 'node') return;
    const existing = panelBody.querySelector('[data-testid="current-work-panel-directory"], [data-testid="current-work-related-panel"]');
    if (!existing) return;
    const next = workSection();
    if (next) existing.replaceWith(next);
    else existing.remove();
  }

  async function readWorkStatus() {
    if (!workView) return;
    const view = workView;
    const workId = view.workId;
    const operationId = view.operationId ?? null;
    // A draft has no workId yet, so its own operationId is the only lookup: the
    // status route accepts one of them and never guesses the other.
    if (!workId && !operationId) {
      setWorkPhase('unknown', '这条草稿还没有 workId，也没有操作号：无法核对写入路径，请重新生成预览后再保存。');
      return;
    }
    const token = workRequestToken(view);
    setWorkPhase('status', '保存结果未知：正在独立读取状态（不重复写入）。');
    try {
      const params = new URLSearchParams();
      if (workId) params.set('workId', workId);
      if (operationId) params.set('operationId', operationId);
      const response = await fetch(`/api/current-work/status?${params.toString()}`, {
        credentials: 'same-origin', headers: { Accept: 'application/json' },
      });
      let body = null;
      try { body = await response.json(); } catch { body = null; }
      if (!workRequestCurrent(token)) return;
      if (!response.ok || body?.ok === false) throw new Error(body?.error?.message || `读取状态失败（HTTP ${response.status}）`);
      // §11.3: `found` is the receipt lookup for this operation, never a guess.
      if (body?.found === true && body.integrity !== 'broken') {
        const receiptId = body.receiptId ?? null;
        const recordId = body.recordId ?? null;
        view.operationId = null;
        view.preview = null;
        view.draft = null;
        if (!view.workId && typeof body.workId === 'string' && body.workId) view.workId = body.workId;
        setWorkPhase('saved', `状态读取确认写入已提交（记录 ${recordId ?? '未记录'}${receiptId ? `，回执 ${receiptId}` : ''}）。`);
        await afterWorkWrite();
        return;
      }
      if (body?.found === true && body.integrity === 'broken') {
        setWorkPhase('unknown', '状态读取发现回执存在但记录对不上（完整性异常）：请人工核对项目状态，不要重复提交。');
        return;
      }
      setWorkPhase('notCommitted', '状态读取没有找到这次操作的记录：本次没有写入。可以重新生成预览后再保存。');
    } catch (error) {
      if (!workRequestCurrent(token)) return;
      setWorkPhase('unknown', `无法读取保存状态：${error.message}。请刷新页面并用项目状态核对；不要重复提交。`);
    }
  }

  function openWorkHistory(workId) {
    if (refuseWhileSaving()) return;
    if (!workView || workView.workId !== workId) openWorkUri(workId, 'history');
    if (!workView) return;
    workHistoryOpen = true;
    workView.mode = 'history';
    workView.records = workHistoryRecords(current.state, workId);
    if (workView.work) workView.work = workProjectionFor(current.state, workId);
    renderWorkPanel();
    if (workPanel) workPanel.hidden = false;
    syncPanelRegion();
    workPanelBody?.querySelector('[data-testid="current-work-history"]')?.setAttribute('tabindex', '-1');
    workPanelTitle?.focus({ preventScroll: true });
  }

  function backToNow() {
    if (!workView) return;
    if (refuseWhileSaving()) return;
    // Leaving an unsaved draft closes it: nothing was written, so there is
    // nothing to go back to. The typed values do not become a work record.
    if (workView.workId === null) {
      closeWorkPanel();
      setStatus('已取消未保存的工作草稿；没有写入任何东西。', { focus: false });
      return;
    }
    workHistoryOpen = false;
    workView.mode = 'detail';
    workView.phase = 'idle';
    workView.preview = null;
    workView.operation = null;
    workView.message = null;
    workView.records = workHistoryRecords(current.state, workView.workId);
    workView.work = workProjectionFor(current.state, workView.workId);
    renderWorkPanel();
    if (workPanel) workPanel.hidden = false;
    syncPanelRegion();
    workPanelTitle?.focus({ preventScroll: true });
  }

  function filterRelatedWork(nodeId) {
    if (!nodeId) { exitWorkFilter(); return; }
    workFilterNodeId = nodeId;
    suppressGraphHook = true;
    try { graphApi?.selectNode(nodeId, true); } finally { suppressGraphHook = false; }
    // Navigate to the Feature only: its work directory lists every saved work by
    // workId, so nothing here picks one entry on the user's behalf.
    openNode(nodeId, { focus: false });
    setStatus('只看与已保存工作记录相关的能力；工作面板按 workId 列出全部记录，退出筛选回到原来的视图。', { focus: false });
  }

  function exitWorkFilter(focus = true) {
    workFilterNodeId = null;
    renderDirectoryHosts();
    const target = doc.querySelector('#graph-viewport') || doc.querySelector('#intent-directory-title');
    if (focus) target?.focus({ preventScroll: true });
  }

  function featureProgressDetailFor(state, nodeId) {
    const api = helpers.featureProgressApi;
    if (!api || !state || typeof nodeId !== 'string') return null;
    try {
      const view = api.selectFeatureContext(state, nodeId, { fingerprints: featureFingerprintsFor(state) });
      return view && view.status === 'ok' ? view : null;
    } catch { return null; }
  }

  function featureProgressElement(state, nodeId, options = {}) {
    if (!state) return null;
    const node = asArray(state.nodes).find((item) => item.id === nodeId);
    if (!node || node.kind !== 'capability') return null;
    const detail = featureProgressDetailFor(state, nodeId);
    if (!detail || typeof helpers.renderFeatureProgressDetail !== 'function') return null;
    const host = make('div', { class: 'feature-progress-host' });
    host.innerHTML = helpers.renderFeatureProgressDetail(detail, { historical: options.historical === true });
    return host.innerHTML ? host : null;
  }

  // One projection for the page's first render and every later read, including
  // each historical snapshot: the canonical server-side builder travels into the
  // browser, so a saved version is not re-interpreted by a second copy of the
  // intent/status rules. `graphDataForState` and the injected `intentSummaryApi`
  // (the canonical `deriveNodeIntentSummary` source) are the only projection
  // path; there is no separate fallback that could drift from it.
  function graphDataFromState(state) {
    const graphLabels = bootstrap.graph?.labels ?? {};
    const edgeLabels = bootstrap.graph?.edgeLabels ?? {};
    return helpers.graphDataForState(state, {
      labels: graphLabels,
      edgeLabels,
      intentSummaryApi: helpers.intentSummaryApi,
      nodeDisplayProjection: helpers.nodeDisplayProjection,
      nodeDisplayText: helpers.nodeDisplayText,
      featureProgressApi: helpers.featureProgressApi,
      featureProgressCardLines: helpers.featureProgressCardLines,
    }, featureProgressViewFor(state));
  }

  const graphApi = helpers.initializeGraph?.(bootstrap.graph, helpers.buildGraphLayout, {
    fitFloor: 1,
    arrange: true,
    storageKey: 'product-continuity:canvas:' + (bootstrap.projectId || 'default'),
    snapshot: { key:JSON.stringify({version:current.stateVersion,digest:current.fileDigest}), label:`当前 · v${current.stateVersion}`, current:true },
    onSelect(nodeId) {
      if (!graphReady || suppressGraphHook) return;
      if (versionDiffApi?.selectNode(nodeId)) return;
      if (historySelection) { versionDiffApi?.close(); showHistoryNode(nodeId); return; }
      if (currentRoadmapSelection || roadmapIndexOpen) closeRoadmapPanel({focus:false});
      openNode(nodeId, { focus: true, fromGraph: true });
    },
  });
  graphReady = true;
  const currentSnapshotKey = () => JSON.stringify({version:current.stateVersion,digest:current.fileDigest});
  try { window.__productContinuityGraph = graphApi; } catch { /* Optional host handle. */ }
  const timelineApi = helpers.initializeTimeline?.(bootstrap, helpers, {
    openTarget(target, trigger) {
      if (historySelection) return;
      if (busy) {
        setStatus('当前请求尚未结束；请等结果返回后再切换评审位置。', { focus: false });
        return;
      }
      saveDraft();
      if (target.type === 'claim') openClaim(target.id, { trigger });
      else if (target.type === 'proposal') openProposal(target.id, { trigger });
      else {
        syncGraphToNode(target.id);
        updateQuery(null, null, 'push');
        openNode(target.id, { trigger });
      }
    },
    async refresh() {
      // Read/update the timeline without restoring the panel or rebuilding the
      // editor. A changed digest still invalidates any stale preview normally. Like
      // `refreshState`, it captures the history visit per request: a read that began
      // during history, or that spans an enter/leave of history, must land without
      // rebuilding the preserved editor.
      if (busy) throw new Error('当前请求尚未结束');
      // Capture start state per request; decide `preserveEditors` from these locals
      // *after* the GET resolves (at landing), not before the `await` — otherwise a
      // read that began at Now but saw history entered/left while awaiting would
      // wrongly rebuild the preserved work editor. No shared "current read" variable.
      const startedInHistory = Boolean(historySelection);
      const generation = historyVisitGeneration;
      try {
        const body = await readServerState();
        applyServerState(body, {
          workPanel: startedInHistory ? false : undefined,
          preserveEditors: shouldPreserveEditors(startedInHistory, generation),
        });
      } catch (error) {
        handleError(error);
        throw error;
      }
    },
  });

  // Each read is a fresh full GET of one snapshot and re-verifies its own
  // identity (sample version/digest, state version, project, stateIdentity and
  // read-only/writable) — never trusting a cached or closest version. The timeline
  // caller re-checks the same identity fields after this returns; the two checks
  // are intentionally identical (exact version+digest), so they cannot conflict —
  // this one guards the HTTP boundary, the caller guards against a mismatched
  // bootstrap. A stale response (the reader aborted or chose another point) is
  // dropped by the caller's sequence/signal guard, and a stale 403 must not raise a
  // global error over the newer selection: we only surface a 403 when this exact
  // read is live.
  async function loadVersionSnapshot(sample, signal) {
    const params = new URLSearchParams({version:String(sample.stateVersion),digest:sample.digest});
    try {
      const response = await fetch('/api/snapshot?' + params, {credentials:'same-origin',headers:{Accept:'application/json'},signal});
      const body = await response.json();
      if (!response.ok || body?.ok === false) {
        const error = new Error(body?.error?.message || '无法读取历史版本');
        error.status = response.status; error.code = body?.error?.code; error.body = body;
        throw error;
      }
      if (body.sample?.stateVersion !== sample.stateVersion || body.fileDigest !== sample.digest
        || body.state?.stateVersion !== sample.stateVersion || body.state?.project?.id !== projectId
        || body.stateIdentity !== stateIdentity || body.writable !== false) throw new Error('历史快照身份不匹配');
      return body;
    } catch (error) {
      // A superseded read (aborted) or any non-403 failure is handled by the
      // caller; only a live 403 warrants the global alert path.
      if (error.name !== 'AbortError' && error.status === 403 && signal?.aborted !== true) handleError(error);
      throw error;
    }
  }
  versionDiffApi = helpers.initializeVersionDiff?.(helpers, {
    // A verified historical snapshot is also a legitimate context for the
    // read-only comparison detail, so opening it is allowed there; only a write
    // in flight, a history read that has not verified, or a missing/failed
    // snapshot block opening, because none of them has a stable pair to describe.
    canOpen() {
      if (pending || busy) return false;
      if (!historySelection) return true;
      return Boolean(historySelection.state) && historySelection.loading !== true;
    },
    current() {return {state:current.state,fileDigest:current.fileDigest};},
    loadSnapshot:loadVersionSnapshot,
    graphData:graphDataFromState,
    // A comparison is an overlay on top of whatever exact version the canvas
    // already shows; it never repaints or switches that version. A null always
    // clears the overlay. A non-null overlay from a quick compare is only
    // dropped while the target is still unverified (a historical read in flight
    // or no verified tree yet); a scrub transition is NOT a reason to drop it —
    // the graph owns coexistence and applies the overlay once it settles.
    paint(graph) {
      if (!graph) { graphApi?.setComparison?.(null); return; }
      if (historySelection && (historySelection.loading || !historySelection.state)) return;
      graphApi?.setComparison?.(graph);
    },
    openPanel() {
      // Mid-write the form must not be re-captured, but the comparison panel still
      // owns the single column: keep visibility consistent rather than leaving the
      // review form showing behind the open panel.
      if (busy) { syncPanelRegion(); return; }
      if (!historySelection) saveDraft();
      // The comparison panel is its own region; syncPanelRegion hides the review
      // form while it is open and restores it on close. The work editor keeps its
      // DOM: opening a comparison never discards an unsaved work draft.
      panel.setAttribute('aria-label','版本差异只读详情');
      panel.removeAttribute('aria-labelledby');
      syncPanelRegion();
    },
    closePanel() {
      panel.removeAttribute('aria-label');
      syncPanelRegion();
      // After the sync, name the region that is actually visible rather than a
      // hidden one: history > work editor > roadmap panel > review form. This
      // never hides the version-diff panel itself (that is owned where the
      // comparison opens/closes); it only fixes the region's accessible name.
      panel.setAttribute('aria-labelledby',
        historySelection ? 'history-panel-title'
          : workView ? 'current-work-panel-title'
            : roadmapPanel && !roadmapPanel.hidden ? 'roadmap-panel-title'
              : 'review-panel-title');
    },
    locate(ids) {
      suppressGraphHook=true;
      try {graphApi?.locateNodes(ids);} finally {suppressGraphHook=false;}
    },
    inspect(id) {if(historySelection)showHistoryNode(id);else openNode(id);},
  });
  // The axis moves between verified snapshots only. A comparison overlay is
  // closed on entry. A scrub between two verified snapshots is the graph's own
  // version-to-version motion (`showSnapshot` asks for `snapshotTransition:true`),
  // while a neighbouring comparison is a separate quick overlay via
  // `setComparison` — so a scrub and a comparison stay visibly different
  // interactions even though both can animate.
  graphTimeApi = helpers.initializeGraphTime?.(bootstrap, {
    // The axis note names both the currently shown (last verified, NOT the
    // target) version and the requested one; it reads the canvas's own record of
    // what it is displaying rather than duplicating that state here.
    snapshotInfo() { return graphApi?.getSnapshotInfo?.() || null; },
    // First entry into history is blocked only for an in-flight write that
    // reading history could strand: a review submission, a pending reconciliation,
    // a work save/preview/status, or an unconfirmed 'unknown' receipt that holds
    // the only operationId. Returning to Now is always allowed (timeline-ui lets
    // the Now branch bypass this), so a guard here never traps the reader inside
    // history. `writeBlocked` is deliberately NOT a block for first entry: it only
    // means a prior save's outcome is unverified, and read-only history viewing
    // does not write, so it must not keep the user out.
    canNavigate() {
      if (busy || pending) return false;
      if (workView && (workView.phase === 'previewing' || workView.phase === 'saving' || workView.phase === 'status' || workView.phase === 'unknown')) return false;
      return true;
    },
    loadSnapshot:loadVersionSnapshot,
    compare(sample,neighbor,result) {void versionDiffApi?.update(sample,neighbor,result);},
    showLoading(sample) {
      if (!historySelection) {
        saveDraft();
        currentPanelScroll = panel.scrollTop;
      }
      // Order matters: drop the stale comparison, then mark the canvas as
      // reading before any panel/visibility change, so no click lands on an
      // unlocked edge of the old graph.
      versionDiffApi?.close();
      historySelection = {sample,state:null,loading:true};
      historyVisitGeneration += 1;
      versionDiffApi?.unavailable();
      graphApi?.setComparison?.(null);
      graphApi?.setSnapshotLoading?.(sample);
      setHistoryVisibility(true);
      // syncPanelRegion hides both the review form and an open work editor while
      // keeping their DOM/inputs, and reveals the history panel.
      syncPanelRegion();
      panel.setAttribute('aria-labelledby','history-panel-title');
      const info = graphApi?.getSnapshotInfo?.() || null;
      const shown = info?.label || '上一幅已核验图谱';
      const notTarget = info ? `画布暂留${shown}（不是目标版本 v${sample.stateVersion}），作为过渡预览并已停用操作。` : '画布暂无内容；目标版本 v' + sample.stateVersion + ' 读取完成前不显示任何树。';
      showHistoryNode(null, `正在核验目标历史快照 v${sample.stateVersion}。${notTarget}草稿与编辑器保持不变。`);
      updateHeader(); updateSubmitEnabled();
    },
    showSnapshot(result) {
      historySelection = result;
      historyRoadmapItemId = null;
      graphApi?.setSnapshotLoading?.(null);
      const key = JSON.stringify({version:result.state.stateVersion,digest:result.fileDigest});
      // The scrub is the graph's own version-to-version motion, so the caller
      // asks for it explicitly with `snapshotTransition:true`: shared cards keep
      // their DOM and world position while added/changed cards animate and a
      // removed card stays a non-real, inert copy. This is distinct from a quick
      // comparison overlay, which travels through `setComparison`, not `refresh`.
      graphApi?.refresh(graphDataFromState(result.state), {
        updateUrl:false,
        snapshotTransition:true,
        snapshot:{key,label:`历史 · v${result.state.stateVersion}`,current:false},
      });
      const selected = graphApi?.getViewState?.()?.selectedId;
      showHistoryNode(typeof selected === 'string' ? selected : null);
      syncPanelRegion();
      updateHeader(); updateSubmitEnabled();
    },
    showUnavailable(sample) {
      historySelection = {sample,state:null,loading:false};
      // A comparison opened on a now-unverified snapshot has no stable pair;
      // close it so the history panel (with its message and return-to-Now) is
      // revealed rather than left hidden behind a stale comparison panel.
      versionDiffApi?.close();
      versionDiffApi?.unavailable();
      graphApi?.setSnapshotLoading?.(null);
      graphApi?.clearSnapshot?.();
      showHistoryNode(null,'历史版本缺失或无法核验，画布已清空，不显示其它树代替。可以重新选点或回到现在。');
      // A failed read still shows the history panel (with an explicit message
      // and a return-to-Now control); the editors stay hidden but untouched.
      syncPanelRegion();
      updateHeader(); updateSubmitEnabled();
    },
    showCurrent(options) {
      // A focused historical node will be replaced by the restored current
      // tree. Move focus to the persistent time axis first, without
      // recentering, scrolling, a form re-render or a URL write.
      if (doc.activeElement?.closest?.('#history-panel,#version-diff-panel,#graph-world [data-node-id]')) doc.querySelector('#graph-time-range')?.focus({preventScroll:true});
      historySelection = null;
      historyVisitGeneration += 1;
      graphApi?.setSnapshotLoading?.(null);
      versionDiffApi?.close();
      graphApi?.setComparison?.(null);
      historyRoadmapItemId = null;
      setHistoryVisibility(false);
      // The caller decides motion: axis/previous/next navigation out of history
      // asks for `{snapshotTransition:true}` so this is a version-to-version step,
      // while the explicit "return to Now" action passes nothing and restores Now
      // immediately. Either way the editors are restored in place below; only the
      // canvas motion differs.
      graphApi?.showCurrentSnapshot?.(options);
      // Restore in place, without rebuilding any editor: the work editor (if it
      // was open) keeps its DOM, inputs and selection, the roadmap panel keeps
      // its content, otherwise the review form returns. syncPanelRegion is the
      // only place that decides which region is visible now.
      if (roadmapPanel && (currentRoadmapSelection || roadmapIndexOpen)) renderCurrentRoadmapPanel();
      else syncPanelRegion();
      panel.setAttribute('aria-labelledby',
        workView ? 'current-work-panel-title'
          : roadmapPanel && !roadmapPanel.hidden ? 'roadmap-panel-title'
            : 'review-panel-title');
      panel.scrollTop = currentPanelScroll;
      renderRoadmapHosts();
      updateHeader(); updateSubmitEnabled();
      // A panel return button is removed from the focus tree in current mode.
      if (doc.activeElement?.closest?.('#history-panel')) doc.querySelector('#graph-time-range')?.focus({preventScroll:true});
    },
  });

  function setHistoryVisibility(historical) {
    // Keep current directories, counters and their action affordances out of the
    // historical surface. Disclosure/filter state and every editor node survive.
    doc.querySelector('#review-workspace .directory').hidden = historical;
    doc.querySelector('#product-timeline').hidden = historical;
    const entry = doc.querySelector('#graph-timeline');
    if (entry) entry.disabled = historical;
    if (renderViewButton) renderViewButton.disabled = historical;
  }

  function showHistoryNode(nodeId, message = '') {
    const host = doc.querySelector('#history-panel');
    const state = historySelection?.state, sample = historySelection?.sample;
    historyRoadmapItemId = null;
    renderRoadmapHosts();
    const heading = make('div',{class:'history-panel-head'},
      make('h2',{id:'history-panel-title',tabindex:'-1',text:`历史只读${sample ? ' · v' + sample.stateVersion : ''}`}),
      button('回到现在',{},() => { void graphTimeApi?.showCurrent(); doc.querySelector('#graph-time-range')?.focus({preventScroll:true}); }));
    host.replaceChildren(heading,paragraph('muted',message || '节点、意图、关系和证据均来自所选完整快照；不确认、不保存、不恢复主状态。'));
    if (!state) return;
    const node = asArray(state.nodes).find((item) => item.id === nodeId);
    if (!node) return;
    const planningItem = asArray(state.roadmapItems).find((item) => item.nodeId === nodeId);
    if (planningItem) host.append(button('查看当时的功能规划', {'data-roadmap-item':planningItem.id}));
    host.append(make('h3',{text:node.label}),badge(labels.kind[node.kind] || node.kind),paragraph('muted',node.description || node.id));
    const featureProgress = featureProgressElement(state, nodeId, { historical: true });
    if (featureProgress) host.append(featureProgress);
    for (const claim of asArray(state.intentClaims).filter((item) => item.nodeId === nodeId)) {
      host.append(make('h4',{text:labels.claimStatus[claim.status] || claim.status}),paragraph('',claim.statement));
      for (const [key,label] of [['scope','范围'],['conditions','条件'],['exceptions','例外']]) host.append(paragraph('muted',label + '：' + (asArray(claim[key]).join('；') || '未记录')));
    }
    const relations = asArray(state.edges).filter((edge) => edge.from === nodeId || edge.to === nodeId);
    host.append(make('h4',{text:'当时的关系'}),make('ul',{class:'intent-list'},...relations.map((edge) => {
      const otherId = edge.from === nodeId ? edge.to : edge.from;
      const other = asArray(state.nodes).find((item) => item.id === otherId);
      const direction = edge.from === nodeId ? '指向' : '来自';
      return make('li',{},button(`${direction} · ${bootstrap.graph?.edgeLabels?.[edge.kind] || edge.kind} · ${other?.label || otherId}`,{},() => graphApi?.selectNode(otherId,true)));
    })));
    const evidence = asArray(state.evidence).filter((item) => asArray(node.evidenceIds).includes(item.id));
    host.append(make('h4',{text:'当时关联的材料'}),make('ul',{class:'intent-list'},...evidence.map((item) => make('li',{text:`${item.kind} · ${item.validation || '未记录'} · ${item.claim || item.id}`}))));
    host.append(make('details',{},make('summary',{text:'所选快照的原始节点'}),make('pre',{text:JSON.stringify(node,null,2)})));
  }

  function roadmapViewFor(state) {
    if (typeof helpers.deriveRoadmap === 'function') return helpers.deriveRoadmap(state);
    return { schemaVersion: state?.schemaVersion ?? null, projectId: state?.project?.id ?? null, total: 0, byHorizon: { now: 0, next: 0, later: 0, unplanned: 0 }, byStatus: {}, items: [] };
  }

  function renderRoadmapHosts() {
    if (!roadmapHost) return;
    const counts = doc.querySelector('#roadmap-counts');
    const viewState = historySelection ? historySelection.state : current.state;
    const countView = roadmapViewFor(viewState);
    if (counts) counts.textContent = viewState ? `${historySelection ? '所选快照 · ' : ''}Now ${countView.byHorizon.now} · Next ${countView.byHorizon.next} · Later ${countView.byHorizon.later} · 未排期 ${countView.byHorizon.unplanned} · 共 ${countView.total} 项` : '所选快照的规划尚不可核验';
    if (historySelection) {
      const state = historySelection.state;
      if (!state) {
        roadmapHost.innerHTML = helpers.renderRoadmapIndex(null, {
          filter: roadmapFilter,
          mode: historySelection.loading ? 'loading' : 'unavailable',
        });
        return;
      }
      roadmapHost.innerHTML = helpers.renderRoadmapIndex(roadmapViewFor(state), {
        filter: roadmapFilter,
        historical: true,
        selectedId: historyRoadmapItemId,
        progress: featureProgressSummaryFor(state),
      });
      return;
    }
    roadmapHost.innerHTML = helpers.renderRoadmapIndex(roadmapViewFor(current.state), {
      filter: roadmapFilter,
      selectedId: currentRoadmapSelection,
      progress: featureProgressSummaryFor(current.state),
    });
  }

  function renderCurrentRoadmapPanel() {
    if (!roadmapPanel || !roadmapPanelBody) return;
    if(versionDiffApi?.isOpen())return;
    if (historySelection || (!currentRoadmapSelection && !roadmapIndexOpen)) {
      roadmapPanel.hidden = true;
      roadmapPanelBody.replaceChildren();
      if (!historySelection) doc.querySelector('#review-current').hidden = false;
      return;
    }
    const view = roadmapViewFor(current.state);
    const item = asArray(view.items).find((entry) => entry.id === currentRoadmapSelection);
    roadmapPanel.hidden = false;
    doc.querySelector('#review-current').hidden = true;
    panel.setAttribute('aria-labelledby','roadmap-panel-title');
    if (roadmapPanelTitle) roadmapPanelTitle.textContent = roadmapIndexOpen ? '功能规划 · 只读索引' : item ? `功能规划 · ${item.nodeLabel || item.nodeId}` : '功能规划详情';
    const detail = !roadmapIndexOpen && item ? featureProgressDetailFor(current.state, item.nodeId) : null;
    const progressHtml = detail && typeof helpers.renderFeatureProgressDetail === 'function'
      ? helpers.renderFeatureProgressDetail(detail, { historical: false })
      : '';
    roadmapPanelBody.innerHTML = roadmapIndexOpen
      ? helpers.renderRoadmapFilters() + helpers.renderRoadmapIndex(view, { filter: roadmapFilter, progress: featureProgressSummaryFor(current.state) })
      : helpers.renderRoadmapDetail(current.state, view, currentRoadmapSelection, { progressHtml });
    for (const control of roadmapPanelBody.querySelectorAll('[data-roadmap-filter]')) control.setAttribute('aria-pressed',String(control.dataset.roadmapFilter === roadmapFilter));
    syncPanelRegion();
  }

  function setRoadmapFilter(value) {
    if (!['all', 'now', 'next', 'later', 'unplanned'].includes(value)) return;
    roadmapFilter = value;
    for (const control of doc.querySelectorAll('[data-roadmap-filter]')) {
      control.setAttribute('aria-pressed', String(control.dataset.roadmapFilter === value));
    }
    renderRoadmapHosts();
    if (roadmapIndexOpen) renderCurrentRoadmapPanel();
  }

  function closeRoadmapPanel(options = {}) {
    const itemId = currentRoadmapSelection;
    currentRoadmapSelection = null;
    roadmapIndexOpen = false;
    currentRoadmapTrigger = null;
    if (roadmapPanel) roadmapPanel.hidden = true;
    if (roadmapPanelBody) roadmapPanelBody.replaceChildren();
    panel.setAttribute('aria-labelledby','review-panel-title');
    renderRoadmapHosts();
    syncPanelRegion();
    if (options.focus === false) return;
    const itemButton = itemId ? doc.querySelector(`.roadmap-item[data-roadmap-item="${cssEscape(itemId)}"]`) : null;
    const visibleTrigger = panel.closest('.continuity-fullscreen-host') ? doc.querySelector('#graph-roadmap') : itemButton;
    (visibleTrigger || doc.querySelector('#graph-roadmap') || doc.querySelector('#roadmap-title'))?.focus({ preventScroll: true });
  }

  function openRoadmapItem(itemId, options = {}) {
    versionDiffApi?.close();
    if (historySelection) { showHistoryRoadmapItem(itemId, options); return; }
    const view = roadmapViewFor(current.state);
    if (!asArray(view.items).some((entry) => entry.id === itemId)) {
      setStatus(`规划项 ${itemId} 不在当前状态中（可能已被离线规划替换）。`, { error: true, focus: true });
      return;
    }
    saveDraft();
    roadmapIndexOpen = false;
    currentRoadmapSelection = itemId;
    currentRoadmapTrigger = options.trigger ?? currentRoadmapTrigger;
    renderCurrentRoadmapPanel();
    renderRoadmapHosts();
    roadmapPanelTitle?.focus({ preventScroll: true });
  }

  function showHistoryRoadmapItem(itemId) {
    const host = doc.querySelector('#history-panel');
    const state = historySelection?.state, sample = historySelection?.sample;
    historyRoadmapItemId = itemId;
    renderRoadmapHosts();
    const heading = make('div',{class:'history-panel-head'},
      make('h2',{id:'history-panel-title',tabindex:'-1',text:`历史规划 · 只读${sample ? ' · v' + sample.stateVersion : ''}`}),
      button('回到现在',{},() => { void graphTimeApi?.showCurrent(); doc.querySelector('#graph-time-range')?.focus({preventScroll:true}); }));
    host.replaceChildren(heading,paragraph('muted','规划来自所选完整快照；只读查看，不显示现在的规划，不确认、不保存、不恢复主状态。'));
    const detailHost = make('div', { 'data-testid': 'history-roadmap-detail' });
    if (state) {
      const view = roadmapViewFor(state);
      const item = asArray(view.items).find((entry) => entry.id === itemId);
      const detail = item ? featureProgressDetailFor(state, item.nodeId) : null;
      const progressHtml = detail && typeof helpers.renderFeatureProgressDetail === 'function'
        ? helpers.renderFeatureProgressDetail(detail, { historical: true })
        : '';
      detailHost.innerHTML = helpers.renderRoadmapDetail(state, view, itemId, { historical: true, progressHtml });
    } else detailHost.append(paragraph('muted', '该历史版本不可核验，不能显示规划详情。'));
    host.append(detailHost);
    doc.querySelector('#history-panel-title')?.focus({ preventScroll: true });
  }

  function updateHeader() {
    const version = doc.querySelector('#review-version');
    const digest = doc.querySelector('#review-digest');
    const writable = doc.querySelector('#review-writable');
    const view = doc.querySelector('#review-view-status');
    const locationNode = doc.querySelector('#review-state-location');
    const identityNode = doc.querySelector('#review-state-identity');
    if (version) version.textContent = String(current.stateVersion ?? '');
    if (digest) digest.textContent = shortDigest(current.fileDigest);
    if (writable) {
      const effectivelyWritable = current.writable && !writeBlocked;
      writable.textContent = historySelection ? '历史浏览 · 只读'
        : writeBlocked ? `只读：${readOnlyText(current.readOnlyReason || '保存结果待核对，已停写')}`
          : current.writable ? '可写' : `只读：${readOnlyText(current.readOnlyReason)}`;
      writable.dataset.writable = String(!historySelection && effectivelyWritable);
    }
    if (view) view.textContent = viewStatusText(current.viewStatus);
    if (locationNode) locationNode.textContent = stateLocation || '未记录';
    if (identityNode) identityNode.textContent = stateIdentity;
    const header = doc.querySelector('#review-header');
    if (header) {
      header.dataset.stateVersion = String(current.stateVersion);
      header.dataset.fileDigest = current.fileDigest;
      header.dataset.writable = String(!historySelection && current.writable && !writeBlocked);
    }
    if (renderViewButton) {
      const pendingView = viewStatusIsPending(current.viewStatus);
      renderViewButton.hidden = !pendingView;
    }
  }

  function markReadOnly(reason) {
    writeBlocked = true;
    current.writable = false;
    current.readOnlyReason = reason || current.readOnlyReason || 'read_only';
    // A stop-write must never rebuild the work editor, whatever the source or the
    // timing: this can be reached from a late `/api/state` 403 that lands after the
    // reader has already returned to Now (so `historySelection` is empty) or from a
    // history `/api/snapshot` 403. Rebuilding would throw away the form element,
    // inputs, selection and caret — and any typed draft. So the work editor, when
    // open, is always disabled/refreshed in place here (`renderDirectoryHosts` is
    // then told to skip its own work rebuild), independent of history. The status
    // bar shows the stop-write state via `updateHeader` even though the GET reported
    // `writable`.
    if (workView) disableWorkEditorInPlace(current.readOnlyReason || '已停写');
    updateHeader();
    renderDirectoryHosts({ workPanel: false });
    updateSubmitEnabled();
  }

  // Applies a read-only/stop-write writability change to an open work editor
  // without rebuilding it: the form DOM, inputs, selection and scroll are kept.
  // It disables the preview and save actions and states the reason, but never
  // touches a save already in flight (its token/receipt stay untouched).
  function disableWorkEditorInPlace(message) {
    if (!workView) return;
    const form = workPanelBody?.querySelector('form[data-form="current-work"]');
    if (form) {
      for (const control of form.querySelectorAll('button[data-work-action="preview"], button[data-work-action="save"]')) control.disabled = true;
    }
    // Drop any preview that can no longer be saved (it is a write basis); a
    // running save/status/unknown receipt is left alone by the phase guard inside.
    if (workView.phase && !['saving', 'status', 'unknown'].includes(workView.phase)) {
      workView.preview = null;
      workView.operationId = null;
      if (workView.phase === 'previewReady' || workView.phase === 'previewing') workView.phase = 'failed';
      workView.message = message;
      const preview = workPanelBody?.querySelector('[data-testid="current-work-diff"]');
      if (preview) preview.remove();
      const phaseNode = workPanelBody?.querySelector('[data-testid="current-work-phase"], [data-work-testid="work-phase"]');
      if (phaseNode) { phaseNode.textContent = workPhaseText(); phaseNode.dataset.phase = String(workView.phase ?? 'idle'); }
    }
  }

  // Reflects the current writability to an open, preserved work editor in place.
  // A stopped/read-only state disables preview/save (and drops a now-unusable
  // preview); once a fresh read confirms the state is writable AND not stopped, the
  // preview/save controls are re-enabled and a stale stop message is cleared — but
  // an in-flight save/receipt is never disturbed in either direction.
  function applyWorkWritabilityInPlace() {
    if (!workView) return;
    const form = workPanelBody?.querySelector('form[data-form="current-work"]');
    if (!form) return;
    const stopped = writeBlocked || !current.writable;
    if (stopped) { disableWorkEditorInPlace(current.readOnlyReason || '当前只读或已停写'); return; }
    // Recovered: re-enable the preview/save controls the preserved form still has.
    const previewButton = form.querySelector('button[data-work-action="preview"]');
    if (previewButton) previewButton.disabled = false;
    const saveButton = form.querySelector('button[data-work-action="save"]');
    if (saveButton) saveButton.disabled = false;
    if (workView.phase === 'failed' && workView.message && /只读|停写/.test(workView.message)) {
      workView.phase = workView.preview ? 'previewReady' : 'idle';
      workView.message = null;
      const phaseNode = workPanelBody?.querySelector('[data-testid="current-work-phase"], [data-work-testid="work-phase"]');
      if (phaseNode) { phaseNode.textContent = workPhaseText(); phaseNode.dataset.phase = String(workView.phase ?? 'idle'); }
    }
  }

  function shortDigest(value) {
    if (!value) return '未记录';
    const string = String(value);
    if (string.length <= 24) return string;
    return string.slice(0, 14) + '…' + string.slice(-6);
  }

  function viewStatusText(value) {
    if (!value) return '视图状态未记录';
    if (typeof value === 'string') return value;
    const labels = { current: '最新', pending: '待生成', rendered: '已生成', not_rendered: '待生成', failed: '生成失败', saved_view_pending: '待更新' };
    const status = value.status ? labels[value.status] ?? value.status : '';
    return value.message || status || '视图状态已记录';
  }

  function viewStatusIsPending(value) {
    if (!value) return false;
    const text = typeof value === 'string' ? value : `${value.status ?? ''} ${value.message ?? ''}`;
    return /pending|待更新|待生成/i.test(text);
  }

  function readOnlyText(reason) {
    if (!reason) return '未说明原因';
    const labels = {
      invalid_state: '状态文件校验失败',
      invalid_state_on_disk: '状态文件校验失败',
      state_unverifiable: '状态无法核验',
      hardlink_state: '状态文件存在硬链接，不能安全写入',
      read_only: '状态存储只读',
      migration_required: '0.1 状态需要显式迁移',
      schema_0_1_requires_migration: '0.1 状态需要显式迁移',
      state_not_found: '状态文件不存在',
      state_not_file: '状态路径不是普通文件',
      state_unreadable: '状态文件无法读取',
      invalid_utf8: '状态文件不是合法 UTF-8',
      external_modification: '检测到外部修改',
      lock_lost: '写锁丢失',
      write_unverified: '写入后未核验',
      commit_unknown: '提交结果未知',
      state_validation_failed: '服务生成状态校验失败',
      replaced_unverified: '替换后未核验',
      no_session: '会话失效',
      bad_origin: '来源校验失败',
      bad_host: 'Host 校验失败',
      history_not_verifiable: '历史不可核验',
    };
    return labels[reason] ? `${labels[reason]}（${reason}）` : reason;
  }

  function setStatus(message, options = {}) {
    if (options.error) {
      if (statusBox) statusBox.textContent = '';
      if (alertBox) {
        alertBox.hidden = false;
        alertBox.textContent = message;
        alertBox.dataset.code = options.code || '';
        if (options.focus) alertBox.focus({ preventScroll: true });
      }
      updateSubmitEnabled();
      return;
    }
    if (alertBox) { alertBox.hidden = true; alertBox.textContent = ''; }
    if (statusBox) {
      statusBox.textContent = message;
      statusBox.dataset.code = options.code || '';
      if (options.focus) statusBox.focus({ preventScroll: true });
    }
    updateSubmitEnabled();
  }

  function clearStatus() {
    if (statusBox) statusBox.textContent = '';
    if (alertBox) { alertBox.hidden = true; alertBox.textContent = ''; }
  }

  function focusPanelTitle() {
    if (window.matchMedia && window.matchMedia('(max-width: 1100px)').matches) panelTitle.focus();
    else panelTitle.focus({ preventScroll: true });
  }

  function setBusy(value) {
    busy = value;
    panelBody.setAttribute('aria-busy', String(value));
    updateSubmitEnabled();
  }

  function targetKey(target, includeMode = false) {
    if (!target) return '';
    if (target.type === 'proposal') return `proposal:${target.proposalId}${includeMode ? `:${target.mode || 'view'}` : ''}`;
    return `claim:${target.claimId}${includeMode ? `:${target.mode || 'view'}` : ''}`;
  }

  function storageBase(kind) {
    return 'product-continuity:review:' + kind + ':' + encodeURIComponent(projectId) + ':' + encodeURIComponent(stateIdentity) + ':';
  }

  function draftKey(target) {
    return storageBase('draft') + encodeURIComponent(targetKey(target, true));
  }

  function lastModeKey(target) {
    const key = target.type === 'proposal' ? `proposal:${target.proposalId}` : `claim:${target.claimId}`;
    return storageBase('mode') + encodeURIComponent(key);
  }

  function rememberMode(target, mode) {
    if (!target || !mode || mode === 'view') return;
    try { sessionStorage.setItem(lastModeKey(target), mode); } catch { /* ignore */ }
  }

  function rememberedMode(target) {
    try { return sessionStorage.getItem(lastModeKey(target)); } catch { return null; }
  }

  function clearRememberedMode(target) {
    try { sessionStorage.removeItem(lastModeKey(target)); } catch { /* ignore */ }
  }

  function loadDraft(target) {
    try {
      const raw = sessionStorage.getItem(draftKey(target));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed?.mode !== target.mode) return null;
      return parsed.fields ?? null;
    } catch {
      return null;
    }
  }

  function saveDraft() {
    if (!activeDraftCapture || !panelTarget || panelTarget.type === 'node') return;
    try {
      sessionStorage.setItem(draftKey(panelTarget), JSON.stringify({
        mode: panelTarget.mode,
        fields: activeDraftCapture(),
        savedAt: new Date().toISOString(),
      }));
    } catch { /* Session storage can be unavailable; the form still works. */ }
  }

  function clearDraft(target) {
    try { sessionStorage.removeItem(draftKey(target)); } catch { /* ignore */ }
    clearRememberedMode(target);
  }

  function findPending() {
    try {
      for (let index = 0; index < sessionStorage.length; index += 1) {
        const key = sessionStorage.key(index);
        if (!key || !key.startsWith(storageBase('pending'))) continue;
        const parsed = JSON.parse(sessionStorage.getItem(key));
        if (parsed?.projectId === projectId) return { key, ...parsed };
      }
    } catch { /* ignore */ }
    return null;
  }

  function savePending(value) {
    try { sessionStorage.setItem(value.key, JSON.stringify(value)); } catch { /* ignore */ }
  }

  function clearPending() {
    if (!pending) return;
    try { sessionStorage.removeItem(pending.key); } catch { /* ignore */ }
    pending = null;
    if (pendingBanner) { pendingBanner.hidden = true; pendingBanner.replaceChildren(); }
  }

  function pendingKey(target) {
    return storageBase('pending') + encodeURIComponent(targetKey(target));
  }

  function showPendingBanner() {
    if (!pendingBanner) return;
    if (!pending) {
      pendingBanner.hidden = true;
      pendingBanner.replaceChildren();
      return;
    }
    pendingBanner.hidden = false;
    pendingBanner.replaceChildren();
    pendingBanner.dataset.state = '';
    pendingBanner.append(make('strong', { text: '未决提交（仅本标签保存）' }));
    const review = asArray(current.state?.reviews).find((item) => item.idempotencyKey === pending.request?.idempotencyKey);
    if (review) {
      pending.knownReviewId = review.id;
      pending.lastObservedVersion = current.stateVersion;
      savePending(pending);
      pendingBanner.append(make('p', { class: 'muted', text: `状态文件中已有原提交记录（${review.id}，版本 ${review.resultingStateVersion}）。` }));
      if (writeBlocked) {
        pendingBanner.append(make('p', { class: 'muted', text: '当前已停写；即使能查到原记录，也不会执行写重试。请人工核对后再刷新页面。' }));
      } else {
        pendingBanner.append(make('p', { class: 'muted', text: '可显示重放结果，不会新增记录。' }));
        pendingBanner.append(button('查看重放结果', { class: 'btn btn-secondary', 'data-testid': 'retry-pending' }, retryPending));
      }
    } else if (pending.knownReviewId) {
      writeBlocked = true;
      pendingBanner.append(make('p', { class: 'muted', text: `已知原提交 ${pending.knownReviewId} 在当前状态中找不到；历史不可核验，已停写。请人工核对状态、备份与 review，不要一键重放。` }));
      pendingBanner.dataset.state = 'history_not_verifiable';
    } else if (writeBlocked) {
      pendingBanner.append(make('p', { class: 'muted', text: '当前会话已停写；未决请求只能保留供人工核对，不提供自动重放。请刷新页面或按终端记录核对。' }));
      pendingBanner.dataset.state = 'write_blocked';
    } else if (current.stateVersion < pending.expectedStateVersion) {
      writeBlocked = true;
      pendingBanner.append(make('p', { class: 'muted', text: `当前状态版本 ${current.stateVersion} 低于提交前记录 ${pending.expectedStateVersion}；历史不可核验，已停写。请人工核对状态、备份与 review，不要一键重放。` }));
      pendingBanner.dataset.state = 'history_not_verifiable';
    } else if (current.stateVersion > pending.expectedStateVersion) {
      writeBlocked = true;
      pendingBanner.append(make('p', { class: 'muted', text: `状态版本已从 ${pending.expectedStateVersion} 变为 ${current.stateVersion}，但找不到原提交记录；历史不可核验，已停写。请人工核对，不要一键重放。` }));
      pendingBanner.dataset.state = 'history_not_verifiable';
    } else {
      pendingBanner.append(make('p', { class: 'muted', text: '上次提交没有已知结果。只能重试原请求（同一把 key、同一份内容）；不要生成新 key。' }));
      pendingBanner.append(button('重试原请求', { class: 'btn btn-primary', 'data-testid': 'retry-pending' }, retryPending));
    }
    updateSubmitEnabled();
  }

  function inspectPending() {
    pending = findPending();
    if (!pending) { showPendingBanner(); return; }
    showPendingBanner();
  }

  function updateSubmitEnabled() {
    const checkboxes = [...panelBody.querySelectorAll('[data-attestation], [data-local-attestation]')];
    const unchecked = checkboxes.some((box) => !box.checked);
    // A non-writable state blocks submit/preview regardless of writeBlocked: the
    // buttons must not look usable when the state is read-only (never rely on the
    // server alone to refuse).
    const stopped = busy || writeBlocked || !current.writable;
    for (const submit of panelBody.querySelectorAll('[data-submit]')) {
      const needsPreview = submit.dataset.preview === '1';
      submit.disabled = Boolean(historySelection) || stopped || (needsPreview && !previewState) || (needsPreview && unchecked);
    }
    for (const trigger of panelBody.querySelectorAll('[data-preview-generate]')) trigger.disabled = Boolean(historySelection) || stopped;
  }

  function invalidatePreview(message) {
    if (!previewState) return;
    previewState = null;
    panelBody.querySelector('#preview-block')?.remove();
    updateSubmitEnabled();
    if (message) setStatus(message, { focus: false });
  }

  function onFormActivity(event) {
    if (event?.target?.closest?.('[data-attestation], [data-local-attestation]')) {
      updateSubmitEnabled();
      return;
    }
    formRevision += 1;
    if (previewState) invalidatePreview('内容已修改，预览已失效并清空勾选；请重新生成预览。');
    saveDraft();
    updateSubmitEnabled();
  }

  panelBody.addEventListener('input', onFormActivity);
  panelBody.addEventListener('change', onFormActivity);

  // The work editor keeps its own draft: no `formRevision`, no review draft, no
  // state. Typing only refreshes the in-memory draft, and any edit drops a
  // preview that no longer describes the form.
  function onWorkFormActivity(event) {
    if (!workView || workView.mode !== 'editor') return;
    const control = event.target?.closest?.('[data-field]');
    if (!control) return;
    const fieldName = control.getAttribute('data-field');
    if (fieldName) workView.focusKey = fieldName;
    // Keep the caret where the human left it: a re-render (phase change, preview
    // invalidation) recreates the field, so the position is remembered here.
    if (typeof control.selectionStart === 'number' && typeof control.selectionEnd === 'number') {
      workView.focusRange = {
        start: control.selectionStart,
        end: control.selectionEnd,
        direction: typeof control.selectionDirection === 'string' ? control.selectionDirection : 'none',
      };
    }
    captureWorkDraft();
    if (workView.preview) invalidateWorkPreview('内容已修改：预览已失效，请重新生成预览后再保存。');
  }
  workPanel?.addEventListener('input', onWorkFormActivity);
  workPanel?.addEventListener('change', onWorkFormActivity);

  function field(labelText, control, hint) {
    panelSeq += 1;
    const id = control.id || `review-field-${panelSeq}`;
    control.id = id;
    const wrapper = make('div', { class: 'field' }, make('label', { for: id, text: labelText }), control);
    if (hint) wrapper.append(make('p', { class: 'field-hint', text: hint }));
    return wrapper;
  }

  function clearFieldErrors() {
    for (const control of panelBody.querySelectorAll('[aria-invalid="true"]')) {
      control.removeAttribute('aria-invalid');
      control.removeAttribute('aria-describedby');
    }
    for (const error of panelBody.querySelectorAll('.field-error')) {
      error.hidden = true;
      error.textContent = '';
    }
  }

  function setFieldError(control, message) {
    const wrapper = control.closest('.field') || control.parentElement;
    if (!wrapper) return;
    let error = wrapper.querySelector('.field-error');
    if (!error) {
      error = make('p', { class: 'field-error' });
      error.id = (control.id || `control-${++panelSeq}`) + '-error';
      wrapper.append(error);
    }
    error.textContent = message;
    error.hidden = false;
    control.setAttribute('aria-invalid', 'true');
    control.setAttribute('aria-describedby', error.id);
  }

  function applyValidation(errors) {
    clearFieldErrors();
    if (!errors.length) return false;
    for (const item of errors) setFieldError(item.control, item.message);
    setStatus(`请先修正表单：${errors[0].message}`, { error: true, focus: true });
    if (alertBox) {
      const firstInvalid = errors[0].control;
      alertBox.append(' ', button('转到第一个错误字段', { class: 'link-button', 'data-testid': 'field-error-link' }, () => firstInvalid.focus({ preventScroll: true })));
    }
    return true;
  }

  function arrayEditor(labelText, values, options = {}) {
    panelSeq += 1;
    const prefix = options.idPrefix || `array-${panelSeq}`;
    const list = make('div', { class: 'array-rows' });
    const fieldset = make('fieldset', { class: 'array-editor' }, make('legend', { text: labelText }), list);
    const inputs = [];
    let nextIndex = 0;
    const max = options.max ?? 20;
    function addRow(value) {
      if (inputs.length >= max) return null;
      const index = nextIndex++;
      const input = make('input', { type: 'text', id: `${prefix}-${index}`, maxlength: '1000' });
      input.value = value ?? '';
      const inputField = make('div', { class: 'field array-field' }, make('label', { for: input.id, class: 'visually-hidden', text: `${labelText}第 ${index + 1} 项` }), input);
      const remove = button('删除', { class: 'btn btn-small', 'aria-label': `删除${labelText}第 ${index + 1} 项` }, () => {
        const at = inputs.indexOf(input);
        if (at >= 0) inputs.splice(at, 1);
        row.remove();
        onFormActivity();
      });
      const row = make('div', { class: 'array-row' }, inputField, remove);
      inputs.push(input);
      list.append(row);
      return input;
    }
    for (const value of asArray(values)) addRow(value);
    const add = button('添加一项', { class: 'btn btn-secondary' }, () => {
      const input = addRow('');
      if (input) { input.focus(); onFormActivity(); }
    });
    fieldset.append(add, make('p', { class: 'field-hint', text: '每项最多 1000 字符；按原文本保存，不会自动 trim。' }));
    return {
      element: fieldset,
      inputs,
      read() { return inputs.map((input) => input.value); },
      ensureRow() { if (!inputs.length) addRow(''); return inputs[0]; },
      validate() {
        const errors = [];
        if (inputs.length > max) errors.push({ control: inputs[max] ?? add, message: `${labelText}最多 ${max} 项。` });
        for (const input of inputs) {
          if (!input.value.trim()) errors.push({ control: input, message: `${labelText}不能有空项。` });
          else if (input.value.length > 1000) errors.push({ control: input, message: `${labelText}每项最多 1000 字符。` });
        }
        return errors;
      },
    };
  }

  function contentEditor(initial = {}, options = {}) {
    panelSeq += 1;
    const prefix = options.idPrefix || `content-${panelSeq}`;
    const statement = make('textarea', { id: `${prefix}-statement`, rows: '4', maxlength: '2000' });
    statement.value = initial.statement ?? '';
    const scope = arrayEditor('适用范围', initial.scope, { idPrefix: `${prefix}-scope` });
    const conditions = arrayEditor('条件', initial.conditions, { idPrefix: `${prefix}-conditions` });
    const exceptions = arrayEditor('例外', initial.exceptions, { idPrefix: `${prefix}-exceptions` });
    const element = make('div', { class: 'content-editor' },
      field('声明', statement, '1–2000 字符；空行和前后空白会按原样提交并在服务端校验。'),
      scope.element, conditions.element, exceptions.element,
    );
    if (options.requireScope) element.append(make('p', { class: 'field-hint', text: '这条动作至少需要一项适用范围。' }));
    return {
      element, statement, scope, conditions, exceptions,
      read() {
        return { statement: statement.value, scope: scope.read(), conditions: conditions.read(), exceptions: exceptions.read() };
      },
      validate() {
        const errors = [];
        if (!statement.value.trim()) errors.push({ control: statement, message: '声明不能为空。' });
        else if (statement.value.length > 2000) errors.push({ control: statement, message: '声明最多 2000 字符。' });
        errors.push(...scope.validate(), ...conditions.validate(), ...exceptions.validate());
        if (options.requireScope && scope.read().length === 0) {
          const input = scope.ensureRow();
          errors.push({ control: input, message: '至少需要一项适用范围。' });
        }
        return errors;
      },
      focusFirst() { statement.focus({ preventScroll: true }); },
    };
  }

  function assessmentEditor(initial = {}, options = {}) {
    panelSeq += 1;
    const select = make('select', { id: `assessment-${panelSeq}` },
      make('option', { value: 'unreviewed', text: '未审阅（unreviewed）' }),
      make('option', { value: 'single', text: '可独立决定（single）' }),
      make('option', { value: 'needs_split', text: '需要拆分（needs_split）' }),
    );
    select.value = initial.disposition || 'unreviewed';
    const elements = [field('准备判断', select, '这只是准备判断，不等于确认。')];
    let legacy = null;
    if (options.hasLegacy) {
      legacy = make('input', { type: 'checkbox', id: `assessment-legacy-${panelSeq}` });
      legacy.checked = initial.reviewedLegacyContext === true;
      elements.push(make('label', { class: 'check' }, legacy, make('span', { text: '已核对该节点的 0.1 历史材料（reviewedLegacyContext）' })));
    }
    return {
      element: make('div', { class: 'assessment-editor' }, ...elements),
      read() {
        return { disposition: select.value, reviewedLegacyContext: legacy ? legacy.checked : initial.reviewedLegacyContext === true };
      },
    };
  }

  function legacyInfo(node) {
    const snapshot = node?.legacy?.snapshot;
    const decisionId = typeof snapshot?.decisionId === 'string' && snapshot.decisionId ? snapshot.decisionId : null;
    const legacyConditions = asArray(snapshot?.conditions);
    const hasMaterial = Boolean(snapshot) && Boolean(decisionId || legacyConditions.length);
    if (!hasMaterial) return { material: null, decision: null, bindings: [], activeClaimIds: [], shared: false };
    const decision = decisionId ? decisionById(decisionId) : undefined;
    const bindingNodeIds = decisionId ? asArray(current.state?.nodes).filter((item) => item?.legacy?.snapshot?.decisionId === decisionId).map((item) => item.id) : [];
    const activeClaimIds = asArray(current.state?.intentClaims).filter((claim) => bindingNodeIds.includes(claim.nodeId) && (claim.status === 'candidate' || claim.status === 'confirmed')).map((claim) => claim.id);
    return {
      material: snapshot,
      decision: decision && decision.recordVersion !== '0.2' && decision.status === 'confirmed' ? decision : null,
      bindings: bindingNodeIds,
      activeClaimIds,
      shared: bindingNodeIds.length > 1 || activeClaimIds.length > 1,
    };
  }

  function evidenceForNode(node) {
    const evidence = new Map(asArray(current.state?.evidence).map((item) => [item.id, item]));
    return asArray(node?.evidenceIds).map((id) => evidence.get(id)).filter(Boolean);
  }

  function listOrEmpty(items, empty, emptyNote) {
    if (!items.length) return [make('p', { class: 'muted', text: empty }), emptyNote ? make('p', { class: 'muted', text: emptyNote }) : null].filter(Boolean);
    return [make('ul', { class: 'intent-list' }, ...items.map((item) => make('li', { text: item })))];
  }

  function fullContentElement(content, title) {
    const wrapper = make('div', { class: 'intent-content' });
    if (title) wrapper.append(make('h5', { text: title }));
    wrapper.append(make('dl', { class: 'intent-fields' },
      make('dt', { text: '声明' }), make('dd', {}, make('p', { class: 'intent-statement', text: content?.statement ?? '未记录声明' })),
      make('dt', { text: '适用范围' }), make('dd', {}, ...listOrEmpty(asArray(content?.scope), '未记录适用范围')),
      make('dt', { text: '条件' }), make('dd', {}, ...listOrEmpty(asArray(content?.conditions), '未记录条件', '未记录不等于无条件适用。')),
      make('dt', { text: '例外' }), make('dd', {}, ...listOrEmpty(asArray(content?.exceptions), '未记录例外')),
    ));
    return wrapper;
  }

  function contentDiffElement(beforeContent, afterContent, title) {
    const wrapper = make('div', { class: 'content-diff' });
    wrapper.append(make('h4', { text: title || '完整四字段对照' }));
    const columns = make('div', { class: 'diff-columns' },
      make('div', { class: 'diff-column' }, fullContentElement(beforeContent, '原文')),
      make('div', { class: 'diff-column' }, fullContentElement(afterContent, '拟议')),
    );
    wrapper.append(columns);
    const changes = [];
    if ((beforeContent?.statement ?? '') !== (afterContent?.statement ?? '')) {
      changes.push({ kind: 'changed', label: '修改', field: '声明', before: beforeContent?.statement ?? '', after: afterContent?.statement ?? '' });
    }
    for (const field of ['scope', 'conditions', 'exceptions']) {
      const before = asArray(beforeContent?.[field]);
      const after = asArray(afterContent?.[field]);
      for (const item of after) if (!before.includes(item)) changes.push({ kind: 'added', label: '新增', field, text: item });
      for (const item of before) if (!after.includes(item)) changes.push({ kind: 'removed', label: '删除', field, text: item });
    }
    const list = make('div', { class: 'diff-list', 'data-testid': 'preview-field-diff' });
    if (!changes.length) list.append(make('p', { class: 'muted', text: '四字段文本无变化。' }));
    else {
      const fieldNames = { scope: '适用范围', conditions: '条件', exceptions: '例外' };
      for (const change of changes) {
        const text = change.kind === 'changed'
          ? `声明：原文「${change.before}」→ 拟议「${change.after}」`
          : `${fieldNames[change.field] ?? change.field}：${change.text}`;
        list.append(make('div', { class: `diff-row diff-${change.kind}` },
          make('span', { class: 'diff-label', text: change.label }),
          make('span', { text }),
        ));
      }
    }
    wrapper.append(list);
    return wrapper;
  }

  function impactElement(plan) {
    const before = plan?.before?.state ?? {};
    const after = plan?.after?.state ?? {};
    const beforeClaims = new Map(asArray(before.intentClaims).map((claim) => [claim.id, claim]));
    const beforeDecisions = new Set(asArray(before.decisions).map((decision) => decision.id));
    const beforeEvidence = new Set(asArray(before.evidence).map((item) => item.id));
    const beforeProposals = new Map(asArray(before.proposals).map((proposal) => [proposal.id, proposal]));
    const newClaims = asArray(after.intentClaims).filter((claim) => !beforeClaims.has(claim.id));
    const changedClaims = asArray(after.intentClaims).filter((claim) => {
      const old = beforeClaims.get(claim.id);
      return old && (old.status !== claim.status || old.governingDecisionId !== claim.governingDecisionId || old.retiredByDecisionId !== claim.retiredByDecisionId);
    });
    const newDecisions = asArray(after.decisions).filter((decision) => !beforeDecisions.has(decision.id));
    const newEvidence = asArray(after.evidence).filter((item) => !beforeEvidence.has(item.id));
    const changedProposals = asArray(after.proposals).filter((proposal) => {
      const old = beforeProposals.get(proposal.id);
      return old && old.status !== proposal.status;
    });
    const changedNodes = asArray(after.nodes).filter((node) => {
      const old = asArray(before.nodes).find((item) => item.id === node.id);
      return old && old.status !== node.status;
    });
    const items = [];
    if (newClaims.length) items.push(`新增意图记录 ${newClaims.length} 条（新动作产生的 candidate/confirmed 记录按动作本身决定）。`);
    if (changedClaims.length) items.push(`改变意图状态 ${changedClaims.length} 条：${changedClaims.map((claim) => `${claim.id} → ${claim.status}`).join('、')}。`);
    if (newDecisions.length) items.push(`新增产品决定 ${newDecisions.length} 条。`);
    if (newEvidence.length) items.push(`新增 decision_record 来源证据 ${newEvidence.length} 条。`);
    if (changedProposals.length) items.push(`改变修改提案状态 ${changedProposals.length} 条。`);
    if (changedNodes.length) items.push(`重算节点状态 ${changedNodes.length} 个。`);
    if (!items.length) items.push('没有新增或改变 claim、决定或提案记录。');
    items.push('不改实现证据、测试定义/执行、运行时观察、其它节点或意图。');
    const wrapper = make('div', { class: 'impact-list', 'data-testid': 'preview-impact' });
    wrapper.append(make('h4', { text: '影响清单' }));
    wrapper.append(make('ul', { class: 'intent-list' }, ...items.map((item) => make('li', { text: item }))));
    if (asArray(plan?.unchanged).length) {
      wrapper.append(make('details', { class: 'internal-ids' },
        make('summary', { text: '服务端未改变项（技术清单）' }),
        make('ul', { class: 'intent-list' }, ...asArray(plan.unchanged).map((item) => make('li', { text: item }))),
      ));
    }
    return wrapper;
  }

  const attestationLabels = {
    coverageAttested: '这些候选共同覆盖原意图，没有悄悄删掉部分含义。',
    confirmationAttested: '我只确认当前完整展示的这条意图。',
    singleIntentAttested: '我把 replacement 视为一条可独立决定的意图。',
    changeScopeAttested: '我接受预览中展示的范围、条件与例外变化。',
    stopAttested: '我确认停止要求这项行为。',
    'legacyResolution.fullRestatementAttested': '我完整重申并替代这条 0.1 旧决定。',
  };

  function attestationsElement(attestations) {
    const wrapper = make('fieldset', { class: 'attestations', 'data-testid': 'preview-attestations' });
    wrapper.append(make('legend', { text: '提交前精确勾选' }));
    if (!attestations.length) wrapper.append(make('p', { class: 'muted', text: '这个动作没有额外确认勾选；保存按钮会说明后果。' }));
    for (const name of attestations) {
      const id = 'attestation-' + name.replaceAll('.', '-');
      const checkbox = make('input', { type: 'checkbox', id, 'data-attestation': name });
      const label = make('label', { class: 'check', for: id }, checkbox, make('span', { text: attestationLabels[name] ?? name }));
      wrapper.append(label);
    }
    return wrapper;
  }

  function chosenAttestations() {
    const result = {};
    for (const checkbox of panelBody.querySelectorAll('[data-attestation]')) {
      if (!checkbox.checked) continue;
      const name = checkbox.dataset.attestation;
      if (name.startsWith('legacyResolution.')) {
        result.legacyResolution = result.legacyResolution || {};
        result.legacyResolution[name.slice('legacyResolution.'.length)] = true;
      } else {
        result[name] = true;
      }
    }
    return result;
  }

  function previewElement(preview, context) {
    const wrapper = make('div', { class: 'preview-block', id: 'preview-block', 'data-testid': 'preview-block' });
    wrapper.append(make('h4', { id: 'preview-title', tabindex: '-1', text: '预览 · 提交前核对' }));
    wrapper.append(make('p', { class: 'muted', text: '以下计划由服务端生成；任何编辑或状态版本变化都会使预览与勾选失效。' }));
    const beforeClaim = context.claim;
    const afterContent = preview.plan?.confirmation?.intent;
    if (context.action === 'confirm_candidate' || context.action === 'accept_proposal') {
      wrapper.append(contentDiffElement(beforeClaim, afterContent, context.action === 'accept_proposal' ? '接受修改：原文与拟议' : '确认：原文与拟议'));
    } else if (context.action === 'split_candidate') {
      wrapper.append(contentDiffElement(beforeClaim, beforeClaim, '原候选（拆分后标记为历史）'));
      const items = asArray(context.items);
      for (let index = 0; index < items.length; index += 1) {
        const item = items[index];
        wrapper.append(contentDiffElement(beforeClaim, item.content, `拆分候选 ${index + 1}：原候选与拟议`));
        wrapper.append(make('p', { class: 'muted', text: `候选 ${index + 1} 准备判断：${labels.disposition[item.assessment?.disposition] ?? item.assessment?.disposition}` }));
      }
    } else {
      wrapper.append(contentDiffElement(beforeClaim, beforeClaim, context.action === 'retire_claim' ? '停止：原意图文本保持不变' : '撤回：候选文本保持不变'));
      wrapper.append(make('p', { class: 'notice', text: context.action === 'retire_claim' ? '停止要求这项行为；不会删除实现或改变业务代码。' : '撤回候选提取，不是停止产品行为，也不改变任何决定。' }));
    }
    wrapper.append(impactElement(preview.plan));
    wrapper.append(attestationsElement(asArray(preview.attestations)));
    const localCheckbox = make('input', { type: 'checkbox', id: 'local-confirm', 'data-local-attestation': 'reviewed' });
    if (context.action === 'discard_candidate') {
      wrapper.append(make('label', { class: 'check', for: 'local-confirm' }, localCheckbox, make('span', { text: '我确认这是撤回候选提取，不是停止产品行为。' })));
    } else {
      localCheckbox.remove();
    }
    const submitLabel = {
      split_candidate: '保存拆分候选（仍待确认）',
      discard_candidate: '撤回这条候选',
      confirm_candidate: '只确认这一条完整意图',
      accept_proposal: '接受这次修改',
      retire_claim: '停止这项行为',
    }[context.action] ?? '保存';
    const submit = button(submitLabel, { class: 'btn btn-primary', 'data-submit': '1', 'data-preview': '1', 'data-testid': `submit-${context.action}` }, () => submitPreviewAction(context));
    wrapper.append(make('div', { class: 'action-row' }, submit));
    wrapper.append(make('details', { class: 'internal-ids' }, make('summary', { text: '预览摘要' }), make('code', { text: preview.digest })));
    previewState = { ...preview, action: context.action, context };
    updateSubmitEnabled();
    return wrapper;
  }

  function actionNote(text) {
    return make('p', { class: 'save-note', text });
  }

  function draftNote() {
    return make('p', { class: 'field-hint', text: '草稿仅保存在本标签的 sessionStorage；成功保存后清除。' });
  }

  function panelHeaderForClaim(claim, node) {
    const summary = claimSummary(claim);
    const capture = asArray(current.state.conversationCaptures).find((c) => c.id === claim.conversationSource?.captureId);
    const item = capture?.items?.[claim.conversationSource?.itemIndex];
    const source = item ? make('details', { class: 'panel-section conversation-source' },
      make('summary', { text: `会话来源 · ${{ user_statement: '用户原话', assistant_suggestion: '助手建议', assistant_report: '助手报告（未经执行验证）' }[item.basis]}` }),
      make('blockquote', { text: item.source.quote }),
      make('p', { class: 'muted', text: '提取内容仍为候选；来源核验不等于用户确认。' }),
      make('p', { text: item.conflictsWithClaimIds.length ? `与已确认意图有冲突：${item.conflictsWithClaimIds.join('、')}` : '未显式标注冲突；不代表自动检测过所有冲突。' }),
      make('code', { text: `${item.source.sessionId} / ${item.source.messageId}` }),
    ) : make('span');
    return make('header', { class: 'panel-intent-head' },
      make('p', { class: 'eyebrow', text: `${labels.kind[node?.kind] ?? node?.kind ?? '节点'} · ${node?.label ?? claim.nodeId}` }),
      make('div', { class: 'badges' },
        badge(labels.claimStatus[claim.status] ?? claim.status, claim.status),
        badge(`准备：${labels.disposition[claim.assessment?.disposition] ?? '未审阅'}`),
        badge(`来源：${labels.origin[claim.origin] ?? claim.origin ?? '未记录'}`),
        badge(`本节点现行意图 ${summary.x}/${summary.y}`),
      ),
      make('p', { class: 'muted', text: `内部 ID 默认折叠。记录创建于 ${claim.createdAt ?? '未记录'}。` }),
      source,
    );
  }

  function panelHeaderForProposal(proposal, claim, node) {
    return make('header', { class: 'panel-intent-head' },
      make('p', { class: 'eyebrow', text: `修改提案 · ${node?.label ?? claim?.nodeId ?? ''}` }),
      make('div', { class: 'badges' },
        badge(labels.proposalStatus[proposal.status] ?? proposal.status, proposal.status),
        badge(`目标意图：${claim?.statement ? claim.statement.slice(0, 80) : '未记录'}`),
      ),
      make('p', { class: 'muted', text: '接受提案会创建新 claim 与 adopt 决定；拒绝只关闭提案，不停止现行行为。' }),
    );
  }

  function evidenceSection(node) {
    const evidence = evidenceForNode(node).filter((item) => !['test_definition', 'test_execution', 'runtime_observation'].includes(item.kind));
    const details = make('details', { class: 'panel-section collapsible', 'data-testid': 'node-evidence' });
    details.append(make('summary', { text: `实现证据（节点级非验证材料，${evidence.length}）` }));
    details.append(make('p', { class: 'muted', text: '节点级相关证据不等于本条意图的独立证明；确认只新增 decision_record。' }));
    if (!evidence.length) details.append(make('p', { class: 'muted', text: '未记录节点级证据。' }));
    else {
      const ul = make('ul', { class: 'intent-list' });
      for (const item of evidence) {
        ul.append(make('li', {},
          make('strong', { text: `${item.kind.replaceAll('_', ' ')}：` }),
          make('span', { text: item.claim ?? '' }),
          make('span', { class: 'muted', text: ` · ${item.path ?? '未记录路径'}${item.locator ? ` · ${item.locator}` : ''} · ${item.validation ?? ''}` }),
        ));
      }
      details.append(ul);
    }
    return details;
  }

  function verificationSection(node) {
    const evidence = evidenceForNode(node);
    const groups = [
      ['test_definition', '测试定义'],
      ['test_execution', '测试执行'],
      ['runtime_observation', '运行时观察'],
    ];
    const details = make('details', { class: 'panel-section collapsible', 'data-testid': 'node-verification' });
    details.append(make('summary', { text: '验证情况（定义 / 执行 / 运行时分开）' }));
    for (const [kind, label] of groups) {
      const items = evidence.filter((item) => item.kind === kind);
      details.append(make('h5', { text: label }));
      if (!items.length) details.append(make('p', { class: 'muted', text: '未记录。' }));
      else details.append(make('ul', { class: 'intent-list' }, ...items.map((item) => make('li', { text: `${item.claim ?? ''}${item.path ? ` · ${item.path}` : ''}${item.validation ? ` · ${item.validation}` : ''}` }))));
    }
    return details;
  }

  function historySection(claim, node) {
    const details = make('details', { class: 'panel-section collapsible', 'data-testid': 'node-history' });
    details.append(make('summary', { text: '未决与历史材料' }));
    const info = legacyInfo(node);
    if (info.decision) {
      details.append(make('h5', { text: '旧决定（0.1，尚未对齐）' }));
      details.append(make('p', {}, make('strong', { text: info.decision.statement ?? '' }), make('span', { class: 'muted', text: ` · ${info.decision.status ?? ''}` })));
      details.append(make('p', { class: 'muted', text: info.decision.applicability ?? '适用范围未记录' }));
      details.append(make('p', { class: 'muted', text: `确认：${info.decision.confirmedAt ?? '未记录'} · ${info.decision.confirmedBy ?? '未记录'} · 绑定节点 ${info.bindings.length} 个 · 当前 active claim ${info.activeClaimIds.length} 条` }));
      details.append(make('p', { class: 'notice', text: info.shared ? '该旧决定覆盖多个节点或意图。首版不能只确认其中一条来局部替代；请暂缓并人工核对，或保留为待对齐历史。' : '该旧决定只覆盖当前节点的一条 active claim；确认时可显式选择完整重申并替代。' }));
    } else if (node?.legacy?.snapshot) {
      details.append(make('p', { class: 'muted', text: '该节点保留了 0.1 历史快照；没有待对齐的 confirmed 旧决定。' }));
    }
    const unclassified = [...new Set([
      ...asArray(node?.conditions),
      ...asArray(node?.legacy?.snapshot?.conditions),
    ])];
    if (unclassified.length) {
      details.append(make('h5', { text: '未归类材料（历史备注）' }));
      details.append(make('p', { class: 'muted', text: '这些节点材料未自动升级为意图条件。' }));
      details.append(make('ul', { class: 'intent-list' }, ...unclassified.map((item) => make('li', { text: item }))));
    }
    const predecessors = asArray(claim.supersedesClaimIds);
    const successors = asArray(claim.supersededByClaimIds);
    if (predecessors.length || successors.length) {
      details.append(make('h5', { text: '意图替代链' }));
      if (predecessors.length) details.append(make('p', { class: 'muted', text: `替代了：${predecessors.join('、')}` }));
      if (successors.length) details.append(make('p', { class: 'muted', text: `被以下意图替代：${successors.join('、')}` }));
    }
    if (claim.governingDecisionId) details.append(make('p', { class: 'muted', text: `现行决定：${claim.governingDecisionId}` }));
    if (claim.retiredByDecisionId) details.append(make('p', { class: 'muted', text: `停止决定：${claim.retiredByDecisionId}` }));
    const relatedDecisions = asArray(current.state?.decisions).filter((decision) =>
      decision.id === claim.governingDecisionId
      || decision.id === claim.retiredByDecisionId
      || asArray(decision.claimIds).includes(claim.id));
    if (relatedDecisions.length) {
      details.append(make('h5', { text: '相关产品决定（含历史）' }));
      const list = make('ul', { class: 'intent-list' });
      for (const decision of relatedDecisions) {
        list.append(make('li', {},
          make('strong', { text: `${decision.kind ?? decision.recordVersion ?? '决定'} · ${decision.status ?? ''}` }),
          make('span', { text: `：${decision.statement ?? decision.intent?.statement ?? ''}` }),
          make('span', { class: 'muted', text: ` · ${decision.applicability ?? ''}${decision.confirmedAt ? ` · ${decision.confirmedAt}` : ''}` }),
        ));
      }
      details.append(list);
    }
    const open = openProposalForClaim(claim.id);
    if (open) details.append(make('p', { class: 'notice', text: `存在待处理修改提案 ${open.id}；同一 claim 不能同时提出第二条。` }));
    return details;
  }

  // Records the real baseline a review target was opened against: its stable id
  // plus the state version/digest at open time. A write from this target is only
  // valid while the state still matches this basis; once a refresh moves the
  // version/digest the currently rendered target describes an older record, so a
  // submit must re-check/re-open rather than send old content against a new
  // baseline. Captured wherever a target is (re)opened.
  function captureReviewBasis() {
    if (!panelTarget) { reviewBasis = null; return; }
    reviewBasis = {
      targetType: panelTarget.type,
      targetId: panelTarget.claimId ?? panelTarget.proposalId ?? panelTarget.nodeId ?? null,
      stateVersion: current.stateVersion,
      fileDigest: current.fileDigest ?? null,
    };
  }

  // True when the open review target must not be written from its current DOM.
  // Fail closed: a target present without a captured basis is treated as stale
  // (refuse) rather than trusted. A captured basis that no longer matches the live
  // state (a refresh moved the version/digest while the same DOM/inputs stayed, or
  // the target changed) is also stale.
  function reviewBasisIsStale() {
    if (!panelTarget) return false;
    if (!reviewBasis) return true;
    const sameTarget = reviewBasis.targetType === panelTarget.type
      && reviewBasis.targetId === (panelTarget.claimId ?? panelTarget.proposalId ?? panelTarget.nodeId ?? null);
    return !sameTarget
      || reviewBasis.stateVersion !== current.stateVersion
      || (reviewBasis.fileDigest && current.fileDigest && reviewBasis.fileDigest !== current.fileDigest);
  }

  // Blocks a preview/submit carried by a target rendered against an older
  // baseline. It is a real guard (not just advisory): the write is refused and the
  // human is told to re-open the target so a fresh baseline is captured. The typed
  // draft is saved first so the reopen that rebuilds the form reuses it — the stale
  // notice itself must never discard what the human typed.
  function rejectStaleReviewBasis(kind) {
    saveDraft();
    setStatus(`状态在你查看期间已变化：当前评审目标基于旧记录，${kind}未执行。请重新打开该目标（会按最新状态重建表单，草稿保留）后再操作。`, { error: true, focus: true, code: 'stale_review_basis' });
  }

  function openNode(nodeId, options = {}) {
    if (historySelection) return;
    versionDiffApi?.close();
    const node = nodeById(nodeId);
    if (!node) { showMissingTarget('节点', nodeId); return; }
    formRevision += 1;
    panelTarget = { type: 'node', nodeId, trigger: options.trigger ?? panelTarget?.trigger };
    captureReviewBasis();
    activeDraftCapture = null;
    previewState = null;
    panelTitle.textContent = node.label ?? node.id;
    panelBody.replaceChildren();
    const wrapper = make('article', { class: 'panel-node', 'data-testid': 'node-panel' });
    // One shared projection decides what this node's own text means: a quoted
    // 用途说明 under a type label, never a confirmed product requirement, and for
    // evidence nodes also the saved owners of this material.
    const display = typeof helpers.nodeDisplayProjection === 'function' ? helpers.nodeDisplayProjection(node, current.state) : null;
    wrapper.append(make('p', { class: 'eyebrow', text: display?.kindLabel ?? labels.kind[node.kind] ?? node.kind }));
    if (display && typeof helpers.nodeDisplayHtml === 'function') {
      const displayHost = make('div', { class: 'node-display-host' });
      displayHost.innerHTML = helpers.nodeDisplayHtml(display);
      wrapper.append(displayHost);
    } else if (node.description) wrapper.append(paragraph('', node.description));
    const featureProgress = featureProgressElement(current.state, nodeId, { historical: false });
    if (featureProgress) wrapper.append(featureProgress);
    const work = workSection();
    if (work) wrapper.append(work);
    wrapper.append(make('p', { class: 'muted', text: '先查看本节点的意图列表与确认比例，再打开单条面板。' }));
    const host = make('div', { class: 'panel-directory' });
    host.innerHTML = helpers.renderDirectory(current.state, {
      writable: current.writable && !writeBlocked,
      readOnlyReason: current.readOnlyReason || (writeBlocked ? '保存结果待核对，已停写' : ''),
      nodeId,
      progress: featureProgressCardLinesFor(current.state),
      currentWork: currentWorkByNode(current.state),
    });
    wrapper.append(host);
    wrapper.append(evidenceSection(node));
    panelBody.append(wrapper);
    panelClose.hidden = false;
    if (options.focus !== false) focusPanelTitle();
  }

  function successorNotice(claim) {
    const successors = asArray(claim.supersededByClaimIds);
    if (!successors.length) return null;
    const wrapper = make('div', { class: 'notice' });
    wrapper.append(make('p', { text: '这条意图已是历史态。后继意图：' }));
    for (const id of successors) {
      const next = claimById(id);
      if (!next) continue;
      wrapper.append(button(next.statement || id, { class: 'link-button', 'data-open-claim': id, 'data-claim-id': id }, () => openClaim(id, { trigger: null })));
    }
    return wrapper;
  }

  function claimActionZone(claim, node, mode, options) {
    const zone = make('section', { class: 'action-zone', 'aria-labelledby': 'action-zone-title', 'data-testid': 'claim-action-zone' });
    zone.append(make('h4', { id: 'action-zone-title', text: '评审动作' }));
    activeDraftCapture = null;
    previewState = null;
    if (claim.status !== 'candidate' && claim.status !== 'confirmed') {
      zone.append(make('p', { class: 'muted', text: `这条意图当前是 ${labels.claimStatus[claim.status] ?? claim.status}，不能继续执行生命周期动作。` }));
      const notice = successorNotice(claim);
      if (notice) zone.append(notice);
      return zone;
    }
    if (!current.writable || writeBlocked) {
      zone.append(make('p', { class: 'notice', text: writeBlocked ? '保存结果待核对，已停写；请先人工核对，不要重复确认。' : `当前只读：${current.readOnlyReason || '未说明原因'}` }));
      return zone;
    }
    const info = legacyInfo(node);
    if (mode === 'edit' && claim.status === 'candidate') return buildEditAction(zone, claim, node, options);
    if (mode === 'split' && claim.status === 'candidate') return buildSplitAction(zone, claim, node, options);
    if (mode === 'discard' && claim.status === 'candidate') return buildDiscardAction(zone, claim, node, options);
    if (mode === 'confirm' && claim.status === 'candidate') return buildConfirmAction(zone, claim, node, options, info);
    if (mode === 'propose' && claim.status === 'confirmed') return buildProposeAction(zone, claim, node, options);
    if (mode === 'retire' && claim.status === 'confirmed') return buildRetireAction(zone, claim, node, options);
    if (mode === 'defer') return buildDeferAction(zone, { type: 'claim', claimId: claim.id }, options);
    const actions = make('div', { class: 'intent-actions' });
    if (claim.status === 'candidate') {
      for (const action of ['edit_candidate', 'confirm_candidate', 'split_candidate', 'discard_candidate', 'defer']) {
        actions.append(button(labels.action[action], { class: 'btn', 'data-panel-nav': action }, () => openClaim(claim.id, { mode: action, trigger: options.trigger ?? null })));
      }
    } else {
      if (!openProposalForClaim(claim.id)) actions.append(button(labels.action.propose_edit, { class: 'btn', 'data-panel-nav': 'propose_edit' }, () => openClaim(claim.id, { mode: 'propose_edit', trigger: options.trigger ?? null })));
      actions.append(button(labels.action.retire_claim, { class: 'btn', 'data-panel-nav': 'retire_claim' }, () => openClaim(claim.id, { mode: 'retire_claim', trigger: options.trigger ?? null })));
      actions.append(button(labels.action.defer, { class: 'btn', 'data-panel-nav': 'defer' }, () => openClaim(claim.id, { mode: 'defer', trigger: options.trigger ?? null })));
    }
    zone.append(actions);
    return zone;
  }

  function buildEditAction(zone, claim, node, options) {
    const draft = loadDraft({ type: 'claim', claimId: claim.id, mode: 'edit' });
    const editor = contentEditor(draft?.content ?? claim);
    const assessment = assessmentEditor(draft?.assessment ?? claim.assessment ?? {}, { hasLegacy: Boolean(legacyInfo(node).material) });
    const note = make('textarea', { rows: '2', maxlength: '2000' });
    note.value = draft?.note ?? '';
    const noteField = field('备注（可选）', note);
    const form = make('div', { class: 'action-form', 'data-testid': 'form-edit_candidate' }, editor.element, assessment.element, noteField, draftNote());
    const save = button('保存候选，仍待确认', { class: 'btn btn-primary', 'data-submit': '1', 'data-testid': 'submit-edit_candidate' }, () => {
      if (applyValidation(editor.validate())) return;
      const payload = { content: editor.read(), assessment: assessment.read() };
      if (note.value) payload.note = note.value;
      sendSubmission({ action: 'edit_candidate', targetClaimId: claim.id, payload });
    });
    form.append(actionNote('旧候选保留为历史并标记 superseded；新候选仍是 candidate，不创建决定或证据。'), make('div', { class: 'action-row' }, save));
    zone.append(form);
    activeDraftCapture = () => ({ content: editor.read(), assessment: assessment.read(), note: note.value });
    return zone;
  }

  function splitItemEditor(index, initial, hasLegacy) {
    const editor = contentEditor(initial, { idPrefix: `split-${index}` });
    const assessment = assessmentEditor({ disposition: 'unreviewed', reviewedLegacyContext: false }, { hasLegacy });
    const fieldset = make('fieldset', { class: 'split-item', 'data-testid': 'split-item' },
      make('legend', { text: `候选 ${index + 1}` }),
      editor.element, assessment.element,
    );
    fieldset.editor = editor;
    fieldset.assessment = assessment;
    return fieldset;
  }

  function buildSplitAction(zone, claim, node, options) {
    const draft = loadDraft({ type: 'claim', claimId: claim.id, mode: 'split' });
    const initialItems = draft?.items?.length ? draft.items : [
      { content: { statement: claim.statement, scope: claim.scope, conditions: claim.conditions, exceptions: claim.exceptions }, assessment: { disposition: 'unreviewed', reviewedLegacyContext: false } },
      { content: { statement: '', scope: [], conditions: [], exceptions: [] }, assessment: { disposition: 'unreviewed', reviewedLegacyContext: false } },
    ];
    const hasLegacy = Boolean(legacyInfo(node).material);
    const itemsHost = make('div', { class: 'split-items' });
    const items = [];
    function addItem(initial) {
      if (items.length >= 5) return;
      const item = splitItemEditor(items.length, initial?.content ?? { statement: '', scope: [], conditions: [], exceptions: [] }, hasLegacy);
      if (initial?.assessment) {
        const select = item.querySelector('select'); if (select) select.value = initial.assessment.disposition ?? 'unreviewed';
        const legacy = item.querySelector('input[type="checkbox"]'); if (legacy) legacy.checked = initial.assessment.reviewedLegacyContext === true;
      }
      items.push(item);
      itemsHost.append(item);
    }
    for (const item of initialItems) addItem(item);
    const add = button('增加候选', { class: 'btn btn-secondary' }, () => {
      if (items.length >= 5) { setStatus('拆分最多 5 项。', { error: true }); return; }
      addItem(null); onFormActivity();
    });
    const remove = button('删除最后一项', { class: 'btn btn-secondary' }, () => {
      if (items.length <= 2) { setStatus('拆分至少保留 2 项。', { error: true }); return; }
      const item = items.pop(); item.remove(); onFormActivity();
    });
    const note = make('textarea', { rows: '2', maxlength: '2000' });
    note.value = draft?.note ?? '';
    const form = make('div', { class: 'action-form', 'data-testid': 'form-split_candidate' }, itemsHost, make('div', { class: 'action-row' }, add, remove), field('备注（可选）', note), draftNote());
    const previewHost = make('div', { class: 'preview-host' });
    const previewButton = button('生成预览', { class: 'btn btn-primary', 'data-preview-generate': '1', 'data-testid': 'preview-split_candidate' }, () => {
      const errors = items.flatMap((item) => item.editor.validate());
      if (items.length < 2 || items.length > 5) errors.push({ control: items[0]?.editor.statement ?? add, message: '拆分需要 2–5 个候选。' });
      if (applyValidation(errors)) return;
      generatePreview('split_candidate', () => ({ items: readSplitItems(), ...(note.value ? { note: note.value } : {}) }), { claim, items: readSplitItems() });
    });
    form.append(actionNote('拆分保存后原候选标记 superseded，所有新候选仍是 candidate；不会确认任何子项。'), make('div', { class: 'action-row' }, previewButton), previewHost);
    zone.append(form);
    function readSplitItems() {
      return items.map((item) => ({ content: item.editor.read(), assessment: item.assessment.read() }));
    }
    activeDraftCapture = () => ({ items: readSplitItems(), note: note.value });
    return zone;
  }

  function buildConfirmAction(zone, claim, node, options, info) {
    const summary = claimSummary(claim);
    zone.append(fullContentElement(claim, '待确认的完整意图'));
    zone.append(actionNote('只确认这一条完整意图；不改实现、测试、其它意图或节点。'));
    if (claim.assessment?.disposition !== 'single') {
      zone.append(make('p', { class: 'notice', text: '准备判断不是 single（可独立决定），不能确认。请先在“整理候选”中保存完整内容与准备判断。' }));
      zone.append(make('div', { class: 'action-row' }, button('先整理候选', { class: 'btn' }, () => openClaim(claim.id, { mode: 'edit', trigger: options.trigger ?? null }))));
      return zone;
    }
    if (!asArray(claim.scope).length) {
      zone.append(make('p', { class: 'notice', text: '确认至少需要一项适用范围；请先整理候选补全。' }));
      return zone;
    }
    if (info.decision && info.shared) {
      zone.append(make('p', { class: 'notice', text: '该节点有共享或复合的 0.1 旧决定；首版不能只确认其中一条来局部替代。请暂缓并人工核对。' }));
      zone.append(make('div', { class: 'action-row' }, button('记录暂缓', { class: 'btn' }, () => openClaim(claim.id, { mode: 'defer', trigger: options.trigger ?? null }))));
      return zone;
    }
    if (info.material && claim.assessment?.reviewedLegacyContext !== true) {
      zone.append(make('p', { class: 'notice', text: '该节点保留了 0.1 旧材料，而这条意图的准备记录没有标记“已核对旧材料”。请先在整理候选中核对并勾选，再确认。' }));
      zone.append(make('div', { class: 'action-row' }, button('先整理候选', { class: 'btn' }, () => openClaim(claim.id, { mode: 'edit', trigger: options.trigger ?? null }))));
      return zone;
    }
    if (info.decision) {
      zone.append(make('div', { class: 'legacy-decision' },
        make('h5', { text: '显式完整重申旧决定' }),
        make('p', {}, make('strong', { text: info.decision.statement ?? '' })),
        make('p', { class: 'muted', text: info.decision.applicability ?? '适用范围未记录' }),
        make('p', { class: 'muted', text: '确认后新 adopt 决定会替代这条旧决定；这是完整重申，不是局部勾选。' }),
      ));
    }
    const previewHost = make('div', { class: 'preview-host' });
    const previewButton = button('生成确认预览', { class: 'btn btn-primary', 'data-preview-generate': '1', 'data-testid': 'preview-confirm_candidate' }, async () => {
      const payload = {};
      if (info.decision) {
        try {
          payload.legacyResolution = { decisionId: info.decision.id, decisionDigest: await digestValue(info.decision) };
        } catch (error) {
          setStatus(`无法计算旧决定摘要：${error.message}`, { error: true, focus: true });
          return;
        }
      }
      generatePreview('confirm_candidate', () => payload, { claim });
    });
    const form = make('div', { class: 'action-form', 'data-testid': 'form-confirm_candidate' }, actionNote(`本节点现行意图 ${summary.x}/${summary.y}；确认只作用于这一条。`), previewButton, previewHost);
    zone.append(form);
    return zone;
  }

  function buildDiscardAction(zone, claim, node, options) {
    zone.append(fullContentElement(claim, '待撤回的候选'));
    const draft = loadDraft({ type: 'claim', claimId: claim.id, mode: 'discard' });
    const reason = make('textarea', { rows: '3', maxlength: '2000' });
    reason.value = draft?.reason ?? '';
    const reasonField = field('撤回原因（必填）', reason);
    const previewHost = make('div', { class: 'preview-host' });
    const previewButton = button('生成撤回预览', { class: 'btn btn-primary', 'data-preview-generate': '1', 'data-testid': 'preview-discard_candidate' }, () => {
      if (applyValidation(reason.value.trim() ? [] : [{ control: reason, message: '撤回原因不能为空。' }])) return;
      generatePreview('discard_candidate', () => ({ reason: reason.value }), { claim });
    });
    const form = make('div', { class: 'action-form', 'data-testid': 'form-discard_candidate' }, reasonField, actionNote('撤回候选提取，不是停止产品行为，也不改变任何决定。'), make('div', { class: 'action-row' }, previewButton), previewHost);
    zone.append(form);
    activeDraftCapture = () => ({ reason: reason.value });
    return zone;
  }

  function buildProposeAction(zone, claim, node, options) {
    const open = openProposalForClaim(claim.id);
    if (open) {
      zone.append(make('p', { class: 'notice', text: `同一 claim 已有待处理修改提案 ${open.id}；请先接受或拒绝它，再提出新提案。` }));
      zone.append(make('div', { class: 'action-row' }, button('查看提案', { class: 'btn' }, () => openProposal(open.id, { trigger: options.trigger ?? null }))));
      return zone;
    }
    const draft = loadDraft({ type: 'claim', claimId: claim.id, mode: 'propose' });
    const editor = contentEditor(draft?.replacement ?? claim, { requireScope: true });
    const rationale = make('textarea', { rows: '3', maxlength: '2000' });
    rationale.value = draft?.rationale ?? '';
    const rationaleField = field('修改理由（必填）', rationale);
    const save = button('提出修改，现行意图不变', { class: 'btn btn-primary', 'data-submit': '1', 'data-testid': 'submit-propose_edit' }, () => {
      const errors = editor.validate();
      if (!rationale.value.trim()) errors.push({ control: rationale, message: '修改理由不能为空。' });
      if (applyValidation(errors)) return;
      sendSubmission({ action: 'propose_edit', targetClaimId: claim.id, payload: { replacement: editor.read(), rationale: rationale.value } });
    });
    const form = make('div', { class: 'action-form', 'data-testid': 'form-propose_edit' }, editor.element, rationaleField, actionNote('创建 open proposal；目标 claim 与现行决定保持不变。'), draftNote(), make('div', { class: 'action-row' }, save));
    zone.append(form);
    activeDraftCapture = () => ({ replacement: editor.read(), rationale: rationale.value });
    return zone;
  }

  function buildRetireAction(zone, claim, node, options) {
    zone.append(fullContentElement(claim, '要停止的完整意图'));
    zone.append(make('p', { class: 'notice', text: '停止要求这项行为；不会删除实现或改变业务代码。' }));
    const draft = loadDraft({ type: 'claim', claimId: claim.id, mode: 'retire' });
    const reason = make('textarea', { rows: '3', maxlength: '2000' });
    reason.value = draft?.reason ?? '';
    const reasonField = field('停止原因（必填）', reason);
    const previewHost = make('div', { class: 'preview-host' });
    const previewButton = button('生成停止预览', { class: 'btn btn-primary', 'data-preview-generate': '1', 'data-testid': 'preview-retire_claim' }, () => {
      if (applyValidation(reason.value.trim() ? [] : [{ control: reason, message: '停止原因不能为空。' }])) return;
      generatePreview('retire_claim', () => ({ reason: reason.value }), { claim });
    });
    const form = make('div', { class: 'action-form', 'data-testid': 'form-retire_claim' }, reasonField, make('div', { class: 'action-row' }, previewButton), previewHost);
    zone.append(form);
    activeDraftCapture = () => ({ reason: reason.value });
    return zone;
  }

  function buildDeferAction(zone, target, options) {
    const draft = loadDraft(target.type === 'claim'
      ? { type: 'claim', claimId: target.claimId, mode: 'defer' }
      : { type: 'proposal', proposalId: target.proposalId, claimId: target.claimId, mode: 'defer' });
    const select = make('select', { id: 'defer-reason' },
      make('option', { value: 'needs_split', text: '需要拆分' }),
      make('option', { value: 'needs_evidence', text: '需要证据' }),
      make('option', { value: 'needs_decision', text: '需要产品决定' }),
      make('option', { value: 'other', text: '其它（备注必填）' }),
    );
    select.value = draft?.reason ?? 'needs_decision';
    const note = make('textarea', { rows: '3', maxlength: '2000' });
    note.value = draft?.note ?? '';
    const noteField = field('备注（reason=other 时必填）', note);
    const save = button('记录暂缓，不改变生命周期', { class: 'btn btn-primary', 'data-submit': '1', 'data-testid': 'submit-defer' }, () => {
      const errors = [];
      if (select.value === 'other' && !note.value.trim()) errors.push({ control: note, message: '选择“其它”时必须填写备注。' });
      if (applyValidation(errors)) return;
      const payload = { reason: select.value };
      if (note.value) payload.note = note.value;
      if (target.type === 'claim') sendSubmission({ action: 'defer', targetClaimId: target.claimId, payload });
      else sendSubmission({ action: 'defer', targetProposalId: target.proposalId, payload });
    });
    const form = make('div', { class: 'action-form', 'data-testid': 'form-defer' }, field('暂缓原因', select), noteField, actionNote('只保存暂缓原因；claim/proposal 生命周期与现行决定不变。刷新后队列仍从 reviews 派生。'), draftNote(), make('div', { class: 'action-row' }, save));
    zone.append(form);
    activeDraftCapture = () => ({ reason: select.value, note: note.value });
    return zone;
  }

  function buildAcceptAction(zone, proposal, claim, node, options) {
    const info = legacyInfo(node);
    zone.append(contentDiffElement(claim, proposal.replacement, '接受修改：现行意图与拟议内容'));
    zone.append(make('p', { class: 'muted', text: `修改理由：${proposal.rationale ?? '未记录'}` }));
    if (info.material && claim.assessment?.reviewedLegacyContext !== true) {
      zone.append(make('p', { class: 'notice', text: '目标节点保留了 0.1 旧材料，而现行意图的准备记录没有标记“已核对旧材料”；接受修改不能绕过这一步。' }));
      return zone;
    }
    if (info.decision) {
      zone.append(make('p', { class: 'notice', text: '目标节点仍有未对齐的 0.1 旧决定；接受提案不能在首版替代它。请先人工核对或暂缓。' }));
      return zone;
    }
    const previewHost = make('div', { class: 'preview-host' });
    const previewButton = button('生成接受预览', { class: 'btn btn-primary', 'data-preview-generate': '1', 'data-testid': 'preview-accept_proposal' }, () => generatePreview('accept_proposal', () => ({}), { proposal, claim }));
    const form = make('div', { class: 'action-form', 'data-testid': 'form-accept_proposal' }, actionNote('新 claim 完全采用 replacement；旧 claim 与原决定保留为历史并标记 superseded。'), make('div', { class: 'action-row' }, previewButton), previewHost);
    zone.append(form);
    return zone;
  }

  function buildRejectAction(zone, proposal, claim, options) {
    zone.append(make('p', { class: 'muted', text: `现行意图：${claim?.statement ?? proposal.targetClaimId}` }));
    const draft = loadDraft({ type: 'proposal', proposalId: proposal.id, claimId: claim?.id, mode: 'reject' });
    const reason = make('textarea', { rows: '3', maxlength: '2000' });
    reason.value = draft?.reason ?? '';
    const reasonField = field('拒绝原因（必填）', reason);
    const save = button('拒绝提案，保留现行意图', { class: 'btn btn-primary', 'data-submit': '1', 'data-testid': 'submit-reject_proposal' }, () => {
      if (applyValidation(reason.value.trim() ? [] : [{ control: reason, message: '拒绝原因不能为空。' }])) return;
      sendSubmission({ action: 'reject_proposal', targetProposalId: proposal.id, payload: { reason: reason.value } });
    });
    const form = make('div', { class: 'action-form', 'data-testid': 'form-reject_proposal' }, reasonField, actionNote('仅关闭提案；目标 claim 与现行决定不变。'), draftNote(), make('div', { class: 'action-row' }, save));
    zone.append(form);
    activeDraftCapture = () => ({ reason: reason.value });
    return zone;
  }

  function buildProposalActionZone(proposal, claim, node, mode, options) {
    const zone = make('section', { class: 'action-zone', 'aria-labelledby': 'action-zone-title', 'data-testid': 'proposal-action-zone' });
    zone.append(make('h4', { id: 'action-zone-title', text: '提案动作' }));
    activeDraftCapture = null;
    previewState = null;
    if (proposal.status !== 'open') {
      zone.append(make('p', { class: 'muted', text: `这个提案已是 ${labels.proposalStatus[proposal.status] ?? proposal.status}，不能再操作。` }));
      return zone;
    }
    if (!current.writable || writeBlocked) {
      zone.append(make('p', { class: 'notice', text: writeBlocked ? '保存结果待核对，已停写。' : `当前只读：${current.readOnlyReason || '未说明原因'}` }));
      return zone;
    }
    if (mode === 'accept') return buildAcceptAction(zone, proposal, claim, node, options);
    if (mode === 'reject') return buildRejectAction(zone, proposal, claim, options);
    if (mode === 'defer') return buildDeferAction(zone, { type: 'proposal', proposalId: proposal.id, claimId: claim?.id }, options);
    const actions = make('div', { class: 'intent-actions' });
    actions.append(button(labels.action.accept_proposal, { class: 'btn' }, () => openProposal(proposal.id, { mode: 'accept' })));
    actions.append(button(labels.action.reject_proposal, { class: 'btn' }, () => openProposal(proposal.id, { mode: 'reject' })));
    actions.append(button(labels.action.defer, { class: 'btn' }, () => openProposal(proposal.id, { mode: 'defer' })));
    zone.append(actions);
    return zone;
  }

  function buildClaimPanel(claim, node, mode, options) {
    const wrapper = make('article', { class: 'panel-claim', 'data-testid': 'claim-panel' });
    wrapper.append(panelHeaderForClaim(claim, node));
    const content = make('section', { class: 'panel-section' }, make('h4', { text: '期望内容（完整四字段）' }), fullContentElement(claim), paragraph('muted', '未记录的条件/例外不等于不存在，也不等于无条件适用。'));
    wrapper.append(content);
    wrapper.append(make('section', { class: 'panel-section' }, make('h4', { text: '准备判断' }), paragraph('muted', `准备判断：${labels.disposition[claim.assessment?.disposition] ?? '未审阅'}；只有 single 才能确认。内容摘要与 review 引用见折叠的内部 ID。`)));
    wrapper.append(evidenceSection(node));
    wrapper.append(verificationSection(node));
    wrapper.append(historySection(claim, node));
    wrapper.append(claimActionZone(claim, node, mode, options));
    return wrapper;
  }

  function buildProposalPanel(proposal, claim, node, mode, options) {
    const wrapper = make('article', { class: 'panel-proposal', 'data-testid': 'proposal-panel' });
    wrapper.append(panelHeaderForProposal(proposal, claim, node));
    wrapper.append(make('section', { class: 'panel-section' }, make('h4', { text: '现行意图' }), fullContentElement(claim)));
    wrapper.append(make('section', { class: 'panel-section' }, make('h4', { text: '拟议完整内容' }), fullContentElement(proposal.replacement), paragraph('muted', `理由：${proposal.rationale ?? '未记录'}`)));
    wrapper.append(make('section', { class: 'panel-section' }, make('h4', { text: '四字段对照' }), contentDiffElement(claim, proposal.replacement, '原文 / 拟议')));
    wrapper.append(evidenceSection(node));
    wrapper.append(verificationSection(node));
    wrapper.append(historySection(claim, node));
    wrapper.append(buildProposalActionZone(proposal, claim, node, mode, options));
    return wrapper;
  }

  function showMissingTarget(kind, id) {
    panelTarget = null;
    updateQuery(null, null, 'replace');
    panelBody.replaceChildren();
    panelTitle.textContent = '选择一条意图';
    panelClose.hidden = true;
    const list = make('div', {});
    list.innerHTML = helpers.renderDirectory(current.state, { writable: current.writable && !writeBlocked, readOnlyReason: current.readOnlyReason, progress: featureProgressCardLinesFor(current.state), currentWork: currentWorkByNode(current.state) });
    panelBody.append(make('p', { class: 'muted', text: `${kind} ${id} 不在当前状态中（可能已被替代或关闭）。已回到意图列表。` }), list);
    setStatus(`${kind} ${id} 不在当前状态；已回到列表。`, { error: true, focus: true });
  }

  function normalizeMode(mode) {
    return ({
      edit_candidate: 'edit', split_candidate: 'split', discard_candidate: 'discard',
      confirm_candidate: 'confirm', propose_edit: 'propose', accept_proposal: 'accept',
      reject_proposal: 'reject', retire_claim: 'retire', defer: 'defer',
    })[mode] || mode || 'view';
  }

  function syncGraphToNode(nodeId) {
    if (!graphApi?.selectNode) return;
    if (location.hash.slice(1) === nodeAnchor(nodeId)) return;
    suppressGraphHook = true;
    try { graphApi.selectNode(nodeId, true); } finally { suppressGraphHook = false; }
  }

  function openClaim(claimId, options = {}) {
    if (historySelection) return;
    versionDiffApi?.close();
    const claim = claimById(claimId);
    if (!claim) { showMissingTarget('意图', claimId); return; }
    const node = nodeForClaim(claim);
    const mode = normalizeMode(options.mode);
    formRevision += 1;
    panelTarget = { type: 'claim', claimId, mode, proposalId: options.proposalId ?? null, trigger: options.trigger ?? null };
    captureReviewBasis();
    if (!options.fromUrl) rememberMode(panelTarget, mode);
    syncGraphToNode(claim.nodeId);
    panelTitle.textContent = `意图评审 · ${labels.claimStatus[claim.status] ?? claim.status}`;
    panelBody.replaceChildren(buildClaimPanel(claim, node, mode, options));
    panelClose.hidden = false;
    if (!options.fromUrl) updateQuery(claim.id, null, 'push');
    if (options.focus !== false) focusPanelTitle();
  }

  function openProposal(proposalId, options = {}) {
    if (historySelection) return;
    versionDiffApi?.close();
    const proposal = proposalById(proposalId);
    if (!proposal) {
      if (options.claimId) { openClaim(options.claimId, { fromUrl: true, focus: options.focus }); setStatus(`提案 ${proposalId} 不在当前状态中（可能已关闭）。`, { error: true, focus: true }); }
      else showMissingTarget('提案', proposalId);
      return;
    }
    const claim = claimById(proposal.targetClaimId);
    if (!claim) {
      panelTarget = null;
      updateQuery(null, null, 'replace');
      panelBody.replaceChildren(paragraph('muted', `提案的目标意图 ${proposal.targetClaimId} 不在当前状态中；已回到意图列表。`));
      panelTitle.textContent = '修改提案';
      panelClose.hidden = true;
      setStatus('提案目标意图缺失，已回到列表。', { error: true, focus: true });
      return;
    }
    const node = nodeForClaim(claim);
    const mode = normalizeMode(options.mode);
    formRevision += 1;
    panelTarget = { type: 'proposal', proposalId, claimId: claim.id, mode, trigger: options.trigger ?? null };
    captureReviewBasis();
    if (!options.fromUrl) rememberMode(panelTarget, mode);
    syncGraphToNode(claim.nodeId);
    panelTitle.textContent = `修改提案 · ${labels.proposalStatus[proposal.status] ?? proposal.status}`;
    panelBody.replaceChildren(buildProposalPanel(proposal, claim, node, mode, options));
    panelClose.hidden = false;
    if (!options.fromUrl) updateQuery(claim.id, proposal.id, 'push');
    if (options.focus !== false) focusPanelTitle();
  }

  function updateQuery(claimId, proposalId, mode = 'push') {
    try {
      const url = new URL(location.href);
      if (claimId) url.searchParams.set('claim', claimId); else url.searchParams.delete('claim');
      if (proposalId) url.searchParams.set('proposal', proposalId); else url.searchParams.delete('proposal');
      const next = url.pathname + url.search + url.hash;
      if (next === location.pathname + location.search + location.hash) return;
      history[mode + 'State'](null, '', next);
    } catch { /* Embedded viewers can restrict history. */ }
  }

  function closePanel(options = {}) {
    if (historySelection) return;
    const trigger = panelTarget?.trigger;
    const target = panelTarget;
    formRevision += 1;
    panelTarget = null;
    activeDraftCapture = null;
    previewState = null;
    panelTitle.textContent = '选择一条意图';
    panelBody.replaceChildren(paragraph('muted', '从左侧图谱、意图目录或暂缓队列选择节点/意图/提案，再在这里查看完整内容并执行动作。'));
    panelClose.hidden = true;
    clearStatus();
    updateQuery(null, null, 'push');
    if (options.focus === false) return;
    const fullscreenWorkspace = panel.closest('.continuity-fullscreen-host');
    if (fullscreenWorkspace) {
      // The ordinary directory is hidden in fullscreen; return to the actual
      // visible graph instead of trying to focus an offscreen directory button.
      fullscreenWorkspace.querySelector('#graph-viewport')?.focus({ preventScroll: true });
      return;
    }
    let focusTarget = trigger && trigger.isConnected ? trigger : null;
    let targetStillCurrent = true;
    if (target?.type === 'claim') {
      const claim = claimById(target.claimId);
      targetStillCurrent = Boolean(claim && (claim.status === 'candidate' || claim.status === 'confirmed'));
      if (!targetStillCurrent) {
        const nodeId = claim?.nodeId;
        focusTarget = nodeId ? doc.querySelector(`[data-open-node="${cssEscape(nodeId)}"]`) : null;
      }
    }
    if (target?.type === 'proposal') {
      const proposal = proposalById(target.proposalId);
      targetStillCurrent = Boolean(proposal && proposal.status === 'open');
      if (!targetStillCurrent) {
        const claim = proposal ? claimById(proposal.targetClaimId) : null;
        focusTarget = claim ? doc.querySelector(`[data-open-node="${cssEscape(claim.nodeId)}"]`) : null;
      }
    }
    if (targetStillCurrent && !focusTarget && target?.type === 'claim') focusTarget = doc.querySelector(`[data-open-claim="${cssEscape(target.claimId)}"]`);
    if (targetStillCurrent && !focusTarget && target?.type === 'proposal') focusTarget = doc.querySelector(`[data-open-proposal="${cssEscape(target.proposalId)}"]`);
    if (targetStillCurrent && !focusTarget && target?.type === 'node') focusTarget = doc.querySelector(`[data-open-node="${cssEscape(target.nodeId)}"]`);
    (focusTarget || doc.querySelector('#intent-directory-title'))?.focus({ preventScroll: true });
  }

  function cssEscape(value) {
    if (typeof CSS !== 'undefined' && CSS.escape) return CSS.escape(String(value));
    return String(value).replace(/["\\]/g, '\\$&');
  }

  function routeFromUrl(options = {}) {
    if (historySelection) return;
    const params = new URLSearchParams(location.search);
    const claimId = options.claimId !== undefined ? options.claimId : params.get('claim');
    const proposalId = options.proposalId !== undefined ? options.proposalId : params.get('proposal');
    const hash = options.hash !== undefined ? String(options.hash).replace(/^#/, '') : location.hash.slice(1);
    if (proposalId) {
      const proposal = proposalById(proposalId);
      let mode = 'view';
      if (proposal && proposal.status === 'open') {
        const remembered = normalizeMode(rememberedMode({ type: 'proposal', proposalId }));
        if (remembered !== 'view' && loadDraft({ type: 'proposal', proposalId, mode: remembered })) mode = remembered;
      }
      openProposal(proposalId, { fromUrl: true, focus: options.focus !== false, claimId, mode });
      return;
    }
    if (claimId) {
      const claim = claimById(claimId);
      let mode = 'view';
      if (claim && (claim.status === 'candidate' || claim.status === 'confirmed')) {
        const remembered = normalizeMode(rememberedMode({ type: 'claim', claimId }));
        if (remembered !== 'view' && loadDraft({ type: 'claim', claimId, mode: remembered })) mode = remembered;
      }
      openClaim(claimId, { fromUrl: true, focus: options.focus !== false, mode });
      return;
    }
    if (hash) {
      const node = asArray(current.state?.nodes).find((item) => nodeAnchor(item.id) === hash);
      if (node) {
        if (graphApi?.selectNode) {
          suppressGraphHook = true;
          graphApi.selectNode(node.id, true);
          suppressGraphHook = false;
        }
        openNode(node.id, { focus: options.focus !== false });
        return;
      }
    }
    if (panelTarget) closePanel({ focus: options.focus !== false });
  }

  // `?work=` opens the work panel and leaves the review form alone; the review
  // params are restored independently by routeFromUrl (or, when there are none,
  // simply never touched).
  function workIdFromUrl() {
    const value = new URLSearchParams(location.search).get('work');
    return value || null;
  }

  function restoreWorkFromUrl(options = {}) {
    if (historySelection) return false;
    const workId = workIdFromUrl();
    if (!workId) {
      if (workView) closeWorkPanel({ focus: false });
      return false;
    }
    const work = workProjectionFor(current.state, workId);
    const unchanged = workView && workView.workId === workId && workView.mode !== 'editor';
    if (unchanged) { workView.work = work; renderWorkPanel(); return true; }
    openWorkUri(workId, 'detail', { url: false, focus: options.focus ?? false });
    return true;
  }

  function renderDirectoryHosts(options = {}) {
    if (directoryHost) {
      directoryHost.innerHTML = helpers.renderDirectory(current.state, {
        writable: current.writable && !writeBlocked,
        readOnlyReason: current.readOnlyReason || (writeBlocked ? '保存结果待核对，已停写' : ''),
        progress: featureProgressCardLinesFor(current.state),
        currentWork: currentWorkByNode(current.state),
      });
    }
    if (deferHost) deferHost.innerHTML = helpers.renderDeferQueue(current.state);
    renderRoadmapHosts();
    renderCurrentRoadmapPanel();
    // A directory repaint does not have to repaint the work panel: a state re-read
    // may land while the human is typing in a draft, and rebuilding that panel
    // would throw away its form element, focus and caret. Only the saved works of
    // a Feature change, so the "related work" block inside an open node panel is
    // refreshed in place instead of the whole editor. A state-driven repaint must
    // never rebuild the work editor while history is active (any reason: loading, a
    // snapshot 403, a read-only landing): the editor DOM/inputs are preserved and
    // only its related-work block refreshes. Explicit user open/edit/save calls
    // `renderWorkPanel` directly and never routes through this guard.
    if (historySelection) { refreshNodeWorkSection(); return; }
    if (options.workPanel !== false) renderWorkPanel();
    else refreshNodeWorkSection();
  }

  function updateGraph() {
    const identity = {key:currentSnapshotKey(),label:`当前 · v${current.stateVersion}`,current:true};
    // A verified Now re-read always lands through setCurrentSnapshot: the graph
    // keeps this as the Now kept underneath any historical view and decides when
    // to show it. Whether a saved version is on screen, a read is in flight, or
    // the canvas is mid-transition, review never repaints the canvas from here —
    // it only tells the graph what the current truth is.
    graphApi?.setCurrentSnapshot?.(graphDataFromState(current.state), identity);
  }

  async function readServerState() {
    const response = await fetch('/api/state', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    let body = null;
    try { body = await response.json(); } catch { body = null; }
    if (!response.ok || body?.ok === false) {
      const error = new Error(body?.error?.message || `读取状态失败（HTTP ${response.status}）`);
      error.code = body?.error?.code || body?.code || `http_${response.status}`;
      error.status = response.status;
      error.body = body;
      throw error;
    }
    return body;
  }

  function applyServerState(body, options = {}) {
    const nextVersion = body.currentStateVersion ?? body.state?.stateVersion ?? current.stateVersion;
    const nextDigest = body.currentDigest || body.fileDigest || current.fileDigest;
    // A slow `/api/state` read can resolve after a newer one already landed (or after
    // a verified write bumped the version). Appending a strictly older version would
    // roll the current state — and the canvas the human is about to write against —
    // back to a superseded snapshot. Drop such a stale landing; equal-version reads
    // still apply (e.g. a same-version writability/digest refresh or `applyFreshState`
    // re-applying the latest body after a `stale_state`).
    if (Number.isSafeInteger(nextVersion) && Number.isSafeInteger(current.stateVersion) && nextVersion < current.stateVersion) {
      return false;
    }
    const changed = nextVersion !== current.stateVersion || (nextDigest && current.fileDigest && nextDigest !== current.fileDigest);
    current = {
      ...current,
      state: body.state ?? current.state,
      stateVersion: nextVersion,
      fileDigest: nextDigest,
      writable: body.writable === true,
      readOnlyReason: body.readOnlyReason || '',
      viewStatus: body.viewStatus ?? current.viewStatus,
      timelineHistory: body.timelineHistory ?? null,
    };
    stateIdentity = body.stateIdentity || stateIdentity;
    stateLocation = body.stateLocation || stateLocation;
    if (changed && previewState) invalidatePreview('状态版本/摘要已变化，预览与勾选已失效；请重新生成预览。');
    // A rendered compound review target (claim/proposal) was read against the
    // previous baseline. Enforcement of the resulting stale-basis write block is
    // `reviewBasisIsStale()` inside generate/submit; this flag only drives a
    // one-time notice so the human knows why. The draft is preserved; if the target
    // really changed they must re-open it. Only review targets (a claim/proposal
    // form that can be written from) qualify — a `node` panel's work save changes
    // the version too, but that is a work read-back, not a stale review target, and
    // must not raise a review advisory over its own "saved" receipt.
    staleReviewBasis = Boolean(changed && !historySelection
      && panelTarget && panelTarget.type !== 'node');
    // A work preview is bound to the version/digest it was generated against.
    // When that changes, the preview can no longer be saved against the new
    // state: drop it in place (never a rebuild, never a touch of a running save)
    // so the display cannot mislead a human into saving a stale preview.
    if (changed) invalidateWorkPreviewInPlace('状态版本/摘要已变化：工作预览已失效，请重新生成预览后再保存。');
    updateHeader();
    updateSubmitEnabled();
    // A historical read must not rebuild either editor: the review form and the
    // work panel keep the same DOM, inputs, selection and caret, so only the
    // non-editor directories are repainted in place. `options.preserveEditors` is
    // computed per request by `refreshState`/`timelineApi.refresh` from that read's
    // own captured history visit — so a read that began during history, or that saw
    // history entered/left mid-flight, preserves the editors even after the reader
    // returned to Now, while a plain read at Now rebuilds them normally.
    const preserveEditors = options.preserveEditors === true;
    if (!preserveEditors) renderDirectoryHosts({ workPanel: options.workPanel !== false });
    else {
      renderDirectoryHosts({ workPanel: false });
      // A preserved work editor must still reflect a read-only/stop-write landing
      // (or recovery) in place: disable/restore its preview/save without a rebuild.
      if (workView) applyWorkWritabilityInPlace();
    }
    updateGraph();
    timelineApi?.update(current.state, current.timelineHistory);
    graphTimeApi?.update(current.state, current.timelineHistory);
    if (pending) inspectPending();
    return changed;
  }

  async function fetchState(options = {}) {
    return applyServerState(await readServerState(), options);
  }

  // Whether a state read that captured `startedInHistory`/`generation` at its start
  // must preserve the editors when it lands: it began during history, history is
  // active now, or history was entered/left while it was in flight. Pure per-read
  // function of the captured values plus the live booleans — no shared mutable read
  // state — so concurrent reads cannot corrupt each other.
  function shouldPreserveEditors(startedInHistory, generation) {
    return startedInHistory || Boolean(historySelection) || historyVisitGeneration !== generation;
  }

  async function refreshState(options = {}) {
    // A window-focus/visibility/return-to-now state read is a pure GET that must not
    // reset an editor the human is working in. It captures, per request, whether
    // history was active and the history visit-generation at start; the outcome is
    // recomputed from those locals when the body lands (in `applyServerState`) and in
    // `catch`/`markReadOnly`. Nothing is held in a shared variable, so an unrelated
    // read starting/landing in between cannot make this one rebuild protected DOM.
    const startedInHistory = Boolean(historySelection);
    const generation = historyVisitGeneration;
    const wasQuiet = Boolean(options.quiet);
    try {
      const body = await readServerState();
      const changed = applyServerState(body, {
        ...options,
        preserveEditors: shouldPreserveEditors(startedInHistory, generation),
      });
      // The landing already preserved the editors when needed; only rebuild/restore
      // the review form when this read is a plain one at Now. A rebuild via
      // `restorePanel()` re-captures the basis from the (new) live state, so it must
      // not run for a target whose captured basis no longer matches the state that
      // just landed — that would silently re-bind an old draft/preview to the new
      // version/digest. The one exception is `options.rebaseOnSuccess`: the read-back
      // of THIS target's own verified write, where the form should reopen in its
      // saved (view) state against the new baseline. In every other case the form is
      // left in place and guarded by `reviewBasisIsStale()` on the next write; only a
      // genuine re-open rebases.
      if (shouldPreserveEditors(startedInHistory, generation)) return changed;
      if (options.restore !== false && panelTarget && (changed || options.forceRestore)) {
        if (options.rebaseOnSuccess || !reviewBasisIsStale()) restorePanel();
        else if (previewState) invalidatePreview('状态已在你应用预览后变化：为避免把旧内容绑定到新的版本/摘要，请重新打开该目标再提交。');
      }
      if (shouldPreserveEditors(startedInHistory, generation)) return changed;
      // After a rebuild, remind the human that the open review target was read
      // against a previous baseline; the draft is kept, but the write should be
      // re-checked or the target re-opened rather than submitted blind. This notice
      // never runs on a `quiet` re-read (a save read-back or background event) so it
      // cannot overwrite a just-shown save receipt; the flag persists for a later
      // non-quiet interaction.
      if (staleReviewBasis && !wasQuiet) {
        staleReviewBasis = false;
        setStatus('状态在你查看期间已变化：当前评审目标基于旧记录，请核对内容后重新生成预览或重开目标再提交。', { focus: false });
      }
      if (options.route) routeFromUrl({ focus: options.focus !== false });
      return changed;
    } catch (error) {
      handleError(error, { quiet: options.quiet });
      return false;
    }
  }

  function restorePanel() {
    const target = panelTarget;
    if (!target) return;
    if (target.type === 'node') openNode(target.nodeId, { focus: false, trigger: target.trigger });
    else if (target.type === 'claim') openClaim(target.claimId, { fromUrl: true, focus: false, mode: target.mode, trigger: target.trigger });
    else if (target.type === 'proposal') openProposal(target.proposalId, { fromUrl: true, focus: false, mode: target.mode, trigger: target.trigger, claimId: target.claimId });
  }

  async function generatePreview(action, collectPayload, context) {
    if (historySelection) return;
    if (busy) return;
    // Never generate a preview from a stopped or read-only state; do not rely on
    // the disabled button or the server alone.
    if (writeBlocked || !current.writable) {
      setStatus('当前只读或已停写，不能生成预览。', { error: true, focus: true });
      return;
    }
    // A target opened against an older baseline must not generate a preview that
    // would be applied as if it described the current state: re-check/re-open first.
    if (reviewBasisIsStale()) {
      rejectStaleReviewBasis('预览');
      return;
    }
    if (previewState) invalidatePreview();
    let payload;
    try { payload = collectPayload(); } catch (error) { setStatus(error.message, { error: true, focus: true }); return; }
    const target = panelTarget;
    if (!target) return;
    const request = {
      projectId,
      action,
      payload,
      expectedStateVersion: current.stateVersion,
      expectedDigest: current.fileDigest,
    };
    if (target.type === 'proposal') request.targetProposalId = target.proposalId;
    else request.targetClaimId = target.claimId;
    const revisionAtRequest = formRevision;
    // The version+digest this preview request itself is built against; both are
    // re-checked after the await so a state change mid-flight cannot let the
    // preview be applied to a different baseline.
    const requestBasis = { stateVersion: request.expectedStateVersion, digest: request.expectedDigest };
    setStatus('正在生成预览…', { focus: false });
    setBusy(true);
    try {
      const response = await postJson('/api/preview', request);
      if (revisionAtRequest !== formRevision || panelTarget !== target) {
        setStatus('预览响应返回前表单或目标已变化；这次预览未应用。请重新生成预览。', { error: true, focus: true, code: 'preview_discarded' });
        return;
      }
      // The request's own basis must still be current, independent of whatever
      // version the response echoes.
      if (requestBasis.stateVersion !== current.stateVersion
        || (requestBasis.digest && current.fileDigest && requestBasis.digest !== current.fileDigest)) {
        setStatus('预览生成期间状态已变化；这次预览基于旧的保存状态，未应用。请刷新并重新生成预览。', { error: true, focus: true, code: 'stale_preview_basis' });
        return;
      }
      if (response.currentStateVersion !== undefined && response.currentStateVersion !== current.stateVersion) {
        setStatus('预览返回时状态版本已变化；这次预览未应用。请先刷新并重新生成预览。', { error: true, focus: true, code: 'stale_state' });
        return;
      }
      const payload = response.preview ?? response;
      const plan = payload.plan ?? response.plan;
      const preview = {
        digest: response.previewDigest ?? payload.previewDigest,
        plan,
        attestations: response.attestations ?? payload.attestations ?? plan?.attestations ?? [],
        request,
      };
      const host = panelBody.querySelector('.preview-host');
      if (host) {
        host.replaceChildren(previewElement(preview, {
          action,
          claim: context.claim ?? claimById(target.claimId),
          proposal: context.proposal,
          items: context.items,
          target,
        }));
        host.querySelector('#preview-title')?.focus({ preventScroll: true });
      }
      setStatus('预览已生成；请核对四字段差异、影响清单并完成勾选。', { focus: false });
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  }

  function cloneJson(value) {
    if (value === undefined) return undefined;
    if (typeof structuredClone === 'function') return structuredClone(value);
    return JSON.parse(JSON.stringify(value));
  }

  function submitPreviewAction(context) {
    if (!previewState) { setStatus('预览不存在或已失效，请重新生成预览。', { error: true, focus: true }); return; }
    if (!previewState.digest) { setStatus('预览摘要缺失，请重新生成。', { error: true, focus: true }); return; }
    // The preview payload was built against the version+digest that existed when
    // the preview request was made. If the state has since moved on, this preview
    // describes a baseline that is no longer current: submitting it would apply an
    // old-basis write to a new baseline. Refuse and require a fresh preview rather
    // than silently re-binding to the latest state. (The block is normally already
    // removed in place by applyServerState on change; this closes any leftover-DOM
    // race, e.g. a refresh landing between render and click.)
    const basis = previewState.request ?? {};
    if (basis.expectedStateVersion !== current.stateVersion || basis.expectedDigest !== current.fileDigest) {
      invalidatePreview('状态版本/摘要已在预览后变化：预览基于旧的保存状态，已停用；请重新生成预览后再保存。');
      setStatus('状态已在预览后变化：这次预览基于旧的保存状态，未提交。请重新生成预览。', { error: true, focus: true, code: 'stale_preview_basis' });
      return;
    }
    const target = previewState.context?.target ?? panelTarget;
    if (!target || panelTarget !== target) {
      setStatus('提交目标已在预览后变化；这次预览未应用，请重新生成预览。', { error: true, focus: true });
      return;
    }
    const payload = cloneJson(previewState.request?.payload ?? {});
    payload.previewDigest = previewState.digest;
    const attestations = chosenAttestations();
    for (const [key, value] of Object.entries(attestations)) {
      if (key === 'legacyResolution') {
        const existing = payload.legacyResolution ?? {};
        const decision = previewState.plan?.legacy?.decisions?.[0];
        const decisionId = existing.decisionId ?? decision?.id;
        const decisionDigest = existing.decisionDigest ?? previewState.request?.payload?.legacyResolution?.decisionDigest;
        if (!decisionId || !decisionDigest || value.fullRestatementAttested !== true) {
          setStatus('旧决定摘要缺失或未勾选完整重申，请重新生成预览并完成勾选。', { error: true, focus: true });
          return;
        }
        payload.legacyResolution = { decisionId, decisionDigest, fullRestatementAttested: true };
      } else {
        payload[key] = value;
      }
    }
    if (target.type === 'proposal') sendSubmission({ action: context.action, targetProposalId: target.proposalId, payload });
    else if (target.type === 'claim') sendSubmission({ action: context.action, targetClaimId: target.claimId, payload });
  }

  async function postJson(path, body) {
    if (historySelection) throw new Error('历史模式只读，请回到现在后再操作。');
    const response = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Review-Action': '1' },
      body: JSON.stringify(body),
    });
    let data = null;
    try { data = await response.json(); } catch { data = null; }
    if (!response.ok || data?.ok === false) {
      const info = data?.error ?? {};
      const error = new Error(info.message || data?.message || `请求失败（HTTP ${response.status}）`);
      error.code = info.code || data?.code || data?.outcome || `http_${response.status}`;
      error.status = response.status;
      error.body = data;
      throw error;
    }
    return data;
  }

  async function sendSubmission(command) {
    if (historySelection) return;
    if (busy) return;
    if (writeBlocked || !current.writable) { setStatus('当前只读、已停写或保存结果待核对，已停写；不要重复确认。', { error: true, focus: true }); return; }
    // A submit carried by an old-DOM callback (same target, refreshed state) must
    // not send old content against a new baseline: require re-check/re-open.
    if (reviewBasisIsStale()) { rejectStaleReviewBasis('提交'); return; }
    if (pending) { setStatus('已有未决提交；只能重试原请求，不能生成新 key。请先处理顶部未决提交提示。', { error: true, focus: true }); showPendingBanner(); return; }
    if (previewActions.has(command.action) && !previewState) { setStatus('这个动作必须先由服务端生成预览。', { error: true, focus: true }); return; }
    const target = panelTarget;
    if (!target) return;
    const request = {
      projectId,
      action: command.action,
      payload: command.payload,
      expectedStateVersion: current.stateVersion,
      expectedDigest: current.fileDigest,
    };
    if (command.targetProposalId) request.targetProposalId = command.targetProposalId;
    else request.targetClaimId = command.targetClaimId;
    request.idempotencyKey = crypto.randomUUID();
    const record = {
      key: pendingKey(target),
      projectId,
      identity: stateIdentity,
      target: { type: target.type, claimId: target.claimId, proposalId: target.proposalId, mode: target.mode },
      request,
      expectedStateVersion: current.stateVersion,
      expectedDigest: current.fileDigest,
      lastObservedVersion: current.stateVersion,
      sentAt: new Date().toISOString(),
    };
    pending = record;
    savePending(record);
    setStatus('正在保存…', { focus: false });
    setBusy(true);
    try {
      const response = await postJson('/api/reviews', request);
      await handleSuccess(response, command.action, target);
    } catch (error) {
      if (error instanceof TypeError || !error.status) {
        setStatus('没有拿到提交结果（网络或页面中断）。已保留原请求；只能重试同一请求，禁止另生成 key。', { error: true, focus: true });
        showPendingBanner();
      } else {
        handleError(error);
      }
    } finally {
      setBusy(false);
    }
  }

  async function retryPending() {
    if (historySelection) return;
    if (!pending || busy) return;
    if (pendingBanner?.dataset.state === 'history_not_verifiable' || writeBlocked) {
      setStatus('历史不可核验，已停写；请人工核对，不提供一键重放。', { error: true, focus: true });
      return;
    }
    setStatus('正在重试原请求…', { focus: false });
    setBusy(true);
    try {
      const response = await postJson('/api/reviews', pending.request);
      const target = pending.target;
      await handleSuccess(response, pending.request.action, target, true);
    } catch (error) {
      if (error instanceof TypeError || !error.status) setStatus('重试仍未拿到结果；继续保留原请求，只能再次重试。', { error: true, focus: true });
      else handleError(error);
    } finally {
      setBusy(false);
    }
  }

  async function handleSuccess(response, action, target, wasReplay = false) {
    const outcome = response.outcome ?? 'saved';
    const reviewId = response.reviewId ?? '';
    const commitStatus = response.commitStatus ?? 'verified';
    clearPending();
    if (target) clearDraft({ type: target.type, claimId: target.claimId, proposalId: target.proposalId, mode: target.mode });
    previewState = null;
    if (panelTarget) panelTarget.mode = 'view';
    const outcomeText = outcome === 'replayed' ? '已重放原提交（没有新增 review）' : outcome === 'saved_view_pending' ? '决定已保存，静态地图待更新' : '已保存并核验';
    setStatus(`${outcomeText}。review：${reviewId || '未记录'}；状态版本：${response.resultingStateVersion ?? '未记录'}；commitStatus：${commitStatus}。`, { focus: true, code: outcome });
    if (response.currentDigest || response.currentStateVersion) {
      if (response.currentStateVersion !== undefined) current.stateVersion = response.currentStateVersion;
      if (response.currentDigest) current.fileDigest = response.currentDigest;
      if (response.viewStatus !== undefined) current.viewStatus = response.viewStatus;
      updateHeader();
    }
    if (commitStatus !== 'verified') {
      writeBlocked = true;
      setStatus('保存结果未核验或未知，已停写。不要重复确认；请按终端/备份记录人工核对。', { error: true, focus: true, code: commitStatus });
      return;
    }
    if (outcome === 'saved_view_pending') {
      const renderButton = button('仅重生成视图', { class: 'btn btn-secondary', 'data-testid': 'render-view' }, renderView);
      statusBox?.append(renderButton);
    }
    await refreshState({ restore: true, route: false, forceRestore: true, rebaseOnSuccess: true });
    if (outcome === 'saved_view_pending') {
      setStatus('决定已保存，静态地图待更新。可仅重生成视图，不会新增 review。', { focus: true });
      statusBox?.append(button('仅重生成视图', { class: 'btn btn-secondary', 'data-testid': 'render-view' }, renderView));
    } else if (wasReplay || outcome === 'replayed') setStatus(`已重放原提交（没有新增 review）。review：${reviewId}；当前版本：${current.stateVersion}。`, { focus: true });
    else setStatus(`保存成功并已核验。review：${reviewId}；状态版本：${current.stateVersion}。`, { focus: true });
  }

  function handleError(error, options = {}) {
    const body = error.body ?? {};
    const code = error.code || body.code || body.outcome || 'request_failed';
    const commitStatus = body.commitStatus;
    const stopCodes = new Set([
      'invalid_state', 'invalid_state_on_disk', 'state_unverifiable', 'hardlink_state',
      'read_only', 'migration_required', 'schema_0_1_requires_migration',
      'state_not_found', 'state_not_file', 'state_unreadable', 'invalid_utf8',
      'external_modification', 'lock_lost', 'write_unverified', 'commit_unknown',
      'state_validation_failed', 'replaced_unverified',
    ]);
    const commitStopped = commitStatus === 'unverified' || commitStatus === 'unknown' || commitStatus === 'replaced_unverified';
    const definiteNotCommitted = body.commitStatus === 'not_committed'
      || ['invalid_request', 'claim_not_ready', 'preview_mismatch', 'idempotency_conflict', 'attestation_required',
        'legacy_resolution_required', 'legacy_resolution_invalid', 'legacy_requires_manual_reconciliation',
        'proposal_conflict', 'proposal_stale', 'target_not_found', 'unknown_action'].includes(code);
    if (definiteNotCommitted && code !== 'no_session' && !stopCodes.has(code)) clearPending();
    if (code === 'stale_state') {
      clearPending();
      showPendingBanner();
      showStale(body, error);
      return;
    }
    if (code === 'no_session' || code === 'bad_origin' || code === 'bad_host' || error.status === 403) {
      markReadOnly(code === 'no_session' ? 'no_session' : code);
      setStatus('会话或来源校验失败；已停写。请刷新页面重新打开评审服务，不会自动重新确认。', { error: true, focus: true, code });
      showPendingBanner();
      return;
    }
    if (stopCodes.has(code) || commitStopped) {
      markReadOnly(stopCodes.has(code) ? code : (commitStatus || code));
      setStatus(`写入已停止：${readOnlyText(current.readOnlyReason)}。本页面没有继续写事实源，草稿仍保留；请按终端、备份与状态文件人工核对后再刷新页面。`, { error: true, focus: true, code });
      showPendingBanner();
      return;
    }
    if (code === 'preview_mismatch') {
      previewState = null;
      panelBody.querySelector('#preview-block')?.remove();
      updateSubmitEnabled();
      setStatus('预览与服务端当前计划不匹配；已清除预览与勾选。请重新生成预览。', { error: true, focus: true, code });
      showPendingBanner();
      return;
    }
    if (code === 'history_not_verifiable') {
      markReadOnly('history_not_verifiable');
      setStatus(body.error?.message || '已知历史不可核验，已停写；请人工核对，禁止一键重放。', { error: true, focus: true, code });
      showPendingBanner();
      return;
    }
    if (!options.quiet) setStatus(`${error.message || '请求失败'}${code ? `（${code}）` : ''}`, { error: true, focus: true, code });
    showPendingBanner();
  }

  async function showStale(body, error) {
    const reportedVersion = body.currentStateVersion ?? body.details?.currentStateVersion ?? '未知';
    const reportedDigest = body.currentDigest ?? body.details?.currentDigest ?? '未记录';
    previewState = null;
    panelBody.querySelector('#preview-block')?.remove();
    updateSubmitEnabled();
    const target = panelTarget;
    const localClaim = target?.claimId ? claimById(target.claimId) : null;
    const draftFields = activeDraftCapture?.();
    const contentOf = (claim) => claim ? {
      statement: claim.statement ?? '',
      scope: asArray(claim.scope),
      conditions: asArray(claim.conditions),
      exceptions: asArray(claim.exceptions),
    } : null;
    const localContents = [];
    if (draftFields?.content) localContents.push({ label: '本地草稿', content: draftFields.content });
    else if (asArray(draftFields?.items).length) {
      asArray(draftFields.items).forEach((item, index) => localContents.push({ label: `本地草稿候选 ${index + 1}`, content: item.content }));
    } else if (localClaim) localContents.push({ label: '本标签看到的意图（未提交）', content: contentOf(localClaim) });

    const block = make('div', { class: 'stale-block', 'data-testid': 'stale-block' });
    block.append(make('h4', { text: '服务端状态已更新；你尚未提交' }));
    block.append(make('p', { text: `拒绝时服务端报告：版本 ${reportedVersion}（摘要 ${shortDigest(reportedDigest)}）；本标签基于版本 ${current.stateVersion}（摘要 ${shortDigest(current.fileDigest)}）。` }));
    block.append(make('p', { class: 'muted', text: '草稿已保留。下面先显示本标签草稿；服务端最新四字段会在读取后显示，但不会自动套用、不会更换 key。只有点击“重新应用到最新状态”才重建表单。' }));
    if (localContents.length) {
      block.append(make('h5', { text: '本地草稿（仅本标签）' }));
      for (const local of localContents) block.append(fullContentElement(local.content, local.label));
    }
    if (draftFields?.reason) block.append(make('p', { class: 'notice', text: `本地草稿原因：${draftFields.reason}` }));
    if (draftFields?.rationale) block.append(make('p', { class: 'notice', text: `本地草稿理由：${draftFields.rationale}` }));
    if (draftFields?.note) block.append(make('p', { class: 'notice', text: `本地草稿备注：${draftFields.note}` }));
    const freshHost = make('div', { class: 'stale-fresh', 'data-testid': 'stale-fresh' });
    freshHost.append(make('p', { class: 'muted', text: '正在读取服务端最新状态…' }));
    block.append(freshHost);
    const actionRow = make('div', { class: 'action-row' });
    const reapply = button('重新应用到最新状态', { class: 'btn btn-primary', 'data-testid': 'reapply-state' });
    actionRow.append(reapply);
    block.append(actionRow);
    panelBody.prepend(block);
    setStatus(error.message || '状态版本已过期，保存被拒绝且未提交。', { error: true, focus: true, code: 'stale_state' });

    let freshBody = null;
    let reading = false;
    let applyRequested = false;
    function applyFreshState() {
      if (!freshBody || !panelTarget || panelTarget !== target) return;
      applyServerState(freshBody);
      restorePanel();
      setStatus('已应用服务端最新状态；本标签草稿仍在，请重新生成预览后再提交。', { focus: true });
    }
    reapply.onclick = () => {
      if (freshBody) { applyFreshState(); return; }
      applyRequested = true;
      setStatus('正在读取服务端最新状态；读取完成后会应用，草稿保留。', { focus: false });
      if (!reading) readFresh();
    };
    async function readFresh() {
      if (reading) return;
      reading = true;
      freshHost.replaceChildren(make('p', { class: 'muted', text: '正在读取服务端最新状态…' }));
      try {
        freshBody = await readServerState();
        const freshVersion = freshBody.currentStateVersion ?? freshBody.state?.stateVersion ?? '未知';
        const freshDigest = freshBody.currentDigest || freshBody.fileDigest || '未记录';
        freshHost.replaceChildren();
        freshHost.append(make('p', { text: `服务端最新状态：版本 ${freshVersion}（摘要 ${shortDigest(freshDigest)}）。尚未应用。` }));
        const freshClaim = target?.claimId ? asArray(freshBody.state?.intentClaims).find((claim) => claim.id === target.claimId) : null;
        const freshContent = freshClaim ? contentOf(freshClaim) : null;
        if (freshClaim) {
          if (localContents.length) {
            for (const local of localContents) freshHost.append(contentDiffElement(local.content, freshContent, `${local.label} / 服务端现行四字段`));
          } else {
            freshHost.append(contentDiffElement(freshContent, freshContent, '服务端现行四字段（本地无可对照草稿）'));
          }
        } else if (target?.claimId) {
          freshHost.append(make('p', { class: 'notice', text: '目标意图在服务端最新状态中不存在（可能已被替代或撤回）；应用后会回到意图列表/历史。' }));
        }
        reading = false;
        if (applyRequested) applyFreshState();
      } catch (readError) {
        reading = false;
        freshBody = null;
        freshHost.replaceChildren();
        freshHost.append(make('p', { class: 'notice', text: `无法读取服务端最新状态：${readError.message || readError.code || '未知错误'}。草稿仍保留，未应用任何新状态。` }));
        handleError(readError);
      }
    }
    readFresh();
  }

  async function renderView() {
    if (busy || historySelection) return;
    setBusy(true);
    try {
      const response = await postJson('/api/render', {});
      current.viewStatus = response.viewStatus ?? current.viewStatus;
      updateHeader();
      setStatus('视图已重新生成；没有新增 review，状态未改变。', { focus: true });
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  }

  function digestValue(value) {
    const canonical = canonicalStringify(value);
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical)).then((buffer) => {
      const bytes = Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0'));
      return 'sha256:' + bytes.join('');
    });
  }

  function canonicalStringify(value) {
    const seen = new Set();
    function walk(item) {
      if (item === null) return 'null';
      if (typeof item === 'boolean') return item ? 'true' : 'false';
      if (typeof item === 'number') {
        if (!Number.isFinite(item) || (Number.isInteger(item) && !Number.isSafeInteger(item))) throw new Error('数字不是安全的 JSON 值');
        return JSON.stringify(item);
      }
      if (typeof item === 'string') return JSON.stringify(item);
      if (typeof item !== 'object') throw new Error('值不是 JSON');
      if (seen.has(item)) throw new Error('存在循环引用');
      seen.add(item);
      try {
        if (Array.isArray(item)) return '[' + item.map((child) => walk(child)).join(',') + ']';
        return '{' + Object.keys(item).sort().map((key) => JSON.stringify(key) + ':' + walk(item[key])).join(',') + '}';
      } finally {
        seen.delete(item);
      }
    }
    return walk(value);
  }

  doc.addEventListener('click', (event) => {
    if (historySelection && event.target.closest('[data-action],[data-open-claim],[data-open-proposal],[data-open-node],[data-work-id],[data-work-action],[data-work-focus-node],[data-preview-generate],#review-render-view')) { event.preventDefault(); return; }
    const workActionButton = event.target.closest('[data-work-action]');
    if (workActionButton) {
      event.preventDefault();
      const action = workActionButton.dataset.workAction;
      if (action === 'preview') { void previewWorkSave(); return; }
      if (action === 'save') { void saveWork(); return; }
      if (action === 'back') { backToNow(); return; }
      if (action === 'cancel' || action === 'close') { closeWorkPanel(); return; }
      if (action === 'history') { openWorkHistory(workActionButton.dataset.workId ?? workView?.workId); return; }
      if (action === 'edit') {
        const workId = workActionButton.dataset.workId ?? workView?.workId;
        openWorkEditor(workId, workActionButton.dataset.workOperation ?? 'adjust', { trigger: workActionButton });
        return;
      }
      if (action === 'new') {
        if (!current.writable || writeBlocked) { setStatus('当前只读或已停写，不能新建工作记录。', { error: true, focus: true }); return; }
        const nodeId = workActionButton.dataset.workNodeId
          ?? (panelTarget?.type === 'node' ? panelTarget.nodeId : null);
        openNewWorkDraft(nodeId, { trigger: workActionButton });
        return;
      }
      if (action === 'status') { void readWorkStatus(); return; }
      return;
    }
    // A related capability is reached by its saved edge only; this navigates to
    // that Feature, it does not start or resume any work.
    const openFeatureButton = event.target.closest('[data-work-open-feature]');
    if (openFeatureButton) {
      event.preventDefault();
      const nodeId = openFeatureButton.dataset.workOpenFeature;
      if (graphApi?.selectNode) graphApi.selectNode(nodeId, true);
      else openNode(nodeId, { trigger: openFeatureButton });
      return;
    }
    const workFocusButton = event.target.closest('[data-work-focus-node]');
    if (workFocusButton) {
      event.preventDefault();
      filterRelatedWork(workFocusButton.dataset.workFocusNode);
      return;
    }
    const workEntryButton = event.target.closest('[data-work-id]');
    if (workEntryButton && !workEntryButton.closest('#current-work-panel')) {
      event.preventDefault();
      openWorkDetail(workEntryButton.dataset.workId, { trigger: workEntryButton });
      return;
    }
    if (event.target.closest('#graph-roadmap')) {
      event.preventDefault();
      versionDiffApi?.close();
      if (historySelection) {
        const host = doc.querySelector('#history-panel');
        host.replaceChildren(make('h2',{id:'history-panel-title',tabindex:'-1',text:'所选快照 · 功能规划'}),button('回到现在',{},() => {void graphTimeApi?.showCurrent();}));
        const list = make('div');
        list.innerHTML = helpers.renderRoadmapIndex(roadmapViewFor(historySelection.state),{historical:true,mode:historySelection.state ? 'current' : historySelection.loading ? 'loading' : 'unavailable'});
        host.append(list); doc.querySelector('#history-panel-title')?.focus({preventScroll:true});
      } else {
        saveDraft(); currentRoadmapSelection = null; roadmapIndexOpen = true;
        renderCurrentRoadmapPanel(); roadmapPanelTitle?.focus({preventScroll:true});
      }
      return;
    }
    const roadmapFilterButton = event.target.closest('[data-roadmap-filter]');
    if (roadmapFilterButton) {
      event.preventDefault();
      setRoadmapFilter(roadmapFilterButton.dataset.roadmapFilter);
      return;
    }
    const roadmapLocateButton = event.target.closest('[data-roadmap-locate]');
    if (roadmapLocateButton) {
      event.preventDefault();
      const nodeId = roadmapLocateButton.dataset.roadmapLocate;
      suppressGraphHook = true;
      try { graphApi?.selectNode(nodeId, true); } finally { suppressGraphHook = false; }
      doc.querySelector('#graph-viewport')?.focus({ preventScroll: true });
      return;
    }
    const roadmapItemButton = event.target.closest('[data-roadmap-item]');
    if (roadmapItemButton) {
      event.preventDefault();
      openRoadmapItem(roadmapItemButton.dataset.roadmapItem, { trigger: roadmapItemButton });
      return;
    }
    if (event.target.closest('[data-action],[data-open-claim],[data-open-proposal],[data-open-node]') && (currentRoadmapSelection || roadmapIndexOpen)) closeRoadmapPanel({focus:false});
    const actionButton = event.target.closest('[data-action]');
    if (actionButton) {
      event.preventDefault();
      if (!current.writable || writeBlocked) { setStatus('当前只读或已停写，不能执行动作。', { error: true, focus: true }); return; }
      const proposalId = actionButton.dataset.proposalId;
      if (proposalId) openProposal(proposalId, { mode: actionButton.dataset.action, trigger: actionButton });
      else openClaim(actionButton.dataset.claimId, { mode: actionButton.dataset.action, trigger: actionButton });
      return;
    }
    const openProposalButton = event.target.closest('[data-open-proposal]');
    if (openProposalButton) {
      event.preventDefault();
      openProposal(openProposalButton.dataset.openProposal, { trigger: openProposalButton });
      return;
    }
    const openClaimButton = event.target.closest('[data-open-claim]');
    if (openClaimButton) {
      event.preventDefault();
      openClaim(openClaimButton.dataset.openClaim, { trigger: openClaimButton });
      return;
    }
    const openNodeButton = event.target.closest('[data-open-node]');
    if (openNodeButton) {
      event.preventDefault();
      const nodeId = openNodeButton.dataset.openNode;
      if (graphApi?.selectNode) graphApi.selectNode(nodeId, true);
      else openNode(nodeId, { trigger: openNodeButton });
    }
  });

  doc.addEventListener('keydown', (event) => {
    if (historySelection) return;
    if (event.key !== 'Escape' || busy) return;
    if (workView) {
      event.preventDefault();
      closeWorkPanel();
      return;
    }
    if (roadmapPanel && !roadmapPanel.hidden) {
      event.preventDefault();
      closeRoadmapPanel();
      return;
    }
    if (!panelTarget) return;
    event.preventDefault();
    closePanel();
  });
  window.addEventListener('popstate', () => {
    routeFromUrl({ focus: true });
    restoreWorkFromUrl({ focus: false });
  });
  window.addEventListener('focus', () => { if (!busy && !pending) refreshState({ quiet: true }); });
  doc.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !busy && !pending) refreshState({ quiet: true });
  });

  panelClose?.addEventListener('click', () => closePanel());
  roadmapClose?.addEventListener('click', () => closeRoadmapPanel());
  workClose?.addEventListener('click', () => closeWorkPanel());
  renderViewButton?.addEventListener('click', () => { if (!historySelection) void renderView(); });

  function initialize() {
    updateHeader();
    if (initialRoute.claimId || initialRoute.proposalId) {
      updateQuery(initialRoute.claimId, initialRoute.proposalId, 'replace');
    }
    updateGraph();
    inspectPending();
    refreshState({ restore: false }).then(() => {
      if (!panelTarget) {
        routeFromUrl({
          focus: false,
          claimId: initialRoute.claimId,
          proposalId: initialRoute.proposalId,
          hash: initialRoute.hash,
        });
      }
      inspectPending();
    });
    // §13.2: a page loaded with `?work=` opens the work panel; the review form is
    // left exactly as the review params (if any) restored it.
    restoreWorkFromUrl({ focus: false });
  }

  initialize();
}
