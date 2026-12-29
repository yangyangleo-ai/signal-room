'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { archiveEdition, buildIndex, mirrorArchive } = require('./archive-edition.cjs');

const ROOT = path.resolve(__dirname, '..');
const DATA_PATH = path.join(ROOT, 'data.json');
const AIHOT_BASE = 'https://aihot.news';

const CATEGORY_MAP = {
  'ai-models': '模型',
  model: '模型',
  'ai-products': '产品',
  product: '产品',
  industry: '行业',
  paper: '论文',
  research: '论文',
  opinion: '观点',
  tip: '教程',
  tutorial: '教程',
  opensource: '开源',
  tool: '产品',
  policy: '行业',
};

const RESET_SOURCES = [
  { id: 'codex', name: 'Codex', desc: '盯着 OpenAI 的 Tibo 和 Andrew 公布的 Codex 额度重置和重置卡发放：什么时候生效、谁能用上、原话怎么说', hasCard: true, endpoint: '/api/v1/codex-resets' },
  { id: 'antigravity', name: 'Antigravity', desc: '跟踪 Google Antigravity 团队公布的额度重置与服务故障动态', hasCard: false, endpoint: '/api/v1/antigravity-resets' },
  { id: 'claude', name: 'Claude', desc: '跟踪 Anthropic 官方公布的 Claude 额度重置与重置卡发放记录', hasCard: true, endpoint: '/api/v1/claude-resets' },
  { id: 'grok', name: 'Grok Bot', desc: '跟踪 Grok Bot 官方账号公布的额度重置记录', hasCard: false, endpoint: '/api/v1/grok-bot-resets' },
];

const CN_VENDORS = /deepseek|qwen|alibaba|zhipu|智谱|minimax|moonshot|kimi|bytedance|豆包|baidu|百度|tencent|腾讯|stepfun|阶跃|yi|零一|xiaomi|小米|huawei|华为|sensetime|商汤|baichuan|百川|meituan|美团/i;
const OPEN_WEIGHT_HINTS = /deepseek|qwen|llama|mistral|gemma|glm|minimax|kimi|step|yi-|internlm|nemotron|phi-|gpt-oss|command|olmo/i;

function shanghaiDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (t) => parts.find((p) => p.type === t)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function shanghaiDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d).replace(/\//g, '-');
}

const AIHOT_MAX_CONCURRENT = 1;
let aihotInFlight = 0;
const aihotWaiters = [];

async function withAihotSlot(fn) {
  if (aihotInFlight >= AIHOT_MAX_CONCURRENT) {
    await new Promise((resolve) => aihotWaiters.push(resolve));
  }
  aihotInFlight += 1;
  try {
    return await fn();
  } finally {
    await new Promise((r) => setTimeout(r, 350));
    aihotInFlight -= 1;
    const next = aihotWaiters.shift();
    if (next) next();
  }
}

async function fetchRaw(endpoint, { text = false, timeoutMs = 15000, retries = 4 } = {}) {
  const url = `${AIHOT_BASE}${endpoint}`;
  let lastErr = null;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await withAihotSlot(async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const res = await fetch(url, {
            headers: {
              Accept: text ? 'text/markdown, text/plain, */*' : 'application/json',
              'User-Agent': 'signal-aihot-clone/2.0',
            },
            signal: controller.signal,
          });
          if (res.status === 429 || res.status >= 500) {
            const retryAfter = Number(res.headers.get('retry-after') || 0);
            const err = new Error(`HTTP ${res.status}`);
            err.retryable = true;
            err.retryAfterMs = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 15000) : 0;
            err.isRateLimit = res.status === 429;
            throw err;
          }
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return text ? await res.text() : await res.json();
        } finally {
          clearTimeout(timer);
        }
      });
    } catch (err) {
      lastErr = err;
      const isRetryable = Boolean(err?.retryable || err?.name === 'AbortError' || /fetch failed|network|timeout|ECONNRESET|ETIMEDOUT/i.test(String(err?.message || err)));
      if (!isRetryable || attempt >= retries) break;
      const waitMs = err?.retryAfterMs || (err?.isRateLimit ? 3000 * attempt : 800 * attempt * attempt);
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
  throw lastErr || new Error('AIHOT 请求失败');
}

async function safeFetch(endpoint, opts = {}) {
  try {
    return { ok: true, data: await fetchRaw(endpoint, opts), error: null };
  } catch (err) {
    return { ok: false, data: null, error: err?.message || String(err) };
  }
}

