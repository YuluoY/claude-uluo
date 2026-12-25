"""叙事与去 AI 味软告警 QA（只出 warning，绝不阻塞退出码）。

规则列表：
- no_visual_assets      全片镜头 >= 3 但无任何视觉素材/图形/图标/图表/代码/自定义场景
- ppt_heavy_storyboard  全片镜头 >= 3 中超过 50% 为传统静态文字卡且全片无动态场景
- text_wall_streak      连续 >= 3 个纯文字无图标镜头（Statement/BulletList/Definition/CardGrid/FlowSteps/Compare）
- narration_echo        Statement.text 与本镜口播去标点后重合率 > 80% 且字数 >= 12（提醒屏幕提炼而非复读）
- duplicate_copy        同镜头 title 与 verdict 或 subtitle 完全同词重复
- compare_vs_hint       Compare 未显式设 badge 且文案偏协作/分工类，提示可设 badge: "pair"
- partial_at            场景存在 0 < len(at) < len(items) 部分绑定提示点，提醒易造成节奏失衡
- undefined_cue_at      场景 props.at 引用了本镜未定义的 cue ID
- invalid_emphasis_prop 镜头 props.emphasis 类型非法（如误写为布尔值/数字/对象）
- camera_drift_risk     自定义 TSX 存在正弦呼吸缩放或背景 <pattern> 连续漂移，易引发观片眩晕
"""
from __future__ import annotations

import difflib
import re
from pathlib import Path
from typing import Any, Optional

from .paths import Project
from .storyboard import Shot, Storyboard
from .textproc import strip_for_compare

DYNAMIC_COMPONENTS = frozenset({
    "FullBleedMedia",
    "FlowCanvas",
    "SplitRace",
    "AppStage",
    "MemeCallout",
    "AlgoScene",
})

VISUAL_COMPONENTS = DYNAMIC_COMPONENTS | frozenset({
    "ImageText",
    "ImageFocus",
    "BarChart",
    "BigNumber",
    "StatGrid",
    "EventLine",
    "CodeSnippet",
})

TEXT_WALL_COMPONENTS = frozenset({
    "Statement",
    "BulletList",
    "Definition",
    "CardGrid",
    "FlowSteps",
    "Compare",
})

STATIC_TEXT_CARD_COMPONENTS = TEXT_WALL_COMPONENTS | frozenset({
    "TitleCard",
})

BUILTIN_NON_VISUAL_COMPONENTS = TEXT_WALL_COMPONENTS | frozenset({
    "TitleCard",
    "Section",
    "Agenda",
    "Quote",
})

ALL_BUILTIN_COMPONENTS = VISUAL_COMPONENTS | BUILTIN_NON_VISUAL_COMPONENTS

COLLAB_KEYWORDS = ("分工", "协作", "配合", "各司其职", "互补")


def _has_icon_prop(obj: Any) -> bool:
    """递归检查组件 props（含卡片/分栏/步骤子项）是否配置了非空 icon。"""
    if isinstance(obj, dict):
        icon_val = obj.get("icon")
        if isinstance(icon_val, str) and icon_val.strip():
            return True
        icons_val = obj.get("icons")
        if isinstance(icons_val, list) and any(isinstance(x, str) and x.strip() for x in icons_val):
            return True
        return any(_has_icon_prop(v) for k, v in obj.items() if k not in ("icon", "icons"))
    if isinstance(obj, list):
        return any(_has_icon_prop(item) for item in obj)
    return False


def _is_visual_shot(sh: Shot) -> bool:
    src_type = sh.source.get("type")
    if src_type in ("image", "clip"):
        return True
    if src_type != "scene":
        return False
    comp = str(sh.source.get("component") or "")
    props = sh.source.get("props") or {}
    if comp in VISUAL_COMPONENTS:
        return True
    if comp and comp not in ALL_BUILTIN_COMPONENTS:
        # 自定义非内置场景视为具备独立视觉构图
        return True
    if _has_icon_prop(props):
        return True
    if isinstance(props.get("file"), str) and props["file"].strip():
        return True
    return False


