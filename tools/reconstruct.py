"""Replay only the six known museum packets, without reading the reference photograph."""

import argparse
import hashlib
import io
import json
import struct
from pathlib import Path

from images import SEEDS, configure, decode_packet, generate_packet, load_codec, load_pipeline, torch
from models import (CODECS, COLLECTION_SHA, ROOT, comparison_target, read_replication, verify)

COLLECTION = ROOT / "public" / "collection"


def matches(data, record):
    return len(data) == record["bytes"] and hashlib.sha256(data).hexdigest() == record["sha256"]


def packets(args, manifest):
    """Read only the supported packet sizes. identify() checks digests before inference."""
    levels = manifest["learned"]["levels"]
    diffusion = manifest["diffusion"]
    if args.check_all:
        for quality in CODECS:
            args.packets.append(COLLECTION / f"q{quality}.mif")
        condition = (COLLECTION / "condition.png").read_bytes()
        for sample in diffusion["samples"]:
            yield struct.pack(">I", sample["seed"]) + condition
    allowed_sizes = {item["wire"]["bytes"] for item in levels}
    allowed_sizes.add(4 + diffusion["condition"]["bytes"])
    for path in args.packets:
        if not path.is_file() or path.stat().st_size not in allowed_sizes:
            raise ValueError(f"Unexpected packet size: {path}")
        yield path.read_bytes()


def identify(data, manifest):
    for item in manifest["learned"]["levels"]:
        if item["quality"] in CODECS and matches(data, item["wire"]):
            return "codec", item["quality"], item["output"]
    diffusion = manifest["diffusion"]
    if matches(data[4:], diffusion["condition"]):
        seed, = struct.unpack(">I", data[:4])
        for item in diffusion["samples"]:
            if seed in SEEDS and seed == item["seed"]:
                return "ldm", seed, item["output"]
    raise ValueError("Expected a byte-for-byte export from exhibit 03 or 04")


@torch.inference_mode()
def replay(args):
    raw = (COLLECTION / "images.json").read_bytes()
    if hashlib.sha256(raw).hexdigest() != COLLECTION_SHA:
        raise ValueError("Unexpected collection manifest")
    manifest = json.loads(raw)
    comparison = read_replication(args.compare_to)
    configure()
    pipe = None
    verified = False
    for data in packets(args, manifest):
        kind, index, display = identify(data, manifest)
        expected = comparison_target(display, data, comparison)
        if kind == "codec":
            if not verified:
                verify(args.cache, "codec")
                verified = True
            image = decode_packet(load_codec(args.cache, index), data, index)
            file = f"q{index}.png"
        else:
            if pipe is None:
                pipe, _ = load_pipeline(args.cache)
            image = generate_packet(pipe, data)
            file = f"seed-{index}.png"

        buffer = io.BytesIO()
        image.save(buffer, format="PNG", compress_level=9)
        png = buffer.getvalue()
        rgb_hash = hashlib.sha256(image.tobytes()).hexdigest()
        print(file, len(data), "packet bytes. RGB SHA-256", rgb_hash)
        if expected["rgbSha256"] != rgb_hash or not matches(png, expected):
            raise ValueError("Result differs from the selected record. Check CPU and library versions.")
        if args.out:
            args.out.mkdir(parents=True, exist_ok=True)
            with (args.out / file).open("xb") as dest:
                dest.write(png)
        if expected == display:
            print("Exact RGB and PNG match to the exhibit.")
        else:
            print("Exact RGB and PNG match to the Xeon 8370C run. The exhibit pixels differ.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("packets", type=Path, nargs="*", help="Known .mif or .seed-png files")
    parser.add_argument("--check-all", action="store_true", help="Replay the entire pinned set")
    parser.add_argument("--cache", type=Path, default=ROOT / ".models")
    parser.add_argument("--out", type=Path, help="Also save decoded PNGs here without overwriting")
    parser.add_argument("--compare-to", type=Path,
                        help="Check against the pinned second run in docs/xeon-8370c.json")
    args = parser.parse_args()
    if args.check_all == bool(args.packets):
        parser.error("Specify either --check-all or one or more packet paths")
    replay(args)