function mapCategory(cat) {
  if (!cat) return '行业';
  return CATEGORY_MAP[String(cat).toLowerCase()] || String(cat);
}

function mapAihotItem(raw, today) {
  const score = Number.isFinite(Number(raw.score)) ? Number(raw.score) : null;
  const catZh = mapCategory(raw.category);
  const originalUrl = raw.links?.original || raw.links?.aihot || `${AIHOT_BASE}/items/${raw.id}`;
  const aihotUrl = raw.links?.aihot || `${AIHOT_BASE}/items/${raw.id}`;
  const sourceName = raw.source?.name || 'AIHOT 信源';
  const summary = String(raw.summary || '').trim();
  const brief = summary.length > 140 ? `${summary.slice(0, 138)}…` : summary;
  const sources = [];
  if (raw.links?.original) sources.push({ name: sourceName, url: raw.links.original });
  if (raw.links?.aihot) sources.push({ name: 'AIHOT 详情', url: raw.links.aihot });
  if (!sources.length) sources.push({ name: sourceName, url: originalUrl });

  return {
    id: `aihot-${raw.id}`,
    rawId: String(raw.id || ''),
    eventKey: `aihot-${raw.id}`,
    department: 'ai',
    publishedAt: shanghaiDateTime(raw.publishedAt || raw.discoveredAt) || today,
    title: String(raw.title || raw.originalTitle || '未命名动态').trim(),
    originalTitle: raw.originalTitle || null,
    brief: brief || String(raw.reason || ''),
    summary: summary || String(raw.reason || ''),
    whyItMatters: raw.reason ? String(raw.reason) : '',
    sourceName,
    sourceUrl: originalUrl,
    assets: [],
    priority: score !== null && score >= 76 ? 'lead' : score !== null && score >= 65 ? 'important' : 'normal',
    kind: `AIHOT · ${catZh}`,
    checkedAt: today,
    evidenceLayer: raw.category === 'opinion' ? 'interpretation' : 'primary',
    category: 'AI 动态',
    selected: Boolean(raw.selected),
    aihotScore: score,
    aihotCategory: String(raw.category || 'industry').toLowerCase(),
    aihotCategoryZh: catZh,
    aihotUrl,
    sources,
  };
}

function mapHotTopic(t) {
  return {
    rank: Number(t.rank || 0),
    id: String(t.id || ''),
    storyPublicId: String(t.storyPublicId || ''),
    title: String(t.title || '').trim(),
    sourceName: t.source?.name || '',
    sourceCount: Number(t.sourceCount || 0),
    signalCount: Number(t.signalCount || 0),
    participantCount: Number(t.participantCount || 0),
    sourceNames: Array.isArray(t.sourceNames) ? t.sourceNames.slice(0, 10) : [],
    latestAt: shanghaiDateTime(t.latestAt),
    url: t.links?.original || t.links?.story || t.links?.aihot || AIHOT_BASE,
    storyUrl: t.links?.story || t.links?.aihot || AIHOT_BASE,
    aihotUrl: t.links?.aihot || AIHOT_BASE,
  };
}

function mapResetGroup(meta, payload) {
  const events = Array.isArray(payload?.events) ? payload.events : [];
  return {
    id: meta.id,
    name: meta.name,
    desc: meta.desc || '',
    hasCard: Boolean(meta.hasCard),
    today: String(payload?.today || ''),
    checkedAt: shanghaiDateTime(payload?.checkedAt),
    monitorStatus: payload?.monitor?.status || (payload ? 'healthy' : 'unavailable'),
    count: events.length,
    events: events.map((ev) => {
      const rawTime = ev.occurredOn || ev.confirmedAt || ev.updatedAt || ev.createdAt || '';
      const dayMatch = String(rawTime).match(/^(\d{4}-\d{2}-\d{2})/);
      const day = dayMatch ? dayMatch[1] : shanghaiDateTime(rawTime).slice(0, 10);
      return {
        id: String(ev.id || ''),
        day,
        type: String(ev.type || 'direct_reset'),
        title: String(ev.title || ev.displayLabel || ev.label || '额度动态'),
        label: String(ev.displayLabel || ev.label || ''),
        status: String(ev.status || 'unknown'),
        audience: String(ev.presentation?.audienceZh || ev.scope || ''),
        products: String(ev.presentation?.productsZh || ''),
        updatedAt: shanghaiDateTime(ev.confirmedAt || ev.updatedAt || ev.createdAt),
        posts: Array.isArray(ev.posts)
          ? ev.posts.slice(0, 4).map((p) => ({
              author: String(p.author || ''),
              stage: String(p.stage || ''),
              publishedAt: shanghaiDateTime(p.publishedAt),
              text: String(p.text || '').slice(0, 320),
              url: p.url || (p.author && p.id ? `https://x.com/${p.author}/status/${p.id}` : ''),
            }))
          : [],
      };
    }),
  };
}

