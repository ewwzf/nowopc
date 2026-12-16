# 架构说明 · Architecture

NOWOPC 由三部分组成：**Windows 桌面端**、**Android 端**、**官网静态站**。三者的共同前提是：**数据只在本机，没有自己的服务端**。

```mermaid
flowchart LR
  subgraph Desktop["nowopc-desktop（Electron 45）"]
    M["main.js<br/>窗口 / 托盘 / 单实例 / 快捷键"] --> P["preload.js<br/>contextBridge"]
    P --> U["app/index.html<br/>单文件工作台 SPA"]
    M --> C["computer.js<br/>磁盘 / 清理 / 只读浏览"]
    M --> S["search.js<br/>本地搜索"]
    M --> B["backup.js<br/>导出 / 快照"]
    M --> UP["updater.js<br/>热更新（默认关闭）"]
    M --> SY["sync/service.js<br/>127.0.0.1:8765"]
    SY --> U
  end

  subgraph Android["nowopc-android（WebView 壳）"]
    A["MainActivity.java"] --> AU["app/assets/app/index.html"]
  end

  subgraph Site["官网（纯静态）"]
    H["*.html × 8"] --> J["assets/site.js + site.css"]
    J --> CFG["site-config.json"]
  end

  U --> LS[("Electron userData<br/>localStorage")]
  AU --> WLS[("WebView localStorage")]
  SY -. "只读用量 API" .-> V["OpenAI / Anthropic / OpenRouter / DeepSeek"]
```

---

## 1. 工作台前端（`nowopc-desktop/app/index.html`）

一个约 1.5 MB 的**单文件单页应用**：HTML、CSS、JavaScript 全部内联，没有打包器、没有 npm 运行时依赖、没有外部 CDN。

| 关注点 | 实现 |
| --- | --- |
| 路由 | 基于 `location.hash` 的视图切换（`#overview`、`#today`、`#ai`……），每个视图由 `data-nav` 导航项驱动 |
| 状态与存储 | 数据保存在浏览器 `localStorage`（桌面端位于 Electron 持久化分区，Android 位于 WebView 存储） |
| 国际化 | 中文为源语言，英文通过 `data-en` 属性与 `L(zh, en)` 词典切换 |
| 主题 | `body[data-theme="light" \| "dark"]`，默认跟随系统 |
| 首次启动 | 设置本机访问密码 → 选择角色（独立开发者 / 内容创作者 / 顾问 / 电商 / 自由职业 / 个人管理），只调整分组顺序与首页提示，不锁功能 |
| 图标 | 内联 `<symbol>` SVG 雪碧图 + 各平台 Logo 的 SVG 路径 |
| 凭据保险箱 | WebCrypto：PBKDF2-SHA256（210,000 次，随机盐）派生 AES-256-GCM 密钥；主密码不写 localStorage，密文条目才落盘；主密码丢失无法找回 |

**为什么是单文件？** 本地优先工具的生命周期往往比构建工具链更长。单文件意味着：

- 直接双击 `app/index.html` 就能跑（浏览器里也能用，除桌面专属能力外）；
- fork 成本极低，改一行刷新即见；
- 内容热更新只需替换这一个文件（`updater.js` 校验 SHA-256 后原子替换）。

**代价**是文件较大、多人协作时 diff 较吵——项目用约定弥补：脚本与样式按区块组织（见 `CONTRIBUTING.md`）。

## 2. 桌面壳（`nowopc-desktop/`）

| 文件 | 职责 |
| --- | --- |
| `main.js` | Electron 主进程：创建窗口、托盘、单实例锁、全局快捷键（`Ctrl/Cmd+Alt+Space`）、IPC 路由；启动时拉起本机 AI 同步服务 |
| `preload.js` | `contextBridge` 暴露受限 API（窗口控制、系统信息、电脑管理、备份、更新检查等） |
| `computer.js` | 电脑管理：磁盘占用、清理建议、只读文件浏览（不读浏览器隐私目录） |
| `search.js` | 本地搜索后端 |
| `backup.js` | 整库导出、快照与恢复 |
| `updater.js` | 内容热更新：读取 `latest.json` → 校验版本与 SHA-256 → 原子替换 `app/index.html`；默认关闭，`NOWOPC_UPDATE_URL` 启用 |
| `sync/service.js` | 本机 HTTP 服务（默认 `127.0.0.1:8765`）：代理各厂商只读用量接口，CORS 只允许 `file://`（`Origin: null`）与 `localhost` / `127.0.0.1` |
| `sync/providers.js`、`config-store.js` | 厂商适配与 Key 存储（`.env` / 本机配置） |
| `installer/nowopc.iss` | Inno Setup 6 安装脚本 |
| `build/` | 应用图标与安装器素材 |
| `tools/make-update.js` | 生成热更新包与 `latest.json` 清单 |

