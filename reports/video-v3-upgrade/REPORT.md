# `skills/video` v3.0 专项升级与跨模型真机对比报告

> **核心结论**：针对 v2.2 真机成片暴露出的“工程 QA 全绿但观感 AI 味重”结构性短板，本次将 `skills/video` 升级至 **v3.0.0**，引入 **导演层契约 + 零密钥多素材 CLI + 去 AI 味视觉引擎 + 确定性微音效 + 零依赖中文防劈词 + 叙事软告警**。
>
> 在**零实现暗示、非最大推理强度（`low` / `medium`）**且由独立多模态强模型（`Pro` 观片试听）按统一标尺严审的跨模型真机对比中：
> - **快模型下限显著拉高**：`GLM-5.3-Flash`（`--effort low`）视觉审美 **38 → 66（`+28`）**、工程完成度 **82 → 86（`+4`）**、去 AI 味 **22 → 64（`+42`）**，零 TSX 自主产出 6 枚矢量图标 + 2 张透明图解。
> - **强模型上限在新选题充分释放**：`gpt-6.3-astra`（`medium`）在未见竖屏选题《Docker vs 虚拟机》上达到视觉审美 **78（`+40`）**、工程完成度 **89（`+7`）**、去 AI 味 **76（`+54`）**。
> - **双独立审查全闭环与门禁全绿**：收口全部 3 处 Blocker 与 8 处 Warning/视觉缺陷，`node scripts/skill-lint.mjs --strict` **8/8 passed**、`node scripts/build.mjs` **14/14 zip**，全程严守**零本地 AI 模型**红线。

---

## 1. 背景与基线痛点（v2.2 真机实拍）

v2.2 基线由 `GLM-5.4` 产出《HTTPS 握手》讲解成片（`37.29s / 3.1MB / -16.0 LUFS`）。该成片通过了 v2.2 全部工程 QA（0 错 0 警），但经独立多模态强模型（`Pro`）完整观片与试听后，按统一标尺仅获 **视觉审美 38 / 工程完成度 82 / 去 AI 味 22**，暴露出 8 项典型短板：

| # | 痛点维度 | v2.2 真机实测表现 | 根因定位 |
|---|---|---|---|
| 1 | 风格条件反射锚定 | 遇技术题直接套用 `midnight` 蓝紫光斑 + 毛玻璃 + 粗黑描边抖音式硬字幕 | 提示词缺少去锚定引导；`produce` 字幕沿用实拍粗描边 |
| 2 | 巨型背景水印压字 | 画面叠加 `454px` 巨型背景序号水印，视觉干扰主体文字 | `overlays.sectionNumber` 默认开启且字号/不透明度过大 |
| 3 | 5 镜纯文字复读 | 连续 5 镜纯文字排版，大字几乎逐字抄写口播原文 | 缺乏视觉多样性约束与 `Statement` 提炼规范 |
| 4 | 同词机械重复 | 画面多处重复出现 3×「各司其职」，标题/结论条同词堆砌 | 缺少图文互补约束与叙事去重检查 |
| 5 | 对比语义错配 | 协作互补的加密分工场景强行渲染对抗型 `VS` 徽章 | `Compare` 组件仅有单一硬编码 `VS` 形态 |
| 6 | 5 秒半屏死空 | 流程/卡片逐项入场前大片区域透明留白长达约 5 秒 | 入场前全透明占位，缺少柔和预告骨架态 |
| 7 | 中文字幕劈词 | 烧录字幕出现 `速度极 \| 快的` 破坏性断词 | 仅依赖 TTS 词元边界，缺少标准中文词边界保护 |
| 8 | 零真实素材 + 纯干声 | 全片 0 图标、0 图解、0 实拍/梗图，音轨仅人声干念无听觉层次 | 缺少零密钥落盘素材 CLI 与克制程序化微音效 |

---

## 2. v3.0 架构重构

本次重构坚持“**下限靠契约与确定性 CLI 兜底，上限靠 Seek-safe 引擎原语释放**”，形成四层解耦闭环：

