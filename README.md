# NOWOPC · 一人公司经营工作台

> 一个本地优先的个人经营工作台：项目、客户、收入、渠道、内容与凭据都在同一处，数据只留在你自己的电脑和手机里。

NOWOPC 面向一个人做完整闭环的场景——独立开发者、内容创作者、顾问、电商小店主、自由职业者。它不联网同步你的经营数据，不校验激活码，也没有账号体系：装好、设一个本机密码就能用。

**开源版不设任何授权校验**，桌面端与 Android 端均永久免费。

仓库地址：<https://github.com/ogopc/nowopc>

```bash
git clone https://github.com/ogopc/nowopc.git
```

---

## 它包含什么

| 部分 | 说明 |
| --- | --- |
| `nowopc-desktop/` | Windows 桌面客户端，Electron 壳 + 内嵌单页工作台，含电脑管理、本地搜索、备份恢复 |
| `nowopc-android/` | Android 客户端，WebView 壳复用同一套工作台 UI，悬浮药丸导航 + 底部五项 |
| 根目录 `*.html` + `assets/` | 官网静态站点，可独立部署到任意静态服务器 |

### 工作台模块

- **今日管家**：待办、今日排期、待跟进、速记，每天只留三件事
- **收件箱与提醒中心**：随手捕捉，到期提醒
- **项目与客户线索**：项目阶段、客户状态、跟进记录、报价与应收
- **财务记账与资产**：收支、存款、负债、净资产
- **渠道生态与出海渠道**：平台账号、内容排期、账号矩阵、素材中心
- **凭据保险箱**：本机加密保存账号与密钥，导出需二次确认
- **AI 管理**：按厂商记录 API 用量与花费，可选本机同步服务自动拉取
- **模板库与周复盘**：常用模板、周度复盘
- **电脑管理**（仅桌面端）：磁盘占用、清理建议
- **数据备份**：整库导出与快照恢复

### 共性

- 中英双语、明暗主题、本机访问密码
- 所有数据保存在本机（桌面端为 Electron 持久化分区，Android 为 WebView 本地存储）
- 无激活码、无设备绑定、无试用期、不连接任何授权服务器

---

## 快速开始

### 桌面端

```bash
cd nowopc-desktop
npm install
npm start
```

打包 Windows 安装包（需要 Inno Setup 6）：

```bash
npm run pack   # electron-builder 产出 dist/win-unpacked
npm run dist   # 再调用 installer/nowopc.iss 生成安装程序
```

### Android 端

需要 JDK 17 与 Android SDK（platform 34、build-tools 34.0.0）：

```bash
cd nowopc-android
export ANDROID_SDK_ROOT=/path/to/android-sdk
bash build.sh
```

产物在 `nowopc-android/dist/`。首次构建会在 `nowopc-android/keystore/` 自动生成一把本地测试签名密钥；**正式分发请替换为你自己的密钥并妥善保管**，升级安装必须使用同一把密钥。

### 官网

根目录是纯静态站点，直接起一个静态服务器即可预览：

```bash
python -m http.server 8080
```

线上部署把根目录的 HTML、`assets/`、图片、`robots.txt`、`sitemap.xml`、`llms.txt` 一起上传即可，无需后端。

---

## 可选：本机 AI 用量同步

`nowopc-desktop/sync/` 是一个只监听 `127.0.0.1` 的小服务，用来向厂商查询 API 用量：

```bash
cd nowopc-desktop/sync
cp .env.example .env    # 填入你自己的 Key
node server.js
```

支持 OpenAI（组织 Admin Key）、Anthropic（组织 Admin Key）、OpenRouter、DeepSeek。Key 只存在本机 `.env` 或系统钥匙串，不会写入仓库。详见 `nowopc-desktop/sync/README.md`。

---

## 关于热更新

桌面端的热更新默认**关闭**，避免 fork 之后被上游内容覆盖。如需启用，设置环境变量指向你自己的清单：

```bash
set NOWOPC_UPDATE_URL=https://your-domain.example/updates/latest.json
```

清单格式见 `nowopc-desktop/HOT-UPDATE.md`。

---

## 目录结构

```text
.
├─ index.html, nowopc.html, product.html, ...   官网页面
├─ assets/                                      官网样式与脚本
├─ llms.txt, robots.txt, sitemap.xml            站点与 GEO 声明
├─ nowopc-desktop/
│  ├─ app/index.html                            工作台主界面（单文件）
│  ├─ main.js, preload.js, updater.js           桌面壳
│  ├─ computer.js, search.js, backup.js         电脑管理 / 搜索 / 备份
│  ├─ sync/                                     本机 AI 用量同步服务
│  ├─ installer/                                Inno Setup 脚本与素材
│  └─ build/                                    图标等打包资源
└─ nowopc-android/
   ├─ app/                                      Android 工程与 assets
   ├─ build.sh                                  无 Gradle 的构建脚本
   └─ preview/                                  UI 预览图
```

---

## 仓库与分支

主仓库：<https://github.com/ogopc/nowopc>。仓库根目录不含任何私有凭证；`_private/` 只是整理时的本地备份，已被 `.gitignore` 排除，可以随时删除。

如果想把自己的改动推到一个新仓库：

```bash
git init
git add .
git commit -m "chore: open source NOWOPC under AGPL-3.0"
git remote add origin https://github.com/<your-name>/nowopc.git
git push -u origin main
```

推送前再自查一遍：没有 `.env`、没有 `site-config.json` 里的真实邮箱（不想公开就留空）、没有 `*.jks`。

## 站点品牌配置

官网的站名、副标题、介绍、Logo、联系邮箱由根目录 `site-config.json` 驱动，参考 `site-config.example.json` 填写即可。改完刷新页面生效，不需要后端。

## 贡献

- 提 Issue 前先搜索是否已有同类问题
- 改动工作台 UI 时只改 `nowopc-desktop/app/index.html`，Android 的 `app/assets/app/index.html` 是它的移动端分支，需要同步关键逻辑
- 不要提交任何真实密钥、证书、客户数据或服务器配置
- 提交信息用一句话说清改了什么、为什么改

## 安全

数据只在本机，但设备丢失、浏览器数据被清空仍会丢内容——请定期用「数据备份」导出。发现安全问题请不要开公开 Issue，处理方式见 [SECURITY.md](SECURITY.md)。

## 许可证

[GNU AGPL-3.0](LICENSE)，版权归 ElvinWang 所有。

- 可以自由使用、修改，也可以收费或商用；
- 个人自用、公司内部使用不受额外约束；
- **分发修改后的版本**，或**把它改成对外提供的网络服务**（比如部署成在线工作台），必须同样以 AGPL-3.0 开放对应源码，并保留版权与许可声明。

这是强 copyleft：你在它基础上做的东西，只要给别人用，就得一起开源。想避免这一点，就不要基于本项目做公开产品。

代码是 AGPL-3.0，但 **NOWOPC 的名称与 Logo 不在许可范围内**：fork 后请换成自己的品牌，避免和官方发布混淆。

## 免责

本项目是个人自用的经营工作台，不构成财务、法律或税务建议。凭据保险箱只做本机加密存储，不代表托管级安全保障，重要凭据请自行保留副本。
