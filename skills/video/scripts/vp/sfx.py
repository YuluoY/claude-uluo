"""程序化微音效系统：纯 Python 标准库确定性合成 5 种柔和微音效、按语义事件采集并精准拼装音轨。

零第三方依赖、零本地模型、完全确定性（固定随机种子）。
5 种微音效均为 48kHz 16-bit 立体声 WAV，缓存于项目 `.vp/sfx/`：
- soft-click     (~18ms)  轻柔阻尼点击（提示点/列表项出现）
- subtle-pop     (~60ms)  柔和圆润气泡上升（卡片/气泡弹出）
- gentle-whoosh  (~220ms) 低频柔和气流感转场（普通镜头切换）
- warm-chime     (~320ms) 轻柔暖五度微钟声（新章节切换）
- type-tick      (~15ms)  轻脆打字声（代码/终端逐行显现）
"""
from __future__ import annotations

import array
import math
import random
import struct
import wave
from pathlib import Path
from typing import Iterable, Optional

from .errors import VPError
from .jsonutil import sha256_json
from .media import db_to_gain, decode_pcm
from .paths import Project
from .storyboard import Storyboard

SFX_NAMES = ("soft-click", "subtle-pop", "gentle-whoosh", "warm-chime", "type-tick")
SFX_SAMPLE_RATE = 48000
SFX_CHANNELS = 2
SFX_SAMPLE_BYTES = 2
SFX_VERSION = 1
AUTO_SFX_LEAD_SEC = 0.12
_SOFT_CLIP_KNEE = 0.90

_ZERO_CHUNK_FRAMES = 48000


def _soft_clip(val: float, knee: float = _SOFT_CLIP_KNEE) -> float:
    """C1 连续软削波：|val| <= knee 原样通过，超过 knee 平滑 tanh 趋近 ±1.0，无跳变爆音。"""
    a = abs(val)
    if a <= knee:
        return val
    headroom = 1.0 - knee
    shaped = knee + headroom * math.tanh((a - knee) / headroom)
    return shaped if val >= 0.0 else -shaped


def sfx_cache_dir(project: Project) -> Path:
    return project.vp_dir / "sfx"


def sfx_wav_path(project: Project) -> Path:
    return project.public_dir / "audio" / "sfx.wav"


def default_sfx_cfg(cfg: dict) -> dict:
    """兼容旧配置：audio.sfx 缺省时回退到默认参数。"""
    sfx = (cfg.get("audio") or {}).get("sfx")
    if isinstance(sfx, dict):
        return {
            "enabled": bool(sfx.get("enabled", True)),
            "auto": bool(sfx.get("auto", True)),
            "volumeDb": float(sfx.get("volumeDb", -21.0)),
            "minGapSec": float(sfx.get("minGapSec", 0.45)),
        }
    return {"enabled": True, "auto": True, "volumeDb": -21.0, "minGapSec": 0.45}


# ---------- 确定性微音效合成（48kHz 16-bit Stereo） ----------

def _fade_envelope(i: int, n: int, attack_n: int, release_n: int) -> float:
    """平滑余弦淡入淡出，消除起止爆音。"""
    gain = 1.0
    if attack_n > 0 and i < attack_n:
        gain *= 0.5 * (1.0 - math.cos(math.pi * i / attack_n))
    rem = n - 1 - i
    if release_n > 0 and rem < release_n:
        gain *= 0.5 * (1.0 - math.cos(math.pi * rem / release_n))
    return gain


