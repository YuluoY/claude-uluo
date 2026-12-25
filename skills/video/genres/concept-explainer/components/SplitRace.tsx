import React from 'react';
import { spring } from 'remotion';
import {
  AssetIcon,
  Box,
  bodyStyle,
  cardPadding,
  ease,
  editorialPalette,
  fontStack,
  headingStyle,
  KineticText,
  reserve,
  splitH,
  splitV,
  Stage,
  TextBlock,
  useShotOptional,
  useStage,
  useTextFitGroup,
  withAlpha,
} from '../../engine';
import type { Rect, SceneProps } from '../../engine';

export type RaceLayerTone = 'neutral' | 'accent' | 'warn' | 'ok';

export type RaceLayer = {
  label: string;
  tone?: RaceLayerTone;
};

export type RaceSide = {
  label: string;
  icon?: string;
  /** 跑完本侧所需秒数（内部钳位 >= 0.2 防零分母；省略时进入定性模式不显示假百分比） */
  durationSec?: number;
  /** 目标完成百分比 0..100（设定 winner 时非胜出方缺省收敛至 38） */
  targetPct?: number;
  finishLabel?: string;
  runningLabel?: string;
  layers?: RaceLayer[];
};

export type SplitRaceProps = {
  headline?: string;
  left: RaceSide;
  right: RaceSide;
  winner?: 'left' | 'right' | 'none';
  at?: string;
};

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const safeDurationSec = (d?: number): number => Math.max(0.2, Number.isFinite(d) ? (d as number) : 2.4);

