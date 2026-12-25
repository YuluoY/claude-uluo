# 写场景（Remotion / React）

场景是按帧号渲染任意时刻画面的纯函数 React 组件。Remotion 逐帧截图编码，**同一帧永远画出同一张图**。v4.0 默认采用**无边框全画幅动态创作舞台 `<Stage>` + 5 大 Seek-safe 动效原语（`motion-kit.tsx`）**，彻底打破旧版 PPT 卡片限制，自由编写连续帧动画。

## 放在哪、怎么登记与类型兜底

- 自定义场景：`src/scenes/<Name>.tsx`，在 `src/scenes/index.ts` 中 `import` 并加入 `scenes`（按本文档契约直接编写并跑 `vp.py check` 纠错，**无需预读 `template/src/engine/*.tsx` 源码**）。
- **单文件多 `phase` 优先**：连续机制演进优先用 1 个精简文件（建议 100–220 行，经 `phase` prop 切换各镜并共享左右主节点坐标锚点防碰撞），避免拆成 3–4 个 300 行重复文件各自手算坐标。
- 类型包场景：`src/genres/<类型>/`（由 `vp.py genre add` 安装副本）；其中 `AppStage(variant="browser")` 搭配 `lockState: "locking"` + `lockAt` 会自动同步锁态并渲染渐进加密网页内容，无需塞空白占位大框。
- 在 `storyboard.json` 中以 `"source": { "type": "scene", "component": "<Name>", "props": { … } }` 引用。
- **自动类型安全网**：只要 `src/scenes/` 存在自定义 `.tsx` 且项目已安装依赖（`vp.py setup`），`vp.py check` 会自动执行 `tsc --noEmit`，在渲染前拦截全部类型错误。

## 无边框全画幅舞台：`<Stage>` 与 `useStage()`（首选）

`<Stage>` 直接占据完整画布（如 1920×1080 或 1080×1920），**默认已关闭顶部 `header` 与 `chapterBar`**（短平快科普无顶栏更干净高级；长教程按需在 `video.config.json` 显式开启 `overlays.chapterBar.enabled: true`），同时提供 `StageContext` 与 `SlideContext`，可自由组合 `motion-kit`、SVG、`<OffthreadVideo>`、`<Img>`、`<AssetIcon>`、`Box` 与 `Card`。

| API | 参数 / 返回 | 说明 |
|---|---|---|
| `<Stage>` | `background?`: `'theme' \| 'dark' \| 'light' \| CSS颜色或渐变`、`vignette?`、`grid?`、`transparent?`、`style?` | 全画幅动态舞台根容器；设 `data-vp-content` 为 `safeRect` |
| `useStage()` | `{ width, height, safeRect, captionTop, frame, fps, durationInFrames, theme, unit }` | `safeRect` 已避开平台安全区、顶部章节条（若未隐藏）及底部字幕带；`frame` 为镜头内相对帧；`unit` 含画幅与竖屏字号倍率 |

```tsx
import React from 'react';
import { spring } from 'remotion';
import { AssetIcon, KineticText, LiveMeter, PacketFlow, Stage, useCueFrame, useStage } from '../engine';
import type { SceneProps } from '../engine';

type Props = { headline: string; iconA: string; iconB: string };

export const CustomFlow: React.FC<SceneProps<Props>> = ({ props }) => {
  const { width, height, safeRect, frame, fps, theme, unit } = useStage();
  const burstAt = useCueFrame('burst', Math.round(fps * 1.2));
  const p = spring({ frame: Math.max(0, frame - burstAt), fps, config: { damping: 16, stiffness: 200 } });
  const a = { x: width * 0.25, y: height * 0.52 }, b = { x: width * 0.75, y: height * 0.52 };
  const sz = Math.round(104 * unit);
  return (
    <Stage background="theme" grid vignette>
      <PacketFlow from={a} to={b} style={p > 0.5 ? 'burst' : 'fast'} />
      <AssetIcon src={props.iconA} size={sz} color={theme.colors.accent} framed style={{ position: 'absolute', left: a.x - sz / 2, top: a.y - sz / 2 }} />
      <AssetIcon src={props.iconB} size={sz} color={theme.colors.success} framed style={{ position: 'absolute', left: b.x - sz / 2, top: b.y - sz / 2 }} />
      <KineticText text={props.headline} rect={{ x: safeRect.x, y: safeRect.y, w: safeRect.w * 0.7, h: Math.round(92 * unit) }} maxLines={1} />
      <LiveMeter label="链路状态" value={25 + p * 65} valueLabel={p > 0.5 ? '满载' : '畅通'} rect={{ x: safeRect.x, y: safeRect.y + safeRect.h - Math.round(86 * unit), w: Math.min(safeRect.w, Math.round(360 * unit)), h: Math.round(86 * unit) }} />
    </Stage>
  );
};
```

