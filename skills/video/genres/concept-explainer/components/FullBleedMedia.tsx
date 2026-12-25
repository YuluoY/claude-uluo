import React from 'react';
import { Img, Loop, OffthreadVideo, spring, staticFile } from 'remotion';
import {
  Box,
  bodyStyle,
  CameraRig,
  HighlighterWipe,
  KineticText,
  labelSize,
  labelStyle,
  Stage,
  TextBlock,
  useShotOptional,
  useStage,
  useTextFit,
  useVideoDurationFrames,
  withAlpha,
} from '../../engine';
import type { Rect, SceneProps } from '../../engine';
import { requireText } from './common';

export type KenBurnsConfig = {
  fromScale?: number;
  toScale?: number;
  panX?: number;
  panY?: number;
};

export type FullBleedHighlight = {
  /** 归一化画布坐标 0..1 */
  x: number;
  y: number;
  w: number;
  h: number;
  style?: 'box' | 'circle' | 'marker';
  label?: string;
  at?: string;
};

export type FullBleedMediaProps = {
  file: string;
  /** 冲击短钩子（建议 ≤12 字，严禁长段落） */
  headline?: string;
  tag?: string;
  fit?: 'cover' | 'contain';
  kenBurns?: boolean | KenBurnsConfig;
  highlight?: FullBleedHighlight;
  loop?: boolean;
};

const VIDEO_EXT_RE = /\.(mp4|webm|mov)(\?.*)?$/i;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

