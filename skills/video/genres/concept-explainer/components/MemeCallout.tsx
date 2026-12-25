import React from 'react';
import { Img, Loop, OffthreadVideo, staticFile, useVideoConfig } from 'remotion';
import {
  Box,
  bodyStyle,
  headingStyle,
  labelSize,
  labelStyle,
  reserve,
  Rule,
  Slide,
  splitH,
  splitV,
  TextBlock,
  useRevealProgress,
  useShotOptional,
  useSlide,
  useTextFit,
  useVideoDurationFrames,
  withAlpha,
} from '../../engine';
import type { Rect, SceneProps } from '../../engine';
import { requireText } from './common';

export type MemeCalloutProps = {
  /** 相对 public/ 的图片或静音动图视频路径（.png/.jpg/.webp/.mp4/.webm/.mov） */
  file: string;
  headline?: string;
  tag?: string;
  caption?: string;
  fit?: 'contain' | 'cover';
  layout?: 'center' | 'split';
  /** 视频文件是否循环播放（默认 true） */
  loop?: boolean;
};

const VIDEO_EXT_RE = /\.(mp4|webm|mov)(\?.*)?$/i;

const MediaFrame: React.FC<{
  rect: Rect;
  file: string;
  fit: 'contain' | 'cover';
  loop: boolean;
  reveal: number;
  motion: 'pop' | 'right' | 'up';
}> = ({ rect, file, fit, loop, reveal, motion }) => {
  const { theme, unit } = useSlide();
  const { fps } = useVideoConfig();
  const shot = useShotOptional();
  const isVideo = VIDEO_EXT_RE.test(file.trim());
  const url = staticFile(file);
  const fallbackFrames = Math.max(1, shot?.durationInFrames ?? fps);
  const clipFrames = useVideoDurationFrames(url, isVideo && loop, fps, fallbackFrames);
  const borderW = Math.max(1, 1.5 * unit);

  const videoEl = (
    <OffthreadVideo
      src={url}
      muted
      volume={0}
      style={{ width: '100%', height: '100%', objectFit: fit }}
    />
  );

  return (
    <Box
      rect={rect}
      name="media"
      reveal={reveal}
      motion={motion}
      style={{
        borderRadius: theme.radius * unit,
        overflow: 'hidden',
        backgroundColor: theme.colors.surface,
        border: `${borderW}px solid ${theme.colors.border}`,
        boxShadow: theme.card.shadow,
        boxSizing: 'border-box',
      }}
    >
      <div data-vp-clip="1" style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
        {isVideo ? (
          loop ? (
            clipFrames !== null ? (
              <Loop durationInFrames={clipFrames}>{videoEl}</Loop>
            ) : null
          ) : (
            videoEl
          )
        ) : (
          <Img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: fit, display: 'block' }} />
        )}
      </div>
    </Box>
  );
};

const TagPill: React.FC<{
  rect: Rect;
  text: string;
  fit: ReturnType<typeof useTextFit>;
  style: ReturnType<typeof labelStyle>;
  reveal: number;
}> = ({ rect, text, fit, style, reveal }) => {
  const { theme, unit } = useSlide();
  const bw = Math.max(1, Math.round(1.2 * unit));
  return (
    <Box
      rect={rect}
      name="tag"
      reveal={reveal}
      motion="up"
      style={{
        borderRadius: Math.round(999 * unit),
        backgroundColor: withAlpha(theme.colors.accent, theme.dark ? 0.16 : 0.10),
        border: `${bw}px solid ${withAlpha(theme.colors.accent, theme.dark ? 0.34 : 0.24)}`,
        boxSizing: 'border-box',
      }}
    >
      <TextBlock
        fit={fit}
        text={text}
        style={style}
        rect={{ x: 0, y: 0, w: Math.max(1, rect.w - 2 * bw), h: Math.max(1, rect.h - 2 * bw) }}
        align="center"
        valign="center"
        color={theme.colors.accent}
      />
    </Box>
  );
};

