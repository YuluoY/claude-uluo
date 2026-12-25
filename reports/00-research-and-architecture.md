# 跨模型通用 Skill 优化研究与架构重构方案

> **联合评审员**：Antigravity（主评审 / 编排）× Codex CLI `gpt-6.3-astra`（独立架构评审）
> **锁定不动范围（开源收录）**：`skills/impeccable`、`skills/skill-creator`、`plugins/memex`
> **优化对象**：仓库内全部 11 个自研 Skill

---

## 1. 底层本质诊断：为什么传统 SOP 型 Skill 会同时破坏下限与上限？

结合全仓 11 个自研 Skill 的一手审计证据与公开基准研究（SkillsBench、Anthropic Agent Skills 工程实践），我们识别出当前 Skill 集合的**四大结构性病灶**：

1. **万物皆 SOP / 伪工程脚手架传染**：
   `uluo-skill-creator` 通过 `grade.js` 的形式主义正则打分（逼写 `mermaid`、逼写 `软约束|硬约束`、逼走 10 阶段流程）向其他 Skill 传染了近 **1,200 行/包** 的 `flow-engine.js` + `query-engine.js`。实测发现 `query.js` 甚至不读取目标目录、`flow-engine.js` 会修改项目 `.gitignore`，`html-blueprint` 连单页原型都强制走 52 组件建站。
   - **对弱/快模型（下限杀手）**：上下文过载、多阶段门控自相矛盾导致死循环，一旦脚本报错就彻底卡死。
   - **对强模型（上限封顶）**：过度轨道化（Over-railroading）与海量基础教科书教程（如 `uluo-web-standards` 180KB、`ui-component-creator` 146KB）严重稀释注意力，迫使强模型把 80% 算力耗在填官僚模板而非解决真实问题。
2. **触发面过度扩张 + 缺失负向边界（仅 1/11 有 `Do NOT use`）**：
   `frontend-visual-qa`、`html-blueprint`、`ui-component-creator`、`uluo-web-standards` 集体与开源锁定的 `impeccable` 撞车（`frontend-visual-qa` 重叠 ~85%）；`uluo-skill-creator` 与官方 `skill-creator` 100% 撞车；`uluo-spec-driven` 描述词几乎劫持所有日常写代码/修 Bug 任务，且与 `uluo-change-flow` 底层目录契约互斥。
3. **真实脚本 Bug、假门禁与违禁依赖**：
   Round 0 客观功能探针仅 **2/9 通过（22.2%）**——包括 `responsive.js` 误杀 `max-width` 死循环、`diagram-compiler` 主题路径写错且报错退出码 0、`html-blueprint` 假门禁与错目录、`uluo-web-standards` ESLint `curly:all` 与 `no-brace-single-statement` 直接互斥且泄漏私有项目 `plotvine`、`spirit-forge` 隐式依赖本机 `spacy en_core_web_sm` 及文学人物过拟合补丁（`后生们`）、`video-production` 文档滞后与 `faster-whisper` 本地模型依赖。
4. **单 Harness 绑定**：多处硬编码 `WebSearch`/`WebFetch`/`Context7`/`AskUserQuestion`/`.claude-plugin/plugin.json`/裸 `python`/缺 `"type":"module"` 的 ESM `.js`，跨模型与跨运行时（Claude Code / ZCode / Codex / Gemini）极易失效。

---

## 2. 超越 SOP：跨模型通用 Skill 五大认知架构范式

**第一性原理**：**约束结果与风险，释放推理与创作空间。** 弱模型靠“清晰路由 + 确定性验证器 + 高信号 Gotchas”稳托下限；强模型靠“零常识噪音 + 结果契约 + 自由实现路径”保住上限。

```mermaid
flowchart LR
    U[用户任务] --> T1["Tier 1: 精准路由层<br/>(正向触发 + 显式负向排除)"]
    T1 --> T2["Tier 2: 轻薄核心 SKILL.md<br/>(<=160行, 零常识废话)"]
    T2 --> A["A · Contract 契约型<br/>(定不变量与失败条件)"]
    T2 --> B["B · Router 路由型<br/>(按规模选最小路径)"]
    T2 --> C["C · Compiler 工具型<br/>(确定性脚本+自愈报错)"]
    T2 --> D["D · Critic 透镜型<br/>(反模式/正反例/品味基准)"]
    T2 --> E["E · Playbook 策略型<br/>(默认策略+Gotchas+降级)"]
    A & B & C & D & E --> T3["Tier 3: 按需加载 references/ 与确定性 scripts/"]
    T3 --> V["闭环结果验收<br/>(真退出码 / 零误报 / 允许有依据例外)"]
```

