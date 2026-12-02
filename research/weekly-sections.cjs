'use strict';
// Render saved evidence only; this module performs no network or model calls.
const esc = x => String(x ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safe = raw => {try {const u=new URL(raw);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}};
const ref = (name,raw) => {const u=safe(raw);return u?`<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(name)}</a>`:esc(name);};
function renderTrialsHtml(w) {
 const trials=w.tryNow||[];if(!trials.length)return '';
 return `<section class="desk ai" id="try-now"><h2>这周可以怎么用 · 可复制的任务</h2><p class="meta">以下是应用建议，未替你开通服务、连接账号或执行这些任务。先看每项条件；功能存在不代表账号已经开放。</p>${trials.map(t=>`<article class="news"><h3>${esc(t.title)}</h3><p><b>从哪里开始：</b>${esc(t.entry)}</p><p class="meta">${esc(t.eligibility)}</p><div class="analysis"><p><b>复制这段：</b></p><pre style="white-space:pre-wrap;overflow-wrap:anywhere;font:inherit">${esc(t.prompt)}</pre></div><p><b>看什么结果：</b>${esc(t.expected)}</p><p class="meta">${esc(t.cost)}</p>${ref('功能依据',t.url)}</article>`).join('')}</section>`;
}
function renderWeeklyHtml(d) {
 const w=d.weekly;if(!w)return '';
 const projects=`<section class="desk web3" id="watch-summary"><h2>十个关注项目 · 一次看全</h2><p class="meta">关注不代表持仓；日期和状态按下表记录。</p><table><thead><tr><th>项目</th><th>变化与状态</th><th>接下来验证什么</th></tr></thead><tbody>${w.projects.map(p=>`<tr><td><b>${esc(p.asset)}</b><br>${esc(p.domain)}</td><td>${esc(p.status)}<br>${ref('原始资料',p.url)}</td><td>${esc(p.next)}</td></tr>`).join('')}</tbody></table></section>`;
 const timeline=`<section class="desk web3"><h2>费用变化 · 把前后几期连起来</h2><p class="meta">每一行都是当期保存的统计口径；不同日期代表不同滚动窗口，不能相减当成两天业务增长。</p><table><thead><tr><th>数据日</th><th>AAVE 手续费周变化</th><th>PENDLE 手续费周变化</th></tr></thead><tbody>${w.metricsTimeline.map(r=>`<tr><td>${esc(r.date)}</td><td>${esc(r.aave)}</td><td>${esc(r.pendle)}</td></tr>`).join('')}</tbody></table><p>${esc(w.metricsNote)}</p></section>`;
 const agenda=`<section class="desk macro"><h2>接下来留意</h2>${w.agenda.map(a=>`<p><b>${esc(a.date)}</b> · ${esc(a.event)} ${ref('依据',a.url)}</p>`).join('')}<p class="meta">日程是观察点，不表示已发生，也未创建定时任务。</p></section>`;
 const originals=`<section class="desk" id="prior-editions"><h2>完整补读 · ${w.priorEditions.length} 期原始存档</h2><p class="warning">以下保留原期文字、原发布日期与原核验日期，包含更早背景和已过日程。它们不是本期新增；状态与本期正文冲突时，以本期已说明的最新证据为准。</p>${w.priorEditions.map(p=>`<details><summary>${esc(p.date)} · ${p.items.length} 条原始内容</summary>${p.items.map(n=>`<article class="news"><h3>${esc(n.title)}</h3><p class="meta">原发布日期 ${esc(n.publishedAt||'未注明')} · 原核验 ${esc(n.checkedAt||p.date)} · 历史存档</p><p>${esc(n.brief)}</p><p>${esc(n.summary)}</p>${n.whyItMatters?`<p><b>当期编辑判断：</b>${esc(n.whyItMatters)}</p>`:''}${ref(n.sourceName,n.sourceUrl)}</article>`).join('')}</details>`).join('')}</section>`;
 return renderTrialsHtml(w)+projects+timeline+agenda+originals;
}
function renderWeeklyMarkdown(d) {
 const w=d.weekly;if(!w)return '';
 const lines=[];
 if(w.tryNow?.length){lines.push('','## 这周可以怎么用 · 可复制的任务','','以下是应用建议，未替你开通服务、连接账号或执行这些任务。先看每项条件。','');for(const t of w.tryNow)lines.push(`### ${t.title}`,'',`从哪里开始：${t.entry}`,'',`条件：${t.eligibility}`,'','```text',t.prompt,'```','',`预期结果：${t.expected}`,'',`用量：${t.cost}`,'',`[功能依据](${safe(t.url)||''})`,'');}
 lines.push('','## 十个关注项目 · 一次看全','','关注不代表持仓；日期和状态按下表记录。','','| 项目 | 变化与状态 | 后续验证 |','| --- | --- | --- |');
 const cell=s=>String(s??'').replace(/\|/g,'\\|').replace(/\r?\n/g,' ');
 for(const p of w.projects)lines.push(`| ${cell(p.asset)} · ${cell(p.domain)} | ${cell(p.status)} [原文](${safe(p.url)||''}) | ${cell(p.next)} |`);
 lines.push('','## 费用变化 · 把前后几期连起来','','每行对应不同滚动窗口，不相减当成两天业务增长。','','| 数据日 | AAVE 手续费周变化 | PENDLE 手续费周变化 |','| --- | --- | --- |');
 for(const r of w.metricsTimeline)lines.push(`| ${r.date} | ${r.aave} | ${r.pendle} |`);
 lines.push('',w.metricsNote,'','## 接下来留意','');
 for(const a of w.agenda)lines.push(`- **${a.date}**：${a.event} [依据](${safe(a.url)||''})`);
 lines.push('','以上为观察日程，未创建定时任务。','','## 完整补读 · 原始存档','','以下保留原期文字、原发布日期与原核验日期，包含更早背景和已过日程。它们不是本期新增；状态与本期正文冲突时，以本期已说明的最新证据为准。','');
 for(const p of w.priorEditions){lines.push(`### ${p.date} · ${p.items.length} 条原始内容`,'');for(const n of p.items)lines.push(`#### ${n.title}`,'',`原发布日期 ${n.publishedAt||'未注明'} · 原核验 ${n.checkedAt||p.date} · 历史存档`,'',n.brief,'',n.summary||'',...(n.whyItMatters?['',`**当期编辑判断：** ${n.whyItMatters}`]:[]),'',`[${n.sourceName}](${safe(n.sourceUrl)||''})`,'');}
 return lines.join('\n');
}
module.exports={renderWeeklyHtml,renderWeeklyMarkdown};
