"""Measure CPU-dependent differences after inference. No model code, weights or image edits.

Pass a trusted directory of PNGs produced by the replay scripts. In check mode
the PNG digests must match the selected record before Pillow reads the images.
"""

import argparse
import hashlib
import io
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image

from models import COLLECTION_SHA, ROOT, read_replication

BASE = ROOT / "public/collection"
FINGERPRINT = ROOT / "docs/xeon-8370c.json"


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def originals():
    raw = (BASE / "images.json").read_bytes()
    if sha(raw) != COLLECTION_SHA:
        raise ValueError("Unexpected collection manifest")
    index = json.loads(raw)
    for level in index["learned"]["levels"]:
        wire = level["wire"]
        packet = (BASE / wire["file"]).read_bytes()
        if sha(packet) != wire["sha256"]:
            raise ValueError("Unknown MIF1 file")
        yield packet, level["output"]
    grid = index["diffusion"]["condition"]
    condition = (BASE / grid["file"]).read_bytes()
    if sha(condition) != grid["sha256"]:
        raise ValueError("Unexpected thumbnail")
    for item in index["diffusion"]["samples"]:
        yield struct.pack(">I", item["seed"]) + condition, item["output"]


def raster(path, expected=None):
    if not path.is_file() or not 0 < path.stat().st_size <= 1_500_000:
        raise ValueError(f"Missing or oversized PNG: {path}")
    raw = path.read_bytes()
    file = {"file": path.name, "bytes": len(raw), "sha256": sha(raw)}
    if expected is not None and any(expected[k] != v for k, v in file.items()):
        raise ValueError(f"Unexpected PNG: {path.name}")
    with Image.open(io.BytesIO(raw), formats=["PNG"]) as image:
        if image.size != (768, 576) or image.mode != "RGB":
            raise ValueError("Unexpected pixel format")
        file["rgbSha256"] = sha(image.tobytes())
        if expected is not None and file != expected:
            raise ValueError(f"Unexpected RGB: {path.name}")
        return np.asarray(image, dtype=np.int16), file


def distance(before, after):
    delta = np.abs(before.astype(np.int16) - after.astype(np.int16))
    return {"pixels": int(np.any(delta != 0, axis=2).sum()),
            "channels": int(np.count_nonzero(delta)),
            "max": int(delta.max()), "absoluteSum": int(delta.sum())}


def example(before, after):
    """Select the changed pixel nearest the center, breaking ties in row order."""
    y, x = np.nonzero((before != after).any(axis=2))
    if len(x) == 0:
        return None
    height, width, _ = before.shape
    i = np.argmin((2 * x - width + 1) ** 2 + (2 * y - height + 1) ** 2)
    row, col = int(y[i]), int(x[i])
    return {"x": col, "y": row, "display": before[row, col].tolist(),
            "measured": after[row, col].tolist()}


def compare(folder, expected=None, learned_only=False):
    result = {}
    for packet, display in originals():
        name = display["file"]
        if learned_only and not name.startswith("q"):
            continue
        archive, _ = raster(BASE / name, display)
        image, measured = raster(folder / name, expected[name]["measured"] if expected else None)
        diff = distance(archive, image)
        row = {"packetSha256": sha(packet), "display": display,
               "measured": measured, "difference": diff, "example": example(archive, image)}
        if expected and row != expected[name]:
            raise ValueError(f"Different comparison for {name}")
        result[name] = row
        print(name, diff)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--learned-only", action="store_true", help="Check only the three MIF1 results")
    parser.add_argument("--measure", type=Path, help="Record a new trusted local run to an unused path")
    args = parser.parse_args()
    if args.measure:
        rows = compare(args.folder, learned_only=args.learned_only)
        with args.measure.open("x", encoding="utf-8") as f:
            json.dump(rows, f, indent=2)
            f.write("\n")
    else:
        observed = read_replication(FINGERPRINT)
        compare(args.folder, observed, args.learned_only)
        print("All compared files and differences match the Xeon 8370C record exactly.")