function mapReport(report, kind) {
  if (!report) return null;
  return {
    kind,
    key: String(report.date || report.week || report.month || ''),
    periodStart: String(report.periodStart || ''),
    periodEnd: String(report.periodEnd || ''),
    headline: String(report.headline || report.lead?.title || ''),
    overview: String(report.overview || report.lead?.leadParagraph || ''),
    url: report.links?.aihot || AIHOT_BASE,
    sections: Array.isArray(report.sections)
      ? report.sections.map((sec) => ({
          label: String(sec.label || sec.title || ''),
          items: Array.isArray(sec.items)
            ? sec.items.map((it) => ({
                id: String(it.id || ''),
                title: String(it.title || ''),
                summary: String(it.summary || ''),
                sourceName: it.source?.name || '',
                url: it.links?.original || it.links?.aihot || AIHOT_BASE,
                aihotUrl: it.links?.aihot || AIHOT_BASE,
              }))
            : [],
        }))
      : [],
  };
}

function parseLeaderboardMd(md) {
  if (!md) return { updatedAt: '', summary: '', models: [] };
  const updatedMatch = md.match(/^- 更新：(.+)$/m);
  const evalMatch = md.match(/^- 评测：(.+)$/m);
  const lines = md.split(/\r?\n/);
  const models = [];
  for (const line of lines) {
    if (!line.startsWith('|')) continue;
    const cols = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cols.length < 6 || !/^\d+$/.test(cols[0])) continue;
    const rank = Number(cols[0]);
    const linkMatch = cols[1].match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    const name = linkMatch ? linkMatch[1] : cols[1];
    const url = linkMatch ? linkMatch[2] : `${AIHOT_BASE}/leaderboard`;
    const vendor = cols[2];
    const score = Number.parseFloat(cols[3]);
    const releaseDate = cols[4];
    const price = cols[5];
    const isCn = CN_VENDORS.test(vendor) || CN_VENDORS.test(name);
    const isOpen = OPEN_WEIGHT_HINTS.test(name);
    models.push({ rank, name, url, vendor, score: Number.isFinite(score) ? score : null, releaseDate, price, isCn, isOpen });
  }
  return {
    updatedAt: updatedMatch ? updatedMatch[1].trim() : '',
    evalNote: evalMatch ? evalMatch[1].trim() : '',
    models,
  };
}

function parseFreeTokensMd(md) {
  if (!md) return { updatedAt: '', groups: [] };
  const updatedMatch = md.match(/^- 更新：(.+)$/m);
  const groups = [];
  let curGroup = null;
  let curItem = null;
  for (const rawLine of md.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith('## ')) {
      curGroup = { title: line.slice(3).trim(), items: [] };
      groups.push(curGroup);
      curItem = null;
    } else if (line.startsWith('### ') && curGroup) {
      curItem = { title: line.slice(4).trim(), fields: {}, url: '' };
      curGroup.items.push(curItem);
    } else if (line.startsWith('- ') && curItem) {
      const idx = line.indexOf('：');
      if (idx > 2) {
        const k = line.slice(2, idx).trim();
        const v = line.slice(idx + 1).trim();
        if (k === '去领' || /^https?:\/\//.test(v)) {
          curItem.url = v;
        } else {
          curItem.fields[k] = v;
        }
      }
    }
  }
  return {
    updatedAt: updatedMatch ? updatedMatch[1].trim() : '',
    groups: groups.filter((g) => g.items.length > 0),
  };
}

const GENERIC_IMAGE_RE = /logo|logoreihe|brand[-_]?mark|default[-_]?og|site[-_]?icon|avatar|icon|emoji|favicon|badge|qrcode|qr_|wx_share|placeholder|loading|blank|pixel|spacer|app-images|on-the-sence/i;
const OFFICIAL_LAB_RE = /^https?:\/\/(?:www\.)?(?:openai\.com|anthropic\.com|deepmind\.google|blog\.google|huggingface\.co|mistral\.ai|x\.ai|deepseek\.com|github\.com)\//i;
const X_STATUS_RE = /https?:\/\/(?:www\.)?(?:x\.com|twitter\.com)\/([A-Za-z0-9_]+)\/status\/(\d+)/i;

