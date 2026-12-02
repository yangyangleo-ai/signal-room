'use strict';

const $ = (id) => document.getElementById(id);
const defaults = {
  name: 'AI 日报', tagline: 'AI 的下一步，链上世界的新动向。', backgroundColor: '#131719',
  textColor: '#e5e7e2', accentColor: '#a7d6b8', colorScheme: 'dark', titleFont: 'serif', density: 'comfortable', topics: []
};
const fonts = {
  serif: '"Noto Serif SC", "Source Han Serif SC", "Songti SC", "SimSun", Georgia, serif',
  sans: '"Microsoft YaHei", "PingFang SC", system-ui, sans-serif'
};
let allItems = [];
let editionData = null;
let currentCategory = null;
let searchQuery = '';

function safeUrl(value) {
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null; }
  catch { return null; }
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function readJson(file) {
  const response = await fetch(file, { cache: 'no-store' });
  if (!response.ok) throw new Error(`无法读取 ${file}`);
  return response.json();
}

function applyTheme(raw) {
  const theme = { ...defaults, ...raw };
  const name = typeof theme.name === 'string' && theme.name.trim() ? theme.name : defaults.name;
  $('paper-name').textContent = name;
  $('footer-name').textContent = name;
  document.title = `${name} · 本地阅读`;
  $('tagline').textContent = typeof theme.tagline === 'string' ? theme.tagline : defaults.tagline;
  for (const [key, variable] of [['backgroundColor', '--background'], ['textColor', '--text'], ['accentColor', '--accent']]) {
    const color = /^#[0-9a-f]{6}$/i.test(theme[key]) ? theme[key] : defaults[key];
    document.documentElement.style.setProperty(variable, color);
  }
  document.documentElement.style.setProperty('--title-font', fonts[theme.titleFont] || fonts.serif);
  document.documentElement.style.colorScheme = theme.colorScheme === 'light' ? 'light' : 'dark';
  document.documentElement.style.setProperty('--space', ({ compact: '.75', comfortable: '1', relaxed: '1.3' })[theme.density] || '1');
  return theme;
}

function validateData(raw) {
  const data = Array.isArray(raw) ? { items: raw } : raw;
  if (!data || !Array.isArray(data.items)) throw new Error('日报内容格式需要检查');
  const counts = { lead: 0, important: 0 };
  const ids = new Set();
  for (const item of data.items) {
    if (!item || ['id', 'title', 'brief', 'summary', 'category', 'priority', 'sourceName', 'sourceUrl'].some(key => typeof item[key] !== 'string' || !item[key].trim())) {
      throw new Error('有一条内容缺少文字或来源');
    }
    if (ids.has(item.id)) throw new Error('内容编号重复');
    ids.add(item.id);
    if (!['lead', 'important', 'normal'].includes(item.priority)) throw new Error('内容大小设置需要检查');
    if (item.priority in counts) counts[item.priority]++;
    if (!safeUrl(item.sourceUrl)) throw new Error('来源链接格式需要检查');
  }
  if (counts.lead > 1 || counts.important > 2) throw new Error('头条最多一条，重点最多两条');
  return data;
}

function renderArticle(item, index) {
  const article = element('article', `story story--${item.priority}`);
  article.dataset.id = item.id;
  const meta = element('div', 'story-meta');
  meta.append(element('span', 'category', item.category), element('span', 'rank', ({ lead: '头条', important: '重点', normal: '简讯' })[item.priority]), element('span', 'index', String(index + 1).padStart(2, '0')));
  const title = element('h3', '', item.title);
  const brief = element('p', 'brief', item.brief);
  const link = element('a', 'source');
  link.href = item.sourceUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.setAttribute('aria-label', `${item.sourceName}，在新标签页打开`);
  link.append(element('span', '', item.sourceName), element('span', 'source-arrow', '↗'));
  article.append(meta);
  const sourceMeta = element('div', 'article-source-meta');
  sourceMeta.append(element('span', '', item.evidenceLayer === 'primary' ? '事实 / 原始资料' : '作者观点 / 解读'));
  for (const asset of item.assets || []) sourceMeta.append(element('span', 'asset-tag', asset + ' · 关注'));
  if (item.sources?.length > 1) sourceMeta.append(element('span', '', `合并 ${item.sources.length} 个来源链接`));
  article.append(sourceMeta);
  const provenance = element('div', 'story-provenance');
  if (item.kind) provenance.append(element('span', 'kind', item.kind));
  if (item.publishedAt) provenance.append(element('span', '', `${item.kind?.includes('转述') ? '转述日期' : '原文'} ${item.publishedAt}`));
  else if (item.kind) provenance.append(element('span', '', '原文日期未确认'));
  if (item.checkedAt) provenance.append(element('span', '', `核验 ${item.checkedAt}`));
  if (provenance.childNodes.length) article.append(provenance);
  const impact = element('div', 'impact');
  if (item.whyItMatters) impact.append(element('span', '', '与你的关系 · 编辑判断'), element('p', '', item.whyItMatters));
  if (item.priority === 'lead') {
    const layout = element('div', 'lead-layout');
    const body = element('div');
    body.append(title, brief);
    if (impact.childNodes.length) body.append(impact);
    body.append(link);
    const aside = element('div', 'lead-aside');
    aside.append(element('p', 'aside-label', '多想一步 / EDITOR’S NOTE'), element('p', 'lead-summary', item.summary));
    layout.append(body, aside);
    article.append(layout);
  } else {
    const details = element('details');
    details.append(element('summary', '', '展开摘要'), element('p', '', item.summary));
    article.append(title, brief);
    if (impact.childNodes.length) article.append(impact);
    article.append(details, link);
  }
  if (item.sources?.length > 1) {
    const refs = element('details', 'merged-sources'); refs.append(element('summary', '', '查看合并来源（转载不等于独立佐证）'));
    for (const s of item.sources) { if (!safeUrl(s.url)) continue; const a = element('a', '', s.name || '原始链接'); a.href=s.url; a.target='_blank'; a.rel='noopener noreferrer'; refs.append(a); }
    article.append(refs);
  }
  return article;
}

