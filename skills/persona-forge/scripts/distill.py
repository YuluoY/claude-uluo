#!/usr/bin/env python3
"""
persona-forge — Deterministic Corpus Pre-Distiller (zero local AI models, stdlib only).
Reads a local corpus file or directory of Markdown/text/JSON notes and extracts objective
structural statistics, quoted principles, anti-pattern signals, and vocabulary frequencies
so any LLM can synthesize a high-fidelity persona skill without local NLP models.

Usage:
    python3 distill.py <corpus-file-or-dir> [--output persona-signals.json] [--help]
"""

import argparse
import copy
import json
import re
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

STOPWORDS = {
    "the", "and", "for", "that", "this", "with", "from", "your", "have", "are", "not",
    "but", "you", "can", "will", "into", "when", "what", "how", "why", "all", "any",
    "before", "after", "than", "then", "they", "them", "their", "our", "out", "use",
    "using", "only", "more", "most", "should", "must", "need", "make", "like", "just",
}

BASE_PROFILE = {
    "generated_at": "",
    "sources": [],
    "stats": {
        "file_count": 0,
        "total_chars": 0,
        "total_lines": 0,
        "avg_sentence_chars": 0.0,
    },
    "headings": [],
    "direct_quotes": [],
    "decision_signals": [],
    "antipattern_signals": [],
    "top_terms": [],
}


def collect_sources(target: Path) -> list[Path]:
    if target.is_file():
        return [target]
    files = []
    for p in sorted(target.rglob("*")):
        if p.is_file() and p.suffix.lower() in (".md", ".txt", ".json"):
            if p.name == "meta.json":
                continue
            files.append(p)
    return files


def extract_signals(target: Path) -> dict:
    if not target.exists():
        raise FileNotFoundError(f"Corpus path not found: {target}")

    profile = copy.deepcopy(BASE_PROFILE)
    profile["generated_at"] = datetime.now(timezone.utc).isoformat()
    files = collect_sources(target)
    if not files:
        raise ValueError(f"No readable .md/.txt/.json corpus files found under: {target}")

    all_text = []
    sentences = []
    term_counts: Counter[str] = Counter()

    for f in files:
        txt = f.read_text(encoding="utf-8", errors="ignore")
        profile["sources"].append(str(f.name))
        all_text.append(txt)

        for ln in txt.splitlines():
            s = ln.strip()
            if not s:
                continue
            if s.startswith("#"):
                profile["headings"].append(s.lstrip("#").strip())
            # Quoted principles / signature statements
            for q in re.findall(r"['\"“「]([^'\"”」]{15,200})['\"”」]", s):
                if q not in profile["direct_quotes"]:
                    profile["direct_quotes"].append(q)
            # Decision heuristic cues
            if re.search(r"\b(?:first|before|always|prefer|instead of|measure|trade-?off|principle)\b|优先|原则|权衡|先.+再", s, re.I):
                clean = s.lstrip("-*0123456789. ").strip()
                if len(clean) >= 12 and clean not in profile["decision_signals"]:
                    profile["decision_signals"].append(clean)
            # Anti-pattern / rejection cues
            if re.search(r"\b(?:never|avoid|refuse|don't|do not|anti-?pattern|hiding|ceremony|leaks)\b|禁止|严禁|不要|反模式|避免|拒绝", s, re.I):
                clean = s.lstrip("-*0123456789. ").strip()
                if len(clean) >= 12 and clean not in profile["antipattern_signals"]:
                    profile["antipattern_signals"].append(clean)

        # Sentence stats
        for sent in re.split(r"[.!?。！？\n]+", txt):
            st = sent.strip()
            if len(st) >= 8:
                sentences.append(len(st))

        # English & CJK term frequency (pure regex, zero local models)
        for tok in re.findall(r"[A-Za-z][A-Za-z0-9_-]{2,}|[\u4e00-\u9fff]{2,4}", txt):
            low = tok.lower()
            if low not in STOPWORDS:
                term_counts[low] += 1

    joined = "\n".join(all_text)
    profile["stats"] = {
        "file_count": len(files),
        "total_chars": len(joined),
        "total_lines": len(joined.splitlines()),
        "avg_sentence_chars": round(sum(sentences) / max(1, len(sentences)), 1),
    }
    profile["top_terms"] = [{"term": k, "count": v} for k, v in term_counts.most_common(25)]
    profile["headings"] = profile["headings"][:30]
    profile["direct_quotes"] = profile["direct_quotes"][:25]
    profile["decision_signals"] = profile["decision_signals"][:25]
    profile["antipattern_signals"] = profile["antipattern_signals"][:25]
    return profile


def main():
    parser = argparse.ArgumentParser(
        description="Extract objective persona signals from a local corpus (zero local AI models)."
    )
    parser.add_argument("corpus", help="Path to corpus file or directory (.md/.txt/.json)")
    parser.add_argument("-o", "--output", default="", help="Optional output JSON path")
    args = parser.parse_args()

    try:
        profile = extract_signals(Path(args.corpus).resolve())
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        sys.exit(1)

    payload = json.dumps(profile, indent=2, ensure_ascii=False)
    if args.output:
        out_path = Path(args.output)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(payload, encoding="utf-8")
        print(f"Distilled {profile['stats']['file_count']} file(s) -> {out_path}")
    else:
        print(payload)


if __name__ == "__main__":
    main()