def _normalize_stereo(left: list[float], right: list[float], target_peak: float) -> tuple[list[float], list[float]]:
    """去直流偏置并归一化到目标峰值，保留安全动态余量。"""
    n = len(left)
    if n == 0:
        return left, right
    mean_l = sum(left) / n
    mean_r = sum(right) / n
    l_centered = [x - mean_l for x in left]
    r_centered = [x - mean_r for x in right]
    peak = max(
        max((abs(x) for x in l_centered), default=0.0),
        max((abs(x) for x in r_centered), default=0.0),
    )
    if peak <= 1e-9:
        return l_centered, r_centered
    scale = target_peak / peak
    # 末尾强制平滑归零防止尾端 DC 阶跃
    tail = min(64, n // 4)
    out_l = [x * scale for x in l_centered]
    out_r = [x * scale for x in r_centered]
    for k in range(tail):
        w = 0.5 * (1.0 - math.cos(math.pi * k / tail))
        out_l[k] *= w
        out_r[k] *= w
        idx = n - 1 - k
        out_l[idx] *= w
        out_r[idx] *= w
    return out_l, out_r


def _synth_soft_click(sr: int = SFX_SAMPLE_RATE) -> tuple[list[float], list[float]]:
    """约 18ms 轻柔阻尼木质点击，低通柔和无刺耳高频。"""
    n = int(round(0.018 * sr))
    atk = max(1, int(round(0.0012 * sr)))
    rel = max(1, int(round(0.0035 * sr)))
    left = [0.0] * n
    right = [0.0] * n
    phi_hi = 0.0
    phi_lo = 0.0
    lp_l = 0.0
    lp_r = 0.0
    alpha = 0.34
    for i in range(n):
        t = i / sr
        env = math.exp(-t / 0.0042) * _fade_envelope(i, n, atk, rel)
        f_hi = 520.0 + 820.0 * math.exp(-t / 0.0032)
        f_lo = 310.0
        phi_hi += 2.0 * math.pi * f_hi / sr
        phi_lo += 2.0 * math.pi * f_lo / sr
        raw = (math.sin(phi_hi) * 0.72 + math.sin(phi_lo) * 0.38) * env
        # 极轻微立体声宽度（相位差 0.12 rad）
        raw_r = (math.sin(phi_hi + 0.12) * 0.72 + math.sin(phi_lo - 0.08) * 0.38) * env
        lp_l += alpha * (raw - lp_l)
        lp_r += alpha * (raw_r - lp_r)
        left[i] = lp_l
        right[i] = lp_r
    return _normalize_stereo(left, right, 0.52)


def _synth_subtle_pop(sr: int = SFX_SAMPLE_RATE) -> tuple[list[float], list[float]]:
    """约 60ms 柔和圆润气泡上升音。"""
    n = int(round(0.060 * sr))
    atk = max(1, int(round(0.005 * sr)))
    rel = max(1, int(round(0.010 * sr)))
    left = [0.0] * n
    right = [0.0] * n
    phi = 0.0
    for i in range(n):
        t = i / sr
        env = math.exp(-t / 0.017) * _fade_envelope(i, n, atk, rel)
        freq = 340.0 + 420.0 * (1.0 - math.exp(-t / 0.018))
        phi += 2.0 * math.pi * freq / sr
        base = math.sin(phi) + 0.12 * math.sin(2.0 * phi)
        left[i] = base * env * 0.98
        right[i] = (math.sin(phi + 0.09) + 0.12 * math.sin(2.0 * phi + 0.18)) * env * 0.98
    return _normalize_stereo(left, right, 0.54)


def _synth_gentle_whoosh(sr: int = SFX_SAMPLE_RATE) -> tuple[list[float], list[float]]:
    """约 220ms 低频柔和气流感转场，使用固定种子状态变量带通/低通扫频滤波。"""
    n = int(round(0.220 * sr))
    atk = max(1, int(round(0.035 * sr)))
    rel = max(1, int(round(0.055 * sr)))
    rng_l = random.Random(3017)
    rng_r = random.Random(3019)
    left = [0.0] * n
    right = [0.0] * n

    # 双通道 2-pole 状态变量滤波器（SVF）状态
    lp_l = bp_l = 0.0
    lp_r = bp_r = 0.0
    smooth_l = smooth_r = 0.0
    phi_air = 0.0
    q_inv = 1.0 / 1.35

    for i in range(n):
        u = i / max(1, n - 1)
        # 非对称柔滑钟形包络（峰值约在 38%）
        bell = (math.sin(math.pi * (u ** 0.82))) ** 1.65
        env = bell * _fade_envelope(i, n, atk, rel)

        # 温和低频扫频（220 Hz -> 640 Hz -> 240 Hz），杜绝刺耳高频嘶声
        fc = 220.0 + 420.0 * math.sin(math.pi * (u ** 0.85))
        f_coeff = min(0.45, 2.0 * math.sin(math.pi * fc / sr))

        wl = rng_l.uniform(-1.0, 1.0)
        wr = rng_r.uniform(-1.0, 1.0)
        # 共享一部分中心气流使声像紧凑自然
        mid_n = 0.65 * wl + 0.35 * wr
        nl = 0.72 * mid_n + 0.28 * wl
        nr = 0.72 * mid_n + 0.28 * wr

        hp_l = nl - lp_l - q_inv * bp_l
        bp_l += f_coeff * hp_l
        lp_l += f_coeff * bp_l

        hp_r = nr - lp_r - q_inv * bp_r
        bp_r += f_coeff * hp_r
        lp_r += f_coeff * bp_r

        # 额外一级低通让气流更丝滑
        smooth_l += 0.18 * (0.65 * bp_l + 0.35 * lp_l - smooth_l)
        smooth_r += 0.18 * (0.65 * bp_r + 0.35 * lp_r - smooth_r)

        # 极轻的空气基频微衬托
        air_f = 135.0 + 75.0 * math.sin(math.pi * u)
        phi_air += 2.0 * math.pi * air_f / sr
        air = 0.14 * math.sin(phi_air)

        # 极轻微左→右空间流动（±18%）
        pan = -0.18 + 0.36 * u
        gl = math.sqrt(0.5 * (1.0 - pan))
        gr = math.sqrt(0.5 * (1.0 + pan))

        left[i] = (smooth_l + air) * env * gl
        right[i] = (smooth_r + air) * env * gr
    return _normalize_stereo(left, right, 0.48)


def _synth_warm_chime(sr: int = SFX_SAMPLE_RATE) -> tuple[list[float], list[float]]:
    """约 320ms 轻柔暖五度微钟声（C5 + G5 + 轻柔 C4 基底），用于章节切换。"""
    n = int(round(0.320 * sr))
    rel = max(1, int(round(0.045 * sr)))
    left = [0.0] * n
    right = [0.0] * n

    # (频率 Hz, 起始延迟 s, 增益, 衰减 tau s, 声像 -1..1)
    voices = [
        (523.25, 0.000, 0.62, 0.105, -0.16),  # C5 主音
        (783.99, 0.022, 0.48, 0.095, +0.18),  # G5 纯五度
        (261.63, 0.000, 0.22, 0.120, 0.00),   # C4 暖低八度
        (1046.50, 0.010, 0.08, 0.055, +0.08), # C6 极轻泛音
    ]
    two_pi = 2.0 * math.pi
    for i in range(n):
        t = i / sr
        tail_w = _fade_envelope(i, n, 0, rel)
        sl = 0.0
        sr_val = 0.0
        for freq, delay, gain, tau, pan in voices:
            dt = t - delay
            if dt <= 0.0:
                continue
            # 5ms 柔和起音，消除敲击尖峰
            atk_w = 0.5 * (1.0 - math.cos(math.pi * min(1.0, dt / 0.005)))
            env = atk_w * math.exp(-dt / tau) * tail_w
            s = math.sin(two_pi * freq * dt) * gain * env
            gl = math.sqrt(0.5 * (1.0 - pan))
            gr = math.sqrt(0.5 * (1.0 + pan))
            sl += s * gl
            sr_val += s * gr
        left[i] = sl
        right[i] = sr_val
    return _normalize_stereo(left, right, 0.50)


def _synth_type_tick(sr: int = SFX_SAMPLE_RATE) -> tuple[list[float], list[float]]:
    """约 15ms 轻脆不刺耳打字微音。"""
    n = int(round(0.015 * sr))
    atk = max(1, int(round(0.0007 * sr)))
    rel = max(1, int(round(0.0025 * sr)))
    rng = random.Random(7129)
    left = [0.0] * n
    right = [0.0] * n

    lp = bp = 0.0
    f_coeff = 2.0 * math.sin(math.pi * 2300.0 / sr)
    q_inv = 1.0 / 2.2
    phi = 0.0

    for i in range(n):
        t = i / sr
        env = math.exp(-t / 0.0028) * _fade_envelope(i, n, atk, rel)
        noise = rng.uniform(-1.0, 1.0)
        hp = noise - lp - q_inv * bp
        bp += f_coeff * hp
        lp += f_coeff * bp

        freq = 920.0 + 960.0 * math.exp(-t / 0.0022)
        phi += 2.0 * math.pi * freq / sr
        body = math.sin(phi)
        s = (0.48 * bp + 0.52 * body) * env
        left[i] = s
        right[i] = (0.48 * bp + 0.52 * math.sin(phi + 0.10)) * env
    return _normalize_stereo(left, right, 0.48)


_SYNTH_FUNCS = {
    "soft-click": _synth_soft_click,
    "subtle-pop": _synth_subtle_pop,
    "gentle-whoosh": _synth_gentle_whoosh,
    "warm-chime": _synth_warm_chime,
    "type-tick": _synth_type_tick,
}


def _write_stereo_wav(left: list[float], right: list[float], out: Path, sr: int = SFX_SAMPLE_RATE) -> None:
    out.parent.mkdir(parents=True, exist_ok=True)
    pcm = array.array("h")
    for l_val, r_val in zip(left, right):
        il = max(-32767, min(32767, int(round(l_val * 32767.0))))
        ir = max(-32767, min(32767, int(round(r_val * 32767.0))))
        pcm.append(il)
        pcm.append(ir)
    if array.array("h", [1]).tobytes() != struct.pack("<h", 1):
        pcm.byteswap()
    tmp = out.with_name(out.name + ".tmp")
    with wave.open(str(tmp), "wb") as w:
        w.setnchannels(SFX_CHANNELS)
        w.setsampwidth(SFX_SAMPLE_BYTES)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())
    tmp.replace(out)


