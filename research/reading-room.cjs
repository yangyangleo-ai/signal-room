'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const css=fs.readFileSync(path.join(root,'reading-room.css'),'utf8');
const script=fs.readFileSync(path.join(root,'reading-room.js'),'utf8').replace(/\r\n/g,'\n');
const scriptHash=crypto.createHash('sha256').update(script).digest('base64');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function loadBrand(){
  const fallback={name:'羊羊Leo的资讯中心',accentWord:'Leo',shortName:'羊羊Leo资讯',tagline:'羊羊LEO的资讯中心 · AIHOT 开放流',repoUrl:'https://github.com/yangyangleo-ai/signal-room'};
  try{
    const cfg=JSON.parse(fs.readFileSync(path.join(root,'sources.config.json'),'utf8'));
    return {...fallback,...(cfg.brand||{})};
  }catch{return fallback;}
}
function renderAccentBrand(text,accentWord){
  const t=String(text||''),w=String(accentWord||'');
  if(!w||!t.includes(w))return esc(t);
  const idx=t.indexOf(w);
  return `${esc(t.slice(0,idx))}<span class="accent-letter">${esc(w)}</span>${esc(t.slice(idx+w.length))}`;
}

const I={
  bolt:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 3 14h8l-1 8 11-12h-8z"/></svg>`,
  list:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>`,
  flame:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4"/></svg>`,
  news:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"/><path d="M10 6h8M10 10h8M10 14h4"/></svg>`,
  grid:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>`,
  bookmark:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>`,
  bar:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
  reset:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>`,
  gift:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/></svg>`,
  plug:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/></svg>`,
  info:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>`,
  spark:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>`,
  msg:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`,
  search:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,
  gh:`<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M12 2C6.48 2 2 6.58 2 12.26c0 4.54 2.87 8.39 6.84 9.75.5.09.68-.22.68-.49 0-.24-.01-.88-.01-1.73-2.78.62-3.37-1.37-3.37-1.37-.46-1.18-1.11-1.5-1.11-1.5-.91-.64.07-.63.07-.63 1 .07 1.53 1.06 1.53 1.06.9 1.57 2.35 1.12 2.92.86.09-.66.35-1.12.63-1.38-2.22-.26-4.56-1.14-4.56-5.08 0-1.12.39-2.04 1.03-2.76-.1-.26-.45-1.3.1-2.71 0 0 .84-.27 2.75 1.05A9.35 9.35 0 0 1 12 6.84c.85 0 1.71.12 2.51.35 1.91-1.32 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.64 1.03 2.76 0 3.95-2.34 4.82-4.57 5.07.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.82 0 .27.18.59.69.49A10.26 10.26 0 0 0 22 12.26C22 6.58 17.52 2 12 2z"/></svg>`,
  globe:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8"/><path d="M12 3a14.5 14.5 0 0 0 0 18 14.5 14.5 0 0 0 0-18"/></svg>`,
  chain:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`,
  sliders:`<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><line x1="4" y1="8" x2="20" y2="8"/><line x1="4" y1="16" x2="20" y2="16"/><circle cx="9" cy="8" r="2.2" fill="var(--bg)"/><circle cx="15" cy="16" r="2.2" fill="var(--bg)"/></svg>`,
  user:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
  refresh:`<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>`,
};

function renderReadingRoom(d,{archiveBase='',initialStyle=null}={}){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d.editionDate)||!Array.isArray(d.items))throw Error('Invalid reading edition');
  const brand=loadBrand();
  const date=d.editionDate,aihot=d.aihot||null,w=d.weekly||{},metrics=d.sourcePlan?.collection?.metrics||[];
  const payload={
    editionDate:date,
    items:d.items,
    weekly:{projects:w.projects||[]},
    metrics,
    aihot,
    syncMeta:d.syncMeta||null,
    brand
  };
  const json=JSON.stringify(payload).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
  const resetActive=(aihot?.resets||[]).reduce((s,g)=>s+(g.count||0),0);

  const html=`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><meta name="color-scheme" content="dark light"><title>${esc(brand.name)} · ${esc(date)}</title><style>${css}</style></head><body data-style="ice" id="top"><a class="skip" href="#reading">跳到主内容</a>
<header class="m-topbar" id="m-topbar" aria-label="移动端顶部栏">
  <a class="m-brand" id="m-brand-link" href="#top" data-page-choice="selected">${renderAccentBrand(brand.shortName||brand.name,brand.accentWord)}</a>
  <div class="m-seg" id="m-seg-feed" role="group" aria-label="精选或全部">
    <button data-page-choice="selected" aria-pressed="true">精选</button>
    <button data-page-choice="all" aria-pressed="false">全部</button>
  </div>
  <div class="m-top-icons" id="m-top-icons-feed">
    <button class="m-icon-btn" id="m-filter-btn" type="button" aria-label="筛选分类">${I.sliders}</button>
    <button class="m-icon-btn" id="m-search-btn" type="button" aria-label="搜索">${I.search}</button>
  </div>
  <div class="m-seg m-seg-daily" id="m-seg-daily" role="group" aria-label="日报周报月报" hidden>
    <button data-report-tab="daily" aria-pressed="true">日报</button>
    <button data-report-tab="weekly" aria-pressed="false">周报</button>
    <button data-report-tab="monthly" aria-pressed="false">月报</button>
  </div>
  <button class="m-icon-btn m-toc-btn" id="m-toc-btn" type="button" aria-label="本期目录" hidden>${I.list}</button>
</header>
<div class="app-shell">
  <aside class="sidebar" id="sidebar" aria-label="站点导航">
    <div class="sidebar-top-row">
      <a class="brand" href="#top" aria-label="${esc(brand.name)}">
        <span class="brand-main">${renderAccentBrand(brand.name,brand.accentWord)}</span>
      </a>
    </div>

    <div class="sidebar-nav-wrap" id="sidebar-nav-wrap">
    <div class="nav-group">
      <div class="nav-group-label">内容</div>
      <button class="nav-item" data-page-choice="selected" aria-current="page">${I.bolt}<span>精选</span></button>
      <button class="nav-item" data-page-choice="all">${I.list}<span>全部 AI 动态</span></button>
      <button class="nav-item" data-page-choice="hot">${I.flame}<span>热点榜</span></button>
      <button class="nav-item" data-page-choice="daily">${I.news}<span>AI 日报</span></button>
      <button class="nav-item" data-page-choice="topics">${I.grid}<span>主题</span></button>
      <button class="nav-item" data-page-choice="macro">${I.globe}<span>宏观经济</span></button>
      <button class="nav-item" data-page-choice="web3">${I.chain}<span>Web3 链上</span></button>
      <button class="nav-item" data-page-choice="starred">${I.bookmark}<span>收藏</span></button>
    </div>

    <div class="nav-group">
      <div class="nav-group-label">模型</div>
      <button class="nav-item" data-page-choice="leaderboard">${I.bar}<span>模型榜</span></button>
      <button class="nav-item" data-page-choice="resets">${I.reset}<span>重置监控</span>${resetActive?'<span class="nav-dot" aria-hidden="true"></span>':''}</button>
      <button class="nav-item" data-page-choice="tokens">${I.gift}<span>Token 羊毛</span></button>
    </div>

    <div class="sidebar-sep"></div>

    <div class="nav-group" style="margin-top:0">
      <button class="nav-item" data-page-choice="agent">${I.plug}<span>Agent 接入</span></button>
      <button class="nav-item" data-page-choice="about">${I.info}<span>关于</span></button>
      <button class="nav-item" data-page-choice="changelog">${I.spark}<span>更新日志</span></button>
      <button class="nav-item" data-page-choice="feedback">${I.msg}<span>反馈</span></button>
    </div>
    </div>

    <div class="sidebar-bottom">
      <div class="bottom-actions">
        <a class="gh-circle" href="https://github.com/KKKKhazix/AIHOT" target="_blank" rel="noopener noreferrer" title="GitHub 开源框架" aria-label="GitHub 开源框架">${I.gh}</a>
        <button class="more-btn" id="more-btn" type="button" aria-expanded="false" aria-controls="more-popover">更多</button>
      </div>
      <div class="sidebar-foot" id="sidebar-sync-foot">${d.syncMeta?.lastSyncedAt?`同步 ${esc(d.syncMeta.lastSyncedAt)} · 每${Number(d.syncMeta.intervalMinutes||20)}分自动`:(aihot?.syncedAt?`同步 ${esc(aihot.syncedAt)}`:`存档 ${esc(date)}`)}</div>
    </div>
  </aside>

  <main class="main-col" id="reading">
    <div class="live-update-pill" id="live-update-pill" hidden>
      <span id="live-update-text">后台已自动同步最新资讯</span>
      <button type="button" id="live-update-reload">点击刷新 ↻</button>
    </div>
    <div class="page-wrap">
      <header class="page-head">
        <h1 id="page-title">精选</h1>
        <span class="head-sub" id="result-status"></span>
      </header>

      <div class="controls-row" id="controls-row">
        <div class="pill-track" id="filter-pills" role="group" aria-label="分类筛选"></div>
        <label class="search-box" id="search-wrap">
          ${I.search}
          <input id="search-input" type="search" placeholder="搜索标题、摘要…" autocomplete="off" aria-label="搜索标题与摘要">
          <kbd aria-hidden="true">/</kbd>
        </label>
      </div>

      <div id="hot-strip-slot"></div>

      <section id="selected-page"></section>
      <section id="all-page" hidden></section>
      <section id="hot-page" hidden></section>
      <section id="daily-page" hidden></section>
      <section id="topics-page" hidden></section>
      <section id="macro-page" hidden></section>
      <section id="web3-page" hidden></section>
      <section id="starred-page" hidden></section>
      <section id="leaderboard-page" hidden></section>
      <section id="resets-page" hidden></section>
      <section id="tokens-page" hidden></section>
      <section id="agent-page" hidden></section>
      <section id="about-page" hidden></section>
      <section id="changelog-page" hidden></section>
      <section id="feedback-page" hidden></section>
      <section id="mine-page" hidden></section>
    </div>
  </main>
</div>
<nav class="m-tabbar" aria-label="移动端底部导航">
  <button class="m-tab" data-page-choice="selected" aria-current="page">${I.bolt}<span>精选</span></button>
  <button class="m-tab" data-page-choice="hot">${I.flame}<span>热点</span></button>
  <button class="m-tab" data-page-choice="daily">${I.news}<span>日报</span></button>
  <button class="m-tab" data-page-choice="leaderboard">${I.bar}<span>模型榜</span></button>
  <button class="m-tab" data-page-choice="mine">${I.user}<span>我的</span></button>
</nav>
<div class="m-sheet-mask" id="m-filter-sheet" hidden>
  <div class="m-sheet" role="dialog" aria-label="筛选分类">
    <div class="m-sheet-handle"></div>
    <div class="m-sheet-head"><b>筛选</b><button type="button" data-close-sheet aria-label="关闭">×</button></div>
    <div class="m-sheet-list" id="m-filter-list"></div>
  </div>
</div>
<div class="m-sheet-mask" id="m-daily-sheet" hidden>
  <div class="m-sheet" role="dialog" aria-label="本期目录与往期">
    <div class="m-sheet-handle"></div>
    <div class="m-sheet-head"><b id="m-daily-sheet-title">本期目录</b><button type="button" data-close-daily-sheet aria-label="关闭">×</button></div>
    <div class="m-sheet-list" id="m-daily-sheet-list"></div>
  </div>
</div>
<div class="m-search-overlay" id="m-search-overlay" hidden>
  <div class="m-search-bar">
    <label class="m-search-input-wrap">${I.search}<input id="m-search-input" type="search" placeholder="搜索标题、摘要…" autocomplete="off"></label>
    <button type="button" class="m-search-cancel" data-close-search>取消</button>
  </div>
  <div class="m-search-body" id="m-search-body"></div>
</div>
<div class="more-popover" id="more-popover" hidden>
  <button class="sync-btn" id="sync-aihot-btn" type="button">${I.refresh}<span>刷新最新数据</span></button>
  <div>
    <div class="pop-label">外观</div>
    <div class="seg-row" role="group" aria-label="外观主题">
      <button data-style-choice="ice" aria-pressed="true"><i class="swatch" style="background:#12ccd8"></i>暗色</button>
      <button data-style-choice="grove" aria-pressed="false"><i class="swatch" style="background:#faf9f6;border:1px solid #999"></i>浅色</button>
      <button data-style-choice="orbit" aria-pressed="false"><i class="swatch" style="background:#b994ff"></i>紫夜</button>
      <button data-style-choice="vision-dark" aria-pressed="false"><i class="swatch" style="background:linear-gradient(135deg,#38bdf8,#8b5cf6)"></i>深空玻璃</button>
      <button data-style-choice="brutal" aria-pressed="false"><i class="swatch" style="background:#bef264;border:1px solid #111"></i>新粗野</button>
      <button data-style-choice="cyber" aria-pressed="false"><i class="swatch" style="background:linear-gradient(135deg,#ff2a85,#00f0ff)"></i>赛博霓虹</button>
    </div>
  </div>
  <div>
    <div class="pop-label">字体</div>
    <div class="seg-row two" role="group" aria-label="字体切换">
      <button data-font-choice="site" aria-pressed="true">网站字体</button>
      <button data-font-choice="browser" aria-pressed="false">浏览器字体</button>
    </div>
  </div>
  <div class="sidebar-foot">
    <a href="${date}.html">离线完整版 ↗</a> · <a href="${date}.md">文字版 ↗</a> · <a href="index.html">归档 ↗</a>
  </div>
</div>
<script type="application/json" id="edition-data">${json}</script><script>${script}</script></body></html>`;

  let result=archiveBase?html.replace(/href="(index\.html|\d{4}-\d{2}-\d{2}\.(?:html|md))"/g,(_,file)=>'href="'+esc(archiveBase+file)+'"'):html;
  if(['ice','orbit','grove'].includes(initialStyle))result=result.replace('<body data-style="ice"','<body data-style="'+initialStyle+'" data-default-style="'+initialStyle+'"');
  return result;
}
module.exports={renderReadingRoom,scriptHash};
