'use strict';
// Public, bounded reads only. Run on demand; no login, subscriptions or scheduling.
const fs=require('node:fs/promises');
const path=require('node:path');
const {compareSeries}=require('../pipeline.js');
const root=path.join(__dirname,'..'), file=path.join(root,'data.json'), lockPath=path.join(root,'.collection.lock');
const now=new Date(), end=now.getTime()/1000, retrievedAt=now.toISOString();
const jobs=[];
for(const [slug,asset] of [['aave','AAVE'],['pendle','PENDLE']]) {
 jobs.push({id:slug+'-tvl',name:asset+' TVL',asset,kind:'metric',url:'https://api.llama.fi/protocol/'+slug,select:d=>d.tvl.map(p=>[p.date,p.totalLiquidityUSD])});
 for(const [type,label] of [['dailyFees','手续费'],['dailyRevenue','协议收入']])jobs.push({id:slug+'-'+type,name:asset+' '+label,asset,kind:'metric',flow:true,url:'https://api.llama.fi/summary/fees/'+slug+'?dataType='+type,select:d=>d.totalDataChart});
}
jobs.push({id:'stablecoins',name:'稳定币供应市值（美元口径）',asset:'STABLECOINS',kind:'metric',url:'https://stablecoins.llama.fi/stablecoincharts/all',select:d=>d.map(p=>[p.date,typeof p.totalCirculatingUSD?.peggedUSD==='number'?p.totalCirculatingUSD.peggedUSD:null])});
for(const [repo,asset] of [['aave/aave-v4','AAVE'],['smartcontractkit/chainlink','LINK'],['anza-xyz/agave','SOL'],['pendle-finance/pendle-core-v2-public','PENDLE'],['Uniswap/v4-core','UNI'],['MystenLabs/sui','SUI'],['aptos-labs/aptos-core','APT'],['near/nearcore','NEAR']])jobs.push({id:'release-'+asset,asset,kind:'release',name:asset+' 版本发布',url:'https://api.github.com/repos/'+repo+'/releases?per_page=3'});
jobs.push({id:'snapshot-aave',asset:'AAVE',kind:'governance',name:'Aave Snapshot',url:'https://hub.snapshot.org/graphql',body:{query:'query { proposals(first: 5, skip: 0, where: {space_in: ["aave.eth"]}, orderBy: "created", orderDirection: desc) { id title state created start end link space { id name } } }'}});
async function main(){
 const lock=await fs.open(lockPath,'wx').catch(()=>{throw Error('已有采集任务，先检查 .collection.lock 对应任务，避免并发写入。');});
 try {
  const before=await fs.readFile(file,'utf8'),data=JSON.parse(before);
  // Preserve the published edition before replacing its collection snapshot.
  const archive = require('./archive-edition.cjs');
  archive.archiveEdition(data);
  archive.mirrorArchive();
  if(!data.sourcePlan)throw Error('Missing source plan');
  const previous=data.sourcePlan.collection||{},checks=[],metrics=[],events=[],evidence=[];
  async function run(j){try{
   const response=await fetch(j.url,{method:j.body?'POST':'GET',headers:{'User-Agent':'ai-daily-lite-public-research/1.0',Accept:'application/json',...(j.body?{'Content-Type':'application/json'}:{})},body:j.body?JSON.stringify(j.body):undefined,signal:AbortSignal.timeout(18000)});
   if(!response.ok)throw Error('HTTP '+response.status);
   const raw=await response.json(); if(raw.errors)throw Error('GraphQL query rejected');
   if(j.kind==='metric'){
    const points=j.select(raw);if(!Array.isArray(points))throw Error('指标结构不匹配');
    const result=compareSeries(points,end,j.flow);if(result.status!=='ok')throw Error('没有有效完整日数据');
    metrics.push({id:j.id,name:j.name,asset:j.asset,...result,url:j.url,retrievedAt,unit:'USD',source:'DefiLlama 聚合统计',comparisonLabel:j.flow?'7日总和环比':'较7日前',definition:j.id==='stablecoins'?'美元锚定稳定币流通市值，非全部币种枚数；价格偏离可能影响市值。':j.flow?'按平台协议口径，协议收入并不等于代币持有人收益。':'协议 TVL 美元值，受币价和资金流共同影响。'});
    evidence.push({id:j.id,url:j.url,retrievedAt,points:points.slice(-40),methodology:raw.methodology||null});
   } else if(j.kind==='release'){
    if(!Array.isArray(raw))throw Error('发布结构不匹配');
    const selected=raw.filter(x=>!x.draft&&x.published_at&&Date.parse(x.published_at)<=now.getTime()).slice(0,3);
    for(const x of selected)events.push({id:'github-'+x.id,eventKey:'github-'+x.id,asset:j.asset,kind:'代码发布',title:x.name||x.tag_name,date:x.published_at.slice(0,10),url:x.html_url,source:'GitHub 官方仓库',state:x.prerelease?'预发布':'仓库发布',note:'原始发布记录；版本变更内容仍需阅读原文，不能据此认定已部署主网。',retrievedAt});
    evidence.push({id:j.id,url:j.url,retrievedAt,records:selected.map(x=>({id:x.id,tag:x.tag_name,published_at:x.published_at,url:x.html_url,prerelease:x.prerelease}))});
   }else{
    if(!Array.isArray(raw.data?.proposals))throw Error('提案结构不匹配');
    for(const x of raw.data.proposals.filter(x=>x.created*1000<=now.getTime())) events.push({id:'snapshot-'+x.id,eventKey:'snapshot-'+x.id,asset:j.asset,kind:'治理提案',title:x.title,date:new Date(x.created*1000).toISOString().slice(0,10),url:'https://snapshot.box/#/s:'+x.space.id+'/proposal/'+x.id,source:'Snapshot · '+x.space.id,state:x.state,note:'提案状态来自 Snapshot；投票结束不等于提案通过，更不等于链上已执行。',retrievedAt});
    evidence.push({id:j.id,url:j.url,retrievedAt,records:raw.data.proposals});
   }
   const count=j.kind==='metric'?null:j.kind==='release'?raw.length:raw.data.proposals.length;
   checks.push({id:j.id,name:j.name,status:'ok',message:count===0?(j.kind==='governance'?'接口返回空列表，空间及迁移仍待核验；不代表没有治理活动':'接口返回空列表；不代表仓库没有提交或开发活动'):'本次读取成功',recordCount:count,url:j.url,retrievedAt});
  }catch(e){checks.push({id:j.id,name:j.name,status:'failed',message:e.message,url:j.url,retrievedAt});const old=(previous.metrics||[]).find(m=>m.id===j.id);if(old)metrics.push({...old,stale:true,lastAttemptFailed:true});}}
  for(let i=0;i<jobs.length;i+=3)await Promise.allSettled(jobs.slice(i,i+3).map(run));
  const seen=new Set();const unique=events.filter(e=>!seen.has(e.id)&&seen.add(e.id)).sort((a,b)=>b.date.localeCompare(a.date));
  const known=new Set((previous.events||[]).map(e=>e.id));for(const e of unique)e.changeStatus=previous.collectedAt?(known.has(e.id)?'已见记录':'本次新增记录'):'首次采集基线';
  metrics.sort((a,b)=>jobs.findIndex(j=>j.id===a.id)-jobs.findIndex(j=>j.id===b.id));
  checks.sort((a,b)=>jobs.findIndex(j=>j.id===a.id)-jobs.findIndex(j=>j.id===b.id));
  data.sourcePlan.collection={collectedAt:retrievedAt,status:'按需采集完成',metrics,events:unique,checks,limits:`仅采集 ${jobs.filter(j=>j.kind==='metric').length} 组 DefiLlama 指标、${jobs.filter(j=>j.kind==='release').length} 个仓库发布入口、${jobs.filter(j=>j.kind==='governance').length} 个 Snapshot 空间；SKY 治理与 ONDO 公告按需核验。首次记录不冒充当天新增，未接入定时任务。`};
  if(await fs.readFile(file,'utf8')!==before)throw Error('采集期间 data.json 已被修改，取消写入以保护其他编辑。');
  const tmp=path.join(root,'data.collecting.json');await fs.writeFile(tmp,JSON.stringify(data,null,2)+'\n');JSON.parse(await fs.readFile(tmp,'utf8'));await fs.rename(tmp,file);
  const dest=path.join(__dirname,'public-read-'+retrievedAt.replace(/[:.]/g,'-')+'.json');await fs.writeFile(dest,JSON.stringify({retrievedAt,checks,evidence},null,2));
  console.log(JSON.stringify({ok:checks.filter(c=>c.status==='ok').length,failed:checks.filter(c=>c.status==='failed'),metrics:metrics.length,events:unique.length,evidence:dest},null,2));
 }finally{await lock.close();await fs.unlink(lockPath);}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
