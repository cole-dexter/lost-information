"""Train and freeze the museum's small, fully local neural byte predictor."""

import argparse
import gzip
import hashlib
import json
import math
import struct
import urllib.request
from pathlib import Path

import numpy as np
import torch
from torch import nn

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "assets/training/books.txt.gz"
OUT = ROOT / "public/collection"
SEED = 1876
# Snapshot hash, first line of prose. Only the public-domain book bodies are used.
BOOKS = [
    (11, "01b38ea4c710a84bc18d0bd41271a5a1a92b94e97b2812f4dece97d4a694725e", "Alice was beginning"),
    (35, "2892e919000e17c83e1dac51b30f4675db50536b644d7579fe8a89bb399a9bdc", "The Time Traveller (for so"),
]
CONTEXT, EMBED, HIDDEN = 6, 16, 64
EPOCHS, BATCH = 14, 512


def refresh():
    books = []
    for number, digest, start in BOOKS:
        url = f"https://www.gutenberg.org/cache/epub/{number}/pg{number}.txt"
        with urllib.request.urlopen(url, timeout=45) as response:
            source = response.read()
        if hashlib.sha256(source).hexdigest() != digest:
            raise ValueError(f"Book {number} changed. Use the included snapshot.")
        text = source.decode("utf-8")
        books.append(" ".join(text[text.index(start):text.index("*** END OF")].split()))
    ARCHIVE.write_bytes(gzip.compress("\n".join(books).encode(), compresslevel=9, mtime=0))


def freeze(net):
    # Int8 weights and int32 biases. Runtime integer arithmetic and the fixed
    # exp lookup table avoid engine-specific floating-point decisions in coding.
    def quant(tensor, scale, dtype):
        limits = np.iinfo(dtype)
        return (tensor.detach().numpy() * scale).round().clip(limits.min, limits.max).astype(dtype).tobytes()

    return b"MLM1" + b"".join([
        quant(net[0].weight, 32, "i1"),
        quant(net[2].weight, 128, "i1"),
        quant(net[2].bias, 4096, "<i4"),
        quant(net[4].weight, 128, "i1"),
        quant(net[4].bias, 8192, "<i4"),
        struct.pack("<1025I", *(round(262144 * math.exp(-i / 64)) for i in range(1025))),
    ])


def train(out):
    out.mkdir(exist_ok=True, parents=True)
    torch.set_num_threads(1)
    torch.set_num_interop_threads(1)
    torch.use_deterministic_algorithms(True)
    torch.manual_seed(SEED)
    corpus = gzip.decompress(ARCHIVE.read_bytes())
    if hashlib.sha256(corpus).hexdigest() != "5627d609c7e1d95dfe699b416d4f8144b456de44ca3d28d1dbc58318eef6d949":
        raise ValueError("Wrong training corpus")
    data = torch.tensor([256] * CONTEXT + list(corpus), dtype=torch.long)
    samples = data.unfold(0, CONTEXT + 1, 1)
    net = nn.Sequential(nn.Embedding(257, EMBED), nn.Flatten(), nn.Linear(CONTEXT * EMBED, HIDDEN),
                        nn.Hardtanh(0, 4), nn.Linear(HIDDEN, 256))
    opt = torch.optim.AdamW(net.parameters(), lr=0.005)
    loss_fn = nn.CrossEntropyLoss()
    for epoch in range(EPOCHS):
        if epoch == 11:
            opt.param_groups[0]["lr"] = 0.001
        for idx in torch.randperm(len(samples)).split(BATCH):
            batch = samples[idx]
            loss = loss_fn(net(batch[:, :-1]), batch[:, -1])
            opt.zero_grad()
            loss.backward()
            opt.step()
            with torch.no_grad():
                net[0].weight.clamp_(-3.96, 3.96)
                net[2].weight.clamp_(-0.99, 0.99)
                net[4].weight.clamp_(-0.99, 0.99)
        print(f"epoch {epoch + 1}/{EPOCHS}: last batch {loss.item():.3f} nats")

    model = freeze(net)
    (out / "predictor.bin").write_bytes(model)
    summary = {
        "format": "MLM1", "bytes": len(model), "sha256": hashlib.sha256(model).hexdigest(),
        "seed": SEED, "context": CONTEXT, "embedding": EMBED, "hidden": HIDDEN,
        "epochs": EPOCHS, "batch": BATCH, "parameters": sum(p.numel() for p in net.parameters()),
        "corpusBytes": len(corpus), "corpusSha256": hashlib.sha256(corpus).hexdigest(),
    }
    (out / "language.json").write_text(json.dumps(summary, indent=2) + "\n")
    print(summary)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--refresh", action="store_true", help="Redownload books, verifying pinned hashes")
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args()
    if args.refresh:
        refresh()
    train(args.out)