def generate_sfx(name: str, out: Path) -> Path:
    """合成指定名称的确定性微音效 WAV。"""
    fn = _SYNTH_FUNCS.get(name)
    if fn is None:
        raise VPError(f"未知微音效：{name}（可选：{', '.join(SFX_NAMES)}）")
    left, right = fn(SFX_SAMPLE_RATE)
    _write_stereo_wav(left, right, out, SFX_SAMPLE_RATE)
    return out


def ensure_sfx_bank(project: Project, names: Optional[Iterable[str]] = None) -> dict[str, Path]:
    """确保项目 `.vp/sfx/` 下所需微音效 WAV 已缓存就绪（按单文件版本校验，避免局部构建误标全库最新）。"""
    want = list(dict.fromkeys(names)) if names is not None else list(SFX_NAMES)
    cache = sfx_cache_dir(project)
    out: dict[str, Path] = {}
    ver_str = str(SFX_VERSION)
    for name in want:
        if name not in _SYNTH_FUNCS:
            raise VPError(f"未知微音效：{name}（可选：{', '.join(SFX_NAMES)}）")
        p = cache / f"{name}.wav"
        v_file = cache / f"{name}.ver"
        file_stale = not v_file.is_file() or v_file.read_text(encoding="utf-8").strip() != ver_str
        if file_stale or not p.is_file() or p.stat().st_size <= 44:
            generate_sfx(name, p)
            cache.mkdir(parents=True, exist_ok=True)
            v_file.write_text(ver_str, encoding="utf-8")
        out[name] = p
    return out


