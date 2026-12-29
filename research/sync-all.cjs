'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { syncAihot } = require('./sync-aihot.cjs');
const { loadSourcesConfig, collectDirectFeeds } = require('./collect-direct-rss.cjs');
const { enrichWithLeoEngine } = require('./leo-engine.cjs');
const { archiveEdition, buildIndex, mirrorArchive } = require('./archive-edition.cjs');

const ROOT = path.resolve(__dirname, '..');
const DATA_PATH = path.join(ROOT, 'data.json');

function shanghaiNow() {
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date()).replace(/\//g, '-');
}

function runWeb3Collector(timeoutMs = 45000) {
  return new Promise((resolve) => {
    const started = Date.now();
    execFile(process.execPath, [path.join(__dirname, 'collect-public.cjs')], { cwd: ROOT, timeout: timeoutMs }, (err, stdout, stderr) => {
      if (err) {
        return resolve({ ok: false, ms: Date.now() - started, error: (stderr || err.message || '').trim().slice(0, 200) });
      }
      let parsed = null;
      try { parsed = JSON.parse(stdout); } catch {}
      resolve({ ok: true, ms: Date.now() - started, metrics: parsed?.metrics || 0, events: parsed?.events || 0, error: null });
    });
  });
}

function mergeDepartmentItems(existingItems, dept, freshItems, maxRss = 20) {
  const others = existingItems.filter((it) => it.department !== dept);
  const curated = existingItems.filter((it) => it.department === dept && it.origin !== 'direct-rss');
  const prevRss = existingItems.filter((it) => it.department === dept && it.origin === 'direct-rss');

  const seenUrl = new Set(curated.map((it) => it.sourceUrl).filter(Boolean));
  const mergedRss = [];
  for (const it of [...freshItems, ...prevRss]) {
    if (!it || !it.sourceUrl || seenUrl.has(it.sourceUrl)) continue;
    seenUrl.add(it.sourceUrl);
    mergedRss.push(it);
    if (mergedRss.length >= maxRss) break;
  }
  mergedRss.sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
  return [...others, ...mergedRss, ...curated];
}

async function syncAll({ archive = true, skipWeb3 = false } = {}) {
  const cfg = loadSourcesConfig();
  const aihotEnabled = cfg.upstream?.aihot?.enabled !== false;
  const web3Enabled = !skipWeb3 && cfg.upstream?.web3Public?.enabled !== false;
  const startedAt = Date.now();

  let aihotRes = { ok: false, skipped: !aihotEnabled, error: aihotEnabled ? null : 'disabled-by-config' };
  if (aihotEnabled) {
    try {
      aihotRes = await syncAihot({ archive: false });
    } catch (err) {
      aihotRes = { ok: false, skipped: false, error: err?.message || String(err) };
    }
  }

  const directRes = await collectDirectFeeds({ config: cfg });
  const macroFresh = directRes.items.filter((x) => x.department === 'macro');
  const aiDirectFresh = directRes.items.filter((x) => x.department === 'ai');
  const web3DirectFresh = directRes.items.filter((x) => x.department === 'web3');

  let web3Res = { ok: false, skipped: !web3Enabled, error: web3Enabled ? null : 'disabled' };
  if (web3Enabled) {
    web3Res = await runWeb3Collector();
  }

  const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  const prevItems = Array.isArray(data.items) ? data.items : [];
  let nextItems = mergeDepartmentItems(prevItems, 'macro', macroFresh, 20);
  if (web3DirectFresh.length) {
    nextItems = mergeDepartmentItems(nextItems, 'web3', web3DirectFresh, 12);
  }

  const independentMode = !aihotEnabled || !aihotRes.ok;
  if (!data.aihot) data.aihot = {};
  if (aiDirectFresh.length) {
    const existingAll = Array.isArray(data.aihot.allItems) ? data.aihot.allItems : [];
    const seen = new Set(existingAll.map((x) => x.sourceUrl).filter(Boolean));
    const uniqueDirectAi = aiDirectFresh.filter((x) => x.sourceUrl && !seen.has(x.sourceUrl));
    if (independentMode) {
      nextItems = mergeDepartmentItems(nextItems, 'ai', aiDirectFresh, 30);
      const seenDirect = new Set(aiDirectFresh.map((x) => x.sourceUrl));
      const combinedAi = [...aiDirectFresh, ...existingAll.filter((x) => !seenDirect.has(x.sourceUrl))].slice(0, 100);
      data.aihot.allItems = combinedAi;
      data.aihot.selectedItems = combinedAi.slice(0, 30);
    } else if (uniqueDirectAi.length) {
      // Hybrid mode: append unique firsthand direct-RSS AI items to allItems (without overwriting AIHOT selected)
      data.aihot.allItems = [...existingAll, ...uniqueDirectAi.slice(0, 30)].slice(0, 110);
    }
  }

  const leoMeta = await enrichWithLeoEngine(data, directRes.items);

  const syncedAt = shanghaiNow();
  const version = new Date().toISOString();
  data.items = nextItems;
  if (data.aihot) data.aihot.syncedAt = syncedAt;
  data.syncMeta = {
    version,
    lastSyncedAt: syncedAt,
    mode: independentMode ? 'independent' : 'hybrid',
    intervalMinutes: Math.max(5, Number(cfg.autoSync?.intervalMinutes || 20)),
    durationMs: Date.now() - startedAt,
    summary: {
      aihotOk: Boolean(aihotRes.ok),
      aihotEnabled,
      web3Ok: Boolean(web3Res.ok),
      macroCount: macroFresh.length,
      directAiCount: aiDirectFresh.length,
      directWeb3Count: web3DirectFresh.length,
      directClusters: leoMeta.clusterCount,
      directMatchedTopics: leoMeta.directMatchedTopics,
      leoTakeMode: leoMeta.leoTakeMode,
    },
    checks: directRes.checks,
  };

  const tmp = `${DATA_PATH}.sync.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  JSON.parse(fs.readFileSync(tmp, 'utf8'));
  fs.renameSync(tmp, DATA_PATH);

  if (archive) {
    const archiveDir = path.join(ROOT, 'archive');
    archiveEdition(data, { dir: archiveDir, refresh: true });
    buildIndex(archiveDir);
    const mirrorTarget = process.env.MIRROR_ARCHIVE_DIR || (fs.existsSync('D:/Projects/ai-daily-reading-room') ? 'D:/Projects/ai-daily-reading-room' : '');
    if (mirrorTarget) mirrorArchive(mirrorTarget);
  }

  return {
    ok: Boolean(aihotRes.ok || directRes.ok || web3Res.ok),
    version,
    syncedAt,
    mode: data.syncMeta.mode,
    durationMs: data.syncMeta.durationMs,
    summary: data.syncMeta.summary,
    checks: directRes.checks,
  };
}

module.exports = { syncAll, loadSourcesConfig };

if (require.main === module) {
  syncAll({ archive: true })
    .then((res) => console.log(JSON.stringify(res, null, 2)))
    .catch((err) => { console.error(err); process.exitCode = 1; });
}
