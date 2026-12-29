'use strict';

const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { renderReadingRoom, scriptHash } = require('./research/reading-room.cjs');
const { syncAll, loadSourcesConfig } = require('./research/sync-all.cjs');

let syncingPromise = null;
let lastSyncState = {
  version: null,
  lastSyncedAt: null,
  nextSyncAt: null,
  mode: 'hybrid',
  summary: null,
  lastError: null,
};

function readInitialSyncState() {
  try {
    const raw = JSON.parse(require('node:fs').readFileSync(path.join(__dirname, 'data.json'), 'utf8'));
    if (raw.syncMeta) {
      lastSyncState.version = raw.syncMeta.version || null;
      lastSyncState.lastSyncedAt = raw.syncMeta.lastSyncedAt || raw.aihot?.syncedAt || null;
      lastSyncState.mode = raw.syncMeta.mode || 'hybrid';
      lastSyncState.summary = raw.syncMeta.summary || null;
    } else if (raw.aihot?.syncedAt) {
      lastSyncState.lastSyncedAt = raw.aihot.syncedAt;
    }
  } catch {}
}
readInitialSyncState();

function getAutoSyncConfig() {
  const cfg = loadSourcesConfig();
  const envMin = Number(process.env.SYNC_INTERVAL_MINUTES || 0);
  const intervalMinutes = Math.max(5, envMin || Number(cfg.autoSync?.intervalMinutes || 20));
  const enabled = process.env.DISABLE_AUTO_SYNC === '1' ? false : cfg.autoSync?.enabled !== false;
  return { enabled, intervalMinutes };
}

function triggerSync({ reason = 'manual' } = {}) {
  if (!syncingPromise) {
    syncingPromise = syncAll({ archive: true })
      .then((res) => {
        const { intervalMinutes } = getAutoSyncConfig();
        lastSyncState = {
          version: res.version,
          lastSyncedAt: res.syncedAt,
          nextSyncAt: new Date(Date.now() + intervalMinutes * 60000).toISOString(),
          mode: res.mode,
          summary: res.summary,
          lastError: null,
        };
        if (reason === 'auto') {
          console.log(`[auto-sync] 完成 (${res.mode}) ${res.syncedAt} · 宏观 ${res.summary?.macroCount || 0} 条 · Web3 ${res.summary?.web3Ok ? 'OK' : '跳过'}`);
        }
        return res;
      })
      .catch((err) => {
        lastSyncState.lastError = err?.message || String(err);
        if (reason === 'auto') console.error('[auto-sync] 失败:', lastSyncState.lastError);
        throw err;
      })
      .finally(() => { syncingPromise = null; });
  }
  return syncingPromise;
}