let evidenceLayer = 'all';
function renderStories() {
  if (window.renderEdition && editionData) { window.renderEdition(editionData, { items: allItems, query: searchQuery, layer: evidenceLayer }); return; }
  const fragment = document.createDocumentFragment();
  let count = 0;
  allItems.forEach((item, index) => {
    if (evidenceLayer !== 'all' && item.evidenceLayer !== evidenceLayer) return;
    if (currentCategory !== null && item.category !== currentCategory) return;
    if (searchQuery && ![item.title, item.brief, item.summary, item.category, item.sourceName, item.whyItMatters || ''].join(' ').toLocaleLowerCase().includes(searchQuery)) return;
    fragment.append(renderArticle(item, index));
    count++;
  });
  $('stories').replaceChildren(fragment);
  $('section-title').textContent = currentCategory === null ? '本期阅读' : currentCategory;
  $('section-note').textContent = `${String(count).padStart(2, '0')} 条内容 · 关注标的与一手资料优先`;
  $('status').hidden = count > 0;
  $('status').textContent = searchQuery ? '本期没有找到匹配内容，试试其他关键词或清空搜索。' : currentCategory === null ? '这一期还没有内容。可以请 Codex 帮你整理一份日报。' : '这个主题暂时没有内容，试试其他主题。';
  for (const button of $('topics').children) button.setAttribute('aria-pressed', String(button.categoryValue === currentCategory));
}

function renderWatchlist(data) {
  if (window.renderDossiers) { window.renderDossiers(data); return; }
  const list = $('source-list');
  list.replaceChildren();
  const groups = new Map();
  for (const source of Array.isArray(data.watchlist) ? data.watchlist : []) {
    if (!source || typeof source.name !== 'string') continue;
    if (source.enabled === false) continue;
    const groupName = source.group || '已关注来源';
    if (!groups.has(groupName)) groups.set(groupName, { rule: source.groupRule || '按需核验原文与近期更新。', sources: [] });
    groups.get(groupName).sources.push(source);
  }
  list.classList.toggle('source-list--grouped', groups.size > 0);
  let total = 0;
  let xAccounts = 0;
  for (const [groupName, group] of groups) {
    const section = element('details', 'watch-group');
    if (groupName === 'Web3 · 基本面与协议研究') section.open = true;
    const heading = element('summary');
    heading.append(element('span', '', groupName), element('span', 'group-count', `${group.sources.length} 个来源`));
    const grid = element('div', 'source-list');
    section.append(heading, element('p', 'group-rule', group.rule), grid);
    for (const source of group.sources) {
    total++;
    const handle = typeof source.handle === 'string' && /^[A-Za-z0-9_]{1,15}$/.test(source.handle) ? source.handle : null;
    if (handle) xAccounts++;
    const block = element('div', 'watch-source');
    block.append(element('p', 'source-state', source.status || '待核验'), element('h3', '', source.name));
    if (handle) {
      const account = element('a', 'account-handle', `@${handle} ↗`);
      account.href = `https://x.com/${handle}`;
      account.target = '_blank'; account.rel = 'noopener noreferrer';
      account.setAttribute('aria-label', `${source.name} 的 X 账号 @${handle}，在新标签页打开`);
      block.append(account);
    }
    block.append(element('p', '', source.description || ''));
    const links = element('div', 'source-links');
    for (const item of Array.isArray(source.links) ? source.links : []) {
      if (!item || !safeUrl(item.url)) continue;
      if (handle && safeUrl(item.url).replace(/\/$/, '').toLowerCase() === `https://x.com/${handle}`.toLowerCase()) continue;
      const link = element('a', '', `${item.label || '查看来源'} ↗`);
      link.href = safeUrl(item.url); link.target = '_blank'; link.rel = 'noopener noreferrer';
      links.append(link);
    }
    block.append(links); grid.append(block);
    }
    list.append(section);
  }
  $('watch-count').textContent = `${total} 个来源 · ${xAccounts} 个 X 账号链接 · ${groups.size} 个分组`;
  $('watchlist').hidden = !list.childNodes.length;
  $('coverage-note').textContent = data.coverageNote || '';
}

