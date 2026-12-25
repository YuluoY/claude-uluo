# 动态导演手册（Motion Director）

**核心信念**：讲解视频是在时间轴上演绎“状态变化”，而不是把文字切成静态幻灯片朗读。非字幕主画面严格控制为 **≤ 10 字短锚点**，把复杂解释交给口播、字幕与持续演进的画面动作。

## 4 大动态叙事范式

| 范式 | 适用场景 | 视觉语言与推荐工具 |
|---|---|---|
| **A · 快切强钩子**（Fireship / 硬件茶谈） | 开场破冰、痛点冲击、性能差距直击 | 前 3 秒用 `FullBleedMedia`（满屏实拍/热梗 + 10 字内冲击钩子）或 `AppStage`（终端报错/飙红）建立悬念；性能/启动速度差异用 `SplitRace` 竞速直出胜负 |
| **B · 单世界持续演化**（3Blue1Brown） | 数学/算法/协议/抽象机制的层层展开 | 在 `src/scenes/*.tsx` 用同一套核心角色（锁头、密钥、容器、数据流）跨镜持续变形、合并与推进，聚焦时用居中锚定 `<CameraRig>` 单向推近并停住 |
| **C · 系统链路状态机**（ByteByteGo） | 分布式架构、网络握手、拥堵与治理 | 用 `FlowCanvas` 或 `<AnimatedPath>` + `<PacketFlow>` + `<LiveMeter>` 完整演活「正常通行 → 突增拥堵/撞墙阻断 → 切方案恢复畅通」的动态因果 |
| **D · 证据圈选叙事**（Vox） | 论文图表、产品网页、文档源码、历史现场 | 用 `FullBleedMedia` 全出血铺满画布 + 克制单向推镜，随口播关键词触发 `<HighlighterWipe>`（荧光扫绘/手绘圈选）锁定局部证据 |

## 镜头稳态与防眩晕法则（三脚架铁律）

观众感到画面“晕、飘、不稳”，根源在于**把本该静止的舞台容器当成了动画对象**。严格区分两类运动：

| 类型 | 特征与做法 | 判定 |
|---|---|---|
| **真动态演进（提倡）** | **舞台像架在三脚架上纹丝不动**；运动完全发生在因果事件内部——数据包沿链路飞驰、终端逐字打字滚屏、锁头落锁变绿、进度条推进、荧光笔划过证据、新组件弹性入场后立刻稳稳锁死 | 清晰、专业、耐看 |
| **伪动态漂移（严禁）** | 对背景底图、点阵网格、标题或已落定卡片施加 `Math.sin()` 呼吸缩放、持续微幅平移/漂移、无故上下浮动，或 `<CameraRig>` 往返呼吸缩放（`1→1.05→1`） | 制造晕动症，触发 `[camera_drift_risk]` |

- **默认不用运镜**：常规链路/对比/界面镜直接放在静止 `<Stage>` 上，不包无意义的 `<CameraRig>`。
- **运镜必须单向定格**：只有明确要“推近看某个核心聚焦事件”时才启用 `<CameraRig>`（默认 `origin="center"` 即 `'50% 50%'` 居中防漂移），做**一次**克制的单向缓推后即刻稳稳停住，严禁反复放大缩小或左右慢摇。
- **单镜锁稳、跨镜切景别**：三脚架锁死的是单镜内的机位与背景；跨镜仍应通过干净硬切切换景别（如全景机制 ↔ 局部特写 ↔ 全屏实景插切），避免全片 40 秒钉死在同一构图。

## 单镜 3 拍戏剧弧（消灭 4.0s 死图）

每个镜头（尤其是 ≥ 4 秒的核心讲解镜）按 3 拍组织事件演进，既保证画面活起来，又绝不靠无意义晃动凑动态率：

