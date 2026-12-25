// 镜头上下文与时间 hooks。场景里所有“什么时候发生”都从这里取，不要自己按秒数写死。
// 帧号都相对镜头起点（在镜头内 useCurrentFrame() 返回的就是相对帧）。
import React, { createContext, useContext } from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { ease } from './motion';
import { useTheme } from './theme';
import type { SentenceData, ShotData } from './types';

const ShotContext = createContext<ShotData | null>(null);

export const ShotProvider: React.FC<{ shot: ShotData; children: React.ReactNode }> = ({ shot, children }) => (
  <ShotContext.Provider value={shot}>{children}</ShotContext.Provider>
);

/** 不在镜头里（封面、字幕卡）时返回 null */
export const useShotOptional = (): ShotData | null => useContext(ShotContext);

export const useShot = (): ShotData => {
  const shot = useContext(ShotContext);
  if (!shot) {
    throw new Error('useShot 只能在镜头场景内使用');
  }
  return shot;
};

/** 提示点的帧号（storyboard 里 sentences[].cues[].id）。缺失时用 fallback，没给 fallback 就报错 */
export const useCueFrame = (id: string, fallback?: number): number => {
  const shot = useShot();
  const f = shot.cues[id];
  if (f === undefined) {
    if (fallback !== undefined) {
      return fallback;
    }
    const known = Object.keys(shot.cues);
    throw new Error(`镜头 ${shot.id} 没有提示点 ${id}；已有：${known.join(', ') || '（无）'}`);
  }
  return f;
};

/** 从提示点开始的动画进度 0→1（按主题的缓动与时长） */
export const useCueProgress = (id: string, durationSec?: number, fallback?: number): number => {
  const frame = useCurrentFrame();
  const at = useCueFrame(id, fallback);
  return useProgressFrom(at, durationSec, frame);
};

/** 从某一帧开始的动画进度 0→1 */
export const useProgressFrom = (startFrame: number, durationSec?: number, frameOverride?: number): number => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = useTheme();
  const f = frameOverride ?? frame;
  const dur = Math.max(1, Math.round((durationSec ?? theme.motion.durationSec) * fps));
  return ease(theme, (f - startFrame) / dur);
};

export const useSentences = (): SentenceData[] => useShot().sentences;

/** 当前正在念（或刚念完）的句子下标；第一句开始前为 -1 */
export const useActiveSentenceIndex = (): number => {
  const frame = useCurrentFrame();
  const sentences = useSentences();
  let idx = -1;
  for (let i = 0; i < sentences.length; i++) {
    if (sentences[i].startFrame <= frame) {
      idx = i;
    }
  }
  return idx;
};

/**
 * 计算逐项出现的帧号（纯函数，便于单测与确定性复用）：
 * - 若提供了任意显式提示点（cueIds）：先解析所有显式锚点（不存在则报错）；
 *   若 cueIds[0] 未指定（undefined/null），强制锚定到第 0 帧（兼容 CodeBuild 等首项即显示的场景）；
 *   其余缺失项在相邻显式锚点之间严格单调线性插值，尾部缺失项从最后锚点单调分布至镜头尾段。
 * - 若完全未提供显式提示点：优先对齐第 k 句开讲前 0.15s，超出句子数的尾部项单调分布至镜头尾段。
 */
