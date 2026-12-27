"""Replay local Thought and Limits JSON downloads without the museum application.

The checks use the independent NumPy predictor and interval implementation.
No uploaded data or network calls. Files may contain the visitor's original text.
"""

import argparse
import collections
import json
import math
import statistics
import zlib
from pathlib import Path

import numpy as np

from mind_reference import MIND, MLP_PATH, Transformer, decode, encode, network, sha
from verify_wings import SEEDS, close, example, permutation

CODERS = ["gzip", "context", "mlp", "transformer"]
MTF = MIND / "transformer.bin"


def require(ok, what):
    if not ok:
        raise ValueError(f"Mismatch in {what}")


def octets(sequence, limit=95):
    require(isinstance(sequence, list) and 0 < len(sequence) <= limit and
            all(type(b) is int and 0 <= b <= 255 for b in sequence), "byte list")
    return bytes(sequence)


def check_trace(record):
    data = octets(record["input"])
    data.decode("utf-8")
    require(record["model"] == "Museum Byte Transformer · MTF1" and
            record["sha256"] == sha(MTF.read_bytes()) and record["contextWindow"] == 48, "model")
    steps = []
    wire, n, ideal = encode(data, "transformer", steps)
    require(wire == octets(record["wire"], 1032) and decode(wire) == data == octets(record["decoded"]), "wire")
    require(record["arithmeticBits"] == n and record["intervals"] == steps, "integer intervals")
    require(record["headerBits"] == 64 and record["paddingBits"] == 8 * len(wire) - n - 64, "framing")
    close(record["idealBits"], ideal)
    model = Transformer()
    states = []
    for i, row in zip(range(len(data) + 1), record["rows"], strict=True):
        x = []
        model(data, i, x)
        pos = i % 48
        token = data[i-1] if pos else 256
        require(row["symbol"] == token and row["position"] == pos, "causal input")
        require(row["token"] == model.emb[token].tolist() and row["offset"] == model.pos[pos].tolist(),
                "embeddings")
        require(row["states"] == [v.tolist() for v in x[:7:2]], "residual streams")
        require(row["attention"] == [v.reshape(4, pos+1).tolist() for v in x[1:7:2]], "attention")
        require(row["logits"] == x[7].tolist() and row["cdf"] == x[8].tolist(), "distribution")
        states.append(row["states"])
    p = record["projection"]
    start, end = p["start"], p["endInclusive"]
    require(p["method"] == "PCA after L2 normalization, all depths in selected prefix" and
            0 <= start <= end <= len(data) and start == end // 48 * 48, "projection scope")
    vectors = np.array(states[start:end+1], dtype=np.float64).reshape(-1, 32)
    vectors /= np.linalg.norm(vectors, axis=1, keepdims=True)
    mean = vectors.mean(axis=0)
    vectors -= mean
    axes = np.asarray(p["basis"])
    require(axes.shape == (3, 32), "PCA basis dimensions")
    gram = vectors.T @ vectors
    eigen = np.linalg.eigvalsh(gram)[::-1][:3]
    np.testing.assert_allclose(mean, p["mean"], atol=1e-10)
    np.testing.assert_allclose(axes @ axes.T, np.eye(3), atol=1e-10)
    np.testing.assert_allclose(axes @ gram, eigen[:, None] * axes, atol=1e-8)
    np.testing.assert_allclose(p["variance"], eigen / np.trace(gram), atol=1e-8)
    np.testing.assert_allclose(vectors @ axes.T, np.asarray(p["positions"]).reshape(-1, 3), atol=1e-8)
    print(f"Matched {len(data)} intervals, {len(states)} traces, PCA and {len(wire)} packet bytes.")
    if "intervention" in record:
        check_edit(record["intervention"], data, end)


def check_edit(edit, data, i):
    source = octets(edit["originalInput"])
    source.decode("utf-8")
    at = edit["at"]
    layer, head = edit["layer"], edit["head"]
    start = i - i % 48
    require(0 <= at < i < len(data) and len(source) == len(data) and edit["index"] == i,
            "intervention scope")
    require([j for j, b in enumerate(data) if source[j] != b] == [at] and
            32 <= source[at] <= 126 and 32 <= data[at] <= 126, "single printable edit")
    require(0 <= layer <= 3 and 0 <= head < 4 and edit["start"] == start and
            edit["visible"] is (at >= start), "edited context")
    distributions = []
    for text, field in ((source, "Before"), (data, "After")):
        model = Transformer()
        for j in range(start, i):
            model(text, j)
        hidden = []
        cdf = model(text, i, hidden)
        p = np.diff(cdf) / cdf[-1]
        distributions.append(p)
        close(p[data[i]], edit[field.lower()])
        if layer and at >= start:
            row = hidden[2*layer - 1].reshape(4, i-start+1)[head]
            close(row[at+1-start] / row.sum(), edit["attention"+field])
        else:
            require(edit["attention"+field] is None, "unavailable attention")
    before, after = distributions
    close(math.log2(before[data[i]] / after[data[i]]), edit["deltaBits"])
    diff = after - before
    close(float(abs(diff).sum()/2), edit["distance"])
    order = sorted(range(256), key=lambda x: -abs(diff[x]))[:4]
    for b, row in zip(order, edit["largestChanges"], strict=True):
        require(row["byte"] == b, "largest changes")
        close(row["a"], before[b])
        close(row["b"], after[b])
        close(row["change"], diff[b])
    print(f"Matched a change at byte {at+1} and its forecast at byte {i+1}.")


def blob(record, limit):
    require(0 < record["bytes"] <= limit and len(record["hex"]) == 2 * record["bytes"], "length")
    data = bytes.fromhex(record["hex"])
    require(len(data) == record["bytes"] and sha(data) == record["sha256"], "digest")
    return data


def check_continuation(record):
    require(record["model"] == "Museum Byte Transformer · MTF1" and record["sha256"] == sha(MTF.read_bytes()),
            "model")
    wire = octets(record["wire"], 1032)
    require(wire.startswith(b"MTR1"), "transformer packet")
    true = decode(wire)
    true.decode("utf-8")
    offset = record["continuation"]["offset"]
    require(type(offset) is int and 0 <= offset <= len(true) <= 95, "suffix boundary")
    data = bytearray(true[:offset])
    predictor = Transformer()
    for i in range(offset):
        predictor(data, i)
    for step, row in zip(range(12), record["continuation"]["choices"], strict=True):
        cdf = predictor(data, offset + step)
        counts = np.diff(cdf)
        byte = int(np.argmax(counts))
        require(row == {"byte": byte, "count": int(counts[byte]), "total": int(cdf[-1])},
                "greedy prediction")
        data.append(byte)
    print(f"Matched 12 prefix-only guesses from position {offset+1} and the entire original packet.")


def check_study(study):
    require(study["version"] == 1, "study format")
    require(study["transformer"] == sha(MTF.read_bytes()) and study["mlp"] == sha(MLP_PATH.read_bytes()),
            "model")
    require(study["sharedBytes"] == dict(zip(CODERS, [0, 0, 32024, 56396])), "shared cost")
    plan = study["plan"]
    n = plan["length"]
    require(n in (64, 192, 384) and plan["pattern"] in ("grammar", "pulse", "mixed", "uniform", "fresh")
            and 0 <= plan["noise"] <= 100, "plan")
    provenance = "crypto.getRandomValues" if plan["pattern"] == "fresh" else "xorshift32 · fixed seeds"
    require(study["randomness"] == provenance, "randomness label")
    order = list(range(n))
    if study["permutation"] is not None:
        order = permutation(n)
        require(study["permutation"]["order"] == order and study["permutation"]["seed"] == 2026,
                "permutation")
    sizes = collections.defaultdict(list)
    for seed, row in zip(SEEDS, study["trials"], strict=True):
        data = blob(row["input"], n)
        require(len(data) == n, "sample size")
        if plan["pattern"] == "fresh":
            require(row["seed"] is None and row["replaced"] == 0, "fresh sample label")
        else:
            source, changed = example(**plan, seed=seed)
            require(row["seed"] == seed and row["replaced"] == changed and
                    data == bytes(source[i] for i in order), "fixed sample")
        counts = collections.Counter(data)
        close(-sum(c / n * math.log2(c / n) for c in counts.values()), row["H0"])
        for name, entry in zip(CODERS, row["packets"], strict=True):
            require(name == entry["coder"], "predictor")
            wire = blob(entry["wire"], 1032)
            sizes[name].append(len(wire))
            require(8 * len(wire) == entry["bits"] + entry["padding"] + 8 * entry["header"], "bits")
            if name == "gzip":
                stream = zlib.decompressobj(31)
                actual = stream.decompress(wire, n + 1)
                require(actual == data and stream.eof and not stream.unused_data, "gzip")
                require(entry["header"] == 18 and entry["padding"] == 0 and entry["ideal"] is None
                        and entry["probabilities"] == [], "gzip framing")
            else:
                direct, bits, ideal = encode(data, name)
                require(wire == direct and decode(wire) == data and entry["bits"] == bits and
                        entry["header"] == 8, "arithmetic wire")
                close(ideal, entry["ideal"])
                predictor = network(name)
                for i, (byte, probability) in enumerate(zip(data, entry["probabilities"], strict=True)):
                    cdf = predictor(data, i)
                    close((cdf[byte+1] - cdf[byte]) / cdf[-1], probability)
    for name, row in zip(CODERS, study["summary"], strict=True):
        values = sizes[name]
        require(row["coder"] == name and row["values"] == values and
                row["min"] == min(values) and row["max"] == max(values), "distribution")
        close(row["mean"], statistics.mean(values))
        close(row["sd"], statistics.stdev(values))
    print("Matched 8 stored inputs, 32 lossless decodes, probabilities and paired lengths.")
    if plan["pattern"] == "fresh":
        print("The supplied bytes can be replayed. Their random origin cannot be inferred from the file.")


def verify(path):
    if not path.is_file() or path.stat().st_size > 4 * 1024 * 1024:
        raise ValueError("Expected a local JSON export of at most 4 MiB")
    record = json.loads(path.read_text(encoding="utf-8"))
    require(isinstance(record, dict), "export type")
    if "projection" in record:
        check_trace(record)
    elif "continuation" in record and record["version"] == 1:
        check_continuation(record)
    elif "sweep" in record and record["version"] == 1:
        length = record["sweep"][0]["plan"]["length"]
        for study, chance in zip(record["sweep"], range(0, 101, 25), strict=True):
            require(study["plan"] == {"length": length, "noise": chance, "pattern": "mixed"}
                    and study["permutation"] is None, "noise study")
            check_study(study)
        print("Matched five paired noise settings and all 160 packets.")
    elif "trials" in record and record["version"] == 1:
        check_study(record)
    else:
        raise ValueError("Expected a Thought trace or a Limits study")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("records", type=Path, nargs="+")
    for path in parser.parse_args().records:
        verify(path)