function renderTopics(theme) {
  const configured = Array.isArray(theme.topics) ? theme.topics.filter(x => typeof x === 'string' && x.trim()) : [];
  const categories = [null, ...new Set([...configured, ...allItems.map(item => item.category)])];
  $('topics').replaceChildren();
  for (const category of categories) {
    const button = element('button', '', category === null ? '全部内容' : category);
    button.type = 'button';
    button.categoryValue = category;
    button.setAttribute('aria-controls', 'stories');
    button.addEventListener('click', () => { currentCategory = category; renderStories(); });
    $('topics').append(button);
  }
}

async function start() {
  $('status').hidden = false;
  $('status').textContent = '正在载入内容…';
  const [themeResult, dataResult] = await Promise.allSettled([readJson('/theme.json'), readJson('/data.json')]);
  const theme = applyTheme(themeResult.status === 'fulfilled' && themeResult.value && typeof themeResult.value === 'object' ? themeResult.value : defaults);
  try {
    if (dataResult.status === 'rejected') throw dataResult.reason;
    const data = validateData(dataResult.value);
    editionData = data;
    allItems = window.DailyPipeline ? window.DailyPipeline.prepareItems(data.items, data.sourcePlan) : data.items;
    currentCategory = null;
    const demo = data.isDemo !== false;
    const date = typeof data.editionDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.editionDate) ? new Date(`${data.editionDate}T12:00:00+08:00`) : null;
    const validDate = date && !Number.isNaN(date.getTime());
    $('issue-label').textContent = demo ? '演示刊 · SAMPLE EDITION' : (data.editionLabel || '内容日期 · EDITION');
    $('issue-date').textContent = validDate ? data.editionDate.replaceAll('-', '.') : '日期未设置';
    $('issue-weekday').textContent = validDate ? new Intl.DateTimeFormat('zh-CN', { weekday: 'long', timeZone: 'Asia/Shanghai' }).format(date) : '本地阅读';
    $('count-label').textContent = `${String(allItems.length).padStart(2, '0')} 条${demo ? '演示' : ''}内容`;
    const notice = $('edition-notice');
    notice.replaceChildren();
    const fallbackNotice = '以下内容用于排版演示，不代表当天新闻。';
    if (demo || data.notice || themeResult.status === 'rejected') {
      notice.append(element('strong', '', demo ? '演示刊' : '本期说明'), element('span', '', [demo ? (data.notice || fallbackNotice) : data.notice, themeResult.status === 'rejected' ? '外观文件暂时无法读取，已使用默认样式。' : ''].filter(Boolean).join(' ')));
      notice.hidden = false;
    } else notice.hidden = true;
    $('footer-status').textContent = demo ? '演示内容 · 本地阅读 · 按需更新' : '本地阅读 · 内容日期见报头';
    renderTopics(theme);
    renderStories();
    renderWatchlist(data);
    window.renderSourcePlan?.(data);
    if (location.hash) window.revealEditionAnchor?.();
  } catch (error) {
    console.error(error);
    allItems = [];
    $('stories').replaceChildren();
    $('topics').replaceChildren();
    $('watchlist').hidden = true;
    $('count-label').textContent = '内容暂未载入';
    $('status').hidden = false;
    $('status').textContent = '日报暂时没有载入。请重试；若仍未恢复，直接告诉 Codex“帮我检查日报”。';
    const retry = element('button', 'retry', '重试');
    retry.type = 'button';
    retry.addEventListener('click', start);
    $('status').append(retry);
  }
}
$('search').addEventListener('input', (event) => { searchQuery = event.target.value.trim().toLocaleLowerCase(); renderStories(); });
document.querySelectorAll('[data-layer]').forEach(button => button.addEventListener('click', () => { evidenceLayer=button.dataset.layer; document.querySelectorAll('[data-layer]').forEach(b=>b.setAttribute('aria-pressed',String(b===button))); renderStories(); }));
start();
