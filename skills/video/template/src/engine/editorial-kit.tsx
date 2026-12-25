// v4.1 粗线刊物插画原语库（Editorial Illustration Kit）：
// 100% 题材无关、自动适配浅/深色主题、纯帧确定性（零 CSS transition/animation，零 Math.sin 漂移）。
// 提供统一粗墨线 + 实色硬偏移阴影的大体量视觉词汇，彻底消灭蚂蚁小框与拼贴割裂感。
import React, { useId } from 'react';
import { spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { AssetIcon } from './AssetIcon';
import { type Rect } from './layout';
import { withAlpha } from './motion';
import { curveControlPoint, evalQuadBezier, type Point2D } from './motion-kit';
import { useSceneText } from './sceneText';
import { Box, headingStyle } from './slide';
import { useStage } from './Stage';
import { TextBlock, textWidth, useTextFit } from './text';
import { fontStack } from './theme';
import type { Theme } from './types';

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/**
 * 将以 (x, y) 为中心的视觉组件软钳位在 safeRect 内：
 * 合法范围内的坐标原样保留，越界坐标自动贴齐安全区边缘（含阴影与下方标签高度），杜绝越界与压字幕带。
 */
export const clampCenterInRect = (
  x: number,
  y: number,
  safeRect: Rect,
  halfW: number,
  halfH: number,
  shadowRight = 0,
  extraBottom = 0,
): { cx: number; cy: number } => {
  const sx = Number.isFinite(x) ? x : safeRect.x + safeRect.w / 2;
  const sy = Number.isFinite(y) ? y : safeRect.y + safeRect.h / 2;
  const minCx = safeRect.x + halfW;
  const maxCx = safeRect.x + safeRect.w - halfW - shadowRight;
  const cx = minCx <= maxCx ? Math.min(maxCx, Math.max(minCx, sx)) : safeRect.x + safeRect.w / 2;

  const minCy = safeRect.y + halfH;
  const maxCy = safeRect.y + safeRect.h - halfH - extraBottom;
  const cy = minCy <= maxCy ? Math.min(maxCy, Math.max(minCy, sy)) : safeRect.y + safeRect.h / 2;
  return { cx, cy };
};

// ---------- 统一粗线刊物配色令牌（自动适配浅/深色主题） ----------

export type EditorialTone = 'accent' | 'warm' | 'ok' | 'danger' | 'gold' | 'ink' | 'paper';

export type EditorialPalette = {
  /** 主墨线色：浅色深墨黑，深色高对比冷白 */
  ink: string;
  /** 实色硬偏移阴影色 */
  shadow: string;
  /** 实体主纸面底色 */
  paper: string;
  /** 次级底面色 */
  surfaceAlt: string;
  /** 主文字色 */
  text: string;
  /** 次级弱文字色 */
  textMuted: string;
};

export const editorialPalette = (theme: Theme): EditorialPalette => ({
  ink: theme.dark ? withAlpha(theme.colors.text, 0.92) : theme.colors.text,
  shadow: theme.dark ? 'rgba(0, 0, 0, 0.58)' : theme.colors.text,
  paper: theme.dark ? theme.colors.surface : '#FFFEF9',
  surfaceAlt: theme.colors.surfaceAlt,
  text: theme.colors.text,
  textMuted: theme.colors.textMuted,
});

const srgbToLinear = (c255: number): number => {
  const c = c255 / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};

const hexRelLuminance = (hex: string): number | null => {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) {
    return null;
  }
  const n = parseInt(m[1], 16);
  return (
    0.2126 * srgbToLinear((n >> 16) & 255) +
    0.7152 * srgbToLinear((n >> 8) & 255) +
    0.0722 * srgbToLinear(n & 255)
  );
};

/** 标准 WCAG 相对亮度判色：精确比较背景色与浅/深前景的 WCAG 对比度，返回更高对比度前景色（全主题 >= 4.5:1） */
export const contrastOnHex = (bgHex: string, lightFg = '#FFFFFF', darkFg = '#0A0A0A'): string => {
  const lBg = hexRelLuminance(bgHex);
  if (lBg === null) {
    return lightFg;
  }
  const lLight = hexRelLuminance(lightFg) ?? 1;
  const lDark = hexRelLuminance(darkFg) ?? 0;
  const cLight = (Math.max(lBg, lLight) + 0.05) / (Math.min(lBg, lLight) + 0.05);
  const cDark = (Math.max(lBg, lDark) + 0.05) / (Math.min(lBg, lDark) + 0.05);
  return cDark >= cLight ? darkFg : lightFg;
};

export const editorialToneColors = (
  theme: Theme,
  tone: EditorialTone = 'accent',
): { bg: string; fg: string } => {
  const pal = editorialPalette(theme);
  switch (tone) {
    case 'ok': {
      const bg = theme.colors.success;
      return { bg, fg: contrastOnHex(bg) };
    }
    case 'danger': {
      const bg = theme.colors.danger;
      return { bg, fg: contrastOnHex(bg) };
    }
    case 'gold': {
      const bg = '#FFCA43';
      return { bg, fg: contrastOnHex(bg) };
    }
    case 'warm': {
      const bg = '#C4521D';
      return { bg, fg: contrastOnHex(bg) };
    }
    case 'paper':
      return { bg: pal.paper, fg: theme.colors.text };
    case 'ink': {
      const bg = theme.dark ? '#EEF2FF' : theme.colors.text;
      return { bg, fg: theme.dark ? '#0B1020' : '#FFFEF9' };
    }
    case 'accent':
    default: {
      const bg = theme.colors.accent;
      return { bg, fg: contrastOnHex(bg) };
    }
  }
};

// ---------- 1. <DotCanvas> 静态三脚架点阵背板 ----------

export type DotCanvasProps = {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  step?: number;
  radius?: number;
  color?: string;
  opacity?: number;
};

