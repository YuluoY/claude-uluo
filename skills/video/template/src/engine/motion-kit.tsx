// 零重依赖动态视觉原语库：100% Seek-safe（纯帧号计算，零 CSS transition/animation，零 Math.random）。
// 专供强模型自由编排跨镜头动态画面，同时驱动内置动态状态机组件（FullBleedMedia / FlowCanvas / SplitRace / AppStage）。
import React, { useEffect, useRef, useState } from 'react';
import { continueRender, delayRender, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { type Rect, rectStyle } from './layout';
import { ease, withAlpha } from './motion';
import { useSceneText } from './sceneText';
import { useShotOptional } from './shot';
import { Box, headingStyle } from './slide';
import { useStage } from './Stage';
import { normalizeEmphasis, TextBlock, useTextFit } from './text';
import { fontStack, useTheme } from './theme';

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const clamp01 = (v: number): number => clamp(v, 0, 1);

// ---------- 1. 纯数学贝塞尔与媒体工具 ----------

export type Point2D = { x: number; y: number };

const isValidPoint = (p: Point2D | undefined): p is Point2D =>
  Boolean(p && Number.isFinite(p.x) && Number.isFinite(p.y));

/** 按线段法向生成柔和的二次贝塞尔控制点（零长度路径安全返回中点） */
export const curveControlPoint = (from: Point2D, to: Point2D, curvature = 0.16): Point2D => {
  const mx = (from.x + to.x) / 2;
  const my = (from.y + to.y) / 2;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.5 || !Number.isFinite(dist)) {
    return { x: mx, y: my };
  }
  // 统一法向（垂直于线段）
  const nx = -dy / dist;
  const ny = dx / dist;
  return { x: mx + nx * dist * curvature, y: my + ny * dist * curvature };
};

/** 二次贝塞尔曲线在 t ∈ [0, 1] 处的点坐标 */
export const evalQuadBezier = (p0: Point2D, cp: Point2D, p1: Point2D, t: number): Point2D => {
  const u = clamp01(t);
  const inv = 1 - u;
  return {
    x: inv * inv * p0.x + 2 * inv * u * cp.x + u * u * p1.x,
    y: inv * inv * p0.y + 2 * inv * u * cp.y + u * u * p1.y,
  };
};

/** 三次贝塞尔曲线在 t ∈ [0, 1] 处的点坐标 */
export const evalCubicBezier = (p0: Point2D, cp1: Point2D, cp2: Point2D, p1: Point2D, t: number): Point2D => {
  const u = clamp01(t);
  const inv = 1 - u;
  return {
    x: inv * inv * inv * p0.x + 3 * inv * inv * u * cp1.x + 3 * inv * u * u * cp2.x + u * u * u * p1.x,
    y: inv * inv * inv * p0.y + 3 * inv * inv * u * cp1.y + 3 * inv * u * u * cp2.y + u * u * u * p1.y,
  };
};

const evalCurve = (
  from: Point2D,
  to: Point2D,
  cp1: Point2D,
  cp2: Point2D | undefined,
  t: number,
): Point2D => (cp2 ? evalCubicBezier(from, cp1, cp2, to, t) : evalQuadBezier(from, cp1, to, t));

/** 24 段折线近似曲线弧长（纯数学，SSR / 逐帧 100% 确定性） */
export const approxCurveLength = (from: Point2D, to: Point2D, cp1: Point2D, cp2?: Point2D, steps = 24): number => {
  if (
    Math.hypot(to.x - from.x, to.y - from.y) < 1e-6 &&
    Math.hypot(cp1.x - from.x, cp1.y - from.y) < 1e-6 &&
    (!cp2 || Math.hypot(cp2.x - from.x, cp2.y - from.y) < 1e-6)
  ) {
    return 0;
  }
  let len = 0;
  let prev = from;
  for (let i = 1; i <= steps; i++) {
    const cur = evalCurve(from, to, cp1, cp2, i / steps);
    len += Math.hypot(cur.x - prev.x, cur.y - prev.y);
    prev = cur;
  }
  return len;
};

