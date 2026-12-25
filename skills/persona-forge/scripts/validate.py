#!/usr/bin/env python3
"""
persona-forge — Cross-model Persona Skill Validator (zero external deps, zero local AI models).
Validates generated persona skills for structural integrity, genuine decision frameworks,
dedicated Gotchas section counting (not full-file headings), and harness neutrality.

Usage:
    python3 validate.py <generated-skill-dir> [--json] [--strict] [--help]
"""

import argparse
import json
import re
import sys
from pathlib import Path


DISALLOWED_LEAKS = [
    (r"\bclaude-uluo\b", "Hardcoded private repo/author (claude-uluo)"),
    (r"\ben_core_web_sm\b|\bspacy\b", "Local NLP model dependency detected"),
    (r"\bAskUserQuestion\b", "Client-specific interactive tool hardcoded"),
]


def parse_frontmatter(content: str):
    m = re.match(r"^---\s*\n(.*?)\n---\s*\n", content, re.S)
    if not m:
        return None, content
    fm_text = m.group(1)
    body = content[m.end():]
    data = {}
    cur_k = None
    buf = []
    for line in fm_text.splitlines():
        kv = re.match(r"^([A-Za-z0-9_-]+)\s*:\s*(.*)$", line)
        if kv:
            if cur_k:
                data[cur_k] = " ".join(buf).strip()
            cur_k = kv.group(1)
            v = kv.group(2).strip()
            buf = [] if v in (">-", ">", "|", "|-") else [v.strip('"').strip("'")]
        elif cur_k:
            buf.append(line.strip())
    if cur_k:
        data[cur_k] = " ".join(buf).strip()
    return data, body


def count_section_items(body: str, heading_pattern: str) -> int:
    """Count bullet points or ### subheadings ONLY inside the matching ## section."""
    m = re.search(rf"^##\s+.*(?:{heading_pattern}).*$", body, re.M | re.I)
    if not m:
        return 0
    rest = body[m.end():]
    next_h2 = re.search(r"^##\s+", rest, re.M)
    section = rest[:next_h2.start()] if next_h2 else rest
    h3 = len(re.findall(r"^###\s+", section, re.M))
    bullets = len(re.findall(r"^\s*(?:[-*]|\d+\.)\s+\S", section, re.M))
    return max(h3, bullets)


def validate(skill_dir: str, strict: bool = False) -> dict:
    skill = Path(skill_dir).resolve()
    checks = []

    def record(name: str, ok: bool, detail: str, severity: str = "error"):
        checks.append({"check": name, "passed": bool(ok), "severity": severity, "detail": detail})

    skill_md = skill / "SKILL.md"
    if not skill_md.exists():
        record("skill_md_exists", False, f"Missing {skill_md}")
        return _finalize(skill, checks, strict)

    content = skill_md.read_text(encoding="utf-8")
    lines = content.splitlines()
    fm, body = parse_frontmatter(content)

    record("yaml_frontmatter", fm is not None, "Valid --- YAML frontmatter" if fm else "Missing YAML frontmatter")
    if fm:
        name = fm.get("name", "")
        desc = fm.get("description", "")
        record("frontmatter_name", bool(name) and name == skill.name, f"name='{name}' dir='{skill.name}'")
        record("frontmatter_description", len(desc) >= 40, f"len={len(desc)}")
        has_neg = bool(re.search(r"(do\s+not\s+use|not\s+for|不适用|不要用于|排除)", desc, re.I))
        record("negative_trigger_boundary", has_neg, "Explicit Do NOT use boundary in description", severity="warn")

    record("concise_length", 25 <= len(lines) <= 300, f"lines={len(lines)} (target 25..300)", severity="warn" if len(lines) <= 500 else "error")

    # Decision framework / principles presence
    framework_items = count_section_items(body, r"Decision|Framework|Principle|Heuristic|决策|原则|框架|心智")
    record("decision_framework_present", framework_items >= 3, f"items={framework_items} (min 3)")

    # Anti-patterns / Gotchas strictly inside dedicated section
    gotcha_items = count_section_items(body, r"Gotcha|Anti-?Pattern|Red\s*Line|禁忌|反模式|踩坑")
    record("gotchas_antipatterns_present", gotcha_items >= 3, f"items={gotcha_items} (min 3)")

    # Voice / style guidance
    has_voice = bool(re.search(r"^##\s+.*(?:Voice|Style|Tone|Communication|风格|语气|表达)", body, re.M | re.I))
    record("communication_voice_present", has_voice, "Dedicated voice/style section", severity="warn")

    # Harness neutrality & zero leaks (body + frontmatter)
    leaks = []
    for pat, label in DISALLOWED_LEAKS:
        if re.search(pat, content, re.I):
            leaks.append(label)
    record("harness_neutral_no_leaks", len(leaks) == 0, "clean" if not leaks else "; ".join(leaks))

    # Optional references check (do NOT force arbitrary file count or .claude-plugin/plugin.json)
    ref_links = re.findall(r"references/[A-Za-z0-9_.-]+\.md", body)
    missing_refs = [r for r in set(ref_links) if not (skill / r).exists()]
    record("local_references_valid", len(missing_refs) == 0, "all linked refs exist" if not missing_refs else f"missing={missing_refs}")

    return _finalize(skill, checks, strict)


def _finalize(skill: Path, checks: list[dict], strict: bool) -> dict:
    errors = [c for c in checks if not c["passed"] and c["severity"] == "error"]
    warns = [c for c in checks if not c["passed"] and c["severity"] == "warn"]
    passed = len(errors) == 0 and (not strict or len(warns) == 0)
    return {
        "skill_dir": str(skill),
        "passed": passed,
        "error_count": len(errors),
        "warning_count": len(warns),
        "checks": checks,
    }


def main():
    parser = argparse.ArgumentParser(
        description="Validate a generated persona skill for cross-model quality and harness neutrality."
    )
    parser.add_argument("skill_dir", help="Path to generated persona skill directory")
    parser.add_argument("--strict", action="store_true", help="Treat warnings as failures")
    parser.add_argument("--json", action="store_true", help="Print JSON output")
    args = parser.parse_args()

    report = validate(args.skill_dir, strict=args.strict)
    if args.json:
        print(json.dumps(report, indent=2, ensure_ascii=False))
    else:
        for c in report["checks"]:
            mark = "PASS" if c["passed"] else c["severity"].upper()
            print(f"[{mark:5}] {c['check']}: {c['detail']}")
        status = "PASS" if report["passed"] else "FAIL"
        print(f"\nResult: {status} ({report['error_count']} error(s), {report['warning_count']} warning(s))")
    sys.exit(0 if report["passed"] else 1)


if __name__ == "__main__":
    main()