1. **第 1 拍 · 建场（0–0.6s）**：视觉主体随 `spring` 弹性落地并立刻锁死位置，短锚点（≤ 10 字）经 `<KineticText>` 利落弹出。
2. **第 2 拍 · 动作与冲突（中段，绑定 `cues`）**：口播说到关键转折词时触发因果变化——数据包切换 `burst`/`blocked`、负载仪表状态切为 `"过载"`、浏览器锁头弹簧落锁、荧光圈选扫过证据区。
3. **第 3 拍 · 结果定格与交接（尾段）**：状态落定（胜出高光扫过、指标切为 `"畅通"`、结论定锚），留出稳固的主体位置供下一镜顺畅承接。

## 跨镜头主体连续性与混编节奏

- **默认无顶栏更高级**：管线默认已关闭顶部 `header` 与 `chapterBar`，短平快科普默认全画幅无顶栏；仅长教程需章节刻度导航时，再在 `video.config.json` 显式开启 `overlays.chapterBar.enabled: true`。
- **单文件多 `phase` 共享坐标锚点**：核心 3–5 镜优先用粗线刊物原语（`<DotCanvas>` / `<StageHeader>` / `<HeroEntity>` / `<BoldToken>` / `<BoldTrack>` / `<BoldStream>` / `<BigStamp>`）写 **1 个精简连续世界 TSX（建议 120–220 行，经 `phase` prop 切换各镜并共享左右主节点坐标锚点防碰撞）**，避免 6 镜拼 4 套画风，也不要拆成 3–4 个 300 行重复文件各自手算坐标；严禁在角落挂微缩状态进度条分散焦点。
- **空间方位守恒 & 精确组件契约**：同一组概念跨镜保持固定方位与色相；`AppStage(variant="browser")` 搭配 `lockState: "locking"` + `lockAt` 会自动同步锁头状态并渲染渐进加密网页内容（无需手塞空白大框）；`<KineticText>` / `TextBlock` 的 `emphasis` 接收 `string | string[]`（高亮词或词数组，**不可填布尔值 `true`**）。
- **同世界用 `cut` 续接与反打断节奏**：连续 2 镜在同一空间演化时设 `transition: { "type": "cut" }`，避免整屏 `fade` 打断连续感；**严禁在第 1 镜 `FullBleedMedia` 实拍钩子后第 2 镜立刻切静态双卡 `SplitRace` 打断情绪**——先进入核心机制冲突，演清因果后再硬切 `SplitRace` 做收束对比。
- **典型 40–60 秒讲解片 6 镜混编节奏**：
  1. `s1`（0–5s）：`FullBleedMedia` 满屏冲突实拍/热梗 + ≤ 8 字悬念钩子（或直接进粗线刊物世界第 1 `phase`）
  2. `s2`（5–14s）：**粗线刊物单文件 TSX `phase: 1`**（建立核心实体与痛点冲突，严禁此处直接插双卡对比）
  3. `s3`（14–26s）：**同一 TSX `phase: 2`**（`BoldTrack` + `BoldStream` + `BoldToken` 演活机制转折）
  4. `s4`（26–36s）：**同一 TSX `phase: 3`**（`BigStamp` 定锚结果）或按需硬切 `SplitRace` 对比两套方案
  5. `s5`（36–46s）：`AppStage`（终端/浏览器落锁实景）或 `FullBleedMedia`（`highlight` 荧光圈选证据）
  6. `s6`（46–54s）：同一粗线刊物世界收口 `phase` + 一句 10 字内定锚结论

## 反 PPT 与防眩晕红线（自检清单）

- **单镜静止红线**：主画面连续静止不得超过 `4.0s`（否则 `vp.py qa` 报 `[static_ppt_detected]`），但绝不用背景/元素漂移伪造动态。
- **主画面字数红线**：非代码/非数据表/非字幕区，屏幕只留 ≤ 10 字短锚点，禁止写 3 行以上说明段落或把口播原文复制上屏。
- **混编多样性红线**：禁止连续 3 镜使用同构文字卡片；传统静态组件占比不得超过全片 50%（否则报 `[ppt_heavy_storyboard]`）。

## 32 行类型安全粗线刊物多 `phase` TSX 骨架（通用示范：缓存命中与回源）

