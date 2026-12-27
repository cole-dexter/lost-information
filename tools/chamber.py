"""Produce nested thumbnail conditions and replay real 4× CompVis draws on CPU."""

import argparse
import hashlib
import io
import json
import struct
from pathlib import Path

from PIL import Image

from images import (H, W, SEEDS, configure, generate_packet, image_record, load_pipeline,
                    metrics, record, torch)
from models import ROOT, sha256

BASE = ROOT / "public/collection"
TABBY = ROOT / "assets/original/tabby.jpg"
CAT_HASH = "d6f36b258f75379aa55ccbc76494d13c4bfb7ad3324332820477b3d671776c48"
# Integer 4:3 crop, preserving the face on the left of the 3008 × 2000 input.
CROP = (0, 0, 2656, 1992)
WIDTHS = (192, 96, 48)
INDEX_SHA = "84b99478903d354530d5bb8ae3c5da4cf8e0a1d5e5bf3e3750565e4d2619a8ad"
COLLECTION_SHA = "4bb7337b6cbadd82875873c6e0390a54da0654f6ae48e1a01ed985b45c962e05"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def lift(condition):
    """The only preprocessing before the original super-resolution pipeline."""
    small = Image.open(io.BytesIO(condition))
    if (small.width not in WIDTHS or small.height * 4 != small.width * 3
            or small.mode != "RGB" or small.format != "PNG"):
        raise ValueError("Expected an RGB chamber PNG")
    small.load()
    if small.width == WIDTHS[0]:
        return small, condition
    expanded = small.resize((192, 144), Image.Resampling.BICUBIC)
    # This internal PNG is never counted or transmitted.
    buf = io.BytesIO()
    expanded.save(buf, format="PNG", compress_level=9)
    return expanded, buf.getvalue()


def decode(pipe, packet):
    """Only four seed bytes and the retained PNG are available to this function."""
    if len(packet) < 40 or int.from_bytes(packet[:4], "big") not in SEEDS:
        raise ValueError("Unknown seed or truncated packet")
    _, normalized = lift(packet[4:])
    return generate_packet(pipe, packet[:4] + normalized)


def reference(name, folder, manifest):
    if name == "morpho":
        info = manifest["source"]
        if sha256(BASE / info["file"]) != info["sha256"]:
            raise ValueError("Incorrect morpho reference")
        return Image.open(BASE / info["file"]), info
    if sha256(TABBY) != CAT_HASH:
        raise ValueError("Incorrect cat photograph")
    cat = Image.open(TABBY).convert("RGB").crop(CROP).resize((W, H), Image.Resampling.LANCZOS)
    return cat, image_record(folder, "tabby", cat)