const root = __dirname;
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/tokens.css', ['tokens.css', 'text/css; charset=utf-8']],
  ['/dossiers.css', ['dossiers.css', 'text/css; charset=utf-8']],
  ['/edition.css', ['edition.css', 'text/css; charset=utf-8']],
  ['/edition.js', ['edition.js', 'text/javascript; charset=utf-8']],
  ['/dossiers.js', ['dossiers.js', 'text/javascript; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/pipeline.js', ['pipeline.js', 'text/javascript; charset=utf-8']],
  ['/data.json', ['data.json', 'application/json; charset=utf-8']],
  ['/theme.json', ['theme.json', 'application/json; charset=utf-8']]
]);
const server = http.createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', `default-src 'self'; script-src 'self' 'sha256-${scriptHash}'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' https://aihot.news; object-src 'none'; base-uri 'none'; frame-ancestors 'self'`);
  if (!['GET', 'HEAD', 'POST'].includes(req.method)) {
    res.writeHead(405, { Allow: 'GET, HEAD, POST' });
    return res.end('Method not allowed');
  }
  let pathname;
  try { pathname = new URL(req.url, 'http://127.0.0.1').pathname; }
  catch { res.writeHead(400); return res.end('Bad request'); }
  if (req.method === 'POST' && (pathname === '/api/sync-aihot' || pathname === '/api/sync')) {
    try {
      const result = await triggerSync({ reason: 'manual' });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify(result));
    } catch (error) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ ok: false, error: error?.message || '同步失败' }));
    }
  }
  if (req.method === 'POST') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    return res.end('Method not allowed');
  }
  if (pathname === '/api/status') {
    const autoCfg = getAutoSyncConfig();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(req.method === 'HEAD' ? undefined : JSON.stringify({
      ok: true,
      syncing: Boolean(syncingPromise),
      autoSyncEnabled: autoCfg.enabled,
      intervalMinutes: autoCfg.intervalMinutes,
      dataVersion: lastSyncState.version,
      lastSyncedAt: lastSyncState.lastSyncedAt,
      nextSyncAt: lastSyncState.nextSyncAt,
      mode: lastSyncState.mode,
      summary: lastSyncState.summary,
      lastError: lastSyncState.lastError,
    }));
  }
  const proxyMatch = pathname.match(/^\/api\/aihot\/(stories|dailies|weeklies|monthlies)\/([A-Za-z0-9_-]{4,64})$/);
  if (proxyMatch) {
    try {
      const upstream = `https://aihot.news/api/v1/${proxyMatch[1]}/${encodeURIComponent(proxyMatch[2])}`;
      const r = await fetch(upstream, { headers: { Accept: 'application/json', 'User-Agent': 'signal-aihot-clone/2.0' } });
      const body = await r.text();
      res.writeHead(r.status, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(req.method === 'HEAD' ? undefined : body);
    } catch (error) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ ok: false, error: error?.message || '上游读取失败' }));
    }
  }
  if (pathname === '/favicon.ico') { res.writeHead(204); return res.end(); }
  if (pathname === '/themes') {
    const cards = [
      ['ice', '暗色 · AIHOT 原版', '深青灰 #13191c + 科技青'],
      ['grove', '浅色 · 暖纸', '温润米白 #faf9f6 + 深青'],
      ['orbit', '紫夜 · 终端', '暗紫夜空 #0e0d14 + 柔紫'],
      ['vision-dark', '苹果深空玻璃 · Vision Dark', 'visionOS · 暗色星云空间玻璃'],
      ['brutal', '新粗野主义 · Neo-Brutalism', 'Awwwards SOTD · 奶油黄黑边硬投影'],
      ['cyber', '赛博霓虹 · Synthwave', 'Awwwards 科技奖 · 霓虹网格发光'],
    ];
    const gallery = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>6 套新增外观风格同屏对比 · 羊羊Leo的资讯中心</title><style>*{box-sizing:border-box}body{margin:0;background:#0b0e11;color:#e7eceb;font:14px/1.5 system-ui,"Microsoft YaHei",sans-serif;padding:20px 24px 36px}header{display:flex;align-items:center;justify-content:space-between;margin-bottom:18px}h1{margin:0;font-size:20px}a{color:#2ce2e8;text-decoration:none;font-size:13px}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}.card{background:#151b20;border:1px solid rgba(255,255,255,.1);border-radius:12px;overflow:hidden}.card-head{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid rgba(255,255,255,.08)}.card-head b{font-size:14px}.card-head span{font-size:11.5px;color:#89979d}.frame-box{position:relative;width:100%;height:320px;overflow:hidden;background:#000}.frame-box iframe{width:1440px;height:900px;border:0;transform:scale(0.32);transform-origin:0 0;pointer-events:none}</style></head><body><header><h1>6 套新增外观风格实机同屏对比（排版 100% 不变）</h1><a href="/">← 返回资讯中心</a></header><div class="grid">${cards.map(([id, name, desc]) => `<a class="card" href="/?style=${id}"><div class="card-head"><b>${name}</b><span>${desc}</span></div><div class="frame-box"><iframe src="/?style=${id}" title="${name}"></iframe></div></a>`).join('')}</div></body></html>`;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(req.method === 'HEAD' ? undefined : gallery);
  }
  if (pathname === '/' || pathname === '/index.html') {
    try {
      const edition = JSON.parse(await fs.readFile(path.join(root, 'data.json'), 'utf8'));
      const html = renderReadingRoom(edition, { archiveBase: '/archive/' });
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(req.method === 'HEAD' ? undefined : html);
    } catch {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('信息台暂时无法生成，请让 Codex 检查本期资料。');
    }
  }
  const archiveMatch = /^\/archive\/(?:index\.html|reading-room\.html|style-(?:ice|orbit|grove)\.html|latest\.(?:html|md)|\d{4}-\d{2}-\d{2}\.(?:html|md|json))$/.test(pathname);
  const archiveMime = pathname.endsWith('.html') ? 'text/html; charset=utf-8' : pathname.endsWith('.json') ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8';
  const file = files.get(pathname) || (archiveMatch ? [pathname.slice(1), archiveMime] : null);
  if (!file) { res.writeHead(404); return res.end('Not found'); }
  try {
    const content = await fs.readFile(path.join(root, file[0]));
    res.writeHead(200, { 'Content-Type': file[1] });
    res.end(req.method === 'HEAD' ? undefined : content);
  } catch (error) {
    res.writeHead(error.code === 'ENOENT' ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('文件暂时无法读取，请让 Codex 帮你检查项目。');
  }
});

let port = Number(process.env.PORT || 4317);
if (!Number.isInteger(port) || port < 1 || port > 65535) port = 4317;
let attempts = 0;
server.on('error', (error) => {
  if (error.code === 'EADDRINUSE' && attempts++ < 50 && port < 65535) {
    console.log(`地址中的 ${port} 已被占用，正在自动换一个。`);
    server.listen(++port, '127.0.0.1');
  } else {
    console.error('暂时无法启动，请将这段提示交给 Codex：', error.message);
    process.exitCode = 1;
  }
});
let autoSyncTimer = null;
server.on('listening', () => {
  const url = `http://127.0.0.1:${port}`;
  const autoCfg = getAutoSyncConfig();
  console.log(`\nAI 日报已经启动：${url}\n只在这台电脑上访问。关闭此窗口或按 Ctrl+C 即可停止。`);
  if (autoCfg.enabled) {
    lastSyncState.nextSyncAt = new Date(Date.now() + autoCfg.intervalMinutes * 60000).toISOString();
    console.log(`后台自动同步已开启：每 ${autoCfg.intervalMinutes} 分钟同步 AI + 宏观 + Web3。\n`);
    autoSyncTimer = setInterval(() => {
      triggerSync({ reason: 'auto' }).catch(() => {});
    }, autoCfg.intervalMinutes * 60000);
  } else {
    console.log('后台自动同步已暂停（可在 sources.config.json 开启）。\n');
  }
  if (process.argv.includes('--open') && process.platform === 'win32') {
    execFile('rundll32.exe', ['url.dll,FileProtocolHandler', url], () => {});
  }
});
server.listen(port, '127.0.0.1');
const shutdown = () => { if (autoSyncTimer) clearInterval(autoSyncTimer); server.close(() => process.exit(0)); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
