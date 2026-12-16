# NOWOPC Mobile (Android)

Android 端采用 **WebView + 本地内嵌 Web UI** 的壳层方案，不另做一套数据逻辑：

- 复用 `nowopc-desktop/app/index.html` 的完整本地工作台；
- 底部固定 5 项导航：总览 / 今日 / 收件箱 / 客户 / 更多；
- 顶部为悬浮药丸栏：品牌 + 当前页面 + 本机状态，不占一整条顶栏；
- 原顶栏的搜索、新建、通知、锁定、设置、语言入口，收进「更多」抽屉；
- 隐藏 Android 上不可用的桌面专属模块（电脑管理、本地搜索、本机素材文件夹）；
- **开源版无激活码、无授权校验、无设备绑定**，首次打开只需设置本机访问密码；
- 数据只保存在设备本地，不上传经营数据；
- 支持系统返回键：先关弹窗/抽屉，再回总览，最后退出；
- 导出文件保存到 Android 的 `下载/NOWOPC` 目录。

当前构建：`com.nowopc.mobile` / minSdk 26 / targetSdk 34。

## 构建

需要 JDK 17、Android SDK（platform 34、build-tools 34.0.0、platform-tools）。

```bash
export ANDROID_SDK_ROOT=/path/to/android-sdk
export JAVA_HOME=/path/to/jdk-17
bash build.sh
```

产物：`dist/NOWOPC-Mobile-<版本>.apk`

首次构建会在 `keystore/nowopc-release.jks` 自动生成一把本地测试密钥。**正式分发请替换为你自己的密钥并妥善保管**，后续升级必须用同一把密钥签名，否则无法覆盖安装。

`keystore/` 与 `dist/` 已在 `.gitignore` 中排除，不会进入仓库。

## 安装

把 APK 传到手机，允许「安装未知来源应用」后安装即可。首次打开：

1. 设置本机访问密码（至少 6 位）；
2. 选择最接近的工作台角色。

## 说明

- 首版为 WebView 壳，不包含原生推送与后台常驻；
- 深色模式、语言切换、底部导航均可在 Android WebView 中使用；
- 建议 Android 8.0（API 26）及以上。
