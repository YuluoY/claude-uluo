---
name: video
version: 4.1.0
description: >-
  Motion-first explainer video pipeline (anti-PPT): borderless Remotion Stage + bold editorial
  illustration primitives (editorial-kit) + 5 motion primitives, dynamic state-machine scenes
  (FullBleedMedia/FlowCanvas/SplitRace/AppStage), multi-asset CLI (Iconify/Wikimedia/Imgflip/diagram),
  procedural micro-SFX, word-level TTS + ffmpeg ducking mix, and footage subtitle burn-in (zero local
  AI models). Use when asked to 做视频、出片、做讲解视频、科普短视频、口播视频、把文章/文稿做成视频、给录屏加字幕, or
  turn a script/topic into an animated video. Do NOT use for raw ffmpeg commands, standalone diagrams
  (use diagram), or web UI animation (use impeccable).
license: MIT
---

# Video — 粗线刊物动态讲解视频创作与工程管线

> **第一铁律：视频演过程，绝不做有声 PPT。** 每镜须有持续因果演进（静止超 `4.0s` 报 `[static_ppt_detected]`）；非字幕主画面仅留 **≤ 10 字短锚点**，绝不写文字墙或把口播原文搬上屏复读！

声、画、字与微音效共用唯一时间轴 `timeline.json`。全部命令执行 `python3 "<SKILL>/scripts/vp.py" [--project <目录>] <子命令>`（支持 `--json`；**勿把 `VP` 当命令**）。**先写后检、禁止翻源码**：按本文档与 `references/` 契约直接起草并跑 `vp.py check` 迭代纠错，**禁止预读 `scripts/vp/*.py` 或 `template/src/engine/*.tsx` 内部源码**。

## 创意导演与组件选型（大体量粗线刊物 + 内置剧场）

### 1. 核心机制首选：单文件多 `phase` 粗线刊物世界 TSX（120–220 行）
- 核心 3–5 镜优先用引擎自带**粗线刊物原语**（`<DotCanvas>` / `<StageHeader>` / `<HeroEntity>` / `<BoldToken>` / `<BoldTrack>` / `<BoldStream>` / `<BigStamp>`，从 `../engine` 直接导入，完整 Props 见 [references/scenes.md](references/scenes.md)）在 **1 个精简多 `phase` TSX（120–220 行）** 里演完同一视觉世界，共享坐标锚点防压盖、避免拆成 3–4 个重复文件或 6 镜拼 4 套画风。
- 可按需混搭 5 大动效原语（`<CameraRig>` / `<AnimatedPath>` & `<PacketFlow>` / `<LiveMeter>` / `<HighlighterWipe>` / `<KineticText>`，`emphasis` 传 `string \| string[]` 不可填布尔）+ `<AssetIcon>` + Remotion `spring()`/`interpolate()`；装依赖后 `vp.py check` 自动跑 `tsc --noEmit`（通用示范骨架见 [references/motion-director.md](references/motion-director.md)）。

### 2. 高动态内置剧场（按转折按需硬切，已拉齐粗线刊物重量）
- 仅在开场/转折确实增强对比时硬切以下内置剧场（默认已关闭 PPT 顶栏 `header` 与 `chapterBar`，长教程按需设 `overlays.chapterBar.enabled: true`；**勿在第 1 镜 `FullBleedMedia` 实拍后第 2 镜立刻切静态双卡打断情绪，也勿在角落挂微缩进度条分散焦点**）：

