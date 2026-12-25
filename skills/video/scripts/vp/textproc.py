"""文本工具：字符分类、显示宽度、朗读替换、显示文本与朗读文本的逐字对齐。"""
from __future__ import annotations

import difflib
import json
import re
import shutil
import subprocess
import unicodedata
from typing import Optional, Sequence

STRONG_END = set("。！？!?；;…")
WEAK_BREAK = set("，、,：:")
OPENERS = set("（([【「『“‘《〈{")
CLOSERS = set("）)]】」』”’》〉}")
# 字幕块结尾要去掉的标点（问号、叹号、省略号、引号括号保留）
TRIM_CHARS = set("，。、；：,.;:")
# subtitle 模式下块内换成全角空格的中文标点
CJK_SOFT = set("，。、；：")
FULLWIDTH_SPACE = "　"


def is_space(ch: str) -> bool:
    return ch.isspace() or unicodedata.category(ch) == "Zs"


def is_punct(ch: str) -> bool:
    return unicodedata.category(ch).startswith("P")


def is_word_char(ch: str) -> bool:
    """会被读出来的字符：字母、数字（含汉字）。用于覆盖率统计。"""
    cat = unicodedata.category(ch)
    return cat.startswith("L") or cat.startswith("N")


def is_token_char(ch: str) -> bool:
    """属于词元的字符：非空白、非标点、非控制字符（符号如 + → ² 也算）。"""
    if is_space(ch) or is_punct(ch):
        return False
    return not unicodedata.category(ch).startswith("C")


def is_cjk(ch: str) -> bool:
    return unicodedata.east_asian_width(ch) in ("W", "F")


def char_width(ch: str) -> float:
    if ch == "\n":
        return 0.0
    return 1.0 if is_cjk(ch) else 0.5


def display_width(text: str) -> float:
    return sum(char_width(ch) for ch in text)


def strip_for_compare(text: str) -> str:
    """去掉标点和空白，用于校验字幕与原文是否一致。"""
    return "".join(ch for ch in text if not is_space(ch) and not is_punct(ch))


def has_spoken_content(text: str) -> bool:
    return any(is_word_char(ch) for ch in text)


def apply_pronunciations(text: str, table: dict[str, str]) -> str:
    """按替换表把显示文本转成朗读文本：从左到右扫描，同一位置长键优先，替换结果不再参与匹配。"""
    if not table:
        return text
    keys = sorted((k for k in table if k), key=len, reverse=True)
    out: list[str] = []
    i = 0
    while i < len(text):
        for k in keys:
            if text.startswith(k, i):
                out.append(table[k])
                i += len(k)
                break
        else:
            out.append(text[i])
            i += 1
    return "".join(out)


def normalize_with_map(text: str) -> tuple[str, list[int]]:
    """NFKC + 小写，逐字符处理并记录规范化字符串每一位对应的原字符下标。"""
    chars: list[str] = []
    index: list[int] = []
    for i, ch in enumerate(text):
        norm = unicodedata.normalize("NFKC", ch).lower()
        for c in norm:
            chars.append(c)
            index.append(i)
    return "".join(chars), index


def align_display_to_say(display: str, say: str) -> list[list[int]]:
    """返回 display 每个字符对应的 say 下标列表。

    equal 段一一对应；replace 段整块对应（块内每个显示字符都对应整段朗读字符）；
    display 独有的字符（delete）对应空列表。
    """
    result: list[list[int]] = [[] for _ in display]
    if display == say:
        return [[i] for i in range(len(display))]
    sm = difflib.SequenceMatcher(None, display, say, autojunk=False)
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            for k in range(i2 - i1):
                result[i1 + k] = [j1 + k]
        elif tag == "replace":
            block = list(range(j1, j2))
            for i in range(i1, i2):
                result[i] = block
    return result


