"""语音转写与外部时间轴导入（零本地 AI 模型）。

支持两种模式：
1. 外部字幕/JSON 时间轴导入（.srt / .vtt / .json），无需任何模型调用；
2. 在线 OpenAI 兼容语音转写 API（环境变量 OPENAI_API_KEY 或 ASR_API_KEY + 可选 ASR_API_BASE_URL），
   严禁在本机下载或运行本地模型。
"""
from __future__ import annotations

import json
import os
import re
import urllib.request
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

from .errors import VPError
from .timing import Word


@dataclass
class Segment:
    start: float
    end: float
    text: str
    words: list[Word] = field(default_factory=list)


def available_backend(preference: str = "auto") -> Optional[str]:
    """返回可用的在线/外部转写后端；严禁本机本地模型。"""
    if preference in ("external", "srt", "json"):
        return "external"
    if os.environ.get("ASR_API_KEY") or os.environ.get("OPENAI_API_KEY"):
        return "cloud-api"
    return None


def require_backend(preference: str) -> str:
    b = available_backend(preference)
    if b is None:
        raise VPError(
            "未配置在线语音转写 API（请设置 OPENAI_API_KEY 或 ASR_API_KEY），"
            "或直接提供已有的 .srt / .json 字幕时间轴文件（本工具不运行本机本地语音模型）。"
        )
    return b


def _parse_srt_time(ts: str) -> float:
    h, m, s = ts.replace(",", ".").split(":")
    return int(h) * 3600 + int(m) * 60 + float(s)


def load_external_transcript(path: Path) -> list[Segment]:
    """从外部 .srt / .vtt / .json 载入分段与词级时间轴。"""
    if not path.exists():
        raise VPError(f"外部字幕/转写文件不存在：{path}")
    raw = path.read_text(encoding="utf-8")
    if path.suffix.lower() == ".json":
        data = json.loads(raw)
        items = data.get("segments", data) if isinstance(data, dict) else data
        segs: list[Segment] = []
        for seg in items:
            words = [
                Word(str(w["word"]).strip(), float(w["start"]), float(w["end"]))
                for w in seg.get("words", [])
                if str(w.get("word", "")).strip()
            ]
            segs.append(Segment(float(seg["start"]), float(seg["end"]), str(seg["text"]).strip(), words))
        return segs

    # Parse SRT / VTT
    blocks = re.split(r"\r?\n\r?\n+", raw.strip())
    segs = []
    for blk in blocks:
        lines = [ln.strip() for ln in blk.splitlines() if ln.strip()]
        ts_idx = next((i for i, ln in enumerate(lines) if "-->" in ln), None)
        if ts_idx is None:
            continue
        m = re.search(r"(\d{2}:\d{2}:\d{2}[,.]\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}[,.]\d{3})", lines[ts_idx])
        if not m:
            continue
        start, end = _parse_srt_time(m.group(1)), _parse_srt_time(m.group(2))
        text = " ".join(lines[ts_idx + 1:]).strip()
        if not text:
            continue
        chars = [c for c in text if not c.isspace()]
        step = (end - start) / max(1, len(chars))
        words = [Word(ch, start + i * step, start + (i + 1) * step) for i, ch in enumerate(chars)]
        segs.append(Segment(start, end, text, words))
    return segs


def _transcribe_cloud_api(path: Path, asr_cfg: dict, initial_prompt: Optional[str]) -> list[Segment]:
    api_key = os.environ.get("ASR_API_KEY") or os.environ.get("OPENAI_API_KEY")
    if not api_key:
        raise VPError("缺少在线转写凭证：请设置 OPENAI_API_KEY 或 ASR_API_KEY。")
    base_url = (os.environ.get("ASR_API_BASE_URL") or "https://api.openai.com/v1").rstrip("/")
    model = asr_cfg.get("model") or "whisper-1"
    lang = asr_cfg.get("language") or "zh"

    boundary = f"----vpboundary{uuid.uuid4().hex}"
    fields = [
        ("model", model),
        ("response_format", "verbose_json"),
        ("timestamp_granularities[]", "word"),
        ("timestamp_granularities[]", "segment"),
        ("language", lang),
    ]
    if initial_prompt:
        fields.append(("prompt", initial_prompt))

    body = bytearray()
    for name, val in fields:
        body.extend(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{val}\r\n".encode("utf-8"))
    body.extend(
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{path.name}\"\r\n"
        f"Content-Type: application/octet-stream\r\n\r\n".encode("utf-8")
    )
    body.extend(path.read_bytes())
    body.extend(f"\r\n--{boundary}--\r\n".encode("utf-8"))

    req = urllib.request.Request(
        f"{base_url}/audio/transcriptions",
        data=bytes(body),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": f"multipart/form-data; boundary={boundary}",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            result = json.loads(resp.read().decode("utf-8"))
    except Exception as exc:
        raise VPError(f"在线语音转写 API 请求失败：{exc}") from exc

    raw_words = [
        Word(str(w["word"]).strip(), float(w["start"]), float(w["end"]))
        for w in result.get("words", [])
        if str(w.get("word", "")).strip()
    ]
    segs: list[Segment] = []
    for seg in result.get("segments", []):
        s0, s1 = float(seg["start"]), float(seg["end"])
        seg_words = [w for w in raw_words if w.start >= s0 - 0.05 and w.end <= s1 + 0.05]
        segs.append(Segment(s0, s1, str(seg["text"]).strip(), seg_words))
    return segs


def transcribe(path: Path, asr_cfg: dict, *, initial_prompt: Optional[str] = None) -> list[Segment]:
    if path.suffix.lower() in (".srt", ".vtt", ".json"):
        return load_external_transcript(path)
    ext_file = asr_cfg.get("externalTranscript")
    if ext_file:
        return load_external_transcript(Path(ext_file))
    backend = require_backend(asr_cfg.get("engine", "auto"))
    if backend == "external":
        raise VPError("请提供 .srt / .vtt / .json 外部字幕文件路径。")
    prompt = initial_prompt if initial_prompt is not None else (asr_cfg.get("initialPrompt") or None)
    return _transcribe_cloud_api(path, asr_cfg, prompt)


def all_words(segments: list[Segment]) -> list[Word]:
    return [w for s in segments for w in s.words]