const buildSvgPathD = (from: Point2D, to: Point2D, cp1: Point2D, cp2?: Point2D): string =>
  cp2
    ? `M ${from.x.toFixed(1)} ${from.y.toFixed(1)} C ${cp1.x.toFixed(1)} ${cp1.y.toFixed(1)}, ${cp2.x.toFixed(1)} ${cp2.y.toFixed(1)}, ${to.x.toFixed(1)} ${to.y.toFixed(1)}`
    : `M ${from.x.toFixed(1)} ${from.y.toFixed(1)} Q ${cp1.x.toFixed(1)} ${cp1.y.toFixed(1)}, ${to.x.toFixed(1)} ${to.y.toFixed(1)}`;

const METADATA_TIMEOUT_MS = 4000;
const videoDurationCache = new Map<string, number>();

/**
 * 读取本地静音动图视频（.mp4/.webm/.mov）的总帧数用于 <Loop>：
 * - 使用 Math.floor(d * fps) 杜绝尾帧越界闪黑；
 * - 带卸载 cancelled 标志、4000ms 超时兜底（降级为 fallbackFrames）与幂等 releaseOnce，杜绝 delayRender 挂死。
 */
export const useVideoDurationFrames = (
  src: string,
  enabled: boolean,
  fps: number,
  fallbackFrames: number,
): number | null => {
  const key = `${src}@${fps}`;
  const cached = enabled ? videoDurationCache.get(key) : undefined;
  const [frames, setFrames] = useState<number | null>(() => (cached !== undefined ? cached : null));
  const handleRef = useRef<number | null>(
    enabled && cached === undefined ? delayRender(`读取视频时长 ${src}`) : null,
  );

  useEffect(() => {
    const releaseOnce = () => {
      if (handleRef.current !== null) {
        const h = handleRef.current;
        handleRef.current = null;
        continueRender(h);
      }
    };

    if (!enabled) {
      releaseOnce();
      return;
    }

    const hit = videoDurationCache.get(key);
    if (hit !== undefined) {
      setFrames(hit);
      releaseOnce();
      return;
    }

    let cancelled = false;
    let settled = false;
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;

    const cleanupMedia = () => {
      video.onloadedmetadata = null;
      video.onerror = null;
      video.src = '';
    };

    const finish = (value: number, cacheable: boolean) => {
      if (settled) {
        return;
      }
      settled = true;
      window.clearTimeout(timer);
      cleanupMedia();
      if (cacheable) {
        videoDurationCache.set(key, value);
      }
      if (!cancelled) {
        setFrames(value);
      }
      releaseOnce();
    };

    const timer = window.setTimeout(() => {
      finish(Math.max(1, fallbackFrames), false);
    }, METADATA_TIMEOUT_MS);

    video.onloadedmetadata = () => {
      const d = video.duration;
      if (Number.isFinite(d) && d > 0) {
        finish(Math.max(1, Math.floor(d * fps)), true);
      } else {
        finish(Math.max(1, fallbackFrames), false);
      }
    };
    video.onerror = () => finish(Math.max(1, fallbackFrames), false);
    video.src = src;

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      cleanupMedia();
      releaseOnce();
    };
  }, [src, enabled, fps, key, fallbackFrames]);

  return enabled ? frames : null;
};

// ---------- 2. <CameraRig> 单主容器 2.5D 运镜 ----------

export type CameraKeyframe = {
  /** 触发帧（相对镜头起点） */
  frame: number;
  scale?: number;
  x?: number;
  y?: number;
  rotateX?: number;
  rotateY?: number;
};

export type CameraRigProps = {
  /** 多关键帧焦点切换（按 frame 递增） */
  keyframes?: CameraKeyframe[];
  /** 简化单次推拉参数（无 keyframes 时生效） */
  fromScale?: number;
  toScale?: number;
  fromX?: number;
  toX?: number;
  fromY?: number;
  toY?: number;
  rotateX?: number;
  rotateY?: number;
  /** 缩放与 3D 旋转锚点：默认 'center'（50% 50%），消除左上角缩放引起的对角漂移与偏心畸变 */
  origin?: 'center' | 'top-left';
  /** 透视景深（像素），默认 1200 */
  perspective?: number;
  /** 外层视口样式 */
  style?: React.CSSProperties;
  children: React.ReactNode;
};

