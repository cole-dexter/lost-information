"""Reconcile saved Chamber and Arena measurements with the checked-in public files.

Only fixed local paths are opened. The private Arena text must be supplied separately
as the four matching wire files. No report field is treated as a path or URL.
"""

import argparse
import json
import math
import zlib
from pathlib import Path

import numpy as np
from PIL import Image

from mind_reference import ROOT, decode, encode, sha
from verify_export import require
from verify_wings import close, scores

PUBLIC = ROOT / "public"
COLLECTION = "collection/images.json"
ARENA = "arena/images.json"
CHAMBER = "chamber/chamber.json"
SOUND = "sound/audio.json"
TEXT = ["collection/predictor.bin", "mind/transformer.bin"]
CROPS = {
    "tabby": {"Nose": [410, 204], "Eye light": [190, 62], "Whiskers": [359, 320]},
    "morpho": {"Wing spot": [626, 268], "Antenna": [424, 127], "Wing veins": [530, 261]},
}


def dependencies(report, paths):
    files = {key: (PUBLIC / key).read_bytes() for key in paths}
    require(report["dependencies"] == {k: sha(b) for k, b in files.items()}, "asset list")
    return [json.loads(b) for k, b in files.items() if k.endswith(".json")]


def chamber(record):
    index, collection = dependencies(record, [CHAMBER, COLLECTION])
    model = collection["diffusion"]
    for key in ["model", "revision", "files", "steps", "scheduler", "eta", "weightsBytes"]:
        require(record[key] == model[key], key)
    require(record["diffusers"] == model["version"] and record["license"] == "Apache-2.0", "runtime")
    runtime = {**collection["runtime"], "interopThreads": 1, "processor": "Intel Xeon Platinum 8370C"}
    require(record["runtime"] == runtime, "inference environment")
    name = record["subject"]
    item = next((x for x in index["items"] if x["id"] == name), None)
    require(item and item["source"] == record["reference"], "reference")
    def load(asset, width=192):
        folder = "collection" if name == "morpho" and (
            asset == item["source"] or width == 192) else "chamber"
        path = PUBLIC / folder / asset["file"]
        require(sha(path.read_bytes()) == asset["sha256"], "PNG")
        frame = np.asarray(Image.open(path))
        require(sha(frame.tobytes()) == asset["rgbSha256"], "RGB")
        return frame.astype(np.float64)

    box = record["crop"]
    x, y = box["x"], box["y"]
    require([x, y] == CROPS[name].get(box["name"]) and box["side"] == 61, "crop location")
    if "widths" in record:
        scope = record["scope"]
        require(scope in ("square","pixel","whole"), "measurement scope")
        ref = load(item["source"])
        require(box["rgb"] == ref[y,x].tolist(),"center RGB")
        errors = {}
        for row, stage in zip(record["widths"],item["stages"],strict=True):
            sample = next((s for s in stage["samples"] if s["seed"] == record["seed"]), None)
            width = stage["width"]
            require(sample and row["width"] == width and row["bytes"] == stage["condition"]["bytes"] + 4,
                    "fixed seed and width")
            require(row["condition"] == stage["condition"]["sha256"] and
                    row["inputRgb"] == stage["inputRgb"] and row["output"] == sample["output"]["sha256"]
                    and row["wire"] == sample["wire"], "width provenance")
            frame = load(sample["output"],width)
            require(row["rgb"] == frame[y,x].tolist(), "center sample")
            diff = np.abs(ref-frame)
            expected = {"square":diff[y-30:y+31,x-30:x+31].mean(),
                        "pixel":diff[y,x].mean(), "whole":diff.mean()}
            for key, value in expected.items():
                close(row[key], float(value))
            errors[width] = expected[scope]
        require(record["closest"] == [w for w,v in errors.items() if v == min(errors.values())],
                "closest width")
        return
    stage = record["stage"]
    require(stage in item["stages"] and record["wireBytes"] == stage["condition"]["bytes"] + 4, "stage")
    first, second = record["shown"]
    samples = {s["seed"]: s["output"] for s in stage["samples"]}
    require(first != second and {first, second} <= samples.keys(), "seed pair")
    a, b = (load(samples[seed], stage["width"]) for seed in (first, second))
    measured = scores(a, b)
    for key in ("changed", "mae", "psnr"):
        close(record["disagreement"][key], measured[key])
    if box["errors"] is not None:
        ref = load(item["source"])
        p, q = [np.abs(ref - image)[y-30:y+31, x-30:x+31].mean() for image in (a, b)]
        require(box["errors"] == {"first": p, "second": q, "best": None if p == q else int(q < p)},
                "local RGB error")


