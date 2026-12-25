#!/usr/bin/env python3
"""
diagram — Unified Single-Entry CLI for Mermaid & Matplotlib static technical diagrams.

Usage:
    python3 diagram.py types
    python3 diagram.py template --type sequence
    python3 diagram.py enforce <file|-> --type sequence --theme dark
    python3 diagram.py validate <file|-> --type flowchart
    python3 diagram.py schema --type radar
    python3 diagram.py generate --type radar --data data.yaml -o radar.png
    python3 diagram.py export <file> --theme dark -o out.png
    python3 diagram.py layered [--theme dark] [--layout arch.yaml] [-o arch.png]
"""
import subprocess
import sys
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
SHARED_DIR = SCRIPTS_DIR / "_shared"


def main():
    if len(sys.argv) >= 2 and sys.argv[1] == "layered":
        cmd = [sys.executable, str(SHARED_DIR / "layered_architecture.py"), *sys.argv[2:]]
        sys.exit(subprocess.call(cmd))

    # Forward all other commands to unified mermaid/matplotlib router
    sys.path.insert(0, str(SCRIPTS_DIR))
    from _shared import mermaid as mermaid_cli
    mermaid_cli.main()


if __name__ == "__main__":
    main()
