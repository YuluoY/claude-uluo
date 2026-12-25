import React from 'react';
import { Img, Loop, OffthreadVideo, spring, staticFile } from 'remotion';
import {
  Box,
  ease,
  editorialPalette,
  fontStack,
  KineticText,
  reserve,
  resolveRevealFrames,
  Stage,
  useShotOptional,
  useStage,
  useVideoDurationFrames,
  withAlpha,
} from '../../engine';
import type { Rect, SceneProps } from '../../engine';

export type TerminalLineKind = 'cmd' | 'out' | 'ok' | 'warn' | 'err';

export type TerminalLine = {
  text: string;
  kind?: TerminalLineKind;
  at?: string;
};

export type AppStageProps = {
  variant: 'terminal' | 'browser';
  headline?: string;
  title?: string;
  url?: string;
  lockState?: 'unlocked' | 'locking' | 'locked';
  lockAt?: string;
  lines?: TerminalLine[];
  file?: string;
  badge?: string;
  badgeTone?: 'ok' | 'warn' | 'danger';
};

const VIDEO_EXT_RE = /\.(mp4|webm|mov)(\?.*)?$/i;
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

const LockIcon: React.FC<{ lockedProgress: number; color: string; size: number }> = ({
  lockedProgress,
  color,
  size,
}) => {
  // 锁梁从打开上抬旋转平滑下压落锁（纯帧确定性）
  const liftY = (1 - lockedProgress) * -2.6;
  const tiltDeg = (1 - lockedProgress) * -20;
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flex: 'none', overflow: 'visible' }}
    >
      <g transform={`translate(0 ${liftY.toFixed(2)}) rotate(${tiltDeg.toFixed(2)} 16 11)`}>
        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
      </g>
      <rect x="4" y="11" width="16" height="10" rx="2.5" fill={withAlpha(color, 0.18)} />
      <circle cx="12" cy="16" r="1.4" fill={color} stroke="none" />
    </svg>
  );
};