> 更多导演范式、三脚架防眩晕法则与完整粗线刊物多 `phase` TSX 骨架见 [references/motion-director.md](motion-director.md)。

## 粗线刊物插画原语（`editorial-kit`，从 `../engine` 直接导入）

100% 题材无关、自动适配浅/深色主题、纯帧确定性（零 CSS 动画、零 `Math.sin` 漂移）。统一采用 **5–7px 粗墨线 + 实色硬偏移阴影 + 360px 级大体量实体**，消灭蚂蚁小框与多画风拼贴；另导出 `editorialPalette(theme)` 与 `editorialToneColors(theme, tone?)`。

> **内置剧场已拉齐粗线重量**：`FlowCanvas` / `SplitRace` / `AppStage` 均已升级为粗描边 + 硬阴影刊物视觉重量；其中 `SplitRace` 省略 `durationSec` 时自动隐藏 `%` 并拉大胜负进度差距，避免编造假秒数或假百分比。

| 组件 | 完整 Props 签名与默认值（直接照此编写，无需翻源码） | 视觉角色与默认尺度（1080p） |
|---|---|---|
| `<DotCanvas>` | `x?`(`96u`), `y?`(`270u`), `width?`(`stageW - 2x`), `height?`(`min(520u, ...)`), `step?`(`28u`), `radius?`(`2.2u`), `color?`, `opacity?`(浅 `0.22`/深 `0.16`) | 静态三脚架点阵舞台背板（绝不绑定位移） |
| `<StageHeader>` | `title`(必填, `56–80u`), `kicker?`(`40u`), `align?`: `'center' \| 'left'`(默认 `'center'`), `rules?`(双侧粗墨线, 默认 `true`), `revealFrame?`(`0`), `kickerColor?` | 杂志/Vox 级重磅版头，自动锚定顶部安全区 |
| `<HeroEntity>` | `x`, `y`(**中心坐标**, 必填), `width?`(`360u`), `height?`(`260u`), `variant?`: `'browser' \| 'server' \| 'database' \| 'device' \| 'cloud' \| 'card'`(默认 `'card'`), `label?`(`40u` 底标), `sublabel?`(`26u`), `icon?`, `accent?`, `status?`: `'idle' \| 'active' \| 'ok' \| 'warn' \| 'danger'`(默认 `'idle'`), `revealProgress?`(`0..1`, 默认 `1`, 驱动 `browser` 内部渐进显影), `scale?`(`1`), `opacity?`(`1`), `name?`(版面检测槽位名), `children?` | 大体量粗墨硬阴影实体演员（`6px` 粗描边 + `+11px` 实色硬阴影） |
| `<BoldToken>` | `x`, `y`(**中心坐标**, 必填), `label`(必填, 默认 `32u`), `tone?`: `'accent' \| 'warm' \| 'ok' \| 'danger' \| 'gold' \| 'ink' \| 'paper'`(默认 `'accent'`), `icon?`, `width?`(最小 `168u`, 按文字自动扩宽), `height?`(`82u`), `scale?`(`1`), `opacity?`(`1`), `fontSize?`(`32u`), `name?`(版面检测槽位名) | 粗线硬阴影移动胶囊/令牌（`5px` 描边 + `+6px` 硬阴影） |
| `<BoldTrack>` | `from`, `to`(`Point2D`, 必填), `control?`(`Point2D`, 省略为直线), `strokeWidth?`(`7u`), `dashed?`(`false`), `color?`, `progress?`(`0..1`, 默认 `1`), `arrow?`: `'none' \| 'end' \| 'both'`(默认 `'end'`), `label?`(`34u` 粗体线标), `labelOffsetY?`(`-34u`), `opacity?`(`1`) | `7px` 粗墨缆线，支持直线/二次贝塞尔自绘、粗箭头与大号线标 |
| `<BoldStream>` | `from`, `to`(`Point2D`, 必填), `control?`, `count?`(`3`, 1..10), `speed?`(`0.42`), `color?`, `blockWidth?`(`80u`), `blockHeight?`(`58u`), `startFrame?`(`0`), `untilFrame?`, `reverse?`(`false`), `labels?`: `string[]`, `opacity?`(`1`) | 大块状粗边数据流（`80×58px` 圆角块匀速流动，高动态率零眩晕） |
| `<BigStamp>` | `x`, `y`(**中心坐标**, 必填), `size?`(`172u` 直径), `tone?`: `'accent' \| 'warm' \| 'ok' \| 'danger' \| 'gold' \| 'paper'`(不含 `'ink'`, 默认 `'accent'`), `symbol?`: `'check' \| 'cross' \| 'question' \| 'plus' \| 'equals' \| 'eye' \| 'lock' \| 'key'`, `icon?`, `label?`(`30u` 底标), `scale?`(`1`), `opacity?`(`1`), `dashed?`(`false`), `name?`(版面检测槽位名) | 大直径事件印章（`6px` 粗墨圆环 + `+8px` 硬阴影 + 手绘粗线符号） |

