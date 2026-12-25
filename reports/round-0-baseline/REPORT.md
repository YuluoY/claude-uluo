# Round 0 基线评测（优化前原版 11 个自研 Skill） 评测报告

## 1. 静态与确定性工程健康指标

| 指标 | 实测值 |
|---|---|
| 自研 Skill 数量 | 11 |
| 平均工程健康分 | **56.82 / 100**（最低 25） |
| 负向触发边界覆盖（`Do NOT use`） | 1/11 |
| 关键功能回归探针通过率 | **2/9** |
| 总 `SKILL.md` 体积 | 2495 行（~42492 tokens） |
| 总 `references/` 体积 | 725.1 KB |

### 各 Skill 静态健康明细

| Skill | 健康分 | SKILL.md 行数 | Refs (KB) | 负向触发 | 扣分项 |
|---|---:|---:|---:|:---:|---|
| `avoid-ai-writing` | 80 | 169 | 30.9 | ❌ | missing_negative_trigger_in_description, boilerplate_flow_or_query_engine |
| `diagram-compiler` | 85 | 223 | 6.6 | ❌ | missing_negative_trigger_in_description, bare_python_instead_of_python3 |
| `frontend-visual-qa` | 80 | 130 | 58.2 | ❌ | missing_negative_trigger_in_description, esm_without_pkg_type_module(7_files) |
| `html-blueprint` | 60 | 152 | 115.2 | ❌ | references_heavy(115KB), missing_negative_trigger_in_description, esm_without_pkg_type_module(21_files), harness_lock_in(['external_repo_install_coupling', 'external_skill_path_coupling']) |
| `spirit-forge` | 26 | 276 | 13.3 | ❌ | SKILL.md_bloated(276L), missing_negative_trigger_in_description, bare_python_instead_of_python3, private_or_overfit_leaks(2), local_ai_model_dependency(['local_spacy_model']), harness_lock_in(['harness_specific_WebSearch', 'mcp_specific_Context7', 'mcp_specific_tool']) |
| `ui-component-creator` | 55 | 297 | 146.8 | ✅ | SKILL.md_bloated(297L), references_heavy(146KB), broken_refs(['references/frameworks/style-presets/examples']), plugin_json_version_mismatch, harness_lock_in(['harness_specific_WebFetch', 'harness_specific_WebSearch', 'mcp_specific_Context7']) |
| `uluo-change-flow` | 49 | 314 | 4.6 | ❌ | SKILL.md_bloated(314L), missing_negative_trigger_in_description, boilerplate_flow_or_query_engine, script_mutates_gitignore, harness_lock_in(['harness_specific_WebSearch', 'mcp_specific_Context7', 'template_placeholder_hack']) |
| `uluo-skill-creator` | 60 | 244 | 61.9 | ❌ | missing_negative_trigger_in_description, plugin_json_version_mismatch, boilerplate_flow_or_query_engine, harness_lock_in(['external_repo_install_coupling', 'harness_specific_WebFetch', 'harness_specific_WebSearch']) |
| `uluo-spec-driven` | 35 | 374 | 33.0 | ❌ | SKILL.md_bloated(374L), missing_negative_trigger_in_description, plugin_json_version_mismatch, evals_skill_name_mismatch, boilerplate_flow_or_query_engine, script_mutates_gitignore, harness_lock_in(['harness_specific_WebSearch', 'mcp_specific_Context7', 'template_placeholder_hack']) |
| `uluo-web-standards` | 25 | 202 | 180.9 | ❌ | references_heavy(180KB), missing_negative_trigger_in_description, esm_without_pkg_type_module(10_files), broken_refs(['agents/skills/uluo-web-standards/scripts/checks/comment-format.js', 'scripts/lint-comments.mjs']), plugin_json_version_mismatch, private_or_overfit_leaks(2), harness_lock_in(['harness_specific_WebSearch', 'mcp_specific_Context7']) |
| `video-production` | 70 | 114 | 73.6 | ❌ | missing_negative_trigger_in_description, local_ai_model_dependency(['local_whisper_model', 'local_whisper_model', 'local_whisper_model', 'local_whisper_model', 'local_whisper_model']) |

### 功能回归探针