async function fetchOgImage(url, { timeoutMs = 7000, allowBanner = false } = {}) {
  if (!url) return '';
  const xm = String(url).match(X_STATUS_RE);
  if (xm) {
    try {
      const r = await fetch(`https://api.fxtwitter.com/${xm[1]}/status/${xm[2]}`, {
        headers: { 'User-Agent': 'leo-signal-room/2.0' },
        signal: AbortSignal.timeout(5500),
      });
      if (!r.ok) return '';
      const j = await r.json();
      const tw = j.tweet || {};
      const primary = tw.media?.photos?.[0]?.url
        || tw.media?.videos?.[0]?.thumbnail_url
        || tw.quote?.media?.photos?.[0]?.url
        || tw.quote?.media?.videos?.[0]?.thumbnail_url
        || '';
      if (/^https?:\/\//i.test(primary)) return primary;
      if (allowBanner) {
        const fallback = tw.media?.external?.thumbnail_url || tw.author?.banner_url || '';
        return /^https?:\/\//i.test(fallback) ? fallback : '';
      }
      return '';
    } catch {
      return '';
    }
  }
  if (/^https?:\/\/(?:www\.)?(?:x\.com|twitter\.com|t\.co|aihot\.news)\//i.test(url)) return '';
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'text/html,application/xhtml+xml',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return '';
    const html = (await res.text()).slice(0, 120000);
    const resolveImg = (raw) => {
      const cleaned = String(raw || '').replace(/&amp;/g, '&').trim();
      if (!cleaned || /^data:/i.test(cleaned)) return '';
      if (/^https?:\/\//i.test(cleaned)) return cleaned;
      if (cleaned.startsWith('//')) return `https:${cleaned}`;
      if (cleaned.startsWith('/')) {
        try { return new URL(cleaned, url).href; } catch {}
      }
      return '';
    };
    const patterns = [
      /<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image|twitter:image:src|og:image:secure_url)["'][^>]+content=["']([^"']+)["']/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image|twitter:image:src|og:image:secure_url)["']/i,
      /<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["']/i,
    ];
    for (const re of patterns) {
      const m = html.match(re);
      if (m && m[1]) {
        const resolved = resolveImg(m[1]);
        if (resolved && !GENERIC_IMAGE_RE.test(resolved)) return resolved;
      }
    }
    // Fallback: extract first content image from article body (e.g. ithome.com lacks og:image)
    const imgMatches = html.matchAll(/<img[^>]+(?:data-original|data-src|src)=["']([^"']+)["'][^>]*>/gi);
    for (const m of imgMatches) {
      const tag = m[0];
      const resolved = resolveImg(m[1]);
      if (!resolved) continue;
      if (/\.(?:svg|ico|gif)(?:\?|$)/i.test(resolved)) continue;
      if (GENERIC_IMAGE_RE.test(resolved + ' ' + tag)) continue;
      return resolved;
    }
    return '';
  } catch {
    return '';
  }
}

function buildHotAvatars(sourceNames = [], reports = [], primaryUrl = '') {
  const out = [];
  const seen = new Set();
  const push = (name, img) => {
    const clean = String(name || '').trim();
    if (!clean) return;
    const key = img || clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    const letter = clean.replace(/^X[：:]\s*/i, '').trim().slice(0, 1).toUpperCase() || 'A';
    out.push({ name: clean, img: img || '', letter });
  };
  const imgFromSource = (name, url) => {
    const hm = String(name || '').match(/@([A-Za-z0-9_]{2,30})/);
    if (hm) return `https://unavatar.io/x/${hm[1]}`;
    const xUrl = String(url || '').match(/https?:\/\/(?:www\.)?(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{2,30})\//i);
    if (xUrl && !['i', 'search', 'hashtag'].includes(xUrl[1].toLowerCase())) return `https://unavatar.io/x/${xUrl[1]}`;
    try {
      const host = new URL(url).hostname.replace(/^www\./, '');
      if (host && !/aihot\.news|x\.com|twitter\.com/i.test(host)) {
        return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
      }
    } catch {}
    return '';
  };

  for (const r of (reports || [])) {
    const nm = r.source?.name || '';
    const u = r.links?.original || '';
    push(nm, imgFromSource(nm, u));
    if (out.length >= 6) return out;
  }
  for (const nm of (sourceNames || [])) {
    push(nm, imgFromSource(nm, primaryUrl));
    if (out.length >= 6) return out;
  }
  return out;
}

async function enrichHotTopics(topics, prevTopics = [], fallbackItems = []) {
  const prevByStory = new Map((prevTopics || []).filter((x) => x.storyPublicId).map((x) => [x.storyPublicId, x]));
  const itemByUrl = new Map();
  for (const it of (fallbackItems || [])) {
    if (it.sourceUrl && !itemByUrl.has(it.sourceUrl)) itemByUrl.set(it.sourceUrl, it);
  }
  return Promise.all(topics.map(async (t) => {
    const prev = t.storyPublicId ? prevByStory.get(t.storyPublicId) : null;
    let digest = prev?.digest || '';
    let summary = prev?.summary || '';
    let reports = Array.isArray(prev?.reports) ? prev.reports : [];
    if (t.storyPublicId) {
      const stRes = await safeFetch(`/api/v1/stories/${encodeURIComponent(t.storyPublicId)}`, { timeoutMs: 12000, retries: 3 });
      const st = stRes.ok ? (stRes.data?.story || stRes.data) : null;
      if (st) {
        digest = String(st.digest || st.summary || digest || '').trim();
        const firstPara = digest.split(/\n+/)[0] || '';
        summary = firstPara.length > 150 ? `${firstPara.slice(0, 148)}…` : firstPara;
        if (Array.isArray(st.reports) && st.reports.length) {
          reports = st.reports.slice(0, 8).map((r) => ({
            title: r.title || '',
            summary: r.summary || '',
            source: { name: r.source?.name || '' },
            publishedAt: r.publishedAt || '',
            links: { original: r.links?.original || r.links?.aihot || '' },
          }));
        }
      }
    }
    const avatars = buildHotAvatars(t.sourceNames, reports, t.url);
    const prevCover = prev?.coverImage || '';
    let coverImage = (prevCover && !GENERIC_IMAGE_RE.test(prevCover) && !/profile_banners\//i.test(prevCover)) ? prevCover : '';
    if (!coverImage || t.rank <= 3) {
      const rawCandidates = [t.url, ...reports.map((r) => r.links?.original)].filter((u) => u && !/aihot\.news/i.test(u));
      // Priority: 0 = primary representative source t.url (e.g. ithome.com often has Chinese-translated tweet screenshots),
      // 1 = X firsthand post screenshots/videos, 2 = Official AI lab blogs, 3 = Other tech media articles
      const scoreCand = (u) => (u === t.url ? 0 : X_STATUS_RE.test(u) ? 1 : OFFICIAL_LAB_RE.test(u) ? 2 : 3);
      const uniqueCands = [...new Set(rawCandidates)].sort((a, b) => scoreCand(a) - scoreCand(b)).slice(0, 8);
      let picked = '';
      for (const cand of uniqueCands) {
        const img = await fetchOgImage(cand, { allowBanner: false });
        if (img) { picked = img; break; }
      }
      if (!picked) {
        const xCands = uniqueCands.filter((u) => X_STATUS_RE.test(u));
        for (const cand of xCands) {
          const img = await fetchOgImage(cand, { allowBanner: true });
          if (img) { picked = img; break; }
        }
      }
      if (picked) coverImage = picked;
    }
    if (!summary) {
      const repSummary = (reports.find((r) => String(r.summary || '').trim())?.summary || '').trim();
      const matchedItem = itemByUrl.get(t.url) || (fallbackItems || []).find((it) => it.title && t.title && it.title.trim() === t.title.trim());
      const fallbackText = repSummary || String(matchedItem?.summary || matchedItem?.brief || '').trim();
      if (fallbackText) {
        summary = fallbackText.length > 150 ? `${fallbackText.slice(0, 148)}…` : fallbackText;
      }
    }
    return {
      ...t,
      summary,
      digest,
      coverImage,
      avatars,
      reports,
    };
  }));
}

async function syncAihot({ archive = true, selectedLimit = 40, allLimit = 80 } = {}) {
  const now = new Date();
  const today = shanghaiDate(now);
  const syncedAt = shanghaiDateTime(now.toISOString());

  const [
    selectedRes,
    allRes,
    hotRes,
    dailiesListRes,
    dailyLatestRes,
    weekliesListRes,
    weeklyLatestRes,
    monthliesListRes,
    monthlyLatestRes,
    leaderboardRes,
    freeTokensRes,
    ...resetResults
  ] = await Promise.all([
    safeFetch(`/api/v1/items?limit=${selectedLimit}&mode=selected`),
    safeFetch(`/api/v1/items?limit=${allLimit}&mode=all`),
    safeFetch('/api/v1/hot-topics'),
    safeFetch('/api/v1/dailies'),
    safeFetch('/api/v1/dailies/latest'),
    safeFetch('/api/v1/weeklies'),
    safeFetch('/api/v1/weeklies/latest'),
    safeFetch('/api/v1/monthlies'),
    safeFetch('/api/v1/monthlies/latest'),
    safeFetch('/leaderboard.md', { text: true }),
    safeFetch('/free-tokens.md', { text: true }),
    ...RESET_SOURCES.map(async (r) => {
      const full = await safeFetch(r.endpoint);
      if (full.ok) return full;
      return await safeFetch(`${r.endpoint}/recent`);
    }),
  ]);

  if (!selectedRes.ok && !hotRes.ok && !allRes.ok) {
    throw new Error(`AIHOT 接口不可达：${selectedRes.error || hotRes.error || allRes.error}`);
  }

  // If latest daily is empty ("今日安静"), also fetch the most recent non-empty daily
  let activeDailyReport = dailyLatestRes.data?.report || null;
  const dailyList = Array.isArray(dailiesListRes.data?.items) ? dailiesListRes.data.items.slice(0, 14) : [];
  if (activeDailyReport && (!activeDailyReport.sections || activeDailyReport.sections.length === 0) && dailyList.length > 1) {
    const prevDate = dailyList.find((x) => x.date !== activeDailyReport.date && !/安静/.test(x.leadTitle || ''))?.date;
    if (prevDate) {
      const prevRes = await safeFetch(`/api/v1/dailies/${prevDate}`);
      if (prevRes.ok && prevRes.data?.report) activeDailyReport = prevRes.data.report;
    }
  }

  const existing = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  const freshSelected = (Array.isArray(selectedRes.data?.items) ? selectedRes.data.items : []).map((it) => mapAihotItem(it, today));
  const selectedItems = freshSelected.length ? freshSelected : (existing.aihot?.selectedItems || []);
  const freshAll = (Array.isArray(allRes.data?.items) ? allRes.data.items : []).map((it) => mapAihotItem(it, today));
  const allItems = freshAll.length ? freshAll : (existing.aihot?.allItems?.length ? existing.aihot.allItems : selectedItems);
  const rawHotTopics = (Array.isArray(hotRes.data?.items) ? hotRes.data.items : []).map(mapHotTopic);
  const hotTopics = rawHotTopics.length
    ? await enrichHotTopics(rawHotTopics, existing.aihot?.hotTopics || [], [...selectedItems, ...allItems])
    : (existing.aihot?.hotTopics || []);
  const daily = mapReport(activeDailyReport, 'daily') || existing.aihot?.daily || null;
  const weekly = mapReport(weeklyLatestRes.data?.report, 'weekly') || existing.aihot?.weekly || null;
  const monthly = mapReport(monthlyLatestRes.data?.report, 'monthly') || existing.aihot?.monthly || null;
  const prevResetsById = new Map((existing.aihot?.resets || []).map((g) => [g.id, g]));
  const resets = RESET_SOURCES.map((meta, idx) => {
    const fresh = mapResetGroup(meta, resetResults[idx].data);
    const prev = prevResetsById.get(meta.id);
    if (!prev?.events?.length) return fresh;
    const mergedMap = new Map();
    for (const ev of [...fresh.events, ...prev.events]) {
      if (!ev.id || mergedMap.has(ev.id)) continue;
      mergedMap.set(ev.id, ev);
    }
    const mergedEvents = [...mergedMap.values()].sort((a, b) => String(b.day || b.updatedAt || '').localeCompare(String(a.day || a.updatedAt || '')));
    return {
      ...fresh,
      count: mergedEvents.length,
      events: mergedEvents,
    };
  });
  const parsedLeaderboard = parseLeaderboardMd(leaderboardRes.data);
  const leaderboard = parsedLeaderboard.models.length ? parsedLeaderboard : (existing.aihot?.leaderboard || parsedLeaderboard);
  const parsedFreeTokens = parseFreeTokensMd(freeTokensRes.data);
  const freeTokens = parsedFreeTokens.groups.length ? parsedFreeTokens : (existing.aihot?.freeTokens || parsedFreeTokens);
  const freshDailyList = dailyList.map((d) => ({ date: d.date, leadTitle: d.leadTitle, url: d.links?.aihot || '' }));
  const finalDailyList = freshDailyList.length ? freshDailyList : (existing.aihot?.dailyList || []);
  const freshWeeklyList = (Array.isArray(weekliesListRes.data?.items) ? weekliesListRes.data.items : []).slice(0, 8).map((w) => ({ week: w.week, headline: w.headline, periodStart: w.periodStart, periodEnd: w.periodEnd }));
  const finalWeeklyList = freshWeeklyList.length ? freshWeeklyList : (existing.aihot?.weeklyList || []);
  const freshMonthlyList = (Array.isArray(monthliesListRes.data?.items) ? monthliesListRes.data.items : []).slice(0, 6).map((m) => ({ month: m.month, headline: m.headline }));
  const finalMonthlyList = freshMonthlyList.length ? freshMonthlyList : (existing.aihot?.monthlyList || []);
  const previousItems = Array.isArray(existing.items) ? existing.items : [];
  const retainedItems = previousItems.filter((item) => !String(item.id || '').startsWith('aihot-'));
  const seenUrls = new Set(selectedItems.map((x) => x.sourceUrl));
  const mergedItems = [...selectedItems, ...retainedItems.filter((x) => !seenUrls.has(x.sourceUrl))];

  const resetActiveCount = resets.reduce((sum, g) => sum + g.count, 0);
  const freeTokenCount = freeTokens.groups.reduce((sum, g) => sum + g.items.length, 0);

  const updated = {
    ...existing,
    editionDate: today,
    editionLabel: `${today} · AIHOT 完整复刻版`,
    notice: `已同步 AIHOT 全频道数据（${syncedAt}）：${selectedItems.length} 条精选、${allItems.length} 条全部 AI 动态、${hotTopics.length} 个热点、${leaderboard.models.length} 个模型榜、${freeTokenCount} 个 Token 羊毛、${resetActiveCount} 条重置监控。`,
    coverageNote: `完整复刻 AIHOT（https://aihot.news）开放数据与排版结构，同步时间 ${syncedAt}（UTC+8）。`,
    items: mergedItems,
    aihot: {
      syncedAt,
      sourceUrl: AIHOT_BASE,
      repoUrl: 'https://github.com/KKKKhazix/AIHOT',
      stats: {
        selectedCount: selectedItems.length,
        allCount: allItems.length,
        hotTopicCount: hotTopics.length,
        leaderboardCount: leaderboard.models.length,
        freeTokenCount,
        resetEventCount: resetActiveCount,
        weeklyWeek: weekly?.key || '',
      },
      selectedItems,
      allItems,
      hotTopics,
      daily,
      dailyList: finalDailyList,
      weekly,
      weeklyList: finalWeeklyList,
      monthly,
      monthlyList: finalMonthlyList,
      leaderboard,
      freeTokens,
      resets,
    },
  };

  const tmp = `${DATA_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(updated, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, DATA_PATH);

  let archiveResult = null;
  if (archive) {
    const archiveDir = path.join(ROOT, 'archive');
    archiveResult = archiveEdition(updated, { dir: archiveDir, refresh: true });
    buildIndex(archiveDir);
    const mirrorTarget = process.env.MIRROR_ARCHIVE_DIR || (fs.existsSync('D:/Projects/ai-daily-reading-room') ? 'D:/Projects/ai-daily-reading-room' : '');
    const readingRoom = mirrorTarget ? mirrorArchive(mirrorTarget) : null;
    archiveResult = { ...archiveResult, readingRoom };
  }

  return {
    ok: true,
    editionDate: today,
    syncedAt,
    stats: updated.aihot.stats,
    archive: archiveResult,
  };
}

module.exports = { syncAihot };

if (require.main === module) {
  const noArchive = process.argv.includes('--no-archive');
  syncAihot({ archive: !noArchive })
    .then((res) => console.log(JSON.stringify(res, null, 2)))
    .catch((err) => {
      console.error('AIHOT 同步失败：', err.message);
      process.exitCode = 1;
    });
}
