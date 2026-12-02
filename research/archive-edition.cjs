'use strict';
// Deterministic exports: no model calls, browser, network or external dependencies.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {desks, select, recentViews} = require('../edition.js');
const {renderWeeklyHtml,renderWeeklyMarkdown} = require('./weekly-sections.cjs');
const {renderReadingRoom} = require('./reading-room.cjs');
const ROOT = path.resolve(__dirname, '..');
const esc = x => String(x ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function url(value) { try {const u=new URL(value);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;} }
function ref(label,value) {const safe=url(value);return safe?`<a href="${esc(safe)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`:esc(label);}
const css = `:root{color-scheme:dark;--bg:#10141c;--ink:#edf1f5;--muted:#a9b3c4;--line:#303a49;--accent:#9bcafa}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.85 system-ui,"Microsoft YaHei",sans-serif}main{max-width:1100px;margin:auto;padding:32px 36px 80px}a{color:var(--accent);text-underline-offset:4px;overflow-wrap:anywhere}nav{display:flex;gap:20px;flex-wrap:wrap;padding:16px 0;border-bottom:1px solid var(--line)}header{padding:42px 0 30px}header h1{font-size:clamp(32px,5vw,54px);margin:8px 0}.eyebrow,.meta{font-size:13px;color:var(--muted)}.notice{border-left:3px solid var(--accent);padding:10px 18px;background:#17212e}.desk{margin-top:40px;border-top:2px solid var(--accent)}.desk h2{font-size:27px}.desk.web3{--accent:#e8b968}.desk.macro{--accent:#92ccbc}.spread{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);gap:40px}.news{padding:0 0 24px;margin:0 0 25px;border-bottom:1px solid var(--line)}h3{font-size:22px;line-height:1.5;margin:10px 0}p{margin:10px 0}.rank{color:var(--accent);font-weight:650;margin-right:12px}.voice{padding:16px 0;border-bottom:1px solid var(--line)}.voice h3{font-size:17px}.warning{color:#e8b968}details{margin:12px 0}summary{cursor:pointer;color:var(--accent)}.analysis{background:#171e29;padding:18px 24px;margin:24px 0}.archive-list{list-style:none;padding:0}.archive-list li{padding:20px 0;border-bottom:1px solid var(--line)}.archive-list strong{font-size:23px;margin-right:20px}table{width:100%;border-collapse:collapse;font-size:14px}td,th{text-align:left;border-bottom:1px solid var(--line);padding:10px}footer{margin-top:40px;color:var(--muted);font-size:13px}@media(max-width:700px){main{padding:18px 20px 55px}.spread{grid-template-columns:1fr;gap:8px}header{padding:20px 0}table{font-size:12px}td,th{padding:6px}}@media print{body{background:white;color:black}main{padding:0}.spread{display:block}details{display:block}a{color:#245}.notice,.analysis{background:none}}`;
const shell=(title,body)=>`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${esc(title)}</title><style>${css}</style></head><body><main>${body}</main></body></html>`;
function personRecord(r) {return `<div class="voice"><p class="meta ${r.evidence==='secondary'?'warning':''}">${esc(r.date)} · ${r.evidence==='secondary'?'转述待核验':r.evidence==='context'?'关联背景':'原文已收录'}</p><h3>${esc(r.title)}</h3><p>${esc(r.body)}</p>${r.limit?`<p class="meta">${esc(r.limit)}</p>`:''}${ref(r.sourceName||'原文',r.url)}</div>`;}
function renderHtml(d){
 const sections=desks.map(desk=>{
  const s=select(d,d.items,desk.id);
  const news=s.news.map((n,i)=>`<article class="news"><p class="meta"><span class="rank">${i===0?'本栏头条':n.priority==='important'?'重点':'动态'}</span>${esc(n.publishedAt)} · ${esc(n.kind)}</p><h3>${esc(n.title)}</h3><p>${esc(n.brief)}</p><details><summary>完整摘要与影响</summary><p>${esc(n.summary)}</p><p><b>编辑判断：</b>${esc(n.whyItMatters)}</p><p class="meta">核验日期 ${esc(n.checkedAt)}</p>${(n.sources||[]).length>1?n.sources.map(x=>`<p>${ref(x.name,x.url)}</p>`).join(''):''}</details>${ref(n.sourceName,n.sourceUrl)}</article>`).join('');
  const voices=s.voices.slice(0,3).map(v=>`<div><p><b>${esc(v.source.name)}</b> <span class="meta">${esc(v.source.accountType)} ${v.source.handle?'@'+esc(v.source.handle):''}</span></p>${personRecord(v.recent)}</div>`).join('');
  const insight=(d.tracking?.insights||[]).find(i=>i.sourceIds?.length&&i.sourceIds.every(id=>s.sources.some(x=>x.id===id)));
  return `<section class="desk ${desk.id}" id="${desk.id}"><h2>${esc(desk.name)}</h2><div class="spread"><div>${news||'<p>本期没有已核验的新内容。</p>'}</div><aside><p class="meta">这个领域的人在说什么 · 保留原始日期</p>${voices||'<p class="meta">本期未取得可核验的新观点。</p>'}</aside></div>${insight?`<div class="analysis"><b>放在一起看 · 编辑分析</b><h3>${esc(insight.title)}</h3><p>${esc(insight.body)}</p></div>`:''}<details><summary>本栏 ${s.sources.length} 个关注来源与历史观点</summary>${s.sources.map(p=>`<details><summary>${esc(p.name)} · ${esc(p.accountType)} ${p.handle?'@'+esc(p.handle):''}</summary><p>${esc(p.dossier?.bio||p.description)}</p><p>${esc(p.dossier?.takeaway)}</p><p class="meta">${esc(p.dossier?.recentGap)}</p>${[...(p.dossier?.recent||[]),...(p.dossier?.history||[])].map(personRecord).join('')}<p>${esc(p.dossier?.analysis)}</p></details>`).join('')}</details></section>`;
 }).join('');
 const title=d.editionTitle||'AI 与 Web3 日报';
 return shell(`${d.editionDate} · ${title}`,`<nav><a href="index.html">历史日报</a><a href="#ai">AI 科技</a><a href="#web3">Web3 链上</a><a href="#macro">宏观金融</a>${d.weekly?.tryNow?.length?'<a href="#try-now">本周动手</a>':''}${d.weekly?'<a href="#watch-summary">十项目速览</a><a href="#prior-editions">完整补读</a>':''}<a href="${d.editionDate}.md">文字文件</a></nav><header><div class="eyebrow">${d.weekly?'WEEKLY CATCH-UP':'PRIVATE DAILY'} · 离线阅读</div><h1>${esc(title)}</h1><p>${esc(d.weekly?d.weekly.periodLabel:d.editionDate)} · ${d.items.length} 篇内容</p><p class="notice">${esc(d.notice)}</p><p class="meta">${esc(d.coverageNote)}</p></header>${sections}${renderWeeklyHtml(d)}<footer>本页内容和样式均保存在这个文件内，关闭本地服务后仍可阅读。点击外部原文需要联网。历史内容代表当期核验结果，不自动变成今日事实。</footer>`);
}
function renderMarkdown(d){
 const lines=[`# ${d.editionDate} · ${d.editionTitle||'AI 与 Web3 日报'}`,'',...(d.weekly?[d.weekly.periodLabel,'']:[]),d.notice,'',d.coverageNote,''];
 for(const desk of desks){const s=select(d,d.items,desk.id);lines.push(`## ${desk.name}`,'');for(const n of s.news){lines.push(`### ${n.title}`,'',`${n.publishedAt} · ${n.kind} · 核验 ${n.checkedAt}`,'',n.brief,'',...(d.weekly?[n.summary,'']:[]),`**编辑判断：** ${n.whyItMatters}`,'',`[${n.sourceName}](${url(n.sourceUrl)||''})`,'');if(d.weekly&&(n.sources||[]).length>1)for(const source of n.sources.filter(x=>x.url!==n.sourceUrl))lines.push(`[${source.name}](${url(source.url)||''})`,'');}
  const freshVoices=s.voices.filter(v=>v.recent.checkedAt===d.editionDate);if(freshVoices.length)lines.push('### 本期核验的人物与机构观点','');for(const v of freshVoices.slice(0,3))lines.push(`**${v.source.name} · ${v.source.accountType} · ${v.recent.date} · ${v.recent.evidence==='secondary'?'转述待核验':'原文已收录'}**`,'',v.recent.body,'',`[原文](${url(v.recent.url)||''})`,'');
  const insight=(d.tracking?.insights||[]).find(i=>i.sourceIds?.length&&i.sourceIds.every(id=>s.sources.some(x=>x.id===id)));if(insight)lines.push(`**综合分析：${insight.title}**`,'',insight.body,'');
 }return lines.join('\n')+renderWeeklyMarkdown(d);
}
function atomic(file,content){const tmp=file+'.tmp';fs.writeFileSync(tmp,content,'utf8');fs.renameSync(tmp,file);}
function buildIndex(dir){
 const dates=fs.readdirSync(dir).filter(x=>/^\d{4}-\d{2}-\d{2}\.json$/.test(x)).map(x=>x.slice(0,10)).sort().reverse();
 const latest=dates[0];
 if(latest){
  const edition=JSON.parse(fs.readFileSync(path.join(dir,latest+'.json'),'utf8'));
  const reading=renderReadingRoom(edition);
  atomic(path.join(dir,'latest.html'),reading);atomic(path.join(dir,'reading-room.html'),reading);
  for(const style of ['ice','orbit','grove'])atomic(path.join(dir,'style-'+style+'.html'),renderReadingRoom(edition,{initialStyle:style}));
  const source=path.join(dir,latest+'.md');if(fs.existsSync(source))atomic(path.join(dir,'latest.md'),fs.readFileSync(source,'utf8'));
 }
 atomic(path.join(dir,'index.html'),shell('历史日报 · 离线阅读',`<header><p class="eyebrow">PRIVATE DAILY ARCHIVE</p><h1>历史日报</h1><p>按日期保存，随时回来读。</p><p class="notice">双击本页或某一期的 HTML 文件即可阅读，不需要启动本地服务。文字版可用记事本或 Markdown 阅读器打开。${latest?'<br><a href="latest.html">打开最新一期</a> · <a href="latest.md">最新文字版</a>':''}</p></header><ul class="archive-list">${dates.map(date=>{const d=JSON.parse(fs.readFileSync(path.join(dir,date+'.json'),'utf8'));return `<li><strong>${date}</strong><a href="${date}.html">打开日报</a> · <a href="${date}.md">文字版</a><p class="meta">${d.items.length} 篇内容 · ${esc(d.items[0]?.title)}</p></li>`;}).join('')}</ul>`));return dates;
}
function archiveEdition(d,{dir=path.join(ROOT,'archive'),refresh=false}={}){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(d.editionDate)||!Array.isArray(d.items))throw Error('Invalid edition');
 fs.mkdirSync(dir,{recursive:true});const target=path.join(dir,d.editionDate+'.json');
 if(fs.existsSync(target)&&!refresh)return {date:d.editionDate,unchanged:true};
 const encoded=JSON.stringify(d,null,2)+'\n';
 if(fs.existsSync(target)){const prev=fs.readFileSync(target,'utf8');if(prev!==encoded){const revisions=path.join(dir,'revisions');fs.mkdirSync(revisions,{recursive:true});atomic(path.join(revisions,d.editionDate+'-'+createHash('sha256').update(prev).digest('hex').slice(0,12)+'.json'),prev);}}
 atomic(target,encoded);atomic(path.join(dir,d.editionDate+'.html'),renderHtml(d));atomic(path.join(dir,d.editionDate+'.md'),renderMarkdown(d));buildIndex(dir);return {date:d.editionDate,dir};
}
function mirrorArchive(destination='D:/Projects/ai-daily-reading-room') {
 const copy=(source,target)=>{fs.mkdirSync(target,{recursive:true});for(const entry of fs.readdirSync(source,{withFileTypes:true})){const src=path.join(source,entry.name),dst=path.join(target,entry.name);if(entry.isDirectory())copy(src,dst);else if(entry.isFile())fs.copyFileSync(src,dst);}};
 copy(path.join(ROOT,'archive'),destination);return destination;
}
module.exports={archiveEdition,renderHtml,renderMarkdown,mirrorArchive,buildIndex};
if(require.main===module){const args=process.argv.slice(2);const input=args.find(x=>!x.startsWith('--'))||path.join(ROOT,'data.json');const result=archiveEdition(JSON.parse(fs.readFileSync(path.resolve(input),'utf8')),{refresh:args.includes('--refresh')});buildIndex(path.join(ROOT,'archive'));console.log(JSON.stringify({...result,readingRoom:mirrorArchive()}));}