## 5 大动态视觉原语（`engine/motion-kit.tsx`，全部从 `../engine` 导出）

全部 100% Seek-safe（零 CSS `transition`/`animation`、零 `Math.random()`、防零长度与非法坐标）：

| 原语 | 核心参数 | 用途 |
|---|---|---|
| `<CameraRig>` | `keyframes?`: `[{ frame, scale?, x?, y?, rotateX?, rotateY? }]`；或单次 `fromScale/toScale/fromX/toX/fromY/toY/rotateX/rotateY`、`origin?`: `'center'`（默认，`'50% 50%'` 防漂移）/ `'top-left'`（需左上锚定时显式传入）、`perspective?`(默认 `1200`) | 单主容器 2.5D 运镜，自带 `data-vp-clip="1"` 与 `overflow: hidden`；默认三脚架稳态无须包裹，仅在明确聚焦时做一次单向缓推并停住，严禁往返呼吸缩放（`1→1.05→1`）或无故平移 |
| `<AnimatedPath>` & `<PacketFlow>` | `from`, `to` (`Point2D`), `control?`, `control2?`, `curvature?`, `startFrame?`, `untilFrame?`, `inline?`；`AnimatedPath` 含 `durationFrames/color/strokeWidth/dashed/arrow`；`PacketFlow` 含 `style`: `'slow' \| 'fast' \| 'burst' \| 'blocked'`、`speed/count/radius/showTrack` | 贝塞尔曲线自绘与持续发光数据包粒子流（`blocked` 在中段撞墙回弹并画红叉）；同导出 `curveControlPoint` / `evalQuadBezier` / `evalCubicBezier` / `approxCurveLength` |
| `<LiveMeter>` | `label`, `value`(0..100，自动钳位), `valueLabel?`(定性状态词如 `'满载'`/`'阻塞'`/`'畅通'`，传入时不拼 `unit`), `displayValue?`, `unit?`(默认 `'%'`), `tone?`: `'ok' \| 'warn' \| 'danger' \| 'auto'`, `shakeOnDanger?`(默认 `true`), `rect?`, `name?`, `overlay?` | 实时动态负载条/进度仪表；无真实出处数字时传 `valueLabel` 避开假百分比；`danger` 态用确定性 `Math.sin(frame * 1.9)` 微震警示 |
| `<HighlighterWipe>` | `rect`, `startFrame?`, `durationFrames?`, `color?`, `variant?`: `'marker' \| 'box' \| 'circle'`, `blendMode?`, `opacity?`, `strokeWidth?` | Vox 风格荧光笔扫绘（`marker`）与手绘微弧 SVG 圈选（`box`/`circle`） |
| `<KineticText>` | `text`, `rect`, `startFrame?`, `staggerFrames?`(默认 `3`), `color?`, `emphasis?`: `string \| string[]`（高亮词或词数组，**不可填布尔 `true`**）, `emphasisColor?`, `align?`, `valign?`, `maxFontSize?`, `minFontSize?`, `maxLines?`, `name?`, `overlay?` | 弹簧物理冲击短锚点文字（支持逐行错峰弹入与关键词强调色） |