const sampleCameraKeyframes = (
  keyframes: CameraKeyframe[],
  frame: number,
  theme: ReturnType<typeof useTheme>,
): { scale: number; x: number; y: number; rotateX: number; rotateY: number } => {
  const sorted = [...keyframes].sort((a, b) => a.frame - b.frame);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const norm = (k: CameraKeyframe) => ({
    scale: k.scale ?? 1,
    x: k.x ?? 0,
    y: k.y ?? 0,
    rotateX: k.rotateX ?? 0,
    rotateY: k.rotateY ?? 0,
  });
  if (sorted.length === 1 || frame <= first.frame) {
    return norm(first);
  }
  if (frame >= last.frame) {
    return norm(last);
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (frame >= a.frame && frame <= b.frame) {
      const span = Math.max(1, b.frame - a.frame);
      const p = ease(theme, (frame - a.frame) / span);
      const na = norm(a);
      const nb = norm(b);
      return {
        scale: na.scale + (nb.scale - na.scale) * p,
        x: na.x + (nb.x - na.x) * p,
        y: na.y + (nb.y - na.y) * p,
        rotateX: na.rotateX + (nb.rotateX - na.rotateX) * p,
        rotateY: na.rotateY + (nb.rotateY - na.rotateY) * p,
      };
    }
  }
  return norm(last);
};

/** 单主容器 2.5D 运镜：带 data-vp-clip="1" 与 overflow:hidden，支持多关键帧或单次平滑推拉 */
export const CameraRig: React.FC<CameraRigProps> = ({
  keyframes,
  fromScale = 1,
  toScale = 1,
  fromX = 0,
  toX = 0,
  fromY = 0,
  toY = 0,
  rotateX = 0,
  rotateY = 0,
  origin = 'center',
  perspective = 1200,
  style,
  children,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames: compDur } = useVideoConfig();
  const shot = useShotOptional();
  const theme = useTheme();
  const totalFrames = Math.max(1, shot?.durationInFrames ?? compDur);

  const pose =
    keyframes && keyframes.length > 0
      ? sampleCameraKeyframes(keyframes, frame, theme)
      : (() => {
          const p = clamp01(frame / Math.max(1, totalFrames - 1));
          return {
            scale: fromScale + (toScale - fromScale) * p,
            x: fromX + (toX - fromX) * p,
            y: fromY + (toY - fromY) * p,
            rotateX,
            rotateY,
          };
        })();

  const has3d = Math.abs(pose.rotateX) > 0.01 || Math.abs(pose.rotateY) > 0.01;
  const transform = has3d
    ? `translate3d(${pose.x.toFixed(2)}px, ${pose.y.toFixed(2)}px, 0) scale(${pose.scale.toFixed(4)}) rotateX(${pose.rotateX.toFixed(2)}deg) rotateY(${pose.rotateY.toFixed(2)}deg)`
    : `translate3d(${pose.x.toFixed(2)}px, ${pose.y.toFixed(2)}px, 0) scale(${pose.scale.toFixed(4)})`;

  return (
    <div
      data-vp-clip="1"
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        perspective: `${perspective}px`,
        ...style,
      }}
    >
      <div
        data-vp-anim="1"
        style={{
          position: 'absolute',
          inset: 0,
          transformOrigin: origin === 'top-left' ? '0 0' : '50% 50%',
          transform,
        }}
      >
        {children}
      </div>
    </div>
  );
};

// ---------- 3. <AnimatedPath> & <PacketFlow> 贝塞尔路径自绘与发光数据包流 ----------

export type AnimatedPathProps = {
  from: Point2D;
  to: Point2D;
  control?: Point2D;
  control2?: Point2D;
  curvature?: number;
  startFrame?: number;
  durationFrames?: number;
  color?: string;
  strokeWidth?: number;
  dashed?: boolean;
  opacity?: number;
  arrow?: boolean;
  /** 置于外部 <svg> 内时设为 true 仅渲染 <g> */
  inline?: boolean;
};

