---
name: video
version: 2.2.0
description: >-
  Engineering pipeline for structured explainer & narrated videos: React/Remotion frame-accurate scenes
  (PPT-grade layout geometry, 17 visual themes, automated overlap/overflow audit, progress chapter bar),
  word-level TTS narration (edge-tts or external audio), ffmpeg mixing & loudness normalization, and
  existing-footage subtitle burn-in via external SRT/VTT or cloud transcription API (zero local AI models).
  Use when the user asks to 做视频、出片、做讲解视频、算法讲解视频、科普短视频、口播视频、把文章/口播稿做成视频、
  给录屏对齐口播稿并加硬字幕、make an explainer video, or turn a script into a narrated video project.
  Do NOT use for raw ffmpeg transcoding/compression/trimming commands, standalone static diagrams (use diagram),
  or web UI animation/design (use impeccable).
license: MIT
---

# Video — 讲解视频工程化出片与字幕管线

**认知范式**：按入口路由（Router）+ 确定性编译管线（Compiler）+ 能力自适应策略（Playbook）。
核心理念：**声、画、字共用唯一时间轴 `timeline.json`**；一个视频即一个可版本化、可增量重渲的独立项目目录。

> 所有 CLI 命令统一执行 `python3 "<SKILL>/scripts/vp.py" [--project <视频目录>] <子命令>`（可加 `--json` 获取机器可读输出；**不要把缩写 `VP` 直接当命令敲进终端**）。

## 入口路由（按用户素材选路径）

| 入口 | 用户提供 | 核心路径 |
|---|---|---|
| **A · 从选题做起** | 主题或参考素材 | 建项目 → 按类型包写口播与分镜 → `check` → `build` → `render`（事实数字仅取自素材，严禁编造） |
| **B · 已有完整文稿** | 现成口播稿 | **口播逐字忠于原稿**，仅做断句与分镜；读音修正用 `say`/`voice.pronunciations`，删改先征得用户同意 |
| **C · 录屏/成品加字幕**（`--mode footage`） | 已有视频 + 字幕/转写 | `init --mode footage --source <视频>` → 导入外部 `.srt/.vtt/.json` 或在线转写 API（零本机本地模型）→ 校对 → `build` → `render` |

- **交互节奏与快路径**：常规长制作可在 4 个检查点（简报 / 口播分镜 / 静帧定风格 / 预览）停下确认；当用户明确要求**一步初始化、仅搭建可校验项目骨架、或直接出片**时，直接走完所需阶段并交付校验结果，不强行中断。

## 能力自适应与核心流程

0. **探测当前环境能力**：开工前记录当前会话可用能力（生图 / 生视频 / 生语音，无则记“无”）。模型本身具备生图/生视频/高质量 TTS 时，只替换对应镜头的 `source` 或音频来源，仍复用本管线的时间轴、字幕与混音验收。
1. **初始化项目**：`python3 "<SKILL>/scripts/vp.py" init <目录> --title "…" --genre <类型> [--style <风格>] [--preset <预设>]`
   - 实时查看全部选项：`vp.py genre list` / `vp.py styles`（当前内置 **17 套风格**）/ `vp.py presets`。
   - 初始化后同步更新 `brief.md` 填写真实选题与能力，不要留下模板占位符。
2. **先闭环分镜再扩展自定义画面（Storyboard-First，核心提速原则）**：
   - **优先用内置 `concept-explainer` 场景**迅速写出完整 `storyboard.json` 并先跑通 `vp.py check` 闭环，**不要在 `storyboard.json` 为空时先手写大型自定义 `src/scenes/*.tsx`**（待 `check` 零错误后，强模型可按需扩展专属视觉动画场景）。
   - 常用开箱场景：`TitleCard`（`title, subtitle`）、`Statement`（`text, emphasis[]`）、`Definition`（`term, definition, example`）、`FlowSteps`（`title, steps:[{label, detail}]`）、`Compare`（`title, left:{title,points[]}, right:{title,points[]}, verdict`）、`CardGrid`（`title, cards:[{title, text}]`）、`BulletList`（`title, items[]`）。
   - 最小合法 `storyboard.json` 骨架（无需先通读全部参考文档即可零错起手）：
     ```json
     {
       "shots": [
         {
           "id": "s1-intro", "chapter": "开场",
           "intent": "建立直观冲突与主题", "visual": "主标题卡片点明核心问题",
           "source": { "type": "scene", "component": "TitleCard", "props": { "title": "主题", "subtitle": "一句核心问题" } },
           "sentences": [{ "text": "第一句口播，12到35字为宜。" }]
         }
       ]
     }
     ```
   - 算法逐行演示类按需再读 `genres/algorithm/GENRE.md` 写 `src/algo/<id>/` 并跑 `vp.py trace`。
