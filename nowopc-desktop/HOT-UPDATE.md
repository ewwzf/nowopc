# 内容热更新说明

桌面端的壳层只负责窗口、托盘、电脑管理、备份与本机密码，界面与业务页面全部放在可替换的 `app/index.html` 里，因此界面可以热更新，不必重装。

## 发布一次内容更新

1. 修改 `nowopc-desktop/app/index.html`。
2. 生成更新包与清单：

   ```bash
   cd nowopc-desktop
   npm run make-update -- 1.5.0 "这次更新了什么"
   ```

   会在 `nowopc-desktop/updates/` 下生成：

   - `nowopc-<版本>.html`
   - `latest.json`（版本、SHA-256、下载地址、minShell）

3. 把这两个文件放到你自己的静态目录，例如 `/updates/`。

4. 客户端启动时读取 `latest.json`，校验通过后原子替换本地内容；下载失败、哈希不匹配或离线时继续使用旧版。托盘菜单里有「检查内容更新」和当前内容版本。

## 启用条件

客户端默认**不检查**热更新（`MANIFEST_URL` 为空即跳过）。启用方式：

```bash
set NOWOPC_UPDATE_URL=https://your-domain.example/updates/latest.json
```

## 边界

- 可热更新：`app/index.html` 内的 HTML、CSS、JavaScript、文案与业务逻辑。
- 需重新打包：`main.js`、`updater.js`、`preload.js`、`computer.js`、`search.js`、`backup.js`，以及托盘、文件系统、备份、原生 API 等壳层能力。
- 客户端只接受版本号更高、且 SHA-256 与 `latest.json` 一致的内容，不会降级。
- `minShell` 用于限定最低壳版本，低于该版本的壳不会拉取内容更新。

## 校验示例

```powershell
Get-FileHash .\updates\nowopc-1.5.0.html -Algorithm SHA256
Get-Content .\updates\latest.json
```

```bash
sha256sum updates/nowopc-1.5.0.html
cat updates/latest.json
```
