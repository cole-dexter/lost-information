"""Independent reference checks for the TS-produced Arena and Limits fixtures."""

import argparse
import base64
import collections
import gzip
import json
import math
import statistics
import struct
from pathlib import Path

import numpy as np
from PIL import Image

from mind_reference import MIND, MLP_PATH, ROOT, decode, decode_recipe, encode, generator, sha

SEEDS = [41, 103, 227, 389, 547, 661, 797, 947]
LIGHT = ["rain", "light", "wing", "leaf", "river", "glass", "moon", "bell"]
VERBS = ["shakes", "touches", "finds", "passes", "covers", "leaves", "greets", "crosses"]


def permutation(n):
    order = list(range(n))
    draw = generator(2026)
    for i in range(n - 1, 0, -1):
        j = draw() * (i + 1) >> 32
        order[i], order[j] = order[j], order[i]
    return order


def example(pattern, length, noise, seed):
    draw = generator(seed)
    if pattern == "pulse":
        offset = (draw() >> 24) % 5
        return (b"wing " * (length // 5 + 2))[offset:offset+length], 0
    if pattern == "uniform":
        return bytes(draw() >> 24 for _ in range(length)), 0
    if pattern not in ("grammar", "mixed"):
        raise ValueError("Only reproducible cases are accepted")
    text = ""
    while len(text) < length:
        text += f"The {LIGHT[draw() >> 29]} {VERBS[draw() >> 29]} the {LIGHT[draw() >> 29]}. "
    data = bytearray(text[:length], "ascii")
    replaced = 0
    if pattern == "mixed":
        for i in range(length):
            use = 100 * draw() < noise * (1 << 32)
            byte = draw() >> 24
            if use:
                replaced += 1
                data[i] = byte
    return bytes(data), replaced


def close(a, b):
    if not math.isclose(a, b, abs_tol=1e-8, rel_tol=1e-10):
        raise ValueError(f"Unexpected measurement: {a}, expected {b}")


def verify_trials():
    raw = (ROOT / "docs/trials.json").read_bytes()
    if sha(raw) != "a5fb1a6ed160c14afbacfe17ebaeac575f9b4cdbd3ece73b9af015cd470112ca":
        raise ValueError("Unexpected trials file")
    results = json.loads(raw)
    if results["mlp"] != sha(MLP_PATH.read_bytes()) or results["transformer"] != sha((MIND / "transformer.bin").read_bytes()):
        raise ValueError("Model mismatch")
    seen = 0
    coverage = {(n, pattern, reordered)
                for n in [64, 192, 384]
                for pattern in ["pulse", "grammar", "mixed", "uniform"]
                for reordered in (False, True)}
    for group in results["experiments"]:
        spec = group["plan"]
        n = spec["length"]
        order = group.get("order")
        coverage.remove((n, spec["pattern"], order is not None))
        if order is not None and order != permutation(n):
            raise ValueError("Different permutation")
        sizes = collections.defaultdict(list)
        for seed, row in zip(SEEDS, group["rows"], strict=True):
            data, replaced = example(**spec, seed=seed)
            if order is not None:
                data = bytes(data[k] for k in order)
            if row["seed"] != seed or row["inputSha256"] != sha(data) or replaced != row["replaced"]:
                raise ValueError("Fixture mismatch")
            counts = collections.Counter(data)
            close(-sum(c / n * math.log2(c / n) for c in counts.values()), row["entropy"])
            if [entry["coder"] for entry in row["packets"]] != ["gzip","context","mlp","transformer"]:
                raise ValueError("Unexpected coders")
            for entry in row["packets"]:
                name = entry["coder"]
                wire = base64.b64decode(entry["base64"], validate=True)
                if sha(wire) != entry["sha256"] or 8 * len(wire) != 8 * entry["header"] + entry["bits"] + entry["padding"]:
                    raise ValueError("Payload mismatch")
                sizes[name].append(len(wire))
                if name == "gzip":
                    decoded = gzip.decompress(wire)
                else:
                    decoded = decode(wire)
                    direct, bits, ideal = encode(data, name)
                    if wire != direct or entry["bits"] != bits:
                        raise ValueError("Arithmetic packet mismatch")
                    close(ideal, entry["ideal"])
                if decoded != data:
                    raise ValueError("Round trip failed")
                seen += 1
        for row in group["summary"]:
            values = sizes[row["coder"]]
            close(statistics.mean(values), row["mean"])
            close(statistics.stdev(values), row["sd"])
        print(spec, "original" if order is None else "shuffled", "all streams match", flush=True)
    if seen != 768 or coverage:
        raise ValueError("Expected 768 packets")
    print("All 768 reference decodes passed.")
    cases = [(n, seed) for n in [64, 192, 384] for seed in SEEDS]
    for row, (n, seed) in zip(results["recipes"], cases, strict=True):
        wire = bytes.fromhex(row["hex"])
        if (row["length"] != n or row["seed"] != seed or sha(wire) != row["sha256"] or
                wire != struct.pack(">4sHI", b"MXS1", n, seed) or
                sha(decode_recipe(wire)) != row["inputSha256"]):
            raise ValueError("Seeded generator packet failed")
    print("All 24 separate known-seed examples regenerated.")


def scores(x, y):
    d = x - y

    def blocks(rgb):
        luma = rgb @ [0.299, 0.587, 0.114]
        return luma.reshape(72, 8, 96, 8).transpose(0, 2, 1, 3).reshape(-1, 64)

    a, b = blocks(x), blocks(y)
    u, v = a.mean(axis=1), b.mean(axis=1)
    cov = ((a - u[:, None]) * (b - v[:, None])).mean(axis=1)
    c1, c2 = 2.55**2, 7.65**2
    ssim = (2 * u * v + c1) * (2 * cov + c2) / ((u*u + v*v + c1) * (a.var(1) + b.var(1) + c2))
    return {"ssim": ssim.mean(), "mae": np.abs(d).mean(), "changed": np.any(d, axis=2).sum(),
            "psnr": 10 * math.log10(255**2 / np.square(d).mean())}


def verify_pictures(download=None):
    arena = ROOT / "public/arena"
    base = ROOT / "public/collection"
    raw = (arena / "images.json").read_bytes()
    if sha(raw) != "11bf83f2245e9e19ea36c9ec33ade02846d70960b7af49892086c549c24e48bf":
        raise ValueError("Unexpected image pairs")
    index = json.loads(raw)
    base_manifest = (base / "images.json").read_bytes()
    if sha(base_manifest) != "4bb7337b6cbadd82875873c6e0390a54da0654f6ae48e1a01ed985b45c962e05":
        raise ValueError("Unexpected source manifest")
    original = json.loads(base_manifest)
    if sha((base / "reference.png").read_bytes()) != original["source"]["sha256"]:
        raise ValueError("Source mismatch")
    rgb = np.asarray(Image.open(base / "reference.png"))
    if sha(rgb.tobytes()) != index["source"]:
        raise ValueError("Unexpected source pixels")
    if download is not None:
        if download.stat().st_size != index["gzip"]["bytes"]:
            raise ValueError("Unexpected gzip length")
        packet = download.read_bytes()
        if sha(packet) != index["gzip"]["sha256"]:
            raise ValueError("Unexpected gzip packet")
        if gzip.decompress(packet) != struct.pack(">HH", 768, 576) + rgb.tobytes():
            raise ValueError("Unexpected gzip pixels")
        print("The browser's gzip contains both dimensions and every source byte.")
    source = rgb.astype(np.float64)
    for pair, level in zip(index["pairs"], original["learned"]["levels"], strict=True):
        jpeg = pair["jpeg"]
        path = arena / jpeg["file"]
        learned = base / f'q{pair["level"]}.png'
        if (sha(path.read_bytes()) != jpeg["sha256"] or path.stat().st_size != jpeg["bytes"] or
                sha(learned.read_bytes()) != level["output"]["sha256"] or
                sha((base / level["wire"]["file"]).read_bytes()) != level["wire"]["sha256"] or
                abs(jpeg["bytes"] / level["wire"]["bytes"] - 1) > 0.05):
            raise ValueError("JPEG mismatch")
        for file, target, info in [(path, jpeg["score"], jpeg), (learned, pair["learned"], level["output"])]:
            image = np.asarray(Image.open(file).convert("RGB"))
            if sha(image.tobytes()) != info["rgbSha256"]:
                raise ValueError("Pixel mismatch")
            ref = scores(source, image.astype(np.float64))
            print(file.name, ref, flush=True)
            for key, value in ref.items():
                close(float(value), target[key])
    print("All six image metrics reproduced.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rgb", type=Path, help="Verify an Arena morpho.rgb.gz download too")
    verify_pictures(parser.parse_args().rgb)
    verify_trials()
