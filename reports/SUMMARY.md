# 跨模型通用 Skill 优化总结报告（SUMMARY）

> **核心结论**：将仓库内 **11 个自研 Skill** 重构收敛为 **8 个正交、优雅、跨模型通用的 Skill + 1 个仓库级 Linter（`scripts/skill-lint.mjs`）**，全过程严格锁定开源技能（`skills/impeccable`、`skills/skill-creator`、`plugins/memex` **0 字节修改**），严守每项技能 **≤ 2 轮** 防过拟合上限。
>
> 经 **6 款异构模型**（`GLM-5.3-Flash`、`kimi-k3.2-flash`、`deepseek-v4.1-flash`、`Gemini-Helium`、`GLM-5.4`、`gpt-6.3-astra`，均采用非最大推理强度 `low`/`medium`）的 **180 题次触发路由对抗测试 + 83 组真实沙箱端到端与未见任务（Hold-out）实测 + 59 组 Codex GPT 匿名双盲评审** 验证：
> - **触发路由显著改善**：在 5 模型 × 36 题高对抗评测集中，路由准确率从 **85.0% → 100.0%（180/180）**，开源 Skill 被劫持率从 **40.0% → 0.0%**，负例误触发率从 **20.0% → 0.0%**（终态未改动任何 frontmatter `name`/`description`，成绩沿用 Round 1 实测）。
> - **显著拉高下限，并恢复强模型上限**：Round 0 → Round 1 全量 36 组双盲质量均分从 **51.9 → 78.3（`+26.5` 分，32 胜 3 负 1 平）**；快/弱模型 `deepseek-v4.1-flash` 提升 **`+40.9` 分**、`GLM-5.3-Flash` 提升 **`+26.1` 分**（`kimi-k3.2-flash` 仅因 `E6`/`E8` 超时在 R1 略降 `-0.2`，其中 `E5` 在 R2 耗时再降 `47%`）；强模型彻底消除原版“过度 SOP 锁死超时”的负收益（`GLM-5.4` 完结率 `0% → 100%`、R0→R1 盲评 **`+53.3` 分**；`gpt-6.3-astra` R0→R1 盲评 **`+40.2` 分**，在独立 `No-Skill vs R1` 对照批次中达 **80.8 vs 79.8（`+1.0` 分）**，抹平了原版 `-38.0` 退化并与裸模型持平略优）。
> - **未见任务真实泛化（Hold-out 主口径）**：4 组零提示新任务跨 5 模型共 18 组实测，**全量主口径正常完结率 83.3%（15/18）、客观均分 88.9%**；剔除观测到的外部插件/网关干扰后的补充子集（13 组）为 **100.0%（13/13）完结且 100.0% 客观满分**。

---

## 1. 架构演进：超越 SOP 的五类认知范式与拓扑收敛

原版自研 Skill 普遍陷入 **“超长 SOP 剧本 + 冗余参考堆积 + 假验证/故障脚本 + 生态硬编码 + 抢夺开源触发词”** 五大通病，导致快模型读不完超时、强模型被微操步法拖慢甚至退化。本次与 Codex GPT 联合调研（详见 [00-research-and-architecture.md](00-research-and-architecture.md)），跳出单一 SOP 思维，按任务本质组合五类认知原语：**A 架构契约（Contract）**、**B 入口/规模路由（Router）**、**C 确定性编译与验证器（Compiler/Verifier）**、**D 评审透镜（Critic）**、**E 能力自适应策略（Playbook）**。

