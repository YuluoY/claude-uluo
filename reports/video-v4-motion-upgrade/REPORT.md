# `skills/video` v4.0 去 PPT 化动态创作升级与三代真机演进报告

> **核心结论**：v3.0 虽已大幅去 AI 味，但客观像素采样暴露出本质瓶颈——**v2.2 与 v3.0 仍停留在 8.5%–14.0% 动态率的“有声/杂志风 PPT”范式**。本次 v4.0 彻底重构视觉引擎与导演契约，推出 **无边框全画幅 `<Stage>` + 5 大 Seek-safe 动效原语 + 4 大动态状态机舞台 + 全出血实拍视频/图片混编 + 像素级动态率 QA**，在强模型上实现从“PPT”到“真动态视频”的质变：
> - **强模型上限跃迁至 100% 动态真视频**：`gpt-6.3-astra (medium)` 在 HTTPS 与 Docker 两支不同选题/画幅片中均达 **100.0% 主内容区像素动态率（0 镜静态 PPT，`maxStatic=0.0s`）**，独立 `Pro` 多模态观片评分达 **审美 86 (`+48`) / 完成度 91 (`+9`) / 去 AI 味 85 (`+63`) / 真视频感 88**（Docker 新选题 **83 / 90 / 81 / 80**）。
> - **快模型下限动态率提升 6.3×，并透明收口全部暴露短板**：`GLM-5.3-Flash (low)` 像素动态率从 v2.2 的 **8.5% 跃升至 53.8%**，但独立盲评实事求是暴露出缺全出血实拍、编造假百分比、首轮误跑 `npm install` 超时与 `AND` 漏判死图 4 项真实问题；本轮已完成 1 Blocker + 8 Warning/视觉缺陷全量代码与契约收口。

---

## 1. 三代架构演进（v2.2 → v3.0 → v4.0）

```mermaid
flowchart LR
  subgraph V2["v2.2 基线 · 有声 PPT (动态率 8.5%)"]
    direction TB
    a1["固定 Slide 页眉/水印"]
    a2["纯文字卡复读 + 蓝紫暗黑锚定"]
    a3["0 素材 + 纯干声 + 中文劈词"]
  end

  subgraph V3["v3.0 过渡 · 杂志风 PPT (动态率 12–14%)"]
    direction TB
    b1["去 AI 味编辑风 + 取消巨型水印"]
    b2["多素材 CLI + 微音效 + Intl.Segmenter"]
    b3["仍是静图/卡片轮播 (4–5 镜静态)"]
  end

  subgraph V4["v4.0 质变 · 全画布动态剧场 (上限 100%)"]
    direction TB
    c1["无边框全画幅 Stage + 5 大动效原语"]
    c2["跨镜连续世界 TSX + 4 大动态状态机"]
    c3["fullBleed 全画幅实拍视频/图片混编"]
    c4["像素级动态率 QA + tsc 自动类型兜底"]
  end

  V2 -->|"去 AI 味 + 补素材/音效"| V3
  V3 -->|"撕掉 PPT 枷锁 + 解放连续帧创作"| V4
```

### v4.0 关键工程能力落地
- **解放强模型全画布连续帧创作**：取消旧版“禁止先写 TSX”限制；推出无边框全画幅 `<Stage>`、`useStage()` 与 5 大 Seek-safe 原语（`<CameraRig>`、`<AnimatedPath>` & `<PacketFlow>`、`<LiveMeter>`、`<HighlighterWipe>`、`<KineticText>`）；项目存在自定义 `src/scenes/*.tsx` 时 `vp.py check` 自动执行 `tsc --noEmit` 兜底。
- **快模型高下限动态状态机**：内置 4 个持续演进组件——`FullBleedMedia`（默认 `fullBleed: true` 自动隐顶栏 + 白字深色胶囊字幕 + `kenBurns` 推镜 + Vox 荧光圈选）、`FlowCanvas`（发光数据包流 + 定性/实时仪表）、`SplitRace`（竞速对比 + 分层弹性堆叠）、`AppStage`（打字机终端 / 弹簧落锁浏览器）。
- **像素级真动态门禁**：`media.py` 的 `measure_shot_motion` 单次 ffmpeg 管道裁除顶栏与字幕带后以 `4fps` 采样主内容区灰度差，`qa.py` 自动输出逐镜动态率与 `[static_ppt_detected]`；`narrative_qa.py` 新增 `[ppt_heavy_storyboard]`、`[partial_at]`、`[undefined_cue_at]` 软告警。