const Body: React.FC<{ props: SplitRaceProps }> = ({ props }) => {
  const { width, height, safeRect, frame, fps, durationInFrames, theme, unit } = useStage();
  const shot = useShotOptional();
  const pal = editorialPalette(theme);
  const portrait = height > width;
  const g = Math.round(theme.space * unit);
  const hs = { ...headingStyle(theme), weight: Math.max(800, theme.fonts.headingWeight) };
  const bs = bodyStyle(theme, 700);

  const headline = props.headline?.trim() ?? '';
  let main = safeRect;
  let headRect: Rect | null = null;
  if (headline) {
    const hH = Math.round(86 * unit);
    const [next, top] = reserve(safeRect, hH, g * 0.6, 'top');
    main = next;
    headRect = top;
  }

  const cardShadow = Math.round(10 * unit);
  const cardBorderW = Math.max(3.5, Math.round(5 * unit));
  const topBandH = Math.round(14 * unit);
  const usableMain: Rect = {
    x: main.x,
    y: main.y,
    w: Math.max(1, main.w - cardShadow),
    h: Math.max(1, main.h - cardShadow),
  };

  const [rawLeft, rawRight] = portrait ? splitV(usableMain, [1, 1], g * 1.15) : splitH(usableMain, [1, 1], g * 1.6);
  const pad = Math.round(cardPadding(theme, unit) * 0.95);
  const innerW = Math.max(1, rawLeft.w - 2 * pad - 2 * cardBorderW);
  const maxInnerH = Math.max(1, rawLeft.h - topBandH - 2 * pad - 2 * cardBorderW);

  const startFrame = props.at && shot?.cues[props.at] !== undefined ? shot.cues[props.at] : Math.round(fps * 0.3);
  const elapsedSec = Math.max(0, (frame - startFrame) / Math.max(1, fps));

  const leftLayers = Array.isArray(props.left.layers) ? props.left.layers : [];
  const rightLayers = Array.isArray(props.right.layers) ? props.right.layers : [];
  const hasAnyLayers = leftLayers.length > 0 || rightLayers.length > 0;
  const maxLayers = Math.max(1, leftLayers.length, rightLayers.length);

  const iconSize = Math.round(64 * unit);
  const iconGap = Math.round(16 * unit);
  const statusReserveW = Math.round(175 * unit);

  const titleFits = useTextFitGroup(
    [props.left, props.right].map((s) => ({
      text: s.label || '',
      width: Math.max(1, innerW - (s.icon ? iconSize + iconGap : 0) - statusReserveW - 12 * unit),
      height: Math.max(1, Math.round(56 * unit)),
      maxLines: 1,
    })),
    { style: hs, max: Math.round(40 * unit), min: Math.round(28 * unit) },
  );

  const topRowH = Math.max(iconSize, titleFits[0].height, titleFits[1].height);
  const metricH = Math.round((portrait ? 60 : 76) * unit);
  const barH = Math.max(22, Math.round(26 * unit));
  const sectionGap = Math.round(g * 0.65);
  const layerGap = Math.round(12 * unit);
  const layersAvailH = Math.max(1, maxInnerH - topRowH - sectionGap - metricH - Math.round(14 * unit) - barH - (hasAnyLayers ? sectionGap : 0));
  const layerH = Math.min(
    Math.round(66 * unit),
    Math.max(Math.round(42 * unit), Math.floor((layersAvailH - layerGap * (maxLayers - 1)) / maxLayers)),
  );

  // 按实际内容紧凑收紧卡片高度并垂直居中，大幅消灭底部多余留白
  const layersBlockH = hasAnyLayers ? sectionGap + maxLayers * layerH + (maxLayers - 1) * layerGap : 0;
  const needCardH =
    topBandH + 2 * cardBorderW + 2 * pad + topRowH + sectionGap + metricH + Math.round(14 * unit) + barH + layersBlockH + Math.round(8 * unit);
  const cardH = Math.min(rawLeft.h, Math.max(needCardH, Math.round((portrait ? 260 : 320) * unit)));
  const blockH = portrait ? 2 * cardH + g * 1.15 : cardH;
  const topOffset = usableMain.y + Math.max(0, (usableMain.h - blockH) * 0.42);
  const leftRect: Rect = { x: rawLeft.x, y: topOffset, w: rawLeft.w, h: cardH };
  const rightRect: Rect = portrait
    ? { x: rawRight.x, y: topOffset + cardH + g * 1.15, w: rawRight.w, h: cardH }
    : { x: rawRight.x, y: topOffset, w: rawRight.w, h: cardH };
  const innerH = Math.max(1, cardH - topBandH - 2 * cardBorderW - 2 * pad);

  const allLayerTexts = [...leftLayers, ...rightLayers].map((l) => l.label);
  const layerFits = useTextFitGroup(
    allLayerTexts.length > 0
      ? allLayerTexts.map((text) => ({
          text,
          width: Math.max(1, innerW - Math.round(36 * unit)),
          height: Math.max(1, layerH - Math.round(10 * unit)),
          maxLines: 1,
        }))
      : [{ text: '', width: innerW, height: layerH, maxLines: 1 }],
    { style: bs, max: Math.round(28 * unit), min: Math.round(20 * unit) },
  );
  const leftLayerFits = layerFits.slice(0, leftLayers.length);
  const rightLayerFits = layerFits.slice(leftLayers.length);

  const layerColor = (tone?: RaceLayerTone): string => {
    switch (tone) {
      case 'ok':
        return theme.colors.success;
      case 'warn':
        return '#FFCA43';
      case 'accent':
        return theme.colors.accent;
      default:
        return pal.surfaceAlt;
    }
  };

  const renderSide = (
    sideKey: 'left' | 'right',
    side: RaceSide,
    rect: Rect,
    titleFit: (typeof titleFits)[number],
    layers: RaceLayer[],
    lFits: typeof leftLayerFits,
    accentBase: string,
  ) => {
    const hasExplicitDuration = side.durationSec !== undefined && Number.isFinite(side.durationSec);
    const hasWinner = props.winner === 'left' || props.winner === 'right';
    const isWinner = props.winner === sideKey;
    const isLoser = hasWinner && !isWinner;
    const defaultDur = Math.max(1.2, (durationInFrames / Math.max(1, fps)) * (isWinner ? 0.62 : 0.86));
    const dur = hasExplicitDuration ? safeDurationSec(side.durationSec) : defaultDur;
    const defaultTargetPct = isLoser ? 38 : 100;
    const targetPct = clamp(
      Number.isFinite(side.targetPct) ? (side.targetPct as number) : defaultTargetPct,
      0,
      100,
    );
    const rawFrac = clamp(elapsedSec / dur, 0, 1);
    const easedFrac = 0.5 * rawFrac + 0.5 * ease(theme, rawFrac);
    const pct = easedFrac * targetPct;
    const finished = rawFrac >= 1;
    const winnerActive = isWinner && finished;
    const finishFrame = startFrame + Math.round(dur * fps);
    const winSp = winnerActive
      ? spring({ frame: Math.max(0, frame - finishFrame), fps, config: { damping: 12, stiffness: 220, mass: 0.7 } })
      : 0;
    const sweepProgress = winnerActive ? clamp((frame - finishFrame) / 22, 0, 1) : 0;

    const accent = winnerActive ? theme.colors.success : accentBase;
    const statusText = finished ? side.finishLabel ?? (isWinner ? '胜出' : '完成') : side.runningLabel ?? '运行中';
    const qualitativeHeadline = finished
      ? side.finishLabel ?? (isWinner ? '率先完成' : '已完成')
      : side.runningLabel ?? '推进中';
    const shownSec = Math.min(elapsedSec, dur).toFixed(2);
    const enterSp = spring({
      frame: Math.max(0, frame - (sideKey === 'left' ? 0 : 4)),
      fps,
      config: { damping: 16, stiffness: 200, mass: 0.75 },
    });

    const titleX = side.icon ? iconSize + iconGap : 0;
    const titleW = Math.max(1, innerW - titleX - statusReserveW - 12 * unit);
    const metricY = topRowH + sectionGap;
    const barY = metricY + metricH + Math.round(12 * unit);
    const layersY = barY + barH + sectionGap;

    return (
      <Box
        rect={rect}
        name={sideKey}
        style={{
          borderRadius: Math.round(Math.max(14, theme.radius) * unit),
          backgroundColor: pal.paper,
          border: `${cardBorderW}px solid ${pal.ink}`,
          boxShadow: `${cardShadow}px ${cardShadow}px 0 ${pal.shadow}`,
          boxSizing: 'border-box',
          overflow: 'hidden',
          opacity: Math.min(1, enterSp * 1.4),
        }}
      >
        {/* 顶部 14px 高饱和粗色带 */}
        <div
          data-vp-ignore="1"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 0,
            height: topBandH,
            backgroundColor: accent,
            borderBottom: `${Math.max(3, Math.round(4 * unit))}px solid ${pal.ink}`,
            boxSizing: 'border-box',
          }}
        />

        {/* 胜出瞬间克制扫光 */}
        {winnerActive && sweepProgress > 0 && sweepProgress < 1 ? (
          <div
            data-vp-ignore="1"
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              background: `linear-gradient(110deg, transparent ${Math.round(sweepProgress * 110 - 25)}%, ${withAlpha(theme.colors.success, 0.16)} ${Math.round(sweepProgress * 110)}%, transparent ${Math.round(sweepProgress * 110 + 25)}%)`,
            }}
          />
        ) : null}

        <div
          data-vp-anim="1"
          style={{
            position: 'absolute',
            left: pad,
            right: pad,
            top: topBandH + pad,
            bottom: pad,
            transform: `translateY(${((1 - enterSp) * 14 * unit).toFixed(2)}px)`,
          }}
        >
          {/* 顶行：64px 大图标 + 40px 粗体标题 + 粗边状态徽标 */}
          {side.icon ? (
            <AssetIcon
              src={side.icon}
              size={iconSize}
              color={accent}
              framed
              style={{ position: 'absolute', left: 0, top: (topRowH - iconSize) / 2 }}
            />
          ) : null}
          <TextBlock
            fit={titleFit}
            text={side.label || ''}
            style={hs}
            rect={{ x: titleX, y: (topRowH - titleFit.height) / 2, w: titleW, h: titleFit.height }}
            color={pal.text}
          />
          <div
            data-vp-ignore="1"
            style={{
              position: 'absolute',
              right: 0,
              top: (topRowH - Math.round(42 * unit)) / 2,
              height: Math.round(42 * unit),
              padding: `0 ${Math.round(16 * unit)}px`,
              borderRadius: Math.round(12 * unit),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: winnerActive ? theme.colors.success : pal.surfaceAlt,
              border: `${Math.max(2.5, Math.round(3.5 * unit))}px solid ${pal.ink}`,
              boxShadow: `${Math.round(4 * unit)}px ${Math.round(4 * unit)}px 0 ${pal.shadow}`,
              color: winnerActive ? (theme.dark ? '#0B1020' : '#FFFFFF') : pal.text,
              fontFamily: fontStack(theme.fonts.heading),
              fontSize: Math.round(Math.max(18 * unit, theme.type.small * unit * 0.92)),
              fontWeight: 800,
              whiteSpace: 'nowrap',
              transform: winnerActive ? `scale(${(0.92 + 0.1 * winSp).toFixed(3)})` : undefined,
            }}
          >
            {statusText}
          </div>

          {/* 中段：显式 durationSec 展示滚动秒数与百分比；定性模式仅展示定性状态词（零假 %） */}
          <div
            data-vp-ignore="1"
            style={{
              position: 'absolute',
              left: 0,
              top: metricY,
              width: innerW,
              height: metricH,
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
            }}
          >
            {hasExplicitDuration ? (
              <>
                <span
                  style={{
                    fontFamily: fontStack(theme.fonts.mono),
                    fontSize: Math.round((portrait ? 48 : 64) * unit),
                    fontWeight: 800,
                    fontVariantNumeric: 'tabular-nums',
                    lineHeight: 1,
                    color: winnerActive ? theme.colors.success : pal.text,
                  }}
                >
                  {shownSec}
                  <span style={{ fontSize: '0.45em', marginLeft: 4 * unit, color: pal.textMuted }}>s</span>
                </span>
                <span
                  style={{
                    fontFamily: fontStack(theme.fonts.mono),
                    fontSize: Math.round((portrait ? 28 : 34) * unit),
                    fontWeight: 800,
                    fontVariantNumeric: 'tabular-nums',
                    color: accent,
                  }}
                >
                  {Math.round(pct)}%
                </span>
              </>
            ) : (
              <span
                style={{
                  fontFamily: fontStack(theme.fonts.heading),
                  fontSize: Math.round((portrait ? 34 : 44) * unit),
                  fontWeight: 800,
                  lineHeight: 1.1,
                  color: winnerActive ? theme.colors.success : pal.text,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {qualitativeHeadline}
              </span>
            )}
          </div>

          {/* 26px 高粗边硬阴影进度条 */}
          <div
            data-vp-ignore="1"
            style={{
              position: 'absolute',
              left: 0,
              top: barY,
              width: innerW - Math.round(5 * unit),
              height: barH,
              borderRadius: Math.round(10 * unit),
              backgroundColor: pal.surfaceAlt,
              border: `${Math.max(3, Math.round(4 * unit))}px solid ${pal.ink}`,
              boxShadow: `${Math.round(5 * unit)}px ${Math.round(5 * unit)}px 0 ${pal.shadow}`,
              overflow: 'hidden',
              boxSizing: 'border-box',
            }}
          >
            <div
              style={{
                width: `${pct.toFixed(2)}%`,
                height: '100%',
                backgroundColor: accent,
                borderRight: pct > 2 && pct < 99 ? `${Math.max(2.5, Math.round(3.5 * unit))}px solid ${pal.ink}` : undefined,
                boxSizing: 'border-box',
              }}
            />
          </div>

          {/* 下段：28px 粗体粗边硬阴影架构分层块 */}
          {layers.map((layer, idx) => {
            const threshold = (idx + 0.35) / Math.max(1, layers.length);
            const layerFrame = startFrame + Math.round(dur * threshold * fps);
            const active = frame >= layerFrame;
            const lsp = active
              ? spring({ frame: frame - layerFrame, fps, config: { damping: 14, stiffness: 220, mass: 0.7 } })
              : 0;
            const lc = layerColor(layer.tone);
            const ly = layersY + idx * (layerH + layerGap);
            const lf = lFits[idx];
            if (ly + layerH > innerH + 2) {
              return null;
            }
            const layerBorder = Math.max(2.5, Math.round(3.5 * unit));
            const layerSh = Math.round(4 * unit);
            const activeBg =
              !layer.tone || layer.tone === 'neutral'
                ? pal.surfaceAlt
                : withAlpha(lc, theme.dark ? 0.28 : 0.22);
            return (
              <div
                key={idx}
                data-vp-anim="1"
                style={{
                  position: 'absolute',
                  left: 0,
                  top: ly,
                  width: innerW - layerSh,
                  height: layerH,
                  borderRadius: Math.round(10 * unit),
                  backgroundColor: active ? activeBg : withAlpha(pal.surfaceAlt, 0.5),
                  border: active
                    ? `${layerBorder}px solid ${pal.ink}`
                    : `${Math.max(2, Math.round(2.5 * unit))}px dashed ${withAlpha(pal.ink, 0.45)}`,
                  boxShadow: active ? `${layerSh}px ${layerSh}px 0 ${pal.shadow}` : undefined,
                  boxSizing: 'border-box',
                  opacity: 0.56 + 0.44 * Math.min(1, lsp),
                  transform: `translateY(${((1 - lsp) * 8 * unit).toFixed(2)}px)`,
                }}
              >
                <TextBlock
                  fit={lf}
                  text={layer.label}
                  style={bs}
                  rect={{ x: Math.round(18 * unit), y: 0, w: Math.max(1, innerW - layerSh - Math.round(36 * unit)), h: layerH - 2 * layerBorder }}
                  valign="center"
                  color={active ? pal.text : pal.textMuted}
                />
              </div>
            );
          })}
        </div>
      </Box>
    );
  };

  return (
    <>
      {headRect ? (
        <KineticText
          text={headline}
          rect={headRect}
          align="left"
          valign="center"
          maxFontSize={Math.round(70 * unit)}
          minFontSize={Math.round(48 * unit)}
          maxLines={1}
          name="headline"
        />
      ) : null}
      {renderSide('left', props.left, leftRect, titleFits[0], leftLayers, leftLayerFits, theme.colors.accent)}
      {renderSide('right', props.right, rightRect, titleFits[1], rightLayers, rightLayerFits, '#C4521D')}
    </>
  );
};

/** 实时分屏竞速与架构层动态拼装（粗线刊物级）：5px 粗墨硬阴影竞技卡 + 26px 粗边进度条 + 28px 粗体分层堆叠 */
export const SplitRace: React.FC<SceneProps<SplitRaceProps>> = ({ props }) => {
  if (!props.left || !props.right) {
    throw new Error('SplitRace：需要同时提供 left 与 right 配置');
  }
  return (
    <Stage background="theme">
      <Body props={props} />
    </Stage>
  );
};
