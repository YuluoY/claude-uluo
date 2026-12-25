# 多素材与图解落盘（`vp.py asset`）

所有外部素材与图解统一通过 `vp.py asset`（或本地文件拷贝）落盘至项目 `public/assets/`，Remotion 场景仅通过 `staticFile(...)` 读取本地文件，**严禁外网热链**。成功时 CLI 仅输出 1 行摘要（`resolved <kind> -> <rel_path> (<source>, <WxH>, <license>)`）以控制上下文体积；加 `--json` 获取完整元数据。

## 5 大素材通道

| 通道 | 子命令 | 数据源与认证 | 落盘位置 | 典型用途 |
|---|---|---|---|---|
| **矢量符号** | `asset icon <query\|prefix:name>` | Iconify 20万+ 开源图标（免密钥；优先 `lucide` / `tabler` / `ph` / `mdi` / `simple-icons`） | `public/assets/icons/<name>.svg` | `TitleCard` / `FlowSteps` / `CardGrid` / `Compare` 的 `icon`、自定义场景 `<AssetIcon>` |
| **实拍照片** | `asset photo "<query>"` | 免密钥 Wikimedia Commons + Openverse；配置 `UNSPLASH_ACCESS_KEY` / `PEXELS_API_KEY` / `PIXABAY_API_KEY` 时 `auto` 自动优先使用 | `public/assets/images/<name>.<ext>` | 行业实拍、历史场景、背景图，配 `ImageText` / `ImageFocus` / `source.type: "image"` |
| **梗图 / 动图** | `asset meme "<query>"` | 免密钥 Imgflip 经典模板模糊匹配（内置中英文情绪词映射）；配置 `GIPHY_API_KEY` / `KLIPY_API_KEY` 自动优先检索动图 | 静图入 `images/`，动图转 MP4 入 `clips/` | 情绪反转、痛点破冰，配 `MemeCallout`（支持图片与循环静音 MP4） |
| **安全直拉** | `asset fetch <url>` | 任意合规 `http`/`https` 公开图片、SVG、GIF、动图 WebP 或视频 | 按真实类型自动分流至 `icons/` / `images/` / `clips/` | 指定开源文档配图、产品官网图、公开演示片段 |
| **自动主题图解** | `asset diagram <src_file>` | 调用同仓 `skills/diagram/scripts/diagram.py`，按项目主题 `dark` 自动匹配深/浅配色渲染透明背景 PNG | `public/assets/diagrams/<name>.png` | 架构图、时序图、分层图、雷达/桑基图，配 `ImageText` / `ImageFocus` |

> **本地产品截屏 / 录屏**：直接复制到项目 `public/assets/images/` 或 `public/assets/clips/`，在 `storyboard.json` 按相对 `public/` 路径引用即可。

## CLI 参数速查

```bash
# 1. 图标：支持 prefix:name 精确指定或英文关键词搜索；--color 默认 auto（取项目主题强调色），也可写 #RRGGBB 或 none
python3 "<SKILL>/scripts/vp.py" --project <dir> asset icon lucide:shield-check --color auto --out shield
python3 "<SKILL>/scripts/vp.py" --project <dir> asset icon simple-icons:rust --out rust-logo

# 2. 实拍图：--source 可选 auto(默认) | wikimedia | openverse | unsplash | pexels | pixabay
python3 "<SKILL>/scripts/vp.py" --project <dir> asset photo "server room data center" --out datacenter

# 3. 梗图与反应动图：支持中英文情绪词（如 shocked / choice / waiting / 震惊 / 崩溃 / 甩锅 / 纠结）
python3 "<SKILL>/scripts/vp.py" --project <dir> asset meme "震惊" --out reaction-shock

# 4. 安全抓取 URL（GIF / 动图 WebP 自动转 30fps 静音 MP4）
python3 "<SKILL>/scripts/vp.py" --project <dir> asset fetch "https://example.org/demo.gif" --out demo-loop

# 5. 同仓图解：--mode 可选 auto(默认) | mermaid | layered | generate；generate 模式下用 --type 指定图表类型
python3 "<SKILL>/scripts/vp.py" --project <dir> asset diagram arch.mmd --out arch
python3 "<SKILL>/scripts/vp.py" --project <dir> asset diagram layers.yaml --mode layered --out stack
python3 "<SKILL>/scripts/vp.py" --project <dir> asset diagram data.yaml --mode generate --type radar --out radar

# 6. 查看项目已落盘素材账本
python3 "<SKILL>/scripts/vp.py" --project <dir> asset list
```