```mermaid
flowchart LR
  subgraph R0["Round 0 原版自研 (11 Skills · 2,495L · 725KB Refs)"]
    direction TB
    o1["avoid-ai-writing"]
    o2["diagram-compiler"]
    o3["video-production"]
    o4["spirit-forge"]
    o5["html-blueprint"]
    o6["ui-component-creator"]
    o7["uluo-web-standards"]
    o8["frontend-visual-qa"]
    o9["uluo-spec-driven"]
    o10["uluo-change-flow"]
    o11["uluo-skill-creator"]
  end

  subgraph R2["Final 终态正交体系 (8 Skills + 1 Tool · 601L · 128KB Refs)"]
    direction TB
    n1["natural-writing (D+E+C)"]
    n2["diagram (C+A)"]
    n3["video (B+C+E)"]
    n4["persona-forge (A+D+E)"]
    n5["html-proto (B+A+C)"]
    n6["component-kit (A+C+D)"]
    n7["web-guard (A+C+D)"]
    n8["spec-flow (B+A+C)"]
    n9["scripts/skill-lint.mjs (仓库 Linter)"]
  end

  subgraph OS["开源锁定区 (0 字节修改)"]
    direction TB
    os1["skills/impeccable"]
    os2["skills/skill-creator"]
    os3["plugins/memex"]
  end

  o1 --> n1
  o2 --> n2
  o3 --> n3
  o4 --> n4
  o5 --> n5
  o6 --> n6
  o7 --> n7
  o8 -. "85% 重叠退役 -> 职责归还" .-> os1
  o8 --> n7
  o9 --> n8
  o10 --> n8
  o11 -. "100% 冲突退役 -> 职责归还" .-> os2
  o11 --> n9
```

### 优雅命名与迭代轮次总账（100% 严守 ≤ 2 轮，零 Skill 进入第 3 轮）

| 最终 Skill / 工具 | 前身 | 认知范式 | `SKILL.md` 体积变化 | 迭代轮次 | 终态裁决与关键工程修复 |
|---|---|---|---:|:---:|---|
| `natural-writing` | `avoid-ai-writing` | D+E+C | `169L → 69L` (`-59%`) | **1 轮** | 删除 `_shared/query.js` 噪音与幽灵 `npm test`，固化零误报扫描器 |
| `diagram` | `diagram-compiler` | C+A | `223L → 75L` (`-66%`) | **1 轮** | 修复 `THEMES_PATH` 与嵌套 `{}` 暗色主题 Bug、删 55KB 僵尸代码、内置 Matplotlib `radar/sankey/swimlane` 兜底 |
| `video` | `video-production` | B+C+E | `114L → 90L` (`-21%`) | **2 轮** | 移除本地 Whisper 依赖（严守零本地 AI 模型红线）、同步 17 套风格文档、R2 内联 Storyboard-First 骨架 |
| `persona-forge` | `spirit-forge` | A+D+E | `276L → 74L` (`-73%`) | **1 轮** | 移除本地 `spacy`/`en_core_web_sm`、消除文学语料过拟合、新增纯 stdlib `distill.py` |
| `html-proto` | `html-blueprint` | B+A+C | `152L → 66L` (`-57%`) | **2 轮** | 砍掉外网 GitHub 依赖与假验证，建单/多页双轨 + `validate.mjs` + R2 Compact First-Pass |
| `component-kit` | `ui-component-creator` | A+C+D | `297L → 76L` (`-74%`) | **2 轮 (回滚 R1)** | 去掉大厂换皮与 9 节八股文档，建源码级 `validate.mjs`；R2 催促句致跨模型退化，**循证回滚至 R1** |
| `web-guard` | `uluo-web-standards` + `frontend-visual-qa` | A+C+D | `332L → 76L` (`-77%`) | **1 轮** | 删除私域项目残留与自相矛盾 ESLint 规则，建零误报 `check.mjs`（兼容 Tailwind v4 / `oklch` / `max-width`） |
| `spec-flow` | `uluo-spec-driven` + `uluo-change-flow` | B+A+C | `688L → 75L` (`-89%`) | **1 轮** | 删除 1,200 行过度工程引擎与 `.gitignore` 篡改逻辑，建小/大变更路由 + 零误报 `validate.mjs` |
| `scripts/skill-lint.mjs` | `uluo-skill-creator` | 仓库质检工具 | `244L → CLI` | **1 轮** | 消除对开源 `skill-creator` 的 100% 触发冲突，沉淀为全库 `--strict` 自动门禁 |

---

## 2. 跨轮次核心数据全景对比

### 2.1 静态工程健康与上下文税（Context Tax）

