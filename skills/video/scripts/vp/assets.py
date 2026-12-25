"""多素材与图解 CLI 子系统（零本地模型、纯 Python 标准库 + ffmpeg/ffprobe + 同仓 diagram.py）。

提供 6 个能力：
- icon    Iconify 零密钥检索与下载（自动注入主题强调色 + SVG 安全净化）-> public/assets/icons/<name>.svg
- photo   Wikimedia Commons / Openverse 免密钥检索（可选 Unsplash/Pexels/Pixabay 环境变量增强）-> public/assets/images/<name>.<ext>
- meme    Imgflip 零密钥经典模板模糊匹配（含中英文情绪词映射；可选 Giphy/Klipy 动图）-> public/assets/images|clips/
- fetch   安全下载指定图片/动图/SVG/视频 URL（GIF/动图 WebP 自动转确定性 MP4）
- diagram 调用同仓 skills/diagram/scripts/diagram.py 按项目主题渲染透明 PNG -> public/assets/diagrams/<name>.png
- list    读取 public/assets/manifest.jsonl 输出已落盘素材清单

安全与质量闸门：
- 仅允许 http/https，DNS 解析 + 私有/回环/链路本地 IP 拒绝（含重定向二次校验防 SSRF）
- 拦截主流水印图库域名（shutterstock/gettyimages/istockphoto/dreamstime/alamy/123rf/vcg）
- 检验真实 Content-Type 与头字节/ffprobe 分辨率（photo 长边 < 640 拒绝）
- 网络失败或无结果时绝不写空/残缺文件，返回非零退出码与清晰回退提示
"""
from __future__ import annotations

import difflib
import hashlib
import html
import ipaddress
import json
import os
import re
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from . import styles as styles_mod
from .config import load_project_config
from .errors import VPError
from .jsonutil import sha256_file, write_bytes
from .media import ffmpeg, probe
from .paths import SKILL_ROOT, Project

USER_AGENT = "video-skill/3.0 (Agent Video Asset Fetcher; contact@agent-skills.example)"
FALLBACK_HINT = "fallback: use diagram or inline SVG"
REQUEST_TIMEOUT_SEC = 20
MAX_SVG_BYTES = 2 * 1024 * 1024
MAX_IMAGE_BYTES = 25 * 1024 * 1024
MAX_MEDIA_BYTES = 60 * 1024 * 1024
MIN_PHOTO_LONG_EDGE = 640

ICONIFY_PREFIXES = ("lucide", "tabler", "ph", "mdi", "simple-icons")
ICONIFY_LICENSES = {
    "lucide": "ISC",
    "tabler": "MIT",
    "ph": "MIT",
    "mdi": "Apache-2.0",
    "simple-icons": "CC0-1.0",
}

WATERMARK_DOMAINS = (
    "shutterstock.com",
    "gettyimages.com",
    "istockphoto.com",
    "dreamstime.com",
    "alamy.com",
    "123rf.com",
    "vcg.com",
)
WATERMARK_BRANDS = (
    "shutterstock",
    "gettyimages",
    "istockphoto",
    "dreamstime",
    "alamy",
    "123rf",
)

DANGEROUS_SVG_TAGS = frozenset({
    "script",
    "foreignobject",
    "image",
    "feimage",
    "style",
    "animate",
    "animatetransform",
    "animatemotion",
    "animatecolor",
    "set",
    "iframe",
    "object",
    "embed",
    "audio",
    "video",
})
_INTERNAL_FRAGMENT_RE = re.compile(r"^#[A-Za-z_][A-Za-z0-9_.:-]*$")
_CSS_URL_ARG_RE = re.compile(r"url\s*\(([^)]*)\)", re.IGNORECASE)
_SVG_DOCTYPE_ENTITY_RE = re.compile(r"<!\s*(?:doctype|entity)\b", re.IGNORECASE)

# 中英文常见情绪/语义关键词 → Imgflip 经典模板检索词映射
MEME_KEYWORD_MAP: dict[str, tuple[str, ...]] = {
    "shocked": ("surprised pikachu", "pikachu", "blinking white guy", "mother of god"),
    "surprised": ("surprised pikachu", "pikachu", "blinking white guy"),
    "震惊": ("surprised pikachu", "pikachu", "blinking white guy", "mother of god"),
    "惊呆": ("surprised pikachu", "pikachu", "blinking white guy"),
    "懵": ("confused", "math lady", "blinking white guy", "surprised pikachu"),
    "thinking": ("roll safe", "thinking", "math lady", "futurama fry", "confused"),
    "confused": ("math lady", "confused", "futurama fry", "blinking white guy"),
    "思考": ("roll safe", "thinking", "math lady", "futurama fry"),
    "疑惑": ("math lady", "futurama fry", "confused", "blinking white guy"),
    "迷惑": ("math lady", "confused", "futurama fry"),
    "waiting": ("waiting skeleton", "pablo escobar", "skeleton", "sad pablo"),
    "wait": ("waiting skeleton", "pablo escobar", "skeleton"),
    "等待": ("waiting skeleton", "pablo escobar", "skeleton"),
    "慢": ("waiting skeleton", "pablo escobar", "skeleton"),
    "加载": ("waiting skeleton", "pablo escobar"),
    "burn": ("this is fine", "disaster girl", "elmo", "fire"),
    "fire": ("this is fine", "disaster girl", "elmo"),
    "fine": ("this is fine", "disaster girl"),
    "崩溃": ("this is fine", "disaster girl", "hide the pain harold"),
    "着火": ("this is fine", "disaster girl"),
    "翻车": ("this is fine", "disaster girl", "bike fall"),
    "爆炸": ("mind blown", "disaster girl", "this is fine"),
    "money": ("shut up and take my money", "stonks", "money"),
    "钱": ("shut up and take my money", "stonks"),
    "付费": ("shut up and take my money", "stonks"),
    "涨": ("stonks", "money"),
    "choice": ("two buttons", "drake", "distracted boyfriend", "left exit 12"),
    "choose": ("two buttons", "drake", "left exit 12"),
    "选择": ("two buttons", "drake", "distracted boyfriend", "left exit 12"),
    "对比": ("drake", "two buttons", "buff doge", "same picture"),
    "纠结": ("two buttons", "sweating", "distracted boyfriend"),
    "fast": ("stonks", "running away balloon", "fast", "gru"),
    "极快": ("stonks", "running away balloon", "fast"),
    "加速": ("stonks", "running away balloon"),
    "起飞": ("stonks", "expanding brain"),
    "same": ("spiderman pointing", "same picture", "corporate"),
    "一样": ("spiderman pointing", "same picture"),
    "甩锅": ("spiderman pointing", "bike fall"),
    "upgrade": ("expanding brain", "drake", "tuxedo winnie"),
    "进化": ("expanding brain", "tuxedo winnie", "drake"),
    "升级": ("expanding brain", "tuxedo winnie", "drake"),
    "secret": ("always has been", "disaster girl", "batman slapping"),
    "危险": ("disaster girl", "this is fine", "ralph", "chuckles"),
    "陷阱": ("always has been", "admiral ackbar", "bike fall"),
    "pain": ("hide the pain harold", "sad pablo", "clown"),
    "尴尬": ("hide the pain harold", "clown", "awkward"),
    "change": ("change my mind", "hard to swallow pills", "scroll of truth"),
    "真理": ("change my mind", "hard to swallow pills", "scroll of truth"),
    "成功": ("success kid", "leonardo dicaprio", "stonks"),
    "简单": ("one does not simply", "easy", "drake"),
}