def split_separator(sep: str) -> tuple[str, str]:
    """把两个词元之间的分隔串拆成（归前一个词的部分, 归后一个词的部分）。

    前半部分是开括号之前的所有字符（逗号、句号、闭括号、空白），后半部分从第一个开括号起。
    """
    for i, ch in enumerate(sep):
        if ch in OPENERS:
            return sep[:i], sep[i:]
    return sep, ""


def break_quality(sep: str) -> str:
    """分隔串的断行质量：strong / weak / space / none。"""
    if any(ch in STRONG_END for ch in sep):
        return "strong"
    if any(ch in WEAK_BREAK for ch in sep):
        return "weak"
    if any(ch in CLOSERS for ch in sep):
        return "weak"
    if any(is_space(ch) for ch in sep):
        return "space"
    return "none"


def process_trailing(text: str, mode: str) -> str:
    """字幕块结尾部分的标点处理。"""
    if mode == "keep":
        return text.rstrip()
    return "".join(ch for ch in text if ch not in TRIM_CHARS).rstrip()


def process_inner(text: str, mode: str) -> str:
    """字幕块内部分隔串的标点处理。"""
    if mode != "subtitle":
        return text
    out: list[str] = []
    for ch in text:
        out.append(FULLWIDTH_SPACE if ch in CJK_SOFT else ch)
    s = "".join(out)
    # 连续空白（含全角空格）压成一个；有全角空格时保留全角
    collapsed: list[str] = []
    run: list[str] = []
    for ch in s:
        if is_space(ch):
            run.append(ch)
            continue
        if run:
            collapsed.append(FULLWIDTH_SPACE if FULLWIDTH_SPACE in run else " ")
            run = []
        collapsed.append(ch)
    if run:
        collapsed.append(FULLWIDTH_SPACE if FULLWIDTH_SPACE in run else " ")
    return "".join(collapsed)