```mermaid
flowchart LR
  subgraph L1["1 · 导演层契约"]
    direction TB
    d1["精炼入口契约 (106L)"]
    d2["风格去锚定 (主推编辑风)"]
    d3["意图 -> 素材/组件路由表"]
  end

  subgraph L2["2 · 多素材与图解管线"]
    direction TB
    a1["Iconify 20万+ 开源 SVG"]
    a2["Wikimedia / Openverse 免密钥实拍"]
    a3["Imgflip 热梗 + GIF 转 30fps 静音 MP4"]
    a4["同仓 diagram 透明出图 (自动主题 + 无镜像参与者)"]
    a5["安全闸门 (SSRF / 水印拦截 / SVG 净化) + 素材账本"]
  end

  subgraph L3["3 · Remotion 视觉与音频引擎"]
    direction TB
    v1["去 AI 味组件 (AssetIcon / MemeCallout / Compare pair / 预告态)"]
    v2["无粗描边字幕 + 4 个 Seek-safe 动效原语"]
    v3["5 种确定性程序化微音效 (-21 dB / 提前 120ms)"]
    v4["Node Intl.Segmenter 零依赖中文防劈词"]
  end

  subgraph L4["4 · 双闸门质量闭环"]
    direction TB
    q1["叙事软告警 (文字墙 / 复读 / 重词 / VS 误用)"]
    q2["版面 DOM 实测 + 响度抽帧验收"]
  end

  L1 --> L2 --> L3 --> L4
  L4 -. "0 错 0 警收口" .-> L3
```

### 核心模块与工程参数落点

| 层级 | 关键文件 / 命令 | 核心升级点 |
|---|---|---|
| 导演层契约 | `skills/video/SKILL.md`（106 行）、`references/assets.md` | 压缩上下文税；主推 `editorial`/`swiss`/`cobalt`/`paper` 打破暗黑紫光锚定；将多素材 CLI 提至一等公民 |
| 多素材落盘 CLI | `vp.py asset {icon,photo,meme,fetch,diagram,list}` | 免密钥接入 Iconify / Wikimedia / Openverse / Imgflip 与同仓 `diagram`；Mermaid 时序图自动注入 `mirrorActors: false`；全量记账至 `public/assets/manifest.jsonl`；严格执行 SSRF、水印域名黑名单、SVG XSS/SMIL 净化、长边 ≥ 640px 与 GIF 转 CFR 30fps 静音 MP4 |
| 去 AI 味视觉引擎 | `AssetIcon.tsx`、`MemeCallout.tsx`、`Compare.tsx`、`FlowSteps.tsx`、`CardGrid.tsx`、`Captions.tsx`、`motion.ts` | `TitleCard`/`FlowSteps`/`CardGrid`/`Compare` 全面支持本地 `icon`；新增 `MemeCallout`（静态梗图 + 循环静音 MP4 双模式）；`Compare` 支持 `badge: "vs"\|"pair"\|"none"`；`FlowSteps`/`CardGrid` 首帧 `0.56` 预告态消除半屏死空；`overlays.sectionNumber` 默认关闭；`produce` 字幕去粗黑描边；导出 `useDrawProgress` / `useCountValue` / `useSoftFocus` / `useCameraPan` 4 个 Seek-safe 原语 |
| 确定性微音效与分词 | `sfx.py`、`textproc.py`、`captions.py` | 纯 Python stdlib 确定性合成 5 种 48kHz 立体声微音效（`-21 dB`、自动事件 `-120ms` 提前触发、`0.45s` 限频不抢人声）；使用本机 Node `Intl.Segmenter` + 复合词保护与中文挂单/避头尾惩罚防劈词 |
| 叙事软告警 | `narrative_qa.py` | 在 `vp.py check`/`build` 自动检测 `no_visual_assets`、`text_wall_streak`、`narration_echo`、`duplicate_copy`、`compare_vs_hint`（仅告警不阻塞退出码） |

---

## 3. 同标尺前后多模型真机实测对比

全部生产测试均遵循**零实现暗示**（仅给主题与任务目标，不指定风格名/组件名/素材命令）、**非最大推理强度**（`low` 或 `medium`），并由独立多模态强模型（`Pro`）统一观片试听打分：