_EXT_BY_MIME = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/svg+xml": ".svg",
    "video/mp4": ".mp4",
    "video/webm": ".webm",
    "video/quicktime": ".mov",
}


def _fail(msg: str) -> VPError:
    return VPError(f"{msg}\n{FALLBACK_HINT}")


def assets_dir(project: Project) -> Path:
    return project.public_dir / "assets"


def manifest_path(project: Project) -> Path:
    return assets_dir(project) / "manifest.jsonl"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _safe_name(raw: Optional[str], fallback: str = "asset") -> str:
    if raw is not None and raw.strip():
        text = raw.strip()
        if "/" in text or "\\" in text or ".." in text:
            raise VPError(f"--out 只能是文件名，不能包含路径分隔符或 ..：{raw}")
    else:
        text = (fallback or "asset").strip()
    # 去掉末尾扩展名，由实际内容类型决定
    stem = re.sub(r"\.(svg|png|jpe?g|webp|gif|mp4|webm|mov)$", "", text, flags=re.IGNORECASE)
    slug = re.sub(r"[^A-Za-z0-9_-]+", "-", stem).strip("-_").lower()
    if not slug:
        # 对纯中文查询使用稳定短哈希避免文件名空或冲突
        digest = hashlib.sha256((raw or fallback or "asset").encode("utf-8")).hexdigest()[:8]
        return f"asset-{digest}"
    return slug[:64]


def _public_rel(project: Project, path: Path) -> str:
    return path.resolve().relative_to(project.public_dir.resolve()).as_posix()


