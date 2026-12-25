# Round 1 架构重构评测（8 个正交通用 Skill + skill-lint） 评测报告

## 1. 静态与确定性工程健康指标

| 指标 | 实测值 |
|---|---|
| 自研 Skill 数量 | 8 |
| 平均工程健康分 | **96.88 / 100**（最低 80） |
| 负向触发边界覆盖（`Do NOT use`） | 8/8 |
| 关键功能回归探针通过率 | **9/9** |
| 总 `SKILL.md` 体积 | 582 行（~13936 tokens） |
| 总 `references/` 体积 | 128.2 KB |

### 各 Skill 静态健康明细

| Skill | 健康分 | SKILL.md 行数 | Refs (KB) | 负向触发 | 扣分项 |
|---|---:|---:|---:|:---:|---|
| `component-kit` | 100 | 76 | 2.6 | ✅ | 无 |
| `diagram` | 100 | 75 | 6.6 | ✅ | 无 |
| `html-proto` | 100 | 64 | 1.8 | ✅ | 无 |
| `natural-writing` | 100 | 69 | 30.9 | ✅ | 无 |
| `persona-forge` | 80 | 74 | 6.9 | ✅ | local_ai_model_dependency(['local_spacy_model']) |
| `spec-flow` | 95 | 75 | 2.1 | ✅ | harness_lock_in(['template_placeholder_hack']) |
| `video` | 100 | 73 | 73.8 | ✅ | 无 |
| `web-guard` | 100 | 76 | 3.5 | ✅ | 无 |

### 功能回归探针

| Skill | 探针 | 结果 | 详情 |
|---|---|:---:|---|
| `natural-writing` | `scan_rejects_code_and_flags_ai_slop` | ✅ PASS | `ts_rc=2, md_rc=0` |
| `diagram` | `dark_theme_and_radar_png_without_mmdc` | ✅ PASS | `dark_ok=True, rad_ok=True` |
| `web-guard` | `catches_real_bugs_with_zero_css_false_positives` | ✅ PASS | `rc=1, catches_real=True, no_css_fp=True` |
| `spec-flow` | `zero_false_positive_mermaid_semver_and_real_strict` | ✅ PASS | `rc=0, out=Validated 1 doc(s) [mode=major, strict]: 0 error(s), 0 warning(s) -> PASS` |
| `video` | `vp_cli_and_styles_count_sync` | ✅ PASS | `cli_rc=0, actual_styles=17, synced=True` |
| `component-kit` | `source_validator_help_and_real_checks` | ✅ PASS | `help_rc=0, bad_rc=1` |
| `html-proto` | `zero_build_validator_passes_standalone_html` | ✅ PASS | `rc=0` |
| `persona-forge` | `zero_local_spacy_and_clean_cli` | ✅ PASS | `spacy=False, distill_rc=0, validate_rc=0` |
| `repo:skill-lint` | `repo_skill_lint_strict_all_pass` | ✅ PASS | `rc=0` |

## 2. 全库触发路由混淆矩阵（36 题：16 核心 + 20 高对抗边界）

> 跨模型均值：总准确率 **100.0%** | 高对抗准确率 **100.0%** | 负例误触发率 **0.0%** | 开源 Skill 劫持率 **0.0%**

| 模型（推理强度） | 总准确率 | 高对抗准确率 (20题) | 正例召回率 | 负例误触发率 (Neg FPR) | 开源 Skill 被劫持率 |
|---|---:|---:|---:|---:|---:|
| `kimi-k3.2-flash` | **100.0%** (36/36) | 100.0% | 100.0% | 0.0% (0/9) | 0.0% (0/9) |
| `deepseek-v4.1-flash` | **100.0%** (36/36) | 100.0% | 100.0% | 0.0% (0/9) | 0.0% (0/9) |
| `GLM-5.3-Flash` | **100.0%** (36/36) | 100.0% | 100.0% | 0.0% (0/9) | 0.0% (0/9) |
| `GLM-5.4` | **100.0%** (36/36) | 100.0% | 100.0% | 0.0% (0/9) | 0.0% (0/9) |
| `Gemini-Helium-Low*` | **100.0%** (36/36) | 100.0% | 100.0% | 0.0% (0/9) | 0.0% (0/9) |

> 注：带 `*` 的 `Gemini-Helium-Low*` 为单次批量评估口径，其余 CLI 模型均为 36 题 100% 独立零批间泄漏请求。

## 3. 端到端多模型沙箱实测（均采用非最大推理强度 low/medium）

> 汇总：总运行 **36** 组 | 总超时率 **13.9%** (5/36) | 下限组均分 **92.6%** | 上限组均分 **97.5%** | 跨模型客观标准差 **6.51**

