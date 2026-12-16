<div align="center">
  <img src="docs/banner.png" alt="NOWOPC — 一人公司的本地经营操作系统" width="100%" />
</div>

<div align="center">

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-3b6cff?style=flat-square)](LICENSE)
[![Version](https://img.shields.io/badge/version-1.4.0-1f5eff?style=flat-square)](CHANGELOG.md)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11%20%C2%B7%20Android%208%2B-0f172a?style=flat-square)](#-下载与安装)
[![Electron](https://img.shields.io/badge/Electron-45-47848f?style=flat-square&logo=electron&logoColor=white)](nowopc-desktop/package.json)
[![CI](https://github.com/ewwzf/nowopc/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ewwzf/nowopc/actions/workflows/ci.yml)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-2ea44f?style=flat-square)](CONTRIBUTING.md)

[中文](README.md) · [English](README.en.md) · [官网](https://nowopc.com) · [更新日志](CHANGELOG.md)

</div>

> **把经营，收进一张桌面。**
> NOWOPC 是面向 **一人公司（OPC）** 的本地经营操作系统：项目、客户、收入、渠道、内容与凭据都放在同一张桌面，数据只留在你自己的设备里。

---

## ✨ 为什么是 NOWOPC

- **一份上下文，不是 17 个孤岛。** 今日任务、客户线索、项目交付、内容排期、财务收支与周复盘共用同一份经营数据——换模块，不换脑子。
- **本地优先，没有账号体系。** 不联网同步经营数据，不校验激活码，不做设备绑定。装好、设一个本机密码就能用。
- **开源，可改，可自持。** 以 **GNU AGPL-3.0** 开放全部源码。不满意就 fork 一份改成自己的，也可以只把它当成一个本地优先桌面应用的完整参考实现。

## 📸 界面预览

| 生态总览：今天先做三件事 | AI 管理：每个模型，一条预算线 |
| :---: | :---: |
| ![生态总览](docs/screenshots/desktop-overview.png) | ![AI 管理](docs/screenshots/desktop-ai.png) |

| 渠道生态：70 个营销平台 · 9 类场景 | 设置：开源版 · 无需激活 |
| :---: | :---: |
| ![渠道生态](docs/screenshots/desktop-platforms.png) | ![设置](docs/screenshots/desktop-settings.png) |

<p align="center">
  <img src="docs/screenshots/desktop-license.png" width="88%" alt="开源与许可弹窗：AGPL-3.0，无设备绑定" />
</p>

<p align="center">
  <img src="nowopc-android/preview/android-pill-overview.png" width="30%" alt="Android 总览" />
  &nbsp;
  <img src="nowopc-android/preview/android-pill-dark.png" width="30%" alt="Android 深色模式" />
  &nbsp;
  <img src="nowopc-android/preview/android-pill-more.png" width="30%" alt="Android 更多抽屉" />
</p>
<p align="center"><sub>Android 端：悬浮药丸导航 + 底部五项，原顶栏入口收进「更多」抽屉</sub></p>

## 🧩 模块一览

17 个核心模块，分四组共享同一份经营上下文：

| 分组 | 模块 |
| --- | --- |
| **今天与节奏** | 今日管家 · 收件箱 · 提醒中心 |
| **客户与交付** | 项目管理 · 客户线索 · 服务中心 |
| **内容与渠道** | 内容排期 · 营销活动 · 渠道生态 · 出海渠道 · 账号矩阵 · 素材中心 |
| **钱与资产** | 财务记账 · 资产管理 · 目标管理 · 周复盘 · 数据与收入 |

另有支撑层不占核心模块名额：

| 支撑模块 | 说明 |
| --- | --- |
| **AI 管理** | 按模型记录 API 用量与花费，支持本机同步服务自动拉取（OpenAI · Anthropic · OpenRouter · DeepSeek） |
| **凭据保险箱** | 浏览器内 WebCrypto 加密：PBKDF2-SHA256（210,000 次）派生密钥 + AES-256-GCM 密文落盘 |
| **模板库 / 自动化** | 常用模板与规则化例行动作 |
| **电脑管理**（仅 Windows 桌面端） | 磁盘占用、清理建议、只读文件浏览 |
| **本地搜索**（桌面端） | 快速检索项目、渠道、资产与财务 |
| **数据备份** | 整库导出、快照与恢复 |

## 🏗 架构

```mermaid
flowchart TB
  subgraph Client["🖥️ 客户端（数据只留本机）"]
    direction LR
    subgraph Desktop["Windows 桌面端 · Electron 45"]
      Shell["main.js / preload.js<br/>窗口 · 托盘 · 快捷键 · IPC"]
      UI["app/index.html<br/>单文件工作台 SPA"]
      Modules["computer.js · search.js · backup.js · updater.js"]
      Sync["sync/ 本机 AI 用量同步服务<br/>127.0.0.1:8765"]
    end
    subgraph Android["Android 端 · WebView 壳"]
      Act["MainActivity.java<br/>返回键 · 下载 · 文件导出"]
      AUi["app/assets/app/index.html<br/>同一套工作台 UI 的移动端分支"]
    end
  end

  subgraph Vendor["外部 API（仅当你主动开启同步）"]
    V1["OpenAI · Anthropic · OpenRouter · DeepSeek"]
  end

  subgraph Site["🌐 官网 · 纯静态"]
    Pages["8 个 HTML 页面 + assets/"]
    Cfg["site-config.json<br/>站名 · Logo · 简介"]
  end

  Shell --> UI
  Modules --> Shell
  Sync --> UI
  Sync -. "只读用量接口" .-> Vendor
  UI -. "localStorage / 加密保险箱" .-> Storage[("本机存储")]
  Act --> AUi
  AUi -. "WebView localStorage" .-> Storage
  Pages --> Cfg
```

更细的设计说明见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)。

**要点：**

- **单文件工作台**（`nowopc-desktop/app/index.html`）：原生 HTML/CSS/JS 写成，无打包步骤、无运行时依赖，打开即用；桌面壳只负责窗口、托盘、文件系统与 IPC。
- **Android 端复用同一套 UI**：`MainActivity.java` 是 WebView 壳，隐藏桌面专属模块，把顶栏入口收进「更多」抽屉，导出文件落到 `下载/NOWOPC`。
- **本机 AI 用量同步**：`nowopc-desktop/sync/` 是一个只监听 `127.0.0.1` 的小服务，用各厂商只读用量接口拉取 token 与花费；Key 只存在本机 `.env` 或同步设置里。
- **热更新默认关闭**：`updater.js` 的 `DEFAULT_MANIFEST_URL` 为空，避免 fork 后被上游覆盖；想启用就设 `NOWOPC_UPDATE_URL`。
- **官网是纯静态站点**：品牌名、Logo、简介、Favicon 由 `site-config.json` 驱动，可直接部署到任意静态服务器。

## 📁 目录结构

```text
.
├─ index.html, nowopc.html, product.html, ...   官网 8 个页面（纯静态）
├─ assets/                                      官网样式与脚本
├─ llms.txt, robots.txt, sitemap.xml            站点与 GEO 声明
├─ site-config.json                             站点品牌配置
├─ docs/                                        架构、设计、FAQ 与截图
├─ scripts/check.mjs                            零依赖自检脚本（CI 使用）
├─ nowopc-desktop/                              Windows 桌面端
│  ├─ app/index.html                            工作台主界面（单文件 SPA）
│  ├─ main.js, preload.js, updater.js           桌面壳
│  ├─ computer.js, search.js, backup.js         电脑管理 / 本地搜索 / 备份
│  ├─ sync/                                     本机 AI 用量同步服务
│  ├─ installer/                                Inno Setup 脚本与素材
│  ├─ build/                                    图标等打包资源
│  └─ tools/make-update.js                      生成热更新包与清单
├─ nowopc-android/                              Android 端
│  ├─ app/                                      Android 工程与内嵌工作台
│  ├─ build.sh                                  无 Gradle 的构建脚本
│  └─ preview/                                  UI 预览图
├─ CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md
├─ CHANGELOG.md
└─ LICENSE                                      GNU AGPL-3.0
```

## 🚀 下载与安装

| 平台 | 方式 |
| --- | --- |
| **Windows 10 / 11** | 从 [nowopc.com](https://nowopc.com) 下载 `NOWOPC-Setup-1.4.0.exe`，双击安装。首次启动设置一个访问密码即可 |
| **Android 8.0+** | 从 [nowopc.com](https://nowopc.com) 下载 APK，允许「安装未知来源应用」后安装 |
| **从源码运行** | 见下方快速开始 |

> 安装包未做商业代码签名，Windows SmartScreen 可能提示「未知发布者」——选择「更多信息 → 仍要运行」即可，或直接按下面的步骤从源码运行。

### 从源码运行桌面端

需要 Node.js 20+：

```bash
git clone https://github.com/ewwzf/nowopc.git
cd nowopc/nowopc-desktop
npm install
npm start
```

打包 Windows 安装包（需要 [Inno Setup 6](https://jrsoftware.org/isinfo.php)）：

```bash
npm run pack   # electron-builder 产出 dist/win-unpacked
npm run dist   # 再调用 installer/nowopc.iss 生成安装程序
```

### 构建 Android 端

需要 JDK 17 与 Android SDK（platform 34、build-tools 34.0.0、platform-tools）：

```bash
cd nowopc-android
export ANDROID_SDK_ROOT=/path/to/android-sdk
export JAVA_HOME=/path/to/jdk-17
bash build.sh
```

产物在 `nowopc-android/dist/`。首次构建会自动生成一把本地测试签名密钥（`keystore/`，已被 `.gitignore` 排除）；**正式分发请换成你自己的密钥**，后续升级必须使用同一把密钥。

### 预览官网

根目录就是纯静态站点，任意静态服务器即可：

```bash
python -m http.server 8080
# 打开 http://localhost:8080
```

部署时把根目录的 HTML、`assets/`、图片、`robots.txt`、`sitemap.xml`、`llms.txt`、`site-config.json` 一起上传，无需后端。

### 启用可选的本机 AI 用量同步

桌面端启动时会自动拉起同步服务；也可以单独运行：

```bash
cd nowopc-desktop/sync
cp .env.example .env    # 填入你自己的只读用量 Key
node server.js
```

之后在客户端 **AI 管理 → 同步设置** 中保持地址 `http://127.0.0.1:8765` 并点击「测试连接」。详见 [`nowopc-desktop/sync/README.md`](nowopc-desktop/sync/README.md)。

## 🔐 数据与安全

| 你关心的 | NOWOPC 的做法 |
| --- | --- |
| 经营数据存哪 | 只存本机：桌面端是 Electron 持久化分区（`userData`），Android 是 WebView 本地存储 |
| 会不会上传 | 不会。没有账号体系、没有云端同步、不连接任何授权服务器 |
| 凭据保险箱 | 主密码只用于 WebCrypto 派生密钥，不写入 localStorage；条目 AES-256-GCM 加密后再落盘；主密码丢失无法找回 |
| AI 用量同步 | 服务只绑定 `127.0.0.1`，CORS 仅放行本地来源；Key 不进入页面源码与仓库 |
| 热更新 | 默认关闭；启用后只接受版本更高且 SHA-256 校验通过的内容 |
| 备份 | 「数据备份」支持整库导出与快照恢复；设备丢失前请自行定期导出 |

安全问题请**不要**开公开 Issue，按 [`SECURITY.md`](SECURITY.md) 私下反馈。

## 🎨 设计语言

蓝白配色 + 毛玻璃 + 星夜感：柔和渐变背景、半透明玻璃卡片、克制的蓝色强调色，中英双语与明暗主题全覆盖。设计 token 与组件约定见 [`docs/DESIGN.md`](docs/DESIGN.md)。

## 🗺 Roadmap

- [x] Windows 桌面端（Electron 壳 + 单文件工作台）
- [x] Android 端（WebView 壳，悬浮药丸导航）
- [x] 官网静态站（8 页，含 SEO / GEO 结构化数据）
- [x] 本机 AI 用量同步（OpenAI · Anthropic · OpenRouter · DeepSeek）
- [x] 以 GNU AGPL-3.0 开源
- [ ] macOS 客户端
- [ ] 移动端原生推送与后台提醒
- [ ] 更多厂商用量同步
- [ ] 插件化模块与模板分享

有想法？欢迎到 [Discussions](../../discussions) 交流、开 [Issue](../../issues) 或直接提 PR——改动前先读 [`CONTRIBUTING.md`](CONTRIBUTING.md)。

## 🤝 参与贡献

```bash
node scripts/check.mjs   # 零依赖自检：JS 语法、内联脚本、JSON 与站内链接
```

- 提 Issue 前先搜索是否已有同类问题；用 Bug / Feature 模板描述现象与复现步骤
- 改工作台 UI 时以 `nowopc-desktop/app/index.html` 为主源，Android 的 `app/assets/app/index.html` 是它的移动端分支，需要同步关键逻辑
- 提交信息尽量一句话说清改了什么、为什么改（推荐 Conventional Commits）
- **不要**提交真实密钥、证书、客户数据或服务器配置

## 📄 许可

[GNU AGPL-3.0](LICENSE) © ElvinWang

- 可以自由使用、修改、分发，也可以收费或商用；
- 个人自用、公司内部使用不受额外约束；
- **分发修改后的版本**，或**把它部署成对外提供的网络服务**，必须同样以 AGPL-3.0 开放对应源码，并保留版权与许可声明。

**NOWOPC 的名称与 Logo 不在许可范围内**：fork 后请换成自己的品牌，避免与官方发布混淆。完整说明见 [`license.html`](license.html)。

## ⚠️ 免责声明

本项目是个人自用的经营工作台，**不构成财务、法律或税务建议**。凭据保险箱只做本机加密存储，不代表托管级安全保障，重要凭据请自行保留副本。

---

<div align="center">
<sub>如果 NOWOPC 对你有一点点用，点个 ⭐ Star 就是最好的支持。</sub>
</div>