| 评测批次 / 模型与配置 | 选题与画幅 | 视觉审美 | 工程完成度 | 去 AI 味 | 耗时 | 成片与工程实测证据 |
|---|---|---:|---:|---:|---:|---|
| **v2.2 基线** · `GLM-5.4` (`midnight`) | HTTPS 握手 (16:9) | **38** | **82** | **22** | — | `37.29s / 3.1MB / -16.0 LUFS`；0 素材；字幕出现 `速度极 \| 快的` 劈词；5 镜文字复读 + 巨型水印 |
| **v3.0 下限** · `GLM-5.3-Flash` (`--effort low`, 自主选 `editorial`) | HTTPS 握手 (16:9) | **66** (`+28`) | **86** (`+4`) | **64** (`+42`) | `127.15s` | `39.06s / -16.1 LUFS / 12 帧版面 0 问题`；自主拉取 **6 枚 Iconify SVG + 2 张 Mermaid 图解**；`Compare.badge: "pair"`；「速度极快」零劈词 |
| **v3.0 上限** · `GLM-5.4` (`--effort low`, 自主选 `cobalt`) | HTTPS 握手 (16:9) | **58** (`+20`) | **74** (`-8`) | **60** (`+38`) | `240s` 截断* | `36.78s / -15.9 LUFS / 10 帧版面 0 问题`；自主拉取 **8 枚 Iconify SVG（含 `simple-icons:letsencrypt`）+ 2 张 Mermaid 时序图**；`badge: "pair"`；`vp.py check` 0 错 0 警 |
| **v3.0 上限新选题** · `gpt-6.3-astra` (`medium`, 自主选 `cobalt`) | Docker vs 虚拟机 (9:16) | **78** (`+40`) | **89** (`+7`) | **76** (`+54`) | `131.73s` | `39.21s / -15.9 LUFS / 12 帧版面 0 问题 / 0 错 0 警`；自主拉取 **Docker 官方鲸标 + 5 枚 Lucide SVG + 3 张空间对齐架构 SVG** |
| **专项回归** · `MemeCallout` 双模式真机验证 | Imgflip 静图 `split` + GIF 转 MP4 `center` | — | **PASS** | — | — | `10.71s / -15.9 LUFS / 4 帧版面 0 问题 / 0 错 0 警`；GIF 转 CFR 30fps 静音 MP4 完整 3 轮循环，**0 挂死、0 末帧闪黑** |

> \* **客观说明**：`GLM-5.4` 在 `240s` 定时预算内因自主反复重绘 3 轮 Mermaid 图解触发外部计时截断（拖累本次完成度评分至 74），但项目全部素材、分镜、音轨与成片已完整落盘，独立校验 `vp.py check` 与 10 帧版面检测均为 **0 错 0 警**。

### 核心趋势观察
1. **快模型下限跨跃**：`GLM-5.3-Flash` 在最低推理强度下零手写 TSX 即可主动选用 `editorial` 编辑风、调用 `vp.py asset` 拉取 8 项真实矢量与图解素材并正确选用 `badge: "pair"`，去 AI 味提升 **`+42` 分**。
2. **强模型上限释放且跨画幅泛化**：`gpt-6.3-astra` 在完全未见的 9:16 竖屏选题《Docker vs 虚拟机》上将视觉审美推至 **78（`+40`）**、去 AI 味推至 **76（`+54`）**，证明契约与原语不局限于单一样本或单一画幅。

---

## 4. 双独立审查闭环记录

在终版封板前，分别执行了 **独立多模态视觉评审** 与 **独立代码 / Modern Web Guidance 审查**，共定位 **3 处 Blocker** 与 **8 处 Warning / 视觉缺陷**，全部完成代码修复与真机回归：

