'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT, 'sources.config.json');

function loadSourcesConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  } catch {
    return {
      autoSync: { enabled: true, intervalMinutes: 20 },
      upstream: { aihot: { enabled: true }, web3Public: { enabled: true } },
      directFeeds: [],
    };
  }
}

function shanghaiDateTime(input) {
  if (!input) return '';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return '';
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

function decodeEntities(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function stripHtml(str) {
  return decodeEntities(str)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block, tagName) {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(re);
  return m ? m[1].trim() : '';
}

function extractAtomLink(block) {
  const alt = block.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (alt) return decodeEntities(alt[1]);
  const any = block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (any) return decodeEntities(any[1]);
  const textLink = extractTag(block, 'link');
  return stripHtml(textLink);
}

function parseFeedXml(xml, feed) {
  const isAtom = /<feed[\s>]/i.test(xml) && !/<rss[\s>]/i.test(xml);
  const blocks = isAtom
    ? (xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [])
    : (xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || []);
  const maxItems = Math.max(1, Number(feed.maxItems || 6));
  const titleRe = feed.titleFilter ? new RegExp(feed.titleFilter, 'i') : null;
  const catCodeMap = { 模型: 'model', 产品: 'product', 行业: 'industry', 论文: 'paper', 观点: 'opinion', 教程: 'tutorial', 开源: 'opensource' };
  const out = [];

  for (const block of blocks) {
    if (out.length >= maxItems) break;
    const title = stripHtml(extractTag(block, 'title'));
    const url = isAtom ? extractAtomLink(block) : stripHtml(extractTag(block, 'link'));
    if (!title || !/^https?:\/\//i.test(url)) continue;
    if (titleRe && !titleRe.test(title)) continue;

    const rawDesc = isAtom
      ? (extractTag(block, 'summary') || extractTag(block, 'content'))
      : (extractTag(block, 'description') || extractTag(block, 'content:encoded'));
    const summaryFull = stripHtml(rawDesc);
    const summary = summaryFull.length > 260 ? `${summaryFull.slice(0, 258)}…` : (summaryFull || `${feed.name} 最新一手动态，点击原文查看完整内容。`);
    const brief = summary.length > 130 ? `${summary.slice(0, 128)}…` : summary;

    const rawDate = isAtom
      ? (extractTag(block, 'published') || extractTag(block, 'updated'))
      : (extractTag(block, 'pubDate') || extractTag(block, 'dc:date') || extractTag(block, 'updated'));
    const publishedAt = shanghaiDateTime(stripHtml(rawDate)) || shanghaiDateTime(new Date().toISOString());
    const hash = crypto.createHash('sha1').update(`${feed.id}:${url}`).digest('hex').slice(0, 10);
    const kindZh = feed.kind || (feed.department === 'macro' ? '宏观' : '行业');

    out.push({
      id: `rss-${feed.id}-${hash}`,
      eventKey: `rss-${feed.id}-${hash}`,
      department: feed.department || 'macro',
      publishedAt,
      title,
      brief,
      summary,
      whyItMatters: `直连一手公开源（${feed.name}），不依赖第三方聚合站即可独立持续更新。`,
      sourceName: feed.name,
      sourceUrl: url,
      kind: kindZh,
      category: kindZh,
      aihotCategory: catCodeMap[kindZh] || 'industry',
      aihotCategoryZh: kindZh,
      sourceTier: 'direct-rss',
      origin: 'direct-rss',
      feedId: feed.id,
      assets: [],
      sources: [{ name: feed.name, url }],
    });
  }
  return out;
}

async function fetchOneFeed(feed, timeoutMs = 18000) {
  const started = Date.now();
  try {
    const res = await fetch(feed.url, {
      headers: {
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
        'User-Agent': 'leo-signal-room/2.0 (+independent-rss)',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const xml = await res.text();
    const items = parseFeedXml(xml, feed);
    return {
      ok: true,
      feedId: feed.id,
      name: feed.name,
      department: feed.department,
      count: items.length,
      ms: Date.now() - started,
      items,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      feedId: feed.id,
      name: feed.name,
      department: feed.department,
      count: 0,
      ms: Date.now() - started,
      items: [],
      error: err?.message || String(err),
    };
  }
}

async function collectDirectFeeds({ departments = null, config = null } = {}) {
  const cfg = config || loadSourcesConfig();
  const feeds = (cfg.directFeeds || []).filter((f) => f && f.enabled !== false && (!departments || departments.includes(f.department)));
  const settled = await Promise.all(feeds.map((f) => fetchOneFeed(f)));
  const items = [];
  const seenUrl = new Set();
  for (const r of settled) {
    for (const it of r.items) {
      if (seenUrl.has(it.sourceUrl)) continue;
      seenUrl.add(it.sourceUrl);
      items.push(it);
    }
  }
  items.sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
  return {
    ok: settled.some((r) => r.ok),
    items,
    checks: settled.map(({ items: _omit, ...meta }) => meta),
  };
}

module.exports = { loadSourcesConfig, parseFeedXml, collectDirectFeeds };

if (require.main === module) {
  collectDirectFeeds()
    .then((res) => console.log(JSON.stringify({ ok: res.ok, total: res.items.length, checks: res.checks }, null, 2)))
    .catch((err) => { console.error(err); process.exitCode = 1; });
}
