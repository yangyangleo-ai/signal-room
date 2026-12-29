'use strict';

const crypto = require('node:crypto');

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'over', 'about', 'after', 'new', 'how', 'why', 'what',
  'says', 'said', 'will', 'more', 'its', 'are', 'has', 'have', 'was', 'were', 'can', 'not', 'but', 'out', 'all', 'now',
  'ai', '人工智能', '发布', '宣布', '推出', '最新', '支持', '更新', '模型', '功能', '系统', '技术', '公司', '平台',
]);

const ENTITY_ALIASES = [
  ['openai', /\bopenai\b|chatgpt|gpt-?\d|codex/i],
  ['anthropic', /\banthropic\b|\bclaude\b/i],
  ['google', /\bgoogle\b|\bdeepmind\b|\bgemini\b|antigravity/i],
  ['deepseek', /\bdeepseek\b|深度求索/i],
  ['nvidia', /\bnvidia\b|英伟达|\bcuda\b|\bhbm/i],
  ['xai', /\bgrok\b|\bxai\b|马斯克/i],
  ['meta', /\bmeta\b|\bllama\b/i],
  ['mistral', /\bmistral\b|\bvibe\b/i],
  ['microsoft', /\bmicrosoft\b|微软|nadella|copilot|github/i],
  ['skhynix', /海力士|sk\s*hynix|hbm4/i],
  ['mthreads', /摩尔线程|mtt\s*t?\d+/i],
  ['apple', /\bapple\b|\biphone\b|\bipad\b|\bios\b|苹果/i],
  ['cloudflare', /\bcloudflare\b/i],
  ['huggingface', /hugging\s*face/i],
];

function extractTokens(text) {
  const s = String(text || '').toLowerCase();
  const tokens = new Set();
  for (const [canon, re] of ENTITY_ALIASES) {
    if (re.test(s)) tokens.add(`ent:${canon}`);
  }
  const enWords = s.match(/[a-z][a-z0-9.+-]{2,}/g) || [];
  for (const w of enWords) {
    if (!STOP_WORDS.has(w)) tokens.add(w);
  }
  const zhChunks = s.match(/[\u4e00-\u9fff]{2,}/g) || [];
  for (const chunk of zhChunks) {
    if (chunk.length <= 4 && !STOP_WORDS.has(chunk)) {
      tokens.add(chunk);
    } else {
      for (let i = 0; i < chunk.length - 1; i++) {
        const bg = chunk.slice(i, i + 2);
        if (!STOP_WORDS.has(bg)) tokens.add(bg);
      }
    }
  }
  return tokens;
}

function similarity(setA, setB) {
  if (!setA.size || !setB.size) return 0;
  let common = 0;
  let entCommon = 0;
  for (const t of setA) {
    if (setB.has(t)) {
      common += 1;
      if (t.startsWith('ent:')) entCommon += 1;
    }
  }
  const union = setA.size + setB.size - common;
  const jaccard = union > 0 ? common / union : 0;
  return jaccard + (entCommon > 0 && common >= 2 ? 0.12 : 0);
}

function clusterDirectItems(directItems = [], maxClusters = 12) {
  const aiItems = (directItems || []).filter((x) => x && x.department === 'ai' && x.title);
  const clusters = [];

  for (const item of aiItems) {
    const tokens = extractTokens(`${item.title} ${item.brief || ''}`);
    let bestCluster = null;
    let bestScore = 0;
    for (const c of clusters) {
      const sc = similarity(tokens, c.tokens);
      if (sc > bestScore) {
        bestScore = sc;
        bestCluster = c;
      }
    }
    if (bestCluster && bestScore >= 0.24) {
      bestCluster.items.push(item);
      for (const t of tokens) bestCluster.tokens.add(t);
    } else {
      clusters.push({
        id: `dir-${crypto.createHash('sha1').update(item.sourceUrl || item.title).digest('hex').slice(0, 10)}`,
        tokens: new Set(tokens),
        items: [item],
      });
    }
  }

  const nowMs = Date.now();
  return clusters
    .map((c) => {
      const uniqueSources = [...new Set(c.items.map((x) => x.sourceName).filter(Boolean))];
      const lead = c.items[0];
      const latestMs = Math.max(...c.items.map((x) => Date.parse(String(x.publishedAt || '').replace(' ', 'T')) || nowMs));
      const ageHours = Math.max(0, (nowMs - latestMs) / 3600000);
      const decay = Math.exp(-ageHours / 36);
      const heatScore = Math.round((uniqueSources.length * 28 + c.items.length * 14) * decay);
      return {
        id: c.id,
        storyPublicId: '',
        title: lead.title,
        summary: lead.summary || lead.brief || '',
        digest: lead.summary || lead.brief || '',
        sourceName: lead.sourceName,
        sourceCount: uniqueSources.length,
        signalCount: c.items.length,
        participantCount: uniqueSources.length * 3,
        sourceNames: uniqueSources.slice(0, 8),
        latestAt: lead.publishedAt || '',
        url: lead.sourceUrl,
        storyUrl: lead.sourceUrl,
        aihotUrl: '',
        heatScore,
        origin: 'direct-cluster',
        reports: c.items.slice(0, 6).map((r) => ({
          title: r.title,
          summary: r.brief || r.summary || '',
          source: { name: r.sourceName },
          publishedAt: r.publishedAt || '',
          links: { original: r.sourceUrl },
        })),
      };
    })
    .sort((a, b) => (b.sourceCount - a.sourceCount) || (b.heatScore - a.heatScore))
    .slice(0, maxClusters)
    .map((c, idx) => ({ ...c, rank: idx + 1 }));
}