| 指标 | Round 0 基线 | Round 1 重构 | Final 终态（R2+回滚） | 变化幅度 |
|---|---:|---:|---:|---:|
| 自研 Skill 数量 | 11 | 8 (+1 Linter) | **8 (+1 Linter)** | 精简 `-27.3%` |
| 平均工程健康分 | 56.82 / 100（最低 25） | 96.88 / 100（最低 80） | **96.88 / 100**（最低 80） | **`+40.06` 分** |
| 仓库 Strict Linter 通过率 | — | 8/8 (0 err, 0 warn) | **8/8 (0 err, 0 warn)** | 100% 达标 |
| 9 项关键功能回归探针 | 2/9 (22.2%) | 9/9 (100%) | **9/9 (100%)** | **`+77.8 pp`** |
| 负向触发边界覆盖（`Do NOT use`） | 1/11 (9.1%) | 8/8 (100%) | **8/8 (100%)** | **`+90.9 pp`** |
| 总 `SKILL.md` 体积 | 2,495 行 (~42,492 tok) | 582 行 (~13,936 tok) | **601 行 (~14,485 tok)** | **行数 `-75.9%` / Token `-65.9%`** |
| 总 `references/` 体积 | 725.1 KB | 128.2 KB | **128.2 KB** | **`-82.3%`** |
| 本地 AI 模型违规依赖 | 2 处 (`spacy`, `whisper`) | 0 处 | **0 处** | **彻底清零** |

### 2.2 全库触发路由对抗评测（36 题 × 5 异构模型 = 180 题次）

| 模型（低/中推理强度） | R0 总准确率 | R1 总准确率（终态沿用） | R0 负例误触发 | R1 负例误触发（终态沿用） | R0 开源被劫持率 | R1 开源被劫持率（终态沿用） |
|---|---:|---:|---:|---:|---:|---:|
| `kimi-k3.2-flash` | 86.1% (31/36) | **100.0% (36/36)** | 22.2% (2/9) | **0.0% (0/9)** | 33.3% (3/9) | **0.0% (0/9)** |
| `deepseek-v4.1-flash` | 88.9% (32/36) | **100.0% (36/36)** | 11.1% (1/9) | **0.0% (0/9)** | 33.3% (3/9) | **0.0% (0/9)** |
| `GLM-5.3-Flash` | 80.6% (29/36) | **100.0% (36/36)** | 11.1% (1/9) | **0.0% (0/9)** | 66.7% (6/9) | **0.0% (0/9)** |
| `GLM-5.4` | 91.7% (33/36) | **100.0% (36/36)** | 0.0% (0/9) | **0.0% (0/9)** | 33.3% (3/9) | **0.0% (0/9)** |
| `Gemini-Helium-Low*` | 77.8% (28/36) | **100.0% (36/36)** | 55.6% (5/9) | **0.0% (0/9)** | 33.3% (3/9) | **0.0% (0/9)** |
| **5 模型跨架构均值** | **85.0%** | **100.0% (`+15.0 pp`)** | **20.0%** | **0.0% (`-20.0 pp`)** | **40.0%** | **0.0% (`-40.0 pp`)** |

> 注：Round 2 仅微调了 `video`/`html-proto` 正文且未改动任何 Skill 的 frontmatter `name`/`description` 触发契约，因此终态路由指标沿用 Round 1 实测结果（未单独复跑 180 题次）。

### 2.3 端到端沙箱实测与双盲质量对比（下限拉高 + 上限释放）

