const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {renderReadingRoom}=require('./reading-room.cjs');
const {archiveEdition,buildIndex}=require('./archive-edition.cjs');
const fixture={editionDate:'2026-11-12',items:[{id:'x',department:'ai',title:'</script><img src=x onerror=alert(1)>',brief:'A & B',summary:'Full',priority:'lead',sourceName:'Source',sourceUrl:'javascript:alert(1)'}],watchlist:[]};
test('交互信息台将资料作为安全 JSON 内嵌，不引入外部脚本样式或字体',()=>{
 const html=renderReadingRoom(fixture);const json=html.match(/<script type="application\/json" id="edition-data">([\s\S]*?)<\/script>/)[1];
 assert.equal(JSON.parse(json).items[0].title,fixture.items[0].title);assert.ok(!json.includes('<'));assert.ok(!/<script[^>]+src=|<link[^>]+stylesheet|@import|@font-face|<iframe/i.test(html));assert.equal((html.match(/<script\b/g)||[]).length,2);
 const http=renderReadingRoom(fixture,{archiveBase:'/archive/'});assert.ok(http.includes('href="/archive/2026-11-12.html"'));assert.ok(http.includes('href="/archive/index.html"'));
});
test('更新三版阅读入口时保留日期存档，最新文字版继续对应同一份资料',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'reading-room-'));archiveEdition(fixture,{dir});const before=fs.readFileSync(path.join(dir,'2026-11-12.html'),'utf8');buildIndex(dir);const latest=fs.readFileSync(path.join(dir,'latest.html'),'utf8');
 for(const style of ['ice','orbit','grove'])assert.ok(latest.includes('data-style-choice="'+style+'"'));assert.equal(fs.readFileSync(path.join(dir,'reading-room.html'),'utf8'),latest);assert.equal(fs.readFileSync(path.join(dir,'2026-11-12.html'),'utf8'),before);assert.equal(fs.readFileSync(path.join(dir,'latest.md'),'utf8'),fs.readFileSync(path.join(dir,'2026-11-12.md'),'utf8'));
});
