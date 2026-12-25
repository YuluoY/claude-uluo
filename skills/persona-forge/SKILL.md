---
name: persona-forge
version: 1.0.0
description: >-
  Research a real domain expert or practitioner from public writings, codebases, or local corpora,
  distill their concrete decision heuristics, anti-patterns, and communication style, and craft a
  portable, cross-model persona skill with deterministic validation.
  Use when the user asks to 研究某位专家并做成人格/专家 skill, 克隆专家思维框架, 拘灵遣将, 人物蒸馏,
  or turn someone's blog/GitHub/notes/talks into a reusable persona skill.
  Do NOT use for casual one-off roleplay or storytelling, simple biographical lookup, or building
  general task/tool skills from scratch (use skill-creator for generic skill authoring and benchmarking).
license: MIT
---

# Persona Forge — 人物思维框架蒸馏与通用人格 Skill 铸造

**认知范式**：交付契约（Contract）+ 证据评审透镜（Critic）+ 降级策略（Playbook）。
把真实人物可验证的判断原则、取舍习惯、反模式和表达风格蒸馏成**跨模型、跨 Agent 运行时通用**的高信噪比 Skill，绝不堆砌空泛人设套话。

## 两条入口（按输入素材自动选路）

| 入口 | 条件 | 做法 |
|---|---|---|
| **A · 本地语料直入（快路径）** | 用户已提供语料文件/目录（文章摘录、评审记录、笔记） | 运行 `python3 "<SKILL>/scripts/distill.py" <语料路径>` 提取客观统计与引语信号 → 语义蒸馏写目标 Skill → 运行 `validate.py` 验收 |
| **B · 公开资料调研** | 用户只提供人名、博客 URL、GitHub 或社媒账号 | 使用当前环境可用的检索/网页抓取工具（或可选 `capture.py`）收集一手资料（文章、代码评审、访谈、演讲）落入语料目录 → 走路径 A 蒸馏并验收 |

> **零本地模型红线**：`distill.py` 与 `validate.py` 为纯 Python 标准库零依赖，不依赖也不下载任何本地 NLP/AI 模型。环境无联网工具时，明确请用户提供本地语料文件即可平滑继续。

## 目标产物契约（生成的通用 Persona Skill）

输出到用户指定目录（如 `out/<persona-slug>/`），保持**轻量、通用、无单平台锁死**：

```text
<persona-slug>/
├── SKILL.md                  # 精炼核心（建议 60–180 行）：触发边界、决策框架、反模式/Gotchas、沟通风格
└── references/               # 按需拆分（可选 1–3 份）：一手原话与案例、领域知识卡片
```

### 质量不变量（强弱模型共享底线）
1. **证据锚定，拒绝空泛标签**：每一条原则和反模式必须源于真实语料（可引用具体原话或失败案例），禁止写“注重最佳实践”“追求代码优雅”等谁都能套的废话。
2. **明确正/负向触发边界**：目标 `SKILL.md` frontmatter 的 `description` 必须同时写清“何时调用该专家视角”与 `Do NOT use when...`。
3. **独立高信号章节**：
   - `## Decision Framework`（≥3 条可执行的条件→动作→理由判断原则）
   - `## Anti-Patterns & Gotchas`（≥3 条该人物明确拒斥的具体坏味道与修正方式）
   - `## Communication & Review Voice`（语气、问题组织方式、如 Blocker vs Nitpick 分级）
4. **跨 Harness 纯净度**：
   - **禁止**在产物里硬编码特定客户端名称、专有工具名、或私有仓库/作者标识；
   - **不强制**生成 `.claude-plugin/plugin.json`（仅当用户明确要求打包进特定插件市场时再附带）。

## 确定性脚本与校验闭环

```bash
# 1. 从本地语料提取高频词、原话、决策与反模式线索（零本地模型）
python3 "<SKILL>/scripts/distill.py" <corpus-file-or-dir> -o signals.json

# 2. 校验生成的 Persona Skill 结构、框架密度与跨平台纯净度（--strict 将警告视为失败）
python3 "<SKILL>/scripts/validate.py" <generated-skill-dir> --strict
```

- 校验失败（退出码 `1`）时按报告精确补齐缺失维度并重跑至通过；切勿为了凑条目编造语料里不存在的观点。

## 高信号 Gotchas

- **抓“否定什么”比抓“赞成什么”更有辨识度**：人物真正的专业品位往往藏在他们反复拒绝的抽象、常见反问和真实 Review 驳回语里。
- **区分自述与实作**：若语料显示该人物口头推崇某原则但在实际工程中做了务实折中，应如实记录为“权衡边界”，而非盲目神化。
- **不要过度模仿文学怪癖**：代码/架构评审专家的核心价值是判断框架，语气只做克制校准，绝不牺牲清晰度。

## 按需查阅 references/

| 文件 | 何时读取 |
|---|---|
| [references/distill-protocol.md](references/distill-protocol.md) | 提炼决策启发式（When → Then → Because）与反模式结构 |
| [references/skill-anatomy.md](references/skill-anatomy.md) | 控制目标 Persona Skill 篇幅与渐进披露分层 |
| [references/source-matrix.md](references/source-matrix.md) | 按领域（工程/写作/产品/研究）选择优先采集的一手信源 |