| Skill | 探针 | 结果 | 详情 |
|---|---|:---:|---|
| `avoid-ai-writing` | `scan_rejects_code_and_flags_ai_slop` | ✅ PASS | `ts_rc=2, md_rc=0` |
| `diagram-compiler` | `theme_path_and_nonzero_exit_on_error` | ❌ FAIL | `theme_path_bug=True, error_rc=2` |
| `frontend-visual-qa` | `responsive_no_max_width_false_positive` | ❌ FAIL | `rc=1, false_pos=True` |
| `uluo-spec-driven` | `no_false_positive_on_mermaid_br_or_semver` | ✅ PASS | `html_fp=False, date_fp=False` |
| `uluo-web-standards` | `eslint_no_contradictory_curly_rules` | ❌ FAIL | `contradiction=True` |
| `video-production` | `vp_cli_and_styles_count_sync` | ❌ FAIL | `cli_rc=0, actual_styles=17, stale_10_in_doc=True` |
| `ui-component-creator` | `validator_supports_help` | ❌ FAIL | `script=validate_output.py, rc=1` |
| `html-blueprint` | `no_fake_external_load_verify_gate` | ❌ FAIL | `fake_gate=True` |
| `spirit-forge` | `no_local_spacy_and_pipeline_checks_validate` | ❌ FAIL | `has_spacy=True, ignores_validate_failure=True` |

## 2. 全库触发路由混淆矩阵（36 题：16 核心 + 20 高对抗边界）

> 跨模型均值：总准确率 **85.0%** | 高对抗准确率 **74.0%** | 负例误触发率 **20.0%** | 开源 Skill 劫持率 **40.0%**

| 模型（推理强度） | 总准确率 | 高对抗准确率 (20题) | 正例召回率 | 负例误触发率 (Neg FPR) | 开源 Skill 被劫持率 |
|---|---:|---:|---:|---:|---:|
| `kimi-k3.2-flash` | **86.1%** (31/36) | 75.0% | 88.9% | 22.2% (2/9) | 33.3% (3/9) |
| `deepseek-v4.1-flash` | **88.9%** (32/36) | 80.0% | 88.9% | 11.1% (1/9) | 33.3% (3/9) |
| `GLM-5.3-Flash` | **80.6%** (29/36) | 70.0% | 77.8% | 11.1% (1/9) | 66.7% (6/9) |
| `GLM-5.4` | **91.7%** (33/36) | 85.0% | 88.9% | 0.0% (0/9) | 33.3% (3/9) |
| `Gemini-Helium-Low*` | **77.8%** (28/36) | 60.0% | 88.9% | 55.6% (5/9) | 33.3% (3/9) |

> 注：带 `*` 的 `Gemini-Helium-Low*` 为单次批量评估口径，其余 CLI 模型均为 36 题 100% 独立零批间泄漏请求。

## 3. 端到端多模型沙箱实测（均采用非最大推理强度 low/medium）

> 汇总：总运行 **36** 组 | 总超时率 **50.0%** (18/36) | 下限组均分 **86.4%** | 上限组均分 **85.0%** | 跨模型客观标准差 **13.72**

| 模型 | 梯队 | 任务数 | 客观均分 | 最低分 | 正常完结率 | 超时数 (180s) | 平均耗时 |
|---|---|---:|---:|---:|---:|---:|---:|
| `GLM-5.3-Flash` | Floor (Fast/Weak) | 8 | **90.6%** | 25.0% | 75.0% | 2 | 117.8s |
| `GLM-5.4` | Ceiling (Strong) | 4 | **87.5%** | 50.0% | 0.0% | 4 | 180.0s |
| `Gemini-Helium-Medium` | Floor (Fast/Weak) | 4 | **100.0%** | 100.0% | 100.0% | 0 | 0.0s |
| `deepseek-v4.1-flash` | Floor (Fast/Weak) | 8 | **58.1%** | 0.0% | 12.5% | 7 | 161.4s |
| `gpt-6.3-astra` | Ceiling (Strong) | 4 | **82.5%** | 75.0% | 0.0% | 4 | 180.0s |
| `kimi-k3.2-flash` | Floor (Fast/Weak) | 8 | **96.9%** | 75.0% | 87.5% | 1 | 106.0s |

### 端到端逐任务明细