def _is_dynamic_shot(sh: Shot) -> bool:
    src_type = sh.source.get("type")
    if src_type == "clip":
        return True
    if src_type != "scene":
        return False
    comp = str(sh.source.get("component") or "")
    if comp in DYNAMIC_COMPONENTS:
        return True
    # 自定义非内置 TSX 场景视为动态视觉镜头
    if comp and comp not in ALL_BUILTIN_COMPONENTS:
        return True
    return False


def _is_static_text_card(sh: Shot) -> bool:
    if sh.source.get("type") != "scene":
        return False
    comp = str(sh.source.get("component") or "")
    return comp in STATIC_TEXT_CARD_COMPONENTS


def _is_plain_text_wall(sh: Shot) -> bool:
    if sh.source.get("type") != "scene":
        return False
    comp = str(sh.source.get("component") or "")
    if comp not in TEXT_WALL_COMPONENTS:
        return False
    props = sh.source.get("props") or {}
    return not _has_icon_prop(props)


def _collect_strings(obj: Any, out: list[str]) -> None:
    if isinstance(obj, str):
        if obj.strip():
            out.append(obj)
    elif isinstance(obj, dict):
        for v in obj.values():
            _collect_strings(v, out)
    elif isinstance(obj, list):
        for item in obj:
            _collect_strings(item, out)


def _char_overlap_ratio(a: str, b: str) -> float:
    if not a or not b:
        return 0.0
    return difflib.SequenceMatcher(None, a, b, autojunk=False).ratio()


_LIST_ITEM_KEYS_BY_COMP = {
    "BulletList": "items",
    "CardGrid": "cards",
    "FlowSteps": "steps",
    "EventLine": "events",
    "StatGrid": "stats",
    "BarChart": "data",
    "ImageText": "points",
    "AppStage": "lines",
}


def _scene_item_count(comp: str, props: dict) -> int:
    """推断支持数组型 at 的场景组件项数，无法确定时返回 0。"""
    if comp == "FlowCanvas":
        for k in ("phases", "edges", "steps", "nodes"):
            val = props.get(k)
            if isinstance(val, list) and val:
                return len(val)
        return 0
    if comp == "SplitRace":
        for k in ("steps", "milestones", "items"):
            val = props.get(k)
            if isinstance(val, list) and val:
                return len(val)
        return 0
    key = _LIST_ITEM_KEYS_BY_COMP.get(comp)
    if key is not None:
        val = props.get(key)
        return len(val) if isinstance(val, list) else 0
    if comp == "Compare":
        left = (props.get("left") or {}).get("points") if isinstance(props.get("left"), dict) else None
        right = (props.get("right") or {}).get("points") if isinstance(props.get("right"), dict) else None
        return max(len(left) if isinstance(left, list) else 0, len(right) if isinstance(right, list) else 0)
    if comp == "Definition":
        base = 2 if (props.get("term") or props.get("definition")) else 0
        return base + (1 if props.get("example") else 0)
    for fallback_key in ("items", "cards", "steps", "events", "stats", "data", "points", "lines", "phases", "edges"):
        val = props.get(fallback_key)
        if isinstance(val, list):
            return len(val)
    return 0


def _referenced_cue_ids(props: dict) -> list[str]:
    """收集组件 props 中引用的全部 cue ID（含顶层 at/lockAt、highlight.at 及嵌套数组项的 at/until）。"""
    refs: list[str] = []
    for top_key in ("at", "lockAt"):
        val = props.get(top_key)
        if isinstance(val, str) and val.strip():
            refs.append(val.strip())
        elif isinstance(val, list):
            for item in val:
                if isinstance(item, str) and item.strip():
                    refs.append(item.strip())
    highlight = props.get("highlight")
    if isinstance(highlight, dict):
        h_at = highlight.get("at")
        if isinstance(h_at, str) and h_at.strip():
            refs.append(h_at.strip())
    for nested_key in ("focus", "highlights", "edges", "phases", "lines", "steps", "milestones"):
        nested = props.get(nested_key)
        if isinstance(nested, list):
            for entry in nested:
                if isinstance(entry, dict):
                    for field in ("at", "until"):
                        c_val = entry.get(field)
                        if isinstance(c_val, str) and c_val.strip():
                            refs.append(c_val.strip())
    return list(dict.fromkeys(refs))