# 高频中文复合词保护表：补足 Intl.Segmenter / 通用分词器在程度副词与技术术语上的过切问题
PROTECTED_COMPOUNDS = (
    # 程度/副词高频复合词
    "极快", "极慢", "极高", "极低", "极大", "极小", "极短", "极长", "极少", "极多", "极强", "极弱", "极易", "极难",
    "最快", "最慢", "最高", "最低", "最大", "最小", "最新", "最早", "最佳", "最优", "最好", "最差",
    "很快", "很慢", "很高", "很低", "很大", "很小", "很多", "很少", "很难",
    # 密码学 / 网络 / 计算机 / AI 高频术语
    "非对称加密", "对称加密", "非对称", "布隆过滤器",
    "分布式", "微服务", "工作流", "上下文", "时间轴", "人工智能", "大模型", "客户端", "服务器",
    "数字证书", "数字签名", "证书链", "中间人", "会话密钥", "密钥交换", "公钥", "私钥", "明文", "密文",
    "缓存命中", "未命中", "哈希表", "哈希值", "数据库", "关系型", "吞吐量", "高并发", "低延迟",
    "负载均衡", "消息队列", "反向代理", "容器化", "云原生", "知识库", "向量库", "注意力",
    "神经网络", "强化学习", "机器学习", "深度学习", "自然语言", "提示词", "分词器", "智能体",
    "多线程", "单线程", "内存泄漏", "垃圾回收", "二叉树", "红黑树", "最短路径", "二分查找",
    "时间复杂度", "空间复杂度", "状态机", "正则表达式", "编译器", "解释器", "操作系统", "文件系统",
    "区块链", "零知识", "端到端", "点对点", "架构师", "工程师", "可视化", "自动化", "程序化",
    "确定性", "向后兼容", "兼容性", "鲁棒性", "可扩展", "高可用", "一致性", "幂等性", "原子性",
    # 常见四字成语与讲解固定短语（防止从中间劈开如 从头到|尾）
    "从头到尾", "一步到位", "一举两得", "一目了然", "一模一样", "各司其职", "一清二楚", "一针见血",
    "自上而下", "自下而上", "由浅入深", "从零开始", "无缝衔接", "事半功倍", "源源不断",
    "至关重要", "不可或缺", "显而易见",
)
_PROTECTED_SORTED = tuple(sorted(set(PROTECTED_COMPOUNDS), key=len, reverse=True))
_PROTECTED_RE = re.compile("|".join(re.escape(w) for w in _PROTECTED_SORTED))
# 常见英文 + 中文紧邻技术短语（兼容有无空格，如 "Linux 内核" / "Linux内核"、"HTTP 请求"、"TCP 连接"）
PROTECTED_MIXED_PHRASES = (
    ("Linux", "内核"), ("Linux", "系统"),
    ("HTTP", "请求"), ("HTTP", "响应"), ("HTTP", "协议"), ("HTTP", "缓存"),
    ("HTTPS", "握手"), ("HTTPS", "加密"), ("HTTPS", "连接"), ("HTTPS", "协议"),
    ("TCP", "连接"), ("TCP", "握手"), ("TCP", "协议"), ("UDP", "协议"),
    ("TLS", "握手"), ("TLS", "协议"), ("SSL", "证书"), ("CA", "机构"), ("CA", "证书"),
    ("DNS", "解析"), ("DNS", "查询"), ("IP", "地址"), ("URL", "地址"),
    ("API", "接口"), ("API", "网关"), ("RPC", "调用"), ("SQL", "查询"),
    ("Redis", "缓存"), ("Docker", "容器"), ("Git", "提交"), ("Git", "分支"),
    ("CPU", "缓存"), ("GPU", "显存"), ("AI", "模型"), ("LLM", "推理"),
    ("JSON", "数据"), ("SVG", "图标"), ("MP4", "视频"), ("Web", "浏览器"), ("DOM", "树"), ("CSS", "样式"),
)
_PROTECTED_MIXED_SORTED = tuple(sorted(PROTECTED_MIXED_PHRASES, key=lambda p: len(p[0]) + len(p[1]), reverse=True))
_PROTECTED_MIXED_RE = re.compile(
    r"(?<![A-Za-z0-9_])(?:"
    + "|".join(f"{re.escape(en)}[ \\u00a0]?{re.escape(zh)}" for en, zh in _PROTECTED_MIXED_SORTED)
    + r")",
    re.IGNORECASE,
)
_FALLBACK_TOKEN_RE = re.compile(r"[A-Za-z0-9_]+(?:[.'/-][A-Za-z0-9_]+)*|[\u4e00-\u9fff]|[^\s]")

_NODE_SEGMENTER_SCRIPT = (
    'const fs=require("fs");'
    'if(typeof Intl==="undefined"||typeof Intl.Segmenter!=="function")process.exit(2);'
    'const seg=new Intl.Segmenter("zh-CN",{granularity:"word"});'
    'const inputs=JSON.parse(fs.readFileSync(0,"utf8"));'
    'const out=inputs.map(t=>Array.from(seg.segment(t),s=>s.segment));'
    'process.stdout.write(JSON.stringify(out));'
)

_NODE_SEGMENTER_STATE: Optional[bool] = None
_JIEBA = None
_JIEBA_CHECKED = False
_BOUNDARY_CACHE: dict[str, frozenset[int]] = {}


def _apply_compound_protection(text: str, boundaries: set[int]) -> set[int]:
    """保护高频复合词及英文+中文技术短语内部不被劈开，同时确保起止位置处于合法词边界。"""
    for pattern in (_PROTECTED_RE, _PROTECTED_MIXED_RE):
        for m in pattern.finditer(text):
            a, b = m.start(), m.end()
            boundaries.add(a)
            boundaries.add(b)
            for pos in range(a + 1, b):
                boundaries.discard(pos)
    return boundaries


def _tokens_to_boundaries(text: str, tokens: list[str]) -> Optional[set[int]]:
    """按 Python 码点 len(tok) 累加计算精确字符下标，彻底规避 JS UTF-16 偏移差异。"""
    if "".join(tokens) != text:
        return None
    out: set[int] = {0, len(text)}
    pos = 0
    for tok in tokens:
        pos += len(tok)
        out.add(pos)
    return out