3. **分镜强校验**：运行 `python3 "<SKILL>/scripts/vp.py" --project <目录> check`（退出码 `0` 表示 schema、镜头与句段合法，并生成 `script.md`）。
4. **配音与时间轴**：`vp.py --project <目录> build`（按内容签名增量构建，只重跑改动部分）。
5. **选风格与版面审帧**：`vp.py --project <目录> stills --styles a,b,c`，版面检测压盖/越界/溢出必须清零。
6. **预览与成片验收**：`vp.py --project <目录> render --preview` → `render`（自动版面检测 + 混音响度 + 抽帧验收 `qa/report.md`）。可选 Mute Test（`build --textless && stills`）检验图形自解释能力。
7. **封面与清理**：有生图能力时生成 `cover/background.png` 并 `vp.py cover`；收尾 `vp.py cleanup`（保留 `audio/tts/` 与源码）。

## 核心硬规则（不变量）

- **唯一时间轴**：画面切换、字幕与配音全部派生自 `timeline.json`；**严禁给含口播的镜头手写固定 `durationSec`**。
- **先定关系再选画面**：每个镜头的 `intent` 明确要讲清的因果/对比/结构关系；开场与节奏由内容关系决定，不机械套用上一支片子的固定开场话术或冗余路线图复用。
- **零编造与读显分离**：不编造素材外的数字与引用；字幕显示原文，读法异常用 `say` 或 `voice.pronunciations` 覆盖。
- **确定性逐帧画面**：Remotion 场景动画仅由帧号与提示点计算，禁用 CSS 动画、`Math.random`、`Date`；版面位置与字号按画幅计算，版面检测不通过不出片。
- **零本地 AI 模型**：语音转写/对齐仅使用外部 `.srt`/`.vtt`/`.json` 或在线兼容 API（环境变量 `OPENAI_API_KEY` / `ASR_API_KEY`），严禁在本机下载或运行本地 Whisper 模型。
- **依赖边界**：Python 3.9+、Node 18+、pnpm/npm、ffmpeg、`edge-tts`（若不可用可切 `voice.engine: "external"` 或 `"none"`）；需要逻辑示意图时可配合 `diagram` 技能导出图片。

## 常用配置速查（`video.config.json`）

只写需要覆盖的字段，合并顺序为 `默认 → 用户级 → 平台预设 → 项目配置`（`vp.py config` 查看生效值）：
- `preset`：`landscape-1080p` / `landscape-720p` / `landscape-1440p` / `landscape-4k` / `portrait-1080x1920` / `portrait-3x4` / `square-1080`
- `style`：内置 **17 套**（默认 `paper`；深色技术常用 `midnight`、`terminal`、`neon`；结构化/数据常用 `swiss`、`cobalt`、`electric`；人文/长讲解常用 `editorial`、`biennale`、`forest`、`notebook` 等，以 `vp.py styles` 实测列表为准）
- `voice`：`voice.engine`（`edge` / `external` / `none`）、`voice.voice`、`voice.rate`
- `captions`：`captions.style`、`captions.maxCharsPerLine`、`captions.render`（`hard` / `soft` / `both`）
- `overlays`：`overlays.chapterBar`（默认开启刻度尺进度条）、`overlays.watermark`、`overlays.progressBar`

## 按需查阅 references/

| 文件 | 何时读取 |
|---|---|
| [references/storyboard.md](references/storyboard.md) | 编写 `storyboard.json` 字段结构、镜头类型与提示点绑定 |
| [references/explaining.md](references/explaining.md) | 现象→原理→术语→反例讲解结构、开头与节奏设计 |
| [references/design.md](references/design.md) | 版面几何、17 套风格选用与章节条样式 |
| [references/workflow.md](references/workflow.md) | 完整多阶段检查点、footage 流程与增量重跑规则 |
| [references/scenes.md](references/scenes.md) | 自定义 React/Remotion 场景引擎 API |
| [references/captions.md](references/captions.md) / [references/audio.md](references/audio.md) | 字幕切分、TTS 缓存与 BGM 混音细节 |
| [references/config.md](references/config.md) / [references/troubleshooting.md](references/troubleshooting.md) | 完整配置参考与环境排障 |