export const resolveRevealFrames = (
  shot: Pick<ShotData, 'id' | 'cues' | 'sentences' | 'durationInFrames'>,
  fps: number,
  count: number,
  cueIds?: Array<string | undefined | null>,
): number[] => {
  if (count <= 0) {
    return [];
  }
  const lead = Math.round(0.15 * fps);
  const anchors: Array<number | null> = new Array(count).fill(null);
  let hasExplicit = false;
  for (let k = 0; k < count; k++) {
    const cue = cueIds?.[k];
    if (cue) {
      const f = shot.cues[cue];
      if (f === undefined) {
        throw new Error(`镜头 ${shot.id} 没有提示点 ${cue}`);
      }
      anchors[k] = f;
      hasExplicit = true;
    }
  }

  if (hasExplicit) {
    if (anchors[0] === null) {
      anchors[0] = 0;
    }
  } else {
    for (let k = 0; k < count && k < shot.sentences.length; k++) {
      const f = Math.max(0, shot.sentences[k].startFrame - lead);
      const prev = k > 0 ? anchors[k - 1] : null;
      anchors[k] = prev !== null ? Math.max(prev, f) : f;
    }
    if (anchors[0] === null) {
      // 无显式锚点且无句子时，按镜头前 60% 均匀排开
      return Array.from({ length: count }, (_, k) => Math.round((shot.durationInFrames * 0.6 * k) / Math.max(1, count)));
    }
  }

  const out: number[] = new Array(count).fill(0);
  const anchorIdx: number[] = [];
  for (let k = 0; k < count; k++) {
    if (anchors[k] !== null) {
      out[k] = anchors[k] as number;
      anchorIdx.push(k);
    }
  }

  // 相邻显式/句子锚点之间单调线性插值
  for (let a = 0; a < anchorIdx.length - 1; a++) {
    const lo = anchorIdx[a];
    const hi = anchorIdx[a + 1];
    const leftVal = out[lo];
    const rightVal = Math.max(leftVal, out[hi]);
    const span = hi - lo;
    for (let k = lo + 1; k < hi; k++) {
      out[k] = Math.round(leftVal + ((rightVal - leftVal) * (k - lo)) / span);
    }
  }

  // 最后一个锚点之后的尾部缺失项：在 (lastVal, tailEnd] 单调递增分布
  const lastIdx = anchorIdx[anchorIdx.length - 1];
  if (lastIdx < count - 1) {
    const lastVal = out[lastIdx];
    const preferredEnd = Math.min(
      Math.max(0, shot.durationInFrames - Math.round(0.4 * fps)),
      Math.round(shot.durationInFrames * 0.82),
    );
    const tailEnd = lastVal < preferredEnd ? preferredEnd : Math.max(lastVal, shot.durationInFrames - 1);
    const rem = count - 1 - lastIdx;
    for (let k = lastIdx + 1; k < count; k++) {
      out[k] = Math.round(lastVal + ((tailEnd - lastVal) * (k - lastIdx)) / rem);
    }
  }

  return out;
};

/**
 * 逐项出现的时刻：支持全量或部分 cueIds（缺失项在相邻锚点间单调插值，绝不倒置）；
 * 没传 cueIds 时依次对齐各句开讲前 0.15s 并单调排开。
 */
export const useRevealFrames = (count: number, cueIds?: Array<string | undefined | null>): number[] => {
  const shot = useShot();
  const { fps } = useVideoConfig();
  return resolveRevealFrames(shot, fps, count, cueIds);
};

/** 句子里某段文字开始念的帧（相对镜头），找不到返回 undefined */
export const useWordFrame = (sentenceId: string, text: string, occurrence = 1): number | undefined => {
  const shot = useShot();
  const s = shot.sentences.find((x) => x.id === sentenceId);
  if (!s) {
    return undefined;
  }
  let pos = -1;
  for (let i = 0; i < occurrence; i++) {
    pos = s.text.indexOf(text, pos + 1);
    if (pos < 0) {
      return undefined;
    }
  }
  const end = pos + text.length;
  const hit = s.tokens.filter((t) => t.span[0] < end && t.span[1] > pos);
  return hit.length ? Math.min(...hit.map((t) => t.startFrame)) : undefined;
};

/** 当前算法步骤（镜头 steps 里最后一个已到达的；第一个之前取第一个） */
export const useStepIndex = (): { step: number; sinceFrame: number; prevStep: number | null } => {
  const frame = useCurrentFrame();
  const { steps } = useShot();
  if (steps.length === 0) {
    return { step: 0, sinceFrame: 0, prevStep: null };
  }
  let i = 0;
  for (let k = 0; k < steps.length; k++) {
    if (steps[k].frame <= frame) {
      i = k;
    }
  }
  return { step: steps[i].step, sinceFrame: steps[i].frame, prevStep: i > 0 ? steps[i - 1].step : null };
};