| 级别 | 问题项 | 修复方案 | 复测与验证证据 |
|---|---|---|---|
| **Blocker 1** | SVG 净化存在 SMIL / XSS 绕过面（`<animate>`/`<set>`/`href` 等） | `assets.py` 扩展 `DANGEROUS_SVG_TAGS` 与 URI/属性白名单净化并做二次兜底正则校验 | **6 类 SVG XSS / SMIL 绕过载荷 100% 拦截** |
| **Blocker 2** | SSRF 防护遗漏 CGNAT `100.64.0.0/10` 等非公网段 | `assets.py` 严格拦截私有/回环/链路本地/保留及 `100.64.0.1` 等受限 IP，重定向全程二次校验 | **SSRF `100.64.0.1` 100% 拦截拒收** |
| **Blocker 3** | `MemeCallout` 视频元数据读取存在 `delayRender` 挂死风险，且 `Math.round(d * fps)` 在非整帧时长下偶发尾帧闪黑 | 增加卸载 `cancelled` 标志、`4000ms` 超时兜底与一次性 `releaseOnce`；改用 `Math.floor(d * fps)` 计算 `<Loop>` 帧数 | `MemeCallout` 双模式真机 3 轮循环渲染 **0 挂死、0 末帧闪黑** |
| **Warning / 视觉 1** | `s2-pain` 镜头多提示点出现顺序倒置 | `engine/shot.tsx` 中 `useRevealFrames` / `resolveRevealFrames` 强化单调递增约束 | 重渲复核 `s2-pain` 逐项显现顺序恢复正常 |
| **Warning / 视觉 2** | Mermaid `sequenceDiagram` 底部冗余镜像参与者框挤压有效画面 | `vp.py asset diagram` 对未显式设置的时序图自动注入 `mirrorActors: false`（兼容 `--theme` 覆盖） | HTTPS 重渲时序图底部无重复框，纵向清晰度显著提升 |
| **Warning / 视觉 3** | 自动微音效在 `-18 dB` 零提前时偶发轻度贴嘴感 | `defaults.json` 与 `sfx.py` 调优至 **`-21 dB`**，自动切镜/提示点音效提前 **`-120ms`**（`AUTO_SFX_LEAD_SEC = 0.12`） | 观片试听过渡更自然，完全不抢人声 |
| **Warning / 视觉 4** | `FlowSteps` / `CardGrid` 未激活项 `0.45` 透明度在浅纸底偏暗 | 上调未激活预告态起始透明度至 **`0.56`**（`0.56 + 0.44 * p`） | 静帧核验骨架层次清晰、无死空亦无灰蒙感 |
| **Warning / 视觉 5** | `assets.py` `USER_AGENT` 含个人仓库 URL 触发仓库 Linter 拦截 | 替换为通用无个人标识 UA `video-skill/3.0` | `skill-lint.mjs --strict` 立即归零通过 |
| **Warning / 视觉 6–8** | 字幕厚描边、中文助词挂单/避头尾及 `Compare` 误用 `VS` 提示 | `Captions.tsx` 取消 `produce` 粗描边并给深色配柔和胶囊底；`captions.py` 增补挂单与避头尾代价；`narrative_qa.py` 补全 5 项软告警 | 全部跨模型真机成片字幕干净、「速度极快」零劈词、协作场景准确采用 `pair` |

---

## 5. 透明遗留观察（不掩饰已知边界）

1. **TTS 上游词元粘连导致的非核心断位**：在真实 `edge-tts` 输出中，对「切换成速度极快」偶发返回 3 字粘连词元 `'成速度'`，导致字幕块断在 `切换 \| 成速度极快...`。由于 `textproc.py` 已接入 Node `Intl.Segmenter` 与高频复合词保护，**「速度极快」本身已 100% 不再被劈裂**，但上游 TTS 偶发错切词元仍可能影响相邻虚词/动词边界。
2. **`MemeCallout` `<OffthreadVideo>` 首次 metadata 切换日志**：Remotion 渲染循环短视频片段时，首次元数据切换会打印非致命 Chromium compositor 日志；经双模式真机全片渲染与 4 帧版面检测验证，无渲染挂死、无掉帧、无尾帧闪黑。

---

## 6. 最终门禁核验

| 检查项 | 执行命令 / 依据 | 实测结果 |
|---|---|---|
| 仓库 Strict 静态门禁 | `node scripts/skill-lint.mjs --strict` | **8/8 passed（0 error, 0 warning）** |
| 全量扩展打包验证 | `node scripts/build.mjs` | **14/14 zip 打包通过**（验证后已清理 `dist/`） |
| 零本地 AI 模型红线 | 全仓静态扫描 + 依赖核查 | **100% 合规**（字幕防劈词采用本机 Node `Intl.Segmenter`，转写仅外部字幕/在线 API，微音效纯 Python stdlib 合成） |