将自定义场景放入 `src/scenes/<Name>.tsx` 并在 `src/scenes/index.ts` 登记（1 个 120–220 行文件覆盖多 `phase`、共享坐标锚点防压盖）；装好依赖（`vp.py setup`）后 `vp.py check` 会自动执行 `tsc --noEmit`，**无需预读引擎源码**。下方骨架纯用 7 大粗线刊物原语（三脚架稳态、360px 大体量实体、80×58px 块状流、零蚂蚁字）：

```tsx
import React from 'react';
import { interpolate, spring } from 'remotion';
import { BigStamp, BoldStream, BoldToken, BoldTrack, DotCanvas, HeroEntity, Stage, StageHeader, useCueFrame, useStage } from '../engine';
import type { SceneProps } from '../engine';

type Props = { phase: 'miss' | 'hit'; title: string; hitCue?: string };

export const CacheWorld: React.FC<SceneProps<Props>> = ({ props }) => {
  const { width, height, frame, fps, theme, unit } = useStage();
  const isHit = props.phase === 'hit';
  const cueFrame = useCueFrame(props.hitCue ?? 'hit', Math.round(fps * 1.1));
  const act = spring({ frame: Math.max(0, frame - cueFrame), fps, config: { damping: 16, stiffness: 200 } });
  const cy = Math.round(height * 0.52);
  const client = { x: Math.round(width * 0.18), y: cy };
  const cache = { x: Math.round(width * 0.5), y: cy };
  const db = { x: Math.round(width * 0.82), y: cy };
  const tokenX = interpolate(act, [0, 1], [client.x + 190 * unit, cache.x - 180 * unit]);
  const targetX = isHit ? cache.x : db.x;
  return (
    <Stage background="theme">
      <DotCanvas />
      <StageHeader kicker={isHit ? '缓存命中' : '缓存未命中'} title={props.title} />
      <BoldTrack from={{ x: client.x + 185 * unit, y: cy }} to={{ x: cache.x - 185 * unit, y: cy }} label="查询" />
      <BoldTrack from={{ x: cache.x + 185 * unit, y: cy }} to={{ x: db.x - 185 * unit, y: cy }} dashed={isHit} label={isHit ? '跳过回源' : '穿透查库'} opacity={isHit ? 0.35 : 1} />
      <BoldStream from={{ x: client.x + 190 * unit, y: cy }} to={{ x: cache.x - 190 * unit, y: cy }} color={isHit ? theme.colors.success : theme.colors.accent} speed={isHit ? 0.65 : 0.42} />
      {!isHit ? <BoldStream from={{ x: cache.x + 190 * unit, y: cy }} to={{ x: db.x - 190 * unit, y: cy }} color={theme.colors.danger} speed={0.28} /> : null}
      <HeroEntity x={client.x} y={cy} variant="browser" label="客户端" status="active" revealProgress={isHit ? act : 0.35} />
      <HeroEntity x={cache.x} y={cy} variant="server" label="内存缓存" status={isHit ? 'ok' : 'warn'} />
      <HeroEntity x={db.x} y={cy} variant="database" label="磁盘数据库" status={isHit ? 'idle' : 'danger'} opacity={isHit ? 0.45 : 1} />
      <BoldToken x={tokenX} y={cy - 175 * unit} label={isHit ? '热数据' : '回源请求'} tone={isHit ? 'ok' : 'warm'} />
      {act > 0.05 ? <BigStamp x={targetX + 145 * unit} y={cy - 115 * unit} size={136 * unit} tone={isHit ? 'ok' : 'danger'} symbol={isHit ? 'check' : 'cross'} scale={0.6 + 0.4 * act} opacity={act} /> : null}
    </Stage>
  );
};
```

> **开发自检**：全部实体宽度 ≥ 320px、胶囊 ≥ 150×76px、标签 ≥ 28px；背景与已落定实体纹丝不动（禁 `Math.sin()` 呼吸缩放与角落微缩进度条）。
