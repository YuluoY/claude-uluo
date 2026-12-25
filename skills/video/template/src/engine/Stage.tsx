// Stage：v4.0 无边框全画幅动态创作舞台（1920×1080 / 1080×1920 全尺寸自由画布）。
// 不包裹 <Slide>，无强制 PPT 标题栏/页眉，不施加假自动缩放；
// 同时提供 SlideContext 与 StageContext，使 FitText / AssetIcon / Card / Box / motion-kit 可直接在 <Stage> 内自由组合。
import React, { createContext, useContext, useMemo } from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { resolveShotChrome } from './ChapterBar';
import { settings } from './data';
import { captionBand, type FrameLayout, type Rect, useFrameLayout } from './layout';
import { withAlpha } from './motion';
import { useShotOptional } from './shot';
import { SlideContext, withoutHeader } from './slide';
import { fontStack, useTheme } from './theme';
import type { Theme } from './types';

export type StageInfo = {
  width: number;
  height: number;
  /** 避开平台安全区、顶部章节条（若未隐藏）及底部字幕带的前景安全内容区 */
  safeRect: Rect;
  /** 烧录字幕带上沿 Y 坐标（无字幕时为 safe.y + safe.h） */
  captionTop: number;
  /** 当前帧号（镜头内相对帧） */
  frame: number;
  fps: number;
  /** 当前镜头总帧数（不在镜头内时为合成总帧数） */
  durationInFrames: number;
  theme: Theme;
  /** 响应画幅与竖屏字号倍率的基准单位 */
  unit: number;
};

const StageContext = createContext<StageInfo | null>(null);

const computeStageMetrics = (
  f: FrameLayout,
  hideChrome: boolean,
): { safeRect: Rect; captionTop: number; unit: number } => {
  const mx = Math.round(f.width * 0.045);
  const my = Math.round(f.height * 0.045);
  const cbTop = !hideChrome && f.chapterBar && f.chapterBar.y < f.inner.y ? f.chapterBar : null;
  const cbBottom = !hideChrome && f.chapterBar && f.chapterBar.y >= f.inner.y ? f.chapterBar : null;
  const wm = settings.overlays.watermark;
  const wmTop = !hideChrome && wm.enabled && wm.position.startsWith('top');
  const wmBottom = !hideChrome && wm.enabled && wm.position.startsWith('bottom');

  let safeTop = cbTop ? cbTop.y + cbTop.h + Math.round(my * 0.5) : f.safe.y + my;
  if (wmTop) {
    // 顶部水印位于 [cbTop底沿/safe.y, f.inner.y] 之间，确保 safeRect.y 完整避开水印底沿（杜绝 1080p 下 overlap）
    const wmFloor = Math.max(f.inner.y, (cbTop ? cbTop.y + cbTop.h : f.safe.y) + wm.size);
    safeTop = Math.max(safeTop, Math.ceil(wmFloor + Math.round(6 * f.unit)));
  }

  const captionTop = f.captions ? f.captions.y : cbBottom ? cbBottom.y : f.safe.y + f.safe.h;
  let bottomLimit = f.captions
    ? f.captions.y - Math.round(f.gutter * 0.5)
    : cbBottom
      ? cbBottom.y - Math.round(my * 0.5)
      : f.safe.y + f.safe.h - my;
  if (wmBottom && !f.captions) {
    const wmCeil = Math.min(f.inner.y + f.inner.h, (cbBottom ? cbBottom.y : f.safe.y + f.safe.h) - wm.size);
    bottomLimit = Math.min(bottomLimit, Math.floor(wmCeil - Math.round(6 * f.unit)));
  }

  const safeRect: Rect = {
    x: f.safe.x + mx,
    y: safeTop,
    w: Math.max(1, f.safe.w - 2 * mx),
    h: Math.max(1, bottomLimit - safeTop),
  };
  return { safeRect, captionTop, unit: f.unit * f.typeScale };
};

export const useSafeInsets = () => {
  const { width, height } = useVideoConfig();
  const sa = settings.video.safeArea;
  return {
    top: (sa.top / 100) * height,
    bottom: (sa.bottom / 100) * height,
    left: (sa.left / 100) * width,
    right: (sa.right / 100) * width,
  };
};

/** 烧录字幕在画面底部占掉的高度（从画面底边算起） */
export const useCaptionReserve = (): number => {
  const { width, height } = useVideoConfig();
  const band = captionBand(width, height, settings);
  return band ? height - band.y : 0;
};

/** 内容区的像素尺寸（已扣掉安全区、页边距、页眉、字幕带） */
export const useContentBox = (chrome = true): { width: number; height: number } => {
  const theme = useTheme();
  const f = useFrameLayout(theme);
  const c = (chrome ? f : withoutHeader(f)).content;
  return { width: c.w, height: c.h };
};

/** 获取当前全画幅舞台的画布尺寸、安全区、字幕上沿、帧号与主题信息 */
export const useStage = (): StageInfo => {
  const ctx = useContext(StageContext);
  const theme = useTheme();
  const f = useFrameLayout(theme);
  const frame = useCurrentFrame();
  const { fps, durationInFrames: compDur } = useVideoConfig();
  const shot = useShotOptional();
  if (ctx) {
    return ctx;
  }
  const hideChrome = resolveShotChrome(shot) === 'hidden';
  const { safeRect, captionTop, unit } = computeStageMetrics(f, hideChrome);
  return {
    width: f.width,
    height: f.height,
    safeRect,
    captionTop,
    frame,
    fps,
    durationInFrames: shot?.durationInFrames ?? compDur,
    theme,
    unit,
  };
};

