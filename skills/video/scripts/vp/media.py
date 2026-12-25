"""ffmpeg / ffprobe 的薄封装：探测、解码、静音检测、响度测量、黑帧与静止检测、抽帧。"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Optional, Sequence

from .errors import VPError

_FLOAT = r"(-?[0-9]+(?:\.[0-9]+)?(?:e[-+]?[0-9]+)?)"


def require_tool(name: str, hint: str = "") -> str:
    path = shutil.which(name)
    if not path:
        raise VPError(f"找不到 {name}。{hint or '请先安装后重试。'}")
    return path


def ffmpeg_bin() -> str:
    return require_tool("ffmpeg", "macOS：brew install ffmpeg；Ubuntu：apt install ffmpeg")


def ffprobe_bin() -> str:
    return require_tool("ffprobe", "ffprobe 随 ffmpeg 一起安装")


def run(cmd: Sequence[str], *, what: str, input_bytes: Optional[bytes] = None, capture: bool = True) -> subprocess.CompletedProcess:
    """运行命令；失败时把 stderr 末尾附进错误信息。"""
    try:
        proc = subprocess.run(
            list(cmd),
            input=input_bytes,
            stdout=subprocess.PIPE if capture else None,
            stderr=subprocess.PIPE if capture else None,
            check=False,
        )
    except FileNotFoundError:
        raise VPError(f"{what}失败：找不到可执行文件 {cmd[0]}") from None
    if proc.returncode != 0:
        tail = ""
        if capture and proc.stderr:
            tail = "\n" + "\n".join(proc.stderr.decode("utf-8", "replace").strip().splitlines()[-15:])
        raise VPError(f"{what}失败（退出码 {proc.returncode}）：{' '.join(map(str, cmd[:6]))} …{tail}")
    return proc


def ffmpeg(args: Sequence[str], *, what: str, input_bytes: Optional[bytes] = None) -> subprocess.CompletedProcess:
    return run([ffmpeg_bin(), "-hide_banner", "-nostdin", *args], what=what, input_bytes=input_bytes)


def stderr_text(proc: subprocess.CompletedProcess) -> str:
    return (proc.stderr or b"").decode("utf-8", "replace")


# ---------- 探测 ----------

@dataclass
class VideoInfo:
    width: int
    height: int
    fps: float
    fps_fraction: str
    duration: float
    codec: str
    pix_fmt: str
    color_range: str
    has_audio: bool
    audio_codec: Optional[str]
    sample_rate: Optional[int]
    channels: Optional[int]
    subtitle_codecs: list[str]


def probe(path: Path) -> dict:
    proc = run(
        [ffprobe_bin(), "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(path)],
        what=f"探测 {path}",
    )
    try:
        return json.loads(proc.stdout.decode("utf-8", "replace"))
    except json.JSONDecodeError:
        raise VPError(f"ffprobe 输出无法解析：{path}") from None


def duration_of(path: Path) -> float:
    info = probe(path)
    fmt_dur = info.get("format", {}).get("duration")
    if fmt_dur is not None:
        return float(fmt_dur)
    for s in info.get("streams", []):
        if s.get("duration") is not None:
            return float(s["duration"])
    raise VPError(f"无法获得时长：{path}")


def parse_fraction(text: str) -> float:
    if "/" in text:
        num, den = text.split("/", 1)
        d = float(den)
        return float(num) / d if d else 0.0
    return float(text)


def video_info(path: Path) -> VideoInfo:
    info = probe(path)
    streams = info.get("streams", [])
    v = next((s for s in streams if s.get("codec_type") == "video" and not s.get("disposition", {}).get("attached_pic")), None)
    if v is None:
        raise VPError(f"{path} 里没有视频流")
    a = next((s for s in streams if s.get("codec_type") == "audio"), None)
    subs = [s.get("codec_name", "") for s in streams if s.get("codec_type") == "subtitle"]
    rate = v.get("avg_frame_rate") or v.get("r_frame_rate") or "0/1"
    if parse_fraction(rate) <= 0:
        rate = v.get("r_frame_rate") or "0/1"
    dur = info.get("format", {}).get("duration") or v.get("duration") or 0
    return VideoInfo(
        width=int(v["width"]),
        height=int(v["height"]),
        fps=parse_fraction(rate),
        fps_fraction=rate,
        duration=float(dur),
        codec=v.get("codec_name", ""),
        pix_fmt=v.get("pix_fmt", ""),
        color_range=v.get("color_range", "unknown"),
        has_audio=a is not None,
        audio_codec=a.get("codec_name") if a else None,
        sample_rate=int(a["sample_rate"]) if a and a.get("sample_rate") else None,
        channels=int(a["channels"]) if a and a.get("channels") else None,
        subtitle_codecs=subs,
    )


# ---------- 音频 ----------

def decode_pcm(path: Path, sample_rate: int, channels: int) -> bytes:
    """解码为 s16le 交错 PCM（整段读入内存；用于单句配音，长度有限）。"""
    proc = ffmpeg(
        ["-i", str(path), "-vn", "-f", "s16le", "-acodec", "pcm_s16le", "-ar", str(sample_rate), "-ac", str(channels), "-"],
        what=f"解码 {path.name}",
    )
    return proc.stdout


def speech_bounds(path: Path, *, noise_db: float = -45.0, min_silence: float = 0.08) -> tuple[float, float, float]:
    """返回（有声起点, 有声终点, 文件时长）。整段静音时起终点都为 0。"""
    proc = ffmpeg(
        ["-i", str(path), "-vn", "-af", f"silencedetect=noise={noise_db}dB:d={min_silence}", "-f", "null", "-"],
        what=f"静音检测 {path.name}",
    )
    text = stderr_text(proc)
    total = duration_of(path)
    starts = [float(x) for x in re.findall(r"silence_start: " + _FLOAT, text)]
    ends = [float(x) for x in re.findall(r"silence_end: " + _FLOAT, text)]
    intervals: list[tuple[float, float]] = []
    for i, s in enumerate(starts):
        e = ends[i] if i < len(ends) else total
        intervals.append((max(0.0, s), min(total, e)))
    head = 0.0
    tail = total
    if intervals and intervals[0][0] <= 0.02:
        head = intervals[0][1]
    if intervals and intervals[-1][1] >= total - 0.02:
        tail = intervals[-1][0]
    if tail <= head:
        return 0.0, 0.0, total
    return head, tail, total


def mean_volume_db(path: Path) -> Optional[float]:
    proc = ffmpeg(["-i", str(path), "-vn", "-af", "volumedetect", "-f", "null", "-"], what=f"音量探测 {path.name}")
    m = re.search(r"mean_volume: " + _FLOAT + " dB", stderr_text(proc))
    return float(m.group(1)) if m else None


def measure_loudnorm(path: Path, target_i: float, target_tp: float, target_lra: float, pre_filter: str = "") -> dict:
    """loudnorm 第一遍：测量。返回 input_i / input_tp / input_lra / input_thresh / target_offset。"""
    chain = (pre_filter + "," if pre_filter else "") + f"loudnorm=I={target_i}:TP={target_tp}:LRA={target_lra}:print_format=json"
    proc = ffmpeg(["-i", str(path), "-vn", "-af", chain, "-f", "null", "-"], what=f"响度测量 {path.name}")
    text = stderr_text(proc)
    start = text.rfind("{")
    end = text.rfind("}")
    if start < 0 or end < start:
        raise VPError(f"loudnorm 没有输出测量结果：{path}")
    try:
        data = json.loads(text[start:end + 1])
    except json.JSONDecodeError:
        raise VPError(f"loudnorm 测量结果无法解析：{path}") from None
    return data


def loudnorm_filter(measured: dict, target_i: float, target_tp: float, target_lra: float) -> str:
    """loudnorm 第二遍的滤镜串（linear 模式）。测得的值为 -inf（整段静音）时返回空串，表示跳过。"""
    keys = ("input_i", "input_tp", "input_lra", "input_thresh", "target_offset")
    vals = {}
    for k in keys:
        v = str(measured.get(k, ""))
        if v in ("", "-inf", "inf", "nan"):
            return ""
        vals[k] = v
    return (
        f"loudnorm=I={target_i}:TP={target_tp}:LRA={target_lra}"
        f":measured_I={vals['input_i']}:measured_TP={vals['input_tp']}:measured_LRA={vals['input_lra']}"
        f":measured_thresh={vals['input_thresh']}:offset={vals['target_offset']}:linear=true"
    )


def integrated_loudness(path: Path) -> Optional[float]:
    proc = ffmpeg(["-i", str(path), "-vn", "-af", "ebur128=framelog=quiet", "-f", "null", "-"], what=f"响度统计 {path.name}")
    text = stderr_text(proc)
    m = re.findall(r"I:\s+" + _FLOAT + r" LUFS", text)
    return float(m[-1]) if m else None


# ---------- 视频检测 ----------

def detect_black(path: Path, min_sec: float, pix_th: float) -> list[tuple[float, float]]:
    proc = ffmpeg(
        ["-i", str(path), "-an", "-vf", f"blackdetect=d={min_sec}:pix_th={pix_th}", "-f", "null", "-"],
        what="黑帧检测",
    )
    out = []
    for m in re.finditer(r"black_start:" + _FLOAT + r" black_end:" + _FLOAT, stderr_text(proc)):
        out.append((float(m.group(1)), float(m.group(2))))
    return out


def detect_freeze(path: Path, min_sec: float) -> list[tuple[float, float]]:
    proc = ffmpeg(
        ["-i", str(path), "-an", "-vf", f"freezedetect=n=-60dB:d={min_sec}", "-f", "null", "-"],
        what="静止画面检测",
    )
    text = stderr_text(proc)
    starts = [float(x) for x in re.findall(r"freeze_start: " + _FLOAT, text)]
    ends = [float(x) for x in re.findall(r"freeze_end: " + _FLOAT, text)]
    dur = None
    out = []
    for i, s in enumerate(starts):
        if i < len(ends):
            out.append((s, ends[i]))
        else:
            if dur is None:
                dur = duration_of(path)
            out.append((s, dur))
    return out


def _read_exact(stream, size: int) -> bytes:
    """从管道流中读满 size 字节；到达 EOF 时返回已读字节（不足 size 表示结束）。"""
    buf = bytearray()
    while len(buf) < size:
        chunk = stream.read(size - len(buf))
        if not chunk:
            break
        buf.extend(chunk)
    return bytes(buf)


def measure_shot_motion(
    video: Path,
    shots: Sequence[dict],
    *,
    sample_fps: float = 4.0,
    crop_y: tuple[float, float] = (0.08, 0.84),
    diff_th: int = 8,
    min_changed_ratio: float = 0.004,
) -> list[dict]:
    """像素级画面动态率检测：单次 ffmpeg 管道抽样灰度缩略帧（裁掉顶部章节条与底部字幕带），
    统计每个镜头稳态窗口 [start + tr_sec + 0.5, end - 0.2] 的有效动态占比与最长连续静止秒数。
    """
    if sample_fps <= 0:
        raise VPError(f"sample_fps 必须大于 0：{sample_fps}")
    y0, y1 = float(crop_y[0]), float(crop_y[1])
    if not (0.0 <= y0 < y1 <= 1.0):
        raise VPError(f"crop_y 不合法：{crop_y}")
    if not shots:
        return []

    w, h = 160, 90
    frame_size = w * h
    vf = f"fps={sample_fps:g},crop=iw:ih*{y1 - y0:.4f}:0:ih*{y0:.4f},scale={w}:{h},format=gray"
    cmd = [
        ffmpeg_bin(), "-hide_banner", "-nostdin", "-v", "error",
        "-i", str(video), "-an", "-sn",
        "-vf", vf, "-f", "rawvideo", "-pix_fmt", "gray", "-",
    ]

    intervals: list[tuple[float, float]] = []
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    stderr_bytes = b""
    try:
        assert proc.stdout is not None and proc.stderr is not None
        prev: Optional[bytes] = None
        frame_idx = 0
        while True:
            cur = _read_exact(proc.stdout, frame_size)
            if len(cur) < frame_size:
                break
            if prev is not None:
                if prev == cur:
                    ratio = 0.0
                else:
                    changed = sum(1 for a, b in zip(prev, cur) if (a - b if a >= b else b - a) > diff_th)
                    ratio = changed / frame_size
                t_mid = (frame_idx - 0.5) / sample_fps
                intervals.append((t_mid, ratio))
            prev = cur
            frame_idx += 1
        proc.stdout.close()
        stderr_bytes = proc.stderr.read()
        proc.stderr.close()
        rc = proc.wait()
    except BaseException:
        proc.kill()
        proc.wait()
        raise
    finally:
        for stream in (proc.stdout, proc.stderr):
            if stream is not None and not stream.closed:
                try:
                    stream.close()
                except OSError:
                    pass

    if rc != 0:
        tail = "\n".join(stderr_bytes.decode("utf-8", "replace").strip().splitlines()[-10:])
        raise VPError(f"画面动态率检测失败（退出码 {rc}）" + (f"：\n{tail}" if tail else ""))

    dt = 1.0 / sample_fps
    results: list[dict] = []
    for sh in shots:
        shot_id = str(sh["id"])
        start = float(sh["start"])
        end = float(sh["end"])
        duration = max(0.0, end - start)
        tr = sh.get("transition") or {}
        if "durationSec" in tr and tr["durationSec"] is not None:
            tr_sec = float(tr["durationSec"])
        else:
            tr_frames = int(tr.get("durationInFrames") or 0)
            dur_frames = int(sh.get("durationInFrames") or 0)
            shot_fps = (dur_frames / duration) if (duration > 0 and dur_frames > 0) else 30.0
            tr_sec = tr_frames / shot_fps if shot_fps > 0 else 0.0

        win_start = start + tr_sec + 0.5
        win_end = end - 0.2
        if win_end <= win_start:
            results.append({
                "shotId": shot_id,
                "durationSec": round(duration, 3),
                "windowSec": 0.0,
                "samples": 0,
                "activeRatio": 1.0,
                "longestStaticSec": 0.0,
                "meanChangedRatio": 0.0,
            })
            continue

        win_ratios = [r for t_mid, r in intervals if win_start <= t_mid <= win_end]
        if not win_ratios:
            results.append({
                "shotId": shot_id,
                "durationSec": round(duration, 3),
                "windowSec": round(win_end - win_start, 3),
                "samples": 0,
                "activeRatio": 1.0,
                "longestStaticSec": 0.0,
                "meanChangedRatio": 0.0,
            })
            continue

        active_cnt = 0
        cur_static = 0
        max_static = 0
        for r in win_ratios:
            if r >= min_changed_ratio:
                active_cnt += 1
                cur_static = 0
            else:
                cur_static += 1
                if cur_static > max_static:
                    max_static = cur_static
        results.append({
            "shotId": shot_id,
            "durationSec": round(duration, 3),
            "windowSec": round(win_end - win_start, 3),
            "samples": len(win_ratios),
            "activeRatio": round(active_cnt / len(win_ratios), 4),
            "longestStaticSec": round(max_static * dt, 3),
            "meanChangedRatio": round(sum(win_ratios) / len(win_ratios), 5),
        })
    return results


def extract_frame(video: Path, at_sec: float, out: Path) -> None:
    out.parent.mkdir(parents=True, exist_ok=True)
    ffmpeg(
        ["-y", "-ss", f"{max(0.0, at_sec):.3f}", "-i", str(video), "-frames:v", "1", "-q:v", "3", str(out)],
        what=f"抽帧 {out.name}",
    )


def db_to_gain(db: float) -> float:
    return 10 ** (db / 20.0)
