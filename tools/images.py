"""Run local, pinned image models on a single, licensed photographic reference."""

import argparse
import hashlib
import json
import math
import os
import struct
from pathlib import Path

os.environ["HF_HUB_OFFLINE"] = "1"

import numpy as np
import torch
from PIL import Image

from models import CODECS, HF_ID, HF_REV, ROOT, sha256, verify

ORIGINAL = ROOT / "assets/original/morpho.jpg"
SOURCE_HASH = "2ee14584f2d071b19451d3d132ebf46678609f00cbf32787fe76adc186d061e4"
W, H = 768, 576
SEEDS = (17, 83, 241)
STEPS = 50
MIF = struct.Struct(">4sBHH")


def record(path):
    return {"file": path.name, "bytes": path.stat().st_size, "sha256": sha256(path)}


def image_record(out, name, image):
    path = out / (name + ".png")
    # No ancillary metadata, EXIF, ICC transform or alpha in the canonical raster.
    clean = Image.frombytes("RGB", image.size, image.tobytes())
    clean.save(path, compress_level=9)
    return {**record(path), "rgbSha256": hashlib.sha256(clean.tobytes()).hexdigest()}


def metrics(reference, result):
    diff = np.asarray(reference, dtype=np.int32) - np.asarray(result, dtype=np.int32)
    mse = np.square(diff).mean()
    return {"mae": float(np.abs(diff).mean()), "psnr": 10 * math.log10(255**2 / mse),
            "changed": int(np.any(diff != 0, axis=-1).sum())}


def tensor(img):
    return torch.from_numpy(np.array(img).astype(np.float32) / 255).permute(2, 0, 1).unsqueeze(0)


def learned(reference, cache, out):
    import compressai
    from compressai.zoo import bmshj2018_factorized
    from compressai.zoo.pretrained import load_pretrained

    files = verify(cache, "codec")
    compressai.set_entropy_coder("ans")
    levels = []
    for quality, filename in CODECS.items():
        # State-only loading of a file checked against a full pinned digest.
        state = torch.load(cache / "codec" / filename, map_location="cpu", weights_only=True)
        net = bmshj2018_factorized(quality=quality, metric="mse", pretrained=False)
        net.load_state_dict(load_pretrained(state))
        net.eval()
        stream = net.compress(tensor(reference))
        assert stream["shape"] == (H // 16, W // 16)
        [payload] = stream["strings"][0]
        path = out / f"q{quality}.mif"
        path.write_bytes(MIF.pack(b"MIF1", quality, W, H) + payload)

        # Decode the saved stream, never the continuous encoder activations.
        wire = path.read_bytes()
        magic, q, width, height = MIF.unpack(wire[:MIF.size])
        assert magic == b"MIF1" and q == quality and width % 16 == height % 16 == 0
        recon = net.decompress([[wire[MIF.size:]]], (height // 16, width // 16))["x_hat"]
        image = Image.fromarray((recon[0].permute(1, 2, 0) * 255).round().byte().numpy())
        level = {
            "quality": quality, "checkpoint": {"file": filename, **files[filename]},
            "decoderTensorBytes": sum(
                x.numel() * x.element_size() for key, x in net.state_dict().items()
                if key.startswith(("entropy_bottleneck.", "g_s."))
            ),
            "wire": record(path), "output": image_record(out, f"q{quality}", image),
            "metrics": metrics(reference, image),
        }
        print("Learned", quality, level["wire"]["bytes"], "bytes", level["metrics"])
        levels.append(level)
    return {"model": "bmshj2018-factorized", "version": compressai.__version__,
            "objective": "mse", "headerBytes": MIF.size, "levels": levels}


def diffusion(reference, cache, out):
    from diffusers import __version__
    from diffusers.pipelines.latent_diffusion.pipeline_latent_diffusion_superresolution import (
        LDMSuperResolutionPipeline,
    )
    files = verify(cache, "ldm")
    pipe = LDMSuperResolutionPipeline.from_pretrained(
        str(cache / "ldm"), variant="fp16", local_files_only=True,
        use_safetensors=True, torch_dtype=torch.float32,
    )
    # Use a tensor so the pipeline's optional PIL preprocessor cannot resize it.
    small = reference.resize((W // 4, H // 4), Image.Resampling.BICUBIC)
    thumb = image_record(out, "condition", small)
    condition = 2 * tensor(Image.open(out / thumb["file"])) - 1
    samples = []
    for seed in SEEDS:
        generator = torch.Generator(device="cpu").manual_seed(seed)
        output = pipe(image=condition, num_inference_steps=STEPS, eta=0.0,
                      generator=generator).images[0]
        assert output.size == reference.size
        sample = {
            "seed": seed, "output": image_record(out, f"seed-{seed}", output),
            "metrics": metrics(reference, output),
        }
        print("Diffusion", seed, sample["metrics"])
        samples.append(sample)
    return {"model": HF_ID, "revision": HF_REV, "version": __version__, "steps": STEPS,
            "scheduler": "DDIM", "eta": 0, "files": files,
            "weightsBytes": sum(v["bytes"] for k, v in files.items() if k.endswith(".safetensors")),
            "condition": thumb, "width": W // 4, "height": H // 4, "seedBytes": 4, "samples": samples}


@torch.inference_mode()
def generate(args):
    torch.set_num_threads(4)
    torch.set_num_interop_threads(1)
    torch.use_deterministic_algorithms(True)
    if sha256(ORIGINAL) != SOURCE_HASH:
        raise ValueError("Wrong source JPEG")
    out = args.out
    out.mkdir(parents=True, exist_ok=True)
    reference = Image.open(ORIGINAL).convert("RGB").resize((W, H), Image.Resampling.LANCZOS)
    data = {
        "version": 1, "width": W, "height": H, "original": record(ORIGINAL),
        "source": image_record(out, "reference", reference),
        "learned": learned(reference, args.cache, out),
    }
    if args.codec_only:
        print("Codec outputs only. The full manifest was left untouched.")
        return
    data["diffusion"] = diffusion(reference, args.cache, out)
    (out / "images.json").write_text(json.dumps(data, indent=2) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=ROOT / ".models")
    parser.add_argument("--out", type=Path, default=ROOT / "public/collection")
    parser.add_argument("--codec-only", action="store_true")
    generate(parser.parse_args())
