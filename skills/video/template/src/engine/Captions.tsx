// 字幕：按 captions.json 的字幕块逐帧显示。字幕块由 vp.py 按意群切好并对齐到词，这里只负责画。
// 描边用两层叠放（底层描边、上层填色），描边不会吃掉笔画内侧。
import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { activeShotAt } from './ChapterBar';
import { settings, timeline } from './data';
import { captionBand } from './layout';
import { fontStack, useTheme } from './theme';
import type { CaptionBlock, CaptionPiece, CaptionStyle, Settings, ShotData, Theme } from './types';

/** 判断全片是否混排了任意 fullBleed 或实拍/全画幅图片镜头 */
export const hasFullBleedOrMediaShot = (shots: ShotData[]): boolean =>
  shots.some((s) => Boolean(s.fullBleed || s.source.type !== 'scene'));

export const findBlock = (blocks: CaptionBlock[], frame: number): CaptionBlock | null => {
  let lo = 0;
  let hi = blocks.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const b = blocks[mid];
    if (frame < b.startFrame) {
      hi = mid - 1;
    } else if (frame >= b.endFrame) {
      lo = mid + 1;
    } else {
      return b;
    }
  }
  return null;
};

type CaptionTextProps = {
  block: CaptionBlock;
  style: CaptionStyle;
  scale: number;
  /** 当前帧（逐词高亮用）；为 null 时不高亮 */
  frame: number | null;
};

const pieceColor = (p: CaptionPiece, style: CaptionStyle, frame: number | null): string | undefined => {
  if (!style.highlightWords || frame === null || p.startFrame === undefined || p.endFrame === undefined) {
    return undefined;
  }
  return frame >= p.startFrame && frame < p.endFrame ? style.highlightColor : undefined;
};

/**
 * 颜色写 "auto" 时按模式与风格取：
 * - footage 模式：字幕压在复杂实拍/录屏画面上，一律高对比白字黑描边；
 * - produce 模式：当 strokeColor === "auto" 时取消默认粗描边（置 strokeWidth: 0）；
 *   若全片混排了任意 fullBleed 或实拍/图片镜头（或当前镜为 fullBleed/非 scene）且未显式覆盖颜色/背景，
 *   全片统一采用一致的克制深色半透明胶囊底 rgba(12, 18, 30, 0.78) + #FFFFFF 白字 + #FFD54A 高亮，杜绝镜间字幕跳变；
 *   纯普通场景下浅色/深色均采用 theme.colors.text，深色主题默认叠加 rgba(8, 12, 22, 0.56) 胶囊底；
 *   用户显式配置的非 "auto" strokeColor 或自定义 color / background 一律尊重。
 */
export const resolveCaptionStyle = (
  style: CaptionStyle,
  theme: Theme,
  mode: Settings['mode'],
  overFullBleed = false,
): CaptionStyle & { shadowColor: string } => {
  const isFootage = mode === 'footage';
  const disableAutoStroke = !isFootage && style.strokeColor === 'auto';
  const forceDarkPill = !isFootage && overFullBleed && style.color === 'auto' && style.background === null;
  const defaultBackground = forceDarkPill
    ? 'rgba(12, 18, 30, 0.78)'
    : !isFootage && theme.dark && style.background === null
      ? 'rgba(8, 12, 22, 0.56)'
      : style.background;
  const autoColor = isFootage || forceDarkPill ? '#FFFFFF' : theme.colors.text;
  const autoHighlight = isFootage || forceDarkPill ? '#FFD54A' : theme.colors.accent;
  return {
    ...style,
    color: style.color === 'auto' ? autoColor : style.color,
    strokeColor: style.strokeColor === 'auto' ? (isFootage ? '#000000' : theme.colors.bg) : style.strokeColor,
    strokeWidth: disableAutoStroke ? 0 : style.strokeWidth,
    background: defaultBackground,
    highlightColor: style.highlightColor === 'auto' ? autoHighlight : style.highlightColor,
    shadowColor: isFootage ? 'rgba(0,0,0,0.55)' : theme.dark || forceDarkPill ? 'rgba(0,0,0,0.48)' : 'rgba(0,0,0,0.10)',
  };
};