/** 静态点阵舞台背板：绝不绑定动态位移，为海报/刊物视觉带提供呼吸框架 */
export const DotCanvas: React.FC<DotCanvasProps> = ({
  x,
  y,
  width,
  height,
  step,
  radius,
  color,
  opacity,
}) => {
  const { width: stageW, height: stageH, theme, unit } = useStage();
  const rawId = useId();
  const patId = `vp-dot-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const rx = x ?? Math.round(96 * unit);
  const ry = y ?? Math.round(270 * unit);
  const rw = Math.max(1, width ?? stageW - 2 * rx);
  const rh = Math.max(1, height ?? Math.min(Math.round(520 * unit), Math.max(120 * unit, stageH - ry - Math.round(120 * unit))));
  const dotStep = Math.max(8, Math.round(step ?? 28 * unit));
  const dotR = Math.max(1.2, radius ?? 2.2 * unit);
  const dotColor = color ?? (theme.dark ? theme.colors.textMuted : theme.colors.text);
  const dotOp = opacity ?? (theme.dark ? 0.16 : 0.22);

  return (
    <svg
      data-vp-ignore="1"
      data-vp-layer="bg"
      aria-hidden="true"
      width={rw}
      height={rh}
      style={{
        position: 'absolute',
        left: rx,
        top: ry,
        zIndex: 0,
        pointerEvents: 'none',
        display: 'block',
      }}
    >
      <defs>
        <pattern id={patId} width={dotStep} height={dotStep} patternUnits="userSpaceOnUse">
          <circle cx={dotStep / 2} cy={dotStep / 2} r={dotR} fill={dotColor} opacity={dotOp} />
        </pattern>
      </defs>
      <rect width={rw} height={rh} fill={`url(#${patId})`} rx={Math.round(16 * unit)} />
    </svg>
  );
};

// ---------- 2. <StageHeader> 杂志 / Vox 级重磅版头 ----------

export type StageHeaderProps = {
  kicker?: string;
  title: string;
  align?: 'center' | 'left';
  rules?: boolean;
  revealFrame?: number;
  kickerColor?: string;
};

/** 重磅刊物版头：眉标 + 双侧粗墨装饰线 + 80px 级主标题，稳居画布上方安全区 */
export const StageHeader: React.FC<StageHeaderProps> = ({
  kicker,
  title,
  align = 'center',
  rules = true,
  revealFrame = 0,
  kickerColor,
}) => {
  const on = useSceneText();
  const { safeRect, frame, fps, theme, unit } = useStage();
  const pal = editorialPalette(theme);
  const hs = headingStyle(theme);
  const displayTitle = theme.title.case === 'upper' ? title.toUpperCase() : title;
  const topY = Math.max(safeRect.y, Math.round(90 * unit));
  const kickerText = kicker?.trim() ?? '';
  const kickerFs = Math.round(40 * unit);
  const kickerH = kickerText ? Math.round(kickerFs * 1.25) : 0;
  const kickerGap = kickerText ? Math.round(12 * unit) : 0;
  const maxTitleH = Math.min(
    safeRect.h * 0.34,
    Math.max(Math.round(140 * unit), Math.round(280 * unit) - kickerH - kickerGap),
  );

  const titleStyle = { ...hs, weight: Math.max(800, hs.weight) };
  const titleFit = useTextFit({
    text: displayTitle,
    width: Math.max(1, safeRect.w),
    height: Math.max(1, maxTitleH),
    style: titleStyle,
    max: Math.round(80 * unit),
    min: Math.round(44 * unit),
    maxLines: 2,
    balance: true,
  });

  if (!on || !displayTitle.trim()) {
    return null;
  }

  const sp =
    frame < revealFrame
      ? 0
      : spring({
          frame: frame - revealFrame,
          fps,
          config: { damping: 16, stiffness: 210, mass: 0.72 },
        });
  const opacity = frame < revealFrame ? 0 : clamp01(sp * 1.45);
  const offsetY = (1 - sp) * 16 * unit;
  const totalH = kickerH + kickerGap + titleFit.height;
  const headerRect: Rect = { x: safeRect.x, y: topY, w: safeRect.w, h: totalH };
  const ruleH = Math.max(2.5, Math.round(3 * unit));
  const ruleW = Math.round(Math.min(120 * unit, safeRect.w * 0.12));
  const kColor = kickerColor ?? theme.colors.accent;

  return (
    <Box rect={headerRect} name="stage-header">
      <div
        data-vp-anim="1"
        style={{
          position: 'absolute',
          inset: 0,
          opacity,
          transform: `translateY(${offsetY.toFixed(2)}px)`,
        }}
      >
        {kickerText ? (
          <div
            data-vp-ignore="1"
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: headerRect.w,
              height: kickerH,
              display: 'flex',
              alignItems: 'center',
              justifyContent: align === 'center' ? 'center' : 'flex-start',
              gap: Math.round(18 * unit),
            }}
          >
            {rules ? (
              <span
                style={{
                  width: align === 'center' ? ruleW : Math.round(44 * unit),
                  height: ruleH,
                  backgroundColor: pal.ink,
                  borderRadius: ruleH / 2,
                  flex: 'none',
                }}
              />
            ) : null}
            <span
              style={{
                fontFamily: fontStack(theme.fonts.heading),
                fontSize: kickerFs,
                fontWeight: 800,
                lineHeight: 1.1,
                letterSpacing: '0.04em',
                color: kColor,
                whiteSpace: 'nowrap',
              }}
            >
              {kickerText}
            </span>
            {rules && align === 'center' ? (
              <span
                style={{
                  width: ruleW,
                  height: ruleH,
                  backgroundColor: pal.ink,
                  borderRadius: ruleH / 2,
                  flex: 'none',
                }}
              />
            ) : null}
          </div>
        ) : null}

        <TextBlock
          fit={titleFit}
          text={displayTitle}
          style={titleStyle}
          rect={{ x: 0, y: kickerH + kickerGap, w: headerRect.w, h: titleFit.height }}
          align={align}
          valign="top"
          color={pal.text}
        />
      </div>
    </Box>
  );
};

// ---------- 3. <HeroEntity> 大体量粗线硬阴影实体演员 ----------

export type HeroEntityVariant = 'browser' | 'server' | 'database' | 'device' | 'cloud' | 'card';
export type HeroEntityStatus = 'idle' | 'active' | 'ok' | 'warn' | 'danger';

export type HeroEntityProps = {
  /** 实体视觉中心坐标 X */
  x: number;
  /** 实体视觉中心坐标 Y */
  y: number;
  width?: number;
  height?: number;
  variant?: HeroEntityVariant;
  label?: string;
  sublabel?: string;
  icon?: string;
  accent?: string;
  status?: HeroEntityStatus;
  /** 用于 browser 等支持渐进显影的内部构图（0..1） */
  revealProgress?: number;
  scale?: number;
  opacity?: number;
  /** 版面检测槽位名（默认 'hero-entity'） */
  name?: string;
  children?: React.ReactNode;
};

