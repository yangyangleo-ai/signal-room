const test = require('node:test');
const assert = require('node:assert/strict');
const {itemDesk, sourceDesk, recentViews, select} = require('../edition.js');
// Classification examples stay fixed when the daily edition is refreshed.
const data = require('./data-before-2026-10-07.json');
test('AI/Web3交叉新闻沿用编辑分类，宏观来源从Web3拆出，支持显式分类', () => {
  assert.equal(itemDesk(data.items.find(i => i.id === 'zkapi-20261001')), 'web3');
  assert.equal(itemDesk({category:'GPT 更新', title:'GPT Sol'}), 'ai');
  assert.equal(sourceDesk(data.watchlist.find(s => s.id === 'crypto-data-1')), 'macro');
  assert.equal(sourceDesk(data.watchlist.find(s => s.id === 'infra-fed')), 'macro');
  assert.equal(itemDesk({category:'其他',department:'macro'}), 'macro');
});
test('观点只出现在所属分类，公告上下文不能当作个人发言', () => {
  const ai = select(data,data.items,'ai');
  assert.ok(ai.voices.some(v => v.source.name === 'Sam Altman' && v.recent.evidence === 'secondary'));
  assert.ok(ai.voices.every(v => v.source.domain === 'AI'));
  assert.ok(!recentViews(data.watchlist.find(s => s.id === 'ai-official-6')).some(v => v.evidence === 'context'));
  assert.equal(select(data,data.items,'macro').news.length,0);
});
test('数据机构的研究解读会收录，已作为新闻的同篇通讯不重复', () => {
  const web3 = select(data,data.items,'web3');
  assert.ok(web3.voices.some(v=>v.source.name === 'Token Terminal'));
  assert.ok(web3.voices.some(v=>v.source.name === 'Santiment'));
  assert.ok(!web3.voices.some(v=>v.source.name === 'Bitcoin Optech'));
});
test('事实筛选排除人物解读，搜索覆盖人物及历史记录而不伪造近期观点', () => {
  assert.equal(select(data,data.items,'ai','','primary').voices.length,0);
  const sam = select(data,data.items,'ai','Sam Altman');
  assert.ok(sam.voices.some(v=>v.source.id === 'ai-official-6'));
  const lyn = select(data,data.items,'macro','Lyn Alden');
  assert.equal(lyn.voices.length,0);
  assert.equal(lyn.sources.length,1);
  assert.equal(select(data,data.items,'ai','没有这个关键词zx891').sources.length,0);
});
