<div align="center">
  <img src="docs/banner.png" alt="NOWOPC — the local operating system for one-person companies" width="100%" />
</div>

<div align="center">

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-3b6cff?style=flat-square)](LICENSE)
[![Version](https://img.shields.io/badge/version-1.4.0-1f5eff?style=flat-square)](CHANGELOG.md)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11%20%C2%B7%20Android%208%2B-0f172a?style=flat-square)](#-download--install)
[![Electron](https://img.shields.io/badge/Electron-45-47848f?style=flat-square&logo=electron&logoColor=white)](nowopc-desktop/package.json)
[![CI](https://github.com/ewwzf/nowopc/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ewwzf/nowopc/actions/workflows/ci.yml)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-2ea44f?style=flat-square)](CONTRIBUTING.md)

[中文](README.md) · **English** · [Website](https://nowopc.com) · [Changelog](CHANGELOG.md)

</div>

> **Put your whole business on one desk.**
> NOWOPC is a **local-first operating system for one-person companies (OPC)**: projects, clients, revenue, channels, content and credentials live on one desk — and your data stays on your own devices.

---

## ✨ Why NOWOPC

- **One shared context, not 17 islands.** Today's tasks, leads, project delivery, content schedule, finance and weekly review all read the same business data.
- **Local-first, no accounts.** No cloud sync of business data, no activation codes, no device binding. Install it, set one local password, and go.
- **Open source, forkable, self-owned.** Everything is released under **GNU AGPL-3.0**. Fork it and make it yours — or read it as a complete reference implementation of a local-first desktop app.

## 📸 Screenshots

| Overview: three things for today | AI management: one budget line per model |
| :---: | :---: |
| ![Overview](docs/screenshots/desktop-overview.png) | ![AI management](docs/screenshots/desktop-ai.png) |

| Channel ecosystem: 70 marketing platforms, 9 scenarios | Settings: open source, no activation |
| :---: | :---: |
| ![Channels](docs/screenshots/desktop-platforms.png) | ![Settings](docs/screenshots/desktop-settings.png) |

<p align="center">
  <img src="docs/screenshots/desktop-license.png" width="88%" alt="Open source & license dialog: AGPL-3.0, no device binding" />
</p>

<p align="center">
  <img src="nowopc-android/preview/android-pill-overview.png" width="30%" alt="Android overview" />
  &nbsp;
  <img src="nowopc-android/preview/android-pill-dark.png" width="30%" alt="Android dark mode" />
  &nbsp;
  <img src="nowopc-android/preview/android-pill-more.png" width="30%" alt="Android more drawer" />
</p>
<p align="center"><sub>Android: floating pill navigation + five bottom tabs; the old top bar lives in the “More” drawer</sub></p>

## 🧩 Modules

17 core modules in four groups, sharing one business context:

| Group | Modules |
| --- | --- |
| **Today & rhythm** | Today Butler · Inbox · Reminders |
| **Clients & delivery** | Projects · Leads (CRM) · Services |
| **Content & channels** | Content Calendar · Campaigns · Platform Library · Global Channels · Account Matrix · Asset Library |
| **Money & assets** | Finance · Assets & Liabilities · Goals · Weekly Review · Analytics & Revenue |

Plus support modules:

| Support module | What it does |
| --- | --- |
| **AI management** | Tracks API usage and spend per model; optional local sync service pulls data from OpenAI, Anthropic, OpenRouter and DeepSeek |
| **Credential vault** | In-browser WebCrypto: PBKDF2-SHA256 (210,000 iterations) + AES-256-GCM ciphertext at rest |
| **Templates / Automation** | Reusable templates and rule-based routines |
| **PC care** (Windows desktop only) | Disk usage, cleanup hints, read-only file browsing |
| **Local search** (desktop) | Quick search across projects, channels, assets and finance |
| **Backup** | Full export, snapshots and restore |

## 🏗 Architecture

```mermaid
flowchart TB
  subgraph Client["🖥️ Clients (data stays local)"]
    direction LR
    subgraph Desktop["Windows desktop · Electron 45"]
      Shell["main.js / preload.js<br/>window · tray · shortcuts · IPC"]
      UI["app/index.html<br/>single-file workbench SPA"]
      Modules["computer.js · search.js · backup.js · updater.js"]
      Sync["sync/ local AI usage service<br/>127.0.0.1:8765"]
    end
    subgraph Android["Android · WebView shell"]
      Act["MainActivity.java<br/>back key · downloads · export"]
      AUi["app/assets/app/index.html<br/>mobile branch of the same UI"]
    end
  end

  subgraph Vendor["External APIs (only when you enable sync)"]
    V1["OpenAI · Anthropic · OpenRouter · DeepSeek"]
  end

  subgraph Site["🌐 Website · static"]
    Pages["8 HTML pages + assets/"]
    Cfg["site-config.json<br/>name · logo · intro"]
  end

  Shell --> UI
  Modules --> Shell
  Sync --> UI
  Sync -. "read-only usage APIs" .-> Vendor
  UI -. "localStorage / encrypted vault" .-> Storage[("On-device storage")]
  Act --> AUi
  AUi -. "WebView localStorage" .-> Storage
  Pages --> Cfg
```

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the full picture (Chinese).

**Highlights:**

- **Single-file workbench** (`nowopc-desktop/app/index.html`): hand-written HTML/CSS/JS with no build step and no runtime dependencies. The desktop shell only provides the window, tray, filesystem and IPC.
- **Android reuses the same UI**: `MainActivity.java` is a WebView shell that hides desktop-only modules, moves top-bar actions into a “More” drawer, and saves exported files to `Download/NOWOPC`.
- **Local AI usage sync**: `nowopc-desktop/sync/` listens on `127.0.0.1` only and calls each vendor's read-only usage APIs; keys stay in your local `.env` or sync settings.
- **Hot update is off by default**: `DEFAULT_MANIFEST_URL` is empty so forks are never overwritten by upstream; set `NOWOPC_UPDATE_URL` to enable it.
- **Static website**: brand name, logo, intro and favicon are driven by `site-config.json`; deploy to any static host.

## 📁 Repository layout

```text
.
├─ index.html, nowopc.html, product.html, ...   Website: 8 static pages
├─ assets/                                      Site styles and scripts
├─ llms.txt, robots.txt, sitemap.xml            Site & GEO declarations
├─ site-config.json                             Site brand configuration
├─ docs/                                        Architecture, design, FAQ, screenshots
├─ scripts/check.mjs                            Zero-dependency self-check (used by CI)
├─ nowopc-desktop/                              Windows desktop app
│  ├─ app/index.html                            Workbench UI (single-file SPA)
│  ├─ main.js, preload.js, updater.js           Electron shell
│  ├─ computer.js, search.js, backup.js         PC care / local search / backup
│  ├─ sync/                                     Local AI usage sync service
│  ├─ installer/                                Inno Setup script and assets
│  ├─ build/                                    Icons and packaging resources
│  └─ tools/make-update.js                      Build hot-update bundles
├─ nowopc-android/                              Android client
│  ├─ app/                                      Android project + embedded workbench
│  ├─ build.sh                                  Gradle-free build script
│  └─ preview/                                  UI preview screenshots
├─ CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md
├─ CHANGELOG.md
└─ LICENSE                                      GNU AGPL-3.0
```

## 🚀 Download & install

| Platform | How |
| --- | --- |
| **Windows 10 / 11** | Download `NOWOPC-Setup-1.4.0.exe` from [nowopc.com](https://nowopc.com) and run it. Set a local access password on first launch |
| **Android 8.0+** | Download the APK from [nowopc.com](https://nowopc.com), allow “install unknown apps” and install |
| **From source** | See below |

> Installers are not commercially code-signed, so Windows SmartScreen may say “Unknown publisher” — choose “More info → Run anyway”, or run from source.

### Run the desktop app from source

Requires Node.js 20+:

```bash
git clone https://github.com/ewwzf/nowopc.git
cd nowopc/nowopc-desktop
npm install
npm start
```

Build the Windows installer (requires [Inno Setup 6](https://jrsoftware.org/isinfo.php)):

```bash
npm run pack   # electron-builder → dist/win-unpacked
npm run dist   # then installer/nowopc.iss → setup exe
```

### Build for Android

Requires JDK 17 and Android SDK (platform 34, build-tools 34.0.0, platform-tools):

```bash
cd nowopc-android
export ANDROID_SDK_ROOT=/path/to/android-sdk
export JAVA_HOME=/path/to/jdk-17
bash build.sh
```

Output goes to `nowopc-android/dist/`. The first build generates a local test signing key (`keystore/`, git-ignored) — **replace it with your own key for distribution**; upgrades must be signed with the same key.

### Preview the website

The repo root is a plain static site:

```bash
python -m http.server 8080
# open http://localhost:8080
```

To deploy, upload the root HTML files, `assets/`, images, `robots.txt`, `sitemap.xml`, `llms.txt` and `site-config.json` to any static host. No backend needed.

### Optional: local AI usage sync

The desktop app starts the sync service automatically; you can also run it standalone:

```bash
cd nowopc-desktop/sync
cp .env.example .env    # add your own read-only usage keys
node server.js
```

Then open **AI management → Sync settings**, keep `http://127.0.0.1:8765` and click “Test connection”. See [`nowopc-desktop/sync/README.md`](nowopc-desktop/sync/README.md).

## 🔐 Data & security

| Concern | How NOWOPC handles it |
| --- | --- |
| Where business data lives | On this device only: Electron's persistent partition (`userData`) on desktop, WebView local storage on Android |
| Is anything uploaded | No. No account system, no cloud sync, no licence servers |
| Credential vault | Master password derives the key in WebCrypto and never enters localStorage; entries are AES-256-GCM encrypted before storage; a lost master password cannot be recovered |
| AI usage sync | Service binds `127.0.0.1` only with local-only CORS; keys never reach page source or the repo |
| Hot updates | Off by default; when enabled, only higher versions with a matching SHA-256 are accepted |
| Backup | “Data backup” supports full export and snapshot restore — export regularly |

Please **do not** open public issues for security reports; follow [`SECURITY.md`](SECURITY.md).

## 🎨 Design language

Blue-and-white with glassmorphism and a subtle night-sky feel: soft gradient backgrounds, translucent glass cards, restrained blue accents, bilingual UI and full light/dark themes. Tokens and conventions: [`docs/DESIGN.md`](docs/DESIGN.md).

## 🗺 Roadmap

- [x] Windows desktop app (Electron shell + single-file workbench)
- [x] Android app (WebView shell, floating pill navigation)
- [x] Static website (8 pages with SEO / GEO structured data)
- [x] Local AI usage sync (OpenAI · Anthropic · OpenRouter · DeepSeek)
- [x] Released under GNU AGPL-3.0
- [ ] macOS client
- [ ] Native push notifications & background reminders on mobile
- [ ] More usage-sync providers
- [ ] Plugin modules and template sharing

Have an idea? Start a [discussion](../../discussions), open an [issue](../../issues) or send a PR — read [`CONTRIBUTING.md`](CONTRIBUTING.md) first.

## 🤝 Contributing

```bash
node scripts/check.mjs   # zero-dependency check: JS syntax, inline scripts, JSON, site links
```

- Search existing issues first; use the Bug / Feature templates
- For UI changes, `nowopc-desktop/app/index.html` is the source of truth; `nowopc-android/app/assets/app/index.html` is its mobile branch and key logic must be kept in sync
- Keep commit messages short and clear (Conventional Commits recommended)
- **Never** commit real keys, certificates, customer data or server configs

## 📄 License

[GNU AGPL-3.0](LICENSE) © ElvinWang

- Free to use, modify and distribute, including commercially;
- Personal and internal company use adds no further obligations;
- If you **distribute a modified version** or **offer it as a network service**, you must release the corresponding source under AGPL-3.0 and keep the copyright and licence notices.

The **NOWOPC name and logo are not covered by the licence** — rebrand your fork to avoid confusion with official releases.

## ⚠️ Disclaimer

NOWOPC is a personal workbench and **does not constitute financial, legal or tax advice**. The credential vault provides local encryption at rest, not hosted-grade security — keep your own backups of important credentials.

---

<div align="center">
<sub>If NOWOPC is useful to you, a ⭐ Star is the best support.</sub>
</div>