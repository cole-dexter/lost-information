"""Independent integer inference and lossless archive implementation in Python + NumPy.

This file deliberately uses matrix products and
arrays, whereas the browser maintains a flat key/value cache in a dedicated worker.
"""

import argparse
import bisect
import hashlib
import json
import math
import struct
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
MIND = ROOT / "public/mind"
MLP_PATH = ROOT / "public/collection/predictor.bin"
MTF_SHA = "d7498308a47a58eb60a10dfbf9faff406a4ffb527adcd7d72783882d81e88313"
MLP_SHA = "3c48c0464335a7eac19ffd6e45039ec67817e40a558bea79a07e266573b79485"
BOOKS_SHA = "40c3927b77f65cd6bf7a233b23b77a9d2275c65fd43b6e7955ba206c05c716f8"
WINDOW, D, H, WIDTH = 48, 32, 4, 8
HALF, QUARTER = 1 << 31, 1 << 30
FORMATS = {"transformer": b"MTR1", "context": b"MKT1", "mlp": b"MLA1"}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def generator(seed):
    if not 0 < seed < 2 ** 32:
        raise ValueError("Expected a nonzero 32-bit fixture seed")
    mask = 0xffffffff
    x = seed * 0x9e3779b9 & mask

    def draw():
        nonlocal x
        x ^= x << 13 & mask
        x ^= x >> 17
        x ^= x << 5 & mask
        return x

    return draw


def decode_recipe(packet):
    if len(packet) != 10:
        raise ValueError("Unexpected fixture packet size")
    magic, count, seed = struct.unpack(">4sHI", packet)
    if magic != b"MXS1" or count not in (64, 192, 384):
        raise ValueError("Unexpected fixture rule")
    draw = generator(seed)
    return bytes(draw() >> 24 for _ in range(count))


