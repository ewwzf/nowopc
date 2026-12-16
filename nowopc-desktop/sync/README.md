# NOWOPC AI 用量同步服务

这是 NOWOPC 桌面版的本地用量同步服务。它只监听 `127.0.0.1`，负责从各厂商的只读用量接口取回数据，再把汇总结果交给 AI 管理页。**完整 API Key 不会进入页面 localStorage，也不会出现在前端源码里。**

## 能同步什么

| 服务商 | 需要的 Key | 自动写入 |
| --- | --- | --- |
| OpenAI | 组织 Admin Key（`sk-admin-…`） | 本月美元花费、请求数、输入/输出 Token（Completion 类接口） |
| Anthropic | 组织 Admin Key（`sk-ant-admin…`） | 本月美元花费、Token（用量接口有请求数时也写入） |
| OpenRouter | 普通 API Key | Key 级本月 credits 花费、额度上限/剩余（不能拆单模型） |
| DeepSeek | 普通 API Key | 账户余额（不能提供本月历史用量） |
| Gemini / 豆包 | 暂未接入 | 仍用手工台账；以后可按云账单补 |

同步是**覆盖本月汇总**，不是增量累加，因此在页面里反复点“同步用量”不会重复计数。DeepSeek 只有余额，不会覆盖你手记的本月花费。

没有配置 Key 的厂商会被标记为“跳过”，不会让整次同步变成失败；只配置了 OpenAI 时，其余三家不会被当成错误。

## 两种启动方式

### 1. 桌面版自动启动（推荐）

新版 NOWOPC 桌面客户端启动时会自动运行同步服务，默认地址 `http://127.0.0.1:8765`。打开 **AI 管理 → 同步设置**，直接在弹窗里粘贴各厂商 Key 即可；Key 会保存在 `%APPDATA%\adsopc\ai-sync.json`（当前 Windows 用户目录，权限仅当前用户）。

### 2. 浏览器预览 / 单独运行

需要在 `nowopc-desktop\sync` 目录下执行：

```powershell
copy .env.example .env
# 编辑 .env，填入 Key
node server.js
```

或者双击 `start-sync.bat`。看到 `NOWOPC AI 用量同步服务已启动` 后，回到 AI 管理页，在「同步设置」里保持地址为 `http://127.0.0.1:8765`，点「测试连接」。

如果浏览器预览页无法连接，先确认：

- 服务窗口没有关闭；
- 地址和端口一致；
- 防火墙没有拦截本机回环地址（一般不会）；
- 页面是从 `file://` 打开的，同步服务已允许 `Origin: null` 与 localhost 访问。

## 配置说明

### OpenAI

1. 在 OpenAI Platform 创建 **Admin API Key**（不是普通项目 Key）。
2. 确认该 Key 所属组织可以读取 Usage API。
3. 填到 `OPENAI_ADMIN_KEY` 或同步设置弹窗。

使用 `GET /v1/organization/costs` 汇总美元花费，使用 `GET /v1/organization/usage/completions` 汇总请求与 Token。OpenAI 的 costs 覆盖所有计费项，Token 只覆盖 Completion 类接口，因此卡片会标记“Token 部分统计”；花费仍是完整账单汇总。

### Anthropic

1. 在 Claude Console → Organization → Admin API keys 创建 **Admin Key**。
2. 填到 `ANTHROPIC_ADMIN_KEY`。

使用 `GET /v1/organizations/usage_report/messages` 与 `GET /v1/organizations/cost_report`。费用接口返回的是以美分为单位的金额，服务会换算成美元。Anthropic 的旧版 Usage 接口不一定返回请求数；如果厂商没给，页面会保留原来的请求数，不会瞎猜。

### OpenRouter

1. 在 OpenRouter 创建普通 API Key。
2. 填到 `OPENROUTER_API_KEY`。

使用 `GET https://openrouter.ai/api/v1/key`，读取 `usage_monthly`、`limit`、`limit_remaining`。这是 **Key/账号级汇总**，不能拆成每个模型；请把一张 AI 卡片当作一个 OpenRouter Key 的共享池。

### DeepSeek

1. 在 DeepSeek 创建 API Key。
2. 填到 `DEEPSEEK_API_KEY`。

使用 `GET https://api.deepseek.com/user/balance`，只返回余额。卡片会显示“余额 ¥…”，但不会自动填写本月花费、请求或 Token；这些仍需要手动记。

## 安全边界

- 服务只绑定 `127.0.0.1`，不对局域网开放。
- CORS 只允许 `file://`（`Origin: null`）和 `http://localhost` / `http://127.0.0.1`。
- 前端只能看到“是否已配置”和 Key 最后 4 位，拿不到完整 Key。
- 配置文件位于当前用户的应用程序数据目录，不会写进 `localStorage`。
- 环境变量优先级高于页面保存的 Key；由环境变量管理的 Key 不能在页面里覆盖或删除。
- 日志只记录服务商和 Key 尾号，不记录完整 Key。

## 调试

不调用任何厂商接口，返回固定示例数据：

```powershell
$env:MOCK='1'; node server.js
```

或：

```powershell
$env:AI_SYNC_MOCK='1'; node server.js
```

Mock 模式用于验证页面同步链路，不会保存 Key，也不会产生真实费用。

## 接口

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/api/ai/health` | 服务状态与各厂商配置状态（Key 已脱敏） |
| GET | `/api/ai/config` | 同上，供设置弹窗使用 |
| POST | `/api/ai/config` | 保存 `{ provider, key }` |
| DELETE | `/api/ai/config?provider=openai` | 移除某个 Key |
| GET | `/api/ai/usage` | 汇总四家用量；`?refresh=1` 跳过 15 秒缓存 |
| POST | `/api/ai/test` | 测试单个厂商 `{ provider }` |

## 常见问题

**Q：为什么同步按钮提示“未连接”？**
桌面版正常启动后会自动监听 8765；浏览器预览需要单独运行 `server.js`。先打开「同步设置 → 测试连接」。

**Q：为什么 OpenAI 的花费有数字，Token 却比账单少？**
成本接口覆盖所有计费项，而 Token 只取 Completion 类接口；图片、音频、Embedding 等不在这条 Token 汇总里。卡片会标注“Token 部分统计”。

**Q：为什么 DeepSeek 只多了余额？**
DeepSeek 没有公开的历史用量接口，只有余额。不要为了“自动”去猜本月花费；保留手动记录更可靠。

**Q：同步会覆盖我手记的数字吗？**
会覆盖对应字段（花费/请求/Token），这是为了避免重复计数。DeepSeek 不会覆盖花费；OpenRouter 只覆盖 Key 级花费。
