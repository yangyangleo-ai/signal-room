(() => {
  'use strict';
  const data = JSON.parse(document.getElementById('edition-data').textContent);
  const aihot = data.aihot || {};
  const $ = (s) => document.querySelector(s);
  const all = (s) => [...document.querySelectorAll(s)];
  const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safe = (x) => { try { const u = new URL(x); return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password ? u.href : null; } catch { return null; } };
  const link = (name, url) => { const u = safe(url); return u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(name)} ↗</a>` : esc(name); };

  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
  };
  const loadSet = (k) => { try { return new Set(JSON.parse(store.get(k) || '[]')); } catch { return new Set(); } };
  const saveSet = (k, set) => store.set(k, JSON.stringify([...set]));

  const starred = loadSet('leo-news-starred');
  const readIds = loadSet('leo-news-read');
  const claimedTokens = loadSet('leo-tokens-claimed');
  const collapsedDays = new Set();
  const storyCache = new Map();
  const reportCache = new Map();
  let aboutTimer = null;
  let aboutSampleIdx = 0;
  let aboutPaused = false;

  // Graceful fallback when any remote avatar/favicon fails to load (keeps letter badge visible, 0 broken images)
  document.addEventListener('error', (e) => {
    if (e.target && e.target.tagName === 'IMG') e.target.style.display = 'none';
  }, true);

  const X_AUTHORS = {
    thsottiaux: { name: 'Tibo', color: '#2563eb' },
    andrewambrosino: { name: 'Andrew', color: '#0ea5e9' },
    _mohansolo: { name: 'Varun Mohan', color: '#7c3aed' },
    claudedevs: { name: 'ClaudeDevs', color: '#d97706' },
    lydiahallie: { name: 'Lydia Hallie', color: '#db2777' },
    bot: { name: 'Grok Bot', color: '#111827' },
  };
  const VENDOR_DOMAINS = {
    Anthropic: { domain: 'anthropic.com', dark: false },
    Google: { domain: 'google.com', dark: false },
    OpenAI: { domain: 'openai.com', dark: false },
    DeepSeek: { domain: 'deepseek.com', dark: false },
    'Alibaba': { domain: 'qwenlm.ai', dark: false },
    'Alibaba / Qwen': { domain: 'qwenlm.ai', dark: false },
    Qwen: { domain: 'qwenlm.ai', dark: false },
    'Zhipu AI': { domain: 'zhipuai.cn', dark: false },
    Zhipu: { domain: 'zhipuai.cn', dark: false },
    MiniMax: { domain: 'minimax.io', dark: false },
    'Moonshot AI': { domain: 'moonshot.cn', dark: true },
    xAI: { domain: 'x.ai', dark: true },
    Meta: { domain: 'meta.com', dark: false },
    Mistral: { domain: 'mistral.ai', dark: false },
    'Mistral AI': { domain: 'mistral.ai', dark: false },
    ByteDance: { domain: 'volcengine.com', dark: false },
    Xiaomi: { domain: 'mi.com', dark: false },
    StepFun: { domain: 'stepfun.com', dark: false },
    Baidu: { domain: 'baidu.com', dark: false },
    Tencent: { domain: 'tencent.com', dark: false },
    NVIDIA: { domain: 'nvidia.com', dark: false },
    Amazon: { domain: 'aws.amazon.com', dark: false },
    Cohere: { domain: 'cohere.com', dark: false },
  };
  function faviconFor(urlOrDomain) {
    try {
      const host = urlOrDomain.includes('://') ? new URL(urlOrDomain).hostname : urlOrDomain;
      return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
    } catch { return ''; }
  }
  function renderXPostCard(p) {
    if (!p) return '';
    const handle = String(p.author || '').replace(/^@/, '');
    const meta = X_AUTHORS[handle.toLowerCase()] || { name: handle || '官方账号', color: '#176b75' };
    const avatarUrl = handle ? `https://unavatar.io/x/${encodeURIComponent(handle)}` : '';
    const xUrl = safe(p.url) || (handle ? `https://x.com/${encodeURIComponent(handle)}` : '');
    return `<div class="reset-post">
      <div class="reset-post-head">
        <div class="x-author">
          <span class="x-avatar" style="background:${meta.color}">${esc(meta.name.slice(0, 1).toUpperCase())}${avatarUrl ? `<img src="${esc(avatarUrl)}" alt="${esc(meta.name)}" loading="lazy" referrerpolicy="no-referrer">` : ''}</span>
          <div class="x-author-meta"><span class="x-author-name">${esc(meta.name)}</span><span class="x-author-handle">@${esc(handle)}</span></div>
        </div>
        ${p.stage ? `<span class="x-stage-pill">${esc(p.stage)}</span>` : ''}
      </div>
      <div>${esc(p.text)}</div>
      <div class="reset-post-foot">
        <span>${esc(p.publishedAt)}</span>
        ${xUrl ? `<a href="${esc(xUrl)}" target="_blank" rel="noopener noreferrer">查看原文 ↗</a>` : ''}
      </div>
    </div>`;
  }

  const selectedList = Array.isArray(aihot.selectedItems) && aihot.selectedItems.length
    ? aihot.selectedItems
    : (data.items || []).filter((x) => x.department === 'ai' || String(x.id || '').startsWith('aihot-'));
  const allList = Array.isArray(aihot.allItems) && aihot.allItems.length ? aihot.allItems : selectedList;
  const macroList = (data.items || []).filter((x) => x.department === 'macro');
  const web3List = (data.items || []).filter((x) => x.department === 'web3');

  const initialUrl = new URL(location.href);
  const state = {
    style: 'ice',
    font: 'site',
    page: 'selected',
    cat: 'all',
    unreadOnly: false,
    query: '',
    reportTab: 'daily',
    topicId: 'all',
    lbCnOnly: false,
    lbOpenOnly: false,
    tokenGroup: 'all',
    tokenApiOnly: false,
    tokenDeckPage: 0,
    agentTab: 'skill',
    clFilter: 'all',
    hotHowOpen: false,
    web3Tab: 'feed',
    web3Asset: null,
    resetProd: 'codex',
    resetMonth: '',
    resetDay: '',
  };

  const CATS = [
    { id: 'all', label: '全部' },
    { id: 'primary', label: '一手' },
    { id: 'model', label: '模型' },
    { id: 'product', label: '产品' },
    { id: 'industry', label: '行业' },
    { id: 'paper', label: '论文' },
    { id: 'tutorial', label: '教程' },
    { id: 'opinion', label: '观点' },
  ];

  const TOPICS = [
    { id: 'llm', name: '前沿大模型', desc: '基座模型发布、架构创新、推理与基准评测', re: /模型|LLM|GPT|Claude|Gemini|GLM|DeepSeek|Qwen|Mistral|MiniMax|Transformer/i },
    { id: 'agent', name: 'AI 编程与 Agent', desc: 'Coding Agent、IDE、CLI、MCP 与自动化工作流', re: /Agent|Codex|Coding|编程|代码|MCP|Skill|助手|IDE|工作流|自动化/i },
    { id: 'multimodal', name: '多模态与音视频', desc: '图像、视频生成、语音交互、视觉理解', re: /视频|图像|语音|多模态|MAGI|Sora|音频|视觉|Clip|生成/i },
    { id: 'infra', name: '算力芯片与基础设施', desc: 'NVIDIA、GPU、推理加速、云服务与 Rust 迁移', re: /NVIDIA|芯片|算力|GPU|云|AWS|Azure|Rust|推理|硬件|基础设施/i },
    { id: 'opensource', name: '开源生态', desc: '开源权重、开源框架、社区工具与本地部署', re: /开源|open[- ]?weight|open[- ]?source|GitHub|Apache|MIT/i },
    { id: 'policy', name: '行业商业与安全治理', desc: '融资、IPO、版权合作、AI 立法与安全对齐', re: /立法|安全|对齐|IPO|融资|合作|版权|诉讼|破产|监管|政策|商业/i },
  ];

  const COLORS = ['#176b75', '#b3402a', '#2e5ea8', '#8a6220', '#5a4294', '#1f7a53'];
  const BOOKMARK_SVG = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>`;
  const BOOKMARK_FILL = `<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" stroke="currentColor" stroke-width="1.8"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>`;
  const TREND_SVG = `<svg class="trend-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></svg>`;

  const textMatch = (obj, q) => !q || JSON.stringify(obj).toLocaleLowerCase().includes(q);
  const extractDay = (pub) => (String(pub || '').match(/(\d{4}-\d{2}-\d{2})/) || [, data.editionDate])[1];
  const extractTime = (pub) => (String(pub || '').match(/\b(\d{2}:\d{2})\b/) || [, extractDay(pub).slice(5)])[1];

  function formatDayTitle(ymd) {
    const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return { label: ymd, week: '' };
    const d = new Date(`${ymd}T00:00:00+08:00`);
    const wk = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][d.getDay()] || '';
    return { label: `${Number(m[2])}月${Number(m[3])}日`, week: wk };
  }

  function matchCat(n) {
    const f = state.cat;
    if (f === 'all') return true;
    if (f === 'primary') return n.evidenceLayer === 'primary';
    const c = String(n.aihotCategory || '').toLowerCase();
    if (f === 'model') return c === 'ai-models' || c === 'model';
    if (f === 'product') return c === 'ai-products' || c === 'product' || c === 'tool';
    if (f === 'industry') return c === 'industry' || c === 'policy';
    if (f === 'paper') return c === 'paper' || c === 'research';
    if (f === 'tutorial') return c === 'tip' || c === 'tutorial';
    if (f === 'opinion') return c === 'opinion';
    return true;
  }

  function setStyle(style) {
    if (!['ice', 'grove', 'orbit', 'vision-dark', 'brutal', 'cyber'].includes(style)) style = 'ice';
    state.style = style;
    document.body.dataset.style = style;
    store.set('signal-room-style', style);
    all('[data-style-choice]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.styleChoice === style)));
    try { const u = new URL(location.href); u.searchParams.set('style', style); history.replaceState({}, '', u); } catch {}
  }

  function setFont(font) {
    state.font = font === 'browser' ? 'browser' : 'site';
    document.body.dataset.font = state.font;
    store.set('signal-room-font', state.font);
    all('[data-font-choice]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.fontChoice === state.font)));
  }

  function renderHotAvatars(t, max = 4, seed = 0) {
    const list = (Array.isArray(t.avatars) && t.avatars.length)
      ? t.avatars.slice(0, max)
      : (t.sourceNames || [t.sourceName || 'AI']).slice(0, max).map((nm) => ({
        name: nm,
        img: '',
        letter: String(nm || 'A').replace(/^X[：:]\s*/i, '').trim().slice(0, 1).toUpperCase() || 'A',
      }));
    return list.map((av, j) => {
      const imgUrl = safe(av.img);
      return `<span class="avatar-dot" style="background:${COLORS[(seed + j) % COLORS.length]}" title="${esc(av.name)}">${esc(av.letter || 'A')}${imgUrl ? `<img src="${esc(imgUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</span>`;
    }).join('');
  }

  function renderHotStrip() {
    const slot = $('#hot-strip-slot');
    if (state.page !== 'selected' || state.query || state.cat !== 'all' || !aihot.hotTopics?.length) {
      slot.innerHTML = '';
      return;
    }
    const top5 = aihot.hotTopics.slice(0, 5);
    slot.innerHTML = `<section class="hot-strip" aria-label="当前热点">
      <div class="hot-strip-head">
        <div class="hot-strip-title"><span class="pulse-dot" aria-hidden="true"></span><span>当前热点</span></div>
        <button class="hot-strip-more" data-page-choice="hot">完整榜单 →</button>
      </div>
      ${top5.map((t, i) => {
        const rc = i === 0 ? 'hot-rank-1' : i === 1 ? 'hot-rank-2' : i === 2 ? 'hot-rank-3' : 'hot-rank-rest';
        const heat = (t.participantCount || 0) * 5 + (t.signalCount || 0) * 4 + (t.sourceCount || 0) * 6;
        const dots = renderHotAvatars(t, 4, i);
        return `<button class="hot-strip-row" data-open-hot="${esc(t.storyPublicId || '')}" data-hot-url="${esc(t.storyUrl || t.url)}">
          <span class="hot-rank-num ${rc}">${t.rank || i + 1}</span>
          <span class="hot-strip-name">${esc(t.title)}</span>
          <span class="avatar-stack">${dots}<span class="avatar-more">+${esc(t.signalCount || t.sourceCount || 1)}</span></span>
          <span class="hot-strip-heat">${esc(heat)}<span>热度</span></span>
          ${TREND_SVG}
        </button>`;
      }).join('')}
    </section>`;
  }

  function renderCard(n) {
    const isStar = starred.has(n.id);
    const isRead = readIds.has(n.id);
    const score = Number.isFinite(Number(n.aihotScore)) ? Number(n.aihotScore) : null;
    const href = safe(n.sourceUrl);
    const extraSources = (n.sources || []).length > 1 ? n.sources : (n.aihotUrl && n.aihotUrl !== n.sourceUrl ? [{ name: n.sourceName, url: n.sourceUrl }, { name: 'AIHOT 详情', url: n.aihotUrl }] : []);
    const reasonText = n.whyItMatters ? String(n.whyItMatters).replace(/^AIHOT 推荐理由：/, '') : '';

    const favUrl = href ? faviconFor(href) : '';
    return `<div class="timeline-row">
      <div class="time-col">
        <span class="time-label">${esc(extractTime(n.publishedAt))}</span>
        <span class="time-rail"><span class="time-dot" aria-hidden="true"></span></span>
      </div>
      <article class="news-card ${isRead ? 'is-read' : ''}" id="story-${esc(n.id)}">
        <div class="card-top">
          <div class="card-top-left">
            ${favUrl ? `<img class="src-fav" src="${esc(favUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
            <span class="card-source">${esc(n.sourceName || 'AIHOT 信源')}</span>
          ${n.origin === 'direct-rss' ? `<span class="direct-badge">直连一手</span>` : ''}
            <span class="card-inline-time">· ${esc(extractTime(n.publishedAt))}</span>
            ${n.selected !== false ? '<span class="pick-pill">精选</span>' : ''}
          </div>
          <div class="card-top-right">
            ${score !== null ? `<span class="score-pill ${score >= 70 ? 'high' : ''}"><span>AI 评分</span><b>${esc(score)}</b></span><span class="score-mini ${score >= 70 ? 'high' : ''}">${esc(score)}</span>` : ''}
            <button class="bookmark-btn" data-star="${esc(n.id)}" aria-pressed="${isStar}" title="${isStar ? '取消收藏' : '收藏'}">${isStar ? BOOKMARK_FILL : BOOKMARK_SVG}</button>
          </div>
        </div>
        <h3 class="card-title">${href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer" data-mark-read="${esc(n.id)}">${esc(n.title)}</a>` : esc(n.title)}</h3>
        <p class="card-summary">${esc(n.summary || n.brief)}</p>
        <div class="card-actions">
          <button data-toggle-card="${esc(n.id)}">${extraSources.length > 1 ? `另外 ${extraSources.length - 1} 家也报道了 ⌄` : '展开详情 ⌄'}</button>
          ${href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer" data-mark-read="${esc(n.id)}">打开原文 ↗</a>` : ''}
        </div>
        <div class="card-extra" data-extra="${esc(n.id)}" hidden>
          <div>${esc(n.summary || n.brief)}</div>
          <div class="card-extra-links">${(extraSources.length ? extraSources : [{ name: n.sourceName, url: n.sourceUrl }]).map((s) => link(s.name, s.url)).join('')}</div>
        </div>
        ${reasonText ? `<div class="card-reason"><b>推荐理由：</b>${esc(reasonText)}</div>` : ''}
      </article>
    </div>`;
  }

  function renderTimeline(items, container) {
    if (!items.length) {
      container.innerHTML = `<div class="empty">暂无匹配动态。<br><button data-clear>清除筛选与搜索</button></div>`;
      return;
    }
    const groups = new Map();
    for (const item of items) {
      const day = extractDay(item.publishedAt);
      if (!groups.has(day)) groups.set(day, []);
      groups.get(day).push(item);
    }
    const days = [...groups.keys()].sort((a, b) => b.localeCompare(a));
    const mUnreadBar = `<div class="m-unread-bar"><button class="unread-pill" data-toggle-unread aria-pressed="${state.unreadOnly}"><i></i>只看未读</button></div>`;
    container.innerHTML = mUnreadBar + days.map((day, idx) => {
      const list = groups.get(day);
      const info = formatDayTitle(day);
      const closed = collapsedDays.has(day);
      return `<section class="day-group">
        <div class="day-bar">
          <button class="day-toggle" data-toggle-day="${esc(day)}" aria-expanded="${!closed}">
            <span class="day-bar-date">${esc(info.label)}</span>
            <span class="day-bar-caret">${closed ? '›' : '⌄'}</span>
            <span class="day-bar-meta">${esc(info.week ? `${info.week} · ` : '')}${list.length} 条</span>
          </button>
          ${idx === 0 ? `<button class="unread-pill" data-toggle-unread aria-pressed="${state.unreadOnly}"><i></i>只看未读</button>` : ''}
        </div>
        <div class="timeline-list" ${closed ? 'hidden' : ''}>${list.map(renderCard).join('')}</div>
      </section>`;
    }).join('');
  }

  function renderFeedPage(source, targetId) {
    const list = source.filter((n) => matchCat(n) && (!state.unreadOnly || !readIds.has(n.id)) && textMatch(n, state.query));
    renderHotStrip();
    renderTimeline(list, $(targetId));
    $('#result-status').textContent = `${list.length} 条`;
  }

  function renderHotPage() {
    const topics = (aihot.hotTopics || []).filter((t) => textMatch(t, state.query));
    if (!topics.length) {
      $('#hot-page').innerHTML = `<div class="empty">暂无热点数据，请刷新最新数据。</div>`;
      $('#result-status').textContent = '0 个热点';
      return;
    }
    const calcHeat = (t) => (t.participantCount || 0) * 5 + (t.signalCount || 0) * 4 + (t.sourceCount || 0) * 6;
    const sparkSvg = (seed) => {
      const pts = [18, 16 - (seed % 4), 15 - (seed % 5), 11 + (seed % 4), 9, 6 + (seed % 3), 3];
      const d = pts.map((y, idx) => `${idx === 0 ? 'M' : 'L'}${idx * 11},${y}`).join(' ');
      return `<svg class="hot-spark" viewBox="0 0 68 22" fill="none" aria-hidden="true"><path d="${d}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    };
    const renderTopCard = (t, i) => {
      const rc = i === 0 ? 'hot-rank-1' : i === 1 ? 'hot-rank-2' : 'hot-rank-3';
      const heat = calcHeat(t);
      const dots = renderHotAvatars(t, 5, i);
      const cover = safe(t.coverImage);
      const summaryText = String(t.summary || (t.digest ? String(t.digest).split(/\n+/)[0] : '') || t.reports?.[0]?.summary || '').trim();
      if (t.storyPublicId && !storyCache.has(t.storyPublicId) && (t.digest || t.reports?.length)) {
        storyCache.set(t.storyPublicId, { story: { digest: t.digest || summaryText || '', reports: t.reports || [] } });
      }
      const cached = t.storyPublicId ? storyCache.get(t.storyPublicId) : null;
      const heroFallback = `<div class="hot-hero-fallback">
        <div class="hot-hero-fallback-kicker">多源实时聚合 · TOP 01</div>
        ${(t.reports || []).slice(0, 2).length
          ? `<ul class="hot-hero-fallback-list">${t.reports.slice(0, 2).map((r) => `<li><b>${esc(r.source?.name || '信源')}</b><span>${esc(r.title || r.summary || '')}</span></li>`).join('')}</ul>`
          : `<p class="hot-hero-fallback-note">${esc(summaryText || t.title)}</p>`}
      </div>`;
      const leoTakeHtml = t.leoTake
        ? `<div class="leo-take"><span class="leo-take-tag">羊羊Leo 视角</span><span class="leo-take-text">${esc(t.leoTake)}</span></div>`
        : '';
      const directPill = t.directMatchedCount > 0
        ? `<span class="chip chip-direct">自有直连已捕获 · ${esc(t.directMatchedCount)}</span>`
        : '';
      const bodyBlock = i === 0
        ? `<div>
            <div class="hot-top-head">
              <span class="hot-no ${rc}">NO.${String(t.rank || i + 1).padStart(2, '0')}</span>
              <span class="meta-line" style="margin:0">${esc(t.sourceCount)} 个信源 · ${esc(t.participantCount)} 人讨论</span>
            </div>
            ${cover ? `<div class="hot-hero-cover"><img src="${esc(cover)}" alt="" referrerpolicy="no-referrer" onerror="this.parentElement.remove()"></div>` : heroFallback}
            <h3 style="margin-top:10px">${esc(t.title)}</h3>
            ${summaryText ? `<p class="hot-summary hot-summary-hero">${esc(summaryText)}</p>` : ''}
            ${leoTakeHtml}
            ${(t.sourceNames?.length || directPill) ? `<div class="chip-row" style="margin-top:10px">${directPill}${(t.sourceNames || []).slice(0, 6).map((s) => `<span class="chip">${esc(s)}</span>`).join('')}</div>` : ''}
          </div>`
        : `<div>
            <div class="hot-top-head">
              <span class="hot-no ${rc}">NO.${String(t.rank || i + 1).padStart(2, '0')}</span>
              <span class="meta-line" style="margin:0">${esc(t.sourceCount)} 个信源 · ${esc(t.participantCount)} 人讨论</span>
            </div>
            <div class="hot-side-body">
              <div class="hot-side-text">
                <h3>${esc(t.title)}</h3>
                ${summaryText ? `<p class="hot-summary">${esc(summaryText)}</p>` : ''}
              </div>
              ${cover ? `<div class="hot-thumb"><img src="${esc(cover)}" alt="" referrerpolicy="no-referrer" onerror="this.parentElement.remove()"></div>` : ''}
            </div>
            ${leoTakeHtml}
            ${(t.sourceNames?.length || directPill) ? `<div class="chip-row" style="margin-top:8px">${directPill}${(t.sourceNames || []).slice(0, 3).map((s) => `<span class="chip">${esc(s)}</span>`).join('')}</div>` : ''}
          </div>`;

      return `<article class="hot-top-card ${i === 0 ? 'is-first' : ''}">
        ${bodyBlock}
        <div>
          <div class="hot-top-foot">
            <span class="avatar-stack" style="justify-content:flex-start">${dots}<span class="avatar-more">+${esc(t.signalCount || t.sourceCount || 1)}</span></span>
            <div class="hot-heat-box">${sparkSvg(i + 2)}<span class="hot-heat-num">${heat}<small>热度</small></span></div>
          </div>
          <div class="card-actions" style="margin-top:10px">
            ${t.storyPublicId ? `<button data-load-story="${esc(t.storyPublicId)}">展开多源时间线与 AI 摘要 ⌄</button>` : ''}
            ${link(t.sourceName || '代表原文', t.url)}
            ${t.storyUrl ? link('AIHOT 事件页', t.storyUrl) : ''}
          </div>
          <div id="story-box-${esc(t.storyPublicId)}" hidden>${cached ? renderStoryDetail(cached) : ''}</div>
        </div>
      </article>`;
    };

    const top3 = topics.slice(0, 3);
    const rest = topics.slice(3);
    const headerBar = `<div class="report-bar" style="margin-bottom:14px">
      <span class="meta-line">${aihot.syncedAt ? `${esc(aihot.syncedAt)} 更新 · ` : ''}按 48 小时多源讨论热度排序</span>
      <button class="hot-how-btn" data-toggle-hot-how type="button" aria-expanded="${state.hotHowOpen}">ⓘ 怎么算</button>
    </div>
    <div class="hot-how-box" ${state.hotHowOpen ? '' : 'hidden'}>
      <b>热度是怎么算的？</b><br>
      系统将过去 48 小时内不同媒体、官方博客与 X 账号报道的同一事件聚合成一个热点主题；综合「独立信源数、讨论信号量、参与账号数」并结合 24 小时时间衰减计算热度指数，避免单家刷屏。
    </div>`;

    const bentoHtml = top3.length >= 3
      ? `<div class="hot-bento">${renderTopCard(top3[0], 0)}<div class="hot-bento-right">${renderTopCard(top3[1], 1)}${renderTopCard(top3[2], 2)}</div></div>`
      : '';
    const listPool = top3.length >= 3 ? rest : topics;
    const listHtml = listPool.length ? `<div class="panel-card">
      ${listPool.map((t, idx) => {
        const rankNum = t.rank || (top3.length >= 3 ? idx + 4 : idx + 1);
        const cover = safe(t.coverImage);
        const summaryText = String(t.summary || (t.digest ? String(t.digest).split(/\n+/)[0] : '') || t.reports?.[0]?.summary || '').trim();
        const dots = renderHotAvatars(t, 4, idx + 3);
        if (t.storyPublicId && !storyCache.has(t.storyPublicId) && (t.digest || t.reports?.length)) {
          storyCache.set(t.storyPublicId, { story: { digest: t.digest || summaryText || '', reports: t.reports || [] } });
        }
        const cached = t.storyPublicId ? storyCache.get(t.storyPublicId) : null;
        return `<article class="hot-full-row">
          <span class="hot-full-rank hot-rank-rest">${String(rankNum).padStart(2, '0')}</span>
          <div class="hot-row-body">
            <div class="hot-row-main">
              <div class="hot-row-text">
                <h3>${esc(t.title)}</h3>
                ${summaryText ? `<p class="hot-summary">${esc(summaryText)}</p>` : ''}
                ${t.leoTake ? `<div class="leo-take leo-take-row"><span class="leo-take-tag">羊羊Leo 视角</span><span class="leo-take-text">${esc(t.leoTake)}</span></div>` : ''}
                <div class="hot-meta">
                  <span class="avatar-stack" style="justify-content:flex-start">${dots}</span>
                  <span>${esc(t.sourceCount)} 个信源</span><span>${esc(t.signalCount)} 条信号</span><span>${esc(t.participantCount)} 位参与者</span><span>${calcHeat(t)} 热度</span>${t.latestAt ? `<span>更新 ${esc(t.latestAt)}</span>` : ''}
                </div>
                ${(t.sourceNames?.length || t.directMatchedCount > 0) ? `<div class="chip-row">${t.directMatchedCount > 0 ? `<span class="chip chip-direct">自有直连已捕获 · ${esc(t.directMatchedCount)}</span>` : ''}${(t.sourceNames || []).slice(0, 5).map((s) => `<span class="chip">${esc(s)}</span>`).join('')}</div>` : ''}
              </div>
              ${cover ? `<div class="hot-thumb hot-thumb-row"><img src="${esc(cover)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentElement.remove()"></div>` : ''}
            </div>
            <div class="card-actions">
              ${t.storyPublicId ? `<button data-load-story="${esc(t.storyPublicId)}">展开多源时间线与 AI 摘要 ⌄</button>` : ''}
              ${link(t.sourceName || '代表原文', t.url)}
              ${t.storyUrl ? link('AIHOT 事件页', t.storyUrl) : ''}
            </div>
            <div id="story-box-${esc(t.storyPublicId)}" hidden>${cached ? renderStoryDetail(cached) : ''}</div>
          </div>
        </article>`;
      }).join('')}
    </div>` : '';

    $('#hot-page').innerHTML = headerBar + bentoHtml + listHtml;
    $('#result-status').textContent = `${topics.length} 个热点`;
  }

  function renderStoryDetail(st) {
    if (!st) return '';
    const story = st.story || st;
    const digest = story.digest || story.summary || '';
    const items = Array.isArray(story.reports || story.timeline || story.items) ? (story.reports || story.timeline || story.items) : [];
    return `<div class="story-timeline">
      ${digest ? `<p style="margin-bottom:10px;color:var(--ink-2);white-space:pre-line">${esc(digest)}</p>` : ''}
      ${items.slice(0, 10).map((it) => `<div class="story-tl-item">
        <div><b>${esc(it.title || '')}</b></div>
        ${it.summary ? `<p style="font-size:12.5px;color:var(--ink-3);margin:4px 0">${esc(it.summary)}</p>` : ''}
        <div class="meta-line">${esc(it.source?.name || '')} · ${esc(String(it.publishedAt || '').slice(0, 16).replace('T', ' '))} · ${link('原文', it.links?.original || it.url || '')}</div>
      </div>`).join('') || '<div class="meta-line">暂无更多时间线条目。</div>'}
    </div>`;
  }

  function buildMiniCalendar(activeYmd, availableDates) {
    const availSet = new Set(availableDates);
    const m = String(activeYmd || data.editionDate).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const yr = m ? Number(m[1]) : 2026;
    const mo = m ? Number(m[2]) : 12;
    const curDay = m ? Number(m[3]) : 1;
    const first = new Date(yr, mo - 1, 1);
    const offset = (first.getDay() + 6) % 7;
    const days = new Date(yr, mo, 0).getDate();
    const total = offset + days > 35 ? 42 : 35;
    const moPrefix = `${yr}-${String(mo).padStart(2, '0')}`;
    const monthCount = availableDates.filter((d) => d.startsWith(moPrefix)).length;
    const dots = [];
    for (let i = 0; i < total; i++) {
      const dNum = i - offset + 1;
      if (dNum < 1 || dNum > days) {
        dots.push(`<span></span>`);
        continue;
      }
      const ymd = `${moPrefix}-${String(dNum).padStart(2, '0')}`;
      const has = availSet.has(ymd);
      const isAct = dNum === curDay;
      dots.push(has
        ? `<button class="paper-mini-dot has-issue ${isAct ? 'is-active' : ''}" data-pick-report="${ymd}" title="${ymd} 日报"></button>`
        : `<span class="paper-mini-dot ${isAct ? 'is-active' : ''}" title="${ymd}"></span>`);
    }
    const cnMo = ['', '一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'][mo] || `${mo}月`;
    return `<div class="paper-mini-cal">
      <div class="paper-mini-cal-head"><span>${cnMo}</span><span>本月 ${monthCount} 期</span></div>
      <div class="paper-mini-wd"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div>
      <div class="paper-mini-grid">${dots.join('')}</div>
    </div>`;
  }

  function formatCnDateRange(start, end, withYear = true) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(start || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(end || ''))) return '';
    const [sy, sm, sd] = start.split('-').map(Number);
    const [ey, em, ed] = end.split('-').map(Number);
    const prefix = withYear ? `${sy}年` : '';
    if (sy === ey && sm === em) return `${prefix}${sm}月${sd}日–${ed}日`;
    if (sy === ey) return `${prefix}${sm}月${sd}日–${em}月${ed}日`;
    return `${sy}年${sm}月${sd}日–${ey}年${em}月${ed}日`;
  }

  function formatWeekMeta(weekKey, periodStart, periodEnd) {
    const m = String(weekKey || '').match(/^(\d{4})-W(\d{1,2})$/i);
    const found = (aihot.weeklyList || []).find((x) => x.week === weekKey);
    const ps = periodStart || found?.periodStart || '';
    const pe = periodEnd || found?.periodEnd || '';
    const year = m ? m[1] : (ps ? ps.slice(0, 4) : '');
    const num = m ? Number(m[2]) : '';
    const weekLabel = num ? `第${num}周` : String(weekKey || '');
    const rangeFull = formatCnDateRange(ps, pe, true);
    const rangeShort = formatCnDateRange(ps, pe, false);
    const rangeCompact = ps && pe ? `${Number(ps.slice(5, 7))}.${Number(ps.slice(8, 10))}–${ps.slice(5, 7) === pe.slice(5, 7) ? Number(pe.slice(8, 10)) : `${Number(pe.slice(5, 7))}.${Number(pe.slice(8, 10))}`}` : '';
    return { year, num, weekLabel, rangeFull, rangeShort, rangeCompact, periodStart: ps, periodEnd: pe };
  }

  function formatMonthMeta(monthKey) {
    const m = String(monthKey || '').match(/^(\d{4})-(\d{2})$/);
    if (!m) return { year: '', month: '', label: String(monthKey || ''), short: String(monthKey || '') };
    return { year: m[1], month: Number(m[2]), label: `${m[1]} 年 ${Number(m[2])} 月`, short: `${Number(m[2])}月` };
  }

  function renderReportBody(rep, tab, availableDates) {
    if (!rep) return `<div class="empty">暂无该期简报数据。</div>`;
    const sections = rep.sections || [];
    const totalItems = sections.reduce((s, sec) => s + (sec.items?.length || 0), 0);
    const uniqSources = new Set(sections.flatMap((sec) => (sec.items || []).map((it) => it.sourceName).filter(Boolean))).size;
    const mins = Math.max(2, Math.ceil(totalItems * 0.5));
    const dateInfo = /^\d{4}-\d{2}-\d{2}$/.test(rep.key) ? formatDayTitle(rep.key) : { label: rep.key, week: '' };
    const wm = tab === 'weekly' ? formatWeekMeta(rep.key, rep.periodStart, rep.periodEnd) : null;
    const mm = tab === 'monthly' ? formatMonthMeta(rep.key) : null;
    const dayNum = tab === 'daily'
      ? (/^\d{4}-\d{2}-\d{2}$/.test(rep.key) ? rep.key.slice(8, 10) : rep.key.slice(-2))
      : tab === 'weekly'
        ? (wm.num ? String(wm.num) : rep.key.slice(-2))
        : (mm.month ? `${mm.month}月` : rep.key.slice(-2));
    const ymLabel = tab === 'daily'
      ? (/^\d{4}-\d{2}-\d{2}$/.test(rep.key) ? `${rep.key.slice(0, 4)} 年 ${Number(rep.key.slice(5, 7))} 月` : rep.key)
      : tab === 'weekly'
        ? (wm.rangeShort || `${wm.year} 年`)
        : `${mm.year} 年`;
    const typeTitle = tab === 'daily' ? '日报' : tab === 'weekly' ? '周报' : '月报';
    const highlights = sections.flatMap((s) => s.items || []).slice(0, 3);

    const cnDateLine = tab === 'daily' && /^\d{4}-\d{2}-\d{2}$/.test(rep.key)
      ? `${rep.key.slice(0, 4)} 年 ${Number(rep.key.slice(5, 7))} 月 ${Number(rep.key.slice(8, 10))} 日${dateInfo.week ? ` · ${dateInfo.week}` : ''}`
      : tab === 'weekly'
        ? `${wm.year ? `${wm.year} 年 ` : ''}${wm.weekLabel}${wm.rangeFull ? `（${wm.rangeFull}）` : ''}`
        : (mm ? mm.label : rep.key);
    const midLine = tab === 'daily' ? '人工智能 · 每日要闻' : tab === 'weekly' ? '人工智能 · 每周精选' : '人工智能 · 月度总览';
    const pubLine = tab === 'daily' ? '每天 08:00 出刊' : tab === 'weekly' ? '每周一 08:00 出刊' : '每月 1 日出刊';
    const issueTopLabel = tab === 'daily' ? '每日刊' : tab === 'weekly' ? `${wm.year ? `${wm.year} · ` : ''}${wm.weekLabel}` : '月度总览';
    const hlHeading = tab === 'daily' ? '今日看点' : tab === 'weekly' ? '本周看点' : '本月看点';

    return `<div class="paper-dateline">
      <span>${esc(cnDateLine)}</span>
      <span class="paper-dateline-mid">${midLine}</span>
      <span>${pubLine}</span>
    </div>
    <div class="paper-masthead">
      <div class="paper-brand">
        <h2><span>AI</span>${typeTitle}</h2>
        <small>羊羊LEO的资讯中心 · AIHOT 开放流</small>
      </div>
      <div class="paper-issue-card">
        <div class="paper-issue-left">
          <span>${esc(issueTopLabel)}</span>
          <strong>${esc(dayNum)}</strong>
          <span>${esc(ymLabel)}${tab === 'daily' && dateInfo.week ? `<br>${esc(dateInfo.week)}` : ''}</span>
        </div>
        ${tab === 'daily' ? buildMiniCalendar(rep.key, availableDates) : `<div class="paper-mini-cal" style="display:flex;flex-direction:column;justify-content:center;gap:5px"><span style="font-size:12.5px;font-weight:650;color:var(--ink)">${esc(tab === 'weekly' ? `${wm.weekLabel}周报` : mm.label)}</span><span class="meta-line" style="margin:0">${esc(tab === 'weekly' ? (wm.rangeFull || `${wm.periodStart} 至 ${wm.periodEnd}`) : `${rep.periodStart || ''} 至 ${rep.periodEnd || rep.key}`)}</span><span style="font-size:12px;color:var(--accent-ink)">共 ${totalItems} 件要闻</span></div>`}
      </div>
    </div>
    <div class="paper-kpi-bar">
      <div class="paper-kpi-nums">
        <span><b>${totalItems}</b>件大事</span>
        <span><b>${uniqSources}</b>个来源</span>
        <span><b>${sections.length}</b>个版面</span>
      </div>
      <span>约 ${mins} 分钟读完</span>
    </div>
    <div class="paper-front">
      <div>
        <div class="paper-kicker">头条</div>
        <h2 class="paper-lead-title">${esc(rep.headline || 'AI 简报')}</h2>
        <p class="paper-lead-p">${esc(rep.overview || '')}</p>
        <div class="card-actions" style="margin-top:14px">${link('查看 AIHOT 原版报刊页', rep.url)}</div>
      </div>
      <aside>
        ${highlights.length ? `<div style="margin-bottom:18px"><div class="paper-kicker">${hlHeading}</div>${highlights.map((h, i) => `<div class="paper-side-hl"><b>${i + 1}</b><div>${esc(h.title)}<small>${esc(h.sourceName || '')}</small></div></div>`).join('')}</div>` : ''}
        ${sections.length ? `<div><div class="paper-kicker">本期版面</div>${sections.map((sec, i) => `<a class="paper-toc-item" href="#paper-sec-${i}"><span><b>${String(i + 1).padStart(2, '0')}</b>${esc(sec.label)}</span><span class="meta-line" style="margin:0">${(sec.items || []).length} 件</span></a>`).join('')}</div>` : ''}
      </aside>
    </div>
    ${sections.map((sec, i) => {
      const items = (sec.items || []).filter((it) => textMatch(it, state.query));
      if (!items.length) return '';
      return `<section class="paper-sec" id="paper-sec-${i}">
        <div class="paper-sec-head"><span>${String(i + 1).padStart(2, '0')}</span><h3>${esc(sec.label)}</h3></div>
        <div class="paper-sec-grid">${items.map((it) => `<article class="paper-art-card">
          <h4>${esc(it.title)}</h4>
          <p>${esc(it.summary)}</p>
          <div class="card-actions" style="margin-top:auto">${link(it.sourceName || '查看原文', it.url)}${it.aihotUrl ? link('AIHOT', it.aihotUrl) : ''}</div>
        </article>`).join('')}</div>
      </section>`;
    }).join('')}`;
  }

  function renderDailyPage() {
    const tab = state.reportTab;
    const listMap = {
      daily: (aihot.dailyList || []).map((x) => ({ key: x.date, day: x.date.slice(8, 10), week: formatDayTitle(x.date).week.replace('星期', '周'), title: x.leadTitle || x.date, sub: '' })),
      weekly: (aihot.weeklyList || []).map((x) => {
        const wm = formatWeekMeta(x.week, x.periodStart, x.periodEnd);
        return { key: x.week, day: wm.weekLabel, week: wm.rangeCompact || '周报', title: x.headline || x.week, sub: wm.rangeFull };
      }),
      monthly: (aihot.monthlyList || []).map((x) => {
        const mm = formatMonthMeta(x.month);
        return { key: x.month, day: mm.short, week: mm.year, title: x.headline || x.month, sub: mm.label };
      }),
    };
    const defaultRep = tab === 'daily' ? aihot.daily : tab === 'weekly' ? aihot.weekly : aihot.monthly;
    const activeKey = state.reportKey || defaultRep?.key || listMap[tab][0]?.key || '';
    const rep = reportCache.get(`${tab}:${activeKey}`) || defaultRep;
    const availableDates = (aihot.dailyList || []).map((x) => x.date);

    const list = listMap[tab];
    const formatChipLabel = (o, idx) => {
      if (tab === 'daily') {
        if (idx === 0) return '今天';
        if (/^\d{4}-\d{2}-\d{2}$/.test(o.key)) return `${Number(o.key.slice(5, 7))}月${Number(o.key.slice(8, 10))}日`;
        return o.key.slice(5);
      }
      if (tab === 'weekly') return formatWeekMeta(o.key).weekLabel;
      return idx === 0 ? '本月' : formatMonthMeta(o.key).short;
    };
    const top3 = list.slice(0, 3);
    const isOlderActive = Boolean(activeKey && !top3.some((o) => o.key === activeKey));
    const olderLabel = isOlderActive
      ? (tab === 'daily' && /^\d{4}-\d{2}-\d{2}$/.test(activeKey)
        ? `${Number(activeKey.slice(5, 7))}月${Number(activeKey.slice(8, 10))}日`
        : tab === 'weekly' ? formatWeekMeta(activeKey).weekLabel : formatMonthMeta(activeKey).short)
      : '更早';

    $('#daily-page').innerHTML = `
      <div class="daily-mobile-strip">
        ${top3.map((o, i) => `<button class="daily-mobile-chip" data-pick-report="${esc(o.key)}" aria-current="${o.key === activeKey}">${esc(formatChipLabel(o, i))}</button>`).join('')}
        ${list.length > 3 ? `<button class="daily-mobile-chip" data-open-daily-archive aria-current="${isOlderActive}">${esc(olderLabel)}</button>` : ''}
      </div>
      <div class="daily-shell">
        <aside class="daily-rail" aria-label="往期归档">
          <div class="pill-track" style="width:100%;justify-content:space-between">
            <button data-report-tab="daily" aria-pressed="${tab === 'daily'}" style="flex:1">日报</button>
            <button data-report-tab="weekly" aria-pressed="${tab === 'weekly'}" style="flex:1">周报</button>
            <button data-report-tab="monthly" aria-pressed="${tab === 'monthly'}" style="flex:1">月报</button>
          </div>
          <div class="pop-label" style="margin-top:14px">往期</div>
          <div class="daily-rail-list">${list.map((o) => `<button class="daily-rail-item" data-pick-report="${esc(o.key)}" aria-current="${o.key === activeKey}">
            <span class="daily-rail-day">${esc(o.day)}<small>${esc(o.week)}</small></span>
            <span class="daily-rail-title">${esc(o.title)}${o.sub ? `<small style="display:block;font-size:11px;color:var(--ink-4);margin-top:2px">${esc(o.sub)}</small>` : ''}</span>
          </button>`).join('')}</div>
        </aside>
        <div id="report-body">${renderReportBody(rep, tab, availableDates)}</div>
      </div>`;
    $('#result-status').textContent = tab === 'weekly' && activeKey ? `${formatWeekMeta(activeKey).weekLabel} · ${formatWeekMeta(activeKey).rangeFull}` : (activeKey || '');
  }

  function renderTopicsPage() {
    const pool = allList;
    const cards = TOPICS.map((tp) => {
      const matched = pool.filter((n) => tp.re.test(`${n.title} ${n.summary} ${n.kind}`));
      return `<button class="topic-card" data-topic-choice="${tp.id}" aria-pressed="${state.topicId === tp.id}">
        <h3>${esc(tp.name)}</h3>
        <p>${esc(tp.desc)}</p>
        <div class="topic-count">${matched.length} 条动态</div>
      </button>`;
    }).join('');
    const activeTopic = TOPICS.find((t) => t.id === state.topicId);
    const items = (activeTopic ? pool.filter((n) => activeTopic.re.test(`${n.title} ${n.summary} ${n.kind}`)) : pool.slice(0, 20)).filter((n) => textMatch(n, state.query));
    $('#topics-page').innerHTML = `<div class="topic-grid">${cards}</div><div id="topic-feed"></div>`;
    renderTimeline(items, $('#topic-feed'));
    $('#result-status').textContent = activeTopic ? `${activeTopic.name} · ${items.length} 条` : `${TOPICS.length} 个主题`;
  }

  function renderMacroPage() {
    const list = macroList.filter((n) => (!state.unreadOnly || !readIds.has(n.id)) && textMatch(n, state.query));
    renderTimeline(list, $('#macro-page'));
    $('#result-status').textContent = `${list.length} 条宏观动态`;
  }

  function renderWeb3Page() {
    const money = (v) => (v >= 1e9 ? '$' + (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'M' : '$' + Number(v).toLocaleString('en-US'));
    const pct = (v) => (v > 0 ? '+' : '') + Number(v).toFixed(2) + '%';
    const metrics = data.metrics || [];
    const mHtml = [['aave-dailyFees', 'AAVE 七日手续费'], ['pendle-dailyFees', 'PENDLE 七日手续费'], ['stablecoins', '美元稳定币市值']].map(([id, label]) => {
      const m = metrics.find((x) => x.id === id);
      if (!m) return '';
      return `<div class="metric-box"><div class="metric-box-top"><span>${label}</span><span>${esc(m.sourceAsOf)}</span></div><div><strong>${pct(m.weekChange)}</strong><small>${money(m.weekValue ?? m.value)}</small></div></div>`;
    }).join('');
    const projects = data.weekly?.projects || [];
    const tab = state.web3Tab;
    const assetChips = projects.length ? `<div class="asset-row">${projects.map((p) => `<button data-web3-asset="${esc(p.asset)}" aria-pressed="${state.web3Asset === p.asset}">${esc(p.asset)}</button>`).join('')}</div>` : '';
    const bar = `<div class="report-bar">
      <div class="pill-track">
        <button data-web3-tab="feed" aria-pressed="${tab === 'feed'}">链上动态 (${web3List.length})</button>
        <button data-web3-tab="projects" aria-pressed="${tab === 'projects'}">10 个关注项目 (${projects.length})</button>
      </div>
      <span class="meta-line">DefiLlama 链上数据与项目追踪</span>
    </div>`;

    if (tab === 'projects') {
      const rows = projects.filter((p) => (!state.web3Asset || p.asset === state.web3Asset) && textMatch(p, state.query));
      $('#web3-page').innerHTML = `${mHtml ? `<div class="metrics-strip">${mHtml}</div>` : ''}${bar}${assetChips}<div class="panel-card" style="overflow-x:auto">
        <table class="lb-table">
          <thead><tr><th>标的</th><th>赛道</th><th>当前变化与状态</th><th>下一步验证</th></tr></thead>
          <tbody>${rows.map((p) => `<tr>
            <td class="lb-name">${esc(p.asset)}</td>
            <td style="font-size:12.5px;color:var(--ink-4);white-space:nowrap">${esc(p.domain)}</td>
            <td style="color:var(--ink-2)">${esc(p.status)}<div class="card-actions" style="margin-top:6px">${link('原始资料', p.url)}</div></td>
            <td style="color:var(--ink-3);font-size:13px">${esc(p.next)}</td>
          </tr>`).join('')}</tbody>
        </table>
      </div>`;
      $('#result-status').textContent = `${rows.length} 个关注项目`;
      return;
    }

    const list = web3List.filter((n) => (!state.web3Asset || (n.assets || []).includes(state.web3Asset)) && (!state.unreadOnly || !readIds.has(n.id)) && textMatch(n, state.query));
    $('#web3-page').innerHTML = `${mHtml ? `<div class="metrics-strip">${mHtml}</div>` : ''}${bar}${assetChips}<div id="web3-feed"></div>`;
    renderTimeline(list, $('#web3-feed'));
    $('#result-status').textContent = `${list.length} 条链上动态`;
  }

  function renderStarredPage() {
    const poolMap = new Map([...allList, ...selectedList, ...macroList, ...web3List].map((x) => [x.id, x]));
    const list = [...starred].map((id) => poolMap.get(id)).filter((x) => x && textMatch(x, state.query));
    if (!list.length) {
      $('#starred-page').innerHTML = `<div class="empty">还没有收藏内容。点击任意动态卡片右上角的书签按钮即可加入收藏。</div>`;
    } else {
      renderTimeline(list, $('#starred-page'));
    }
    $('#result-status').textContent = `${list.length} 条收藏`;
  }

  function renderLeaderboardPage() {
    const lb = aihot.leaderboard || { models: [] };
    const rows = (lb.models || []).filter((m) => {
      if (state.lbCnOnly && !m.isCn) return false;
      if (state.lbOpenOnly && !m.isOpen) return false;
      return textMatch(m, state.query);
    });
    const splitPrice = (p) => {
      const m = String(p || '').match(/^(¥[\d.,]+|\$[\d.,]+)\s*\/\s*(¥[\d.,]+|\$[\d.,]+)/);
      return m ? [m[1], m[2]] : [p || '—', '—'];
    };
    const cacheDiscount = (vendor) => {
      const v = String(vendor || '').toLowerCase();
      if (/anthropic|deepseek|minimax/.test(v)) return 0.1;
      if (/google|openai/.test(v)) return 0.25;
      if (/alibaba|qwen|zhipu|moonshot|bytedance|xai/.test(v)) return 0.2;
      return null;
    };
    const calcCachePrice = (pIn, vendor) => {
      const ratio = cacheDiscount(vendor);
      const m = String(pIn || '').match(/^(¥|\$)([\d.,]+)$/);
      if (!ratio || !m) return '—';
      const val = Number(m[2].replace(/,/g, '')) * ratio;
      return Number.isFinite(val) ? `${m[1]}${val < 1 ? val.toFixed(2) : val.toFixed(2)}` : '—';
    };
    $('#leaderboard-page').innerHTML = `
      <div class="report-bar" style="margin-bottom:14px">
        <span class="meta-line">只用第三方评测机构自己实测的成绩，编程 38% · 科研 19% · 专业办公 19% · 知识问答 14% · 真人盲选 10%</span>
        <span class="meta-line">${esc(lb.evalNote || '')}${lb.updatedAt ? ` · ${esc(lb.updatedAt)} 更新` : ''} · ${link('AIHOT 原版', 'https://aihot.news/leaderboard')}</span>
      </div>
      <div class="lb-card">
        <div class="lb-toolbar">
          <div class="lb-toolbar-left"><b>综合榜</b><span>${rows.length} 个模型</span></div>
          <div class="lb-toggles">
            <button class="radio-pill" data-lb-toggle="cn" aria-pressed="${state.lbCnOnly}"><i></i>国产模型</button>
            <button class="radio-pill" data-lb-toggle="open" aria-pressed="${state.lbOpenOnly}"><i></i>开源模型</button>
          </div>
        </div>
        <div style="overflow-x:auto">
          <table class="lb-table">
            <thead><tr><th>名次</th><th>模型</th><th>上线日期</th><th>缓存命中<br><small style="font-weight:400;opacity:.7">参考估算/百万 Token</small></th><th>输入价格<br><small style="font-weight:400;opacity:.7">人民币/百万 Token</small></th><th>输出价格<br><small style="font-weight:400;opacity:.7">人民币/百万 Token</small></th><th class="is-right">AIHOT 评分</th></tr></thead>
            <tbody>${rows.map((m) => {
              const rc = m.rank === 1 ? 'hot-rank-1' : m.rank === 2 ? 'hot-rank-2' : m.rank === 3 ? 'hot-rank-3' : '';
              const vd = VENDOR_DOMAINS[m.vendor] || Object.entries(VENDOR_DOMAINS).find(([k]) => String(m.vendor || '').toLowerCase().includes(k.toLowerCase()))?.[1];
              const logoUrl = vd ? faviconFor(vd.domain) : '';
              const [pIn, pOut] = splitPrice(m.price);
              const pCache = calcCachePrice(pIn, m.vendor);
              return `<tr>
                <td class="lb-rank ${rc}">${String(m.rank).padStart(2, '0')}</td>
                <td><div class="lb-model-cell">
                  <span class="vendor-logo ${vd?.dark ? 'dark' : ''}">${esc(String(m.vendor || m.name).slice(0, 1).toUpperCase())}${logoUrl ? `<img src="${esc(logoUrl)}" alt="${esc(m.vendor)}" loading="lazy" referrerpolicy="no-referrer">` : ''}</span>
                  <div class="lb-model-meta">
                    <div class="lb-model-top">${link(m.name, m.url)}${m.isOpen ? '<span class="lb-open-tag">开源权重</span>' : ''}${m.isCn ? '<span class="tag-mini cn">国产</span>' : ''}</div>
                    <div class="lb-vendor-sub">${esc(m.vendor)}</div>
                    <div class="lb-mobile-price">入 ${esc(pIn)} · 出 ${esc(pOut)}</div>
                  </div>
                </div></td>
                <td class="lb-date">${esc(m.releaseDate)}</td>
                <td class="lb-price" style="color:var(--ink-3)">${esc(pCache)}</td>
                <td class="lb-price">${esc(pIn)}</td>
                <td class="lb-price">${esc(pOut)}</td>
                <td class="is-right"><span class="lb-score-big">${esc(m.score ?? '-')}</span></td>
              </tr>`;
            }).join('')}</tbody>
          </table>
          ${rows.length ? '' : '<div class="empty">没有匹配的模型。</div>'}
        </div>
      </div>`;
    $('#result-status').textContent = `${rows.length} 个模型`;
  }

  function resetCellKind(ev) {
    if (ev.status !== 'confirmed') return { cls: 'is-announced', badge: ev.type === 'reset_credit' ? '推算发卡' : '推算重置' };
    if (ev.type === 'reset_credit') return { cls: 'is-card', badge: '发重置卡' };
    return { cls: 'is-confirmed', badge: '额度重置' };
  }

  function renderResetsPage() {
    const groups = aihot.resets || [];
    if (!groups.length) {
      $('#resets-page').innerHTML = `<div class="empty">暂无重置监控数据，请点击左下角「更多 → 刷新最新数据」。</div>`;
      $('#result-status').textContent = '0 个工具';
      return;
    }
    const g = groups.find((x) => x.id === state.resetProd) || groups[0];
    state.resetProd = g.id;
    const todayStr = g.today || data.editionDate;
    const events = (g.events || []).filter((ev) => textMatch(ev, state.query));
    const latestEv = events[0] || g.events?.[0] || null;
    if (!state.resetMonth) state.resetMonth = (latestEv?.day || todayStr).slice(0, 7);
    if (!state.resetDay) state.resetDay = latestEv?.day || todayStr;

    // 90-day KPI stats
    const nowTs = Date.parse(`${todayStr}T00:00:00+08:00`) || Date.now();
    const recent90 = (g.events || []).filter((e) => e.day && nowTs - Date.parse(`${e.day}T00:00:00+08:00`) <= 90 * 86400000);
    const reset90 = recent90.filter((e) => e.type !== 'reset_credit').length;
    const card90 = recent90.filter((e) => e.type === 'reset_credit').length;
    const uniqDays = [...new Set(recent90.map((e) => e.day))].sort();
    const gaps = [];
    for (let i = 1; i < uniqDays.length; i++) {
      const diff = (Date.parse(uniqDays[i]) - Date.parse(uniqDays[i - 1])) / 86400000;
      if (diff > 0) gaps.push(diff);
    }
    const avgGap = gaps.length ? (gaps.reduce((a, b) => a + b, 0) / gaps.length).toFixed(1).replace(/\.0$/, '') + ' 天' : '—';
    const lastDirect = (g.events || []).find((e) => e.type !== 'reset_credit');
    const lastDirectLabel = lastDirect?.day ? `${Number(lastDirect.day.slice(5, 7))}月${Number(lastDirect.day.slice(8, 10))}日` : '—';

    // Build monthly calendar grid (Monday-first)
    const [yr, mo] = state.resetMonth.split('-').map(Number);
    const firstOfMonth = new Date(yr, mo - 1, 1);
    const startOffset = (firstOfMonth.getDay() + 6) % 7;
    const daysInMonth = new Date(yr, mo, 0).getDate();
    const totalCells = startOffset + daysInMonth > 35 ? 42 : 35;
    const byDay = new Map();
    for (const ev of events) {
      if (!ev.day) continue;
      if (!byDay.has(ev.day)) byDay.set(ev.day, []);
      byDay.get(ev.day).push(ev);
    }

    let monthDirect = 0, monthCard = 0, monthEst = 0;
    for (const ev of events) {
      if (!ev.day || !ev.day.startsWith(state.resetMonth)) continue;
      if (ev.status !== 'confirmed') monthEst++;
      else if (ev.type === 'reset_credit') monthCard++;
      else monthDirect++;
    }
    const monthSummaryParts = [];
    if (monthDirect) monthSummaryParts.push(`额度重置 ${monthDirect} 次`);
    if (monthCard) monthSummaryParts.push(`发重置卡 ${monthCard} 次`);
    if (monthEst) monthSummaryParts.push(`推算/预告 ${monthEst} 次`);
    const monthSummary = monthSummaryParts.length ? `本月 ${monthSummaryParts.join(' · ')}` : '本月没有记录';

    const cellsHtml = [];
    for (let i = 0; i < totalCells; i++) {
      const cellDate = new Date(yr, mo - 1, 1 - startOffset + i);
      const y = cellDate.getFullYear(), m = String(cellDate.getMonth() + 1).padStart(2, '0'), dd = String(cellDate.getDate()).padStart(2, '0');
      const ymd = `${y}-${m}-${dd}`;
      const isOut = cellDate.getMonth() !== mo - 1;
      const dayEvs = byDay.get(ymd) || [];
      const primary = dayEvs.find((e) => e.status === 'confirmed' && e.type !== 'reset_credit') || dayEvs.find((e) => e.status === 'confirmed') || dayEvs[0];
      const kind = primary ? resetCellKind(primary) : null;
      const isToday = ymd === todayStr;
      const isSel = ymd === state.resetDay;
      cellsHtml.push(`<button class="cal-cell ${isOut ? 'is-out' : ''} ${kind ? kind.cls : ''}" data-cal-day="${ymd}" aria-selected="${isSel}">
        <span class="cal-num">${cellDate.getDate()}${isToday ? '<i class="cal-today-dot" title="今天"></i>' : ''}</span>
        ${kind ? `<span class="cal-badge">${kind.badge}${dayEvs.length > 1 ? ` +${dayEvs.length - 1}` : ''}</span>` : ''}
      </button>`);
    }

    // Right day detail panel
    const selEvs = byDay.get(state.resetDay) || [];
    const selMonthNum = Number(state.resetDay.slice(5, 7));
    const selDayNum = Number(state.resetDay.slice(8, 10));
    const selYear = state.resetDay.slice(0, 4);
    const detailHtml = selEvs.length
      ? selEvs.map((ev) => {
          const post = ev.posts?.[0];
          const extraPosts = (ev.posts || []).slice(1);
          return `<div class="reset-event" style="border-top:0;padding-top:0">
            <div class="${ev.status === 'confirmed' ? 'cal-status-ok' : 'cal-status-warn'}">● ${ev.status === 'confirmed' ? '官方已确认' : '已预告或推算，到账未核实'}</div>
            <b style="font-size:15px;margin-top:4px">${esc(ev.title)}</b>
            <div class="meta-line">${esc(ev.label)}${ev.updatedAt ? ` · ${esc(ev.updatedAt)}` : ''}${ev.audience ? ` · 适用范围：${esc(ev.audience)}` : ''}</div>
            ${post ? renderXPostCard(post) : ''}
            ${extraPosts.length ? `<details style="margin-top:8px"><summary style="cursor:pointer;font-size:12px;color:var(--ink-4)">另有 ${extraPosts.length} 条相关原帖</summary>${extraPosts.map((p) => renderXPostCard(p)).join('')}</details>` : ''}
          </div>`;
        }).join('<hr style="border:0;border-top:1px solid var(--line-soft);margin:8px 0">')
      : `<div style="padding:24px 0;color:var(--ink-4);font-size:13.5px">这一天没有重置或发卡记录。<br><br>${latestEv ? `<button class="cal-btn" data-cal-jump="${esc(latestEv.day)}">跳到最近一次记录（${esc(latestEv.day)}）→</button>` : ''}</div>`;

    const heroPost = latestEv?.posts?.[0];
    const isCurMonth = state.resetMonth === todayStr.slice(0, 7);

    $('#resets-page').innerHTML = `
      <div class="report-bar">
        <div class="pill-track">${groups.map((item) => `<button data-reset-prod="${item.id}" aria-pressed="${item.id === g.id}">${esc(item.name)} (${item.events?.length || 0})</button>`).join('')}</div>
        <span class="meta-line">全部为北京时间 · GMT+8</span>
      </div>
      ${g.desc ? `<p class="meta-line" style="margin-bottom:14px">${esc(g.desc)}</p>` : ''}

      ${latestEv ? `<section class="panel-card reset-hero">
        <div>
          <div class="cal-status-ok">● 监控正常 · 共收录 ${g.events.length} 条历史记录</div>
          <h2>最近一次：${esc(latestEv.title)}（${Number(latestEv.day.slice(5, 7))}月${Number(latestEv.day.slice(8, 10))}日）</h2>
          <p>${latestEv.audience ? `适用范围：${esc(latestEv.audience)}` : esc(latestEv.label)}</p>
          <p class="meta-line" style="margin-top:8px">确认帖时间不代表精确到账时间；历史记录截至 ${esc(g.checkedAt || todayStr)}。</p>
        </div>
        ${heroPost ? renderXPostCard(heroPost) : ''}
      </section>` : ''}

      <div class="reset-kpi ${g.hasCard ? '' : 'three'}">
        <div class="kpi-cell"><span>近 90 天额度重置</span><strong>${reset90} 次</strong></div>
        ${g.hasCard ? `<div class="kpi-cell"><span>近 90 天发重置卡</span><strong>${card90} 次</strong></div>` : ''}
        <div class="kpi-cell"><span>通常间隔</span><strong>${avgGap}</strong></div>
        <div class="kpi-cell"><span>上次额度重置</span><strong>${lastDirectLabel}</strong></div>
      </div>

      <h2 style="font-size:18px;font-weight:650;margin:4px 0 4px">重置日历</h2>
      <p class="meta-line" style="margin-bottom:12px">点日期查看当天的重置、发卡和原帖。</p>
      <section class="cal-shell">
        <div class="cal-left">
          <div class="cal-head">
            <div>
              <div class="cal-month">${yr} 年 ${mo} 月</div>
              <div class="cal-sub">${monthSummary}</div>
            </div>
            <div class="cal-nav">
              ${!isCurMonth ? `<button class="cal-btn" data-cal-jump="${esc(todayStr)}">今天</button>` : ''}
              ${latestEv && latestEv.day.slice(0, 7) !== state.resetMonth ? `<button class="cal-btn" data-cal-jump="${esc(latestEv.day)}">最近记录</button>` : ''}
              <button class="cal-btn" data-cal-step="-1" aria-label="上个月">‹</button>
              <button class="cal-btn" data-cal-step="1" aria-label="下个月" ${isCurMonth ? 'disabled' : ''}>›</button>
            </div>
          </div>
          <div class="cal-weekdays"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div>
          <div class="cal-grid" role="grid">${cellsHtml.join('')}</div>
          <div class="cal-legend">
            <span><i style="background:var(--ok)"></i>额度重置</span>
            ${g.hasCard ? `<span><i style="background:#60a5fa"></i>发重置卡</span>` : ''}
            <span><i style="background:var(--amber)"></i>已预告或推算，到账未核实</span>
          </div>
        </div>
        <aside class="cal-right" aria-label="选中日期详情">
          <div class="cal-right-head"><h3>${selMonthNum} 月 ${selDayNum} 日</h3><span>${selYear}</span></div>
          ${detailHtml}
        </aside>
      </section>
    `;
    $('#result-status').textContent = `${g.name} · ${g.events.length} 条历史`;
  }

  function shortVal(raw) {
    const s = String(raw || '');
    const m1 = s.match(/≈?¥[\d.,]+/);
    if (m1) return m1[0];
    const m2 = s.match(/[\d.,]+\s*(?:万)?(?:积分|Token|Credits|次|首歌|元)/i);
    if (m2) return m2[0];
    return s.slice(0, 10) || '免费';
  }
  function parseYuan(raw) {
    const m = String(raw || '').match(/¥([\d.,]+)/);
    return m ? Number(m[1].replace(/,/g, '')) || 0 : 0;
  }

  function renderTokensPage() {
    const ft = aihot.freeTokens || { groups: [] };
    const groups = ft.groups || [];
    const allItems = groups.flatMap((g) => g.items.map((it, idx) => ({ ...it, _id: `${g.title}-${idx}`, _group: g.title })));
    const totalYuan = Math.round(allItems.reduce((s, it) => s + parseYuan(it.fields['能领多少']), 0));
    const claimedYuan = Math.round(allItems.filter((it) => claimedTokens.has(it._id)).reduce((s, it) => s + parseYuan(it.fields['能领多少']), 0));

    const deckSize = 22;
    const deckPages = Math.max(1, Math.ceil(allItems.length / deckSize));
    const deckPage = Math.min(state.tokenDeckPage, deckPages - 1);
    const deckItems = allItems.slice(deckPage * deckSize, (deckPage + 1) * deckSize);

    const active = state.tokenGroup;
    const visibleGroups = groups.filter((g) => active === 'all' || g.title === active);
    let count = 0;

    const listHtml = visibleGroups.map((g) => {
      const items = g.items.map((it, idx) => ({ ...it, _id: `${g.title}-${idx}` })).filter((it) => {
        if (state.tokenApiOnly && /限产品内使用/.test(it.fields['门槛'] || '')) return false;
        return textMatch(it, state.query);
      });
      count += items.length;
      if (!items.length) return '';
      return `<h2 class="tk-group-title">${esc(g.title)}</h2>
      <div class="tk-list-card">${items.map((it) => {
        const goUrl = safe(it.url);
        const provider = it.fields['提供方'] || it.title.slice(0, 6);
        const logoUrl = goUrl ? faviconFor(goUrl) : '';
        const isAllModel = /全部|所有|任意/.test(it.fields['能用在'] || '');
        const valShort = shortVal(it.fields['能领多少']);
        const checkShort = String(it.fields['核实'] || '').replace(/（北京时间）.*/, '').slice(0, 10);
        return `<div class="tk-row">
          <div class="tk-row-main">
            <span class="tk-logo">${esc(provider.slice(0, 1).toUpperCase())}${logoUrl ? `<img src="${esc(logoUrl)}" alt="${esc(provider)}" loading="lazy" referrerpolicy="no-referrer">` : ''}</span>
            <button class="tk-row-center" data-tk-toggle="${esc(it._id)}">
              <div class="tk-row-title">${esc(it.title)}</div>
              <div class="tk-row-models">${esc(it.fields['能用在'] || it.fields['怎么领'] || '')}</div>
              <div class="tk-row-meta">
                <span class="scope-tag ${isAllModel ? 'all' : 'part'}">${isAllModel ? '所有模型' : '部分模型'}</span>
                ${it.fields['门槛'] ? `<span>· ${esc(it.fields['门槛'])}</span>` : ''}
                ${checkShort ? `<span>· ${esc(checkShort)}核实</span>` : ''}
                <span>›</span>
              </div>
            </button>
            <div class="tk-row-right">
              <span class="tk-val-num">${esc(valShort)}</span>
              ${goUrl ? `<a class="tk-cta" href="${esc(goUrl)}" target="_blank" rel="noopener noreferrer" data-tk-claim="${esc(it._id)}">去领 ↗</a>` : ''}
            </div>
          </div>
          <div class="tk-detail" data-tk-detail="${esc(it._id)}" hidden>
            ${it.fields['能用在'] ? `<div class="tk-detail-box"><b>适用模型：</b>${esc(it.fields['能用在'])}</div>` : ''}
            ${it.fields['能领多少'] ? `<div><b>额度详情：</b>${esc(it.fields['能领多少'])}</div>` : ''}
            ${it.fields['怎么领'] ? `<div><b>领取步骤：</b>${esc(it.fields['怎么领'])}</div>` : ''}
            ${it.fields['有效期'] ? `<div><b>有效期：</b>${esc(it.fields['有效期'])}</div>` : ''}
            ${it.fields['核实'] ? `<div class="meta-line">核实：${esc(it.fields['核实'])}</div>` : ''}
          </div>
        </div>`;
      }).join('')}</div>`;
    }).join('');

    $('#tokens-page').innerHTML = `
      <p class="meta-line" style="margin-bottom:14px">能免费领的大模型额度，按官方价折成人民币。${ft.updatedAt ? ` · 更新 ${esc(ft.updatedAt)}` : ''}</p>
      <div class="tk-bento">
        <div class="tk-summary">
          <div>
            <div class="meta-line">当前可领估值</div>
            <div class="tk-big-val">¥${totalYuan}</div>
          </div>
          <div class="tk-sub-stat">
            <div>已点击领取<b>¥${claimedYuan}（${claimedTokens.size} / ${allItems.length}）</b></div>
            <div>收录活动<b>${allItems.length} 个免费额度</b></div>
          </div>
        </div>
        <div class="tk-deck-card">
          <div class="tk-deck-head"><b>我的卡册</b><span class="meta-line">${allItems.length} 张 · 已收 ${claimedTokens.size} 张</span></div>
          <div class="tk-deck-grid">${deckItems.map((it) => {
            const p = it.fields['提供方'] || it.title.slice(0, 6);
            const logoUrl = safe(it.url) ? faviconFor(it.url) : '';
            const claimed = claimedTokens.has(it._id);
            return `<button class="tk-mini ${claimed ? 'is-claimed' : ''}" data-tk-deck-toggle="${esc(it._id)}" title="${esc(it.title)}（点击标记已收）">
              <span class="tk-mini-val">${esc(shortVal(it.fields['能领多少']))}</span>
              <span class="tk-mini-logo">${esc(p.slice(0, 1).toUpperCase())}${logoUrl ? `<img src="${esc(logoUrl)}" alt="${esc(p)}" loading="lazy" referrerpolicy="no-referrer">` : ''}</span>
              <span class="tk-mini-name">${esc(p.slice(0, 8))}</span>
            </button>`;
          }).join('')}</div>
          <div class="tk-pager">
            <button class="cal-btn" data-tk-page="${Math.max(0, deckPage - 1)}" ${deckPage === 0 ? 'disabled' : ''}>‹</button>
            ${Array.from({ length: deckPages }, (_, i) => `<button class="tk-dot" data-tk-page="${i}" aria-current="${i === deckPage}" aria-label="第 ${i + 1} 页"></button>`).join('')}
            <button class="cal-btn" data-tk-page="${Math.min(deckPages - 1, deckPage + 1)}" ${deckPage === deckPages - 1 ? 'disabled' : ''}>›</button>
          </div>
        </div>
      </div>
      <div class="report-bar">
        <div class="pill-track">
          <button data-token-group="all" aria-pressed="${active === 'all'}">全部</button>
          ${groups.map((g) => `<button data-token-group="${esc(g.title)}" aria-pressed="${active === g.title}">${esc(g.title.replace(/（.*）/, ''))}</button>`).join('')}
        </div>
        <button class="radio-pill" data-tk-api-only aria-pressed="${state.tokenApiOnly}"><i></i>能当 API 用</button>
      </div>
      ${listHtml || '<div class="empty">没有匹配的免费额度活动。</div>'}`;
    $('#result-status').textContent = `${count} 个活动`;
  }

  const CHANGELOG_ENTRIES = [
    { date: '2026 年 12 月 1 日', time: '01:25', type: 'update', typeLabel: '更新', title: '模型榜补齐缓存命中列，重构 Agent 接入 / 关于 / 更新日志 / 反馈四页', body: '模型榜新增缓存命中参考价格列；Agent 接入升级为 2×2 四方式（Skill / MCP / RSS / REST API）交互面板；关于、更新日志与反馈页均升级为原站同款双栏结构，反馈支持本地持久化记录。' },
    { date: '2026 年 12 月 1 日', time: '01:13', type: 'opt', typeLabel: '优化', title: '1:1 重构模型榜厂商 Logo、Token 羊毛卡册与重置监控原帖卡', body: '模型榜接入厂商 Logo 与独立输入/输出列；Token 羊毛升级为顶部双栏 Bento + 2×11 我的卡册 + 横向手风琴列表行；重置监控原帖卡补齐推特头像、真实作者姓名、@账号与「查看原文 ↗」直链。' },
    { date: '2026 年 12 月 1 日', time: '00:56', type: 'update', typeLabel: '更新', title: '全量拉通 104 条重置历史与双栏交互式重置日历', body: '接入 Codex(66)、Antigravity(17)、Claude(17)、Grok Bot(4) 四个全量重置历史接口，内置 429 限流降级与本地合并缓存，支持按月翻页与三色日历联动详情。' },
    { date: '2026 年 12 月 1 日', time: '00:35', type: 'fix', typeLabel: '修复', title: '修复深空玻璃浮层裁剪、8 分类枚举与热点多源报道字段', body: '将「更多」弹窗移出毛玻璃侧栏避免裁剪；对齐 ai-models / ai-products / tip 真实分类枚举；热点时间线切换读取 story.reports 字段。' },
    { date: '2026 年 12 月 1 日', time: '00:15', type: 'update', typeLabel: '新增', title: '上线 6 套外观风格并接入「宏观经济」与「Web3 链上」频道', body: '左下角「更多 → 外观」定版 6 套风格（暗色 / 浅色 / 紫夜 / 苹果深空玻璃 / 新粗野 / 赛博霓虹）；左侧内容栏正式加入宏观经济与 Web3 链上（含 DefiLlama 指标与 10 个关注项目）。' },
    { date: '2026 年 11 月 30 日', time: '23:55', type: 'update', typeLabel: '更新', title: '「羊羊Leo的资讯中心」1:1 复刻版上线', body: '基于开源框架 KKKKhazix/AIHOT（MIT）理念与公开只读接口，在本地零依赖 Node.js 环境完成全频道复刻与离线归档同步。' },
  ];

  function loadFeedbacks() { try { return JSON.parse(store.get('leo-local-feedbacks') || '[]'); } catch { return []; } }
  function saveFeedbacks(arr) { store.set('leo-local-feedbacks', JSON.stringify(arr)); }

  function renderUtilityPage(page) {
    if (page === 'agent') {
      const tab = state.agentTab;
      const cards = [
        { id: 'skill', badge: '最省事', title: 'Agent Skill', desc: '装一次，以后不用再更新，用中文直接问今日热点与重置状态', sub: 'Claude Code · Codex · Gemini CLI · OpenCode' },
        { id: 'mcp', badge: '11 个工具', title: 'MCP Server', desc: '填一个远程地址，大模型直接获得 11 个只读查询工具', sub: 'Claude Desktop · Cursor · Windsurf' },
        { id: 'rss', badge: '免 Key', title: 'RSS 订阅', desc: '复制订阅地址，用任意阅读器或 n8n 自动化工作流订阅', sub: 'Reeder · Folo · Inoreader · n8n' },
        { id: 'api', badge: '本地 + 云端', title: 'REST API', desc: '匿名只读 GET + 本机一键同步 POST，方便脚本与二次开发', sub: 'OpenAPI 3.1 · Node.js · Python · 飞书机器人' },
      ];
      const panels = {
        skill: `<div class="panel-card">
          <h2>Agent Skill · 2.0.0</h2>
          <p>适合常用 Claude Code / Codex / Gemini CLI 的场景：读取官方 Skill 说明后，查询与整理都在服务端完成。</p>
          <div class="step-item"><div class="step-num">STEP 01 · 读取 Skill 完整包</div><div class="code-box"><span>https://aihot.news/aihot-skill/README.md</span><button class="copy-mini" data-copy-text="https://aihot.news/aihot-skill/README.md">复制</button></div></div>
          <div class="step-item"><div class="step-num">STEP 02 · 不装 Skill 也能直接读 Agent 入口</div><div class="code-box"><span>https://aihot.news/api/v1/agent</span><button class="copy-mini" data-copy-text="https://aihot.news/api/v1/agent">复制</button></div></div>
          <div class="step-item"><div class="step-num">STEP 03 · 装好后可以直接这样问</div><div class="code-box"><span>帮我看看今天 AI 圈最热的 5 件事，以及 Codex 最近有没有发重置卡</span><button class="copy-mini" data-copy-text="帮我看看今天 AI 圈最热的 5 件事，以及 Codex 最近有没有发重置卡">复制</button></div></div>
        </div>`,
        mcp: `<div class="panel-card">
          <h2>远程 MCP Server（Streamable HTTP）</h2>
          <p>无需 API Key，支持 11 个只读工具：<code>aihot_get_latest</code>、<code>aihot_search</code>、<code>aihot_get_hot_topics</code>、<code>aihot_get_story</code>、<code>aihot_get_daily/weekly/monthly</code>、以及 4 大工具重置查询。</p>
          <div class="step-item"><div class="step-num">MCP Endpoint</div><div class="code-box"><span>https://aihot.news/api/mcp</span><button class="copy-mini" data-copy-text="https://aihot.news/api/mcp">复制</button></div></div>
          <div class="step-item"><div class="step-num">JSON 配置片段</div><div class="code-box"><span>{"mcpServers":{"aihot":{"url":"https://aihot.news/api/mcp"}}}</span><button class="copy-mini" data-copy-text='{"mcpServers":{"aihot":{"url":"https://aihot.news/api/mcp"}}}'>复制</button></div></div>
        </div>`,
        rss: `<div class="panel-card">
          <h2>RSS 订阅源（全免 Key）</h2>
          <p>可直接在 Folo / Reeder / Inoreader 或 n8n 中订阅，建议开启 gzip/br 压缩。</p>
          ${[
            ['精选摘要 RSS（推荐 · 最新 50 条）', 'https://aihot.news/feed.xml'],
            ['精选全文 RSS', 'https://aihot.news/feed/full.xml'],
            ['AI 日报 RSS', 'https://aihot.news/feed/daily.xml'],
            ['AI 周报 RSS（每周一更新）', 'https://aihot.news/feed/weekly.xml'],
            ['AI 月报 RSS（每月 1 日更新）', 'https://aihot.news/feed/monthly.xml'],
          ].map(([l, u]) => `<div class="step-item"><div class="step-num">${esc(l)}</div><div class="code-box"><span>${esc(u)}</span><button class="copy-mini" data-copy-text="${esc(u)}">复制</button></div></div>`).join('')}
        </div>`,
        api: `<div class="panel-card">
          <h2>REST API（本机服务 + AIHOT OpenAPI v1）</h2>
          <p>本机服务运行在 <code>127.0.0.1:4317</code>，支持一键触发全频道同步；上游 AIHOT 接口全匿名只读。</p>
          ${[
            ['本机一键同步全部频道（POST）', 'curl -X POST http://127.0.0.1:4317/api/sync-aihot'],
            ['AIHOT 精选动态（GET）', 'curl --compressed -H "Accept: application/json" "https://aihot.news/api/v1/items?mode=selected&limit=20"'],
            ['AIHOT 多源热点榜（GET）', 'curl --compressed -H "Accept: application/json" "https://aihot.news/api/v1/hot-topics"'],
            ['AIHOT OpenAPI 3.1 规范', 'https://aihot.news/openapi-v1.json'],
            ['模型榜 & Token 羊毛 Markdown', 'https://aihot.news/leaderboard.md'],
          ].map(([l, u]) => `<div class="step-item"><div class="step-num">${esc(l)}</div><div class="code-box"><span>${esc(u)}</span><button class="copy-mini" data-copy-text="${esc(u)}">复制</button></div></div>`).join('')}
        </div>`,
      };
      $('#agent-page').innerHTML = `
        <p class="meta-line">把「羊羊Leo的资讯中心」与 AIHOT 开放数据流接进你的 Agent、阅读器或自动化脚本。</p>
        <div class="status-row">
          <span class="meta-pill ok">● 服务正常</span>
          <span class="meta-pill">API 版本 2.0.0</span>
          <span class="meta-pill">匿名只读 · 无需 Key</span>
          <span class="meta-pill">本机端口 127.0.0.1:4317</span>
        </div>
        <div class="agent-grid" role="tablist">${cards.map((c) => `<button class="agent-tab-card" role="tab" data-agent-tab="${c.id}" aria-selected="${tab === c.id}">
          <div class="agent-tab-top"><b>${esc(c.title)}</b><span class="cl-tag">${esc(c.badge)}</span></div>
          <p>${esc(c.desc)}</p>
          <small>${esc(c.sub)}</small>
        </button>`).join('')}</div>
        ${panels[tab] || panels.skill}`;
      $('#result-status').textContent = '4 种接入方式';
    } else if (page === 'about') {
      const samplePool = selectedList.slice(0, 8);
      if (aboutSampleIdx >= samplePool.length) aboutSampleIdx = 0;
      const sample = samplePool[aboutSampleIdx] || selectedList[0];
      const resetTotal = (aihot.resets || []).reduce((s, g) => s + (g.events?.length || 0), 0);
      const tokenTotal = (aihot.freeTokens?.groups || []).reduce((s, g) => s + g.items.length, 0);

      // 32 dense converging source lines: 8 selected cyan lines + 24 noise/all lines, each interactive on hover
      const totalLines = 32;
      const cyanIndices = new Set([2, 6, 10, 14, 17, 21, 25, 29]);
      const nonSelectedPool = allList.filter((x) => !selectedList.some((s) => s.id === x.id));
      let sCursor = 0, nCursor = 0;
      const paths = Array.from({ length: totalLines }, (_, i) => {
        const y0 = 10 + (i / (totalLines - 1)) * 268;
        const spread = (y0 - 144) / 134;
        const c1x = 180 + (i % 5) * 26;
        const c1y = y0 + spread * 4;
        const c2x = 430 + (i % 4) * 28;
        const c2y = 144 + spread * 24;
        const cyan = cyanIndices.has(i);
        const item = cyan
          ? (samplePool[sCursor++ % Math.max(1, samplePool.length)] || selectedList[0])
          : (nonSelectedPool[nCursor++ % Math.max(1, nonSelectedPool.length)] || allList[i % Math.max(1, allList.length)]);
        return {
          id: `sp${i}`,
          idx: i,
          sampleIdx: cyan ? (sCursor - 1) % Math.max(1, samplePool.length) : -1,
          d: `M-8 ${y0.toFixed(1)} C${c1x} ${c1y.toFixed(1)}, ${c2x} ${c2y.toFixed(1)}, 758 144`,
          cyan,
          dur: cyan ? 3.6 : (3.8 + (i % 5) * 0.45),
          begin: ((i * 0.37) % 3.4).toFixed(2),
          item,
        };
      });

      const tadpoles = paths.map((p, i) => {
        if (p.cyan) {
          return `<g pointer-events="none">
            <path d="M-38,0 Q-16,-2.5 0,0 Q-16,2.5 -38,0 Z" fill="url(#tad-cyan)" opacity="0.92">
              <animateMotion dur="${p.dur}s" begin="${p.begin}s" repeatCount="indefinite" rotate="auto"><mpath href="#${p.id}"/></animateMotion>
              <animate attributeName="opacity" values="0;0.95;1;0.95;0" keyTimes="0;0.1;0.82;0.95;1" dur="${p.dur}s" begin="${p.begin}s" repeatCount="indefinite"/>
            </path>
            <circle r="3.2" fill="#7ef9ff" filter="url(#tad-glow)">
              <animateMotion dur="${p.dur}s" begin="${p.begin}s" repeatCount="indefinite" rotate="auto"><mpath href="#${p.id}"/></animateMotion>
              <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.08;0.92;1" dur="${p.dur}s" begin="${p.begin}s" repeatCount="indefinite"/>
            </circle>
          </g>`;
        }
        if (i % 2 !== 0) return '';
        return `<g pointer-events="none">
          <path d="M-24,0 Q-10,-1.7 0,0 Q-10,1.7 -24,0 Z" fill="url(#tad-noise)">
            <animateMotion dur="${p.dur}s" begin="${p.begin}s" repeatCount="indefinite" rotate="auto" keyPoints="0;0.64" keyTimes="0;1" calcMode="spline" keySplines="0.2 0 0.6 1"><mpath href="#${p.id}"/></animateMotion>
            <animate attributeName="opacity" values="0;0.58;0.45;0" keyTimes="0;0.15;0.7;1" dur="${p.dur}s" begin="${p.begin}s" repeatCount="indefinite"/>
          </path>
          <circle r="1.9" fill="#94a3b8">
            <animateMotion dur="${p.dur}s" begin="${p.begin}s" repeatCount="indefinite" rotate="auto" keyPoints="0;0.64" keyTimes="0;1" calcMode="spline" keySplines="0.2 0 0.6 1"><mpath href="#${p.id}"/></animateMotion>
            <animate attributeName="opacity" values="0;0.65;0.4;0" keyTimes="0;0.15;0.7;1" dur="${p.dur}s" begin="${p.begin}s" repeatCount="indefinite"/>
          </circle>
        </g>`;
      }).join('');

      const streamSvg = `<svg viewBox="0 0 764 288" preserveAspectRatio="xMaxYMid slice" aria-label="信息筛选动态流，悬停线条可查看来源">
        <defs>
          <linearGradient id="st-cyan" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#12ccd8" stop-opacity="0.06"/>
            <stop offset="55%" stop-color="#12ccd8" stop-opacity="0.34"/>
            <stop offset="100%" stop-color="#2ce2e8" stop-opacity="0.78"/>
          </linearGradient>
          <linearGradient id="tad-cyan" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#12ccd8" stop-opacity="0"/>
            <stop offset="65%" stop-color="#12ccd8" stop-opacity="0.78"/>
            <stop offset="100%" stop-color="#a5f3fc" stop-opacity="1"/>
          </linearGradient>
          <linearGradient id="tad-noise" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#94a3b8" stop-opacity="0"/>
            <stop offset="100%" stop-color="#cbd5e1" stop-opacity="0.72"/>
          </linearGradient>
          <filter id="tad-glow" x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="2.6" result="b"/>
            <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
        </defs>
        <g fill="none">
          ${paths.map((p) => `<path id="${p.id}" class="stream-line" data-line-idx="${p.idx}" d="${p.d}" stroke="${p.cyan ? 'url(#st-cyan)' : 'currentColor'}" stroke-opacity="${p.cyan ? '0.88' : '0.13'}" stroke-width="${p.cyan ? '1.5' : '0.95'}"/>`).join('')}
        </g>
        ${tadpoles}
        <g fill="none">
          ${paths.map((p) => `<path class="stream-hit" data-hit-idx="${p.idx}" d="${p.d}" stroke="transparent" stroke-width="9"/>`).join('')}
        </g>
        <circle cx="758" cy="144" r="5" fill="#2ce2e8" opacity="0.8" filter="url(#tad-glow)" pointer-events="none">
          <animate attributeName="r" values="3.5;7.5;3.5" dur="3.6s" repeatCount="indefinite"/>
          <animate attributeName="opacity" values="0.35;0.95;0.35" dur="3.6s" repeatCount="indefinite"/>
        </circle>
      </svg>`;

      const renderSampleInner = (it, idx) => `
        <div class="meta-line" style="margin-bottom:4px;display:flex;align-items:center;justify-content:space-between;gap:8px">
          <span><span class="pick-pill">最近精选</span> · ${esc(it.sourceName)}</span>
          ${Number.isFinite(Number(it.aihotScore)) ? `<span class="score-pill high" style="height:19px"><span>AI 评分</span><b>${esc(it.aihotScore)}</b></span>` : ''}
        </div>
        <b>${esc(it.title)}</b>
        <p>${esc(it.summary || it.brief)}</p>
        <div class="sample-foot">
          <div class="card-actions" style="margin-top:0">${link('查看原文', it.sourceUrl)}</div>
          <div class="sample-dots">${samplePool.map((_, i) => `<button class="sample-dot" data-about-sample="${i}" aria-current="${i === idx}" aria-label="第 ${i + 1} 条精选"></button>`).join('')}</div>
        </div>`;

      $('#about-page').innerHTML = `
        <section class="about-open-hero">
          <div class="about-eyebrow">关于 羊羊Leo的资讯中心</div>
          <h2 class="about-big-title">世界每天都有新动静，<span>你想看的，只有几条。</span></h2>
          <div class="about-hero-bar">
            <p>只抓你真正关心的领域与信源，把海量噪声和重复转发筛掉——从 AI 动态、模型榜、重置日历、Token 羊毛，到宏观经济与 Web3 链上，留出每天最值得看的几条。</p>
            <div class="about-cta-row">
              <button class="btn-primary" data-page-choice="selected">看今天的精选 →</button>
              <button class="btn-ghost" data-page-choice="daily">读最新日报</button>
            </div>
          </div>
        </section>

        <section class="about-stream" id="about-stream" aria-label="多源汇聚动态筛选流">
          <div class="stream-canvas" id="stream-canvas">
            ${streamSvg}
            <div class="stream-tip" id="stream-tip" hidden></div>
          </div>
          ${sample ? `<article class="about-sample-card" id="about-sample-card"><div class="about-sample-body" id="about-sample-body">${renderSampleInner(sample, aboutSampleIdx)}</div></article>` : ''}
        </section>

        <section class="about-open-grid" aria-label="信息处理流水线">
          <div class="about-col">
            <div class="about-col-head"><span>01</span><h3>采集</h3></div>
            <div class="about-col-num">${allList.length}<small>条动态</small></div>
            <p>接入 AIHOT 开放只读流与本地自选源，覆盖官方博客、X 账号、学术论文、产品发布与链上指标。</p>
            <div class="about-col-foot">AI 80 · Web3 ${web3List.length} · 宏观 ${macroList.length}</div>
          </div>
          <div class="about-col">
            <div class="about-col-head"><span>02</span><h3>聚合</h3></div>
            <div class="about-col-num">${(aihot.hotTopics || []).length}<small>个热点</small></div>
            <p>把讲同一件事的多家媒体与官方报道归成一组，省得反复看，热点榜与多源时间线直接从这里算出来。</p>
            <div class="about-col-foot">支持点击实时展开多源报道</div>
          </div>
          <div class="about-col">
            <div class="about-col-head"><span>03</span><h3>精选</h3></div>
            <div class="about-col-num">${selectedList.length}<small>条精选</small></div>
            <p>先筛掉营销稿、水文和重复转发，只留有实际信息量的内容，附带中文摘要、AI 评分和推荐理由。</p>
            <div class="about-col-foot">8 大分类实时筛选 · 本地收藏</div>
          </div>
          <div class="about-col">
            <div class="about-col-head"><span>04</span><h3>工具与成刊</h3></div>
            <div class="about-col-num">${(aihot.leaderboard?.models || []).length}<small>个模型</small></div>
            <p>同步日/周/月报、92 模型实测榜、${resetTotal} 条工具重置月历与 ${tokenTotal} 个 Token 羊毛，一键离线归档。</p>
            <div class="about-col-foot">也支持 RSS / API / MCP 接入</div>
          </div>
        </section>

        <section class="about-creator">
          <div class="creator-copy">
            <div class="about-eyebrow">做这个站的人</div>
            <div class="creator-title-row">
              <span class="creator-avatar">Leo</span>
              <h2>嗨，我是 <span>羊羊Leo</span></h2>
            </div>
            <p>希望自己打磨的这个本地资讯中心，能帮你每天省下刷信息流的时间。</p>
            <p>一边同步全网 AI 动态、模型榜、重置日历和免费 Token 羊毛，一边把宏观经济与 Web3 链上 10 个重点项目放进同一套清爽界面里；未来也可以按每个人的兴趣私人订制专属信源。</p>
            <p>它一直在持续迭代，改了什么都写在 <button data-page-choice="changelog">更新日志</button> 里；有新想法、想加新领域，直接记在 <button data-page-choice="feedback">反馈页</button>。</p>
          </div>
          <div>
            <div class="about-side-head">开源致谢与本地入口</div>
            <a class="about-side-card" href="https://github.com/KKKKhazix/AIHOT" target="_blank" rel="noopener noreferrer">
              <div class="about-side-ico">GH</div>
              <div>
                <h4>基于 KKKKhazix/AIHOT（MIT）</h4>
                <p>界面与开放接口设计致敬数字生命卡兹克开源的 AIHOT 框架，点击访问原项目仓库 ↗</p>
              </div>
            </a>
            <div class="about-side-card">
              <div class="about-side-ico">6×</div>
              <div>
                <h4>零依赖本地运行 · 6 套获奖外观</h4>
                <p>纯 Node.js 原生构建，数据归档于本地 D/E 盘，支持左下角「更多」一键刷新与切换 6 套风格。</p>
              </div>
            </div>
          </div>
        </section>

        <div class="about-disclaimer">
          羊羊Leo的资讯中心是私有本地聚合与阅读索引，原文版权归各来源所有。如需调整信源、增删栏目或记录问题，可随时前往 <button data-page-choice="feedback">反馈页</button>。
        </div>
        <div class="about-bottom-bar">
          <span>用心打磨的个人资讯中心 · since 2026</span>
          <span>最近同步 ${esc(aihot.syncedAt || data.editionDate)}</span>
        </div>`;

      const cardEl = $('#about-sample-card');
      const bodyEl = $('#about-sample-body');
      const switchSample = (nextIdx) => {
        if (!cardEl || !bodyEl || !samplePool.length) return;
        aboutSampleIdx = (nextIdx + samplePool.length) % samplePool.length;
        cardEl.classList.add('is-pulse');
        bodyEl.classList.add('is-switching');
        setTimeout(() => {
          if (state.page !== 'about') return;
          bodyEl.innerHTML = renderSampleInner(samplePool[aboutSampleIdx], aboutSampleIdx);
          bodyEl.classList.remove('is-switching');
        }, 220);
        setTimeout(() => cardEl.classList.remove('is-pulse'), 700);
      };
      const streamBox = $('#stream-canvas');
      const tipEl = $('#stream-tip');
      let activeHit = -1;
      if (streamBox && tipEl) {
        const showTip = (idx, clientX, clientY) => {
          const p = paths[idx];
          if (!p || !p.item) return;
          if (activeHit !== idx) {
            if (activeHit >= 0) streamBox.querySelector(`[data-line-idx="${activeHit}"]`)?.classList.remove('is-hover');
            streamBox.querySelector(`[data-line-idx="${idx}"]`)?.classList.add('is-hover');
            activeHit = idx;
            const it = p.item;
            const scoreStr = Number.isFinite(Number(it.aihotScore)) ? ` · ${it.aihotScore}分` : '';
            tipEl.innerHTML = `<div class="stream-tip-top"><span>${esc(it.sourceName || '信息源')}</span><span class="stream-tip-badge ${p.cyan ? 'ok' : 'no'}">${p.cyan ? `✓ 入选精选${scoreStr}` : `已过滤${scoreStr}`}</span></div><b>${esc(it.title)}</b>`;
          }
          const rect = streamBox.getBoundingClientRect();
          const left = Math.max(8, Math.min(rect.width - 330, clientX - rect.left + 14));
          const top = Math.max(4, Math.min(rect.height - 86, clientY - rect.top - 58));
          tipEl.style.left = `${left}px`;
          tipEl.style.top = `${top}px`;
          tipEl.hidden = false;
        };
        const hideTip = () => {
          if (activeHit >= 0) streamBox.querySelector(`[data-line-idx="${activeHit}"]`)?.classList.remove('is-hover');
          activeHit = -1;
          tipEl.hidden = true;
        };
        streamBox.addEventListener('mousemove', (ev) => {
          const hit = ev.target.closest('[data-hit-idx]');
          if (hit) showTip(Number(hit.dataset.hitIdx), ev.clientX, ev.clientY);
          else hideTip();
        });
        streamBox.addEventListener('mouseleave', hideTip);
        streamBox.addEventListener('click', (ev) => {
          const hit = ev.target.closest('[data-hit-idx]');
          if (!hit) return;
          const p = paths[Number(hit.dataset.hitIdx)];
          if (p && p.sampleIdx >= 0) switchSample(p.sampleIdx);
        });
      }
      if (cardEl) {
        cardEl.addEventListener('mouseenter', () => { aboutPaused = true; });
        cardEl.addEventListener('mouseleave', () => { aboutPaused = false; });
        cardEl.addEventListener('click', (ev) => {
          const dot = ev.target.closest('[data-about-sample]');
          if (dot) switchSample(Number(dot.dataset.aboutSample));
        });
      }
      if (aboutTimer) clearInterval(aboutTimer);
      if (samplePool.length > 1) {
        aboutTimer = setInterval(() => {
          if (state.page !== 'about') { clearInterval(aboutTimer); aboutTimer = null; return; }
          if (!aboutPaused) switchSample(aboutSampleIdx + 1);
        }, 3600);
      }
      $('#result-status').textContent = '';
    } else if (page === 'changelog') {
      const f = state.clFilter;
      const list = CHANGELOG_ENTRIES.filter((x) => f === 'all' || x.type === f);
      const byDate = new Map();
      for (const item of list) {
        if (!byDate.has(item.date)) byDate.set(item.date, []);
        byDate.get(item.date).push(item);
      }
      const timelineHtml = [...byDate.entries()].map(([dt, arr]) => `<h2 class="cl-date">${esc(dt)}</h2>${arr.map((it) => `<article class="cl-entry">
        <div class="cl-entry-meta"><span>${esc(it.time)}</span><span class="cl-tag ${it.type === 'opt' ? 'opt' : it.type === 'fix' ? 'fix' : ''}">${esc(it.typeLabel)}</span></div>
        <h3>${esc(it.title)}</h3>
        <p>${esc(it.body)}</p>
      </article>`).join('')}`).join('');
      $('#changelog-page').innerHTML = `<p class="meta-line" style="margin-bottom:16px">新功能、排版重构、问题修复与数据源接入，都记在这里。</p>
        <div class="two-col-util">
          <div>${timelineHtml || '<div class="empty">该分类下暂无日志。</div>'}</div>
          <aside>
            <div class="panel-card">
              <div class="pop-label" style="margin-bottom:10px">按类型看</div>
              <div style="display:flex;flex-wrap:wrap;gap:6px">
                ${[['all', '全部'], ['update', '更新/新增'], ['opt', '优化'], ['fix', '修复']].map(([id, label]) => `<button class="radio-pill" data-cl-filter="${id}" aria-pressed="${f === id}"><i></i>${label}</button>`).join('')}
              </div>
            </div>
            <div class="panel-card">
              <h3 style="font-size:15px;font-weight:650;margin-bottom:6px">有想法或遇到问题？</h3>
              <p style="font-size:13px;margin-bottom:12px">想加新的垂直信源、调整筛选权重或修某个细节，直接记在反馈里。</p>
              <button class="btn-primary" data-page-choice="feedback">去写反馈 →</button>
            </div>
          </aside>
        </div>`;
      $('#result-status').textContent = `${list.length} 条记录`;
    } else if (page === 'feedback') {
      const saved = loadFeedbacks();
      $('#feedback-page').innerHTML = `<p class="meta-line" style="margin-bottom:16px">记下你想新增的领域、信源、样式微调或发现的 Bug，自动保存在本机并可一键复制。</p>
        <div class="two-col-util">
          <div>
            <form class="panel-card" id="fb-form">
              <div class="fb-field">
                <label for="fb-text">想说点什么？</label>
                <textarea class="fb-textarea" id="fb-text" maxlength="2000" placeholder="例如：希望在「宏观经济」里增加美联储议息日历，或者把某个新信源接进来…"></textarea>
                <div class="meta-line" style="text-align:right;margin-top:4px"><span id="fb-count">0</span> / 2000</div>
              </div>
              <div class="fb-field">
                <label for="fb-tag">分类 / 关联板块（选填）</label>
                <input class="fb-input" id="fb-tag" type="text" placeholder="例如：模型榜 / 重置监控 / 新增垂直领域">
              </div>
              <div class="fb-foot">
                <span class="meta-line">仅保存在本机浏览器 localStorage，不上传外部服务器。</span>
                <button class="btn-primary" type="submit">保存本地反馈</button>
              </div>
            </form>
            ${saved.length ? `<div class="panel-card">
              <h3 style="font-size:15px;font-weight:650;margin-bottom:10px">已保存的想法与待办（${saved.length}）</h3>
              ${saved.map((it, idx) => `<div class="digest-item">
                <div style="display:flex;justify-content:space-between;gap:8px;align-items:center">
                  <span class="meta-line">${esc(it.at)}${it.tag ? ` · ${esc(it.tag)}` : ''}</span>
                  <div style="display:flex;gap:8px"><button class="copy-mini" data-copy-text="${esc(it.text)}">复制</button><button class="copy-mini" data-fb-del="${idx}">删除</button></div>
                </div>
                <p style="margin-top:4px;white-space:pre-wrap">${esc(it.text)}</p>
              </div>`).join('')}
            </div>` : ''}
          </div>
          <aside>
            <div class="panel-card">
              <h3 style="font-size:15px;font-weight:650;margin-bottom:8px">写清楚这几点，改起来更快</h3>
              <div class="fb-guide-item"><b>01</b><span>说清在哪个页面（如模型榜、重置监控、Web3 链上）以及你期望的呈现方式。</span></div>
              <div class="fb-guide-item"><b>02</b><span>如果要新增信源，贴上官网、RSS 或公开 API 地址即可。</span></div>
              <div class="fb-guide-item"><b>03</b><span>遇到显示异常时，说明当前用的是 6 套外观里的哪一套。</span></div>
            </div>
            <div class="panel-card">
              <h3 style="font-size:15px;font-weight:650;margin-bottom:6px">开源与数据来源</h3>
              <p style="font-size:13px">上游公开数据来自 ${link('AIHOT', 'https://aihot.news')}，框架参考 ${link('KKKKhazix/AIHOT', 'https://github.com/KKKKhazix/AIHOT')}。</p>
            </div>
          </aside>
        </div>`;
      $('#result-status').textContent = `${saved.length} 条本地记录`;
    } else if (page === 'mine') {
      const resetCount = (aihot.resets || []).reduce((s, g) => s + (g.events?.length || 0), 0);
      const tokenCount = (aihot.freeTokens?.groups || []).reduce((s, g) => s + g.items.length, 0);
      $('#mine-page').innerHTML = `
        <div class="mine-card">
          <button class="mine-row" data-page-choice="starred"><span>收藏</span><span class="mine-row-sub">${starred.size} 条 ›</span></button>
          <div class="mine-block">
            <div class="pop-label" style="margin-bottom:8px">外观（6 套风格）</div>
            <div class="seg-row" role="group" aria-label="移动端外观主题">
              <button data-style-choice="ice" aria-pressed="${state.style === 'ice'}"><i class="swatch" style="background:#12ccd8"></i>暗色</button>
              <button data-style-choice="grove" aria-pressed="${state.style === 'grove'}"><i class="swatch" style="background:#faf9f6;border:1px solid #999"></i>浅色</button>
              <button data-style-choice="orbit" aria-pressed="${state.style === 'orbit'}"><i class="swatch" style="background:#b994ff"></i>紫夜</button>
              <button data-style-choice="vision-dark" aria-pressed="${state.style === 'vision-dark'}"><i class="swatch" style="background:linear-gradient(135deg,#38bdf8,#8b5cf6)"></i>深空玻璃</button>
              <button data-style-choice="brutal" aria-pressed="${state.style === 'brutal'}"><i class="swatch" style="background:#bef264;border:1px solid #111"></i>新粗野</button>
              <button data-style-choice="cyber" aria-pressed="${state.style === 'cyber'}"><i class="swatch" style="background:linear-gradient(135deg,#ff2a85,#00f0ff)"></i>赛博霓虹</button>
            </div>
          </div>
          <div class="mine-block">
            <div class="pop-label" style="margin-bottom:8px">字体</div>
            <div class="seg-row two" role="group" aria-label="移动端字体">
              <button data-font-choice="site" aria-pressed="${state.font === 'site'}">网站字体</button>
              <button data-font-choice="browser" aria-pressed="${state.font === 'browser'}">浏览器字体</button>
            </div>
          </div>
          <div class="mine-block">
            <button class="sync-btn" data-trigger-sync type="button">刷新最新数据（同步 ${esc(aihot.syncedAt || data.editionDate)}）</button>
          </div>
        </div>
        <div class="mine-group-label">工具与自选频道</div>
        <div class="mine-card">
          <button class="mine-row" data-page-choice="resets"><span>重置监控</span><span class="mine-row-sub">${resetCount} 条历史 ›</span></button>
          <button class="mine-row" data-page-choice="tokens"><span>Token 羊毛</span><span class="mine-row-sub">${tokenCount} 个活动 ›</span></button>
          <button class="mine-row" data-page-choice="macro"><span>宏观经济</span><span class="mine-row-sub">${macroList.length} 条 ›</span></button>
          <button class="mine-row" data-page-choice="web3"><span>Web3 链上</span><span class="mine-row-sub">${web3List.length} 条 + 10 项目 ›</span></button>
          <button class="mine-row" data-page-choice="topics"><span>主题</span><span class="mine-row-sub">6 大方向 ›</span></button>
          <button class="mine-row" data-page-choice="agent"><span>Agent 接入</span><span class="mine-row-sub">Skill · MCP · RSS ›</span></button>
        </div>
        <div class="mine-group-label">关于</div>
        <div class="mine-card">
          <button class="mine-row" data-page-choice="about"><span>关于羊羊Leo的资讯中心</span><span class="mine-row-sub">›</span></button>
          <button class="mine-row" data-page-choice="changelog"><span>更新日志</span><span class="mine-row-sub">›</span></button>
          <button class="mine-row" data-page-choice="feedback"><span>反馈与想法</span><span class="mine-row-sub">›</span></button>
          <a class="mine-row" href="https://github.com/KKKKhazix/AIHOT" target="_blank" rel="noopener noreferrer"><span>GitHub 开源框架</span><span class="mine-row-sub">↗</span></a>
        </div>`;
      $('#result-status').textContent = '';
    }
  }

  function render() {
    const titles = {
      selected: '精选', all: '全部 AI 动态', hot: '热点榜', daily: 'AI 日报', topics: '主题',
      macro: '宏观经济', web3: 'Web3 链上',
      starred: '收藏', leaderboard: '模型榜', resets: '重置监控', tokens: 'Token 羊毛',
      agent: 'Agent 接入', about: '关于', changelog: '更新日志', feedback: '反馈', mine: '我的',
    };
    $('#page-title').textContent = titles[state.page] || '精选';
    const ph = $('.page-head');
    ph.hidden = state.page === 'about' || state.page === 'daily';
    ph.classList.toggle('m-hide-feed-head', ['selected', 'all'].includes(state.page));
    all('.sidebar [data-page-choice]').forEach((b) => {
      if (b.dataset.pageChoice === state.page) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    const mineGroup = ['mine', 'starred', 'resets', 'tokens', 'macro', 'web3', 'topics', 'agent', 'about', 'changelog', 'feedback'];
    all('.m-tabbar [data-page-choice]').forEach((b) => {
      const p = b.dataset.pageChoice;
      const isCur = p === state.page || (p === 'selected' && state.page === 'all') || (p === 'mine' && mineGroup.includes(state.page));
      if (isCur) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    all('.m-seg [data-page-choice]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pageChoice === state.page)));
    const isDaily = state.page === 'daily';
    $('#m-topbar')?.classList.toggle('is-daily', isDaily);
    if ($('#m-brand-link')) $('#m-brand-link').hidden = isDaily;
    if ($('#m-seg-feed')) $('#m-seg-feed').hidden = isDaily;
    if ($('#m-top-icons-feed')) $('#m-top-icons-feed').hidden = isDaily;
    if ($('#m-seg-daily')) $('#m-seg-daily').hidden = !isDaily;
    if ($('#m-toc-btn')) $('#m-toc-btn').hidden = !isDaily;
    all('#m-seg-daily [data-report-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.reportTab === state.reportTab)));
    all('[data-cat-choice]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.catChoice === state.cat)));

    const showCatPills = ['selected', 'all'].includes(state.page);
    const showSearch = !['agent', 'about', 'changelog', 'feedback', 'mine'].includes(state.page);
    $('#filter-pills').hidden = !showCatPills;
    $('#search-wrap').hidden = !showSearch;
    $('#controls-row').hidden = !showCatPills && !showSearch;
    $('#controls-row').classList.toggle('m-hide-controls', showCatPills || isDaily);

    for (const p of Object.keys(titles)) {
      const el = document.getElementById(`${p}-page`);
      if (el) el.hidden = state.page !== p;
    }
    if (state.page !== 'selected') $('#hot-strip-slot').innerHTML = '';

    if (state.page === 'selected') renderFeedPage(selectedList, '#selected-page');
    else if (state.page === 'all') renderFeedPage(allList, '#all-page');
    else if (state.page === 'hot') renderHotPage();
    else if (state.page === 'daily') renderDailyPage();
    else if (state.page === 'topics') renderTopicsPage();
    else if (state.page === 'macro') renderMacroPage();
    else if (state.page === 'web3') renderWeb3Page();
    else if (state.page === 'starred') renderStarredPage();
    else if (state.page === 'leaderboard') renderLeaderboardPage();
    else if (state.page === 'resets') renderResetsPage();
    else if (state.page === 'tokens') renderTokensPage();
    else renderUtilityPage(state.page);
  }

  $('#filter-pills').innerHTML = CATS.map((c) => `<button data-cat-choice="${c.id}" aria-pressed="${c.id === 'all'}">${c.label}</button>`).join('');

  document.addEventListener('click', async (e) => {
    const pop = $('#more-popover');
    const moreBtn = $('#more-btn');
    if (pop && !pop.hidden && !e.target.closest('#more-popover') && !e.target.closest('#more-btn') && !e.target.closest('[data-open-more]')) {
      pop.hidden = true;
      moreBtn?.setAttribute('aria-expanded', 'false');
    }
    const readLink = e.target.closest('[data-mark-read]');
    if (readLink) {
      readIds.add(readLink.dataset.markRead);
      saveSet('leo-news-read', readIds);
      const card = document.getElementById('story-' + readLink.dataset.markRead);
      if (card) card.classList.add('is-read');
      return;
    }
    const claimLink = e.target.closest('[data-tk-claim]');
    if (claimLink) {
      claimedTokens.add(claimLink.dataset.tkClaim);
      saveSet('leo-tokens-claimed', claimedTokens);
      return;
    }
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'm-filter-btn') {
      const listEl = $('#m-filter-list');
      if (listEl) {
        listEl.innerHTML = CATS.map((c) => `<button class="m-sheet-opt" data-m-cat="${c.id}" aria-pressed="${state.cat === c.id}"><span>${c.id === 'all' ? '不限' : c.label}</span><span>${state.cat === c.id ? '✓' : ''}</span></button>`).join('');
      }
      $('#m-filter-sheet').hidden = false;
      return;
    }
    if (b.hasAttribute('data-close-sheet')) { $('#m-filter-sheet').hidden = true; return; }
    if (b.hasAttribute('data-close-daily-sheet')) { $('#m-daily-sheet').hidden = true; return; }
    if (b.id === 'm-toc-btn') {
      const tab = state.reportTab;
      const defaultRep = tab === 'daily' ? aihot.daily : tab === 'weekly' ? aihot.weekly : aihot.monthly;
      const activeKey = state.reportKey || defaultRep?.key || '';
      const rep = reportCache.get(`${tab}:${activeKey}`) || defaultRep;
      const secs = rep?.sections || [];
      $('#m-daily-sheet-title').textContent = '本期目录';
      $('#m-daily-sheet-list').innerHTML = [
        `<button class="m-toc-row" data-m-toc-jump="top"><span><b>头版</b>${esc(rep?.headline || '今日头条')}</span><small>顶部</small></button>`,
        ...secs.map((sec, i) => `<button class="m-toc-row" data-m-toc-jump="paper-sec-${i}"><span><b>${String(i + 1).padStart(2, '0')}</b>${esc(sec.label)}</span><small>${(sec.items || []).length} 件</small></button>`),
      ].join('');
      $('#m-daily-sheet').hidden = false;
      return;
    }
    if (b.hasAttribute('data-open-daily-archive')) {
      const tab = state.reportTab;
      const raw = tab === 'daily' ? (aihot.dailyList || []).map((x) => ({ key: x.date, badge: x.date, title: x.leadTitle || x.date }))
        : tab === 'weekly' ? (aihot.weeklyList || []).map((x) => {
          const wm = formatWeekMeta(x.week, x.periodStart, x.periodEnd);
          return { key: x.week, badge: `${wm.weekLabel}（${wm.rangeFull || x.week}）`, title: x.headline || x.week };
        })
        : (aihot.monthlyList || []).map((x) => ({ key: x.month, badge: formatMonthMeta(x.month).label, title: x.headline || x.month }));
      const defaultRep = tab === 'daily' ? aihot.daily : tab === 'weekly' ? aihot.weekly : aihot.monthly;
      const activeKey = state.reportKey || defaultRep?.key || raw[0]?.key || '';
      $('#m-daily-sheet-title').textContent = tab === 'daily' ? '往期日报' : tab === 'weekly' ? '往期周报' : '往期月报';
      $('#m-daily-sheet-list').innerHTML = raw.map((o) => `<button class="m-toc-row" data-pick-report="${esc(o.key)}" aria-current="${o.key === activeKey}"><span><b>${esc(o.badge)}</b><span style="display:block;font-size:13px;color:var(--ink-3);margin-top:2px">${esc(o.title)}</span></span><small>${o.key === activeKey ? '当前' : '查看 ›'}</small></button>`).join('');
      $('#m-daily-sheet').hidden = false;
      return;
    }
    if (b.dataset.mTocJump) {
      $('#m-daily-sheet').hidden = true;
      const target = b.dataset.mTocJump === 'top' ? $('#daily-page') : document.getElementById(b.dataset.mTocJump);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (b.dataset.mCat) {
      state.cat = b.dataset.mCat;
      if (!['selected', 'all'].includes(state.page)) state.page = 'selected';
      $('#m-filter-sheet').hidden = true;
      render();
      return;
    }
    if (b.id === 'm-search-btn') {
      const ov = $('#m-search-overlay');
      const inp = $('#m-search-input');
      const body = $('#m-search-body');
      if (inp) inp.value = state.query;
      if (body) {
        body.innerHTML = `<div class="mine-group-label" style="margin-top:4px">当前热点</div><div class="mine-card">${(aihot.hotTopics || []).slice(0, 5).map((t, i) => `<button class="mine-row" data-m-hot-q="${esc(t.title.slice(0, 10))}"><span><b class="hot-rank-num ${i < 3 ? `hot-rank-${i + 1}` : 'hot-rank-rest'}" style="margin-right:10px">${i + 1}</b>${esc(t.title)}</span></button>`).join('')}</div>`;
      }
      ov.hidden = false;
      setTimeout(() => inp?.focus(), 60);
      return;
    }
    if (b.hasAttribute('data-close-search')) { $('#m-search-overlay').hidden = true; return; }
    if (b.dataset.mHotQ) {
      state.query = b.dataset.mHotQ.toLocaleLowerCase();
      $('#search-input').value = b.dataset.mHotQ;
      $('#m-search-overlay').hidden = true;
      if (!['selected', 'all'].includes(state.page)) state.page = 'selected';
      render();
      return;
    }
    if (b.hasAttribute('data-trigger-sync')) { $('#sync-aihot-btn')?.click(); return; }
    if (b.id === 'more-btn' || b.hasAttribute('data-open-more')) {
      pop.hidden = !pop.hidden;
      moreBtn?.setAttribute('aria-expanded', String(!pop.hidden));
      return;
    }
    if (b.id === 'mobile-menu-btn') {
      const sb = $('#sidebar');
      const open = sb?.classList.toggle('is-open');
      b.setAttribute('aria-expanded', String(Boolean(open)));
      b.textContent = open ? '收起菜单 ▴' : '频道菜单 ▾';
      return;
    }
    if (b.dataset.styleChoice) { setStyle(b.dataset.styleChoice); return; }
    if (b.dataset.fontChoice) { setFont(b.dataset.fontChoice); return; }
    if (b.dataset.pageChoice) {
      state.page = b.dataset.pageChoice;
      const sb = $('#sidebar');
      if (sb?.classList.contains('is-open')) {
        sb.classList.remove('is-open');
        const mb = $('#mobile-menu-btn');
        if (mb) { mb.setAttribute('aria-expanded', 'false'); mb.textContent = '频道菜单 ▾'; }
      }
      render();
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    if (b.dataset.catChoice) { state.cat = b.dataset.catChoice; render(); return; }
    if (b.dataset.toggleDay) {
      const day = b.dataset.toggleDay;
      if (collapsedDays.has(day)) collapsedDays.delete(day); else collapsedDays.add(day);
      render();
      return;
    }
    if (b.hasAttribute('data-toggle-unread')) { state.unreadOnly = !state.unreadOnly; render(); return; }
    if (b.dataset.star) {
      const id = b.dataset.star;
      if (starred.has(id)) starred.delete(id); else starred.add(id);
      saveSet('leo-news-starred', starred);
      render();
      return;
    }
    if (b.dataset.toggleCard) {
      const id = b.dataset.toggleCard;
      const extra = document.querySelector(`[data-extra="${CSS.escape(id)}"]`);
      const card = document.getElementById('story-' + id);
      if (extra) {
        extra.hidden = !extra.hidden;
        if (!b.dataset.origLabel) b.dataset.origLabel = b.textContent;
        b.textContent = extra.hidden ? b.dataset.origLabel : '收起详情 ⌃';
      }
      if (card) card.classList.toggle('expanded');
      return;
    }
    if (b.dataset.openHot !== undefined) {
      state.page = 'hot';
      render();
      const sid = b.dataset.openHot;
      if (sid) {
        const loadBtn = document.querySelector(`[data-load-story="${CSS.escape(sid)}"]`);
        if (loadBtn) loadBtn.click();
      }
      return;
    }
  const fetchAihotJson = async (localPath, upstreamPath) => {
    if (location.protocol !== 'file:') {
      try {
        const r = await fetch(localPath);
        const ct = r.headers.get('content-type') || '';
        if (r.ok && ct.includes('application/json')) return await r.json();
      } catch {}
    }
    const r2 = await fetch(`https://aihot.news/api/v1/${upstreamPath}`, { headers: { Accept: 'application/json' } });
    if (!r2.ok) throw Error('HTTP ' + r2.status);
    return await r2.json();
  };

  if (b.dataset.loadStory) {
      const sid = b.dataset.loadStory;
      const box = document.getElementById('story-box-' + sid);
      if (!box) return;
      if (!box.hidden) { box.hidden = true; b.textContent = '展开多源时间线与 AI 摘要 ⌄'; return; }
      if (storyCache.has(sid)) { box.hidden = false; b.textContent = '收起多源时间线 ⌃'; return; }
      b.textContent = '加载多源时间线…';
      try {
        const j = await fetchAihotJson(`/api/aihot/stories/${encodeURIComponent(sid)}`, `stories/${encodeURIComponent(sid)}`);
        storyCache.set(sid, j);
        box.innerHTML = renderStoryDetail(j);
        box.hidden = false;
        b.textContent = '收起多源时间线 ⌃';
      } catch {
        box.innerHTML = '<div class="story-timeline">暂时无法实时拉取时间线，请点击右侧「AIHOT 事件页」查看。</div>';
        box.hidden = false;
        b.textContent = '收起 ⌃';
      }
      return;
    }
    if (b.dataset.reportTab) { state.reportTab = b.dataset.reportTab; state.reportKey = ''; render(); return; }
    if (b.hasAttribute('data-toggle-hot-how')) { state.hotHowOpen = !state.hotHowOpen; render(); return; }
    if (b.dataset.pickReport) {
      if ($('#m-daily-sheet')) $('#m-daily-sheet').hidden = true;
      const key = b.dataset.pickReport;
      const tab = state.reportTab;
      state.reportKey = key;
      const cacheKey = `${tab}:${key}`;
      if (reportCache.has(cacheKey)) { renderDailyPage(); return; }
      const body = $('#report-body');
      if (body) body.innerHTML = '<div class="empty">正在加载该期报刊…</div>';
      const ep = tab === 'daily' ? 'dailies' : tab === 'weekly' ? 'weeklies' : 'monthlies';
      try {
        const j = await fetchAihotJson(`/api/aihot/${ep}/${encodeURIComponent(key)}`, `${ep}/${encodeURIComponent(key)}`);
        const rep = j.report || j;
        reportCache.set(cacheKey, {
          kind: tab,
          key: String(rep.date || rep.week || rep.month || key),
          periodStart: rep.periodStart || '',
          periodEnd: rep.periodEnd || '',
          headline: rep.headline || rep.lead?.title || '',
          overview: rep.overview || rep.lead?.leadParagraph || '',
          url: rep.links?.aihot || 'https://aihot.news',
          sections: (rep.sections || []).map((s) => ({
            label: s.label || s.title || '',
            items: (s.items || []).map((it) => ({
              title: it.title || '', summary: it.summary || '',
              sourceName: it.source?.name || '', url: it.links?.original || it.links?.aihot || '', aihotUrl: it.links?.aihot || '',
            })),
          })),
        });
        renderDailyPage();
      } catch {
        if (body) body.innerHTML = '<div class="empty">加载失败（离线模式请通过 node server.js 访问）。</div>';
      }
      return;
    }
    if (b.dataset.topicChoice) { state.topicId = state.topicId === b.dataset.topicChoice ? 'all' : b.dataset.topicChoice; render(); return; }
    if (b.dataset.lbToggle === 'cn') { state.lbCnOnly = !state.lbCnOnly; render(); return; }
    if (b.dataset.lbToggle === 'open') { state.lbOpenOnly = !state.lbOpenOnly; render(); return; }
    if (b.hasAttribute('data-tk-api-only')) { state.tokenApiOnly = !state.tokenApiOnly; render(); return; }
    if (b.dataset.tkPage !== undefined) { state.tokenDeckPage = Number(b.dataset.tkPage); render(); return; }
    if (b.dataset.tkDeckToggle) {
      const id = b.dataset.tkDeckToggle;
      if (claimedTokens.has(id)) claimedTokens.delete(id); else claimedTokens.add(id);
      saveSet('leo-tokens-claimed', claimedTokens);
      render();
      return;
    }
    if (b.dataset.tkToggle) {
      const det = document.querySelector(`[data-tk-detail="${CSS.escape(b.dataset.tkToggle)}"]`);
      if (det) det.hidden = !det.hidden;
      return;
    }
    if (b.dataset.resetProd) {
      state.resetProd = b.dataset.resetProd;
      const grp = (aihot.resets || []).find((x) => x.id === state.resetProd);
      const firstDay = grp?.events?.[0]?.day || grp?.today || data.editionDate;
      state.resetMonth = firstDay.slice(0, 7);
      state.resetDay = firstDay;
      render();
      return;
    }
    if (b.dataset.calDay) {
      state.resetDay = b.dataset.calDay;
      state.resetMonth = b.dataset.calDay.slice(0, 7);
      render();
      return;
    }
    if (b.dataset.calJump) {
      state.resetDay = b.dataset.calJump;
      state.resetMonth = b.dataset.calJump.slice(0, 7);
      render();
      return;
    }
    if (b.dataset.calStep) {
      const [y, m] = state.resetMonth.split('-').map(Number);
      const next = new Date(y, m - 1 + Number(b.dataset.calStep), 1);
      state.resetMonth = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
      render();
      return;
    }
    if (b.dataset.web3Tab) { state.web3Tab = b.dataset.web3Tab; render(); return; }
    if (b.hasAttribute('data-web3-asset')) { state.web3Asset = state.web3Asset === b.dataset.web3Asset ? null : b.dataset.web3Asset; render(); return; }
    if (b.dataset.tokenGroup) { state.tokenGroup = b.dataset.tokenGroup; render(); return; }
    if (b.dataset.agentTab) { state.agentTab = b.dataset.agentTab; render(); return; }
    if (b.dataset.clFilter) { state.clFilter = b.dataset.clFilter; render(); return; }
    if (b.dataset.fbDel !== undefined) {
      const arr = loadFeedbacks();
      arr.splice(Number(b.dataset.fbDel), 1);
      saveFeedbacks(arr);
      render();
      return;
    }
    if (b.dataset.copyText) {
      try { await navigator.clipboard.writeText(b.dataset.copyText); b.textContent = '已复制'; setTimeout(() => { b.textContent = '复制'; }, 1500); } catch {}
      return;
    }
    if (b.hasAttribute('data-clear')) { state.query = ''; state.cat = 'all'; state.unreadOnly = false; $('#search-input').value = ''; render(); return; }
  });

  document.addEventListener('change', async (e) => {
    if (e.target.id !== 'report-period-select') return;
    const key = e.target.value;
    const tab = state.reportTab;
    state.reportKey = key;
    const cacheKey = `${tab}:${key}`;
    if (reportCache.has(cacheKey)) { renderDailyPage(); return; }
    const body = $('#report-body');
    if (body) body.innerHTML = '<div class="empty">正在加载该期简报…</div>';
    const ep = tab === 'daily' ? 'dailies' : tab === 'weekly' ? 'weeklies' : 'monthlies';
    try {
      const r = await fetch(`/api/aihot/${ep}/${encodeURIComponent(key)}`);
      const ct = r.headers.get('content-type') || '';
      const j = (r.ok && ct.includes('application/json'))
        ? await r.json()
        : await fetch(`https://aihot.news/api/v1/${ep}/${encodeURIComponent(key)}`, { headers: { Accept: 'application/json' } }).then((x) => { if (!x.ok) throw Error('HTTP ' + x.status); return x.json(); });
      const rep = j.report || j;
      reportCache.set(cacheKey, {
        kind: tab,
        key: String(rep.date || rep.week || rep.month || key),
        periodStart: rep.periodStart || '',
        periodEnd: rep.periodEnd || '',
        headline: rep.headline || rep.lead?.title || '',
        overview: rep.overview || rep.lead?.leadParagraph || '',
        url: rep.links?.aihot || 'https://aihot.news',
        sections: (rep.sections || []).map((s) => ({
          label: s.label || s.title || '',
          items: (s.items || []).map((it) => ({
            title: it.title || '', summary: it.summary || '',
            sourceName: it.source?.name || '', url: it.links?.original || it.links?.aihot || '', aihotUrl: it.links?.aihot || '',
          })),
        })),
      });
      renderDailyPage();
    } catch {
      if (body) body.innerHTML = '<div class="empty">加载失败（离线模式请通过 node server.js 访问）。</div>';
    }
  });

  $('#search-input').addEventListener('input', (e) => { state.query = e.target.value.trim().toLocaleLowerCase(); render(); });
  $('#m-search-input')?.addEventListener('input', (e) => {
    state.query = e.target.value.trim().toLocaleLowerCase();
    $('#search-input').value = e.target.value;
    if (!['selected', 'all'].includes(state.page)) state.page = 'selected';
    render();
  });
  $('#m-search-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('#m-search-overlay').hidden = true;
  });
  $('#m-filter-sheet')?.addEventListener('click', (e) => {
    if (e.target.id === 'm-filter-sheet') e.target.hidden = true;
  });
  $('#m-daily-sheet')?.addEventListener('click', (e) => {
    if (e.target.id === 'm-daily-sheet') e.target.hidden = true;
  });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'fb-text') {
      const cnt = $('#fb-count');
      if (cnt) cnt.textContent = String(e.target.value.length);
    }
  });
  document.addEventListener('submit', (e) => {
    if (e.target.id !== 'fb-form') return;
    e.preventDefault();
    const txt = ($('#fb-text')?.value || '').trim();
    if (!txt) return;
    const tag = ($('#fb-tag')?.value || '').trim();
    const arr = loadFeedbacks();
    arr.unshift({ text: txt, tag, at: new Date().toLocaleString('zh-CN', { hour12: false }) });
    saveFeedbacks(arr);
    render();
  });
  document.addEventListener('keydown', (e) => {
    const editable = e.target.matches('input,textarea,select,[contenteditable=true]');
    if (e.key === '/' && !editable) { e.preventDefault(); $('#search-input').focus(); }
    if (e.key === 'Escape' && e.target === $('#search-input')) { e.target.value = ''; state.query = ''; render(); }
  });

  let hasLocalApi = false;
  const syncBtn = $('#sync-aihot-btn');
  if (syncBtn) {
    if (location.protocol === 'file:') {
      syncBtn.querySelector('span').textContent = '离线模式';
      syncBtn.disabled = true;
    } else {
      syncBtn.addEventListener('click', async () => {
        if (!hasLocalApi) {
          syncBtn.disabled = true;
          syncBtn.querySelector('span').textContent = '正在刷新页面…';
          setTimeout(() => location.reload(), 180);
          return;
        }
        syncBtn.disabled = true;
        syncBtn.querySelector('span').textContent = '全站同步中…';
        try {
          const r = await fetch('/api/sync', { method: 'POST' });
          const ct = r.headers.get('content-type') || '';
          if (!r.ok || !ct.includes('application/json')) throw Error('HTTP ' + r.status);
          const j = await r.json();
          if (!j.ok) throw Error(j.error || '同步失败');
          syncBtn.querySelector('span').textContent = '已更新 ✓';
          setTimeout(() => location.reload(), 300);
        } catch (err) {
          syncBtn.querySelector('span').textContent = '同步失败';
          syncBtn.title = String(err.message || err);
          syncBtn.disabled = false;
          setTimeout(() => { syncBtn.querySelector('span').textContent = '刷新最新数据'; }, 2400);
        }
      });
    }
  }

  $('#live-update-reload')?.addEventListener('click', () => location.reload());
  if (location.protocol !== 'file:') {
    const initialVer = data.syncMeta?.version || '';
    let livePollTimer = null;
    const checkLiveStatus = async () => {
      try {
        const r = await fetch('/api/status', { cache: 'no-store' });
        const ct = r.headers.get('content-type') || '';
        if (!r.ok || !ct.includes('application/json')) {
          hasLocalApi = false;
          if (livePollTimer) { clearInterval(livePollTimer); livePollTimer = null; }
          const foot = $('#sidebar-sync-foot');
          if (foot && aihot.syncedAt) foot.textContent = `同步 ${aihot.syncedAt} · 云端每30分更新`;
          return;
        }
        hasLocalApi = true;
        const st = await r.json();
        const foot = $('#sidebar-sync-foot');
        if (foot && st.lastSyncedAt) {
          foot.textContent = st.autoSyncEnabled
            ? `同步 ${st.lastSyncedAt} · 每${st.intervalMinutes}分自动`
            : `同步 ${st.lastSyncedAt}`;
        }
        if (st.dataVersion && initialVer && st.dataVersion !== initialVer) {
          const pill = $('#live-update-pill');
          const txt = $('#live-update-text');
          if (txt) txt.textContent = `后台已同步最新资讯（${st.lastSyncedAt || '刚刚'}）`;
          if (pill) pill.hidden = false;
        }
      } catch {
        hasLocalApi = false;
        if (livePollTimer) { clearInterval(livePollTimer); livePollTimer = null; }
      }
    };
    setTimeout(checkLiveStatus, 1200);
    livePollTimer = setInterval(checkLiveStatus, 60000);
  }

  setStyle(initialUrl.searchParams.get('style') || document.body.dataset.defaultStyle || store.get('signal-room-style') || 'ice');
  setFont(store.get('signal-room-font') || 'site');
  render();
  document.documentElement.dataset.ready = 'true';
})();