export const AnimatedPath: React.FC<AnimatedPathProps> = ({
  from,
  to,
  control,
  control2,
  curvature = 0.14,
  startFrame = 0,
  durationFrames = 20,
  color,
  strokeWidth = 3,
  dashed = false,
  opacity = 1,
  arrow = true,
  inline = false,
}) => {
  const frame = useCurrentFrame();
  const theme = useTheme();
  if (!isValidPoint(from) || !isValidPoint(to)) {
    return null;
  }
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  if (dist < 0.5 || !Number.isFinite(dist)) {
    return null;
  }
  const cp1 = isValidPoint(control) ? control : curveControlPoint(from, to, curvature);
  const cp2 = isValidPoint(control2) ? control2 : undefined;
  const len = approxCurveLength(from, to, cp1, cp2);
  if (len < 0.5 || !Number.isFinite(len)) {
    return null;
  }
  const p = ease(theme, (frame - startFrame) / Math.max(1, durationFrames));
  if (p <= 0.001) {
    return null;
  }
  const stroke = color ?? theme.colors.accent;
  const d = buildSvgPathD(from, to, cp1, cp2);
  // 终点切向角用于绘制箭头
  const nearEnd = evalCurve(from, to, cp1, cp2, 0.96);
  const angle = Math.atan2(to.y - nearEnd.y, to.x - nearEnd.x);
  const headLen = Math.max(8, strokeWidth * 3.4);
  const arrowSpread = Math.PI / 6;
  const ax1 = to.x - headLen * Math.cos(angle - arrowSpread);
  const ay1 = to.y - headLen * Math.sin(angle - arrowSpread);
  const ax2 = to.x - headLen * Math.cos(angle + arrowSpread);
  const ay2 = to.y - headLen * Math.sin(angle + arrowSpread);
  const arrowOpacity = clamp01((p - 0.72) / 0.28) * opacity;

  const content = (
    <g>
      <path
        d={d}
        fill="none"
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={dashed ? `${strokeWidth * 3} ${strokeWidth * 2.2}` : len}
        strokeDashoffset={dashed ? 0 : len * (1 - p)}
        opacity={dashed ? p * opacity : opacity}
      />
      {arrow && arrowOpacity > 0.01 ? (
        <path
          d={`M ${ax1.toFixed(1)} ${ay1.toFixed(1)} L ${to.x.toFixed(1)} ${to.y.toFixed(1)} L ${ax2.toFixed(1)} ${ay2.toFixed(1)}`}
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={arrowOpacity}
        />
      ) : null}
    </g>
  );

  if (inline) {
    return content;
  }
  return (
    <svg
      data-vp-ignore="1"
      data-vp-layer="bg"
      aria-hidden="true"
      width={1}
      height={1}
      style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none' }}
    >
      {content}
    </svg>
  );
};

export type PacketFlowStyle = 'slow' | 'fast' | 'burst' | 'blocked';

export type PacketFlowProps = {
  from: Point2D;
  to: Point2D;
  control?: Point2D;
  control2?: Point2D;
  curvature?: number;
  style?: PacketFlowStyle;
  /** 每秒完成整条路径的圈数；省略时按 style 自动设定 */
  speed?: number;
  count?: number;
  color?: string;
  radius?: number;
  startFrame?: number;
  untilFrame?: number;
  showTrack?: boolean;
  trackColor?: string;
  trackWidth?: number;
  /** 置于外部 <svg> 内时设为 true 仅渲染 <g> */
  inline?: boolean;
};

const FLOW_PRESETS: Record<PacketFlowStyle, { speed: number; count: number; radius: number }> = {
  slow: { speed: 0.36, count: 2, radius: 5.5 },
  fast: { speed: 0.92, count: 4, radius: 5.5 },
  burst: { speed: 1.4, count: 6, radius: 6.5 },
  blocked: { speed: 0.55, count: 3, radius: 5.5 },
};