_SINE_COS_CALL_RE = re.compile(r"\bMath\.(?:sin|cos)\s*\(")
_VAR_DECL_RE = re.compile(r"\b(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=")
_FRAME_ALIAS_RE = re.compile(r"\bframe\s*:\s*([A-Za-z_$][A-Za-z0-9_$]*)")
_IDENT_NO_DOT_RE = re.compile(r"(?<!\.)\b([A-Za-z_$][A-Za-z0-9_$]*)\b")
_CSS_MOTION_FN_RE = re.compile(r"\b(?:scale(?:[XY3]d?)?|translate[XY])\s*\(")
_JSX_MOTION_ATTR_RE = re.compile(r"\b(?:fromScale|toScale|scale|translate[XY]|z)\s*=\s*\{")
_OBJ_MOTION_PROP_RE = re.compile(r"\b(?:fromScale|toScale|scale|translate[XY])\s*:\s*")
_BASE_TIME_VARS = frozenset({"frame", "fps", "t", "time", "sec", "seconds", "progress", "p", "elapsed"})


def _strip_tsx_comments(code: str) -> str:
    """保留字符串/模板字面量，精准剥离 /* ... */ 块注释与非字符串内的 // 行尾注释。"""
    out: list[str] = []
    i = 0
    n = len(code)
    # 栈记录嵌套模板字面量中 ${...} 的花括号深度
    tpl_brace_stack: list[int] = []
    in_str: Optional[str] = None
    while i < n:
        ch = code[i]
        nxt = code[i + 1] if i + 1 < n else ""
        if in_str is not None:
            out.append(ch)
            if ch == "\\" and i + 1 < n:
                out.append(nxt)
                i += 2
                continue
            if in_str == "`" and ch == "$" and nxt == "{":
                out.append(nxt)
                tpl_brace_stack.append(1)
                in_str = None
                i += 2
                continue
            if ch == in_str:
                in_str = None
            i += 1
            continue

        # 处于代码态：检查注释
        if ch == "/" and nxt == "*":
            end = code.find("*/", i + 2)
            if end < 0:
                break
            # 保留换行数以免错位，且用空格隔开防止左右标识粘连
            newlines = code[i:end + 2].count("\n")
            out.append("\n" * newlines if newlines else " ")
            i = end + 2
            continue
        if ch == "/" and nxt == "/":
            end = code.find("\n", i + 2)
            if end < 0:
                break
            i = end
            continue

        if ch in ("'", '"', "`"):
            in_str = ch
            out.append(ch)
            i += 1
            continue

        if tpl_brace_stack:
            if ch == "{":
                tpl_brace_stack[-1] += 1
            elif ch == "}":
                tpl_brace_stack[-1] -= 1
                if tpl_brace_stack[-1] == 0:
                    tpl_brace_stack.pop()
                    in_str = "`"
        out.append(ch)
        i += 1
    return "".join(out)