def pictures(record):
    index, original = dependencies(record, [ARENA, COLLECTION])
    require(record["source"] == index["source"] and record["raw"] == 768 * 576 * 3, "picture")
    require(record["unit"] == "bits/pixel" and record["error"] in ("MAE", "1 − SSIM-8"), "units")
    def error(row):
        return row["mae"] if record["error"] == "MAE" else 1 - row["ssim"]
    for p, m in zip(index["pairs"], original["learned"]["levels"], strict=True):
        jpeg = p["jpeg"]
        yield f'JPEG Q{p["quality"]}', jpeg["bytes"], jpeg["framing"], 0, error(jpeg["score"])
        yield f'Learned L{p["level"]}', m["wire"]["bytes"], 9, m["decoderTensorBytes"], error(p["learned"])
    yield "RGB gzip", index["gzip"]["bytes"], 18, 0, 0


def speech(record):
    (index,) = dependencies(record, [SOUND])
    require(record["source"] == index["source"]["sha256"] and record["raw"] == index["samples"] * 4, "audio")
    require(record["unit"] == "kb/s" and record["error"] in ("PCM MAE", "Spectral dB"), "units")
    for c in index["codecs"]:
        model = c["id"] == "encodec"
        cost = index["model"]["decoderBytes"] if model else 0
        label = "EnCodec" if model else "Opus"
        metric = c["metrics"]["mae" if record["error"] == "PCM MAE" else "lsd"]
        yield f'{label} · {c["pair"]}', c["packet"]["bytes"], c["framing"], cost, metric
    lossless = index["lossless"]
    yield "FLAC", lossless["packet"]["bytes"], lossless["framing"], 0, 0


def text(record, folder):
    dependencies(record, TEXT)
    require(folder is not None, "text replay needs --text-packets DIRECTORY")
    require(record["unit"] == "bits/byte" and record["error"] == "Wrong bytes", "units")
    names = ["Gzip", "Adaptive pairs", "Byte network", "Transformer"]
    costs = [0, 0, *((PUBLIC / name).stat().st_size for name in TEXT)]
    raw = None
    for i, filename in enumerate(["gzip.txt.gz", "context.mkt", "mlp.mla", "transformer.mtr"]):
        path = folder / ("arena-" + filename)
        require(path.is_file() and 0 < path.stat().st_size <= 2048, "packet size")
        wire = path.read_bytes()
        if i == 0:
            decoder = zlib.decompressobj(wbits=31)
            raw = decoder.decompress(wire, 513)
            require(decoder.eof and not decoder.unused_data and
                    0 < len(raw) == record["raw"] <= 512, "gzip")
            raw.decode("utf-8")
        else:
            require(decode(wire) == raw, "message")
            require(encode(raw, filename.split(".")[0])[0] == wire, "arithmetic packet")
        yield names[i], len(wire), 18 if i == 0 else 8, costs[i], 0


def arena(record, folder):
    medium, count, points = record["medium"], record["itemsPerModel"], record["points"]
    require(count is None or type(count) is int and count in [10**k for k in range(8)], "batch")
    rows = list({"image": pictures(record), "audio": speech(record), "text": text(record, folder)}[medium])
    require(0 <= record["selected"] < len(rows) == len(points), "selection")
    denominator = {"image": 768 * 576, "audio": 2970, "text": record["raw"]}[medium]
    amounts = [wire + (weights / count if count else 0) for _, wire, _, weights, _ in rows]
    log = [math.log10(x) for x in amounts]
    span = max(log) - min(log)
    height = max(m[-1] for m in rows) or 1
    depth = max(m[-2] for m in rows)
    pairs = []
    for i, (name, wire, header, weights, error) in enumerate(rows):
        point = points[i]
        require((i, name, wire, header, weights) == tuple(point[k] for k in
                ["index", "name", "wire", "header", "weights"]), "packet")
        for key, target in [("error", error), ("amount", amounts[i]), ("rate", 8 * wire / denominator),
                            ("x", (log[i] - min(log)) / span if span else .5),
                            ("y", error / height), ("z", weights / depth)]:
            close(point[key], target)
        dominated = any(x <= amounts[i] and row[-1] <= error and (x < amounts[i] or row[-1] < error)
                        for x, row in zip(amounts, rows, strict=True))
        require(point["efficient"] is (not dominated), "frontier")
        if weights:
            baseline = rows[{"audio": i + 1, "image": i - 1, "text": 0}[medium]]
            saving = baseline[1] - wire
            if medium != "text":
                require(abs(saving) * 20 <= wire, "5% tolerance")
            pairs.append({"model": name, "baseline": baseline[0], "weights": weights,
                          "saving": saving, "firstSmallerAt": weights // saving + 1 if saving > 0 else None})
    require(record["decoderComparisons"] == pairs, "decoder costs")


def verify(path, folder=None):
    require(path.is_file() and 0 < path.stat().st_size <= 100000, "report size")
    record = json.loads(path.read_text(encoding="utf-8"))
    require(isinstance(record, dict) and record.get("version") == 1, "report version")
    if "subject" in record:
        chamber(record)
    else:
        require(record.get("medium") in ("image", "audio", "text"), "medium")
        arena(record, folder)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reports", type=Path, nargs="+")
    parser.add_argument("--text-packets", type=Path)
    args = parser.parse_args()
    for report in args.reports:
        verify(report, args.text_packets)
        print(report.name, "matches")