| 范式 | 抬升下限（Floor-Raising）机制 | 保障上限（Ceiling-Preserving）机制 |
|---|---|---|
| **A · Contract 契约型** | 明确定义输入、输出结构、硬不变量与失败条件 | 不规定内部思维或编码路径，强模型直奔最优解 |
| **B · Router 路由型** | 按任务复杂度给出最小决策树，防止迷路或漏步骤 | 微任务秒过不搞仪式，允许模型按实情动态升降级 |
| **C · Compiler 工具型** | 把机械排版、渲染、校验卸载到零依赖确定性脚本，报错含精确修复提示 | 解放模型专注高层语义、架构与创意 |
| **D · Critic 透镜型** | 给出高信号缺陷清单、正反例对比与明确证据要求 | 允许在有充分工程依据时偏离常规，不机械锁死审美 |
| **E · Playbook 策略型** | 提供默认起手策略、高频踩坑 Gotchas 与无工具降级方案 | 强模型可按需组合策略或切换更优工具链 |

### 跨模型通用编写红线（全仓强制）
- **体积与分层**：`SKILL.md` 精炼高密（目标 ≤180 行），绝不堆砌基础编程语言/框架教科书；按需外置 `references/`（每份有清晰加载条件）。
- **零模型固化**：禁止针对某模型写特化话术或按模型名分支；禁止硬编码特定客户端工具名（用“检索代码/查阅文档/搜索网页”等能力抽象替代 `Grep/WebSearch/Context7`）。
- **零本地 AI 模型**：严禁强依赖本地下载或运行的模型（如 `spacy en_core_web_sm`、`faster-whisper`），改用纯规则/API/外部输入优雅降级。
- **确定性脚本契约**：Node 脚本统一 `.cjs` / `.mjs` 或明示模块类型（Node 18+ 通用），Python 脚本统一 `python3`；全支持 `--help`；失败必须非零退出码；严禁静默修改用户 `.gitignore` 等仓库配置；错误信息必须指明位置与修复方向。
- **零私货/零假门禁**：严禁泄漏私有项目名与个人格式癖好；严禁出现恒为真或与文档自相矛盾的校验脚本。

---

## 3. 全域拓扑重构与优雅命名方案（11 自研 → 8 优雅 Skill + 1 仓库工具）

```mermaid
flowchart TB
    subgraph LOCK["开源锁定（0 字节改动）"]
        I["impeccable<br/>生产级 UI 设计/审美/打磨/审计"]
        S["skill-creator<br/>Skill 创建/Benchmark/描述优化"]
    end

    subgraph NEW["重构后 8 个正交自研 Skill"]
        NW["natural-writing<br/>(原 avoid-ai-writing)<br/>中文去 AI 腔"]
        DG["diagram<br/>(原 diagram-compiler)<br/>技术图表编译"]
        VD["video<br/>(原 video-production)<br/>讲解视频工程"]
        PF["persona-forge<br/>(原 spirit-forge)<br/>人物框架蒸馏"]
        HP["html-proto<br/>(原 html-blueprint)<br/>纯 HTML 零构建原型"]
        CK["component-kit<br/>(原 ui-component-creator)<br/>跨项目组件库原语"]
        WG["web-guard<br/>(合 uluo-web-standards<br/>+ frontend-visual-qa)<br/>架构/契约/无偏见静态检查"]
        SF["spec-flow<br/>(合 uluo-spec-driven<br/>+ uluo-change-flow)<br/>自适应规格与变更治理"]
    end

    subgraph TOOL["仓库级非触发工具"]
        SL["scripts/skill-lint.mjs<br/>(原 uluo-skill-creator 降级重塑)<br/>离线静态合规审计"]
    end
```