另提供静音循环视频时长 hook：`useVideoDurationFrames(src, enabled, fps, fallbackFrames)`（内置 `Math.floor(d * fps)` 防末帧闪黑与 `4000ms` 超时防 `delayRender` 挂死）。

## 4 个 Seek-safe 动效 Hooks（`engine/motion.ts`）

| 名称 | 签名与返回 | 用途 |
|---|---|---|
| `useDrawProgress` | `(startFrame, durationSec?) => number`（`0→1`） | 驱动自定义 SVG 路径 `strokeDashoffset` 自绘 |
| `useCountValue` | `(target, startFrame, durationSec?) => { value, progress, scale }` | 数字缓动递增，并在落定前附带 `1 → ~1.045 → 1` 轻微强调缩放 |
| `useSoftFocus` | `(active, transitionFrames?) => { opacity, filter }` | 非焦点极微弱景深退让（`active` 支持 `boolean \| number \| { active, sinceFrame? }`，`opacity >= 0.64`，`blur <= 0.8px`） |
| `useCameraPan` | `(progress, { fromScale?, toScale?, fromX?, toX?, fromY?, toY? }) => CSSProperties` | 由外部帧进度 `progress`（`0→1`）驱动的轻量 `translate3d + scale` |

## 确定性硬规则

1. **纯帧号驱动**：用 `useCurrentFrame()`、`spring()`、`interpolate()`、`useCueFrame()`、`useProgressFrom()`；禁用 CSS `transition`/`animation`、`setTimeout`、`requestAnimationFrame`。
2. **零随机与零时钟**：不用 `Math.random()`、`Date.now()`；需要伪随机用 Remotion `random(seed)`。
3. **时刻绑上下文，不写死秒数**：用 `useCueFrame` / `useCueProgress` / `useRevealFrames` / `useSentences` / `useStepIndex`，口播变速时画面自动对齐。
4. **前景落 `safeRect`，背景标 `data-vp-layer="bg"`**：文字/仪表等前景锚点放在 `useStage().safeRect` 内；全出血铺底媒体加 `data-vp-region="canvas"` 与 `data-vp-layer="bg"`，避免与版面检测误报冲突。
5. **字体与尺寸随主题**：字号用 `theme.type.* * unit`，字体用 `headingStyle(theme)` / `bodyStyle(theme)` / `monoStyle(theme)` / `fontStack(...)`，不硬编码系统字体。
6. **本地资源优先**：所有图标/实拍/图解/视频放 `public/` 并经 `staticFile(...)` 引用，严禁加载任何外网 URL。
7. **不自绘字幕/章节条/水印**：由引擎全局叠加；需全出血无顶栏时在 `storyboard.json` 设 `fullBleed: true` 或 `chrome: "hidden"`。
8. **三脚架稳态与持续演进**：背景与已到位元素必须纹丝不动（严禁 `Math.sin()` 呼吸缩放或无故漂移，否则触发 `[camera_drift_risk]`）；主画面通过真实因果事件演进，避免连续静止 ≥ `4.0s`（否则 `vp.py qa` 报 `[static_ppt_detected]`），写完跑 `vp.py check` + `vp.py stills` / `vp.py layout`。

