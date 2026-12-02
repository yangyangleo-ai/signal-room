'use strict';
(() => {
  const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const link = (label, url) => {
    try { const u = new URL(url); if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) return node('span', '', label); }
    catch { return node('span', '', label); }
    const a = node('a', '', label + ' ↗'); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a;
  };
  window.renderDossiers = (data) => {
    const root = document.getElementById('source-list'); root.replaceChildren();
    const sourceRank = s => ({primary:0,data:1,interpretation:2,discovery:3}[s.layer] ?? 4);
    const sources = (data.watchlist || []).filter(s => s.enabled !== false).sort((a,b)=>sourceRank(a)-sourceRank(b));
    const tracking = data.tracking || {};
    const params = new URLSearchParams(location.search);
    let view = params.get('view') === 'magazine' ? 'magazine' : 'research';
    let selected = params.get('person') || 'ai-official-6';
    let domain = '', type = '', query = '', coverage = '', layer = '';
    const names = new Map(sources.map(s => [s.id, s.name]));
    const hasRecent = s => (s.dossier?.recent || []).some(e => e.evidence === 'primary');
    const recentCount = sources.filter(hasRecent).length;
    document.getElementById('watch-count').textContent = `${sources.length} 个来源 · ${sources.filter(s => s.handle).length} 个 X 账号 · ${recentCount} 个来源有近期原站记录 · 整理于 ${tracking.checkedAt || '日期未确认'}`;
    document.getElementById('coverage-note').textContent = tracking.coverageNote || '由 Codex 按需更新；本页不是实时推文流。';
    const overview = node('section', 'source-overview'); overview.setAttribute('aria-label', '本轮综合分析');
    const intro = node('div', 'overview-title'); intro.append(node('h3', '', '把观点放在一起看'), node('p', '', '编辑分析 · 只依据本轮列出的证据，不代表所有账号共识。'));
    const insights = node('div', 'insights');
    for (const insight of tracking.insights || []) {
      const el = node('article', 'insight'); el.append(node('h4', '', insight.title), node('p', '', insight.body));
      for (const id of insight.sourceIds || []) { if (!names.has(id)) continue; const b = node('button', '', names.get(id)); b.type = 'button'; b.addEventListener('click', () => { domain = ''; type = ''; coverage = ''; query = ''; layer = ''; for (const input of filters.querySelectorAll('input,select')) input.value = ''; selected = id; render(); focusProfile(); }); el.append(b); }
      insights.append(el);
    }
    overview.append(intro, insights); root.append(overview);
    const filters = node('div', 'dossier-filters');
    const searchLabel = node('label', '', '找人物、机构或研究主题'); const search = node('input'); search.type = 'search'; search.placeholder = 'Sam、@hosseeb、DeFi…'; search.addEventListener('input', () => { query = search.value.trim().toLowerCase(); render(); }); searchLabel.append(search); filters.append(searchLabel);
    const select = (label, options, set) => { const wrap = node('label', '', label); const input = node('select'); input.setAttribute('aria-label', label); for (const [value, text] of options) { const opt = node('option', '', text); opt.value = value; input.append(opt); } input.addEventListener('change', () => { set(input.value); render(); }); wrap.append(input); filters.append(wrap); };
    select('关注领域', [['', '全部领域'], ['AI', 'AI'], ['Web3', '币圈 / Web3']], v => domain = v);
    select('账号类型', [['', '全部类型'], ...[...new Set(sources.map(s => s.accountType || '待分类'))].sort().map(x => [x, x])], v => type = v);
    select('内容覆盖', [['', '全部来源'], ['recent', '有近期原站内容'], ['linked', '已关联 X 账号'], ['pending', '近期内容待补']], v => coverage = v);
    select('信源层级', [['','全部层级'],['primary','一手公告 / 原站'],['data','聚合数据 / 评测'],['interpretation','研究与人物解读'],['discovery','快讯 / 发现']], v => layer = v);
    root.append(filters);
    const chooserLabel = node('label', 'magazine-chooser', '正在阅读'); const chooser = node('select'); chooser.setAttribute('aria-label','正在阅读'); chooserLabel.append(chooser); root.append(chooserLabel);
    chooser.addEventListener('change', () => { selected=chooser.value; render(); focusProfile(); });
    const layout = node('div', 'dossier-layout'); const directory = node('nav', 'directory'); directory.setAttribute('aria-label', '人物与机构目录'); const profile = node('article', 'profile'); profile.id = 'person-profile'; profile.tabIndex = -1; layout.append(directory, profile); root.append(layout);
    const syncUrl = () => { const u = new URL(location.href); u.searchParams.set('view', view); if (selected) u.searchParams.set('person', selected); else u.searchParams.delete('person'); history.replaceState(null, '', u); };
    const focusProfile = () => { profile.focus({preventScroll:true}); profile.scrollIntoView({block:'start'}); };
    function entry(e) {
      const row = node('article', 'view-entry'); const meta = node('div', 'entry-meta');
      meta.append(node('time', '', e.date || '日期未确认'), node('span', 'evidence' + (e.evidence === 'secondary' ? ' evidence--secondary' : ''), e.evidenceLabel || '原站资料'));
      const body = node('div', 'entry-body'); body.append(node('h5', '', e.title), node('p', '', e.body));
      const links = node('div', 'entry-links'); links.append(link(e.sourceName || '阅读原文', e.url)); if (e.reportUrl) links.append(link('查看转述依据', e.reportUrl)); body.append(links);
      if (e.limit) body.append(node('p', 'entry-limit', e.limit)); row.append(meta, body); return row;
    }
    function timeline(title, hint, entries, empty) {
      const section = node('section', 'timeline-section'); const h = node('h4', '', title); h.append(node('span', '', hint)); section.append(h);
      if (!entries?.length) section.append(node('p', 'empty-copy', empty)); else for (const e of [...entries].sort((a,b) => (b.date || '').localeCompare(a.date || ''))) section.append(entry(e));
      return section;
    }
    function render() {
      document.getElementById('watchlist').dataset.readingView = view;
      document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
      const filtered = sources.filter(s => (!layer || s.layer === layer) && (!domain || s.domain === domain) && (!type || s.accountType === type) && (!query || [s.name, s.handle ? '@'+s.handle : '', s.description, s.domain, s.accountType, s.dossier?.bio, ...(s.dossier?.recent || []).map(e => e.title)].join(' ').toLowerCase().includes(query)) && (!coverage || (coverage === 'recent' ? hasRecent(s) : coverage === 'linked' ? Boolean(s.handle) : !hasRecent(s))));
      if (!filtered.some(s => s.id === selected)) selected = filtered[0]?.id || '';
      chooser.replaceChildren(); for (const s of filtered) { const option=node('option','',s.name+' · '+s.accountType); option.value=s.id; option.selected=s.id===selected; chooser.append(option); } chooser.disabled = !filtered.length;
      directory.replaceChildren(node('p', 'directory-note', `${filtered.length} 个匹配来源 · 选择后查看档案`));
      for (const s of filtered) {
        const b = node('button'); b.type = 'button'; b.setAttribute('aria-pressed', String(s.id === selected)); b.setAttribute('aria-controls', 'person-profile');
        b.append(node('strong', '', s.name), node('span', 'dir-meta', `${s.domain} · ${s.accountType}`), node('span', 'dir-status', hasRecent(s) ? `近期原站记录 ${(s.dossier.recent || []).filter(e => e.evidence === 'primary').length} 条` : (s.dossier?.recent?.length ? '近期转述 · 待核验' : '近期内容待补')));
        b.addEventListener('click', () => { selected = s.id; render(); focusProfile(); }); directory.append(b);
      }
      profile.replaceChildren(); const s = filtered.find(s => s.id === selected);
      if (!s) { profile.append(node('p', 'filter-empty', '没有匹配的来源。可清空搜索或放宽领域、类型筛选。')); const reset = node('button', 'filter-reset', '清空筛选'); reset.addEventListener('click', () => { domain=''; type=''; query=''; coverage=''; layer=''; for (const input of filters.querySelectorAll('input,select')) input.value=''; render(); }); profile.append(reset); syncUrl(); return; }
      const d = s.dossier || {}; const head = node('div', 'profile-head'); const identity = node('div'); const tags = node('div', 'profile-tags'); tags.append(node('span','',s.domain === 'Web3' ? '币圈 / Web3' : s.domain), node('span','',s.accountType)); identity.append(tags, node('h3', '', s.name));
      if (s.handle) { const a = link('@' + s.handle, 'https://x.com/' + s.handle); a.className = 'profile-handle'; identity.append(a); }
      else identity.append(node('span','profile-handle','以原站为入口 · X 账号待关联'));
      identity.append(node('p','profile-bio',d.bio || s.description));
      identity.append(node('p','entry-limit', `${({primary:'一手公告 / 原站',data:'聚合数据 / 评测',interpretation:'研究与人物解读',discovery:'快讯 / 发现'})[s.layer] || '待分类'} · ${s.readingRole || '按需阅读'}`));
      if (s.identityEvidence) { const evidence=node('p','entry-limit',s.identityEvidence.scope+' · '); evidence.append(link('账号关联依据',s.identityEvidence.url)); identity.append(evidence); }
      const facts = node('dl', 'profile-facts'); for (const [label, value] of [['研究重点', s.description], ['阅读价值', d.value || s.groupRule], ['立场提示', d.caveat || '当前档案分类依据关注名单；现职和商业关系需要随原文核对。']]) facts.append(node('dt','',label), node('dd','',value)); head.append(identity, facts); profile.append(head);
      const summary = node('div', 'profile-summary'); summary.append(node('p','label', '一句话近况 · 编辑整理'), node('p','one-line',d.takeaway || '本轮尚未取得可核验的近期观点，先保留为关注对象。')); profile.append(summary);
      const columns = node('div', 'profile-columns'); columns.append(timeline('近期说了什么', `${tracking.windowStart || '—'} — ${tracking.checkedAt || '—'} · 中文转述，非逐字引语`, d.recent, d.recentGap || '本轮尚未取得这一时间段内可核验的原文。这不表示该账号没有发言。'), timeline('历史代表观点', '用于理解来路 · 不等于完整发言史', d.history, d.historyGap || '还没有收录能追溯到原文的代表观点；不根据账号简介推断其历史立场。')); profile.append(columns);
      const analysis = node('section','editor-analysis'); analysis.append(node('h4','','怎么理解 · 编辑判断'), node('p','',d.analysis || '目前证据不足，暂不判断其立场变化。后续新增观点会与这里的历史记录对照。')); profile.append(analysis);
      const links = node('div','profile-links'); for (const l of s.links || []) links.append(link(l.label, l.url)); profile.append(links); syncUrl();
    }
    document.querySelectorAll('[data-view]').forEach(b => { b.onclick = () => { view = b.dataset.view; render(); }; });
    render();
  };
})();