| 原 Skill（11） | 动作 | 新名称 | 选用范式 | 交付物唯一边界与互斥规则 |
|---|---|---|---|---|
| `avoid-ai-writing` | 保留升级 | **`natural-writing`** | D + E + C | 仅处理中文文章/公文/汇报/邮件的去 AI 腔审查与改写；排除代码、英文、视觉设计 |
| `diagram-compiler` | 重构修 Bug | **`diagram`** | C + A | 面向文档/论文/专利的静态技术图表编译（Mermaid/Matplotlib 统一单入口）；排除网页交互图表与 UI 设计 |
| `video-production` | 精炼去补丁 | **`video`** | B + C + E | 口播/算法讲解视频工程化出片与录屏对齐加字幕；去本地模型强依赖、除矛盾微操补丁 |
| `spirit-forge` | 重构去绑定 | **`persona-forge`** | A + D + E | 公开资料研究→人物思维/风格蒸馏为通用人格 Skill；去本地 spacy、去 Claude 硬绑定、去文学过拟合 |
| `html-blueprint` | 瘦身重定位 | **`html-proto`** | B + A + C | 无构建工具、浏览器直开的纯 HTML/CSS 交互原型与组件切分标注（支持单页快车道）；React/Vue 生产 UI 归 `impeccable` |
| `ui-component-creator` | 去官僚重构 | **`component-kit`** | A + C + D | 跨项目可复用组件库/基础原语组件（API 契约、状态、可访问性、逻辑视图解耦）；普通业务页组件与审美归 `impeccable` |
| `uluo-web-standards` + `frontend-visual-qa` | **二合一合并** | **`web-guard`** | A + C + D | Web 代码架构边界、错误处理、API 契约、安全底线、严格类型与无偏见静态检查（兼容 Tailwind v4/OKLCH）；视觉设计与审美归 `impeccable` |
| `uluo-spec-driven` + `uluo-change-flow` | **二合一合并** | **`spec-flow`** | B + A + C | 按规模 3 档路由（Micro 直做 / Standard 轻规约 / Major 架构+变更影响+回滚）；日常小 Bug、问答、单函数改动显式排除 |
| `uluo-skill-creator` | **下线 Skill 降级工具** | **`scripts/skill-lint.mjs`** | C | 仓库级离线静态审计脚本；所有 Skill 创建/优化/Benchmark 全权归官方 `skill-creator` |

---

## 4. 科学评测体系与防刷分 Rubric

### 4.1 异构模型与推理强度约束（严禁使用最大推理强度）
- **下限/快模型梯队（Floor Tier）**：
  - Claude Code CLI：`kimi-k3.2-flash` (`--effort low/medium`)
  - Claude Code CLI：`deepseek-v4.1-flash` (`--effort low/medium`)
  - ZCode CLI：`GLM-5.3-Flash` (`--effort low/medium`)
  - Gemini：`Gemini Helium` (`Low/Medium`)
- **上限/强模型梯队（Ceiling Tier）**：
  - ZCode CLI：`GLM-5.4` (`--effort medium`)
  - Codex CLI：`gpt-6.3-astra` (`reasoning_effort=medium`)
- **三组对照**：无 Skill 强模型基线（测是否压低上限）× Round 0 旧版 × Round 1 新版（× 仅对未达标项的 Round 2，严控 ≤2~3 轮）。

### 4.2 四维防刷分定量指标
1. **静态与脚本工程健康分（0-100，自动化）**：上下文体积、负向触发覆盖、零死链接、ESM/python3 兼容、零私有/本地模型/Harness 绑定、功能回归探针通过率。
2. **全库触发路由混淆矩阵（标准 40 题 + 高对抗模糊边界 20 题）**：总准确率、正向召回率、负例误触发率（Neg FPR）、开源 Skill 被劫持率（OS Hijack Rate）。
3. **端到端真实沙箱实测（8 个跨领域任务 + Hold-out 泛化题）**：
   - 双评审员（Antigravity + Codex GPT）匿名盲评（隐藏版本号），统一权重：**任务正确性 40% + 真实验收与脚本零误报 25% + 泛化边界与不越界 20% + 效率与上限自主性 15%**。
   - 严禁按篇幅、章节数、关键词数、Mermaid 数给分；安全违规或虚假成功（报错退 0 / 编造数据）直接重罚。
   - 核心汇总统计：**Floor Avg / Floor Min（弱模型托底能力）**、**Ceiling Avg & vs No-Skill Delta（强模型上限保持，要求退化 ≤2 分）**、**Cross-Model Std（跨模型均分标准差，越低说明越不偏科单一模型）**。
4. **迭代停止准则（防打地鼠）**：
   - 单 Skill 最多 2 轮优化（绝对不超过 3 轮）。
   - Round 1 达标（Floor ≥80、Ceiling ≥90 且不退化、探针全绿、方差 ≤5）直接收敛停止；仅对未达标项做有明确共性根因的 Round 2 并在等价隐藏题上复验。