export type StageProps = {
  /** 画布底色：'theme'（主题底色，默认）/ 'dark'（深石板暗底）/ 'light'（温润浅纸底）/ 自定义 CSS 颜色或渐变 */
  background?: 'theme' | 'dark' | 'light' | string;
  /** 柔和电影暗角，默认 false */
  vignette?: boolean;
  /** 细腻工程参考网格，默认 false */
  grid?: boolean;
  /** 兼容旧调用：设为 true 等价于透明底 */
  transparent?: boolean;
  /** 兼容旧调用，保留可选不产生 PPT 页眉 */
  chrome?: boolean;
  style?: React.CSSProperties;
  children: React.ReactNode;
};

const resolveStageSurface = (
  bg: StageProps['background'],
  transparent: boolean | undefined,
  theme: Theme,
): { bgStyle: React.CSSProperties; darkSurface: boolean; defaultText: string } => {
  if (transparent || bg === 'transparent') {
    return { bgStyle: {}, darkSurface: theme.dark, defaultText: theme.colors.text };
  }
  if (!bg || bg === 'theme') {
    return {
      bgStyle: { backgroundColor: theme.colors.bg },
      darkSurface: theme.dark,
      defaultText: theme.colors.text,
    };
  }
  if (bg === 'dark') {
    return {
      bgStyle: { backgroundColor: '#0B1020' },
      darkSurface: true,
      defaultText: '#EEF2FF',
    };
  }
  if (bg === 'light') {
    return {
      bgStyle: { backgroundColor: '#F7F5F0' },
      darkSurface: false,
      defaultText: '#181C24',
    };
  }
  const isGradient = /gradient\(/i.test(bg);
  return {
    bgStyle: isGradient ? { backgroundImage: bg } : { backgroundColor: bg },
    darkSurface: theme.dark,
    defaultText: theme.colors.text,
  };
};

export const Stage: React.FC<StageProps> = ({
  background = 'theme',
  vignette = false,
  grid = false,
  transparent = false,
  style,
  children,
}) => {
  const theme = useTheme();
  const f = useFrameLayout(theme);
  const frame = useCurrentFrame();
  const { fps, durationInFrames: compDur } = useVideoConfig();
  const shot = useShotOptional();
  const hideChrome = resolveShotChrome(shot) === 'hidden';
  const { safeRect, captionTop, unit } = useMemo(() => computeStageMetrics(f, hideChrome), [f, hideChrome]);
  const stageFrame: FrameLayout = useMemo(() => ({ ...withoutHeader(f), content: safeRect }), [f, safeRect]);
  const durationInFrames = shot?.durationInFrames ?? compDur;

  const stageInfo: StageInfo = useMemo(
    () => ({
      width: f.width,
      height: f.height,
      safeRect,
      captionTop,
      frame,
      fps,
      durationInFrames,
      theme,
      unit,
    }),
    [f.width, f.height, safeRect, captionTop, frame, fps, durationInFrames, theme, unit],
  );

  const slideValue = useMemo(() => ({ frame: stageFrame, theme, unit }), [stageFrame, theme, unit]);
  const { bgStyle, darkSurface, defaultText } = resolveStageSurface(background, transparent, theme);
  const gridStep = Math.round(56 * f.unit);
  const gridLine = darkSurface ? 'rgba(148, 163, 184, 0.08)' : withAlpha(theme.colors.border, 0.45);
  const safeContentStr = `${Math.round(safeRect.x)},${Math.round(safeRect.y)},${Math.round(safeRect.w)},${Math.round(safeRect.h)}`;

  return (
    <SlideContext.Provider value={slideValue}>
      <StageContext.Provider value={stageInfo}>
        <AbsoluteFill
          data-vp-root="1"
          data-vp-content={safeContentStr}
          style={{
            ...bgStyle,
            color: defaultText,
            fontFamily: fontStack(theme.fonts.body),
            ...style,
          }}
        >
          {grid ? (
            <AbsoluteFill
              data-vp-ignore="1"
              data-vp-layer="bg"
              style={{
                pointerEvents: 'none',
                backgroundImage: `linear-gradient(${gridLine} 1px, transparent 1px), linear-gradient(90deg, ${gridLine} 1px, transparent 1px)`,
                backgroundSize: `${gridStep}px ${gridStep}px`,
              }}
            />
          ) : null}
          {vignette ? (
            <AbsoluteFill
              data-vp-ignore="1"
              data-vp-layer="bg"
              style={{
                pointerEvents: 'none',
                backgroundImage: darkSurface
                  ? 'radial-gradient(ellipse at center, transparent 54%, rgba(0, 0, 0, 0.42) 100%)'
                  : 'radial-gradient(ellipse at center, transparent 58%, rgba(15, 23, 42, 0.09) 100%)',
              }}
            />
          ) : null}
          {children}
        </AbsoluteFill>
      </StageContext.Provider>
    </SlideContext.Provider>
  );
};