---

## 2. 三代同标尺客观动态率 + 独立 `Pro` 多模态实测对比

全部生产评测保持**零实现暗示、非最大推理强度**，由同一套像素动态率脚本（裁去章节条与字幕带）+ 独立多模态强模型（`Pro` 观片试听）打分：

| 代际 / 模型与配置 | 选题与视觉构成 | 像素动态率 | 静态 PPT 镜 | 视觉审美 | 工程完成度 | 去 AI 味 | 真视频感 |
|---|---|---:|---:|---:|---:|---:|---:|
| **v2.2 基线** · `GLM-5.4` (`midnight`) | HTTPS（5 镜纯文字卡，0 素材） | **8.5%** | 5 / 5 | **38** | **82** | **22** | — |
| **v3.0 下限** · `GLM-5.3-Flash` (`low`, `editorial`) | HTTPS（6 图标 + 2 Mermaid 静图） | **14.0%** | 4 / 6 | **66** (`+28`) | **86** (`+4`) | **64** (`+42`) | — |
| **v3.0 上限** · `gpt-6.3-astra` (`medium`, `cobalt` 9:16) | Docker（鲸标 + 5 图标 + 3 架构静图） | **12.2%** | 5 / 5 | **78** (`+40`) | **89** (`+7`) | **76** (`+54`) | — |
| **v4.0 上限** · `gpt-6.3-astra` (`medium`) | HTTPS（手写 `Relay.tsx` 240L 跨镜世界 + 5 张 2000px 实拍图） | **100.0%** (`maxStatic=0.0s`) | **0 / 4** | **86** (`+48`) | **91** (`+9`) | **85** (`+63`) | **88** |
| **v4.0 上限** · `gpt-6.3-astra` (`medium`) | Docker（`ColdStart.tsx` + `Cutaway.tsx` + Pexels 1080p 实拍视频 + 3 实拍 + 2 图标） | **100.0%** (`maxStatic=0.0s`) | **0 / 8** | **83** (`+45`) | **90** (`+8`) | **81** (`+59`) | **80** |
| **v4.0 下限** · `GLM-5.3-Flash` (`low`) | HTTPS（2 镜自定义 TSX + `SplitRace` + `FlowCanvas`） | **53.8%**（v2.2 的 **6.3×**） | 见下剖析 | **52** | **74** | **38** | **32** |

### 诚实剖析：`GLM-5.3-Flash (low)` 暴露的 4 项真实短板与根因收口

虽然快模型自主写出了 2 镜自定义 TSX 并把主画面动态率拉升至 **53.8%**，但独立盲评实事求是仅给出 **审美 52 / 完成度 74 / 去 AI 味 38 / 真视频感 32**，精准暴露出 4 个必须根治的问题，已全部在本轮收口：

1. **未启用 `fullBleed` 且缺少全画幅实拍素材**：快模型停留在浅白底 + 顶部章节条构图，缺少真实实拍照片/视频画面带来的呼吸感 → **已在 `SKILL.md` / `GENRE.md` 明确优先使用 `fullBleed: true` + `vp.py asset photo/meme/fetch` 全画幅实拍/视频替代纯白底顶栏构图**。
2. **仪表与竞速中编造假数字**：模型在 `LiveMeter` / `SplitRace` 中写出了无出处的 `CPU 136%`、`安全性 92%`、`2.60s` → **已在 `LiveMeter` / `FlowCanvas` 新增定性状态词 `valueLabel`（如 `"满载"`/`"阻塞"`/`"畅通"`）与百分比 `[0, 100]` 硬钳位，`SplitRace` 缺省 `durationSec` 自动切换定性推进文案，并在 `SKILL.md` 写死零编造红线**。
3. **`static_ppt_detected` 的 `AND` 条件漏判 3.25s 静止段**：某镜出现 `3.25s` 连续静止但因整镜动态率 ≥ 25% 未被标出 → **已将 `qa.py` 判定条件由 `AND` 改为 `OR`（`longestStaticSec >= static_warn_sec or activeRatio < 0.25`）**。
4. **首轮 240s 超时源于快模型误跑 `npm install`**：绕开 pnpm 导致装依赖耗时约 120s → **已在 `SKILL.md` 明确装依赖一律执行 `vp.py setup`（pnpm 约 10s，严禁手敲 `npm install`）**。

---

