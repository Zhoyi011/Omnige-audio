# Audio Stream Resolver (Next.js App Router Backend)

独立的 Next.js（App Router + TypeScript）纯音频直链解析后端服务，用于配合移动端 App（环境变量 `VITE_AUDIO_RESOLVER_ENDPOINT`）进行音频直链校验、候选排序与上游适配器路由，支持开箱即用的 CORS 跨域及 Render 一键部署。

---

## 目录结构

```text
.
├── app/
│   ├── api/
│   │   ├── health/
│   │   │   └── route.ts          # Render 健康检查接口 (GET / OPTIONS)
│   │   └── resolve/
│   │       └── route.ts          # 主音频解析接口 (POST / GET / OPTIONS)
│   ├── globals.css               # Tailwind v4 全局样式
│   ├── layout.tsx                # 根布局与字体/SEO 配置
│   └── page.tsx                  # 交互式接口测试控制台与部署指引页
├── components/
│   └── ResolverConsole.tsx       # 接口联调控制台 UI
├── lib/
│   ├── cors.ts                   # CORS 响应头与 OPTIONS 预检工具
│   ├── utils.ts                  # 通用样式工具
│   └── resolvers/
│       ├── types.ts              # 请求/响应与适配器接口类型定义
│       ├── validation.ts         # HTTPS/SSRF 校验、MIME 映射、过期过滤与优先级排序
│       ├── direct-adapter.ts     # 直链与入参 candidates 校验适配器
│       ├── upstream-adapter.ts   # 环境变量驱动的上游/分平台/兜底适配器
│       ├── pipeline.ts           # 核心解析管道（GET/POST 统一复用，异常兜底）
│       └── pipeline.test.ts      # 单元测试 (node:test)
├── .env.example                  # 环境变量模板
├── next.config.ts                # Next.js 配置
├── package.json                  # 依赖与构建/启动脚本
└── README.md                     # 部署与联调说明文档
```

---

## 一、核心接口契约

### 1. 健康检查：`GET /api/health`

用于 Render Web Service 的 Health Check Path，返回 HTTP 200：

```json
{
  "ok": true,
  "service": "audio-resolver",
  "timestamp": "2026-12-17T10:50:00.000Z",
  "adapters": [
    { "name": "direct-stream", "enabled": true },
    { "name": "platform-router", "enabled": false },
    { "name": "upstream-resolver", "enabled": false },
    { "name": "fallback-resolver", "enabled": false }
  ]
}
```

### 2. 主解析接口：`POST /api/resolve` 与 `GET /api/resolve`

#### `POST` 请求体示例

```json
{
  "url": "https://cdn.example.com/stream.m4a",
  "platform": "youtube",
  "id": "xxx",
  "title": "歌曲名",
  "artist": "歌手名",
  "preferFormats": ["m4a", "mp3", "aac", "ogg", "opus"]
}
```

也支持直接传入 `candidates` 数组（将自动过滤非 `https://`、内网地址及已过期链接，并按 `preferFormats` 与 `bitrate` 排序）。

#### `GET` 查询参数示例

支持通过 Query String 传入 `url`、`platform`、`id`、`title`、`artist`、`preferFormats`（逗号分隔）：

```text
/api/resolve?url=https%3A%2F%2Fcdn.example.com%2Fstream.m4a&platform=direct&preferFormats=m4a,mp3
```

#### 成功响应（HTTP 200）

```json
{
  "audioUrl": "https://example.com/stream.m4a",
  "mimeType": "audio/mp4",
  "durationSeconds": 240,
  "expiresAt": 1760000000000,
  "headers": {},
  "candidates": [
    {
      "url": "https://example.com/stream.m4a",
      "mimeType": "audio/mp4",
      "bitrate": 128,
      "headers": {}
    }
  ]
}
```

#### 解析失败或输入非法响应（HTTP 400 / 404 / 502）

绝不抛出未捕获异常崩溃，始终返回结构化 JSON 供移动端安全回退至网页内嵌播放器：

```json
{
  "error": "no_audio_stream",
  "message": "No playable https:// direct audio stream could be resolved for the supplied input."
}
```

---

## 二、模块化解析适配器扩展

所有解析适配器位于 `lib/resolvers/` 并遵循 `ResolverAdapter` 接口，按优先级依次执行：

