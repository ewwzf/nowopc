# 贡献指南 · Contributing to NOWOPC

感谢你愿意花时间改进 NOWOPC！无论是修一个错别字、补一条文档、报一个 Bug，还是提交一个新模块，都很有价值。

参与本项目即表示你同意遵守 [行为准则](CODE_OF_CONDUCT.md)。

---

## 1. 先聊一聊，再动手

- **Bug / 小改动**：直接开 Issue 或提 PR 即可。
- **新功能 / 大重构**：请先开一个 Feature Request Issue，说明使用场景与大致方案，避免写了很久却发现方向不一致。
- **安全问题**：**不要**开公开 Issue，按 [SECURITY.md](SECURITY.md) 私下反馈。

## 2. 本地开发

### 环境要求

| 部分 | 需要 |
| --- | --- |
| 工作台 / 桌面端 | Node.js 20+、npm；打包安装包还需 [Inno Setup 6](https://jrsoftware.org/isinfo.php) |
| Android 端 | JDK 17、Android SDK（platform 34、build-tools 34.0.0、platform-tools） |
| 官网 | 任意静态服务器（如 `python -m http.server 8080`） |
| 自检脚本 | Node.js 20+，零依赖 |

### 常用命令

```bash
# 桌面端开发
cd nowopc-desktop
npm install
npm start

# 自检（提交前请跑一遍）
node scripts/check.mjs

# 官网本地预览（仓库根目录）
python -m http.server 8080

# Android 构建
cd nowopc-android && bash build.sh
```

## 3. 代码在哪、怎么改

| 你想改什么 | 去哪里改 | 注意 |
| --- | --- | --- |
| 工作台界面 / 交互 / 文案 | `nowopc-desktop/app/index.html` | **主源**。单文件 SPA，原生 HTML/CSS/JS，没有构建步骤 |
| Android 端界面 | `nowopc-android/app/assets/app/index.html` | 它是桌面工作台的**移动端分支**，关键逻辑需要与主源同步；同时确认桌面专属模块仍被隐藏 |
| 桌面壳能力（窗口、托盘、备份、搜索、电脑管理、热更新） | `nowopc-desktop/*.js` | 改动这些需要重新打包，不走热更新 |
| 本机 AI 用量同步 | `nowopc-desktop/sync/` | 只监听 `127.0.0.1`，不要引入对外监听或第三方上传 |
| Android 壳 | `nowopc-android/app/java/.../MainActivity.java`、`build.sh` | 保持无 Gradle 的构建方式 |
| 官网静态页 | 根目录 `*.html`、`assets/site.js`、`assets/site.css` | 中英双语靠 `data-en` 与 `site.js`，改文案时两种语言都要更新 |
| 站点品牌配置 | `site-config.json` | 字段见 `site-config.example.json` |

### 工作台 UI 的约定

- **无构建、无依赖**：工作台是单文件原生实现，请不要引入打包器或运行时库。
- **数据只在本机**：不要新增任何「把经营数据发到服务器」的行为；AI 用量同步只允许走 `127.0.0.1`。
- **中英双语**：新增界面文案时同时补齐英文（`L(zh, en)` 或 `data-en`）。
- **明暗主题**：新样式同时检查 `body[data-theme="dark"]` 下的对比度。
- 保持单文件可读：脚本、样式按区块组织，避免压缩成一行。

## 4. 提交规范

推荐使用 [Conventional Commits](https://www.conventionalcommits.org/)，一句话说清「改了什么、为什么」：

```text
feat(ai): 增加 Gemini 用量同步
fix(android): 修复返回键未关闭抽屉的问题
docs: 补充凭据保险箱的加密说明
chore: 升级 electron-builder
```

- 提交前跑一遍 `node scripts/check.mjs`。
- 一个 PR 聚焦一件事，方便 review。
- 改动界面时，欢迎附上前后对比截图。

## 5. Pull Request 流程

1. Fork 本仓库，从 `main` 建分支：`git checkout -b feat/my-change`
2. 完成改动，跑通 `node scripts/check.mjs`（如改动涉及构建，也请本地构建验证）
3. 按 PR 模板填写：改了什么、为什么、怎么验证的
4. 等待 review；CI 通过且至少一位维护者 approve 后合并

CI（`.github/workflows/ci.yml`）会检查：

- 所有 JS 文件的语法（`node --check`）
- 两端工作台内联脚本的语法
- 关键 JSON 文件是否可解析
- 官网站内链接与资源引用是否存在
- 根目录 `LICENSE` 是否仍然存在

## 6. 隐私红线

提交前请确认**没有**把以下内容带进仓库：

- 任何真实密钥、Token、密码、`.env`
- 证书 / 签名密钥（`*.jks`、`*.keystore`、`*.pem`、`*.key`）
- 真实的客户数据、账单、截图中的个人信息
- 服务器 IP、面板地址、部署脚本
- 构建产物（`dist/`、`*.exe`、`*.apk`、`node_modules/`）

`.gitignore` 已覆盖常见项，但请仍然自查一遍 `git diff --cached`。

## 7. 许可证

提交贡献即表示你同意自己的贡献以 **GNU AGPL-3.0** 许可发布。请只提交你有权贡献的代码。