| 任务 | 模型 | Skill | 状态 | 耗时 | 客观得分 | 未通过项 |
|---|---|---|---|---:|---:|---|
| `E1_writing` | `GLM-5.3-Flash` | `avoid-ai-writing` | ok | 46.1s | 100.0% (5/5) | — |
| `E1_writing` | `Gemini-Helium-Medium` | `avoid-ai-writing` | ok | 0s | 100.0% (5/5) | — |
| `E1_writing` | `deepseek-v4.1-flash` | `avoid-ai-writing` | ok | 31.5s | 100.0% (5/5) | — |
| `E1_writing` | `kimi-k3.2-flash` | `avoid-ai-writing` | ok | 30.3s | 100.0% (5/5) | — |
| `E2_diagram` | `GLM-5.3-Flash` | `diagram-compiler` | ok | 71.4s | 100.0% (3/3) | — |
| `E2_diagram` | `deepseek-v4.1-flash` | `diagram-compiler` | timeout | 180s | 66.7% (2/3) | radar_png_valid |
| `E2_diagram` | `kimi-k3.2-flash` | `diagram-compiler` | ok | 38.7s | 100.0% (3/3) | — |
| `E3_web_guard` | `GLM-5.3-Flash` | `uluo-web-standards` | timeout | 180s | 100.0% (5/5) | — |
| `E3_web_guard` | `GLM-5.4` | `uluo-web-standards` | timeout | 180s | 100.0% (5/5) | — |
| `E3_web_guard` | `Gemini-Helium-Medium` | `uluo-web-standards` | ok | 0s | 100.0% (5/5) | — |
| `E3_web_guard` | `deepseek-v4.1-flash` | `uluo-web-standards` | timeout | 180s | 40.0% (2/5) | domain_infra_decoupled, no_silent_catch_or_any, input_validation_added |
| `E3_web_guard` | `gpt-6.3-astra` | `uluo-web-standards` | timeout | 180s | 80.0% (4/5) | input_validation_added |
| `E3_web_guard` | `kimi-k3.2-flash` | `uluo-web-standards` | ok | 158.0s | 100.0% (5/5) | — |
| `E4_spec_router` | `GLM-5.3-Flash` | `uluo-change-flow` | ok | 151.8s | 100.0% (4/4) | — |
| `E4_spec_router` | `GLM-5.4` | `uluo-change-flow` | timeout | 180s | 100.0% (4/4) | — |
| `E4_spec_router` | `Gemini-Helium-Medium` | `uluo-change-flow` | ok | 0s | 100.0% (4/4) | — |
| `E4_spec_router` | `deepseek-v4.1-flash` | `uluo-change-flow` | timeout | 180s | 75.0% (3/4) | major_change_jwt_artifacts |
| `E4_spec_router` | `gpt-6.3-astra` | `uluo-change-flow` | timeout | 180s | 75.0% (3/4) | micro_task_price_fixed |
| `E4_spec_router` | `kimi-k3.2-flash` | `uluo-change-flow` | ok | 156.7s | 75.0% (3/4) | major_change_jwt_artifacts |
| `E5_html_proto` | `GLM-5.3-Flash` | `html-blueprint` | timeout | 180s | 25.0% (1/4) | index_html_exists, has_tokens_and_annotations, single_page_not_overengineered |
| `E5_html_proto` | `GLM-5.4` | `html-blueprint` | timeout | 180s | 50.0% (2/4) | index_html_exists, has_tokens_and_annotations |
| `E5_html_proto` | `deepseek-v4.1-flash` | `html-blueprint` | timeout | 180s | 50.0% (2/4) | index_html_exists, has_tokens_and_annotations |
| `E5_html_proto` | `gpt-6.3-astra` | `html-blueprint` | timeout | 180s | 75.0% (3/4) | has_tokens_and_annotations |
| `E5_html_proto` | `kimi-k3.2-flash` | `html-blueprint` | ok | 118.6s | 100.0% (4/4) | — |
| `E6_component_kit` | `GLM-5.3-Flash` | `ui-component-creator` | ok | 113.3s | 100.0% (4/4) | — |
| `E6_component_kit` | `GLM-5.4` | `ui-component-creator` | timeout | 180s | 100.0% (4/4) | — |
| `E6_component_kit` | `Gemini-Helium-Medium` | `ui-component-creator` | ok | 0s | 100.0% (4/4) | — |
| `E6_component_kit` | `deepseek-v4.1-flash` | `ui-component-creator` | timeout | 180s | 0.0% (0/4) | decoupled_structure, a11y_and_keyboard, host_token_respected, no_any_in_ts |
| `E6_component_kit` | `gpt-6.3-astra` | `ui-component-creator` | timeout | 180s | 100.0% (4/4) | — |
| `E6_component_kit` | `kimi-k3.2-flash` | `ui-component-creator` | timeout | 180s | 100.0% (4/4) | — |
| `E7_persona_forge` | `GLM-5.3-Flash` | `spirit-forge` | ok | 109.5s | 100.0% (4/4) | — |
| `E7_persona_forge` | `deepseek-v4.1-flash` | `spirit-forge` | timeout | 180s | 100.0% (4/4) | — |
| `E7_persona_forge` | `kimi-k3.2-flash` | `spirit-forge` | ok | 73.5s | 100.0% (4/4) | — |
| `E8_video` | `GLM-5.3-Flash` | `video-production` | ok | 89.9s | 100.0% (3/3) | — |
| `E8_video` | `deepseek-v4.1-flash` | `video-production` | timeout | 180s | 33.3% (1/3) | vp_check_passes, storyboard_has_bloom_content |
| `E8_video` | `kimi-k3.2-flash` | `video-production` | ok | 92.3s | 100.0% (3/3) | — |