1. **`direct-stream`**（`lib/resolvers/direct-adapter.ts`）：优先校验请求中的 `url` 或 `candidates` 是否已是合法的公开 `https://` 音频直链（支持 `.m4a`、`.mp3`、`.aac`、`.ogg`、`.opus`、`.wav`、`.flac`）。
2. **`platform-router`**（`lib/resolvers/upstream-adapter.ts`）：通过环境变量 `CUSTOM_PLATFORM_RESOLVERS_JSON` 按 `platform` 分发至不同的自定义 HTTPS 解析服务。
3. **`upstream-resolver`**（`lib/resolvers/upstream-adapter.ts`）：将非直链请求转发至 `UPSTREAM_RESOLVER_URL`（可选携带 `UPSTREAM_RESOLVER_TOKEN`）。
4. **`fallback-resolver`**（`lib/resolvers/upstream-adapter.ts`）：当主适配器未命中时，请求 `FALLBACK_RESOLVER_URL` 作为兜底解析源。

如需新增自定义平台适配器，只需在 `lib/resolvers/` 下新建模块并实现 `ResolverAdapter`，然后注册到 `lib/resolvers/pipeline.ts` 的 `DEFAULT_ADAPTERS` 数组即可。

---

## 三、部署到 Render 指南

### 1. 创建 Web Service

1. 将代码推送至 GitHub / GitLab 仓库。
2. 登录 [Render Dashboard](https://dashboard.render.com/)，点击 **New +** -> **Web Service**，关联该仓库。
3. 填写以下配置：
   - **Runtime**: `Node`
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm run start`
   - **Health Check Path**: `/api/health`

> 注：如果保留了 `next.config.ts` 中的 `output: 'standalone'` 且希望用 standalone 模式启动，Start Command 可改为 `node .next/standalone/server.js`；或移除 `output: 'standalone'` 后直接使用 `npm run start`（Render 会自动注入 `PORT` 环境变量，`next start` 会自动监听该端口）。

### 2. 配置 Environment Variables（环境变量）

在 Render 服务页面的 **Environment** 标签页按需添加（均不要硬编码在代码中）：

| 变量名 | 必填 | 说明 |
| --- | --- | --- |
| `CORS_ALLOW_ORIGIN` | 否 | 允许跨域的来源，默认为 `*`；若需限制前端域名，可填逗号分隔列表 |
| `UPSTREAM_RESOLVER_URL` | 否 | 主上游音频解析服务 HTTPS 地址 |
| `UPSTREAM_RESOLVER_TOKEN` | 否 | 上游解析服务的 Bearer Token |
| `UPSTREAM_RESOLVER_TIMEOUT_MS` | 否 | 上游请求超时毫秒数，默认 `8000` |
| `FALLBACK_RESOLVER_URL` | 否 | 兜底解析服务 HTTPS 地址 |
| `FALLBACK_RESOLVER_TOKEN` | 否 | 兜底解析服务的 Bearer Token |
| `CUSTOM_PLATFORM_RESOLVERS_JSON` | 否 | 按平台分发的 JSON 映射，例如 `{"youtube":"https://..."}` |

### 3. 配置 GitHub Secret `VITE_AUDIO_RESOLVER_ENDPOINT`

Render 部署完成后会生成一个公网域名（例如 `https://my-audio-resolver.onrender.com`）：

1. 打开你的移动端 / 前端 App 所在的 GitHub 仓库。
2. 进入 **Settings** -> **Secrets and variables** -> **Actions**。
3. 点击 **New repository secret**：
   - **Name**: `VITE_AUDIO_RESOLVER_ENDPOINT`
   - **Secret**: `https://my-audio-resolver.onrender.com/api/resolve`
4. 重新触发构建即可生效。

---

## 四、本地与线上联调测试

### 本地启动与单元测试

```bash
# 安装依赖
npm install

# 运行解析管道单元测试
npx --yes tsx --test lib/resolvers/pipeline.test.ts

# 启动开发服务器 (http://localhost:3000)
npm run dev
```

### `curl` 测试示例

1. **健康检查**：

```bash
curl -i http://localhost:3000/api/health
```

2. **`POST /api/resolve`（直链校验与返回）**：

```bash
curl -i -X POST http://localhost:3000/api/resolve \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://cdn.example.com/audio/demo.m4a?expire=1893456000",
    "platform": "direct",
    "id": "track-001",
    "title": "Demo Song",
    "artist": "Demo Artist",
    "preferFormats": ["m4a", "mp3", "aac", "ogg", "opus"]
  }'
```

3. **`GET /api/resolve`（浏览器直接访问或 curl 测试）**：

```bash
curl -i "http://localhost:3000/api/resolve?url=https%3A%2F%2Fcdn.example.com%2Faudio%2Fdemo.mp3&platform=direct&title=Demo"
```

4. **CORS 预检 (`OPTIONS`) 验证**：

```bash
curl -i -X OPTIONS http://localhost:3000/api/resolve \
  -H "Origin: https://your-mobile-app.example.com" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: Content-Type"
```

线上测试只需将 `http://localhost:3000` 替换为你的 Render 服务地址（如 `https://my-audio-resolver.onrender.com`）。