## 3. 双独立审查（`Pro` 观片试听 + `/modern-web-guidance` 代码审查）收口清单

本轮双独立审查共定位 **1 处 Blocker** 与 **8 处 Warning / 视觉缺陷**，全部完成修复：

| 级别 | 模块 / 文件 | 定位问题 | 收口修复 |
|---|---|---|---|
| **Blocker 1** | `scripts/vp/qa.py` | `static_ppt_detected` 误用 `AND` 条件，漏判长达 `3.25s` 的连续静止死图 | 改为 `longestStaticSec >= static_warn_sec or activeRatio < 0.25`，静止或低动态任一命中即告警 |
| **Warning 1** | `template/src/engine/Stage.tsx` | 开启顶/底水印时，1080p 下 `<Stage>` `safeRect` 可能与水印区重叠 | `computeStageMetrics` 精确扣减启用水印边界高度，杜绝水印压盖 |
| **Warning 2** | `engine/motion-kit.tsx`、`FlowCanvas.tsx` | `LiveMeter` 缺乏定性状态展示且 `displayValue` 数值未钳位，易现 `136%` 假数据 | 新增 `valueLabel?: string`（不拼接 `%`）并对数值百分比强制 `[0, 100]` 钳位 |
| **Warning 3** | `components/SplitRace.tsx` | 未提供真实 `durationSec` 时仍显示虚拟秒表，且纯 ease-out 中段读数失真 | 缺省 `durationSec` 切换定性推进文案；采用 50% 线性 + 50% ease-out 混合缓动 |
| **Warning 4** | `engine/Captions.tsx` | `fullBleed` 下若用户显式传 `background: "transparent"/"none"` 需尊重覆盖 | 仅在 `style.background === null` 时注入自动深色胶囊底 `rgba(8, 12, 22, 0.74)` |
| **Warning 5** | `scripts/vp/narrative_qa.py` | 未定义 cue 检查漏掉 `lockAt`、`highlight.at` 与 `edges[*].until` | 扩展 `_referenced_cue_ids` 覆盖上述全部嵌套与顶层 cue 字段 |
| **Warning 6** | `scripts/vp/textproc.py`、`captions.py` | 中英混排技术短语（如 `CPU 缓存`）与单字结果补语（如 `切换成`）偶发误切 | 新增 `PROTECTED_MIXED_PHRASES` 保护表与 `RESULT_COMPLEMENTS` 断行惩罚 |
| **Warning 7** | `scripts/vp/media.py` | `measure_shot_motion` 异常中断时存在 ffmpeg 子进程与管道未彻底回收隐患 | 补全 `try/except/finally` 异常 `proc.kill()` + `wait()` + 流关闭 |
| **Warning 8** | `SKILL.md`、`GENRE.md`、`scenes.md` | 快模型误敲 `npm install` 超时、缺少假数字禁令与全出血实拍优先引导 | 明确 `vp.py setup`（pnpm ~10s）、写死 `LiveMeter`/`SplitRace` 零编造并同步 `valueLabel` 与全出血实拍优先规范 |

---

## 4. 最终门禁核验

| 检查项 | 命令 / 依据 | 实测结果 |
|---|---|---|
| 仓库 Strict 静态门禁 | `node scripts/skill-lint.mjs --strict` | **8/8 passed（0 error, 0 warning）** |
| 全量扩展打包验证 | `node scripts/build.mjs && rm -rf dist` | **14/14 zip 打包通过**，`dist/` 已清理 |
| 零本地 AI 模型红线 | 全仓静态扫描与依赖核查 | **100% 合规**（字幕防劈词采用 Node `Intl.Segmenter`，微音效纯 Python stdlib 合成） |

---

## 5. v4.0.1 三脚架稳态与防眩晕收口（用户看片实测反馈）

### 5.1 用户原始观感反馈与 4 项根因定位

用户在真机审看 v4.0 成片后提出精准反馈：**“元素或背景总在播放中微微漂移、放大缩小，让人觉得很晕且不稳定。”** 逐层排查引擎、QA 与示例后，锁定 4 处根因：