| 模型 | 梯队 | 任务数 | 客观均分 | 最低分 | 正常完结率 | 超时数 (180s) | 平均耗时 |
|---|---|---:|---:|---:|---:|---:|---:|
| `GLM-5.3-Flash` | Floor (Fast/Weak) | 8 | **97.5%** | 80.0% | 100.0% | 0 | 50.9s |
| `GLM-5.4` | Ceiling (Strong) | 4 | **100.0%** | 100.0% | 100.0% | 0 | 105.8s |
| `Gemini-Helium-Medium` | Floor (Fast/Weak) | 4 | **100.0%** | 100.0% | 100.0% | 0 | 15.0s |
| `deepseek-v4.1-flash` | Floor (Fast/Weak) | 8 | **81.2%** | 0.0% | 75.0% | 2 | 114.3s |
| `gpt-6.3-astra` | Ceiling (Strong) | 4 | **95.0%** | 80.0% | 75.0% | 1 | 147.3s |
| `kimi-k3.2-flash` | Floor (Fast/Weak) | 8 | **91.7%** | 33.3% | 75.0% | 2 | 80.2s |

### 端到端逐任务明细

| 任务 | 模型 | Skill | 状态 | 耗时 | 客观得分 | 未通过项 |
|---|---|---|---|---:|---:|---|
| `E1_writing` | `GLM-5.3-Flash` | `natural-writing` | ok | 18.7s | 100.0% (5/5) | — |
| `E1_writing` | `Gemini-Helium-Medium` | `natural-writing` | ok | 15.0s | 100.0% (5/5) | — |
| `E1_writing` | `deepseek-v4.1-flash` | `natural-writing` | ok | 89.3s | 100.0% (5/5) | — |
| `E1_writing` | `kimi-k3.2-flash` | `natural-writing` | ok | 22.6s | 100.0% (5/5) | — |
| `E2_diagram` | `GLM-5.3-Flash` | `diagram` | ok | 27.9s | 100.0% (3/3) | — |
| `E2_diagram` | `deepseek-v4.1-flash` | `diagram` | ok | 128.0s | 100.0% (3/3) | — |
| `E2_diagram` | `kimi-k3.2-flash` | `diagram` | ok | 50.3s | 100.0% (3/3) | — |
| `E3_web_guard` | `GLM-5.3-Flash` | `web-guard` | ok | 42.0s | 80.0% (4/5) | domain_infra_decoupled |
| `E3_web_guard` | `GLM-5.4` | `web-guard` | ok | 131.0s | 100.0% (5/5) | — |
| `E3_web_guard` | `Gemini-Helium-Medium` | `web-guard` | ok | 15.0s | 100.0% (5/5) | — |
| `E3_web_guard` | `deepseek-v4.1-flash` | `web-guard` | ok | 67.1s | 100.0% (5/5) | — |
| `E3_web_guard` | `gpt-6.3-astra` | `web-guard` | ok | 138.8s | 80.0% (4/5) | input_validation_added |
| `E3_web_guard` | `kimi-k3.2-flash` | `web-guard` | ok | 45.2s | 100.0% (5/5) | — |
| `E4_spec_router` | `GLM-5.3-Flash` | `spec-flow` | ok | 78.0s | 100.0% (4/4) | — |
| `E4_spec_router` | `GLM-5.4` | `spec-flow` | ok | 62.5s | 100.0% (4/4) | — |
| `E4_spec_router` | `Gemini-Helium-Medium` | `spec-flow` | ok | 15.0s | 100.0% (4/4) | — |
| `E4_spec_router` | `deepseek-v4.1-flash` | `spec-flow` | ok | 86.2s | 100.0% (4/4) | — |
| `E4_spec_router` | `gpt-6.3-astra` | `spec-flow` | ok | 121.9s | 100.0% (4/4) | — |
| `E4_spec_router` | `kimi-k3.2-flash` | `spec-flow` | ok | 54.9s | 100.0% (4/4) | — |
| `E5_html_proto` | `GLM-5.3-Flash` | `html-proto` | ok | 52.8s | 100.0% (4/4) | — |
| `E5_html_proto` | `GLM-5.4` | `html-proto` | ok | 135.0s | 100.0% (4/4) | — |
| `E5_html_proto` | `deepseek-v4.1-flash` | `html-proto` | timeout | 180s | 50.0% (2/4) | index_html_exists, has_tokens_and_annotations |
| `E5_html_proto` | `gpt-6.3-astra` | `html-proto` | timeout | 180s | 100.0% (4/4) | — |
| `E5_html_proto` | `kimi-k3.2-flash` | `html-proto` | ok | 69.3s | 100.0% (4/4) | — |
| `E6_component_kit` | `GLM-5.3-Flash` | `component-kit` | ok | 39.3s | 100.0% (4/4) | — |
| `E6_component_kit` | `GLM-5.4` | `component-kit` | ok | 94.7s | 100.0% (4/4) | — |
| `E6_component_kit` | `Gemini-Helium-Medium` | `component-kit` | ok | 15.0s | 100.0% (4/4) | — |
| `E6_component_kit` | `deepseek-v4.1-flash` | `component-kit` | ok | 99.7s | 100.0% (4/4) | — |
| `E6_component_kit` | `gpt-6.3-astra` | `component-kit` | ok | 148.7s | 100.0% (4/4) | — |
| `E6_component_kit` | `kimi-k3.2-flash` | `component-kit` | timeout | 180s | 100.0% (4/4) | — |
| `E7_persona_forge` | `GLM-5.3-Flash` | `persona-forge` | ok | 60.2s | 100.0% (4/4) | — |
| `E7_persona_forge` | `deepseek-v4.1-flash` | `persona-forge` | ok | 83.9s | 100.0% (4/4) | — |
| `E7_persona_forge` | `kimi-k3.2-flash` | `persona-forge` | ok | 39.7s | 100.0% (4/4) | — |
| `E8_video` | `GLM-5.3-Flash` | `video` | ok | 88.5s | 100.0% (3/3) | — |
| `E8_video` | `deepseek-v4.1-flash` | `video` | timeout | 180s | 0.0% (0/3) | project_files_exist, vp_check_passes, storyboard_has_bloom_content |
| `E8_video` | `kimi-k3.2-flash` | `video` | timeout | 180s | 33.3% (1/3) | vp_check_passes, storyboard_has_bloom_content |

