"""Run local, pinned image models on a single, licensed photographic reference."""

import argparse
import hashlib
import io
import json
import math
import os
import platform
import shutil
import struct
import tempfile
from pathlib import Path

os.environ["HF_HUB_OFFLINE"] = "1"

import numpy as np
import torch
from PIL import Image, __version__ as PILLOW

from models import CODECS, HF_ID, HF_REV, ROOT, sha256, verify

ORIGINAL = ROOT / "assets/original/morpho.jpg"
SOURCE_HASH = "2ee14584f2d071b19451d3d132ebf46678609f00cbf32787fe76adc186d061e4"
W, H = 768, 576
SEEDS = (17, 83, 241)
STEPS = 50
MIF = struct.Struct(">4sBHH")


def configure():
    torch.set_num_threads(4)
    torch.set_num_interop_threads(1)
    torch.use_deterministic_algorithms(True)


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


def load_codec(cache, quality):
    """Call after verify(cache, 'codec'). Read only the pinned state dictionary."""
    import compressai
    from compressai.zoo import bmshj2018_factorized
    from compressai.zoo.pretrained import load_pretrained

    compressai.set_entropy_coder("ans")
    state = torch.load(cache / "codec" / CODECS[quality], map_location="cpu", weights_only=True)
    net = bmshj2018_factorized(quality=quality, metric="mse", pretrained=False)
    net.load_state_dict(load_pretrained(state))
    return net.eval()


def decode_packet(net, wire, quality):
    """Unpack a verified MIF1 wire and infer without access to encoder activations."""
    magic, q, width, height = MIF.unpack(wire[:MIF.size])
    if (magic, q, width, height) != (b"MIF1", quality, W, H):
        raise ValueError("Wrong MIF1 header")
    recon = net.decompress([[wire[MIF.size:]]], (height // 16, width // 16))["x_hat"]
    return Image.fromarray((recon[0].permute(1, 2, 0) * 255).round().byte().numpy())


def learned(reference, cache, out):
    import compressai

    files = verify(cache, "codec")
    levels = []
    for quality, filename in CODECS.items():
        net = load_codec(cache, quality)
        stream = net.compress(tensor(reference))
        if stream["shape"] != (H // 16, W // 16):
            raise ValueError("Unexpected latent shape")
        [payload] = stream["strings"][0]
        path = out / f"q{quality}.mif"
        path.write_bytes(MIF.pack(b"MIF1", quality, W, H) + payload)

        image = decode_packet(net, path.read_bytes(), quality)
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


def load_pipeline(cache):
    from diffusers.pipelines.latent_diffusion.pipeline_latent_diffusion_superresolution import (
        LDMSuperResolutionPipeline,
    )
    files = verify(cache, "ldm")
    # No unlisted files, Python modules or fallback weights can be picked up
    # from a model cache. Stage only the six pinned configs and tensor files.
    with tempfile.TemporaryDirectory() as tmp:
        for name, expected in files.items():
            target = Path(tmp) / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(cache / "ldm" / name, target)
            if sha256(target) != expected["sha256"]:
                raise ValueError(f"Wrong model file: {name}")
        pipe = LDMSuperResolutionPipeline.from_pretrained(
            tmp, variant="fp16", local_files_only=True, low_cpu_mem_usage=False,
            use_safetensors=True, dtype=torch.float32,
        )
    if type(pipe.scheduler).__name__ != "DDIMScheduler":
        raise ValueError("Unexpected scheduler")
    return pipe, files


def generate_packet(pipe, packet):
    """Read both the seed and the retained image from the exact wire bytes."""
    seed, = struct.unpack(">I", packet[:4])
    small = Image.open(io.BytesIO(packet[4:]))
    if seed not in SEEDS or small.size != (W // 4, H // 4) or small.mode != "RGB":
        raise ValueError("Unexpected diffusion packet")
    # Use a tensor so the pipeline's optional PIL preprocessor cannot resize it.
    condition = 2 * tensor(small) - 1
    generator = torch.Generator(device="cpu").manual_seed(seed)
    output = pipe(image=condition, num_inference_steps=STEPS, eta=0.0,
                  generator=generator).images[0]
    if output.size != (W, H):
        raise ValueError("Unexpected output dimensions")
    return output


def diffusion(reference, cache, out):
    from diffusers import __version__

    pipe, files = load_pipeline(cache)
    small = reference.resize((W // 4, H // 4), Image.Resampling.BICUBIC)
    thumb = image_record(out, "condition", small)
    condition = (out / thumb["file"]).read_bytes()
    samples = []
    for seed in SEEDS:
        output = generate_packet(pipe, struct.pack(">I", seed) + condition)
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
    configure()
    if sha256(ORIGINAL) != SOURCE_HASH:
        raise ValueError("Wrong source JPEG")
    out = args.out
    out.mkdir(parents=True, exist_ok=True)
    reference = Image.open(ORIGINAL).convert("RGB").resize((W, H), Image.Resampling.LANCZOS)
    data = {
        "version": 1, "width": W, "height": H, "original": record(ORIGINAL),
        "runtime": {"device": "cpu", "dtype": "float32", "threads": torch.get_num_threads(),
                    "python": platform.python_version(), "torch": torch.__version__,
                    "numpy": np.__version__, "pillow": PILLOW},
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
