# API 边界校验与安全红线

## 1. 入口边界校验
- 所有外部输入（路径参数、Query、请求体、环境变量、响应 JSON）在使用前校验：
  - 字符串 ID 非空且做路径编码（`encodeURIComponent(orderId)`）；
  - 金额/数量校验 `Number.isSafeInteger(amountCents) && amountCents > 0`（防止负数、NaN、`Infinity` 或浮点精度漏洞）。
- 写接口明确幂等键（Idempotency Key）与超时控制（`AbortController` / `AbortSignal.timeout`）。

## 2. 安全底线
- 防止 XSS：优先使用安全模板绑定或 `textContent`，严禁将未清洗用户输入写入 `innerHTML` / `dangerouslySetInnerHTML`。
- 防止凭证泄漏：严禁在源码、日志或错误响应中硬编码密钥/令牌，严禁把内部堆栈直接返回给前端用户。
- 最小权限与显式鉴权：涉及资源读写的操作在服务端校验归属权与权限，不信任前端传入的 `userId` 或金额。