def _node_segment_batch(texts: list[str]) -> Optional[list[list[str]]]:
    global _NODE_SEGMENTER_STATE
    if _NODE_SEGMENTER_STATE is False or not texts:
        return None if _NODE_SEGMENTER_STATE is False else []
    node = shutil.which("node")
    if not node:
        _NODE_SEGMENTER_STATE = False
        return None
    try:
        proc = subprocess.run(
            [node, "-e", _NODE_SEGMENTER_SCRIPT],
            input=json.dumps(texts, ensure_ascii=False).encode("utf-8"),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=10,
            check=False,
        )
    except Exception:  # noqa: BLE001 — 环境无可用 node 时降级
        _NODE_SEGMENTER_STATE = False
        return None
    if proc.returncode != 0:
        _NODE_SEGMENTER_STATE = False
        return None
    try:
        parsed = json.loads(proc.stdout.decode("utf-8"))
    except Exception:  # noqa: BLE001
        return None
    if not isinstance(parsed, list) or len(parsed) != len(texts):
        return None
    _NODE_SEGMENTER_STATE = True
    return parsed


def _get_jieba():
    global _JIEBA, _JIEBA_CHECKED
    if not _JIEBA_CHECKED:
        _JIEBA_CHECKED = True
        try:
            import logging
            import warnings

            with warnings.catch_warnings():
                warnings.simplefilter("ignore")  # 屏蔽 Python 3.14 下 jieba 的 SyntaxWarning / DeprecationWarning
                import jieba  # type: ignore

            jieba.setLogLevel(logging.WARNING)
            _JIEBA = jieba
        except Exception:  # noqa: BLE001 — jieba 是可选降级依赖
            _JIEBA = None
    return _JIEBA


def _fallback_boundaries(text: str) -> set[int]:
    """Intl.Segmenter 不可用时的降级路径：优先 jieba，否则纯正则 + 复合词保护。"""
    jb = _get_jieba()
    if jb is not None:
        out: set[int] = {0, len(text)}
        pos = 0
        for w in jb.cut(text, HMM=True):
            pos += len(w)
            out.add(pos)
        return _apply_compound_protection(text, out)
    out = {0, len(text)}
    for m in _FALLBACK_TOKEN_RE.finditer(text):
        out.add(m.start())
        out.add(m.end())
    return _apply_compound_protection(text, out)


def word_boundaries_batch(texts: Sequence[str]) -> dict[str, set[int]]:
    """单次批量计算多句词边界并写入内存缓存。"""
    unique = list(dict.fromkeys(texts))
    missing = [t for t in unique if t not in _BOUNDARY_CACHE]
    if missing:
        segmented = _node_segment_batch(missing)
        if segmented is not None:
            for t, toks in zip(missing, segmented):
                bounds = _tokens_to_boundaries(t, toks) if isinstance(toks, list) else None
                if bounds is None:
                    bounds = _fallback_boundaries(t)
                else:
                    bounds = _apply_compound_protection(t, bounds)
                _BOUNDARY_CACHE[t] = frozenset(bounds)
        else:
            for t in missing:
                _BOUNDARY_CACHE[t] = frozenset(_fallback_boundaries(t))
    return {t: set(_BOUNDARY_CACHE[t]) for t in unique}


def word_boundaries(text: str) -> set[int]:
    """返回文本中的合法中文词边界下标集合（Python 字符索引）。

    主路径：Node 18+ 内置 Intl.Segmenter('zh-CN', { granularity: 'word' }) + 高频复合词保护表；
    降级路径：可选 jieba 或纯正则保护。
    """
    if not text:
        return {0}
    cached = _BOUNDARY_CACHE.get(text)
    if cached is not None:
        return set(cached)
    return word_boundaries_batch([text])[text]
