// 轻量安全矢量/位图图标容器：只加载相对 public/ 的本地资源，不热链外网、不破坏 Box 布局测量。
import React from 'react';
import { Img, staticFile } from 'remotion';
import { withAlpha } from './motion';
import { useTheme } from './theme';

export type AssetIconProps = {
  /** 相对 public/ 的本地路径（如 assets/icons/lucide-shield-check.svg 或 PNG/WEBP） */
  src?: string;
  /** 容器边长（像素） */
  size: number;
  /** 底框强调色；仅当同时设置 tint=true 时才对单色 .svg 应用 mask 着色 */
  color?: string;
  /** 是否对单色 .svg 强制启用 CSS mask 单色着色（默认 false，保留预着色与多色 SVG 原貌） */
  tint?: boolean;
  /** 自定义圆角（像素） */
  radius?: number;
  /** 是否显示克制的主题色调底框 */
  framed?: boolean;
  style?: React.CSSProperties;
};

const SVG_EXT_RE = /\.svg(?:\?.*)?$/i;

const normalizeLocalSrc = (raw: string): string => {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes(':') || trimmed.startsWith('//') || trimmed.includes('\0')) {
    throw new Error(`AssetIcon 仅允许相对 public/ 的本地路径，禁止协议头或非法字符：${trimmed}`);
  }
  const normalized = trimmed.replace(/\\/g, '/').replace(/^\/+/, '');
  const segments = normalized.split('/');
  if (segments.some((seg) => seg === '' || seg === '.' || seg === '..')) {
    throw new Error(`AssetIcon 路径包含非法或穿越片段：${trimmed}`);
  }
  return normalized;
};

const escapeCssUrl = (url: string): string =>
  url.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r|\n/g, '');

export const AssetIcon: React.FC<AssetIconProps> = ({ src, size, color, tint: enableTint = false, radius, framed = false, style }) => {
  const theme = useTheme();
  if (!src || src.trim() === '' || size <= 0) {
    return null;
  }
  const cleanSrc = normalizeLocalSrc(src);
  const url = staticFile(cleanSrc);
  const accentColor = color ?? theme.colors.accent;
  const isSvg = SVG_EXT_RE.test(cleanSrc);
  const useTintMask = Boolean(enableTint && color && isSvg);
  const maskUrl = useTintMask ? `url("${escapeCssUrl(url)}")` : undefined;
  const outerRadius = radius ?? (framed ? Math.round(theme.radius > 0 ? Math.min(size * 0.28, theme.radius * 0.75) : 0) : 0);
  const innerSize = framed ? Math.max(1, Math.round(size * 0.58)) : size;
  const borderWidth = framed ? Math.max(1, Math.round(size * 0.025)) : 0;

  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: outerRadius,
        backgroundColor: framed ? withAlpha(accentColor, theme.dark ? 0.14 : 0.09) : 'transparent',
        border: framed ? `${borderWidth}px solid ${withAlpha(accentColor, theme.dark ? 0.30 : 0.22)}` : undefined,
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        flex: 'none',
        ...style,
      }}
    >
      <div style={{ position: 'relative', width: innerSize, height: innerSize, flex: 'none' }}>
        {/* 始终挂载 Remotion <Img> 确保 delayRender 等待本地图标资源就绪，100% 帧确定性 */}
        <Img
          src={url}
          alt=""
          aria-hidden={useTintMask || undefined}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            opacity: useTintMask ? 0 : 1,
            display: 'block',
            pointerEvents: 'none',
          }}
        />
        {useTintMask && maskUrl ? (
          <div
            aria-hidden
            style={{
              position: 'absolute',
              inset: 0,
              backgroundColor: accentColor,
              WebkitMaskImage: maskUrl,
              maskImage: maskUrl,
              WebkitMaskRepeat: 'no-repeat',
              maskRepeat: 'no-repeat',
              WebkitMaskPosition: 'center',
              maskPosition: 'center',
              WebkitMaskSize: 'contain',
              maskSize: 'contain',
            }}
          />
        ) : null}
      </div>
    </div>
  );
};