| 镜头意图 | 素材落盘方式 | 动态组件与核心形态 |
|---|---|---|
| 实拍 / 截图 / 热梗与动图 MP4 | `vp.py asset photo` / `meme` / `fetch` | **`FullBleedMedia`**（优先 `fullBleed: true` 全出血实拍/视频 + `kenBurns` + 荧光圈选 `highlight` + ≤10 字钩子）或 **`MemeCallout`** |
| 系统链路 / 协议 / 拥堵与提速 | 可选 `vp.py asset icon` 节点符号 | **`FlowCanvas`**（`headline, nodes[], edges[], phases[]`：粗描边大节点 + 发光流 + 定性/实时仪表） |
| 性能 / 架构分层对比 | 可选 `vp.py asset icon` 双侧图标 | **`SplitRace`**（`headline, left, right, winner, at`：省略 `durationSec` 自动隐藏 `%` 走定性大差距竞速） |
| 命令终端 / 浏览器安全锁 | 可选网页截图或录屏 `file` | **`AppStage`**（`variant: "terminal"\|"browser"`：终端打字滚屏；浏览器配 `lockState: "locking"` + `lockAt` 自动渲染渐进加密网页） |
| 局部细讲 / 代码高亮 / 真实数据 | `vp.py asset diagram` 或有出处数字 | `ImageFocus` / `CodeSnippet` / `BarChart` / `BigNumber` / `StatGrid` / `EventLine` |

- **旧静态文字卡严格限用**：`TitleCard`/`Statement`/`BulletList`/`CardGrid`/`FlowSteps`/`Compare`/`Definition` 仅作旧片兼容与极少量过渡；占比超 50% 且无动态场景报 `[ppt_heavy_storyboard]`。

## 入口路由与风格去锚定

| 入口 | 用户提供 | 核心路径 |
|---|---|---|
| **A · 从选题做起** | 主题或参考素材 | `init` → 拉素材 + 写动态场景/`storyboard.json` → `check` → `build` → `stills` → `render`（严禁编造数字） |
| **B · 已有完整文稿** | 现成口播稿 | **逐字忠于原稿**，仅做断句与分镜；读音修正用 `say`/`voice.pronunciations`，删改先征得同意 |
| **C · 录屏加字幕**（`--mode footage`） | 已有视频 + 字幕/转写 | `init --mode footage --source <视频>` → 导入外部 `.srt/.vtt/.json` 或在线转写 API → `build` → `render` |

- **快路径 & 风格去锚定**：要求一步出片时直接跑通全闭环不强行中断；严禁技术题无脑套暗黑紫光，首推编辑风 **`editorial`** / **`swiss`** / **`cobalt`** / **`paper`**，确需深色按需选 **`midnight`** / **`terminal`**（全量 17 套见 `vp.py styles`）。

## 多素材落盘 CLI 极简速查

全部落盘 `public/assets/` 并记账 `manifest.jsonl`，单行输出相对 `public/` 路径（详表见 [references/assets.md](references/assets.md)）：
- `vp.py asset icon <query|prefix:name> [--color auto|#hex] [--out <name>]` — Iconify 20万+ 矢量符号与 `simple-icons` 品牌标
- `vp.py asset photo "<query>" [--out <name>]` — 免密钥 Wikimedia/Openverse（配 env key 自动扩展 Unsplash/Pexels/Pixabay）
- `vp.py asset meme "<query>" [--out <name>]` / `vp.py asset fetch <url> [--out <name>]` — Imgflip 热梗或安全抓取（GIF/动图 WebP 自动转 30fps 静音 MP4）
- `vp.py asset diagram <file.mmd|.yaml> [--out <name>]` — 同仓 `diagram` 自动匹配明暗主题透明出图
- `vp.py asset list` — 查看已落盘账本；**离线/失败绝不留空容器**，回退至 `vp.py asset diagram` 或原生矢量 SVG。

## 动态分镜最小闭环

1. `vp.py init <目录> --title "…" --genre concept-explainer --style editorial`（更新 `brief.md`；装依赖一律用 **`vp.py setup`**，pnpm 约 10s，**严禁手敲 `npm install`**；算法演示按需读 `genres/algorithm/GENRE.md`）。
2. 拉取素材并编排 `storyboard.json`（优先 1 个精简多 `phase` 粗线刊物 `src/scenes/*.tsx` 登记于 `src/scenes/index.ts`，按转折穿插内置动态剧场）。最小动态镜头骨架：
   ```json
   {
     "shots": [{
       "id": "s1-flow", "chapter": "机制", "intent": "演示拥堵到畅通的因果切换", "visual": "粗线大节点间发光数据流突增",
       "source": { "type": "scene", "component": "FlowCanvas", "props": { "headline": "拥堵瞬间", "nodes": [{"id":"c","label":"客户端","tone":"accent"},{"id":"s","label":"服务端","tone":"ok"}], "edges": [{"from":"c","to":"s","style":"burst","label":"峰值"}] } },
       "sentences": [{ "text": "高峰请求一涌进来，链路瞬间飙红。" }]
     }]
   }
   ```