/** 沿二次/三次贝塞尔路径持续飞行的发光数据包粒子（100% 帧确定性，零长度/非法坐标防御） */
export const PacketFlow: React.FC<PacketFlowProps> = ({
  from,
  to,
  control,
  control2,
  curvature = 0.14,
  style = 'fast',
  speed,
  count,
  color,
  radius,
  startFrame = 0,
  untilFrame,
  showTrack = true,
  trackColor,
  trackWidth = 2.5,
  inline = false,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = useTheme();
  if (!isValidPoint(from) || !isValidPoint(to)) {
    return null;
  }
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  if (dist < 0.5 || !Number.isFinite(dist)) {
    return null;
  }
  const cp1 = isValidPoint(control) ? control : curveControlPoint(from, to, curvature);
  const cp2 = isValidPoint(control2) ? control2 : undefined;
  const preset = FLOW_PRESETS[style];
  const effSpeed = Math.max(0.05, speed ?? preset.speed);
  const effCount = Math.max(1, Math.min(12, count ?? preset.count));
  const effRadius = Math.max(2, radius ?? preset.radius);
  const isBlocked = style === 'blocked';
  const packetColor = color ?? (isBlocked ? theme.colors.danger : style === 'burst' ? theme.colors.warning : theme.colors.accent);
  const railColor = trackColor ?? withAlpha(packetColor, theme.dark ? 0.32 : 0.28);

  // 入场/离场淡变
  const inFade = clamp01((frame - startFrame) / 10);
  const outFade = untilFrame !== undefined ? clamp01((untilFrame - frame) / 10) : 1;
  const vis = inFade * outFade;
  if (vis <= 0.005) {
    return null;
  }

  const elapsedSec = Math.max(0, (frame - startFrame) / Math.max(1, fps));
  const d = buildSvgPathD(from, to, cp1, cp2);
  const blockPoint = isBlocked ? evalCurve(from, to, cp1, cp2, 0.54) : null;

  const particles = Array.from({ length: effCount }, (_, idx) => {
    const rawPhase = (elapsedSec * effSpeed + idx / effCount) % 1;
    let t = rawPhase;
    let alpha = 1;
    if (isBlocked) {
      // 飞到 0.50 处撞墙并小幅回弹消散
      if (rawPhase < 0.56) {
        t = (rawPhase / 0.56) * 0.5;
        alpha = clamp01(rawPhase * 5);
      } else {
        const bounce = (rawPhase - 0.56) / 0.44;
        t = Math.max(0.32, 0.5 - Math.sin(bounce * Math.PI) * 0.11);
        alpha = 1 - bounce;
      }
    } else {
      alpha = clamp01(t * 7) * clamp01((1 - t) * 7);
    }
    const pos = evalCurve(from, to, cp1, cp2, t);
    const tail = evalCurve(from, to, cp1, cp2, Math.max(0, t - 0.085));
    return { pos, tail, alpha: alpha * vis, r: effRadius };
  });

  const content = (
    <g>
      {showTrack ? (
        <path
          d={d}
          fill="none"
          stroke={railColor}
          strokeWidth={trackWidth}
          strokeDasharray={isBlocked ? '7 6' : undefined}
          strokeLinecap="round"
          opacity={vis}
        />
      ) : null}
      {particles.map((pt, i) => (
        <g key={i} opacity={pt.alpha}>
          <line
            x1={pt.tail.x}
            y1={pt.tail.y}
            x2={pt.pos.x}
            y2={pt.pos.y}
            stroke={packetColor}
            strokeWidth={pt.r * 1.25}
            strokeLinecap="round"
            opacity={0.56}
          />
          <circle cx={pt.pos.x} cy={pt.pos.y} r={pt.r * 2.15} fill={packetColor} opacity={0.28} />
          <circle cx={pt.pos.x} cy={pt.pos.y} r={pt.r} fill={packetColor} />
          <circle cx={pt.pos.x} cy={pt.pos.y} r={pt.r * 0.52} fill="#FFFFFF" opacity={0.96} />
        </g>
      ))}
      {blockPoint ? (
        <g opacity={vis}>
          <circle cx={blockPoint.x} cy={blockPoint.y} r={14} fill={withAlpha(theme.colors.danger, 0.2)} stroke={theme.colors.danger} strokeWidth={2} />
          <path
            d={`M ${(blockPoint.x - 5).toFixed(1)} ${(blockPoint.y - 5).toFixed(1)} L ${(blockPoint.x + 5).toFixed(1)} ${(blockPoint.y + 5).toFixed(1)} M ${(blockPoint.x + 5).toFixed(1)} ${(blockPoint.y - 5).toFixed(1)} L ${(blockPoint.x - 5).toFixed(1)} ${(blockPoint.y + 5).toFixed(1)}`}
            stroke={theme.colors.danger}
            strokeWidth={2.4}
            strokeLinecap="round"
          />
        </g>
      ) : null}
    </g>
  );

  if (inline) {
    return content;
  }
  return (
    <svg
      data-vp-ignore="1"
      data-vp-layer="bg"
      aria-hidden="true"
      width={1}
      height={1}
      style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none' }}
    >
      {content}
    </svg>
  );
};

// ---------- 4. <LiveMeter> 实时动态仪表条 / 负载计 ----------

export type LiveMeterTone = 'ok' | 'warn' | 'danger' | 'auto';

export type LiveMeterProps = {
  label: string;
  /** 0..100 实时数值（组件内部强制钳位至 [0, 100]，防越界溢出） */
  value: number;
  /** 定性状态词（如 "满载" / "畅通"）；传入时优先展示且不拼接 unit，避免编造假百分比 */
  valueLabel?: string;
  /** 兼容别名：自定义展示读数 */
  displayValue?: string | number;
  unit?: string;
  tone?: LiveMeterTone;
  /** 超载/danger 时用确定性 Math.sin(frame * 1.9) 微震警示，默认 true */
  shakeOnDanger?: boolean;
  rect?: Rect;
  name?: string;
  overlay?: boolean;
  style?: React.CSSProperties;
};

export const LiveMeter: React.FC<LiveMeterProps> = ({
  label,
  value,
  valueLabel,
  displayValue,
  unit: valueUnit = '%',
  tone = 'auto',
  shakeOnDanger = true,
  rect,
  name = 'meter',
  overlay,
  style,
}) => {
  const { frame, theme, unit } = useStage();
  const clamped = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
  const resolvedTone: 'ok' | 'warn' | 'danger' =
    tone === 'auto' ? (clamped >= 80 ? 'danger' : clamped >= 55 ? 'warn' : 'ok') : tone;
  const toneColor =
    resolvedTone === 'danger'
      ? theme.colors.danger
      : resolvedTone === 'warn'
        ? theme.colors.warning
        : theme.colors.success;
  const isDanger = resolvedTone === 'danger';
  const shakeX = shakeOnDanger && isDanger ? Math.sin(frame * 1.9) * 3.2 * unit : 0;
  const dangerGlow = isDanger ? 0.45 + 0.35 * (0.5 + 0.5 * Math.sin(frame * 0.45)) : 0;
  const qualLabel = valueLabel?.trim();
  const readoutText = qualLabel
    ? qualLabel
    : displayValue !== undefined
      ? typeof displayValue === 'number' && valueUnit === '%'
        ? `${Math.round(Math.max(0, Math.min(100, displayValue)))}${valueUnit}`
        : `${displayValue}${valueUnit}`
      : `${Math.round(clamped)}${valueUnit}`;
  const padX = Math.round(18 * unit);
  const padY = Math.round(12 * unit);
  const fsLabel = Math.round(theme.type.small * unit * 0.86);
  const fsVal = Math.round(theme.type.small * unit * 1.05);
  const barH = Math.max(8, Math.round(10 * unit));

  const body = (
    <div
      data-vp-anim={shakeX !== 0 ? '1' : undefined}
      style={{
        width: '100%',
        height: '100%',
        boxSizing: 'border-box',
        padding: `${padY}px ${padX}px`,
        borderRadius: Math.round(Math.max(10, theme.radius * 0.8) * unit),
        backgroundColor: withAlpha(theme.colors.surface, theme.dark ? 0.86 : 0.94),
        border: `${Math.max(1, 1.5 * unit)}px solid ${isDanger ? withAlpha(toneColor, dangerGlow) : theme.colors.border}`,
        boxShadow: isDanger
          ? `0 6px 24px ${withAlpha(toneColor, 0.24)}`
          : theme.card.shadow,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: Math.round(9 * unit),
        transform: shakeX !== 0 ? `translateX(${shakeX.toFixed(2)}px)` : undefined,
        ...style,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 * unit }}>
        <span
          style={{
            fontFamily: fontStack(theme.fonts.body),
            fontSize: fsLabel,
            fontWeight: 600,
            color: theme.colors.textMuted,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {label}
        </span>
        <span
          style={{
            fontFamily: fontStack(theme.fonts.mono),
            fontSize: fsVal,
            fontWeight: 700,
            fontVariantNumeric: 'tabular-nums',
            color: toneColor,
            whiteSpace: 'nowrap',
            flex: 'none',
          }}
        >
          {readoutText}
        </span>
      </div>
      <div
        style={{
          width: '100%',
          height: barH,
          borderRadius: barH / 2,
          backgroundColor: withAlpha(theme.colors.textMuted, theme.dark ? 0.2 : 0.16),
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        <div
          style={{
            width: `${clamped.toFixed(2)}%`,
            height: '100%',
            borderRadius: barH / 2,
            backgroundColor: toneColor,
          }}
        />
      </div>
    </div>
  );

  if (rect) {
    return (
      <Box rect={rect} name={name} overlay={overlay}>
        {body}
      </Box>
    );
  }
  return body;
};

// ---------- 5. <HighlighterWipe> Vox / Johnny Harris 风格荧光笔扫绘与手绘圈选 ----------

export type HighlighterVariant = 'marker' | 'box' | 'circle';

export type HighlighterWipeProps = {
  rect: Rect;
  startFrame?: number;
  durationFrames?: number;
  color?: string;
  variant?: HighlighterVariant;
  blendMode?: React.CSSProperties['mixBlendMode'];
  opacity?: number;
  strokeWidth?: number;
};

export const HighlighterWipe: React.FC<HighlighterWipeProps> = ({
  rect,
  startFrame = 0,
  durationFrames = 18,
  color,
  variant = 'marker',
  blendMode,
  opacity,
  strokeWidth,
}) => {
  const frame = useCurrentFrame();
  const { theme, unit } = useStage();
  if (rect.w <= 1 || rect.h <= 1) {
    return null;
  }
  const p = ease(theme, (frame - startFrame) / Math.max(1, durationFrames));
  if (p <= 0.005) {
    return null;
  }
  const markColor = color ?? (theme.dark ? '#F7C66B' : '#FFE45E');
  const effBlend: React.CSSProperties['mixBlendMode'] = blendMode ?? (theme.dark ? 'screen' : 'multiply');
  const effOpacity = opacity ?? (variant === 'marker' ? (theme.dark ? 0.42 : 0.72) : 0.95);
  const sw = strokeWidth ?? Math.max(3, 4.2 * unit);

  if (variant === 'marker') {
    return (
      <div
        data-vp-ignore="1"
        style={{
          ...rectStyle(rect),
          borderRadius: Math.round(6 * unit),
          backgroundColor: markColor,
          opacity: effOpacity,
          mixBlendMode: effBlend,
          transformOrigin: '0 50%',
          transform: `scaleX(${p.toFixed(4)})`,
          pointerEvents: 'none',
        }}
      />
    );
  }

  // box / circle：原生 SVG pathLength={1} 精确驱动自绘描边 + 轻透内部高光
  const pad = sw * 1.2;
  const w = rect.w;
  const h = rect.h;
  const d =
    variant === 'circle'
      ? `M ${(w * 0.5).toFixed(1)} ${pad.toFixed(1)} C ${(w * 0.96).toFixed(1)} ${pad.toFixed(1)}, ${(w - pad).toFixed(1)} ${(h * 0.36).toFixed(1)}, ${(w - pad).toFixed(1)} ${(h * 0.52).toFixed(1)} C ${(w - pad).toFixed(1)} ${(h * 0.88).toFixed(1)}, ${(w * 0.72).toFixed(1)} ${(h - pad).toFixed(1)}, ${(w * 0.48).toFixed(1)} ${(h - pad).toFixed(1)} C ${(w * 0.12).toFixed(1)} ${(h - pad).toFixed(1)}, ${pad.toFixed(1)} ${(h * 0.78).toFixed(1)}, ${pad.toFixed(1)} ${(h * 0.48).toFixed(1)} C ${pad.toFixed(1)} ${(h * 0.14).toFixed(1)}, ${(w * 0.24).toFixed(1)} ${pad.toFixed(1)}, ${(w * 0.54).toFixed(1)} ${(pad * 1.15).toFixed(1)}`
      : `M ${pad.toFixed(1)} ${pad.toFixed(1)} L ${(w - pad).toFixed(1)} ${(pad * 0.9).toFixed(1)} L ${(w - pad * 0.9).toFixed(1)} ${(h - pad).toFixed(1)} L ${pad.toFixed(1)} ${(h - pad * 0.95).toFixed(1)} Z`;

  return (
    <svg
      data-vp-ignore="1"
      aria-hidden="true"
      width={w}
      height={h}
      style={{
        ...rectStyle(rect),
        overflow: 'visible',
        pointerEvents: 'none',
      }}
    >
      <path
        d={d}
        pathLength={1}
        fill={withAlpha(markColor, 0.12 * p)}
        stroke={markColor}
        strokeWidth={sw}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="1"
        strokeDashoffset={1 - p}
        opacity={effOpacity}
      />
    </svg>
  );
};

// ---------- 6. <KineticText> 弹簧物理冲击大字 / 逐词弹出 ----------

export type KineticTextProps = {
  text: string;
  rect: Rect;
  startFrame?: number;
  /** 逐行错峰帧数，默认 3；0 表示整段同时弹簧弹出 */
  staggerFrames?: number;
  color?: string;
  emphasis?: string | string[];
  emphasisColor?: string;
  align?: 'left' | 'center' | 'right';
  valign?: 'top' | 'center' | 'bottom';
  maxFontSize?: number;
  minFontSize?: number;
  maxLines?: number;
  name?: string;
  overlay?: boolean;
  style?: React.CSSProperties;
};

export const KineticText: React.FC<KineticTextProps> = ({
  text,
  rect,
  startFrame = 0,
  staggerFrames = 3,
  color,
  emphasis,
  emphasisColor,
  align = 'left',
  valign = 'center',
  maxFontSize,
  minFontSize,
  maxLines = 2,
  name = 'kinetic-text',
  overlay,
  style,
}) => {
  const on = useSceneText();
  const { frame, fps, theme, unit } = useStage();
  const hs = headingStyle(theme);
  const display = theme.title.case === 'upper' ? text.toUpperCase() : text;
  const rawEmWords = normalizeEmphasis(emphasis);
  const emWords = theme.title.case === 'upper' ? rawEmWords.map((w) => w.toUpperCase()) : rawEmWords;
  const maxFs = maxFontSize ?? theme.type.h1 * unit;
  const minFs = minFontSize ?? theme.type.h3 * unit * 0.72;
  const fit = useTextFit({
    text: display,
    width: Math.max(1, rect.w),
    height: Math.max(1, rect.h),
    style: hs,
    max: maxFs,
    min: Math.min(maxFs, minFs),
    maxLines,
    balance: true,
  });

  if (!on || !display.trim()) {
    return null;
  }

  const sp = spring({
    frame: Math.max(0, frame - startFrame),
    fps,
    config: { damping: 14, stiffness: 210, mass: 0.72 },
  });
  const revealOpacity = frame < startFrame ? 0 : clamp01(sp * 1.45);
  const offsetY = (1 - sp) * 24 * unit;
  const scale = 0.93 + 0.07 * sp;

  if (staggerFrames <= 0 || fit.lines.length <= 1) {
    return (
      <Box rect={rect} name={name} overlay={overlay} style={style}>
        <div
          data-vp-anim="1"
          style={{
            position: 'absolute',
            inset: 0,
            opacity: revealOpacity,
            transform: `translateY(${offsetY.toFixed(2)}px) scale(${scale.toFixed(4)})`,
            transformOrigin: align === 'center' ? '50% 50%' : align === 'right' ? '100% 50%' : '0% 50%',
          }}
        >
          <TextBlock
            fit={fit}
            text={display}
            style={hs}
            rect={{ x: 0, y: 0, w: rect.w, h: rect.h }}
            align={align}
            valign={valign}
            color={color ?? theme.colors.text}
            emphasis={emWords}
            emphasisColor={emphasisColor ?? theme.colors.accent}
          />
        </div>
      </Box>
    );
  }

  const top = valign === 'top' ? 0 : valign === 'center' ? (rect.h - fit.height) / 2 : rect.h - fit.height;
  return (
    <Box rect={rect} name={name} overlay={overlay} style={style}>
      {fit.lines.map((ln, idx) => {
        const lineStart = startFrame + idx * staggerFrames;
        const lp = spring({
          frame: Math.max(0, frame - lineStart),
          fps,
          config: { damping: 14, stiffness: 220, mass: 0.7 },
        });
        const lineOp = frame < lineStart ? 0 : clamp01(lp * 1.5);
        const lineY = (1 - lp) * 22 * unit;
        const lineScale = 0.94 + 0.06 * lp;
        const singleFit = { ...fit, lines: [{ ...ln, start: 0, end: ln.text.length }], height: fit.lineHeightPx };
        return (
          <div
            key={idx}
            data-vp-anim="1"
            style={{
              position: 'absolute',
              left: 0,
              top: top + idx * fit.lineHeightPx,
              width: rect.w,
              height: fit.lineHeightPx,
              opacity: lineOp,
              transform: `translateY(${lineY.toFixed(2)}px) scale(${lineScale.toFixed(4)})`,
              transformOrigin: align === 'center' ? '50% 50%' : align === 'right' ? '100% 50%' : '0% 50%',
            }}
          >
            <TextBlock
              fit={singleFit}
              text={ln.text}
              style={hs}
              rect={{ x: 0, y: 0, w: rect.w, h: fit.lineHeightPx }}
              align={align}
              valign="top"
              color={color ?? theme.colors.text}
              emphasis={emWords}
              emphasisColor={emphasisColor ?? theme.colors.accent}
            />
          </div>
        );
      })}
    </Box>
  );
};