**进程与数据边界**：工作台页面启用了上下文隔离，只能通过 `preload.js` 暴露的白名单方法与主进程通信；所有磁盘访问都在主进程完成。

**构建链路**：

```text
app/index.html + 壳层 JS ──electron-builder──▶ dist/win-unpacked ──Inno Setup──▶ NOWOPC-Setup-<ver>.exe
```

## 3. 本机 AI 用量同步（`nowopc-desktop/sync/`）

- 只监听 `127.0.0.1`，对外不可达；
- 支持 **OpenAI**（组织 Admin Key）、**Anthropic**（组织 Admin Key）、**OpenRouter**、**DeepSeek** 的只读用量接口；
- Key 只保存在本机 `.env` 或桌面端同步设置中，**不进入页面源码，也不进入仓库**；
- 完整 API Key 不会写入页面 `localStorage`；前端只拿汇总后的用量数据；
- 前端在「AI 管理 → 同步设置」可测试连接、立即同步；同步失败不影响手工记账。

## 4. Android 端（`nowopc-android/`）

- **WebView 壳 + 本地内嵌 UI**：`app/assets/app/index.html` 是桌面工作台的移动端分支，不另做一套数据逻辑。
- `MainActivity.java`：
  - 加载 `file:///android_asset/app/index.html`；
  - 拦截返回键：先关弹窗 / 抽屉 → 回总览 → 退出；
  - 处理文件下载：导出文件保存到 `下载/NOWOPC`；
  - 隐藏 Android 上不可用的桌面专属模块（电脑管理、本地搜索、本机素材文件夹）。
- 界面：底部固定 5 项（总览 / 今日 / 收件箱 / 客户 / 更多），顶部为悬浮药丸栏；原顶栏的搜索、新建、通知、锁定、设置、语言入口收进「更多」抽屉。
- 构建：`build.sh` 直接用 `aapt2` + `javac` + `d8` + `apksigner`，**不依赖 Gradle**；首次构建在 `keystore/` 生成测试签名密钥（已 gitignore）。
- 规格：`com.nowopc.mobile`，minSdk 26（Android 8.0），targetSdk 34。

## 5. 官网（仓库根目录）

- 8 个纯静态 HTML 页面：`index.html`（与 `nowopc.html` 同源）、`product.html`、`modules.html`、`method.html`、`data.html`、`license.html`、`about.html`。
- `assets/site.js`：中英切换（`data-en`）、移动端菜单、下载弹窗、滚动显现；`loadSiteConfig()` 读取 `/site-config.json` 并注入站名、Logo、简介、Favicon，但不覆盖页面级标题。
- `assets/site.css`：站点样式（与客户端同一套设计语言）。
- SEO / GEO：`sitemap.xml`、`robots.txt`（放行 GPTBot / ClaudeBot / PerplexityBot 等）、`llms.txt`、各页 JSON-LD 结构化数据。
- 无需后端；部署到任意静态服务器即可。

## 6. 数据存放位置速查

| 数据 | 位置 | 备注 |
| --- | --- | --- |
| 工作台业务数据 | 桌面端：Electron `userData` 分区下的 localStorage；Android：WebView localStorage | 不含云端副本 |
| 凭据保险箱条目 | 同上（仅密文） | AES-256-GCM；密钥由主密码派生，不存储 |
| 本机访问密码 | 本机存储（仅用于本机锁屏） | 与保险箱主密码相互独立 |
| AI 用量同步 Key | `.env` 或桌面端本机配置 | 不入仓库、不入页面源码 |
| 热更新内容 | 应用数据目录 | 校验 SHA-256 后替换 |

## 7. 设计取舍

1. **不做账号和云同步**：一个人用的经营数据，最省心的安全策略是「根本不传」。
2. **不引入数据库**：`localStorage` + 导出/快照足够支撑单机个人规模，也让「备份」变成一次文件导出。
3. **壳与界面分离**：壳层稳定、界面常新，所以界面可热更新，壳层能力更新才需要重新安装。
4. **开源许可证选 AGPL-3.0**：允许个人与内部自由使用；若有人把它改成对外网络服务，需要同样公开源码，避免开源成果被闭源托管服务直接拿走。
5. **默认关闭热更新**：fork 之后不会在不知情的情况下被上游内容覆盖。