const Body: React.FC<{ props: FullBleedMediaProps }> = ({ props }) => {
  const { width, height, safeRect, frame, fps, durationInFrames, theme, unit } = useStage();
  const shot = useShotOptional();
  const file = requireText(props.file, 'file', 'FullBleedMedia');
  const fit = props.fit ?? 'cover';
  const shouldLoop = props.loop ?? true;
  const isVideo = VIDEO_EXT_RE.test(file.trim());
  const url = staticFile(file);
  const clipFrames = useVideoDurationFrames(url, isVideo && shouldLoop, fps, Math.max(1, durationInFrames));

  // Ken Burns 推拉参数：配合 CameraRig 居中锚点（50% 50%）极克制微推，平稳不晕
  const kb: KenBurnsConfig =
    props.kenBurns === true
      ? { fromScale: 1, toScale: fit === 'cover' ? 1.035 : 1.02, panX: 0, panY: 0 }
      : props.kenBurns && typeof props.kenBurns === 'object'
        ? props.kenBurns
        : { fromScale: 1, toScale: 1, panX: 0, panY: 0 };
  const fromScale = Math.max(1, kb.fromScale ?? 1);
  const toScale = Math.max(1, kb.toScale ?? fromScale);
  const panX = Number.isFinite(kb.panX) ? (kb.panX as number) : 0;
  const panY = Number.isFinite(kb.panY) ? (kb.panY as number) : 0;
  const fromX = 0;
  const fromY = 0;
  // cover 模式下按放大余量钳位平移量，确保任意中间帧与终帧都不露出黑边
  const maxPanX = Math.max(0, ((toScale - 1) * width) / 2);
  const maxPanY = Math.max(0, ((toScale - 1) * height) / 2);
  const toX = fit === 'cover' ? clamp(panX, -maxPanX, maxPanX) : panX;
  const toY = fit === 'cover' ? clamp(panY, -maxPanY, maxPanY) : panY;

  const videoEl = (
    <OffthreadVideo
      src={url}
      muted
      volume={0}
      style={{ width: '100%', height: '100%', objectFit: fit }}
    />
  );

  // 局部高亮区域（归一化钳位防越界）
  const hl = props.highlight;
  const hlStartFrame = hl?.at && shot?.cues[hl.at] !== undefined ? shot.cues[hl.at] : Math.round(durationInFrames * 0.22);
  const hlRect: Rect | null = hl
    ? (() => {
        const nx = clamp(Number.isFinite(hl.x) ? hl.x : 0.25, 0.02, 0.92);
        const ny = clamp(Number.isFinite(hl.y) ? hl.y : 0.25, 0.02, 0.92);
        const nw = clamp(Number.isFinite(hl.w) ? hl.w : 0.3, 0.04, 1 - nx - 0.02);
        const nh = clamp(Number.isFinite(hl.h) ? hl.h : 0.2, 0.04, 1 - ny - 0.02);
        return { x: nx * width, y: ny * height, w: nw * width, h: nh * height };
      })()
    : null;

  const hlLabel = hl?.label?.trim() ?? '';
  const bs = bodyStyle(theme, 700);
  const hlPadX = Math.round(16 * unit);
  const hlPadY = Math.round(9 * unit);
  const hlLabelFit = useTextFit({
    text: hlLabel,
    width: Math.max(1, Math.min(safeRect.w * 0.48, 420 * unit) - 2 * hlPadX),
    height: Math.max(1, theme.type.body * unit * 2.2),
    style: bs,
    max: theme.type.small * unit * 1.12,
    min: theme.type.small * unit * 0.78,
    maxLines: 2,
  });
  const hlLabelW = hlLabel ? Math.min(safeRect.w * 0.55, Math.ceil(hlLabelFit.width + 2 * hlPadX + 4)) : 0;
  const hlLabelH = hlLabel ? Math.ceil(hlLabelFit.height + 2 * hlPadY) : 0;
  const hlLabelRect: Rect | null =
    hlRect && hlLabel
      ? (() => {
          const preferAbove = hlRect.y - hlLabelH - 12 * unit >= safeRect.y;
          const rawY = preferAbove ? hlRect.y - hlLabelH - 12 * unit : hlRect.y + hlRect.h + 12 * unit;
          const y = clamp(rawY, safeRect.y, safeRect.y + safeRect.h - hlLabelH);
          const x = clamp(hlRect.x, safeRect.x, safeRect.x + safeRect.w - hlLabelW);
          return { x, y, w: hlLabelW, h: hlLabelH };
        })()
      : null;

  // 短钩子文案区（若高亮区压在左下角，则自动挪到左上角避让）
  const tag = props.tag?.trim() ?? '';
  const headline = props.headline?.trim() ?? '';
  const hasCopy = Boolean(tag || headline);
  const placeTop = Boolean(hl && hl.y > 0.52 && hl.x < 0.48);

  const ts = labelStyle(theme);
  const tagFs = labelSize(theme, unit, 0.85);
  const tagPadX = Math.round(16 * unit);
  const tagPadY = Math.round(7 * unit);
  const copyMaxW = Math.min(safeRect.w * 0.78, 920 * unit);
  const tagFit = useTextFit({
    text: tag,
    width: Math.max(1, copyMaxW - 2 * tagPadX),
    height: Math.max(1, tagFs * 1.4),
    style: ts,
    max: tagFs,
    min: Math.min(tagFs, 12 * unit),
    maxLines: 1,
  });
  const tagW = tag ? Math.min(copyMaxW, Math.ceil(tagFit.width + 2 * tagPadX + 4)) : 0;
  const tagH = tag ? Math.ceil(tagFit.height + 2 * tagPadY) : 0;
  const headH = headline ? Math.min(safeRect.h * 0.24, Math.round(theme.type.h1 * unit * 1.5)) : 0;
  const copyGap = tag && headline ? Math.round(14 * unit) : 0;
  const totalCopyH = tagH + copyGap + headH;
  const copyY = placeTop ? safeRect.y : safeRect.y + safeRect.h - totalCopyH;
  const tagRect: Rect | null = tag ? { x: safeRect.x, y: copyY, w: tagW, h: tagH } : null;
  const headRect: Rect | null = headline ? { x: safeRect.x, y: copyY + tagH + copyGap, w: copyMaxW, h: headH } : null;

  const tagSp = spring({ frame, fps, config: { damping: 16, stiffness: 200, mass: 0.7 } });
  const hlLabelSp = spring({ frame: Math.max(0, frame - hlStartFrame - 6), fps, config: { damping: 15, stiffness: 210, mass: 0.7 } });

  return (
    <>
      {/* 全画幅无边框铺底媒体（canvas + bg 层，不误报与全局叠加层的碰撞） */}
      <div
        data-vp-box="media"
        data-vp-region="canvas"
        data-vp-layer="bg"
        style={{ position: 'absolute', inset: 0, overflow: 'hidden', backgroundColor: '#070B14' }}
      >
        <CameraRig fromScale={fromScale} toScale={toScale} fromX={fromX} toX={toX} fromY={fromY} toY={toY}>
          {isVideo ? (
            shouldLoop ? (
              clipFrames !== null ? (
                <Loop durationInFrames={clipFrames}>{videoEl}</Loop>
              ) : null
            ) : (
              videoEl
            )
          ) : (
            <Img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: fit, display: 'block' }} />
          )}
        </CameraRig>
      </div>

      {/* 柔和局部暗幕保护白字高可读性 */}
      {hasCopy ? (
        <div
          data-vp-ignore="1"
          data-vp-layer="bg"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: placeTop ? 0 : undefined,
            bottom: placeTop ? undefined : 0,
            height: height * 0.46,
            background: placeTop
              ? 'linear-gradient(to bottom, rgba(7, 11, 20, 0.78) 0%, rgba(7, 11, 20, 0.36) 58%, rgba(7, 11, 20, 0) 100%)'
              : 'linear-gradient(to top, rgba(7, 11, 20, 0.84) 0%, rgba(7, 11, 20, 0.42) 55%, rgba(7, 11, 20, 0) 100%)',
            pointerEvents: 'none',
          }}
        />
      ) : null}

      {/* 局部聚焦高亮 */}
      {hlRect ? (
        <HighlighterWipe
          rect={hlRect}
          startFrame={hlStartFrame}
          durationFrames={16}
          variant={hl?.style ?? 'box'}
          color="#FFD54A"
          blendMode={hl?.style === 'marker' ? 'screen' : undefined}
        />
      ) : null}

      {hlLabelRect && frame >= hlStartFrame + 4 ? (
        <Box
          rect={hlLabelRect}
          name="highlight-label"
          overlay
          style={{
            borderRadius: Math.round(10 * unit),
            backgroundColor: 'rgba(10, 14, 26, 0.86)',
            border: `${Math.max(1, 1.5 * unit)}px solid rgba(255, 213, 74, 0.72)`,
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
            boxSizing: 'border-box',
            opacity: Math.min(1, hlLabelSp * 1.4),
          }}
        >
          <div data-vp-anim="1" style={{ position: 'absolute', inset: 0, transform: `translateY(${((1 - hlLabelSp) * 10 * unit).toFixed(2)}px)` }}>
            <TextBlock
              fit={hlLabelFit}
              text={hlLabel}
              style={bs}
              rect={{ x: 0, y: 0, w: Math.max(1, hlLabelRect.w - 4), h: Math.max(1, hlLabelRect.h - 4) }}
              align="center"
              valign="center"
              color="#FFFFFF"
            />
          </div>
        </Box>
      ) : null}

      {/* 前景冲击短钩子与极简角标（严格落在 safeRect 内） */}
      {tagRect ? (
        <Box
          rect={tagRect}
          name="tag"
          overlay
          style={{
            borderRadius: 999,
            backgroundColor: 'rgba(10, 14, 26, 0.72)',
            border: `${Math.max(1, 1.2 * unit)}px solid ${withAlpha('#FFFFFF', 0.24)}`,
            boxSizing: 'border-box',
            opacity: Math.min(1, tagSp * 1.4),
          }}
        >
          <TextBlock
            fit={tagFit}
            text={tag}
            style={ts}
            rect={{ x: 0, y: 0, w: Math.max(1, tagRect.w - 3), h: Math.max(1, tagRect.h - 3) }}
            align="center"
            valign="center"
            color="#FFD54A"
          />
        </Box>
      ) : null}

      {headRect ? (
        <KineticText
          text={headline}
          rect={headRect}
          startFrame={3}
          color="#FFFFFF"
          align="left"
          valign={placeTop ? 'top' : 'bottom'}
          maxFontSize={theme.type.h1 * unit * 0.92}
          minFontSize={theme.type.h3 * unit * 0.85}
          maxLines={2}
          name="headline"
          overlay
          style={{ textShadow: '0 4px 20px rgba(0, 0, 0, 0.65)' }}
        />
      ) : null}
    </>
  );
};

/** 全画幅实拍/照片/截图/热梗/静音动图：满屏铺底 + Ken Burns 推拉 + 局部聚焦高亮 + 短钩子浮层 */
export const FullBleedMedia: React.FC<SceneProps<FullBleedMediaProps>> = ({ props }) => (
  <Stage background="dark">
    <Body props={props} />
  </Stage>
);
