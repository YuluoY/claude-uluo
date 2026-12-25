# 概念讲解（concept-explainer）

适用：机制拆解、技术/科普原理、架构与性能对比、产品演示。它是基础类型包，每个项目都会自动安装。

> **v4.0 动态优先铁律**：视频演过程，不做有声 PPT。非字幕主画面仅留 **≤ 10 字短锚点**；按机制复杂度优先选用下方 **5 大高动态内置剧场**（`FullBleedMedia` / `FlowCanvas` / `SplitRace` / `AppStage` / `MemeCallout`）与视觉/数据组件，需要定制跨镜连续机制演进时再写 **1 个精简多 `phase` 自定义 `src/scenes/*.tsx`**（见 [references/motion-director.md](../../references/motion-director.md)），杜绝纯文字卡片堆砌。

## 讲解结构与动态编排

按“直观冲突 → 演进机制 → 命名前后对照 → 边界/收口”展开：

1. **强钩子建场**：用 `FullBleedMedia`（实拍/热梗/产品图 + ≤ 10 字钩子）或 `AppStage`（终端报错/浏览器状态）直接抛出现象与冲突，不要用静态目录页拖节奏。
2. **过程演化**：用自定义 TSX、`FlowCanvas`、`SplitRace` 或 `AppStage` 把抽象因果变成肉眼可见的状态流、竞速或界面变化。
3. **证据与量化**：用 `FullBleedMedia`（`highlight` 荧光圈选）、`ImageFocus`、`CodeSnippet`、`BarChart`/`BigNumber` 呈现真实证据（所有数字必须有 `source` 出处，严禁编造）。
4. **反例与收口**：演完边界或反例后，用一句精炼结论定锚。

## 主力动态与视觉组件选型（推荐优先）

| 要表达的关系 | 动态 / 视觉形态 | 场景组件 |
|---|---|---|
| 开场冲击、实拍证据、截图圈选、静音动图 | 满屏全出血 + `kenBurns` 推镜 + Vox 荧光圈选 + ≤ 10 字短钩子 | **`FullBleedMedia`** |
| 系统链路、协议握手、请求拥堵与恢复 | 归一化防越界节点网络 + 发光数据包流 + 实时飙红/变绿仪表 | **`FlowCanvas`** |
| 性能/启动速度对比、架构分层拼装 | 双侧实时滚动计时器 + 进度条竞速 + 分层弹性堆叠 + 胜出闪光 | **`SplitRace`** |
| 命令执行、日志滚屏、浏览器 HTTPS 落锁 | 仿真终端逐字打字滚屏 / 仿真浏览器动态落锁变绿 | **`AppStage`** |
| 情绪反转、痛点破冰、网络热梗 | 梗图/循环静音 MP4 展示卡 + 角标 + 短标题/图注 | **`MemeCallout`** |
| 图片或透明图解中的局部细节 | 图片局部推近 + 标注（相对图片 0–1 坐标） | **`ImageFocus`** |
| 配图或同仓 `diagram` 透明图解讲解 | 一侧图片/图解、一侧精炼判断句 | **`ImageText`** |
| 一段真实代码逐段高亮 | 语法高亮随口播移动 + 说明卡 | **`CodeSnippet`** |
| 真实数据比较 / 单一关键数字 / 多指标 | 柱状图 / 大数字计数 / 数据卡片（`source` 必填） | **`BarChart`** / **`BigNumber`** / **`StatGrid`** |
| 随时间演进的里程碑 / 真实原话 | 时间线 / 引用（`by`/`source` 写清出处） | **`EventLine`** / **`Quote`** |
| 跨镜头连续演进的专属机制动画 | 无边框全画幅 `<Stage>` + 5 大 `motion-kit` 原语 | **自定义 `src/scenes/*.tsx`** |

## 主力组件精确参数速查

所有支持 `at` 的提示点均引用本镜 `sentences[].cues[].id`（数组型 `at` 建议全绑定或全留空，避免 `[partial_at]` 告警）。

