# 🛠️ claude-uluo

<p align="center">
  <a href="./README_en.md">English</a>
  &nbsp;·&nbsp;
  <a href="#-快速开始">快速开始</a>
  &nbsp;·&nbsp;
  <a href="#-扩展列表">扩展列表</a>
  &nbsp;·&nbsp;
  <a href="#-贡献">贡献</a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://docs.anthropic.com/en/docs/claude-code"><img src="https://img.shields.io/badge/Claude%20Code-Plugins-orange?logo=claude&logoColor=white" alt="Claude Code"></a>
</p>

Claude Code 前端研发扩展集——覆盖 UI 审查、组件蓝图、可视化 QA、图表编译、文档规范等环节，通过 marketplace 分发，一条命令安装。

## 🚀 快速开始

```bash
# 1. 注册 marketplace（每台机器只需一次）
claude plugin marketplace add YuluoY/claude-uluo

# 2. 一键安装全部扩展
claude plugin install claude-uluo-all@claude-uluo --scope project

# 或者只装某一个
claude plugin install diagram@claude-uluo --scope project
```

> 前提：已安装 [Claude Code](https://docs.anthropic.com/en/docs/claude-code) CLI。

## 📦 安装

### ⚡ 全部安装（推荐）

```bash
# 注册 marketplace
claude plugin marketplace add YuluoY/claude-uluo

# 一键安装全部
claude plugin install claude-uluo-all@claude-uluo --scope project
```

亦可一键脚本：

```bash
curl -fsSL https://raw.githubusercontent.com/YuluoY/claude-uluo/main/scripts/install.sh | bash -s -- all
```

### 🎯 按需安装

```bash
claude plugin install <扩展名>@claude-uluo --scope project
```

### 🔄 更新

```bash
claude plugin update <扩展名>
```

## 📖 使用

```bash
# 安装
claude plugin install diagram@claude-uluo --scope project

# 查看已安装
claude plugin list

# 卸载
claude plugin uninstall diagram@claude-uluo
```

在 Claude Code 对话中直接调用：`/diagram`

## 📋 扩展列表

### 🔌 Plugin

| 名称 | 说明 |
|------|------|
| claude-uluo-all | 元插件——安装此插件自动拉取全部扩展 |
| [memex](plugins/memex/) | 长期经验记忆——自动学习、四层知识提取、混合向量检索 |

### 🎨 Skill

**自研（8 个正交通用 Skill + 仓库级静态审计 `scripts/skill-lint.mjs`）**

| 名称 | 说明 |
|------|------|
| natural-writing | 中文去 AI 腔与自然度校准——分档词表、场景宽严、绝不注入护栏与零依赖 `scan.js`/`guard.js` |
| diagram | 技术图表与静态插图编译器——统一 Mermaid 与 Matplotlib 单入口 CLI，支持架构图、时序图、雷达图、论文/专利附图 |
| video | 粗线刊物动态讲解视频管线（v4.1）——无边框全画幅 Stage + 7 大粗线刊物插画原语（editorial-kit）+ 5 大动效原语 + 高动态状态机剧场 + 多素材 CLI + 程序化微音效 + 三脚架防漂移与动态率 QA |
| persona-forge | 人物思维框架蒸馏——从公开资料或本地语料提炼决策原则、反模式与表达风格，生成跨运行时通用人格 Skill（零本地模型） |
| html-proto | 零构建纯 HTML/CSS 交互原型与交接蓝图——单页/多页双轨、语义 CSS Tokens 与 `data-component` 切分标注 |
| component-kit | 跨项目 UI 组件库原语工程契约——独立公开类型、headless 逻辑解耦、宿主 Token 消费与 ARIA/键盘无障碍 |
| web-guard | Web 工程质量与架构护栏——分层依赖倒置、显式错误处理、严格类型、API 安全校验与无偏见静态检查 |
| spec-flow | 自适应规格与变更治理——Micro/Standard/Major 三档规模路由，统一 `specs/` 契约、影响分析、回滚方案与零误报校验 |

**收录**

| 名称 | 说明 | 来源 |
|------|------|------|
| impeccable | 前端 UI 设计与审查（v4.13.20）——视觉层级、审美、无障碍、主题、排版、动效，覆盖 Web 及 iOS/Android | Paul Bakaus |
| modern-web-guidance | 现代 Web 平台标准与 Baseline 兼容/回退实时检索（前置检索最新 HTML/CSS/DOM 实践，需联网） | Google Chrome |
| web-design-guidelines | Vercel Web Interface Guidelines 离线逐行 UI 合规快检——无障碍、焦点、表单、动效、排版与触控细节 | Vercel Labs |
| skill-creator | Skill 创建与评测——含 evals 基准测试和方差分析 | Claude Code 官方 |

> 前端四层分工：`modern-web-guidance`（写前/审前查最新浏览器标准）→ `impeccable`（视觉设计与审美打磨）→ `web-design-guidelines`（写后离线逐行 UI 微交互快检）→ `web-guard`（工程架构、错误处理、TS 类型与安全）。

## 🗂️ 质量门禁与脚本约定

- 仓库级离线 Skill 静态校验：`node scripts/skill-lint.mjs --strict`（校验全部自研 Skill，开源收录区从 [curated-upstream.json](curated-upstream.json) 自动读取并跳过）
- 检查收录 Skill 上游版本更新：`node scripts/skill-lint.mjs --check-upstream`
- 全量扩展打包：`node scripts/build.mjs`
- 各 Skill 的 `scripts/` 按实际需要提供零依赖校验/编译脚本（如 `check.mjs`、`validate.mjs`、`diagram.py`、`vp.py`），不再强制堆砌模板化的 `flow.js` / `query.js`。详见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 🤝 贡献

详见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 📄 License

[MIT](LICENSE)