def _append_manifest(project: Project, entry: dict) -> None:
    mp = manifest_path(project)
    mp.parent.mkdir(parents=True, exist_ok=True)
    line = (json.dumps(entry, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
    try:
        import fcntl
    except ImportError:  # Windows 兼容
        fcntl = None
    with open(mp, "ab") as f:
        if fcntl is not None:
            fcntl.flock(f.fileno(), fcntl.LOCK_EX)
        try:
            f.write(line)
            f.flush()
            os.fsync(f.fileno())
        finally:
            if fcntl is not None:
                fcntl.flock(f.fileno(), fcntl.LOCK_UN)


def _strip_html(text: str) -> str:
    cleaned = re.sub(r"<[^>]+>", " ", text or "")
    cleaned = html.unescape(cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()


# ---------- SSRF / 水印域名 / 安全下载 ----------

def _is_watermark_host(host: str) -> bool:
    h = host.lower().rstrip(".")
    for dom in WATERMARK_DOMAINS:
        if h == dom or h.endswith("." + dom):
            return True
    labels = h.split(".")
    for brand in WATERMARK_BRANDS:
        if brand in labels:
            return True
    return False


def _is_blocked_ip(ip_str: str) -> bool:
    ip = ipaddress.ip_address(ip_str)
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    return (
        (not ip.is_global)
        or ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def validate_remote_url(url: str) -> urllib.parse.ParseResult:
    """校验远程 URL：仅 http/https、禁止水印图库域名、DNS 解析拒绝内网/回环/链路本地 IP。"""
    parsed = urllib.parse.urlparse(url.strip())
    if parsed.scheme not in ("http", "https"):
        raise VPError(f"不允许的协议（仅允许 http/https）：{url}")
    host = (parsed.hostname or "").strip().lower()
    if not host:
        raise VPError(f"URL 缺少主机名：{url}")
    if host in ("localhost", "localhost.localdomain") or host.endswith((".local", ".internal")):
        raise VPError(f"安全拦截：禁止访问本地主机 {host}")
    if _is_watermark_host(host):
        raise VPError(f"安全拦截：拒绝水印图库域名 {host}")

    # 直接 IP 字面量先检查
    try:
        ipaddress.ip_address(host)
    except ValueError:
        pass
    else:
        if _is_blocked_ip(host):
            raise VPError(f"安全拦截：拒绝访问私有/回环/保留 IP {host}")
        return parsed

    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise _fail(f"无法解析域名 {host}：{exc}") from exc
    if not infos:
        raise _fail(f"域名 {host} 未返回任何可用 IP")
    for info in infos:
        addr = info[4][0]
        if _is_blocked_ip(addr):
            raise VPError(f"安全拦截：域名 {host} 解析到受限内网/回环 IP（{addr}）")
    return parsed


def _origin_of(parsed: urllib.parse.ParseResult) -> tuple[str, str, int]:
    scheme = (parsed.scheme or "").lower()
    host = (parsed.hostname or "").lower()
    port = parsed.port or (443 if scheme == "https" else 80)
    return scheme, host, port


class _SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        resolved = urllib.parse.urljoin(req.full_url, newurl)
        new_parsed = validate_remote_url(resolved)
        old_parsed = urllib.parse.urlparse(req.full_url)
        new_req = super().redirect_request(req, fp, code, msg, headers, resolved)
        if new_req is not None and _origin_of(old_parsed) != _origin_of(new_parsed):
            # 跨主机/跨源重定向时剥离敏感认证头，防止 API Key 泄漏
            for hdr_dict in (new_req.headers, new_req.unredirected_hdrs):
                for key in list(hdr_dict.keys()):
                    if key.lower() in ("authorization", "proxy-authorization", "cookie"):
                        del hdr_dict[key]
        return new_req


def _http_get(
    url: str,
    *,
    headers: Optional[dict[str, str]] = None,
    max_bytes: int = MAX_MEDIA_BYTES,
    timeout: int = REQUEST_TIMEOUT_SEC,
) -> tuple[bytes, str, str]:
    """安全发起 GET 请求，返回 (body_bytes, content_type, final_url)。"""
    validate_remote_url(url)
    req_headers = {"User-Agent": USER_AGENT, "Accept": "*/*"}
    if headers:
        req_headers.update(headers)
    req = urllib.request.Request(url, headers=req_headers, method="GET")
    opener = urllib.request.build_opener(_SafeRedirectHandler())
    try:
        with opener.open(req, timeout=timeout) as resp:
            final_url = resp.geturl()
            validate_remote_url(final_url)
            ctype = (resp.headers.get("Content-Type") or "").split(";", 1)[0].strip().lower()
            chunks: list[bytes] = []
            total = 0
            while True:
                buf = resp.read(65536)
                if not buf:
                    break
                total += len(buf)
                if total > max_bytes:
                    raise VPError(f"响应体积超过上限（{max_bytes // (1024 * 1024)}MB）：{final_url}")
                chunks.append(buf)
            data = b"".join(chunks)
            if not data:
                raise _fail(f"远程返回空内容：{final_url}")
            return data, ctype, final_url
    except VPError:
        raise
    except urllib.error.HTTPError as exc:
        raise _fail(f"HTTP {exc.code} 请求失败：{url}") from exc
    except urllib.error.URLError as exc:
        raise _fail(f"网络请求失败：{exc.reason}") from exc
    except TimeoutError as exc:
        raise _fail(f"网络请求超时：{url}") from exc
    except OSError as exc:
        raise _fail(f"网络连接异常：{exc}") from exc


def _http_json(url: str, *, headers: Optional[dict[str, str]] = None) -> Any:
    hdrs = {"Accept": "application/json"}
    if headers:
        hdrs.update(headers)
    data, _, _ = _http_get(url, headers=hdrs, max_bytes=4 * 1024 * 1024)
    try:
        return json.loads(data.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise _fail(f"接口返回非合法 JSON：{url}") from exc


# ---------- 图片/动图头字节解析与探测 ----------

def _parse_png_size(data: bytes) -> Optional[tuple[int, int]]:
    if len(data) >= 24 and data[:8] == b"\x89PNG\r\n\x1a\n" and data[12:16] == b"IHDR":
        w, h = struct.unpack(">II", data[16:24])
        return int(w), int(h)
    return None


def _parse_gif_size(data: bytes) -> Optional[tuple[int, int]]:
    if len(data) >= 10 and data[:6] in (b"GIF87a", b"GIF89a"):
        w, h = struct.unpack("<HH", data[6:10])
        return int(w), int(h)
    return None


def _parse_jpeg_size(data: bytes) -> Optional[tuple[int, int]]:
    if len(data) < 4 or data[:2] != b"\xff\xd8":
        return None
    i = 2
    n = len(data)
    sof_markers = {
        0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7,
        0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF,
    }
    while i + 3 < n:
        if data[i] != 0xFF:
            i += 1
            continue
        while i < n and data[i] == 0xFF:
            i += 1
        if i >= n:
            break
        marker = data[i]
        i += 1
        if marker in (0xD8, 0xD9) or 0xD0 <= marker <= 0xD7:
            continue
        if i + 2 > n:
            break
        seg_len = struct.unpack(">H", data[i:i + 2])[0]
        if seg_len < 2 or i + seg_len > n:
            break
        if marker in sof_markers and seg_len >= 7:
            h, w = struct.unpack(">HH", data[i + 3:i + 7])
            return int(w), int(h)
        i += seg_len
    return None


def _parse_webp_info(data: bytes) -> tuple[Optional[tuple[int, int]], bool]:
    """返回 ((width, height) | None, is_animated)。"""
    if len(data) < 30 or data[:4] != b"RIFF" or data[8:12] != b"WEBP":
        return None, False
    chunk = data[12:16]
    if chunk == b"VP8X" and len(data) >= 30:
        flags = data[20]
        is_anim = bool(flags & 0x02) or (b"ANIM" in data[:4096])
        w = 1 + int.from_bytes(data[24:27], "little")
        h = 1 + int.from_bytes(data[27:30], "little")
        return (w, h), is_anim
    if chunk == b"VP8 " and len(data) >= 30:
        w = struct.unpack("<H", data[26:28])[0] & 0x3FFF
        h = struct.unpack("<H", data[28:30])[0] & 0x3FFF
        return (w, h), False
    if chunk == b"VP8L" and len(data) >= 25 and data[20] == 0x2F:
        bits = struct.unpack("<I", data[21:25])[0]
        w = (bits & 0x3FFF) + 1
        h = ((bits >> 14) & 0x3FFF) + 1
        return (w, h), False
    return None, (b"ANIM" in data[:4096])


def _probe_dimensions(path: Path) -> tuple[Optional[int], Optional[int]]:
    try:
        info = probe(path)
    except VPError:
        return None, None
    for s in info.get("streams", []):
        if s.get("codec_type") == "video" and s.get("width") and s.get("height"):
            return int(s["width"]), int(s["height"])
    return None, None


def _inspect_media(data: bytes, content_type: str, url: str) -> tuple[str, Optional[int], Optional[int], bool]:
    """从真实 Content-Type 与魔数识别 (ext, width, height, is_animated_image)。"""
    is_anim = False
    size: Optional[tuple[int, int]] = None
    magic_ext: Optional[str] = None

    if data[:8] == b"\x89PNG\r\n\x1a\n":
        magic_ext = ".png"
        size = _parse_png_size(data)
    elif data[:2] == b"\xff\xd8":
        magic_ext = ".jpg"
        size = _parse_jpeg_size(data)
    elif data[:6] in (b"GIF87a", b"GIF89a"):
        magic_ext = ".gif"
        size = _parse_gif_size(data)
        is_anim = True
    elif data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        magic_ext = ".webp"
        size, is_anim = _parse_webp_info(data)

    ext = magic_ext or _EXT_BY_MIME.get(content_type)
    if not ext:
        url_ext = Path(urllib.parse.urlparse(url).path).suffix.lower()
        if url_ext in (".jpg", ".jpeg", ".png", ".webp", ".gif", ".mp4", ".webm", ".mov", ".svg"):
            ext = ".jpg" if url_ext == ".jpeg" else url_ext
    if not ext:
        ext = ".bin"
    if ext == ".gif":
        is_anim = True
    w, h = size if size else (None, None)
    return ext, w, h, is_anim


def _transcode_animated_to_mp4(data: bytes, src_ext: str, dst_mp4: Path, work_dir: Path) -> tuple[Optional[int], Optional[int]]:
    """将 GIF 或动图 WebP 转码为 Remotion 友好的确定性 30fps yuv420p MP4。"""
    work_dir.mkdir(parents=True, exist_ok=True)
    dst_mp4.parent.mkdir(parents=True, exist_ok=True)
    tmp_in: Optional[Path] = None
    tmp_out: Optional[Path] = None
    try:
        with tempfile.NamedTemporaryFile(dir=work_dir, suffix=src_ext, delete=False) as f:
            f.write(data)
            tmp_in = Path(f.name)
        tmp_out = dst_mp4.with_name(dst_mp4.stem + ".tmp.mp4")
        ffmpeg(
            [
                "-y", "-i", str(tmp_in), "-an",
                "-movflags", "+faststart",
                "-pix_fmt", "yuv420p",
                "-vf", "fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2",
                "-c:v", "libx264", "-crf", "22",
                str(tmp_out),
            ],
            what="动图转确定性 MP4",
        )
        if not tmp_out.is_file() or tmp_out.stat().st_size == 0:
            raise _fail("动图转 MP4 产出空文件")
        w, h = _probe_dimensions(tmp_out)
        os.replace(tmp_out, dst_mp4)
        tmp_out = None
        return w, h
    finally:
        if tmp_in is not None:
            tmp_in.unlink(missing_ok=True)
        if tmp_out is not None:
            tmp_out.unlink(missing_ok=True)


# ---------- SVG 安全净化 ----------

def _local_tag(tag: str) -> str:
    if "}" in tag:
        return tag.rsplit("}", 1)[1].lower()
    return tag.lower()


def _parse_svg_number(raw: Optional[str]) -> Optional[int]:
    if not raw:
        return None
    s = raw.strip().lower()
    # 忽略相对单位（如 Iconify 默认的 width="1em"），改从 viewBox 取真实像素尺寸
    if s.endswith(("em", "rem", "ex", "%")):
        return None
    m = re.match(r"^([0-9]+(?:\.[0-9]+)?)(?:px)?$", s)
    return int(round(float(m.group(1)))) if m else None


def _is_unsafe_uri(val: str) -> bool:
    compact = re.sub(r"[\s\x00-\x1f]+", "", val or "").lower()
    return (
        "javascript:" in compact
        or "vbscript:" in compact
        or compact.startswith("data:text/html")
        or "url(javascript:" in compact
    )


def _is_safe_internal_fragment(val: str) -> bool:
    return bool(_INTERNAL_FRAGMENT_RE.fullmatch((val or "").strip()))


def _has_unsafe_css_style(val: str) -> bool:
    # 剥离 CSS 注释与空白控制字符后再检测危险 CSS 指令
    no_comments = re.sub(r"/\*.*?\*/", "", val or "", flags=re.DOTALL)
    compact = re.sub(r"[\s\x00-\x1f]+", "", no_comments).lower()
    return any(tok in compact for tok in ("url(", "@import", "expression(", "javascript:", "vbscript:"))


def _attr_has_unsafe_url(val: str) -> bool:
    """检查任意呈现属性中的 url(...) 是否存在非站内 #id 的外部/脚本引用。"""
    text = val or ""
    if _is_unsafe_uri(text):
        return True
    no_comments = re.sub(r"/\*.*?\*/", "", text, flags=re.DOTALL)
    if "url(" not in re.sub(r"[\s\x00-\x1f]+", "", no_comments).lower():
        return False
    matches = _CSS_URL_ARG_RE.findall(no_comments)
    if not matches:
        # 存在变形/不完整 url( 语法，保守剥离
        return True
    for raw_arg in matches:
        arg = raw_arg.strip().strip("\"'").strip()
        if not _is_safe_internal_fragment(arg):
            return True
    return False


def sanitize_svg(svg_text: str) -> tuple[str, Optional[int], Optional[int]]:
    """严格净化 SVG，返回 (clean_svg, w, h)。

    安全策略：
    - 解析前直接拒绝任何含 <!DOCTYPE 或 <!ENTITY 的 SVG（防 XXE / 实体扩展）；
    - 剔除 <script>/<foreignObject>/<image>/<feImage>/<style> 及全部 SMIL 动画标签；
    - 移除所有 on* 事件属性与含 url(/@import/expression( 的 style 属性；
    - href/xlink:href 及任意呈现属性的 url(...) 仅允许站内 #id 引用，外部/脚本引用一律剥离。
    """
    if _SVG_DOCTYPE_ENTITY_RE.search(svg_text):
        raise _fail("安全拦截：SVG 包含禁止的 DOCTYPE 或 ENTITY 声明")
    cleaned = svg_text.strip()
    if "<svg" not in cleaned.lower():
        raise _fail("下载内容不是合法 SVG")

    ET.register_namespace("", "http://www.w3.org/2000/svg")
    ET.register_namespace("xlink", "http://www.w3.org/1999/xlink")
    try:
        root = ET.fromstring(cleaned)
    except ET.ParseError as exc:
        raise _fail(f"SVG XML 解析失败：{exc}") from exc

    if _local_tag(root.tag) != "svg":
        raise _fail("SVG 根节点不是 <svg>")

    def _scrub(elem: ET.Element) -> None:
        for child in list(elem):
            if _local_tag(child.tag) in DANGEROUS_SVG_TAGS:
                elem.remove(child)
            else:
                _scrub(child)
        for attr_name in list(elem.attrib.keys()):
            local_attr = _local_tag(attr_name)
            attr_val = elem.attrib.get(attr_name, "")
            if local_attr.startswith("on"):
                del elem.attrib[attr_name]
            elif local_attr == "style":
                if _has_unsafe_css_style(attr_val):
                    del elem.attrib[attr_name]
            elif local_attr in ("href", "src"):
                if not _is_safe_internal_fragment(attr_val):
                    del elem.attrib[attr_name]
            elif _attr_has_unsafe_url(attr_val):
                del elem.attrib[attr_name]

    _scrub(root)

    w = _parse_svg_number(root.attrib.get("width"))
    h = _parse_svg_number(root.attrib.get("height"))
    if (w is None or h is None) and root.attrib.get("viewBox"):
        parts = re.split(r"[\s,]+", root.attrib["viewBox"].strip())
        if len(parts) == 4:
            try:
                w = w or int(round(float(parts[2])))
                h = h or int(round(float(parts[3])))
            except ValueError:
                pass

    out = ET.tostring(root, encoding="unicode")
    # 二次兜底校验：绝不允许残留危险标签、事件属性、危险样式或外部引用
    if (
        _SVG_DOCTYPE_ENTITY_RE.search(out)
        or re.search(
            r"<\s*(?:script|foreignObject|image|feImage|style|animate\w*|set)\b"
            r"|\bon[a-z]+\s*="
            r"|javascript\s*:|vbscript\s*:|@import|expression\s*\("
            r"|(?:xlink:)?href\s*=\s*[\"']\s*(?!#)"
            r"|url\s*\(\s*[\"']?\s*(?!#)",
            out,
            re.IGNORECASE,
        )
    ):
        raise _fail("SVG 安全净化后仍检测到不安全内容，已拒绝落盘")
    return out + "\n", w, h


# ---------- 项目主题辅助 ----------

def _project_theme(project: Project) -> dict:
    cfg = load_project_config(project.config_path)
    return styles_mod.resolve(cfg["style"], project)


def _normalize_hex(color: str) -> str:
    c = color.strip()
    if not c.startswith("#"):
        c = "#" + c
    if not re.fullmatch(r"#[0-9A-Fa-f]{3}([0-9A-Fa-f]{3})?([0-9A-Fa-f]{2})?", c):
        raise VPError(f"颜色格式不合法（请用 #RRGGBB 或 auto）：{color}")
    return c


# ---------- 1. Iconify 图标 ----------

def _resolve_iconify_id(query: str) -> tuple[str, str]:
    q = query.strip()
    if not q:
        raise _fail("图标查询不能为空")
    if ":" in q:
        prefix, name = q.split(":", 1)
        prefix, name = prefix.strip().lower(), name.strip().lower()
        if not re.fullmatch(r"[a-z0-9-]+", prefix) or not re.fullmatch(r"[a-z0-9_-]+", name):
            raise VPError(f"非法 Iconify 图标名：{query}")
        return prefix, name

    search_url = (
        "https://api.iconify.design/search?"
        + urllib.parse.urlencode({
            "query": q,
            "prefixes": ",".join(ICONIFY_PREFIXES),
            "limit": "8",
        })
    )
    data = _http_json(search_url)
    icons = data.get("icons") if isinstance(data, dict) else None
    if not icons:
        raise _fail(f"Iconify 未找到匹配图标：{query}")

    q_slug = re.sub(r"[^a-z0-9]+", "-", q.lower()).strip("-")
    pref_rank = {p: i for i, p in enumerate(ICONIFY_PREFIXES)}

    def _score(item: tuple[int, str]) -> tuple[int, int, int]:
        idx, icon_id = item
        if ":" not in icon_id:
            return (2, 99, idx)
        p, n = icon_id.split(":", 1)
        exact = 0 if n == q_slug else 1
        return (exact, pref_rank.get(p, 50), idx)

    best = min(enumerate(icons), key=_score)[1]
    prefix, name = best.split(":", 1)
    return prefix, name


def resolve_icon(
    project: Project,
    query: str,
    *,
    color: str = "auto",
    out: Optional[str] = None,
) -> dict:
    prefix, icon_name = _resolve_iconify_id(query)
    color_val: Optional[str] = None
    c_raw = (color or "auto").strip()
    if c_raw.lower() == "auto":
        theme = _project_theme(project)
        color_val = theme["colors"]["accent"]
    elif c_raw.lower() not in ("none", "currentcolor", ""):
        color_val = _normalize_hex(c_raw)

    url = f"https://api.iconify.design/{prefix}/{icon_name}.svg"
    if color_val:
        url += "?" + urllib.parse.urlencode({"color": color_val})

    raw_bytes, ctype, final_url = _http_get(url, headers={"Accept": "image/svg+xml, text/plain;q=0.8"}, max_bytes=MAX_SVG_BYTES)
    if ctype and "svg" not in ctype and "xml" not in ctype and "text" not in ctype:
        raise _fail(f"Iconify 返回非 SVG Content-Type（{ctype}）：{final_url}")

    clean_svg, w, h = sanitize_svg(raw_bytes.decode("utf-8", "replace"))
    svg_bytes = clean_svg.encode("utf-8")

    name = _safe_name(out, fallback=icon_name)
    dst = assets_dir(project) / "icons" / f"{name}.svg"
    write_bytes(dst, svg_bytes)

    digest = sha256_file(dst)
    entry = {
        "id": f"icon-{name}-{digest[:8]}",
        "kind": "icon",
        "file": _public_rel(project, dst),
        "source": f"iconify:{prefix}:{icon_name}",
        "url": final_url,
        "license": ICONIFY_LICENSES.get(prefix, "open-source (Iconify)"),
        "attribution": f"{prefix}:{icon_name} via Iconify",
        "sha256": digest,
        "width": w,
        "height": h,
        "createdAt": _now_iso(),
    }
    _append_manifest(project, entry)
    return entry


# ---------- 2. 实拍图与免版权摄影（photo） ----------

def _search_wikimedia(query: str) -> list[dict]:
    url = "https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode({
        "action": "query",
        "format": "json",
        "generator": "search",
        "gsrnamespace": "6",
        "gsrlimit": "10",
        "gsrsearch": query,
        "prop": "imageinfo",
        "iiprop": "url|extmetadata|size|mime",
        "iiurlwidth": "1600",
    })
    data = _http_json(url)
    pages = ((data.get("query") or {}).get("pages") or {}).values()
    ordered = sorted(pages, key=lambda p: p.get("index", 999))
    out: list[dict] = []
    for page in ordered:
        infos = page.get("imageinfo") or []
        if not infos:
            continue
        ii = infos[0]
        mime = (ii.get("mime") or "").lower()
        if mime not in ("image/jpeg", "image/png", "image/webp"):
            continue
        w = int(ii.get("thumbwidth") or ii.get("width") or 0)
        h = int(ii.get("thumbheight") or ii.get("height") or 0)
        img_url = ii.get("thumburl") or ii.get("url")
        if max(w, h) < MIN_PHOTO_LONG_EDGE:
            # 若缩略图偏小但原图足够大，回退到原图
            ow, oh = int(ii.get("width") or 0), int(ii.get("height") or 0)
            if max(ow, oh) >= MIN_PHOTO_LONG_EDGE and ii.get("url"):
                img_url, w, h = ii["url"], ow, oh
            else:
                continue
        if not img_url:
            continue
        meta = ii.get("extmetadata") or {}
        lic = _strip_html((meta.get("LicenseShortName") or {}).get("value") or "Wikimedia Commons")
        artist = _strip_html((meta.get("Artist") or {}).get("value") or page.get("title", "Wikimedia Commons"))
        out.append({
            "url": img_url,
            "source": "wikimedia",
            "license": lic or "Wikimedia Commons",
            "attribution": f"{artist[:120]} (Wikimedia Commons)",
            "width": w,
            "height": h,
        })
    return out


def _search_openverse(query: str) -> list[dict]:
    url = "https://api.openverse.org/v1/images/?" + urllib.parse.urlencode({"q": query, "page_size": "10"})
    data = _http_json(url)
    out: list[dict] = []
    for item in data.get("results") or []:
        img_url = item.get("url")
        if not img_url:
            continue
        w = int(item.get("width") or 0)
        h = int(item.get("height") or 0)
        if w and h and max(w, h) < MIN_PHOTO_LONG_EDGE:
            continue
        lic = (item.get("license") or "CC").upper()
        ver = item.get("license_version") or ""
        creator = item.get("creator") or item.get("source") or "Openverse"
        out.append({
            "url": img_url,
            "source": "openverse",
            "license": f"CC-{lic} {ver}".strip() if not lic.startswith("CC") else f"{lic} {ver}".strip(),
            "attribution": f"{str(creator)[:120]} via Openverse",
            "width": w or None,
            "height": h or None,
        })
    return out


def _search_unsplash(query: str) -> list[dict]:
    key = os.environ.get("UNSPLASH_ACCESS_KEY", "").strip()
    if not key:
        return []
    url = "https://api.unsplash.com/search/photos?" + urllib.parse.urlencode({"query": query, "per_page": "8"})
    data = _http_json(url, headers={"Authorization": f"Client-ID {key}"})
    out: list[dict] = []
    for item in data.get("results") or []:
        urls = item.get("urls") or {}
        img_url = urls.get("regular") or urls.get("full")
        if not img_url:
            continue
        user = (item.get("user") or {}).get("name") or "Unsplash"
        out.append({
            "url": img_url,
            "source": "unsplash",
            "license": "Unsplash License",
            "attribution": f"{user} via Unsplash",
            "width": int(item.get("width") or 0) or None,
            "height": int(item.get("height") or 0) or None,
        })
    return out


def _search_pexels(query: str) -> list[dict]:
    key = os.environ.get("PEXELS_API_KEY", "").strip()
    if not key:
        return []
    url = "https://api.pexels.com/v1/search?" + urllib.parse.urlencode({"query": query, "per_page": "8"})
    data = _http_json(url, headers={"Authorization": key})
    out: list[dict] = []
    for item in data.get("photos") or []:
        src = item.get("src") or {}
        img_url = src.get("large2x") or src.get("original") or src.get("large")
        if not img_url:
            continue
        author = item.get("photographer") or "Pexels"
        out.append({
            "url": img_url,
            "source": "pexels",
            "license": "Pexels License",
            "attribution": f"{author} via Pexels",
            "width": int(item.get("width") or 0) or None,
            "height": int(item.get("height") or 0) or None,
        })
    return out


def _search_pixabay(query: str) -> list[dict]:
    key = os.environ.get("PIXABAY_API_KEY", "").strip()
    if not key:
        return []
    url = "https://pixabay.com/api/?" + urllib.parse.urlencode({
        "key": key,
        "q": query,
        "image_type": "photo",
        "per_page": "8",
    })
    data = _http_json(url)
    out: list[dict] = []
    for item in data.get("hits") or []:
        img_url = item.get("largeImageURL") or item.get("webformatURL")
        if not img_url:
            continue
        author = item.get("user") or "Pixabay"
        out.append({
            "url": img_url,
            "source": "pixabay",
            "license": "Pixabay License",
            "attribution": f"{author} via Pixabay",
            "width": int(item.get("imageWidth") or 0) or None,
            "height": int(item.get("imageHeight") or 0) or None,
        })
    return out


_PHOTO_SOURCES = {
    "wikimedia": (_search_wikimedia, None),
    "openverse": (_search_openverse, None),
    "unsplash": (_search_unsplash, "UNSPLASH_ACCESS_KEY"),
    "pexels": (_search_pexels, "PEXELS_API_KEY"),
    "pixabay": (_search_pixabay, "PIXABAY_API_KEY"),
}


def resolve_photo(
    project: Project,
    query: str,
    *,
    source: str = "auto",
    out: Optional[str] = None,
) -> dict:
    q = query.strip()
    if not q:
        raise _fail("图片检索关键词不能为空")

    if source == "auto":
        order: list[str] = []
        # 配置了高质量 API Key 时优先尝试，未配置静默跳过
        for keyed in ("unsplash", "pexels", "pixabay"):
            env_name = _PHOTO_SOURCES[keyed][1]
            if env_name and os.environ.get(env_name, "").strip():
                order.append(keyed)
        order.extend(["wikimedia", "openverse"])
    elif source in _PHOTO_SOURCES:
        env_name = _PHOTO_SOURCES[source][1]
        if env_name and not os.environ.get(env_name, "").strip():
            raise _fail(f"数据源 {source} 需要环境变量 {env_name}")
        order = [source]
    else:
        raise VPError(f"不支持的 photo 数据源：{source}")

    last_err = ""
    work_dir = project.vp_dir / "tmp"
    for src_name in order:
        search_fn = _PHOTO_SOURCES[src_name][0]
        try:
            candidates = search_fn(q)
        except VPError as exc:
            last_err = str(exc).splitlines()[0]
            continue
        for cand in candidates:
            try:
                data, ctype, final_url = _http_get(cand["url"], max_bytes=MAX_IMAGE_BYTES)
                if not ctype.startswith("image/") or ctype == "image/svg+xml":
                    last_err = f"非位图 Content-Type：{ctype}"
                    continue
                ext, w, h, is_anim = _inspect_media(data, ctype, final_url)
                if is_anim or ext not in (".jpg", ".png", ".webp"):
                    last_err = f"跳过非静态照片格式：{ext}"
                    continue
                if w is None or h is None:
                    work_dir.mkdir(parents=True, exist_ok=True)
                    tmp: Optional[Path] = None
                    try:
                        with tempfile.NamedTemporaryFile(dir=work_dir, suffix=ext, delete=False) as f:
                            f.write(data)
                            tmp = Path(f.name)
                        w, h = _probe_dimensions(tmp)
                    finally:
                        if tmp is not None:
                            tmp.unlink(missing_ok=True)
                if not w or not h or max(w, h) < MIN_PHOTO_LONG_EDGE:
                    last_err = f"分辨率过低（{w}x{h}，要求长边 >= {MIN_PHOTO_LONG_EDGE}）"
                    continue

                name = _safe_name(out, fallback=q)
                dst = assets_dir(project) / "images" / f"{name}{ext}"
                write_bytes(dst, data)
                digest = sha256_file(dst)
                entry = {
                    "id": f"photo-{name}-{digest[:8]}",
                    "kind": "photo",
                    "file": _public_rel(project, dst),
                    "source": cand["source"],
                    "url": final_url,
                    "license": cand["license"],
                    "attribution": cand["attribution"],
                    "sha256": digest,
                    "width": w,
                    "height": h,
                    "createdAt": _now_iso(),
                }
                _append_manifest(project, entry)
                return entry
            except VPError as exc:
                last_err = str(exc).splitlines()[0]
                continue

    detail = f"（{last_err}）" if last_err else ""
    raise _fail(f"未能获取到符合质量闸门的图片：{query}{detail}")


# ---------- 3. 梗图与反应动图（meme） ----------

def _expand_meme_terms(query: str) -> list[str]:
    q_low = query.strip().lower()
    terms: list[str] = [q_low]
    for kw, targets in MEME_KEYWORD_MAP.items():
        if kw in q_low:
            terms.extend(targets)
    for tok in re.findall(r"[a-z0-9]+", q_low):
        if tok not in terms:
            terms.append(tok)
        if tok in MEME_KEYWORD_MAP:
            terms.extend(MEME_KEYWORD_MAP[tok])
    return list(dict.fromkeys(t for t in terms if t))


def _search_giphy_meme(query: str) -> Optional[dict]:
    key = os.environ.get("GIPHY_API_KEY", "").strip()
    if not key:
        return None
    url = "https://api.giphy.com/v1/gifs/search?" + urllib.parse.urlencode({
        "api_key": key,
        "q": query,
        "limit": "5",
        "rating": "g",
    })
    data = _http_json(url)
    for item in data.get("data") or []:
        orig = (item.get("images") or {}).get("original") or {}
        media_url = orig.get("mp4") or orig.get("url")
        if media_url:
            return {
                "url": media_url,
                "source": "giphy",
                "title": item.get("title") or query,
                "license": "GIPHY Terms",
                "attribution": f"{item.get('title') or query} via GIPHY",
            }
    return None


def _search_klipy_meme(query: str) -> Optional[dict]:
    key = os.environ.get("KLIPY_API_KEY", "").strip()
    if not key:
        return None
    url = f"https://api.klipy.com/api/v1/{urllib.parse.quote(key)}/gifs/search?" + urllib.parse.urlencode({
        "q": query,
        "per_page": "5",
    })
    data = _http_json(url)
    items = ((data.get("data") or {}).get("data") or []) if isinstance(data, dict) else []
    for item in items:
        file_obj = item.get("file") or {}
        hd = file_obj.get("hd") or file_obj.get("md") or {}
        media_url = (hd.get("mp4") or {}).get("url") or (hd.get("gif") or {}).get("url")
        if media_url:
            return {
                "url": media_url,
                "source": "klipy",
                "title": item.get("title") or query,
                "license": "KLIPY Terms",
                "attribution": f"{item.get('title') or query} via KLIPY",
            }
    return None


def _search_imgflip_meme(query: str) -> Optional[dict]:
    data = _http_json("https://api.imgflip.com/get_memes")
    memes = ((data.get("data") or {}).get("memes") or []) if isinstance(data, dict) else []
    if not memes:
        return None
    terms = _expand_meme_terms(query)

    best_score = 0.0
    best_item: Optional[dict] = None
    for m in memes:
        m_name = str(m.get("name") or "").lower()
        if not m_name or not m.get("url"):
            continue
        score = 0.0
        for t in terms:
            if t == m_name:
                score = max(score, 1.0)
            elif t in m_name:
                score = max(score, 0.85 + 0.1 * len(t) / max(1, len(m_name)))
            else:
                t_words = set(re.findall(r"[a-z0-9]+", t))
                m_words = set(re.findall(r"[a-z0-9]+", m_name))
                if t_words and m_words:
                    overlap = len(t_words & m_words) / len(t_words)
                    if overlap > 0:
                        score = max(score, 0.55 * overlap + 0.25 * difflib.SequenceMatcher(None, t, m_name).ratio())
                ratio = difflib.SequenceMatcher(None, t, m_name).ratio()
                score = max(score, ratio * 0.65)
        if score > best_score:
            best_score = score
            best_item = m

    if best_item is None or best_score < 0.28:
        return None
    return {
        "url": best_item["url"],
        "source": "imgflip",
        "title": best_item["name"],
        "license": "Imgflip Meme Template",
        "attribution": f"{best_item['name']} via Imgflip",
    }


def _save_downloaded_media(
    project: Project,
    data: bytes,
    ctype: str,
    final_url: str,
    *,
    kind_override: Optional[str],
    source: str,
    license_name: str,
    attribution: str,
    out: Optional[str],
    fallback_name: str,
) -> dict:
    """将已通过安全闸门的远程媒体落盘（SVG 净化 / GIF·动图 WebP 转确定性 MP4 / 静态图或视频直存）。"""
    if ctype == "image/svg+xml":
        clean_svg, w, h = sanitize_svg(data.decode("utf-8", "replace"))
        name = _safe_name(out, fallback=fallback_name)
        dst = assets_dir(project) / "icons" / f"{name}.svg"
        write_bytes(dst, clean_svg.encode("utf-8"))
        kind = kind_override or "icon"
    elif ctype.startswith("image/"):
        ext, w, h, is_anim = _inspect_media(data, ctype, final_url)
        name = _safe_name(out, fallback=fallback_name)
        if is_anim:
            dst = assets_dir(project) / "clips" / f"{name}.mp4"
            w, h = _transcode_animated_to_mp4(data, ext if ext in (".gif", ".webp") else ".gif", dst, project.vp_dir / "tmp")
            kind = kind_override or "clip"
        else:
            if ext not in (".jpg", ".png", ".webp"):
                raise _fail(f"不支持的图片格式：{ctype}（{ext}）")
            dst = assets_dir(project) / "images" / f"{name}{ext}"
            write_bytes(dst, data)
            if w is None or h is None:
                w, h = _probe_dimensions(dst)
            kind = kind_override or "image"
    elif ctype.startswith("video/"):
        ext = _EXT_BY_MIME.get(ctype) or ".mp4"
        name = _safe_name(out, fallback=fallback_name)
        dst = assets_dir(project) / "clips" / f"{name}{ext}"
        write_bytes(dst, data)
        w, h = _probe_dimensions(dst)
        kind = kind_override or "clip"
    else:
        raise _fail(f"不允许的 Content-Type（仅允许 image/* 或 video/*）：{ctype or 'unknown'}")

    digest = sha256_file(dst)
    entry = {
        "id": f"{kind}-{name}-{digest[:8]}",
        "kind": kind,
        "file": _public_rel(project, dst),
        "source": source,
        "url": final_url,
        "license": license_name,
        "attribution": attribution,
        "sha256": digest,
        "width": w,
        "height": h,
        "createdAt": _now_iso(),
    }
    _append_manifest(project, entry)
    return entry


def resolve_meme(project: Project, query: str, *, out: Optional[str] = None) -> dict:
    q = query.strip()
    if not q:
        raise _fail("梗图关键词不能为空")

    cand: Optional[dict] = None
    last_err = ""
    for fn in (_search_giphy_meme, _search_klipy_meme, _search_imgflip_meme):
        try:
            cand = fn(q)
            if cand is not None:
                break
        except VPError as exc:
            last_err = str(exc).splitlines()[0]
            continue

    if cand is None:
        detail = f"（{last_err}）" if last_err else ""
        raise _fail(f"未找到匹配的梗图模板：{query}{detail}")

    data, ctype, final_url = _http_get(cand["url"], max_bytes=MAX_MEDIA_BYTES)
    return _save_downloaded_media(
        project, data, ctype, final_url,
        kind_override="meme",
        source=f"{cand['source']}:{cand['title']}",
        license_name=cand["license"],
        attribution=cand["attribution"],
        out=out,
        fallback_name=cand["title"] or q,
    )


# ---------- 4. 通用安全下载（fetch） ----------

def resolve_fetch(project: Project, url: str, *, out: Optional[str] = None) -> dict:
    data, ctype, final_url = _http_get(url, max_bytes=MAX_MEDIA_BYTES)
    parsed = urllib.parse.urlparse(final_url)
    url_stem = Path(parsed.path).stem or "fetched"
    host = parsed.hostname or "remote"
    return _save_downloaded_media(
        project, data, ctype, final_url,
        kind_override=None,
        source=f"fetch:{host}",
        license_name="user-supplied",
        attribution=host,
        out=out,
        fallback_name=url_stem,
    )


# ---------- 5. 同仓图解渲染（diagram） ----------

def _diagram_subprocess_env() -> dict[str, str]:
    """构建调用 diagram.py 的环境变量；自动补齐常见 mmdc 路径与系统 Chrome 可执行路径。"""
    env = dict(os.environ)
    if not shutil.which("mmdc"):
        extra_dirs: list[str] = []
        nvm_dir = Path.home() / ".nvm" / "versions" / "node"
        if nvm_dir.is_dir():
            for ver_dir in sorted(nvm_dir.iterdir(), reverse=True):
                mmdc_bin = ver_dir / "bin" / "mmdc"
                if mmdc_bin.is_file():
                    extra_dirs.append(str(ver_dir / "bin"))
                    break
        for cand in (Path.home() / "Library" / "pnpm", Path.home() / ".local" / "bin", Path("/opt/homebrew/bin")):
            if (cand / "mmdc").is_file():
                extra_dirs.append(str(cand))
        if extra_dirs:
            env["PATH"] = os.pathsep.join(extra_dirs + [env.get("PATH", "")])

    if not env.get("PUPPETEER_EXECUTABLE_PATH"):
        browser = env.get("VP_BROWSER_EXECUTABLE")
        candidates = [browser] if browser else []
        candidates.extend([
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Chromium.app/Contents/MacOS/Chromium",
            shutil.which("google-chrome"),
            shutil.which("chromium"),
            shutil.which("chromium-browser"),
        ])
        for c in candidates:
            if c and Path(c).is_file():
                env["PUPPETEER_EXECUTABLE_PATH"] = str(c)
                break
    return env


def _detect_diagram_mode(src: Path, mode: str, diagram_type: Optional[str]) -> tuple[str, Optional[str]]:
    suffix = src.suffix.lower()
    if mode != "auto":
        return mode, diagram_type
    if suffix in (".mmd", ".mermaid", ".md"):
        return "mermaid", None
    if suffix in (".yaml", ".yml", ".json"):
        raw = src.read_text(encoding="utf-8", errors="replace")
        if diagram_type:
            return "generate", diagram_type
        if re.search(r"(?m)^\s*layers\s*:", raw) or '"layers"' in raw:
            return "layered", None
        m = re.search(r'(?m)^\s*type\s*:\s*["\']?([a-z0-9_-]+)', raw)
        if m:
            return "generate", m.group(1)
        return "layered", None
    return "mermaid", None


def _prepare_mermaid_source(src: Path, tmp_dir: Path) -> tuple[Path, Optional[Path]]:
    """对未显式配置 mirrorActors 的 Mermaid sequenceDiagram 注入 mirrorActors: false。

    返回 (传给 diagram.py 的输入路径, 需要清理的临时文件路径或 None)。
    由于 diagram.py export --theme 会替换首条 %%{init:...}%%（count=1），
    保留第二条 %%{init: {'sequence': {'mirrorActors': false}}}%% 可同时保留主题色与关闭底部重复参与者框。
    """
    raw = src.read_text(encoding="utf-8", errors="replace")
    if not re.search(r"(?m)^\s*sequenceDiagram\b", raw):
        return src, None
    if re.search(r"\bmirrorActors\b", raw):
        return src, None

    mirror_init = "%%{init: {'sequence': {'mirrorActors': false}}}%%"
    m_init = re.search(r"%%\{init:.*?\}%%", raw, re.DOTALL)
    if m_init:
        # 保留原首条 init 供 diagram.py --theme 覆盖，并在其后紧跟 mirrorActors 指令
        patched = raw[:m_init.end()] + "\n" + mirror_init + raw[m_init.end():]
    else:
        # 在 sequenceDiagram 声明前插入占位 init（供 --theme 覆盖）+ mirrorActors 指令，兼容 .mmd 与 .md 围栏
        patched = re.sub(
            r"(?m)^([ \t]*sequenceDiagram\b)",
            "%%{init: {'theme': 'base'}}%%\n" + mirror_init + "\n" + r"\1",
            raw,
            count=1,
        )

    tmp_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        mode="w",
        dir=tmp_dir,
        prefix="diagram-seq-",
        suffix=src.suffix or ".mmd",
        encoding="utf-8",
        delete=False,
    ) as f:
        f.write(patched)
        tmp_src = Path(f.name)
    return tmp_src, tmp_src


def resolve_diagram(
    project: Project,
    src_file: str,
    *,
    mode: str = "auto",
    diagram_type: Optional[str] = None,
    out: Optional[str] = None,
) -> dict:
    diagram_cli = SKILL_ROOT.parent / "diagram" / "scripts" / "diagram.py"
    if not diagram_cli.is_file():
        raise _fail(f"找不到同仓 diagram.py：{diagram_cli}")

    src = Path(src_file).expanduser()
    if not src.is_absolute():
        cand = project.root / src
        src = cand if cand.is_file() else src.resolve()
    if not src.is_file():
        raise _fail(f"找不到图解源文件：{src_file}")

    resolved_mode, resolved_type = _detect_diagram_mode(src, mode, diagram_type)
    theme = _project_theme(project)
    is_dark = bool(theme.get("dark", False))

    name = _safe_name(out, fallback=src.stem)
    dst = assets_dir(project) / "diagrams" / f"{name}.png"
    dst.parent.mkdir(parents=True, exist_ok=True)
    tmp_dir = project.vp_dir / "tmp"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    tmp_out = tmp_dir / f"diagram-{name}-{os.getpid()}.png"
    tmp_out.unlink(missing_ok=True)
    tmp_src: Optional[Path] = None

    try:
        if resolved_mode == "mermaid":
            d_theme = "midnight" if is_dark else "default"
            effective_src, tmp_src = _prepare_mermaid_source(src, tmp_dir)
            cmd = [
                sys.executable, str(diagram_cli), "export", str(effective_src),
                "--theme", d_theme, "--transparent", "-o", str(tmp_out),
            ]
        elif resolved_mode == "layered":
            d_theme = "dark" if is_dark else "default"
            cmd = [
                sys.executable, str(diagram_cli), "layered",
                "--theme", d_theme, "--layout", str(src), "--transparent", "-o", str(tmp_out),
            ]
        elif resolved_mode == "generate":
            if not resolved_type:
                raise _fail("generate 模式需要 --type 指定图表类型（或在 YAML 中提供 type 字段）")
            d_theme = "midnight" if is_dark else "default"
            cmd = [
                sys.executable, str(diagram_cli), "generate",
                "--type", resolved_type, "--data", str(src), "--transparent", "-o", str(tmp_out),
            ]
        else:
            raise VPError(f"不支持的 diagram mode：{resolved_mode}")

        proc = subprocess.run(
            cmd,
            env=_diagram_subprocess_env(),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=90,
            check=False,
        )
        if proc.returncode != 0 or not tmp_out.is_file() or tmp_out.stat().st_size == 0:
            err_tail = (proc.stderr or proc.stdout or "").strip().splitlines()[-5:]
            raise _fail(f"diagram 渲染失败（mode={resolved_mode}）：{' | '.join(err_tail) or '未产出有效图片'}")

        raw = tmp_out.read_bytes()
        size = _parse_png_size(raw)
        if size is None:
            w, h = _probe_dimensions(tmp_out)
        else:
            w, h = size
        if not w or not h:
            raise _fail("diagram 输出文件不是有效 PNG 图像")

        os.replace(tmp_out, dst)
        tmp_out = None
    finally:
        if tmp_src is not None:
            tmp_src.unlink(missing_ok=True)
        if tmp_out is not None:
            tmp_out.unlink(missing_ok=True)

    digest = sha256_file(dst)
    entry = {
        "id": f"diagram-{name}-{digest[:8]}",
        "kind": "diagram",
        "file": _public_rel(project, dst),
        "source": f"diagram:{resolved_mode}:{d_theme}",
        "url": "",
        "license": "project-generated",
        "attribution": f"generated from {src.name} via skills/diagram",
        "sha256": digest,
        "width": w,
        "height": h,
        "createdAt": _now_iso(),
    }
    _append_manifest(project, entry)
    return entry


# ---------- 6. 清单读取（list） ----------

def list_assets(project: Project) -> list[dict]:
    mp = manifest_path(project)
    if not mp.is_file():
        return []
    entries: list[dict] = []
    for line in mp.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError:
            continue
        if isinstance(row, dict):
            entries.append(row)
    return entries


def format_resolved(entry: dict) -> str:
    """极简 1 行输出：`resolved <kind> -> <rel_path> (<meta>)`，防止污染上下文。"""
    dims = f"{entry['width']}x{entry['height']}" if entry.get("width") and entry.get("height") else "unknown"
    parts = [entry.get("source") or entry.get("kind", "asset"), dims]
    if entry.get("license"):
        parts.append(entry["license"])
    return f"resolved {entry['kind']} -> {entry['file']} ({', '.join(parts)})"


def format_asset_list(entries: list[dict]) -> str:
    if not entries:
        return "assets: 0"
    lines = []
    for e in entries:
        dims = f"{e['width']}x{e['height']}" if e.get("width") and e.get("height") else "-"
        lines.append(f"{e.get('kind', '?'):8s} {e.get('file', '')} ({dims}, {e.get('source', '')})")
    return "\n".join(lines)
