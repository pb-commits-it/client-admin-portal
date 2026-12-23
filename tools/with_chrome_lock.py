#!/usr/bin/env python3
"""Acquire exclusive fcntl.flock on /tmp/field-ui-chrome.lock, run single-Chrome UI & Lighthouse checks, and release immediately."""

from __future__ import annotations

import fcntl
import subprocess
import sys
import time
from pathlib import Path

LOCK_PATH = Path("/tmp/field-ui-chrome.lock")
HERE = Path(__file__).resolve().parent


def main() -> int:
    with LOCK_PATH.open("a+", encoding="utf-8") as lock_file:
        t0 = time.monotonic()
        fcntl.flock(lock_file.fileno(), fcntl.LOCK_EX)
        waited = time.monotonic() - t0
        try:
            print(f"[field-ui-chrome.lock] acquired exclusive lock after {waited:.2f}s", flush=True)
            proc = subprocess.run(
                ["node", str(HERE / "verify-ui.mjs"), *sys.argv[1:]],
                cwd=str(HERE.parent),
                check=False,
            )
            return proc.returncode
        finally:
            fcntl.flock(lock_file.fileno(), fcntl.LOCK_UN)
            print("[field-ui-chrome.lock] released exclusive lock", flush=True)


if __name__ == "__main__":
    raise SystemExit(main())
