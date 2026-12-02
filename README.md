# Signal Room · 羊羊Leo的资讯中心

> 世界每天都有新动静，你想看的，只有几条。

一套**零第三方依赖（纯 Node.js）**、支持**桌面端 + 手机端响应式**、**6 套外观主题**、**定时自动同步**且可**一键更换品牌与订阅源**的个人资讯中心开源项目。

设计灵感与 AI 开放流参考自 [KKKKhazix/AIHOT](https://github.com/KKKKhazix/AIHOT)（MIT License），在此基础上增加了 **宏观经济一手源**、**Web3 链上指标**、**热点榜真实配图/摘要/头像富化**、**周报按「第几周 + 起止日期」标注**、**6 套主题切换** 以及 **可脱离第三方聚合站独立运行的直连 RSS/API 采集底座**。

## 核心特性

- **15 个频道全覆盖**：精选、全部 AI 动态、热点榜（含真实配图 + AI 小文案 + 多源头像 + 热度说明）、AI 日报/周报/月报（周报清晰标注第几周与起止日期）、主题、宏观经济、Web3 链上（DefiLlama + GitHub Releases + Snapshot）、收藏、模型榜（含缓存命中估算）、重置监控月历、Token 羊毛、Agent 接入、关于、更新日志、反馈。
- **桌面 + 移动端双端适配**：桌面端 228px 侧栏 + 1480px 宽屏画布；移动端顶部切换栏 + 底部 5-Tab 导航栏 + 本期目录/往期底部抽屉。
- **6 套视觉主题**：暗色（默认）、浅色、紫夜、深空玻璃（Vision Dark）、新粗野（Neo-Brutalism）、赛博霓虹（Cyber Synthwave）。
- **零依赖自动同步**：内置 `server.js` 后台每 20 分钟自动同步 + 前端顶部「有新动态，点击刷新」无感提示。
- **可独立运行**：在 `sources.config.json` 中内置美联储、欧洲央行、CNBC、OpenAI、Google AI、Hugging Face、Simon Willison 等直连一手源；即使关闭 `aihot` 上游，也能独立持续运转。

## 快速开始（本地运行）

需要 **Node.js 20+**，无需安装任何 `npm` 依赖包：

```bash
git clone https://github.com/yangyangleo-ai/signal-room.git
cd signal-room
node server.js
```

浏览器打开 `http://127.0.0.1:4317` 即可使用（服务会自动每 20 分钟后台刷新数据）。

手动全量同步（AI + 宏观 + Web3）：

```bash
node research/sync-all.cjs
```

构建纯静态站点（输出到 `dist/`）：

```bash
node research/build-static.cjs
```

运行自动化测试：

```bash
node --test research/reading-room.test.cjs research/pipeline.test.cjs research/edition.test.cjs
```

## 一键换肤 / 更换个人品牌与信源

编辑根目录的 [`sources.config.json`](./sources.config.json)：

```json
{
  "brand": {
    "name": "羊羊Leo的资讯中心",
    "accentWord": "Leo",
    "shortName": "羊羊Leo资讯",
    "tagline": "羊羊LEO的资讯中心 · AIHOT 开放流",
    "repoUrl": "https://github.com/yangyangleo-ai/signal-room"
  },
  "autoSync": {
    "enabled": true,
    "intervalMinutes": 20
  },
  "upstream": {
    "aihot": { "enabled": true },
    "web3Public": { "enabled": true }
  }
}
```

- **改成你自己的名字**：修改 `brand.name`、`brand.accentWord`、`brand.shortName` 后刷新即可生效。
- **增删订阅源**：在 `directFeeds` 数组中添加任意 RSS 2.0 / Atom 地址。
- **完全脱离 AIHOT 独立运行**：将 `upstream.aihot.enabled` 设为 `false`，系统自动切入 `independent` 模式，仅使用你配置的一手源与 DefiLlama/GitHub 数据。

## 24 小时免费在线部署（GitHub Pages 自动更新）

仓库已内置 [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml)：

1. Fork 或推送本仓库到你的 GitHub；
2. 进入仓库 **Settings → Pages → Build and deployment → Source**，选择 **`GitHub Actions`**；
3. GitHub 会每 30 分钟自动抓取最新资讯、构建静态页面并发布到 `https://<你的用户名>.github.io/signal-room/`；
4. 后续购买独立域名后，在 Pages 设置或 Cloudflare Pages 中绑定自定义域名即可免费开启 HTTPS。

## 开源致谢与协议

- 界面交互范式与开放流接口致谢：[KKKKhazix/AIHOT](https://github.com/KKKKhazix/AIHOT)（MIT License）。
- 本项目采用 [MIT License](./LICENSE) 开源，欢迎 Fork 打造属于你自己的私人资讯中心。