def _scan_balanced(code: str, open_idx: int, open_ch: str, close_ch: str) -> tuple[str, int]:
    """从 open_idx（指向 open_ch）起按括号深度提取平衡内容（正确跨越字符串与模板字面量嵌套花括号）。"""
    n = len(code)
    depth = 0
    in_str: Optional[str] = None
    tpl_stack: list[int] = []
    i = open_idx
    while i < n:
        ch = code[i]
        nxt = code[i + 1] if i + 1 < n else ""
        if in_str is not None:
            if ch == "\\" and i + 1 < n:
                i += 2
                continue
            if in_str == "`" and ch == "$" and nxt == "{":
                tpl_stack.append(1)
                in_str = None
                i += 2
                continue
            if ch == in_str:
                in_str = None
            i += 1
            continue
        if ch in ("'", '"', "`"):
            in_str = ch
            i += 1
            continue
        if tpl_stack:
            if ch == "{":
                tpl_stack[-1] += 1
            elif ch == "}":
                tpl_stack[-1] -= 1
                if tpl_stack[-1] == 0:
                    tpl_stack.pop()
                    in_str = "`"
            i += 1
            continue
        if ch == open_ch:
            depth += 1
        elif ch == close_ch:
            depth -= 1
            if depth == 0:
                return code[open_idx + 1:i], i + 1
        i += 1
    return code[open_idx + 1:], n


def _scan_expr_until_delim(code: str, start: int) -> str:
    """提取对象属性值或变量赋值右值，停在顶层逗号/分号/右花括号/换行处。"""
    n = len(code)
    paren = brace = bracket = 0
    in_str: Optional[str] = None
    tpl_stack: list[int] = []
    i = start
    while i < n:
        ch = code[i]
        nxt = code[i + 1] if i + 1 < n else ""
        if in_str is not None:
            if ch == "\\" and i + 1 < n:
                i += 2
                continue
            if in_str == "`" and ch == "$" and nxt == "{":
                tpl_stack.append(1)
                in_str = None
                i += 2
                continue
            if ch == in_str:
                in_str = None
            i += 1
            continue
        if ch in ("'", '"', "`"):
            in_str = ch
            i += 1
            continue
        if tpl_stack:
            if ch == "{":
                tpl_stack[-1] += 1
            elif ch == "}":
                tpl_stack[-1] -= 1
                if tpl_stack[-1] == 0:
                    tpl_stack.pop()
                    in_str = "`"
            i += 1
            continue
        if ch == "(":
            paren += 1
        elif ch == ")" and paren > 0:
            paren -= 1
        elif ch == "{":
            brace += 1
        elif ch == "}":
            if brace == 0 and paren == 0 and bracket == 0:
                break
            if brace > 0:
                brace -= 1
        elif ch == "[":
            bracket += 1
        elif ch == "]" and bracket > 0:
            bracket -= 1
        elif paren == 0 and brace == 0 and bracket == 0 and ch in (",", ";", "\n"):
            break
        i += 1
    return code[start:i]


def _expr_idents(expr: str) -> set[str]:
    """提取表达式中出现的非属性尾标识符（加上任意位置的 frame）。"""
    ids = set(_IDENT_NO_DOT_RE.findall(expr))
    if re.search(r"\bframe\b", expr):
        ids.add("frame")
    return ids


def _collect_time_and_trig_vars(cleaned: str) -> tuple[set[str], set[str]]:
    """收集时间/帧衍生变量集合，以及由时间驱动的 Math.sin/Math.cos 衍生变量集合。"""
    time_vars: set[str] = set(_BASE_TIME_VARS)
    for m in _FRAME_ALIAS_RE.finditer(cleaned):
        time_vars.add(m.group(1))

    decls: list[tuple[str, str]] = []
    for m in _VAR_DECL_RE.finditer(cleaned):
        var = m.group(1)
        rhs = _scan_expr_until_delim(cleaned, m.end())
        decls.append((var, rhs))
        if "useCurrentFrame(" in rhs:
            time_vars.add(var)

    # 2 轮传播：从 frame / useCurrentFrame / t 推导的偏移变量（如 offset / drift / phase）
    for _ in range(2):
        for var, rhs in decls:
            if var not in time_vars and (_expr_idents(rhs) & time_vars):
                time_vars.add(var)

    trig_vars: set[str] = set()
    for var, rhs in decls:
        if _expr_uses_time_trig(rhs, time_vars):
            trig_vars.add(var)
    # 1-hop 派生（如 const pulse = Math.sin(t); const s = 1 + 0.02 * pulse）
    for var, rhs in decls:
        if var not in trig_vars and (_expr_idents(rhs) & trig_vars):
            trig_vars.add(var)
    return time_vars, trig_vars