## 其他常用引擎 API（`import { … } from '../engine'`）

### 部件与图标

| 名称 | 用途 |
|---|---|
| `AssetIcon` | 本地矢量/位图图标容器：`src`（相对 `public/`，严禁外链）、`size`、`color`（底框强调色）、`tint?: boolean`（默认 `false` 保留原 SVG 色彩；仅显式传 `tint: true` 时才按 `color` 经 CSS `mask-image` 对单色 `.svg` 覆色）、`radius`、`framed`、`style`；内置 `<Img>` 保证帧确定性 |
| `CodePanel` / `CodeMorph` | 语法着色代码 + 行高亮滚动 / 代码版本变形动画（配套 `fitCodeFontSize`、`codePanelHeight`） |
| `NumberText` / `fitNumberSize` | 等宽数字位（计数不晃）与自动缩小的单位 |
| `NumberBadge` / `Bullet` / `Arrow` / `Rule` / `SourceNote` | 序号徽标、圆点、箭头、强调短线、数据来源注记 |
| `useImageSize(src)` / `fittedRect(box, img, fit)` | 图片原始尺寸 / 按 `contain` 或 `cover` 适配后的矩形 |

### 时间与上下文

| 名称 | 用途 |
|---|---|
| `useShot()` / `useShotOptional()` | 当前镜头数据：`id`、`chapter`、`durationInFrames`、`sentences`、`cues`、`steps`、`fullBleed`、`chrome` |
| `useCueFrame(id, fallback?)` / `useCueProgress(id, sec?)` | 提示点相对帧号 / 从提示点开始的 0→1 主题缓动进度 |
| `useProgressFrom(frame, sec?)` / `useRevealFrames(n, cueIds?)` / `resolveRevealFrames` | 任意帧起的 0→1 进度 / 严格单调递增的逐项显现帧 |
| `useRevealProgress(frames, sec?)` / `useCurrentIndex(frames)` | 每项入场进度 / 当前激活下标 |
| `useSentences()` / `useActiveSentenceIndex()` / `useWordFrame(sid, text)` | 本镜句子、当前句下标与词级开始帧 |
| `useStepIndex()` / `getTrace(id)` | 算法步骤号与读取算法 trace |
| `mixColor(a, b, p)` / `withAlpha(hex, a)` / `useSceneText()` | 颜色插值、透明度与无文字模式开关（`sceneText: "off"`） |

### 布局切分、文字测量与向后兼容 `<Slide>`

| 名称 | 用途 |
|---|---|
| `stackV` / `splitH` / `splitV` / `gridCells` / `gridLayout` / `reserve` / `place` / `inset` / `cols` | 确定性矩形切分工具 |
| `Box` / `Card` / `cardPadding(theme, unit)` | 参与版面检测的定位槽位（`rect`, `name`, `reveal`, `motion`, `bleed`, `overlay`）与主题风格卡片 |
| `useTextFit` / `useTextFitGroup` / `TextBlock` / `FitText` / `textWidth` / `Label` | 先测量再渲染，确保零文字溢出（`TextBlock` 的 `emphasis` 接受 `string \| string[]`，不可填布尔 `true`） |
| `Slide` / `useSlide()` / `useTitleLayout` / `SceneTitle` | 传统幻灯片底板（保留用于维护旧静态场景；新动态场景首选 `<Stage>`） |

## 调试

- `vp.py studio` 打开 Remotion Studio 逐帧拖动检查。
- `vp.py check` 验证分镜、叙事告警并自动对自定义 TSX 执行 `tsc --noEmit`。
- `vp.py stills` / `vp.py layout` 审帧并检测压盖、越界与溢出；`vp.py qa --keyframes` 抽取每镜首/中/末三帧并核查动态率。
