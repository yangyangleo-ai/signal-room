'use strict';
(() => {
  const canonical = raw => { try { const u=new URL(raw); u.hash=''; for(const key of [...u.searchParams.keys()]) if(/^utm_|^(ref|ref_src)$/i.test(key))u.searchParams.delete(key); return u.toString(); } catch { return raw; } };
  function prepareItems(items, plan={}) {
    const groups=new Map();
    for(const original of items) {
      if(['price-call','repost','no-new-information'].includes(original.contentType)) continue;
      const item={...original,assets:[...(original.assets||[])],sources:[...(original.sources||[{name:original.sourceName,url:original.sourceUrl}])]};
      const text=[item.title,item.brief,item.summary].join(' ');
      const cryptoCategory=/Web3|币圈|加密|链上/i.test(item.category||'');
      for(const [asset,re] of Object.entries({AAVE:/\baave\b/i,LINK:/\bchainlink\b/i,SOL:/\bsolana\b/i,PENDLE:/\bpendle\b/i,UNI:/\buniswap\b/i,SKY:/\bsky\s+(?:protocol|ecosystem)\b|sky\.money/i,SUI:/\bsui\s+(?:network|blockchain|foundation)\b/i,APT:/\baptos\b/i,ONDO:/\bondo\b/i,NEAR:/\bnear\s+(?:protocol|intents|foundation)\b|\bnearcore\b|near\.org/i})) {
        const ticker=cryptoCategory&&new RegExp('\\b'+asset+'\\b').test(text);
        if((re.test(text)||ticker)&&!item.assets.includes(asset))item.assets.push(asset);
      }
      item.evidenceLayer=item.evidenceLayer||'interpretation';
      const key=item.eventKey||canonical(item.sourceUrl);
      if(!groups.has(key)){groups.set(key,item);continue;}
      let current=groups.get(key);
      const allSources=[...current.sources,...item.sources];
      const assets=[...new Set([...current.assets,...item.assets])];
      if(current.evidenceLayer!=='primary'&&item.evidenceLayer==='primary')current={...item};
      current.sources=allSources.filter((s,i,a)=>a.findIndex(x=>canonical(x.url)===canonical(s.url))===i);
      current.assets=assets; groups.set(key,current);
    }
    const rank=i=>(i.assets.some(a=>(plan.confirmedHoldings||[]).includes(a))?100:i.assets.some(a=>(plan.watchAssets||[]).includes(a))?50:0)+(i.evidenceLayer==='primary'?20:i.evidenceLayer==='data'?10:0);
    return [...groups.values()].sort((a,b)=>rank(b)-rank(a));
  }
  function compareSeries(points, endDay, flow=false) {
    const DAY=86400, boundary=Math.floor(endDay/DAY)*DAY;
    const map=new Map();
    for(const p of points||[]) {const day=Math.floor(Number(p[0])/DAY)*DAY;const value=p[1]; if(Number.isFinite(day)&&typeof value==='number'&&Number.isFinite(value)&&value>=0&&day<boundary)map.set(day,value);}
    const days=[...map.keys()].sort((a,b)=>a-b); if(!days.length)return {status:'missing'};
    const latest=days.at(-1), value=map.get(latest), previous=map.get(latest-DAY);
    const pct=(a,b)=>a===undefined||b===undefined||b===0?null:(a-b)/b*100;
    const sum=(start,n)=>{const a=Array.from({length:n},(_,i)=>map.get(start-i*DAY));return a.every(x=>x!==undefined)?a.reduce((s,x)=>s+x,0):undefined;};
    const week=flow?sum(latest,7):value, previousWeek=flow?sum(latest-7*DAY,7):map.get(latest-7*DAY);
    return {status:'ok',sourceAsOf:new Date(latest*1000).toISOString().slice(0,10),value,previous:previous??null,dayChange:pct(value,previous),weekValue:week??null,previousWeek:previousWeek??null,weekChange:pct(week,previousWeek),method:flow?'连续完整 7 日总和 / 前 7 日总和':'同口径日快照 / 7 日前快照',stale:boundary-latest>3*DAY};
  }
  const api={canonical,prepareItems,compareSeries};
  if(typeof module!=='undefined')module.exports=api;
  if(typeof window!=='undefined')window.DailyPipeline=api;
})();