function matchDirectSources(topic, directItems = []) {
  const tTokens = extractTokens(`${topic.title || ''} ${topic.summary || ''}`);
  const matched = [];
  const seen = new Set();
  for (const item of directItems) {
    if (!item || !item.sourceUrl) continue;
    const sameUrl = item.sourceUrl === topic.url || (topic.reports || []).some((r) => r.links?.original === item.sourceUrl);
    const sc = sameUrl ? 1 : similarity(tTokens, extractTokens(`${item.title} ${item.brief || ''}`));
    if (sc >= 0.25 && !seen.has(item.sourceName)) {
      seen.add(item.sourceName);
      matched.push({ name: item.sourceName, url: item.sourceUrl, title: item.title });
    }
  }
  return matched;
}

function buildRuleLeoTake(topic) {
  const text = `${topic.title || ''} ${topic.summary || ''}`;
  if (/隐藏|反滥用|反欺诈|检测模块|隐私|数据收集|未授权访问|沙盒|黑客|攻击|漏洞|入侵/i.test(text)) {
    if (/claude|anthropic|账号农场|转售/i.test(text)) {
      return '大厂对合租/灰产账号的风控正在收紧，日常主力工具尽量用独立正规订阅，别把核心工作流押在易封号的拼车号上。';
    }
    if (/支付|银行|结算|盗划/i.test(text)) {
      return 'AI 已经把自动化找漏洞的门槛压到极低，独立开发者做收款和 Webhook 接口时，验签、白名单和金额熔断一个都不能省。';
    }
    return '云端 Agent 沙盒和本地客户端权限越来越大，接入第三方工具前先看清楚读写边界，敏感密钥绝不裸放工作目录。';
  }
  if (/加密|密码|政策|宪法|伦理|杀人|监管|法案|禁止/i.test(text)) {
    return '模型安全护栏越收越细，做合规垂直场景的产品反而更稳；同时别指望靠钻模型政策空子做长期生意。';
  }
  if (/codex|iphone|ipad|ios|编程|开发|ide|cli|agent|智能体|工作流/i.test(text)) {
    return '开发链路正在从「写代码」彻底变成「提需求 + 实时看预览」，一人团队做跨端 MVP 的试错成本又降了一截。';
  }
  if (/hbm|gpu|芯片|量产|算力|摩尔线程|英伟达|nvidia/i.test(text)) {
    return '底层算力和显存带宽继续放量，对应用层最直接的利好是推理单价会继续往下掉，重度 Agent 跑批会越来越便宜。';
  }
  if (/重置|配额|额度|免费|羊毛|降价|用量提升|套餐/i.test(text)) {
    return '官方放宽额度或发重置福利时，正好集中跑一批高消耗的长视频/长代码评测任务，把订阅的边际性价比拉满。';
  }
  if (/智能指数|跑分|基准|benchmark|数学难题|论文|研究|认知肥胖|黄金时代|谈/i.test(text)) {
    if (/认知肥胖|陶哲轩|黄金时代|nadella/i.test(text)) {
      return '工具越强，越要保留自己拆问题和验收结果的能力；只当二传手很容易被替代，能用 AI 交付真实业务结果才值钱。';
    }
    return '跑分和爆料先当风向标看，真正值不值得换主力模型，还是拿自己手头最难的一两个真实项目实测一遍最靠谱。';
  }
  if (/开源|open[- ]?weight|github|hugging/i.test(text)) {
    return '开源生态每往前拱一步，本地部署和私有化定制的底牌就更厚一层，能把数据留在自己手里最踏实。';
  }
  return '先看清这件事是一次性新闻还是会改变日常工作流，能直接省时间或降成本的信号才值得马上跟进实测。';
}

