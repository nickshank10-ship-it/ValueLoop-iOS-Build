"""Reject non-demo AdMob unit identifiers in the exported iOS bundle."""
from pathlib import Path
import re
import sys

DEMO_PUBLISHER = "ca-app-pub-3940256099942544"
DEMO_BANNER = f"{DEMO_PUBLISHER}/2934735716"
AD_UNIT = re.compile(r"ca-app-pub-[0-9]+/[0-9]+")


def verify_export(directory: Path) -> None:
    bundles = sorted(directory.rglob("*.hbc"))
    if not bundles:
        raise ValueError("No exported Hermes bundle found")
    units = set()
    for bundle in bundles:
        data = bundle.read_bytes()
        units.update(AD_UNIT.findall(data.decode("latin-1")))
        for offset in (0, 1):
            units.update(AD_UNIT.findall(data[offset:].decode("utf-16-le", errors="ignore")))
    if any(unit.split("/", 1)[0] != DEMO_PUBLISHER for unit in units):
        raise ValueError("Export contains a non-demo AdMob ad unit")
    if DEMO_BANNER not in units:
        raise ValueError("Expected fixed-size iOS demo banner is absent from the export")


if __name__ == "__main__":
    try:
        verify_export(Path(sys.argv[1]))
    except (IndexError, OSError, ValueError) as error:
        sys.exit(str(error))
    print("Export contains the expected Google demo banner and only demo ad units.")