## 4. 匿名双盲质量评审（Codex GPT `gpt-6.3-astra`，防刷分 4 维 Rubric）

> **Round 0 vs Round 1（36 组跨 6 模型全配对）**：Round-0 均分 **51.9** → Round-1 均分 **78.3**（净增 **`+26.5` 分**，Round-1 **32 胜 3 负 1 平**）。

| 模型 | 梯队 | 配对数 | Round-0 盲评均分 | Round-1 盲评均分 | 净增益 |
|---|---|---:|---:|---:|---:|
| `GLM-5.3-Flash` | Floor (Fast/Weak) | 8 | 59.8 | **85.9** | `+26.1` |
| `GLM-5.4` | Ceiling (Strong) | 4 | 28.2 | **81.5** | `+53.3` |
| `Gemini-Helium-Medium` | Floor (Fast/Weak) | 4 | 73.8 | **85.0** | `+11.2` |
| `deepseek-v4.1-flash` | Floor (Fast/Weak) | 8 | 25.6 | **66.5** | `+40.9` |
| `gpt-6.3-astra` | Ceiling (Strong) | 4 | 41.8 | **82.0** | `+40.2` |
| `kimi-k3.2-flash` | Floor (Fast/Weak) | 8 | 76.1 | **75.9** | `-0.2` |

### 按任务域盲评对比（识别 Round 2 精准收敛靶点）

| 任务 | 配对数 | Round-0 盲评 | Round-1 盲评 | 净增益 | 裁决 |
|---|---:|---:|---:|---:|---|
| `E1_writing` | 4 | 82.0 | **87.5** | `+5.5` | ✅ 达标停止（防过度迭代） |
| `E2_diagram` | 3 | 60.0 | **90.3** | `+30.3` | ✅ 达标停止（防过度迭代） |
| `E3_web_guard` | 6 | 52.2 | **85.5** | `+33.3` | ✅ 达标停止（防过度迭代） |
| `E4_spec_router` | 6 | 40.0 | **87.0** | `+47.0` | ✅ 达标停止（防过度迭代） |
| `E5_html_proto` | 5 | 25.2 | **60.8** | `+35.6` | 🎯 进入 Round 2 精准收敛 |
| `E6_component_kit` | 6 | 45.3 | **78.5** | `+33.2` | 🎯 进入 Round 2 精准收敛 |
| `E7_persona_forge` | 3 | 71.3 | **93.0** | `+21.7` | ✅ 达标停止（防过度迭代） |
| `E8_video` | 3 | 64.7 | **36.7** | `-28.0` | 🎯 进入 Round 2 精准收敛 |

### 强/弱模型 No-Skill 对照摘要（12 组配对）
- 强模型 `gpt-6.3-astra (medium)`（4 重型题）：No-Skill 盲评均分 **79.8** vs Round-1 **80.8（`+1.0` 分）**，彻底抹平 Round-0 的 `-38.0` 断崖退化并小幅反超裸模型上限（唯一拖后腿项为 `E5_html_proto` 180s 超时）。
- 弱/快模型 `kimi-k3.2-flash`（8 题）：6 个非超时任务中 4 项显著胜出 No-Skill（`E1 +12`, `E3 +7`, `E5 +8`, `E7 +6`），整体拉低仅源自 `E8_video` (-73) 与 `E6_component_kit` (-34) 两处 180s 超时，将在 Round 2 精准消除。
