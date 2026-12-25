# 🛠️ claude-uluo

<p align="center">
  <a href="./README.md">中文</a>
  &nbsp;·&nbsp;
  <a href="#-quick-start">Quick Start</a>
  &nbsp;·&nbsp;
  <a href="#-extensions">Extensions</a>
  &nbsp;·&nbsp;
  <a href="#-contributing">Contributing</a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://docs.anthropic.com/en/docs/claude-code"><img src="https://img.shields.io/badge/Claude%20Code-Plugins-orange?logo=claude&logoColor=white" alt="Claude Code"></a>
</p>

A marketplace of Claude Code extensions for frontend development — UI review, component blueprint, visual QA, diagram compilation, doc standards, and more. Install with a single command.

## 🚀 Quick Start

```bash
# 1. Register the marketplace (once per machine)
claude plugin marketplace add YuluoY/claude-uluo

# 2. Install all extensions at once
claude plugin install claude-uluo-all@claude-uluo --scope project

# Or pick one
claude plugin install diagram@claude-uluo --scope project
```

> Requires [Claude Code](https://docs.anthropic.com/en/docs/claude-code) CLI.

## 📦 Installation

### ⚡ Install All (Recommended)

```bash
# Register the marketplace
claude plugin marketplace add YuluoY/claude-uluo

# Install everything
claude plugin install claude-uluo-all@claude-uluo --scope project
```

Or use the one-line script:

```bash
curl -fsSL https://raw.githubusercontent.com/YuluoY/claude-uluo/main/scripts/install.sh | bash -s -- all
```

### 🎯 Install Individual

```bash
claude plugin install <name>@claude-uluo --scope project
```

### 🔄 Update

```bash
claude plugin update <name>
```

## 📖 Usage

```bash
# Install
claude plugin install diagram@claude-uluo --scope project

# List installed
claude plugin list

# Uninstall
claude plugin uninstall diagram@claude-uluo
```

Invoke in Claude Code: `/diagram`

## 📋 Extensions

### 🔌 Plugin

| Name | Description |
|------|-------------|
| claude-uluo-all | Meta plugin — installs all extensions as dependencies |
| [memex](plugins/memex/) | Long-term experience memory — auto learning, knowledge extraction, hybrid vector search |

### 🎨 Skill

**Built by claude-uluo (8 orthogonal universal skills + repo linter `scripts/skill-lint.mjs`)**

| Name | Description |
|------|-------------|
| natural-writing | Chinese de-AI writing & naturalness calibration with zero-dependency `scan.js` & `guard.js` |
| diagram | Unified Mermaid + Matplotlib technical diagram compiler for docs, papers, and patents |
| video | Bold editorial motion explainer video pipeline (v4.1) — borderless Remotion Stage + 7 editorial illustration primitives (`editorial-kit`) + 5 motion primitives, dynamic state-machine scenes, multi-asset CLI, procedural micro-SFX & tripod anti-drift/motion QA |
| persona-forge | Distill real practitioners' decision frameworks and anti-patterns into portable persona skills (zero local AI models) |
| html-proto | Zero-build standalone HTML/CSS interactive prototypes with semantic CSS tokens and `data-component` handoff annotations |
| component-kit | Cross-project reusable UI component library contract (decoupled types, headless logic, host tokens, ARIA/keyboard a11y) |
| web-guard | Web engineering & architecture guardrail (layer boundaries, explicit error propagation, strict TS, security, unbiased static checks) |
| spec-flow | Adaptive spec & requirement change governance (Micro/Standard/Major routing, impact/rollback analysis, zero-false-positive validator) |

**Curated**

| Name | Description | Source |
|------|-------------|--------|
| impeccable | Frontend UI design & review (`4.13.20`) — visual hierarchy, aesthetics, a11y, theming, typography, motion (Web + iOS/Android) | Paul Bakaus |
| modern-web-guidance | Live search for modern Web platform best practices & Baseline fallbacks (requires network) | Google Chrome |
| web-design-guidelines | Offline Vercel Web Interface Guidelines terse `file:line` UI compliance audit — a11y, focus, forms, motion, typography, perf, touch | Vercel Labs |
| skill-creator | Skill creation & evaluation — evals, benchmarking, variance analysis | Claude Code Official |

## 🤝 Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## 📄 License

[MIT](LICENSE)
