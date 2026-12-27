"""Train the museum's byte-level, three-block causal transformer on CPU.

This project releases the resulting MTF1 model file under CC0 1.0.
No external model, tokenizer, training service or GPU is involved.
"""

import argparse
import gzip
import hashlib
import json
import math
import struct
from pathlib import Path

import numpy as np
import torch
from torch import nn

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "assets/training/books.txt.gz"
CORPUS = "5627d609c7e1d95dfe699b416d4f8144b456de44ca3d28d1dbc58318eef6d949"
SEED = 1843
D, WINDOW, HEADS, FF, DEPTH = 32, 48, 4, 64, 3
BATCH, EPOCHS = 64, 24
SCALE = 1024


def rms(x):
    return x * torch.rsqrt(x.square().mean(dim=-1, keepdim=True) + 1.0 / SCALE ** 2)


class Block(nn.Module):
    def __init__(self):
        super().__init__()
        self.qkv = nn.Linear(D, 3 * D, bias=False)
        self.out = nn.Linear(D, D, bias=False)
        self.up = nn.Linear(D, FF, bias=False)
        self.down = nn.Linear(FF, D, bias=False)
        self.register_buffer("future", torch.triu(torch.ones(WINDOW, WINDOW, dtype=torch.bool), 1))

    def forward(self, x):
        b, n, d = x.shape
        h = self.qkv(rms(x)).clamp(-16, 16).view(b, n, 3, HEADS, d // HEADS)
        q, k, v = h.transpose(1, 3).unbind(2)
        logits = torch.matmul(q, k.transpose(-1, -2)) / math.sqrt(d // HEADS)
        weights = torch.softmax(logits.masked_fill(self.future, -torch.inf), dim=-1)
        hidden = torch.matmul(weights, v).transpose(1, 2).reshape(b, n, d)
        x = (x + self.out(hidden)).clamp(-16, 16)
        ff = self.up(rms(x)).clamp(0, 16)
        return (x + self.down(ff)).clamp(-16, 16)


class Transformer(nn.Module):
    def __init__(self):
        super().__init__()
        self.token = nn.Embedding(257, D)
        self.position = nn.Embedding(WINDOW, D)
        self.blocks = nn.Sequential(*(Block() for _ in range(DEPTH)))
        self.readout = nn.Linear(D, 256, bias=False)
        nn.init.normal_(self.token.weight, std=0.25)
        nn.init.normal_(self.position.weight, std=0.05)

    def forward(self, prompt):
        x = self.token(prompt) + self.position.weight
        return self.readout(rms(self.blocks(x))).clamp(-16, 16)


def serialize(net):
    def quant(layer, scale=128, dtype="i1"):
        limits = np.iinfo(dtype)
        raw = (layer.weight.detach().numpy() * scale).round()
        return raw.clip(limits.min, limits.max).astype(dtype).tobytes()
    table = [round(262144 * math.exp(-i / 64)) for i in range(1025)]
    return b"".join([
        struct.pack("4s4B", b"MTF1", D, WINDOW, HEADS, DEPTH),
        quant(net.token, SCALE, "<i2"),
        quant(net.position, SCALE, "<i2"),
        *(quant(layer) for block in net.blocks for layer in (block.qkv, block.out, block.up, block.down)),
        quant(net.readout),
        struct.pack("<1025I", *table),
    ])


def train(out):
    torch.set_num_threads(1)
    torch.set_num_interop_threads(1)
    torch.use_deterministic_algorithms(True)
    torch.manual_seed(SEED)
    data = gzip.decompress(ARCHIVE.read_bytes())
    if hashlib.sha256(data).hexdigest() != CORPUS:
        raise ValueError("Unexpected training archive")
    corpus = torch.tensor(list(data), dtype=torch.long)
    net = Transformer()
    opt = torch.optim.AdamW(net.parameters(), lr=0.004, betas=(0.9, 0.98), weight_decay=0.01)
    for epoch in range(EPOCHS):
        lr = 0.0005 + 0.0035 * (0.5 + 0.5 * math.cos(epoch * math.pi / (EPOCHS - 1)))
        opt.param_groups[0]["lr"] = lr
        offset = torch.randint(WINDOW, (1,)).item()
        chunks = corpus[offset:].unfold(0, WINDOW, WINDOW)
        total = 0
        for idx in torch.randperm(len(chunks)).split(BATCH):
            y = chunks[idx]
            x = torch.cat((torch.full((len(idx), 1), 256, dtype=torch.long), y[:, :-1]), dim=1)
            loss = nn.functional.cross_entropy(net(x).flatten(0, 1), y.flatten())
            opt.zero_grad()
            loss.backward()
            nn.utils.clip_grad_norm_(net.parameters(), max_norm=1)
            opt.step()
            with torch.no_grad():
                for key, parameter in net.named_parameters():
                    if key.startswith(("readout.", "blocks.")):
                        parameter.clamp_(-0.99, 0.99)
            total += loss.item() * len(idx)
        print(f"Epoch {epoch + 1}/{EPOCHS} training loss {total / len(chunks):.5f} nats/byte", flush=True)
    model = serialize(net)
    out.mkdir(parents=True, exist_ok=True)
    summary = {
        "format": "MTF1", "name": "Museum Byte Transformer", "license": "CC0-1.0",
        "parameters": sum(p.numel() for p in net.parameters()), "bytes": len(model),
        "sha256": hashlib.sha256(model).hexdigest(), "seed": SEED,
        "width": D, "heads": HEADS, "depth": DEPTH, "ff": FF, "window": WINDOW,
        "epochs": EPOCHS, "batch": BATCH, "corpusBytes": len(data), "corpusSha256": CORPUS,
        "torch": torch.__version__, "numpy": np.__version__,
    }
    (out / "transformer.bin").write_bytes(model)
    (out / "transformer.json").write_text(json.dumps(summary, indent=2) + "\n")
    print(summary)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "public/mind")
    train(parser.parse_args().out)