3. `vp.py check`（schema + 叙事/漂移告警 + 自动 `tsc --noEmit`）→ `vp.py build` → `vp.py stills --styles editorial,swiss,cobalt` → `vp.py render --preview` → `vp.py render`（版面 + 动态率 + 响度验收 `qa/report.md`）→ `vp.py cleanup`。

## 核心工程硬不变量

- **大体量粗线刊物法则（防蚂蚁图与风格拼贴）**：1920×1080 画布上核心实体宽 **`≥ 320px`**、移动胶囊 **`≥ 150×76px`**、标签字号 **`≥ 28px`**（主标 `76–86px`、实体标签 `36–44px`），**严禁画 70px 淡灰细框配 14px 蚂蚁字浮在 85% 空白里**；核心镜统一用粗线刊物原语保持画风连贯，不在角落挂微缩状态进度条。
- **三脚架稳态铁律（防眩晕、零漂移）**：**背景与已到位元素必须纹丝不动**——严禁对背景、网格、标题或已落定实体施加 `Math.sin()` 呼吸缩放、持续平移或无故浮动（违规报 `[camera_drift_risk]`）；只动因果事件、不动整张舞台，入场到位即锁死；`<CameraRig>` 默认 `'50% 50%'` 居中锚定，仅聚焦时单向缓推并停住，**禁往返呼吸缩放（`1→1.05→1`）**；跨镜靠干净硬切切换景别（全景机制 ↔ 局部特写 ↔ 全屏实景插切），避免全片 40 秒钉死单一构图。
- **唯一时间轴 & 零编造**：严禁给含口播镜头手写 `durationSec`；禁用 CSS 动画/`Math.random`/`Date`/外网热链；**严禁在 `LiveMeter`/`SplitRace` 编造假百分比或假秒数**，无出处时 `LiveMeter` 传 `valueLabel: "满载"|"阻塞"|"畅通"`、`SplitRace` 省略 `durationSec`。
- **微音效与零本地 AI 模型**：默认程序化微音效（`audio.sfx.auto: true`，`-21 dB`、提前 `120ms`、`0.45s` 限频；单镜/cue 覆写 `sfx` 或 `"none"`，`audio.bgm.file` 自动 ducking）；字幕防劈词用本机 Node `Intl.Segmenter`，转写仅用外部字幕或在线 API，严禁本机跑 Whisper/本地 NLP 模型。

## 按需查阅 references/

| 文件 | 何时读取 |
|---|---|
| [references/scenes.md](references/scenes.md) | **7 大粗线刊物原语（`editorial-kit`）完整 Props**、`<Stage>`、5 大动效原语与 `<AssetIcon>` |
| [references/motion-director.md](references/motion-director.md) | 4 大叙事范式、三脚架防眩晕法则、单镜 3 拍节奏与粗线刊物多 `phase` TSX 骨架 |
| [genres/concept-explainer/GENRE.md](genres/concept-explainer/GENRE.md) | `FullBleedMedia`/`FlowCanvas`/`SplitRace`/`AppStage`/`MemeCallout` 完整 props |
| [references/assets.md](references/assets.md) | 5 大素材通道参数、账本字段、SSRF/水印/SVG 闸门与离线回退 |
| [references/storyboard.md](references/storyboard.md) | `storyboard.json`、`fullBleed`/`chrome`、`cues`、`shot.sfx`/`cue.sfx` 与算法 `steps` |
| [references/design.md](references/design.md) / [references/explaining.md](references/explaining.md) | 版面几何、17 套风格选用、去 AI 味规则与讲解节奏 |
| [references/workflow.md](references/workflow.md) / [references/captions.md](references/captions.md) / [references/audio.md](references/audio.md) / [references/config.md](references/config.md) / [references/troubleshooting.md](references/troubleshooting.md) | 检查点、`footage`、字幕切分、混音、完整配置与排障 |