const statusColorOf = (theme: Theme, status: HeroEntityStatus, accent?: string): string => {
  switch (status) {
    case 'active':
      return accent ?? theme.colors.accent;
    case 'ok':
      return theme.colors.success;
    case 'warn':
      return '#FFCA43';
    case 'danger':
      return theme.colors.danger;
    default:
      return theme.colors.surfaceAlt;
  }
};

/** 粗线刊物实体演员：默认 360×260px 大体量、6px 粗墨描边、+11px 实色硬偏移阴影 */
export const HeroEntity: React.FC<HeroEntityProps> = ({
  x,
  y,
  width,
  height,
  variant = 'card',
  label,
  sublabel,
  icon,
  accent,
  status = 'idle',
  revealProgress = 1,
  scale = 1,
  opacity = 1,
  name,
  children,
}) => {
  const { safeRect, theme, unit } = useStage();
  const pal = editorialPalette(theme);
  const w = Math.round(width ?? 360 * unit);
  const h = Math.round(height ?? 260 * unit);
  const bw = Math.max(3, Math.round(6 * unit));
  const sh = Math.round(11 * unit);
  const r = Math.round(Math.max(14, theme.radius) * unit);
  const stColor = statusColorOf(theme, status, accent);
  const accentColor = accent ?? theme.colors.accent;
  const revealP = clamp01(revealProgress);

  const renderBrowserBody = () => {
    const barH = Math.round(46 * unit);
    const dotS = Math.round(12 * unit);
    return (
      <div
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: r,
          backgroundColor: pal.paper,
          border: `${bw}px solid ${pal.ink}`,
          boxShadow: `${sh}px ${sh}px 0 ${pal.shadow}`,
          boxSizing: 'border-box',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* 顶栏三实色圆点 + 粗地址胶囊 */}
        <div
          style={{
            height: barH,
            borderBottom: `${Math.max(3, Math.round(5 * unit))}px solid ${pal.ink}`,
            backgroundColor: pal.surfaceAlt,
            padding: `0 ${Math.round(14 * unit)}px`,
            display: 'flex',
            alignItems: 'center',
            gap: Math.round(10 * unit),
            flex: 'none',
            boxSizing: 'border-box',
          }}
        >
          <div style={{ display: 'flex', gap: Math.round(7 * unit), flex: 'none' }}>
            {['#E5484D', '#FFCA43', '#2F9E66'].map((c, idx) => (
              <span
                key={idx}
                style={{
                  width: dotS,
                  height: dotS,
                  borderRadius: '50%',
                  backgroundColor: c,
                  border: `${Math.max(1.5, Math.round(2 * unit))}px solid ${pal.ink}`,
                  boxSizing: 'border-box',
                }}
              />
            ))}
          </div>
          <div
            style={{
              flex: 1,
              height: Math.round(22 * unit),
              borderRadius: 999,
              backgroundColor: pal.paper,
              border: `${Math.max(2, Math.round(3 * unit))}px solid ${pal.ink}`,
              padding: `0 ${Math.round(10 * unit)}px`,
              display: 'flex',
              alignItems: 'center',
              gap: Math.round(6 * unit),
              boxSizing: 'border-box',
            }}
          >
            <span
              style={{
                width: Math.round(8 * unit),
                height: Math.round(8 * unit),
                borderRadius: '50%',
                backgroundColor: status === 'idle' ? accentColor : stColor,
                flex: 'none',
              }}
            />
            <span
              style={{
                height: Math.round(5 * unit),
                width: '56%',
                borderRadius: 3,
                backgroundColor: withAlpha(pal.ink, 0.28),
              }}
            />
          </div>
        </div>

        {/* 主视口：自定义 children 或 渐进擦除显影几何彩图卡片（完全题材无关） */}
        <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
          {children ? (
            children
          ) : (
            <div style={{ position: 'absolute', inset: Math.round(14 * unit), borderRadius: Math.round(10 * unit), backgroundColor: withAlpha(pal.ink, 0.06), overflow: 'hidden' }}>
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  clipPath: `inset(0 ${((1 - revealP) * 100).toFixed(1)}% 0 0)`,
                }}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 300 170"
                  preserveAspectRatio="xMidYMid slice"
                  style={{ width: '100%', height: '100%', display: 'block' }}
                >
                  {/* 刊物暖色天空底 */}
                  <rect x="0" y="0" width="300" height="170" fill={theme.dark ? '#1E2942' : '#F3ECD8'} />
                  {/* 几何明黄太阳 */}
                  <circle cx="232" cy="46" r="24" fill="#FFCA43" stroke={pal.ink} strokeWidth="5" />
                  {/* 远景钴蓝/主色山体 */}
                  <path d="M -10 170 L 82 64 L 178 170 Z" fill={accentColor} stroke={pal.ink} strokeWidth="5" strokeLinejoin="round" />
                  {/* 前景砖橙/绿几何山丘 */}
                  <path d="M 110 170 L 204 82 L 310 170 Z" fill={status === 'ok' ? theme.colors.success : '#C4521D'} stroke={pal.ink} strokeWidth="5" strokeLinejoin="round" />
                  {/* 粗墨地平线与前景构图条 */}
                  <rect x="0" y="142" width="300" height="28" fill={pal.paper} />
                  <line x1="0" y1="142" x2="300" y2="142" stroke={pal.ink} strokeWidth="5" />
                  <rect x="20" y="152" width="96" height="8" rx="4" fill={pal.ink} />
                  <rect x="132" y="152" width="52" height="8" rx="4" fill={withAlpha(pal.ink, 0.35)} />
                </svg>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderServerBody = () => {
    const gap = Math.round(14 * unit);
    const bladeH = Math.floor((h - 2 * gap) / 3);
    const ledS = Math.round(18 * unit);
    const bladeSh = Math.round(9 * unit);
    return (
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', gap }}>
        {[0, 1, 2].map((idx) => {
          const ledFill =
            status === 'danger'
              ? theme.colors.danger
              : status === 'warn'
                ? '#FFCA43'
                : status === 'ok'
                  ? theme.colors.success
                  : idx === 0
                    ? accentColor
                    : idx === 1
                      ? '#FFCA43'
                      : theme.colors.success;
          return (
            <div
              key={idx}
              style={{
                height: bladeH,
                borderRadius: Math.round(12 * unit),
                backgroundColor: pal.paper,
                border: `${bw}px solid ${pal.ink}`,
                boxShadow: `${bladeSh}px ${bladeSh}px 0 ${pal.shadow}`,
                padding: `0 ${Math.round(22 * unit)}px`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                boxSizing: 'border-box',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: Math.round(14 * unit) }}>
                <span
                  style={{
                    width: ledS,
                    height: ledS,
                    borderRadius: '50%',
                    backgroundColor: ledFill,
                    border: `${Math.max(2.5, Math.round(3.5 * unit))}px solid ${pal.ink}`,
                    boxSizing: 'border-box',
                  }}
                />
                <span
                  style={{
                    width: Math.round(w * 0.24),
                    height: Math.round(10 * unit),
                    borderRadius: 5,
                    backgroundColor: withAlpha(pal.ink, 0.18),
                  }}
                />
              </div>
              <div style={{ display: 'flex', gap: Math.round(10 * unit), alignItems: 'center' }}>
                {[0, 1, 2, 3].map((v) => (
                  <span
                    key={v}
                    style={{
                      width: Math.max(4, Math.round(5.5 * unit)),
                      height: Math.round(bladeH * 0.44),
                      borderRadius: 3,
                      backgroundColor: pal.ink,
                    }}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderDatabaseBody = () => {
    const sw = 6;
    const rx = 148;
    const ry = 32;
    const cx = 180;
    const bodyFill = pal.paper;
    const topFill = status === 'idle' ? withAlpha(accentColor, theme.dark ? 0.35 : 0.2) : withAlpha(stColor, 0.35);
    const bandColor = status === 'idle' ? accentColor : stColor;
    return (
      <svg aria-hidden="true" viewBox="0 0 360 260" style={{ width: '100%', height: '100%', overflow: 'visible', display: 'block' }}>
        {/* 硬偏移阴影 */}
        <path
          d={`M ${cx - rx + 11} 52 L ${cx - rx + 11} 214 A ${rx} ${ry} 0 0 0 ${cx + rx + 11} 214 L ${cx + rx + 11} 52 A ${rx} ${ry} 0 0 0 ${cx - rx + 11} 52 Z`}
          fill={pal.shadow}
        />
        {/* 圆柱主轮廓 */}
        <path
          d={`M ${cx - rx} 42 L ${cx - rx} 204 A ${rx} ${ry} 0 0 0 ${cx + rx} 204 L ${cx + rx} 42 Z`}
          fill={bodyFill}
          stroke={pal.ink}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
        {/* 顶部椭圆高光盖面 */}
        <ellipse cx={cx} cy={42} rx={rx} ry={ry} fill={topFill} stroke={pal.ink} strokeWidth={sw} />
        {/* 2 道中间层级分隔弧线 */}
        <path d={`M ${cx - rx} 98 A ${rx} ${ry} 0 0 0 ${cx + rx} 98`} fill="none" stroke={pal.ink} strokeWidth={sw} />
        <path d={`M ${cx - rx} 152 A ${rx} ${ry} 0 0 0 ${cx + rx} 152`} fill="none" stroke={pal.ink} strokeWidth={sw} />
        {/* 活跃状态指示圆点 */}
        <circle cx={cx - rx + 42} cy={126} r={9} fill={bandColor} stroke={pal.ink} strokeWidth={3.5} />
        <circle cx={cx - rx + 42} cy={180} r={9} fill={theme.colors.success} stroke={pal.ink} strokeWidth={3.5} />
        {/* 高光短条 */}
        <line x1={cx + 36} y1={126} x2={cx + 102} y2={126} stroke={pal.ink} strokeWidth={5} strokeLinecap="round" opacity={0.28} />
        <line x1={cx + 36} y1={180} x2={cx + 102} y2={180} stroke={pal.ink} strokeWidth={5} strokeLinecap="round" opacity={0.28} />
      </svg>
    );
  };

  const renderDeviceBody = () => {
    const baseH = Math.round(30 * unit);
    const screenH = Math.max(60, h - baseH);
    const screenInset = Math.round(w * 0.07);
    return (
      <div style={{ position: 'absolute', inset: 0 }}>
        {/* 屏幕框 */}
        <div
          style={{
            position: 'absolute',
            left: screenInset,
            right: screenInset,
            top: 0,
            height: screenH,
            borderRadius: `${r}px ${r}px 0 0`,
            backgroundColor: pal.paper,
            border: `${bw}px solid ${pal.ink}`,
            borderBottom: 'none',
            boxShadow: `${sh}px ${Math.round(sh * 0.6)}px 0 ${pal.shadow}`,
            boxSizing: 'border-box',
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: Math.round(18 * unit),
          }}
        >
          {children ? (
            children
          ) : icon ? (
            <AssetIcon src={icon} size={Math.round(92 * unit)} color={accentColor} framed />
          ) : (
            <div style={{ width: '100%', height: '100%', borderRadius: Math.round(8 * unit), backgroundColor: theme.dark ? '#0F172A' : '#1E2430', padding: Math.round(16 * unit), display: 'flex', flexDirection: 'column', gap: Math.round(10 * unit), boxSizing: 'border-box' }}>
              <div style={{ height: Math.round(10 * unit), width: '52%', borderRadius: 4, backgroundColor: status === 'idle' ? accentColor : stColor }} />
              <div style={{ height: Math.round(8 * unit), width: '78%', borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.28)' }} />
              <div style={{ height: Math.round(8 * unit), width: '64%', borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.18)' }} />
            </div>
          )}
        </div>
        {/* 笔记本实心底座 */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: baseH,
            borderRadius: `0 0 ${Math.round(12 * unit)}px ${Math.round(12 * unit)}px`,
            backgroundColor: pal.surfaceAlt,
            border: `${bw}px solid ${pal.ink}`,
            boxShadow: `${sh}px ${sh}px 0 ${pal.shadow}`,
            boxSizing: 'border-box',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <span style={{ width: Math.round(w * 0.2), height: Math.max(4, Math.round(5 * unit)), borderRadius: 3, backgroundColor: pal.ink }} />
        </div>
      </div>
    );
  };

  const renderCloudBody = () => {
    const cloudPath =
      'M 86 210 H 276 C 314 210 342 182 342 146 C 342 114 318 88 286 84 C 278 44 242 18 198 18 C 154 18 118 46 110 86 C 72 88 42 118 42 154 C 42 186 60 210 86 210 Z';
    return (
      <div style={{ position: 'absolute', inset: 0 }}>
        <svg aria-hidden="true" viewBox="0 0 384 240" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}>
          <path d={cloudPath} transform="translate(11 11)" fill={pal.shadow} />
          <path d={cloudPath} fill={pal.paper} stroke={pal.ink} strokeWidth={7} strokeLinejoin="round" />
        </svg>
        <div style={{ position: 'absolute', inset: 0, paddingTop: Math.round(18 * unit), display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {children ? children : icon ? <AssetIcon src={icon} size={Math.round(96 * unit)} color={accentColor} /> : null}
        </div>
      </div>
    );
  };

  const renderCardBody = () => (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        borderRadius: r,
        backgroundColor: pal.paper,
        border: `${bw}px solid ${pal.ink}`,
        boxShadow: `${sh}px ${sh}px 0 ${pal.shadow}`,
        boxSizing: 'border-box',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {status !== 'idle' || accent ? (
        <div
          style={{
            height: Math.round(14 * unit),
            backgroundColor: status !== 'idle' ? stColor : accentColor,
            borderBottom: `${Math.max(3, Math.round(4 * unit))}px solid ${pal.ink}`,
            flex: 'none',
          }}
        />
      ) : null}
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: Math.round(18 * unit) }}>
        {children ? children : icon ? <AssetIcon src={icon} size={Math.round(96 * unit)} color={accentColor} /> : null}
      </div>
    </div>
  );

  const entityBody =
    variant === 'browser'
      ? renderBrowserBody()
      : variant === 'server'
        ? renderServerBody()
        : variant === 'database'
          ? renderDatabaseBody()
          : variant === 'device'
            ? renderDeviceBody()
            : variant === 'cloud'
              ? renderCloudBody()
              : renderCardBody();

  const labelText = label?.trim() ?? '';
  const subText = sublabel?.trim() ?? '';
  const boxName = name ?? 'hero-entity';
  const labelFs = Math.round(40 * unit);
  const subFs = Math.round(26 * unit);
  const labelSt = { family: fontStack(theme.fonts.heading), weight: 800, lineHeight: 1.12 };
  const subSt = { family: fontStack(theme.fonts.body), weight: 600, lineHeight: 1.2 };
  const labelLineH = Math.ceil(labelFs * labelSt.lineHeight);
  const subLineH = Math.ceil(subFs * subSt.lineHeight);
  const labelGap = labelText && subText ? Math.round(6 * unit) : 0;
  const labelBoxW = Math.ceil(
    Math.max(
      labelText ? textWidth(labelText, labelFs, labelSt) : 0,
      subText ? textWidth(subText, subFs, subSt) : 0,
    ) + 8,
  );
  const labelBoxH = (labelText ? labelLineH : 0) + labelGap + (subText ? subLineH : 0);
  const labelGapY = Math.round(18 * unit);
  const extraBottom = labelText || subText ? sh + labelGapY + labelBoxH : sh;
  const effHalfW = Math.max(w / 2, labelBoxW / 2);
  const shadowRight = labelBoxW > w ? 0 : sh;
  const { cx, cy } = clampCenterInRect(x, y, safeRect, effHalfW, h / 2, shadowRight, extraBottom);
  const left = Math.round(cx - w / 2);
  const top = Math.round(cy - h / 2);
  const labelAbsTop = top + h + sh + labelGapY;

  return (
    <>
      <div
        data-vp-box={boxName}
        data-vp-layer="overlay"
        data-vp-anim={scale !== 1 ? '1' : undefined}
        style={{
          position: 'absolute',
          left,
          top,
          width: w,
          height: h,
          zIndex: 2,
          opacity: clamp01(opacity),
          transform: scale !== 1 ? `scale(${scale.toFixed(4)})` : undefined,
          transformOrigin: '50% 50%',
        }}
      >
        <div data-vp-ignore="1" style={{ position: 'absolute', inset: 0 }}>
          {entityBody}
        </div>
      </div>
      {labelText || subText ? (
        <div
          data-vp-box={`${boxName}-label`}
          data-vp-layer="overlay"
          style={{
            position: 'absolute',
            left: Math.round(cx - labelBoxW / 2),
            top: labelAbsTop,
            width: labelBoxW,
            height: labelBoxH,
            zIndex: 2,
            opacity: clamp01(opacity),
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: labelGap,
            textAlign: 'center',
            pointerEvents: 'none',
          }}
        >
          {labelText ? (
            <div
              style={{
                fontFamily: labelSt.family,
                fontSize: labelFs,
                fontWeight: 800,
                lineHeight: `${labelLineH}px`,
                height: labelLineH,
                color: pal.text,
                whiteSpace: 'nowrap',
              }}
            >
              {labelText}
            </div>
          ) : null}
          {subText ? (
            <div
              style={{
                fontFamily: subSt.family,
                fontSize: subFs,
                fontWeight: 600,
                lineHeight: `${subLineH}px`,
                height: subLineH,
                color: pal.textMuted,
                whiteSpace: 'nowrap',
              }}
            >
              {subText}
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
};

// ---------- 4. <BoldToken> 粗线硬阴影移动胶囊 / 令牌 ----------

export type BoldTokenProps = {
  /** 中心坐标 X */
  x: number;
  /** 中心坐标 Y */
  y: number;
  label: string;
  tone?: EditorialTone;
  icon?: string;
  width?: number;
  height?: number;
  scale?: number;
  opacity?: number;
  fontSize?: number;
  /** 版面检测槽位名（默认 'bold-token'） */
  name?: string;
};

/** 粗线硬阴影令牌胶囊：默认 168×82px、5px 粗墨描边、+6px 实色硬阴影、32px 粗体字 */
export const BoldToken: React.FC<BoldTokenProps> = ({
  x,
  y,
  label,
  tone = 'accent',
  icon,
  width,
  height,
  scale = 1,
  opacity = 1,
  fontSize,
  name,
}) => {
  const { safeRect, theme, unit } = useStage();
  const pal = editorialPalette(theme);
  const colors = editorialToneColors(theme, tone);
  const fs = Math.round(fontSize ?? 32 * unit);
  const h = Math.round(height ?? 82 * unit);
  const bw = Math.max(3, Math.round(5 * unit));
  const sh = Math.round(6 * unit);
  const iconS = icon ? Math.round(34 * unit) : 0;
  const iconGap = icon ? Math.round(10 * unit) : 0;
  const padX = Math.round(24 * unit);
  const st = { family: fontStack(theme.fonts.heading), weight: 800, lineHeight: 1.1 };
  const measuredW = Math.ceil(textWidth(label, fs, st) + 2 * padX + iconS + iconGap + 2 * bw);
  const w = Math.max(Math.round(width ?? 168 * unit), measuredW);
  const { cx, cy } = clampCenterInRect(x, y, safeRect, w / 2, h / 2, sh, sh);

  return (
    <div
      data-vp-box={name ?? 'bold-token'}
      data-vp-layer="overlay"
      data-vp-anim={scale !== 1 ? '1' : undefined}
      style={{
        position: 'absolute',
        left: Math.round(cx - w / 2),
        top: Math.round(cy - h / 2),
        width: w,
        height: h,
        zIndex: 4,
        borderRadius: Math.round(18 * unit),
        backgroundColor: colors.bg,
        border: `${bw}px solid ${pal.ink}`,
        boxShadow: `${sh}px ${sh}px 0 ${pal.shadow}`,
        boxSizing: 'border-box',
        padding: `0 ${padX}px`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: iconGap,
        opacity: clamp01(opacity),
        transform: scale !== 1 ? `scale(${scale.toFixed(4)})` : undefined,
        transformOrigin: '50% 50%',
      }}
    >
      {icon ? <AssetIcon src={icon} size={iconS} color={colors.fg} tint /> : null}
      <span
        style={{
          fontFamily: st.family,
          fontSize: fs,
          fontWeight: 800,
          lineHeight: 1,
          color: colors.fg,
          whiteSpace: 'nowrap',
        }}
      >
        {label}
      </span>
    </div>
  );
};

// ---------- 5. <BoldTrack> & <BoldStream> 粗缆线 + 大块状数据流 ----------

const validPt = (p: Point2D | undefined): p is Point2D =>
  Boolean(p && Number.isFinite(p.x) && Number.isFinite(p.y));

export type BoldTrackProps = {
  from: Point2D;
  to: Point2D;
  control?: Point2D;
  strokeWidth?: number;
  dashed?: boolean;
  color?: string;
  /** 自绘进度 0..1，默认 1 */
  progress?: number;
  arrow?: 'none' | 'end' | 'both';
  label?: string;
  labelOffsetY?: number;
  opacity?: number;
};

/** 7px 粗墨缆线：支持直线/二次贝塞尔自绘、粗箭头与 34px 粗体线标 */
export const BoldTrack: React.FC<BoldTrackProps> = ({
  from,
  to,
  control,
  strokeWidth,
  dashed = false,
  color,
  progress = 1,
  arrow = 'end',
  label,
  labelOffsetY,
  opacity = 1,
}) => {
  const { theme, unit } = useStage();
  const pal = editorialPalette(theme);
  if (!validPt(from) || !validPt(to)) {
    return null;
  }
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  if (dist < 0.5 || !Number.isFinite(dist)) {
    return null;
  }
  const p = clamp01(progress);
  const vis = clamp01(opacity);
  if (p <= 0.005 || vis <= 0.005) {
    return null;
  }
  const sw = Math.max(3, Math.round(strokeWidth ?? 7 * unit));
  const stroke = color ?? pal.ink;
  const cp = validPt(control) ? control : { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const isStraight = !validPt(control);
  const d = isStraight
    ? `M ${from.x.toFixed(1)} ${from.y.toFixed(1)} L ${to.x.toFixed(1)} ${to.y.toFixed(1)}`
    : `M ${from.x.toFixed(1)} ${from.y.toFixed(1)} Q ${cp.x.toFixed(1)} ${cp.y.toFixed(1)}, ${to.x.toFixed(1)} ${to.y.toFixed(1)}`;

  const arrowPath = (tip: Point2D, prev: Point2D): string => {
    const ang = Math.atan2(tip.y - prev.y, tip.x - prev.x);
    const hl = Math.max(14, sw * 2.8);
    const spread = Math.PI / 5.5;
    const x1 = tip.x - hl * Math.cos(ang - spread);
    const y1 = tip.y - hl * Math.sin(ang - spread);
    const x2 = tip.x - hl * Math.cos(ang + spread);
    const y2 = tip.y - hl * Math.sin(ang + spread);
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${tip.x.toFixed(1)} ${tip.y.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  };

  const endPrev = isStraight ? from : evalQuadBezier(from, cp, to, 0.94);
  const startPrev = isStraight ? to : evalQuadBezier(from, cp, to, 0.06);
  const arrowOp = clamp01((p - 0.72) / 0.28) * vis;
  const mid = isStraight ? { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 } : evalQuadBezier(from, cp, to, 0.5);
  const labelText = label?.trim() ?? '';
  const lOffY = labelOffsetY ?? -Math.round(34 * unit);

  return (
    <>
      <svg
        data-vp-ignore="1"
        data-vp-layer="bg"
        aria-hidden="true"
        width={1}
        height={1}
        style={{ position: 'absolute', left: 0, top: 0, zIndex: 1, overflow: 'visible', pointerEvents: 'none' }}
      >
        <path
          d={d}
          fill="none"
          stroke={stroke}
          strokeWidth={sw}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          pathLength={dashed ? undefined : 1}
          strokeDasharray={dashed ? `${sw * 2.4} ${sw * 1.8}` : '1'}
          strokeDashoffset={dashed ? 0 : 1 - p}
          opacity={dashed ? p * vis : vis}
        />
        {(arrow === 'end' || arrow === 'both') && arrowOp > 0.01 ? (
          <path
            d={arrowPath(to, endPrev)}
            fill="none"
            stroke={stroke}
            strokeWidth={sw}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            opacity={arrowOp}
          />
        ) : null}
        {arrow === 'both' && arrowOp > 0.01 ? (
          <path
            d={arrowPath(from, startPrev)}
            fill="none"
            stroke={stroke}
            strokeWidth={sw}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            opacity={arrowOp}
          />
        ) : null}
      </svg>
      {labelText ? (
        <div
          data-vp-ignore="1"
          style={{
            position: 'absolute',
            left: mid.x,
            top: mid.y + lOffY,
            zIndex: 3,
            transform: 'translate(-50%, -50%)',
            padding: `${Math.round(4 * unit)}px ${Math.round(14 * unit)}px`,
            borderRadius: Math.round(10 * unit),
            backgroundColor: withAlpha(theme.colors.bg, 0.9),
            fontFamily: fontStack(theme.fonts.heading),
            fontSize: Math.round(34 * unit),
            fontWeight: 800,
            lineHeight: 1.15,
            color: stroke,
            whiteSpace: 'nowrap',
            opacity: vis * clamp01(p * 1.6),
            pointerEvents: 'none',
          }}
        >
          {labelText}
        </div>
      ) : null}
    </>
  );
};

export type BoldStreamProps = {
  from: Point2D;
  to: Point2D;
  control?: Point2D;
  count?: number;
  /** 每秒完成整段路径的倍率，默认 0.42 */
  speed?: number;
  color?: string;
  blockWidth?: number;
  blockHeight?: number;
  startFrame?: number;
  untilFrame?: number;
  reverse?: boolean;
  labels?: string[];
  opacity?: number;
};

const buildQuadArcLut = (p0: Point2D, cp: Point2D, p1: Point2D, steps = 24): number[] => {
  const cum: number[] = [0];
  let prev = p0;
  for (let i = 1; i <= steps; i++) {
    const cur = evalQuadBezier(p0, cp, p1, i / steps);
    cum.push(cum[i - 1] + Math.hypot(cur.x - prev.x, cur.y - prev.y));
    prev = cur;
  }
  return cum;
};

/** 按目标弧长比例 u ∈ [0, 1] 反查二次贝塞尔等速参数 t */
export const arcLengthParamT = (p0: Point2D, cp: Point2D, p1: Point2D, u: number, lut?: number[]): number => {
  const table = lut ?? buildQuadArcLut(p0, cp, p1, 24);
  const steps = table.length - 1;
  const total = table[steps];
  if (total < 1e-6 || steps <= 0) {
    return clamp01(u);
  }
  const target = clamp01(u) * total;
  for (let i = 1; i <= steps; i++) {
    if (table[i] >= target) {
      const seg = table[i] - table[i - 1];
      const frac = seg > 1e-6 ? (target - table[i - 1]) / seg : 0;
      return (i - 1 + frac) / steps;
    }
  }
  return 1;
};

/** 大块状粗边数据流：80×58px 粗墨圆角数据块沿轨迹等速流动，高活跃度零眩晕 */
export const BoldStream: React.FC<BoldStreamProps> = ({
  from,
  to,
  control,
  count = 3,
  speed = 0.42,
  color,
  blockWidth,
  blockHeight,
  startFrame = 0,
  untilFrame,
  reverse = false,
  labels,
  opacity = 1,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { theme, unit } = useStage();
  const pal = editorialPalette(theme);
  if (!validPt(from) || !validPt(to)) {
    return null;
  }
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  if (dist < 0.5 || !Number.isFinite(dist)) {
    return null;
  }

  const inFade = clamp01((frame - startFrame) / 10);
  const outFade = untilFrame !== undefined ? clamp01((untilFrame - frame) / 10) : 1;
  const vis = inFade * outFade * clamp01(opacity);
  if (vis <= 0.005) {
    return null;
  }

  const bw = Math.round(blockWidth ?? 80 * unit);
  const bh = Math.round(blockHeight ?? 58 * unit);
  const strokeW = Math.max(2.5, Math.round(4 * unit));
  const sh = Math.round(4 * unit);
  const fill = color ?? theme.colors.accent;
  const fg = contrastOnHex(fill);
  const stripeFg = withAlpha(fg, 0.72);
  const effCount = Math.max(1, Math.min(10, count));
  const effSpeed = Math.max(0.05, speed);
  const elapsedSec = Math.max(0, (frame - startFrame) / Math.max(1, fps));
  const p0 = reverse ? to : from;
  const p1 = reverse ? from : to;
  const hasControl = validPt(control);
  const cp = hasControl ? control : curveControlPoint(p0, p1, 0);
  const arcLut = hasControl ? buildQuadArcLut(p0, cp, p1, 24) : null;
  const hasLabels = Array.isArray(labels) && labels.length > 0;

  return (
    <div data-vp-ignore="1" style={{ position: 'absolute', inset: 0, zIndex: 1, pointerEvents: 'none' }}>
      {Array.from({ length: effCount }, (_, idx) => {
        const u = (elapsedSec * effSpeed + idx / effCount) % 1;
        const edgeFade = clamp01(u * 7) * clamp01((1 - u) * 7);
        const t = arcLut ? arcLengthParamT(p0, cp, p1, u, arcLut) : u;
        const pos = evalQuadBezier(p0, cp, p1, t);
        const itemLabel = hasLabels ? labels[idx % labels.length] : undefined;
        return (
          <div
            key={idx}
            style={{
              position: 'absolute',
              left: Math.round(pos.x - bw / 2),
              top: Math.round(pos.y - bh / 2),
              width: bw,
              height: bh,
              borderRadius: Math.round(12 * unit),
              backgroundColor: fill,
              border: `${strokeW}px solid ${pal.ink}`,
              boxShadow: `${sh}px ${sh}px 0 ${pal.shadow}`,
              boxSizing: 'border-box',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: Math.round(6 * unit),
              opacity: vis * edgeFade,
            }}
          >
            {itemLabel ? (
              <span
                style={{
                  fontFamily: fontStack(theme.fonts.mono),
                  fontSize: Math.round(22 * unit),
                  fontWeight: 800,
                  lineHeight: 1,
                  color: fg,
                  whiteSpace: 'nowrap',
                }}
              >
                {itemLabel}
              </span>
            ) : (
              [0, 1, 2].map((s) => (
                <span
                  key={s}
                  style={{
                    width: Math.max(4, Math.round(5.5 * unit)),
                    height: Math.round(bh * 0.44),
                    borderRadius: 3,
                    backgroundColor: stripeFg,
                  }}
                />
              ))
            )}
          </div>
        );
      })}
    </div>
  );
};

// ---------- 6. <BigStamp> 大直径事件徽章（172px 粗墨圆环 + 手绘粗线符号） ----------

export type BigStampSymbol = 'check' | 'cross' | 'question' | 'plus' | 'equals' | 'eye' | 'lock' | 'key';

export type BigStampProps = {
  /** 中心坐标 X */
  x: number;
  /** 中心坐标 Y */
  y: number;
  size?: number;
  tone?: Exclude<EditorialTone, 'ink'>;
  symbol?: BigStampSymbol;
  icon?: string;
  label?: string;
  scale?: number;
  opacity?: number;
  dashed?: boolean;
  /** 版面检测槽位名（默认 'big-stamp'） */
  name?: string;
};

const StampSymbolSvg: React.FC<{ symbol: BigStampSymbol; color: string; size: number }> = ({
  symbol,
  color,
  size,
}) => {
  const sw = 3.2;
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={sw}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {symbol === 'check' ? <path d="M 4.5 12.5 L 9.5 17.5 L 19.5 6.5" /> : null}
      {symbol === 'cross' ? <path d="M 5.5 5.5 L 18.5 18.5 M 18.5 5.5 L 5.5 18.5" /> : null}
      {symbol === 'plus' ? <path d="M 12 4.5 V 19.5 M 4.5 12 H 19.5" /> : null}
      {symbol === 'equals' ? <path d="M 5 9 H 19 M 5 15 H 19" /> : null}
      {symbol === 'question' ? (
        <>
          <path d="M 8.5 8.5 C 8.5 5.8 10.2 4.5 12.2 4.5 C 14.5 4.5 16 5.9 16 8 C 16 10.2 13.5 10.9 12.3 12.2 C 11.9 12.7 11.8 13.4 11.8 14.2" />
          <circle cx="12" cy="18.6" r="1.4" fill={color} stroke="none" />
        </>
      ) : null}
      {symbol === 'eye' ? (
        <>
          <path d="M 2.5 12 C 5.2 6.8 8.6 5 12 5 C 15.4 5 18.8 6.8 21.5 12 C 18.8 17.2 15.4 19 12 19 C 8.6 19 5.2 17.2 2.5 12 Z" />
          <circle cx="12" cy="12" r="3.4" fill={color} stroke="none" />
        </>
      ) : null}
      {symbol === 'lock' ? (
        <>
          <path d="M 7.5 11 V 7.5 A 4.5 4.5 0 0 1 16.5 7.5 V 11" />
          <rect x="4.5" y="11" width="15" height="9.5" rx="2.5" />
          <circle cx="12" cy="15.7" r="1.3" fill={color} stroke="none" />
        </>
      ) : null}
      {symbol === 'key' ? (
        <>
          <circle cx="8" cy="12" r="4.2" />
          <path d="M 12.2 12 H 20.5 M 17.5 12 V 15.5 M 20.2 12 V 14.8" />
        </>
      ) : null}
    </svg>
  );
};

/** 大直径事件徽章：默认 172px 直径、6px 粗墨圆环 + 硬阴影 + 手绘粗线大符号或 88px 图标 */
export const BigStamp: React.FC<BigStampProps> = ({
  x,
  y,
  size,
  tone = 'accent',
  symbol,
  icon,
  label,
  scale = 1,
  opacity = 1,
  dashed = false,
  name,
}) => {
  const { safeRect, theme, unit } = useStage();
  const pal = editorialPalette(theme);
  const colors = editorialToneColors(theme, tone);
  const d = Math.round(size ?? 172 * unit);
  const bw = Math.max(3.5, Math.round(6 * unit));
  const sh = Math.round(8 * unit);
  const labelText = label?.trim() ?? '';
  const boxName = name ?? 'big-stamp';
  const labelFs = Math.round(30 * unit);
  const labelSt = { family: fontStack(theme.fonts.heading), weight: 800, lineHeight: 1.15 };
  const labelLineH = Math.ceil(labelFs * labelSt.lineHeight);
  const pillPadY = Math.round(4 * unit);
  const pillPadX = Math.round(14 * unit);
  const pillBw = Math.max(2, Math.round(3 * unit));
  const pillSh = Math.round(3 * unit);
  const labelBoxW = labelText ? Math.ceil(textWidth(labelText, labelFs, labelSt) + 2 * pillPadX + 2 * pillBw + 6) : 0;
  const labelBoxH = labelText ? labelLineH + 2 * pillPadY + 2 * pillBw : 0;
  const labelGapY = Math.round(12 * unit);
  const extraBottom = labelText ? sh + labelGapY + labelBoxH + pillSh : sh;
  const effHalfW = Math.max(d / 2, labelBoxW / 2);
  const shadowRight = labelBoxW > d ? pillSh : sh;
  const { cx, cy } = clampCenterInRect(x, y, safeRect, effHalfW, d / 2, shadowRight, extraBottom);
  const left = Math.round(cx - d / 2);
  const top = Math.round(cy - d / 2);

  return (
    <>
      <div
        data-vp-box={boxName}
        data-vp-layer="overlay"
        data-vp-anim={scale !== 1 ? '1' : undefined}
        style={{
          position: 'absolute',
          left,
          top,
          width: d,
          height: d,
          zIndex: 5,
          opacity: clamp01(opacity),
          transform: scale !== 1 ? `scale(${scale.toFixed(4)})` : undefined,
          transformOrigin: '50% 50%',
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: '50%',
            backgroundColor: colors.bg,
            border: `${bw}px ${dashed ? 'dashed' : 'solid'} ${pal.ink}`,
            boxShadow: `${sh}px ${sh}px 0 ${pal.shadow}`,
            boxSizing: 'border-box',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {icon ? (
            <AssetIcon src={icon} size={Math.round(d * 0.51)} color={colors.fg} tint />
          ) : symbol ? (
            <StampSymbolSvg symbol={symbol} color={colors.fg} size={Math.round(d * 0.5)} />
          ) : null}
        </div>
      </div>
      {labelText ? (
        <div
          data-vp-box={`${boxName}-label`}
          data-vp-layer="overlay"
          style={{
            position: 'absolute',
            left: Math.round(cx - labelBoxW / 2),
            top: top + d + sh + labelGapY,
            width: labelBoxW,
            height: labelBoxH,
            zIndex: 5,
            borderRadius: Math.round(10 * unit),
            backgroundColor: pal.paper,
            border: `${pillBw}px solid ${pal.ink}`,
            boxShadow: `${pillSh}px ${pillSh}px 0 ${pal.shadow}`,
            boxSizing: 'border-box',
            padding: `${pillPadY}px ${pillPadX}px`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: clamp01(opacity),
            fontFamily: labelSt.family,
            fontSize: labelFs,
            fontWeight: 800,
            lineHeight: 1,
            color: pal.text,
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
          }}
        >
          {labelText}
        </div>
      ) : null}
    </>
  );
};