1. **`CameraRig` 默认左上角锚点导致对角漂移**：原 `transformOrigin: '0 0'` 在 `scale` 放大时将整张画面向右下方拽偏，产生持续飘移错觉。
2. **自定义 TSX 中的伪动态呼吸与点阵平移**：旧版生成场景（如 `https-v4/Relay.tsx`、`docker-v4/Cutaway.tsx`）对已落定元素施加 `Math.sin()` 呼吸缩放，且对背景 SVG `<pattern x={-t * 7}>` 做连续滚动平移。
3. **过神经的静止告警倒逼模型造假动**：原 `staticShotWarnSec: 2.5s` 阈值过短，诱导模型在无需运动的舞台容器上强加微幅晃动或慢推以规避告警。
4. **全出血图片默认推镜与平移幅度偏大**：`FullBleedMedia` 默认 `kenBurns` 附带 `panY: -12 * unit` 与 `toScale: 1.08`，`ShotStack` 默认 `kenBurns` 亦高达 `1 → 1.08`，叠加易引发晕动不适。

### 5.2 引擎、QA 与提示词收口（含独立审查 4 条 Warning 全清零）

- **引擎与默认参数收敛**：`CameraRig` 新增 `origin?: 'center' | 'top-left'` 且默认 `'center'`（`'50% 50%'` 居中锚定防漂移）；`FullBleedMedia` 默认 `kenBurns` 收敛至 `toScale: 1.035 / 1.02` 且 `panX = panY = 0`；`ShotStack` `kenBurns` 收敛至 `1 → 1.035`。
- **QA 阈值调整与静态防漂移扫描**：`defaults.json` 将 `staticShotWarnSec` 放宽至 **`4.0s`**；`narrative_qa.py` 新增 **`[camera_drift_risk]`** 扫描器，专门捕获自定义 TSX 中的正弦呼吸缩放与 `<pattern>` 连续漂移。
- **回归命中验证**：`[camera_drift_risk]` 对历史样本回归测试**精准命中旧版 `https-v4/Relay.tsx` 与 `docker-v4/Cutaway.tsx`**。
- **独立代码审查收口**：经独立代码审查（含 `/modern-web-guidance`）检出的 4 条 Warning 全部清零，同时全仓同步 `SKILL.md`、`motion-director.md`、`scenes.md`、`GENRE.md` 的 `4.0s` 阈值与三脚架稳态铁律。

### 5.3 零外挂提示重渲实测（`https-steady` · `gpt-6.3-astra medium`）

| 指标维度 | 实测结果 |
|---|---|
| 工程与门禁数据 | `42.69s` / `-15.9 LUFS` / **0 error, 0 warning** / **0 `[camera_drift_risk]`** / **0 `[static_ppt_detected]`** / 字幕 **8/8 零劈词** |
| 独立 `Pro` 多模态五维盲审 | **稳态防眩晕 97** · **视觉审美 82** · **工程完成度 89** · **去 AI 味 87** · **真视频感 74** |

- **实事求是评估与最终微调**：
  - **显著收益**：眩晕与漂移问题被彻底根治（**稳态防眩晕 97**），去 AI 味进一步升至 **87**，中文字幕 8/8 零断词；
  - **透明短板与收口**：模型对「三脚架稳态」理解偏保守，全片 42.7s 仅保持单一全景构图且收尾略素，使「真视频感」为 74（低于 v4.0 旧版 88）。为此已在 `SKILL.md` 与 `motion-director.md` 补齐澄清：**三脚架锁死的是单镜内的机位与背景；跨镜仍应通过干净硬切切换景别（全景机制 ↔ 局部特写 ↔ 全屏实景插切），避免全片 40 秒钉死在同一构图。**

---

## 6. v4.0.2 通用底座下限升级与五模型 `--effort high` 实拍横评

### 6.1 五模型初测暴露的 4 项结构性下限陷阱

跨 5 款异构模型全量盲测显示，强/弱梯队差异不仅来自模型本身，更来自底座 4 处结构性陷阱：

1. **默认开启 `64px` PPT 顶栏（`chapterBar` / `header`）**：弱/快模型在无额外配置时直接沿用默认顶栏，短平快科普片天然带“幻灯片顶眉感”。
2. **内置状态机视觉与动态密度不足**：`AppStage(variant="browser")` 缺少内置渐进网页内容导致大白空框死冻与锁态不同步；`FlowCanvas` 粒子半径偏小导致像素级动态率被误判至 `5.9%` 静态；`SplitRace` 定性模式仍易暴露假百分比或双侧终点雷同。
3. **`emphasis` 类型过窄引发跨模型运行时/编译期翻车**：仅接受 `string[]` 导致 `GLM-5.3-Flash` 传单字符串崩溃、`Gemini Helium` 触发 `TS2322` 编译失败。
4. **缺少「禁止预读源码 + 单文件精简 TSX」防陷阱契约**：思考型模型（如 `deepseek-v4.1-flash`）开局反复审计 20+ 个引擎与脚本文件，两次触及 `324s`–`480s` 超时 0 落盘；部分模型把简单流程拆成 3–4 个 300 行重复 TSX 手算坐标导致碰撞与耗时翻倍。