def make_condition(name, width, prior, folder, manifest):
    small = prior.resize((width, width * 3 // 4), Image.Resampling.BICUBIC)
    if name == "morpho" and width == 192:
        info = manifest["diffusion"]["condition"]
        png = (BASE / info["file"]).read_bytes()
    else:
        info = image_record(folder, f"{name}-{width}", small)
        png = (folder / info["file"]).read_bytes()
    if digest(png) != info["sha256"] or digest(small.tobytes()) != info["rgbSha256"]:
        raise ValueError("Condition mismatch")
    return small, png, info


def pack(seed, png):
    return struct.pack(">I", seed) + png


@torch.inference_mode()
def build(args):
    if sha256(BASE / "images.json") != COLLECTION_SHA:
        raise ValueError("Unexpected collection manifest")
    manifest = json.loads((BASE / "images.json").read_text())
    args.out.mkdir(parents=True, exist_ok=True)
    configure()
    pipe, files = load_pipeline(args.cache)
    if files != manifest["diffusion"]["files"]:
        raise ValueError("The chamber and exhibition must use identical weights")
    index = {"version": 1, "modelsManifestSha256": sha256(BASE / "images.json"),
             "original": record(TABBY), "crop": CROP, "items": []}
    for name in ("tabby", "morpho"):
        full, source = reference(name, args.out, manifest)
        specimen = {"id": name, "source": source, "stages": []}
        prior = full
        for width in WIDTHS:
            prior, png, info = make_condition(name, width, prior, args.out, manifest)
            stage = {"width": width, "condition": info, "inputRgb": digest(lift(png)[0].tobytes()),
                     "samples": []}
            for i, seed in enumerate(SEEDS):
                packet = pack(seed, png)
                slug = f"{name}-{width}-{seed}"
                print(slug, len(packet), "bytes", digest(packet), flush=True)
                if name == "morpho" and width == 192:
                    # Share the three files already independently replayed for room 04.
                    output = manifest["diffusion"]["samples"][i]["output"]
                    path = BASE / output["file"]
                    if sha256(path) != output["sha256"]:
                        raise ValueError("Unexpected cached morpho result")
                    image = Image.open(path)
                elif args.resume and (args.out / (slug + ".png")).is_file():
                    path = args.out / (slug + ".png")
                    image = Image.open(path)
                    output = {**record(path), "rgbSha256": digest(image.tobytes())}
                else:
                    image = decode(pipe, packet)
                    output = image_record(args.out, slug, image)
                if image.size != (W, H) or image.mode != "RGB":
                    raise ValueError("Unexpected reconstruction")
                stage["samples"].append({"seed": seed, "wire": digest(packet),
                                         "output": output, "metrics": metrics(full, image)})
            specimen["stages"].append(stage)
        index["items"].append(specimen)
    (args.out / "chamber.json").write_text(json.dumps(index, indent=2) + "\n")


def entries(folder):
    raw = (folder / "chamber.json").read_bytes()
    if digest(raw) != INDEX_SHA:
        raise ValueError("Unknown chamber manifest")
    index = json.loads(raw)
    if index["version"] != 1 or index["modelsManifestSha256"] != COLLECTION_SHA:
        raise ValueError("Unexpected chamber dependencies")
    for item, name in zip(index["items"], ("tabby", "morpho"), strict=True):
        if item["id"] != name:
            raise ValueError("Unknown subject")
        for stage, width in zip(item["stages"], WIDTHS, strict=True):
            if stage["width"] != width:
                raise ValueError("Unexpected condition size")
            for sample, seed in zip(stage["samples"], SEEDS, strict=True):
                if sample["seed"] != seed:
                    raise ValueError("Unexpected seed order")
                yield name, width, seed, stage, sample


def validate(packet, entry):
    _, width, seed, stage, sample = entry
    if int.from_bytes(packet[:4], "big") != seed or digest(packet) != sample["wire"]:
        raise ValueError("Packet mismatch")
    png = packet[4:]
    info = stage["condition"]
    if digest(png) != info["sha256"] or len(png) != info["bytes"]:
        raise ValueError("Retained image failed verification")
    small = Image.open(io.BytesIO(png))
    if small.width != width or digest(small.tobytes()) != info["rgbSha256"]:
        raise ValueError("Unexpected retained RGB")
    if digest(lift(png)[0].tobytes()) != stage["inputRgb"]:
        raise ValueError("The model input does not match")


def from_disk(folder, entry):
    name, width, seed, _, _ = entry
    path = folder / f"{name}-{width}.png"
    if name == "morpho" and width == 192:
        path = BASE / "condition.png"
    packet = pack(seed, path.read_bytes())
    validate(packet, entry)
    return packet


def from_download(path, catalog):
    # Only the exact exported packets may enter Pillow and the model.
    if not path.is_file() or path.stat().st_size > 100_000:
        raise ValueError("Expected a museum .seed file under 100 kB")
    packet = path.read_bytes()
    sha = digest(packet)
    for entry in catalog:
        if sha == entry[4]["wire"]:
            validate(packet, entry)
            return entry, packet
    raise ValueError("This file does not match any of the 18 museum packets")


@torch.inference_mode()
def replay(args):
    """Read no reference or reconstruction, even when decoding the 04 aliases."""
    folder = args.check or ROOT / "public/chamber"
    catalog = list(entries(folder))
    if len(catalog) != 18:
        raise ValueError("Incomplete collection")
    if args.packet:
        if args.out.exists():
            raise FileExistsError("Use a new path for the decoded PNG")
        jobs = [from_download(args.packet, catalog)]
    else:
        jobs = [(entry, from_disk(folder, entry)) for entry in catalog]
    configure()
    pipe, _ = load_pipeline(args.cache)
    for (name, width, seed, _, sample), packet in jobs:
        out = decode(pipe, packet)
        buf = io.BytesIO()
        out.save(buf, format="PNG", compress_level=9)
        result = sample["output"]
        png = buf.getvalue()
        if (digest(out.tobytes()) != result["rgbSha256"] or digest(png) != result["sha256"]
                or len(png) != result["bytes"]):
            raise ValueError("Reproduction differs. Check CPU and dependencies.")
        print(name, width, seed, "RGB and PNG match", flush=True)
        if args.packet:
            with args.out.open("xb") as dest:
                dest.write(png)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, help="Build directory or new PNG path with --packet")
    parser.add_argument("--cache", type=Path, default=ROOT / ".models")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", type=Path, help="Replay this fixture directory from packets only")
    mode.add_argument("--packet", type=Path, help="Decode one chamber .seed download")
    mode.add_argument("--resume", action="store_true", help="Reuse completed PNGs in a trusted scratch run")
    args = parser.parse_args()
    if args.packet and not args.out:
        parser.error("--packet needs a new --out filename")
    if args.check and args.out:
        parser.error("--check does not write any files")
    if args.check or args.packet:
        replay(args)
    else:
        args.out = args.out or ROOT / "public/chamber"
        build(args)
