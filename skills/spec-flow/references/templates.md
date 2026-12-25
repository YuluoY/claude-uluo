# Spec Flow 精简文档模板

> 仅在 Standard / Major 档位按需选用；Micro 微改不写任何文档。

## 1. `specs/<feature>/spec.md`（权威规约）
```markdown
# <Feature Title> (vX.Y.Z)

> Date: YYYY-MM-DD | Status: Draft / Active

## 目标与非目标
- 目标：...
- 非目标：...

## 核心设计（接口 / 数据模型 / 状态流转）
（复杂流程用 fenced mermaid 图示，允许节点内使用 `<br/>`）

## 边界条件与错误处理
- ...

## 验收标准
- [ ] ...
```

## 2. `specs/<feature>/changes/CHG-NNN-slug.md`（存量 Major 变更影响分析）
```markdown
# CHG-NNN: <变更标题>

> Date: YYYY-MM-DD | Baseline: v1.x.y -> v2.x.y

## 变更背景与 Delta
- 变更前：...
- 变更后：...

## 影响面与风险评估
| 影响模块 | 变更内容 | 风险等级 | 缓解措施 |
|---|---|---|---|
| 鉴权服务 | Session 切换 JWT + Refresh Token | 高 | 双轨校验灰度切换 |

## 兼容与回滚方案
- 兼容窗口：...
- 回滚触发条件与步骤：...
```

## 3. `specs/<feature>/checklist.md`（独立验收清单）
```markdown
# 验收清单

- [ ] 单元测试与集成测试全部通过（附真实命令）
- [ ] 旧会话/旧接口兼容或迁移策略已验证
- [ ] 回滚开关或降级路径已验证
```
