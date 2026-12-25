# 分层架构与依赖倒置指南

## 单向依赖方向
```mermaid
flowchart LR
    UI["UI / Views / Controllers"] --> APP["Application / Use Cases"]
    API["API / Adapters / Infra"] --> DOM["Domain (核心模型与纯规则)"]
    APP --> DOM
```

- **`domain/` 零外部 I/O**：不直接导入 `fetch` 包装器、数据库 ORM、框架 Store 或 UI 组件。
- **端口适配器解耦示例**：
  - 错误：`src/domain/order.ts` 直接 `import { postJson } from '../infra/http'`
  - 正确：在 `src/domain/order.ts` 定义 `export interface OrderRepository { save(order: Order): Promise<void> }`，由外层 `src/api/` 或 `src/application/` 注入 `http` 实现。
- **Feature-Sliced 与 DDD 兼容**：无论仓库采用按功能切片（`features/<name>/`）还是按技术分层（`domain/application/infra/`），同一原则生效——**核心业务规则不反向依赖具体传输与存储细节，且模块间禁止循环引用**。