# ---------- 语义事件采集与防吵闹限流 ----------

def collect_sfx_events(
    cfg: dict,
    sb: Storyboard,
    shot_starts: list[float],
    cue_times: dict[tuple[str, str], float],
    total_sec: float,
) -> list[dict]:
    """按语义优先级采集 SFX 时刻并按 minGapSec 严格限流。

    优先级：手动 shot.sfx / cue.sfx (3) > 新章节首镜 warm-chime (2) > 普通镜头切换 gentle-whoosh (1) > 自动 cue soft-click (0)。
    """
    sfx_cfg = default_sfx_cfg(cfg)
    if not sfx_cfg["enabled"]:
        return []
    auto = sfx_cfg["auto"]
    min_gap = max(0.0, sfx_cfg["minGapSec"])
    max_time = max(0.0, total_sec - 0.05)

    candidates: list[dict] = []
    prev_chapter: Optional[str] = sb.shots[0].chapter if sb.shots else None

    for i, sh in enumerate(sb.shots):
        t_shot = min(max(0.0, shot_starts[i]), max_time)
        t_shot_auto = min(max(0.0, shot_starts[i] - AUTO_SFX_LEAD_SEC), max_time)
        if sh.sfx == "none":
            pass
        elif sh.sfx in _SYNTH_FUNCS:
            candidates.append({
                "time": round(t_shot, 4),
                "name": sh.sfx,
                "source": f"shot:{sh.id}",
                "kind": "manual",
                "priority": 3,
            })
        elif auto and i > 0:
            if sh.chapter and sh.chapter != prev_chapter:
                candidates.append({
                    "time": round(t_shot_auto, 4),
                    "name": "warm-chime",
                    "source": f"chapter:{sh.id}",
                    "kind": "auto",
                    "priority": 2,
                })
            else:
                candidates.append({
                    "time": round(t_shot_auto, 4),
                    "name": "gentle-whoosh",
                    "source": f"shot:{sh.id}",
                    "kind": "auto",
                    "priority": 1,
                })
        if sh.chapter:
            prev_chapter = sh.chapter

        for s in sh.sentences:
            for c in s.cues:
                t_cue = cue_times.get((sh.id, c.id))
                if t_cue is None:
                    continue
                t_clamped = min(max(0.0, t_cue), max_time)
                t_cue_auto = min(max(0.0, t_cue - AUTO_SFX_LEAD_SEC), max_time)
                if c.sfx == "none":
                    continue
                if c.sfx in _SYNTH_FUNCS:
                    candidates.append({
                        "time": round(t_clamped, 4),
                        "name": c.sfx,
                        "source": f"cue:{sh.id}/{c.id}",
                        "kind": "manual",
                        "priority": 3,
                    })
                elif auto:
                    candidates.append({
                        "time": round(t_cue_auto, 4),
                        "name": "soft-click",
                        "source": f"cue:{sh.id}/{c.id}",
                        "kind": "auto",
                        "priority": 0,
                    })

    # 高优先级事件优先占位，严格保证任意两个保留事件间隔 >= minGapSec
    candidates.sort(key=lambda e: (-e["priority"], e["time"], e["source"]))
    accepted: list[dict] = []
    for cand in candidates:
        if any(abs(cand["time"] - acc["time"]) < min_gap - 1e-6 for acc in accepted):
            continue
        accepted.append(cand)

    accepted.sort(key=lambda e: (e["time"], e["source"]))
    return [
        {"time": e["time"], "name": e["name"], "source": e["source"], "kind": e["kind"]}
        for e in accepted
    ]