const Body: React.FC<{ props: MemeCalloutProps }> = ({ props }) => {
  const { frame, theme, unit } = useSlide();
  const file = requireText(props.file, 'file', 'MemeCallout');
  const fit = props.fit ?? 'contain';
  const loop = props.loop ?? true;
  const headline = props.headline?.trim() ?? '';
  const tag = props.tag?.trim() ?? '';
  const caption = props.caption?.trim() ?? '';
  const hasCopy = Boolean(headline || tag || caption);
  const layout = props.layout === 'split' && hasCopy ? 'split' : 'center';
  const content = frame.content;
  const g = frame.gutter;
  const hs = headingStyle(theme);
  const bs = bodyStyle(theme);
  const ts = labelStyle(theme);
  const tagFs = labelSize(theme, unit, 0.82);
  const tagPadX = Math.round(16 * unit);
  const tagPadY = Math.round(7 * unit);

  const horizontal = frame.aspect !== 'portrait';
  const [splitMedia, splitText] = horizontal ? splitH(content, [11, 9], g * 1.8) : splitV(content, [10, 9], g * 1.2);
  const copyW = layout === 'split' ? splitText.w : content.w * 0.92;
  const capMaxW = layout === 'split' ? splitText.w : content.w * 0.88;

  const tagFit = useTextFit({
    text: tag,
    width: Math.max(1, copyW - 2 * tagPadX),
    height: Math.max(1, tagFs * 1.4),
    style: ts,
    max: tagFs,
    min: Math.min(tagFs, 12 * unit),
    maxLines: 1,
  });
  const tagBoxW = tag ? Math.min(copyW, Math.ceil(tagFit.width + 2 * tagPadX + 4)) : 0;
  const tagBoxH = tag ? Math.ceil(tagFit.height + 2 * tagPadY) : 0;

  const headlineText = theme.title.case === 'upper' ? headline.toUpperCase() : headline;
  const hFit = useTextFit({
    text: headlineText,
    width: copyW,
    height: layout === 'split' ? splitText.h * 0.48 : content.h * 0.24,
    style: hs,
    max: (layout === 'split' ? theme.type.h2 : theme.type.h2 * 0.94) * unit,
    min: theme.type.h3 * unit * 0.78,
    maxLines: layout === 'split' ? 3 : 2,
    balance: true,
  });
  const hH = headline ? hFit.height : 0;

  const ruleH = Math.max(3, Math.round(4 * unit));
  const hasSplitRule = layout === 'split' && Boolean(headline && caption);
  const splitCapAvailH = Math.max(
    1,
    splitText.h - tagBoxH - (tag ? g * 0.55 : 0) - hH - (headline ? g * 0.6 : 0) - (hasSplitRule ? ruleH + g * 0.6 : 0),
  );
  const cFit = useTextFit({
    text: caption,
    width: capMaxW,
    height: layout === 'split' ? splitCapAvailH : content.h * 0.16,
    style: bs,
    max: (layout === 'split' ? theme.type.body : theme.type.small * 1.05) * unit,
    min: theme.type.small * unit * 0.78,
    maxLines: layout === 'split' ? 6 : 2,
    balance: layout === 'center',
  });
  const cH = caption ? cFit.height : 0;

  const [pMedia, pText, pCap] = useRevealProgress([0, 4, 8]);

  if (layout === 'split') {
    const parts = [
      tagBoxH,
      tag && (headline || caption) ? g * 0.55 : 0,
      hH,
      hasSplitRule ? g * 0.6 + ruleH + g * 0.6 : headline && caption ? g * 0.6 : 0,
      cH,
    ];
    const total = parts.reduce((a, b) => a + b, 0);
    let y = splitText.y + Math.max(0, (splitText.h - total) / 2);
    const tagRect: Rect = { x: splitText.x, y, w: tagBoxW, h: tagBoxH };
    y += tagBoxH + (tag && (headline || caption) ? g * 0.55 : 0);
    const hRect: Rect = { x: splitText.x, y, w: splitText.w, h: hH };
    y += hH + (hasSplitRule ? g * 0.6 : headline && caption ? g * 0.6 : 0);
    const ruleY = y;
    y += hasSplitRule ? ruleH + g * 0.6 : 0;
    const cRect: Rect = { x: splitText.x, y, w: splitText.w, h: cH };

    return (
      <>
        <MediaFrame rect={splitMedia} file={file} fit={fit} loop={loop} reveal={pMedia} motion={horizontal ? 'right' : 'up'} />
        {tag ? <TagPill rect={tagRect} text={tag} fit={tagFit} style={ts} reveal={pText} /> : null}
        {headline ? (
          <Box rect={hRect} name="headline" reveal={pText}>
            <TextBlock fit={hFit} text={headlineText} style={hs} rect={{ x: 0, y: 0, w: hRect.w, h: hRect.h }} color={theme.colors.text} />
          </Box>
        ) : null}
        {hasSplitRule ? <Rule x={splitText.x} y={ruleY} w={72 * unit * pCap} h={ruleH} /> : null}
        {caption ? (
          <Box rect={cRect} name="caption" reveal={pCap}>
            <TextBlock fit={cFit} text={caption} style={bs} rect={{ x: 0, y: 0, w: cRect.w, h: cRect.h }} color={theme.colors.textMuted} />
          </Box>
        ) : null}
      </>
    );
  }

  // center 构图：顶部角标与大标题 → 中央视觉主体 → 底部图注，严格几何预留 0 压盖
  let rest: Rect = content;
  let tagRect: Rect | null = null;
  let hRect: Rect | null = null;
  let cRect: Rect | null = null;

  if (tag) {
    const [next, topSlot] = reserve(rest, tagBoxH, g * 0.45, 'top');
    rest = next;
    tagRect = { x: topSlot.x + (topSlot.w - tagBoxW) / 2, y: topSlot.y, w: tagBoxW, h: tagBoxH };
  }
  if (headline) {
    const [next, topSlot] = reserve(rest, hH, g * 0.65, 'top');
    rest = next;
    hRect = { x: topSlot.x + (topSlot.w - copyW) / 2, y: topSlot.y, w: copyW, h: hH };
  }
  if (caption) {
    const [next, botSlot] = reserve(rest, cH, g * 0.55, 'bottom');
    rest = next;
    cRect = { x: botSlot.x + (botSlot.w - capMaxW) / 2, y: botSlot.y, w: capMaxW, h: cH };
  }

  const mediaW = frame.aspect === 'landscape' ? Math.min(rest.w, content.w * 0.86) : rest.w;
  const mediaRect: Rect = { x: rest.x + (rest.w - mediaW) / 2, y: rest.y, w: mediaW, h: rest.h };

  return (
    <>
      {tagRect ? <TagPill rect={tagRect} text={tag} fit={tagFit} style={ts} reveal={pText} /> : null}
      {hRect ? (
        <Box rect={hRect} name="headline" reveal={pText}>
          <TextBlock fit={hFit} text={headlineText} style={hs} rect={{ x: 0, y: 0, w: hRect.w, h: hRect.h }} align="center" color={theme.colors.text} />
        </Box>
      ) : null}
      <MediaFrame rect={mediaRect} file={file} fit={fit} loop={loop} reveal={pMedia} motion="pop" />
      {cRect ? (
        <Box rect={cRect} name="caption" reveal={pCap}>
          <TextBlock fit={cFit} text={caption} style={bs} rect={{ x: 0, y: 0, w: cRect.w, h: cRect.h }} align="center" color={theme.colors.textMuted} />
        </Box>
      ) : null}
    </>
  );
};

/**
 * 热图/梗图/实拍/静音动图展示卡：自动识别图片或 MP4/WEBM/MOV 视频，
 * 搭配克制大标题、极小角标与图注，支持 center / split 两种构图，严格位于内容区内 0 越界、0 压盖。
 */
export const MemeCallout: React.FC<SceneProps<MemeCalloutProps>> = ({ props }) => (
  <Slide>
    <Body props={props} />
  </Slide>
);