export const CaptionText: React.FC<CaptionTextProps> = ({ block, style: raw, scale, frame }) => {
  const theme = useTheme();
  const isFootage = settings.mode === 'footage';
  const activeShot = frame !== null ? activeShotAt(timeline.shots, frame) : null;
  const overFullBleed =
    hasFullBleedOrMediaShot(timeline.shots) ||
    Boolean(activeShot && (activeShot.fullBleed || activeShot.source.type !== 'scene'));
  const style = resolveCaptionStyle(raw, theme, settings.mode, overFullBleed);
  const fontSize = style.fontSize * scale;
  const stroke = style.strokeWidth * scale;
  const hasVisibleBg = Boolean(style.background) && style.background !== 'transparent' && style.background !== 'none';
  const useDarkPillStyle = !isFootage && (theme.dark || (overFullBleed && raw.color === 'auto' && raw.background === null));
  const common: React.CSSProperties = {
    gridArea: '1 / 1',
    // 没指定字幕字体时用风格的正文字体（随项目打包，任何系统上都一样）
    fontFamily: fontStack(style.fontFamily ?? theme.fonts.body),
    fontWeight: style.fontWeight,
    fontSize,
    lineHeight: style.lineHeight,
    textAlign: 'center',
    whiteSpace: 'pre',
  };
  const lines = (layer: 'stroke' | 'fill') =>
    block.lines.map((line, i) => (
      <div key={i}>
        {line.map((p, j) => (
          <span key={j} style={layer === 'fill' ? { color: pieceColor(p, style, frame) } : undefined}>
            {p.text}
          </span>
        ))}
      </div>
    ));
  const softShadow = !style.shadow
    ? undefined
    : isFootage
      ? `0 ${fontSize * 0.06}px ${fontSize * 0.2}px ${style.shadowColor}`
      : useDarkPillStyle
        ? `0 ${Math.round(2 * scale)}px ${Math.round(12 * scale)}px ${style.shadowColor}`
        : `0 ${Math.max(1, Math.round(fontSize * 0.03))}px ${Math.round(fontSize * 0.14)}px ${style.shadowColor}`;
  return (
    <div
      style={{
        display: 'grid',
        padding: hasVisibleBg ? `${Math.round(fontSize * 0.16)}px ${Math.round(fontSize * 0.48)}px` : 0,
        backgroundColor: hasVisibleBg ? (style.background ?? undefined) : undefined,
        borderRadius: hasVisibleBg ? Math.round(10 * scale) : 0,
        boxShadow: hasVisibleBg && useDarkPillStyle ? `0 ${Math.round(2 * scale)}px ${Math.round(12 * scale)}px rgba(0, 0, 0, 0.35)` : undefined,
      }}
    >
      {stroke > 0 ? (
        <div
          aria-hidden
          style={{
            ...common,
            color: style.strokeColor,
            WebkitTextStroke: `${stroke * 2}px ${style.strokeColor}`,
            textShadow: softShadow,
          }}
        >
          {lines('stroke')}
        </div>
      ) : null}
      <div
        style={{
          ...common,
          color: style.color,
          textShadow: stroke <= 0 ? softShadow : undefined,
        }}
      >
        {lines('fill')}
      </div>
    </div>
  );
};

type CaptionLayerProps = {
  block: CaptionBlock | null;
  style: CaptionStyle;
  scale?: number;
  frame?: number | null;
};

/** 把一个字幕块放到画面底部（避开安全区）。scale 用于 footage 模式按源视频尺寸缩放 */
export const CaptionLayer: React.FC<CaptionLayerProps> = ({ block, style, scale = 1, frame = null }) => {
  const { width, height } = useVideoConfig();
  if (!block) {
    return null;
  }
  // 与版面几何的字幕带一致（章节条在底部时字幕整体上移）
  const band = captionBand(width, height, settings);
  const bottom = band ? height - (band.y + band.h) : ((style.bottomPct + settings.video.safeArea.bottom) / 100) * height;
  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', pointerEvents: 'none' }}>
      <div style={{ marginBottom: bottom, maxWidth: `${style.maxWidthPct}%`, display: 'flex', justifyContent: 'center' }}>
        <CaptionText block={block} style={style} scale={scale} frame={frame} />
      </div>
    </AbsoluteFill>
  );
};

export const Captions: React.FC<{ blocks: CaptionBlock[]; style: CaptionStyle }> = ({ blocks, style }) => {
  const frame = useCurrentFrame();
  return <CaptionLayer block={findBlock(blocks, frame)} style={style} frame={frame} />;
};