### 6.2 通用底座修复（零单模型硬编码，全模型共享收益）

- **默认去顶栏**：`defaults.json` 与全部参考文档同步默认关闭 `overlays.header`、`overlays.chapterBar.enabled` 与 `overlays.sectionNumber`（长教程按需显式开启）。
- **内置动态剧场全面加固**：重构 `AppStage(variant="browser")` 同步锁头状态并自动渲染渐进加密网页内容、清除硬编码占位；放大 `FlowCanvas` 粒子与动态可视面积；`SplitRace` 定性模式去假百分比并区分双侧进度终点；混排镜头字幕统一深色半透明胶囊护底。
- **`emphasis` 全链路容错 + 提前拦截**：引擎全链路兼容 `string | string[]`，`narrative_qa.py` 新增 `[invalid_emphasis_prop]` 拦截非法布尔值等误传。
- **提示词防翻源码与单文件契约**：`skills/video/SKILL.md` 严守 **94 行（`95L` ≤ 100 行）** 且彻底清除“强/快/弱模型”能力标签，明确「先写后检、禁止预读 `scripts/vp/*.py` 与 `template/src/engine/*.tsx`」及「内置动态剧场优先，定制连续机制优先 1 个 100–220 行多 `phase` TSX」。

### 6.3 五模型同标尺独立 `Pro` 盲审前后横评（稳态 / 审美 / 完成度 / 去 AI 味 / 真视频感）

| 模型与配置 | 升级前基线（五维 / 均分） | v4.0.2 实测（五维 / 均分） | 净增益 | 工程实测与行为改进证据 |
|---|---|---|---|---|
| **`gpt-6.3-astra`** (`medium` 锚点) | — | **97 / 82 / 89 / 87 / 74**（均分 **85.8**） | 锚点基准 | `42.69s` / `-15.9 LUFS` / **0 错 0 警** |
| **`kimi-k3.2-flash`** (`high`) | `90 / 68 / 65 / 56 / 54`（`66.6`） | **96 / 77 / 81 / 71 / 70**（均分 **79.0**） | **`+12.4`** | `43.69s` / `-15.9 LUFS` / **0 错 0 警** / `0/6` static / 均动态 **69.5%** / 单文件 271L `TlsWorld.tsx` / **0 次翻源码** |
| **`deepseek-v4.1-flash`** (`high`) | 连超两次 `480s` 0 落盘 | **97 / 75 / 79 / 69 / 67**（均分 **77.4**） | **从超时 0 产出 → 一次过审** | `39.68s` / `-15.9 LUFS` / **0 错 0 警** / `0/5` static / 均动态 **65.1%** / `scripts/vp` 翻源码 **`7 → 0` 次**、`src/engine` **`14 → 1` 次** |
| **`Gemini Helium`** (`high`) | `95 / 58 / 53 / 46 / 38`（`58.0`） | **96 / 72 / 74 / 64 / 62**（均分 **73.6**） | **`+15.6`** | `37.70s` / `-15.9 LUFS` / `tsc` **`3 → 0` 错** / `static` **`3/5 → 1/6`** / 均动态 **`45.8% → 61.6%`** |
| **`GLM-5.3-Flash`** (`high`) | v4.0 `— / 52 / 74 / 38 / 32`；v4.0.1 low 崩溃 | **97 / 66 / 76 / 55 / 47**（均分 **68.2**） | **审美 `+14` / 去 AI `+17` / 真视频 `+15`** | `39.42s` / `-15.9 LUFS` / **0 行自定义 TSX 纯内置动态状态机托底一次出片** |

> **关键结论**：v4.0.2 未针对任何单一模型加补丁，仅靠通用底座与契约收口即实现五模型全员一次出片、稳态防眩晕全部 **96–97**、跨模型下限大幅抬升（`kimi` `+12.4`、`Helium` `+15.6`、`DeepSeek` 根治翻源码超时从 0 产出跃至 `77.4`、`GLM` 零 TSX 稳定托底至 `68.2`），同时完整保留强模型单世界连续动画上限（`85.8`）。