def rounded(n, d):
    return (n + d // 2) // d


def norm(x):
    return rounded(x * 32768, math.isqrt(int((x @ x) * 32) + 1024))


def cdf(scores):
    weights = 1 + scores * 32512 // scores.sum()
    return np.concatenate(([0], np.cumsum(weights)))


def read_model(data, magic, length, expected):
    if len(data) != length or not data.startswith(magic) or sha(data) != expected:
        raise ValueError("Unexpected model format")
    offset = len(magic)

    def take(rows, columns=None, dtype="i1"):
        nonlocal offset
        size = rows * (columns or 1)
        values = np.frombuffer(data, dtype=dtype, count=size, offset=offset)
        offset += values.nbytes
        return values.reshape((rows, columns) if columns else (rows,)).astype(np.int64)
    return take


class Transformer:
    def __init__(self, path=MIND / "transformer.bin"):
        take = read_model(path.read_bytes(), b"MTF1" + bytes([32, 48, 4, 3]), 56396, MTF_SHA)
        self.emb = take(257, 32, "<i2")
        self.pos = take(48, 32, "<i2")
        self.layers = [(take(96, 32), take(32, 32), take(64, 32), take(32, 64)) for _ in range(3)]
        self.out = take(256, 32)
        self.table = take(1025, dtype="<u4")

    def __call__(self, data, i, trace=None):
        t = i % WINDOW
        if not t:
            self.kv = [([], []) for _ in self.layers]
        token = data[i - 1] if t else 256
        x = self.emb[token] + self.pos[t]
        if trace is not None:
            trace.append(x)
        for (keys, values), (qkv, project, up, down) in zip(self.kv, self.layers, strict=True):
            q, k, v = rounded(qkv @ norm(x), 128).clip(-16384, 16384).reshape(3, H, WIDTH)
            keys.append(k)
            values.append(v)
            dots = (np.array(keys) * q).sum(axis=2).T
            logits = rounded(dots, 46341)
            weights = self.table[(logits.max(axis=1, keepdims=True) - logits).clip(0, 1024)]
            sums = (weights.T[:, :, None] * np.array(values)).sum(axis=0)
            joined = rounded(sums, weights.sum(axis=1, keepdims=True)).flatten()
            x = (x + rounded(project @ joined, 128)).clip(-16384, 16384)
            hidden = rounded(up @ norm(x), 128).clip(0, 16384)
            x = (x + rounded(down @ hidden, 128)).clip(-16384, 16384)
            if trace is not None:
                trace.extend((weights.flatten(), x))
        scores = rounded(self.out @ norm(x), 128).clip(-16384, 16384)
        counts = cdf(self.table[rounded(scores.max() - scores, 16).clip(0, 1024)])
        if trace is not None:
            trace.extend((scores, counts))
        return counts


class MLP:
    def __init__(self):
        take = read_model(MLP_PATH.read_bytes(), b"MLM1", 32024, MLP_SHA)
        self.emb, self.w1, self.b1 = take(257, 16), take(64, 96), take(64, dtype="<i4")
        self.w2, self.b2, self.table = take(256, 64), take(256, dtype="<i4"), take(1025, dtype="<u4")

    def __call__(self, data, i):
        context = [256] * max(0, 6 - i) + list(data[max(0, i - 6):i])
        h = rounded(self.w1 @ self.emb[context].flatten() + self.b1, 64).clip(0, 256)
        scores = self.w2 @ h + self.b2
        return cdf(self.table[rounded(scores.max() - scores, 128).clip(0, 1024)])


class Context:
    """Order-1 Krichevsky–Trofimov model. One half-count per possible byte."""
    def __call__(self, data, i):
        if not i:
            self.counts = np.ones((257, 256), dtype=np.int64)
        else:
            self.counts[data[i - 2] if i > 1 else 256, data[i - 1]] += 2
        return np.concatenate(([0], self.counts[data[i - 1] if i else 256].cumsum()))


def network(name):
    return {"transformer": Transformer, "context": Context, "mlp": MLP}[name]()


def interval(low, high, row, byte):
    size, total = high + 1 - low, int(row[256])
    return low + size * int(row[byte]) // total, low + size * int(row[byte + 1]) // total - 1


def encode(data, name, trace=None):
    if len(data) > 512:
        raise ValueError("Message too long")
    model = network(name)
    low, high, deferred = 0, 2 ** 32 - 1, 0
    bits, ideal = "", 0
    for i, byte in enumerate(data):
        row = model(data, i)
        ideal -= math.log2((row[byte + 1] - row[byte]) / row[-1])
        lo, hi = low, high
        narrow_low, narrow_high = interval(low, high, row, byte)
        low, high = narrow_low, narrow_high
        while True:
            if high < HALF:
                bits += "0" + "1" * deferred
                deferred, base = 0, 0
            elif low >= HALF:
                bits += "1" + "0" * deferred
                deferred, base = 0, HALF
            elif low >= QUARTER and high < 3 * QUARTER:
                deferred += 1
                base = QUARTER
            else:
                break
            low, high = 2 * (low - base), 2 * (high - base) + 1
        if trace is not None:
            trace.append({"low": lo, "high": hi, "narrowLow": narrow_low, "narrowHigh": narrow_high,
                          "nextLow": low, "nextHigh": high, "written": len(bits), "deferred": deferred})
    bits += ("0" + "1" * (deferred + 1)) if low < QUARTER else ("1" + "0" * (deferred + 1))
    packed = int(bits.ljust((len(bits) + 7) // 8 * 8, "0"), 2).to_bytes((len(bits) + 7) // 8, "big")
    return struct.pack(">4sI", FORMATS[name], len(data)) + packed, len(bits), ideal


def decode(packet):
    if not 8 < len(packet) <= 1032:
        raise ValueError("Invalid envelope length")
    magic, length = struct.unpack_from(">4sI", packet)
    name = next((key for key, value in FORMATS.items() if value == magic), None)
    if name is None or length > 512:
        raise ValueError("Invalid stream")
    model = network(name)
    bits = "".join(f"{b:08b}" for b in packet[8:]) + "0" * (32 + length * 16)
    low, high, cursor, value = 0, 2 ** 32 - 1, 32, int(bits[:32], 2)
    result = bytearray()
    for i in range(length):
        row = model(result, i)
        target = ((value + 1 - low) * int(row[-1]) - 1) // (high + 1 - low)
        b = bisect.bisect_right(row, target) - 1
        result.append(b)
        low, high = interval(low, high, row, b)
        while True:
            if high < HALF:
                base = 0
            elif low >= HALF:
                base = HALF
            elif low >= QUARTER and high < 3 * QUARTER:
                base = QUARTER
            else:
                break
            low, high = 2 * (low - base), 2 * (high - base) + 1
            value = 2 * (value - base) + int(bits[cursor])
            cursor += 1
    if encode(result, name)[0] != packet:
        raise ValueError("Noncanonical or truncated stream")
    return bytes(result)


def reference_rows(data):
    transformer = Transformer()
    trace = []
    for i in range(len(data) + 1):
        transformer(data, i, trace)
    return sha(np.concatenate(trace).astype("<i4").tobytes())


def examples():
    import gzip
    books = (ROOT / "assets/training/books.txt.gz").read_bytes()
    if sha(books) != BOOKS_SHA:
        raise ValueError("Training corpus mismatch")
    corpus = gzip.decompress(books)
    samples = [
        ("sentence", b"The light on the wing is blue."),
        ("surprise", b"The light on the wing is quartz."),
        ("unicode", "Café lights 🦋".encode()),
        ("reset", b"When the last pixel flickers, can the museum remember the colour of its wings?"),
        ("alphabet", bytes(range(256))), ("empty", b""),
    ]
    for key, data in samples:
        if data and data in corpus:
            raise ValueError("Fixture was present in training text")
        entries = {}
        for name in FORMATS:
            wire, bits, ideal = encode(data, name)
            if decode(wire) != data:
                raise ValueError("Round trip mismatch")
            entries[name] = {"hex": wire.hex(), "bits": bits, "ideal": ideal, "sha256": sha(wire)}
        yield {"name": key, "inputHex": data.hex(), "traceSha256": reference_rows(data), "entries": entries}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("packet", type=Path, nargs="?")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    if args.packet:
        if args.packet.stat().st_size > 1032:
            raise ValueError("Invalid packet size")
        packet = args.packet.read_bytes()
        data = decode_recipe(packet) if args.packet.suffix == ".mxs" else decode(packet)
        with args.out.open("xb") as f:
            f.write(data)
    else:
        results = list(examples())
        args.out.write_text(json.dumps(results, indent=2) + "\n")
        print("All held-out, reset, byte alphabet, Unicode and empty tests passed.")