| 场景 | 精确参数（100% 对齐组件类型） |
|---|---|
| **`FullBleedMedia`** | `file`（相对 `public/` 静态图或 `.mp4`/`.webm`/`.mov` 视频，必填）、`headline`（建议 ≤ 10 字短钩子）、`tag`（胶囊角标）、`fit`：`"cover"`（默认）/ `"contain"`、`kenBurns`：`boolean \| { fromScale?, toScale?, panX?, panY? }`、`highlight`：`{ x, y, w, h, style?: "box"\|"circle"\|"marker", label?, at? }`（归一化 0–1 坐标）、`loop`（视频循环，默认 `true`）。未显式设 `shot.fullBleed` 时默认 `true`，自动隐顶栏并切白字深色胶囊高对比字幕 |
| **`FlowCanvas`** | `nodes`：`[{ id, label, sublabel?, icon?, x?, y?, tone?: "neutral"\|"accent"\|"ok"\|"warn"\|"danger" }]`（必填；`x`/`y` 0–1 省略自动排布）、`edges`：`[{ from, to, label?, style?: "slow"\|"fast"\|"burst"\|"blocked", color?, at?, until? }]`（必填）、`phases`：`[{ at?, badge?, meter?: { label, value, valueLabel?, unit?, tone?: "ok"\|"warn"\|"danger" } }]`（无真实百分比时用 `valueLabel: "满载"\|"阻塞"\|"畅通"`）、`headline` |
| **`SplitRace`** | `left` / `right`：`{ label, icon?, durationSec?, targetPct?, finishLabel?, runningLabel?, layers?: [{ label, tone?: "neutral"\|"accent"\|"warn"\|"ok" }] }`（必填；无真实实测秒数时省略 `durationSec`，自动切换定性推进文案）、`headline`、`winner`：`"left" \| "right" \| "none"`、`at`（起跑提示点 cue ID） |
| **`AppStage`** | `variant`：`"terminal" \| "browser"`（必填）、`headline`、`title`（终端栏标题或浏览器默认标题）、`url`（浏览器地址栏）、`lockState`：`"unlocked" \| "locking" \| "locked"`、`lockAt`（浏览器落锁 cue ID）、`lines`：`[{ text, kind?: "cmd"\|"out"\|"ok"\|"warn"\|"err", at? }]`（终端逐行打字滚屏或浏览器消息条）、`file`（浏览器视口嵌入本地图片/静音视频）、`badge`、`badgeTone`：`"ok" \| "warn" \| "danger"` |
| **`MemeCallout`** | `file`（相对 `public/` 静图或 `.mp4`/`.webm`/`.mov`，必填）、`headline`、`tag`、`caption`、`layout`：`"center"`（默认）/ `"split"`、`fit`：`"contain"`（默认）/ `"cover"`、`loop`（默认 `true`） |
| **`ImageFocus`** | `file`（必填）、`fit`（默认 `"contain"`）、`frame`：`"card"`（默认）/ `"bleed"`、`focus`：`[{ x, y, w, h, at?, label? }]`（相对图片 0–1 坐标） |
| **`ImageText`** | `file`（相对 `public/` 实拍或 `vp.py asset diagram` 透明 PNG，必填）、`title`、`kicker`、`text`、`points`（要点逐条出现）、`side`：`"left" \| "right"`、`fit`：`"cover" \| "contain"`、`caption`、`at` |
| **`CodeSnippet`** | `code`、`lang`（必填）、`title`、`codeTitle`、`highlights`：`[{ lines: [行号], at?, note? }]`、`dimInactive` |
| **`BarChart`** | `data`：`[{ label, value }]`、`source`（必填）、`title`、`unit`、`decimals`、`highlight`、`at` |
| **`BigNumber`** | `value`、`label`、`source`（必填）、`decimals`、`prefix`、`suffix`、`group`、`at` |
| **`StatGrid`** | `stats`：`[{ value, label, prefix?, suffix?, decimals?, group? }]`、`source`（必填）、`title`、`at` |
| **`EventLine`** | `events`：`[{ date, label }]`（必填）、`title`、`at`、`direction`：`"auto" \| "row" \| "column"` |
| **`Quote`** | `text`（原话，必填）、`by`、`source` |

## 数字与事实红线

- 素材里没有的数字严禁编造；`BigNumber` / `StatGrid` / `BarChart` 的 `source` 必填，无出处数字一律改为有依据的定性表达或删去。
- **严禁在 `LiveMeter` / `SplitRace` 中编造假百分比或假秒数**（如“安全性 92%”、“2.60s”）：无真实数据出处时，`LiveMeter` 传定性状态词 `valueLabel: "满载" / "阻塞" / "畅通"`（自动不拼接 `%`），`SplitRace` 省略 `durationSec` 使用定性状态对比。
- 优先使用 `fullBleed: true` + `vp.py asset photo/meme/fetch` 全画幅实拍/视频素材替代纯白底+顶栏 PPT 构图；`Quote` 必须是真实原话并写清 `by` / `source`。

## 向后兼容旧静态组件（仅作极少量过渡，勿当主力！）

> **警示**：以下传统文字卡组件仅保留旧项目向后兼容与极少量片尾/章间过渡。若全片（≥ 3 镜）中传统静态文字卡占比超过 50% 且无动态场景，校验器会报 **`[ppt_heavy_storyboard]`**；若单镜主内容区连续静止 ≥ 4.0s，验收器会报 **`[static_ppt_detected]`**。

| 旧静态组件 | 参数（仅限过渡或维护旧片） |
|---|---|
| `TitleCard` | `title`（必填）、`subtitle`、`kicker`、`icon`（相对 `public/` 本地路径）、`align`：`"center" \| "left"` |
| `Statement` | `text`（必填，严禁逐字复读口播，≤ 10–20 字提炼金句）、`emphasis`、`at`、`align`、`kicker` |
| `Compare` | `left` / `right`：`{ title, points[], icon? }`（必填）、`title`、`badge`：`"vs" \| "pair" \| "none"`（协作分工务必用 `"pair"` 或 `"none"`）、`at`、`verdict`、`verdictAt` |
| `FlowSteps` | `steps`：`[{ label, detail?, icon? }]`（必填）、`title`、`at`、`direction`：`"auto" \| "row" \| "column" \| "grid"` |
| `CardGrid` | `cards`：`[{ title, text?, tag?, icon? }]`（必填，2–8 张）、`title`、`at`、`columns`、`numbered` |
| `BulletList` | `items`（必填）、`title`、`at`、`numbered`、`columns`：1 / 2 |
| `Definition` | `term`、`definition`（必填）、`alias`、`example`、`label`、`at` |
| `Section` / `Agenda` | `Section`: `title`（必填）、`subtitle`、`number`、`label`；`Agenda`: `title`、`items`、`highlight`、`columns` |