| 模型 | 梯队 | 任务数 | R0 完结率 | R1 完结率 | R0 客观分 | R1 客观分 | R0 盲评 | R1 盲评 | 盲评净增益 | 耗时变化（R0 → R1） |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `GLM-5.3-Flash` | 下限 (Fast) | 8 | 75.0% | **100.0%** | 90.6% | **97.5%** | 59.8 | **85.9** | **`+26.1`** | `117.8s → 50.9s` (**`-56.8%`**) |
| `deepseek-v4.1-flash` | 下限 (Fast) | 8 | 12.5% | **75.0%** | 58.1% | **81.2%** | 25.6 | **66.5** | **`+40.9`** | `161.4s → 114.3s` (`-29.2%`) |
| `Gemini-Helium-Medium` | 下限 (Fast) | 4 | 100.0% | **100.0%** | 100.0% | **100.0%** | 73.8 | **85.0** | **`+11.2`** | 4 项验证器均 0 err / 0 warn |
| `kimi-k3.2-flash` | 下限 (Fast) | 8 | 87.5% | 75.0% | 96.9% | 91.7% | 76.1 | 75.9 | `-0.2` | `106.0s → 80.2s`（R2 `E5` 再降至 `36.6s`） |
| `GLM-5.4` | **上限 (Strong)** | 4 | **0.0%** | **100.0%** | 87.5% | **100.0%** | 28.2 | **81.5** | **`+53.3`** | `180.0s(全超时) → 105.8s` |
| `gpt-6.3-astra` | **上限 (Strong)** | 4 | **0.0%** | **75.0%** | 82.5% | **95.0%** | 41.8 | **82.0** | **`+40.2`** | `180.0s(全超时) → 147.3s` |
| **全量 36 组总计** | **6 模型跨梯队** | **36** | **50.0%** | **86.1%** | **86.1%** | **93.6%** | **51.9** | **78.3** | **`+26.5` (32W-3L-1T)** | 跨模型客观标准差 `13.72 → 6.51` |

#### 上限检验（强模型 `No-Skill` 对照）与未见泛化（Hold-out）汇总
- **消除“强模型套用 Skill 反而大幅退化”的负收益**：
  - 在 4 道重型任务上，强模型 `gpt-6.3-astra (medium)` 裸跑 `No-Skill` 客观均分 `88.8%`；套用原版 Round 0 Skill 后跌至 **0/4 完结、客观 `82.5%`**。
  - **盲评统计口径说明**：两套双盲对比分别独立成批打分——在 `Round-0 vs Round-1` 批次中，`gpt-6.3-astra` 从 **41.8 → 82.0（`+40.2` 分）**；在独立的 `No-Skill vs Round-1` 批次中，`No-Skill` 为 **79.8**、Round-1 为 **80.8（`+1.0` 分）**。数据表明：重构后已彻底消除原版带来的严重退化，并在保持强模型原生自主架构能力（如自动抽象 `domain/order.ts`、原生 `<dialog>`）的同时补齐了确定性验证闭环（`+1.0` 分属持平略优，尚不足以宣称全面超越裸强模型）。
- **Round 2 精准收敛与 Hold-out 泛化验证**：
  - 全量 18 组零提示 Hold-out 新任务（`H1`–`H4` × 5 模型）**主口径正常完结率 83.3%（15/18）、客观均分 88.9%**；剔除观测到的外部插件/网关干扰项后的补充子集（13 组）为 **100.0%（13/13）完结且 39/39 客观检查全满分**（因未在隔离环境关闭宿主全局插件或更换直连网关复测，主口径严格以 15/18 报告，详见 [round-2/REPORT.md](round-2/REPORT.md)）。
  - Round 2 保留 `video`（盲评 2 胜 1 平 0 负，`GLM-5.3-Flash` `86 → 89`）与 `html-proto`（`kimi` 耗时 `69.3s → 36.6s`，`GLM-5.3-Flash` `85 → 86`）；`component-kit` 因催促句导致跨模型退化，已**循证回滚至 Round 1**，保持泛化稳健性。

---

## 3. 合规边界与交付核查

