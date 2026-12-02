/* Department reading: classification is shared by the UI and Node tests. */
(function (root) {
  'use strict';
  const desks = [
    { id: 'ai', name: 'AI 科技', en: 'ARTIFICIAL INTELLIGENCE', number: '01', note: '模型进展、产品更新，以及构建者的判断。' },
    { id: 'web3', name: 'Web3 链上', en: 'PROTOCOLS & ONCHAIN', number: '02', note: '协议动态、真实收入与安全，先看变化，再看解读。' },
    { id: 'macro', name: '宏观金融', en: 'MACRO & POLICY', number: '03', note: '货币、政策与流动性，为 AI 和加密市场补充背景。' }
  ];
  const macroIds = new Set(['crypto-data-1', 'crypto-data-2', 'infra-sec', 'infra-fed', 'infra-bls']);
  function sourceDesk(source) { return source.department || (macroIds.has(source.id) ? 'macro' : source.domain === 'AI' ? 'ai' : 'web3'); }
  function itemDesk(item) {
    if (desks.some(d => d.id === item.department)) return item.department;
    if (/宏观|监管|金融/.test(item.category)) return 'macro';
    return /Web3|币圈|链上/.test(item.category) ? 'web3' : 'ai';
  }
  function recentViews(source) { return (source.dossier?.recent || []).filter(r => r.evidence !== 'context').slice().sort((a,b) => b.date.localeCompare(a.date)); }
  function matches(record, query) { return !query || JSON.stringify(record).toLocaleLowerCase().includes(query.toLocaleLowerCase()); }
  function select(data, items, desk, query = '', layer = 'all') {
    const sources = (data.watchlist || []).filter(s => s.enabled !== false && sourceDesk(s) === desk);
    const news = items.filter(i => itemDesk(i) === desk && (layer === 'all' || i.evidenceLayer === layer) && matches(i, query));
    const voices = layer === 'primary' ? [] : sources.filter(s => ['interpretation', 'data'].includes(s.layer) && matches(s, query)).map(source => ({ source, recent: recentViews(source)[0] })).filter(x => x.recent && !items.some(i => i.sourceUrl === x.recent.url && i.evidenceLayer === 'primary')).sort((a,b) => b.recent.date.localeCompare(a.recent.date));
    return { sources: sources.filter(s => matches(s, query)), news, voices };
  }
  const api = { desks, sourceDesk, itemDesk, recentViews, select };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root.document) return;
  root.Edition = api;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const link = (text, url, cls = '') => {
    const a = el('a', cls, text);
    try { const u = new URL(url, location.href); if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) return el('span', cls, text); a.href = u.href; if (u.origin !== location.origin) { a.target = '_blank'; a.rel = 'noopener noreferrer'; } } catch { return el('span', cls, text); }
    return a;
  };
  let latest;
  const currentDesk = () => { const v = new URL(location.href).searchParams.get('desk'); return desks.some(d => d.id === v) ? v : 'all'; };
  const profileUrl = source => { const u = new URL(location.href); u.searchParams.set('person', source.id); u.hash = 'person-profile'; return u.href; };
  function article(item, featured) {
    const n = el('article', `news-piece${featured ? ' news-feature' : ''}`); n.dataset.id = item.id;
    const meta = el('div', 'piece-meta');
    meta.append(el('span', 'piece-rank', featured ? '本栏头条' : item.priority === 'important' ? '重点新闻' : '动态'), el('span', '', item.category), el('time', '', item.publishedAt || '日期待确认'));
    n.append(meta, el('h3', '', item.title), el('p', 'piece-brief', item.brief));
    if (featured && item.whyItMatters) { const why = el('div', 'piece-why'); why.append(el('span', '', '为什么关注 · 编辑判断'), el('p', '', item.whyItMatters)); n.append(why); }
    const more = el('details', 'piece-detail'); more.append(el('summary', '', '阅读全文摘要'), el('p', '', item.summary));
    if (!featured && item.whyItMatters) more.append(el('p', '', `与你的关系 · 编辑判断：${item.whyItMatters}`));
    more.append(el('p', 'meta-note', `${item.kind || '收录内容'}${item.checkedAt ? ' · 核验日期 ' + item.checkedAt : ''}`));
    const refs = el('div', 'piece-refs'); refs.append(link(`${item.sourceName} ↗`, item.sourceUrl), el('span', '', item.evidenceLayer === 'primary' ? '原始资料' : '观点 / 解读'));
    if (item.sources?.length > 1) { more.append(el('p', 'meta-note', `合并 ${item.sources.length} 个来源链接；转载不等于独立佐证。`)); for (const s of item.sources) more.append(link(`${s.name || '来源'} ↗`, s.url)); }
    n.append(more, refs); return n;
  }
  function voice(source, recent) {
    const n = el('article', 'voice-piece'); n.dataset.source = source.id;
    const person = el('div', 'voice-person'); person.append(link(source.name, profileUrl(source), 'voice-name'), el('span', 'voice-type', source.accountType || '关注来源'));
    const meta = el('p', 'voice-meta', `${recent.date} · ${recent.evidence === 'secondary' ? '转述待核验' : '原文已收录'}`);
    if (recent.evidence === 'secondary') meta.classList.add('unverified');
    n.append(person, meta, el('h4', '', recent.title), el('p', 'voice-body', recent.body));
    const refs = el('div', 'voice-links'); refs.append(link('原文 ↗', recent.url), link('历史与分析 →', profileUrl(source)));
    if (recent.reportUrl) refs.append(link('转述来源 ↗', recent.reportUrl));
    n.append(refs); return n;
  }
  function directory(sources) {
    const details = el('details', 'desk-directory'); details.append(el('summary', '', `本栏关注来源 · ${sources.length}`));
    const grid = el('div', 'desk-people');
    for (const s of sources) {
      const a = link('', profileUrl(s), 'desk-person');
      a.append(el('strong', '', s.name), el('span', '', `${s.accountType || '来源'}${s.handle ? ' · @' + s.handle : ''}`), el('small', '', recentViews(s).length ? '有已收录记录 · 查看档案 →' : '暂无近期原文 · 查看档案 →'));
      grid.append(a);
    }
    details.append(grid); return details;
  }
  function metrics(data, desk) {
    if (desk !== 'web3') return null;
    const records = (data.sourcePlan?.collection?.metrics || []).filter(m => m.status === 'ok' && /dailyFees|dailyRevenue/.test(m.id)).slice(0, 3);
    if (!records.length) return null;
    const n = el('div', 'desk-metrics');
    for (const m of records) {
      const block = el('div', 'desk-metric');
      block.append(el('span', '', m.name), el('strong', '', Number.isFinite(m.weekChange) ? `${m.weekChange >= 0 ? '+' : ''}${m.weekChange.toFixed(2)}%` : '待补齐'), el('small', '', `${m.comparisonLabel || '周变化'} · ${m.sourceAsOf}`)); n.append(block);
    }
    n.append(link('口径与全部数据 →', '#source-plan', 'metric-more')); return n;
  }
  root.revealEditionAnchor = function () {
    let target; try { target = document.querySelector(location.hash || '#stories'); } catch { return; }
    if (!target) return;
    for (let p = target.parentElement; p; p = p.parentElement) if (p.tagName === 'DETAILS') p.open = true;
    target.scrollIntoView({block: 'start'});
  };
  root.renderEdition = function (data, options) {
    latest = [data, options];
    const active = currentDesk(); const { items, query = '', layer = 'all' } = options;
    const container = document.getElementById('stories'); const fragment = document.createDocumentFragment();
    let shownNews = 0, shownVoices = 0, shownSources = 0;
    for (const desk of desks.filter(d => active === 'all' || d.id === active)) {
      const selection = select(data, items, desk.id, query, layer);
      // A personal statement already represented by a dossier belongs in the voice column.
      const news = selection.news.filter(n => !(n.category === '人物发言' && selection.voices.some(v => n.sourceName.includes(v.source.name) || n.title.includes(v.source.name.split(' ')[0]))));
      if (query && !news.length && !selection.voices.length && !selection.sources.length) continue;
      shownNews += news.length; shownVoices += selection.voices.length; shownSources += selection.sources.length;
      const section = el('section', `department department--${desk.id}`); section.id = `desk-${desk.id}`; section.setAttribute('aria-labelledby', `heading-${desk.id}`);
      const head = el('div', 'department-heading'); const title = el('div', 'department-title');
      const h = el('h2', '', desk.name); h.id = `heading-${desk.id}`;
      title.append(h);
      head.append(title, el('p', '', desk.note)); section.append(head);
      const stats = metrics(data, desk.id); if (stats && !query && layer !== 'interpretation') section.append(stats);
      const spread = el('div', 'department-spread'); const main = el('div', 'department-news');
      main.append(el('h3', 'column-label', '新闻与变化'));
      if (news.length) news.forEach((item, i) => main.append(article(item, i === 0)));
      else { const empty = el('div', 'desk-empty'); empty.append(el('span', 'empty-mark', '—'), el('h3', '', query ? '没有匹配的新闻' : layer === 'interpretation' ? '查看本栏人物观点' : '本期暂未编入新闻'), el('p', '', query ? '可以换个关键词，或查看下方相关账号。' : desk.id === 'macro' ? '已关联美联储、BLS 与 SEC。新公告核验后会进入这里。' : '有可靠的新信息时，再补充这一栏。'), link('查看信源 →', '#source-plan')); main.append(empty); }
      const side = el('aside', 'department-voices'); side.setAttribute('aria-label', `${desk.name}人物与机构观点`);
      side.append(el('h3', 'column-label', '这个领域的人在说什么'), el('p', 'column-caption', '按已收录日期排列 · 个人与机构解读'));
      if (selection.voices.length) {
        selection.voices.slice(0, 3).forEach(v => side.append(voice(v.source, v.recent)));
        if (selection.voices.length > 3) { const more = el('details', 'more-voices'); more.append(el('summary', '', `更多观点 · ${selection.voices.length - 3}`)); selection.voices.slice(3).forEach(v => more.append(voice(v.source, v.recent))); side.append(more); }
      } else side.append(el('p', 'voice-gap', layer === 'primary' ? '当前只看事实与数据；切换“全部”可读人物解读。' : query ? '没有匹配的近期观点。' : '暂无已收录的近期观点。历史观点与账号资料在下方关注来源里。'));
      spread.append(main, side); section.append(spread);
      const insight = (data.tracking?.insights || []).find(i => i.sourceIds?.length && i.sourceIds.every(id => selection.sources.some(s => s.id === id)));
      if (insight && !query && layer !== 'primary') { const note = el('div', 'desk-analysis'); note.append(el('span', '', '放在一起看 · 编辑分析'), el('h3', '', insight.title), el('p', '', insight.body)); section.append(note); }
      section.append(directory(selection.sources)); fragment.append(section);
    }
    container.replaceChildren(fragment);
    document.getElementById('section-title').textContent = active === 'all' ? '本期阅读' : desks.find(d => d.id === active).name;
    document.getElementById('section-note').textContent = `${shownNews} 篇内容 · ${shownVoices} 位作者有近期记录`;
    document.getElementById('count-label').textContent = `${(data.watchlist || []).filter(s => s.enabled !== false).length} 个关注来源`;
    const status = document.getElementById('status'); status.hidden = !!(shownNews || shownVoices || shownSources) || !query;
    status.textContent = '没有找到匹配内容，请清空搜索或换个关键词。';
    document.querySelectorAll('[data-desk]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.desk === active)));
  };
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-desk]');
    if (button && latest) { const u = new URL(location.href); const next = button.dataset.desk; if (next === 'all') u.searchParams.delete('desk'); else u.searchParams.set('desk', next); u.hash = ''; history.pushState({}, '', u); root.renderEdition(...latest); if (document.getElementById('section-title').getBoundingClientRect().top < 0) document.getElementById('section-title').scrollIntoView({block:'start'}); }
    const a = event.target.closest('a[href]');
    if (a && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { const u = new URL(a.href); if (u.origin === location.origin && u.pathname === location.pathname && u.hash && u.search === location.search) { event.preventDefault(); history.pushState({}, '', u); root.revealEditionAnchor(); } }
  });
  root.addEventListener('popstate', () => { if (latest) root.renderEdition(...latest); if (location.hash) root.revealEditionAnchor(); });
  root.addEventListener('hashchange', root.revealEditionAnchor);
})(typeof window === 'undefined' ? globalThis : window);