# ---------- PCM 采样级拼装 audio/sfx.wav ----------

def _load_sfx_samples(path: Path, sample_rate: int, channels: int) -> array.array:
    """读取 SFX 为目标采样率/声道的 int16 采样数组。"""
    with wave.open(str(path), "rb") as w:
        if w.getframerate() == sample_rate and w.getnchannels() == channels and w.getsampwidth() == SFX_SAMPLE_BYTES:
            raw = w.readframes(w.getnframes())
        else:
            raw = decode_pcm(path, sample_rate, channels)
    samples = array.array("h")
    samples.frombytes(raw)
    if array.array("h", [1]).tobytes() != struct.pack("<h", 1):
        samples.byteswap()
    return samples


def _write_zero_frames(w: wave.Wave_write, frames: int, frame_bytes: int) -> None:
    rem = frames
    zero_block = b"\x00" * (_ZERO_CHUNK_FRAMES * frame_bytes)
    while rem > 0:
        step = min(rem, _ZERO_CHUNK_FRAMES)
        w.writeframes(zero_block if step == _ZERO_CHUNK_FRAMES else b"\x00" * (step * frame_bytes))
        rem -= step


def sfx_signature(events: list[dict], cfg: dict, total_sec: float) -> str:
    sfx_cfg = default_sfx_cfg(cfg)
    a = cfg["audio"]
    return sha256_json({
        "v": SFX_VERSION,
        "events": events,
        "volumeDb": sfx_cfg["volumeDb"],
        "sr": a["sampleRate"],
        "ch": a["channels"],
        "total": round(total_sec, 5),
    })