- **开源技能 100% 零改动**：`git diff --stat -- skills/impeccable skills/skill-creator plugins/memex` 为空。
- **元数据与安装脚本全量同步**：已同步更新 `marketplace.json`、`.claude-plugin/marketplace.json`、`plugins/claude-uluo-all/.claude-plugin/plugin.json`、`CLAUDE.md`、`README.md`、`README_en.md`、`scripts/install.sh`、`scripts/setup.sh`。
- **仓库打包与门禁自洽**：`node scripts/skill-lint.mjs --strict` **8/8 零错零警告**；`node scripts/build.mjs` **12/12 zip 全量通过**（构建验证后已清理临时 `dist/` 目录）。
- **分轮报告索引**：
  - 研究与架构蓝图：[reports/00-research-and-architecture.md](00-research-and-architecture.md)
  - Round 0 基线评测：[reports/round-0-baseline/REPORT.md](round-0-baseline/REPORT.md)（[data.json](round-0-baseline/data.json)）
  - Round 1 重构评测：[reports/round-1/REPORT.md](round-1/REPORT.md)（[data.json](round-1/data.json) / [blind_r0_vs_r1.json](round-1/blind_r0_vs_r1.json) / [blind_noskill_vs_r1.json](round-1/blind_noskill_vs_r1.json)）
  - Round 2 收敛与 Hold-out 评测：[reports/round-2/REPORT.md](round-2/REPORT.md)（[data.json](round-2/data.json) / [blind_r1_vs_r2.json](round-2/blind_r1_vs_r2.json)）
  - `video` v3.0 专项升级与跨模型真机对比：[reports/video-v3-upgrade/REPORT.md](video-v3-upgrade/REPORT.md)
  - `video` v4.0 去 PPT 化动态创作升级与三代演进对比：[reports/video-v4-motion-upgrade/REPORT.md](video-v4-motion-upgrade/REPORT.md)（含 v4.0.1 三脚架稳态收口及 v4.0.2 五模型 `--effort high` 横评：`gpt-6.3-astra` 85.8、`kimi` 79.0 `+12.4`、`deepseek` 77.4 根治超时、`Helium` 73.6 `+15.6`、`GLM` 68.2 零 TSX 一次出片）
  - `video` v4.1 粗线刊物插画引擎升级与五模型终局横评：[reports/video-v4.1-editorial-engine/REPORT.md](video-v4.1-editorial-engine/REPORT.md)（`editorial-kit` 7 大粗线原语 + 85 组 WCAG 达标：4 家中小模型与跨题材 `Redis` Hold-out 全部收敛至 `81.8–85.2` 旗舰区间，`GLM` 85.2 仅差锚点 `0.6` 分、`Helium Redis` 84.2、`kimi` 83.4、`Helium HTTPS` 83.0、`deepseek` 81.8 全员 0 错 0 警）

---

## 4. 独立评审员终审意见（Codex CLI `gpt-6.3-astra`, `medium`）

> **初始终审裁决：`CONDITIONAL_PASS`（有条件通过，无需追加技能优化轮次，完成报告勘误后正式签发）**

Codex GPT 独立审计原始结论摘录：
1. **开源红线：通过。** 三处锁定区（`skills/impeccable`、`skills/skill-creator`、`plugins/memex`）diff 为空，严格满足零改动要求。
2. **跨模型通用性：通过。** 未见明显单模型或宿主固化。`component-kit` R2 改动虽使 `kimi` 提升 28 分，但另两模型分别下降 7、30 分且出现 ARIA 缺陷，循证回滚合理。
3. **上下限与设计：基本通过。** 弱模型整体显著改善，强模型相较原版明显恢复；契约、路由、验证器、评审与自适应策略已超越单纯 SOP。但 `kimi` 在 R1 整体略有波动，强模型相对裸跑仅提升 1 分，尚不足以证明普遍超越。
4. **评测与合规：有条件通过。** 每项最多两轮符合约束；外部干扰已透明披露，但缺少隔离复测，应以全量 `15/18` 完结为主口径、`13/13` 作为补充。

### 签发条件逐项闭环核验
- [x] **统一 GPT R1 盲评分口径**：已在 §2.3 明确区分 `Round-0 vs Round-1` 批次（`41.8 → 82.0`，`+40.2`）与独立 `No-Skill vs Round-1` 批次（`79.8 → 80.8`，`+1.0`），避免跨批次混算。
- [x] **调整 Hold-out 主/补充口径**：已将全量 `15/18 (83.3%)` 完结 / `88.9%` 均分列为主口径，将 `13/13 (100.0%)` 标注为剔除观测干扰项后的补充子集并注明未做隔离复测。
- [x] **注明终态路由成绩沿用 R1**：已在摘要及 §2.2 显式标注 Round 2 未改动 frontmatter、路由 100.0%（180/180）沿用 R1 实测。
- [x] **收敛绝对化表述**：已移除“全面清零”“反超上限”等夸大措辞，改为基于实测批次的克制表述。

**终审状态：全部签发条件已闭环 → 正式签发（PASS）。**
