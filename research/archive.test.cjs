const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {archiveEdition,renderHtml,renderMarkdown}=require('./archive-edition.cjs');
const fixture={editionDate:'2026-10-08',notice:'Test',coverageNote:'Coverage',items:[{id:'x',department:'ai',title:'<script>alert(1)</script>',brief:'A & B',summary:'Full',whyItMatters:'Why',sourceName:'Source',sourceUrl:'javascript:alert(1)',publishedAt:'2026-10-07',checkedAt:'2026-10-08'}],watchlist:[]};
test('离线日报完整内嵌，不加载脚本、样式或数据文件，并转义来源文本',()=>{const h=renderHtml(fixture);assert.ok(h.includes('&lt;script&gt;'));assert.ok(h.includes('A &amp; B'));assert.ok(h.includes('Full'));assert.ok(!/<script|<link|<iframe|javascript:|fetch\(/i.test(h));});
test('归档默认不覆盖已存日期；明确修订时保留前版并刷新索引',()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'daily-archive-'));archiveEdition(fixture,{dir});const prior=fs.readFileSync(path.join(dir,'2026-10-08.json'),'utf8');const next={...fixture,notice:'Updated'};assert.equal(archiveEdition(next,{dir}).unchanged,true);assert.equal(fs.readFileSync(path.join(dir,'2026-10-08.json'),'utf8'),prior);archiveEdition(next,{dir,refresh:true});assert.equal(fs.readdirSync(path.join(dir,'revisions')).length,1);assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'2026-10-08.json'),'utf8')).notice,'Updated');assert.ok(fs.readFileSync(path.join(dir,'index.html'),'utf8').includes('2026-10-08.html'));});
test('日期不能被用来写到归档目录之外',()=>assert.throws(()=>archiveEdition({...fixture,editionDate:'../../bad'}),/Invalid edition/));
test('补读周报在同一文件保留完整摘要和原期文字，并保留原日期与安全链接边界',()=>{
 const weekly={...fixture,editionTitle:'补读周报',weekly:{periodLabel:'10 月 11—17 日',projects:[{asset:'UNI',domain:'DEX',status:'本期状态',next:'验证采用',url:'javascript:bad'}],metricsTimeline:[],metricsNote:'滚动窗口不能相减',agenda:[],priorEditions:[{date:'2026-10-04',items:[{...fixture.items[0],title:'历史条目 <script>',brief:'完整原期正文',summary:'完整原期摘要',publishedAt:'2026-09-29',checkedAt:'2026-10-04'}]}]}};
 const html=renderHtml(weekly),md=renderMarkdown(weekly);
 for(const text of ['补读周报','10 月 11—17 日','完整原期正文','完整原期摘要','2026-09-29','2026-10-04']){assert.ok(html.includes(text));assert.ok(md.includes(text));}
 assert.ok(md.includes('Full'));
 assert.ok(html.includes('&lt;script&gt;'));
 assert.ok(!/<script|<link|<iframe|javascript:|fetch\(/i.test(html));
});