def write_sfx_track(
    project: Project,
    events: list[dict],
    out: Path,
    *,
    sample_rate: int,
    channels: int,
    total_sec: float,
    volume_db: float,
) -> None:
    """按采样位置精确叠加所有微音效并按 volumeDb 衰减，流式写出避免长视频高内存占用。"""
    total_frames = max(1, int(round(total_sec * sample_rate)))
    frame_bytes = SFX_SAMPLE_BYTES * channels
    gain = db_to_gain(volume_db)

    used_names = sorted({e["name"] for e in events})
    bank = ensure_sfx_bank(project, used_names) if used_names else {}
    clips: dict[str, tuple[array.array, int]] = {}
    for name, path in bank.items():
        arr = _load_sfx_samples(path, sample_rate, channels)
        clips[name] = (arr, len(arr) // channels)

    placements: list[tuple[int, int, array.array]] = []
    for ev in sorted(events, key=lambda e: e["time"]):
        arr, nframes = clips[ev["name"]]
        start = int(round(ev["time"] * sample_rate))
        if start >= total_frames or nframes <= 0:
            continue
        end = min(total_frames, start + nframes)
        placements.append((start, end, arr))

    # 合并重叠区间为活跃片段，静默区间直接流式写零
    spans: list[tuple[int, int, list[tuple[int, int, array.array]]]] = []
    for pl in placements:
        s0, s1, _ = pl
        if not spans or s0 > spans[-1][1]:
            spans.append((s0, s1, [pl]))
        else:
            prev_s0, prev_s1, items = spans[-1]
            items.append(pl)
            spans[-1] = (prev_s0, max(prev_s1, s1), items)

    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_name(out.stem + ".tmp.wav")
    need_swap = array.array("h", [1]).tobytes() != struct.pack("<h", 1)
    cursor = 0
    with wave.open(str(tmp), "wb") as w:
        w.setnchannels(channels)
        w.setsampwidth(SFX_SAMPLE_BYTES)
        w.setframerate(sample_rate)
        for span_start, span_end, items in spans:
            if span_start > cursor:
                _write_zero_frames(w, span_start - cursor, frame_bytes)
                cursor = span_start
            span_frames = span_end - span_start
            buf = [0.0] * (span_frames * channels)
            for s0, s1, arr in items:
                offset_frames = s0 - span_start
                copy_samples = (s1 - s0) * channels
                dst_base = offset_frames * channels
                for k in range(copy_samples):
                    buf[dst_base + k] += (arr[k] / 32767.0) * gain
            pcm = array.array("h")
            for val in buf:
                # C1 连续软削波保护，严禁爆音或溢出 int16
                val = _soft_clip(val)
                pcm.append(max(-32767, min(32767, int(round(val * 32767.0)))))
            if need_swap:
                pcm.byteswap()
            w.writeframes(pcm.tobytes())
            cursor = span_end
        if cursor < total_frames:
            _write_zero_frames(w, total_frames - cursor, frame_bytes)
    tmp.replace(out)