def _expr_uses_time_trig(expr: str, time_vars: set[str]) -> bool:
    """检查表达式中是否存在以时间/帧变量为参数的 Math.sin(...) 或 Math.cos(...)。"""
    for m in _SINE_COS_CALL_RE.finditer(expr):
        arg, _ = _scan_balanced(expr, m.end() - 1, "(", ")")
        if _expr_idents(arg) & time_vars:
            return True
    return False


def _extract_pattern_opening_tags(code: str) -> list[str]:
    """按花括号深度与引号状态提取完整 <pattern ...> 起始标签，不截断 ${...} 或 {{...}}。"""
    tags: list[str] = []
    n = len(code)
    for m in re.finditer(r"<pattern(?=[\s/>])", code):
        i = m.start() + len("<pattern")
        brace = 0
        in_str: Optional[str] = None
        tpl_stack: list[int] = []
        while i < n:
            ch = code[i]
            nxt = code[i + 1] if i + 1 < n else ""
            if in_str is not None:
                if ch == "\\" and i + 1 < n:
                    i += 2
                    continue
                if in_str == "`" and ch == "$" and nxt == "{":
                    tpl_stack.append(1)
                    in_str = None
                    i += 2
                    continue
                if ch == in_str:
                    in_str = None
                i += 1
                continue
            if ch in ("'", '"', "`"):
                in_str = ch
                i += 1
                continue
            if tpl_stack:
                if ch == "{":
                    tpl_stack[-1] += 1
                elif ch == "}":
                    tpl_stack[-1] -= 1
                    if tpl_stack[-1] == 0:
                        tpl_stack.pop()
                        in_str = "`"
                i += 1
                continue
            if ch == "{":
                brace += 1
            elif ch == "}" and brace > 0:
                brace -= 1
            elif ch == ">" and brace == 0:
                tags.append(code[m.start():i + 1])
                break
            i += 1
    return tags


def _extract_jsx_attr_exprs(tag: str, attr_names: tuple[str, ...]) -> list[tuple[str, str]]:
    """按花括号深度从 JSX 起始标签中提取指定属性的 {...} 完整表达式。"""
    out: list[tuple[str, str]] = []
    pat = re.compile(r"\b(" + "|".join(re.escape(a) for a in attr_names) + r")\s*=\s*\{")
    pos = 0
    while True:
        m = pat.search(tag, pos)
        if not m:
            break
        expr, next_pos = _scan_balanced(tag, m.end() - 1, "{", "}")
        out.append((m.group(1), expr))
        pos = next_pos
    return out


def _detect_camera_drift_reasons(code: str) -> list[str]:
    """检测自定义 TSX 中易引发观片眩晕的两类反模式：时间驱动正弦/余弦缩放位移、背景 <pattern> 动态漂移。"""
    cleaned = _strip_tsx_comments(code)
    time_vars, trig_vars = _collect_time_and_trig_vars(cleaned)
    reasons: list[str] = []

    # 1. 仅在 scale/fromScale/toScale/z/translateX/translateY 右侧检测时间驱动的 Math.sin / Math.cos
    has_periodic_jitter = False
    for m in _CSS_MOTION_FN_RE.finditer(cleaned):
        arg, _ = _scan_balanced(cleaned, m.end() - 1, "(", ")")
        if _expr_uses_time_trig(arg, time_vars) or (_expr_idents(arg) & trig_vars):
            has_periodic_jitter = True
            break
    if not has_periodic_jitter:
        for m in _JSX_MOTION_ATTR_RE.finditer(cleaned):
            expr, _ = _scan_balanced(cleaned, m.end() - 1, "{", "}")
            if _expr_uses_time_trig(expr, time_vars) or (_expr_idents(expr) & trig_vars):
                has_periodic_jitter = True
                break
    if not has_periodic_jitter:
        for m in _OBJ_MOTION_PROP_RE.finditer(cleaned):
            expr = _scan_expr_until_delim(cleaned, m.end())
            if _expr_uses_time_trig(expr, time_vars) or (_expr_idents(expr) & trig_vars):
                has_periodic_jitter = True
                break
    if has_periodic_jitter:
        reasons.append("检测到由时间驱动的 Math.sin()/Math.cos() 周期缩放或位移抖动（scale/translate/z）")

    # 2. <pattern> 绑定随时间动态平移的 x={...} / y={...} / patternTransform={...}
    has_pattern_drift = False
    for tag in _extract_pattern_opening_tags(cleaned):
        for attr, expr in _extract_jsx_attr_exprs(tag, ("x", "y", "patternTransform")):
            if attr in ("x", "y"):
                if _expr_idents(expr) & time_vars:
                    has_pattern_drift = True
                    break
            elif attr == "patternTransform":
                if "translate" in expr.lower() and (_expr_idents(expr) & time_vars):
                    has_pattern_drift = True
                    break
        if has_pattern_drift:
            break
    if has_pattern_drift:
        reasons.append("检测到 <pattern> 绑定随时间变化的平移属性（x/y/patternTransform 持续漂移）")

    return reasons