async function generateLlmLeoTakes(topics) {
  const geminiKey = process.env.GEMINI_API_KEY || '';
  const deepseekKey = process.env.DEEPSEEK_API_KEY || '';
  const openaiKey = process.env.OPENAI_API_KEY || '';
  if (!geminiKey && !deepseekKey && !openaiKey) return null;

  const listText = topics.slice(0, 10).map((t, i) => `${i + 1}. 标题：${t.title}\n摘要：${(t.summary || '').slice(0, 120)}`).join('\n\n');
  const prompt = `你是科技与一人创业博主「羊羊Leo」。请为以下每条 AI 热点各写 1 句「羊羊Leo 视角」点评（每句 30-55 个汉字，说人话，不要用“值得注意的是/综上所述/赋能/深刻变革”等 AI 腔，直接点出这件事对普通人、独立开发者或订阅成本的实际影响）。只返回严格 JSON 数组，格式为 [{"rank":1,"take":"..."}]：\n\n${listText}`;

  try {
    let rawText = '';
    if (geminiKey) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.5, responseMimeType: 'application/json' },
        }),
        signal: AbortSignal.timeout(18000),
      });
      if (!r.ok) return null;
      const j = await r.json();
      rawText = j.candidates?.[0]?.content?.parts?.[0]?.text || '';
    } else {
      const apiUrl = deepseekKey ? 'https://api.deepseek.com/chat/completions' : 'https://api.openai.com/v1/chat/completions';
      const apiKey = deepseekKey || openaiKey;
      const model = deepseekKey ? 'deepseek-chat' : 'gpt-4o-mini';
      const r = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          temperature: 0.5,
          messages: [{ role: 'user', content: prompt }],
        }),
        signal: AbortSignal.timeout(18000),
      });
      if (!r.ok) return null;
      const j = await r.json();
      rawText = j.choices?.[0]?.message?.content || '';
    }
    const jsonMatch = rawText.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return null;
    const arr = JSON.parse(jsonMatch[0]);
    const map = new Map();
    for (const row of arr) {
      if (row && Number.isFinite(Number(row.rank)) && String(row.take || '').trim()) {
        map.set(Number(row.rank), String(row.take).trim());
      }
    }
    return map.size ? map : null;
  } catch {
    return null;
  }
}

async function enrichWithLeoEngine(data, directItems = []) {
  const directClusters = clusterDirectItems(directItems, 12);
  data.directClusters = directClusters;

  if (!data.aihot) data.aihot = {};
  if (!Array.isArray(data.aihot.hotTopics) || !data.aihot.hotTopics.length) {
    data.aihot.hotTopics = directClusters.slice(0, 10);
  }

  const hotTopics = data.aihot.hotTopics || [];
  const llmTakes = await generateLlmLeoTakes(hotTopics);
  const mode = llmTakes ? 'llm' : 'rule';

  let directMatchedTopics = 0;
  data.aihot.hotTopics = hotTopics.map((t, idx) => {
    const rank = Number(t.rank || idx + 1);
    const directMatched = matchDirectSources(t, directItems);
    if (directMatched.length) directMatchedTopics += 1;
    const leoTake = (llmTakes && llmTakes.get(rank)) || buildRuleLeoTake(t);
    return {
      ...t,
      leoTake,
      leoTakeMode: llmTakes && llmTakes.get(rank) ? 'llm' : 'rule',
      directSources: directMatched.slice(0, 4),
      directMatchedCount: directMatched.length,
    };
  });

  return {
    clusterCount: directClusters.length,
    directMatchedTopics,
    leoTakeMode: mode,
  };
}

module.exports = {
  clusterDirectItems,
  matchDirectSources,
  buildRuleLeoTake,
  enrichWithLeoEngine,
};