## 素材账本（`public/assets/manifest.jsonl`）

每次 `vp.py asset` 成功落盘都会以文件锁追加一行 JSON 到 `public/assets/manifest.jsonl`，用于复现、去重与版权署名核查：

| 字段 | 说明 |
|---|---|
| `id` / `kind` | 唯一标识与类别（`icon` / `photo` / `meme` / `image` / `clip` / `diagram`） |
| `file` | 相对 `public/` 的本地路径（可直接填进 `storyboard.json` 或 `<AssetIcon src>`） |
| `source` / `url` | 来源标识（如 `iconify:lucide:shield-check`、`wikimedia`、`diagram:mermaid:default`）与原始下载链接 |
| `license` / `attribution` | 许可协议（ISC / MIT / CC-BY / Unsplash / project-generated 等）与署名信息 |
| `sha256` / `width` / `height` / `createdAt` | 文件内容哈希、实测像素宽高与 UTC 时间戳 |

## 安全与质量闸门

- **SSRF 防护**：仅放行 `http`/`https`，拦截 `localhost`/`.local`/`.internal`；经 DNS 解析拒绝私有、回环、链路本地、组播与保留 IP，HTTP 重定向全程二次校验。
- **水印图库黑名单**：直接拒绝 `shutterstock.com`、`gettyimages.com`、`istockphoto.com`、`dreamstime.com`、`alamy.com`、`123rf.com`、`vcg.com` 及包含这些品牌标签的子域。
- **SVG 安全净化**：经 XML 解析移除 `DOCTYPE`/`ENTITY`、`<script>`/`<foreignObject>`/`<iframe>`/`<object>`/`<embed>`/`<audio>`/`<video>`、所有 `on*` 事件属性及 `javascript:`/`vbscript:`/`data:text/html` URI。
- **分辨率与体积限制**：`photo` 强制要求真实静态位图且长边 `>= 640px`（不达标自动跳过尝试下一候选）；体积上限 SVG `2 MB`、静态图 `25 MB`、视频/动图 `60 MB`。
- **动图确定性转码**：GIF 与动图 WebP 自动经 ffmpeg 转为 CFR `30fps`、`yuv420p`、`libx264`、`+faststart` 的静音 MP4，避免 Remotion 逐帧渲染时动图丢帧或时序飘移。
- **路径与文件名隔离**：`--out` 仅允许文件名（自动清洗为安全 slug），禁止 `/`、`\`、`..` 路径穿越。

## 离线与弱网回退策略（零空框原则）

网络不通、接口超时或候选均未通过质量闸门时，`vp.py asset` **绝不写入空文件或残缺文件**，返回非零退出码并输出 `fallback: use diagram or inline SVG`。此时按以下优先级处理：

1. **优先本地图解**：改用 `vp.py asset diagram <file.mmd|.yaml>` 离线渲染透明背景 PNG，配合 `ImageText` 或 `ImageFocus`。
2. **其次原生矢量场景**：在 `src/scenes/<Name>.tsx` 中手写克制的 `<svg>` 结构示意图（可结合 `useDrawProgress` 做路径自绘）。
3. **严禁空容器**：绝不留下缺失文件、破图占位符或为了凑图强塞无关低质图。