def _index_exported_scene_files(scenes_dir: Path) -> list[Path]:
    """解析 src/scenes/index.ts 中相对引入/导出的本地 .tsx 文件。"""
    index_ts = scenes_dir / "index.ts"
    if not index_ts.is_file():
        return []
    try:
        raw = _strip_tsx_comments(index_ts.read_text(encoding="utf-8", errors="replace"))
    except OSError:
        return []
    found: list[Path] = []
    for m in re.finditer(r"""\bfrom\s+["'](\.[^"']+)["']""", raw):
        rel = m.group(1)
        base = (scenes_dir / rel).resolve()
        candidates = [base] if base.suffix == ".tsx" else [base.with_suffix(".tsx"), base / "index.tsx"]
        for c in candidates:
            if c.is_file() and c not in found:
                found.append(c)
    return found


def _select_scene_tsx_files(project: Project, sb: Optional[Storyboard] = None) -> list[Path]:
    """优先仅扫描被 storyboard 引用或由 src/scenes/index.ts 导出的文件，避免未引用草稿误报。"""
    scenes_dir = project.root / "src" / "scenes"
    if not scenes_dir.is_dir():
        return []
    all_tsx = sorted(scenes_dir.rglob("*.tsx"))
    if not all_tsx:
        return []

    index_files = _index_exported_scene_files(scenes_dir)
    if sb is None:
        return index_files if index_files else all_tsx

    used_custom = {
        str(sh.source.get("component") or "")
        for sh in sb.shots
        if sh.source.get("type") == "scene"
        and sh.source.get("component")
        and sh.source.get("component") not in ALL_BUILTIN_COMPONENTS
    }
    if not used_custom and not index_files:
        return []

    selected: list[Path] = list(index_files)
    if used_custom:
        for f in all_tsx:
            if f in selected:
                continue
            if f.stem in used_custom:
                selected.append(f)
                continue
            try:
                txt = f.read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue
            if any(re.search(rf"\bexport\s+(?:const|function|class|default\s+function)\s+{re.escape(c)}\b", txt) for c in used_custom):
                selected.append(f)
    if selected:
        return sorted(set(selected))
    # 分镜引用了自定义组件但无法精确映射文件名时回退全扫
    return all_tsx


def scan_custom_scenes_drift(project: Project, *, sb: Optional[Storyboard] = None) -> list[dict]:
    """扫描项目自定义 TSX 场景中的背景漂移/呼吸缩放眩晕反模式，返回软告警列表。"""
    findings: list[dict] = []
    for tsx_file in _select_scene_tsx_files(project, sb):
        try:
            code = tsx_file.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        reasons = _detect_camera_drift_reasons(code)
        if reasons:
            rel = project.rel(tsx_file)
            findings.append({
                "code": "camera_drift_risk",
                "shotId": rel,
                "message": (
                    f"{rel}：{'；'.join(reasons)}。"
                    "请保持固定三脚架视角，禁止背景/元素持续正弦呼吸缩放与点阵网格漂移，避免观片眩晕"
                ),
            })
    return findings


