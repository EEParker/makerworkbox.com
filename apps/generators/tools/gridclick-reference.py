"""Refresh only GridClick's validation settings. Geometry comes from Workshop."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if len(sys.argv) != 2:
    raise SystemExit("Usage: python tools/gridclick-reference.py PATH_TO_BASE_PLATE_GENERATOR")
sys.path.insert(0, str(Path(sys.argv[1]).resolve() / "src"))
import customizer as c


if __name__ == "__main__":
    settings = dict(defaults=c.DEFAULTS, printers=c.PRESETS, choices=c.CHOICES,
                    bounds=c.BOUNDS, standardOnly=sorted(c.STANDARD_ONLY))
    (ROOT / "gridclick/settings.json").write_text(
        json.dumps(settings, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