const Body: React.FC<{ props: AppStageProps }> = ({ props }) => {
  const { width, height, safeRect, frame, fps, durationInFrames, theme, unit } = useStage();
  const shot = useShotOptional();
  const pal = editorialPalette(theme);
  const portrait = height > width;
  const g = Math.round(theme.space * unit);

  const headline = props.headline?.trim() ?? '';
  let winArea = safeRect;
  let headRect: Rect | null = null;
  if (headline) {
    const hH = Math.round(86 * unit);
    const [next, top] = reserve(safeRect, hH, g * 0.6, 'top');
    winArea = next;
    headRect = top;
  }

  const winShadow = Math.round(12 * unit);
  const winBorderW = Math.max(3.5, Math.round(5.5 * unit));
  const winW = Math.min(Math.max(1, winArea.w - winShadow), Math.round(1480 * unit));
  const winH = Math.max(1, winArea.h - winShadow);
  const winRect: Rect = {
    x: winArea.x + Math.max(0, (winArea.w - winShadow - winW) / 2),
    y: winArea.y,
    w: winW,
    h: winH,
  };

  const enterSp = spring({ frame, fps, config: { damping: 16, stiffness: 190, mass: 0.78 } });
  const isTerminal = props.variant === 'terminal';
  const radius = Math.round(Math.max(14, theme.radius) * unit);
  const chromeH = Math.round((isTerminal ? 54 : 64) * unit);
  const dotSize = Math.round(14 * unit);
  const dotGap = Math.round(9 * unit);

  // 浏览器媒体（若有 file）
  const file = props.file?.trim() ?? '';
  const hasFile = file.length > 0;
  const isVideo = hasFile && VIDEO_EXT_RE.test(file);
  const mediaUrl = hasFile ? staticFile(file) : '';
  const clipFrames = useVideoDurationFrames(mediaUrl, isVideo, fps, Math.max(1, durationInFrames));

  // 浏览器 HTTPS 锁头弹簧状态机
  const lockFrame =
    props.lockAt && shot?.cues[props.lockAt] !== undefined
      ? shot.cues[props.lockAt]
      : Math.round(durationInFrames * 0.28);
  const lockMode = props.lockState ?? (props.lockAt ? 'locking' : 'locked');
  const lockedProgress =
    lockMode === 'locked'
      ? 1
      : lockMode === 'unlocked'
        ? 0
        : frame < lockFrame
          ? 0
          : spring({
              frame: frame - lockFrame,
              fps,
              config: { damping: 12, stiffness: 260, mass: 0.65 },
            });
  const isLocked = lockedProgress > 0.55;
  const isLockingPending = !isTerminal && lockMode === 'locking' && !isLocked;
  const lockColor = isLocked ? theme.colors.success : theme.colors.danger;
  const lockRing =
    lockMode === 'locking' && frame >= lockFrame && frame < lockFrame + 18
      ? (frame - lockFrame) / 18
      : 0;

  // 顶栏右侧徽章：严格与锁头状态同步，绝不在未落锁前提前显示绿色已加密徽标
  const configuredBadgeColor =
    props.badgeTone === 'danger'
      ? theme.colors.danger
      : props.badgeTone === 'warn'
        ? theme.colors.warning
        : !isTerminal && lockMode === 'unlocked' && !props.badgeTone
          ? theme.colors.danger
          : theme.colors.success;
  const pendingMidpoint = Math.max(6, Math.round(lockFrame * 0.55));
  const shownBadgeText = isLockingPending
    ? frame < pendingMidpoint
      ? '待保护连接'
      : '连接建立中'
    : props.badge ?? (!isTerminal && lockMode === 'locking' ? '安全连接' : undefined);
  const shownBadgeColor = isLockingPending
    ? frame < pendingMidpoint
      ? theme.colors.danger
      : theme.colors.warning
    : configuredBadgeColor;
  const badgePop =
    !isTerminal && lockMode === 'locking' && isLocked
      ? spring({ frame: Math.max(0, frame - lockFrame), fps, config: { damping: 14, stiffness: 240, mass: 0.65 } })
      : 1;

  // 地址栏 URL：locking 未落锁前显示柔和红/琥珀 http://，落锁瞬间与绿锁同步切为翠绿 https://
  const rawUrl = props.url?.trim() || 'https://example.com';
  const hasHttpsPrefix = /^https:\/\//i.test(rawUrl);
  const hasHttpPrefix = /^http:\/\//i.test(rawUrl);
  const urlHost = hasHttpsPrefix ? rawUrl.slice(8) : hasHttpPrefix ? rawUrl.slice(7) : rawUrl;
  const showInsecureScheme = !isTerminal && !isLocked;
  const urlScheme = showInsecureScheme ? 'http://' : 'https://';
  const urlSchemeColor = showInsecureScheme
    ? frame >= pendingMidpoint && lockMode === 'locking'
      ? theme.colors.warning
      : theme.colors.danger
    : theme.colors.success;

  // 命令行 / 状态条时间线：浏览器模式下若 lines 无显式 at，则在锁落后均匀错峰展开至镜头 80% 时长
  const lines = Array.isArray(props.lines) ? props.lines : [];
  const hasExplicitLineAt = lines.some((l) => Boolean(l.at));
  const contentBase = !isTerminal && lockMode === 'locking' ? lockFrame : Math.round(fps * 0.16);
  const contentEnd = Math.max(contentBase + 24, Math.round(durationInFrames * 0.82));
  const lineFrames =
    !isTerminal && lines.length > 0 && !hasExplicitLineAt
      ? lines.map((_, idx) => {
          const span = Math.max(1, contentEnd - contentBase);
          return Math.round(contentBase + (span * idx) / Math.max(1, lines.length));
        })
      : resolveRevealFrames(
          shot ?? { id: 'stage', cues: {}, sentences: [], durationInFrames },
          fps,
          lines.length,
          lines.map((l) => l.at),
        );

  // 终端打字机与自动滚动计算
  const termFontSize = Math.round(Math.max(18, theme.type.code * unit * 0.94));
  const termLineH = Math.round(termFontSize * 1.68);
  const termPad = Math.round(24 * unit);
  const termBodyH = Math.max(1, winRect.h - chromeH - 2 * termPad);
  const visibleLines = lines
    .map((ln, idx) => ({ ln, start: lineFrames[idx] ?? 0, idx }))
    .filter((item) => frame >= item.start);
  const scrollY = Math.max(0, visibleLines.length * termLineH - termBodyH);
  const cursorVisible = Math.floor(frame / 12) % 2 === 0;

  // 浏览器渐进加载舞台参数（纯帧确定性，零漂移，自然推进至镜头 ~82% 处稳态定格）
  const loadProgress = (() => {
    if (lockMode === 'unlocked') {
      return 0.64 * ease(theme, frame / Math.max(1, Math.round(durationInFrames * 0.72)));
    }
    if (lockMode === 'locking') {
      if (frame < lockFrame) {
        return 0.36 * ease(theme, frame / Math.max(1, lockFrame));
      }
      return 0.36 + 0.64 * ease(theme, (frame - lockFrame) / Math.max(1, contentEnd - lockFrame));
    }
    return 0.08 + 0.92 * ease(theme, frame / Math.max(1, contentEnd));
  })();
  const loadBarColor = isLocked ? theme.colors.success : lockMode === 'locking' && frame >= pendingMidpoint ? theme.colors.warning : theme.colors.danger;
  const mediaWipeStart = contentBase + Math.round(fps * 0.12);
  const mediaWipeDur = Math.max(18, Math.round((contentEnd - contentBase) * 0.48));
  const mediaWipeP = ease(theme, (frame - mediaWipeStart) / mediaWipeDur);
  const colWipeP = ease(theme, (frame - (mediaWipeStart + Math.round(mediaWipeDur * 0.25))) / Math.max(16, Math.round((contentEnd - contentBase) * 0.55)));

  const lineColor = (kind?: TerminalLineKind): string => {
    switch (kind) {
      case 'cmd':
        return '#F8FAFC';
      case 'ok':
        return '#5EE3A1';
      case 'warn':
        return '#F7C66B';
      case 'err':
        return '#FF7A85';
      default:
        return '#94A3B8';
    }
  };
  const linePrefix = (kind?: TerminalLineKind): string => {
    switch (kind) {
      case 'cmd':
        return '$ ';
      case 'ok':
        return '✓ ';
      case 'warn':
        return '▲ ';
      case 'err':
        return '✕ ';
      default:
        return '  ';
    }
  };

  const browserBgCard = theme.dark ? '#162033' : '#F8FAFC';
  const browserBorder = theme.dark ? '#25324B' : '#E2E8F0';
  const browserText = theme.dark ? '#F1F5F9' : '#0F172A';
  const browserMuted = theme.dark ? '#94A3B8' : '#64748B';
  const skelBar = theme.dark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(15, 23, 42, 0.10)';
  const skelBarSoft = theme.dark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.06)';
  const stagePad = Math.round(24 * unit);
  const stageGap = Math.round(16 * unit);

  const renderSkeletonCard = (idx: number, totalCards: number) => {
    const stepFrame = Math.round(
      contentBase + Math.max(8, ((contentEnd - contentBase) * (idx + 0.5)) / Math.max(1, totalCards + 0.4)),
    );
    const sp = frame >= stepFrame
      ? spring({ frame: frame - stepFrame, fps, config: { damping: 16, stiffness: 210, mass: 0.72 } })
      : 0;
    const ready = frame >= stepFrame;
    const accent = isLocked ? theme.colors.success : theme.colors.warning;
    const titleWidths = ['56%', '48%', '62%'];
    const line1Widths = ['90%', '84%', '88%'];
    const line2Widths = ['68%', '74%', '62%'];
    return (
      <div
        key={idx}
        style={{
          flex: 1,
          minWidth: 0,
          padding: `${Math.round(14 * unit)}px ${Math.round(16 * unit)}px`,
          borderRadius: Math.round(12 * unit),
          backgroundColor: browserBgCard,
          border: `${Math.max(1.5, Math.round(2 * unit))}px solid ${ready && isLocked ? withAlpha(theme.colors.success, 0.52) : withAlpha(pal.ink, theme.dark ? 0.32 : 0.22)}`,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: Math.round(10 * unit),
          boxSizing: 'border-box',
          opacity: 0.42 + 0.58 * clamp01(sp * 1.35),
          transform: `translateY(${((1 - sp) * 10 * unit).toFixed(2)}px)`,
        }}
      >
        {/* 加粗短标题条 + 状态圆点 */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 * unit }}>
          <div
            style={{
              height: Math.round(12 * unit),
              width: titleWidths[idx % titleWidths.length],
              borderRadius: 6,
              backgroundColor: ready ? withAlpha(theme.colors.text, theme.dark ? 0.44 : 0.34) : withAlpha(theme.colors.text, 0.16),
            }}
          />
          <span
            style={{
              width: Math.round(10 * unit),
              height: Math.round(10 * unit),
              borderRadius: '50%',
              backgroundColor: ready ? accent : skelBar,
              flex: 'none',
            }}
          />
        </div>
        {/* 2 条错落通用正文骨架条 */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: Math.round(8 * unit) }}>
          <div
            style={{
              height: Math.round(9 * unit),
              width: line1Widths[idx % line1Widths.length],
              borderRadius: 4,
              backgroundColor: ready ? withAlpha(theme.colors.accent, theme.dark ? 0.36 : 0.26) : skelBar,
            }}
          />
          <div
            style={{
              height: Math.round(8 * unit),
              width: line2Widths[idx % line2Widths.length],
              borderRadius: 4,
              backgroundColor: ready ? withAlpha(theme.colors.text, theme.dark ? 0.22 : 0.16) : skelBarSoft,
            }}
          />
        </div>
        {/* 底部状态细条 */}
        <div
          style={{
            height: Math.round(6 * unit),
            width: ready ? '44%' : '28%',
            borderRadius: 4,
            backgroundColor: ready ? withAlpha(accent, 0.55) : skelBarSoft,
          }}
        />
      </div>
    );
  };

  const renderBrowserStage = () => {
    const statusBannerTitle =
      lockMode === 'locking' && !isLocked
        ? '正在建立保护连接…'
        : props.title?.trim() || (isLocked ? '安全连接已建立' : '待保护连接');
    const statusBannerTag = isLocked ? '加密传输中' : lockMode === 'locking' && frame >= pendingMidpoint ? '校验中' : '未锁定';
    const statusBannerColor = isLocked ? theme.colors.success : lockMode === 'locking' && frame >= pendingMidpoint ? theme.colors.warning : theme.colors.danger;
    const stageStateText = loadProgress >= 0.99 ? '已就绪' : loadProgress > 0.35 ? '渲染中' : '连接中';

    const previewPanel = (cardCount: 2 | 3) => (
      <div
        style={{
          flex: lines.length > 0 && !portrait ? '0 0 56%' : 1,
          minWidth: 0,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: stageGap,
        }}
      >
        {/* 顶部站点中性状态 Banner */}
        <div
          style={{
            padding: `${Math.round(14 * unit)}px ${Math.round(18 * unit)}px`,
            borderRadius: Math.round(12 * unit),
            backgroundColor: withAlpha(statusBannerColor, theme.dark ? 0.14 : 0.09),
            border: `1px solid ${withAlpha(statusBannerColor, 0.42)}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: Math.round(12 * unit),
            flex: 'none',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: Math.round(12 * unit), minWidth: 0 }}>
            <LockIcon lockedProgress={lockedProgress} color={statusBannerColor} size={Math.round(28 * unit)} />
            <span
              style={{
                fontFamily: fontStack(theme.fonts.heading),
                fontSize: Math.round(theme.type.body * unit * 0.88),
                fontWeight: 700,
                color: browserText,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {statusBannerTitle}
            </span>
          </div>
          <span
            style={{
              padding: `${Math.round(4 * unit)}px ${Math.round(10 * unit)}px`,
              borderRadius: 999,
              backgroundColor: withAlpha(statusBannerColor, theme.dark ? 0.22 : 0.15),
              color: statusBannerColor,
              fontFamily: fontStack(theme.fonts.mono),
              fontSize: Math.round(theme.type.small * unit * 0.66),
              fontWeight: 700,
              whiteSpace: 'nowrap',
              flex: 'none',
            }}
          >
            {statusBannerTag}
          </span>
        </div>

        {/* 中部渐进网页排版块（左至右擦除显影媒体卡片 + 克制标题条 + 双列内容骨架条） */}
        <div
          style={{
            flex: 1.25,
            minHeight: Math.round(120 * unit),
            borderRadius: Math.round(12 * unit),
            backgroundColor: browserBgCard,
            border: `1px solid ${browserBorder}`,
            position: 'relative',
            overflow: 'hidden',
            padding: `${Math.round(16 * unit)}px ${Math.round(20 * unit)}px`,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            boxSizing: 'border-box',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: Math.round(10 * unit) }}>
              <span
                style={{
                  width: Math.round(10 * unit),
                  height: Math.round(10 * unit),
                  borderRadius: '50%',
                  backgroundColor: statusBannerColor,
                }}
              />
              <span
                style={{
                  fontFamily: fontStack(theme.fonts.mono),
                  fontSize: Math.round(theme.type.small * unit * 0.72),
                  fontWeight: 600,
                  color: browserMuted,
                }}
              >
                {urlHost}
              </span>
            </div>
            <span
              style={{
                fontFamily: fontStack(theme.fonts.mono),
                fontSize: Math.round(theme.type.small * unit * 0.66),
                color: statusBannerColor,
                fontWeight: 700,
              }}
            >
              {stageStateText}
            </span>
          </div>

          <div
            style={{
              flex: 1,
              marginTop: Math.round(12 * unit),
              borderRadius: Math.round(10 * unit),
              backgroundColor: theme.dark ? '#0F172A' : '#FFFFFF',
              border: `1px solid ${browserBorder}`,
              position: 'relative',
              overflow: 'hidden',
              padding: `${Math.round(14 * unit)}px ${Math.round(18 * unit)}px`,
              display: 'flex',
              gap: Math.round(16 * unit),
              boxSizing: 'border-box',
            }}
          >
            {/* 左侧擦除显影媒体卡片 */}
            <div
              style={{
                flex: '0 0 42%',
                borderRadius: Math.round(8 * unit),
                backgroundColor: skelBarSoft,
                position: 'relative',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  clipPath: `inset(0 ${((1 - mediaWipeP) * 100).toFixed(1)}% 0 0)`,
                  background: isLocked
                    ? `linear-gradient(135deg, ${withAlpha(theme.colors.accent, theme.dark ? 0.28 : 0.18)} 0%, ${withAlpha(theme.colors.success, theme.dark ? 0.22 : 0.14)} 100%)`
                    : `linear-gradient(135deg, ${withAlpha(theme.colors.warning, theme.dark ? 0.24 : 0.15)} 0%, ${withAlpha(theme.colors.danger, theme.dark ? 0.18 : 0.12)} 100%)`,
                  padding: Math.round(12 * unit),
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'flex-end',
                  gap: Math.round(6 * unit),
                  boxSizing: 'border-box',
                }}
              >
                <div style={{ height: Math.round(9 * unit), width: '64%', borderRadius: 4, backgroundColor: withAlpha(statusBannerColor, 0.55) }} />
                <div style={{ height: Math.round(7 * unit), width: '42%', borderRadius: 4, backgroundColor: withAlpha(browserText, 0.2) }} />
              </div>
            </div>

            {/* 右侧克制标题条 + 双列内容骨架条 */}
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: Math.round(10 * unit) }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: Math.round(8 * unit) }}>
                <div
                  style={{
                    height: Math.round(12 * unit),
                    width: `${Math.round(35 + 48 * mediaWipeP)}%`,
                    borderRadius: 6,
                    backgroundColor: withAlpha(statusBannerColor, 0.42),
                  }}
                />
                <div
                  style={{
                    height: Math.round(8 * unit),
                    width: `${Math.round(40 + 52 * colWipeP)}%`,
                    borderRadius: 4,
                    backgroundColor: skelBar,
                  }}
                />
              </div>
              <div style={{ display: 'flex', gap: Math.round(12 * unit), flex: 1, alignItems: 'flex-end' }}>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: Math.round(6 * unit), opacity: 0.35 + 0.65 * colWipeP }}>
                  <div style={{ height: Math.round(8 * unit), width: '90%', borderRadius: 4, backgroundColor: skelBar }} />
                  <div style={{ height: Math.round(7 * unit), width: '72%', borderRadius: 4, backgroundColor: skelBarSoft }} />
                </div>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: Math.round(6 * unit), opacity: 0.25 + 0.75 * colWipeP }}>
                  <div style={{ height: Math.round(8 * unit), width: '84%', borderRadius: 4, backgroundColor: skelBar }} />
                  <div style={{ height: Math.round(7 * unit), width: '64%', borderRadius: 4, backgroundColor: skelBarSoft }} />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 下部渐进落位中性网页卡片（2 栏或 3 栏） */}
        <div style={{ display: 'flex', gap: stageGap, flex: 0.85, minHeight: Math.round(104 * unit) }}>
          {Array.from({ length: cardCount }, (_, idx) => renderSkeletonCard(idx, cardCount))}
        </div>
      </div>
    );

    return (
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* 浏览器顶部细进度条 */}
        <div
          data-vp-ignore="1"
          style={{
            height: Math.max(3, Math.round(3.5 * unit)),
            width: '100%',
            backgroundColor: skelBarSoft,
            flex: 'none',
          }}
        >
          <div
            style={{
              height: '100%',
              width: `${(loadProgress * 100).toFixed(2)}%`,
              backgroundColor: loadBarColor,
            }}
          />
        </div>

        {/* 浏览器视口主体 */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            padding: stagePad,
            display: 'flex',
            flexDirection: lines.length > 0 && !portrait ? 'row' : 'column',
            gap: stageGap,
            boxSizing: 'border-box',
          }}
        >
          {lines.length > 0 ? (
            <>
              {previewPanel(2)}
              {/* 右栏：结构化连接/验证状态条目 */}
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  minHeight: 0,
                  padding: `${Math.round(16 * unit)}px ${Math.round(18 * unit)}px`,
                  borderRadius: Math.round(12 * unit),
                  backgroundColor: browserBgCard,
                  border: `1px solid ${browserBorder}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: Math.round(10 * unit),
                  overflow: 'hidden',
                  boxSizing: 'border-box',
                }}
              >
                <div
                  style={{
                    fontFamily: fontStack(theme.fonts.mono),
                    fontSize: Math.round(theme.type.small * unit * 0.72),
                    fontWeight: 700,
                    color: browserMuted,
                    letterSpacing: '0.04em',
                    flex: 'none',
                  }}
                >
                  STATUS
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: Math.round(10 * unit), flex: 1, overflow: 'hidden' }}>
                  {visibleLines.map((item) => {
                    const lp = spring({ frame: frame - item.start, fps, config: { damping: 16, stiffness: 220, mass: 0.7 } });
                    const c =
                      item.ln.kind === 'ok'
                        ? theme.colors.success
                        : item.ln.kind === 'err'
                          ? theme.colors.danger
                          : item.ln.kind === 'warn'
                            ? theme.colors.warning
                            : theme.colors.accent;
                    const sym =
                      item.ln.kind === 'ok'
                        ? '✓'
                        : item.ln.kind === 'err'
                          ? '✕'
                          : item.ln.kind === 'warn'
                            ? '▲'
                            : '•';
                    return (
                      <div
                        key={item.idx}
                        style={{
                          padding: `${Math.round(11 * unit)}px ${Math.round(14 * unit)}px`,
                          borderRadius: Math.round(10 * unit),
                          backgroundColor: theme.dark ? '#111827' : '#FFFFFF',
                          border: `1px solid ${browserBorder}`,
                          borderLeft: `${Math.max(3, 4 * unit)}px solid ${c}`,
                          display: 'flex',
                          alignItems: 'center',
                          gap: Math.round(10 * unit),
                          fontFamily: fontStack(theme.fonts.body),
                          fontSize: Math.round(theme.type.small * unit * 0.86),
                          color: browserText,
                          opacity: clamp01(lp * 1.4),
                          transform: `translateY(${((1 - lp) * 8 * unit).toFixed(2)}px)`,
                          boxSizing: 'border-box',
                        }}
                      >
                        <span style={{ color: c, fontWeight: 800, flex: 'none' }}>{sym}</span>
                        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.ln.text}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            previewPanel(3)
          )}
        </div>
      </div>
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
          maxFontSize={Math.round(68 * unit)}
          minFontSize={Math.round(46 * unit)}
          maxLines={1}
          name="headline"
        />
      ) : null}

      <Box
        rect={winRect}
        name="app-window"
        style={{
          borderRadius: radius,
          overflow: 'hidden',
          backgroundColor: isTerminal ? '#0D1117' : pal.paper,
          border: `${winBorderW}px solid ${pal.ink}`,
          boxShadow: `${winShadow}px ${winShadow}px 0 ${pal.shadow}`,
          boxSizing: 'border-box',
          opacity: Math.min(1, enterSp * 1.4),
        }}
      >
        <div
          data-vp-anim="1"
          style={{
            position: 'absolute',
            inset: 0,
            transform: `translateY(${((1 - enterSp) * 18 * unit).toFixed(2)}px) scale(${(0.975 + 0.025 * enterSp).toFixed(4)})`,
          }}
        >
          {/* 顶部窗口控制栏（与 HeroEntity browser 保持一致的粗线刊物重量） */}
          <div
            data-vp-ignore="1"
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: 0,
              height: chromeH,
              padding: `0 ${Math.round(20 * unit)}px`,
              backgroundColor: isTerminal ? '#161B22' : pal.surfaceAlt,
              borderBottom: `${Math.max(3, Math.round(4.5 * unit))}px solid ${pal.ink}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: Math.round(16 * unit),
              boxSizing: 'border-box',
            }}
          >
            {/* 窗口三点（带粗墨环） */}
            <div style={{ display: 'flex', alignItems: 'center', gap: dotGap, flex: 'none' }}>
              {['#E5484D', '#FFCA43', '#2F9E66'].map((c, idx) => (
                <span
                  key={idx}
                  style={{
                    width: dotSize,
                    height: dotSize,
                    borderRadius: '50%',
                    backgroundColor: c,
                    border: `${Math.max(1.8, Math.round(2.2 * unit))}px solid ${isTerminal ? '#0D1117' : pal.ink}`,
                    boxSizing: 'border-box',
                  }}
                />
              ))}
            </div>

            {/* 中央：终端标题 或 浏览器粗描边地址栏 + 动态锁头 */}
            {isTerminal ? (
              <div
                style={{
                  fontFamily: fontStack(theme.fonts.mono),
                  fontSize: Math.round(theme.type.small * unit * 0.82),
                  fontWeight: 700,
                  color: '#CBD5E1',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {props.title ?? 'terminal — zsh'}
              </div>
            ) : (
              <div
                style={{
                  flex: 1,
                  maxWidth: Math.round(winW * 0.62),
                  height: Math.round(chromeH * 0.64),
                  padding: `0 ${Math.round(16 * unit)}px`,
                  borderRadius: 999,
                  backgroundColor: pal.paper,
                  border: `${Math.max(2.5, Math.round(3.5 * unit))}px solid ${pal.ink}`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: Math.round(10 * unit),
                  boxSizing: 'border-box',
                  position: 'relative',
                }}
              >
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {lockRing > 0 ? (
                    <span
                      style={{
                        position: 'absolute',
                        width: Math.round((20 + lockRing * 22) * unit),
                        height: Math.round((20 + lockRing * 22) * unit),
                        borderRadius: '50%',
                        border: `2px solid ${theme.colors.success}`,
                        opacity: 1 - lockRing,
                      }}
                    />
                  ) : null}
                  <LockIcon lockedProgress={lockedProgress} color={lockColor} size={Math.round(18 * unit)} />
                </div>
                <span
                  style={{
                    fontFamily: fontStack(theme.fonts.mono),
                    fontSize: Math.round(theme.type.small * unit * 0.76),
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  <span style={{ color: urlSchemeColor, fontWeight: 700 }}>{urlScheme}</span>
                  <span style={{ color: theme.dark ? '#E2E8F0' : '#1E293B' }}>{urlHost}</span>
                </span>
              </div>
            )}

            {/* 右侧状态徽标（与锁头严格同步） */}
            <div style={{ minWidth: dotSize * 3 + dotGap * 2, display: 'flex', justifyContent: 'flex-end', flex: 'none' }}>
              {shownBadgeText ? (
                <span
                  style={{
                    padding: `${Math.round(4 * unit)}px ${Math.round(12 * unit)}px`,
                    borderRadius: 999,
                    backgroundColor: withAlpha(shownBadgeColor, 0.16),
                    border: `1px solid ${withAlpha(shownBadgeColor, 0.45)}`,
                    color: shownBadgeColor,
                    fontFamily: fontStack(theme.fonts.mono),
                    fontSize: Math.round(theme.type.small * unit * 0.7),
                    fontWeight: 700,
                    whiteSpace: 'nowrap',
                    transform: `scale(${(0.92 + 0.08 * badgePop).toFixed(3)})`,
                  }}
                >
                  {shownBadgeText}
                </span>
              ) : null}
            </div>
          </div>

          {/* 窗口主视口（带裁切防溢出） */}
          <div
            data-vp-clip="1"
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: chromeH,
              bottom: 0,
              overflow: 'hidden',
            }}
          >
            {isTerminal ? (
              <div
                style={{
                  position: 'absolute',
                  left: termPad,
                  right: termPad,
                  top: termPad,
                  transform: `translateY(${(-scrollY).toFixed(1)}px)`,
                  fontFamily: fontStack(theme.fonts.mono),
                  fontSize: termFontSize,
                  lineHeight: `${termLineH}px`,
                }}
              >
                {visibleLines.map((item, k) => {
                  const isCmd = item.ln.kind === 'cmd';
                  const chars = Array.from(item.ln.text ?? '');
                  const shownChars = isCmd ? Math.min(chars.length, Math.max(1, Math.floor((frame - item.start) / 1.4))) : chars.length;
                  const text = chars.slice(0, shownChars).join('');
                  const isLast = k === visibleLines.length - 1;
                  const prefix = linePrefix(item.ln.kind);
                  return (
                    <div
                      key={item.idx}
                      style={{
                        height: termLineH,
                        whiteSpace: 'pre',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        color: lineColor(item.ln.kind),
                      }}
                    >
                      <span style={{ color: isCmd ? theme.colors.accent : lineColor(item.ln.kind), fontWeight: 700 }}>{prefix}</span>
                      <span>{text}</span>
                      {isLast && cursorVisible ? (
                        <span
                          style={{
                            display: 'inline-block',
                            width: Math.round(termFontSize * 0.52),
                            height: Math.round(termFontSize * 0.95),
                            marginLeft: Math.round(4 * unit),
                            verticalAlign: 'middle',
                            backgroundColor: theme.colors.accent,
                          }}
                        />
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : hasFile ? (
              isVideo ? (
                clipFrames !== null ? (
                  <Loop durationInFrames={clipFrames}>
                    <OffthreadVideo src={mediaUrl} muted volume={0} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  </Loop>
                ) : null
              ) : (
                <Img src={mediaUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
              )
            ) : (
              renderBrowserStage()
            )}
          </div>
        </div>
      </Box>
    </>
  );
};

/** 真实界面模拟舞台：支持深色打字机仿真终端（terminal）与渐进显影加密网页浏览器（browser） */
export const AppStage: React.FC<SceneProps<AppStageProps>> = ({ props }) => (
  <Stage background="theme" vignette>
    <Body props={props} />
  </Stage>
);
