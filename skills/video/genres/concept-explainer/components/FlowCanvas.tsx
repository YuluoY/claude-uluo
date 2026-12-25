import React from 'react';
import { spring } from 'remotion';
import {
  AnimatedPath,
  AssetIcon,
  BoldStream,
  Box,
  bodyStyle,
  curveControlPoint,
  ease,
  editorialPalette,
  evalQuadBezier,
  fontStack,
  headingStyle,
  KineticText,
  labelSize,
  labelStyle,
  LiveMeter,
  reserve,
  Stage,
  TextBlock,
  useShotOptional,
  useStage,
  useTextFit,
  useTextFitGroup,
} from '../../engine';
import type { LiveMeterTone, PacketFlowStyle, Point2D, Rect, SceneProps } from '../../engine';

export type FlowNodeTone = 'neutral' | 'accent' | 'ok' | 'warn' | 'danger';

export type FlowNode = {
  id: string;
  label: string;
  sublabel?: string;
  icon?: string;
  /** 归一化位置 0..1；省略时自动优雅排布 */
  x?: number;
  y?: number;
  tone?: FlowNodeTone;
};

export type FlowEdge = {
  from: string;
  to: string;
  label?: string;
  style?: PacketFlowStyle;
  color?: string;
  at?: string;
  until?: string;
};

export type FlowPhase = {
  at?: string;
  badge?: string;
  meter?: {
    label: string;
    value: number;
    valueLabel?: string;
    unit?: string;
    tone?: 'ok' | 'warn' | 'danger';
  };
};

export type FlowCanvasProps = {
  headline?: string;
  nodes: FlowNode[];
  edges: FlowEdge[];
  phases?: FlowPhase[];
};

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

const defaultNodeCoord = (index: number, count: number, portrait: boolean): Point2D => {
  if (count <= 1) {
    return { x: 0.5, y: 0.5 };
  }
  if (portrait) {
    const t = index / (count - 1);
    const waveX = count <= 3 ? 0.5 : index % 2 === 0 ? 0.3 : 0.7;
    return { x: waveX, y: 0.14 + t * 0.72 };
  }
  if (count <= 4) {
    const t = index / (count - 1);
    const waveY = count >= 3 ? (index % 2 === 0 ? 0.42 : 0.58) : 0.5;
    return { x: 0.12 + t * 0.76, y: waveY };
  }
  const angle = -Math.PI * 0.75 + (index / count) * Math.PI * 2;
  return {
    x: 0.5 + Math.cos(angle) * 0.37,
    y: 0.5 + Math.sin(angle) * 0.32,
  };
};

const STREAM_SPEED: Record<Exclude<PacketFlowStyle, 'blocked'>, { speed: number; count: number }> = {
  slow: { speed: 0.28, count: 2 },
  fast: { speed: 0.52, count: 3 },
  burst: { speed: 0.78, count: 4 },
};

