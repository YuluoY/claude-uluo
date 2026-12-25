// 动效工具：全部由帧号计算，不用 CSS transition/animation（逐帧渲染时它们不会按时间走）。
import type React from 'react';
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { useTheme } from './theme';
import type { Theme } from './types';

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** 用主题的缓动曲线把线性进度映射到 0→1 */
export const ease = (theme: Theme, t: number): number => {
  const [a, b, c, d] = theme.motion.easing;
  return Easing.bezier(a, b, c, d)(clamp01(t));
};

/** 线性插值并夹住两端 */
export const lerp = (frame: number, input: [number, number], output: [number, number]): number =>
  interpolate(frame, input, output, { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

/** 淡入并上移：p 为 0→1 的进度 */
export const fadeUp = (p: number, distance: number): React.CSSProperties => ({
  opacity: p,
  transform: `translateY(${(1 - p) * distance}px)`,
});

/** 淡入并放大 */
export const popIn = (p: number, from = 0.92): React.CSSProperties => ({
  opacity: p,
  transform: `scale(${from + (1 - from) * p})`,
});

/** SVG 路径自绘进度 0→1（驱动 strokeDashoffset），100% 帧确定性 */
export const useDrawProgress = (startFrame: number, durationSec?: number): number => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = useTheme();
  const dur = Math.max(1, Math.round((durationSec ?? theme.motion.durationSec * 1.15) * fps));
  return ease(theme, (frame - startFrame) / dur);
};

export type CountValueResult = {
  /** 当前帧缓动后的数值 */
  value: number;
  /** 缓动进度 0→1 */
  progress: number;
  /** 临近落定时的轻微强调缩放（1 → ~1.045 → 1） */
  scale: number;
};

/** 缓动递增数值 + 轻微强调缩放，100% 帧确定性 */
export const useCountValue = (target: number, startFrame: number, durationSec?: number): CountValueResult => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = useTheme();
  const dur = Math.max(1, Math.round((durationSec ?? theme.motion.durationSec * 1.35) * fps));
  const progress = ease(theme, (frame - startFrame) / dur);
  const value = progress >= 1 ? target : target * progress;
  const settlePhase = progress > 0.65 && progress < 1 ? (progress - 0.65) / 0.35 : 0;
  const scale = settlePhase > 0 ? 1 + Math.sin(settlePhase * Math.PI) * 0.045 : 1;
  return { value, progress, scale };
};

export type SoftFocusInput = boolean | number | { active: boolean; sinceFrame?: number };
export type SoftFocusResult = { opacity: number; filter: string };

/**
 * 非焦点元素的极微弱景深退让（Seek-safe 纯帧计算）。
 * 非焦点仍保持清晰可读（opacity >= 0.64，blur <= 0.8px），绝不产生幽灵看不清文本。
 */
export const useSoftFocus = (active: SoftFocusInput, transitionFrames = 10): SoftFocusResult => {
  const frame = useCurrentFrame();
  const theme = useTheme();
  const span = Math.max(1, transitionFrames);
  let focusWeight: number;
  if (typeof active === 'boolean') {
    focusWeight = active ? 1 : 0;
  } else if (typeof active === 'number') {
    focusWeight = clamp01(active);
  } else if (active.sinceFrame !== undefined) {
    const p = ease(theme, (frame - active.sinceFrame) / span);
    focusWeight = active.active ? p : 1 - p;
  } else {
    focusWeight = active.active ? 1 : 0;
  }
  const opacity = Number((0.64 + 0.36 * focusWeight).toFixed(3));
  const blurPx = (1 - focusWeight) * 0.8;
  return {
    opacity,
    filter: blurPx >= 0.05 ? `blur(${blurPx.toFixed(2)}px)` : 'none',
  };
};

export type CameraPanOptions = {
  fromScale?: number;
  toScale?: number;
  fromX?: number;
  toX?: number;
  fromY?: number;
  toY?: number;
};

/** 平滑虚拟镜头推拉 CSS transform（由外部帧进度 progress 0→1 驱动，100% Seek-safe） */
export const useCameraPan = (progress: number, opts: CameraPanOptions = {}): React.CSSProperties => {
  const p = clamp01(progress);
  const fromScale = opts.fromScale ?? 1;
  const toScale = opts.toScale ?? 1;
  const fromX = opts.fromX ?? 0;
  const toX = opts.toX ?? 0;
  const fromY = opts.fromY ?? 0;
  const toY = opts.toY ?? 0;
  const scale = fromScale + (toScale - fromScale) * p;
  const x = fromX + (toX - fromX) * p;
  const y = fromY + (toY - fromY) * p;
  return {
    transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`,
    transformOrigin: '50% 50%',
  };
};

/** 两个颜色之间按进度混合（仅支持 #RRGGBB） */
export const mixColor = (a: string, b: string, p: number): string => {
  const pa = parseHex(a);
  const pb = parseHex(b);
  if (!pa || !pb) {
    return p < 0.5 ? a : b;
  }
  const q = clamp01(p);
  const c = pa.map((v, i) => Math.round(v + (pb[i] - v) * q));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};

const parseHex = (s: string): [number, number, number] | null => {
  const m = /^#([0-9a-fA-F]{6})$/.exec(s.trim());
  if (!m) {
    return null;
  }
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** 带透明度的颜色（#RRGGBB + alpha），其他格式原样返回 */
export const withAlpha = (hex: string, alpha: number): string => {
  const p = parseHex(hex);
  if (!p) {
    return hex;
  }
  return `rgba(${p[0]}, ${p[1]}, ${p[2]}, ${clamp01(alpha)})`;
};