def analyze_storyboard(sb: Storyboard, *, project: Optional[Project] = None) -> list[dict]:
    """返回结构化叙事质量建议列表：[{"code", "shotId", "message"}, ...]。"""
    findings: list[dict] = []
    shots = sb.shots

    # 1. no_visual_assets
    if len(shots) >= 3 and not any(_is_visual_shot(sh) for sh in shots):
        findings.append({
            "code": "no_visual_assets",
            "shotId": None,
            "message": (
                f"全片共 {len(shots)} 个镜头但没有任何视觉素材/图解/图标/数据图/代码或自定义场景，"
                "建议至少穿插 1–2 个视觉锚点镜（可用 vp.py asset 拉取图标、实拍图或图解）"
            ),
        })

    # 1b. ppt_heavy_storyboard
    if len(shots) >= 3:
        static_cards = [sh.id for sh in shots if _is_static_text_card(sh)]
        if len(static_cards) / len(shots) > 0.5 and not any(_is_dynamic_shot(sh) for sh in shots):
            findings.append({
                "code": "ppt_heavy_storyboard",
                "shotId": None,
                "message": (
                    f"全片 {len(static_cards)}/{len(shots)} 镜（{len(static_cards) / len(shots):.0%}）为静态文字卡"
                    "且没有任何动态场景，容易沦为“配音 PPT”，建议至少引入 1–2 个动态舞台"
                    "（FlowCanvas / SplitRace / AppStage / FullBleedMedia / MemeCallout 或自定义 TSX 场景）"
                ),
            })

    # 2. text_wall_streak
    streak: list[str] = []

    def _flush_streak() -> None:
        if len(streak) >= 3:
            findings.append({
                "code": "text_wall_streak",
                "shotId": streak[0],
                "message": (
                    f"连续 {len(streak)} 个纯文字无图标镜头（{' → '.join(streak)}），"
                    "容易造成文字墙疲劳，建议穿插视觉图解/数据卡或给卡片配 icon"
                ),
            })
        streak.clear()

    for sh in shots:
        if _is_plain_text_wall(sh):
            streak.append(sh.id)
        else:
            _flush_streak()
    _flush_streak()

    # 3, 4, 5: 逐镜头检查
    for sh in shots:
        if sh.source.get("type") != "scene":
            continue
        comp = str(sh.source.get("component") or "")
        props = sh.source.get("props") or {}

        # 3. narration_echo
        if comp == "Statement":
            stmt_text = props.get("text")
            if isinstance(stmt_text, str):
                stmt_clean = strip_for_compare(stmt_text)
                if len(stmt_clean) >= 12 and sh.sentences:
                    narr_clean = strip_for_compare("".join(s.text for s in sh.sentences))
                    full_ratio = _char_overlap_ratio(stmt_clean, narr_clean)
                    max_sent_ratio = max(
                        (_char_overlap_ratio(stmt_clean, strip_for_compare(s.text)) for s in sh.sentences),
                        default=0.0,
                    )
                    best_ratio = max(full_ratio, max_sent_ratio)
                    if best_ratio > 0.80:
                        findings.append({
                            "code": "narration_echo",
                            "shotId": sh.id,
                            "message": (
                                f"镜头 {sh.id}：Statement 屏幕文案与口播去标点后重合率达 {best_ratio:.0%}"
                                f"（{len(stmt_clean)} 字），建议屏幕提炼关键词/短结论而非复读口播"
                            ),
                        })

        # 4. duplicate_copy
        title = props.get("title")
        if isinstance(title, str) and title.strip():
            norm_title = strip_for_compare(title).lower()
            if norm_title:
                for field in ("verdict", "subtitle"):
                    other = props.get(field)
                    if isinstance(other, str) and other.strip():
                        if strip_for_compare(other).lower() == norm_title:
                            findings.append({
                                "code": "duplicate_copy",
                                "shotId": sh.id,
                                "message": (
                                    f"镜头 {sh.id}：title 与 {field} 完全同词重复（“{title.strip()}”），"
                                    f"建议让 {field} 补充结论或差异化信息"
                                ),
                            })

        # 5. compare_vs_hint
        if comp == "Compare":
            badge = props.get("badge")
            if badge is None or (isinstance(badge, str) and not badge.strip()):
                bag: list[str] = [sh.intent, sh.visual]
                _collect_strings(props, bag)
                bag.extend(s.text for s in sh.sentences)
                corpus = " ".join(bag)
                hit = next((kw for kw in COLLAB_KEYWORDS if kw in corpus), None)
                if hit:
                    findings.append({
                        "code": "compare_vs_hint",
                        "shotId": sh.id,
                        "message": (
                            f"镜头 {sh.id}：Compare 文案偏向协作/分工（命中“{hit}”）且未显式设 badge，"
                            '默认会显示对抗型 VS，建议设 props.badge = "pair"'
                        ),
                    })

        # 6. partial_at & undefined_cue_at
        at_prop = props.get("at")
        if isinstance(at_prop, list):
            item_count = _scene_item_count(comp, props)
            bound_count = sum(1 for x in at_prop if isinstance(x, str) and x.strip())
            if item_count > 0 and 0 < len(at_prop) < item_count:
                findings.append({
                    "code": "partial_at",
                    "shotId": sh.id,
                    "message": (
                        f"镜头 {sh.id}：{comp} 仅绑定了 {len(at_prop)}/{item_count} 个 at 提示点，"
                        "部分绑定容易造成节奏失衡，建议全部绑定或全部留空由句子自动分配"
                    ),
                })
            elif item_count > 0 and 0 < bound_count < item_count and len(at_prop) >= item_count:
                findings.append({
                    "code": "partial_at",
                    "shotId": sh.id,
                    "message": (
                        f"镜头 {sh.id}：{comp} 的 at 数组中仅 {bound_count}/{item_count} 项为有效提示点，"
                        "部分绑定容易造成节奏失衡，建议全部补齐或留空"
                    ),
                })

        # 6b. invalid_emphasis_prop
        if "emphasis" in props and props["emphasis"] is not None:
            emph = props["emphasis"]
            is_valid_emph = isinstance(emph, str) or (
                isinstance(emph, list) and all(isinstance(x, str) for x in emph)
            )
            if not is_valid_emph:
                findings.append({
                    "code": "invalid_emphasis_prop",
                    "shotId": sh.id,
                    "message": (
                        f"镜头 {sh.id}：{comp} 的 props.emphasis 类型非法（当前为 {type(emph).__name__}：{emph!r}），"
                        'emphasis 应为关键词数组（如 ["关键词"]）或单个字符串，不可填布尔值、数字或对象'
                    ),
                })

        refs = _referenced_cue_ids(props)
        if refs:
            defined_cues = {c.id for s in sh.sentences for c in s.cues}
            missing = [cid for cid in refs if cid not in defined_cues]
            if missing:
                findings.append({
                    "code": "undefined_cue_at",
                    "shotId": sh.id,
                    "message": (
                        f"镜头 {sh.id}：{comp} 的 at 引用了本镜未定义的 cue ID："
                        f"{', '.join(missing)}（本镜已定义：{', '.join(sorted(defined_cues)) or '无'}）"
                    ),
                })

    if project is not None:
        findings.extend(scan_custom_scenes_drift(project, sb=sb))

    return findings


def format_warnings(findings: list[dict]) -> list[str]:
    return [f"[{f['code']}] {f['message']}" for f in findings]


def narrative_warnings(sb: Storyboard, *, project: Optional[Project] = None) -> list[str]:
    return format_warnings(analyze_storyboard(sb, project=project))