const Body: React.FC<{ props: FlowCanvasProps }> = ({ props }) => {
  const { width, height, safeRect, frame, fps, durationInFrames, theme, unit } = useStage();
  const shot = useShotOptional();
  const pal = editorialPalette(theme);
  const nodes = Array.isArray(props.nodes) ? props.nodes.filter((n) => Boolean(n && n.id)) : [];
  const edges = Array.isArray(props.edges) ? props.edges : [];
  const phases = Array.isArray(props.phases) ? props.phases : [];
  const portrait = height > width;
  const g = Math.round(theme.space * unit);

  // 解析各阶段触发帧，驱动动态徽章与实时仪表平滑跳变
  const resolvedPhases = phases.map((ph, idx) => {
    const start =
      ph.at && shot?.cues[ph.at] !== undefined
        ? shot.cues[ph.at]
        : idx === 0
          ? 0
          : Math.round((durationInFrames * 0.75 * idx) / Math.max(1, phases.length));
    return { ...ph, startFrame: start };
  });
  let activePhaseIdx = 0;
  for (let i = 0; i < resolvedPhases.length; i++) {
    if (frame >= resolvedPhases[i].startFrame) {
      activePhaseIdx = i;
    }
  }
  const activePhase = resolvedPhases[activePhaseIdx] ?? null;
  const prevPhase = activePhaseIdx > 0 ? resolvedPhases[activePhaseIdx - 1] : null;
  const hasAnyMeter = resolvedPhases.some((p) => Boolean(p.meter));
  const activeBadge = activePhase?.badge?.trim() ?? '';

  // 重磅顶部栏：64–74px 刊物级标题 + 右侧粗边阶段徽标
  const headline = props.headline?.trim() ?? '';
  const hasTopBar = Boolean(headline || resolvedPhases.some((p) => Boolean(p.badge)));
  const topBarH = hasTopBar ? Math.round(88 * unit) : 0;
  let rest = safeRect;
  let topRect: Rect | null = null;
  if (hasTopBar) {
    const [next, top] = reserve(safeRect, topBarH, g * 0.5, 'top');
    rest = next;
    topRect = top;
  }

  // 底部实时仪表槽位
  const meterH = hasAnyMeter ? Math.round(88 * unit) : 0;
  let meterRect: Rect | null = null;
  if (hasAnyMeter) {
    const [next, bot] = reserve(rest, meterH, g * 0.45, 'bottom');
    rest = next;
    const meterW = Math.min(bot.w, portrait ? bot.w : Math.round(540 * unit));
    meterRect = { x: bot.x + (bot.w - meterW) / 2, y: bot.y, w: meterW, h: bot.h };
  }

  const canvasRect = rest;
  const n = nodes.length;
  const nodeShadow = Math.round(8 * unit);
  const nodeBorderW = Math.max(3, Math.round(5 * unit));

  // 粗线刊物大体量节点：2–3 节点宽至 380px、高至 160px、图标 60px、标题 34px 粗体 800
  const hasSub = nodes.some((nd) => Boolean(nd.sublabel));
  const hasIcon = nodes.some((nd) => Boolean(nd.icon));
  const maxNodeW =
    !portrait && n <= 3
      ? canvasRect.w / Math.max(2.3, n * 1.1)
      : portrait
        ? canvasRect.w * 0.48
        : canvasRect.w / Math.max(2.5, Math.min(n, 4) * 1.15);
  const nodeW =
    !portrait && n <= 3
      ? Math.round(clamp(maxNodeW, 260 * unit, 380 * unit))
      : Math.round(clamp(maxNodeW, 210 * unit, 330 * unit));
  const nodeH = Math.round(clamp((hasSub ? 160 : 136) * unit, 118 * unit, canvasRect.h * 0.42));
  const nodePadX = Math.round(22 * unit);
  const nodePadY = Math.round(18 * unit);
  const stripeW = Math.round(12 * unit);
  const iconSize = hasIcon ? Math.round(Math.min(60 * unit, nodeH - 2 * nodePadY)) : 0;
  const iconGap = Math.round(16 * unit);

  // 节点中心与外框严格锁死在 canvasRect（含硬偏移阴影余量）之内
  const placed = nodes.map((nd, idx) => {
    const auto = defaultNodeCoord(idx, n, portrait);
    const nx = clamp(Number.isFinite(nd.x) ? (nd.x as number) : auto.x, 0.06, 0.94);
    const ny = clamp(Number.isFinite(nd.y) ? (nd.y as number) : auto.y, 0.08, 0.92);
    const minCx = canvasRect.x + nodeW / 2 + 4;
    const maxCx = Math.max(minCx, canvasRect.x + canvasRect.w - nodeW / 2 - nodeShadow - 4);
    const minCy = canvasRect.y + nodeH / 2 + 4;
    const maxCy = Math.max(minCy, canvasRect.y + canvasRect.h - nodeH / 2 - nodeShadow - 4);
    const cx = minCx + ((nx - 0.06) / 0.88) * (maxCx - minCx);
    const cy = minCy + ((ny - 0.08) / 0.84) * (maxCy - minCy);
    const rect: Rect = { x: cx - nodeW / 2, y: cy - nodeH / 2, w: nodeW, h: nodeH };
    return { node: nd, center: { x: cx, y: cy }, rect };
  });
  const byId = new Map(placed.map((p) => [p.node.id, p]));

  const validEdges = edges
    .map((e, idx) => {
      const fromNode = byId.get(e.from);
      const toNode = byId.get(e.to);
      if (!fromNode || !toNode || e.from === e.to) {
        return null;
      }
      const startFrame = e.at && shot?.cues[e.at] !== undefined ? shot.cues[e.at] : Math.min(18, idx * 4);
      const untilFrame = e.until && shot?.cues[e.until] !== undefined ? shot.cues[e.until] : undefined;
      return { edge: e, from: fromNode, to: toNode, startFrame, untilFrame };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const pairSet = new Set(validEdges.map((e) => `${e.edge.from}->${e.edge.to}`));
  const hs = { ...headingStyle(theme), weight: Math.max(800, theme.fonts.headingWeight) };
  const bs = bodyStyle(theme, 600);
  const ts = labelStyle(theme);

  const innerNodeW = Math.max(1, nodeW - 2 * nodeBorderW);
  const innerNodeH = Math.max(1, nodeH - 2 * nodeBorderW);

  const labelFits = useTextFitGroup(
    placed.map((p) => {
      const extraLeft = (!p.node.tone || p.node.tone === 'neutral' ? 0 : stripeW) + (p.node.icon ? iconSize + iconGap : 0);
      const w = Math.max(1, innerNodeW - 2 * nodePadX - extraLeft);
      const h = Math.max(1, (innerNodeH - 2 * nodePadY) * (p.node.sublabel ? 0.56 : 0.92));
      return { text: p.node.label, width: w, height: h, maxLines: 2 };
    }),
    { style: hs, max: Math.round(34 * unit), min: Math.round(22 * unit) },
  );
  const subFits = useTextFitGroup(
    placed.map((p) => {
      const extraLeft = (!p.node.tone || p.node.tone === 'neutral' ? 0 : stripeW) + (p.node.icon ? iconSize + iconGap : 0);
      const w = Math.max(1, innerNodeW - 2 * nodePadX - extraLeft);
      const h = Math.max(1, (innerNodeH - 2 * nodePadY) * 0.36);
      return { text: p.node.sublabel ?? '', width: w, height: h, maxLines: 1 };
    }),
    { style: bs, max: Math.round(24 * unit), min: Math.round(17 * unit) },
  );

  const badgeFs = labelSize(theme, unit, 0.92);
  const badgePadX = Math.round(18 * unit);
  const badgePadY = Math.round(9 * unit);
  const badgeMaxW = topRect ? Math.min(topRect.w * 0.36, 360 * unit) : 260 * unit;
  const badgeFit = useTextFit({
    text: activeBadge,
    width: Math.max(1, badgeMaxW - 2 * badgePadX),
    height: Math.max(1, badgeFs * 1.4),
    style: ts,
    max: badgeFs,
    min: Math.min(badgeFs, 14 * unit),
    maxLines: 1,
  });
  const badgeW = activeBadge ? Math.min(badgeMaxW, Math.ceil(badgeFit.width + 2 * badgePadX + 8)) : 0;
  const badgeH = activeBadge ? Math.ceil(badgeFit.height + 2 * badgePadY) : 0;

  const meterData = (() => {
    const curMeter = activePhase?.meter ?? resolvedPhases.find((p) => p.meter)?.meter;
    if (!curMeter) {
      return null;
    }
    const prevVal = prevPhase?.meter?.value ?? 0;
    const p = activePhase ? ease(theme, (frame - activePhase.startFrame) / 18) : 1;
    const val = prevVal + (curMeter.value - prevVal) * p;
    const tone: LiveMeterTone = curMeter.tone ?? 'auto';
    return {
      label: curMeter.label,
      value: val,
      valueLabel: curMeter.valueLabel,
      unit: curMeter.unit ?? '%',
      tone,
    };
  })();

  const toneColorOf = (tone?: FlowNodeTone): string => {
    switch (tone) {
      case 'accent':
        return theme.colors.accent;
      case 'ok':
        return theme.colors.success;
      case 'warn':
        return '#FFCA43';
      case 'danger':
        return theme.colors.danger;
      default:
        return pal.ink;
    }
  };

  return (
    <>
      {topRect && headline ? (
        <KineticText
          text={headline}
          rect={{
            x: topRect.x,
            y: topRect.y,
            w: Math.max(1, topRect.w - (badgeW ? badgeW + g * 0.6 : 0)),
            h: topRect.h,
          }}
          align="left"
          valign="center"
          maxFontSize={Math.round(74 * unit)}
          minFontSize={Math.round(50 * unit)}
          maxLines={1}
          name="headline"
        />
      ) : null}

      {topRect && activeBadge ? (
        <Box
          rect={{
            x: topRect.x + topRect.w - badgeW - Math.round(4 * unit),
            y: topRect.y + (topRect.h - badgeH) / 2,
            w: badgeW,
            h: badgeH,
          }}
          name="phase-badge"
          style={{
            borderRadius: Math.round(12 * unit),
            backgroundColor: pal.paper,
            border: `${Math.max(2.5, Math.round(3.5 * unit))}px solid ${pal.ink}`,
            boxShadow: `${Math.round(4 * unit)}px ${Math.round(4 * unit)}px 0 ${pal.shadow}`,
            boxSizing: 'border-box',
          }}
        >
          <TextBlock
            fit={badgeFit}
            text={activeBadge}
            style={ts}
            rect={{ x: 0, y: 0, w: Math.max(1, badgeW - 8), h: Math.max(1, badgeH - 8) }}
            align="center"
            valign="center"
            color={theme.colors.accent}
          />
        </Box>
      ) : null}

      {/* 底层 6px 粗墨/语义缆线 + 阻塞红叉标志 */}
      <svg
        data-vp-ignore="1"
        data-vp-layer="bg"
        aria-hidden="true"
        width={width}
        height={height}
        style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none', overflow: 'visible' }}
      >
        {validEdges.map((item, idx) => {
          const reverseExists = pairSet.has(`${item.edge.to}->${item.edge.from}`);
          const curvature = reverseExists ? 0.22 : (idx % 2 === 0 ? 0.12 : -0.12);
          const cp = curveControlPoint(item.from.center, item.to.center, curvature);
          const isBlocked = item.edge.style === 'blocked';
          const trackColor = isBlocked
            ? theme.colors.danger
            : item.edge.color ?? pal.ink;
          const mid = evalQuadBezier(item.from.center, cp, item.to.center, 0.5);
          const edgeActive = frame >= item.startFrame && (item.untilFrame === undefined || frame <= item.untilFrame);
          return (
            <g key={idx}>
              <AnimatedPath
                inline
                from={item.from.center}
                to={item.to.center}
                control={cp}
                startFrame={item.startFrame}
                durationFrames={16}
                color={trackColor}
                strokeWidth={Math.max(5, Math.round(6 * unit))}
                dashed={isBlocked}
                arrow={false}
              />
              {isBlocked && edgeActive ? (
                <g>
                  <circle cx={mid.x} cy={mid.y} r={Math.round(24 * unit)} fill={theme.colors.danger} stroke={pal.ink} strokeWidth={Math.round(4 * unit)} />
                  <path
                    d={`M ${(mid.x - 9 * unit).toFixed(1)} ${(mid.y - 9 * unit).toFixed(1)} L ${(mid.x + 9 * unit).toFixed(1)} ${(mid.y + 9 * unit).toFixed(1)} M ${(mid.x + 9 * unit).toFixed(1)} ${(mid.y - 9 * unit).toFixed(1)} L ${(mid.x - 9 * unit).toFixed(1)} ${(mid.y + 9 * unit).toFixed(1)}`}
                    stroke="#FFFFFF"
                    strokeWidth={Math.round(4 * unit)}
                    strokeLinecap="round"
                  />
                </g>
              ) : null}
            </g>
          );
        })}
      </svg>

      {/* 62×44px 粗边块状数据包流（替代细小圆点） */}
      {validEdges.map((item, idx) => {
        if (item.edge.style === 'blocked') {
          return null;
        }
        const reverseExists = pairSet.has(`${item.edge.to}->${item.edge.from}`);
        const curvature = reverseExists ? 0.22 : (idx % 2 === 0 ? 0.12 : -0.12);
        const cp = curveControlPoint(item.from.center, item.to.center, curvature);
        const edgeStyle = item.edge.style ?? 'fast';
        const preset = STREAM_SPEED[edgeStyle];
        const blockColor =
          item.edge.color ??
          (edgeStyle === 'burst' ? '#C4521D' : theme.colors.accent);
        return (
          <BoldStream
            key={`bs-${idx}`}
            from={item.from.center}
            to={item.to.center}
            control={cp}
            count={preset.count}
            speed={preset.speed}
            color={blockColor}
            blockWidth={Math.round(62 * unit)}
            blockHeight={Math.round(44 * unit)}
            startFrame={item.startFrame}
            untilFrame={item.untilFrame}
          />
        );
      })}

      {/* 粗边硬阴影边标签胶囊（26px 粗体） */}
      {validEdges.map((item, idx) => {
        const label = item.edge.label?.trim();
        if (!label || frame < item.startFrame) {
          return null;
        }
        if (item.untilFrame !== undefined && frame > item.untilFrame) {
          return null;
        }
        const reverseExists = pairSet.has(`${item.edge.to}->${item.edge.from}`);
        const curvature = reverseExists ? 0.22 : (idx % 2 === 0 ? 0.12 : -0.12);
        const cp = curveControlPoint(item.from.center, item.to.center, curvature);
        const mid = evalQuadBezier(item.from.center, cp, item.to.center, 0.5);
        const offsetY = item.edge.style === 'blocked' ? -Math.round(42 * unit) : -Math.round(34 * unit);
        const edgeColor =
          item.edge.color ??
          (item.edge.style === 'blocked'
            ? theme.colors.danger
            : item.edge.style === 'burst'
              ? '#C4521D'
              : theme.colors.accent);
        return (
          <div
            key={`el-${idx}`}
            data-vp-ignore="1"
            style={{
              position: 'absolute',
              left: mid.x,
              top: mid.y + offsetY,
              zIndex: 4,
              transform: 'translate(-50%, -50%)',
              padding: `${Math.round(6 * unit)}px ${Math.round(16 * unit)}px`,
              borderRadius: Math.round(12 * unit),
              backgroundColor: pal.paper,
              border: `${Math.max(2.5, Math.round(3.5 * unit))}px solid ${pal.ink}`,
              boxShadow: `${Math.round(4 * unit)}px ${Math.round(4 * unit)}px 0 ${pal.shadow}`,
              color: edgeColor,
              fontFamily: fontStack(theme.fonts.heading),
              fontSize: Math.round(26 * unit),
              fontWeight: 800,
              lineHeight: 1.15,
              whiteSpace: 'nowrap',
              pointerEvents: 'none',
            }}
          >
            {label}
          </div>
        );
      })}

      {/* 粗墨硬阴影大体量节点卡片 */}
      {placed.map((p, idx) => {
        const sp = spring({
          frame: Math.max(0, frame - idx * 3),
          fps,
          config: { damping: 16, stiffness: 200, mass: 0.72 },
        });
        const accent = toneColorOf(p.node.tone);
        const isNeutral = !p.node.tone || p.node.tone === 'neutral';
        const leftShift = isNeutral ? 0 : stripeW;
        const textX = leftShift + nodePadX + (p.node.icon ? iconSize + iconGap : 0);
        const textW = Math.max(1, innerNodeW - textX - nodePadX);
        const lf = labelFits[idx];
        const sf = subFits[idx];
        const stackH = lf.height + (p.node.sublabel ? Math.round(6 * unit) + sf.height : 0);
        const textTop = Math.max(nodePadY, (innerNodeH - stackH) / 2);

        return (
          <Box
            key={p.node.id}
            rect={p.rect}
            name={`node-${idx + 1}`}
            style={{
              borderRadius: Math.round(Math.max(14, theme.radius) * unit),
              backgroundColor: pal.paper,
              border: `${nodeBorderW}px solid ${pal.ink}`,
              boxShadow: `${nodeShadow}px ${nodeShadow}px 0 ${pal.shadow}`,
              boxSizing: 'border-box',
              overflow: 'hidden',
              zIndex: 3,
              opacity: Math.min(1, sp * 1.4),
            }}
          >
            <div
              data-vp-anim="1"
              style={{
                position: 'absolute',
                inset: 0,
                transform: `scale(${(0.93 + 0.07 * sp).toFixed(4)})`,
              }}
            >
              {!isNeutral ? (
                <div
                  data-vp-ignore="1"
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    bottom: 0,
                    width: stripeW,
                    backgroundColor: accent,
                    borderRight: `${Math.max(2.5, Math.round(3.5 * unit))}px solid ${pal.ink}`,
                    boxSizing: 'border-box',
                  }}
                />
              ) : null}
              {p.node.icon ? (
                <AssetIcon
                  src={p.node.icon}
                  size={iconSize}
                  color={isNeutral ? theme.colors.accent : accent}
                  framed
                  style={{
                    position: 'absolute',
                    left: leftShift + nodePadX,
                    top: Math.max(nodePadY, (innerNodeH - iconSize) / 2),
                  }}
                />
              ) : null}
              <TextBlock
                fit={lf}
                text={p.node.label}
                style={hs}
                rect={{ x: textX, y: textTop, w: textW, h: lf.height }}
                color={pal.text}
              />
              {p.node.sublabel ? (
                <TextBlock
                  fit={sf}
                  text={p.node.sublabel}
                  style={bs}
                  rect={{ x: textX, y: textTop + lf.height + Math.round(6 * unit), w: textW, h: sf.height }}
                  color={pal.textMuted}
                />
              ) : null}
            </div>
          </Box>
        );
      })}

      {/* 底部实时动态仪表 */}
      {meterRect && meterData ? (
        <LiveMeter
          rect={meterRect}
          label={meterData.label}
          value={meterData.value}
          valueLabel={meterData.valueLabel}
          unit={meterData.unit}
          tone={meterData.tone}
          shakeOnDanger
          name="meter"
          style={{
            border: `${Math.max(3, Math.round(4.5 * unit))}px solid ${pal.ink}`,
            boxShadow: `${Math.round(7 * unit)}px ${Math.round(7 * unit)}px 0 ${pal.shadow}`,
            backgroundColor: pal.paper,
          }}
        />
      ) : null}
    </>
  );
};

/** 实时动画链路剧场（粗线刊物级）：大体量粗墨硬阴影节点 + 6px 粗缆线 + 62×44px 块状数据包流 + 实时负载仪表 */
export const FlowCanvas: React.FC<SceneProps<FlowCanvasProps>> = ({ props }) => (
  <Stage background="theme" grid>
    <Body props={props} />
  </Stage>
);
