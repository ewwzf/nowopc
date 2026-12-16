# 更新日志 · Changelog

本项目的重要变更都记录在这里。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

> 早期版本（1.0 – 1.3.4）属于内部快速迭代，未逐条记录，此处从 1.3.5 起保留。

## [Unreleased] — 开源版

### Changed

- **移除全部授权校验**：桌面端与 Android 端不再有激活码、设备绑定、试用期与远程授权校验；首次打开只需设置本机访问密码
- **许可证改为 GNU AGPL-3.0**：`LICENSE` 换成 AGPL-3.0 全文，`package.json` 改为 `AGPL-3.0-only`，客户端「开源与许可」弹窗与官网 8 个页面全部同步为 AGPL 表述
- **热更新默认关闭**：`updater.js` 的 `DEFAULT_MANIFEST_URL` 置空，避免 fork 后被上游覆盖；需要时用 `NOWOPC_UPDATE_URL` 启用
- **官网去授权化**：删除「领取体验码」弹窗与相关逻辑，`assets/site.js` 改为读取静态 `/site-config.json`；导航与页脚「授权」改为「开源」
- **凭据保险箱**保持原加密方案不变（PBKDF2-SHA256 210,000 次 + AES-256-GCM）

### Added

- 开源材料：`LICENSE`（AGPL-3.0）、`README.md` / `README.en.md`、`CONTRIBUTING.md`、`CODE_OF_CONDUCT.md`、`SECURITY.md`、`CHANGELOG.md`、`.gitignore`
- 文档：`docs/ARCHITECTURE.md`、`docs/DESIGN.md`、`docs/FAQ.md` 与 `docs/screenshots/`
- GitHub 工程化：Issue / PR 模板、CI 工作流（`node scripts/check.mjs`）、Dependabot

### Removed

- 授权服务端、部署脚本、激活码清单、构建产物与私有备份（均不进入公开仓库）

## [1.4.0] — 2026-12-13

### Added

- **AI 管理**：按模型记录 API 用量、预算与花费，支持 OpenAI、Anthropic、OpenRouter、DeepSeek 的用量与成本同步
- 本机 AI 用量同步服务（`nowopc-desktop/sync/`，仅监听 `127.0.0.1:8765`），桌面端启动时自动拉起
- AI 用量按自然月滚动统计
- Android 1.0.1：悬浮药丸导航 + 底部五项，原顶栏入口收进「更多」抽屉

### Changed

- 官网发布新版本，提供 Windows 桌面版与 Android 安装包下载

## [1.3.5] — 2026-12-05

### Added

- 更新今日管家、收件箱、提醒中心、项目素材与周复盘
- 补齐中英文界面与本地数据备份

---

## 站点更新（非客户端版本）

### 2026-12-12 · 官网独立页面

- 导航拆分为产品、模块、方法、数据、开源、关于等独立页面
- 补充 SEO / GEO 结构化数据、`sitemap.xml` 与 `llms.txt`
- 修复数据统计区小标签与大数字重叠的问题

### 2026-12-09 · 站点可配置

- 后台可配置 Logo、顶部名称、品牌副标题、网站标题与浏览器图标
- 官网读取 `site-config.json`，但不覆盖页面级标题