if (typeof window !== 'undefined') window.renderSourcePlan = data => {
  const root=document.getElementById('source-plan'),plan=data.sourcePlan;
  if(!root||!plan)return;
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  const link=(label,url)=>{const a=el('a','',label+' ↗');try{const u=new URL(url);if(!['https:','http:'].includes(u.protocol)||u.username||u.password)return el('span','',label);}catch{return el('span','',label);}a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;};
  const money=v=>v===null?'缺少可比数据':new Intl.NumberFormat('zh-CN',{style:'currency',currency:'USD',notation:'compact',maximumFractionDigits:2}).format(v);
  const pct=v=>v===null?'不可比':(v>0?'+':'')+v.toFixed(2)+'%';
  const when=s=>s?new Date(s).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'尚未采集';
  root.replaceChildren();
  const head=el('div','desk-heading');head.append(el('p','watch-kicker','从源头到判断'),el('h2','','先看变化，再读解读。'),el('p','',plan.mode));root.append(head);
  const priorities=el('div','desk-priorities');priorities.append(el('strong','','优先读这五类'),el('p','','治理与代码动态 / 收入与费用周变化 / 解锁日程 / 安全事件 / 新研究报告'));root.append(priorities);
  root.append(el('p','desk-watch','关注标的：'+plan.watchAssets.join(' · ')+'　｜　实际持仓尚未确认，按关注处理'));
  const col=plan.collection||{},checks=col.checks||[];
  const status=el('p','desk-status',`采集时间：${when(col.collectedAt)}（北京时间） · ${checks.filter(c=>c.status==='ok').length}/${checks.length} 个公开接口读取成功`);root.append(status);
  const metricDetails=el('details','desk-details');metricDetails.open=true;metricDetails.append(el('summary','','本轮数据变化 · 聚合统计'));
  metricDetails.append(el('p','desk-note','数据以来源日期为准；日变化对比上一完整日，周变化按各指标下方口径。前值缺失、零基数或过期数据不会冒充当前变化。'));
  const grid=el('div','metric-grid');
  for(const m of col.metrics||[]){
    const stale=m.stale||Date.now()-Date.parse(m.sourceAsOf+'T00:00:00Z')>4*86400000;
    if(!stale&&m.dayChange===0&&m.weekChange===0)continue;
    const row=el('article','metric-row');row.append(el('p','metric-label',m.name),el('strong','metric-value',money(m.value)));
    row.append(el('p','',`${stale?'历史样本 · ':''}日 ${pct(m.dayChange)} / ${m.comparisonLabel} ${pct(m.weekChange)}`));
    row.append(el('p','desk-note',`${m.sourceAsOf}（UTC 完整日） · ${m.method}`));
    if(m.weekValue!==null&&m.previousWeek!==null)row.append(el('p','desk-note',`${money(m.previousWeek)} → ${money(m.weekValue)}`));
    if(stale||m.lastAttemptFailed)row.append(el('p','access-warning',m.lastAttemptFailed?'本次读取失败，保留旧快照；不作为当前信号。':'来源数据已过期，仅保留历史比较。'));
    row.append(el('p','desk-note',m.definition),link('DefiLlama 原始数据',m.url));grid.append(row);
  }
  if(!grid.children.length)grid.append(el('p','','本轮没有可展示的变化；请查看采集覆盖，不能据此推断市场没有变化。'));
  metricDetails.append(grid);root.append(metricDetails);
  const candidates=el('details','desk-details');candidates.append(el('summary','',`治理与版本记录 · ${(col.events||[]).length} 条原始候选`));
  candidates.append(el('p','desk-note','首次采集建立基线；这里保留来源标题，不代表已读完发布说明或已判定为今日新闻。'));
  for(const e of col.events||[]){const r=el('article','raw-event');r.append(el('span','entry-meta',`${e.date} · ${e.asset} · ${e.kind} · ${e.state} · ${e.changeStatus}`),link(e.title,e.url),el('p','desk-note',e.note));candidates.append(r);}
  if(!col.events?.length)candidates.append(el('p','','本轮尚无可用记录；查看下方失败与覆盖情况。'));root.append(candidates);
  const catalog=el('details','desk-details');catalog.append(el('summary','',`栏目与信源入口 · ${plan.channels.length} 个栏目`));
  const tabs=el('div','desk-tabs');const rows=el('div','channel-list');
  function draw(domain){rows.replaceChildren();for(const c of plan.channels.filter(c=>!domain||c.domain===domain)){
    const row=el('article','channel-row');row.append(el('span','entry-meta',`${c.domain} · ${c.tier===1?'重点':'背景 / 发现'}`),el('h3','',c.title),el('p','',c.question));
    const links=el('div','channel-links');for(const l of c.links)links.append(link(l.label,l.url));row.append(links,el('p','channel-access',c.access),el('p','desk-note',c.rule));rows.append(row);
  }}
  for(const [value,title] of [['','全部栏目'],['Web3','币圈 / Web3'],['AI','AI']]){const b=el('button','',title);b.type='button';b.setAttribute('aria-pressed',String(value===''));b.onclick=()=>{tabs.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));draw(value);};tabs.append(b);}catalog.append(tabs,rows);draw('');root.append(catalog);
  const policy=el('details','desk-details');policy.append(el('summary','','筛选规则与本次覆盖'));
  const rules=el('ul');for(const r of plan.rules)rules.append(el('li','',r));policy.append(rules);
  const names=new Map(data.watchlist.map(s=>[s.id,s.name]));policy.append(el('p','', '优先解读池：'+plan.coreInterpretationIds.map(id=>names.get(id)).join('、')+'。其他人物保留档案，按事件选读。'));
  policy.append(el('p','desk-note',col.limits||'尚未采集；登记入口并不代表已经接通。'));
  for(const c of checks){const p=el('p',c.status==='failed'?'access-warning':'desk-note',`${c.name}：${c.status==='ok'?'读取成功':'读取失败'} · ${c.message}　`);p.append(link('接口',c.url));policy.append(p);}root.append(policy);
};
